import { ProviderError } from '../../integrations/http';
import type {
  NavkoloCategory,
  NavkoloClient,
} from '../../integrations/navkolo/client';

export async function listNavkoloCategories(client: NavkoloClient) {
  if (!client.categories) {
    throw new ProviderError('Category filtering requires Navkolo V2.', false);
  }

  try {
    return await client.categories();
  } catch (error) {
    if (
      error instanceof ProviderError &&
      /HTTP (401|403)\./.test(error.message)
    ) {
      throw new ProviderError(
        'The Navkolo V2 key needs categories:read permission.',
        false,
      );
    }

    throw error;
  }
}

export function categoryOptions(categories: NavkoloCategory[]) {
  const byId = new Map(categories.map((category) => [category.id, category]));

  return categories
    .map((category) => {
      const names = [category.name];
      const seen = new Set([category.id]);
      let parentId = category.parentId;
      while (parentId && !seen.has(parentId)) {
        const parent = byId.get(parentId);
        if (!parent) {
          break;
        }

        names.unshift(parent.name);
        seen.add(parentId);
        parentId = parent.parentId;
      }

      return { value: category.id, label: names.join(' / ') };
    })
    .sort((a, b) => a.label.localeCompare(b.label, 'uk'));
}
