export const SCOPES = ["personal", "business"] as const;
export type Scope = (typeof SCOPES)[number];
export type ScopeFilter = "all" | Scope;

export const BUSINESS_TAGS = ["OCS", "Buyerside", "AB", "Proliferate"] as const;

export const BUSINESS_TAG_LABELS: Record<(typeof BUSINESS_TAGS)[number], string> = {
  OCS: "Off Camera Studio",
  Buyerside: "Buyerside",
  AB: "AethelBio",
  Proliferate: "Overproliferate",
};

export function normalizeScope(value: unknown): Scope {
  return value === "business" ? "business" : "personal";
}

export function normalizeBusinessTag(value: unknown): string {
  return String(value ?? "").trim().slice(0, 80);
}

export function matchesScope(scope: unknown, filter: ScopeFilter): boolean {
  if (filter === "all") return true;
  return normalizeScope(scope) === filter;
}

export function locationVisible(
  scope: unknown,
  shoppingItems: Array<{ scope?: unknown }> | undefined,
  filter: ScopeFilter,
): boolean {
  if (filter === "all") return true;
  if (matchesScope(scope, filter)) return true;
  return (shoppingItems ?? []).some((item) => matchesScope(item.scope, filter));
}
