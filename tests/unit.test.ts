import assert from "node:assert/strict";
import test from "node:test";
import { readDeviceToken, readRequestKey, secretsEqual } from "../lib/api-auth";
import { computeFillUpMpg, rollingMpg, sanitizeFillUp } from "../lib/fillups";
import { coarsenPoint } from "../lib/geo";
import {
  DEFAULT_FUEL_PROFILE,
  computeFuelState,
  computePremiumAreaAverage,
  destinationGasCost,
  formatGasGlance,
  premiumPricesInArea,
  upgradeUnusedFuelBaseline,
  chooseRefreshFuelProfile,
} from "../lib/fuel";
import { applyTankDeduction, decideMileage, gallonsForMiles, nextMileageState } from "../lib/mileage";
import { normalizeTimestamp, timestampTooFarInFuture } from "../lib/devices";
import {
  INGEST_PREAUTH_LIMIT,
  RATE_LIMIT_MAX_BUCKETS,
  allowRequest,
  ingestPeerKey,
  rateLimitBucketCount,
  resetRateLimits,
} from "../lib/rate-limit";
import { MAX_PENDING_DEVICES } from "../lib/allowlist-store";
import { spawnSync } from "node:child_process";
import { parseOwnTracksPayload } from "../lib/owntracks";
import { paceBulkBuy, suggestedBulkMeat } from "../lib/ebt";
import { applyHebYogurtSeed, isGreekYogurt } from "../lib/heb-seed";
import { nextSpokenStepIndex } from "../lib/navigation";
import { DEMO_PINS } from "../lib/pins";
import { findCheckedShop, shopsMatch } from "../lib/shops";
import { clientKey, hashSecret, parseForwardedHops, peerIp } from "../lib/rate-limit";

test("query-string API keys are ignored", () => {
  const request = new Request("https://street-atlas.example/api/items?key=secret&apiKey=secret");
  assert.equal(readRequestKey(request), "");
});

test("header API keys are read from Authorization and X-API-Key", () => {
  const bearer = new Request("https://street-atlas.example/api/items", {
    headers: { Authorization: "Bearer header-secret" },
  });
  const header = new Request("https://street-atlas.example/api/items", {
    headers: { "X-API-Key": "header-secret" },
  });
  assert.equal(readRequestKey(bearer), "header-secret");
  assert.equal(readRequestKey(header), "header-secret");
});

test("device tokens come from X-Device-Token or Basic Auth, never the query string", () => {
  const header = new Request("https://street-atlas.example/api/owntracks/ingest?token=nope", {
    headers: { "X-Device-Token": "device-secret" },
  });
  const basic = new Request("https://street-atlas.example/api/owntracks/ingest", {
    headers: { Authorization: `Basic ${Buffer.from("justin-s26fe:device-secret").toString("base64")}` },
  });
  assert.equal(readDeviceToken(header), "device-secret");
  assert.equal(readDeviceToken(basic), "device-secret");
});

test("timing-safe compare rejects mismatched secrets", () => {
  assert.equal(secretsEqual("abcd", "abcd"), true);
  assert.equal(secretsEqual("abcd", "abce"), false);
  assert.equal(secretsEqual("short", "longer"), false);
});

test("coordinates coarsen to 2 decimal places", () => {
  assert.deepEqual(coarsenPoint(27.8006123, -97.3964789), { lat: 27.8, lng: -97.4 });
});

test("rate limiting ignores the leftmost X-Forwarded-For hop by default", () => {
  const request = new Request("https://street-atlas.example/api/search", {
    headers: { "X-Forwarded-For": "1.1.1.1, 8.8.8.8" },
  });
  assert.equal(peerIp(request), "direct");
  assert.equal(clientKey(request), "ip:direct");
  assert.deepEqual(parseForwardedHops("1.1.1.1, 8.8.8.8"), ["1.1.1.1", "8.8.8.8"]);
});

