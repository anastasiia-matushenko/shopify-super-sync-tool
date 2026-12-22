import { z } from 'zod';
import { externalId } from '../domain/catalog';
import { endpoint, fetchJson, ProviderError } from './http';

const groupSchema = z.object({
  id: externalId,
  name: z.string(),
  name_multilang: z.record(z.string(), z.string().nullish()).nullish(),
  description: z.string().nullish(),
  description_multilang: z.record(z.string(), z.string().nullish()).nullish(),
  image: z.string().nullish(),
  parent_group_id: z
    .union([z.literal(0), z.literal('0'), externalId])
    .nullish(),
});
const page = z.object({ groups: z.array(groupSchema) });

export interface PromGroup {
  id: string;
  parentId: string | null;
  name: string;
  description: string;
  image: string | null;
}

export async function readPromGroups(
  base: string,
  token: string,
  locale: string,
) {
  const groups = new Map<string, PromGroup>();
  const params = new URLSearchParams({ limit: '100' });
  let cursor: bigint | null = null;
  while (true) {
    const response = await fetchJson(
      'Prom',
      endpoint(base, 'groups/list', params),
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'X-LANGUAGE': locale,
          Accept: 'application/json',
        },
      },
      page,
    );
    if (!response.groups.length) {
      break;
    }

    let lowest = BigInt(response.groups[0]!.id);
    for (const row of response.groups) {
      const id = BigInt(row.id);
      if (id < lowest) {
        lowest = id;
      }

      groups.set(row.id, {
        id: row.id,
        parentId:
          row.parent_group_id && row.parent_group_id !== '0'
            ? row.parent_group_id
            : null,
        name: row.name_multilang?.[locale] || row.name,
        description:
          row.description_multilang?.[locale] || row.description || '',
        image: row.image?.startsWith('https://') ? row.image : null,
      });
    }

    if (lowest <= 1n) {
      break;
    }

    if (cursor !== null && lowest > cursor) {
      throw new ProviderError('Prom group pagination did not advance.', false);
    }

    cursor = lowest - 1n;
    params.set('last_id', cursor.toString());
  }

  return [...groups.values()];
}
