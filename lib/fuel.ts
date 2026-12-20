export const FUEL_PROFILE_KEY = "street-atlas.fuel.v1";
export const FUEL_PRICES_KEY = "street-atlas.fuel-prices.v1";
export const FUEL_GRADES = ["regular", "midgrade", "premium", "diesel"] as const;
export type FuelGrade = (typeof FUEL_GRADES)[number];

export const FUEL_GRADE_LABELS: Record<FuelGrade, string> = {
  regular: "Regular",
  midgrade: "Midgrade",
  premium: "Premium Unleaded",
  diesel: "Diesel",
};

export type FuelProfile = {
  vehicleName: string;
  tankCapacity: number;
  avgMpg: number;
  cityMpg: number;
  highwayMpg: number;
  fuelGrade: FuelGrade;
  octaneMin: number;
  octaneMax: number;
  tankPercent: number;
  gallonsOverride: number | null;
  mpgOverride: number | null;
  odometerMiles: number;
  primaryDeviceId: string;
  mpgCalibratedAt: string | null;
  mpgResetAt: string | null;
  updatedAt: string;
};

export type FuelPrice = {
  id: string;
  stationId: string;
  name: string;
  lat: number | null;
  lng: number | null;
  pricePerGallon: number;
  grade: FuelGrade;
  source: string;
  updatedAt: string;
};

export type FuelAreaAverage = {
  pricePerGallon: number;
  grade: FuelGrade;
  source: string;
  updatedAt: string;
};

export type FuelStation = {
  id: string;
  name: string;
  brand: string;
  address: string;
  lat: number;
  lng: number;
  distanceMeters: number;
};

export type FuelState = {
  gallonsRemaining: number;
  estimatedMilesLeft: number;
  gallonsToFill: number;
  tankPercent: number;
  avgMpg: number;
  lowFuel: boolean;
};

export const DEFAULT_FUEL_PROFILE: FuelProfile = {
  vehicleName: "2008 Lexus ES 350",
  tankCapacity: 18.5,
  avgMpg: 22.9,
  cityMpg: 19,
  highwayMpg: 27,
  fuelGrade: "premium",
  octaneMin: 91,
  octaneMax: 93,
  tankPercent: (14.5 / 18.5) * 100,
  gallonsOverride: 14.5,
  mpgOverride: null,
  odometerMiles: 176197,
  primaryDeviceId: "justin-s26fe",
  mpgCalibratedAt: null,
  mpgResetAt: null,
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const LEGACY_FORD_FOCUS = {
  vehicleName: "2007 Ford Focus",
  tankCapacity: 14,
  avgMpg: 26,
};

export const TANK_PRESETS = [
  { label: "Full", percent: 100 },
  { label: "3/4", percent: 75 },
  { label: "1/2", percent: 50 },
  { label: "1/4", percent: 25 },
  { label: "Low", percent: 12 },
] as const;

export function isFuelGrade(value: string): value is FuelGrade {
  return (FUEL_GRADES as readonly string[]).includes(value);
}

export function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const next = Number(value);
  if (!Number.isFinite(next)) return fallback;
  return Math.min(max, Math.max(min, next));
}

export function isLegacyFordFocusDefault(profile: Pick<FuelProfile, "vehicleName" | "tankCapacity" | "avgMpg">): boolean {
  return (
    profile.vehicleName === LEGACY_FORD_FOCUS.vehicleName &&
    profile.tankCapacity === LEGACY_FORD_FOCUS.tankCapacity &&
    profile.avgMpg === LEGACY_FORD_FOCUS.avgMpg
  );
}

export function isUnusedFuelBaseline(profile: Pick<FuelProfile, "odometerMiles" | "tankPercent" | "gallonsOverride">): boolean {
  return profile.odometerMiles === 0 && profile.gallonsOverride == null && profile.tankPercent === 100;
}

export function chooseRefreshFuelProfile(server: FuelProfile): FuelProfile {
  return sanitizeFuelProfile(server);
}

export function upgradeUnusedFuelBaseline(profile: FuelProfile): FuelProfile {
  if (!isUnusedFuelBaseline(profile)) return profile;
  return {
    ...profile,
    tankPercent: DEFAULT_FUEL_PROFILE.tankPercent,
    gallonsOverride: DEFAULT_FUEL_PROFILE.gallonsOverride,
    odometerMiles: DEFAULT_FUEL_PROFILE.odometerMiles,
    updatedAt: new Date().toISOString(),
  };
}

