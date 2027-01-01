"""The ferries, running and gone -> data/ferries.json, and the stories to read on board -> data/rides.json

What is known about each one is written down in ferries.toml, by hand, with its sources, and the stories are in rides.toml. This puts them on the map:
the state's own lines for its ferries (NCDOT), lines read off old county maps or drawn by eye for the others, and for the
river ferries a line straight across the water at the spot (Census water areas). It also finds the bridge nearest to each
old river ferry today (National Bridge Inventory, already in bridges.json).

    python pipeline/ferries.py          (-v lists what it did with each one)
"""
import json
import math
import re
import sys
import tomllib

import geopandas as gpd
import numpy as np
import pandas as pd
import shapely
import shapely.ops
from pyproj import Transformer

from common import COUNTIES, CRS, DATA, HERE, RAW, pack, steps, undo, unints, unpack, write

TO = Transformer.from_crs(4326, CRS, always_xy=True)
BACK = Transformer.from_crs(CRS, 4326, always_xy=True)
Q = 20
SAY = "-v" in sys.argv
OLDEST = 1850  # where an old ferry goes on the slider when nobody wrote down a year
SURVEY = 1930  # the state mapped every road that year, and most of the old river ferries were gone by then


def curl(s):
    """Straight quotes to the curly ones the rest of the page uses, and a number kept on one line with its route letters."""
    s = re.sub(r"(^|[\s(“])'", r"\1‘", s).replace("'", "’")
    return re.sub(r"\b(NC|US|SR) (?=\d)", r"\1" + "\u00a0", s)


# the lakes that lie over each river today, as the Census writes their names
LAKES = {"Roanoke": "Lk Gaston|Roanoke Rapids Lk|Kerr", "Yadkin": "High Rock Lk|Tuckertown|Badin Lk|W Kerr Scott", "Pee Dee": "Lk Tillery|Blewett Falls|Yadkin Riv", "Haw": "B Everett Jordan",
         "Catawba": "Lk Norman|Lk Hickory|Lookout Shoals|Mountain Island|Lk Wylie|Rhodhiss"}
LEAST = 130  # feet of water to draw where the Census has the river only as a line


def water():
    """The Census's water areas, and its lines for the rivers too narrow to be one: names and shapes, areas first."""
    d = pd.concat([gpd.read_file(f"zip://{f}", columns=["FULLNAME"]).to_crs(CRS) for f in sorted((RAW / "water").glob("*_areawater.zip"))])
    d = d[d.geometry.area > 20000]
    r = pd.concat([gpd.read_file(f"zip://{f}", columns=["FULLNAME"]).to_crs(CRS) for f in sorted((RAW / "wline").glob("*_linearwater.zip"))])
    r = r[r.FULLNAME.fillna("").str.contains(r"Riv$|^Contentnea|^Goose")]
    return pd.concat([d.FULLNAME, r.FULLNAME]).fillna("").to_numpy(), np.r_[d.geometry.to_numpy(), r.geometry.to_numpy()], len(d)


def across(x, y, river, names, shapes, areas, tree, reach=5000, far=26000):
    """The shortest way over the water near a spot, from bank to bank, and how far the water was from the spot."""
    p = shapely.Point(x, y)
    near = [i for i in tree.query(p.buffer(far if river else 9000)) if (river or i < areas) and (not river or re.match(rf"{re.escape(river)}\b", names[i]) or (river in LAKES and re.match(LAKES[river], names[i])))]
    if not near:
        return None
    d = shapely.distance(shapes[near], p)
    j, miss = near[int(d.argmin())], float(d.min())
    home = shapely.Point(x, y) if miss == 0 else shapely.ops.nearest_points(shapes[j], p)[0]
    if j >= areas:  # only a line: a short one square to it
        r = shapes[j]
        t = r.project(home)
        u, v = (np.array(r.interpolate(t + e).coords[0]) for e in (-200, 200))
        w = np.array([u[1] - v[1], v[0] - u[0]])
        w *= LEAST / 2 / max(1e-9, np.hypot(*w))
        m = np.array(home.coords[0])
        return np.array([m - w, m + w]), miss
    all_ = shapely.union_all(shapes[[i for i in tree.query(home.buffer(reach + 1500)) if i < areas]]).buffer(9).buffer(-7)  # the counties each have their half of a river on a county line
    # start from the middle of the channel close by, so that a sliver along the bank does not pass for a river
    g = np.arange(-900, 901, 60)
    spots = np.array([(home.x + a, home.y + b) for a in g for b in g if a * a + b * b < 810000])
    pts = shapely.points(spots)
    inside = shapely.contains(all_, pts)
    if not inside.any():
        return None
    room = np.where(inside, shapely.distance(all_.boundary, pts), -1)
    mid = spots[int((room - .18 * np.hypot(*(spots - [home.x, home.y]).T)).argmax())]
    best = None
    for a in np.linspace(0, math.pi, 72, endpoint=False):
        v = np.array([math.cos(a), math.sin(a)]) * reach
        cut = shapely.LineString([mid - v, mid + v]).intersection(all_)
        part = min(shapely.get_parts(cut), key=lambda k: k.distance(shapely.Point(mid)))
        if best is None or part.length < best.length:
            best = part
    return shapely.get_coordinates(best), miss


