import { haversineMeters } from "./geo";

export const GPS_ACCURACY_LIMIT_M = 50;
export const GPS_JITTER_LIMIT_M = 30;
export const GPS_MAX_JUMP_M = 5000;
export const GPS_MAX_SPEED_MPH = 90;
export const GPS_MAX_FUTURE_MS = 5 * 60 * 1000;
export const METERS_PER_MILE = 1609.344;

export type GpsPoint = {
  lat: number;
  lng: number;
  accuracy: number | null;
  timestamp: string;
};

export type MileageDecision = {
  accepted: boolean;
  miles: number;
  reason:
    | "ok"
    | "poor-accuracy"
    | "jitter"
    | "first-fix"
    | "invalid"
    | "replay"
    | "future"
    | "jump"
    | "speed";
};

export function decideMileage(previous: GpsPoint | null, next: GpsPoint, now = Date.now()): MileageDecision {
  if (!Number.isFinite(next.lat) || !Number.isFinite(next.lng)) {
    return { accepted: false, miles: 0, reason: "invalid" };
  }
  const nextMs = Date.parse(next.timestamp);
  if (!Number.isFinite(nextMs)) {
    return { accepted: false, miles: 0, reason: "invalid" };
  }
  if (nextMs > now + GPS_MAX_FUTURE_MS) {
    return { accepted: false, miles: 0, reason: "future" };
  }
  if (next.accuracy != null && next.accuracy > GPS_ACCURACY_LIMIT_M) {
    return { accepted: false, miles: 0, reason: "poor-accuracy" };
  }
  if (!previous) {
    return { accepted: true, miles: 0, reason: "first-fix" };
  }
  const previousMs = Date.parse(previous.timestamp);
  if (Number.isFinite(previousMs) && nextMs <= previousMs) {
    return { accepted: false, miles: 0, reason: "replay" };
  }
  const meters = haversineMeters(previous, next);
  if (meters < GPS_JITTER_LIMIT_M) {
    return { accepted: false, miles: 0, reason: "jitter" };
  }
  if (meters > GPS_MAX_JUMP_M) {
    return { accepted: false, miles: 0, reason: "jump" };
  }
  const elapsedHours = Number.isFinite(previousMs) ? (nextMs - previousMs) / 3_600_000 : 0;
  const mph = elapsedHours > 0 ? meters / METERS_PER_MILE / elapsedHours : Number.POSITIVE_INFINITY;
  if (mph > GPS_MAX_SPEED_MPH) {
    return { accepted: false, miles: 0, reason: "speed" };
  }
  return { accepted: true, miles: meters / METERS_PER_MILE, reason: "ok" };
}

export function shouldReanchorMileage(decision: MileageDecision): boolean {
  return decision.reason === "jump" || decision.reason === "speed";
}

export function nextMileageState(
  previous: GpsPoint | null,
  next: GpsPoint,
  tripMiles: number,
  now = Date.now(),
): {
  decision: MileageDecision;
  anchor: GpsPoint | null;
  tripMiles: number;
  addedMiles: number;
  reanchored: boolean;
} {
  const decision = decideMileage(previous, next, now);
  if (decision.accepted) {
    return {
      decision,
      anchor: next,
      tripMiles: tripMiles + decision.miles,
      addedMiles: decision.miles,
      reanchored: false,
    };
  }
  if (shouldReanchorMileage(decision)) {
    return { decision, anchor: next, tripMiles, addedMiles: 0, reanchored: true };
  }
  return { decision, anchor: previous, tripMiles, addedMiles: 0, reanchored: false };
}

export function gallonsForMiles(miles: number, mpg: number): number {
  if (!Number.isFinite(miles) || miles <= 0) return 0;
  if (!Number.isFinite(mpg) || mpg <= 0) return 0;
  return miles / mpg;
}

export function applyTankDeduction(gallonsRemaining: number, gallonsUsed: number, tankCapacity: number): {
  gallonsRemaining: number;
  tankPercent: number;
} {
  const next = Math.max(0, Math.min(tankCapacity, gallonsRemaining - Math.max(0, gallonsUsed)));
  return {
    gallonsRemaining: next,
    tankPercent: tankCapacity > 0 ? (next / tankCapacity) * 100 : 0,
  };
}

export type MileageSnapshot = {
  primaryDeviceId: string;
  odometerMiles: number;
  tripMiles: number;
  todayMiles: number;
  todayGallons: number;
  lastLat: number | null;
  lastLng: number | null;
  lastSeen: string | null;
};

export function localDayKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
