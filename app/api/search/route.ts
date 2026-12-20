import { parseBias, sanitizeQuery, searchNominatim } from "@/lib/geocode";

export async function GET(request: Request) {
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
