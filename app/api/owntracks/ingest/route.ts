import { readBasicUsername, readDeviceToken } from "@/lib/api-auth";
import {
  deviceTokenMatches,
  getAllowlistDevice,
  markAllowlistResult,
  recordPendingDevice,
} from "@/lib/allowlist-store";
import { sanitizeDeviceId } from "@/lib/allowlist";
import { upsertDevice } from "@/lib/device-store";
import { applyGpsPing } from "@/lib/mileage-store";
import {
  INGEST_MAX_BYTES,
  ingestEmpty,
  ingestHeaders,
  parseOwnTracksPayload,
} from "@/lib/owntracks";
import {
  INGEST_PREAUTH_LIMIT,
  INGEST_PREAUTH_WINDOW_MS,
  allowRequest,
  hashSecret,
  ingestPeerKey,
} from "@/lib/rate-limit";

export async function GET() {
  return new Response(null, {
    status: 405,
    headers: { ...ingestHeaders(), Allow: "POST" },
  });
}

export async function POST(request: Request) {
  if (!allowRequest(ingestPeerKey(request), INGEST_PREAUTH_LIMIT, INGEST_PREAUTH_WINDOW_MS)) {
    return ingestEmpty(429);
  }

  const length = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(length) && length > INGEST_MAX_BYTES) {
    return ingestEmpty(413);
  }

  let raw = "";
  try {
    raw = await request.text();
  } catch {
    return ingestEmpty(400);
  }
  if (raw.length > INGEST_MAX_BYTES) {
    return ingestEmpty(413);
  }

  let body: unknown;
  try {
    body = raw ? JSON.parse(raw) : null;
  } catch {
    return ingestEmpty(400);
  }

  const parsed = parseOwnTracksPayload(body);
  if (!parsed.ok) {
    return ingestEmpty(400);
  }
  if (parsed.pings.length === 0) {
    return ingestEmpty(200);
  }

  const token = readDeviceToken(request);
  const basicUser = sanitizeDeviceId(readBasicUsername(request));

  for (const ping of parsed.pings) {
    const deviceId = sanitizeDeviceId(ping.deviceId) || sanitizeDeviceId(basicUser);
    if (!deviceId) return ingestEmpty(400);
    const named = { ...ping, deviceId };

    const listed = await getAllowlistDevice(deviceId);
    if (!listed || listed.status === "pending") {
      const pending = await recordPendingDevice(deviceId, named.name, "pending");
      if (!pending) return ingestEmpty(403);
      return ingestEmpty(403);
    }
    if (listed.status === "revoked") {
      await markAllowlistResult(deviceId, "revoked");
      return ingestEmpty(403);
    }
    if (!token || !deviceTokenMatches(token, listed.tokenHash)) {
      await markAllowlistResult(deviceId, "unauthorized");
      return ingestEmpty(401);
    }

    const tokenBucket = `ingest-token:${hashSecret(token).slice(0, 32)}`;
    if (!allowRequest(tokenBucket, 240, 10 * 60 * 1000)) {
      return ingestEmpty(429);
    }

    try {
      await upsertDevice(named);
      await applyGpsPing(named);
      await markAllowlistResult(deviceId, "accepted");
    } catch {
      return ingestEmpty(500);
    }
  }

  return ingestEmpty(200);
}