test("trusted proxy config uses the rightmost hop", () => {
  const previous = process.env.STREET_ATLAS_TRUSTED_PROXY_HOPS;
  process.env.STREET_ATLAS_TRUSTED_PROXY_HOPS = "1";
  try {
    const request = new Request("https://street-atlas.example/api/search", {
      headers: { "X-Forwarded-For": "9.9.9.9, 10.0.0.8" },
    });
    assert.equal(peerIp(request), "10.0.0.8");
  } finally {
    if (previous == null) delete process.env.STREET_ATLAS_TRUSTED_PROXY_HOPS;
    else process.env.STREET_ATLAS_TRUSTED_PROXY_HOPS = previous;
  }
});

test("ingest rate-limit keys can use a hashed device token", () => {
  const request = new Request("https://street-atlas.example/api/owntracks/ingest");
  assert.equal(clientKey(request, { deviceToken: "abc" }), `device:${hashSecret("abc").slice(0, 32)}`);
});

test("GPS mileage ignores poor accuracy and sub-30m jitter", () => {
  const first = decideMileage(null, { lat: 27.8, lng: -97.4, accuracy: 12, timestamp: "2026-12-20T00:00:00.000Z" });
  assert.equal(first.reason, "first-fix");
  const poor = decideMileage(
    { lat: 27.8, lng: -97.4, accuracy: 12, timestamp: "2026-12-20T00:00:00.000Z" },
    { lat: 27.81, lng: -97.4, accuracy: 80, timestamp: "2026-12-20T00:01:00.000Z" },
  );
  assert.equal(poor.reason, "poor-accuracy");
  const jitter = decideMileage(
    { lat: 27.8, lng: -97.4, accuracy: 8, timestamp: "2026-12-20T00:00:00.000Z" },
    { lat: 27.80005, lng: -97.4, accuracy: 8, timestamp: "2026-12-20T00:01:00.000Z" },
  );
  assert.equal(jitter.reason, "jitter");
  const moved = decideMileage(
    { lat: 27.8, lng: -97.4, accuracy: 8, timestamp: "2026-12-20T00:00:00.000Z" },
    { lat: 27.81, lng: -97.4, accuracy: 8, timestamp: "2026-12-20T00:05:00.000Z" },
  );
  assert.equal(moved.accepted, true);
  assert.ok(moved.miles > 0.5);
});

test("tank deduction uses active MPG", () => {
  const gallons = gallonsForMiles(22.9, 22.9);
  assert.equal(Number(gallons.toFixed(3)), 1);
  const tank = applyTankDeduction(10, 1, 18.5);
  assert.equal(tank.gallonsRemaining, 9);
});

test("full-tank fill-ups compute rolling MPG and ignore partial fills", () => {
  const full = sanitizeFillUp({
    gallons: 10,
    milesSince: 250,
    fullTank: true,
    stationName: "Corpus Christi",
  });
  assert.ok(full);
  assert.equal(computeFillUpMpg(250, 10, true), 25);
  assert.equal(computeFillUpMpg(250, 10, false), null);
  const mpg = rollingMpg([
    { ...full!, computedMpg: 24, filledAt: "2026-12-01T00:00:00.000Z" },
    { ...full!, id: "2", computedMpg: 26, filledAt: "2026-12-10T00:00:00.000Z" },
  ]);
  assert.equal(mpg, 25);
  assert.equal(rollingMpg([], "2026-12-01T00:00:00.000Z"), 22.9);
});

test("Lexus default baseline starts from the Dec 20 dashboard reading", () => {
  assert.equal(DEFAULT_FUEL_PROFILE.odometerMiles, 176197);
  assert.equal(DEFAULT_FUEL_PROFILE.gallonsOverride, 14.5);
  const fuel = computeFuelState(DEFAULT_FUEL_PROFILE);
  assert.equal(fuel.gallonsRemaining, 14.5);
  assert.equal(Math.round(fuel.tankPercent), 78);
  const upgraded = upgradeUnusedFuelBaseline({
    ...DEFAULT_FUEL_PROFILE,
    odometerMiles: 0,
    tankPercent: 100,
    gallonsOverride: null,
  });
  assert.equal(upgraded.odometerMiles, 176197);
  assert.equal(upgraded.gallonsOverride, 14.5);
});

