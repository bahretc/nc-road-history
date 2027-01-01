"""The roads one can drive, year by year, as points and links -> data/drive.json

Links: every Interstate, US and NC route, the busier secondary roads (functional class 1 to 6), and the old highways of old.py, those that are gone
included. Each has its length, posted speed, how much it turns, how much of it is in a town, its lanes, and the years it was there or was a highway.
Interchanges are one point each, tied to the roads their ramps touch. How fast a link was in a given year is worked out on the page (js/drive.js).
"""
import collections
import csv
import json
import re
import sys
import tomllib

import numpy as np
import pyogrio
import shapely
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree

from common import COUNTIES, CRS, HERE, RAW, hilbert, ints, secondary, steps, unpack, write, DATA

COLS = ["RouteID", "BeginMp1", "EndMp1", "RouteClass", "RouteName", "RouteInventory", "FcltyType", "AccessCont", "SpeedLimit", "ThruLaneCount", "FuncClass", "TerrainType", "TownName"]
Q = 20
# Freeways whose year on file is that of a rebuilding or a new bridge, though a road was there before: name, box in state plane feet, year.
EARLIER = [("I 40", (1021000, 694000, 1052500, 705500), 1954),  # four-lane US 70 up Old Fort Mountain (North Carolina Roadways, July-August 1954)
           ("US 17", (2304200, 175900, 2315200, 178600), 1929),  # the causeway west of Wilmington, by way of the bridges at Hilton and Point Peter (NC Roads Annex, NC 20)
           ("US 64", (2936000, 790000, 2992000, 806000), 1931),  # East Lake to Manns Harbor, a county road long before it was US 64 (NC Roads Annex, US 64)
           ("US 17", (2676700, 840900, 2689400, 849600), 1927)]  # the first bridge over the Chowan River at Edenhouse (State Highway Commission report, 1928)

# The first bridge over each of the sounds and inlets. Before its year there was no way across there but a boat.
SOUNDS = [("NC 12", (3021500, 751500, 3029400, 761500), 1963),  # Oregon Inlet
          ("US 64", (2956500, 801900, 2970200, 809300), 1957),  # Croatan Sound (overrides.csv)
          ("US 64 Bypass", (2959200, 787200, 2989100, 797700), 2003),
          ("US 64", (2879600, 793100, 2895000, 798300), 1962),  # Alligator River (overrides.csv)
          ("US 64", (2989200, 793700, 3003700, 801500), 1928),  # Roanoke Sound (NC Roads Annex, NC 346)
          ("US 158", (2945500, 863300, 2964500, 869300), 1930),  # Currituck Sound (the same page)
          ("NC 32", (2731000, 809800, 2745200, 833800), 1938),  # Albemarle Sound
          ("NC 58", (2579700, 338300, 2584400, 345600), 1971)]  # Bogue Sound (North Carolina Roadways, 1970)


def load():
    """The rows that matter, and for each the last year it led to a road that is gone, or 0."""
    g = pyogrio.read_dataframe(RAW / "rc" / "NCRouteCharacteristics.gdb", layer="NCRouteCharacteristics", columns=COLS, force_2d=True, where="RouteClass IN ('1','2','3','4','5','7','80')")
    c, fc = g.RouteClass.astype(int).to_numpy(), g.FuncClass.fillna(9).astype(float).to_numpy().copy()
    fc[fc <= 0] = 9
    find = finder(g)
    old = [i for f in ("was.csv", "numbers.csv") for w in csv.DictReader(open(HERE / f, encoding="utf-8")) for i in find(w)]
    keep = np.isin(c, [1, 2, 3, 80]) | ((c == 4) & (fc <= 6))
    keep[old] = True
    led = leads(g, c, keep)
    keep |= led > 0
    keep |= blocks(g, c, keep, np.array(old))
    g, led = g[keep].reset_index(drop=True), led[keep]
    parts = [list(p.geoms) if p.geom_type == "MultiLineString" else [p] for p in g.geometry]
    g["geometry"] = [shapely.line_merge(shapely.MultiLineString(p)) if len(p) > 1 else p[0] for p in parts]
    g["geometry"] = [max(p.geoms, key=lambda s: s.length) if p.geom_type == "MultiLineString" else p for p in g.geometry]
    return g, led  # every town street and minor road left in g is there as part of an old highway


def finder(g):
    """The rows of g for a stretch in was.csv or numbers.csv."""
    at = collections.defaultdict(list)
    for i, (r, a, b) in enumerate(zip(g.RouteID, g.BeginMp1, g.EndMp1)):
        at[r].append(((a + b) / 2, i))
    return lambda w: [i for m, i in at.get(w["route_id"], ()) if float(w["from_mp"]) - .001 <= m <= float(w["to_mp"]) + .001]


def leads(g, c, keep):
    """Local roads that run from the end of a road that is gone to the nearest one in use: what is left of the old highway."""
    led, tree = np.zeros(len(g), int), shapely.STRtree(g.geometry.values)
    for r in json.loads((HERE / "gone.json").read_text(encoding="utf-8"))["roads"]:
        for p in r["g"]:
            line = unpack(p, 20)
            for q in (line[0], line[-1]):
                near = np.array([i for i in tree.query(shapely.Point(q).buffer(16000)) if c[i] != 80])
                if not len(near):
                    continue
                ends = np.array([[p.coords[0], p.coords[-1]] if p.geom_type == "LineString" else [p.geoms[0].coords[0], p.geoms[-1].coords[-1]] for p in g.geometry.values[near]])
                xy = np.concatenate([ends[:, 0], ends[:, 1]])
                pairs, n = cKDTree(xy).query_pairs(30, output_type="ndarray"), len(near)
                _, lab = connected_components(csr_matrix((np.ones(len(pairs)), (pairs[:, 0], pairs[:, 1])), shape=(2 * n, 2 * n)), directed=False)
                d = shapely.distance(g.geometry.values[near], shapely.Point(q))
                i = int(d.argmin())
                if d[i] > 700 or keep[near[i]]:
                    continue
                led[near[i]] = max(led[near[i]], r["to"])  # the road it ends on, then the way on from either end of that
                size, m = np.array([x.length for x in g.geometry.values[near]]), lab.max() + 2
                dist, prev = dijkstra(csr_matrix((np.r_[size, 1, 1], (np.r_[lab[:n], m - 1, m - 1], np.r_[lab[n:], lab[i], lab[n + i]])), shape=(m, m)), directed=False, indices=m - 1, return_predecessors=True)
                used = np.unique(np.r_[lab[:n][keep[near]], lab[n:][keep[near]]])
                if not len(used) or not np.isfinite(dist[used].min()) or dist[used].min() > 16000:
                    continue
                a = used[dist[used].argmin()]
                by = {(min(x, y), max(x, y)): i for i, x, y in zip(near, lab[:n], lab[n:])}
                while prev[a] >= 0 and prev[a] != m - 1:
                    i = by[min(a, prev[a]), max(a, prev[a])]
                    led[i], a = max(led[i], r["to"]), prev[a]
    return led


