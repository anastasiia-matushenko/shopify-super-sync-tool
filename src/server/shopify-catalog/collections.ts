import { ProviderError } from '../../integrations/http';
import {
  findShopifyCollection,
  sourceField,
  writeShopifyCollection,
} from '../../integrations/shopify-admin/catalog';
import type { GraphqlRequest } from '../../integrations/shopify-admin/client';
import {
  writeShopifyMenu,
  type ManagedMenuItem,
} from '../../integrations/shopify-admin/menu';
import type { PromGroup } from '../../integrations/prom-groups';
import { fingerprint } from './fingerprint';
import { recordShopifyResource, shopifyResources } from './settings';

export const collectionTagPrefix = 'sync-console-prom-group-';

export async function syncShopifyCollections(
  request: GraphqlRequest,
  shop: string,
  groups: PromGroup[],
) {
  const previous = new Map(
    (await shopifyResources(shop, 'collection')).map((row) => [
      row.sourceId,
      row,
    ]),
  );
  const collections = new Map<string, string>();
  for (const group of groups) {
    const handle = `prom-group-${group.id}`;
    const input = {
      title: group.name,
      descriptionHtml: group.description,
      ...(group.image
        ? { image: { src: group.image, altText: group.name } }
        : {}),
    };
    const digest = fingerprint(input);
    const saved = previous.get(group.id);
    if (saved?.fingerprint === digest) {
      collections.set(group.id, saved.remoteId);
      continue;
    }

    const existing =
      (saved &&
        (await findShopifyCollection(request, { id: saved.remoteId }))) ||
      (await findShopifyCollection(request, { handle }));
    if (existing && existing.source?.value !== group.id) {
      throw new ProviderError(
        `The Shopify collection handle ${handle} is already in use.`,
        false,
      );
    }

    const remoteId = await writeShopifyCollection(
      request,
      existing
        ? input
        : {
            ...input,
            handle,
            metafields: [sourceField(group.id)],
            sources: [
              {
                source: {
                  title: 'Prom group membership',
                  inclusion: {
                    matchType: 'ALL',
                    conditions: [
                      {
                        productTag: {
                          relation: 'TAGGED_WITH',
                          matchType: 'ANY',
                          values: [collectionTagPrefix + group.id],
                        },
                      },
                    ],
                  },
                },
              },
            ],
          },
      existing?.id,
    );
    await recordShopifyResource({
      shop,
      kind: 'collection',
      sourceId: group.id,
      remoteId,
      fingerprint: digest,
    });
    collections.set(group.id, remoteId);
  }

  return collections;
}

export async function syncShopifyMenu(
  request: GraphqlRequest,
  shop: string,
  groups: PromGroup[],
  collections: ReadonlyMap<string, string>,
) {
  const ordered = [...groups].sort((a, b) =>
    a.name.localeCompare(b.name, 'uk'),
  );
  function menuItems(parent: string | null): ManagedMenuItem[] {
    return ordered
      .filter(({ parentId }) => parentId === parent)
      .map((group) => {
        const resourceId = collections.get(group.id);
        if (!resourceId) {
          throw new ProviderError(
            'A collection is missing from the Shopify menu.',
            false,
          );
        }

        return {
          title: group.name,
          type: 'COLLECTION',
          resourceId,
          items: menuItems(group.id),
        };
      });
  }

  const items = menuItems(null);
  const digest = fingerprint(items);
  const [previous] = await shopifyResources(shop, 'menu');
  if (previous?.fingerprint !== digest) {
    const remoteId = await writeShopifyMenu(request, items, previous?.remoteId);
    await recordShopifyResource({
      shop,
      kind: 'menu',
      sourceId: 'prom-catalog',
      remoteId,
      fingerprint: digest,
    });
  }
}
