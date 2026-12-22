import {
  characteristicValues,
  vendorTarget,
  type CharacteristicMapping,
  type MappedType,
  type MetafieldTarget,
} from '../../domain/characteristic-mapping';
import type { PromCharacteristics } from '../../domain/prom-characteristics';

export interface ProductCharacteristics {
  sku: string;
  characteristics: PromCharacteristics | null;
}

export interface CharacteristicsField extends MetafieldTarget {
  type: MappedType;
  value: string;
}

const weightUnits = new Map([
  ...['г', 'гр', 'g', 'gram', 'grams'].map((unit) => [unit, 'grams'] as const),
  ...['кг', 'kg', 'kilogram', 'kilograms'].map(
    (unit) => [unit, 'kilograms'] as const,
  ),
  ['ounces', 'ounces'],
  ['pounds', 'pounds'],
]);
const volumeUnits = new Map([
  ...['мл', 'ml', 'milliliter', 'milliliters'].map(
    (unit) => [unit, 'milliliters'] as const,
  ),
  ...['л', 'l', 'liter', 'liters'].map((unit) => [unit, 'liters'] as const),
  ['cl', 'centiliters'],
  ['centiliters', 'centiliters'],
]);
const booleans = new Map([
  ...['так', 'да', 'yes', 'true', '1'].map((value) => [value, 'true'] as const),
  ...['ні', 'нет', 'no', 'false', '0'].map(
    (value) => [value, 'false'] as const,
  ),
]);

function measured(
  text: string,
  unit: string | null,
  kind: 'volume' | 'weight',
  defaultUnit: string | null,
) {
  const parsed = text.match(/^\s*(\d+(?:[.,]\d+)?)\s*([^\d]*)$/u);
  if (!parsed?.[1]) {
    return null;
  }

  const value = Number(parsed[1].replace(',', '.'));
  const symbol = (unit || parsed[2]?.trim() || defaultUnit || '')
    .toLowerCase()
    .replace(/[.\s]/gu, '');
  const normalized = (kind === 'weight' ? weightUnits : volumeUnits).get(
    symbol,
  );

  return Number.isFinite(value) && value > 0 && normalized
    ? JSON.stringify({ value, unit: normalized })
    : null;
}

function convert(
  source: ReturnType<typeof characteristicValues>[number],
  mapping: CharacteristicMapping,
) {
  const { value, unit } = source;
  switch (mapping.type) {
    case 'boolean':
      return booleans.get(value.trim().toLowerCase()) ?? null;
    case 'weight':
    case 'volume':
      return measured(value, unit, mapping.type, mapping.defaultUnit);
    case 'number_integer':
    case 'number_decimal': {
      const number = value.trim().replace(',', '.');
      if (!/^-?\d+(?:\.\d+)?$/u.test(number)) {
        return null;
      }

      const parsed = Number(number);

      return Number.isFinite(parsed) &&
        (mapping.type === 'number_decimal' || Number.isSafeInteger(parsed))
        ? mapping.type === 'number_integer'
          ? String(parsed)
          : number
        : null;
    }

    case 'list.single_line_text_field': {
      const values = [
        ...new Set(
          value
            .split('|')
            .map((part) => part.trim().replace(/\s+/gu, ' '))
            .filter(Boolean),
        ),
      ].sort();

      return values.length ? JSON.stringify(values) : null;
    }

    case 'json':
      return JSON.stringify({ name: source.label, value, unit });
    case 'url': {
      const url = URL.canParse(value) ? new URL(value) : null;

      return url && ['https:', 'http:'].includes(url.protocol)
        ? url.href
        : null;
    }

    case 'multi_line_text_field':
      return value.trim() || null;
    case 'single_line_text_field':
      return (
        value
          .trim()
          .replace(/\s*\|\s*/gu, ', ')
          .replace(/\s+/gu, ' ') || null
      );
  }
}

export function characteristicsFields(
  products: ProductCharacteristics[],
  mappings: CharacteristicMapping[],
) {
  const sources = products.map(({ characteristics }) =>
    characteristics ? characteristicValues(characteristics) : [],
  );
  const fields: CharacteristicsField[] = [];
  let vendor: string | null = null;
  for (const mapping of mappings) {
    const values = sources.map((entries) => {
      const matching = entries.filter(({ key }) => key === mapping.sourceKey);
      const converted = new Set(
        matching.map((source) => convert(source, mapping)),
      );

      return converted.size === 1 ? [...converted][0] : null;
    });
    const [value] = values;
    if (!value || !values.every((other) => other === value)) {
      continue;
    }

    if (
      mapping.namespace === vendorTarget.namespace &&
      mapping.key === vendorTarget.key
    ) {
      vendor = value;
    } else {
      fields.push({
        namespace: mapping.namespace,
        key: mapping.key,
        type: mapping.type,
        value,
      });
    }
  }

  return { vendor, fields };
}
