"""State roads by the year on file with NCDOT -> data/roads1.json (I, US, NC), data/roads2.json (secondary), data/names.json,
data/clues.json (what else shows the age of a road with no date)

The year comes from AddDate in NCDOT's Road Characteristics file: "the construction date for the section of the road (or, if
built already, the date when the road was added to the state maintenance system)". 12/31/1901 means unknown.

About 28% of the miles have no date. They are kept, marked, and drawn from a stand-in year:
  0. (counted as on file) new construction or relocation, when that is the last improvement NCDOT recorded there
  1. a year from published history, where pipeline/overrides.csv has one. This also replaces NCDOT's own dates on I-485,
     which run up to 14 years off the opening dates
  2. other freeways: the nearest dated freeway section of the same route
  3. US routes: 1921, since they were laid over the first state highway system
  4. NC routes: the year the route number was first used, but no later than 1931
  5. secondary roads: 1931, when the state took over the county roads
Where the state's county maps, USGS maps, bridges, state records or houses show that such a road came later, clues.csv has a better
year, and that one replaces 2 to 5. projects.csv has the state's road projects of the 1920s, news.csv what the State Highway Commission's own
magazine and newsletter reported from 1946 to 1968, and papers.csv what old newspapers say about particular roads. EVIDENCE.md says how
these files were made.
"""
import collections
import csv
import html
import json
import math
import re

import numpy as np
import pandas as pd
import pyogrio
import shapely
from scipy.spatial import cKDTree

from common import CRS, COUNTIES, HERE, RAW, columns, hilbert, ints, pack, steps, unpack, write

TAKEOVER = 1931
FIRST = 1921
TOL = 45  # feet a simplified line may stray from NCDOT's
COLS = ["LocCntyCode", "RouteClass", "RouteNumber", "RouteQualifier", "RouteInventory", "RouteName", "StreetName", "RouteID",
        "MPLength", "BeginMp1", "EndMp1", "RouteID2", "RouteID3", "AddDate", "AddDocID", "AddDocType", "FcltyType", "SrfcType",
        "AccessCont", "ImprvDate", "ImprvType"]
# how the year was reached: 0 on file, 1 published history, 2 nearest dated freeway, 3 rule of thumb
FILE, BOOK, NEAR, RULE = range(4)


def load():
    # one line per road: divided highways are stored once for each direction, and NCDOT counts miles one way only
    g = pyogrio.read_dataframe(
        RAW / "rc" / "NCRouteCharacteristics.gdb", layer="NCRouteCharacteristics", columns=COLS, force_2d=True,
        where="RouteClass IN ('1','2','3','4','9') AND (RouteInventory IN ('0','8') OR FcltyType='Couplet')")
    assert g.crs.to_epsg() == CRS
    c = pyogrio.read_dataframe(RAW / "CountyBoundaryShoreline" / "CountyBoundaryShoreline.gdb", read_geometry=False)
    for code, county in zip(c.SapCountyId, c.CountyName):  # the last three digits of a route ID are NCDOT's county number
        assert not str(code or "").strip() or COUNTIES[int(code) - 1] == county, (code, county)
    return g


def first_used():
    """Route number -> year first used, for routes in use today, from the tables behind the two Wikipedia lists."""
    out = {}
    for fn, cls in (("wiki_nc.html", "3"), ("wiki_us.html", "2")):
        text = (RAW / fn).read_text(encoding="utf-8")
        for m in re.finditer(r"data-mw='(\{.*?\})'", text, re.S):
            try:
                parts = json.loads(html.unescape(m.group(1))).get("parts", [])
            except ValueError:
                continue
            for p in parts:
                t = p.get("template", {}) if isinstance(p, dict) else {}
                if t.get("target", {}).get("wt", "").strip().lower() != "routelist row":
                    continue
                q = {k: v.get("wt", "").strip() for k, v in t["params"].items()}
                year = re.search(r"\d{4}", q.get("established", ""))
                if q.get("decommissioned") or q.get("type") not in ("NC", "US") or not year:
                    continue
                n = re.match(r"\d+", q["route"])
                if n:
                    key = (cls, int(n.group()))
                    out[key] = min(int(year.group()), out.get(key, 9999))
    return out


