import { ProviderError } from '../../integrations/http';
import type { PromGroup } from '../../integrations/prom-groups';

const wrapperNames = new Set([
  'коренева група',
  'корневая группа',
  'root group',
]);

export function planGroups(groups: PromGroup[], rootId: string | null) {
  const wrappers = new Set(
    groups
      .filter(
        ({ name, parentId }) =>
          !parentId && wrapperNames.has(name.trim().toLowerCase()),
      )
      .map(({ id }) => id),
  );
  const byId = new Map(
    groups
      .filter(({ id }) => !wrappers.has(id))
      .map((group) => [
        group.id,
        {
          ...group,
          parentId:
            group.parentId && !wrappers.has(group.parentId)
              ? group.parentId
              : null,
        },
      ]),
  );
  const paths = new Map<string, PromGroup[]>();
  const selected = new Set<string>();
  if (rootId && !byId.has(rootId) && !wrappers.has(rootId)) {
    throw new ProviderError('The selected Prom group is unavailable.', false);
  }

  for (const group of byId.values()) {
    const path = [group];
    const seen = new Set([group.id]);
    let node = group;
    while (node.parentId) {
      const parent = byId.get(node.parentId);
      if (!parent || seen.has(parent.id)) {
        throw new ProviderError(
          'Prom returned an incomplete group hierarchy.',
          false,
        );
      }

      path.unshift(parent);
      seen.add(parent.id);
      node = parent;
    }

    paths.set(group.id, path);
    if (!rootId || wrappers.has(rootId) || seen.has(rootId)) {
      selected.add(group.id);
    }
  }

  const visible = new Set<string>();
  for (const id of selected) {
    for (const group of paths.get(id) ?? []) {
      visible.add(group.id);
    }
  }

  return {
    paths,
    selected,
    groups: [...byId.values()].filter(({ id }) => visible.has(id)),
  };
}
