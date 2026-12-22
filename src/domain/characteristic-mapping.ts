import { z } from 'zod';
import type { PromCharacteristics } from './prom-characteristics';

export const mappedMetafieldType = z.enum([
  'single_line_text_field',
  'multi_line_text_field',
  'list.single_line_text_field',
  'boolean',
  'number_integer',
  'number_decimal',
  'volume',
  'weight',
  'json',
  'url',
]);
export type MappedType = z.infer<typeof mappedMetafieldType>;

export interface MetafieldTarget {
  namespace: string;
  key: string;
}

export interface CharacteristicMapping extends MetafieldTarget {
  sourceKey: string;
  sourceLabel: string;
  type: MappedType;
  defaultUnit: string | null;
}

export interface CharacteristicSource {
  key: string;
  label: string;
  examples: string[];
  count: number;
}

export function paramSourceKey(label: string) {
  return `param:${label
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/[`´'’ʼ]/gu, '')
    .replace(/\s+/gu, ' ')}`;
}

export function characteristicValues(source: PromCharacteristics) {
  const attributes = source.attributes.map(({ name, value, unit }) => ({
    key: paramSourceKey(name),
    label: name,
    value,
    unit,
  }));
  if (source.vendor) {
    attributes.push({
      key: 'vendor',
      label: 'Виробник',
      value: source.vendor,
      unit: null,
    });
  }

  if (source.country) {
    attributes.push({
      key: 'country',
      label: 'Країна виробник',
      value: source.country,
      unit: null,
    });
  }

  return attributes;
}

export function discoverCharacteristicSources(offers: PromCharacteristics[]) {
  const fields = new Map<string, CharacteristicSource>();
  for (const offer of offers) {
    const seen = new Set<string>();
    for (const { key, label, value, unit } of characteristicValues(offer)) {
      const field = fields.get(key) ?? { key, label, examples: [], count: 0 };
      const example = [value, unit].filter(Boolean).join(' ').slice(0, 100);
      if (field.examples.length < 3 && !field.examples.includes(example)) {
        field.examples.push(example);
      }

      if (!seen.has(key)) {
        seen.add(key);
        field.count++;
      }

      fields.set(key, field);
    }
  }

  return [...fields.values()].sort((a, b) =>
    a.label.localeCompare(b.label, 'uk'),
  );
}

export const vendorTarget = { namespace: '', key: 'vendor' } as const;
export function targetKey({ namespace, key }: MetafieldTarget) {
  return namespace ? `${namespace}.${key}` : key;
}