export function upgradeLegacyFuelProfile(profile: FuelProfile): FuelProfile {
  if (!isLegacyFordFocusDefault(profile)) return profile;
  return {
    ...DEFAULT_FUEL_PROFILE,
    tankPercent: profile.tankPercent,
    gallonsOverride: profile.gallonsOverride,
    mpgOverride: profile.mpgOverride,
    odometerMiles: profile.odometerMiles,
    primaryDeviceId: profile.primaryDeviceId,
    mpgCalibratedAt: profile.mpgCalibratedAt,
    mpgResetAt: profile.mpgResetAt,
    updatedAt: new Date().toISOString(),
  };
}

export function sanitizeFuelProfile(value: unknown): FuelProfile {
  const row = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const tankCapacity = clampNumber(row.tankCapacity, 1, 80, DEFAULT_FUEL_PROFILE.tankCapacity);
  const avgMpg = clampNumber(row.avgMpg, 1, 200, DEFAULT_FUEL_PROFILE.avgMpg);
  const cityMpg = clampNumber(row.cityMpg, 1, 200, DEFAULT_FUEL_PROFILE.cityMpg);
  const highwayMpg = clampNumber(row.highwayMpg, 1, 200, DEFAULT_FUEL_PROFILE.highwayMpg);
  const gradeRaw = String(row.fuelGrade ?? DEFAULT_FUEL_PROFILE.fuelGrade).toLowerCase();
  const octaneMin = clampNumber(row.octaneMin, 80, 100, DEFAULT_FUEL_PROFILE.octaneMin);
  const octaneMax = clampNumber(row.octaneMax, octaneMin, 100, DEFAULT_FUEL_PROFILE.octaneMax);
  const gallonsOverride =
    row.gallonsOverride == null || row.gallonsOverride === ""
      ? null
      : clampNumber(row.gallonsOverride, 0, tankCapacity, 0);
  const mpgOverride =
    row.mpgOverride == null || row.mpgOverride === "" ? null : clampNumber(row.mpgOverride, 1, 200, avgMpg);
  let tankPercent = clampNumber(row.tankPercent, 0, 100, DEFAULT_FUEL_PROFILE.tankPercent);
  if (gallonsOverride != null) tankPercent = (gallonsOverride / tankCapacity) * 100;
  return upgradeLegacyFuelProfile({
    vehicleName: String(row.vehicleName ?? DEFAULT_FUEL_PROFILE.vehicleName).trim().slice(0, 80) || DEFAULT_FUEL_PROFILE.vehicleName,
    tankCapacity,
    avgMpg,
    cityMpg,
    highwayMpg,
    fuelGrade: isFuelGrade(gradeRaw) ? gradeRaw : DEFAULT_FUEL_PROFILE.fuelGrade,
    octaneMin,
    octaneMax,
    tankPercent,
    gallonsOverride,
    mpgOverride,
    odometerMiles: Math.round(clampNumber(row.odometerMiles, 0, 2_000_000, DEFAULT_FUEL_PROFILE.odometerMiles) * 10) / 10,
    primaryDeviceId:
      String(row.primaryDeviceId ?? DEFAULT_FUEL_PROFILE.primaryDeviceId)
        .trim()
        .slice(0, 80) || DEFAULT_FUEL_PROFILE.primaryDeviceId,
    mpgCalibratedAt: row.mpgCalibratedAt ? String(row.mpgCalibratedAt) : null,
    mpgResetAt: row.mpgResetAt ? String(row.mpgResetAt) : null,
    updatedAt: String(row.updatedAt ?? new Date().toISOString()),
  });
}

export function computeFuelState(profile: FuelProfile): FuelState {
  const avgMpg = profile.mpgOverride ?? profile.avgMpg;
  const gallonsRemaining =
    profile.gallonsOverride != null
      ? Math.min(profile.tankCapacity, Math.max(0, profile.gallonsOverride))
      : profile.tankCapacity * (profile.tankPercent / 100);
  const tankPercent = profile.tankCapacity > 0 ? (gallonsRemaining / profile.tankCapacity) * 100 : 0;
  const estimatedMilesLeft = gallonsRemaining * avgMpg;
  const gallonsToFill = Math.max(0, profile.tankCapacity - gallonsRemaining);
  return {
    gallonsRemaining,
    estimatedMilesLeft,
    gallonsToFill,
    tankPercent,
    avgMpg,
    lowFuel: tankPercent <= 25 || estimatedMilesLeft <= 50,
  };
}

