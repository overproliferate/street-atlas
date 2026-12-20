"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Map as MapLibreMap,
  Marker,
  setWorkerUrl,
  type GeoJSONSource,
  type MapMouseEvent,
  type StyleSpecification,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  BASEMAPS,
  buildingPaint,
  styleForBasemap,
} from "@/lib/basemaps";
import {
  formatCoord,
  formatDistance,
  haversineMeters,
  parseCoordinates,
  pathDistanceMeters,
} from "@/lib/geo";
import {
  MAX_IMPORT_BYTES,
  createPinId,
  downloadText,
  loadPins,
  parsePinsCsv,
  pinsToCsv,
  sanitizePins,
  savePins,
} from "@/lib/pins";
import {
  CATEGORY_COLORS,
  DEFAULT_CENTER,
  PIN_CATEGORIES,
  type BasemapId,
  type MeasurePoint,
  type Pin,
  type PinCategory,
  type SearchHit,
} from "@/lib/types";

setWorkerUrl("/maplibre-gl-worker.mjs");

type DraftPin = {
  id?: string;
  title: string;
  category: PinCategory;
  tags: string;
  lat: number;
  lng: number;
  address: string;
  notes: string;
};

type HudState = {
  lat: number;
  lng: number;
  zoom: number;
  pitch: number;
  bearing: number;
};

const EMPTY_DRAFT: DraftPin = {
  title: "",
  category: "Landmark",
  tags: "",
  lat: DEFAULT_CENTER.lat,
  lng: DEFAULT_CENTER.lng,
  address: "",
  notes: "",
};

