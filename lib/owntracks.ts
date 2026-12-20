import { parseDevicePing, type DevicePing } from "./devices";

export const INGEST_MAX_BYTES = 32_768;
export const INGEST_MAX_BATCH = 40;

export type IngestParseResult =
  | { ok: true; pings: DevicePing[]; ignored: number }
  | { ok: false; error: string };

export function parseOwnTracksPayload(body: unknown): IngestParseResult {
  const rows = Array.isArray(body) ? body : [body];
  if (rows.length === 0) return { ok: false, error: "Empty payload." };
  if (rows.length > INGEST_MAX_BATCH) return { ok: false, error: "Batch is too large." };
  const pings: DevicePing[] = [];
  let ignored = 0;
  for (const row of rows) {
    if (!row || typeof row !== "object") return { ok: false, error: "Each item must be an object." };
    const record = row as Record<string, unknown>;
    if (record._type != null && record._type !== "location") {
      ignored += 1;
      continue;
    }
    const ping = parseDevicePing({ body: record });
    if (!ping) return { ok: false, error: "Each location needs a device id and valid lat/lng." };
    pings.push(ping);
  }
  return { ok: true, pings, ignored };
}

export function ingestHeaders(): HeadersInit {
  return {
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex, nofollow",
  };
}

export function ingestEmpty(status = 200): Response {
  return new Response("[]", {
    status,
    headers: {
      ...ingestHeaders(),
      "Content-Type": "application/json",
    },
  });
}
