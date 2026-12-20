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
  AgentPanel,
  CalendarPanel,
  CirclePanel,
  DevicePanel,
  NearbyPanel,
  PinsPanel,
  RoutePanel,
  ShopsPanel,
  SidebarTabs,
  StatusFilters,
  CategoryDock,
  SIDEBAR_CATEGORIES,
  categoryForTab,
  type NearbyPlace,
  type RouteResult,
  type SidebarCategory,
  type SidebarTab,
} from "@/components/SidebarPanels";
import type { PlaceValue } from "@/components/PlaceField";
import { SheetHandle, sheetClass, type SheetSnap } from "@/components/BottomSheet";
import GasCost from "@/components/GasCost";
import FuelAnalytics from "@/components/FuelAnalytics";
import FuelPanel from "@/components/FuelPanel";
import ScopeToggle, { ScopeBadge, ScopeFields } from "@/components/ScopeToggle";
import ShoppingGrid from "@/components/ShoppingGrid";
import TripFuel, { TripTotal } from "@/components/TripFuel";
import StatusBadge, { markerClass, markerGlyph } from "@/components/StatusBadge";
import { BASEMAPS, buildingPaint, styleForBasemap } from "@/lib/basemaps";
import {
  loadCalendarEvents,
  parseIcs,
  sanitizeCalendarEvents,
  saveCalendarEvents,
  type CalendarEvent,
} from "@/lib/calendar";
import type { TrackedDevice } from "@/lib/devices";
import type { AllowlistDevice } from "@/lib/allowlist";
import type { FillUp } from "@/lib/fillups";
import type { MileageSnapshot } from "@/lib/mileage";
import { formatWhen } from "@/lib/format";
import {
  formatCoord,
  formatDistance,
  haversineMeters,
  parseCoordinates,
  pathDistanceMeters,
} from "@/lib/geo";
import {
  computeFuelState,
  currentPremiumPrice,
  destinationGasCost,
  formatGasGlance,
  loadFuelPrices,
  loadFuelProfile,
  rangeRingCoordinates,
  saveFuelPrices,
  saveFuelProfile,
  sanitizeFuelProfile,
  type FuelAreaAverage,
  type FuelGrade,
  type FuelPrice,
  type FuelProfile,
  type FuelStation,
  type TripMode,
} from "@/lib/fuel";
import type { AtlasItem, ItemStatus } from "@/lib/items";
import { locationVisible, type Scope, type ScopeFilter } from "@/lib/scope";
import { loadTrips, saveTrips, sanitizeTrip, type TripLog } from "@/lib/trips";
import { shoppingProgress } from "@/lib/shopping";
import {
  loadVoiceEnabled,
  nextSpokenStepIndex,
  requestScreenWakeLock,
  saveVoiceEnabled,
  speakInstruction,
  stopSpeaking,
} from "@/lib/navigation";
import { isFuelStop, isSamsClub, loadEbtState, saveEbtState, suggestedBulkMeat } from "@/lib/ebt";
import { markGreekYogurtGotten } from "@/lib/heb-seed";
import { loadLocalItems, mergeItems, saveLocalItems, upsertLocalItem } from "@/lib/local-items";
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
  findCheckedShop,
  loadCheckedShops,
  saveCheckedShops,
  shopMatchesNotes,
  shopsMatch,
  type CheckedShop,
  type ShopPresetId,
  type ShopResult,
} from "@/lib/shops";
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
  scope: Scope;
  businessTag: string;
};

type HudState = {
  lat: number;
  lng: number;
  zoom: number;
  pitch: number;
  bearing: number;
};

type LiveFix = {
  lat: number;
  lng: number;
  accuracy: number;
  heading: number | null;
  speed: number | null;
};

type MapClickMode = "none" | "pin" | "measure" | "route-from" | "route-to" | "circle" | "agent";

const EMPTY_DRAFT: DraftPin = {
  title: "",
  category: "Landmark",
  tags: "",
  lat: DEFAULT_CENTER.lat,
  lng: DEFAULT_CENTER.lng,
  address: "",
  notes: "",
  scope: "personal",
  businessTag: "",
};

const DEVICE_KEY_STORAGE = "street-atlas.device-key";

