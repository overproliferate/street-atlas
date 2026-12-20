import { requireViewerOrApiKey } from "@/lib/api-auth";
import { insertItem, newItemId } from "@/lib/item-store";
import { sanitizeItemInput, type AtlasItem } from "@/lib/items";
import { sanitizeShoppingItems } from "@/lib/shopping";

const hits = new Map<string, number[]>();

function clientKey(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}

function allow(key: string): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((stamp) => now - stamp < 60 * 60 * 1000);
  if (recent.length >= 8) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}

export async function POST(request: Request) {
  const denied = await requireViewerOrApiKey(request);
  if (denied) return denied;
  if (!allow(clientKey(request))) {
    return Response.json({ error: "Too many requests. Try again later." }, { status: 429 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON body required." }, { status: 400 });
  }
  const input = sanitizeItemInput({
    ...(typeof body === "object" && body ? body : {}),
    type: "inner_circle",
    status: "todo",
  });
  if (!input?.title || !input.requestedBy || !input.itemsToGetOrDo) {
    return Response.json(
      { error: "Name, location title, and what you need are required." },
      { status: 400 },
    );
  }
  if (input.lat == null || input.lng == null) {
    return Response.json({ error: "Pick a map location or a searchable address." }, { status: 400 });
  }
  const now = new Date().toISOString();
  const item: AtlasItem = {
    id: newItemId(),
    type: "inner_circle",
    title: input.title,
    address: input.address ?? "",
    lat: input.lat,
    lng: input.lng,
    status: "todo",
    statusReason: "",
    requestedBy: input.requestedBy,
    addedByAgent: "",
    itemsToGetOrDo: input.itemsToGetOrDo,
    dueDate: input.dueDate ?? "",
    notes: input.notes ?? "",
    tags: ["inner-circle"],
    scope: input.scope ?? "personal",
    businessTag: input.businessTag ?? "",
    shoppingItems: sanitizeShoppingItems(
      (input.itemsToGetOrDo ?? "")
        .split(/[\n,;]/)
        .map((name) => name.trim())
        .filter(Boolean)
        .map((name) => ({
          name,
          status: "needed",
          scope: input.scope ?? "personal",
          businessTag: input.businessTag ?? "",
        })),
    ),
    createdAt: now,
    updatedAt: now,
  };
  try {
    await insertItem(item);
    return Response.json({ item }, { status: 201 });
  } catch {
    return Response.json({ error: "Could not save that request." }, { status: 500 });
  }
}
