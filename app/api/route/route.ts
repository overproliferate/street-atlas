import { allowRequest, clientKey } from "@/lib/rate-limit";

type RouteMode = "driving" | "foot";

function parseCoord(value: string | null): number | null {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export async function GET(request: Request) {
  if (!allowRequest(`route:${clientKey(request)}`, 240, 10 * 60 * 1000)) {
    return Response.json({ error: "Too many route requests. Try again in a moment." }, { status: 429 });
  }
  const url = new URL(request.url);
  const modeRaw = url.searchParams.get("mode") === "walking" ? "foot" : "driving";
  const mode: RouteMode = modeRaw;
  const fromLat = parseCoord(url.searchParams.get("fromLat"));
  const fromLng = parseCoord(url.searchParams.get("fromLng"));
  const toLat = parseCoord(url.searchParams.get("toLat"));
  const toLng = parseCoord(url.searchParams.get("toLng"));
  if (
    fromLat == null ||
    fromLng == null ||
    toLat == null ||
    toLng == null ||
    Math.abs(fromLat) > 90 ||
    Math.abs(toLat) > 90 ||
    Math.abs(fromLng) > 180 ||
    Math.abs(toLng) > 180
  ) {
    return Response.json({ error: "Valid from and to coordinates are required." }, { status: 400 });
  }

  const router = mode === "foot" ? "routed-foot" : "routed-car";
  const endpoint = `https://routing.openstreetmap.de/${router}/route/v1/${mode}/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson&steps=true`;
  try {
    const response = await fetch(endpoint, {
      headers: { Accept: "application/json", "User-Agent": "StreetAtlas/1.0 (route planner)" },
      cache: "no-store",
    });
    if (response.status === 429) {
      return Response.json({ error: "Routing is rate-limited. Try again in a moment." }, { status: 429 });
    }
    if (!response.ok) {
      return Response.json({ error: "Routing is temporarily unavailable." }, { status: 502 });
    }
    const body = (await response.json()) as {
      code?: string;
      routes?: Array<{
        distance?: number;
        duration?: number;
        geometry?: { coordinates?: [number, number][] };
        legs?: Array<{
          steps?: Array<{
            name?: string;
            distance?: number;
            duration?: number;
            maneuver?: { instruction?: string; type?: string; modifier?: string; location?: [number, number] };
          }>;
        }>;
      }>;
    };
    const route = body.routes?.[0];
    if (body.code !== "Ok" || !route?.geometry?.coordinates?.length) {
      return Response.json({ error: "No route found between those points." }, { status: 404 });
    }
    const steps = (route.legs ?? []).flatMap((leg) =>
      (leg.steps ?? []).map((step) => ({
        instruction: stepInstruction(step),
        name: step.name || "",
        distance: step.distance ?? 0,
        duration: step.duration ?? 0,
        lng: step.maneuver?.location?.[0] ?? null,
        lat: step.maneuver?.location?.[1] ?? null,
      })),
    );
    return Response.json({
      mode: mode === "foot" ? "walking" : "driving",
      distanceMeters: route.distance ?? 0,
      durationSeconds: route.duration ?? 0,
      coordinates: route.geometry.coordinates,
      steps,
    });
  } catch {
    return Response.json({ error: "Routing is temporarily unavailable." }, { status: 502 });
  }
}

function stepInstruction(step: {
  name?: string;
  maneuver?: { instruction?: string; type?: string; modifier?: string };
}): string {
  if (step.maneuver?.instruction) return step.maneuver.instruction;
  const type = step.maneuver?.type ?? "continue";
  const modifier = step.maneuver?.modifier ? ` ${step.maneuver.modifier}` : "";
  const road = step.name ? ` onto ${step.name}` : "";
  if (type === "depart") return `Start${road}`;
  if (type === "arrive") return "Arrive at the destination";
  return `${type}${modifier}${road}`.replace(/^\w/, (letter) => letter.toUpperCase());
}
