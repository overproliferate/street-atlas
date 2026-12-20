import { randomBytes } from "node:crypto";
import { sql } from "./db";
import { hashSecret } from "./rate-limit";
import { secretsEqual } from "./api-auth";
import {
  isDeviceStatus,
  sanitizeDeviceId,
  tokenHint,
  type AllowlistDevice,
  type DeviceStatus,
} from "./allowlist";

type AllowlistRow = {
  device_id: string;
  name: string;
  status: string;
  token_hash: string;
  token_hint: string;
  last_seen: string | Date | null;
  last_result: string;
  created_at: string | Date;
  approved_at: string | Date | null;
  revoked_at: string | Date | null;
};

export async function listAllowlist(): Promise<AllowlistDevice[]> {
  const rows = await sql<AllowlistRow>(
    `select device_id, name, status, token_hash, token_hint, last_seen, last_result,
            created_at, approved_at, revoked_at
     from device_allowlist
     order by updated_at desc
     limit 200`,
  );
  return rows.map(rowToDevice);
}

export async function getAllowlistDevice(deviceId: string): Promise<(AllowlistDevice & { tokenHash: string }) | null> {
  const id = sanitizeDeviceId(deviceId);
  if (!id) return null;
  const rows = await sql<AllowlistRow>(
    `select device_id, name, status, token_hash, token_hint, last_seen, last_result,
            created_at, approved_at, revoked_at
     from device_allowlist where device_id = $1`,
    [id],
  );
  const row = rows[0];
  if (!row) return null;
  return { ...rowToDevice(row), tokenHash: row.token_hash };
}

export const MAX_PENDING_DEVICES = 50;

export async function countPendingDevices(): Promise<number> {
  const rows = await sql<{ count: string | number }>(
    `select count(*)::int as count from device_allowlist where status = 'pending'`,
  );
  return Number(rows[0]?.count ?? 0);
}

export async function recordPendingDevice(deviceId: string, name: string, result: string): Promise<AllowlistDevice | null> {
  const id = sanitizeDeviceId(deviceId);
  const existing = await getAllowlistDevice(id);
  if (existing) {
    await sql(
      `update device_allowlist
       set last_seen = now(), last_result = $2, name = case when name = '' then $3 else name end, updated_at = now()
       where device_id = $1`,
      [id, result.slice(0, 80), name.slice(0, 80) || id],
    );
    return (await getAllowlistDevice(id)) ?? existing;
  }
  if ((await countPendingDevices()) >= MAX_PENDING_DEVICES) {
    return null;
  }
  await sql(
    `insert into device_allowlist (device_id, name, status, last_seen, last_result)
     values ($1, $2, 'pending', now(), $3)`,
    [id, name.slice(0, 80) || id, result.slice(0, 80)],
  );
  const created = await getAllowlistDevice(id);
  if (!created) throw new Error("Could not record pending device");
  return created;
}

export async function markAllowlistResult(deviceId: string, result: string): Promise<void> {
  await sql(
    `update device_allowlist set last_seen = now(), last_result = $2, updated_at = now() where device_id = $1`,
    [sanitizeDeviceId(deviceId), result.slice(0, 80)],
  );
}

export async function approveDevice(deviceId: string, name?: string): Promise<{ device: AllowlistDevice; token: string }> {
  const id = sanitizeDeviceId(deviceId);
  if (!id) throw new Error("Invalid device id");
  const token = randomBytes(32).toString("base64url");
  const hash = hashSecret(token);
  const hint = tokenHint(token);
  const existing = await getAllowlistDevice(id);
  if (existing) {
    await sql(
      `update device_allowlist
       set status = 'approved', token_hash = $2, token_hint = $3, name = $4,
           approved_at = now(), revoked_at = null, last_result = 'approved', updated_at = now()
       where device_id = $1`,
      [id, hash, hint, (name ?? existing.name ?? id).slice(0, 80)],
    );
  } else {
    await sql(
      `insert into device_allowlist (device_id, name, status, token_hash, token_hint, approved_at, last_result)
       values ($1, $2, 'approved', $3, $4, now(), 'approved')`,
      [id, (name ?? id).slice(0, 80), hash, hint],
    );
  }
  const device = await getAllowlistDevice(id);
  if (!device) throw new Error("Could not approve device");
  return { device, token };
}

export async function revokeDevice(deviceId: string): Promise<AllowlistDevice | null> {
  const id = sanitizeDeviceId(deviceId);
  const existing = await getAllowlistDevice(id);
  if (!existing) return null;
  await sql(
    `update device_allowlist
     set status = 'revoked', token_hash = '', token_hint = '', revoked_at = now(),
         last_result = 'revoked', updated_at = now()
     where device_id = $1`,
    [id],
  );
  return getAllowlistDevice(id);
}

export function deviceTokenMatches(provided: string, tokenHash: string): boolean {
  if (!provided || !tokenHash) return false;
  return secretsEqual(hashSecret(provided), tokenHash);
}

function rowToDevice(row: AllowlistRow): AllowlistDevice {
  const status = isDeviceStatus(row.status) ? row.status : "pending";
  return {
    deviceId: row.device_id,
    name: row.name,
    status: status as DeviceStatus,
    tokenHint: row.token_hint,
    lastSeen: row.last_seen ? new Date(row.last_seen).toISOString() : null,
    lastResult: row.last_result,
    createdAt: new Date(row.created_at).toISOString(),
    approvedAt: row.approved_at ? new Date(row.approved_at).toISOString() : null,
    revokedAt: row.revoked_at ? new Date(row.revoked_at).toISOString() : null,
  };
}