test("Premium area average ignores Regular prices and destination cost uses active MPG", () => {
  const prices = [
    {
      id: "1",
      stationId: "sams",
      name: "Sam's Club Fuel",
      lat: 27.8,
      lng: -97.4,
      pricePerGallon: 3.19,
      grade: "premium" as const,
      source: "map",
      updatedAt: "2026-12-20T00:00:00.000Z",
    },
    {
      id: "2",
      stationId: "other",
      name: "Nearby Premium",
      lat: 27.81,
      lng: -97.41,
      pricePerGallon: 3.49,
      grade: "premium" as const,
      source: "map",
      updatedAt: "2026-12-20T00:00:00.000Z",
    },
    {
      id: "3",
      stationId: "regular",
      name: "Regular station",
      lat: 27.8,
      lng: -97.4,
      pricePerGallon: 2.79,
      grade: "regular" as const,
      source: "map",
      updatedAt: "2026-12-20T00:00:00.000Z",
    },
  ];
  assert.equal(premiumPricesInArea(prices, { lat: 27.8, lng: -97.4 }, 10).length, 2);
  const average = computePremiumAreaAverage(prices, { lat: 27.8, lng: -97.4 }, 10);
  assert.equal(average?.grade, "premium");
  assert.equal(average?.pricePerGallon, 3.34);
  const oneWay = destinationGasCost({ distanceMiles: 22.9, mpg: 22.9, pricePerGallon: 3.34, tripMode: "one-way" });
  assert.equal(Number(oneWay.costUsd?.toFixed(2)), 3.34);
  const roundTrip = destinationGasCost({ distanceMiles: 22.9, mpg: 22.9, pricePerGallon: 3.34, tripMode: "round-trip" });
  assert.equal(Number(roundTrip.costUsd?.toFixed(2)), 6.68);
  assert.equal(formatGasGlance(2.14), "~$2.14 gas");
});

test("checked shops still match after a search returns a new place id", () => {
  const saved = {
    id: "nominatim-314473990",
    name: "Sam's Club",
    lat: 27.7061,
    lng: -97.4012,
  };
  const nextSearch = {
    id: "nominatim-315334861",
    name: "Sam's Club",
    lat: 27.70612,
    lng: -97.40118,
  };
  assert.equal(shopsMatch(saved, nextSearch), true);
  assert.equal(findCheckedShop([saved], nextSearch)?.id, "nominatim-314473990");
});

test("H-E-B Greek yogurt is seeded as already gotten", () => {
  const pins = applyHebYogurtSeed(DEMO_PINS);
  const heb = pins.find((pin) => /h-?e-?b/i.test(pin.title));
  assert.ok(heb);
  const yogurt = heb?.shoppingItems?.find((item) => isGreekYogurt(item.name));
  assert.equal(yogurt?.status, "got");
});

test("H-E-B yogurt is not re-marked gotten after the first seed", () => {
  const seeded = applyHebYogurtSeed(DEMO_PINS);
  const heb = seeded.find((pin) => /h-?e-?b/i.test(pin.title));
  assert.ok(heb);
  const needed = {
    ...heb!,
    shoppingItems: (heb?.shoppingItems ?? []).map((item) =>
      isGreekYogurt(item.name) ? { ...item, status: "needed" as const } : item,
    ),
  };
  const reloaded = applyHebYogurtSeed([needed], false, false);
  const yogurt = reloaded[0]?.shoppingItems?.find((item) => isGreekYogurt(item.name));
  assert.equal(yogurt?.status, "needed");
});

test("Sam's Club bulk meat pacing splits buys against the EBT balance", () => {
  const pace = paceBulkBuy({
    shopName: "Sam's Club",
    notes: "bulk beef",
    balance: 180,
    estimatedCost: 90,
    lastBulkBuy: null,
    mealPrep: "pot roast",
  });
  assert.equal(pace.suggested, true);
  assert.equal(pace.meat, "beef");
  assert.match(pace.message, /bulk chicken next month/i);
  const fuelStop = paceBulkBuy({
    shopName: "Sam's Club Gas Station",
    notes: "fuel",
    balance: 180,
    estimatedCost: 90,
    lastBulkBuy: null,
    mealPrep: "pot roast",
  });
  assert.equal(fuelStop.message, "");
  assert.equal(
    suggestedBulkMeat({ balance: 180, lastBulkBuy: "beef", mealPrep: "pot roast", estimatedCost: 90 }),
    "chicken",
  );
  const nextMonth = paceBulkBuy({
    shopName: "Sam's Club",
    notes: "wholesale",
    balance: 180,
    estimatedCost: 40,
    lastBulkBuy: "beef",
    mealPrep: "pot roast",
  });
  assert.equal(nextMonth.meat, "chicken");
  assert.match(nextMonth.message, /bulk chicken this month, bulk beef next month/i);
});

