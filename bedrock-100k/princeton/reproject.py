import json
import utm

with open("princeton_units_raw.geojson") as f:
    data = json.load(f)

for feature in data["features"]:
    if feature["geometry"]["type"] == "Polygon":
        new_rings = []
        for ring in feature["geometry"]["coordinates"]:
            new_ring = []
            for x, y in ring:
                lat, lon = utm.to_latlon(x, y, 16, northern=True)
                new_ring.append([lon, lat])
            new_rings.append(new_ring)
        feature["geometry"]["coordinates"] = new_rings

with open("princeton_units.geojson", "w") as f:
    json.dump(data, f)

print("Reprojected to princeton_units.geojson")