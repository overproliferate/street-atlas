import { normalizeBusinessTag, normalizeScope } from "./scope";
import { sanitizeShoppingItems } from "./shopping";
import { PIN_CATEGORIES, type Pin, type PinCategory } from "./types";

export const PINS_STORAGE_KEY = "street-atlas.pins.v1";
export const SEEDED_STORAGE_KEY = "street-atlas.seeded.v1";
export const MAX_PINS = 2000;
export const MAX_IMPORT_BYTES = 1_000_000;

export const DEMO_PINS: Pin[] = [
  {
    id: "demo-washington-monument",
    title: "Washington Monument",
    category: "Landmark",
    tags: ["museum", "national-mall", "demo"],
    lat: 38.8895,
    lng: -77.0353,
    address: "2 15th St NW, Washington, DC 20024",
    notes: "Generic public landmark demo pin for street-level fly-to.",
    status: "todo",
    shoppingItems: [],
    scope: "personal",
    businessTag: "",
    demo: true,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "demo-lincoln-memorial",
    title: "Lincoln Memorial",
    category: "Landmark",
    tags: ["memorial", "national-mall", "demo"],
    lat: 38.8893,
    lng: -77.0502,
    address: "2 Lincoln Memorial Cir NW, Washington, DC 20037",
    notes: "Generic public landmark demo pin on the National Mall.",
    status: "todo",
    shoppingItems: [],
    scope: "personal",
    businessTag: "",
    demo: true,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "demo-example-grocery",
    title: "Example Grocery",
    category: "Personal",
    tags: ["groceries", "demo"],
    lat: 38.8897,
    lng: -77.0091,
    address: "100 Example Ave, Washington, DC 20001",
    notes: "Synthetic grocery demo pin. Not a real store or shopping trip.",
    status: "todo",
    shoppingItems: [],
    scope: "personal",
    businessTag: "",
    demo: true,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

export function isPinCategory(value: string): value is PinCategory {
  return (PIN_CATEGORIES as readonly string[]).includes(value);
}

export function createPinId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `pin-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function loadPins(): Pin[] {
  if (typeof window === "undefined") return [];
  try {
    const seeded = window.localStorage.getItem(SEEDED_STORAGE_KEY);
    const raw = window.localStorage.getItem(PINS_STORAGE_KEY);
    if (!raw) {
      if (!seeded) {
        window.localStorage.setItem(PINS_STORAGE_KEY, JSON.stringify(DEMO_PINS));
        window.localStorage.setItem(SEEDED_STORAGE_KEY, "1");
        return DEMO_PINS;
      }
      return [];
    }
    return sanitizePins(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
}

export function savePins(pins: Pin[]): void {
  window.localStorage.setItem(PINS_STORAGE_KEY, JSON.stringify(pins.slice(0, MAX_PINS)));
  window.localStorage.setItem(SEEDED_STORAGE_KEY, "1");
}

export function sanitizePins(value: unknown): Pin[] {
  if (!Array.isArray(value)) return [];
  const pins: Pin[] = [];
  for (const item of value) {
    const pin = sanitizePin(item);
    if (pin) pins.push(pin);
    if (pins.length >= MAX_PINS) break;
  }
  return pins;
}

export function sanitizePin(value: unknown): Pin | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const lat = Number(row.lat ?? row.latitude);
  const lng = Number(row.lng ?? row.lon ?? row.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;

  const categoryRaw = String(row.category ?? "Other");
  const category = isPinCategory(categoryRaw) ? categoryRaw : "Other";
  const tags = Array.isArray(row.tags)
    ? row.tags.map((tag) => String(tag).trim()).filter(Boolean).slice(0, 12)
    : String(row.tags ?? "")
        .split(/[;,]/)
        .map((tag) => tag.trim())
        .filter(Boolean)
        .slice(0, 12);

  const now = new Date().toISOString();
  return {
    id: String(row.id ?? createPinId()),
    title: String(row.title ?? row.name ?? "Untitled pin").slice(0, 120) || "Untitled pin",
    category,
    tags,
    lat,
    lng,
    address: String(row.address ?? "").slice(0, 240),
    notes: String(row.notes ?? "").slice(0, 2000),
    status:
      row.status === "passed" || row.status === "failed" || row.status === "done" || row.status === "unchecked"
        ? row.status
        : "todo",
    shoppingItems: sanitizeShoppingItems(row.shoppingItems),
    scope: normalizeScope(row.scope),
    businessTag: normalizeBusinessTag(row.businessTag),
    demo: Boolean(row.demo),
    createdAt: String(row.createdAt ?? now),
    updatedAt: String(row.updatedAt ?? now),
  };
}

export function pinsToCsv(pins: Pin[]): string {
  const header = ["title", "category", "tags", "latitude", "longitude", "address", "notes", "scope", "businessTag"];
  const lines = [header.join(",")];
  for (const pin of pins) {
    lines.push(
      [
        pin.title,
        pin.category,
        pin.tags.join(";"),
        String(pin.lat),
        String(pin.lng),
        pin.address,
        pin.notes,
        pin.scope ?? "personal",
        pin.businessTag ?? "",
      ]
        .map(csvEscape)
        .join(","),
    );
  }
  return lines.join("\n");
}

export function parsePinsCsv(text: string): Pin[] {
  const rows = parseCsv(text);
  if (rows.length === 0) return [];
  const header = rows[0].map((cell) => cell.trim().toLowerCase());
  const hasHeader = header.some((cell) =>
    ["title", "name", "lat", "latitude", "lng", "longitude", "lon"].includes(cell),
  );
  const body = hasHeader ? rows.slice(1) : rows;
  const index = (names: string[], fallback: number) => {
    const found = names.findIndex((name) => header.includes(name));
    if (!hasHeader) return fallback;
    if (found === -1) return -1;
    return header.indexOf(names[found]);
  };

  const titleIdx = index(["title", "name"], 0);
  const categoryIdx = index(["category"], 1);
  const tagsIdx = index(["tags"], 2);
  const latIdx = index(["latitude", "lat"], 3);
  const lngIdx = index(["longitude", "lng", "lon"], 4);
  const addressIdx = index(["address"], 5);
  const notesIdx = index(["notes", "note"], 6);
  const scopeIdx = index(["scope"], 7);
  const businessTagIdx = index(["businesstag", "business_tag", "business"], 8);

  const pins: Pin[] = [];
  for (const row of body) {
    const pin = sanitizePin({
      title: cell(row, titleIdx),
      category: cell(row, categoryIdx) || "Other",
      tags: cell(row, tagsIdx),
      lat: cell(row, latIdx),
      lng: cell(row, lngIdx),
      address: cell(row, addressIdx),
      notes: cell(row, notesIdx),
      scope: cell(row, scopeIdx),
      businessTag: cell(row, businessTagIdx),
    });
    if (pin) pins.push(pin);
  }
  return pins;
}

function cell(row: string[], index: number): string {
  if (index < 0) return "";
  return row[index] ?? "";
}

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cellValue = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (char === '"' && next === '"') {
        cellValue += '"';
        i += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        cellValue += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(cellValue);
      cellValue = "";
    } else if (char === "\n") {
      row.push(cellValue);
      rows.push(row);
      row = [];
      cellValue = "";
    } else if (char !== "\r") {
      cellValue += char;
    }
  }
  if (cellValue.length > 0 || row.length > 0) {
    row.push(cellValue);
    rows.push(row);
  }
  return rows.filter((entry) => entry.some((value) => value.trim() !== ""));
}

export function downloadText(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
