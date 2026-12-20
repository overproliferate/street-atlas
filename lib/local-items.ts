import { sanitizeItemInput, type AtlasItem } from "./items";

export const LOCAL_ITEMS_KEY = "street-atlas.items.v1";
export const MAX_LOCAL_ITEMS = 500;

export function loadLocalItems(): AtlasItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_ITEMS_KEY);
    if (!raw) return [];
    return sanitizeItems(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
}

export function saveLocalItems(items: AtlasItem[]): void {
  window.localStorage.setItem(LOCAL_ITEMS_KEY, JSON.stringify(items.slice(0, MAX_LOCAL_ITEMS)));
}

export function sanitizeItems(value: unknown): AtlasItem[] {
  if (!Array.isArray(value)) return [];
  const items: AtlasItem[] = [];
  for (const row of value) {
    const item = sanitizeStoredItem(row);
    if (item) items.push(item);
    if (items.length >= MAX_LOCAL_ITEMS) break;
  }
  return items;
}

export function sanitizeStoredItem(value: unknown): AtlasItem | null {
  const input = sanitizeItemInput(value);
  if (!input?.title || !input.type) return null;
  const now = new Date().toISOString();
  const row = value as Record<string, unknown>;
  return {
    id: input.id || crypto.randomUUID(),
    type: input.type,
    title: input.title,
    address: input.address ?? "",
    lat: input.lat ?? null,
    lng: input.lng ?? null,
    status: input.status ?? "todo",
    statusReason: input.statusReason ?? "",
    requestedBy: input.requestedBy ?? "",
    addedByAgent: input.addedByAgent ?? "",
    itemsToGetOrDo: input.itemsToGetOrDo ?? "",
    dueDate: input.dueDate ?? "",
    notes: input.notes ?? "",
    tags: input.tags ?? [],
    shoppingItems: input.shoppingItems ?? [],
    scope: input.scope ?? "personal",
    businessTag: input.businessTag ?? "",
    createdAt: String(row.createdAt ?? now),
    updatedAt: String(row.updatedAt ?? now),
  };
}

export function mergeItems(server: AtlasItem[], local: AtlasItem[]): AtlasItem[] {
  const byId = new Map<string, AtlasItem>();
  for (const item of local) byId.set(item.id, item);
  for (const item of server) byId.set(item.id, item);
  return [...byId.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function upsertLocalItem(items: AtlasItem[], item: AtlasItem): AtlasItem[] {
  const next = items.filter((row) => row.id !== item.id);
  next.unshift(item);
  return next.slice(0, MAX_LOCAL_ITEMS);
}