test("spoken navigation advances when GPS reaches the next maneuver", () => {
  const steps = [
    { instruction: "Head north", name: "", distance: 40, duration: 10, lat: 27.8, lng: -97.4 },
    { instruction: "Turn left", name: "", distance: 80, duration: 20, lat: 27.8002, lng: -97.4 },
  ];
  assert.equal(nextSpokenStepIndex(steps, { lat: 27.8002, lng: -97.4 }, 0, "driving"), 1);
});

test("pre-auth ingest rate limit keys on peer IP and ignores caller auth headers", () => {
  const request = new Request("https://street-atlas.example/api/owntracks/ingest", {
    headers: {
      Authorization: "Bearer spoofed-key",
      "X-API-Key": "another-spoof",
      "X-Forwarded-For": "203.0.113.9",
    },
  });
  assert.equal(ingestPeerKey(request), "ingest-ip:direct");
  assert.equal(INGEST_PREAUTH_LIMIT, 600);
  assert.equal(MAX_PENDING_DEVICES, 50);
});

test("rate-limit buckets evict expired entries and stay capped", () => {
  resetRateLimits();
  assert.equal(allowRequest("keep", 2, 10_000), true);
  for (let index = 0; index < RATE_LIMIT_MAX_BUCKETS + 25; index += 1) {
    allowRequest(`bucket-${index}`, 2, 10_000);
  }
  assert.ok(rateLimitBucketCount() <= RATE_LIMIT_MAX_BUCKETS);
  resetRateLimits();
});

test("GPS mileage rejects replayed, future, and impossible jumps", () => {
  const now = Date.parse("2026-12-20T12:00:00.000Z");
  const previous = { lat: 27.8, lng: -97.4, accuracy: 8, timestamp: "2026-12-20T11:59:00.000Z" };
  const replay = decideMileage(previous, { ...previous, timestamp: "2026-12-20T11:59:00.000Z" }, now);
  assert.equal(replay.reason, "replay");
  const future = decideMileage(
    previous,
    { lat: 27.801, lng: -97.4, accuracy: 8, timestamp: "2026-12-20T12:06:00.000Z" },
    now,
  );
  assert.equal(future.reason, "future");
  const jump = decideMileage(
    previous,
    { lat: 27.86, lng: -97.4, accuracy: 8, timestamp: "2026-12-20T12:10:00.000Z" },
    Date.parse("2026-12-20T12:10:00.000Z"),
  );
  assert.equal(jump.reason, "jump");
  const speed = decideMileage(
    previous,
    { lat: 27.83, lng: -97.4, accuracy: 8, timestamp: "2026-12-20T11:59:20.000Z" },
    now,
  );
  assert.equal(speed.reason, "speed");
  assert.equal(timestampTooFarInFuture("2026-12-20T12:06:00.000Z", now), true);
  assert.equal(normalizeTimestamp("2026-12-20T12:00:00.000Z"), "2026-12-20T12:00:00.000Z");
});

test("a >5 km jump re-anchors mileage and the next normal ping counts again", () => {
  const first = { lat: 27.8, lng: -97.4, accuracy: 8, timestamp: "2026-12-20T12:00:00.000Z" };
  const jump = { lat: 27.86, lng: -97.4, accuracy: 8, timestamp: "2026-12-20T12:10:00.000Z" };
  const resume = { lat: 27.87, lng: -97.4, accuracy: 8, timestamp: "2026-12-20T12:20:00.000Z" };
  const started = nextMileageState(null, first, 0, Date.parse(first.timestamp));
  assert.equal(started.addedMiles, 0);
  const jumped = nextMileageState(started.anchor, jump, started.tripMiles, Date.parse(jump.timestamp));
  assert.equal(jumped.decision.reason, "jump");
  assert.equal(jumped.addedMiles, 0);
  assert.equal(jumped.reanchored, true);
  assert.equal(jumped.anchor?.lat, 27.86);
  assert.equal(jumped.anchor?.timestamp, jump.timestamp);
  const continued = nextMileageState(jumped.anchor, resume, jumped.tripMiles, Date.parse(resume.timestamp));
  assert.equal(continued.decision.accepted, true);
  assert.ok(continued.addedMiles > 0.5);
  const replay = nextMileageState(continued.anchor, resume, continued.tripMiles, Date.parse(resume.timestamp));
  assert.equal(replay.decision.reason, "replay");
  assert.equal(replay.reanchored, false);
  assert.equal(replay.anchor?.timestamp, resume.timestamp);
});

