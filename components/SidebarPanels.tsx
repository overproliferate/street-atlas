"use client";

import PlaceField, { type PlaceValue } from "@/components/PlaceField";
import StatusBadge from "@/components/StatusBadge";
import { formatDuration, formatMiles, formatWhen } from "@/lib/format";
import type { CalendarEvent } from "@/lib/calendar";
import { ITEM_SCHEMA, type AtlasItem, type ItemStatus } from "@/lib/items";
import { findCheckedShop, SHOP_PRESETS, type CheckedShop, type ShopPresetId, type ShopResult } from "@/lib/shops";
import { PIN_CATEGORIES, type Pin, type PinCategory } from "@/lib/types";
import { CATEGORY_COLORS } from "@/lib/types";
import type { TrackedDevice } from "@/lib/devices";
import type { AllowlistDevice } from "@/lib/allowlist";
import { ScopeBadge, ScopeFields } from "@/components/ScopeToggle";
import GasCost from "@/components/GasCost";
import { paceBulkBuy } from "@/lib/ebt";
import type { Scope } from "@/lib/scope";

export type SidebarTab = "pins" | "route" | "calendar" | "shops" | "circle" | "agent" | "nearby" | "devices" | "fuel";
export type SidebarCategory = "navigate" | "plan" | "live" | "settings";

export const SIDEBAR_CATEGORIES: Array<{
  id: SidebarCategory;
  label: string;
  sections: Array<[SidebarTab, string]>;
}> = [
  {
    id: "navigate",
    label: "Navigate",
    sections: [
      ["route", "Route"],
      ["pins", "Pins"],
      ["nearby", "Nearby"],
    ],
  },
  {
    id: "plan",
    label: "Plan",
    sections: [
      ["calendar", "Calendar"],
      ["shops", "Shopping"],
      ["circle", "Circle"],
    ],
  },
  {
    id: "live",
    label: "Fuel & Live",
    sections: [
      ["fuel", "Fuel"],
      ["devices", "Devices"],
    ],
  },
  {
    id: "settings",
    label: "Settings",
    sections: [["agent", "Agent"]],
  },
];

export function categoryForTab(tab: SidebarTab): SidebarCategory {
  return SIDEBAR_CATEGORIES.find((category) => category.sections.some(([id]) => id === tab))?.id ?? "navigate";
}

export type RouteStep = {
  instruction: string;
  name: string;
  distance: number;
  duration: number;
  lat?: number | null;
  lng?: number | null;
};

export type RouteResult = {
  mode: "driving" | "walking";
  distanceMeters: number;
  durationSeconds: number;
  steps: RouteStep[];
};

const STATUS_FILTERS: Array<ItemStatus | "all"> = ["all", "passed", "failed", "todo", "done"];

