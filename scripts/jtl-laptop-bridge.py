#!/usr/bin/env python3
"""Forward accepted OwnTracks pings from JTL-Laptop to Street Atlas.

Uses only the Python standard library. Configure with environment variables:

  STREET_ATLAS_URL            Base URL, e.g. http://127.0.0.1:3000
                              or https://street-atlas.apps.grok.bot
  STREET_ATLAS_DEVICE_TOKEN   Pairing token issued after allowlist approval
  OWNTRACKS_PINGS_PATH        Optional path to pings.jsonl
  STREET_ATLAS_DEVICE_ID      Optional fallback device id
  STREET_ATLAS_BRIDGE_STATE   Optional cursor/retry state path

The token is sent only in the X-Device-Token header. It is never placed in
the query string. HTTP is allowed only for localhost and Tailscale hosts.
"""

from __future__ import annotations

import ipaddress
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urlparse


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
MAX_RETRY = 500
TAILSCALE_NET = ipaddress.ip_network("100.64.0.0/10")


def env(name: str) -> str:
    return os.environ.get(name, "").strip()


def atlas_base_url() -> str:
    base = env("STREET_ATLAS_URL").rstrip("/")
    if not base:
        raise SystemExit("Set STREET_ATLAS_URL to the Street Atlas base URL.")
    if not url_allowed(base):
        raise SystemExit(
            "STREET_ATLAS_URL must be https://, or http:// only for localhost, "
            "127.0.0.1, ::1, or a Tailscale 100.64.0.0/10 / .ts.net host."
        )
    return base


def atlas_url() -> str:
    return atlas_base_url() + INGEST_PATH


def url_allowed(base: str) -> bool:
    parsed = urlparse(base)
    host = (parsed.hostname or "").strip().lower()
    if parsed.scheme == "https" and host:
        return True
    if parsed.scheme != "http" or not host:
        return False
    if host in {"localhost", "127.0.0.1", "::1"} or host.endswith(".ts.net"):
        return True
    try:
        return ipaddress.ip_address(host) in TAILSCALE_NET
    except ValueError:
        return False


def device_token() -> str:
    token = env("STREET_ATLAS_DEVICE_TOKEN")
    if not token:
        raise SystemExit("Set STREET_ATLAS_DEVICE_TOKEN to the approved pairing token.")
    return token


def state_path(pings: Path) -> Path:
    configured = env("STREET_ATLAS_BRIDGE_STATE")
    if configured:
        return Path(configured)
    return pings.with_name(pings.name + ".bridge-state.json")


def pings_eof(pings: Path | None) -> int:
    if pings is None or not pings.exists():
        return 0
    return pings.stat().st_size


def cap_retry(retry: list) -> list:
    rows = [row for row in retry if isinstance(row, dict)]
    return rows[-MAX_RETRY:]


def load_state(path: Path, pings: Path | None = None) -> dict:
    fresh_offset = pings_eof(pings)
    if not path.exists():
        return {"offset": fresh_offset, "retry": []}
    try:
        parsed = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {"offset": fresh_offset, "retry": []}
    offset = parsed.get("offset", fresh_offset)
    retry = parsed.get("retry", [])
    return {
        "offset": int(offset) if isinstance(offset, int) or str(offset).isdigit() else fresh_offset,
        "retry": cap_retry(retry if isinstance(retry, list) else []),
    }


def save_state(path: Path, offset: int, retry: list) -> None:
    path.write_text(json.dumps({"offset": offset, "retry": cap_retry(retry)}), encoding="utf-8")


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
    size = path.stat().st_size
    if offset > size:
        offset = 0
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


def payloads_from_lines(lines: list[str]) -> list[dict]:
    payloads: list[dict] = []
    for line in lines:
        parsed = parse_line(line)
        if parsed is not None:
            payloads.extend(normalize_payload(parsed))
    return payloads


def forward_payloads(payloads: list[dict]) -> list[dict]:
    failed: list[dict] = []
    for index in range(0, len(payloads), MAX_BATCH):
        batch = payloads[index : index + MAX_BATCH]
        status, body = post_payload(batch if len(batch) > 1 else batch[0])
        if status == 200:
            print(f"forwarded {len(batch)} ping(s)", flush=True)
            continue
        if status == 403:
            print("device is pending, unknown, or revoked; approve it in Street Atlas", flush=True)
            failed.extend(batch)
            continue
        if status == 401:
            print("pairing token was rejected", flush=True)
            failed.extend(batch)
            continue
        print(f"ingest failed ({status}): {body[:200]}", flush=True)
        failed.extend(batch)
    return failed


def drain(path: Path, replay_all: bool = False) -> None:
    cursor = state_path(path)
    state = load_state(cursor, path)
    offset = 0 if replay_all else state["offset"]
    retry = [] if replay_all else cap_retry(state["retry"])
    lines, next_offset = read_new_lines(path, offset)
    payloads = retry + payloads_from_lines(lines)
    if not payloads:
        save_state(cursor, next_offset, [])
        return
    failed = forward_payloads(payloads)
    save_state(cursor, next_offset, failed)


def follow(path: Path) -> None:
    print(f"watching {path}", flush=True)
    print(f"forwarding to {atlas_url()}", flush=True)
    while True:
        drain(path)
        time.sleep(POLL_SECONDS)


def once(path: Path, replay_all: bool) -> None:
    if not path.exists():
        raise SystemExit(f"pings file not found: {path}")
    drain(path, replay_all=replay_all)


def main(argv: list[str]) -> None:
    path = DEFAULT_PINGS
    mode = "follow"
    replay_all = "--replay" in argv
    if "--once" in argv:
        mode = "once"
    for arg in argv:
        if arg.startswith("--file="):
            path = Path(arg.split("=", 1)[1])
    atlas_base_url()
    if mode == "once":
        once(path, replay_all)
        return
    follow(path)


if __name__ == "__main__":
    main(sys.argv[1:])
