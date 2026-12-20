import { createHash } from "node:crypto";
import { readRequestKey } from "./api-auth";

type Bucket = { stamps: number[]; windowMs: number; touchedAt: number };

const buckets = new Map<string, Bucket>();
export const RATE_LIMIT_MAX_BUCKETS = 4096;
export const INGEST_PREAUTH_LIMIT = 600;
export const INGEST_PREAUTH_WINDOW_MS = 10 * 60 * 1000;

export function hashSecret(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function trustedProxyHops(): number {
  const raw = Number(process.env.STREET_ATLAS_TRUSTED_PROXY_HOPS ?? "0");
  if (!Number.isFinite(raw) || raw < 0) return 0;
  return Math.min(8, Math.floor(raw));
}

export function parseForwardedHops(value: string | null): string[] {
  if (!value) return [];
  return value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

export function peerIp(request: Request): string {
  const hops = parseForwardedHops(request.headers.get("x-forwarded-for"));
  const trusted = trustedProxyHops();
  if (trusted > 0 && hops.length > 0) {
    const index = Math.max(0, hops.length - trusted);
    return hops[index] || hops[hops.length - 1] || "direct";
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (trusted > 0 && realIp) return realIp;
  return "direct";
}

export function ingestPeerKey(request: Request): string {
  return `ingest-ip:${peerIp(request)}`;
}

export function clientKey(request: Request, extras?: { deviceToken?: string }): string {
  const deviceToken = extras?.deviceToken?.trim() ?? "";
  if (deviceToken) return `device:${hashSecret(deviceToken).slice(0, 32)}`;
  const apiKey = readRequestKey(request);
  if (apiKey) return `key:${hashSecret(apiKey).slice(0, 32)}`;
  return `ip:${peerIp(request)}`;
}

function pruneBuckets(now: number): void {
  for (const [key, bucket] of buckets) {
    const recent = bucket.stamps.filter((stamp) => now - stamp < bucket.windowMs);
    if (recent.length === 0) buckets.delete(key);
    else buckets.set(key, { ...bucket, stamps: recent });
  }
  if (buckets.size <= RATE_LIMIT_MAX_BUCKETS) return;
  const oldest = [...buckets.entries()].sort((left, right) => left[1].touchedAt - right[1].touchedAt);
  for (const [key] of oldest.slice(0, buckets.size - RATE_LIMIT_MAX_BUCKETS)) {
    buckets.delete(key);
  }
}

export function allowRequest(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  pruneBuckets(now);
  const current = buckets.get(key);
  const recent = (current?.stamps ?? []).filter((stamp) => now - stamp < windowMs);
  if (recent.length >= limit) {
    buckets.set(key, { stamps: recent, windowMs, touchedAt: now });
    return false;
  }
  recent.push(now);
  buckets.set(key, { stamps: recent, windowMs, touchedAt: now });
  pruneBuckets(now);
  return true;
}

export function rateLimitBucketCount(): number {
  return buckets.size;
}

export function resetRateLimits(): void {
  buckets.clear();
}