def years(g):
    """(year, how it was reached, note for published dates) for every piece of road."""
    note = np.full(len(g), "", object)
    y = g.AddDate.dt.year.fillna(0).astype(int).to_numpy().copy()
    y[y == 1901] = 0
    # the 30,000 miles dated 12/31/1930 are the county roads the state took over in 1931
    eve = (g.AddDate.dt.strftime("%Y-%m-%d") == "1930-12-31").to_numpy()
    y[eve] = TAKEOVER
    # no date, but NCDOT's last improvement on the piece was building it: new construction or relocation
    built = g.ImprvDate.dt.year.fillna(0).astype(int).to_numpy()
    fresh = (y == 0) & g.ImprvType.isin(["NR", "NL"]).to_numpy() & (built > 1949)
    y[fresh] = built[fresh]
    print(f"{g.MPLength[fresh].sum():.0f} undated miles take the year of their construction record")
    how = np.where(y > 0, FILE, RULE)

    cls, rid = g.RouteClass.to_numpy(), g.RouteID.to_numpy()
    b, e = g.BeginMp1.to_numpy(), g.EndMp1.to_numpy()
    for r in csv.DictReader(open(HERE / "overrides.csv", encoding="utf-8")):
        hit = (rid == r["route_id"]) & ((b + e) / 2 >= float(r["from_mp"])) & ((b + e) / 2 < float(r["to_mp"]))
        assert hit.any(), r
        y[hit], how[hit], note[hit] = int(r["year"]), BOOK, r["note"]

    # freeways nobody dated: copy the nearest dated freeway section of the same route
    full = (g.AccessCont == "Full").to_numpy() | (cls == "1")
    mid = shapely.get_coordinates(shapely.centroid(g.geometry.values))
    num = g.RouteNumber.astype(int).to_numpy()
    for key in {(c, n) for c, n in zip(cls[(y == 0) & full], num[(y == 0) & full]) if c in "123"}:
        same = (cls == key[0]) & (num == key[1]) & full
        have, need = np.flatnonzero(same & (y > 1950)), np.flatnonzero(same & (y == 0))
        if len(have):
            _, i = cKDTree(mid[have]).query(mid[need])
            y[need], how[need] = y[have[i]], NEAR
    have, need = np.flatnonzero(full & (y > 1950)), np.flatnonzero(full & (y == 0) & np.isin(cls, list("123")))
    if len(need):
        _, i = cKDTree(mid[have]).query(mid[need])
        y[need], how[need] = y[have[i]], NEAR

    used = first_used()
    for i in np.flatnonzero(y == 0):
        if cls[i] == "2":
            y[i] = FIRST
        elif cls[i] == "3":
            y[i] = min(used.get(("3", num[i]), TAKEOVER), TAKEOVER)
        else:
            y[i] = TAKEOVER
    return y, how, note


def covers(table, rid, mid):
    """The row of a table of route_id, from_mp and to_mp that each spot falls in, or -1."""
    t = table.reset_index(drop=True).reset_index().sort_values(["route_id", "from_mp"])
    ids = {r: i for i, r in enumerate(sorted(set(t.route_id)))}
    key = t.route_id.map(ids).to_numpy() * 1000.0 + t.from_mp.to_numpy()
    r = np.array([ids.get(x, -1) for x in rid])
    j = np.searchsorted(key, r * 1000.0 + mid + 1e-6, side="right") - 1
    ok = (r >= 0) & (j >= 0) & (t.route_id.map(ids).to_numpy()[j] == r) & (t.to_mp.to_numpy()[j] >= mid - 1e-6)
    return np.where(ok, t["index"].to_numpy()[j], -1)


def clues(g, y, how):
    """clues.csv, and its line for each piece of road with no date. Where a clue gives a better year, that year goes in."""
    c = pd.read_csv(HERE / "clues.csv", dtype={"route_id": str, "note": str, "subdivision": str, "why": str})  # news and paper: a line of news.csv and of papers.csv
    c[["note", "subdivision", "why"]] = c[["note", "subdivision", "why"]].fillna("")
    c = c.fillna(0)
    line = np.where(how > BOOK, covers(c, g.RouteID.to_numpy(), ((g.BeginMp1 + g.EndMp1) / 2).to_numpy()), -1)
    early = c.route_id.str.startswith("1") & (c.year < 1958)  # a road can be older than its Interstate, but the map shows no Interstate before 1958
    c.loc[early, ["year", "why"]] = 0, ""
    better = (line >= 0) & (c.year.to_numpy()[line] > 0)
    y[better], how[better] = c.year.to_numpy()[line[better]].astype(int), NEAR
    print(f"{g.MPLength[line >= 0].sum():.0f} undated miles have a clue, and {g.MPLength[better].sum():.0f} take their year from it")
    # still by rule of thumb, but in the state's reports of the 1920s: from the first year the state worked on it
    p, r = pd.read_csv(HERE / "projects.csv"), pd.read_csv(HERE / "project_roads.csv", dtype={"route_id": str})
    first = np.full(len(g), 9999)
    for _, t in r.assign(year=r.id.map(p.set_index("id").year)).sort_values("year", ascending=False).groupby("id", sort=False):
        at = covers(t, g.RouteID.to_numpy(), ((g.BeginMp1 + g.EndMp1) / 2).to_numpy()) >= 0
        first[at] = np.minimum(first[at], t.year.iloc[0])
    sooner = (how == RULE) & (first < y)
    y[sooner], how[sooner] = first[sooner], NEAR
    print(f"{g.MPLength[sooner].sum():.0f} more take the year of a state project of the 1920s")
    return c, line


