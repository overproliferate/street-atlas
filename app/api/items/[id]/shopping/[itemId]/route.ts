import { requireApiKey } from "@/lib/api-auth";
import { toggleShoppingItem } from "@/lib/item-store";
import { isShoppingStatus } from "@/lib/shopping";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; itemId: string }> },
) {
  const denied = requireApiKey(request);
  if (denied) return denied;
  const { id, itemId } = await context.params;
  if (!id || id.length > 80 || !itemId || itemId.length > 80) {
    return Response.json({ error: "Invalid id." }, { status: 400 });
  }
  let status: "needed" | "got" | "delivered" | undefined;
  try {
    const body = (await request.json()) as { status?: string };
    if (body.status != null) {
      if (!isShoppingStatus(body.status)) {
        return Response.json({ error: "Status must be needed, got, or delivered." }, { status: 400 });
      }
      status = body.status;
    }
  } catch {
    // Empty body toggles to the next shopping status.
  }
  try {
    const item = await toggleShoppingItem(id, itemId, status);
    if (!item) return Response.json({ error: "Item not found." }, { status: 404 });
    return Response.json({ item });
  } catch {
    return Response.json({ error: "Could not update that shopping item." }, { status: 500 });
  }
}
