"use client";

import { useState } from "react";
import { ScopeFields } from "./ScopeToggle";
import type { Scope } from "@/lib/scope";
import PlaceField, { type PlaceValue } from "./PlaceField";

export default function RequestForm() {
  const [name, setName] = useState("");
  const [place, setPlace] = useState<PlaceValue | null>(null);
  const [need, setNeed] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [scope, setScope] = useState<Scope>("personal");
  const [businessTag, setBusinessTag] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!place) {
      setMessage("Search an address or enter coordinates.");
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: place.label,
          address: place.label,
          lat: place.lat,
          lng: place.lng,
          requestedBy: name,
          itemsToGetOrDo: need,
          dueDate,
          notes,
          scope,
          businessTag: scope === "business" ? businessTag : "",
        }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(body.error || "Could not send that request.");
      setMessage("Request saved. It will show on the Street Atlas map.");
      setNeed("");
      setNotes("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not send that request.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="request-page">
      <form className="editor glass" onSubmit={(event) => void submit(event)}>
        <p className="eyebrow">Inner Circle</p>
        <h1>Add a request</h1>
        <p className="empty-copy">Share a place and what you need picked up or done there.</p>
        <label>
          Your name
          <input value={name} onChange={(event) => setName(event.target.value)} required />
        </label>
        <PlaceField
          label="Location"
          value={place}
          onChange={(value) => setPlace(value)}
          onPickMap={() => setMessage("Open the map request form to click a point, or search here.")}
          onUseLocation={() => {
            navigator.geolocation.getCurrentPosition((position) => {
              setPlace({
                label: "Current location",
                lat: position.coords.latitude,
                lng: position.coords.longitude,
              });
            });
          }}
          picks={[]}
        />
        <label>
          What do you need?
          <textarea value={need} onChange={(event) => setNeed(event.target.value)} rows={3} required />
        </label>
        <label>
          Due date
          <input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
        </label>
        <label>
          Notes
          <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={2} />
        </label>
        <ScopeFields
          scope={scope}
          businessTag={businessTag}
          onScope={setScope}
          onBusinessTag={setBusinessTag}
          testId="request-scope"
        />
        <button type="submit" disabled={saving}>
          {saving ? "Sending" : "Send request"}
        </button>
        {message ? <p className="empty-copy">{message}</p> : null}
      </form>
    </main>
  );
}
