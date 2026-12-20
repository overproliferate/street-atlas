import { timingSafeEqual } from "node:crypto";
import { requireIdentity } from "../cursor/identity";

export function readRequestKey(request: Request, allowQuery = false): string {
  const header = request.headers.get("authorization") ?? "";
  if (header.toLowerCase().startsWith("bearer ")) return header.slice(7).trim();
  const headerKey = request.headers.get("x-api-key")?.trim() ?? "";
  if (headerKey) return headerKey;
  if (!allowQuery) return "";
  return new URL(request.url).searchParams.get("key")?.trim() ?? "";
}

export function requireApiKey(request: Request, options?: { allowQuery?: boolean }): Response | null {
  const expected = process.env.STREET_ATLAS_API_KEY?.trim() ?? "";
  if (!expected) {
    return Response.json(
      { error: "This private API needs STREET_ATLAS_API_KEY. The map still works with browser-local pins." },
      { status: 503 },
    );
  }
  const provided = readRequestKey(request, Boolean(options?.allowQuery));
  const left = Buffer.from(provided);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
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
