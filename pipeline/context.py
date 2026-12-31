"""Everything around the roads -> data/base.json, rail.json, towns.json, homes.json, bridges.json

base     state outlines (Census), reservoirs with the year the dam was finished (USGS and Corps of Engineers, already cut out
         for github.com/bahretc/old-maps, whose lakes folder fetch.py copies)
rail     railroads by the date of the first map that shows them running (Jeremy Atack, 1826-1911)
towns    the 550 towns with the year they incorporated (NCDOT), and head counts 1790-2020 (Census, Stanford CESTA, NCDOT)
homes    one dot for every 40 homes standing today, by the decade they were built (Census ACS, table B25034)
bridges  bridges and large culverts by the year built (FHWA National Bridge Inventory)
"""
import collections
import csv
import json
import re

import geopandas as gpd
import numpy as np
import pandas as pd
import pyogrio
import shapely
from pyproj import Transformer

from common import COUNTIES, CRS, RAW, hilbert, pack, steps, write

BOX = shapely.box(-2400000, -2800000, 5600000, 3600000)  # far past the state, so a tall phone screen has something to show
TO = Transformer.from_crs(4326, CRS, always_xy=True)
PER = 40  # homes a dot
rng = np.random.default_rng(37)


def rings(geom, small=0):
    return [pack(shapely.get_coordinates(r)) for p in shapely.get_parts(geom) if p.geom_type == "Polygon" and p.area > small
            for r in shapely.get_rings(p)]


def base():
    s = gpd.read_file(RAW / "cb" / "cb_2024_us_state_500k.shp").to_crs(CRS)
    nc = shapely.make_valid(shapely.simplify(s[s.STUSPS == "NC"].geometry.iloc[0], 160))
    near = s[(s.STUSPS != "NC") & s.intersects(BOX)]
    states = {}
    for code, geom in zip(near.STUSPS, near.geometry):
        # neighbours are drawn first and roughly; they reach a little way in under North Carolina so no gap shows at the line
        geom = shapely.make_valid(shapely.simplify(geom, 3000)).intersection(BOX)
        geom = shapely.unary_union([geom, geom.buffer(6000).intersection(nc)])
        r = rings(geom, 6e8)
        if r:
            states[code] = r
    lakes = []
    folder = RAW / "lakes"
    names = {5126838: "High Rock Lake", 6259956: "Blewett Falls Lake", 2300042: "Falls Lake", 2764219: "Jordan Lake", 2271721: "Kerr Lake",
             3827570: "Harris Lake", 3386549: "W. Kerr Scott Reservoir", 931534: "Lookout Shoals Lake",
             2734310: "Hiwassee Lake"}
    for i, n, y, w, so, e, no in json.load(open(folder / "index.json")):
        if not (e > -84.4 and w < -75.3 and no > 33.8 and so < 36.75):
            continue
        parts = []
        for a in json.load(open(folder / f"{i}.json")):
            xy = np.cumsum(np.array(a, float).reshape(-1, 2), axis=0) / 5e4
            x, yy = TO.transform(xy[:, 0], xy[:, 1])
            parts.append(np.column_stack([x, yy]))
        poly = shapely.Polygon()
        for p in sorted((shapely.make_valid(shapely.Polygon(p)) for p in parts if len(p) > 3), key=lambda p: -p.area):
            poly = poly.symmetric_difference(p)  # shore first, then islands
        poly = shapely.make_valid(shapely.simplify(poly, 120))
        if poly.area < 1.2e7:
            continue
        c = shapely.get_coordinates(shapely.centroid(poly))[0]
        lakes.append({"n": names.get(int(i), n or ""), "y": y, "at": [round(float(c[0])), round(float(c[1]))], "a": round(poly.area / 43560), "g": rings(poly, 3e6)})
    lakes.sort(key=lambda k: -k["a"])
    print([(k["n"], k["y"], k["a"]) for k in lakes][:14])
    write("base.json", {"nc": rings(nc, 2e6), "states": states, "lakes": lakes})


