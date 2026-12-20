export const DEVICE_STATUSES = ["pending", "approved", "revoked"] as const;
export type DeviceStatus = (typeof DEVICE_STATUSES)[number];

export type AllowlistDevice = {
  deviceId: string;
  name: string;
  status: DeviceStatus;
  tokenHint: string;
  lastSeen: string | null;
  lastResult: string;
  createdAt: string;
  approvedAt: string | null;
  revokedAt: string | null;
};

export function isDeviceStatus(value: string): value is DeviceStatus {
  return (DEVICE_STATUSES as readonly string[]).includes(value);
}

export function sanitizeDeviceId(value: unknown): string {
  return String(value ?? "")
    .trim()
    .replace(/[^a-zA-Z0-9._:-]/g, "")
    .slice(0, 80);
}

export function tokenHint(token: string): string {
  const trimmed = token.trim();
  if (trimmed.length < 4) return "****";
  return trimmed.slice(-4);
}
