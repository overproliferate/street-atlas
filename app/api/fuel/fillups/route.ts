import { requireViewerOrApiKey } from "@/lib/api-auth";
import { listFillUps, recordFillUp, resetMpgCalibration } from "@/lib/fillup-store";
import { allowRequest, clientKey } from "@/lib/rate-limit";

export async function GET(request: Request) {
  const denied = await requireViewerOrApiKey(request);
  if (denied) return denied;
  if (!allowRequest(`fillups:${clientKey(request)}`, 120, 10 * 60 * 1000)) {
    return Response.json({ error: "Too many fill-up reads. Try again in a moment." }, { status: 429 });
  }
  try {
    const fillUps = await listFillUps();
    return Response.json({ fillUps }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "Fill-up store unavailable." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const denied = await requireViewerOrApiKey(request);
  if (denied) return denied;
  if (!allowRequest(`fillup-write:${clientKey(request)}`, 40, 10 * 60 * 1000)) {
    return Response.json({ error: "Too many fill-up writes. Try again in a moment." }, { status: 429 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON body required." }, { status: 400 });
  }
  const row = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  try {
    if (row.resetMpg === true) {
      const reset = await resetMpgCalibration();
      return Response.json(reset);
    }
    const saved = await recordFillUp(row);
    return Response.json(saved, { status: 201 });
  } catch {
    return Response.json({ error: "Could not save that fill-up." }, { status: 500 });
  }
}
