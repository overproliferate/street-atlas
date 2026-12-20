import { requireApiKey } from "@/lib/api-auth";
import { allowRequest, clientKey } from "@/lib/rate-limit";
import { insertTrip, listTrips } from "@/lib/trip-store";
import { sanitizeTrip } from "@/lib/trips";

export async function GET(request: Request) {
  const denied = requireApiKey(request, { allowQuery: true });
  if (denied) return denied;
  if (!allowRequest(`trips:${clientKey(request)}`, 120, 10 * 60 * 1000)) {
    return Response.json({ error: "Too many trip reads. Try again in a moment." }, { status: 429 });
  }
  try {
    const trips = await listTrips();
    return Response.json({ trips }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "Trip store unavailable." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const denied = requireApiKey(request, { allowQuery: true });
  if (denied) return denied;
  if (!allowRequest(`trip-write:${clientKey(request)}`, 80, 10 * 60 * 1000)) {
    return Response.json({ error: "Too many trip writes. Try again in a moment." }, { status: 429 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON body required." }, { status: 400 });
  }
  const trip = sanitizeTrip(body);
  if (!trip) {
    return Response.json({ error: "A destination name and numeric trip values are required." }, { status: 400 });
  }
  try {
    const existing = await listTrips();
    if (existing.length >= 2000) {
      return Response.json({ error: "The trip log is full." }, { status: 409 });
    }
    const saved = await insertTrip({ ...trip, id: trip.id || crypto.randomUUID() });
    return Response.json({ trip: saved }, { status: 201 });
  } catch {
    return Response.json({ error: "Could not save that trip." }, { status: 500 });
  }
}
