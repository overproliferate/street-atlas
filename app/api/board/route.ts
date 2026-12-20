import { requireViewerOrApiKey } from "@/lib/api-auth";
import { allowRequest, clientKey } from "@/lib/rate-limit";
import { defaultStatus, insertItem, listItems, newItemId } from "@/lib/item-store";
import { sanitizeItemInput, type AtlasItem } from "@/lib/items";

export async function POST(request: Request) {
  const denied = await requireViewerOrApiKey(request);
  if (denied) return denied;
  if (!allowRequest(`board:${clientKey(request)}`, 40, 60 * 60 * 1000)) {
    return Response.json({ error: "Too many map updates. Try again later." }, { status: 429 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON body required." }, { status: 400 });
  }
  const input = sanitizeItemInput(body);
  if (!input?.title || !input.type) {
    return Response.json({ error: "A valid item title and type are required." }, { status: 400 });
  }
  try {
    const existing = await listItems();
    if (existing.length >= 500) {
      return Response.json({ error: "The shared map is full." }, { status: 409 });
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
    await insertItem(item);
    return Response.json({ item }, { status: 201 });
  } catch {
    return Response.json({ error: "Could not save that item." }, { status: 500 });
  }
}
