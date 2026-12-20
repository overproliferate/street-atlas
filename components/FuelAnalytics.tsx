"use client";

import { useState } from "react";
import { ScopeFields } from "@/components/ScopeToggle";
import { downloadText } from "@/lib/pins";
import type { Scope, ScopeFilter } from "@/lib/scope";
import { filterTrips, tripAnalytics, tripsToCsv, type TripLog } from "@/lib/trips";

export default function FuelAnalytics({
  trips,
  scopeFilter,
  defaultScope,
  defaultBusinessTag,
  onLog,
}: {
  trips: TripLog[];
  scopeFilter: ScopeFilter;
  defaultScope: Scope;
  defaultBusinessTag: string;
  onLog: (trip: Omit<TripLog, "id">) => void;
}) {
  const visible = filterTrips(trips, scopeFilter);
  const stats = tripAnalytics(visible);
  const [destinationName, setDestinationName] = useState("");
  const [originName, setOriginName] = useState("");
  const [distanceMiles, setDistanceMiles] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("");
  const [gallonsUsed, setGallonsUsed] = useState("");
  const [gasPricePerGallon, setGasPricePerGallon] = useState("");
  const [roundTrip, setRoundTrip] = useState(false);
  const [scope, setScope] = useState<Scope>(defaultScope);
  const [businessTag, setBusinessTag] = useState(defaultBusinessTag);

  function submitManual() {
    const miles = Number(distanceMiles);
    const minutes = Number(durationMinutes);
    const gallons = Number(gallonsUsed);
    const price = Number(gasPricePerGallon || 0);
    if (!destinationName.trim() || !Number.isFinite(miles) || !Number.isFinite(minutes) || !Number.isFinite(gallons)) {
      return;
    }
    onLog({
      date: new Date().toISOString(),
      destinationName: destinationName.trim(),
      originName: originName.trim() || undefined,
      distanceMiles: miles,
      durationMinutes: minutes,
      gallonsUsed: gallons,
      gasPricePerGallon: Number.isFinite(price) ? price : 0,
      gasCostUsd: gallons * (Number.isFinite(price) ? price : 0),
      roundTrip,
      scope,
      businessTag: scope === "business" ? businessTag : undefined,
    });
    setDestinationName("");
    setDistanceMiles("");
    setDurationMinutes("");
    setGallonsUsed("");
  }

  return (
    <div className="panel-stack" data-testid="fuel-analytics">
      <p className="eyebrow">Travel & Gas Analytics</p>
      <div className="fuel-stats">
        <span>
          Today&apos;s Total {stats.today.miles.toFixed(1)} mi · {stats.today.gallons.toFixed(2)} gal · $
          {stats.today.costUsd.toFixed(2)}
        </span>
        <span>
          Daily avg {stats.dailyAverage.miles.toFixed(1)} mi · ${stats.dailyAverage.costUsd.toFixed(2)}
        </span>
      </div>
      <p className="empty-copy">
        7-day {stats.week.miles.toFixed(1)} mi · {stats.week.gallons.toFixed(2)} gal · ${stats.week.costUsd.toFixed(2)}
      </p>
      <p className="empty-copy">
        Month {stats.month.miles.toFixed(1)} mi · {stats.month.gallons.toFixed(2)} gal · ${stats.month.costUsd.toFixed(2)}
      </p>
      <div className="pin-list">
        {stats.perDestination.map((row) => (
          <article key={row.destinationName} className="pin-card">
            <strong>{row.destinationName}</strong>
            <span>
              {row.trips} trip{row.trips === 1 ? "" : "s"} · {row.miles.toFixed(1)} mi · {row.gallons.toFixed(2)} gal · $
              {row.costUsd.toFixed(2)}
            </span>
          </article>
        ))}
        {stats.perDestination.length === 0 ? <p className="empty-copy">No logged trips in this scope yet.</p> : null}
      </div>
      <button
        type="button"
        data-testid="trips-export"
        onClick={() => downloadText("street-atlas-trips.csv", tripsToCsv(visible), "text/csv")}
      >
        Export CSV
      </button>
      <p className="eyebrow">Manual trip</p>
      <label>
        Destination
        <input
          data-testid="trip-destination"
          value={destinationName}
          onChange={(event) => setDestinationName(event.target.value)}
        />
      </label>
      <label>
        Origin
        <input value={originName} onChange={(event) => setOriginName(event.target.value)} />
      </label>
      <div className="coord-grid">
        <input
          data-testid="trip-miles"
          value={distanceMiles}
          onChange={(event) => setDistanceMiles(event.target.value)}
          placeholder="Miles"
        />
        <input
          value={durationMinutes}
          onChange={(event) => setDurationMinutes(event.target.value)}
          placeholder="Minutes"
        />
      </div>
      <div className="coord-grid">
        <input value={gallonsUsed} onChange={(event) => setGallonsUsed(event.target.value)} placeholder="Gallons" />
        <input
          value={gasPricePerGallon}
          onChange={(event) => setGasPricePerGallon(event.target.value)}
          placeholder="$ / gal"
        />
      </div>
      <label className="label-toggle">
        <input type="checkbox" checked={roundTrip} onChange={(event) => setRoundTrip(event.target.checked)} />
        Round trip
      </label>
      <ScopeFields
        scope={scope}
        businessTag={businessTag}
        onScope={setScope}
        onBusinessTag={setBusinessTag}
        testId="trip-scope"
      />
      <button type="button" data-testid="trip-manual-save" onClick={submitManual}>
        Log trip
      </button>
    </div>
  );
}