def rail():
    r = gpd.read_file(RAW / "atack" / "RR1826-1911Modified103123.shp").to_crs(CRS)
    nc = gpd.read_file(RAW / "cb" / "cb_2024_us_state_500k.shp")
    nc = nc[nc.STUSPS == "NC"].to_crs(CRS).geometry.iloc[0]
    r = r[r.intersects(nc)]
    r = r.assign(geometry=r.intersection(nc))
    r["RRname"] = r.RRname.fillna("").str.replace("Wlimington", "Wilmington")
    out = []
    for (y, n), q in r.groupby(["InOpBy", "RRname"]):
        y = min(int(y), 1911)
        for line in shapely.get_parts(shapely.line_merge(shapely.multilinestrings(
                [p for g in q.geometry for p in shapely.get_parts(g) if p.geom_type == "LineString"]))):
            if line.length > 300:
                out.append({"y": y, "n": n, "m": round(line.length / 5280, 1), "g": pack(shapely.get_coordinates(shapely.simplify(line, 200)))})
    out = [o for o in out if o["g"]]
    miles = collections.Counter()
    for o in out:
        miles[o["y"]] += o["m"]
    print("rail miles by map date", {k: round(v) for k, v in sorted(miles.items())}, round(sum(miles.values())))
    write("rail.json", out)


def towns():
    m = pyogrio.read_dataframe(RAW / "MunicipalBoundary" / "MunicipalBoundary.gdb").to_crs(CRS)
    pop = {}
    for r in csv.DictReader(open(RAW / "citypop.csv", encoding="utf-8", errors="replace")):
        if r["ST"] == "NC" and r["Place Type"].startswith("Inc"):
            pop[{"longview": "long view", "st. james": "saint james"}.get(r["City"].strip().lower(), r["City"].strip().lower())] = r
    out, unused = [], set(pop)
    for t in m.itertuples():
        n = t.MunicipalBoundaryName.strip()
        c = shapely.get_coordinates(shapely.point_on_surface(max(shapely.get_parts(t.geometry), key=lambda p: p.area)))[0]
        r = pop.get(n.lower())
        p = [0] * 24
        if r:
            unused.discard(n.lower())
            p[:23] = [int(re.sub(r"\D", "", r[str(y)]) or 0) for y in range(1790, 2011, 10)]
            try:  # downtown, where the geocoder put it, if that falls inside or near the town
                x, y = TO.transform(float(r["LON_BING"]), float(r["LAT_BING"]))
                if shapely.distance(t.geometry, shapely.Point(x, y)) < 5000:
                    c = (x, y)
            except ValueError:
                pass
        p[23] = int(t.CensusPopulation)
        out.append({"n": n, "c": t.CountyName1.title().replace("Mcdowell", "McDowell"), "y": int(t.IncorporatedYear), "at": [round(float(c[0])), round(float(c[1]))], "p": p})
    out.sort(key=lambda t: -t["p"][23])
    print(len(out), "towns;", sum(t["y"] == 0 for t in out), "with no incorporation year; not matched:", sorted(unused))
    for t in out:  # trim the zeros off the front: q is the first census with a count
        k = next(i for i, v in enumerate(t["p"]) if v)
        t["q"], t["p"] = 1790 + 10 * k, t["p"][k:]
    write("towns.json", out)