export default function MapApp() {
  const mapNodeRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const pinMarkersRef = useRef<Marker[]>([]);
  const itemMarkersRef = useRef<Marker[]>([]);
  const calendarMarkersRef = useRef<Marker[]>([]);
  const shopMarkersRef = useRef<Marker[]>([]);
  const fuelMarkersRef = useRef<Marker[]>([]);
  const deviceMarkersRef = useRef<Marker[]>([]);
  const routeMarkersRef = useRef<Marker[]>([]);
  const searchMarkerRef = useRef<Marker | null>(null);
  const locateMarkerRef = useRef<Marker | null>(null);
  const liveMarkerRef = useRef<Marker | null>(null);
  const measureMarkersRef = useRef<Marker[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const appliedStyleRef = useRef("street:true");
  const flyToPinRef = useRef<(pin: Pin) => void>(() => undefined);
  const flyToItemRef = useRef<(item: AtlasItem) => void>(() => undefined);
  const searchFocusedRef = useRef(false);
  const watchIdRef = useRef<number | null>(null);

  const [pins, setPins] = useState<Pin[]>(() => loadPins());
  const [localItems, setLocalItems] = useState<AtlasItem[]>(() => loadLocalItems());
  const [serverItems, setServerItems] = useState<AtlasItem[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>(() => loadCalendarEvents());
  const [checkedShops, setCheckedShops] = useState<CheckedShop[]>(() =>
    loadCheckedShops().map((shop) => ({ ...shop, shoppingItems: markGreekYogurtGotten(shop.shoppingItems) })),
  );
  const [shopResults, setShopResults] = useState<ShopResult[]>([]);
  const [devices, setDevices] = useState<TrackedDevice[]>([]);
  const [allowlist, setAllowlist] = useState<AllowlistDevice[]>([]);
  const [issuedToken, setIssuedToken] = useState("");
  const [fillUps, setFillUps] = useState<FillUp[]>([]);
  const [mileage, setMileage] = useState<MileageSnapshot | null>(null);
  const [basemap, setBasemap] = useState<BasemapId>("street");
  const [satelliteLabels, setSatelliteLabels] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sheetSnap, setSheetSnap] = useState<SheetSnap>("half");
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>("route");
  const [layersOpen, setLayersOpen] = useState(false);
  const [dropPinMode, setDropPinMode] = useState(false);
  const [measureMode, setMeasureMode] = useState(false);
  const [mapClickMode, setMapClickMode] = useState<MapClickMode>("none");
  const [measurePoints, setMeasurePoints] = useState<MeasurePoint[]>([]);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<SearchHit[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [activeHit, setActiveHit] = useState<SearchHit | null>(null);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [selectedCalendarId, setSelectedCalendarId] = useState<string | null>(null);
  const [selectedShopId, setSelectedShopId] = useState<string | null>(null);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftPin | null>(null);
  const [pinFilter, setPinFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<PinCategory | "All">("All");
  const [statusFilter, setStatusFilter] = useState<ItemStatus | "all">("all");
  const [agentFilter, setAgentFilter] = useState("all");
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>("all");
  const [fuelProfile, setFuelProfile] = useState<FuelProfile>(() => loadFuelProfile());
  const [fuelPrices, setFuelPrices] = useState<FuelPrice[]>(() => loadFuelPrices().prices);
  const [fuelAverage, setFuelAverage] = useState<FuelAreaAverage | null>(() => loadFuelPrices().areaAverage);
  const [fuelStations, setFuelStations] = useState<FuelStation[]>([]);
  const [fuelGrade, setFuelGrade] = useState<FuelGrade>(() => loadFuelProfile().fuelGrade);
  const [fuelRadius, setFuelRadius] = useState<1 | 3 | 5 | 10>(5);
  const [fuelRangeRing, setFuelRangeRing] = useState(false);
  const [fuelLoading, setFuelLoading] = useState(false);
  const [fuelError, setFuelError] = useState("");
  const [tripMode, setTripMode] = useState<TripMode>("one-way");
  const [trips, setTrips] = useState<TripLog[]>(() => loadTrips());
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
  const [routeFrom, setRouteFrom] = useState<PlaceValue | null>(null);
  const [routeTo, setRouteTo] = useState<PlaceValue | null>(null);
  const [routeMode, setRouteMode] = useState<"driving" | "walking">("driving");
  const [routeResult, setRouteResult] = useState<RouteResult | null>(null);
  const [routeCoords, setRouteCoords] = useState<[number, number][]>([]);
  const [routeError, setRouteError] = useState("");
  const [routeLoading, setRouteLoading] = useState(false);
  const [stepsOpen, setStepsOpen] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(() => loadVoiceEnabled());
  const [currentInstruction, setCurrentInstruction] = useState("");
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const spokenStepRef = useRef(0);
  const routeResultRef = useRef(routeResult);
  const voiceEnabledRef = useRef(voiceEnabled);
  const [ebtBalance, setEbtBalance] = useState(() => {
    const balance = loadEbtState().balance;
    return balance == null ? "" : String(balance);
  });
  const [ebtMealPrep, setEbtMealPrep] = useState(() => loadEbtState().mealPrep);
  const [ebtEstimate, setEbtEstimate] = useState(() => {
    const estimate = loadEbtState().estimatedCost;
    return estimate == null ? "" : String(estimate);
  });
  const [ebtLastBulkBuy, setEbtLastBulkBuy] = useState(() => loadEbtState().lastBulkBuy);
  const [calendarDraft, setCalendarDraft] = useState({
    title: "",
    start: "",
    location: "",
    notes: "",
    scope: "personal" as Scope,
    businessTag: "",
  });
  const [shopPreset, setShopPreset] = useState<ShopPresetId | "custom">("groceries");
  const [shopKeyword, setShopKeyword] = useState("");
  const [shopNotes, setShopNotes] = useState("");
  const [shopRadius, setShopRadius] = useState<1 | 3 | 5 | 10>(3);
  const [shopFilter, setShopFilter] = useState<"all" | "unchecked" | "checked">("all");
  const [shopLoading, setShopLoading] = useState(false);
  const [shopError, setShopError] = useState("");
  const [circleName, setCircleName] = useState("");
  const [circleNeed, setCircleNeed] = useState("");
  const [circleDue, setCircleDue] = useState("");
  const [circleNotes, setCircleNotes] = useState("");
  const [circleScope, setCircleScope] = useState<Scope>("personal");
  const [circleBusinessTag, setCircleBusinessTag] = useState("");
  const [circlePlace, setCirclePlace] = useState<PlaceValue | null>(null);
  const [circleMessage, setCircleMessage] = useState("");
  const [agentTitle, setAgentTitle] = useState("");
  const [agentName, setAgentName] = useState("Jarvis");
  const [agentReason, setAgentReason] = useState("");
  const [agentScope, setAgentScope] = useState<Scope>("personal");
  const [agentBusinessTag, setAgentBusinessTag] = useState("");
  const [agentPlace, setAgentPlace] = useState<PlaceValue | null>(null);
  const [apiCopied, setApiCopied] = useState(false);
  const [liveEnabled, setLiveEnabled] = useState(false);
  const [liveFix, setLiveFix] = useState<LiveFix | null>(null);
  const [deviceKeyInput, setDeviceKeyInput] = useState(() => window.sessionStorage.getItem(DEVICE_KEY_STORAGE) ?? "");
  const [deviceKey, setDeviceKey] = useState(() => window.sessionStorage.getItem(DEVICE_KEY_STORAGE) ?? "");
  const [deviceError, setDeviceError] = useState("");
  const [nearbyOrigin, setNearbyOrigin] = useState<LiveFix | null>(null);

  const pinsRef = useRef(pins);
  const dropPinModeRef = useRef(dropPinMode);
  const measureModeRef = useRef(measureMode);
  const measurePointsRef = useRef(measurePoints);
  const mapClickModeRef = useRef(mapClickMode);
  const routeCoordsRef = useRef(routeCoords);
  const liveFixRef = useRef(liveFix);
  const basemapRef = useRef(basemap);
  const satelliteLabelsRef = useRef(satelliteLabels);

  pinsRef.current = pins;
  dropPinModeRef.current = dropPinMode;
  measureModeRef.current = measureMode;
  measurePointsRef.current = measurePoints;
  mapClickModeRef.current = mapClickMode;
  routeCoordsRef.current = routeCoords;
  liveFixRef.current = liveFix;
  routeResultRef.current = routeResult;
  voiceEnabledRef.current = voiceEnabled;
  basemapRef.current = basemap;
  satelliteLabelsRef.current = satelliteLabels;

  const items = useMemo(() => mergeItems(serverItems, localItems), [serverItems, localItems]);
  const selectedPin = pins.find((pin) => pin.id === selectedPinId) ?? null;
  const selectedItem = items.find((item) => item.id === selectedItemId) ?? null;
  const selectedCalendar = calendarEvents.find((event) => event.id === selectedCalendarId) ?? null;
  const selectedDevice = devices.find((device) => device.deviceId === selectedDeviceId) ?? null;
  const demoCount = pins.filter((pin) => pin.demo).length;
  const agents = useMemo(
    () => [...new Set(items.map((item) => item.addedByAgent).filter(Boolean))].sort(),
    [items],
  );
  const visibleItems = useMemo(() => {
    return items.filter((item) => {
      if (item.lat == null || item.lng == null) return false;
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (agentFilter !== "all" && item.addedByAgent !== agentFilter) return false;
      if (!locationVisible(item.scope, item.shoppingItems, scopeFilter)) return false;
      return true;
    });
  }, [items, statusFilter, agentFilter, scopeFilter]);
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
      if (!locationVisible(pin.scope, pin.shoppingItems, scopeFilter)) return false;
      if (!needle) return true;
      const haystack = [pin.title, pin.address, pin.notes, pin.category, pin.tags.join(" ")]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [pins, pinFilter, categoryFilter, scopeFilter]);
  const placePicks = useMemo<PlaceValue[]>(() => {
    const picks: PlaceValue[] = [];
    for (const pin of pins) picks.push({ label: pin.title, lat: pin.lat, lng: pin.lng });
    for (const item of items) {
      if (item.lat != null && item.lng != null) picks.push({ label: item.title, lat: item.lat, lng: item.lng });
    }
    for (const event of calendarEvents) {
      if (event.lat != null && event.lng != null) picks.push({ label: event.title, lat: event.lat, lng: event.lng });
    }
    for (const shop of shopResults) picks.push({ label: shop.name, lat: shop.lat, lng: shop.lng });
    return picks.slice(0, 80);
  }, [pins, items, calendarEvents, shopResults]);
  const nearbyPlaces = useMemo<NearbyPlace[]>(() => {
    const origin = nearbyOrigin ?? liveFix;
    if (!origin) return [];
    const places: NearbyPlace[] = [];
    for (const pin of pins) {
      if (!locationVisible(pin.scope, pin.shoppingItems, scopeFilter)) continue;
      places.push({
        id: `pin-${pin.id}`,
        title: pin.title,
        kind: "Pin",
        lat: pin.lat,
        lng: pin.lng,
        distanceMeters: haversineMeters(origin, pin),
      });
    }
    for (const item of items) {
      if (item.lat == null || item.lng == null) continue;
      if (!locationVisible(item.scope, item.shoppingItems, scopeFilter)) continue;
      places.push({
        id: `item-${item.id}`,
        title: item.title,
        kind: item.type === "inner_circle" ? "Inner Circle" : item.type,
        lat: item.lat,
        lng: item.lng,
        distanceMeters: haversineMeters(origin, { lat: item.lat, lng: item.lng }),
      });
    }
    for (const event of calendarEvents) {
      if (event.lat == null || event.lng == null) continue;
      if (!locationVisible(event.scope, event.shoppingItems, scopeFilter)) continue;
      places.push({
        id: `cal-${event.id}`,
        title: event.title,
        kind: "Calendar",
        lat: event.lat,
        lng: event.lng,
        distanceMeters: haversineMeters(origin, { lat: event.lat, lng: event.lng }),
      });
    }
    return places.sort((a, b) => a.distanceMeters - b.distanceMeters).slice(0, 40);
  }, [nearbyOrigin, liveFix, pins, items, calendarEvents, scopeFilter]);
  const measureSummary = useMemo(() => {
    const total = pathDistanceMeters(measurePoints);
    const lastSegment =
      measurePoints.length >= 2
        ? haversineMeters(measurePoints[measurePoints.length - 2], measurePoints[measurePoints.length - 1])
        : 0;
    return {
      total: formatDistance(total),
      segment: formatDistance(lastSegment),
    };
  }, [measurePoints]);
  const visibleShops = useMemo(
    () =>
      shopResults.filter((shop) => {
        if (!shopMatchesNotes(shop, shopNotes)) return false;
        const saved = findCheckedShop(checkedShops, shop);
        return locationVisible(saved?.scope ?? "personal", saved?.shoppingItems, scopeFilter);
      }),
    [shopResults, shopNotes, checkedShops, scopeFilter],
  );
  const visibleCalendar = useMemo(
    () => calendarEvents.filter((event) => locationVisible(event.scope, event.shoppingItems, scopeFilter)),
    [calendarEvents, scopeFilter],
  );
  const selectedShop =
    visibleShops.find((shop) => shop.id === selectedShopId) ??
    shopResults.find((shop) => shop.id === selectedShopId) ??
    null;
  const scopePins = useMemo(
    () => pins.filter((pin) => locationVisible(pin.scope, pin.shoppingItems, scopeFilter)),
    [pins, scopeFilter],
  );
  const fuelState = useMemo(() => computeFuelState(fuelProfile), [fuelProfile]);
  const loggedPrice = useMemo(() => {
    const origin = liveFix
      ? { lat: liveFix.lat, lng: liveFix.lng }
      : routeFrom
        ? { lat: routeFrom.lat, lng: routeFrom.lng }
        : { lat: DEFAULT_CENTER.lat, lng: DEFAULT_CENTER.lng };
    return currentPremiumPrice(fuelPrices, fuelAverage, origin, fuelRadius);
  }, [fuelPrices, fuelAverage, fuelRadius, liveFix, routeFrom]);
  const plannedStops = useMemo(() => {
    const stops: Array<{ label: string; lat: number; lng: number }> = [];
    for (const pin of scopePins) {
      if (pin.status && pin.status !== "todo") continue;
      stops.push({ label: pin.title, lat: pin.lat, lng: pin.lng });
    }
    for (const item of visibleItems) {
      if (item.status !== "todo" || item.lat == null || item.lng == null) continue;
      stops.push({ label: item.title, lat: item.lat, lng: item.lng });
    }
    for (const event of visibleCalendar) {
      if (event.completed || event.lat == null || event.lng == null) continue;
      stops.push({ label: event.title, lat: event.lat, lng: event.lng });
    }
    return stops.slice(0, 8);
  }, [scopePins, visibleItems, visibleCalendar]);

  useEffect(() => {
    savePins(pins);
  }, [pins]);
  useEffect(() => {
    saveLocalItems(localItems);
  }, [localItems]);
  useEffect(() => {
    saveCalendarEvents(calendarEvents);
  }, [calendarEvents]);
  useEffect(() => {
    saveCheckedShops(checkedShops);
  }, [checkedShops]);
  useEffect(() => {
    saveFuelProfile(fuelProfile);
  }, [fuelProfile]);
  useEffect(() => {
    saveFuelPrices(fuelPrices, fuelAverage);
  }, [fuelPrices, fuelAverage]);
  useEffect(() => {
    saveTrips(trips);
  }, [trips]);
  useEffect(() => {
    if (!status) return;
    const handle = window.setTimeout(() => setStatus(""), 3500);
    return () => window.clearTimeout(handle);
  }, [status]);

  useEffect(() => {
    let cancelled = false;
    async function refreshItems() {
      try {
        const response = await fetch("/api/items");
        const body = (await response.json()) as { items?: AtlasItem[] };
        if (!cancelled) setServerItems(body.items ?? []);
      } catch {
        if (!cancelled) setServerItems([]);
      }
    }
    void refreshItems();
    const handle = window.setInterval(() => void refreshItems(), 20000);
    return () => {
      cancelled = true;
      window.clearInterval(handle);
    };
  }, []);

  useEffect(() => {
    if (!deviceKey) return;
    let cancelled = false;
    async function refreshDevices() {
      try {
        const response = await fetch("/api/devices", {
          headers: { Authorization: `Bearer ${deviceKey}` },
        });
        const body = (await response.json()) as { devices?: TrackedDevice[]; error?: string };
        if (!response.ok) throw new Error(body.error || "Could not load devices.");
        const allowResponse = await fetch("/api/devices/allowlist", {
          headers: { Authorization: `Bearer ${deviceKey}` },
        });
        const allowBody = (await allowResponse.json()) as { devices?: AllowlistDevice[] };
        if (!cancelled) {
          setDevices(body.devices ?? []);
          if (allowResponse.ok) setAllowlist(allowBody.devices ?? []);
          setDeviceError("");
        }
      } catch (error) {
        if (!cancelled) setDeviceError(error instanceof Error ? error.message : "Could not load devices.");
      }
    }
    void refreshDevices();
    const handle = window.setInterval(() => void refreshDevices(), 8000);
    return () => {
      cancelled = true;
      window.clearInterval(handle);
    };
  }, [deviceKey]);

  useEffect(() => {
    if (!deviceKey) return;
    let cancelled = false;
    async function refreshFuel() {
      try {
        const headers = { Authorization: `Bearer ${deviceKey}` };
        const [profileResponse, priceResponse, tripResponse, fillResponse, mileageResponse] = await Promise.all([
          fetch("/api/fuel", { headers }),
          fetch("/api/fuel/prices", { headers }),
          fetch("/api/trips", { headers }),
          fetch("/api/fuel/fillups", { headers }),
          fetch("/api/fuel/mileage", { headers }),
        ]);
        if (profileResponse.ok) {
          const body = (await profileResponse.json()) as { profile?: FuelProfile };
          if (!cancelled && body.profile) {
            const serverProfile = sanitizeFuelProfile(body.profile);
            const localProfile = loadFuelProfile();
            const profile =
              localProfile.updatedAt > serverProfile.updatedAt ? localProfile : serverProfile;
            if (localProfile.updatedAt > serverProfile.updatedAt) {
              void persistFuelProfile(profile);
            }
            setFuelProfile(profile);
            setFuelGrade(profile.fuelGrade);
            saveFuelProfile(profile);
          }
        }
        if (priceResponse.ok) {
          const body = (await priceResponse.json()) as { prices?: FuelPrice[]; areaAverage?: FuelAreaAverage | null };
          if (!cancelled) {
            setFuelPrices(body.prices ?? []);
            setFuelAverage(body.areaAverage ?? null);
          }
        }
        if (tripResponse.ok) {
          const body = (await tripResponse.json()) as { trips?: TripLog[] };
          if (!cancelled) setTrips(body.trips ?? []);
        }
        if (fillResponse.ok) {
          const body = (await fillResponse.json()) as { fillUps?: FillUp[] };
          if (!cancelled) setFillUps(body.fillUps ?? []);
        }
        if (mileageResponse.ok) {
          const body = (await mileageResponse.json()) as { mileage?: MileageSnapshot; profile?: FuelProfile };
          if (!cancelled && body.mileage) setMileage(body.mileage);
          if (!cancelled && body.profile) {
            const profile = sanitizeFuelProfile(body.profile);
            setFuelProfile(profile);
          }
        }
      } catch {
        // Browser-local fuel data stays available if the shared store is locked.
      }
    }
    void refreshFuel();
    return () => {
      cancelled = true;
    };
  }, [deviceKey]);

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
      updateLiveRing(map, liveMarkerRef.current, liveFixRef.current);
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
      setHud((current) => ({ ...current, lat: event.lngLat.lat, lng: event.lngLat.lng }));
    });
    map.on("move", updateHudFromCenter);
    map.on("click", (event: MapMouseEvent) => {
      const mode = mapClickModeRef.current;
      if (mode === "measure" || measureModeRef.current) {
        setMeasurePoints([
          ...measurePointsRef.current,
          { lng: event.lngLat.lng, lat: event.lngLat.lat },
        ]);
        return;
      }
      if (mode === "route-from" || mode === "route-to") {
        const place = {
          label: `${formatCoord(event.lngLat.lat)}, ${formatCoord(event.lngLat.lng)}`,
          lat: event.lngLat.lat,
          lng: event.lngLat.lng,
        };
        if (mode === "route-from") setRouteFrom(place);
        else setRouteTo(place);
        setMapClickMode("none");
        setStatus("Route point set from the map.");
        return;
      }
      if (mode === "circle") {
        setCirclePlace({
          label: `${formatCoord(event.lngLat.lat)}, ${formatCoord(event.lngLat.lng)}`,
          lat: event.lngLat.lat,
          lng: event.lngLat.lng,
        });
        setMapClickMode("none");
        setSidebarTab("circle");
        setSidebarOpen(true);
        return;
      }
      if (mode === "agent") {
        setAgentPlace({
          label: `${formatCoord(event.lngLat.lat)}, ${formatCoord(event.lngLat.lng)}`,
          lat: event.lngLat.lat,
          lng: event.lngLat.lng,
        });
        setMapClickMode("none");
        setSidebarTab("agent");
        setSidebarOpen(true);
        return;
      }
      if (mode === "pin" || dropPinModeRef.current) {
        void openDraftAt(event.lngLat.lat, event.lngLat.lng);
      }
    });
    map.on("contextmenu", (event: MapMouseEvent) => {
      event.preventDefault();
      if (measureModeRef.current) return;
      void openDraftAt(event.lngLat.lat, event.lngLat.lng);
    });

    const pinMarkers = pinMarkersRef;
    const itemMarkers = itemMarkersRef;
    const calendarMarkers = calendarMarkersRef;
    const shopMarkers = shopMarkersRef;
    const deviceMarkers = deviceMarkersRef;
    const routeMarkers = routeMarkersRef;
    const measureMarkers = measureMarkersRef;
    const liveMarker = liveMarkerRef;
    return () => {
      pinMarkers.current.forEach((marker) => marker.remove());
      itemMarkers.current.forEach((marker) => marker.remove());
      calendarMarkers.current.forEach((marker) => marker.remove());
      shopMarkers.current.forEach((marker) => marker.remove());
      deviceMarkers.current.forEach((marker) => marker.remove());
      routeMarkers.current.forEach((marker) => marker.remove());
      measureMarkers.current.forEach((marker) => marker.remove());
      searchMarkerRef.current?.remove();
      locateMarkerRef.current?.remove();
      liveMarker.current?.remove();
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
      syncRouteGraphics(map, routeCoordsRef.current);
      syncFuelRange(map, fuelRangeRing, liveFix ?? nearbyOrigin, fuelState.estimatedMilesLeft);
    };
    map.once("style.load", onStyle);
    return () => {
      map.off("style.load", onStyle);
    };
  }, [basemap, satelliteLabels, mapReady, fuelRangeRing, fuelState.estimatedMilesLeft, liveFix, nearbyOrigin]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    pinMarkersRef.current.forEach((marker) => marker.remove());
    pinMarkersRef.current = scopePins.map((pin) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "pin-marker";
      el.style.setProperty("--pin", CATEGORY_COLORS[pin.category]);
      el.title = pin.title;
      el.setAttribute("aria-label", pin.title);
      const cost = document.createElement("span");
      cost.className = "marker-gas";
      cost.textContent = gasLabelFor(pin.lat, pin.lng);
      el.append(cost);
      const progress = shoppingProgress(pin.shoppingItems);
      if (progress) {
        const pill = document.createElement("span");
        pill.className = "marker-progress";
        pill.textContent = progress.label;
        el.append(pill);
      }
      el.addEventListener("click", (event) => {
        event.stopPropagation();
        flyToPinRef.current(pin);
      });
      return new Marker({ element: el, anchor: "bottom" }).setLngLat([pin.lng, pin.lat]).addTo(map);
    });
  }, [scopePins, mapReady, loggedPrice, tripMode, fuelState.avgMpg, liveFix, routeFrom]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    itemMarkersRef.current.forEach((marker) => marker.remove());
    itemMarkersRef.current = visibleItems.map((item) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = markerClass(item.status, item.type === "inner_circle");
      el.textContent = markerGlyph(item.status);
      el.title = item.title;
      const progress = shoppingProgress(item.shoppingItems);
      if (progress) {
        const pill = document.createElement("span");
        pill.className = "marker-progress";
        pill.textContent = progress.label;
        el.append(pill);
      }
      el.addEventListener("click", (event) => {
        event.stopPropagation();
        flyToItemRef.current(item);
      });
      return new Marker({ element: el, anchor: "bottom" })
        .setLngLat([item.lng as number, item.lat as number])
        .addTo(map);
    });
  }, [visibleItems, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    calendarMarkersRef.current.forEach((marker) => marker.remove());
    calendarMarkersRef.current = visibleCalendar
      .filter((event) => event.lat != null && event.lng != null)
      .map((event) => {
        const el = document.createElement("button");
        el.type = "button";
        el.className = event.completed ? "atlas-marker status-done" : "atlas-marker calendar-marker";
        el.textContent = event.completed ? "●" : "C";
        el.title = event.title;
        const progress = shoppingProgress(event.shoppingItems);
        if (progress) {
          const pill = document.createElement("span");
          pill.className = "marker-progress";
          pill.textContent = progress.label;
          el.append(pill);
        }
        el.addEventListener("click", (click) => {
          click.stopPropagation();
          setSelectedCalendarId(event.id);
          setSelectedPinId(null);
          setSelectedItemId(null);
          setSelectedShopId(null);
          flyToStreet(event.lat as number, event.lng as number);
          setSidebarTab("calendar");
          setSidebarOpen(true);
        });
        return new Marker({ element: el, anchor: "bottom" })
          .setLngLat([event.lng as number, event.lat as number])
          .addTo(map);
      });
  }, [visibleCalendar, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    shopMarkersRef.current.forEach((marker) => marker.remove());
    shopMarkersRef.current = visibleShops.map((shop) => {
      const el = document.createElement("button");
      el.type = "button";
      const saved = findCheckedShop(checkedShops, shop);
      const isChecked = Boolean(saved?.checked);
      el.className = isChecked ? "atlas-marker status-passed" : "atlas-marker shop-marker";
      el.textContent = isChecked ? "✓" : "S";
      el.title = shop.name;
      const progress = shoppingProgress(saved?.shoppingItems);
      if (progress) {
        const pill = document.createElement("span");
        pill.className = "marker-progress";
        pill.textContent = progress.label;
        el.append(pill);
      }
      el.addEventListener("click", (event) => {
        event.stopPropagation();
        setSelectedShopId(shop.id);
        setSelectedPinId(null);
        setSelectedItemId(null);
        setSelectedCalendarId(null);
        flyToStreet(shop.lat, shop.lng);
        setSidebarTab("shops");
        setSidebarOpen(true);
      });
      return new Marker({ element: el, anchor: "bottom" }).setLngLat([shop.lng, shop.lat]).addTo(map);
    });
  }, [visibleShops, checkedShops, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    fuelMarkersRef.current.forEach((marker) => marker.remove());
    fuelMarkersRef.current = fuelStations.map((station) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "fuel-marker";
      el.textContent = "G";
      el.title = station.name;
      el.addEventListener("click", (event) => {
        event.stopPropagation();
        flyToStreet(station.lat, station.lng);
        setSidebarTab("fuel");
        setSidebarOpen(true);
      });
      return new Marker({ element: el, anchor: "bottom" }).setLngLat([station.lng, station.lat]).addTo(map);
    });
  }, [fuelStations, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    syncFuelRange(map, fuelRangeRing, liveFix ?? nearbyOrigin, fuelState.estimatedMilesLeft);
  }, [fuelRangeRing, liveFix, nearbyOrigin, fuelState.estimatedMilesLeft, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    deviceMarkersRef.current.forEach((marker) => marker.remove());
    deviceMarkersRef.current = devices.map((device) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "device-marker";
      el.title = device.name;
      const arrow = document.createElement("span");
      arrow.className = "device-heading";
      arrow.style.transform = `rotate(${device.heading ?? 0}deg)`;
      el.append(arrow);
      el.addEventListener("click", (event) => {
        event.stopPropagation();
        setSelectedDeviceId(device.deviceId);
        setSelectedItemId(null);
        setSelectedPinId(null);
        flyToStreet(device.lat, device.lng);
      });
      return new Marker({ element: el, anchor: "center" }).setLngLat([device.lng, device.lat]).addTo(map);
    });
  }, [devices, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    syncMeasureGraphics(map, measurePoints, measureMarkersRef);
  }, [measurePoints, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    syncRouteGraphics(map, routeCoords);
    routeMarkersRef.current.forEach((marker) => marker.remove());
    routeMarkersRef.current = [];
    if (routeFrom) {
      const el = document.createElement("div");
      el.className = "route-marker start";
      el.textContent = "A";
      routeMarkersRef.current.push(new Marker({ element: el }).setLngLat([routeFrom.lng, routeFrom.lat]).addTo(map));
    }
    if (routeTo) {
      const el = document.createElement("div");
      el.className = "route-marker end";
      el.textContent = "B";
      routeMarkersRef.current.push(new Marker({ element: el }).setLngLat([routeTo.lng, routeTo.lat]).addTo(map));
    }
  }, [routeCoords, routeFrom, routeTo, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    liveMarkerRef.current?.remove();
    liveMarkerRef.current = null;
    if (!liveFix) return;
    const el = document.createElement("div");
    el.className = "live-gps";
    el.innerHTML = `<span class="live-accuracy"></span><span class="live-heading"></span><span class="live-dot"></span>`;
    liveMarkerRef.current = new Marker({ element: el, anchor: "center" })
      .setLngLat([liveFix.lng, liveFix.lat])
      .addTo(map);
    updateLiveRing(map, liveMarkerRef.current, liveFix);
  }, [liveFix, mapReady]);

  useEffect(() => {
    if (coordinateHit || query.trim().length < 2) return;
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
        .catch(() => setSuggestions([]));
    }, 380);
    return () => window.clearTimeout(handle);
  }, [query, coordinateHit]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const picking = dropPinMode || measureMode || mapClickMode !== "none";
    map.getCanvas().style.cursor = picking ? "crosshair" : "";
  }, [dropPinMode, measureMode, mapClickMode]);

  useEffect(() => {
    if (!liveEnabled) {
      if (watchIdRef.current != null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }
    if (!navigator.geolocation) {
      return;
    }
    watchIdRef.current = navigator.geolocation.watchPosition(
      (position) => {
        const next: LiveFix = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy || 25,
          heading: Number.isFinite(position.coords.heading) ? position.coords.heading : null,
          speed: Number.isFinite(position.coords.speed) ? position.coords.speed : null,
        };
        setLiveFix(next);
        setNearbyOrigin(next);
        const route = routeResultRef.current;
        if (route) {
          const spoken = nextSpokenStepIndex(route.steps, next, spokenStepRef.current, route.mode);
          if (spoken !== spokenStepRef.current) {
            spokenStepRef.current = spoken;
            const instruction = route.steps[spoken]?.instruction ?? "";
            setCurrentInstruction(instruction);
            if (voiceEnabledRef.current && instruction) speakInstruction(instruction);
          }
        }
      },
      () => {
        setStatus("Live location permission was denied or unavailable.");
        setLiveEnabled(false);
        setLiveFix(null);
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 15000 },
    );
    return () => {
      if (watchIdRef.current != null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [liveEnabled]);

  useEffect(() => {
    if (!routeResult) {
      void wakeLockRef.current?.release();
      wakeLockRef.current = null;
      return;
    }
    let cancelled = false;
    const hold = () => {
      void requestScreenWakeLock().then((lock) => {
        if (cancelled) {
          void lock?.release();
          return;
        }
        wakeLockRef.current = lock;
      });
    };
    hold();
    const onVisible = () => {
      if (document.visibilityState === "visible") hold();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      void wakeLockRef.current?.release();
      wakeLockRef.current = null;
    };
  }, [routeResult]);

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
      scope: preset?.scope ?? (scopeFilter === "business" ? "business" : "personal"),
      businessTag: preset?.businessTag ?? "",
    });
    setDropPinMode(false);
    setMapClickMode("none");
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
    setSelectedItemId(null);
    setSelectedCalendarId(null);
    setSelectedShopId(null);
    setSelectedDeviceId(null);
    setActiveHit(null);
    setDraft(null);
    if (window.innerWidth <= 980) {
      setSidebarOpen(false);
      setSheetSnap("half");
    }
    flyToStreet(pin.lat, pin.lng);
  }
  flyToPinRef.current = flyToPin;
  flyToItemRef.current = flyToItem;

  function flyToItem(item: AtlasItem) {
    if (item.lat == null || item.lng == null) return;
    setSelectedItemId(item.id);
    setSelectedPinId(null);
    setSelectedCalendarId(null);
    setSelectedShopId(null);
    setSelectedDeviceId(null);
    setActiveHit(null);
    if (window.innerWidth <= 980) setSidebarOpen(false);
    flyToStreet(item.lat, item.lng);
  }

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
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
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
                scope: draft.scope,
                businessTag: draft.scope === "business" ? draft.businessTag.trim() : "",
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
        scope: draft.scope,
        businessTag: draft.scope === "business" ? draft.businessTag.trim() : "",
        shoppingItems: [],
        status: "todo",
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
      scope: pin.scope ?? "personal",
      businessTag: pin.businessTag ?? "",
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

  async function importFile(file: File) {
    if (file.size > MAX_IMPORT_BYTES) {
      setStatus("Import file is too large.");
      return;
    }
    const text = await file.text();
    let imported: Pin[] = [];
    try {
      if (file.name.toLowerCase().endsWith(".csv") || text.includes("latitude")) imported = parsePinsCsv(text);
      else imported = sanitizePins(JSON.parse(text) as unknown);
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
      map.easeTo({ pitch: 78, zoom: Math.max(map.getZoom(), 17.2), duration: 800 });
      setEyeLevel(true);
    }
  }

  function resetCompass() {
    mapRef.current?.easeTo({ bearing: 0, pitch: 0, duration: 700 });
    setEyeLevel(false);
  }

  function currentPlace(): PlaceValue | null {
    if (liveFix) return { label: "My live location", lat: liveFix.lat, lng: liveFix.lng };
    return null;
  }

  function readBrowserLocation(setter: (value: PlaceValue) => void) {
    if (liveFix) {
      setter({ label: "My live location", lat: liveFix.lat, lng: liveFix.lng });
      return;
    }
    if (!navigator.geolocation) {
      setStatus("Geolocation is not available in this browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setter({
          label: "My location",
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
      },
      () => setStatus("Location permission was denied or unavailable."),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  function locateMe() {
    readBrowserLocation((place) => {
      const map = mapRef.current;
      if (!map) return;
      locateMarkerRef.current?.remove();
      const el = document.createElement("div");
      el.className = "locate-marker";
      locateMarkerRef.current = new Marker({ element: el }).setLngLat([place.lng, place.lat]).addTo(map);
      flyToStreet(place.lat, place.lng);
      setStatus("Centered on your current location.");
    });
  }

  function defaultRouteFrom(): PlaceValue {
    if (liveFix) return { label: "Current location", lat: liveFix.lat, lng: liveFix.lng };
    const live = currentPlace();
    if (live) return live;
    return { label: "Home", lat: DEFAULT_CENTER.lat, lng: DEFAULT_CENTER.lng };
  }

  function directionsHere(place: PlaceValue, fromLive = false) {
    const from = fromLive ? currentPlace() ?? defaultRouteFrom() : routeFrom ?? defaultRouteFrom();
    setRouteFrom(from);
    setRouteTo(place);
    setSidebarTab("route");
    setSidebarOpen(true);
    setStatus("Destination set. Get Route when ready.");
  }

  function openCategory(category: SidebarCategory) {
    const group = SIDEBAR_CATEGORIES.find((entry) => entry.id === category) ?? SIDEBAR_CATEGORIES[0];
    const nextTab = group.sections.some(([id]) => id === sidebarTab) ? sidebarTab : group.sections[0][0];
    if (sidebarOpen && categoryForTab(sidebarTab) === category) {
      setSidebarOpen(false);
      return;
    }
    setSidebarTab(nextTab);
    setSidebarOpen(true);
    if (nextTab === "route" && !routeFrom) setRouteFrom(defaultRouteFrom());
  }

  async function getRoute(from = routeFrom, to = routeTo, mode = routeMode) {
    const origin = from ?? defaultRouteFrom();
    if (!from) setRouteFrom(origin);
    if (!origin || !to) {
      setRouteError("Set a destination to get a route.");
      return;
    }
    from = origin;
    setRouteLoading(true);
    setRouteError("");
    try {
      const params = new URLSearchParams({
        mode,
        fromLat: String(from.lat),
        fromLng: String(from.lng),
        toLat: String(to.lat),
        toLng: String(to.lng),
      });
      const response = await fetch(`/api/route?${params.toString()}`);
      const body = (await response.json()) as RouteResult & {
        coordinates?: [number, number][];
        error?: string;
      };
      if (!response.ok) throw new Error(body.error || "Routing failed");
      setRouteResult({
        mode: body.mode,
        distanceMeters: body.distanceMeters,
        durationSeconds: body.durationSeconds,
        steps: body.steps ?? [],
      });
      setRouteCoords(body.coordinates ?? []);
      spokenStepRef.current = 0;
      const first = body.steps?.[0]?.instruction ?? "";
      setCurrentInstruction(first);
      if (voiceEnabled && first) speakInstruction(first);
      if (!liveEnabled) setLiveEnabled(true);
      const map = mapRef.current;
      if (map && body.coordinates && body.coordinates.length > 1) {
        const lngs = body.coordinates.map((pair) => pair[0]);
        const lats = body.coordinates.map((pair) => pair[1]);
        map.fitBounds(
          [
            [Math.min(...lngs), Math.min(...lats)],
            [Math.max(...lngs), Math.max(...lats)],
          ],
          { padding: 80, duration: 900, maxZoom: 16 },
        );
      }
    } catch (error) {
      setRouteError(error instanceof Error ? error.message : "Routing failed");
    } finally {
      setRouteLoading(false);
    }
  }

  function clearRoute() {
    setRouteFrom(null);
    setRouteTo(null);
    setRouteResult(null);
    setRouteCoords([]);
    setRouteError("");
    setStepsOpen(false);
    spokenStepRef.current = 0;
    setCurrentInstruction("");
    stopSpeaking();
  }

  async function geocodeLocation(location: string): Promise<SearchHit | null> {
    if (!location.trim()) return null;
    const coords = parseCoordinates(location);
    if (coords) {
      return {
        id: "coords",
        name: location,
        label: location,
        lat: coords.lat,
        lng: coords.lng,
        source: "coordinates",
      };
    }
    const response = await fetch(`/api/search?q=${encodeURIComponent(location.trim())}`);
    const body = (await response.json()) as { hits?: SearchHit[] };
    return body.hits?.[0] ?? null;
  }

  async function saveCalendarEvent() {
    const title = calendarDraft.title.trim();
    if (!title) {
      setStatus("Add a calendar title.");
      return;
    }
    const hit = calendarDraft.location ? await geocodeLocation(calendarDraft.location) : null;
    const now = new Date().toISOString();
    const event: CalendarEvent = {
      id: crypto.randomUUID(),
      title,
      start: calendarDraft.start,
      end: "",
      location: calendarDraft.location,
      address: hit?.label ?? calendarDraft.location,
      lat: hit?.lat ?? null,
      lng: hit?.lng ?? null,
      notes: calendarDraft.notes,
      completed: false,
      shoppingItems: [],
      scope: calendarDraft.scope,
      businessTag: calendarDraft.scope === "business" ? calendarDraft.businessTag.trim() : "",
      createdAt: now,
      updatedAt: now,
    };
    setCalendarEvents((current) => [event, ...current]);
    setCalendarDraft({ title: "", start: "", location: "", notes: "", scope: calendarDraft.scope, businessTag: calendarDraft.businessTag });
    if (event.lat != null && event.lng != null) flyToStreet(event.lat, event.lng);
    setStatus(hit ? "Calendar event saved on this device." : "Calendar event saved. Add a mappable location to plot it.");
  }

  async function importIcs(file: File) {
    const parsed = parseIcs(await file.text());
    const next: CalendarEvent[] = [];
    for (const row of parsed) {
      const hit = row.location ? await geocodeLocation(row.location) : null;
      const now = new Date().toISOString();
      next.push({
        id: crypto.randomUUID(),
        title: row.title,
        start: row.start ?? "",
        end: row.end ?? "",
        location: row.location,
        address: hit?.label ?? row.location,
        lat: hit?.lat ?? null,
        lng: hit?.lng ?? null,
        notes: row.notes ?? "",
        completed: false,
        shoppingItems: [],
        scope: row.scope ?? calendarDraft.scope,
        businessTag:
          (row.scope ?? calendarDraft.scope) === "business"
            ? (row.businessTag || calendarDraft.businessTag).trim()
            : "",
        createdAt: now,
        updatedAt: now,
      });
      await new Promise((resolve) => window.setTimeout(resolve, 1100));
    }
    setCalendarEvents((current) => [...next, ...current]);
    setStatus(`Imported ${next.length} calendar event${next.length === 1 ? "" : "s"}.`);
  }

  async function searchShops() {
    const selected = pins.find((pin) => pin.id === selectedPinId);
    const center = selected
      ? { lat: selected.lat, lng: selected.lng }
      : mapRef.current?.getCenter() ?? DEFAULT_CENTER;
    setShopLoading(true);
    setShopError("");
    try {
      const params = new URLSearchParams({
        lat: String(center.lat),
        lng: String(center.lng),
        radius: String(shopRadius),
        preset: shopPreset === "custom" ? "groceries" : shopPreset,
      });
      if (shopPreset === "custom" && shopKeyword.trim()) params.set("q", shopKeyword.trim());
      const response = await fetch(`/api/shops?${params.toString()}`);
      const body = (await response.json()) as { shops?: ShopResult[]; error?: string };
      if (!response.ok) throw new Error(body.error || "Shop search failed");
      setShopResults(body.shops ?? []);
      if ((body.shops ?? []).length === 0) setShopError("No nearby shops found for that search.");
    } catch (error) {
      setShopError(error instanceof Error ? error.message : "Shop search failed");
    } finally {
      setShopLoading(false);
    }
  }

  function toggleShopChecked(shop: ShopResult) {
    const existing = findCheckedShop(checkedShops, shop);
    const becomingChecked = existing ? !existing.checked : true;
    if (becomingChecked && isSamsClub(shop.name) && !isFuelStop(shop.name, shop.category)) {
      const meat = suggestedBulkMeat({ ...loadEbtState(), mealPrep: ebtMealPrep, lastBulkBuy: ebtLastBulkBuy });
      saveEbtState({ ...loadEbtState(), lastBulkBuy: meat });
      setEbtLastBulkBuy(meat);
    }
    setCheckedShops((current) => {
      const currentExisting = findCheckedShop(current, shop);
      const next = currentExisting
        ? current.map((row) =>
            shopsMatch(row, shop) ? { ...row, id: shop.id, checked: !row.checked, savedAt: new Date().toISOString() } : row,
          )
        : [
            {
              ...shop,
              checked: true,
              notes: "",
              savedAt: new Date().toISOString(),
              scope: scopeFilter === "business" ? "business" : "personal",
              businessTag: "",
              shoppingItems: [],
            } satisfies CheckedShop,
            ...current,
          ];
      saveCheckedShops(next);
      return next;
    });
  }

  async function persistItem(item: AtlasItem, method: "POST" | "PATCH" = "POST") {
    setLocalItems((current) => upsertLocalItem(current, item));
    try {
      const response = await fetch(method === "POST" ? "/api/board" : `/api/board/${item.id}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item),
      });
      if (response.ok) {
        const body = (await response.json()) as { item?: AtlasItem };
        if (body.item) {
          setServerItems((current) => upsertLocalItem(current, body.item as AtlasItem));
        }
      }
    } catch {
      // Local storage keeps the map usable if the shared store is unavailable.
    }
  }

  async function submitCircleRequest() {
    if (!circleName.trim() || !circleNeed.trim() || !circlePlace) {
      setCircleMessage("Name, location, and what you need are required.");
      return;
    }
    const now = new Date().toISOString();
    const item: AtlasItem = {
      id: crypto.randomUUID(),
      type: "inner_circle",
      title: circlePlace.label,
      address: circlePlace.label,
      lat: circlePlace.lat,
      lng: circlePlace.lng,
      status: "todo",
      statusReason: "",
      requestedBy: circleName.trim(),
      addedByAgent: "",
      itemsToGetOrDo: circleNeed.trim(),
      dueDate: circleDue,
      notes: circleNotes.trim(),
      tags: ["inner-circle"],
      shoppingItems: circleNeed
        .split(/[\n,;]/)
        .map((name) => name.trim())
        .filter(Boolean)
        .map((name) => ({
          id: crypto.randomUUID(),
          name,
          status: "needed" as const,
          scope: circleScope,
          businessTag: circleScope === "business" ? circleBusinessTag.trim() : undefined,
        })),
      scope: circleScope,
      businessTag: circleScope === "business" ? circleBusinessTag.trim() : "",
      createdAt: now,
      updatedAt: now,
    };
    try {
      const response = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item),
      });
      const body = (await response.json()) as { item?: AtlasItem; error?: string };
      if (!response.ok) throw new Error(body.error || "Could not save that request.");
      if (body.item) {
        setServerItems((current) => upsertLocalItem(current, body.item as AtlasItem));
        setLocalItems((current) => upsertLocalItem(current, body.item as AtlasItem));
      }
      setCircleMessage("Inner Circle request saved.");
    } catch {
      await persistItem(item);
      setCircleMessage("Request saved on this device.");
    }
    setCircleNeed("");
    setCircleNotes("");
    flyToStreet(circlePlace.lat, circlePlace.lng);
  }

  async function addAgentPlace() {
    if (!agentTitle.trim() || !agentPlace) {
      setStatus("Add a title and location for the checked place.");
      return;
    }
    const now = new Date().toISOString();
    const item: AtlasItem = {
      id: crypto.randomUUID(),
      type: "task",
      title: agentTitle.trim(),
      address: agentPlace.label,
      lat: agentPlace.lat,
      lng: agentPlace.lng,
      status: "todo",
      statusReason: agentReason.trim(),
      requestedBy: "",
      addedByAgent: agentName.trim() || "Jarvis",
      itemsToGetOrDo: "",
      dueDate: "",
      notes: "",
      tags: [],
      shoppingItems: [],
      scope: agentScope,
      businessTag: agentScope === "business" ? agentBusinessTag.trim() : "",
      createdAt: now,
      updatedAt: now,
    };
    await persistItem(item);
    setAgentTitle("");
    flyToStreet(agentPlace.lat, agentPlace.lng);
    setStatus("Checked place added.");
  }

  async function updateItemStatus(item: AtlasItem, nextStatus: ItemStatus, reason: string) {
    const next = {
      ...item,
      status: nextStatus,
      statusReason: reason,
      updatedAt: new Date().toISOString(),
    };
    await persistItem(next, "PATCH");
  }

  async function copyApiInfo() {
    const origin = window.location.origin;
    const text = [
      "Street Atlas item API",
      `GET ${origin}/api/items`,
      `POST ${origin}/api/items`,
      `PATCH ${origin}/api/items/:id`,
      `DELETE ${origin}/api/items/:id`,
      "Auth: Authorization: Bearer <STREET_ATLAS_API_KEY> or X-API-Key: <STREET_ATLAS_API_KEY>",
      "Schema:",
      JSON.stringify(
        {
          id: "string",
          type: "task | inner_circle | calendar | shop | pin",
          title: "string",
          address: "string",
          lat: "number",
          lng: "number",
          status: "todo | passed | failed | done | unchecked",
          statusReason: "string",
          requestedBy: "string",
          addedByAgent: "string",
          itemsToGetOrDo: "string",
          dueDate: "ISO date or datetime",
          notes: "string",
          tags: ["string"],
          scope: "personal | business",
          businessTag: "string",
          shoppingItems: [],
          createdAt: "ISO datetime",
          updatedAt: "ISO datetime",
        },
        null,
        2,
      ),
    ].join("\n");
    await navigator.clipboard.writeText(text);
    setApiCopied(true);
    window.setTimeout(() => setApiCopied(false), 2000);
  }

  function tripOrigin() {
    if (liveFix) return { lat: liveFix.lat, lng: liveFix.lng, label: "My live location" };
    if (routeFrom) return routeFrom;
    return { label: "Home", lat: DEFAULT_CENTER.lat, lng: DEFAULT_CENTER.lng };
  }

  function gasCostFor(lat: number, lng: number): number | null {
    const origin = tripOrigin();
    const miles = haversineMeters(origin, { lat, lng }) / 1609.344;
    return destinationGasCost({
      distanceMiles: miles,
      mpg: fuelState.avgMpg,
      pricePerGallon: loggedPrice?.pricePerGallon ?? null,
      tripMode,
    }).costUsd;
  }

  function gasLabelFor(lat: number | null | undefined, lng: number | null | undefined): string {
    if (lat == null || lng == null) return formatGasGlance(null);
    return formatGasGlance(gasCostFor(lat, lng));
  }

  async function persistFuelProfile(next: FuelProfile) {
    const profile = sanitizeFuelProfile(next);
    setFuelProfile(profile);
    setFuelGrade(profile.fuelGrade);
    if (!deviceKey) return;
    try {
      await fetch("/api/fuel", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${deviceKey}` },
        body: JSON.stringify(profile),
      });
    } catch {
      // Local profile remains the source of truth if the shared store is unavailable.
    }
  }

  async function searchFuelStations() {
    const origin = tripOrigin() ?? DEFAULT_CENTER;
    setFuelLoading(true);
    setFuelError("");
    try {
      const params = new URLSearchParams({
        lat: String(origin.lat),
        lng: String(origin.lng),
        radius: String(fuelRadius),
      });
      const response = await fetch(`/api/fuel/stations?${params.toString()}`);
      const body = (await response.json()) as { stations?: FuelStation[]; error?: string };
      if (!response.ok) throw new Error(body.error || "Gas station search failed");
      setFuelStations(body.stations ?? []);
      if ((body.stations ?? []).length === 0) setFuelError("No nearby gas stations found.");
    } catch (error) {
      setFuelError(error instanceof Error ? error.message : "Gas station search failed");
    } finally {
      setFuelLoading(false);
    }
  }

  async function logStationPrice(station: FuelStation, pricePerGallon: number) {
    const price: FuelPrice = {
      id: `${station.id}-premium`,
      stationId: station.id,
      name: station.name,
      lat: station.lat,
      lng: station.lng,
      pricePerGallon,
      grade: "premium",
      source: "map",
      updatedAt: new Date().toISOString(),
    };
    setFuelPrices((current) => [price, ...current.filter((row) => row.id !== price.id)]);
    if (!deviceKey) return;
    try {
      await fetch("/api/fuel/prices", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${deviceKey}` },
        body: JSON.stringify(price),
      });
    } catch {
      // Keep the locally logged price.
    }
  }

  async function logAreaAverage(pricePerGallon: number) {
    const average: FuelAreaAverage = {
      pricePerGallon,
      grade: fuelGrade,
      source: "map",
      updatedAt: new Date().toISOString(),
    };
    setFuelAverage(average);
    if (!deviceKey) return;
    try {
      await fetch("/api/fuel/prices", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${deviceKey}` },
        body: JSON.stringify({ ...average, areaAverage: pricePerGallon }),
      });
    } catch {
      // Keep the locally logged average.
    }
  }

  async function logFillUp(input: Partial<FillUp> & { gallons: number }) {
    if (!deviceKey) {
      setFuelError("Paste the API key to log a fill-up to the shared store.");
      return;
    }
    try {
      const response = await fetch("/api/fuel/fillups", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${deviceKey}` },
        body: JSON.stringify(input),
      });
      const body = (await response.json()) as { fillUp?: FillUp; avgMpg?: number; profile?: FuelProfile; error?: string };
      if (!response.ok || !body.fillUp) throw new Error(body.error || "Could not save that fill-up.");
      setFillUps((current) => [body.fillUp!, ...current]);
      if (body.profile) {
        const next = sanitizeFuelProfile(body.profile);
        setFuelProfile(next);
        saveFuelProfile(next);
      } else if (body.avgMpg) {
        const next = sanitizeFuelProfile({ ...fuelProfile, avgMpg: body.avgMpg });
        setFuelProfile(next);
        saveFuelProfile(next);
      }
    } catch (error) {
      setFuelError(error instanceof Error ? error.message : "Could not save that fill-up.");
    }
  }

  async function resetMpg() {
    if (!deviceKey) return;
    try {
      const response = await fetch("/api/fuel/fillups", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${deviceKey}` },
        body: JSON.stringify({ resetMpg: true }),
      });
      const body = (await response.json()) as { avgMpg?: number };
      if (!response.ok) throw new Error("Could not reset MPG.");
      const next = sanitizeFuelProfile({
        ...fuelProfile,
        avgMpg: body.avgMpg ?? 22.9,
        mpgOverride: null,
        mpgResetAt: new Date().toISOString(),
        mpgCalibratedAt: null,
      });
      setFuelProfile(next);
      saveFuelProfile(next);
    } catch (error) {
      setFuelError(error instanceof Error ? error.message : "Could not reset MPG.");
    }
  }

  async function updateAllowlist(deviceId: string, action: "approve" | "revoke") {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (deviceKey) headers.Authorization = `Bearer ${deviceKey}`;
    try {
      const response = await fetch("/api/devices/allowlist", {
        method: "POST",
        headers,
        body: JSON.stringify({ deviceId, action }),
      });
      const body = (await response.json()) as { device?: AllowlistDevice; token?: string; error?: string };
      if (!response.ok || !body.device) throw new Error(body.error || "Could not update that device.");
      setAllowlist((current) => [body.device!, ...current.filter((row) => row.deviceId !== deviceId)]);
      setIssuedToken(body.token ?? "");
    } catch (error) {
      setDeviceError(error instanceof Error ? error.message : "Could not update that device.");
    }
  }

  async function logTrip(input: Omit<TripLog, "id">) {
    const trip = sanitizeTrip({ ...input, id: crypto.randomUUID() });
    if (!trip) {
      setStatus("Could not log that trip.");
      return;
    }
    setTrips((current) => [trip, ...current]);
    setStatus("Trip logged.");
    if (!deviceKey) return;
    try {
      await fetch("/api/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${deviceKey}` },
        body: JSON.stringify(trip),
      });
    } catch {
      // Local trip log remains available.
    }
  }

  function tripFuelCard(
    destination: { lat: number; lng: number; label?: string } | null,
    options?: {
      destinationId?: string;
      destinationName?: string;
      knownRoute?: { distanceMeters: number; durationSeconds: number } | null;
      scope?: Scope;
      businessTag?: string;
    },
  ) {
    return (
      <TripFuel
        origin={tripOrigin()}
        destination={destination}
        knownRoute={options?.knownRoute}
        profile={fuelProfile}
        pricePerGallon={loggedPrice?.pricePerGallon ?? null}
        priceLabel={loggedPrice?.label ?? "Premium area average"}
        tripMode={tripMode}
        onTripMode={setTripMode}
        onNeedPrice={() => {
          setSidebarTab("fuel");
          setSidebarOpen(true);
        }}
        destinationId={options?.destinationId}
        destinationName={options?.destinationName ?? destination?.label}
        originName={tripOrigin()?.label}
        defaultScope={options?.scope ?? (scopeFilter === "business" ? "business" : "personal")}
        defaultBusinessTag={options?.businessTag ?? ""}
        onLogTrip={(trip) => void logTrip(trip)}
      />
    );
  }

  const bearingLabel = `${Math.round(((hud.bearing % 360) + 360) % 360)}°`;
  const cardOpen = Boolean(
    activeHit ||
      selectedPin ||
      selectedItem ||
      selectedCalendar ||
      selectedShop ||
      selectedDevice ||
      measureMode ||
      measurePoints.length > 0,
  );

  return (
    <div className={`atlas-shell ${sidebarOpen ? "sidebar-open" : ""} ${cardOpen ? "card-open" : ""} ${sheetClass(sheetSnap)}`}>
      <div ref={mapNodeRef} className="map-canvas" data-testid="map-canvas" />

      <header className="top-bar glass">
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
            placeholder="Search a place"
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
        <ScopeToggle value={scopeFilter} onChange={setScopeFilter} testId="top-scope-toggle" />
        <button
          type="button"
          className={`icon-button ${sidebarOpen && sidebarTab === "agent" ? "active" : ""}`}
          data-testid="settings-toggle"
          aria-label="Settings and agent"
          onClick={() => openCategory("settings")}
        >
          Settings
        </button>
      </header>

      <aside className={`sidebar glass ${sidebarOpen ? "open" : ""}`} data-testid="pin-sidebar">
        <SheetHandle
          snap={sheetSnap}
          onSnap={setSheetSnap}
          onClose={() => setSidebarOpen(false)}
          label="Tools sheet"
        />
        <div className="sidebar-head">
          <div>
            <p className="eyebrow">Street Atlas</p>
            <h2>
              {sidebarTab === "pins"
                ? "Pins"
                : sidebarTab === "shops"
                  ? "Shopping"
                  : sidebarTab === "fuel"
                    ? "Fuel"
                    : sidebarTab === "devices"
                      ? "Live devices"
                      : sidebarTab === "agent"
                        ? "Settings"
                        : sidebarTab[0].toUpperCase() + sidebarTab.slice(1)}
            </h2>
          </div>
          <div className="sidebar-head-actions">
            <span>{sidebarTab === "pins" ? filteredPins.length : visibleItems.length}</span>
            <button
              type="button"
              className="sidebar-collapse"
              data-testid="sidebar-collapse"
              onClick={() => setSidebarOpen(false)}
            >
              Collapse
            </button>
          </div>
        </div>
        <SidebarTabs
          tab={sidebarTab}
          onTab={(tab) => {
            setSidebarTab(tab);
            setSidebarOpen(true);
            if (tab === "route" && !routeFrom) setRouteFrom(defaultRouteFrom());
          }}
        />
        {sidebarTab === "calendar" || sidebarTab === "circle" || sidebarTab === "agent" ? (
          <StatusFilters
            statusFilter={statusFilter}
            agentFilter={agentFilter}
            agents={agents}
            onStatus={setStatusFilter}
            onAgent={setAgentFilter}
          />
        ) : null}
        {sidebarTab === "pins" || sidebarTab === "route" || sidebarTab === "nearby" ? (
          <div className="chip-row quiet-tools">
            <button
              type="button"
              className={dropPinMode ? "chip active" : "chip"}
              data-testid="drop-pin"
              onClick={() => {
                setDropPinMode((value) => !value);
                setMeasureMode(false);
                setMapClickMode(dropPinMode ? "none" : "pin");
              }}
            >
              Drop Pin
            </button>
            <button
              type="button"
              className={measureMode ? "chip active" : "chip"}
              data-testid="measure-toggle"
              onClick={() => {
                setMeasureMode((value) => !value);
                setDropPinMode(false);
                setMapClickMode(measureMode ? "none" : "measure");
              }}
            >
              Measure
            </button>
            <button
              type="button"
              className={liveEnabled ? "chip active" : "chip"}
              data-testid="live-gps"
              onClick={() => {
                setLiveEnabled((value) => {
                  if (value) {
                    setLiveFix(null);
                    return false;
                  }
                  if (!navigator.geolocation) {
                    setStatus("Geolocation is not available in this browser.");
                    return false;
                  }
                  return true;
                });
              }}
            >
              {liveEnabled ? "Location on" : "My Location"}
            </button>
          </div>
        ) : null}
        {sidebarTab === "pins" ? (
          <PinsPanel
            pinFilter={pinFilter}
            categoryFilter={categoryFilter}
            filteredPins={filteredPins}
            selectedPinId={selectedPinId}
            demoCount={demoCount}
            gasCostFor={gasCostFor}
            onFilter={setPinFilter}
            onCategory={setCategoryFilter}
            onFly={flyToPin}
            onEdit={editPin}
            onDelete={deletePin}
            onExportJson={() => downloadText("street-atlas-pins.json", JSON.stringify(pins, null, 2), "application/json")}
            onExportCsv={() => downloadText("street-atlas-pins.csv", pinsToCsv(pins), "text/csv")}
            onImport={() => fileInputRef.current?.click()}
            onClearDemo={clearDemoPins}
          />
        ) : null}
        {sidebarTab === "route" ? (
          <RoutePanel
            from={routeFrom ?? defaultRouteFrom()}
            to={routeTo}
            mode={routeMode}
            picks={placePicks}
            result={routeResult}
            error={routeError}
            loading={routeLoading}
            stepsOpen={stepsOpen}
            onFrom={setRouteFrom}
            onTo={setRouteTo}
            onMode={setRouteMode}
            onPickFrom={() => {
              setMapClickMode("route-from");
              setStatus("Click the map to set the start.");
            }}
            onPickTo={() => {
              setMapClickMode("route-to");
              setStatus("Click the map to set the destination.");
            }}
            onUseFrom={() => readBrowserLocation(setRouteFrom)}
            onUseTo={() => readBrowserLocation(setRouteTo)}
            onSwap={() => {
              setRouteFrom(routeTo);
              setRouteTo(routeFrom);
            }}
            onRoute={() => void getRoute()}
            onClear={clearRoute}
            onToggleSteps={() => setStepsOpen((value) => !value)}
            voiceEnabled={voiceEnabled}
            currentInstruction={currentInstruction}
            onToggleVoice={() => {
              setVoiceEnabled((value) => {
                const next = !value;
                saveVoiceEnabled(next);
                if (!next) stopSpeaking();
                return next;
              });
            }}
            onRepeatInstruction={() => {
              const text = currentInstruction || routeResult?.steps[spokenStepRef.current]?.instruction || "";
              if (text) speakInstruction(text);
            }}
            fuel={
              routeResult && routeResult.mode === "driving"
                ? tripFuelCard(routeTo, {
                    destinationName: routeTo?.label,
                    knownRoute: {
                      distanceMeters: routeResult.distanceMeters,
                      durationSeconds: routeResult.durationSeconds,
                    },
                  })
                : routeTo
                  ? tripFuelCard(routeTo, { destinationName: routeTo.label })
                  : null
            }
            tripTotal={
              <TripTotal
                stops={plannedStops}
                origin={tripOrigin()}
                profile={fuelProfile}
                pricePerGallon={loggedPrice?.pricePerGallon ?? null}
                tripMode={tripMode}
                onTripMode={setTripMode}
                onNeedPrice={() => {
                  setSidebarTab("fuel");
                  setSidebarOpen(true);
                }}
              />
            }
          />
        ) : null}
        {sidebarTab === "calendar" ? (
          <CalendarPanel
            events={visibleCalendar}
            draft={calendarDraft}
            onDraft={setCalendarDraft}
            onSave={() => void saveCalendarEvent()}
            onScope={(id, scope, businessTag) =>
              setCalendarEvents((current) =>
                current.map((event) =>
                  event.id === id
                    ? {
                        ...event,
                        scope,
                        businessTag: scope === "business" ? businessTag : "",
                        updatedAt: new Date().toISOString(),
                      }
                    : event,
                ),
              )
            }
            onFly={(event) => {
              setSelectedCalendarId(event.id);
              setSelectedPinId(null);
              setSelectedItemId(null);
              setSelectedShopId(null);
              if (event.lat != null && event.lng != null) flyToStreet(event.lat, event.lng);
            }}
            onDirections={(event) => {
              if (event.lat != null && event.lng != null) {
                directionsHere({ label: event.title, lat: event.lat, lng: event.lng });
              }
            }}
            onComplete={(id) =>
              setCalendarEvents((current) =>
                current.map((event) =>
                  event.id === id
                    ? { ...event, completed: !event.completed, updatedAt: new Date().toISOString() }
                    : event,
                ),
              )
            }
            onDelete={(id) => setCalendarEvents((current) => current.filter((event) => event.id !== id))}
            onImportIcs={(file) => void importIcs(file)}
            onExport={() =>
              downloadText("street-atlas-calendar.json", JSON.stringify(calendarEvents, null, 2), "application/json")
            }
            gasCostFor={gasCostFor}
            onImportJson={(file) => {
              void file.text().then((text) => {
                try {
                  const imported = sanitizeCalendarEvents(JSON.parse(text) as unknown);
                  setCalendarEvents((current) => [...imported, ...current]);
                  setStatus(`Imported ${imported.length} calendar events.`);
                } catch {
                  setStatus("Could not read that calendar file.");
                }
              });
            }}
          />
        ) : null}
        {sidebarTab === "shops" ? (
          <ShopsPanel
            preset={shopPreset}
            keyword={shopKeyword}
            notes={shopNotes}
            radius={shopRadius}
            filter={shopFilter}
            shops={visibleShops}
            checked={checkedShops}
            loading={shopLoading}
            error={shopError}
            onPreset={setShopPreset}
            onKeyword={setShopKeyword}
            onNotes={setShopNotes}
            onRadius={setShopRadius}
            onFilter={setShopFilter}
            onSearch={() => void searchShops()}
            onFly={(shop) => {
              setSelectedShopId(shop.id);
              setSelectedPinId(null);
              setSelectedItemId(null);
              setSelectedCalendarId(null);
              flyToStreet(shop.lat, shop.lng);
            }}
            onDirections={(shop) => directionsHere({ label: shop.name, lat: shop.lat, lng: shop.lng })}
            onToggleChecked={toggleShopChecked}
            gasCostFor={gasCostFor}
            ebtBalance={ebtBalance}
            ebtMealPrep={ebtMealPrep}
            ebtEstimate={ebtEstimate}
            ebtLastBulkBuy={ebtLastBulkBuy}
            onEbtBalance={(value) => {
              setEbtBalance(value);
              const current = loadEbtState();
              saveEbtState({ ...current, balance: value === "" ? null : Number(value) });
            }}
            onEbtMealPrep={(value) => {
              setEbtMealPrep(value);
              saveEbtState({ ...loadEbtState(), mealPrep: value });
            }}
            onEbtEstimate={(value) => {
              setEbtEstimate(value);
              saveEbtState({ ...loadEbtState(), estimatedCost: value === "" ? null : Number(value) });
            }}
            onCheckedNotes={(id, notes) =>
              setCheckedShops((current) =>
                current.map((shop) => (shop.id === id || (selectedShop && shopsMatch(shop, selectedShop)) ? { ...shop, notes } : shop)),
              )
            }
          />
        ) : null}
        {sidebarTab === "circle" ? (
          <CirclePanel
            name={circleName}
            need={circleNeed}
            dueDate={circleDue}
            notes={circleNotes}
            scope={circleScope}
            businessTag={circleBusinessTag}
            place={circlePlace}
            picks={placePicks}
            items={visibleItems.filter((item) => item.type === "inner_circle")}
            message={circleMessage}
            onName={setCircleName}
            onNeed={setCircleNeed}
            onDue={setCircleDue}
            onNotes={setCircleNotes}
            onScope={setCircleScope}
            onBusinessTag={setCircleBusinessTag}
            onPlace={setCirclePlace}
            onPickMap={() => {
              setMapClickMode("circle");
              setStatus("Click the map to set the request location.");
            }}
            onUseLocation={() => readBrowserLocation(setCirclePlace)}
            onSubmit={() => void submitCircleRequest()}
            onFly={flyToItem}
            onDirections={(item) => {
              if (item.lat != null && item.lng != null) {
                directionsHere({ label: item.title, lat: item.lat, lng: item.lng });
              }
            }}
            onDone={(item) => void updateItemStatus(item, "done", item.statusReason)}
          />
        ) : null}
        {sidebarTab === "agent" ? (
          <AgentPanel
            items={visibleItems.filter((item) => item.type !== "inner_circle")}
            title={agentTitle}
            agent={agentName}
            reason={agentReason}
            scope={agentScope}
            businessTag={agentBusinessTag}
            place={agentPlace}
            picks={placePicks}
            copied={apiCopied}
            onTitle={setAgentTitle}
            onAgent={setAgentName}
            onReason={setAgentReason}
            onScope={setAgentScope}
            onBusinessTag={setAgentBusinessTag}
            onPlace={setAgentPlace}
            onPickMap={() => {
              setMapClickMode("agent");
              setStatus("Click the map to set the checked place.");
            }}
            onUseLocation={() => readBrowserLocation(setAgentPlace)}
            onAdd={() => void addAgentPlace()}
            onCopy={() => void copyApiInfo()}
            onFly={flyToItem}
            onDirections={(item) => {
              if (item.lat != null && item.lng != null) {
                directionsHere({ label: item.title, lat: item.lat, lng: item.lng });
              }
            }}
            onDone={(item) => void updateItemStatus(item, "done", item.statusReason)}
            onStatus={(item, nextStatus, reason) => void updateItemStatus(item, nextStatus, reason)}
          />
        ) : null}
        {sidebarTab === "nearby" ? (
          <NearbyPanel
            live={Boolean(liveFix || nearbyOrigin)}
            places={nearbyPlaces}
            gasCostFor={gasCostFor}
            onFly={(place) => flyToStreet(place.lat, place.lng)}
            onDirectionsFromHere={(place) => {
              const origin = nearbyOrigin ?? liveFix;
              if (origin) setRouteFrom({ label: "My live location", lat: origin.lat, lng: origin.lng });
              directionsHere({ label: place.title, lat: place.lat, lng: place.lng }, true);
              void getRoute(
                origin ? { label: "My live location", lat: origin.lat, lng: origin.lng } : routeFrom,
                { label: place.title, lat: place.lat, lng: place.lng },
              );
            }}
          />
        ) : null}
        {sidebarTab === "fuel" ? (
          <>
            <FuelPanel
              key={fuelProfile.updatedAt}
              profile={fuelProfile}
              prices={fuelPrices}
              areaAverage={fuelAverage}
              stations={fuelStations}
              grade={fuelGrade}
              radius={fuelRadius}
              rangeRing={fuelRangeRing}
              loading={fuelLoading}
              error={fuelError}
              keyInput={deviceKeyInput}
              originLabel={liveFix ? "your live location" : "the current map origin"}
              onProfile={(profile) => void persistFuelProfile(profile)}
              onGrade={(grade) => {
                setFuelGrade(grade);
                void persistFuelProfile({ ...fuelProfile, fuelGrade: grade, updatedAt: new Date().toISOString() });
              }}
              onRadius={setFuelRadius}
              onRangeRing={setFuelRangeRing}
              onSearch={() => void searchFuelStations()}
              onKeyInput={setDeviceKeyInput}
              onSaveKey={() => {
                window.sessionStorage.setItem(DEVICE_KEY_STORAGE, deviceKeyInput.trim());
                setDeviceKey(deviceKeyInput.trim());
              }}
              onStationPrice={(station, price) => void logStationPrice(station, price)}
              onAreaAverage={(price) => void logAreaAverage(price)}
              onFly={(station) => flyToStreet(station.lat, station.lng)}
              onDirections={(station) => directionsHere({ label: station.name, lat: station.lat, lng: station.lng })}
              mileage={mileage}
              fillUps={fillUps}
              scopeFilter={scopeFilter}
              onFillUp={(fillUp) => void logFillUp(fillUp)}
              onResetMpg={() => void resetMpg()}
            />
            <FuelAnalytics
              trips={trips}
              scopeFilter={scopeFilter}
              defaultScope={scopeFilter === "business" ? "business" : "personal"}
              defaultBusinessTag=""
              onLog={(trip) => void logTrip(trip)}
            />
            <TripTotal
              stops={plannedStops}
              origin={tripOrigin()}
              profile={fuelProfile}
              pricePerGallon={loggedPrice?.pricePerGallon ?? null}
              tripMode={tripMode}
              onTripMode={setTripMode}
              onNeedPrice={() => setSidebarTab("fuel")}
            />
          </>
        ) : null}
        {sidebarTab === "devices" ? (
          <DevicePanel
            origin={typeof window === "undefined" ? "" : window.location.origin}
            keyInput={deviceKeyInput}
            devices={devices}
            allowlist={allowlist}
            issuedToken={issuedToken}
            error={deviceError}
            selectedId={selectedDeviceId}
            onKeyInput={setDeviceKeyInput}
            onSaveKey={() => {
              window.sessionStorage.setItem(DEVICE_KEY_STORAGE, deviceKeyInput.trim());
              setDeviceKey(deviceKeyInput.trim());
            }}
            onSelect={(device) => {
              setSelectedDeviceId(device.deviceId);
              flyToStreet(device.lat, device.lng);
            }}
            onDirectionsTo={(device) => directionsHere({ label: device.name, lat: device.lat, lng: device.lng })}
            onDirectionsFrom={(device) => {
              setRouteFrom({ label: device.name, lat: device.lat, lng: device.lng });
              setSidebarTab("route");
              setSidebarOpen(true);
            }}
            onNearby={(device) => {
              setNearbyOrigin({
                lat: device.lat,
                lng: device.lng,
                accuracy: device.accuracy ?? 25,
                heading: device.heading,
                speed: device.speed,
              });
              setSidebarTab("nearby");
            }}
            onApprove={(device) => void updateAllowlist(device.deviceId, "approve")}
            onRevoke={(device) => void updateAllowlist(device.deviceId, "revoke")}
          />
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
      </aside>

      <div className={`layer-picker glass ${layersOpen ? "open" : ""}`} data-testid="layer-picker">
        <button type="button" data-testid="layers-toggle" onClick={() => setLayersOpen((value) => !value)}>
          Layers
        </button>
        {layersOpen
          ? BASEMAPS.map((layer) => (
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
            ))
          : null}
        {layersOpen && basemap === "satellite" ? (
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

      <CategoryDock
        category={categoryForTab(sidebarTab)}
        open={sidebarOpen}
        onCategory={openCategory}
      />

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
          <SheetHandle snap={sheetSnap} onSnap={setSheetSnap} onClose={() => setMeasurePoints([])} label="Measure sheet" />
          <p className="eyebrow">Distance</p>
          <strong>
            {measureSummary.total.miles} mi · {measureSummary.total.feet} ft · {measureSummary.total.kilometers} km
          </strong>
          <span>
            Last segment {measureSummary.segment.miles} mi / {measureSummary.segment.feet} ft /{" "}
            {measureSummary.segment.kilometers} km
          </span>
          <button type="button" data-testid="measure-clear" onClick={() => setMeasurePoints([])}>
            Clear
          </button>
        </div>
      ) : null}

      {activeHit ? (
        <div className="result-card glass" data-testid="search-result">
          <SheetHandle snap={sheetSnap} onSnap={setSheetSnap} onClose={() => setActiveHit(null)} label="Location sheet" />
          <p className="eyebrow">Search result</p>
          <h3>{activeHit.name}</h3>
          <p>{activeHit.label}</p>
          <GasCost costUsd={gasCostFor(activeHit.lat, activeHit.lng)} testId="search-gas-cost" />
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
            <button
              type="button"
              onClick={() => directionsHere({ label: activeHit.name, lat: activeHit.lat, lng: activeHit.lng })}
            >
              Directions Here
            </button>
            <button type="button" onClick={() => setActiveHit(null)}>
              Close
            </button>
          </div>
          {tripFuelCard(activeHit, { destinationName: activeHit.name })}
        </div>
      ) : null}

      {selectedPin && !draft ? (
        <div className="result-card glass detail-wide" data-testid="pin-detail">
          <SheetHandle snap={sheetSnap} onSnap={setSheetSnap} onClose={() => setSelectedPinId(null)} label="Pin sheet" />
          <p className="eyebrow">{selectedPin.category}</p>
          <h3>{selectedPin.title}</h3>
          {selectedPin.status ? <StatusBadge status={selectedPin.status} /> : null}
          <p>{selectedPin.address || `${formatCoord(selectedPin.lat)}, ${formatCoord(selectedPin.lng)}`}</p>
          {selectedPin.notes ? <p>{selectedPin.notes}</p> : null}
          <ScopeBadge scope={selectedPin.scope} businessTag={selectedPin.businessTag} />
          <GasCost costUsd={gasCostFor(selectedPin.lat, selectedPin.lng)} testId="pin-gas-cost" />
          {tripFuelCard(
            { lat: selectedPin.lat, lng: selectedPin.lng, label: selectedPin.title },
            {
              destinationId: selectedPin.id,
              destinationName: selectedPin.title,
              scope: selectedPin.scope,
              businessTag: selectedPin.businessTag,
            },
          )}
          <ShoppingGrid
            items={selectedPin.shoppingItems ?? []}
            scopeFilter={scopeFilter}
            onScopeFilter={setScopeFilter}
            onChange={(shoppingItems, nextStatus) =>
              setPins((current) =>
                current.map((pin) =>
                  pin.id === selectedPin.id
                    ? { ...pin, shoppingItems, status: nextStatus, updatedAt: new Date().toISOString() }
                    : pin,
                ),
              )
            }
          />
          <div className="card-actions">
            <button type="button" onClick={() => editPin(selectedPin)}>
              Edit
            </button>
            <button
              type="button"
              onClick={() => directionsHere({ label: selectedPin.title, lat: selectedPin.lat, lng: selectedPin.lng })}
            >
              Directions Here
            </button>
            <button type="button" onClick={() => setSelectedPinId(null)}>
              Close
            </button>
          </div>
        </div>
      ) : null}

      {selectedItem && !draft ? (
        <div className="result-card glass detail-wide" data-testid="item-detail">
          <SheetHandle snap={sheetSnap} onSnap={setSheetSnap} onClose={() => setSelectedItemId(null)} label="Item sheet" />
          <p className="eyebrow">{selectedItem.type.replace("_", " ")}</p>
          <h3>{selectedItem.title}</h3>
          <p>{selectedItem.statusReason || selectedItem.itemsToGetOrDo || selectedItem.address}</p>
          {selectedItem.requestedBy ? <p>Requested by {selectedItem.requestedBy}</p> : null}
          {selectedItem.addedByAgent ? (
            <p>
              {selectedItem.addedByAgent} · {formatWhen(selectedItem.updatedAt)}
            </p>
          ) : null}
          <ScopeBadge scope={selectedItem.scope} businessTag={selectedItem.businessTag} />
          {selectedItem.lat != null && selectedItem.lng != null ? (
            <GasCost costUsd={gasCostFor(selectedItem.lat, selectedItem.lng)} testId="item-gas-cost" />
          ) : null}
          {selectedItem.lat != null && selectedItem.lng != null
            ? tripFuelCard(
                { lat: selectedItem.lat, lng: selectedItem.lng, label: selectedItem.title },
                {
                  destinationId: selectedItem.id,
                  destinationName: selectedItem.title,
                  scope: selectedItem.scope,
                  businessTag: selectedItem.businessTag,
                },
              )
            : null}
          <ShoppingGrid
            items={selectedItem.shoppingItems ?? []}
            scopeFilter={scopeFilter}
            onScopeFilter={setScopeFilter}
            onChange={(shoppingItems, nextStatus) =>
              void persistItem(
                {
                  ...selectedItem,
                  shoppingItems,
                  status: nextStatus,
                  updatedAt: new Date().toISOString(),
                },
                "PATCH",
              )
            }
          />
          <div className="card-actions">
            <button
              type="button"
              onClick={() => {
                if (selectedItem.lat != null && selectedItem.lng != null) {
                  directionsHere({ label: selectedItem.title, lat: selectedItem.lat, lng: selectedItem.lng });
                }
              }}
            >
              Directions Here
            </button>
            <button type="button" onClick={() => void updateItemStatus(selectedItem, "done", selectedItem.statusReason)}>
              Mark Done
            </button>
            <button type="button" onClick={() => setSelectedItemId(null)}>
              Close
            </button>
          </div>
        </div>
      ) : null}

      {selectedCalendar && !draft ? (
        <div className="result-card glass detail-wide" data-testid="calendar-detail">
          <SheetHandle
            snap={sheetSnap}
            onSnap={setSheetSnap}
            onClose={() => setSelectedCalendarId(null)}
            label="Appointment sheet"
          />
          <p className="eyebrow">Appointment</p>
          <h3>{selectedCalendar.title}</h3>
          {selectedCalendar.lat != null && selectedCalendar.lng != null ? (
            <GasCost costUsd={gasCostFor(selectedCalendar.lat, selectedCalendar.lng)} testId="calendar-gas-cost" />
          ) : null}
          <p>{selectedCalendar.location || selectedCalendar.address}</p>
          <ScopeBadge scope={selectedCalendar.scope} businessTag={selectedCalendar.businessTag} />
          <ScopeFields
            scope={selectedCalendar.scope}
            businessTag={selectedCalendar.businessTag}
            onScope={(scope) =>
              setCalendarEvents((current) =>
                current.map((event) =>
                  event.id === selectedCalendar.id
                    ? { ...event, scope, businessTag: scope === "business" ? event.businessTag : "", updatedAt: new Date().toISOString() }
                    : event,
                ),
              )
            }
            onBusinessTag={(businessTag) =>
              setCalendarEvents((current) =>
                current.map((event) =>
                  event.id === selectedCalendar.id ? { ...event, businessTag, updatedAt: new Date().toISOString() } : event,
                ),
              )
            }
          />
          {selectedCalendar.lat != null && selectedCalendar.lng != null
            ? tripFuelCard(
                { lat: selectedCalendar.lat, lng: selectedCalendar.lng, label: selectedCalendar.title },
                {
                  destinationId: selectedCalendar.id,
                  destinationName: selectedCalendar.title,
                  scope: selectedCalendar.scope,
                  businessTag: selectedCalendar.businessTag,
                },
              )
            : null}
          <ShoppingGrid
            items={selectedCalendar.shoppingItems ?? []}
            scopeFilter={scopeFilter}
            onScopeFilter={setScopeFilter}
            onChange={(shoppingItems) =>
              setCalendarEvents((current) =>
                current.map((event) =>
                  event.id === selectedCalendar.id
                    ? { ...event, shoppingItems, updatedAt: new Date().toISOString() }
                    : event,
                ),
              )
            }
          />
          <div className="card-actions">
            <button type="button" onClick={() => setSelectedCalendarId(null)}>
              Close
            </button>
          </div>
        </div>
      ) : null}

      {selectedShop && !draft ? (
        <div className="result-card glass detail-wide" data-testid="shop-detail">
          <SheetHandle snap={sheetSnap} onSnap={setSheetSnap} onClose={() => setSelectedShopId(null)} label="Shop sheet" />
          <p className="eyebrow">Shop</p>
          <h3>{selectedShop.name}</h3>
          <p>{selectedShop.address}</p>
          <GasCost costUsd={gasCostFor(selectedShop.lat, selectedShop.lng)} testId="shop-gas-cost" />
          <ScopeBadge
            scope={findCheckedShop(checkedShops, selectedShop)?.scope}
            businessTag={findCheckedShop(checkedShops, selectedShop)?.businessTag}
          />
          <ScopeFields
            scope={findCheckedShop(checkedShops, selectedShop)?.scope ?? "personal"}
            businessTag={findCheckedShop(checkedShops, selectedShop)?.businessTag ?? ""}
            onScope={(scope) =>
              setCheckedShops((current) => {
                const existing = findCheckedShop(current, selectedShop);
                if (existing) {
                  return current.map((shop) =>
                    shopsMatch(shop, selectedShop)
                      ? { ...shop, id: selectedShop.id, scope, businessTag: scope === "business" ? shop.businessTag : "" }
                      : shop,
                  );
                }
                return [{ ...selectedShop, checked: false, notes: "", savedAt: new Date().toISOString(), scope }, ...current];
              })
            }
            onBusinessTag={(businessTag) =>
              setCheckedShops((current) =>
                current.map((shop) => (shopsMatch(shop, selectedShop) ? { ...shop, businessTag } : shop)),
              )
            }
          />
          {tripFuelCard(
            { lat: selectedShop.lat, lng: selectedShop.lng, label: selectedShop.name },
            {
              destinationId: selectedShop.id,
              destinationName: selectedShop.name,
              scope: findCheckedShop(checkedShops, selectedShop)?.scope,
              businessTag: findCheckedShop(checkedShops, selectedShop)?.businessTag,
            },
          )}
          <ShoppingGrid
            items={findCheckedShop(checkedShops, selectedShop)?.shoppingItems ?? []}
            scopeFilter={scopeFilter}
            onScopeFilter={setScopeFilter}
            onChange={(shoppingItems) =>
              setCheckedShops((current) => {
                const existing = findCheckedShop(current, selectedShop);
                if (existing) {
                  return current.map((shop) => (shopsMatch(shop, selectedShop) ? { ...shop, shoppingItems } : shop));
                }
                return [
                  {
                    ...selectedShop,
                    checked: false,
                    notes: "",
                    savedAt: new Date().toISOString(),
                    shoppingItems,
                    scope: "personal",
                  },
                  ...current,
                ];
              })
            }
          />
          <div className="card-actions">
            <button type="button" onClick={() => setSelectedShopId(null)}>
              Close
            </button>
          </div>
        </div>
      ) : null}

      {selectedDevice ? (
        <div className="result-card glass" data-testid="device-detail">
          <SheetHandle
            snap={sheetSnap}
            onSnap={setSheetSnap}
            onClose={() => setSelectedDeviceId(null)}
            label="Device sheet"
          />
          <p className="eyebrow">Tracked device</p>
          <h3>{selectedDevice.name}</h3>
          <p>Last seen {new Date(selectedDevice.lastSeen).toLocaleString()}</p>
          <p>
            {selectedDevice.battery != null ? `Battery ${Math.round(selectedDevice.battery)}%` : "Battery unknown"}
            {selectedDevice.speed != null ? ` · Speed ${selectedDevice.speed.toFixed(1)}` : ""}
          </p>
          <div className="card-actions">
            <button
              type="button"
              onClick={() =>
                directionsHere({ label: selectedDevice.name, lat: selectedDevice.lat, lng: selectedDevice.lng })
              }
            >
              Directions to here
            </button>
            <button
              type="button"
              onClick={() => {
                setRouteFrom({ label: selectedDevice.name, lat: selectedDevice.lat, lng: selectedDevice.lng });
                setSidebarTab("route");
                setSidebarOpen(true);
              }}
            >
              Directions from here
            </button>
            <button
              type="button"
              onClick={() => {
                setNearbyOrigin({
                  lat: selectedDevice.lat,
                  lng: selectedDevice.lng,
                  accuracy: selectedDevice.accuracy ?? 25,
                  heading: selectedDevice.heading,
                  speed: selectedDevice.speed,
                });
                setSidebarTab("nearby");
                setSidebarOpen(true);
              }}
            >
              Nearby pins
            </button>
            <button type="button" onClick={() => setSelectedDeviceId(null)}>
              Close
            </button>
          </div>
          {tripFuelCard(
            { lat: selectedDevice.lat, lng: selectedDevice.lng, label: selectedDevice.name },
            { destinationId: selectedDevice.deviceId, destinationName: selectedDevice.name },
          )}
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
                onChange={(event) => setDraft({ ...draft, category: event.target.value as PinCategory })}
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
            <ScopeFields
              scope={draft.scope}
              businessTag={draft.businessTag}
              onScope={(scope) => setDraft({ ...draft, scope })}
              onBusinessTag={(businessTag) => setDraft({ ...draft, businessTag })}
              testId="pin-scope"
            />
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
        {liveFix ? <span>Live ±{Math.round(liveFix.accuracy)} m</span> : null}
        {status ? <span className="hud-status">{status}</span> : null}
      </footer>

      {!mapReady && !mapError ? <div className="map-loading">Loading street tiles…</div> : null}
      {mapError ? <div className="map-loading error">{mapError}</div> : null}
      {fuelState.lowFuel ? (
        <div className="fuel-banner" data-testid="fuel-banner">
          Low fuel · {fuelState.tankPercent.toFixed(0)}% · about {fuelState.estimatedMilesLeft.toFixed(0)} mi left
        </div>
      ) : null}
      {dropPinMode ? <div className="mode-banner">Drop pin mode · click the map</div> : null}
      {measureMode ? <div className="mode-banner">Measure mode · click two or more points</div> : null}
      {mapClickMode === "route-from" || mapClickMode === "route-to" || mapClickMode === "circle" || mapClickMode === "agent" ? (
        <div className="mode-banner">Click the map to set the location</div>
      ) : null}
    </div>
  );
}

function enhanceStyle(map: MapLibreMap, basemap: BasemapId) {
  if (map.getLayer("building-3d")) return;
  if (map.getLayer("atlas-3d-buildings")) return;
  const style = map.getStyle();
  const sources = style?.sources ?? {};
  const sourceId = "openmaptiles" in sources ? "openmaptiles" : "protomaps" in sources ? "protomaps" : "atlas-buildings";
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

function syncMeasureGraphics(map: MapLibreMap, points: MeasurePoint[], markersRef: { current: Marker[] }) {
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
  if (source) source.setData(data);
  else if (map.isStyleLoaded()) {
    map.addSource("atlas-measure", { type: "geojson", data });
    map.addLayer({
      id: "atlas-measure-line",
      type: "line",
      source: "atlas-measure",
      paint: { "line-color": "#3ee0c5", "line-width": 3, "line-dasharray": [1.2, 1.1] },
    });
  }
}

function syncFuelRange(
  map: MapLibreMap,
  enabled: boolean,
  origin: { lat: number; lng: number } | null,
  miles: number,
) {
  const data = {
    type: "FeatureCollection" as const,
    features:
      enabled && origin
        ? [
            {
              type: "Feature" as const,
              properties: {},
              geometry: {
                type: "Polygon" as const,
                coordinates: [rangeRingCoordinates(origin.lat, origin.lng, miles)],
              },
            },
          ]
        : [],
  };
  const source = map.getSource("atlas-fuel-range") as GeoJSONSource | undefined;
  if (source) source.setData(data);
  else if (map.isStyleLoaded()) {
    map.addSource("atlas-fuel-range", { type: "geojson", data });
    map.addLayer({
      id: "atlas-fuel-range-fill",
      type: "fill",
      source: "atlas-fuel-range",
      paint: { "fill-color": "#f0b429", "fill-opacity": 0.12 },
    });
    map.addLayer({
      id: "atlas-fuel-range-line",
      type: "line",
      source: "atlas-fuel-range",
      paint: { "line-color": "#f0b429", "line-width": 2 },
    });
  }
}

function syncRouteGraphics(map: MapLibreMap, coordinates: [number, number][]) {
  const data = {
    type: "FeatureCollection" as const,
    features:
      coordinates.length >= 2
        ? [
            {
              type: "Feature" as const,
              properties: {},
              geometry: { type: "LineString" as const, coordinates },
            },
          ]
        : [],
  };
  const source = map.getSource("atlas-route") as GeoJSONSource | undefined;
  if (source) source.setData(data);
  else if (map.isStyleLoaded()) {
    map.addSource("atlas-route", { type: "geojson", data });
    map.addLayer({
      id: "atlas-route-line",
      type: "line",
      source: "atlas-route",
      paint: { "line-color": "#4ea1ff", "line-width": 5, "line-opacity": 0.9 },
    });
  }
}

function updateLiveRing(map: MapLibreMap, marker: Marker | null, fix: LiveFix | null) {
  if (!marker || !fix) return;
  const element = marker.getElement();
  const ring = element.querySelector(".live-accuracy") as HTMLElement | null;
  const heading = element.querySelector(".live-heading") as HTMLElement | null;
  if (ring) {
    const meters = Math.max(8, fix.accuracy);
    const center = map.project([fix.lng, fix.lat]);
    const edge = map.project([
      fix.lng + meters / (111320 * Math.cos((fix.lat * Math.PI) / 180)),
      fix.lat,
    ]);
    const size = Math.max(18, Math.abs(edge.x - center.x) * 2);
    ring.style.width = `${size}px`;
    ring.style.height = `${size}px`;
  }
  if (heading) {
    heading.style.opacity = fix.heading == null ? "0" : "1";
    heading.style.transform = `rotate(${fix.heading ?? 0}deg)`;
  }
}
