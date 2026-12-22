import { isPublicOnProm } from '../../domain/shopify-visibility';
import { groupVariants } from '../../exports/shopify/products';
import { ProviderError } from '../../integrations/http';
import type { GraphqlRequest } from '../../integrations/shopify-admin/client';
import {
  readShopifyVisibility,
  setShopifyPublication,
  updateShopifyStatus,
} from '../../integrations/shopify-admin/publication';
import { batches } from '../catalog/persistence';
import type { CatalogVariant } from '../schema';

export type SourceVisibility = Pick<
  CatalogVariant,
  'id' | 'baseId' | 'groupId' | 'promGroupId' | 'active' | 'status'
>;

export function hiddenFamilyMembers(sources: SourceVisibility[]) {
  const families = groupVariants(sources);

  return new Set(
    [...families.values()].flatMap((members) =>
      members.every(isPublicOnProm) ? [] : members.map(({ id }) => id),
    ),
  );
}

export interface VisibilityTarget {
  id: string;
  sourceId: string;
}

export async function reconcileShopifyVisibility(
  request: GraphqlRequest,
  publicationId: string | null,
  targets: VisibilityTarget[],
  desired: 'draft' | 'public' | 'collection',
) {
  let changed = 0;
  for (const batch of batches(targets, 50)) {
    const nodes = new Map(
      await readShopifyVisibility(
        request,
        batch.map(({ id }) => id),
        publicationId,
      ),
    );
    for (const { id, sourceId } of batch) {
      const current = nodes.get(id);
      if (!current && desired === 'draft') {
        continue;
      }

      const type = desired === 'collection' ? 'Collection' : 'Product';
      if (current?.__typename !== type || current.source?.value !== sourceId) {
        throw new ProviderError(
          `Could not verify the Shopify resource linked to ${sourceId}. Review its catalog link.`,
          false,
        );
      }

      const publish = desired !== 'draft';
      const status = publish ? 'ACTIVE' : 'DRAFT';
      const updateStatus =
        current.__typename === 'Product' && current.status !== status;
      const updatePublication =
        publicationId && current.publishedOnPublication !== publish;
      if (updateStatus) {
        await updateShopifyStatus(request, id, status);
      }

      if (updatePublication) {
        await setShopifyPublication(request, id, publicationId, publish);
      }

      if (updateStatus || updatePublication) {
        changed++;
      }
    }
  }

  return changed;
}
