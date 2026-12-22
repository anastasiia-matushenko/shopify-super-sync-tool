import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import { fetchJson, ProviderError } from '../http';

export const shopifyAdminVersion = '2026-07';
export const shopifyDomain = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/);
export const userErrors = z.array(
  z.object({ message: z.string(), code: z.string().nullish() }),
);
const tokenResponse = z.object({ access_token: z.string().min(1) });
const envelope = z.object({
  data: z.unknown().optional(),
  errors: z
    .array(
      z.object({
        message: z.string(),
        extensions: z.object({ code: z.string().optional() }).optional(),
      }),
    )
    .optional(),
});

export interface GraphqlRequest {
  <T>(
    query: string,
    variables: Record<string, unknown>,
    schema: z.ZodType<T>,
  ): Promise<T>;
}

export async function shopifyAdmin(
  shop: string,
  clientId: string,
  clientSecret: string,
): Promise<GraphqlRequest> {
  const host = shopifyDomain.parse(shop);
  const root = `https://${host}`;
  const token = await fetchJson(
    'Shopify',
    new URL('/admin/oauth/access_token', root),
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: clientId,
        client_secret: clientSecret,
      }),
    },
    tokenResponse,
  );
  const url = new URL(`/admin/api/${shopifyAdminVersion}/graphql.json`, root);

  return async (query, variables, schema) => {
    for (let attempt = 0; ; attempt++) {
      const response = await fetchJson(
        'Shopify',
        url,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Shopify-Access-Token': token.access_token,
          },
          body: JSON.stringify({ query, variables }),
        },
        envelope,
      );
      const error = response.errors?.[0];
      if (!error) {
        const parsed = schema.safeParse(response.data);
        if (!parsed.success) {
          throw new ProviderError(
            'Shopify returned an unexpected GraphQL response.',
            false,
          );
        }

        return parsed.data;
      }

      const code = error.extensions?.code;
      if (code === 'THROTTLED' && attempt < 4) {
        await delay(1000 * (attempt + 1));
        continue;
      }

      throw new ProviderError(
        `Shopify GraphQL: ${error.message.slice(0, 250)}`,
        code === 'THROTTLED' || code === 'INTERNAL_SERVER_ERROR',
        5,
      );
    }
  };
}

export function checkMutation(
  errors: z.output<typeof userErrors>,
  operation: string,
) {
  const error = errors[0];
  if (error) {
    throw new ProviderError(
      `Shopify ${operation}: ${error.message.slice(0, 250)}`,
      error.code === 'CHANGE_FROM_QUANTITY_STALE' ||
        error.code === 'COMPARE_QUANTITY_STALE',
    );
  }
}