def name(r):
    """'SR-1301' -> '1301' for secondary roads; 'I-95 BUS' -> 'I-95 Business' for the rest."""
    words = {"BUS": "Business", "ALT": "Alternate", "BYP": "Bypass", "CONN": "Connector", "CON": "Connector", "TRK": "Truck",
             "SPR": "Spur", "SPUR": "Spur", "E": "E", "W": "W"}
    out = " ".join(words.get(w, w) for w in str(r).split())
    return out.replace("-", " ", 1) if not out.startswith("I-") else out


def shared(g):
    """The other I, US and NC routes that run on a piece of road. NCDOT files a shared road once, under its main route, and puts
    the others in RouteID2 and RouteID3: a digit each for class, qualifier and direction, then five for the number."""
    kind, tail = {"1": "I-", "2": "US ", "3": "NC "}, {"0": "", "1": " Alternate", "2": " Bypass", "5": " East", "6": " West", "7": " CTR", "8": " Truck", "9": " Business"}
    out = []
    for own, cls, *ids in zip(g.RouteName, g.RouteClass, g.RouteID2, g.RouteID3):
        n = [kind[i[0]] + str(int(i[3:8])) + tail[i[1]] for i in ids if cls in kind and isinstance(i, str) and i[:1] in kind and i[1] in tail]
        out.append(";".join(sorted(set(n) - {name(own)})))
    return out


def street(s):
    if not isinstance(s, str) or not s.strip():
        return ""
    s = " ".join(w if re.fullmatch(r"[NSEW]|[NS][EW]|US|NC|SR|II|III|IV|VFW|\d+\w*", w) else w.capitalize() for w in s.split())
    return re.sub(r"\bMc([a-z])", lambda m: "Mc" + m.group(1).upper(), s)


def runs(g):
    """Join neighbouring pieces of a route that share a year, a surface and a project."""
    g = g.sort_values(["RouteID", "FcltyType", "BeginMp1", "EndMp1"], kind="stable")
    parts, start = shapely.get_parts(g.geometry.values, return_index=True)
    first = np.flatnonzero(np.r_[True, start[1:] != start[:-1]])
    many = np.r_[start[1:] == start[:-1], False] | np.r_[False, start[1:] == start[:-1]]
    rows = g.iloc[start].reset_index(drop=True)
    miles = rows.MPLength.to_numpy().copy()
    if many.any():  # a piece drawn in several parts: share its miles out by length
        ln = shapely.length(parts)
        tot = np.bincount(start, ln)[start]
        miles[many] = (miles * ln / np.where(tot > 0, tot, 1))[many]
    del first
    key = list(zip(rows.RouteID, rows.y, rows.how, rows.unpaved, rows.doc, rows.LocCntyCode, rows["with"], rows.clue))
    ends = np.array([(c[0], c[-1]) for c in (shapely.get_coordinates(p) for p in parts)])
    out, cur = [], None
    streets, mile = rows.StreetName.to_numpy(), rows[["BeginMp1", "EndMp1"]].to_numpy()
    for i, p in enumerate(parts):
        c = shapely.get_coordinates(p)
        if cur and cur["key"] == key[i] and np.hypot(*(ends[i][0] - cur["end"])) < 40:
            cur["xy"].append(c[1:])
        else:
            if cur:
                out.append(cur)
            cur = {"key": key[i], "xy": [c], "mi": 0.0, "st": collections.Counter(), "row": i, "mp": []}
        cur["end"] = c[-1]
        cur["mi"] += miles[i]
        cur["mp"].append(((mile[i][0] + mile[i][1]) / 2, miles[i]))
        cur["st"][streets[i]] += miles[i]
    out.append(cur)
    return out, rows


