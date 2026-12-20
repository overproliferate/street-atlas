import { normalizeBusinessTag, normalizeScope } from "./scope";
import { sanitizeShoppingItems } from "./shopping";

export const SHOP_PRESETS = [
  { id: "groceries", label: "Groceries", query: "supermarket", overpass: '["shop"~"supermarket|convenience|greengrocer"]' },
  { id: "electronics", label: "Electronics", query: "electronics", overpass: '["shop"~"electronics|computer|mobile_phone"]' },
  { id: "clothing", label: "Clothing", query: "clothing", overpass: '["shop"~"clothes|shoes|boutique"]' },
  { id: "hardware", label: "Hardware", query: "hardware", overpass: '["shop"~"hardware|doityourself|trade"]' },
  { id: "pharmacy", label: "Pharmacy", query: "pharmacy", overpass: '["amenity"="pharmacy"]' },
  { id: "gym", label: "Gym/Fitness", query: "gym", overpass: '["leisure"~"fitness_centre|sports_centre"]' },
  { id: "coffee", label: "Coffee/Food", query: "cafe", overpass: '["amenity"~"cafe|restaurant|fast_food"]' },
  { id: "auto", label: "Auto", query: "auto", overpass: '["shop"~"car|car_parts"]' },
  { id: "discount", label: "Discount/Thrift", query: "thrift", overpass: '["shop"~"variety_store|second_hand|charity"]' },
] as const;

export type ShopPresetId = (typeof SHOP_PRESETS)[number]["id"];

export type ShopResult = {
  id: string;
  name: string;
  category: string;
  address: string;
  lat: number;
  lng: number;
  openingHours: string;
  tags: string[];
  distanceMeters: number;
  source: "overpass" | "nominatim" | "photon";
};

export type CheckedShop = ShopResult & {
  checked: boolean;
  notes: string;
  savedAt: string;
  shoppingItems?: import("./shopping").ShoppingItem[];
  scope?: import("./scope").Scope;
  businessTag?: string;
};

export const CHECKED_SHOPS_KEY = "street-atlas.shops.v1";

export function loadCheckedShops(): CheckedShop[] {
  try {
    const raw = window.localStorage.getItem(CHECKED_SHOPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((row) => row && typeof row === "object")
      .map((row) => {
        const shop = row as CheckedShop;
        return {
          ...shop,
          shoppingItems: sanitizeShoppingItems(shop.shoppingItems),
          scope: normalizeScope(shop.scope),
          businessTag: normalizeBusinessTag(shop.businessTag),
        };
      });
  } catch {
    return [];
  }
}

export function saveCheckedShops(shops: CheckedShop[]): void {
  window.localStorage.setItem(CHECKED_SHOPS_KEY, JSON.stringify(shops.slice(0, 500)));
}

export function shopsMatch(
  left: Pick<ShopResult, "id" | "name" | "lat" | "lng">,
  right: Pick<ShopResult, "id" | "name" | "lat" | "lng">,
): boolean {
  if (left.id && right.id && left.id === right.id) return true;
  return (
    left.name.trim().toLowerCase() === right.name.trim().toLowerCase() &&
    Math.abs(left.lat - right.lat) < 0.0008 &&
    Math.abs(left.lng - right.lng) < 0.0008
  );
}

export function findCheckedShop<T extends Pick<ShopResult, "id" | "name" | "lat" | "lng">>(
  checked: T[],
  shop: Pick<ShopResult, "id" | "name" | "lat" | "lng">,
): T | undefined {
  return checked.find((row) => shopsMatch(row, shop));
}

export function shopMatchesNotes(shop: ShopResult, notes: string): boolean {
  const needle = notes.trim().toLowerCase();
  if (!needle) return true;
  const haystack = [shop.name, shop.category, shop.address, shop.openingHours, shop.tags.join(" ")]
    .join(" ")
    .toLowerCase();
  return needle.split(/\s+/).every((part) => haystack.includes(part));
}