export function SidebarTabs({
  tab,
  onTab,
}: {
  tab: SidebarTab;
  onTab: (tab: SidebarTab) => void;
}) {
  const category = SIDEBAR_CATEGORIES.find((entry) => entry.id === categoryForTab(tab)) ?? SIDEBAR_CATEGORIES[0];
  return (
    <div className="section-switch" data-testid="sidebar-tabs">
      {category.sections.map(([id, label]) => (
        <button
          key={id}
          type="button"
          className={tab === id ? "active" : ""}
          data-testid={`tab-${id}`}
          onClick={() => onTab(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function CategoryDock({
  category,
  open,
  onCategory,
}: {
  category: SidebarCategory;
  open: boolean;
  onCategory: (category: SidebarCategory) => void;
}) {
  return (
    <nav className="category-dock glass" data-testid="category-dock" aria-label="Street Atlas sections">
      {SIDEBAR_CATEGORIES.filter((entry) => entry.id !== "settings").map((entry) => (
        <button
          key={entry.id}
          type="button"
          className={open && category === entry.id ? "active" : ""}
          data-testid={`category-${entry.id}`}
          onClick={() => onCategory(entry.id)}
        >
          {entry.label}
        </button>
      ))}
    </nav>
  );
}

export function StatusFilters({
  statusFilter,
  agentFilter,
  agents,
  onStatus,
  onAgent,
}: {
  statusFilter: ItemStatus | "all";
  agentFilter: string;
  agents: string[];
  onStatus: (value: ItemStatus | "all") => void;
  onAgent: (value: string) => void;
}) {
  return (
    <div className="filter-block">
      <div className="chip-row">
        {STATUS_FILTERS.map((status) => (
          <button
            key={status}
            type="button"
            className={statusFilter === status ? "chip active" : "chip"}
            onClick={() => onStatus(status)}
          >
            {status === "all" ? "All" : status === "todo" ? "To-Do" : status[0].toUpperCase() + status.slice(1)}
          </button>
        ))}
      </div>
      <div className="chip-row">
        <button
          type="button"
          className={agentFilter === "all" ? "chip active" : "chip"}
          onClick={() => onAgent("all")}
        >
          All agents
        </button>
        {agents.map((agent) => (
          <button
            key={agent}
            type="button"
            className={agentFilter === agent ? "chip active" : "chip"}
            onClick={() => onAgent(agent)}
          >
            {agent}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ItemCard({
  item,
  selected,
  onFly,
  onDirections,
  onDone,
  onStatus,
  gasCostUsd,
}: {
  item: AtlasItem;
  selected: boolean;
  onFly: () => void;
  onDirections: () => void;
  onDone: () => void;
  onStatus: (status: ItemStatus, reason: string) => void;
  gasCostUsd?: number | null;
}) {
  return (
    <article className={selected ? "pin-card selected" : "pin-card"}>
      <button type="button" className="pin-main item-main" onClick={onFly}>
        <div>
          <strong>{item.title}</strong>
          <span>
            {item.type.replace("_", " ")}
            {item.address ? ` · ${item.address}` : ""}
          </span>
          <StatusBadge status={item.status} />
          <ScopeBadge scope={item.scope} businessTag={item.businessTag} />
          {gasCostUsd !== undefined ? <GasCost costUsd={gasCostUsd} /> : null}
          {item.statusReason ? <span>{item.statusReason}</span> : null}
          {item.addedByAgent ? (
            <span>
              {item.addedByAgent} · {formatWhen(item.updatedAt)}
            </span>
          ) : null}
          {item.requestedBy ? <span>Requested by {item.requestedBy}</span> : null}
          {item.itemsToGetOrDo ? <span>{item.itemsToGetOrDo}</span> : null}
          {item.dueDate ? <span>Due {item.dueDate}</span> : null}
        </div>
      </button>
      <div className="pin-actions">
        <button type="button" onClick={onDirections}>
          Directions Here
        </button>
        {item.status !== "done" ? (
          <button type="button" onClick={onDone}>
            Mark Done
          </button>
        ) : null}
        <button type="button" onClick={() => onStatus("passed", item.statusReason || "Requirements passed")}>
          Passed
        </button>
        <button type="button" onClick={() => onStatus("failed", item.statusReason || "Requirements failed")}>
          Failed
        </button>
      </div>
    </article>
  );
}

export function RoutePanel({
  from,
  to,
  mode,
  picks,
  result,
  error,
  loading,
  stepsOpen,
  onFrom,
  onTo,
  onMode,
  onPickFrom,
  onPickTo,
  onUseFrom,
  onUseTo,
  onSwap,
  onRoute,
  onClear,
  onToggleSteps,
  voiceEnabled,
  currentInstruction,
  onToggleVoice,
  onRepeatInstruction,
  fuel,
  tripTotal,
}: {
  from: PlaceValue | null;
  to: PlaceValue | null;
  mode: "driving" | "walking";
  picks: PlaceValue[];
  result: RouteResult | null;
  error: string;
  loading: boolean;
  stepsOpen: boolean;
  onFrom: (value: PlaceValue | null) => void;
  onTo: (value: PlaceValue | null) => void;
  onMode: (mode: "driving" | "walking") => void;
  onPickFrom: () => void;
  onPickTo: () => void;
  onUseFrom: () => void;
  onUseTo: () => void;
  onSwap: () => void;
  onRoute: () => void;
  onClear: () => void;
  onToggleSteps: () => void;
  voiceEnabled: boolean;
  currentInstruction: string;
  onToggleVoice: () => void;
  onRepeatInstruction: () => void;
  fuel?: React.ReactNode;
  tripTotal?: React.ReactNode;
}) {
  return (
    <div className="panel-stack" data-testid="route-panel">
      <div className="chip-row">
        <button
          type="button"
          className={mode === "driving" ? "chip active" : "chip"}
          data-testid="route-driving"
          onClick={() => onMode("driving")}
        >
          Driving
        </button>
        <button
          type="button"
          className={mode === "walking" ? "chip active" : "chip"}
          data-testid="route-walking"
          onClick={() => onMode("walking")}
        >
          Walking
        </button>
      </div>
      <div className="pin-actions">
        <button
          type="button"
          className={voiceEnabled ? "chip active" : "chip"}
          data-testid="voice-toggle"
          onClick={onToggleVoice}
        >
          {voiceEnabled ? "Voice On" : "Voice Off"}
        </button>
        <button type="button" data-testid="voice-repeat" onClick={onRepeatInstruction}>
          Repeat instruction
        </button>
      </div>
      {currentInstruction ? (
        <p className="empty-copy" data-testid="voice-instruction">
          {currentInstruction}
        </p>
      ) : null}
      <PlaceField
        label="From"
        value={from}
        onChange={(value) => onFrom(value)}
        onPickMap={onPickFrom}
        onUseLocation={onUseFrom}
        picks={picks}
      />
      <p className="empty-copy">From defaults to your current location or the map center until you change it.</p>
      <PlaceField
        label="To"
        value={to}
        onChange={(value) => onTo(value)}
        onPickMap={onPickTo}
        onUseLocation={onUseTo}
        picks={picks}
      />
      <div className="pin-actions">
        <button type="button" data-testid="get-route" onClick={onRoute} disabled={loading}>
          {loading ? "Routing" : "Get Route"}
        </button>
        <button type="button" onClick={onSwap}>
          Swap
        </button>
        <button type="button" data-testid="clear-route" onClick={onClear}>
          Clear Route
        </button>
      </div>
      {error ? <p className="search-error">{error}</p> : null}
      {fuel}
      {tripTotal}
      {result ? (
        <div className="route-summary" data-testid="route-summary">
          <strong>
            {formatMiles(result.distanceMeters)} · {formatDuration(result.durationSeconds)}
          </strong>
          <span>
            {result.mode === "walking" ? "Walking" : "Driving"} · {formatMiles(result.distanceMeters)} /{" "}
            {(result.distanceMeters / 1000).toFixed(2)} km
          </span>
          <button type="button" className="route-steps-toggle" onClick={onToggleSteps}>
            {stepsOpen ? "Hide steps" : "Show steps"}
          </button>
          {stepsOpen ? (
            <ol className="step-list">
              {result.steps.map((step, index) => (
                <li key={`${step.instruction}-${index}`}>
                  {step.instruction}
                  <span>
                    {formatMiles(step.distance)} · {formatDuration(step.duration)}
                  </span>
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function CalendarPanel({
  events,
  draft,
  onDraft,
  onSave,
  onFly,
  onDirections,
  onComplete,
  onDelete,
  onScope,
  onImportIcs,
  onExport,
  onImportJson,
  gasCostFor,
}: {
  events: CalendarEvent[];
  gasCostFor?: (lat: number, lng: number) => number | null;
  draft: { title: string; start: string; location: string; notes: string; scope: Scope; businessTag: string };
  onDraft: (draft: { title: string; start: string; location: string; notes: string; scope: Scope; businessTag: string }) => void;
  onScope: (id: string, scope: Scope, businessTag: string) => void;
  onSave: () => void;
  onFly: (event: CalendarEvent) => void;
  onDirections: (event: CalendarEvent) => void;
  onComplete: (id: string) => void;
  onDelete: (id: string) => void;
  onImportIcs: (file: File) => void;
  onExport: () => void;
  onImportJson: (file: File) => void;
}) {
  return (
    <div className="panel-stack" data-testid="calendar-panel">
      <p className="empty-copy">Calendar events stay in this browser only.</p>
      <label>
        Title
        <input
          data-testid="calendar-title"
          value={draft.title}
          onChange={(event) => onDraft({ ...draft, title: event.target.value })}
        />
      </label>
      <label>
        When
        <input
          type="datetime-local"
          value={draft.start}
          onChange={(event) => onDraft({ ...draft, start: event.target.value })}
        />
      </label>
      <label>
        Location
        <input
          data-testid="calendar-location"
          value={draft.location}
          onChange={(event) => onDraft({ ...draft, location: event.target.value })}
          placeholder="Address or place"
        />
      </label>
      <label>
        Notes
        <textarea
          rows={2}
          value={draft.notes}
          onChange={(event) => onDraft({ ...draft, notes: event.target.value })}
        />
      </label>
      <ScopeFields
        scope={draft.scope}
        businessTag={draft.businessTag}
        onScope={(scope) => onDraft({ ...draft, scope })}
        onBusinessTag={(businessTag) => onDraft({ ...draft, businessTag })}
        testId="calendar-scope"
      />
      <p className="empty-copy">ICS import uses CATEGORIES or X-STREET-ATLAS-SCOPE when present, otherwise the scope selected above.</p>
      <button type="button" data-testid="calendar-save" onClick={onSave}>
        Add appointment
      </button>
      <div className="pin-list">
        {events.map((event) => (
          <article key={event.id} className={event.completed ? "pin-card done-card" : "pin-card"}>
            <button type="button" className="pin-main item-main" onClick={() => onFly(event)}>
              <div>
                <strong>{event.title}</strong>
                <span>
                  {event.start ? formatWhen(event.start) : "No time"}
                  {event.location ? ` · ${event.location}` : ""}
                </span>
                {event.completed ? <StatusBadge status="done" /> : <StatusBadge status="todo" />}
                <ScopeBadge scope={event.scope} businessTag={event.businessTag} />
                {gasCostFor && event.lat != null && event.lng != null ? (
                  <GasCost costUsd={gasCostFor(event.lat, event.lng)} />
                ) : null}
              </div>
            </button>
            <ScopeFields
              scope={event.scope}
              businessTag={event.businessTag}
              onScope={(scope) => onScope(event.id, scope, event.businessTag)}
              onBusinessTag={(businessTag) => onScope(event.id, event.scope, businessTag)}
            />
            <div className="pin-actions">
              <button type="button" onClick={() => onDirections(event)}>
                Directions Here
              </button>
              <button type="button" onClick={() => onComplete(event.id)}>
                {event.completed ? "Mark open" : "Mark Completed"}
              </button>
              <button type="button" onClick={() => onDelete(event.id)}>
                Delete
              </button>
            </div>
          </article>
        ))}
        {events.length === 0 ? <p className="empty-copy">No calendar events yet.</p> : null}
      </div>
      <div className="sidebar-tools">
        <label className="file-button">
          Import .ics
          <input
            type="file"
            accept=".ics,text/calendar"
            hidden
            data-testid="calendar-ics"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onImportIcs(file);
              event.target.value = "";
            }}
          />
        </label>
        <button type="button" onClick={onExport}>
          Export JSON
        </button>
        <label className="file-button">
          Import JSON
          <input
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onImportJson(file);
              event.target.value = "";
            }}
          />
        </label>
      </div>
    </div>
  );
}

export function ShopsPanel({
  preset,
  keyword,
  notes,
  radius,
  filter,
  shops,
  checked,
  loading,
  error,
  onPreset,
  onKeyword,
  onNotes,
  onRadius,
  onFilter,
  onSearch,
  onFly,
  onDirections,
  onToggleChecked,
  onCheckedNotes,
  gasCostFor,
  ebtBalance,
  ebtMealPrep,
  ebtEstimate,
  ebtLastBulkBuy,
  onEbtBalance,
  onEbtMealPrep,
  onEbtEstimate,
}: {
  preset: ShopPresetId | "custom";
  keyword: string;
  notes: string;
  radius: 1 | 3 | 5 | 10;
  filter: "all" | "unchecked" | "checked";
  shops: ShopResult[];
  checked: CheckedShop[];
  loading: boolean;
  error: string;
  onPreset: (value: ShopPresetId | "custom") => void;
  onKeyword: (value: string) => void;
  onNotes: (value: string) => void;
  onRadius: (value: 1 | 3 | 5 | 10) => void;
  onFilter: (value: "all" | "unchecked" | "checked") => void;
  onSearch: () => void;
  onFly: (shop: ShopResult) => void;
  onDirections: (shop: ShopResult) => void;
  onToggleChecked: (shop: ShopResult) => void;
  onCheckedNotes: (id: string, notes: string) => void;
  gasCostFor?: (lat: number, lng: number) => number | null;
  ebtBalance: string;
  ebtMealPrep: string;
  ebtEstimate: string;
  ebtLastBulkBuy: "beef" | "chicken" | null;
  onEbtBalance: (value: string) => void;
  onEbtMealPrep: (value: string) => void;
  onEbtEstimate: (value: string) => void;
}) {
  const visible = shops.filter((shop) => {
    const isChecked = Boolean(findCheckedShop(checked, shop)?.checked);
    if (filter === "checked") return isChecked;
    if (filter === "unchecked") return !isChecked;
    return true;
  });
  return (
    <div className="panel-stack" data-testid="shops-panel">
      <div className="chip-row">
        {SHOP_PRESETS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className={preset === entry.id ? "chip active" : "chip"}
            onClick={() => onPreset(entry.id)}
          >
            {entry.label}
          </button>
        ))}
        <button
          type="button"
          className={preset === "custom" ? "chip active" : "chip"}
          onClick={() => onPreset("custom")}
        >
          Custom
        </button>
      </div>
      {preset === "custom" ? (
        <input value={keyword} onChange={(event) => onKeyword(event.target.value)} placeholder="Keyword" />
      ) : null}
      <input
        value={notes}
        onChange={(event) => onNotes(event.target.value)}
        placeholder="Spec notes or tags, e.g. 24h, grocery"
      />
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
      <div className="coord-grid">
        <label>
          EBT / Texas Benefits balance
          <input
            data-testid="ebt-balance"
            type="number"
            min={0}
            step="0.01"
            value={ebtBalance}
            onChange={(event) => onEbtBalance(event.target.value)}
            placeholder="Monthly balance"
          />
        </label>
        <label>
          Meal-prep focus
          <input
            data-testid="ebt-meal-prep"
            value={ebtMealPrep}
            onChange={(event) => onEbtMealPrep(event.target.value)}
            placeholder="pot roast"
          />
        </label>
      </div>
      <label>
        Estimated bulk-buy cost
        <input
          data-testid="ebt-estimate"
          type="number"
          min={0}
          step="0.01"
          value={ebtEstimate}
          onChange={(event) => onEbtEstimate(event.target.value)}
          placeholder="Optional, for pacing"
        />
      </label>
      <button type="button" data-testid="shop-search" onClick={onSearch} disabled={loading}>
        {loading ? "Searching shops" : "Find shops nearby"}
      </button>
      <div className="chip-row">
        {(["all", "unchecked", "checked"] as const).map((value) => (
          <button
            key={value}
            type="button"
            className={filter === value ? "chip active" : "chip"}
            onClick={() => onFilter(value)}
          >
            {value === "all" ? "All" : value === "unchecked" ? "Unchecked" : "Checked"}
          </button>
        ))}
      </div>
      {error ? <p className="search-error">{error}</p> : null}
      <div className="pin-list">
        {visible.map((shop) => {
          const saved = findCheckedShop(checked, shop);
          const isChecked = Boolean(saved?.checked);
          return (
            <article key={shop.id} className={isChecked ? "pin-card checked-card" : "pin-card"}>
              <button type="button" className="pin-main item-main" onClick={() => onFly(shop)}>
                <div>
                  <strong>{shop.name}</strong>
                  <span>
                    {shop.category} · {formatMiles(shop.distanceMeters)}
                    {shop.address ? ` · ${shop.address}` : ""}
                  </span>
                  {shop.openingHours ? <span>{shop.openingHours}</span> : null}
                  {isChecked ? <StatusBadge status="passed" /> : <StatusBadge status="unchecked" />}
                  <ScopeBadge scope={saved?.scope} businessTag={saved?.businessTag} />
                  {gasCostFor ? <GasCost costUsd={gasCostFor(shop.lat, shop.lng)} /> : null}
                  {(() => {
                    const pace = paceBulkBuy({
                      shopName: shop.name,
                      notes: `${shop.category} ${shop.name} ${shop.tags.join(" ")} ${notes}`,
                      balance: ebtBalance === "" ? null : Number(ebtBalance),
                      estimatedCost: ebtEstimate === "" ? null : Number(ebtEstimate),
                      lastBulkBuy: ebtLastBulkBuy,
                      mealPrep: ebtMealPrep,
                    });
                    return pace.message ? <span className="ebt-pace">{pace.message}</span> : null;
                  })()}
                </div>
              </button>
              <div className="pin-actions">
                <button type="button" data-testid="shop-checked" onClick={() => onToggleChecked(shop)}>
                  {isChecked ? "Checked ✓" : "Mark Checked"}
                </button>
                <button type="button" onClick={() => onDirections(shop)}>
                  Directions Here
                </button>
              </div>
              {isChecked ? (
                <input
                  value={saved?.notes ?? ""}
                  onChange={(event) => onCheckedNotes(saved?.id ?? shop.id, event.target.value)}
                  placeholder="Check notes"
                />
              ) : null}
            </article>
          );
        })}
        {visible.length === 0 ? <p className="empty-copy">No shops in this view yet.</p> : null}
      </div>
    </div>
  );
}

export function CirclePanel({
  name,
  need,
  dueDate,
  notes,
  scope,
  businessTag,
  place,
  picks,
  items,
  message,
  onName,
  onNeed,
  onDue,
  onNotes,
  onScope,
  onBusinessTag,
  onPlace,
  onPickMap,
  onUseLocation,
  onSubmit,
  onFly,
  onDirections,
  onDone,
}: {
  name: string;
  need: string;
  dueDate: string;
  notes: string;
  scope: Scope;
  businessTag: string;
  place: PlaceValue | null;
  picks: PlaceValue[];
  items: AtlasItem[];
  message: string;
  onName: (value: string) => void;
  onNeed: (value: string) => void;
  onDue: (value: string) => void;
  onNotes: (value: string) => void;
  onScope: (value: Scope) => void;
  onBusinessTag: (value: string) => void;
  onPlace: (value: PlaceValue | null) => void;
  onPickMap: () => void;
  onUseLocation: () => void;
  onSubmit: () => void;
  onFly: (item: AtlasItem) => void;
  onDirections: (item: AtlasItem) => void;
  onDone: (item: AtlasItem) => void;
}) {
  return (
    <div className="panel-stack" data-testid="circle-panel">
      <p className="empty-copy">
        Family can also open the shareable <a href="/request">/request</a> form.
      </p>
      <label>
        Requested by
        <input data-testid="circle-name" value={name} onChange={(event) => onName(event.target.value)} />
      </label>
      <PlaceField
        label="Location"
        value={place}
        onChange={(value) => onPlace(value)}
        onPickMap={onPickMap}
        onUseLocation={onUseLocation}
        picks={picks}
      />
      <label>
        What to get or do
        <textarea
          data-testid="circle-need"
          rows={2}
          value={need}
          onChange={(event) => onNeed(event.target.value)}
        />
      </label>
      <label>
        Due date
        <input type="date" value={dueDate} onChange={(event) => onDue(event.target.value)} />
      </label>
      <label>
        Notes
        <textarea rows={2} value={notes} onChange={(event) => onNotes(event.target.value)} />
      </label>
      <ScopeFields
        scope={scope}
        businessTag={businessTag}
        onScope={onScope}
        onBusinessTag={onBusinessTag}
        testId="circle-scope"
      />
      <button type="button" data-testid="circle-save" onClick={onSubmit}>
        Add Inner Circle Request
      </button>
      {message ? <p className="empty-copy">{message}</p> : null}
      <div className="pin-list">
        {items.map((item) => (
          <article key={item.id} className="pin-card inner-card">
            <button type="button" className="pin-main item-main" onClick={() => onFly(item)}>
              <div>
                <strong>{item.title}</strong>
                <span>Requested by {item.requestedBy || "Inner circle"}</span>
                <span>{item.itemsToGetOrDo}</span>
                <StatusBadge status={item.status} />
                <ScopeBadge scope={item.scope} businessTag={item.businessTag} />
              </div>
            </button>
            <div className="pin-actions">
              <button type="button" onClick={() => onDirections(item)}>
                Directions Here
              </button>
              <button type="button" onClick={() => onDone(item)}>
                Mark Done
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

export function AgentPanel({
  items,
  title,
  agent,
  reason,
  scope,
  businessTag,
  place,
  picks,
  copied,
  onTitle,
  onAgent,
  onReason,
  onScope,
  onBusinessTag,
  onPlace,
  onPickMap,
  onUseLocation,
  onAdd,
  onCopy,
  onFly,
  onDirections,
  onDone,
  onStatus,
}: {
  items: AtlasItem[];
  title: string;
  agent: string;
  reason: string;
  scope: Scope;
  businessTag: string;
  place: PlaceValue | null;
  picks: PlaceValue[];
  copied: boolean;
  onTitle: (value: string) => void;
  onAgent: (value: string) => void;
  onReason: (value: string) => void;
  onScope: (value: Scope) => void;
  onBusinessTag: (value: string) => void;
  onPlace: (value: PlaceValue | null) => void;
  onPickMap: () => void;
  onUseLocation: () => void;
  onAdd: () => void;
  onCopy: () => void;
  onFly: (item: AtlasItem) => void;
  onDirections: (item: AtlasItem) => void;
  onDone: (item: AtlasItem) => void;
  onStatus: (item: AtlasItem, status: ItemStatus, reason: string) => void;
}) {
  return (
    <div className="panel-stack" data-testid="agent-panel">
      <button type="button" data-testid="copy-api" onClick={onCopy}>
        {copied ? "Copied API Info" : "Copy API Info"}
      </button>
      <pre className="schema-box">{JSON.stringify(ITEM_SCHEMA, null, 2)}</pre>
      <label>
        Place title
        <input value={title} onChange={(event) => onTitle(event.target.value)} />
      </label>
      <label>
        Agent
        <input value={agent} onChange={(event) => onAgent(event.target.value)} placeholder="Jarvis" />
      </label>
      <label>
        Status reason
        <input value={reason} onChange={(event) => onReason(event.target.value)} />
      </label>
      <ScopeFields
        scope={scope}
        businessTag={businessTag}
        onScope={onScope}
        onBusinessTag={onBusinessTag}
        testId="agent-scope"
      />
      <PlaceField
        label="Location"
        value={place}
        onChange={(value) => onPlace(value)}
        onPickMap={onPickMap}
        onUseLocation={onUseLocation}
        picks={picks}
      />
      <button type="button" onClick={onAdd}>
        Add checked place
      </button>
      <div className="pin-list">
        {items.map((item) => (
          <ItemCard
            key={item.id}
            item={item}
            selected={false}
            onFly={() => onFly(item)}
            onDirections={() => onDirections(item)}
            onDone={() => onDone(item)}
            onStatus={(status, nextReason) => onStatus(item, status, reason || nextReason)}
          />
        ))}
      </div>
    </div>
  );
}

export function PinsPanel({
  pinFilter,
  categoryFilter,
  filteredPins,
  selectedPinId,
  demoCount,
  onFilter,
  onCategory,
  onFly,
  onEdit,
  onDelete,
  onExportJson,
  onExportCsv,
  onImport,
  onClearDemo,
  gasCostFor,
}: {
  pinFilter: string;
  categoryFilter: PinCategory | "All";
  filteredPins: Pin[];
  selectedPinId: string | null;
  demoCount: number;
  gasCostFor?: (lat: number, lng: number) => number | null;
  onFilter: (value: string) => void;
  onCategory: (value: PinCategory | "All") => void;
  onFly: (pin: Pin) => void;
  onEdit: (pin: Pin) => void;
  onDelete: (id: string) => void;
  onExportJson: () => void;
  onExportCsv: () => void;
  onImport: () => void;
  onClearDemo: () => void;
}) {
  return (
    <>
      <input
        className="sidebar-search"
        data-testid="pin-filter"
        value={pinFilter}
        onChange={(event) => onFilter(event.target.value)}
        placeholder="Filter pins"
      />
      <div className="chip-row">
        {(["All", ...PIN_CATEGORIES] as const).map((category) => (
          <button
            key={category}
            type="button"
            className={categoryFilter === category ? "chip active" : "chip"}
            onClick={() => onCategory(category)}
          >
            {category}
          </button>
        ))}
      </div>
      <div className="pin-list" data-testid="pin-list">
        {filteredPins.map((pin) => (
          <article key={pin.id} className={selectedPinId === pin.id ? "pin-card selected" : "pin-card"}>
            <button type="button" className="pin-main" onClick={() => onFly(pin)}>
              <i style={{ background: CATEGORY_COLORS[pin.category] }} />
              <div>
                <strong>{pin.title}</strong>
                <span>
                  {pin.category}
                  {pin.address ? ` · ${pin.address}` : ""}
                </span>
                <ScopeBadge scope={pin.scope} businessTag={pin.businessTag} />
                {pin.status ? <StatusBadge status={pin.status} /> : null}
                {gasCostFor ? <GasCost costUsd={gasCostFor(pin.lat, pin.lng)} /> : null}
              </div>
            </button>
            <div className="pin-actions">
              <button type="button" onClick={() => onEdit(pin)}>
                Edit
              </button>
              <button type="button" onClick={() => onDelete(pin.id)}>
                Delete
              </button>
            </div>
          </article>
        ))}
        {filteredPins.length === 0 ? <p className="empty-copy">No pins match this filter.</p> : null}
      </div>
      <div className="sidebar-tools">
        <button type="button" onClick={onExportJson}>
          Export JSON
        </button>
        <button type="button" onClick={onExportCsv}>
          Export CSV
        </button>
        <button type="button" onClick={onImport}>
          Import
        </button>
        {demoCount > 0 ? (
          <button type="button" data-testid="clear-demo" onClick={onClearDemo}>
            Clear Demo Pins
          </button>
        ) : null}
      </div>
    </>
  );
}

export type NearbyPlace = {
  id: string;
  title: string;
  kind: string;
  lat: number;
  lng: number;
  distanceMeters: number;
};

export function NearbyPanel({
  live,
  places,
  onDirectionsFromHere,
  onFly,
  gasCostFor,
}: {
  live: boolean;
  places: NearbyPlace[];
  onDirectionsFromHere: (place: NearbyPlace) => void;
  onFly: (place: NearbyPlace) => void;
  gasCostFor?: (lat: number, lng: number) => number | null;
}) {
  return (
    <div className="panel-stack" data-testid="nearby-panel">
      <p className="empty-copy">
        {live
          ? "Saved pins, errands, and requests sorted by distance from your live location."
          : "Turn on My Location to sort nearby places from your live GPS position."}
      </p>
      <div className="pin-list">
        {places.map((place) => (
          <article key={place.id} className="pin-card">
            <button type="button" className="pin-main item-main" onClick={() => onFly(place)}>
              <div>
                <strong>{place.title}</strong>
                <span>
                  {place.kind} · {formatMiles(place.distanceMeters)}
                </span>
                {gasCostFor ? <GasCost costUsd={gasCostFor(place.lat, place.lng)} /> : null}
              </div>
            </button>
            <div className="pin-actions">
              <button type="button" onClick={() => onDirectionsFromHere(place)}>
                Directions from here
              </button>
            </div>
          </article>
        ))}
        {places.length === 0 ? <p className="empty-copy">No saved places to sort yet.</p> : null}
      </div>
    </div>
  );
}

export function DevicePanel({
  origin,
  keyInput,
  devices,
  allowlist,
  issuedToken,
  error,
  selectedId,
  onKeyInput,
  onSaveKey,
  onSelect,
  onDirectionsTo,
  onDirectionsFrom,
  onNearby,
  onApprove,
  onRevoke,
}: {
  origin: string;
  keyInput: string;
  devices: TrackedDevice[];
  allowlist: AllowlistDevice[];
  issuedToken: string;
  error: string;
  selectedId: string | null;
  onKeyInput: (value: string) => void;
  onSaveKey: () => void;
  onSelect: (device: TrackedDevice) => void;
  onDirectionsTo: (device: TrackedDevice) => void;
  onDirectionsFrom: (device: TrackedDevice) => void;
  onNearby: (device: TrackedDevice) => void;
  onApprove: (device: AllowlistDevice) => void;
  onRevoke: (device: AllowlistDevice) => void;
}) {
  const pingUrl = `${origin}/api/devices/ping`;
  const ingestUrl = `${origin}/api/owntracks/ingest`;
  const pending = allowlist.filter((device) => device.status === "pending");
  const approved = allowlist.filter((device) => device.status === "approved");
  const revoked = allowlist.filter((device) => device.status === "revoked");
  return (
    <div className="panel-stack" data-testid="device-panel">
      <p className="empty-copy">
        Tracked devices stay private. Paste the Street Atlas API key to load them in this tab. The key is never shown in setup URLs.
      </p>
      <div className="schema-box" data-testid="device-allowlist">
        <strong>Device pairing allowlist</strong>
        <p>Unknown OwnTracks device IDs are rejected and land in Pending. Approve once to issue a pairing token.</p>
        {issuedToken ? (
          <p className="fuel-warning" data-testid="issued-device-token">
            Copy this pairing token now. It is shown once: {issuedToken}
          </p>
        ) : null}
        <AllowlistGroup title="Pending" devices={pending} onApprove={onApprove} onRevoke={onRevoke} />
        <AllowlistGroup title="Approved" devices={approved} onApprove={onApprove} onRevoke={onRevoke} />
        <AllowlistGroup title="Revoked" devices={revoked} onApprove={onApprove} onRevoke={onRevoke} />
      </div>
      <label>
        API key for this tab
        <input
          type="password"
          value={keyInput}
          onChange={(event) => onKeyInput(event.target.value)}
          autoComplete="off"
          data-testid="device-key"
        />
      </label>
      <button type="button" onClick={onSaveKey}>
        Load devices
      </button>
      {error ? <p className="search-error">{error}</p> : null}
      <div className="schema-box">
        <strong>Device Setup</strong>
        <p>Write-only OwnTracks ingest</p>
        <code>{ingestUrl}</code>
        <p>POST JSON with X-Device-Token or HTTP Basic Auth. Query-string tokens are rejected. Success returns [].</p>
        <p>Admin ping API</p>
        <code>{pingUrl}</code>
        <p>Send Authorization: Bearer &lt;STREET_ATLAS_API_KEY&gt; or X-API-Key. JSON can be standard location fields or OwnTracks location payloads.</p>
        <p>Traccar Client / OsmAnd</p>
        <code>
          {pingUrl}?id=phone1&amp;lat=&#123;0&#125;&amp;lon=&#123;1&#125;&amp;timestamp=&#123;2&#125;&amp;bearing=&#123;3&#125;&amp;speed=&#123;4&#125;&amp;batt=&#123;5&#125;
        </code>
        <p>Put the API key in Authorization or X-API-Key. Do not put it in the query string.</p>
      </div>
      <div className="pin-list">
        {devices.map((device) => (
          <article key={device.deviceId} className={selectedId === device.deviceId ? "pin-card selected" : "pin-card"}>
            <button type="button" className="pin-main item-main" onClick={() => onSelect(device)}>
              <div>
                <strong>{device.name}</strong>
                <span>
                  Last seen {new Date(device.lastSeen).toLocaleString()}
                  {device.battery != null ? ` · ${Math.round(device.battery)}%` : ""}
                  {device.speed != null ? ` · ${device.speed.toFixed(1)}` : ""}
                </span>
              </div>
            </button>
            <div className="pin-actions">
              <button type="button" onClick={() => onDirectionsTo(device)}>
                Directions to here
              </button>
              <button type="button" onClick={() => onDirectionsFrom(device)}>
                Directions from here
              </button>
              <button type="button" onClick={() => onNearby(device)}>
                Nearby pins
              </button>
            </div>
          </article>
        ))}
        {devices.length === 0 ? <p className="empty-copy">No tracked devices loaded.</p> : null}
      </div>
    </div>
  );
}

function AllowlistGroup({
  title,
  devices,
  onApprove,
  onRevoke,
}: {
  title: string;
  devices: AllowlistDevice[];
  onApprove: (device: AllowlistDevice) => void;
  onRevoke: (device: AllowlistDevice) => void;
}) {
  return (
    <div className="pin-list">
      <p className="eyebrow">{title}</p>
      {devices.map((device) => (
        <article key={device.deviceId} className="pin-card">
          <strong>{device.name || device.deviceId}</strong>
          <span>
            {device.deviceId}
            {device.tokenHint ? ` · token …${device.tokenHint}` : ""}
            {device.lastSeen ? ` · ${new Date(device.lastSeen).toLocaleString()}` : ""}
          </span>
          <div className="pin-actions">
            {device.status !== "approved" ? (
              <button type="button" data-testid={`approve-${device.deviceId}`} onClick={() => onApprove(device)}>
                Approve
              </button>
            ) : null}
            {device.status !== "revoked" ? (
              <button type="button" data-testid={`revoke-${device.deviceId}`} onClick={() => onRevoke(device)}>
                Revoke
              </button>
            ) : null}
          </div>
        </article>
      ))}
      {devices.length === 0 ? <p className="empty-copy">None</p> : null}
    </div>
  );
}
