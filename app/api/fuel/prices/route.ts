import { requireApiKey } from "@/lib/api-auth";
import { getAreaAverage, listFuelPrices, saveAreaAverage, upsertFuelPrice } from "@/lib/fuel-store";
import { sanitizeAreaAverage, sanitizeFuelPrice } from "@/lib/fuel";
import { allowRequest, clientKey } from "@/lib/rate-limit";

export async function GET(request: Request) {
  const denied = requireApiKey(request, { allowQuery: true });
  if (denied) return denied;
  if (!allowRequest(`fuel-prices:${clientKey(request)}`, 120, 10 * 60 * 1000)) {
    return Response.json({ error: "Too many fuel price reads. Try again in a moment." }, { status: 429 });
  }
  try {
    const [prices, areaAverage] = await Promise.all([listFuelPrices(), getAreaAverage()]);
    return Response.json({ prices, areaAverage }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "Fuel price store unavailable." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const denied = requireApiKey(request, { allowQuery: true });
  if (denied) return denied;
  if (!allowRequest(`fuel-price-write:${clientKey(request)}`, 80, 10 * 60 * 1000)) {
    return Response.json({ error: "Too many fuel price updates. Try again in a moment." }, { status: 429 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON body required." }, { status: 400 });
  }
  const row = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  try {
    if (row.areaAverage != null || row.kind === "area") {
      const average = sanitizeAreaAverage(row);
      if (!average) return Response.json({ error: "A valid area average price is required." }, { status: 400 });
      const saved = await saveAreaAverage(average);
      return Response.json({ areaAverage: saved }, { status: 201 });
    }
    const price = sanitizeFuelPrice({
      ...row,
      id: row.id ?? `${String(row.stationId ?? row.name ?? "station")}-${String(row.grade ?? "regular")}`,
    });
    if (!price) return Response.json({ error: "A station name or id and a real pricePerGallon are required." }, { status: 400 });
    const saved = await upsertFuelPrice(price);
    return Response.json({ price: saved }, { status: 201 });
  } catch {
    return Response.json({ error: "Could not save that fuel price." }, { status: 500 });
  }
}
