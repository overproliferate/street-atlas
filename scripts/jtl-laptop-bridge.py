#!/usr/bin/env python3
"""Forward accepted OwnTracks pings from JTL-Laptop to Street Atlas.

Uses only the Python standard library. Configure with environment variables:

  STREET_ATLAS_URL            Base URL, e.g. http://127.0.0.1:3000
                              or https://street-atlas.apps.grok.bot
  STREET_ATLAS_DEVICE_TOKEN   Pairing token issued after allowlist approval
  OWNTRACKS_PINGS_PATH        Optional path to pings.jsonl
  STREET_ATLAS_DEVICE_ID      Optional fallback device id

The token is sent only in the X-Device-Token header. It is never placed in
the query string.
"""

from __future__ import annotations

import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path


DEFAULT_PINGS = Path(
    os.environ.get(
        "OWNTRACKS_PINGS_PATH",
        r"C:\Users\jtluj\owntracks-receiver\pings.jsonl"
        if os.name == "nt"
        else "./pings.jsonl",
    )
)
INGEST_PATH = "/api/owntracks/ingest"
POLL_SECONDS = 2.0
MAX_BATCH = 20


def env(name: str) -> str:
    return os.environ.get(name, "").strip()


def atlas_url() -> str:
    base = env("STREET_ATLAS_URL").rstrip("/")
    if not base:
        raise SystemExit("Set STREET_ATLAS_URL to the Street Atlas base URL.")
    return base + INGEST_PATH


def device_token() -> str:
    token = env("STREET_ATLAS_DEVICE_TOKEN")
    if not token:
        raise SystemExit("Set STREET_ATLAS_DEVICE_TOKEN to the approved pairing token.")
    return token


def normalize_payload(raw: object) -> list[dict]:
    if isinstance(raw, list):
        rows = raw
    elif isinstance(raw, dict):
        rows = [raw]
    else:
        return []
    payloads: list[dict] = []
    fallback_id = env("STREET_ATLAS_DEVICE_ID")
    for row in rows:
        if not isinstance(row, dict):
            continue
        item = dict(row)
        if item.get("_type") not in (None, "location"):
            continue
        if not item.get("tid") and not item.get("deviceId") and fallback_id:
            item["tid"] = fallback_id
        if "lat" in item and ("lon" in item or "lng" in item):
            payloads.append(item)
    return payloads


def post_payload(payload: object) -> tuple[int, str]:
    body = json.dumps(payload).encode("utf-8")
    request = urllib.request.Request(
        atlas_url(),
        data=body,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
            "X-Device-Token": device_token(),
            "User-Agent": "StreetAtlasJtlLaptopBridge/2.1",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            return response.status, response.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", "replace")
        return error.code, detail
    except urllib.error.URLError as error:
        return 0, str(error.reason)


def read_new_lines(path: Path, offset: int) -> tuple[list[str], int]:
    if not path.exists():
        return [], offset
    with path.open("r", encoding="utf-8") as handle:
        handle.seek(offset)
        lines = handle.readlines()
        return lines, handle.tell()


def parse_line(line: str) -> object | None:
    text = line.strip()
    if not text:
        return None
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        return None


def forward_payloads(payloads: list[dict]) -> None:
    for index in range(0, len(payloads), MAX_BATCH):
        batch = payloads[index : index + MAX_BATCH]
        status, body = post_payload(batch if len(batch) > 1 else batch[0])
        if status == 200:
            print(f"forwarded {len(batch)} ping(s)", flush=True)
            continue
        if status == 403:
            print("device is pending, unknown, or revoked; approve it in Street Atlas", flush=True)
            continue
        if status == 401:
            print("pairing token was rejected", flush=True)
            continue
        print(f"ingest failed ({status}): {body[:200]}", flush=True)


def follow(path: Path) -> None:
    print(f"watching {path}", flush=True)
    print(f"forwarding to {atlas_url()}", flush=True)
    offset = path.stat().st_size if path.exists() else 0
    while True:
        lines, offset = read_new_lines(path, offset)
        payloads: list[dict] = []
        for line in lines:
            parsed = parse_line(line)
            if parsed is not None:
                payloads.extend(normalize_payload(parsed))
        if payloads:
            forward_payloads(payloads)
        time.sleep(POLL_SECONDS)


def replay(path: Path) -> None:
    if not path.exists():
        raise SystemExit(f"pings file not found: {path}")
    payloads: list[dict] = []
    with path.open("r", encoding="utf-8") as handle:
        for line in handle:
            parsed = parse_line(line)
            if parsed is not None:
                payloads.extend(normalize_payload(parsed))
    forward_payloads(payloads)


def main(argv: list[str]) -> None:
    path = DEFAULT_PINGS
    mode = "follow"
    if "--once" in argv:
        mode = "once"
    for arg in argv:
        if arg.startswith("--file="):
            path = Path(arg.split("=", 1)[1])
    if mode == "once":
        replay(path)
        return
    follow(path)


if __name__ == "__main__":
    main(sys.argv[1:])
