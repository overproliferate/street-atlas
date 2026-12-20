import { parseBias, sanitizeQuery, searchNominatim } from "@/lib/geocode";
import { allowRequest, clientKey } from "@/lib/rate-limit";

export async function GET(request: Request) {
  if (!allowRequest(`search:${clientKey(request)}`, 40, 10 * 60 * 1000)) {
    return Response.json({ error: "Too many searches. Try again in a moment." }, { status: 429 });
  }
  const url = new URL(request.url);
  const query = sanitizeQuery(url.searchParams.get("q"));
  if (!query) {
    return Response.json({ error: "Enter a place, address, or coordinates." }, { status: 400 });
  }

  try {
    const hits = await searchNominatim(
      query,
      parseBias(url.searchParams.get("lat"), url.searchParams.get("lng")),
    );
    return Response.json(
      { hits },
      { headers: { "Cache-Control": "private, max-age=60" } },
    );
  } catch {
    return Response.json({ error: "Search is temporarily unavailable." }, { status: 502 });
  }
}