def key(s):
    return re.sub(r"[^a-z]", "", re.sub(r"\b(river|riv|rvr|rv|r|creek|crk|cr|lake|lk|north|south|east|west|fork|fk|branch|br|the|of)\b", " ", s.lower().replace(".", " ").replace("-", " ")))


def bridges():
    d = json.loads((DATA / "bridges.json").read_text(encoding="utf-8"))
    return np.array(unpack(d["g"], Q)), undo(d["y"]), d["on"], [key(o) for o in d["over"]], d["over"]


def nearest(xy, water_name, B):
    """The bridge over the same water closest to a spot: [road, year, miles]."""
    at, year, on, over, _ = B
    want = key(water_name)
    d = np.hypot(*(at - xy).T)
    for i in d.argsort()[:400]:
        if d[i] > 16 * 5280:
            break
        if want and (want in over[i] or (over[i] and len(over[i]) > 3 and over[i] in want)) and re.match(r"(I|US|NC|SR)\d", on[i]):
            return [re.sub(r"^(I|US|NC|SR)(\d+).*", lambda m: m[1] + ("-" if m[1] == "I" else " ") + m[2], on[i]), int(year[i]), round(d[i] / 5280, 1)]
    return None


def rides(d, ferries, src):
    """The stories: for each one its title, words, sources and spot, and how far along each ride it comes up, in thousandths."""
    ids, used, rows = {o["id"]: o for o in ferries}, [], []
    cite = lambda ks: [used.index(k) if k in used else (used.append(k), len(used) - 1)[1] for k in ks]
    for s in d["story"]:
        assert set(s["on"]) <= set(d["ends"]) <= set(ids) and all(0 <= v <= 1 for v in s["on"].values()), s["t"]
        r = {"t": curl(s["t"]), "x": curl(s["x"]), "src": cite(s["src"]), "on": {k: round(v * 1000) for k, v in s["on"].items()}}
        if "way" in s:
            r["way"] = {"out": 1, "back": -1}[s["way"]]
        if "at" in s:
            r["at"] = [round(v / Q) for v in TO.transform(*s["at"])]
        if s.get("see"):
            r["see"] = 1
        rows.append(r)
    ends = {k: [curl(w) for w in v] for k, v in d["ends"].items()}
    write("rides.json", {"src": [src[k] for k in used], "ends": ends, "list": rows})
    for k in ends:
        at = sorted(r["on"][k] for r in rows if k in r["on"])
        gap = max(b - a for a, b in zip([0, *at], [*at, 1000]))
        lo = [BACK.transform(*p) for p in (unpack(ids[k]["g"], Q)[0], unpack(ids[k]["g"], Q)[-1])]
        print(f"  {ids[k]['n']}: {len(at)} stories, longest wait {gap / 10:.0f}% of the way, {ends[k][0]} at {lo[0][0]:.3f} {lo[0][1]:.3f}, {ends[k][1]} at {lo[1][0]:.3f} {lo[1][1]:.3f}")
    print(f"{len(rows)} stories, {max(len(r['x']) for r in rows)} letters in the longest")


