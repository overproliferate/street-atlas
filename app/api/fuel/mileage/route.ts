import { requireViewerOrApiKey } from "@/lib/api-auth";
import { getFuelProfile, saveFuelProfileRow } from "@/lib/fuel-store";
import { sanitizeFuelProfile } from "@/lib/fuel";
import { getMileageSnapshot, resetTripMiles } from "@/lib/mileage-store";
import { allowRequest, clientKey } from "@/lib/rate-limit";

export async function GET(request: Request) {
  const denied = await requireViewerOrApiKey(request);
  if (denied) return denied;
  if (!allowRequest(`mileage:${clientKey(request)}`, 120, 10 * 60 * 1000)) {
    return Response.json({ error: "Too many mileage reads. Try again in a moment." }, { status: 429 });
  }
  try {
    const [mileage, profile] = await Promise.all([getMileageSnapshot(), getFuelProfile()]);
    return Response.json({ mileage, profile }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "Mileage store unavailable." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const denied = await requireViewerOrApiKey(request);
  if (denied) return denied;
  if (!allowRequest(`mileage-write:${clientKey(request)}`, 60, 10 * 60 * 1000)) {
    return Response.json({ error: "Too many mileage updates. Try again in a moment." }, { status: 429 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON body required." }, { status: 400 });
  }
  const row = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  try {
    if (row.resetTrip === true) {
      const mileage = await resetTripMiles();
      return Response.json({ mileage });
    }
    const current = await getFuelProfile();
    const profile = await saveFuelProfileRow(
      sanitizeFuelProfile({
        ...current,
        ...row,
        odometerMiles: row.odometerMiles ?? current.odometerMiles,
        tankPercent: row.tankPercent ?? current.tankPercent,
        gallonsOverride: row.gallonsOverride === undefined ? current.gallonsOverride : row.gallonsOverride,
      }),
    );
    const mileage = await getMileageSnapshot();
    return Response.json({ mileage, profile });
  } catch {
    return Response.json({ error: "Could not update mileage." }, { status: 500 });
  }
}
