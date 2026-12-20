import type { ItemStatus } from "./items";
import { normalizeBusinessTag, normalizeScope, type Scope } from "./scope";

export const SHOPPING_STATUSES = ["needed", "got", "delivered"] as const;
export type ShoppingStatus = (typeof SHOPPING_STATUSES)[number];

export type ShoppingItem = {
  id: string;
  name: string;
  imageUrl?: string;
  productUrl?: string;
  price?: string;
  quantity?: string;
  notes?: string;
  status: ShoppingStatus;
  markedAt?: string;
  scope: Scope;
  businessTag?: string;
};

export function isShoppingStatus(value: string): value is ShoppingStatus {
  return (SHOPPING_STATUSES as readonly string[]).includes(value);
}

export function safeHttpUrl(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return url.toString().slice(0, 500);
  } catch {
    return "";
  }
}

export function sanitizeShoppingItems(value: unknown): ShoppingItem[] {
  if (!Array.isArray(value)) return [];
  const items: ShoppingItem[] = [];
  for (const row of value) {
    const item = sanitizeShoppingItem(row);
    if (item) items.push(item);
    if (items.length >= 40) break;
  }
  return items;
}

export function sanitizeShoppingItem(value: unknown): ShoppingItem | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const name = String(row.name ?? "").trim().slice(0, 120);
  if (!name) return null;
  const statusRaw = String(row.status ?? "needed");
  const status = isShoppingStatus(statusRaw) ? statusRaw : "needed";
  const imageUrl = safeHttpUrl(row.imageUrl);
  const productUrl = safeHttpUrl(row.productUrl);
  return {
    id: String(row.id ?? crypto.randomUUID()).slice(0, 80),
    name,
    imageUrl: imageUrl || undefined,
    productUrl: productUrl || undefined,
    price: row.price == null || row.price === "" ? undefined : String(row.price).slice(0, 40),
    quantity: row.quantity == null || row.quantity === "" ? undefined : String(row.quantity).slice(0, 40),
    notes: row.notes == null || row.notes === "" ? undefined : String(row.notes).slice(0, 240),
    status,
    markedAt: row.markedAt ? String(row.markedAt).slice(0, 40) : undefined,
    scope: normalizeScope(row.scope),
    businessTag: normalizeBusinessTag(row.businessTag) || undefined,
  };
}

export function shoppingProgress(items: ShoppingItem[] | undefined): { got: number; total: number; label: string } | null {
  const list = items ?? [];
  if (list.length === 0) return null;
  const got = list.filter((item) => item.status === "got" || item.status === "delivered").length;
  return { got, total: list.length, label: `${got}/${list.length} got` };
}

export function statusFromShopping(items: ShoppingItem[], current: ItemStatus): ItemStatus {
  if (items.length === 0) return current;
  const allDone = items.every((item) => item.status === "got" || item.status === "delivered");
  if (allDone) return "done";
  return "todo";
}

export function nextShoppingStatus(status: ShoppingStatus): ShoppingStatus {
  if (status === "needed") return "got";
  if (status === "got") return "delivered";
  return "needed";
}

export function markShoppingItem(items: ShoppingItem[], id: string, status?: ShoppingStatus): ShoppingItem[] {
  return items.map((item) => {
    if (item.id !== id) return item;
    const next = status ?? nextShoppingStatus(item.status);
    return {
      ...item,
      status: next,
      markedAt: next === "needed" ? undefined : new Date().toISOString(),
    };
  });
}

export function createShoppingItem(input: {
  name: string;
  imageUrl?: string;
  productUrl?: string;
  price?: string;
  quantity?: string;
  notes?: string;
  scope?: Scope;
  businessTag?: string;
}): ShoppingItem | null {
  return sanitizeShoppingItem({
    id: crypto.randomUUID(),
    name: input.name,
    imageUrl: input.imageUrl,
    productUrl: input.productUrl,
    price: input.price,
    quantity: input.quantity,
    notes: input.notes,
    status: "needed",
    scope: input.scope,
    businessTag: input.businessTag,
  });
}
