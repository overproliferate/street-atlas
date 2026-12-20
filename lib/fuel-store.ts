import { sql } from "./db";
import {
  DEFAULT_FUEL_PROFILE,
  sanitizeAreaAverage,
  sanitizeFuelPrice,
  sanitizeFuelProfile,
  upgradeUnusedFuelBaseline,
  type FuelAreaAverage,
  type FuelPrice,
  type FuelProfile,
} from "./fuel";

type ProfileRow = {
  vehicle_name: string;
  tank_capacity: number | string;
  avg_mpg: number | string;
  city_mpg?: number | string | null;
  highway_mpg?: number | string | null;
  fuel_grade?: string | null;
  octane_min?: number | string | null;
  octane_max?: number | string | null;
  tank_percent: number | string;
  gallons_override: number | string | null;
  mpg_override: number | string | null;
  odometer_miles?: number | string | null;
  primary_device_id?: string | null;
  mpg_calibrated_at?: string | Date | null;
  mpg_reset_at?: string | Date | null;
  updated_at: string | Date;
};

type PriceRow = {
  id: string;
  station_id: string;
  name: string;
  lat: number | string | null;
  lng: number | string | null;
  price_per_gallon: number | string;
  grade: string;
  source: string;
  updated_at: string | Date;
};

type AverageRow = {
  price_per_gallon: number | string;
  grade: string;
  source: string;
  updated_at: string | Date;
};

export async function getFuelProfile(): Promise<FuelProfile> {
  const rows = await sql<ProfileRow>(
    `select vehicle_name, tank_capacity, avg_mpg, city_mpg, highway_mpg, fuel_grade, octane_min, octane_max,
            tank_percent, gallons_override, mpg_override, odometer_miles, primary_device_id,
            mpg_calibrated_at, mpg_reset_at, updated_at
     from fuel_profile where id = 'default'`,
  );
  const row = rows[0];
  if (!row) return DEFAULT_FUEL_PROFILE;
  return upgradeUnusedFuelBaseline(sanitizeFuelProfile({
    vehicleName: row.vehicle_name,
    tankCapacity: row.tank_capacity,
    avgMpg: row.avg_mpg,
    cityMpg: row.city_mpg,
    highwayMpg: row.highway_mpg,
    fuelGrade: row.fuel_grade,
    octaneMin: row.octane_min,
    octaneMax: row.octane_max,
    tankPercent: row.tank_percent,
    gallonsOverride: row.gallons_override,
    mpgOverride: row.mpg_override,
    odometerMiles: row.odometer_miles,
    primaryDeviceId: row.primary_device_id,
    mpgCalibratedAt: row.mpg_calibrated_at ? new Date(row.mpg_calibrated_at).toISOString() : null,
    mpgResetAt: row.mpg_reset_at ? new Date(row.mpg_reset_at).toISOString() : null,
    updatedAt: new Date(row.updated_at).toISOString(),
  }));
}

export async function saveFuelProfileRow(profile: FuelProfile): Promise<FuelProfile> {
  const next = sanitizeFuelProfile({ ...profile, updatedAt: new Date().toISOString() });
  await sql(
    `insert into fuel_profile (
      id, vehicle_name, tank_capacity, avg_mpg, city_mpg, highway_mpg, fuel_grade, octane_min, octane_max,
      tank_percent, gallons_override, mpg_override, odometer_miles, primary_device_id,
      mpg_calibrated_at, mpg_reset_at, updated_at
    ) values ('default',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
    on conflict (id) do update set
      vehicle_name = excluded.vehicle_name,
      tank_capacity = excluded.tank_capacity,
      avg_mpg = excluded.avg_mpg,
      city_mpg = excluded.city_mpg,
      highway_mpg = excluded.highway_mpg,
      fuel_grade = excluded.fuel_grade,
      octane_min = excluded.octane_min,
      octane_max = excluded.octane_max,
      tank_percent = excluded.tank_percent,
      gallons_override = excluded.gallons_override,
      mpg_override = excluded.mpg_override,
      odometer_miles = excluded.odometer_miles,
      primary_device_id = excluded.primary_device_id,
      mpg_calibrated_at = excluded.mpg_calibrated_at,
      mpg_reset_at = excluded.mpg_reset_at,
      updated_at = excluded.updated_at`,
    [
      next.vehicleName,
      next.tankCapacity,
      next.avgMpg,
      next.cityMpg,
      next.highwayMpg,
      next.fuelGrade,
      next.octaneMin,
      next.octaneMax,
      next.tankPercent,
      next.gallonsOverride,
      next.mpgOverride,
      next.odometerMiles,
      next.primaryDeviceId,
      next.mpgCalibratedAt,
      next.mpgResetAt,
      next.updatedAt,
    ],
  );
  return next;
}

export async function listFuelPrices(): Promise<FuelPrice[]> {
  const rows = await sql<PriceRow>(
    `select id, station_id, name, lat, lng, price_per_gallon, grade, source, updated_at
     from fuel_prices
     order by updated_at desc
     limit 500`,
  );
  return rows
    .map((row) =>
      sanitizeFuelPrice({
        id: row.id,
        stationId: row.station_id,
        name: row.name,
        lat: row.lat,
        lng: row.lng,
        pricePerGallon: row.price_per_gallon,
        grade: row.grade,
        source: row.source,
        updatedAt: new Date(row.updated_at).toISOString(),
      }),
    )
    .filter((row): row is FuelPrice => row !== null);
}

export async function upsertFuelPrice(price: FuelPrice): Promise<FuelPrice> {
  const next = sanitizeFuelPrice({ ...price, updatedAt: price.updatedAt || new Date().toISOString() });
  if (!next) throw new Error("Invalid fuel price");
  await sql(
    `insert into fuel_prices (
      id, station_id, name, lat, lng, price_per_gallon, grade, source, updated_at
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
    on conflict (id) do update set
      station_id = excluded.station_id,
      name = excluded.name,
      lat = excluded.lat,
      lng = excluded.lng,
      price_per_gallon = excluded.price_per_gallon,
      grade = excluded.grade,
      source = excluded.source,
      updated_at = excluded.updated_at`,
    [next.id, next.stationId, next.name, next.lat, next.lng, next.pricePerGallon, next.grade, next.source, next.updatedAt],
  );
  return next;
}

export async function getAreaAverage(): Promise<FuelAreaAverage | null> {
  const rows = await sql<AverageRow>(
    `select price_per_gallon, grade, source, updated_at from fuel_area_average where id = 'default'`,
  );
  const row = rows[0];
  if (!row) return null;
  return sanitizeAreaAverage({
    pricePerGallon: row.price_per_gallon,
    grade: row.grade,
    source: row.source,
    updatedAt: new Date(row.updated_at).toISOString(),
  });
}

export async function saveAreaAverage(average: FuelAreaAverage): Promise<FuelAreaAverage> {
  const next = sanitizeAreaAverage({ ...average, updatedAt: average.updatedAt || new Date().toISOString() });
  if (!next) throw new Error("Invalid area average");
  await sql(
    `insert into fuel_area_average (id, price_per_gallon, grade, source, updated_at)
     values ('default',$1,$2,$3,$4)
     on conflict (id) do update set
       price_per_gallon = excluded.price_per_gallon,
       grade = excluded.grade,
       source = excluded.source,
       updated_at = excluded.updated_at`,
    [next.pricePerGallon, next.grade, next.source, next.updatedAt],
  );
  return next;
}
