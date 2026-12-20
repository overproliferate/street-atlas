export const EBT_STORAGE_KEY = "street-atlas.ebt.v1";

export type BulkMeat = "beef" | "chicken";

export type EbtState = {
  balance: number | null;
  lastBulkBuy: BulkMeat | null;
  mealPrep: string;
  estimatedCost: number | null;
};

export const DEFAULT_EBT_STATE: EbtState = {
  balance: null,
  lastBulkBuy: null,
  mealPrep: "pot roast",
  estimatedCost: null,
};

export function loadEbtState(): EbtState {
  if (typeof window === "undefined") return DEFAULT_EBT_STATE;
  try {
    const raw = window.localStorage.getItem(EBT_STORAGE_KEY);
    if (!raw) return DEFAULT_EBT_STATE;
    const parsed = JSON.parse(raw) as Partial<EbtState>;
    const balance = parsed.balance == null ? null : Number(parsed.balance);
    const estimatedCost = parsed.estimatedCost == null ? null : Number(parsed.estimatedCost);
    return {
      balance: balance != null && Number.isFinite(balance) && balance >= 0 ? balance : null,
      lastBulkBuy: parsed.lastBulkBuy === "beef" || parsed.lastBulkBuy === "chicken" ? parsed.lastBulkBuy : null,
      mealPrep: String(parsed.mealPrep ?? DEFAULT_EBT_STATE.mealPrep).slice(0, 80) || DEFAULT_EBT_STATE.mealPrep,
      estimatedCost: estimatedCost != null && Number.isFinite(estimatedCost) && estimatedCost >= 0 ? estimatedCost : null,
    };
  } catch {
    return DEFAULT_EBT_STATE;
  }
}

export function saveEbtState(state: EbtState): void {
  window.localStorage.setItem(EBT_STORAGE_KEY, JSON.stringify(state));
}

export function isSamsClub(name: string, brand = ""): boolean {
  return /sam'?s\s*club/i.test(`${name} ${brand}`);
}

export function isFuelStop(name: string, category = ""): boolean {
  return /\b(gas|fuel|gasoline|petrol)\b/i.test(`${name} ${category}`);
}

export function bulkMeatKind(text: string): BulkMeat | null {
  const value = text.toLowerCase();
  if (/\b(beef|roast|steak|brisket|pot roast)\b/.test(value)) return "beef";
  if (/\b(chicken|poultry)\b/.test(value)) return "chicken";
  return null;
}

export function suggestedBulkMeat(state: EbtState): BulkMeat {
  if (state.lastBulkBuy === "beef") return "chicken";
  if (state.lastBulkBuy === "chicken") return "beef";
  if (/chicken/i.test(state.mealPrep)) return "chicken";
  return "beef";
}

export function paceBulkBuy(input: {
  shopName: string;
  notes?: string;
  balance: number | null;
  estimatedCost?: number | null;
  lastBulkBuy: BulkMeat | null;
  mealPrep: string;
}): { suggested: boolean; meat: BulkMeat | null; message: string } {
  if (!isSamsClub(input.shopName) || isFuelStop(input.shopName, input.notes ?? "")) {
    return { suggested: false, meat: null, message: "" };
  }
  const meat =
    input.lastBulkBuy != null
      ? suggestedBulkMeat({
          balance: input.balance,
          lastBulkBuy: input.lastBulkBuy,
          mealPrep: input.mealPrep,
          estimatedCost: input.estimatedCost ?? null,
        })
      : (bulkMeatKind(`${input.notes ?? ""} ${input.mealPrep}`) ??
        suggestedBulkMeat({
          balance: input.balance,
          lastBulkBuy: input.lastBulkBuy,
          mealPrep: input.mealPrep,
          estimatedCost: input.estimatedCost ?? null,
        }));
  const other = meat === "beef" ? "chicken" : "beef";
  const split = `Split bulk buys across months: bulk ${meat} this month, bulk ${other} next month.`;
  if (input.balance == null) {
    return {
      suggested: true,
      meat,
      message: `Suggested Sam's Club stop for ${input.mealPrep || meat}. Enter the EBT balance before a bulk buy. ${split}`,
    };
  }
  if (input.estimatedCost != null && input.estimatedCost > input.balance) {
    return {
      suggested: false,
      meat,
      message: `This bulk buy would exceed the $${input.balance.toFixed(2)} EBT balance. ${split}`,
    };
  }
  if (input.estimatedCost != null && input.estimatedCost > input.balance * 0.35) {
    return {
      suggested: true,
      meat,
      message: `Bulk ${meat} is a meal-prep match, but $${input.estimatedCost.toFixed(2)} is a large share of the $${input.balance.toFixed(2)} EBT balance. ${split}`,
    };
  }
  return {
    suggested: true,
    meat,
    message: `Suggested Sam's Club stop for ${input.mealPrep || meat}. EBT balance $${input.balance.toFixed(2)}. ${split}`,
  };
}
