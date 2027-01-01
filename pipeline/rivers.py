"""The bigger rivers -> data/rivers.json, so that an old ferry or a bridge has something to cross

Lines from the USGS National Hydrography Dataset, by name, and about how wide each stretch is from the Census water areas.
Most of the sounds and river mouths are in base.json already, as part of the shoreline. The ones that are not, such as the
Cape Fear below Wilmington, go in here as shapes. So do no lakes: those are in base.json too, from the year of the dam.

    python pipeline/rivers.py
"""
import collections
import json
import subprocess
import time
import urllib.parse

import geopandas as gpd
import numpy as np
import pandas as pd
import shapely
import shapely.ops

from common import CRS, DATA, RAW, pack, unpack, write

ASK = "https://hydro.nationalmap.gov/arcgis/rest/services/nhd/MapServer/4/query"  # the 1:100,000 lines
RIVERS = ["Roanoke River", "Chowan River", "Meherrin River", "Cashie River", "Wiccacon River", "Pasquotank River", "Perquimans River", "Scuppernong River", "Alligator River", "Pungo River", "Tar River", "Pamlico River", "Neuse River",
          "Trent River", "Contentnea Creek", "White Oak River", "New River", "North Fork New River", "South Fork New River", "Cape Fear River", "Northeast Cape Fear River", "Brunswick River", "South River", "Black River", "Waccamaw River", "Lumber River", "Deep River", "Haw River",
          "Pee Dee River", "Yadkin River", "South Yadkin River", "Rocky River", "Catawba River", "South Fork Catawba River", "Broad River", "French Broad River", "Little Tennessee River", "Tuckasegee River", "Hiwassee River", "Nantahala River",
          "Pigeon River", "Watauga River", "Nolichucky River", "North Toe River", "Dan River", "Eno River", "Goose Creek"]
NEAR = {"Goose Creek": (2600000, 560000, 2760000, 680000), "Rocky River": (1480000, 440000, 1760000, 640000)}  # there are others by these names
WIDE = [100, 180, 300, 450, 700, 1100]  # feet, one of these for each stretch
DAMMED = 300  # feet, for a river now under a lake: the width it has above and below
MOUTH = 900  # feet: from here on a river is drawn as a shape


def fetch(name):
    p = RAW / "rivers" / f"{name.replace(' ', '_')}.json"
    if not p.exists():
        p.parent.mkdir(exist_ok=True)
        rows = []
        while True:
            ask = urllib.parse.urlencode({"where": f"gnis_name='{name}'", "geometry": "-84.4,33.8,-75.4,36.62", "geometryType": "esriGeometryEnvelope", "inSR": 4326, "outSR": CRS, "outFields": "gnis_name,ftype", "returnGeometry": "true",
                                          "maxAllowableOffset": 25, "geometryPrecision": 0, "orderByFields": "objectid", "resultOffset": len(rows), "resultRecordCount": 1000, "f": "json"})
            page = json.loads(subprocess.run(["curl", "-sSf", "--max-time", "180", "-A", "nc-road-history-build/1.0", f"{ASK}?{ask}"], capture_output=True, check=True).stdout)
            rows += page.get("features", [])
            if len(page.get("features", [])) < 1000:
                break
            time.sleep(.5)
        p.write_text(json.dumps(rows))
        time.sleep(.5)
        print("got ", name, len(rows), flush=True)
    return [shapely.LineString(q) for r in json.loads(p.read_text()) for q in r["geometry"]["paths"] if len(q) > 1]


def main():
    state = gpd.read_file(next((RAW / "cb").glob("cb_*_us_state_500k.shp")), where="STATEFP = '37'").to_crs(CRS).geometry.iloc[0].buffer(1500)
    area = pd.concat([gpd.read_file(f"zip://{f}", columns=["FULLNAME"]).to_crs(CRS) for f in sorted((RAW / "water").glob("*_areawater.zip"))]).geometry.to_numpy()
    tree = shapely.STRtree(area)
    base = json.loads((DATA / "base.json").read_text(encoding="utf-8"))
    poly = lambda rings: shapely.make_valid(shapely.build_area(shapely.GeometryCollection([shapely.LinearRing(q) for q in (unpack(g, 20) for g in rings) if len(q) > 3])))
    land, lakes = poly(base["nc"]), shapely.union_all([poly(k["g"]) for k in base["lakes"]])
    shapely.prepare(land)
    shapely.prepare(lakes)
    out, miles, mouth = [], collections.Counter(), set()
    for k, name in enumerate(RIVERS):
        lines = [q for q in fetch(name) if name not in NEAR or shapely.box(*NEAR[name]).contains(q)]
        whole = shapely.line_merge(shapely.union_all([shapely.intersection(q, state) for q in lines]))
        for line in shapely.get_parts(whole):
            if line.geom_type != "LineString" or line.length < 2500:
                continue
            at = shapely.points([line.interpolate(s).coords[0] for s in np.arange(0, line.length, 700)])
            far = np.zeros(len(at))
            for i, j in zip(*tree.query(at, predicate="within")):
                far[i] = max(far[i], 2 * shapely.distance(area[j].boundary, at[i]))
                if far[i] > MOUTH and shapely.contains(land, at[i]) and not shapely.dwithin(lakes, at[i], 600):
                    mouth.add(int(j))
            far[shapely.dwithin(lakes, at, 400)] = DAMMED
            far = np.array([np.median(far[max(0, i - 7):i + 8]) for i in range(len(far))])
            kind = np.array([min(range(len(WIDE)), key=lambda c: abs(np.log(max(60, v) / WIDE[c]))) for v in far])
            start = 0
            for i in range(1, len(kind) + 1):  # a new stretch where the width changes for good
                if i == len(kind) or (kind[i] != kind[start] and i - start > 12 and np.all(kind[i:i + 8] != kind[start])):
                    part = shapely.ops.substring(line, start * 700, line.length if i == len(kind) else i * 700)
                    if part.length > 300:
                        out.append([k, WIDE[int(np.median(kind[start:i]))], pack(shapely.get_coordinates(shapely.simplify(part, 70)), 20)])
                        miles[name] += part.length / 5280
                    start = i
    wide = shapely.union_all(area[sorted(mouth)]).buffer(30).buffer(-30)  # with the small creeks beside them, and without the seams between counties
    wide = shapely.difference(shapely.intersection(wide, state), lakes)
    rings = [pack(shapely.get_coordinates(r), 20) for g in shapely.get_parts(shapely.simplify(wide, 90)) if g.geom_type == "Polygon" and g.area > 4e6 for r in (g.exterior, *(h for h in g.interiors if shapely.Polygon(h).area > 1.2e6))]
    write("rivers.json", {"names": RIVERS, "list": out, "wide": rings})
    print(f"{len(rings)} shapes, {wide.area / 27878400:,.0f} square miles")
    print(f"{len(out)} stretches, {sum(miles.values()):,.0f} miles:", ", ".join(f"{n} {m:.0f}" for n, m in miles.most_common()))


if __name__ == "__main__":
    main()
