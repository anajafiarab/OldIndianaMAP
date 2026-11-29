import json
import csv

# Load descriptions
desc = {}
with open("DescriptionOfMapUnits.csv") as f:
    reader = csv.DictReader(f)
    for row in reader:
        # Most GeMS files use MapUnit as the key
        key = row.get("MapUnit") or row.get("mapunit") or list(row.values())[0]
        desc[key] = {
            "name": row.get("Name") or row.get("name") or "",
            "description": row.get("Description") or row.get("description") or "",
            "age": row.get("Age") or row.get("age") or ""
        }

# Load GeoJSON
with open("princeton_units.geojson") as f:
    data = json.load(f)

# Join
joined = 0
for feature in data["features"]:
    unit = feature["properties"].get("MapUnit") or feature["properties"].get("mapunit")
    if unit and unit in desc:
        feature["properties"]["unit_name"] = desc[unit]["name"]
        feature["properties"]["description"] = desc[unit]["description"]
        feature["properties"]["age"] = desc[unit]["age"]
        joined += 1

with open("princeton_units_joined.geojson", "w") as f:
    json.dump(data, f)

print(f"Joined descriptions onto {joined} of {len(data['features'])} features")