def main():
    d = tomllib.loads((HERE / "ferries.toml").read_text(encoding="utf-8"))
    ride = tomllib.loads((HERE / "rides.toml").read_text(encoding="utf-8"))
    src = {k: [curl(t), u] for k, (t, u) in {**d["src"], **ride["src"]}.items()}
    assert not set(d["src"]) & set(ride["src"])
    state = {f["properties"]["ROUTE"]: np.array(f["geometry"]["coordinates"]) for f in json.loads((RAW / "ferry" / "routes.json").read_text())["features"]}
    names, shapes, areas = water()
    tree, B = shapely.STRtree(shapes), bridges()
    used, out = [], []
    cite = lambda ks: [used.index(k) if k in used else (used.append(k), len(used) - 1)[1] for k in ks]
    rows = [dict(f) for f in d["ferry"]]
    # the short list of old river ferries
    seen = {f["id"] for f in rows}
    for line in d["old"]["list"].strip().split("\n"):
        name, river, co, spot, flags, road = (p.strip() for p in line.split("|"))
        flags = flags.split()
        i = base = re.sub(r"[^a-z]", "", name.lower().replace(" ferry", "")) + re.sub(r"[^a-z]", "", river.lower())[:4]
        n = 2
        while i in seen:
            i, n = f"{base}{n}", n + 1
        seen.add(i)
        gone = next((int(f) for f in flags if f.isdigit()), SURVEY)
        full = {"Lk Gaston": "Roanoke River", "Lk Tillery": "Pee Dee River", "Badin Lk": "Yadkin River", "Lk Norman": "Catawba River", "Contentnea": "Contentnea Creek", "Goose": "Goose Creek"}.get(river, river + " River")
        rows.append({"id": i, "name": name, "kind": "river", "water": full, "river": river, "k": co.split(", "), "at": [float(v) for v in spot.split()], "about": "a" in flags, "by": gone, "road": road,
                     "src": (["m1833"] if "m" in flags else []) + (["gnis"] if "g" in flags else []) + (["maps"]), "short": True, **({"from": 1833} if "m" in flags else {})})
    for f in rows:
        if "route" in f:
            g = state[f["route"]]
        elif "line" in f:
            g = np.array(f["line"])
        else:
            x, y = TO.transform(*f["at"])
            got = across(x, y, f.get("river", ""), names, shapes, areas, tree)
            if got is None:
                print("no water for", f["id"])
                continue
            g, miss = np.array(got[0]), got[1]
            if SAY or miss > 9000 or not 60 < np.hypot(*(g[-1] - g[0])) < 9000:
                print(f"{f['id']}: {miss:,.0f} ft from the water, {np.hypot(*(g[-1] - g[0])):,.0f} ft across")
        if "route" in f or "line" in f:
            g = np.array(TO.transform(g[:, 0], g[:, 1])).T
            g = shapely.get_coordinates(shapely.simplify(shapely.LineString(g), 60))[:: -1 if f["id"] in ride["flip"] else 1]
        miles = float(np.hypot(*np.diff(g, axis=0).T).sum()) / 5280
        o = {"id": f["id"], "n": curl(f["name"]), "kind": f["kind"], "w": curl(f["water"]), "k": [COUNTIES.index(c) for c in f["k"]], "g": pack(g, Q), "m": round(miles, 2)}
        # the years: from and until for the slider, and the words for the card
        o["a"] = f.get("from", OLDEST)
        last = f.get("by", 0) - 1 if "by" in f else f.get("to", 0)
        if last > 0:
            o["z"] = last
        if "when" in f:
            o["when"] = curl(f["when"])
        elif f.get("short") or "by" in f:
            o["when"] = ("In 1833" if f.get("from") == 1833 else f"By {f['from']}" if "from" in f else "") + (", gone" if "from" in f else "Gone") + f" by {f['by']}"
        for k in ("min", "season"):
            if k in f:
                o[k] = f[k]
        for k in ("toll", "lead", "who", "after", "road"):
            if f.get(k):
                o[k] = curl(f[k])
        if f.get("about"):
            o["about"] = 1
        if "end" in f:
            o["end"] = f["end"]
        if f["id"] in ride["ends"]:
            o["ride"] = sum(f["id"] in s["on"] for s in ride["story"])
        if f.get("facts"):
            o["facts"] = [[curl(t), *cite(s)] for t, *s in f["facts"]]
        o["src"] = cite(f["src"])
        if "z" in o and f["kind"] in ("river", "cable") and f.get("end") not in ("bridge",):
            b = nearest(g.mean(0), f["water"], B)
            if b:
                o["near"] = b
        if f.get("short"):
            o["short"] = 1
            # which of the two sources has it, for the words on the card
            o["by"] = ("m" if "m1833" in f["src"] else "") + ("g" if "gnis" in f["src"] else "")
        out.append(o)
    assert len({o["id"] for o in out}) == len(out) and all(re.fullmatch(r"[a-z0-9]+", o["id"]) for o in out)
    write("ferries.json", {"src": [src[k] for k in used], "list": out})
    rides(ride, out, src)
    run = [o for o in out if "z" not in o]
    print(f"{len(out)} ferries: {len(run)} running, {len(out) - len(run)} gone, {sum('facts' in o for o in out)} with stories, {sum(len(o.get('facts', [])) for o in out)} of them")


if __name__ == "__main__":
    main()