def main():
    g = load()
    y, how, note = years(g)
    clue, g["clue"] = clues(g, y, how)
    g["y"], g["how"] = y, how
    g["unpaved"] = (g.SrfcType == "Unpaved").astype(int)
    g["doc"] = np.where(g.RouteClass.isin(["1", "2", "3"]) & g.AddDocID.notna() & (g.how == FILE), g.AddDocID, note)
    g["LocCntyCode"] = g.RouteID.str[-3:]
    g["with"] = shared(g)

    all_runs, rows = runs(g)
    print(f"{len(g):,} pieces joined into {len(all_runs):,} lines")
    lines = shapely.linestrings(np.concatenate([np.concatenate(r["xy"]) for r in all_runs]),
                                indices=np.repeat(np.arange(len(all_runs)), [sum(map(len, r["xy"])) for r in all_runs]))
    lines = shapely.simplify(lines, TOL, preserve_topology=False)
    mid = shapely.get_coordinates(shapely.centroid(lines))
    order = [hilbert(int(x / 800), int((y + 60000) / 400)) for x, y in mid]

    table = []
    for r, line, h in zip(all_runs, lines, order):
        row = rows.iloc[r["row"]]
        table.append(dict(cls=int(row.RouteClass), key=r["key"], mi=r["mi"], g=pack(shapely.get_coordinates(line)), h=h, st=r["st"],
                          name=row.RouteName, num=int(row.RouteNumber), rid=row.RouteID, mp=r["mp"]))
    table = [t for t in table if t["g"]]
    report(table)

    main_ = sorted((t for t in table if t["cls"] in (1, 2, 3)), key=lambda t: (-t["cls"], t["h"]))  # drawn in this order, Interstates last
    plan = [t for t in table if t["cls"] == 9]
    back = sorted((t for t in table if t["cls"] == 4), key=lambda t: t["h"])

    labels, docs, sets = [], [], []  # sets: the groups of other routes that share a road
    li, di, si = {}, {}, {}
    def idx(v, seq, pos):
        if v not in pos:
            pos[v] = len(seq)
            seq.append(v)
        return pos[v]
    top = lambda t: street(t["st"].most_common(1)[0][0]) if t["st"] else ""

    added, none = collections.Counter(), 0
    for t in back:
        added[t["key"][1]] += t["mi"]
        none += t["mi"] if t["key"][2] > 1 else 0
    write("roads1.json", {
        "route": labels, "doc": docs,
        "sr": {"added": {int(y): round(m, 1) for y, m in sorted(added.items())}, "undated": round(none)},  # secondary miles by year
        "c": [t["cls"] for t in main_],
        "r": [idx(name(t["name"]), labels, li) for t in main_],
        "y": [t["key"][1] for t in main_],
        "h": "".join(str(t["key"][2]) for t in main_),
        "d": [idx(t["key"][4], docs, di) for t in main_],
        "w": [idx(t["key"][6], sets, si) for t in main_], "with": sets,
        "k": [int(t["key"][5]) for t in main_],
        "m": [round(t["mi"] * 100) for t in main_],
        "g": [t["g"] for t in main_],
        "plan": [{"r": name(t["name"]), "g": t["g"], "m": round(t["mi"] * 100)} for t in plan]})
    lines = [unpack(t["g"]) for t in back]
    far = [round(sum(math.dist(a, b) for a, b in zip(p, p[1:])) / 52.8) for p in lines]
    write("roads2.json", {
        "n": len(back), **columns(lines),
        "t": ints(steps([t["key"][1] for t in back])),
        "h": "".join(str(t["key"][2] + 4 * t["key"][3]) for t in back),
        "m": ints(round(t["mi"] * 100) - d for t, d in zip(back, far))})  # hundredths of a mile, less the length of the line as drawn
    # a name is written once, at the first piece that has it: 0 the last one this number had here, 1 the next new name, 2 no name, 3 and up an older one
    words, wi, last, which = [], {}, {}, []
    for t in back:
        w, road = top(t), (t["num"], t["key"][5])
        which.append(0 if last.get(road) == w else 2 if not w else 1 if w not in wi else 3 + len(words) - 1 - wi[w])
        if w:
            idx(w, words, wi)
        last[road] = w
    write("names.json", {
        "s": "\n".join(words),
        "r": ints(steps([t["num"] for t in back])),
        "k": ints(steps([int(t["key"][5]) for t in back])),
        "n": ints(which)})
    write("clues.json", shown(clue, main_, back))


