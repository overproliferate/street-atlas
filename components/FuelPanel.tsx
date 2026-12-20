"use client";

import { formatMiles, formatWhen } from "@/lib/format";
import {
  FUEL_GRADE_LABELS,
  FUEL_GRADES,
  TANK_PRESETS,
  computeFuelState,
  fuelGradeLabel,
  matchStationPrice,
  quoteRefill,
  type FuelAreaAverage,
  type FuelGrade,
  type FuelPrice,
  type FuelProfile,
  type FuelStation,
} from "@/lib/fuel";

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
}) {
  const fuel = computeFuelState(profile);
  const nearest = stations[0] ?? null;
  const nearestPrice = nearest ? matchStationPrice(nearest, prices, grade) : null;
  const quotes = stations.map((station) => {
    const price = matchStationPrice(station, prices, grade);
    return {
      station,
      quote: quoteRefill({
        gallonsToFill: fuel.gallonsToFill,
        avgMpg: fuel.avgMpg,
        stationMiles: station.distanceMeters / 1609.344,
        nearestMiles: (nearest?.distanceMeters ?? 0) / 1609.344,
        price,
        nearestPrice: nearestPrice?.pricePerGallon ?? null,
        areaAverage: areaAverage?.pricePerGallon ?? null,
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
      <div className="fuel-stats" data-testid="fuel-stats">
        <span>{fuel.gallonsRemaining.toFixed(2)} gal left</span>
        <span>{fuel.estimatedMilesLeft.toFixed(0)} mi estimated</span>
        <span>{fuel.gallonsToFill.toFixed(2)} gal to fill</span>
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
            if (Number.isFinite(value) && value > 0) onAreaAverage(value);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            const value = Number((event.target as HTMLInputElement).value);
            if (Number.isFinite(value) && value > 0) onAreaAverage(value);
          }}
        />
      </label>
      {areaAverage ? (
        <p className="empty-copy">
          Area average ${areaAverage.pricePerGallon.toFixed(3)} · {areaAverage.source} · {formatWhen(areaAverage.updatedAt)}
        </p>
      ) : (
        <p className="empty-copy">Area average not yet logged.</p>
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
                    {quote.savingsVsArea != null ? ` · vs area ${formatMoney(quote.savingsVsArea)}` : ""}
                  </span>
                ) : (
                  <span>Price not yet logged</span>
                )}
              </div>
            </button>
            <label>
              Log {grade} price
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