def homes():
    bg = gpd.read_file(RAW / "cb" / "cb_2024_37_bg_500k.shp").to_crs(CRS).set_index("GEOID")
    shares = [(2020, 2024), (2010, 2019), (2000, 2009), (1990, 1999), (1980, 1989), (1970, 1979), (1960, 1969), (1950, 1959), (1940, 1949), (1939, 1939)]
    xs, ys, yr, total, kept = [], [], [], np.zeros(10), np.zeros(10)
    for line in open(RAW / "acs_b25034.dat"):
        if not line.startswith("1500000US37"):
            continue
        f = line.rstrip("\n").split("|")
        geo = f[0][9:]
        n = np.array([max(0, int(v)) for v in f[3::2]][:10])
        total += n
        want = n / PER
        dots = (np.floor(want) + (rng.random(10) < want - np.floor(want))).astype(int)
        kept += dots * PER
        k = int(dots.sum())
        if not k or geo not in bg.index:
            continue
        poly = bg.geometry[geo]
        shapely.prepare(poly)
        x0, y0, x1, y1 = poly.bounds
        got = np.empty((0, 2))
        while len(got) < k:
            p = np.column_stack([rng.uniform(x0, x1, k * 4 + 20), rng.uniform(y0, y1, k * 4 + 20)])
            got = np.vstack([got, p[shapely.contains_xy(poly, p[:, 0], p[:, 1])]])
        got = got[rng.permutation(len(got))[:k]]
        i = 0
        for (a, b), d in zip(shares, dots):
            xs += got[i:i + d, 0].tolist()
            ys += got[i:i + d, 1].tolist()
            yr += rng.integers(a, b + 1, d).tolist()
            i += d
    print("homes by decade, table:", total.astype(int).tolist(), int(total.sum()), "| as dots:", kept.astype(int).tolist(), len(xs))
    order = np.argsort([hilbert(int(x / 800), int((y + 60000) / 400)) for x, y in zip(xs, ys)])
    xy = np.column_stack([xs, ys])[order]
    write("homes.json", {"per": PER, "g": pack2(xy), "y": "".join(chr(yr[i] - 1939 + 40) for i in order)})


def pack2(xy, q=40):
    """Like pack, but every point is kept even when two land on the same spot."""
    from common import num
    out, px, py = [], 0, 0
    for x, y in np.round(xy / q).astype(int).tolist():
        out.append(num(x - px) + num(y - py))
        px, py = x, y
    return "".join(out)


def bridges():
    d = pd.read_csv(RAW / "nbi_nc_2025.txt", dtype=str, encoding="latin-1", quotechar="'", low_memory=False)
    d.columns = [c.strip("'\" ") for c in d.columns]
    d = d[d.RECORD_TYPE_005A.str.strip() == "1"]
    deg = lambda s, k: pd.to_numeric(s.str[:k]) + pd.to_numeric(s.str[k:k + 2]) / 60 + pd.to_numeric(s.str[k + 2:]) / 360000
    la, lo = d.LAT_016.str.strip().str.zfill(8), d.LONG_017.str.strip().str.zfill(9)
    lat, lon = deg(la, 2), -deg(lo, 3)
    y = pd.to_numeric(d.YEAR_BUILT_027, errors="coerce")
    ok = lat.between(33.7, 36.7) & lon.between(-84.4, -75.4) & y.between(1800, 2026)
    print(len(d), "structures,", int(ok.sum()), "with a place and a year; before 1921:", int((y[ok] < 1921).sum()))
    d, lat, lon, y = d[ok], lat[ok], lon[ok], y[ok].astype(int)
    x, yy = TO.transform(lon.to_numpy(), lat.to_numpy())
    order = np.argsort([hilbert(int(a / 800), int((b + 60000) / 400)) for a, b in zip(x, yy)])
    clean = lambda s: re.sub(r"\s+", " ", str(s).strip("'\" ")).strip()
    fix = lambda s: re.sub(r"\b(Us|Nc|Sr|I|Ns|Csx|Ne|Nw|Sw|Se)(?=[-\d ]|$)", lambda m: m.group().upper(), clean(s).title()).replace("'S", "'s")
    on = [fix(v) for v in d.FACILITY_CARRIED_007]
    over = [fix(v) for v in d.FEATURES_DESC_006A]
    ft = pd.to_numeric(d.STRUCTURE_LEN_MT_049, errors="coerce").fillna(0) * 3.28084
    xy = np.column_stack([x, yy])[order]
    write("bridges.json", {"g": pack2(xy, 20), "y": steps([int(y.iloc[i]) for i in order]), "on": [on[i] for i in order], "over": [over[i] for i in order],
                           "len": [int(round(ft.iloc[i])) for i in order]})
    dec = collections.Counter(int(v) // 10 * 10 for v in y)
    print("by decade", dict(sorted(dec.items())))


if __name__ == "__main__":
    base()
    rail()
    towns()
    homes()
    bridges()
