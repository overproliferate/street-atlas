"use client";

import { useId } from "react";
import { BUSINESS_TAG_LABELS, BUSINESS_TAGS, type Scope, type ScopeFilter } from "@/lib/scope";

export default function ScopeToggle({
  value,
  onChange,
  testId,
}: {
  value: ScopeFilter;
  onChange: (value: ScopeFilter) => void;
  testId?: string;
}) {
  return (
    <div className="scope-toggle" data-testid={testId ?? "scope-toggle"} role="tablist" aria-label="Scope">
      {(["all", "personal", "business"] as const).map((scope) => (
        <button
          key={scope}
          type="button"
          role="tab"
          aria-selected={value === scope}
          className={value === scope ? "active" : ""}
          data-testid={`${testId ?? "scope"}-${scope}`}
          onClick={() => onChange(scope)}
        >
          {scope === "all" ? "All" : scope === "personal" ? "Personal" : "Business"}
        </button>
      ))}
    </div>
  );
}

export function ScopeBadge({
  scope,
  businessTag,
}: {
  scope?: string;
  businessTag?: string;
}) {
  const business = scope === "business";
  return (
    <span className={business ? "scope-badge business" : "scope-badge personal"}>
      {business ? "Business" : "Personal"}
      {business && businessTag ? ` · ${businessTag}` : ""}
    </span>
  );
}

export function ScopeFields({
  scope,
  businessTag,
  onScope,
  onBusinessTag,
  testId,
}: {
  scope: Scope;
  businessTag: string;
  onScope: (scope: Scope) => void;
  onBusinessTag: (value: string) => void;
  testId?: string;
}) {
  const listId = useId();
  return (
    <div className="scope-fields">
      <div className="coord-grid">
        <label>
          Scope
          <select
            data-testid={testId ?? "scope-field"}
            value={scope}
            onChange={(event) => onScope(event.target.value === "business" ? "business" : "personal")}
          >
            <option value="personal">Personal</option>
            <option value="business">Business</option>
          </select>
        </label>
        <label>
          Business tag
          <input
            list={listId}
            value={businessTag}
            onChange={(event) => onBusinessTag(event.target.value)}
            placeholder="Studio or a custom tag"
            disabled={scope !== "business"}
          />
        </label>
      </div>
      <div className="chip-row business-tag-chips">
        {BUSINESS_TAGS.map((tag) => (
          <button
            key={tag}
            type="button"
            className={businessTag === tag ? "chip active" : "chip"}
            data-testid={`business-tag-${tag}`}
            disabled={scope !== "business"}
            title={BUSINESS_TAG_LABELS[tag]}
            onClick={() => onBusinessTag(tag)}
          >
            {tag}
          </button>
        ))}
      </div>
      <datalist id={listId}>
        {BUSINESS_TAGS.map((tag) => (
          <option key={tag} value={tag}>
            {BUSINESS_TAG_LABELS[tag]}
          </option>
        ))}
      </datalist>
    </div>
  );
}
