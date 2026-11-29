#!/usr/bin/env python3
"""
Download Surficial Geology MM49 (Gray 1989) from the IGWS ArcGIS service
and save a static GeoJSON for self-hosting.

Usage:
  python3 fetch_mm49.py

Requires: requests (pip install requests)
"""

import json
import time
import requests
from pathlib import Path

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------
BASE = "https://portal.igs.indiana.edu/arcgis/rest/services/Surficial_Geol_MM49_IN/FeatureServer/0/query"
OUT_FILE = Path("mm49_surficial.geojson")
PAGE_SIZE = 1000          # service max is usually 2000; 1000 is safer
TIMEOUT = 90              # seconds per request
MAX_RETRIES = 3
SLEEP_BETWEEN = 0.5       # be polite

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def fetch_page(offset: int) -> dict:
    params = {
        "where": "1=1",
        "outFields": "*",
        "f": "geojson",
        "outSR": "4326",
        "returnGeometry": "true",
        "resultOffset": offset,
        "resultRecordCount": PAGE_SIZE,
    }
    for attempt in range(1, MAX_RETRIES + 1):
        try:
            r = requests.get(BASE, params=params, timeout=TIMEOUT)
            r.raise_for_status()
            return r.json()
        except Exception as e:
            print(f"  attempt {attempt}/{MAX_RETRIES} failed: {e}")
            if attempt == MAX_RETRIES:
                raise
            time.sleep(2 * attempt)
    return {}

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
def main():
    all_features = []
    offset = 0
    print("Fetching MM49 Surficial Geology…")

    while True:
        print(f"  offset {offset}…", end=" ", flush=True)
        data = fetch_page(offset)

        features = data.get("features") or []
        print(f"got {len(features)}")

        if not features:
            break

        all_features.extend(features)
        offset += len(features)

        # stop conditions
        if len(features) < PAGE_SIZE:
            break
        if data.get("exceededTransferLimit") is False:
            break

        time.sleep(SLEEP_BETWEEN)

    if not all_features:
        print("No features returned. Service may be down.")
        return

    # Build a clean FeatureCollection
    fc = {
        "type": "FeatureCollection",
        "features": all_features,
        "metadata": {
            "source": "Indiana Geological & Water Survey",
            "map": "Quaternary Geologic Map of Indiana (Gray, 1989) — MM49",
            "service": BASE,
            "feature_count": len(all_features),
            "crs": "EPSG:4326",
        },
    }

    OUT_FILE.write_text(json.dumps(fc, separators=(",", ":")))
    size_mb = OUT_FILE.stat().st_size / 1_000_000
    print(f"\nWrote {len(all_features)} features → {OUT_FILE} ({size_mb:.1f} MB)")

if __name__ == "__main__":
    main()
