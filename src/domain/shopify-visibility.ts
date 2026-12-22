export const visibilityPolicies = ['manual', 'follow-prom', 'draft'] as const;
export type VisibilityPolicy = (typeof visibilityPolicies)[number];

export const visibilityLabels: Record<VisibilityPolicy, string> = {
  manual: 'Manage in Shopify',
  'follow-prom': 'Follow Prom visibility',
  draft: 'Keep as drafts',
};

export type PromVisibility = {
  active: boolean;
  status: string;
};

export function isPublicOnProm({ active, status }: PromVisibility) {
  return active && status === 'on_display';
}
