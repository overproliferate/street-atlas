import { sql } from "./db";
import { rowToItem, type AtlasItem, type ItemStatus, type ItemType } from "./items";
import { markShoppingItem, statusFromShopping, type ShoppingStatus } from "./shopping";

type ItemRow = Parameters<typeof rowToItem>[0];

const ITEM_COLUMNS = `id, type, title, address, lat, lng, status, status_reason, requested_by, added_by_agent,
            items_to_get_or_do, due_date, notes, tags, shopping_items, scope, business_tag, created_at, updated_at`;

export async function listItems(): Promise<AtlasItem[]> {
  const rows = await sql<ItemRow>(
    `select ${ITEM_COLUMNS}
     from items
     order by updated_at desc
     limit 500`,
  );
  return rows.map(rowToItem);
}

export async function getItem(id: string): Promise<AtlasItem | null> {
  const rows = await sql<ItemRow>(`select ${ITEM_COLUMNS} from items where id = $1`, [id]);
  return rows[0] ? rowToItem(rows[0]) : null;
}

export async function insertItem(item: AtlasItem): Promise<AtlasItem> {
  await sql(
    `insert into items (
      id, type, title, address, lat, lng, status, status_reason, requested_by, added_by_agent,
      items_to_get_or_do, due_date, notes, tags, shopping_items, scope, business_tag, created_at, updated_at
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
    [
      item.id,
      item.type,
      item.title,
      item.address,
      item.lat,
      item.lng,
      item.status,
      item.statusReason,
      item.requestedBy,
      item.addedByAgent,
      item.itemsToGetOrDo,
      item.dueDate,
      item.notes,
      JSON.stringify(item.tags),
      JSON.stringify(item.shoppingItems ?? []),
      item.scope ?? "personal",
      item.businessTag ?? "",
      item.createdAt,
      item.updatedAt,
    ],
  );
  return item;
}

export async function updateItem(id: string, patch: Partial<AtlasItem>): Promise<AtlasItem | null> {
  const current = await getItem(id);
  if (!current) return null;
  const shoppingItems = patch.shoppingItems ?? current.shoppingItems ?? [];
  const next: AtlasItem = {
    ...current,
    ...patch,
    shoppingItems,
    status: shoppingItems.length > 0 ? statusFromShopping(shoppingItems, patch.status ?? current.status) : (patch.status ?? current.status),
    id: current.id,
    updatedAt: new Date().toISOString(),
  };
  await sql(
    `update items set
      type = $2, title = $3, address = $4, lat = $5, lng = $6, status = $7, status_reason = $8,
      requested_by = $9, added_by_agent = $10, items_to_get_or_do = $11, due_date = $12,
      notes = $13, tags = $14, shopping_items = $15, scope = $16, business_tag = $17, updated_at = $18
     where id = $1`,
    [
      id,
      next.type,
      next.title,
      next.address,
      next.lat,
      next.lng,
      next.status,
      next.statusReason,
      next.requestedBy,
      next.addedByAgent,
      next.itemsToGetOrDo,
      next.dueDate,
      next.notes,
      JSON.stringify(next.tags),
      JSON.stringify(next.shoppingItems),
      next.scope ?? "personal",
      next.businessTag ?? "",
      next.updatedAt,
    ],
  );
  return next;
}

export async function deleteItem(id: string): Promise<boolean> {
  const rows = await sql<{ id: string }>("delete from items where id = $1 returning id", [id]);
  return rows.length > 0;
}

export async function toggleShoppingItem(
  id: string,
  shoppingId: string,
  status?: ShoppingStatus,
): Promise<AtlasItem | null> {
  const current = await getItem(id);
  if (!current) return null;
  if (!current.shoppingItems.some((item) => item.id === shoppingId)) return null;
  return updateItem(id, { shoppingItems: markShoppingItem(current.shoppingItems, shoppingId, status) });
}

export function newItemId(): string {
  return crypto.randomUUID();
}

export function defaultStatus(type: ItemType): ItemStatus {
  if (type === "shop") return "unchecked";
  return "todo";
}
