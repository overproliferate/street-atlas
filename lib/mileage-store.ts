import { sql, withTransaction } from "./db";
import type { DevicePing } from "./devices";
import { computeFuelState } from "./fuel";
import { getFuelProfile, saveFuelProfileRow } from "./fuel-store";
import {
  applyTankDeduction,
  gallonsForMiles,
  localDayKey,
  nextMileageState,
  type GpsPoint,
  type MileageSnapshot,
} from "./mileage";

export type { MileageSnapshot };

type StateRow = {
  device_id: string;
  last_lat: number | string | null;
  last_lng: number | string | null;
  last_accuracy: number | string | null;
  last_seen: string | Date | null;
  trip_miles: number | string;
};

type DayRow = {
  day: string;
  miles: number | string;
  gallons: number | string;
};

export async function getMileageSnapshot(): Promise<MileageSnapshot> {
  const profile = await getFuelProfile();
  const state = await readState();
  const today = await readDay(localDayKey());
  return {
    primaryDeviceId: profile.primaryDeviceId,
    odometerMiles: profile.odometerMiles,
    tripMiles: Number(state?.trip_miles ?? 0),
    todayMiles: Number(today?.miles ?? 0),
    todayGallons: Number(today?.gallons ?? 0),
    lastLat: state?.last_lat == null ? null : Number(state.last_lat),
    lastLng: state?.last_lng == null ? null : Number(state.last_lng),
    lastSeen: state?.last_seen ? new Date(state.last_seen).toISOString() : null,
  };
}

export async function resetTripMiles(): Promise<MileageSnapshot> {
  await sql(`update gps_mileage_state set trip_miles = 0, updated_at = now() where id = 'default'`);
  return getMileageSnapshot();
}

let mileageQueue: Promise<unknown> = Promise.resolve();

function serializeMileage<T>(work: () => Promise<T>): Promise<T> {
  const run = mileageQueue.then(work, work);
  mileageQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function applyGpsPing(ping: DevicePing): Promise<MileageSnapshot> {
  return serializeMileage(() => applyGpsPingLocked(ping));
}

async function applyGpsPingLocked(ping: DevicePing): Promise<MileageSnapshot> {
  const profile = await getFuelProfile();
  if (ping.deviceId !== profile.primaryDeviceId) {
    return getMileageSnapshot();
  }
  const state = await readState();
  const previous: GpsPoint | null =
    state?.last_lat != null && state.last_lng != null
      ? {
          lat: Number(state.last_lat),
          lng: Number(state.last_lng),
          accuracy: state.last_accuracy == null ? null : Number(state.last_accuracy),
          timestamp: state.last_seen ? new Date(state.last_seen).toISOString() : ping.timestamp,
        }
      : null;
  const step = nextMileageState(
    previous,
    {
      lat: ping.lat,
      lng: ping.lng,
      accuracy: ping.accuracy,
      timestamp: ping.timestamp,
    },
    Number(state?.trip_miles ?? 0),
  );
  if (!step.decision.accepted && !step.reanchored) {
    return getMileageSnapshot();
  }

  const mpg = profile.mpgOverride ?? profile.avgMpg;
  const gallonsUsed = gallonsForMiles(step.addedMiles, mpg);
  const fuel = computeFuelState(profile);
  const tank = applyTankDeduction(fuel.gallonsRemaining, gallonsUsed, profile.tankCapacity);
  const nextProfile =
    step.addedMiles > 0
      ? await saveFuelProfileRow({
          ...profile,
          odometerMiles: Math.round((profile.odometerMiles + step.addedMiles) * 10) / 10,
          gallonsOverride: tank.gallonsRemaining,
          tankPercent: tank.tankPercent,
        })
      : profile;

  const tripMiles = step.tripMiles;
  await withTransaction(async (query) => {
    await query(
      `insert into gps_mileage_state (id, device_id, last_lat, last_lng, last_accuracy, last_seen, trip_miles, updated_at)
       values ('default',$1,$2,$3,$4,$5,$6, now())
       on conflict (id) do update set
         device_id = excluded.device_id,
         last_lat = excluded.last_lat,
         last_lng = excluded.last_lng,
         last_accuracy = excluded.last_accuracy,
         last_seen = excluded.last_seen,
         trip_miles = excluded.trip_miles,
         updated_at = now()`,
      [ping.deviceId, ping.lat, ping.lng, ping.accuracy, ping.timestamp, tripMiles],
    );

    if (step.addedMiles > 0) {
      const day = localDayKey(new Date(ping.timestamp));
      await query(
        `insert into gps_mileage_days (day, miles, gallons, updated_at)
         values ($1,$2,$3, now())
         on conflict (day) do update set
           miles = gps_mileage_days.miles + excluded.miles,
           gallons = gps_mileage_days.gallons + excluded.gallons,
           updated_at = now()`,
        [day, step.addedMiles, gallonsUsed],
      );
    }
  });

  return {
    primaryDeviceId: nextProfile.primaryDeviceId,
    odometerMiles: nextProfile.odometerMiles,
    tripMiles,
    todayMiles: Number((await readDay(localDayKey()))?.miles ?? 0),
    todayGallons: Number((await readDay(localDayKey()))?.gallons ?? 0),
    lastLat: ping.lat,
    lastLng: ping.lng,
    lastSeen: ping.timestamp,
  };
}

async function readState(): Promise<StateRow | null> {
  const rows = await sql<StateRow>(
    `select device_id, last_lat, last_lng, last_accuracy, last_seen, trip_miles
     from gps_mileage_state where id = 'default'`,
  );
  return rows[0] ?? null;
}

async function readDay(day: string): Promise<DayRow | null> {
  const rows = await sql<DayRow>(`select day, miles, gallons from gps_mileage_days where day = $1`, [day]);
  return rows[0] ?? null;
}
