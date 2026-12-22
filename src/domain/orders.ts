export function isCashOnDelivery(
  gateways: string[] | null | undefined,
  configured: string[],
) {
  const normalized = (name: string) =>
    name.trim().normalize('NFC').toLowerCase();
  const actual = new Set((gateways ?? []).map(normalized).filter(Boolean));

  return (
    actual.size === 1 && configured.some((name) => actual.has(normalized(name)))
  );
}

export class OrderBlocked extends Error {}