export default function MapApp() {
  const mapNodeRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const pinMarkersRef = useRef<Marker[]>([]);
  const searchMarkerRef = useRef<Marker | null>(null);
  const locateMarkerRef = useRef<Marker | null>(null);
  const measureMarkersRef = useRef<Marker[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const appliedStyleRef = useRef("street:true");
  const flyToPinRef = useRef<(pin: Pin) => void>(() => undefined);
  const searchFocusedRef = useRef(false);

  const [pins, setPins] = useState<Pin[]>(() => loadPins());
  const [basemap, setBasemap] = useState<BasemapId>("street");
  const [satelliteLabels, setSatelliteLabels] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth > 980);
  const [dropPinMode, setDropPinMode] = useState(false);
  const [measureMode, setMeasureMode] = useState(false);
  const [measurePoints, setMeasurePoints] = useState<MeasurePoint[]>([]);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<SearchHit[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [activeHit, setActiveHit] = useState<SearchHit | null>(null);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftPin | null>(null);
  const [pinFilter, setPinFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<PinCategory | "All">("All");
  const [hud, setHud] = useState<HudState>({
    lat: DEFAULT_CENTER.lat,
    lng: DEFAULT_CENTER.lng,
    zoom: 15.4,
    pitch: 62,
    bearing: -22,
  });
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState("");
  const [status, setStatus] = useState("");
  const [eyeLevel, setEyeLevel] = useState(true);

  const pinsRef = useRef(pins);
  const dropPinModeRef = useRef(dropPinMode);
  const measureModeRef = useRef(measureMode);
  const measurePointsRef = useRef(measurePoints);
  const basemapRef = useRef(basemap);
  const satelliteLabelsRef = useRef(satelliteLabels);

  pinsRef.current = pins;
  dropPinModeRef.current = dropPinMode;
  measureModeRef.current = measureMode;
  measurePointsRef.current = measurePoints;
  basemapRef.current = basemap;
  satelliteLabelsRef.current = satelliteLabels;

  const selectedPin = pins.find((pin) => pin.id === selectedPinId) ?? null;
  const demoCount = pins.filter((pin) => pin.demo).length;
  const coordinateHit = useMemo(() => {
    const coords = parseCoordinates(query);
    if (!coords) return null;
    return {
      id: "coords",
      name: "Coordinates",
      label: `${formatCoord(coords.lat, 6)}, ${formatCoord(coords.lng, 6)}`,
      lat: coords.lat,
      lng: coords.lng,
      source: "coordinates" as const,
    };
  }, [query]);
  const visibleSuggestions = coordinateHit
    ? [coordinateHit]
    : query.trim().length < 2
      ? []
      : suggestions;

  const filteredPins = useMemo(() => {
    const needle = pinFilter.trim().toLowerCase();
    return pins.filter((pin) => {
      if (categoryFilter !== "All" && pin.category !== categoryFilter) return false;
      if (!needle) return true;
      const haystack = [pin.title, pin.address, pin.notes, pin.category, pin.tags.join(" ")]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [pins, pinFilter, categoryFilter]);

  const measureSummary = useMemo(() => {
    const total = pathDistanceMeters(measurePoints);
    const lastSegment =
      measurePoints.length >= 2
        ? haversineMeters(
            measurePoints[measurePoints.length - 2],
            measurePoints[measurePoints.length - 1],
          )
        : 0;
    return {
      total: formatDistance(total),
      segment: formatDistance(lastSegment),
      totalMeters: total,
    };
  }, [measurePoints]);

  useEffect(() => {
    savePins(pins);
  }, [pins]);

  useEffect(() => {
    if (!status) return;
    const handle = window.setTimeout(() => setStatus(""), 3500);
    return () => window.clearTimeout(handle);
  }, [status]);

  useEffect(() => {
    if (!mapNodeRef.current || mapRef.current) return;

    const map = new MapLibreMap({
      container: mapNodeRef.current,
      style: styleForBasemap("street", true) as string,
      center: [DEFAULT_CENTER.lng, DEFAULT_CENTER.lat],
      zoom: 15.4,
      pitch: 62,
      bearing: -22,
      maxPitch: 85,
      maxZoom: 20,
      minZoom: 2,
      attributionControl: { compact: true },
      canvasContextAttributes: { antialias: true },
      dragRotate: true,
      pitchWithRotate: true,
      touchPitch: true,
    });

    mapRef.current = map;

    const updateHudFromCenter = () => {
      const center = map.getCenter();
      setHud({
        lat: center.lat,
        lng: center.lng,
        zoom: map.getZoom(),
        pitch: map.getPitch(),
        bearing: map.getBearing(),
      });
    };

    map.on("load", () => {
      enhanceStyle(map, "street");
      setMapReady(true);
      updateHudFromCenter();
    });

    map.on("error", (event) => {
      const message = event.error?.message ?? "";
      if (/ajax|failed to fetch|404|tile/i.test(message)) return;
      setMapError(message || "The map failed to load.");
    });

    map.on("mousemove", (event) => {
      setHud((current) => ({
        ...current,
        lat: event.lngLat.lat,
        lng: event.lngLat.lng,
      }));
    });

    map.on("move", updateHudFromCenter);

    map.on("click", (event: MapMouseEvent) => {
      if (measureModeRef.current) {
        const next = [
          ...measurePointsRef.current,
          { lng: event.lngLat.lng, lat: event.lngLat.lat },
        ];
        setMeasurePoints(next);
        return;
      }
      if (dropPinModeRef.current) {
        void openDraftAt(event.lngLat.lat, event.lngLat.lng);
      }
    });

    map.on("contextmenu", (event: MapMouseEvent) => {
      event.preventDefault();
      if (measureModeRef.current) return;
      void openDraftAt(event.lngLat.lat, event.lngLat.lng);
    });

    const pinMarkers = pinMarkersRef;
    const measureMarkers = measureMarkersRef;
    const searchMarker = searchMarkerRef;
    const locateMarker = locateMarkerRef;
    return () => {
      pinMarkers.current.forEach((marker) => marker.remove());
      measureMarkers.current.forEach((marker) => marker.remove());
      searchMarker.current?.remove();
      locateMarker.current?.remove();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const styleKey = `${basemap}:${satelliteLabels}`;
    if (appliedStyleRef.current === styleKey) return;
    appliedStyleRef.current = styleKey;
    const style = styleForBasemap(basemap, satelliteLabels);
    map.setStyle(style as string | StyleSpecification);
    const onStyle = () => {
      enhanceStyle(map, basemap);
      syncMeasureGraphics(map, measurePointsRef.current, measureMarkersRef);
    };
    map.once("style.load", onStyle);
    return () => {
      map.off("style.load", onStyle);
    };
  }, [basemap, satelliteLabels, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    pinMarkersRef.current.forEach((marker) => marker.remove());
    pinMarkersRef.current = pins.map((pin) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "pin-marker";
      el.style.setProperty("--pin", CATEGORY_COLORS[pin.category]);
      el.title = pin.title;
      el.setAttribute("aria-label", pin.title);
      el.addEventListener("click", (event) => {
        event.stopPropagation();
        flyToPinRef.current(pin);
      });
      return new Marker({ element: el, anchor: "bottom" })
        .setLngLat([pin.lng, pin.lat])
        .addTo(map);
    });
  }, [pins, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    syncMeasureGraphics(map, measurePoints, measureMarkersRef);
  }, [measurePoints, mapReady]);

  useEffect(() => {
    if (coordinateHit || query.trim().length < 2) {
      return;
    }

    const handle = window.setTimeout(() => {
      const map = mapRef.current;
      const center = map?.getCenter();
      const params = new URLSearchParams({ q: query.trim() });
      if (center) {
        params.set("lat", String(center.lat));
        params.set("lng", String(center.lng));
      }
      void fetch(`/api/suggest?${params.toString()}`)
        .then(async (response) => {
          const body = (await response.json()) as { hits?: SearchHit[]; error?: string };
          if (!response.ok) throw new Error(body.error || "Suggestion failed");
          setSuggestions(body.hits ?? []);
          if (searchFocusedRef.current) setSearchOpen(true);
        })
        .catch(() => {
          setSuggestions([]);
        });
    }, 380);

    return () => window.clearTimeout(handle);
  }, [query, coordinateHit]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = dropPinMode || measureMode ? "crosshair" : "";
  }, [dropPinMode, measureMode]);

  async function openDraftAt(lat: number, lng: number, preset?: Partial<DraftPin>) {
    setSelectedPinId(null);
    setActiveHit(null);
    setDraft({
      ...EMPTY_DRAFT,
      lat,
      lng,
      title: preset?.title ?? "",
      address: preset?.address ?? `${formatCoord(lat)}, ${formatCoord(lng)}`,
      category: preset?.category ?? "Other",
      tags: preset?.tags ?? "",
      notes: preset?.notes ?? "",
    });
    setDropPinMode(false);
    try {
      const response = await fetch(`/api/reverse?lat=${lat}&lng=${lng}`);
      const body = (await response.json()) as { address?: string };
      if (body.address) {
        setDraft((current) =>
          current && current.lat === lat && current.lng === lng
            ? { ...current, address: body.address ?? current.address }
            : current,
        );
      }
    } catch {
      // Keep the coordinate fallback address.
    }
  }

  function flyToStreet(lat: number, lng: number) {
    mapRef.current?.flyTo({
      center: [lng, lat],
      zoom: 17.8,
      pitch: 68,
      bearing: mapRef.current.getBearing(),
      duration: 1600,
      essential: true,
    });
    setEyeLevel(true);
  }

  function flyToPin(pin: Pin) {
    setSelectedPinId(pin.id);
    setActiveHit(null);
    setDraft(null);
    if (window.innerWidth <= 980) setSidebarOpen(false);
    flyToStreet(pin.lat, pin.lng);
  }
  flyToPinRef.current = flyToPin;

  function placeSearchMarker(hit: SearchHit) {
    const map = mapRef.current;
    if (!map) return;
    searchMarkerRef.current?.remove();
    const el = document.createElement("div");
    el.className = "search-marker";
    searchMarkerRef.current = new Marker({ element: el, anchor: "bottom" })
      .setLngLat([hit.lng, hit.lat])
      .addTo(map);
  }

  function selectHit(hit: SearchHit) {
    setActiveHit(hit);
    setSelectedPinId(null);
    searchFocusedRef.current = false;
    setSearchOpen(false);
    setSuggestions([]);
    setQuery(hit.name === "Coordinates" ? hit.label : hit.name);
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    placeSearchMarker(hit);
    flyToStreet(hit.lat, hit.lng);
  }

  async function runSearch() {
    const coords = parseCoordinates(query);
    if (coords) {
      selectHit({
        id: "coords",
        name: "Coordinates",
        label: `${formatCoord(coords.lat, 6)}, ${formatCoord(coords.lng, 6)}`,
        lat: coords.lat,
        lng: coords.lng,
        source: "coordinates",
      });
      return;
    }
    if (query.trim().length < 2) {
      setSearchError("Enter a place, address, or lat, lng.");
      return;
    }
    setSearching(true);
    setSearchError("");
    try {
      const map = mapRef.current;
      const center = map?.getCenter();
      const params = new URLSearchParams({ q: query.trim() });
      if (center) {
        params.set("lat", String(center.lat));
        params.set("lng", String(center.lng));
      }
      const response = await fetch(`/api/search?${params.toString()}`);
      const body = (await response.json()) as { hits?: SearchHit[]; error?: string };
      if (!response.ok) throw new Error(body.error || "Search failed");
      const hits = body.hits ?? [];
      setSuggestions(hits);
      setSearchOpen(true);
      if (hits[0]) selectHit(hits[0]);
      else setSearchError("No matching public places found.");
    } catch (error) {
      setSearchError(error instanceof Error ? error.message : "Search failed");
    } finally {
      setSearching(false);
    }
  }

  function saveDraft() {
    if (!draft) return;
    const title = draft.title.trim() || "Untitled pin";
    const now = new Date().toISOString();
    const tags = draft.tags
      .split(/[;,]/)
      .map((tag) => tag.trim())
      .filter(Boolean)
      .slice(0, 12);

    if (draft.id) {
      setPins((current) =>
        current.map((pin) =>
          pin.id === draft.id
            ? {
                ...pin,
                title,
                category: draft.category,
                tags,
                lat: draft.lat,
                lng: draft.lng,
                address: draft.address.trim(),
                notes: draft.notes.trim(),
                demo: false,
                updatedAt: now,
              }
            : pin,
        ),
      );
      setSelectedPinId(draft.id);
    } else {
      const pin: Pin = {
        id: createPinId(),
        title,
        category: draft.category,
        tags,
        lat: draft.lat,
        lng: draft.lng,
        address: draft.address.trim(),
        notes: draft.notes.trim(),
        createdAt: now,
        updatedAt: now,
      };
      setPins((current) => [pin, ...current]);
      setSelectedPinId(pin.id);
    }
    setDraft(null);
    setStatus("Pin saved on this device.");
  }

  function editPin(pin: Pin) {
    setDraft({
      id: pin.id,
      title: pin.title,
      category: pin.category,
      tags: pin.tags.join(", "),
      lat: pin.lat,
      lng: pin.lng,
      address: pin.address,
      notes: pin.notes,
    });
    setSelectedPinId(pin.id);
  }

  function deletePin(id: string) {
    setPins((current) => current.filter((pin) => pin.id !== id));
    if (selectedPinId === id) setSelectedPinId(null);
    if (draft?.id === id) setDraft(null);
  }

  function clearDemoPins() {
    setPins((current) => current.filter((pin) => !pin.demo));
    setStatus("Demo pins cleared.");
  }

  function exportJson() {
    downloadText("street-atlas-pins.json", JSON.stringify(pins, null, 2), "application/json");
  }

  function exportCsv() {
    downloadText("street-atlas-pins.csv", pinsToCsv(pins), "text/csv");
  }

  async function importFile(file: File) {
    if (file.size > MAX_IMPORT_BYTES) {
      setStatus("Import file is too large.");
      return;
    }
    const text = await file.text();
    let imported: Pin[] = [];
    try {
      if (file.name.toLowerCase().endsWith(".csv") || text.includes("latitude")) {
        imported = parsePinsCsv(text);
      } else {
        imported = sanitizePins(JSON.parse(text) as unknown);
      }
    } catch {
      setStatus("Could not read that file.");
      return;
    }
    if (imported.length === 0) {
      setStatus("No valid pins found in that file.");
      return;
    }
    setPins((current) => {
      const seen = new Set(current.map((pin) => pin.id));
      const next = [...current];
      for (const pin of imported) {
        const copy = seen.has(pin.id) ? { ...pin, id: createPinId(), demo: false } : { ...pin, demo: false };
        next.unshift(copy);
      }
      return next;
    });
    setStatus(`Imported ${imported.length} pin${imported.length === 1 ? "" : "s"}.`);
  }

  function toggleEyeLevel() {
    const map = mapRef.current;
    if (!map) return;
    if (eyeLevel) {
      map.easeTo({ pitch: 0, duration: 700 });
      setEyeLevel(false);
    } else {
      map.easeTo({
        pitch: 78,
        zoom: Math.max(map.getZoom(), 17.2),
        duration: 800,
      });
      setEyeLevel(true);
    }
  }

  function resetCompass() {
    mapRef.current?.easeTo({ bearing: 0, pitch: 0, duration: 700 });
    setEyeLevel(false);
  }

  function locateMe() {
    if (!navigator.geolocation) {
      setStatus("Geolocation is not available in this browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        const map = mapRef.current;
        if (!map) return;
        locateMarkerRef.current?.remove();
        const el = document.createElement("div");
        el.className = "locate-marker";
        locateMarkerRef.current = new Marker({ element: el })
          .setLngLat([longitude, latitude])
          .addTo(map);
        flyToStreet(latitude, longitude);
        setStatus("Centered on your current location.");
      },
      () => setStatus("Location permission was denied or unavailable."),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  const bearingLabel = `${Math.round(((hud.bearing % 360) + 360) % 360)}°`;

  return (
    <div
      className={`atlas-shell ${sidebarOpen ? "sidebar-open" : ""} ${
        activeHit || selectedPin || measureMode || measurePoints.length > 0 ? "card-open" : ""
      }`}
    >
      <div ref={mapNodeRef} className="map-canvas" data-testid="map-canvas" />

      <header className="top-bar glass">
        <div className="brand">
          <span className="brand-mark" />
          <div>
            <strong>Street Atlas</strong>
            <span>Corpus Christi · 3D</span>
          </div>
        </div>

        <form
          className="search-wrap"
          onSubmit={(event) => {
            event.preventDefault();
            void runSearch();
          }}
        >
          <input
            data-testid="search-input"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setSearchOpen(true);
              setSearchError("");
            }}
            onFocus={() => {
              searchFocusedRef.current = true;
              if (visibleSuggestions.length > 0) setSearchOpen(true);
            }}
            onBlur={() => {
              window.setTimeout(() => {
                searchFocusedRef.current = false;
                setSearchOpen(false);
              }, 120);
            }}
            placeholder="Place, address, or lat, lng"
            autoComplete="off"
          />
          <button type="submit" disabled={searching}>
            {searching ? "Searching" : "Search"}
          </button>
          {searchOpen && visibleSuggestions.length > 0 ? (
            <ul className="suggest-list" data-testid="suggest-list">
              {visibleSuggestions.map((hit) => (
                <li key={hit.id}>
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => selectHit(hit)}
                  >
                    <strong>{hit.name}</strong>
                    <span>{hit.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {searchError ? <p className="search-error">{searchError}</p> : null}
        </form>

        <div className="top-actions">
          <button
            type="button"
            className={dropPinMode ? "active" : ""}
            data-testid="drop-pin"
            onClick={() => {
              setDropPinMode((value) => !value);
              setMeasureMode(false);
            }}
          >
            Drop Pin
          </button>
          <button
            type="button"
            className={measureMode ? "active" : ""}
            data-testid="measure-toggle"
            onClick={() => {
              setMeasureMode((value) => !value);
              setDropPinMode(false);
            }}
          >
            Measure
          </button>
          <button type="button" onClick={() => setSidebarOpen((value) => !value)}>
            {sidebarOpen ? "Hide Pins" : "Pins"}
          </button>
        </div>
      </header>

      <aside className={`sidebar glass ${sidebarOpen ? "open" : ""}`} data-testid="pin-sidebar">
        <div className="sidebar-head">
          <div>
            <p className="eyebrow">Saved places</p>
            <h2>Pins & notes</h2>
          </div>
          <span>{filteredPins.length}</span>
        </div>

        <input
          className="sidebar-search"
          data-testid="pin-filter"
          value={pinFilter}
          onChange={(event) => setPinFilter(event.target.value)}
          placeholder="Filter pins"
        />

        <div className="chip-row">
          {(["All", ...PIN_CATEGORIES] as const).map((category) => (
            <button
              key={category}
              type="button"
              className={categoryFilter === category ? "chip active" : "chip"}
              onClick={() => setCategoryFilter(category)}
            >
              {category}
            </button>
          ))}
        </div>

        <div className="pin-list" data-testid="pin-list">
          {filteredPins.map((pin) => (
            <article
              key={pin.id}
              className={selectedPinId === pin.id ? "pin-card selected" : "pin-card"}
            >
              <button type="button" className="pin-main" onClick={() => flyToPin(pin)}>
                <i style={{ background: CATEGORY_COLORS[pin.category] }} />
                <div>
                  <strong>{pin.title}</strong>
                  <span>
                    {pin.category}
                    {pin.address ? ` · ${pin.address}` : ""}
                  </span>
                </div>
              </button>
              <div className="pin-actions">
                <button type="button" onClick={() => editPin(pin)}>
                  Edit
                </button>
                <button type="button" onClick={() => deletePin(pin.id)}>
                  Delete
                </button>
              </div>
            </article>
          ))}
          {filteredPins.length === 0 ? (
            <p className="empty-copy">No pins match this filter.</p>
          ) : null}
        </div>

        <div className="sidebar-tools">
          <button type="button" onClick={exportJson}>
            Export JSON
          </button>
          <button type="button" onClick={exportCsv}>
            Export CSV
          </button>
          <button type="button" onClick={() => fileInputRef.current?.click()}>
            Import
          </button>
          {demoCount > 0 ? (
            <button type="button" data-testid="clear-demo" onClick={clearDemoPins}>
              Clear Demo Pins
            </button>
          ) : null}
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.csv,application/json,text/csv"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void importFile(file);
              event.target.value = "";
            }}
          />
        </div>
      </aside>

      <div className="layer-picker glass" data-testid="layer-picker">
        {BASEMAPS.map((layer) => (
          <button
            key={layer.id}
            type="button"
            data-testid={`layer-${layer.id}`}
            className={basemap === layer.id ? "active" : ""}
            onClick={() => setBasemap(layer.id)}
          >
            <strong>{layer.label}</strong>
            <span>{layer.hint}</span>
          </button>
        ))}
        {basemap === "satellite" ? (
          <label className="label-toggle">
            <input
              type="checkbox"
              checked={satelliteLabels}
              onChange={(event) => setSatelliteLabels(event.target.checked)}
            />
            Road & place labels
          </label>
        ) : null}
      </div>

      <div className="map-controls glass">
        <button type="button" data-testid="toggle-3d" onClick={toggleEyeLevel}>
          {eyeLevel ? "2D" : "3D Eye-Level"}
        </button>
        <button
          type="button"
          className="compass"
          onClick={resetCompass}
          title="Reset pitch and bearing"
          style={{ transform: `rotate(${-hud.bearing}deg)` }}
        >
          N
        </button>
        <button type="button" onClick={() => mapRef.current?.zoomIn({ duration: 250 })}>
          +
        </button>
        <button type="button" onClick={() => mapRef.current?.zoomOut({ duration: 250 })}>
          −
        </button>
        <button type="button" data-testid="locate-me" onClick={locateMe}>
          Locate
        </button>
      </div>

      {measureMode || measurePoints.length > 0 ? (
        <div className="measure-card glass" data-testid="measure-card">
          <p className="eyebrow">Distance</p>
          <strong>
            {measureSummary.total.miles} mi · {measureSummary.total.feet} ft ·{" "}
            {measureSummary.total.kilometers} km
          </strong>
          <span>
            Last segment {measureSummary.segment.miles} mi / {measureSummary.segment.feet} ft /{" "}
            {measureSummary.segment.kilometers} km
          </span>
          <span>
            {measurePoints.length} point{measurePoints.length === 1 ? "" : "s"} · click the map to add
          </span>
          <button
            type="button"
            data-testid="measure-clear"
            onClick={() => setMeasurePoints([])}
          >
            Clear
          </button>
        </div>
      ) : null}

      {activeHit ? (
        <div className="result-card glass" data-testid="search-result">
          <p className="eyebrow">Search result</p>
          <h3>{activeHit.name}</h3>
          <p>{activeHit.label}</p>
          <p className="mono">
            {formatCoord(activeHit.lat, 6)}, {formatCoord(activeHit.lng, 6)}
          </p>
          <div className="card-actions">
            <button
              type="button"
              data-testid="save-as-pin"
              onClick={() =>
                void openDraftAt(activeHit.lat, activeHit.lng, {
                  title: activeHit.name === "Coordinates" ? "Dropped coordinates" : activeHit.name,
                  address: activeHit.label,
                  category: "Landmark",
                })
              }
            >
              Save as Pin
            </button>
            <button type="button" onClick={() => setActiveHit(null)}>
              Close
            </button>
          </div>
        </div>
      ) : null}

      {selectedPin && !draft ? (
        <div className="result-card glass" data-testid="pin-detail">
          <p className="eyebrow">{selectedPin.category}</p>
          <h3>{selectedPin.title}</h3>
          <p>{selectedPin.address || `${formatCoord(selectedPin.lat)}, ${formatCoord(selectedPin.lng)}`}</p>
          {selectedPin.tags.length > 0 ? <p>{selectedPin.tags.join(" · ")}</p> : null}
          {selectedPin.notes ? <p>{selectedPin.notes}</p> : null}
          <div className="card-actions">
            <button type="button" onClick={() => editPin(selectedPin)}>
              Edit
            </button>
            <button type="button" onClick={() => deletePin(selectedPin.id)}>
              Delete
            </button>
            <button type="button" onClick={() => setSelectedPinId(null)}>
              Close
            </button>
          </div>
        </div>
      ) : null}

      {draft ? (
        <div className="editor-backdrop">
          <form
            className="editor glass"
            data-testid="pin-editor"
            onSubmit={(event) => {
              event.preventDefault();
              saveDraft();
            }}
          >
            <p className="eyebrow">{draft.id ? "Edit pin" : "New pin"}</p>
            <h3>{draft.id ? "Update saved place" : "Save this location"}</h3>
            <label>
              Title
              <input
                data-testid="pin-title"
                value={draft.title}
                onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                required
              />
            </label>
            <label>
              Category
              <select
                data-testid="pin-category"
                value={draft.category}
                onChange={(event) =>
                  setDraft({ ...draft, category: event.target.value as PinCategory })
                }
              >
                {PIN_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Tags
              <input
                value={draft.tags}
                onChange={(event) => setDraft({ ...draft, tags: event.target.value })}
                placeholder="harbor, museum"
              />
            </label>
            <label>
              Address
              <input
                value={draft.address}
                onChange={(event) => setDraft({ ...draft, address: event.target.value })}
              />
            </label>
            <div className="coord-grid">
              <label>
                Latitude
                <input
                  type="number"
                  step="any"
                  value={draft.lat}
                  onChange={(event) => setDraft({ ...draft, lat: Number(event.target.value) })}
                />
              </label>
              <label>
                Longitude
                <input
                  type="number"
                  step="any"
                  value={draft.lng}
                  onChange={(event) => setDraft({ ...draft, lng: Number(event.target.value) })}
                />
              </label>
            </div>
            <label>
              Notes
              <textarea
                data-testid="pin-notes"
                rows={3}
                value={draft.notes}
                onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
              />
            </label>
            <div className="card-actions">
              <button type="submit" data-testid="pin-save">
                Save pin
              </button>
              <button type="button" onClick={() => setDraft(null)}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      ) : null}

      <footer className="hud glass" data-testid="status-hud">
        <span>
          Lat {formatCoord(hud.lat)} · Lng {formatCoord(hud.lng)}
        </span>
        <span>Zoom {hud.zoom.toFixed(2)}</span>
        <span>Pitch {hud.pitch.toFixed(1)}°</span>
        <span>Bearing {bearingLabel}</span>
        {status ? <span className="hud-status">{status}</span> : null}
      </footer>

      {!mapReady && !mapError ? <div className="map-loading">Loading street tiles…</div> : null}
      {mapError ? <div className="map-loading error">{mapError}</div> : null}
      {dropPinMode ? <div className="mode-banner">Drop pin mode · click the map</div> : null}
      {measureMode ? <div className="mode-banner">Measure mode · click two or more points</div> : null}
    </div>
  );
}

function enhanceStyle(map: MapLibreMap, basemap: BasemapId) {
  if (map.getLayer("building-3d")) return;
  if (map.getLayer("atlas-3d-buildings")) return;

  const style = map.getStyle();
  const sources = style?.sources ?? {};
  const sourceId = "openmaptiles" in sources
    ? "openmaptiles"
    : "protomaps" in sources
      ? "protomaps"
      : "atlas-buildings";
  if (sourceId === "atlas-buildings" && !map.getSource("atlas-buildings")) {
    map.addSource("atlas-buildings", {
      type: "vector",
      url: "https://tiles.openfreemap.org/planet",
    });
  }

  const sourceLayer = sourceId === "protomaps" ? "buildings" : "building";
  const paint = buildingPaint(basemap);
  const labelLayerId = style?.layers?.find(
    (layer) => layer.type === "symbol" && layer.layout && "text-field" in layer.layout,
  )?.id;

  try {
    map.addLayer(
      {
        id: "atlas-3d-buildings",
        type: "fill-extrusion",
        source: sourceId,
        "source-layer": sourceLayer,
        minzoom: 14,
        filter: ["!=", ["get", "hide_3d"], true],
        paint: {
          "fill-extrusion-color": paint.color,
          "fill-extrusion-height": [
            "interpolate",
            ["linear"],
            ["zoom"],
            14,
            0,
            15.5,
            ["coalesce", ["get", "render_height"], ["get", "height"], 8],
          ],
          "fill-extrusion-base": [
            "interpolate",
            ["linear"],
            ["zoom"],
            14,
            0,
            15.5,
            ["coalesce", ["get", "render_min_height"], 0],
          ],
          "fill-extrusion-opacity": paint.opacity,
        },
      },
      labelLayerId,
    );
  } catch {
    // Style may not expose building heights; the basemap still works in 2D/3D camera.
  }
}

function syncMeasureGraphics(
  map: MapLibreMap,
  points: MeasurePoint[],
  markersRef: { current: Marker[] },
) {
  markersRef.current.forEach((marker) => marker.remove());
  markersRef.current = points.map((point, index) => {
    const el = document.createElement("div");
    el.className = "measure-marker";
    el.textContent = String(index + 1);
    return new Marker({ element: el }).setLngLat([point.lng, point.lat]).addTo(map);
  });

  const data = {
    type: "FeatureCollection" as const,
    features:
      points.length >= 2
        ? [
            {
              type: "Feature" as const,
              properties: {},
              geometry: {
                type: "LineString" as const,
                coordinates: points.map((point) => [point.lng, point.lat]),
              },
            },
          ]
        : [],
  };

  const source = map.getSource("atlas-measure") as GeoJSONSource | undefined;
  if (source) {
    source.setData(data);
  } else if (map.isStyleLoaded()) {
    map.addSource("atlas-measure", { type: "geojson", data });
    map.addLayer({
      id: "atlas-measure-line",
      type: "line",
      source: "atlas-measure",
      paint: {
        "line-color": "#3ee0c5",
        "line-width": 3,
        "line-dasharray": [1.2, 1.1],
      },
    });
  }
}