def blocks(g, c, keep, old):
    """Town blocks between two pieces of an old highway: the numbers were matched block by block, and some were missed."""
    geom, more = g.geometry.values, np.zeros(len(g), bool)
    old = np.unique(old[np.isin(c[old], [4, 5, 7])])
    have = np.flatnonzero(keep & (c != 80))
    tree, every = shapely.STRtree(geom[have]), shapely.STRtree(geom)
    tip = lambda p: (p.coords[0], p.coords[-1]) if p.geom_type == "LineString" else (p.geoms[0].coords[0], p.geoms[-1].coords[-1])
    ends = np.array([q[:2] for i in old for q in tip(geom[i])])
    a, b = tree.query(shapely.points(ends), predicate="dwithin", distance=40)
    met = np.bincount(a[have[b] != old[a // 2]], minlength=len(ends))
    for k in np.flatnonzero(met == 0):
        me, q = old[k // 2], ends[k]
        near = np.array([i for i in every.query(shapely.Point(q).buffer(4200)) if c[i] in (2, 3, 4, 5, 7)])
        e = np.array([[u[:2], v[:2]] for u, v in map(tip, geom[near])])
        xy = np.concatenate([e[:, 0], e[:, 1]])
        pairs, n = cKDTree(xy).query_pairs(30, output_type="ndarray"), len(near)
        _, lab = connected_components(csr_matrix((np.ones(len(pairs)), (pairs[:, 0], pairs[:, 1])), shape=(2 * n, 2 * n)), directed=False)
        free, size = ~keep[near], np.array([x.length for x in geom[near]])
        start, m = lab[int(np.hypot(*(xy - q).T).argmin())], lab.max() + 1
        dist, prev = dijkstra(csr_matrix((size[free], (lab[:n][free], lab[n:][free])), shape=(m, m)), directed=False, indices=start, return_predecessors=True, limit=4000)
        mine = np.array([g.RouteID[i] == g.RouteID[me] for i in near])
        goal = np.unique(np.r_[lab[:n][keep[near] & ~mine], lab[n:][keep[near] & ~mine]])
        goal = goal[np.isfinite(dist[goal]) & (goal != start)]
        if not len(goal):
            continue
        at, by = goal[dist[goal].argmin()], {}
        for i, x, y, w in zip(near[free], lab[:n][free], lab[n:][free], size[free]):
            z = (min(x, y), max(x, y))
            if z not in by or w < by[z][1]:
                by[z] = (i, w)
        while prev[at] >= 0:
            more[by[min(at, prev[at]), max(at, prev[at])][0]] = True
            at = prev[at]
    print(f"{(met == 0).sum():,} loose ends of old highways, {more.sum():,} town blocks to join them, {sum(x.length for x in geom[more]) / 5280:,.0f} miles")
    return more


def dense(lines):
    pts, who = [], []
    for i, p in enumerate(lines):
        p = np.asarray(p, float)
        d = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
        q = np.linspace(0, d[-1], max(2, int(d[-1] / 250) + 1))
        pts.append(np.c_[np.interp(q, d, p[:, 0]), np.interp(q, d, p[:, 1])])
        who.append(np.full(len(q), i))
    return cKDTree(np.concatenate(pts)), np.concatenate(who)


def carry(had, g, rows, miles, most, was=None):
    """Numbers of the 1930s for pieces that have none, where the same route of today has the same number at both ends of the gap."""
    end = np.array([c for i in rows for c in (shapely.get_coordinates(g.geometry[i])[0], shapely.get_coordinates(g.geometry[i])[-1])])
    pairs = cKDTree(end).query_pairs(40, output_type="ndarray")
    _, lab = connected_components(csr_matrix((np.ones(len(pairs)), (pairs[:, 0], pairs[:, 1])), shape=(len(end), len(end))), directed=False)
    name, at = g.RouteName.to_numpy(), collections.defaultdict(list)
    for k, i in enumerate(rows):
        at[name[i], lab[2 * k]].append(k)
        at[name[i], lab[2 * k + 1]].append(k)
    seen, new = set(), {}
    for k0, i0 in enumerate(rows):
        if k0 in seen or i0 in had or (was is not None and i0 not in was):
            continue
        todo, gap, sides = [k0], [], []
        seen.add(k0)
        while todo:
            k = todo.pop()
            gap.append(rows[k])
            for n in (lab[2 * k], lab[2 * k + 1]):
                by = {had[rows[q]] for q in at[name[i0], n] if rows[q] in had}
                if by:
                    sides.append((n, set.intersection(*(set(b.split("/")) for b in by))))
                    continue
                for q in at[name[i0], n]:
                    if q not in seen and (was is None or rows[q] in was):
                        seen.add(q)
                        todo.append(q)
        if len({n for n, _ in sides}) > 1 and miles[gap].sum() < most:
            both = set.intersection(*(b for _, b in sides))
            if both:
                new.update(dict.fromkeys(gap, "/".join(sorted(both, key=lambda n: (n[0] != "U", int(re.search(r"\d+", n)[0]))))))
    print(f"{miles[list(new)].sum():,.0f} miles between two pieces with the same number")
    had.update(new)


TAILS = {"BUS": "Business", "ALT": "Alternate", "BYP": "Bypass", "TRK": "Truck"}


def endings(g, rows, year):
    """When a business or alternate route got the ending to its name: about when the newer road beside it opened, as "US 64 Business@2001"."""
    base, out = {}, {}
    for i in rows:
        m = re.match(r"(US|NC)-(\d+\w?)(?: (BUS|ALT|BYP|TRK))?$", g.RouteName[i] or "")
        if m:
            base.setdefault(f"{m[1]} {m[2]}", {}).setdefault(m[3] or "", []).append(i)
    for n, kinds in base.items():
        for tail, ii in kinds.items():
            if not tail:
                continue
            line = shapely.union_all(g.geometry.values[ii])
            parts = shapely.get_parts(shapely.union_all(shapely.buffer(shapely.get_parts(line), 400)))
            for area in parts:
                mine = [i for i in ii if area.intersects(g.geometry[i])]
                box = shapely.box(*area.bounds).buffer(5000)
                by = [i for i in kinds.get("", ()) if year[i] > 1921 and box.contains(g.geometry[i]) and not area.contains(g.geometry[i])]
                w, y = np.array([g.geometry[i].length for i in by]), np.array([year[i] for i in by])
                o = np.argsort(y)
                when = int(y[o][np.searchsorted(np.cumsum(w[o]), w.sum() / 2)]) if len(by) and w.sum() > 5000 else 0
                if tail != "BYP":
                    out.update(dict.fromkeys(mine, f"{n} {TAILS[tail]}@{max(1957 if tail == 'BUS' else 1935, when or 1975 * (tail != 'BUS'))}"))
                else:
                    out.update(dict.fromkeys(mine, f"{n} {TAILS[tail]}"))
    return out


def between(g, rows, miles, kind, title, n30, n36, left, last, became, most=8):
    """Pieces of a local road between two pieces of the same old highway, or between one and the highway it still is, were part of it too."""
    end = np.array([c[:2] for i in rows for p in (g.geometry[i],) for c in (p.coords[0], p.coords[-1])])
    pairs = cKDTree(end).query_pairs(40, output_type="ndarray")
    _, lab = connected_components(csr_matrix((np.ones(len(pairs)), (pairs[:, 0], pairs[:, 1])), shape=(len(end), len(end))), directed=False)
    at = collections.defaultdict(list)
    for k in range(len(rows)):
        at[lab[2 * k]].append(k)
        at[lab[2 * k + 1]].append(k)
    numbers = lambda i: {n for n in [*n30.get(i, "").split("/"), *(b for a in n30.get(i, "").split("/") for b in became[a]), *n36.get(i, "").split("/"), last.get(i, "") if kind[i] > 2 else title(i)] if n}
    seen, out = set(), []
    for k0, i0 in enumerate(rows):
        if k0 in seen or kind[i0] < 3 or i0 in left:
            continue
        todo, gap, sides = [k0], [], {}
        seen.add(k0)
        while todo:
            k = todo.pop()
            gap.append(rows[k])
            for n in (lab[2 * k], lab[2 * k + 1]):
                near = [rows[q] for q in at[n] if rows[q] in left or kind[rows[q]] in (1, 2)]
                if near:
                    sides[n] = (set().union(*(numbers(i) for i in near)), [left[i] for i in near if i in left])
                    continue
                for q in at[n]:
                    if q not in seen and g.RouteName[rows[q]] == g.RouteName[i0] and rows[q] not in left and kind[rows[q]] > 2:
                        seen.add(q)
                        todo.append(q)
        years = [y for _, ys in sides.values() for y in ys]
        if len(sides) == 2 and years and miles[gap].sum() < most:
            both = set.intersection(*(b for b, _ in sides.values()))
            if both:
                out.append((miles[gap].sum(), gap, sorted(both, key=lambda n: (n[0] != "U", n))[0], min(years)))
    for _, gap, n, y in out:
        for i in gap:
            left[i], last[i] = y, n
    print(f"{sum(o[0] for o in out):,.0f} miles of local road between two pieces of an old highway")
    return out


NEW = [(2315000, 174000, 2318500, 177500)]  # the Cape Fear Memorial Bridge of 1969, where there was nothing before


def mend(L, join, ties, P):
    """Where a freeway took the place of the old road for a short way and nothing is left of it, the old road ran about where the freeway does."""
    n, same = len(P), np.arange(len(P))
    _, same = connected_components(csr_matrix((np.ones(len(join)), ([a for a, _ in join], [b for _, b in join])), shape=(n, n)), directed=False)
    m, y = same.max() + 1, 1936
    spot = np.zeros((m, 2))
    spot[same] = P
    U, V = same[[q[0] for q in L]], same[[q[1] for q in L]]
    size = np.array([q[2] for q in L])
    old = np.array([(not q[8][3] or q[8][3] > y) and (bool(q[8][5] or q[8][6]) or (q[8][0] > 0 and q[8][2] <= y)) for q in L])
    gap = np.array([q[8][0] == 0 and q[8][2] > y for q in L]) & ~old
    gap &= ~np.array([any(x0 < x < x1 and y0 < z < y1 for x0, y0, x1, y1 in NEW) for x, z in (q[9][len(q[9]) // 2] for q in L)])
    T = np.array([(same[a], same[b], d / 5280) for a, b, d in ties])
    net = lambda on: csr_matrix((np.r_[size[on], T[:, 2] + .01], (np.r_[U[on], T[:, 0]].astype(int), np.r_[V[on], T[:, 1]].astype(int))), shape=(m, m))
    nums = collections.defaultdict(set)
    for q, a, b in zip(L, U, V):
        for k in filter(None, (q[8][5], q[8][6])):
            nums[a].update(k.split("/"))
            nums[b].update(k.split("/"))
    was, now = net(old), net(gap)
    touch = np.zeros(m, bool)
    touch[np.r_[U[old], V[old]]] = True
    near = np.zeros(m, bool)
    near[np.r_[U[gap], V[gap]]] = True
    for a, b, _ in T:  # on the other side of a ramp as well
        near[[int(a), int(b)]] |= near[[int(b), int(a)]]
    for a, b, _ in T:
        near[[int(a), int(b)]] |= near[[int(b), int(a)]]
    S = np.array([i for i in np.flatnonzero(touch & near) if nums[i]])
    link = {}
    for e in np.flatnonzero(gap):
        z = (min(U[e], V[e]), max(U[e], V[e]))
        if z not in link or size[e] < size[link[z]]:
            link[z] = e
    done, log = {}, []
    for part in np.array_split(S, max(1, len(S) // 200)):
        g, prev = dijkstra(now, directed=False, indices=part, limit=3, return_predecessors=True)
        w = dijkstra(was, directed=False, indices=part, limit=14)
        for k, a in enumerate(part):
            for b in S[np.isfinite(g[k][S]) & (S > a)]:
                d, common = g[k][b], nums[a] & nums[b]
                if (d > 1 and not common) or w[k][b] < max(3 * d, d + 5):
                    continue
                path, at = [], b
                while prev[k][at] >= 0:
                    z = (min(at, prev[k][at]), max(at, prev[k][at]))
                    if z in link:
                        path.append(link[z])
                    at = prev[k][at]
                if path:
                    log.append((d, tuple(spot[a].round()), L[path[0]][8][1], "/".join(sorted(common)) or f"{sorted(nums[a])} to {sorted(nums[b])}", w[k][b]))
                    for e in path:
                        done.setdefault(e, sorted(common or nums[a])[-1])
    for e, name in done.items():
        q = L[e]
        q[8] = (*q[8][:7], name, False)
    print(f"{len(done)} pieces of freeway, {size[list(done)].sum():.1f} miles, stand for the old road they took the place of")
    return log


SPREAD = [(1940, 1.0), (1950, 1.25), (1960, 1.7), (1970, 2.2), (1980, 2.6), (1990, 2.9), (2000, 3.3), (2010, 3.7), (2020, 4.0)]


def reached(g, mid):
    """For each row in a town of today, about when the town had grown out that far: a circle by its census count, wider for the same people as the years went on."""
    towns, out = {t["n"]: t for t in json.loads((DATA / "towns.json").read_text(encoding="utf-8"))}, np.zeros(len(g))
    for i, n in enumerate(g.TownName):
        t = towns.get(n.strip()) if isinstance(n, str) else None
        if not t:
            continue
        far, y = float(np.hypot(*(mid[i] - t["at"]))) / 5280, 1920
        size = lambda y: ((max(300, t["p"][int(np.clip((y - t["q"]) // 10, 0, len(t["p"]) - 1))]) / 900) ** .62 * np.interp(y, *zip(*SPREAD)) / np.pi) ** .5
        while y <= 2020 and size(y) < far:
            y += 10
        out[i] = y if y <= 2020 else min(2020, 1995 + 25 * (far / size(2020) - 1))
    return out


def turning(p):
    d = np.diff(np.asarray(p, float), axis=0)
    return float(np.abs(np.diff(np.unwrap(np.arctan2(d[:, 1], d[:, 0])))).sum() * 57.3) if len(d) > 1 else 0.0


def main():
    g, led = load()
    cls = g.RouteClass.astype(int).to_numpy()
    fc = g.FuncClass.fillna(9).astype(float).to_numpy()
    inv, full = g.RouteInventory.astype(str).to_numpy(), g.AccessCont.fillna("").str.lower().str.startswith("full").to_numpy() | (cls == 1)
    find = finder(g)
    n30, n36, left, last = {}, {}, {}, {}  # numbers of 1930 and 1936, the last year as a highway, and its number then
    for w in csv.DictReader(open(HERE / "numbers.csv", encoding="utf-8")):
        for i in find(w):
            (n30 if w["year"] == "1930" else n36)[i] = w["number"]
    for w in csv.DictReader(open(HERE / "was.csv", encoding="utf-8")):
        for i in find(w):
            y = int(w["year1"] or 0)  # 0: nobody says when it left
            if y >= left.get(i, 0):
                last[i] = w["was"]
                left[i] = y
    for i in np.flatnonzero(led):
        left[i] = max(left.get(i, 0), int(led[i]))
    for i in set(n30) | set(n36):
        if cls[i] in (4, 5, 7):
            left.setdefault(i, 0)
    main_ = np.isin(cls, [1, 2, 3]) & (np.isin(inv, ["0", "8"]) | (g.FcltyType == "Couplet").to_numpy())
    use = main_ | ((cls == 4) & (fc <= 6)) | (np.isin(cls, [4, 5, 7]) & np.array([i in left for i in range(len(g))])) | np.isin(cls, [5, 7]) | ((cls == 4) & (fc > 6))
    other = np.isin(cls, [1, 2, 3]) & ~main_  # the other direction of divided roads, only to see what a ramp touches
    # years, from the site's own files
    year, how = np.zeros(len(g), int), np.full(len(g), 9)
    mid = shapely.get_coordinates(shapely.line_interpolate_point(g.geometry.values, .5, normalized=True))
    r1, s2 = json.loads((DATA / "roads1.json").read_text(encoding="utf-8")), secondary()
    for lines, y, h, who in (([unpack(p) for p in r1["g"]], r1["y"], [int(k) for k in r1["h"]], np.flatnonzero(main_)), (s2["lines"], s2["year"], [int(k) % 4 for k in s2["h"]], np.flatnonzero(use & (cls == 4)))):
        tree, i = dense(lines)
        d, j = tree.query(mid[who])
        ok = d < 400
        year[who[ok]], how[who[ok]] = np.array(y)[i[j[ok]]], np.array(h)[i[j[ok]]]
    rows = np.flatnonzero(use)
    kind = np.where(full, 0, np.where(cls == 2, 1, np.where(cls == 3, 2, np.where(cls == 4, 3, 4))))
    town = np.array([isinstance(t, str) and bool(t.strip()) for t in g.TownName])
    lim = g.SpeedLimit.fillna(0).astype(float).to_numpy().copy()
    bare = lim <= 0
    lim[bare] = [25 if t and k > 2 else 35 if t else (65, 50, 50, 45, 30)[k] for k, t in zip(kind[bare], town[bare])]
    begin = np.where(((kind >= 3) | (how == 3)) & (year <= 1931), 0, year)
    begin[kind == 4] = 0
    for name, (x0, y0, x1, y1), y in EARLIER:
        i = (g.RouteName.str.replace("-", " ") == name).to_numpy() & (mid[:, 0] > x0) & (mid[:, 0] < x1) & (mid[:, 1] > y0) & (mid[:, 1] < y1)
        print(f"{name}: {g.geometry[i & use].length.sum() / 5280:.1f} miles from {y}")
        begin[i] = np.minimum(begin[i], y)
    miles = np.array([x.length for x in g.geometry]) / 5280
    title = lambda i: re.sub(r" (BUS|ALT|BYP|TRK)$", lambda m: " " + TAILS[m[1]], re.sub(r"^(US|NC|SR)-", r"\1 ", g.RouteName[i])) if isinstance(g.RouteName[i], str) else ""
    there_ = np.flatnonzero(main_)
    routes = collections.defaultdict(list)  # an old highway that nobody has a last year for: when the newer road beside it with the same number was built, or soon after the map of 1936
    for i in there_:
        routes[" ".join(title(i).split()[:2])].append(i)
    trees, late = {n: (cKDTree(mid[ii]), ii) for n, ii in routes.items()}, 0
    for i, y in left.items():
        if not y:
            best = []
            for n in {last.get(i, ""), *n36.get(i, "").split("/")} & trees.keys():
                d, j = trees[n][0].query(mid[i])
                if d < 8000:
                    best.append((d, year[trees[n][1][j]] if how[trees[n][1][j]] < 3 else 0))
            left[i] = max(1945, min(best)[1]) if best else 1945
            late += left[i] > 1945
    print(f"{late:,} rows of old highway end with the newer road beside them")
    there = np.flatnonzero(main_ & (kind > 0))
    for had in (n30, n36):  # a short piece with no number between two that have the same one is a gap in the matching, not in the road
        carry(had, g, there, miles, 1.5)
    carry(n36, g, there, miles, 40, n30.keys() | set(np.flatnonzero(begin <= 1936).tolist()))  # and a longer one that was there then
    known = collections.defaultdict(lambda: [0, 0])  # what a number of 1930 had turned into by 1936 on the same route of today
    for i in there:
        if i in n30 and i in n36 and kind[i] == 1:
            for a in n30[i].split("/"):
                k = known[a, int(g.RouteID[i][3:8])]
                k[0] += miles[i]
                k[1] += miles[i] * (" ".join(title(i).split()[:2]) in n36[i].split("/"))
    became = collections.defaultdict(set)
    for (a, n), k in known.items():
        if k[0] > 4 and k[1] > .8 * k[0]:
            became[a].add(f"US {n}")
    mended = between(g, [int(i) for i in np.flatnonzero(use)], miles, kind, title, n30, n36, left, last, became)
    for far, gap, n, y in sorted(mended, key=lambda o: -o[0])[:60] if "-v" in sys.argv else []:
        print(f"{far:.2f} mi {tuple(mid[gap[0]].round())} {title(gap[0])} {n} {y}")
    more = {}
    for i in there:
        if i in n30 and i not in n36 and kind[i] == 1:
            if any(f"US {int(g.RouteID[i][3:8])}" in became[a] for a in n30[i].split("/")):
                more[i] = " ".join(title(i).split()[:2])
    print(f"{miles[list(more)].sum():,.0f} miles where the number of 1930 had become today's")
    n36.update(more)
    for had, y in ((n36, 1931), (n30, 0)):  # a road with a number on a county map of the 1930s was there, whatever year its last rebuilding has on file
        i = np.array([k for k in had if kind[k] > 0], int)
        begin[i] = np.minimum(begin[i], y)
    grown = reached(g, mid)
    run = collections.defaultdict(list)  # a short piece with a later year between two older ones is a junction or a bridge built over, and the road was whole before that
    for i in np.flatnonzero(use & (kind > 0) & (kind < 4)):
        run[g.RouteID[i]].append(i)
    for ii in run.values():
        ii.sort(key=lambda i: g.BeginMp1[i])
        for a in range(1, len(ii)):
            b, far = a, 0.0
            while b < len(ii) and begin[ii[b]] > begin[ii[a - 1]] and far < .35:
                far += miles[ii[b]]
                b += 1
            if b < len(ii) and b > a and far < .35 and begin[ii[b]] < begin[ii[a:b]].min():
                begin[ii[a:b]] = np.minimum(begin[ii[a:b]], max(begin[ii[a - 1]], begin[ii[b]]))
    wet = np.zeros(len(g), bool)
    for name, (x0, y0, x1, y1), y in SOUNDS:
        i = use & np.array([title(i) == name for i in range(len(g))]) & (mid[:, 0] > x0) & (mid[:, 0] < x1) & (mid[:, 1] > y0) & (mid[:, 1] < y1)
        assert i.any(), name
        begin[i], wet[i] = y, True
    lanes, hill = g.ThruLaneCount.fillna(0).astype(float).to_numpy(), g.TerrainType.fillna(0).astype(float).to_numpy()
    tails = endings(g, there_, year)
    label = lambda i: tails.get(i) or title(i) if kind[i] < 4 else ""
    # one record a row: line, miles, limit, town, four lanes, mountains, then what has to stay the same along a link
    R = [[np.asarray(shapely.get_coordinates(g.geometry[i])), g.geometry[i].length / 5280, lim[i], town[i], lanes[i] >= 4, hill[i] == 3, bool(full[i]), (int(kind[i]), label(i), int(begin[i]), 0, int(left.get(i, 0)) if kind[i] > 2 else 0, n30.get(i, ""), n36.get(i, ""), last.get(i, "") if kind[i] > 2 else "", bool(wet[i])), grown[i]] for i in rows]
    # roads that are gone, tied in where they met the others
    lost = json.loads((HERE / "gone.json").read_text(encoding="utf-8"))["roads"]
    ends, lines = [], [shapely.LineString(r[0]) for r in R]
    tree = shapely.STRtree(lines)
    cut = collections.defaultdict(list)
    for r in lost:
        for p in r["g"]:
            line = np.asarray(unpack(p, 20), float)
            for e in (0, -1):
                q = shapely.Point(line[e])
                near = [(lines[k].distance(q), k) for k in tree.query(q.buffer(700))] or [(lines[k].distance(q), k) for k in tree.query(q.buffer(3500))]
                if near:
                    d, k = min(near)
                    if d > 700:
                        print(f"{r['id']}: {d:,.0f} feet from its end to {R[k][7][1] or 'a street'}")
                    if d < 3500:
                        s = lines[k].project(q)
                        s = 0 if s < 150 else lines[k].length if s > lines[k].length - 150 else s
                        line = np.r_[[shapely.get_coordinates(lines[k].interpolate(s))[0]], line] if e == 0 else np.r_[line, [shapely.get_coordinates(lines[k].interpolate(s))[0]]]
                        if 0 < s < lines[k].length:
                            cut[k].append(s)
            n = r.get("n", "")
            k = {"I": 0, "U": 1, "N": 2}.get(n[:1], 3)
            ends.append([line, shapely.LineString(line).length / 5280, 45 if r["to"] < 1950 else 55, False, False, False, False, (k, n, max(1921, r["from"]), r["to"], r["to"], r.get("a", ""), r.get("b", ""), n, r["kind"] == "bridge"), 0])
    # the file breaks its rows where something about the road changes, which is not at every crossing: break them where another road ends on them or goes across
    plain = np.array([k for k, r in enumerate(R) if not r[6]])
    pl = [lines[k] for k in plain]
    tree = shapely.STRtree(pl)
    tips = np.array([c for r in (R[k][0] for k in plain) for c in (r[0], r[-1])])
    a, b = tree.query(shapely.points(tips), predicate="dwithin", distance=30)
    for i, j in zip(a, b):
        if i // 2 != j:
            cut[int(plain[j])].append(float(pl[j].project(shapely.Point(tips[i]))))
    a, b = tree.query(pl, predicate="crosses")
    for i, j in zip(a, b):
        if i < j:
            for q in shapely.get_parts(shapely.intersection(pl[i], pl[j])):
                if q.geom_type == "Point":
                    cut[int(plain[i])].append(float(pl[i].project(q)))
                    cut[int(plain[j])].append(float(pl[j].project(q)))
    for k, ss in cut.items():
        whole, at_ = lines[k], [0.0]
        for s in sorted(ss):
            if s - at_[-1] > 40 and lines[k].length - s > 40:
                at_.append(s)
        at_.append(whole.length)
        bits = [shapely.get_coordinates(shapely.ops.substring(whole, a, b)) for a, b in zip(at_, at_[1:])]
        for j, b in enumerate(bits):
            part = [b, R[k][1] * shapely.LineString(b).length / whole.length, *R[k][2:]]
            if j:
                R.append(part)
            else:
                first = part
        R[k] = first
    R += ends
    # two points at the same spot where a freeway passes a road: one for the freeway, one for the rest
    A, B = np.array([r[0][0] for r in R]), np.array([r[0][-1] for r in R])
    fast = np.array([r[6] for r in R])
    E = np.r_[A, B]
    tree = cKDTree(np.c_[E, np.r_[fast, fast] * 5000.0])
    pairs = tree.query_pairs(28, output_type="ndarray")
    _, lab = connected_components(csr_matrix((np.ones(len(pairs)), (pairs[:, 0], pairs[:, 1])), shape=(len(E), len(E))), directed=False)
    m = lab.max() + 1
    P = np.c_[np.bincount(lab, E[:, 0]) / np.bincount(lab), np.bincount(lab, E[:, 1]) / np.bincount(lab)]
    u, v = lab[:len(R)], lab[len(R):]
    isf = np.zeros(m, bool)
    isf[lab[np.r_[fast, fast]]] = True
    on = np.flatnonzero(u != v)  # a row too short to have two ends leads nowhere
    apart = np.unique(np.c_[np.minimum(u[on], v[on]), np.maximum(u[on], v[on])], axis=0)
    deg = np.bincount(apart.ravel(), minlength=m)  # how many other points each one leads to
    plain = np.unique(np.r_[u[on], v[on]])
    plain = plain[~isf[plain]]
    tp = cKDTree(P[plain])
    join, ties, hubs = [], [], []
    for a in np.flatnonzero(isf & (deg == 1)):  # where a freeway ends it runs on into the ordinary road
        d, j = tp.query(P[a])
        if d < 120:
            join.append((int(a), int(plain[j])))
        elif d < 2500:
            ties.append((int(a), int(plain[j]), d * 1.2))
    label_ = np.array([r[7][1].split("@")[0] for r in R] * 2)  # and where the same route goes from one kind to the other
    _, code = np.unique(label_, return_inverse=True)
    both, named = np.r_[fast, fast], label_ != ""
    here, there = np.flatnonzero(both & named), np.flatnonzero(~both & named)
    d, j = cKDTree(np.c_[E[there], code[there] * 5000.0]).query(np.c_[E[here], code[here] * 5000.0], distance_upper_bound=60)
    join += {(int(lab[a]), int(lab[there[b]])) for a, b, q in zip(here, j, d) if np.isfinite(q)}
    quick = np.flatnonzero(isf)
    d, j = cKDTree(P[quick]).query(P)
    join += [(int(quick[j[a]]), int(a)) for a in np.flatnonzero(~isf & (deg == 1) & (d < 60))]  # and where an ordinary road ends right on a freeway, as a business route does
    join = sorted(set(join))
    beside = set(map(tuple, apart.tolist()))
    number = lambda n: int(re.search(r"\d+", n)[0]) if re.search(r"^(I|US|NC)\b", n) else 0
    runs, kinds = collections.defaultdict(set), collections.defaultdict(lambda: 9)
    for e in on:
        for n in (u[e], v[e]):
            runs[n].add(number(R[e][7][1]))
            kinds[n] = min(kinds[n], R[e][7][0])
    for a in map(int, np.flatnonzero(~isf & (deg == 1))):  # a road that stops just short of the next one, as at an interchange
        best = None
        for d, j in zip(*tp.query(P[a], k=24, distance_upper_bound=3000)):
            b = int(plain[j]) if np.isfinite(d) else a
            if b == a or (min(a, b), max(a, b)) in beside:
                continue
            same = (runs[a] & runs[b]) - {0}  # a numbered route goes on, if not in the same spot; the piece between is the newer road's
            if d < 170 or same or (d < 1200 and kinds[a] < 3 and kinds[b] < 3):
                best = (a, b, float(d) * (1.0 if d < 170 else 1.2))
                break
        if best:
            ties.append(best)
    # interchanges: ramps that hang together, and the roads they touch
    ramps = np.flatnonzero(cls == 80)
    RE = np.r_[[g.geometry[i].coords[0] for i in ramps], [g.geometry[i].coords[-1] for i in ramps]]
    pr, k = cKDTree(RE).query_pairs(30, output_type="ndarray"), len(ramps)
    _, rl = connected_components(csr_matrix((np.ones(len(pr) + k), (np.r_[pr[:, 0], np.arange(k)], np.r_[pr[:, 1], np.arange(k) + k])), shape=(2 * k, 2 * k)), directed=False)
    touch = np.r_[rows, np.flatnonzero(other)]
    AE = np.r_[[g.geometry[i].coords[0] for i in touch], [g.geometry[i].coords[-1] for i in touch]]
    met = collections.defaultdict(set)
    for i, q in enumerate(cKDTree(AE).query_ball_point(RE, 35)):
        met[rl[i]].update(title(touch[z % len(touch)]) for z in q)
    of = collections.defaultdict(list)
    for e, r in enumerate(R):
        if r[7][1]:
            of[r[7][1].split("@")[0]] += [u[e], v[e]]
    near = {}
    for c, names in met.items():
        spot, got = RE[rl == c].mean(0), {}
        for n in names - {""}:
            if n not in near:
                near[n] = (cKDTree(P[of[n]]), of[n]) if of.get(n) else None
            if near[n]:
                d, j = near[n][0].query(spot)
                if d < 4500:
                    got[int(near[n][1][j])] = float(d)
        if got and all(isf[a] for a in got):  # the ramps lead to a city street, which is not in here, so it is on to the nearest road that is
            d, j = tp.query(spot)
            if d < 8000:
                got[int(plain[j])] = d * 1.3
        if len(got) > 1:
            ties += [(m + len(hubs), a, d) for a, d in got.items()]
            hubs.append(spot)
    P = np.r_[P, np.array(hubs)]
    # run rows together end to end where nothing changes
    L = [[int(u[i]), int(v[i]), r[1], r[1] / max(r[2], 5), turning(r[0]), r[1] * r[3], r[1] * r[4], r[1] * r[5], r[7], r[0], r[1] * r[3] * r[8]] for i, r in enumerate(R) if u[i] != v[i]]
    adj = collections.defaultdict(set)
    for e, q in enumerate(L):
        adj[q[0]].add(e)
        adj[q[1]].add(e)
    fixed = {n for j in join for n in j} | {n for t in ties for n in t[:2]}
    for n in list(adj):
        if n in fixed or len(adj[n]) != 2:
            continue
        a, b = adj[n]
        A_, B_ = L[a], L[b]
        if A_[8] != B_[8]:
            continue
        x, y = A_[1] if A_[0] == n else A_[0], B_[1] if B_[0] == n else B_[0]
        if x == n or y == n or x == y:
            continue
        pa, pb = A_[9] if A_[1] == n else A_[9][::-1], B_[9] if B_[0] == n else B_[9][::-1]
        L[a] = [x, y, *(A_[k] + B_[k] for k in range(2, 8)), A_[8], np.r_[pa, pb[1:]], A_[10] + B_[10]]
        L[b] = None
        adj[y].discard(b)
        adj[y].add(a)
        del adj[n]
    L = [q for q in L if q]
    # a gap of a few feet in an old highway through town, where going around is miles
    was = {n for q in L if q[8][4] for n in q[:2]}
    spots = np.array(sorted({n for q in L if q[8][0] for n in q[:2]}))
    W = csr_matrix((np.r_[[q[2] for q in L], [t[2] / 5280 for t in ties], np.full(len(join), .001)], (np.r_[[q[0] for q in L], [t[0] for t in ties], [a for a, _ in join]].astype(int), np.r_[[q[1] for q in L], [t[1] for t in ties], [b for _, b in join]].astype(int))), shape=(len(P), len(P)))
    close, gaps = np.array([(a, b) for a, b in spots[cKDTree(P[spots]).query_pairs(260, output_type="ndarray")].tolist() if a in was or b in was]), []
    for part in np.array_split(close, len(close) // 300 + 1):
        far = dijkstra(W, directed=False, indices=part[:, 0], limit=2.5)
        gaps += [(int(a), int(b), float(np.hypot(*(P[a] - P[b])))) for (a, b), d in zip(part, far) if not np.isfinite(d[b])]
    ties += gaps
    print(len(close), "near misses on old highways,", len(gaps), "tied")
    mended = mend(L, join, ties, P)
    for d, at, name, k, w in mended if "-v" in sys.argv else []:
        print(f"{d:.2f} mi {at} {name} {k} {w:.1f}")
    # the ferries, from the nearest point of the roads at either landing. ferries.toml has the minutes across, and ferries.json the lines.
    boats, spot = {}, cKDTree(P[spots])
    go = {f["id"]: f["go"] for f in tomllib.loads((HERE / "ferries.toml").read_text(encoding="utf-8"))["ferry"] if "go" in f}
    for f in json.loads((DATA / "ferries.json").read_text(encoding="utf-8"))["list"]:
        if f["id"] not in go:
            continue
        line = np.array(unpack(f["g"], Q), float)
        d, a, b = np.zeros(2), 0, 0
        near = [spots[spot.query(e, k=60)[1]] for e in line[[0, -1]]]  # the closest point on each side that is not closer to the other landing
        for side, (e, o) in enumerate((line[[0, -1]], line[[-1, 0]])):
            i = next((i for i in near[side] if np.hypot(*(P[i] - e)) < np.hypot(*(P[i] - o))), near[side][0])
            d[side] = np.hypot(*(P[i] - e))
            a, b = (i, b) if side == 0 else (a, i)
        name = f["n"] if re.search(r"\b[Ff]erry\b", f["n"]) else f["n"] + " ferry"
        most = 8000 if f["kind"] == "car" or f["m"] >= 1 else 4000
        print(f"ferry, {name}: {d[0]:,.0f} and {d[1]:,.0f} feet from a road{'' if d.max() < most and a != b else ', so it is left out'}")
        if d.max() >= most or a == b:
            continue
        boats[name] = go[f["id"]]
        L.append([int(a), int(b), f["m"], f["m"] / 20, 0, 0, 0, 0, (2, name, go[f["id"]][0][0], f.get("z", 0), 0, "", "", "", True), np.r_[[P[a]], line, [P[b]]], 0])
    # only the one big piece that hangs together
    n = len(P)
    _, c = connected_components(csr_matrix((np.ones(len(L) + len(join) + len(ties)), ([q[0] for q in L] + [a for a, _ in join] + [t[0] for t in ties], [q[1] for q in L] + [b for _, b in join] + [t[1] for t in ties])), shape=(n, n)), directed=False)
    size = np.bincount([c[q[0]] for q in L], [q[2] for q in L], minlength=c.max() + 1)
    big = c == size.argmax()
    L, join, ties = [q for q in L if big[q[0]]], [j for j in join if big[j[0]]], [t for t in ties if big[t[0]]]
    used = sorted({n for q in L for n in q[:2]} | {n for j in join for n in j} | {n for t in ties for n in t[:2]}, key=lambda i: hilbert(int(P[i][0] / 900), int((P[i][1] + 100000) / 900)))
    new = {a: i for i, a in enumerate(used)}
    for q in L:
        if new[q[0]] > new[q[1]]:
            q[0], q[1], q[9] = q[1], q[0], q[9][::-1]
    L.sort(key=lambda q: (new[q[0]], new[q[1]]))
    names = [""] + sorted({x for q in L for x in (q[8][1], *q[8][5:8]) if x})
    ix = {n: i for i, n in enumerate(names)}
    pts = [(round(P[a][0] / Q), round(P[a][1] / Q)) for a in used]
    count, gx, gy = [], [], []
    for q in L:
        line = shapely.get_coordinates(shapely.simplify(shapely.LineString(q[9]), 110))[1:-1]
        x, y = pts[new[q[0]]]
        count.append(len(line))
        for a, b in line:
            a, b = round(a / Q), round(b / Q)
            gx.append(a - x)
            gy.append(b - y)
            x, y = a, b
    char = lambda values: "".join(chr(int(w) + 40) for w in values)
    share = lambda a, b, top: min(top, round(a / max(b, .001) * top))
    write("drive.json", {
        "q": Q, "names": names, "x": ints(steps(p[0] for p in pts)), "y": ints(steps(p[1] for p in pts)), "u": ints(steps(new[q[0]] for q in L)), "v": ints(new[q[1]] - new[q[0]] for q in L), "m": ints(max(1, round(q[2] * 100)) for q in L),
        "lim": char(round(q[2] / q[3]) for q in L), "turn": char(min(80, q[4] / max(q[2], .05) / 30) for q in L), "town": char(share(q[5], q[2], 9) for q in L),
        "k": char(q[8][0] + 5 * (q[6] > q[2] / 2) + 10 * (q[7] > q[2] / 2) for q in L), "from": ints(q[8][2] and q[8][2] - 1900 for q in L), "to": ints(q[8][3] and q[8][3] - 1900 for q in L), "hwy": ints(q[8][4] and q[8][4] - 1900 for q in L),
        "n": ints(ix[q[8][1]] for q in L), "a": ints(ix[q[8][5]] for q in L), "b": ints(ix[q[8][6]] for q in L), "o": ints(ix[q[8][7]] for q in L), "grown": char(round(max(0, q[10] / q[5] - 1920) / 5) if q[5] else 0 for q in L), "c": ints(count), "gx": ints(gx), "gy": ints(gy),
        "wet": [i for i, q in enumerate(L) if q[8][8]], "boat": {str(i): boats[q[8][1]] for i, q in enumerate(L) if q[8][1] in boats}, "join": [[new[a], new[b]] for a, b in join], "tie": [ints(steps(new[t[0]] for t in ties)), ints(new[t[1]] - new[t[0]] for t in ties), ints(round(t[2] / 100) for t in ties)]})
    print(len(join), "joins", len(ties), "ties", len(R), "rows")
    print(f"drive.json: {len(used):,} points, {len(L):,} links, {sum(q[2] for q in L):,.0f} miles, {len(hubs)} interchanges")


if __name__ == "__main__":
    main()