export function sanitizeFuelPrice(value: unknown): FuelPrice | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const pricePerGallon = Number(row.pricePerGallon);
  if (!Number.isFinite(pricePerGallon) || pricePerGallon <= 0 || pricePerGallon > 20) return null;
  const gradeRaw = String(row.grade ?? "regular").toLowerCase();
  const grade = isFuelGrade(gradeRaw) ? gradeRaw : "regular";
  const lat = row.lat == null || row.lat === "" ? null : Number(row.lat);
  const lng = row.lng == null || row.lng === "" ? null : Number(row.lng);
  const stationId = String(row.stationId ?? row.id ?? "").trim().slice(0, 80);
  const name = String(row.name ?? "").trim().slice(0, 120);
  if (!stationId && !name) return null;
  return {
    id: String(row.id ?? stationId ?? crypto.randomUUID()).slice(0, 80),
    stationId: stationId || name,
    name: name || stationId,
    lat: lat != null && Number.isFinite(lat) && Math.abs(lat) <= 90 ? lat : null,
    lng: lng != null && Number.isFinite(lng) && Math.abs(lng) <= 180 ? lng : null,
    pricePerGallon: Math.round(pricePerGallon * 1000) / 1000,
    grade,
    source: String(row.source ?? "manual").trim().slice(0, 80) || "manual",
    updatedAt: String(row.updatedAt ?? new Date().toISOString()),
  };
}

export function sanitizeAreaAverage(value: unknown): FuelAreaAverage | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const pricePerGallon = Number(row.pricePerGallon ?? row.areaAverage);
  if (!Number.isFinite(pricePerGallon) || pricePerGallon <= 0 || pricePerGallon > 20) return null;
  const gradeRaw = String(row.grade ?? "regular").toLowerCase();
  return {
    pricePerGallon: Math.round(pricePerGallon * 1000) / 1000,
    grade: isFuelGrade(gradeRaw) ? gradeRaw : "regular",
    source: String(row.source ?? "manual").trim().slice(0, 80) || "manual",
    updatedAt: String(row.updatedAt ?? new Date().toISOString()),
  };
}

export function loadFuelProfile(): FuelProfile {
  if (typeof window === "undefined") return DEFAULT_FUEL_PROFILE;
  try {
    const raw = window.localStorage.getItem(FUEL_PROFILE_KEY);
    return raw ? upgradeUnusedFuelBaseline(sanitizeFuelProfile(JSON.parse(raw) as unknown)) : DEFAULT_FUEL_PROFILE;
  } catch {
    return DEFAULT_FUEL_PROFILE;
  }
}

export function fuelGradeLabel(grade: FuelGrade, octaneMin?: number, octaneMax?: number): string {
  if (grade === "premium") {
    const min = octaneMin ?? DEFAULT_FUEL_PROFILE.octaneMin;
    const max = octaneMax ?? DEFAULT_FUEL_PROFILE.octaneMax;
    return `Premium Unleaded (${min}–${max} octane)`;
  }
  return FUEL_GRADE_LABELS[grade];
}

export function saveFuelProfile(profile: FuelProfile): void {
  window.localStorage.setItem(FUEL_PROFILE_KEY, JSON.stringify(profile));
}

export function loadFuelPrices(): { prices: FuelPrice[]; areaAverage: FuelAreaAverage | null } {
  if (typeof window === "undefined") return { prices: [], areaAverage: null };
  try {
    const raw = window.localStorage.getItem(FUEL_PRICES_KEY);
    if (!raw) return { prices: [], areaAverage: null };
    const parsed = JSON.parse(raw) as { prices?: unknown; areaAverage?: unknown };
    const prices = Array.isArray(parsed.prices)
      ? parsed.prices.map(sanitizeFuelPrice).filter((row): row is FuelPrice => row !== null)
      : [];
    return { prices, areaAverage: sanitizeAreaAverage(parsed.areaAverage) };
  } catch {
    return { prices: [], areaAverage: null };
  }
}

