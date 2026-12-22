import type { NavkoloCategory } from './client';

export function descendantCategoryIds(
  categories: NavkoloCategory[],
  selectedIds: readonly string[],
) {
  const childrenByParent = new Map<string, string[]>();
  for (const { id, parentId } of categories) {
    if (!parentId) {
      continue;
    }

    const siblings = childrenByParent.get(parentId) ?? [];
    siblings.push(id);
    childrenByParent.set(parentId, siblings);
  }

  const included = new Set<string>();
  const pending = [...selectedIds];
  for (const id of pending) {
    if (included.has(id)) {
      continue;
    }

    included.add(id);
    pending.push(...(childrenByParent.get(id) ?? []));
  }

  return included;
}