def shown(c, *groups):
    """What the pop-up shows for a road with no date, and the state's projects of the 1920s, by the place of each piece in the
    road files."""
    col = lambda n: c[n].to_numpy()
    years = {"seen": "seen", "part": "part", "missing": "missing", "bridge": "bridge", "paved": "paved", "houses": "houses", "number": "number", "has": "county_map", "lacks": "county_missing"}
    out = {"on": [], **{n: [] for n in years}, "why": "", "words": {}, "told": {}}
    news, papers = pd.read_csv(HERE / "news.csv", keep_default_na=False), pd.read_csv(HERE / "papers.csv", keep_default_na=False)
    paper = {line: len(news) + n for n, line in enumerate(np.flatnonzero(papers.use != "check") + 1)}  # the ones on roads that have a date are only there as a test
    letter = {"": ".", "county maps": "c", "county road": "k", "state highway": "v", "network": "w", "bridges": "b", "ordinance": "o", "history": "h", "number": "n", "houses": "l", "maps": "m", "map": "s", "after": "a", "minutes": "r", "news": "g"}
    for k, group in enumerate(groups):
        # p: the year is that of a project, and there may be no other clue
        by_project = [t["key"][2] == NEAR and t["key"][1] <= 1926 and (t["key"][7] < 0 or not col("year")[t["key"][7]]) for t in group]
        have = [(i, t["key"][7]) for i, t in enumerate(group) if t["key"][7] >= 0 or by_project[i]]
        out["on"].append(steps([i for i, _ in have]))
        for i, q in have:
            for n, c_ in years.items():
                out[n].append(int(col(c_)[q]) if q >= 0 else 0)
            out["why"] += "p" if by_project[i] else letter[col("why")[q]]
            if q >= 0 and col("news")[q]:
                out["told"][len(out["why"]) - 1] = int(col("news")[q]) - 1
            elif q >= 0 and col("paper")[q]:
                out["told"][len(out["why"]) - 1] = paper[int(col("paper")[q])]
            if q >= 0 and (col("note")[q] or col("subdivision")[q]):
                out["words"][len(out["why"]) - 1] = [col("note")[q], col("subdivision")[q]]
    for n in years:
        out[n] = steps(out[n])
    # NCDOT's books of county maps: the file, its size in MB, and the page each county is on
    out["maps"] = {y: [m["file"], m["mb"], m["pages"]] for y, m in json.loads((HERE / "county_maps.json").read_text())["sets"].items()}
    out["news"] = [[r.routes.split(";"), [COUNTIES.index(x) for x in r.counties.split(";")], r.year, r.when, r.text, r.issue, r.item] for r in news.itertuples(index=False)]
    out["news"] += [[[r.route], [COUNTIES.index(x) for x in r.county.split(";")], r.year, r.when, r.text, r.issue, r.page] for r in papers[papers.use != "check"].itertuples(index=False)]
    # the 1920s projects: which pieces each one covers, if it covers a mile of the piece or 40% of it
    p, r = pd.read_csv(HERE / "projects.csv", keep_default_na=False), pd.read_csv(HERE / "project_roads.csv", dtype={"route_id": str})
    out["projects"] = [list(x) for x in p[["county", "project", "year", "status", "from", "to", "miles", "surface", "cost", "route", "report"]].itertuples(index=False)]
    by = collections.defaultdict(list)
    for x in r.itertuples():
        by[x.route_id].append((x.from_mp, x.to_mp, x.id - 1))
    out["built"] = []
    for group in groups:
        d = {}
        for i, t in enumerate(group):
            got = collections.Counter()
            if t["key"][1] > TAKEOVER:  # a later road next to the old line is not what they built
                continue
            for a, b, n in by.get(t["rid"], ()):
                got[n] = sum(m for at, m in t["mp"] if a <= at <= b)
            hit = [n for n, m in got.items() if m >= min(1, .4 * t["mi"]) and m > 0]
            if hit:
                d[i] = hit
        out["built"].append(d)
    return out


def report(table):
    by = collections.defaultdict(lambda: collections.defaultdict(float))
    how = collections.defaultdict(float)
    for t in table:
        by[t["key"][1]][t["cls"]] += t["mi"]
        how[t["cls"], t["key"][2]] += t["mi"]
    print("miles by class and how the year was reached (0 on file, 1 published, 2 nearest freeway, 3 rule):")
    for c in (1, 2, 3, 4):
        print("  ", c, {h: round(how[c, h]) for h in range(4)})
    run = collections.Counter()
    official = json.loads((HERE.parent / "data" / "miles.json").read_text()) if (HERE.parent / "data" / "miles.json").exists() else None
    off = {r[0]: r for r in official["rows"]} if official else {}
    for y in sorted(by):
        for c, m in by[y].items():
            run[c] += m
        if y in (1921, 1922, 1926, 1930, 1931, 1933, 1940, 1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020, 2024, 2026):
            print("  ", y, {c: round(run[c]) for c in (1, 2, 3, 4)}, "drawn", round(sum(run[c] for c in (1, 2, 3, 4))), "| NCDOT total", off.get(y))


if __name__ == "__main__":
    main()
