import { clampNumber, DEFAULT_FUEL_PROFILE } from "./fuel";
import { normalizeBusinessTag, normalizeScope, type Scope } from "./scope";

export const BASELINE_MPG = DEFAULT_FUEL_PROFILE.avgMpg;
export const MPG_SAMPLE_LIMIT = 5;

export type FillUp = {
  id: string;
  filledAt: string;
  gallons: number;
  pricePerGallon: number | null;
  totalCost: number | null;
  odometerMiles: number | null;
  milesSince: number | null;
  fullTank: boolean;
  stationName: string;
  computedMpg: number | null;
  scope: Scope;
  businessTag?: string;
};

export function sanitizeFillUp(value: unknown): FillUp | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const gallons = Number(row.gallons);
  if (!Number.isFinite(gallons) || gallons <= 0 || gallons > 80) return null;
  const price = optionalPositive(row.pricePerGallon ?? row.price, 20);
  const total = optionalPositive(row.totalCost ?? row.cost, 1000);
  const odometer = optionalNonNegative(row.odometerMiles ?? row.odometer, 2_000_000);
  const milesSince = optionalNonNegative(row.milesSince ?? row.drivenMiles, 5000);
  const scope = normalizeScope(row.scope);
  return {
    id: String(row.id ?? crypto.randomUUID()).slice(0, 80),
    filledAt: String(row.filledAt ?? row.date ?? new Date().toISOString()).slice(0, 40),
    gallons: round3(gallons),
    pricePerGallon: price,
    totalCost: total ?? (price != null ? round2(price * gallons) : null),
    odometerMiles: odometer,
    milesSince,
    fullTank: Boolean(row.fullTank ?? row.full_tank),
    stationName: String(row.stationName ?? row.station ?? "").trim().slice(0, 120),
    computedMpg: optionalPositive(row.computedMpg, 200),
    scope,
    businessTag: scope === "business" ? normalizeBusinessTag(row.businessTag) || undefined : undefined,
  };
}

export function milesDrivenForFillUp(input: {
  fillUp: FillUp;
  previous: FillUp | null;
  currentOdometer: number;
  gpsMilesSinceFill: number;
}): number | null {
  if (input.fillUp.milesSince != null && input.fillUp.milesSince > 0) return input.fillUp.milesSince;
  if (input.fillUp.odometerMiles != null && input.previous?.odometerMiles != null) {
    const delta = input.fillUp.odometerMiles - input.previous.odometerMiles;
    if (delta > 0) return delta;
  }
  if (input.fillUp.odometerMiles != null && input.currentOdometer > 0) {
    const delta = input.fillUp.odometerMiles - input.currentOdometer;
    if (delta > 0) return delta;
  }
  if (input.gpsMilesSinceFill > 0) return input.gpsMilesSinceFill;
  return null;
}

export function computeFillUpMpg(miles: number | null, gallons: number, fullTank: boolean): number | null {
  if (!fullTank || miles == null || miles <= 0 || gallons <= 0) return null;
  const mpg = miles / gallons;
  if (!Number.isFinite(mpg) || mpg < 1 || mpg > 200) return null;
  return round3(mpg);
}

export function rollingMpg(fillUps: FillUp[], resetAt?: string | null): number {
  const samples = fillUps
    .filter((row) => row.fullTank && row.computedMpg != null)
    .filter((row) => !resetAt || row.filledAt > resetAt)
    .sort((a, b) => a.filledAt.localeCompare(b.filledAt))
    .slice(-MPG_SAMPLE_LIMIT)
    .map((row) => row.computedMpg as number);
  if (samples.length === 0) return BASELINE_MPG;
  const average = samples.reduce((sum, value) => sum + value, 0) / samples.length;
  return round3(clampNumber(average, 1, 200, BASELINE_MPG));
}

function optionalPositive(value: unknown, max: number): number | null {
  if (value == null || value === "") return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0 || number > max) return null;
  return number;
}

function optionalNonNegative(value: unknown, max: number): number | null {
  if (value == null || value === "") return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > max) return null;
  return number;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
