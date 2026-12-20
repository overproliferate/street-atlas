import { reverseNominatim } from "@/lib/geocode";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const lat = Number(url.searchParams.get("lat"));
  const lng = Number(url.searchParams.get("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return Response.json({ error: "Valid coordinates are required." }, { status: 400 });
  }

  try {
    const address = await reverseNominatim(lat, lng);
    return Response.json(
      { address },
      { headers: { "Cache-Control": "private, max-age=60" } },
    );
  } catch {
    return Response.json({ address: `${lat.toFixed(5)}, ${lng.toFixed(5)}` });
  }
}
