import { requireViewerOrApiKey } from "@/lib/api-auth";
import { sanitizeDeviceId } from "@/lib/allowlist";
import { approveDevice, listAllowlist, revokeDevice } from "@/lib/allowlist-store";
import { allowRequest, clientKey } from "@/lib/rate-limit";

export async function GET(request: Request) {
  const denied = await requireViewerOrApiKey(request);
  if (denied) return denied;
  if (!allowRequest(`allowlist:${clientKey(request)}`, 120, 10 * 60 * 1000)) {
    return Response.json({ error: "Too many allowlist reads. Try again in a moment." }, { status: 429 });
  }
  try {
    const devices = await listAllowlist();
    return Response.json({ devices }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "Allowlist unavailable." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const denied = await requireViewerOrApiKey(request);
  if (denied) return denied;
  if (!allowRequest(`allowlist-write:${clientKey(request)}`, 40, 10 * 60 * 1000)) {
    return Response.json({ error: "Too many allowlist updates. Try again in a moment." }, { status: 429 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON body required." }, { status: 400 });
  }
  const row = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const deviceId = sanitizeDeviceId(row.deviceId);
  const action = String(row.action ?? "approve");
  if (!deviceId) return Response.json({ error: "A device id is required." }, { status: 400 });
  try {
    if (action === "revoke") {
      const device = await revokeDevice(deviceId);
      if (!device) return Response.json({ error: "Device not found." }, { status: 404 });
      return Response.json({ device });
    }
    const approved = await approveDevice(deviceId, row.name ? String(row.name) : undefined);
    return Response.json({ device: approved.device, token: approved.token });
  } catch {
    return Response.json({ error: "Could not update that device." }, { status: 500 });
  }
}