export function saveFuelPrices(prices: FuelPrice[], areaAverage: FuelAreaAverage | null): void {
  window.localStorage.setItem(FUEL_PRICES_KEY, JSON.stringify({ prices, areaAverage }));
}

export function matchStationPrice(station: FuelStation, prices: FuelPrice[], grade: FuelGrade): FuelPrice | null {
  const exact = prices.find((price) => price.stationId === station.id && price.grade === grade);
  if (exact) return exact;
  return (
    prices.find((price) => {
      if (price.grade !== grade) return false;
      if (price.lat == null || price.lng == null) return price.name.toLowerCase() === station.name.toLowerCase();
      const dLat = price.lat - station.lat;
      const dLng = price.lng - station.lng;
      return Math.hypot(dLat, dLng) < 0.002;
    }) ?? null
  );
}

export type RefillQuote = {
  price: FuelPrice | null;
  refillCost: number | null;
  extraMiles: number;
  extraFuelCost: number | null;
  netCost: number | null;
  savingsVsNearest: number | null;
  savingsVsArea: number | null;
};

export function quoteRefill(input: {
  gallonsToFill: number;
  avgMpg: number;
  stationMiles: number;
  nearestMiles: number;
  price: FuelPrice | null;
  nearestPrice: number | null;
  areaAverage: number | null;
}): RefillQuote {
  if (!input.price) {
    return {
      price: null,
      refillCost: null,
      extraMiles: 0,
      extraFuelCost: null,
      netCost: null,
      savingsVsNearest: null,
      savingsVsArea: null,
    };
  }
  const refillCost = input.gallonsToFill * input.price.pricePerGallon;
  const extraMiles = Math.max(0, input.stationMiles - input.nearestMiles) * 2;
  const extraGallons = input.avgMpg > 0 ? extraMiles / input.avgMpg : 0;
  const extraFuelCost = extraGallons * input.price.pricePerGallon;
  const netCost = refillCost + extraFuelCost;
  const nearestBaseline = input.nearestPrice != null ? input.gallonsToFill * input.nearestPrice : null;
  const areaBaseline = input.areaAverage != null ? input.gallonsToFill * input.areaAverage : null;
  return {
    price: input.price,
    refillCost,
    extraMiles,
    extraFuelCost,
    netCost,
    savingsVsNearest: nearestBaseline != null ? nearestBaseline - netCost : null,
    savingsVsArea: areaBaseline != null ? areaBaseline - netCost : null,
  };
}

export const CITY_SPEED_MPH = 25;
export const HIGHWAY_SPEED_MPH = 45;

export type TripMode = "one-way" | "round-trip";

export type TripFuelEstimate = {
  miles: number;
  durationSeconds: number;
  avgMph: number;
  baseMpg: number;
  effectiveMpg: number;
  cityAdjusted: boolean;
  gallons: number;
  costUsd: number | null;
  milesLeftAfter: number;
  exceedsRange: boolean;
  formula: string;
};

export const PREMIUM_GRADE: FuelGrade = "premium";

export function premiumPricesInArea(
  prices: FuelPrice[],
  origin: { lat: number; lng: number } | null,
  radiusMiles = 10,
): FuelPrice[] {
  const radiusMeters = radiusMiles * 1609.344;
  return prices.filter((price) => {
    if (price.grade !== PREMIUM_GRADE) return false;
    if (!origin || price.lat == null || price.lng == null) return true;
    const meters = Math.hypot(
      (price.lat - origin.lat) * 111320,
      (price.lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180),
    );
    return meters <= radiusMeters * 1.15;
  });
}

export function computePremiumAreaAverage(
  prices: FuelPrice[],
  origin: { lat: number; lng: number } | null,
  radiusMiles = 10,
): FuelAreaAverage | null {
  const rows = premiumPricesInArea(prices, origin, radiusMiles);
  if (rows.length === 0) return null;
  const average = rows.reduce((sum, row) => sum + row.pricePerGallon, 0) / rows.length;
  return {
    pricePerGallon: Math.round(average * 1000) / 1000,
    grade: PREMIUM_GRADE,
    source: `${rows.length} tracked Premium station${rows.length === 1 ? "" : "s"}`,
    updatedAt: rows.map((row) => row.updatedAt).sort().at(-1) ?? new Date().toISOString(),
  };
}

