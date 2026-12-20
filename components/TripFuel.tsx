"use client";

import { useEffect, useState } from "react";
import { formatDuration } from "@/lib/format";
import { ScopeFields } from "@/components/ScopeToggle";
import {
  computeFuelState,
  estimateTripFuel,
  type FuelProfile,
  type TripMode,
} from "@/lib/fuel";
import type { Scope } from "@/lib/scope";
import type { TripLog } from "@/lib/trips";

type DriveEstimate = {
  distanceMeters: number;
  durationSeconds: number;
};

const routeCache = new Map<string, DriveEstimate>();

function routeCacheKey(
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number },
): string {
  return `${origin.lat.toFixed(5)},${origin.lng.toFixed(5)}>${destination.lat.toFixed(5)},${destination.lng.toFixed(5)}`;
}

async function fetchDriveEstimate(
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number },
): Promise<DriveEstimate> {
  const key = routeCacheKey(origin, destination);
  const cached = routeCache.get(key);
  if (cached) return cached;
  const params = new URLSearchParams({
    mode: "driving",
    fromLat: String(origin.lat),
    fromLng: String(origin.lng),
    toLat: String(destination.lat),
    toLng: String(destination.lng),
  });
  const response = await fetch(`/api/route?${params.toString()}`);
  const body = (await response.json()) as DriveEstimate & { error?: string };
  if (!response.ok) throw new Error(body.error || "Routing failed");
  const estimate = { distanceMeters: body.distanceMeters, durationSeconds: body.durationSeconds };
  routeCache.set(key, estimate);
  return estimate;
}

