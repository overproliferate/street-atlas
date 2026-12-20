import { requireApiKey } from "@/lib/api-auth";
import { getFuelProfile, saveFuelProfileRow } from "@/lib/fuel-store";
import { sanitizeFuelProfile } from "@/lib/fuel";
import { allowRequest, clientKey } from "@/lib/rate-limit";

export async function GET(request: Request) {
  const denied = requireApiKey(request, { allowQuery: true });
  if (denied) return denied;
  if (!allowRequest(`fuel:${clientKey(request)}`, 120, 10 * 60 * 1000)) {
    return Response.json({ error: "Too many fuel reads. Try again in a moment." }, { status: 429 });
  }
  try {
    const profile = await getFuelProfile();
    return Response.json({ profile }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "Fuel profile store unavailable." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const denied = requireApiKey(request, { allowQuery: true });
  if (denied) return denied;
  if (!allowRequest(`fuel-write:${clientKey(request)}`, 60, 10 * 60 * 1000)) {
    return Response.json({ error: "Too many fuel updates. Try again in a moment." }, { status: 429 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON body required." }, { status: 400 });
  }
  try {
    const profile = await saveFuelProfileRow(sanitizeFuelProfile(body));
    return Response.json({ profile });
  } catch {
    return Response.json({ error: "Could not save the fuel profile." }, { status: 500 });
  }
}
