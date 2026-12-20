import { parseBias, sanitizeQuery, suggestPhoton } from "@/lib/geocode";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const query = sanitizeQuery(url.searchParams.get("q"));
  if (!query || query.length < 2) {
    return Response.json({ hits: [] });
  }

  try {
    const hits = await suggestPhoton(
      query,
      parseBias(url.searchParams.get("lat"), url.searchParams.get("lng")),
    );
    return Response.json(
      { hits },
      { headers: { "Cache-Control": "private, max-age=60" } },
    );
  } catch {
    return Response.json({ error: "Suggestions are temporarily unavailable." }, { status: 502 });
  }
}
