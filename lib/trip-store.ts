import { sql } from "./db";
import { sanitizeTrip, type TripLog } from "./trips";

type TripRow = {
  id: string;
  date: string | Date;
  destination_id: string;
  destination_name: string;
  origin_name: string;
  distance_miles: number | string;
  duration_minutes: number | string;
  gallons_used: number | string;
  gas_price_per_gallon: number | string;
  gas_cost_usd: number | string;
  round_trip: boolean;
  scope: string;
  business_tag: string;
};

export async function listTrips(): Promise<TripLog[]> {
  const rows = await sql<TripRow>(
    `select id, date, destination_id, destination_name, origin_name, distance_miles, duration_minutes,
            gallons_used, gas_price_per_gallon, gas_cost_usd, round_trip, scope, business_tag
     from trips
     order by date desc
     limit 2000`,
  );
  return rows
    .map((row) =>
      sanitizeTrip({
        id: row.id,
        date: new Date(row.date).toISOString(),
        destinationId: row.destination_id || undefined,
        destinationName: row.destination_name,
        originName: row.origin_name || undefined,
        distanceMiles: row.distance_miles,
        durationMinutes: row.duration_minutes,
        gallonsUsed: row.gallons_used,
        gasPricePerGallon: row.gas_price_per_gallon,
        gasCostUsd: row.gas_cost_usd,
        roundTrip: row.round_trip,
        scope: row.scope,
        businessTag: row.business_tag,
      }),
    )
    .filter((trip): trip is TripLog => trip !== null);
}

export async function insertTrip(trip: TripLog): Promise<TripLog> {
  await sql(
    `insert into trips (
      id, date, destination_id, destination_name, origin_name, distance_miles, duration_minutes,
      gallons_used, gas_price_per_gallon, gas_cost_usd, round_trip, scope, business_tag
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [
      trip.id,
      trip.date,
      trip.destinationId ?? "",
      trip.destinationName,
      trip.originName ?? "",
      trip.distanceMiles,
      trip.durationMinutes,
      trip.gallonsUsed,
      trip.gasPricePerGallon,
      trip.gasCostUsd,
      trip.roundTrip,
      trip.scope,
      trip.businessTag ?? "",
    ],
  );
  return trip;
}
