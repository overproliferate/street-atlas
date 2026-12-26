"use client";

import { useState } from "react";
import ScopeToggle, { ScopeBadge } from "@/components/ScopeToggle";
import { BUSINESS_TAG_LABELS, BUSINESS_TAGS, matchesScope, type Scope, type ScopeFilter } from "@/lib/scope";
import {
  createShoppingItem,
  markShoppingItem,
  shoppingProgress,
  statusFromShopping,
  type ShoppingItem,
  type ShoppingStatus,
} from "@/lib/shopping";
import type { ItemStatus } from "@/lib/items";

export default function ShoppingGrid({
  items,
  scopeFilter,
  onScopeFilter,
  onChange,
}: {
  items: ShoppingItem[];
  scopeFilter: ScopeFilter;
  onScopeFilter: (value: ScopeFilter) => void;
  onChange: (items: ShoppingItem[], status: ItemStatus) => void;
}) {
  const [name, setName] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [productUrl, setProductUrl] = useState("");
  const [quantity, setQuantity] = useState("");
  const [price, setPrice] = useState("");
  const [scope, setScope] = useState<Scope>(scopeFilter === "business" ? "business" : "personal");
  const [businessTag, setBusinessTag] = useState("");
  const visible = items.filter((item) => matchesScope(item.scope, scopeFilter));
  const progress = shoppingProgress(items);

  function commit(next: ShoppingItem[]) {
    onChange(next, statusFromShopping(next, "todo"));
  }

  function toggle(item: ShoppingItem) {
    commit(markShoppingItem(items, item.id));
  }

  function setStatus(item: ShoppingItem, status: ShoppingStatus) {
    commit(markShoppingItem(items, item.id, status));
  }

  function addItem() {
    const created = createShoppingItem({
      name,
      imageUrl,
      productUrl,
      quantity,
      price,
      scope,
      businessTag: scope === "business" ? businessTag : "",
    });
    if (!created) return;
    commit([...items, created]);
    setName("");
    setImageUrl("");
    setProductUrl("");
    setQuantity("");
    setPrice("");
  }

  return (
    <div className="shopping-block" data-testid="shopping-grid">
      <div className="shopping-head">
        <strong>Shopping / errands</strong>
        {progress ? <span className="progress-pill">{progress.label}</span> : null}
      </div>
      <ScopeToggle value={scopeFilter} onChange={onScopeFilter} testId="detail-scope-toggle" />
      <div className="shopping-grid">
        {visible.map((item) => {
          const grabbed = item.status === "got" || item.status === "delivered";
          return (
            <article key={item.id} className={grabbed ? "shop-item grabbed" : "shop-item"}>
              <button
                type="button"
                className="shop-item-photo"
                onClick={() => toggle(item)}
                data-testid="shop-item-toggle"
                aria-pressed={grabbed}
              >
                {item.imageUrl ? (
                  // External product photos come from agent or user URLs after http(s) sanitizing.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.imageUrl} alt="" />
                ) : (
                  <span className="shop-fallback">Item</span>
                )}
                {grabbed ? <span className="shop-x">X</span> : null}
              </button>
              <ScopeBadge scope={item.scope} businessTag={item.businessTag} />
              <strong>{item.name}</strong>
              <span>
                {[item.quantity ? `Qty ${item.quantity}` : "", item.price].filter(Boolean).join(" · ")}
              </span>
              {grabbed ? <em>{item.status === "delivered" ? "Delivered" : "Got it"}</em> : <em>Needed</em>}
              {item.productUrl ? (
                <a href={item.productUrl} target="_blank" rel="noreferrer">
                  Product page
                </a>
              ) : null}
              <div className="pin-actions">
                <button type="button" onClick={() => setStatus(item, "got")}>
                  Got
                </button>
                <button type="button" onClick={() => setStatus(item, "delivered")}>
                  Delivered
                </button>
              </div>
            </article>
          );
        })}
      </div>
      <div className="shopping-add">
        <input
          data-testid="shop-item-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Item name"
        />
        <input value={imageUrl} onChange={(event) => setImageUrl(event.target.value)} placeholder="Product image URL" />
        <input value={productUrl} onChange={(event) => setProductUrl(event.target.value)} placeholder="Store page URL" />
        <div className="coord-grid">
          <input value={quantity} onChange={(event) => setQuantity(event.target.value)} placeholder="Quantity" />
          <input value={price} onChange={(event) => setPrice(event.target.value)} placeholder="Price" />
        </div>
        <div className="coord-grid">
          <select
            data-testid="shop-item-scope"
            value={scope}
            onChange={(event) => setScope(event.target.value === "business" ? "business" : "personal")}
          >
            <option value="personal">Personal</option>
            <option value="business">Business</option>
          </select>
          <input
            list="business-tags"
            value={businessTag}
            onChange={(event) => setBusinessTag(event.target.value)}
            placeholder="Studio or a custom tag"
            disabled={scope !== "business"}
          />
        </div>
        <div className="chip-row business-tag-chips">
          {BUSINESS_TAGS.map((tag) => (
            <button
              key={tag}
              type="button"
              className={businessTag === tag ? "chip active" : "chip"}
              disabled={scope !== "business"}
              title={BUSINESS_TAG_LABELS[tag]}
              onClick={() => setBusinessTag(tag)}
            >
              {tag}
            </button>
          ))}
        </div>
        <datalist id="business-tags">
          {BUSINESS_TAGS.map((tag) => (
            <option key={tag} value={tag}>
              {BUSINESS_TAG_LABELS[tag]}
            </option>
          ))}
        </datalist>
        <button type="button" data-testid="shop-item-add" onClick={addItem}>
          Add item
        </button>
      </div>
    </div>
  );
}
