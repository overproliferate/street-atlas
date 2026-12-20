import { matchesScope, normalizeBusinessTag, normalizeScope, type Scope, type ScopeFilter } from "./scope";

export const TRIPS_STORAGE_KEY = "street-atlas.trips.v1";
export const MAX_TRIPS = 2000;

export type TripLog = {
  id: string;
  date: string;
  destinationId?: string;
  destinationName: string;
  originName?: string;
  distanceMiles: number;
  durationMinutes: number;
  gallonsUsed: number;
  gasPricePerGallon: number;
  gasCostUsd: number;
  roundTrip: boolean;
  scope: Scope;
  businessTag?: string;
};

export type TripTotals = {
  trips: number;
  miles: number;
  gallons: number;
  costUsd: number;
};

export type DestinationBreakdown = TripTotals & {
  destinationName: string;
};

export function sanitizeTrip(value: unknown): TripLog | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const destinationName = String(row.destinationName ?? "").trim().slice(0, 160);
  if (!destinationName) return null;
  const distanceMiles = Number(row.distanceMiles);
  const durationMinutes = Number(row.durationMinutes);
  const gallonsUsed = Number(row.gallonsUsed);
  const gasPricePerGallon = Number(row.gasPricePerGallon ?? 0);
  const gasCostUsd = Number(row.gasCostUsd ?? 0);
  if (![distanceMiles, durationMinutes, gallonsUsed, gasPricePerGallon, gasCostUsd].every(Number.isFinite)) {
    return null;
  }
  if (distanceMiles < 0 || durationMinutes < 0 || gallonsUsed < 0 || gasPricePerGallon < 0 || gasCostUsd < 0) {
    return null;
  }
  const date = String(row.date ?? new Date().toISOString()).slice(0, 40);
  const scope = normalizeScope(row.scope);
  return {
    id: String(row.id ?? crypto.randomUUID()).slice(0, 80),
    date,
    destinationId: row.destinationId ? String(row.destinationId).slice(0, 80) : undefined,
    destinationName,
    originName: row.originName ? String(row.originName).slice(0, 160) : undefined,
    distanceMiles: round3(distanceMiles),
    durationMinutes: round3(durationMinutes),
    gallonsUsed: round3(gallonsUsed),
    gasPricePerGallon: round3(gasPricePerGallon),
    gasCostUsd: round2(gasCostUsd),
    roundTrip: Boolean(row.roundTrip),
    scope,
    businessTag: scope === "business" ? normalizeBusinessTag(row.businessTag) || undefined : undefined,
  };
}

export function sanitizeTrips(value: unknown): TripLog[] {
  if (!Array.isArray(value)) return [];
  return value.map(sanitizeTrip).filter((trip): trip is TripLog => trip !== null).slice(0, MAX_TRIPS);
}

export function loadTrips(): TripLog[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(TRIPS_STORAGE_KEY);
    return raw ? sanitizeTrips(JSON.parse(raw) as unknown) : [];
  } catch {
    return [];
  }
}

export function saveTrips(trips: TripLog[]): void {
  window.localStorage.setItem(TRIPS_STORAGE_KEY, JSON.stringify(trips.slice(0, MAX_TRIPS)));
}

export function filterTrips(trips: TripLog[], scopeFilter: ScopeFilter): TripLog[] {
  return trips.filter((trip) => matchesScope(trip.scope, scopeFilter));
}

export function sumTrips(trips: TripLog[]): TripTotals {
  return trips.reduce(
    (totals, trip) => ({
      trips: totals.trips + 1,
      miles: totals.miles + trip.distanceMiles,
      gallons: totals.gallons + trip.gallonsUsed,
      costUsd: totals.costUsd + trip.gasCostUsd,
    }),
    { trips: 0, miles: 0, gallons: 0, costUsd: 0 },
  );
}

export function tripAnalytics(trips: TripLog[], now = new Date()) {
  const todayKey = localDay(now);
  const weekStart = new Date(now);
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - 6);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const today = trips.filter((trip) => localDay(new Date(trip.date)) === todayKey);
  const week = trips.filter((trip) => new Date(trip.date) >= weekStart);
  const month = trips.filter((trip) => new Date(trip.date) >= monthStart);
  const days = new Set(trips.map((trip) => localDay(new Date(trip.date))).filter(Boolean));
  const all = sumTrips(trips);
  const dayCount = Math.max(1, days.size);
  const destinations = new Map<string, TripLog[]>();
  for (const trip of trips) {
    const key = trip.destinationName;
    destinations.set(key, [...(destinations.get(key) ?? []), trip]);
  }
  const perDestination: DestinationBreakdown[] = [...destinations.entries()]
    .map(([destinationName, rows]) => ({ destinationName, ...sumTrips(rows) }))
    .sort((a, b) => b.costUsd - a.costUsd || b.miles - a.miles);
  return {
    today: sumTrips(today),
    dailyAverage: {
      miles: all.miles / dayCount,
      costUsd: all.costUsd / dayCount,
      days: days.size,
    },
    week: sumTrips(week),
    month: sumTrips(month),
    perDestination,
  };
}

export function tripsToCsv(trips: TripLog[]): string {
  const header = [
    "id",
    "date",
    "destinationId",
    "destinationName",
    "originName",
    "distanceMiles",
    "durationMinutes",
    "gallonsUsed",
    "gasPricePerGallon",
    "gasCostUsd",
    "roundTrip",
    "scope",
    "businessTag",
  ];
  const lines = [header.join(",")];
  for (const trip of trips) {
    lines.push(
      [
        trip.id,
        trip.date,
        trip.destinationId ?? "",
        trip.destinationName,
        trip.originName ?? "",
        String(trip.distanceMiles),
        String(trip.durationMinutes),
        String(trip.gallonsUsed),
        String(trip.gasPricePerGallon),
        String(trip.gasCostUsd),
        trip.roundTrip ? "true" : "false",
        trip.scope,
        trip.businessTag ?? "",
      ]
        .map(csvEscape)
        .join(","),
    );
  }
  return lines.join("\n");
}

function localDay(date: Date): string {
  if (Number.isNaN(date.getTime())) return "";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replaceAll('"', '""')}"`;
  return value;
}
