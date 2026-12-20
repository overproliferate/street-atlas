import { createHash } from "node:crypto";
import { readRequestKey } from "./api-auth";

const buckets = new Map<string, number[]>();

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

export function clientKey(request: Request, extras?: { deviceToken?: string }): string {
  const deviceToken = extras?.deviceToken?.trim() ?? "";
  if (deviceToken) return `device:${hashSecret(deviceToken).slice(0, 32)}`;
  const apiKey = readRequestKey(request);
  if (apiKey) return `key:${hashSecret(apiKey).slice(0, 32)}`;
  return `ip:${peerIp(request)}`;
}

export function allowRequest(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (buckets.get(key) ?? []).filter((stamp) => now - stamp < windowMs);
  if (recent.length >= limit) {
    buckets.set(key, recent);
    return false;
  }
  recent.push(now);
  buckets.set(key, recent);
  return true;
}

export function resetRateLimits(): void {
  buckets.clear();
}
