import { requireApiKey, requireViewerOrApiKey } from "@/lib/api-auth";
import { defaultStatus, insertItem, listItems, newItemId } from "@/lib/item-store";
import { ITEM_SCHEMA, sanitizeItemInput, type AtlasItem } from "@/lib/items";
import { allowRequest, clientKey } from "@/lib/rate-limit";

export async function GET(request: Request) {
  const denied = await requireViewerOrApiKey(request);
  if (denied) return denied;
  try {
    const items = await listItems();
    return Response.json(
      { items, schema: ITEM_SCHEMA },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return Response.json(
      { items: [], schema: ITEM_SCHEMA, error: "Item store unavailable." },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}

export async function POST(request: Request) {
  const denied = requireApiKey(request);
  if (denied) return denied;
  if (!allowRequest(`agent:${clientKey(request)}`, 120, 60 * 60 * 1000)) {
    return Response.json({ error: "Too many agent writes. Try again later." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON body required." }, { status: 400 });
  }
  const input = sanitizeItemInput(body);
  if (!input || !input.title || !input.type) {
    return Response.json({ error: "A valid item title and type are required." }, { status: 400 });
  }
  const now = new Date().toISOString();
  const item: AtlasItem = {
    id: input.id || newItemId(),
    type: input.type,
    title: input.title,
    address: input.address ?? "",
    lat: input.lat ?? null,
    lng: input.lng ?? null,
    status: input.status ?? defaultStatus(input.type),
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
    createdAt: now,
    updatedAt: now,
  };
  try {
    const existing = await listItems();
    if (existing.length >= 500) {
      return Response.json({ error: "The shared map is full." }, { status: 409 });
    }
    await insertItem(item);
    return Response.json({ item }, { status: 201 });
  } catch {
    return Response.json({ error: "Could not save that item." }, { status: 500 });
  }
}
