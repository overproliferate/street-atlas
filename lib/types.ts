export const PIN_CATEGORIES = [
  "Business",
  "Prospect",
  "Personal",
  "Landmark",
  "Other",
] as const;

export type PinCategory = (typeof PIN_CATEGORIES)[number];

export type BasemapId = "street" | "satellite" | "dark" | "topo";

export type Pin = {
  id: string;
  title: string;
  category: PinCategory;
  tags: string[];
  lat: number;
  lng: number;
  address: string;
  notes: string;
  status?: "todo" | "passed" | "failed" | "done" | "unchecked";
  shoppingItems?: import("./shopping").ShoppingItem[];
  scope?: import("./scope").Scope;
  businessTag?: string;
  demo?: boolean;
  createdAt: string;
  updatedAt: string;
};

export type SearchHit = {
  id: string;
  name: string;
  label: string;
  lat: number;
  lng: number;
  source: "nominatim" | "photon" | "coordinates";
};

export type MeasurePoint = {
  lng: number;
  lat: number;
};

export const CATEGORY_COLORS: Record<PinCategory, string> = {
  Business: "#4ea1ff",
  Prospect: "#f0b429",
  Personal: "#c084fc",
  Landmark: "#3ee0c5",
  Other: "#94a3b8",
};

/** Generic public-landmark demo center: Washington Monument, Washington, DC. */
export const DEFAULT_CENTER = {
  lat: 38.8895,
  lng: -77.0353,
} as const;
