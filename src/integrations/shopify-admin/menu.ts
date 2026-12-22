import { z } from 'zod';
import { ProviderError } from '../http';
import { checkMutation, userErrors, type GraphqlRequest } from './client';
import { pageInfo, remoteId } from './store';

export interface ManagedMenuItem {
  title: string;
  type: 'COLLECTION';
  resourceId: string;
  items: ManagedMenuItem[];
}
const menu = remoteId.extend({ handle: z.string(), title: z.string() });
const menuPage = z.object({
  menus: z.object({ nodes: z.array(menu), pageInfo }),
});
const handle = 'sync-console-prom-catalog';
const title = 'Prom Catalog · Sync Console';

export async function writeShopifyMenu(
  request: GraphqlRequest,
  items: ManagedMenuItem[],
  savedId?: string,
) {
  let after: string | null = null;
  let existing: z.output<typeof menu> | undefined;
  while (true) {
    const response: z.output<typeof menuPage> = await request(
      `query SyncConsoleMenus($after: String) {
      menus(first: 100, after: $after) { nodes { id handle title } pageInfo { hasNextPage endCursor } }
    }`,
      { after },
      menuPage,
    );
    const { menus } = response;
    existing = menus.nodes.find(
      (row) => row.id === savedId || row.handle === handle,
    );
    if (existing || !menus.pageInfo.hasNextPage) {
      break;
    }

    if (!menus.pageInfo.endCursor || menus.pageInfo.endCursor === after) {
      throw new ProviderError(
        'Shopify menu pagination did not advance.',
        false,
      );
    }

    after = menus.pageInfo.endCursor;
  }

  if (existing && existing.id !== savedId && existing.title !== title) {
    throw new ProviderError(
      'The Shopify catalog menu handle is already in use.',
      false,
    );
  }

  const id = existing?.id;
  const operation = id ? 'menuUpdate' : 'menuCreate';
  const type = id ? 'MenuItemUpdateInput' : 'MenuItemCreateInput';
  const { result } = await request(
    `mutation SyncConsoleMenuWrite(${id ? '$id: ID!, ' : ''}$title: String!, $handle: String!, $items: [${type}!]!) {
    result: ${operation}(${id ? 'id: $id, ' : ''}title: $title, handle: $handle, items: $items) {
      menu { id }
      userErrors { message code }
    }
  }`,
    { ...(id ? { id } : {}), title, handle, items },
    z.object({
      result: z.object({ menu: remoteId.nullable(), userErrors }),
    }),
  );
  checkMutation(result.userErrors, operation);
  if (!result.menu) {
    throw new ProviderError('Shopify did not return a menu ID.', true);
  }

  return result.menu.id;
}
