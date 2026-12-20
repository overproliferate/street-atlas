import { timingSafeEqual } from "node:crypto";
import { requireIdentity } from "../cursor/identity";

export function readRequestKey(request: Request): string {
  const header = request.headers.get("authorization") ?? "";
  if (header.toLowerCase().startsWith("bearer ")) return header.slice(7).trim();
  return request.headers.get("x-api-key")?.trim() ?? "";
}

export function secretsEqual(provided: string, expected: string): boolean {
  const left = Buffer.from(provided);
  const right = Buffer.from(expected);
  if (left.length !== right.length) {
    const dummy = Buffer.alloc(right.length);
    if (right.length > 0) timingSafeEqual(dummy, dummy);
    return false;
  }
  if (left.length === 0) return false;
  return timingSafeEqual(left, right);
}

export function requireApiKey(request: Request): Response | null {
  const expected = process.env.STREET_ATLAS_API_KEY?.trim() ?? "";
  if (!expected) {
    return Response.json(
      { error: "This private API needs STREET_ATLAS_API_KEY. The map still works with browser-local pins." },
      { status: 503 },
    );
  }
  if (!secretsEqual(readRequestKey(request), expected)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}

export async function requireViewerOrApiKey(request: Request): Promise<Response | null> {
  if (readRequestKey(request)) return requireApiKey(request);
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  return null;
}

export function readDeviceToken(request: Request): string {
  const headerToken = request.headers.get("x-device-token")?.trim() ?? "";
  if (headerToken) return headerToken;
  const header = request.headers.get("authorization") ?? "";
  if (header.toLowerCase().startsWith("bearer ")) return header.slice(7).trim();
  if (header.toLowerCase().startsWith("basic ")) {
    try {
      const decoded = Buffer.from(header.slice(6).trim(), "base64").toString("utf8");
      const split = decoded.indexOf(":");
      if (split === -1) return decoded.trim();
      const password = decoded.slice(split + 1).trim();
      return password || decoded.slice(0, split).trim();
    } catch {
      return "";
    }
  }
  return "";
}

export function readBasicUsername(request: Request): string {
  const header = request.headers.get("authorization") ?? "";
  if (!header.toLowerCase().startsWith("basic ")) return "";
  try {
    const decoded = Buffer.from(header.slice(6).trim(), "base64").toString("utf8");
    const split = decoded.indexOf(":");
    return (split === -1 ? decoded : decoded.slice(0, split)).trim();
  } catch {
    return "";
  }
}
