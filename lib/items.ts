import { normalizeBusinessTag, normalizeScope, type Scope } from "./scope";
import { sanitizeShoppingItems, statusFromShopping, type ShoppingItem } from "./shopping";

export const ITEM_TYPES = ["task", "inner_circle", "calendar", "shop", "pin"] as const;
export const ITEM_STATUSES = ["todo", "passed", "failed", "done", "unchecked"] as const;

export type ItemType = (typeof ITEM_TYPES)[number];
export type ItemStatus = (typeof ITEM_STATUSES)[number];
export type { ShoppingItem };

export type AtlasItem = {
  id: string;
  type: ItemType;
  title: string;
  address: string;
  lat: number | null;
  lng: number | null;
  status: ItemStatus;
  statusReason: string;
  requestedBy: string;
  addedByAgent: string;
  itemsToGetOrDo: string;
  dueDate: string;
  notes: string;
  tags: string[];
  shoppingItems: ShoppingItem[];
  scope: Scope;
  businessTag: string;
  createdAt: string;
  updatedAt: string;
};

export const ITEM_SCHEMA = {
  id: "string",
  type: "task | inner_circle | calendar | shop | pin",
  title: "string",
  address: "string",
  lat: "number",
  lng: "number",
  status: "todo | passed | failed | done | unchecked",
  statusReason: "string",
  requestedBy: "string",
  addedByAgent: "string",
  itemsToGetOrDo: "string",
  dueDate: "ISO date or datetime",
  notes: "string",
  tags: "string[]",
  scope: "personal | business",
  businessTag: "string",
  shoppingItems:
    '{ id, name, imageUrl?, productUrl?, price?, quantity?, notes?, status: "needed" | "got" | "delivered", markedAt?, scope: "personal" | "business", businessTag? }[]',
  createdAt: "ISO datetime",
  updatedAt: "ISO datetime",
} as const;

type ItemRow = {
  id: string;
  type: string;
  title: string;
  address: string;
  lat: number | string | null;
  lng: number | string | null;
  status: string;
  status_reason: string;
  requested_by: string;
  added_by_agent: string;
  items_to_get_or_do: string;
  due_date: string;
  notes: string;
  tags: string;
  shopping_items?: string;
  scope?: string;
  business_tag?: string;
  created_at: string | Date;
  updated_at: string | Date;
};

export function isItemType(value: string): value is ItemType {
  return (ITEM_TYPES as readonly string[]).includes(value);
}

export function isItemStatus(value: string): value is ItemStatus {
  return (ITEM_STATUSES as readonly string[]).includes(value);
}

export function rowToItem(row: ItemRow): AtlasItem {
  let tags: string[] = [];
  try {
    const parsed = JSON.parse(row.tags) as unknown;
    if (Array.isArray(parsed)) tags = parsed.map((tag) => String(tag)).slice(0, 16);
  } catch {
    tags = [];
  }
  let shoppingItems: ShoppingItem[] = [];
  try {
    shoppingItems = sanitizeShoppingItems(JSON.parse(row.shopping_items || "[]") as unknown);
  } catch {
    shoppingItems = [];
  }
  return {
    id: row.id,
    type: isItemType(row.type) ? row.type : "pin",
    title: row.title,
    address: row.address,
    lat: row.lat == null ? null : Number(row.lat),
    lng: row.lng == null ? null : Number(row.lng),
    status: isItemStatus(row.status) ? row.status : "todo",
    statusReason: row.status_reason,
    requestedBy: row.requested_by,
    addedByAgent: row.added_by_agent,
    itemsToGetOrDo: row.items_to_get_or_do,
    dueDate: row.due_date,
    notes: row.notes,
    tags,
    shoppingItems,
    scope: normalizeScope(row.scope),
    businessTag: normalizeBusinessTag(row.business_tag),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export function sanitizeItemInput(value: unknown, partial = false): Partial<AtlasItem> | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const next: Partial<AtlasItem> = {};

  if (!partial || row.type != null) {
    const type = String(row.type ?? "pin");
    if (!isItemType(type)) return null;
    next.type = type;
  }
  if (!partial || row.title != null) {
    const title = String(row.title ?? "").trim().slice(0, 160);
    if (!title) return null;
    next.title = title;
  }
  if (row.address != null) next.address = String(row.address).slice(0, 240);
  if (row.lat != null || row.lng != null || !partial) {
    const lat = row.lat == null || row.lat === "" ? null : Number(row.lat);
    const lng = row.lng == null || row.lng === "" ? null : Number(row.lng);
    if (lat != null && (!Number.isFinite(lat) || Math.abs(lat) > 90)) return null;
    if (lng != null && (!Number.isFinite(lng) || Math.abs(lng) > 180)) return null;
    next.lat = lat;
    next.lng = lng;
  }
  if (row.status != null) {
    const status = String(row.status);
    if (!isItemStatus(status)) return null;
    next.status = status;
  } else if (!partial) {
    next.status = "todo";
  }
  if (row.statusReason != null) next.statusReason = String(row.statusReason).slice(0, 500);
  if (row.requestedBy != null) next.requestedBy = String(row.requestedBy).slice(0, 80);
  if (row.addedByAgent != null) next.addedByAgent = String(row.addedByAgent).slice(0, 80);
  if (row.itemsToGetOrDo != null) next.itemsToGetOrDo = String(row.itemsToGetOrDo).slice(0, 1000);
  if (row.dueDate != null) next.dueDate = String(row.dueDate).slice(0, 40);
  if (row.notes != null) next.notes = String(row.notes).slice(0, 2000);
  if (row.tags != null) {
    next.tags = Array.isArray(row.tags)
      ? row.tags.map((tag) => String(tag).trim()).filter(Boolean).slice(0, 16)
      : String(row.tags)
          .split(/[;,]/)
          .map((tag) => tag.trim())
          .filter(Boolean)
          .slice(0, 16);
  }
  if (row.shoppingItems != null) next.shoppingItems = sanitizeShoppingItems(row.shoppingItems);
  else if (!partial) next.shoppingItems = [];
  if (row.scope != null || !partial) next.scope = normalizeScope(row.scope);
  if (row.businessTag != null || !partial) next.businessTag = normalizeBusinessTag(row.businessTag);
  if (next.shoppingItems && next.shoppingItems.length > 0) {
    next.status = statusFromShopping(next.shoppingItems, next.status ?? "todo");
  }
  if (row.id != null) next.id = String(row.id).slice(0, 80);
  return next;
}
