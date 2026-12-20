import { requireViewerOrApiKey } from "@/lib/api-auth";
import { allowRequest, clientKey } from "@/lib/rate-limit";
import { deleteItem, getItem, updateItem } from "@/lib/item-store";
import { sanitizeItemInput } from "@/lib/items";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await requireViewerOrApiKey(request);
  if (denied) return denied;
  if (!allowRequest(`board:${clientKey(request)}`, 40, 60 * 60 * 1000)) {
    return Response.json({ error: "Too many map updates. Try again later." }, { status: 429 });
  }
  const { id } = await context.params;
  if (!id || id.length > 80) return Response.json({ error: "Invalid id." }, { status: 400 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON body required." }, { status: 400 });
  }
  const patch = sanitizeItemInput(body, true);
  if (!patch) return Response.json({ error: "Invalid item patch." }, { status: 400 });
  try {
    const item = await updateItem(id, patch);
    if (!item) return Response.json({ error: "Item not found." }, { status: 404 });
    return Response.json({ item });
  } catch {
    return Response.json({ error: "Could not update that item." }, { status: 500 });
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await requireViewerOrApiKey(request);
  if (denied) return denied;
  if (!allowRequest(`board:${clientKey(request)}`, 40, 60 * 60 * 1000)) {
    return Response.json({ error: "Too many map updates. Try again later." }, { status: 429 });
  }
  const { id } = await context.params;
  if (!id || id.length > 80) return Response.json({ error: "Invalid id." }, { status: 400 });
  try {
    const existing = await getItem(id);
    if (!existing) return Response.json({ error: "Item not found." }, { status: 404 });
    await deleteItem(id);
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: "Could not delete that item." }, { status: 500 });
  }
}