export default function TripFuel({
  origin,
  destination,
  knownRoute,
  profile,
  pricePerGallon,
  priceLabel,
  tripMode,
  onTripMode,
  onNeedPrice,
  destinationId,
  destinationName,
  originName,
  defaultScope = "personal",
  defaultBusinessTag = "",
  onLogTrip,
}: {
  origin: { lat: number; lng: number; label?: string } | null;
  destination: { lat: number; lng: number; label?: string } | null;
  knownRoute?: DriveEstimate | null;
  profile: FuelProfile;
  pricePerGallon: number | null;
  priceLabel?: string;
  tripMode: TripMode;
  onTripMode: (mode: TripMode) => void;
  onNeedPrice?: () => void;
  destinationId?: string;
  destinationName?: string;
  originName?: string;
  defaultScope?: Scope;
  defaultBusinessTag?: string;
  onLogTrip?: (trip: Omit<TripLog, "id">) => void;
}) {
  const [logScope, setLogScope] = useState<Scope>(defaultScope);
  const [logBusinessTag, setLogBusinessTag] = useState(defaultBusinessTag);
  const [fetchedRoute, setFetchedRoute] = useState<DriveEstimate | null>(null);
  const [error, setError] = useState("");
  const route = knownRoute ?? (origin && destination ? fetchedRoute : null);
  const originLat = origin?.lat;
  const originLng = origin?.lng;
  const destinationLat = destination?.lat;
  const destinationLng = destination?.lng;

  useEffect(() => {
    if (knownRoute || originLat == null || originLng == null || destinationLat == null || destinationLng == null) return;
    let cancelled = false;
    void fetchDriveEstimate(
      { lat: originLat, lng: originLng },
      { lat: destinationLat, lng: destinationLng },
    )
      .then((estimate) => {
        if (!cancelled) {
          setFetchedRoute(estimate);
          setError("");
        }
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setFetchedRoute(null);
          setError(reason instanceof Error ? reason.message : "Could not estimate the drive.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [knownRoute, originLat, originLng, destinationLat, destinationLng]);

  const fuel = computeFuelState(profile);
  const estimate = route
    ? estimateTripFuel({
        distanceMeters: route.distanceMeters,
        durationSeconds: route.durationSeconds,
        profile,
        pricePerGallon,
        tripMode,
      })
    : null;

  return (
    <div className="trip-fuel" data-testid="trip-fuel">
      <div className="segmented" data-testid="trip-mode-toggle">
        <button
          type="button"
          className={tripMode === "one-way" ? "active" : ""}
          data-testid="trip-one-way"
          onClick={() => onTripMode("one-way")}
        >
          One-Way
        </button>
        <button
          type="button"
          className={tripMode === "round-trip" ? "active" : ""}
          data-testid="trip-round-trip"
          onClick={() => onTripMode("round-trip")}
        >
          Round-Trip
        </button>
      </div>
      {!origin ? <p className="empty-copy">Turn on My Location or set a From point to estimate fuel.</p> : null}
      {error ? <p className="search-error">{error}</p> : null}
      {estimate ? (
        <>
          <strong>
            {estimate.miles.toFixed(estimate.miles < 10 ? 2 : 1)} mi · {formatDuration(estimate.durationSeconds)}
          </strong>
          <span>
            {estimate.gallons.toFixed(2)} gal
            {estimate.costUsd != null ? ` · ~$${estimate.costUsd.toFixed(2)} gas` : " · Premium area average not yet logged"}
          </span>
          <span>
            {estimate.effectiveMpg.toFixed(1)} MPG
            {estimate.cityAdjusted ? ` city MPG · combined ${estimate.baseMpg.toFixed(1)}` : ""}
            {estimate.avgMph > 0 ? ` · ${estimate.avgMph.toFixed(0)} mph avg` : ""}
          </span>
          <span className="empty-copy">{estimate.formula}</span>
          {pricePerGallon != null ? (
            <span className="empty-copy">
              ${pricePerGallon.toFixed(3)} / gal{priceLabel ? ` · ${priceLabel}` : ""}
            </span>
          ) : (
            <button type="button" className="chip" onClick={onNeedPrice}>
              Set a price per gallon
            </button>
          )}
          <span className={estimate.exceedsRange ? "fuel-warning" : "tank-impact"} data-testid="tank-impact">
            {estimate.exceedsRange
              ? `Trip exceeds remaining range · ${fuel.estimatedMilesLeft.toFixed(0)} mi left in the tank`
              : `Uses ~${estimate.gallons.toFixed(2)} gal · ~${Math.max(0, estimate.milesLeftAfter).toFixed(0)} mi left after trip`}
          </span>
          {onLogTrip ? (
            <>
              <ScopeFields
                scope={logScope}
                businessTag={logBusinessTag}
                onScope={setLogScope}
                onBusinessTag={setLogBusinessTag}
                testId="log-trip-scope"
              />
              <button
                type="button"
                data-testid="log-trip"
                onClick={() =>
                  onLogTrip({
                    date: new Date().toISOString(),
                    destinationId,
                    destinationName: destinationName || destination?.label || "Trip",
                    originName: originName || origin?.label,
                    distanceMiles: estimate.miles,
                    durationMinutes: estimate.durationSeconds / 60,
                    gallonsUsed: estimate.gallons,
                    gasPricePerGallon: pricePerGallon ?? 0,
                    gasCostUsd: estimate.costUsd ?? 0,
                    roundTrip: tripMode === "round-trip",
                    scope: logScope,
                    businessTag: logScope === "business" ? logBusinessTag : undefined,
                  })
                }
              >
                Log Trip
              </button>
            </>
          ) : null}
        </>
      ) : origin && destination && !error ? (
        <p className="empty-copy">Estimating drive fuel…</p>
      ) : null}
    </div>
  );
}

export function TripTotal({
  stops,
  origin,
  profile,
  pricePerGallon,
  tripMode,
  onTripMode,
  onNeedPrice,
}: {
  stops: Array<{ label: string; lat: number; lng: number }>;
  origin: { lat: number; lng: number } | null;
  profile: FuelProfile;
  pricePerGallon: number | null;
  tripMode: TripMode;
  onTripMode: (mode: TripMode) => void;
  onNeedPrice?: () => void;
}) {
  const [totals, setTotals] = useState<{ miles: number; durationSeconds: number } | null>(null);
  const [error, setError] = useState("");

  const stopsKey = stops.map((stop) => `${stop.lat},${stop.lng}`).join("|");
  const originLat = origin?.lat;
  const originLng = origin?.lng;

  useEffect(() => {
    if (originLat == null || originLng == null || stops.length < 2) return;
    let cancelled = false;
    async function run() {
      const start = { lat: originLat!, lng: originLng! };
      const ordered = nearestNeighbor(start, stops);
      let milesMeters = 0;
      let durationSeconds = 0;
      let from = start;
      try {
        for (const stop of ordered) {
          const body = await fetchDriveEstimate(from, stop);
          milesMeters += body.distanceMeters;
          durationSeconds += body.durationSeconds;
          from = stop;
        }
        if (tripMode === "round-trip") {
          const body = await fetchDriveEstimate(from, start);
          milesMeters += body.distanceMeters;
          durationSeconds += body.durationSeconds;
        }
        if (!cancelled) {
          setTotals({ miles: milesMeters, durationSeconds });
          setError("");
        }
      } catch (reason) {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "Could not total the trip.");
      }
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [originLat, originLng, stops, stopsKey, tripMode]);

  if (stops.length < 2) return null;
  const estimate = origin && totals
    ? estimateTripFuel({
        distanceMeters: totals.miles,
        durationSeconds: totals.durationSeconds,
        profile,
        pricePerGallon,
        tripMode: "one-way",
      })
    : null;

  return (
    <div className="trip-fuel trip-total" data-testid="trip-total">
      <p className="eyebrow">Trip Total</p>
      <div className="segmented">
        <button
          type="button"
          className={tripMode === "one-way" ? "active" : ""}
          onClick={() => onTripMode("one-way")}
        >
          One-Way
        </button>
        <button
          type="button"
          className={tripMode === "round-trip" ? "active" : ""}
          onClick={() => onTripMode("round-trip")}
        >
          Round-Trip
        </button>
      </div>
      <p className="empty-copy">{stops.length} planned to-do stops from the current origin.</p>
      {error ? <p className="search-error">{error}</p> : null}
      {estimate ? (
        <>
          <strong>
            {estimate.miles.toFixed(1)} mi · {formatDuration(estimate.durationSeconds)}
          </strong>
          <span>
            {estimate.gallons.toFixed(2)} gal
            {estimate.costUsd != null ? ` · ~$${estimate.costUsd.toFixed(2)} gas` : " · Premium area average not yet logged"}
          </span>
          {pricePerGallon == null ? (
            <button type="button" className="chip" onClick={onNeedPrice}>
              Set a price per gallon
            </button>
          ) : null}
        </>
      ) : (
        <p className="empty-copy">Adding up drive fuel for planned stops…</p>
      )}
    </div>
  );
}

function nearestNeighbor(
  origin: { lat: number; lng: number },
  stops: Array<{ label: string; lat: number; lng: number }>,
) {
  const remaining = [...stops];
  const ordered: typeof stops = [];
  let current = origin;
  while (remaining.length > 0) {
    remaining.sort((a, b) => distance(current, a) - distance(current, b));
    const next = remaining.shift();
    if (!next) break;
    ordered.push(next);
    current = next;
  }
  return ordered;
}

function distance(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  return Math.hypot(a.lat - b.lat, a.lng - b.lng);
}
