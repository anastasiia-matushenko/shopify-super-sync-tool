import { ProviderError } from '../../integrations/http';
import {
  findShopifyProduct,
  removeShopifyTags,
  sourceField,
  syncShopifySourceDetails,
  writeShopifyProduct,
} from '../../integrations/shopify-admin/catalog';
import type { GraphqlRequest } from '../../integrations/shopify-admin/client';
import { collectionTagPrefix } from './collections';
import { fingerprint } from './fingerprint';
import type { PlannedProduct } from './plan';
import { recordShopifyResource, type shopifyResources } from './settings';

type Resource = Awaited<ReturnType<typeof shopifyResources>>[number];

export async function syncShopifyProduct(
  request: GraphqlRequest,
  shop: string,
  planned: PlannedProduct,
  locale: 'uk' | 'ru',
  saved?: Resource,
) {
  const { handle, groupIds, members } = planned;
  const first = members[0];
  if (!first || members.length > 249) {
    throw new ProviderError(
      `Shopify product ${handle} has an unsupported variant count.`,
      false,
    );
  }

  const images = [...new Set(members.flatMap(({ source }) => source.images))];
  const imageDigest = fingerprint(images);
  const attributes = {
    title: first.title,
    descriptionHtml:
      first.source.descriptions[locale] || first.source.description,
    productType: first.source.category || first.source.promGroup,
    productOptions: [
      {
        name: first.optionName,
        values: members.map(({ optionValue }) => ({ name: optionValue })),
      },
    ],
  };
  const variants = members.map(
    ({ id, sku, optionName, optionValue, source }) => ({
      sourceId: id,
      sku,
      price: source.price,
      optionValues: [{ optionName, name: optionValue }],
      inventoryPolicy: 'DENY',
      inventoryItem: {
        tracked: true,
        requiresShipping: source.requiresShipping,
      },
    }),
  );
  const sourceDetails = JSON.stringify(
    members.map(({ id, source }) => ({ id, ...source.sourceDetails })),
  );
  const digest = fingerprint({
    attributes,
    variants,
    images,
    groupIds,
    sourceDetails,
  });
  if (saved?.fingerprint === digest && saved.details?.variants) {
    return { remoteId: saved.remoteId, variants: saved.details.variants };
  }

  const variantLimit = members.length + 1;
  const existing =
    (saved &&
      (await findShopifyProduct(
        request,
        { id: saved.remoteId },
        variantLimit,
      ))) ||
    (await findShopifyProduct(request, { handle }, variantLimit));
  if (existing && existing.source?.value !== handle) {
    throw new ProviderError(
      `The Shopify product handle ${handle} is already in use.`,
      false,
    );
  }

  const currentVariants = new Map(
    existing?.variants.nodes.map(({ id, source }) => [source?.value, id]),
  );
  const incoming = new Set(members.map(({ id }) => id));
  if (
    existing?.variants.pageInfo.hasNextPage ||
    [...currentVariants.keys()].some((id) => !id || !incoming.has(id))
  ) {
    throw new ProviderError(
      `Review removed or unmanaged Shopify variants on ${handle}.`,
      false,
    );
  }

  const merchantTags =
    existing?.tags.filter((tag) => !tag.startsWith(collectionTagPrefix)) ?? [];
  const response = await writeShopifyProduct(
    request,
    {
      ...attributes,
      ...(existing
        ? {}
        : { handle, status: 'DRAFT', metafields: [sourceField(handle)] }),
      ...(saved?.details?.images === imageDigest && existing
        ? {}
        : {
            files: images.map((originalSource) => ({
              originalSource,
              contentType: 'IMAGE',
              alt: first.title,
            })),
          }),
      tags: [
        ...merchantTags,
        ...groupIds.map((id) => collectionTagPrefix + id),
      ],
      variants: variants.map(({ sourceId, ...variant }) => {
        const variantId = currentVariants.get(sourceId);

        return {
          ...variant,
          ...(variantId
            ? { id: variantId }
            : { metafields: [sourceField(sourceId)] }),
        };
      }),
    },
    variantLimit,
    existing?.id,
  );
  const linked = response.variants.nodes.flatMap(({ source, inventoryItem }) =>
    source
      ? [{ sourceId: source.value, inventoryItemId: inventoryItem.id }]
      : [],
  );
  const linkedIds = new Set(linked.map(({ sourceId }) => sourceId));
  if (
    linkedIds.size !== incoming.size ||
    [...incoming].some((id) => !linkedIds.has(id))
  ) {
    throw new ProviderError(
      `Shopify did not return all managed variants for ${handle}.`,
      true,
    );
  }

  await syncShopifySourceDetails(request, response.id, sourceDetails);
  const details = { variants: linked, images: imageDigest, groupIds };
  await recordShopifyResource({
    shop,
    kind: 'product',
    sourceId: handle,
    remoteId: response.id,
    fingerprint: digest,
    details,
  });

  return { remoteId: response.id, variants: linked };
}

export async function clearShopifyMemberships(
  request: GraphqlRequest,
  resource: Resource,
  visibleGroups: ReadonlySet<string>,
) {
  const sourceIds = resource.details?.groupIds ?? [];
  const removed = sourceIds.filter((id) => visibleGroups.has(id));
  if (!removed.length) {
    return;
  }

  const existing = await findShopifyProduct(
    request,
    { id: resource.remoteId },
    1,
  );
  if (existing?.source?.value === resource.sourceId) {
    await removeShopifyTags(
      request,
      resource.remoteId,
      removed.map((id) => collectionTagPrefix + id),
    );
  }

  await recordShopifyResource({
    ...resource,
    fingerprint: '',
    details: {
      ...resource.details,
      groupIds: sourceIds.filter((id) => !visibleGroups.has(id)),
    },
  });
}
