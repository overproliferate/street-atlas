import { createShoppingItem, type ShoppingItem } from "./shopping";
import type { Pin } from "./types";

export const HEB_PIN_ID = "seed-heb-corpus";
export const HEB_SEEDED_KEY = "street-atlas.heb-yogurt.v1";

export function isGreekYogurt(name: string): boolean {
  return /greek\s+yogurt/i.test(name);
}

export function markGreekYogurtGotten(items: ShoppingItem[] | undefined): ShoppingItem[] {
  return (items ?? []).map((item) =>
    isGreekYogurt(item.name)
      ? { ...item, status: "got", markedAt: item.markedAt ?? "2026-12-20T08:31:00.000Z" }
      : item,
  );
}

export function hebSeedPin(): Pin {
  const yogurt = createShoppingItem({
    name: "Non-fat Greek yogurt",
    quantity: "1",
    notes: "Bought at H-E-B with EBT",
    scope: "personal",
  });
  return {
    id: HEB_PIN_ID,
    title: "H-E-B",
    category: "Personal",
    tags: ["heb", "groceries", "corpus-christi"],
    lat: 27.70613,
    lng: -97.37234,
    address: "5425 S.P.I.D. at Staples, Corpus Christi, TX 78411",
    notes: "H-E-B shopping stop. Non-fat Greek yogurt already bought with EBT.",
    status: "todo",
    shoppingItems: yogurt ? [{ ...yogurt, status: "got", markedAt: "2026-12-20T08:31:00.000Z" }] : [],
    scope: "personal",
    businessTag: "",
    createdAt: "2026-12-20T08:31:00.000Z",
    updatedAt: "2026-12-20T08:31:00.000Z",
  };
}

export function applyHebYogurtSeed(pins: Pin[], addMissingHeb = true, markGotten = true): Pin[] {
  const next = pins.map((pin) => {
    const shoppingItems = markGotten ? markGreekYogurtGotten(pin.shoppingItems) : [...(pin.shoppingItems ?? [])];
    const heb = /h-?e-?b/i.test(`${pin.title} ${pin.address} ${pin.tags.join(" ")}`);
    const hasYogurt = shoppingItems.some((item) => isGreekYogurt(item.name));
    const seededItems =
      markGotten && heb && !hasYogurt
        ? [...shoppingItems, ...markGreekYogurtGotten(hebSeedPin().shoppingItems)]
        : shoppingItems;
    return { ...pin, shoppingItems: seededItems };
  });
  if (!addMissingHeb) return next;
  if (next.some((pin) => pin.id === HEB_PIN_ID || /h-?e-?b/i.test(pin.title))) return next;
  return [...next, hebSeedPin()];
}
