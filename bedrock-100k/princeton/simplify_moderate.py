import json
from shapely.geometry import shape, mapping

with open("princeton_units_joined.geojson") as f:
    data = json.load(f)

for feature in data["features"]:
    geom = shape(feature["geometry"])
    # ~20–30 m tolerance — keeps most detail at county-scale zoom
    simple = geom.simplify(0.00025, preserve_topology=True)
    feature["geometry"] = mapping(simple)

with open("princeton_units_reduced.geojson", "w") as f:
    json.dump(data, f)

print("Done")