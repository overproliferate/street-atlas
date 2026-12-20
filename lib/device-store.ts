import { sql } from "./db";
import { appendTrail, parseTrail, type DevicePing, type TrackedDevice } from "./devices";

type DeviceRow = {
  device_id: string;
  name: string;
  lat: number | string;
  lng: number | string;
  heading: number | string | null;
  speed: number | string | null;
  accuracy: number | string | null;
  battery: number | string | null;
  seen_at: string | Date;
  trail: string;
};

export async function listDevices(): Promise<TrackedDevice[]> {
  const rows = await sql<DeviceRow>(
    `select device_id, name, lat, lng, heading, speed, accuracy, battery, seen_at, trail
     from devices
     order by seen_at desc
     limit 100`,
  );
  return rows.map(rowToDevice);
}

export async function upsertDevice(ping: DevicePing): Promise<TrackedDevice> {
  const existing = await sql<DeviceRow>(
    `select device_id, name, lat, lng, heading, speed, accuracy, battery, seen_at, trail
     from devices where device_id = $1`,
    [ping.deviceId],
  );
  const trail = appendTrail(existing[0] ? parseTrail(existing[0].trail) : [], ping);
  const seenAt = ping.timestamp;
  if (existing[0]) {
    await sql(
      `update devices set
        name = $2, lat = $3, lng = $4, heading = $5, speed = $6, accuracy = $7,
        battery = $8, seen_at = $9, trail = $10, updated_at = now()
       where device_id = $1`,
      [
        ping.deviceId,
        ping.name,
        ping.lat,
        ping.lng,
        ping.heading,
        ping.speed,
        ping.accuracy,
        ping.battery,
        seenAt,
        JSON.stringify(trail),
      ],
    );
  } else {
    const count = await sql<{ count: string }>("select count(*)::text as count from devices");
    if (Number(count[0]?.count ?? 0) >= 100) {
      throw new Error("Device limit reached");
    }
    await sql(
      `insert into devices (
        device_id, name, lat, lng, heading, speed, accuracy, battery, seen_at, trail
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        ping.deviceId,
        ping.name,
        ping.lat,
        ping.lng,
        ping.heading,
        ping.speed,
        ping.accuracy,
        ping.battery,
        seenAt,
        JSON.stringify(trail),
      ],
    );
  }
  return {
    deviceId: ping.deviceId,
    name: ping.name,
    lat: ping.lat,
    lng: ping.lng,
    heading: ping.heading,
    speed: ping.speed,
    accuracy: ping.accuracy,
    battery: ping.battery,
    timestamp: ping.timestamp,
    lastSeen: seenAt,
    trail,
  };
}

function rowToDevice(row: DeviceRow): TrackedDevice {
  const seen = new Date(row.seen_at).toISOString();
  return {
    deviceId: row.device_id,
    name: row.name,
    lat: Number(row.lat),
    lng: Number(row.lng),
    heading: row.heading == null ? null : Number(row.heading),
    speed: row.speed == null ? null : Number(row.speed),
    accuracy: row.accuracy == null ? null : Number(row.accuracy),
    battery: row.battery == null ? null : Number(row.battery),
    timestamp: seen,
    lastSeen: seen,
    trail: parseTrail(row.trail),
  };
}
