import { sql } from "./db";
import { computeFuelState } from "./fuel";
import { getFuelProfile, saveFuelProfileRow } from "./fuel-store";
import {
  BASELINE_MPG,
  computeFillUpMpg,
  milesDrivenForFillUp,
  rollingMpg,
  sanitizeFillUp,
  type FillUp,
} from "./fillups";
import { getMileageSnapshot } from "./mileage-store";

type FillUpRow = {
  id: string;
  filled_at: string | Date;
  gallons: number | string;
  price_per_gallon: number | string | null;
  total_cost: number | string | null;
  odometer_miles: number | string | null;
  miles_since: number | string | null;
  full_tank: boolean;
  station_name: string;
  computed_mpg: number | string | null;
  scope: string;
  business_tag: string;
};

export async function listFillUps(): Promise<FillUp[]> {
  const rows = await sql<FillUpRow>(
    `select id, filled_at, gallons, price_per_gallon, total_cost, odometer_miles, miles_since,
            full_tank, station_name, computed_mpg, scope, business_tag
     from fill_ups
     order by filled_at desc
     limit 500`,
  );
  return rows.map(rowToFillUp).filter((row): row is FillUp => row !== null);
}

export async function recordFillUp(input: unknown): Promise<{ fillUp: FillUp; avgMpg: number; profile: Awaited<ReturnType<typeof getFuelProfile>> }> {
  const fillUp = sanitizeFillUp(input);
  if (!fillUp) throw new Error("Invalid fill-up");
  const existing = await listFillUps();
  if (existing.length >= 500) throw new Error("Fill-up log is full");
  const previous = existing[0] ?? null;
  const profile = await getFuelProfile();
  const mileage = await getMileageSnapshot();
  const miles = milesDrivenForFillUp({
    fillUp,
    previous,
    currentOdometer: profile.odometerMiles,
    gpsMilesSinceFill: mileage.tripMiles,
  });
  const computedMpg = computeFillUpMpg(miles, fillUp.gallons, fillUp.fullTank);
  const saved: FillUp = {
    ...fillUp,
    milesSince: fillUp.milesSince ?? miles,
    computedMpg,
  };
  await sql(
    `insert into fill_ups (
      id, filled_at, gallons, price_per_gallon, total_cost, odometer_miles, miles_since,
      full_tank, station_name, computed_mpg, scope, business_tag
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [
      saved.id,
      saved.filledAt,
      saved.gallons,
      saved.pricePerGallon,
      saved.totalCost,
      saved.odometerMiles,
      saved.milesSince,
      saved.fullTank,
      saved.stationName,
      saved.computedMpg,
      saved.scope,
      saved.businessTag ?? "",
    ],
  );

  const fuel = computeFuelState(profile);
  const gallonsRemaining = saved.fullTank
    ? profile.tankCapacity
    : Math.min(profile.tankCapacity, fuel.gallonsRemaining + saved.gallons);
  const nextFillUps = [saved, ...existing];
  const avgMpg = saved.fullTank && saved.computedMpg != null ? rollingMpg(nextFillUps, profile.mpgResetAt) : profile.avgMpg;
  const nextProfile = await saveFuelProfileRow({
    ...profile,
    avgMpg,
    gallonsOverride: gallonsRemaining,
    tankPercent: (gallonsRemaining / profile.tankCapacity) * 100,
    odometerMiles: saved.odometerMiles ?? profile.odometerMiles,
    mpgCalibratedAt: saved.computedMpg != null ? new Date().toISOString() : profile.mpgCalibratedAt,
  });
  await sql(`update gps_mileage_state set trip_miles = 0, updated_at = now() where id = 'default'`);
  return { fillUp: saved, avgMpg, profile: nextProfile };
}

export async function resetMpgCalibration(): Promise<{ avgMpg: number }> {
  const profile = await getFuelProfile();
  await saveFuelProfileRow({
    ...profile,
    avgMpg: BASELINE_MPG,
    mpgOverride: null,
    mpgResetAt: new Date().toISOString(),
    mpgCalibratedAt: null,
  });
  return { avgMpg: BASELINE_MPG };
}

function rowToFillUp(row: FillUpRow): FillUp | null {
  return sanitizeFillUp({
    id: row.id,
    filledAt: new Date(row.filled_at).toISOString(),
    gallons: row.gallons,
    pricePerGallon: row.price_per_gallon,
    totalCost: row.total_cost,
    odometerMiles: row.odometer_miles,
    milesSince: row.miles_since,
    fullTank: row.full_tank,
    stationName: row.station_name,
    computedMpg: row.computed_mpg,
    scope: row.scope,
    businessTag: row.business_tag,
  });
}
