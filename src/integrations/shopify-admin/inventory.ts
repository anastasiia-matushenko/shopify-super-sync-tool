import { z } from 'zod';
import { ProviderError } from '../http';
import { checkMutation, userErrors, type GraphqlRequest } from './client';

const inventoryLevel = z
  .object({
    quantities: z.array(
      z.object({ name: z.string(), quantity: z.number().int() }),
    ),
  })
  .nullable();

export async function setAvailableStock(
  request: GraphqlRequest,
  inventoryItemId: string,
  locationId: string,
  quantity: number,
  operationKey: string,
) {
  const { inventoryItem } = await request(
    `query SyncConsoleAvailable($item: ID!, $location: ID!) {
    inventoryItem(id: $item) {
      inventoryLevel(locationId: $location) { quantities(names: ["available"]) { name quantity } }
    }
  }`,
    { item: inventoryItemId, location: locationId },
    z.object({
      inventoryItem: z.object({ inventoryLevel }).nullable(),
    }),
  );
  if (!inventoryItem) {
    throw new ProviderError(
      'A matched Shopify inventory item is unavailable.',
      false,
    );
  }

  if (!inventoryItem.inventoryLevel) {
    const { result } = await request(
      `mutation SyncConsoleActivate($item: ID!, $location: ID!, $quantity: Int!, $key: String!) {
      result: inventoryActivate(inventoryItemId: $item, locationId: $location, available: $quantity) @idempotent(key: $key) {
        userErrors { message }
      }
    }`,
      {
        item: inventoryItemId,
        location: locationId,
        quantity,
        key: `${operationKey}:activate:${quantity}`,
      },
      z.object({
        result: z.object({ userErrors }),
      }),
    );
    checkMutation(result.userErrors, 'inventoryActivate');

    return;
  }

  const current = inventoryItem.inventoryLevel.quantities.find(
    ({ name }) => name === 'available',
  )?.quantity;
  if (current === undefined) {
    throw new ProviderError(
      'Shopify did not return the current available quantity.',
      false,
    );
  }

  if (current === quantity) {
    return;
  }

  const { result } = await request(
    `mutation SyncConsoleSetStock($input: InventorySetQuantitiesInput!, $key: String!) {
    result: inventorySetQuantities(input: $input) @idempotent(key: $key) { userErrors { message code } }
  }`,
    {
      input: {
        name: 'available',
        reason: 'correction',
        quantities: [
          {
            inventoryItemId,
            locationId,
            quantity,
            changeFromQuantity: current,
          },
        ],
      },
      key: `${operationKey}:set:${current}:${quantity}`,
    },
    z.object({ result: z.object({ userErrors }) }),
  );
  checkMutation(result.userErrors, 'inventorySetQuantities');
}
