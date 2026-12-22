import { groupVariants, prepareProduct } from '../../exports/shopify/products';
import type {
  ExportIssue,
  ShopifyExportInput,
} from '../../exports/shopify/types';
import type { PromGroup } from '../../integrations/prom-groups';
import { planGroups } from './group-tree';

export function planShopifyCatalog(
  snapshot: ShopifyExportInput,
  groups: PromGroup[],
  groupId: string | null,
) {
  const tree = planGroups(groups, groupId);
  const issues: ExportIssue[] = [];
  const products = [...groupVariants(snapshot.variants)].flatMap(
    ([handle, variants]) => {
      const groupIds = new Set(
        variants.flatMap(({ promGroupId }) =>
          promGroupId && tree.selected.has(promGroupId)
            ? (tree.paths.get(promGroupId) ?? []).map(({ id }) => id)
            : [],
        ),
      );
      if (!groupIds.size) {
        return [];
      }

      const product = prepareProduct(
        handle,
        variants,
        snapshot.settings,
        issues,
      );
      if (!product) {
        return [];
      }

      const byId = new Map(variants.map((variant) => [variant.id, variant]));
      const members = product.variants.flatMap((variant) => {
        const source = byId.get(variant.id);

        return source ? [{ ...variant, source }] : [];
      });

      return [{ handle, groupIds: [...groupIds].sort(), members }];
    },
  );

  return { products, issues, groups: tree.groups, selected: tree.selected };
}

export type PlannedProduct = ReturnType<
  typeof planShopifyCatalog
>['products'][number];
