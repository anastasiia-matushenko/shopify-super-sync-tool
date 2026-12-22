import { ProviderError } from '../../integrations/http';
import { readPromGroups } from '../../integrations/prom-groups';
import { shopifyAdmin } from '../../integrations/shopify-admin/client';
import { getShopifyPublication } from '../../integrations/shopify-admin/publication';
import {
  inspectShopifyStore,
  shopifyLocations,
} from '../../integrations/shopify-admin/store';
import { connectionSettings } from '../connections';
import { db } from '../db';
import { exportSnapshot } from '../export-snapshot';
import { catalog } from '../schema';
import { syncShopifyCollections, syncShopifyMenu } from './collections';
import { planShopifyCatalog } from './plan';
import { clearShopifyMemberships, syncShopifyProduct } from './products';
import { getShopifyCatalogSettings, shopifyResources } from './settings';
import { makeStockWriter, resolveStockLocations } from './stock';
import {
  hiddenFamilyMembers,
  reconcileShopifyVisibility,
  type VisibilityTarget,
} from './visibility';

export async function loadShopifyCatalogPlan() {
  const [config, source] = await Promise.all([
    getShopifyCatalogSettings(),
    connectionSettings(),
  ]);
  if (
    !config ||
    source.SHOPIFY_SHOP_DOMAIN !== config.shop ||
    !source.SHOPIFY_WEBHOOK_SECRET ||
    !source.PROM_API_TOKEN
  ) {
    throw new ProviderError(
      'Save Shopify and Prom credentials and select a Shopify catalog profile.',
      false,
    );
  }

  const [{ snapshot, sources, imported }, groups] = await Promise.all([
    db().transaction(
      async (tx) => {
        const snapshot = await exportSnapshot(tx, config.profileId);
        if (config.visibility === 'manual') {
          return { snapshot, sources: [], imported: false };
        }

        const sources = await tx
          .select({
            id: catalog.id,
            baseId: catalog.baseId,
            groupId: catalog.groupId,
            promGroupId: catalog.promGroupId,
            active: catalog.active,
            status: catalog.status,
          })
          .from(catalog);
        const state = await tx.query.syncState.findFirst({
          where: (state, { eq }) => eq(state.importer, 'prom-products'),
        });

        return { snapshot, sources, imported: Boolean(state?.fullSyncAt) };
      },
      { isolationLevel: 'repeatable read' },
    ),
    readPromGroups(
      source.PROM_API_BASE_URL,
      source.PROM_API_TOKEN,
      source.PROM_LOCALE,
    ),
  ]);
  if (!snapshot) {
    throw new ProviderError(
      'The selected Shopify export profile is unavailable.',
      false,
    );
  }

  const plan = planShopifyCatalog(snapshot, groups, config.groupId);
  if (!plan.groups.length || (!snapshot.variants.length && !imported)) {
    throw new ProviderError(
      'Load the Prom catalog and choose an available group before syncing Shopify.',
      false,
    );
  }

  return {
    config,
    snapshot,
    plan,
    sources,
    clientSecret: source.SHOPIFY_WEBHOOK_SECRET,
  };
}

export async function inspectShopifyCatalog() {
  const { config, snapshot, plan, sources, clientSecret } =
    await loadShopifyCatalogPlan();
  const byId = new Map(plan.groups.map((group) => [group.id, group]));
  if (
    plan.groups.some((group) => {
      const parent = group.parentId ? byId.get(group.parentId) : undefined;
      const ancestor = parent?.parentId ? byId.get(parent.parentId) : undefined;

      return Boolean(ancestor?.parentId);
    })
  ) {
    throw new ProviderError(
      'The selected Prom menu exceeds Shopify’s three levels.',
      false,
    );
  }

  const publicationId =
    config.visibility === 'manual' ? null : config.publicationId;
  if (config.visibility === 'follow-prom' && !publicationId) {
    throw new ProviderError(
      'Choose a Shopify sales channel before following Prom visibility.',
      false,
    );
  }

  const request = await shopifyAdmin(
    config.shop,
    config.clientId,
    clientSecret,
  );
  const [store, locations] = await Promise.all([
    inspectShopifyStore(request, config.shop, Boolean(publicationId)),
    shopifyLocations(request),
  ]);
  if (store.currencyCode !== snapshot.settings.currency) {
    throw new ProviderError(
      `The Shopify store currency is ${store.currencyCode}. Match it in the export profile.`,
      false,
    );
  }

  const stockLocations = resolveStockLocations(
    snapshot.settings.locations,
    locations,
  );

  const publication = publicationId
    ? await getShopifyPublication(request, publicationId)
    : null;

  return {
    request,
    store,
    config,
    snapshot,
    plan,
    stockLocations,
    sources,
    publication,
  };
}

