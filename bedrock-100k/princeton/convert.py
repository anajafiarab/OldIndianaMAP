import shapefile
import json

sf = shapefile.Reader("GM_MapUnitPolys.shp")

features = []
for shape_rec in sf.iterShapeRecords():
    geom = shape_rec.shape
    props = dict(zip([f[0] for f in sf.fields[1:]], shape_rec.record))
    
    if geom.shapeType == 5:  # Polygon
        rings = []
        start = 0
        parts = list(geom.parts)[1:] + [len(geom.points)]
        for end in parts:
            ring = geom.points[start:end]
            rings.append(ring)
            start = end
        geometry = {"type": "Polygon", "coordinates": rings}
    else:
        continue
    
    features.append({
        "type": "Feature",
        "geometry": geometry,
        "properties": props
    })

geojson = {
    "type": "FeatureCollection",
    "features": features
}

with open("princeton_units_raw.geojson", "w") as f:
    json.dump(geojson, f)

print(f"Wrote {len(features)} features")