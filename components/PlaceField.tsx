"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatCoord, parseCoordinates } from "@/lib/geo";
import type { SearchHit } from "@/lib/types";

export type PlaceValue = {
  label: string;
  lat: number;
  lng: number;
};

export default function PlaceField({
  label,
  value,
  onChange,
  onPickMap,
  onUseLocation,
  picks,
}: {
  label: string;
  value: PlaceValue | null;
  onChange: (value: PlaceValue | null, text: string) => void;
  onPickMap: () => void;
  onUseLocation: () => void;
  picks: PlaceValue[];
}) {
  const [draftText, setDraftText] = useState<string | null>(null);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const focused = useRef(false);
  const text = draftText ?? value?.label ?? "";
  const coordinateHit = useMemo(() => {
    const coords = parseCoordinates(text);
    if (!coords) return null;
    return {
      id: "coords",
      name: "Coordinates",
      label: `${formatCoord(coords.lat, 6)}, ${formatCoord(coords.lng, 6)}`,
      lat: coords.lat,
      lng: coords.lng,
      source: "coordinates" as const,
    };
  }, [text]);
  const visibleHits = coordinateHit ? [coordinateHit] : text.trim().length < 2 ? [] : hits;

  useEffect(() => {
    if (coordinateHit || text.trim().length < 2) return;
    const handle = window.setTimeout(() => {
      void fetch(`/api/suggest?q=${encodeURIComponent(text.trim())}`)
        .then(async (response) => {
          const body = (await response.json()) as { hits?: SearchHit[] };
          if (focused.current) setHits(body.hits ?? []);
        })
        .catch(() => setHits([]));
    }, 350);
    return () => window.clearTimeout(handle);
  }, [text, coordinateHit]);

  return (
    <div className="place-field">
      <label>
        {label}
        <input
          value={text}
          placeholder="Place, address, or lat, lng"
          autoComplete="off"
          onFocus={() => {
            focused.current = true;
          }}
          onBlur={() => {
            window.setTimeout(() => {
              focused.current = false;
              setHits([]);
            }, 120);
          }}
          onChange={(event) => {
            setDraftText(event.target.value);
            onChange(null, event.target.value);
          }}
        />
      </label>
      {visibleHits.length > 0 ? (
        <ul className="suggest-list">
          {visibleHits.map((hit) => (
            <li key={hit.id}>
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  const next = { label: hit.name === "Coordinates" ? hit.label : hit.name, lat: hit.lat, lng: hit.lng };
                  setDraftText(next.label);
                  setHits([]);
                  onChange(next, next.label);
                }}
              >
                <strong>{hit.name}</strong>
                <span>{hit.label}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="place-actions">
        <button type="button" onClick={onUseLocation}>
          Use My Location
        </button>
        <button type="button" onClick={onPickMap}>
          Click map
        </button>
      </div>
      {picks.length > 0 ? (
        <select
          defaultValue=""
          onChange={(event) => {
            const pick = picks[Number(event.target.value)];
            if (!pick) return;
            setDraftText(pick.label);
            onChange(pick, pick.label);
            event.target.value = "";
          }}
        >
          <option value="">Pick a saved place</option>
          {picks.map((pick, index) => (
            <option key={`${pick.label}-${index}`} value={index}>
              {pick.label}
            </option>
          ))}
        </select>
      ) : null}
    </div>
  );
}