export function destinationGasCost(input: {
  distanceMiles: number;
  mpg: number;
  pricePerGallon: number | null;
  tripMode?: TripMode;
}): { miles: number; gallons: number; costUsd: number | null } {
  const miles = Math.max(0, input.distanceMiles) * (input.tripMode === "round-trip" ? 2 : 1);
  const gallons = input.mpg > 0 ? miles / input.mpg : 0;
  return {
    miles,
    gallons,
    costUsd: input.pricePerGallon != null ? gallons * input.pricePerGallon : null,
  };
}

export function formatGasGlance(costUsd: number | null): string {
  if (costUsd == null) return "gas price needed";
  return `~$${costUsd.toFixed(2)} gas`;
}

export function currentFuelPrice(
  prices: FuelPrice[],
  areaAverage: FuelAreaAverage | null,
  grade: FuelGrade,
): { pricePerGallon: number; label: string } | null {
  if (areaAverage && areaAverage.grade === grade) {
    return { pricePerGallon: areaAverage.pricePerGallon, label: "area average" };
  }
  const latest = prices
    .filter((price) => price.grade === grade)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  if (!latest) return null;
  return { pricePerGallon: latest.pricePerGallon, label: latest.name || "logged station" };
}

export function currentPremiumPrice(
  prices: FuelPrice[],
  areaAverage: FuelAreaAverage | null,
  origin: { lat: number; lng: number } | null,
  radiusMiles = 10,
): { pricePerGallon: number; label: string } | null {
  const computed = computePremiumAreaAverage(prices, origin, radiusMiles);
  if (computed) return { pricePerGallon: computed.pricePerGallon, label: "Premium area average" };
  if (areaAverage && areaAverage.grade === PREMIUM_GRADE) {
    return { pricePerGallon: areaAverage.pricePerGallon, label: "Premium area average" };
  }
  return currentFuelPrice(prices, areaAverage, PREMIUM_GRADE);
}

export function estimateTripFuel(input: {
  distanceMeters: number;
  durationSeconds: number;
  profile: FuelProfile;
  pricePerGallon: number | null;
  tripMode: TripMode;
}): TripFuelEstimate {
  const fuel = computeFuelState(input.profile);
  const multiplier = input.tripMode === "round-trip" ? 2 : 1;
  const miles = (input.distanceMeters / 1609.344) * multiplier;
  const durationSeconds = input.durationSeconds * multiplier;
  const hours = durationSeconds / 3600;
  const avgMph = hours > 0 ? miles / hours : 0;
  const cityAdjusted = avgMph > 0 && avgMph < CITY_SPEED_MPH;
  const highwayAdjusted = avgMph >= HIGHWAY_SPEED_MPH;
  const profileMpg = input.profile.mpgOverride
    ?? (cityAdjusted ? input.profile.cityMpg : highwayAdjusted ? input.profile.highwayMpg : fuel.avgMpg);
  const effectiveMpg = profileMpg;
  const gallons = effectiveMpg > 0 ? miles / effectiveMpg : 0;
  const costUsd = input.pricePerGallon != null ? gallons * input.pricePerGallon : null;
  const milesLeftAfter = fuel.estimatedMilesLeft - miles;
  const formula = input.profile.mpgOverride
    ? "gallons = miles / MPG override"
    : cityAdjusted
      ? `gallons = miles / city MPG because average speed is under ${CITY_SPEED_MPH} mph`
      : highwayAdjusted
        ? `gallons = miles / highway MPG because average speed is at least ${HIGHWAY_SPEED_MPH} mph`
        : "gallons = miles / combined MPG";
  return {
    miles,
    durationSeconds,
    avgMph,
    baseMpg: fuel.avgMpg,
    effectiveMpg,
    cityAdjusted,
    gallons,
    costUsd,
    milesLeftAfter,
    exceedsRange: miles > fuel.estimatedMilesLeft,
    formula,
  };
}

export function rangeRingCoordinates(lat: number, lng: number, miles: number, steps = 64): [number, number][] {
  const radius = Math.max(0.05, miles) * 1609.344;
  const coords: [number, number][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    const dLat = (radius * Math.cos(angle)) / 111320;
    const dLng = (radius * Math.sin(angle)) / (111320 * Math.cos((lat * Math.PI) / 180) || 1);
    coords.push([lng + dLng, lat + dLat]);
  }
  return coords;
}
