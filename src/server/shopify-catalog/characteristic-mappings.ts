import { and, asc, eq } from 'drizzle-orm';
import type {
  CharacteristicMapping,
  MetafieldTarget,
} from '../../domain/characteristic-mapping';
import { db } from '../db';
import { characteristicMappings, promCharacteristicSources } from '../schema';

export function listCharacteristicMappings(shop: string) {
  return db()
    .select()
    .from(characteristicMappings)
    .where(eq(characteristicMappings.shop, shop))
    .orderBy(
      asc(characteristicMappings.namespace),
      asc(characteristicMappings.key),
    );
}

export function listPromCharacteristicSources() {
  return db()
    .select()
    .from(promCharacteristicSources)
    .orderBy(asc(promCharacteristicSources.label));
}

export async function saveCharacteristicMapping(
  shop: string,
  mapping: CharacteristicMapping,
) {
  await db()
    .insert(characteristicMappings)
    .values({ shop, ...mapping })
    .onConflictDoUpdate({
      target: [
        characteristicMappings.shop,
        characteristicMappings.namespace,
        characteristicMappings.key,
      ],
      set: mapping,
    });
}

export async function removeCharacteristicMapping(
  shop: string,
  target: MetafieldTarget,
) {
  await db()
    .delete(characteristicMappings)
    .where(
      and(
        eq(characteristicMappings.shop, shop),
        eq(characteristicMappings.namespace, target.namespace),
        eq(characteristicMappings.key, target.key),
      ),
    );
}