export async function runShopifyCatalog(runId: string) {
  const {
    request,
    config,
    snapshot,
    plan,
    stockLocations,
    sources,
    publication,
  } = await inspectShopifyCatalog();
  const previous = new Map(
    (await shopifyResources(config.shop, 'product')).map((row) => [
      row.sourceId,
      row,
    ]),
  );
  const hidden = hiddenFamilyMembers(sources);
  const sourceIdsInScope = new Set(
    sources
      .filter(
        ({ promGroupId }) => promGroupId && plan.selected.has(promGroupId),
      )
      .map(({ id }) => id),
  );
  const hiddenPlans = plan.products.filter(({ members }) =>
    members.some(({ id }) => hidden.has(id)),
  );
  const hiddenHandles = new Set(hiddenPlans.map(({ handle }) => handle));
  const drafts: VisibilityTarget[] = [];
  const { groupId } = config;
  for (const resource of previous.values()) {
    const ids =
      resource.details?.variants?.map(({ sourceId }) => sourceId) ?? [];
    const inScope =
      !groupId ||
      resource.details?.groupIds?.includes(groupId) ||
      ids.some((id) => sourceIdsInScope.has(id));
    if (
      inScope &&
      (config.visibility === 'draft' ||
        (config.visibility === 'follow-prom' &&
          (hiddenHandles.has(resource.sourceId) ||
            ids.some((id) => hidden.has(id)))))
    ) {
      drafts.push({ id: resource.remoteId, sourceId: resource.sourceId });
    }
  }

  const publicationId = publication?.id ?? null;
  let drafted = await reconcileShopifyVisibility(
    request,
    publicationId,
    drafts,
    'draft',
  );
  const writeStock = await makeStockWriter(
    request,
    config.shop,
    runId,
    snapshot,
    stockLocations,
  );
  const collections = await syncShopifyCollections(
    request,
    config.shop,
    plan.groups,
  );
  let updatedStock = 0;
  let skippedStock = 0;
  let deferredProducts = 0;
  let syncedProducts = 0;
  const publicProducts: VisibilityTarget[] = [];
  const draftIds = new Set(drafts.map(({ id }) => id));
  const remainingDrafts: VisibilityTarget[] = [];
  for (const product of plan.products) {
    const saved = previous.get(product.handle);
    previous.delete(product.handle);
    // Keep an existing Shopify variant and its order history if Prom hides it.
    const incoming = new Set(product.members.map(({ id }) => id));
    if (
      saved?.details?.variants?.some(
        ({ sourceId }) => hidden.has(sourceId) && !incoming.has(sourceId),
      )
    ) {
      deferredProducts++;
      continue;
    }

    const linked = await syncShopifyProduct(
      request,
      config.shop,
      product,
      snapshot.settings.locale,
      saved,
    );
    const { updated, skipped } = await writeStock(linked.variants);
    syncedProducts++;
    const target = { id: linked.remoteId, sourceId: product.handle };
    if (
      config.visibility === 'follow-prom' &&
      !hiddenHandles.has(product.handle)
    ) {
      publicProducts.push(target);
    } else if (
      config.visibility !== 'manual' &&
      !draftIds.has(linked.remoteId)
    ) {
      remainingDrafts.push(target);
    }

    updatedStock += updated;
    skippedStock += skipped;
  }

  drafted += await reconcileShopifyVisibility(
    request,
    publicationId,
    remainingDrafts,
    'draft',
  );
  // Keep the previous membership of products skipped because their source data needs review.
  const issueIds = new Set(plan.issues.map(([id]) => id));
  const visible = new Set(collections.keys());
  for (const oldProduct of previous.values()) {
    if (
      !oldProduct.details?.variants?.some(({ sourceId }) =>
        issueIds.has(sourceId),
      )
    ) {
      await clearShopifyMemberships(request, oldProduct, visible);
    }
  }

  await syncShopifyMenu(request, config.shop, plan.groups, collections);
  const published =
    publicationId && config.visibility === 'follow-prom'
      ? (await reconcileShopifyVisibility(
          request,
          publicationId,
          Array.from(collections, ([sourceId, id]) => ({ id, sourceId })),
          'collection',
        )) +
        (await reconcileShopifyVisibility(
          request,
          publicationId,
          publicProducts,
          'public',
        ))
      : 0;
  const warnings = plan.issues.filter(
    (issue) => issue[2] === 'Product skipped',
  ).length;
  const stockNote = stockLocations.length
    ? `${updatedStock} stock levels updated, ${skippedStock} missing, stale or invalid`
    : 'no stock locations mapped';

  const visibilityNote =
    config.visibility === 'manual'
      ? ''
      : ` ${drafted} moved to drafts, ${published} publication or activation updates, ${deferredProducts} product updates deferred for hidden variants.`;

  return {
    count: syncedProducts,
    note: `${collections.size} collections, ${stockNote}, ${warnings} product warnings.${visibilityNote}`,
  };
}
