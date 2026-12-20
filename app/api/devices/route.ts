import { requireApiKey } from "@/lib/api-auth";
import { listDevices } from "@/lib/device-store";
import { allowRequest, clientKey } from "@/lib/rate-limit";

export async function GET(request: Request) {
  const denied = requireApiKey(request, { allowQuery: true });
  if (denied) return denied;
  if (!allowRequest(`devices:${clientKey(request)}`, 120, 10 * 60 * 1000)) {
    return Response.json({ error: "Too many device reads. Try again in a moment." }, { status: 429 });
  }
  try {
    const devices = await listDevices();
    return Response.json(
      { devices },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return Response.json({ error: "Device store unavailable." }, { status: 500 });
  }
}
