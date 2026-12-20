import { requireApiKey } from "@/lib/api-auth";
import { upsertDevice } from "@/lib/device-store";
import { parseDevicePing } from "@/lib/devices";
import { applyGpsPing } from "@/lib/mileage-store";
import { allowRequest, clientKey } from "@/lib/rate-limit";

async function handlePing(request: Request) {
  const denied = requireApiKey(request);
  if (denied) return denied;
  if (!allowRequest(`ping:${clientKey(request)}`, 240, 10 * 60 * 1000)) {
    return Response.json({ error: "Too many device pings. Try again in a moment." }, { status: 429 });
  }

  const url = new URL(request.url);
  let body: unknown;
  if (request.method !== "GET") {
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      try {
        body = await request.json();
      } catch {
        return Response.json({ error: "JSON body required." }, { status: 400 });
      }
    }
  }

  const ping = parseDevicePing({ query: url.searchParams, body });
  if (!ping) {
    return Response.json({ error: "A device id and valid lat/lng are required." }, { status: 400 });
  }
  try {
    const device = await upsertDevice(ping);
    await applyGpsPing(ping);
    return Response.json({ device });
  } catch {
    return Response.json({ error: "Could not store that device ping." }, { status: 500 });
  }
}

export async function GET(request: Request) {
  return handlePing(request);
}

export async function POST(request: Request) {
  return handlePing(request);
}