test("refreshFuel keeps the server GPS profile instead of stale local state", () => {
  const server = { ...DEFAULT_FUEL_PROFILE, odometerMiles: 176210, gallonsOverride: 13.2, updatedAt: "2026-12-20T12:00:00.000Z" };
  const local = { ...DEFAULT_FUEL_PROFILE, odometerMiles: 176197, gallonsOverride: 14.5, updatedAt: "2026-12-20T13:00:00.000Z" };
  const chosen = chooseRefreshFuelProfile(server);
  assert.notEqual(local.odometerMiles, chosen.odometerMiles);
  assert.equal(chosen.odometerMiles, 176210);
  assert.equal(chosen.gallonsOverride, 13.2);
});

test("bridge URL rules allow local and Tailscale HTTP and require HTTPS elsewhere", () => {
  const script = `
import importlib.util
spec = importlib.util.spec_from_file_location("bridge", "scripts/jtl-laptop-bridge.py")
bridge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)
assert bridge.url_allowed("http://127.0.0.1:3000")
assert bridge.url_allowed("http://localhost:3000")
assert bridge.url_allowed("http://100.104.158.30:3000")
assert bridge.url_allowed("http://jtl-laptop.ts.net")
assert bridge.url_allowed("https://street-atlas.apps.grok.bot")
assert not bridge.url_allowed("http://street-atlas.apps.grok.bot")
assert not bridge.url_allowed("http://example.com")
print("ok")
`;
  const result = spawnSync("python3", ["-c", script], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /ok/);
});

test("bridge first run starts at EOF and caps the retry queue", () => {
  const script = `
import importlib.util, json, tempfile
from pathlib import Path
spec = importlib.util.spec_from_file_location("bridge", "scripts/jtl-laptop-bridge.py")
bridge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)
with tempfile.TemporaryDirectory() as tmp:
    pings = Path(tmp) / "pings.jsonl"
    state = Path(tmp) / "pings.jsonl.bridge-state.json"
    pings.write_text('{"lat":1}\\n{"lat":2}\\n', encoding="utf-8")
    fresh = bridge.load_state(state, pings)
    assert fresh["offset"] == pings.stat().st_size
    assert fresh["retry"] == []
    state.write_text("{not-json", encoding="utf-8")
    corrupt = bridge.load_state(state, pings)
    assert corrupt["offset"] == pings.stat().st_size
    retry = [{"n": i} for i in range(520)]
    capped = bridge.cap_retry(retry)
    assert len(capped) == 500
    assert capped[0]["n"] == 20
    assert capped[-1]["n"] == 519
print("ok")
`;
  const result = spawnSync("python3", ["-c", script], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /ok/);
});

test("OwnTracks ingest parser accepts a location object or batch and ignores other types", () => {
  const single = parseOwnTracksPayload({
    _type: "location",
    tid: "justin-s26fe",
    lat: 27.8,
    lon: -97.4,
    acc: 12,
    tst: 1760000000,
  });
  assert.equal(single.ok, true);
  if (single.ok) assert.equal(single.pings[0]?.deviceId, "justin-s26fe");
  const batch = parseOwnTracksPayload([
    { _type: "location", tid: "justin-s26fe", lat: 27.8, lon: -97.4 },
    { _type: "transition", event: "enter" },
  ]);
  assert.equal(batch.ok, true);
  if (batch.ok) {
    assert.equal(batch.pings.length, 1);
    assert.equal(batch.ignored, 1);
  }
});
