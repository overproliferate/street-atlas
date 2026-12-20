"use client";

import { useState } from "react";
import { formatMiles, formatWhen } from "@/lib/format";
import {
  FUEL_GRADE_LABELS,
  FUEL_GRADES,
  TANK_PRESETS,
  computeFuelState,
  fuelGradeLabel,
  computePremiumAreaAverage,
  matchStationPrice,
  quoteRefill,
  type FuelAreaAverage,
  type FuelGrade,
  type FuelPrice,
  type FuelProfile,
  type FuelStation,
} from "@/lib/fuel";
import type { FillUp } from "@/lib/fillups";
import { BASELINE_MPG } from "@/lib/fillups";
import type { MileageSnapshot } from "@/lib/mileage";
import { matchesScope, type ScopeFilter } from "@/lib/scope";

export default function FuelPanel({
  profile,
  prices,
  areaAverage,
  stations,
  grade,
  radius,
  rangeRing,
  loading,
  error,
  keyInput,
  originLabel,
  mileage,
  fillUps,
  scopeFilter,
  onProfile,
  onGrade,
  onRadius,
  onRangeRing,
  onSearch,
  onKeyInput,
  onSaveKey,
  onStationPrice,
  onAreaAverage,
  onFly,
  onDirections,
  onFillUp,
  onResetMpg,
}: {
  profile: FuelProfile;
  prices: FuelPrice[];
  areaAverage: FuelAreaAverage | null;
  stations: FuelStation[];
  grade: FuelGrade;
  radius: 1 | 3 | 5 | 10;
  rangeRing: boolean;
  loading: boolean;
  error: string;
  keyInput: string;
  originLabel: string;
  mileage: MileageSnapshot | null;
  fillUps: FillUp[];
  scopeFilter: ScopeFilter;
  onProfile: (profile: FuelProfile) => void;
  onGrade: (grade: FuelGrade) => void;
  onRadius: (radius: 1 | 3 | 5 | 10) => void;
  onRangeRing: (value: boolean) => void;
  onSearch: () => void;
  onKeyInput: (value: string) => void;
  onSaveKey: () => void;
  onStationPrice: (station: FuelStation, pricePerGallon: number) => void;
  onAreaAverage: (pricePerGallon: number) => void;
  onFly: (station: FuelStation) => void;
  onDirections: (station: FuelStation) => void;
  onFillUp: (fillUp: Partial<FillUp> & { gallons: number }) => void;
  onResetMpg: () => void;
}) {
  const fuel = computeFuelState(profile);
  const [odometerInput, setOdometerInput] = useState(String(profile.odometerMiles ?? 0));
  const [tankGallonsInput, setTankGallonsInput] = useState(fuel.gallonsRemaining.toFixed(2));
  const [lastAreaAverage, setLastAreaAverage] = useState<number | null>(null);
  const [fillGallons, setFillGallons] = useState("");
  const [fillCost, setFillCost] = useState("");
  const [fillPrice, setFillPrice] = useState("");
  const [fillOdometer, setFillOdometer] = useState("");
  const [fillMiles, setFillMiles] = useState("");
  const [fillStation, setFillStation] = useState("");
  const [fillFullTank, setFillFullTank] = useState(true);
  const [fillLogged, setFillLogged] = useState(false);
  const visibleFillUps = fillUps.filter((row) => matchesScope(row.scope, scopeFilter));
  const nearest = stations[0] ?? null;
  const nearestPrice = nearest ? matchStationPrice(nearest, prices, "premium") : null;
  const premiumAverage = computePremiumAreaAverage(prices, null, 10) ?? (areaAverage?.grade === "premium" ? areaAverage : null);
  const quotes = stations.map((station) => {
    const price = matchStationPrice(station, prices, "premium");
    return {
      station,
      quote: quoteRefill({
        gallonsToFill: fuel.gallonsToFill,
        avgMpg: fuel.avgMpg,
        stationMiles: station.distanceMeters / 1609.344,
        nearestMiles: (nearest?.distanceMeters ?? 0) / 1609.344,
        price,
        nearestPrice: nearestPrice?.pricePerGallon ?? null,
        areaAverage: premiumAverage?.pricePerGallon ?? null,
      }),
    };
  });
  const priced = quotes.filter((row) => row.quote.netCost != null);
  const cheapest = priced.reduce<(typeof priced)[number] | null>((best, row) => {
    if (!best || (row.quote.netCost ?? Infinity) < (best.quote.netCost ?? Infinity)) return row;
    return best;
  }, null);

  function patch(partial: Partial<FuelProfile>) {
    onProfile({ ...profile, ...partial, updatedAt: new Date().toISOString() });
  }

  return (
    <div className="panel-stack" data-testid="fuel-panel">
      <p className="empty-copy">
        Tank math uses the saved vehicle profile. Station prices appear only after you or an agent logs a real price.
      </p>
      {fuel.lowFuel ? (
        <p className="fuel-warning" data-testid="fuel-warning">
          Low fuel: {fuel.tankPercent.toFixed(0)}% tank · about {fuel.estimatedMilesLeft.toFixed(0)} miles left.
        </p>
      ) : null}
      <label>
        Vehicle
        <input
          data-testid="fuel-vehicle"
          value={profile.vehicleName}
          onChange={(event) => patch({ vehicleName: event.target.value })}
        />
      </label>
      <div className="coord-grid">
        <label>
          Tank gallons
          <input
            type="number"
            min={1}
            max={80}
            step="0.1"
            value={profile.tankCapacity}
            data-testid="fuel-tank-gallons"
            onChange={(event) => patch({ tankCapacity: Number(event.target.value), gallonsOverride: null })}
          />
        </label>
        <label>
          Combined MPG
          <input
            data-testid="fuel-combined-mpg"
            type="number"
            min={1}
            max={200}
            step="0.1"
            value={profile.avgMpg}
            onChange={(event) => patch({ avgMpg: Number(event.target.value) })}
          />
        </label>
      </div>
      <div className="coord-grid">
        <label>
          City MPG
          <input
            data-testid="fuel-city-mpg"
            type="number"
            min={1}
            max={200}
            step="0.1"
            value={profile.cityMpg}
            onChange={(event) => patch({ cityMpg: Number(event.target.value) })}
          />
        </label>
        <label>
          Highway MPG
          <input
            data-testid="fuel-highway-mpg"
            type="number"
            min={1}
            max={200}
            step="0.1"
            value={profile.highwayMpg}
            onChange={(event) => patch({ highwayMpg: Number(event.target.value) })}
          />
        </label>
      </div>
      <div className="coord-grid">
        <label>
          Octane min
          <input
            data-testid="fuel-octane-min"
            type="number"
            min={80}
            max={100}
            step="1"
            value={profile.octaneMin}
            onChange={(event) => patch({ octaneMin: Number(event.target.value) })}
          />
        </label>
        <label>
          Octane max
          <input
            data-testid="fuel-octane-max"
            type="number"
            min={profile.octaneMin}
            max={100}
            step="1"
            value={profile.octaneMax}
            onChange={(event) => patch({ octaneMax: Number(event.target.value) })}
          />
        </label>
      </div>
      <p className="empty-copy" data-testid="fuel-grade-label">
        Fuel grade: {fuelGradeLabel(profile.fuelGrade, profile.octaneMin, profile.octaneMax)}
        {grade !== "premium" ? " · destination costs still use Premium area average" : ""}
      </p>
      <label>
        Tank level {fuel.tankPercent.toFixed(0)}%
        <input
          data-testid="fuel-tank-slider"
          type="range"
          min={0}
          max={100}
          value={Math.round(fuel.tankPercent)}
          onChange={(event) => patch({ tankPercent: Number(event.target.value), gallonsOverride: null })}
        />
      </label>
      <div className="chip-row">
        {TANK_PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            className={Math.round(fuel.tankPercent) === preset.percent ? "chip active" : "chip"}
            data-testid={`fuel-tank-${preset.label.toLowerCase().replace("/", "")}`}
            onClick={() => patch({ tankPercent: preset.percent, gallonsOverride: null })}
          >
            {preset.label}
          </button>
        ))}
      </div>
      <div className="coord-grid">
        <label>
          Gallons override
          <input
            type="number"
            min={0}
            max={profile.tankCapacity}
            step="0.1"
            value={profile.gallonsOverride ?? ""}
            placeholder="Optional"
            onChange={(event) =>
              patch({
                gallonsOverride: event.target.value === "" ? null : Number(event.target.value),
              })
            }
          />
        </label>
        <label>
          MPG override
          <input
            type="number"
            min={1}
            max={200}
            step="0.1"
            value={profile.mpgOverride ?? ""}
            placeholder="Optional"
            onChange={(event) =>
              patch({
                mpgOverride: event.target.value === "" ? null : Number(event.target.value),
              })
            }
          />
        </label>
      </div>
      <div className="coord-grid">
        <label>
          Current gallons
          <input
            data-testid="fuel-current-gallons"
            type="number"
            min={0}
            max={profile.tankCapacity}
            step="0.1"
            value={tankGallonsInput}
            onChange={(event) => setTankGallonsInput(event.target.value)}
            onBlur={() => {
              const gallons = Number(tankGallonsInput);
              if (!Number.isFinite(gallons)) return;
              patch({
                gallonsOverride: gallons,
                tankPercent: profile.tankCapacity > 0 ? (gallons / profile.tankCapacity) * 100 : 0,
              });
            }}
          />
        </label>
        <label>
          Odometer miles
          <input
            data-testid="fuel-odometer"
            type="number"
            min={0}
            step="0.1"
            value={odometerInput}
            onChange={(event) => setOdometerInput(event.target.value)}
            onBlur={() => {
              const miles = Number(odometerInput);
              if (!Number.isFinite(miles) || miles < 0) return;
              patch({ odometerMiles: miles });
            }}
          />
        </label>
      </div>
      <div className="fuel-stats" data-testid="fuel-stats">
        <span>{fuel.gallonsRemaining.toFixed(2)} gal left</span>
        <span>{fuel.estimatedMilesLeft.toFixed(0)} mi estimated</span>
        <span>{fuel.gallonsToFill.toFixed(2)} gal to fill</span>
      </div>
      <div className="fuel-stats" data-testid="gps-mileage">
        <span>GPS today {(mileage?.todayMiles ?? 0).toFixed(1)} mi</span>
        <span>Trip {(mileage?.tripMiles ?? 0).toFixed(1)} mi</span>
        <span>Odometer {(profile.odometerMiles ?? 0).toFixed(1)} mi</span>
      </div>
      <p className="eyebrow">Fill-up & MPG calibration</p>
      <p className="empty-copy" data-testid="fuel-calibrated-mpg">
        Active MPG {fuel.avgMpg.toFixed(1)}
        {profile.mpgCalibratedAt ? ` · calibrated ${formatWhen(profile.mpgCalibratedAt)}` : ` · baseline ${BASELINE_MPG}`}
      </p>
      <div className="coord-grid">
        <input
          data-testid="fillup-gallons"
          value={fillGallons}
          onChange={(event) => setFillGallons(event.target.value)}
          placeholder="Gallons added"
        />
        <input
          data-testid="fillup-cost"
          value={fillCost}
          onChange={(event) => setFillCost(event.target.value)}
          placeholder="Total cost"
        />
      </div>
      <div className="coord-grid">
        <input
          data-testid="fillup-price"
          value={fillPrice}
          onChange={(event) => setFillPrice(event.target.value)}
          placeholder="$ / gal"
        />
        <input
          data-testid="fillup-odometer"
          value={fillOdometer}
          onChange={(event) => setFillOdometer(event.target.value)}
          placeholder="Odometer"
        />
      </div>
      <div className="coord-grid">
        <input
          data-testid="fillup-miles"
          value={fillMiles}
          onChange={(event) => setFillMiles(event.target.value)}
          placeholder="Miles since last fill"
        />
        <input
          data-testid="fillup-station"
          value={fillStation}
          onChange={(event) => setFillStation(event.target.value)}
          placeholder="Station name"
        />
      </div>
      <label className="label-toggle">
        <input
          type="checkbox"
          data-testid="fillup-full-tank"
          checked={fillFullTank}
          onChange={(event) => setFillFullTank(event.target.checked)}
        />
        Full tank
      </label>
      <button
        type="button"
        className={fillLogged ? "fillup-logged" : ""}
        data-testid="fillup-save"
        onClick={() => {
          const gallons = Number(fillGallons);
          if (!Number.isFinite(gallons) || gallons <= 0) return;
          onFillUp({
            gallons,
            totalCost: fillCost ? Number(fillCost) : null,
            pricePerGallon: fillPrice ? Number(fillPrice) : null,
            odometerMiles: fillOdometer ? Number(fillOdometer) : null,
            milesSince: fillMiles ? Number(fillMiles) : null,
            stationName: fillStation,
            fullTank: fillFullTank,
            scope: scopeFilter === "business" ? "business" : "personal",
          });
          setFillGallons("");
          setFillCost("");
          setFillPrice("");
          setFillMiles("");
          setFillLogged(true);
          window.setTimeout(() => setFillLogged(false), 1400);
        }}
      >
        {fillLogged ? "Fill-up logged" : "Log fill-up"}
      </button>
      <button type="button" data-testid="mpg-reset" onClick={onResetMpg}>
        Reset MPG to {BASELINE_MPG} baseline
      </button>
      <div className="fillup-list" data-testid="fillup-list">
        {visibleFillUps.map((row) => (
          <article key={row.id} className="pin-card">
            <strong>{row.stationName || "Fill-up"}</strong>
            <span>
              {row.gallons.toFixed(2)} gal
              {row.totalCost != null ? ` · $${row.totalCost.toFixed(2)}` : ""}
              {row.computedMpg != null ? ` · ${row.computedMpg.toFixed(1)} MPG` : ""}
              {row.fullTank ? " · full tank" : ""}
            </span>
          </article>
        ))}
        {visibleFillUps.length === 0 ? <p className="empty-copy">No fill-ups logged in this scope yet.</p> : null}
      </div>
      <label className="label-toggle">
        <input
          type="checkbox"
          data-testid="fuel-range-ring"
          checked={rangeRing}
          onChange={(event) => onRangeRing(event.target.checked)}
        />
        Draw remaining range ring around {originLabel}
      </label>
      <label>
        API key for fuel sync
        <input
          type="password"
          value={keyInput}
          onChange={(event) => onKeyInput(event.target.value)}
          autoComplete="off"
          data-testid="fuel-key"
        />
      </label>
      <button type="button" onClick={onSaveKey}>
        Load shared fuel data
      </button>
      <div className="chip-row">
        {FUEL_GRADES.map((value) => (
          <button
            key={value}
            type="button"
            className={profile.fuelGrade === value ? "chip active" : "chip"}
            data-testid={`fuel-grade-${value}`}
            onClick={() => {
              onGrade(value);
              patch({ fuelGrade: value });
            }}
          >
            {FUEL_GRADE_LABELS[value]}
          </button>
        ))}
      </div>
      <div className="chip-row">
        {([1, 3, 5, 10] as const).map((miles) => (
          <button
            key={miles}
            type="button"
            className={radius === miles ? "chip active" : "chip"}
            onClick={() => onRadius(miles)}
          >
            {miles} mi
          </button>
        ))}
      </div>
      <label>
        Area average $/gal
        <input
          data-testid="fuel-area-average"
          type="number"
          min={0.01}
          max={20}
          step="0.001"
          defaultValue={areaAverage?.pricePerGallon ?? ""}
          placeholder="Log a real area average"
          onBlur={(event) => {
            const value = Number(event.target.value);
            if (Number.isFinite(value) && value > 0 && value !== lastAreaAverage) {
              setLastAreaAverage(value);
              onAreaAverage(value);
            }
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            const value = Number((event.target as HTMLInputElement).value);
            if (Number.isFinite(value) && value > 0 && value !== lastAreaAverage) {
              setLastAreaAverage(value);
              onAreaAverage(value);
            }
          }}
        />
      </label>
      {premiumAverage ? (
        <p className="empty-copy" data-testid="premium-area-average">
          Premium area average ${premiumAverage.pricePerGallon.toFixed(3)} / gal · {premiumAverage.source} ·{" "}
          {formatWhen(premiumAverage.updatedAt)}
        </p>
      ) : (
        <p className="empty-copy">Premium area average not yet available. Log Premium station prices to compute it.</p>
      )}
      <button type="button" data-testid="fuel-search" onClick={onSearch} disabled={loading}>
        {loading ? "Finding stations" : "Find nearby gas stations"}
      </button>
      {error ? <p className="search-error">{error}</p> : null}
      {cheapest ? (
        <p className="fuel-cheapest" data-testid="fuel-cheapest">
          Cheapest nearby refill: {cheapest.station.name} · ${cheapest.quote.netCost?.toFixed(2)} net
        </p>
      ) : (
        <p className="empty-copy">No logged station prices yet, so no cheapest refill is ranked.</p>
      )}
      <div className="pin-list">
        {quotes.map(({ station, quote }) => (
          <article
            key={station.id}
            className={cheapest?.station.id === station.id ? "pin-card selected" : "pin-card"}
          >
            <button type="button" className="pin-main item-main" onClick={() => onFly(station)}>
              <div>
                <strong>{station.name}</strong>
                <span>
                  {station.brand ? `${station.brand} · ` : ""}
                  {formatMiles(station.distanceMeters)}
                  {station.address ? ` · ${station.address}` : ""}
                </span>
                {quote.price ? (
                  <span>
                    ${quote.price.pricePerGallon.toFixed(3)} / gal · refill ${quote.refillCost?.toFixed(2)} · net $
                    {quote.netCost?.toFixed(2)}
                    {quote.savingsVsNearest != null ? ` · vs nearest ${formatMoney(quote.savingsVsNearest)}` : ""}
                    {quote.savingsVsArea != null ? ` · vs Premium area ${formatMoney(quote.savingsVsArea)}` : ""}
                  </span>
                ) : (
                  <span>Price not yet logged</span>
                )}
              </div>
            </button>
            <label>
              Log Premium price
              <input
                type="number"
                min={0.01}
                max={20}
                step="0.001"
                placeholder="Price not yet logged"
                data-testid="fuel-station-price"
                onBlur={(event) => {
                  const value = Number(event.target.value);
                  if (Number.isFinite(value) && value > 0) onStationPrice(station, value);
                }}
              />
            </label>
            <div className="pin-actions">
              <button type="button" onClick={() => onDirections(station)}>
                Directions
              </button>
            </div>
          </article>
        ))}
        {stations.length === 0 ? <p className="empty-copy">Search nearby to load real gas stations.</p> : null}
      </div>
    </div>
  );
}

function formatMoney(value: number): string {
  const sign = value >= 0 ? "save" : "cost";
  return `${sign} $${Math.abs(value).toFixed(2)}`;
}
