const base = process.env.SMOKE_BASE_URL ?? "http://127.0.0.1:3000";
const apiKey = process.env.STREET_ATLAS_API_KEY ?? "smoke-test-key";

async function request(path, options = {}) {
  const response = await fetch(`${base}${path}`, options);
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: response.status, json, text, headers: response.headers };
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const results = [];

async function check(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`ok  ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error: error instanceof Error ? error.message : String(error) });
    console.error(`fail  ${name}: ${error instanceof Error ? error.message : error}`);
  }
}

await check("query-string API key is rejected", async () => {
  const response = await request("/api/devices?key=" + encodeURIComponent(apiKey));
  assert(response.status === 401, `expected 401, got ${response.status}`);
});

await check("header API key is accepted", async () => {
  const response = await request("/api/devices", {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  assert(response.status === 200, `expected 200, got ${response.status}`);
});

await check("unknown ingest device is 403 and write-only", async () => {
  const response = await request("/api/owntracks/ingest", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      _type: "location",
      tid: "unknown-smoke-device",
      lat: 27.8006123,
      lon: -97.3964789,
      acc: 10,
    }),
  });
  assert(response.status === 403, `expected 403, got ${response.status}`);
  assert(response.text === "[]", `expected [], got ${response.text}`);
  assert(response.headers.get("x-robots-tag") === "noindex, nofollow", "missing robots header");
});

let pairingToken = "";

await check("pending device can be approved", async () => {
  const response = await request("/api/devices/allowlist", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ deviceId: "justin-s26fe", action: "approve", name: "Justin's Galaxy S26 FE" }),
  });
  assert(response.status === 200, `expected 200, got ${response.status} ${response.text}`);
  pairingToken = response.json?.token ?? "";
  assert(pairingToken.length > 10, "approval did not return a pairing token");
});

await check("approved ingest without token is 401", async () => {
  const response = await request("/api/owntracks/ingest", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      _type: "location",
      tid: "justin-s26fe",
      lat: 27.8,
      lon: -97.4,
      acc: 8,
    }),
  });
  assert(response.status === 401, `expected 401, got ${response.status}`);
  assert(response.text === "[]", `expected [], got ${response.text}`);
});

await check("approved ingest with header token is 200 and write-only", async () => {
  const first = await request("/api/owntracks/ingest", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Device-Token": pairingToken,
    },
    body: JSON.stringify({
      _type: "location",
      tid: "justin-s26fe",
      lat: 27.8,
      lon: -97.4,
      acc: 8,
      tst: Math.floor(Date.now() / 1000),
    }),
  });
  assert(first.status === 200, `expected 200, got ${first.status} ${first.text}`);
  assert(first.text === "[]", `expected [], got ${first.text}`);

  const second = await request("/api/owntracks/ingest", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Device-Token": pairingToken,
    },
    body: JSON.stringify([
      {
        _type: "location",
        tid: "justin-s26fe",
        lat: 27.82,
        lon: -97.4,
        acc: 8,
        tst: Math.floor(Date.now() / 1000) + 30,
      },
    ]),
  });
  assert(second.status === 200, `expected 200, got ${second.status} ${second.text}`);
});

await check("GPS mileage and tank deduction ran", async () => {
  const response = await request("/api/fuel/mileage", {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  assert(response.status === 200, `expected 200, got ${response.status}`);
  assert((response.json?.mileage?.todayMiles ?? 0) > 0.5, "expected GPS miles to increase");
  assert((response.json?.profile?.tankPercent ?? 100) < 100, "expected tank deduction");
});

await check("fill-up calibrates MPG", async () => {
  const response = await request("/api/fuel/fillups", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      gallons: 2,
      milesSince: 50,
      fullTank: true,
      stationName: "Smoke Station",
      pricePerGallon: 3.5,
    }),
  });
  assert(response.status === 201, `expected 201, got ${response.status} ${response.text}`);
  assert(response.json?.fillUp?.computedMpg === 25, `expected 25 MPG, got ${response.json?.fillUp?.computedMpg}`);
});

await check("search rate limit ignores spoofed leftmost X-Forwarded-For", async () => {
  let limited = false;
  for (let i = 0; i < 45; i += 1) {
    const response = await request(`/api/search?q=corpus`, {
      headers: { "X-Forwarded-For": `203.0.113.${i}` },
    });
    if (response.status === 429) {
      limited = true;
      break;
    }
  }
  assert(limited, "spoofed X-Forwarded-For bypassed the search rate limit");
});

await check("robots.txt disallows the private app", async () => {
  const response = await request("/robots.txt");
  assert(response.status === 200, `expected 200, got ${response.status}`);
  assert(String(response.text).includes("Disallow: /"), `robots.txt was ${response.text}`);
});

await request("/api/fuel/fillups", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  },
  body: JSON.stringify({ resetMpg: true }),
});
await request("/api/fuel/mileage", {
  method: "PUT",
  headers: {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  },
  body: JSON.stringify({
    odometerMiles: 176197,
    gallonsOverride: 14.5,
    tankPercent: (14.5 / 18.5) * 100,
  }),
});

const failed = results.filter((row) => !row.ok);
console.log(`\n${results.length - failed.length}/${results.length} smoke checks passed`);
if (failed.length) process.exit(1);
