import { normalizeBusinessTag, normalizeScope, type Scope } from "./scope";
import { sanitizeShoppingItems, type ShoppingItem } from "./shopping";

export type CalendarEvent = {
  id: string;
  title: string;
  start: string;
  end: string;
  location: string;
  address: string;
  lat: number | null;
  lng: number | null;
  notes: string;
  completed: boolean;
  shoppingItems: ShoppingItem[];
  scope: Scope;
  businessTag: string;
  createdAt: string;
  updatedAt: string;
};

export const CALENDAR_STORAGE_KEY = "street-atlas.calendar.v1";
export const MAX_CALENDAR_EVENTS = 300;

export function loadCalendarEvents(): CalendarEvent[] {
  try {
    const raw = window.localStorage.getItem(CALENDAR_STORAGE_KEY);
    if (!raw) return [];
    return sanitizeCalendarEvents(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
}

export function saveCalendarEvents(events: CalendarEvent[]): void {
  window.localStorage.setItem(CALENDAR_STORAGE_KEY, JSON.stringify(events.slice(0, MAX_CALENDAR_EVENTS)));
}

export function sanitizeCalendarEvents(value: unknown): CalendarEvent[] {
  if (!Array.isArray(value)) return [];
  return value.map(sanitizeCalendarEvent).filter((event): event is CalendarEvent => event !== null);
}

export function sanitizeCalendarEvent(value: unknown): CalendarEvent | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const title = String(row.title ?? row.summary ?? "").trim().slice(0, 160);
  if (!title) return null;
  const lat = row.lat == null || row.lat === "" ? null : Number(row.lat);
  const lng = row.lng == null || row.lng === "" ? null : Number(row.lng);
  const now = new Date().toISOString();
  return {
    id: String(row.id ?? crypto.randomUUID()),
    title,
    start: String(row.start ?? row.dtstart ?? "").slice(0, 40),
    end: String(row.end ?? row.dtend ?? "").slice(0, 40),
    location: String(row.location ?? "").slice(0, 240),
    address: String(row.address ?? row.location ?? "").slice(0, 240),
    lat: lat != null && Number.isFinite(lat) && Math.abs(lat) <= 90 ? lat : null,
    lng: lng != null && Number.isFinite(lng) && Math.abs(lng) <= 180 ? lng : null,
    notes: String(row.notes ?? row.description ?? "").slice(0, 2000),
    completed: Boolean(row.completed),
    shoppingItems: sanitizeShoppingItems(row.shoppingItems),
    scope: normalizeScope(row.scope),
    businessTag: normalizeBusinessTag(row.businessTag),
    createdAt: String(row.createdAt ?? now),
    updatedAt: String(row.updatedAt ?? now),
  };
}

export function parseIcs(text: string): Array<Partial<CalendarEvent> & { title: string; location: string }> {
  const unfolded = text.replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "");
  const blocks = unfolded.split("BEGIN:VEVENT").slice(1);
  const events: Array<Partial<CalendarEvent> & { title: string; location: string }> = [];
  for (const block of blocks) {
    const body = block.split("END:VEVENT")[0] ?? "";
    const fields = new Map<string, string>();
    for (const line of body.split(/\r?\n/)) {
      const index = line.indexOf(":");
      if (index === -1) continue;
      const key = line.slice(0, index).split(";")[0]?.toUpperCase() ?? "";
      fields.set(key, decodeIcs(line.slice(index + 1)));
    }
    const title = fields.get("SUMMARY")?.trim() ?? "";
    if (!title) continue;
    const categories = (fields.get("CATEGORIES") ?? "").toLowerCase();
    const scopeField = (fields.get("X-STREET-ATLAS-SCOPE") ?? "").toLowerCase();
    const scope =
      scopeField === "business" || categories.includes("business")
        ? "business"
        : scopeField === "personal" || categories.includes("personal")
          ? "personal"
          : undefined;
    events.push({
      title: title.slice(0, 160),
      start: formatIcsDate(fields.get("DTSTART") ?? ""),
      end: formatIcsDate(fields.get("DTEND") ?? ""),
      location: (fields.get("LOCATION") ?? "").slice(0, 240),
      notes: (fields.get("DESCRIPTION") ?? "").slice(0, 2000),
      scope,
      businessTag: (fields.get("X-STREET-ATLAS-BUSINESS-TAG") ?? "").slice(0, 80),
    });
    if (events.length >= 100) break;
  }
  return events;
}

function decodeIcs(value: string): string {
  return value.replace(/\\n/g, "\n").replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\\\/g, "\\");
}

function formatIcsDate(value: string): string {
  const compact = value.trim();
  const match = compact.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?)?/);
  if (!match) return compact.slice(0, 40);
  const [, year, month, day, hour, minute] = match;
  if (!hour) return `${year}-${month}-${day}`;
  return `${year}-${month}-${day}T${hour}:${minute ?? "00"}`;
}
