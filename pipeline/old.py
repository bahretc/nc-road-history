"""Highways that are not highways any more, and roads that are gone -> data/old.json

was.csv      stretches of today's secondary roads and town streets that used to carry a US or NC route, by NCDOT's route ID and milepost:
             the number, when the route left, and how that is known
numbers.csv  the numbers that the state's own county maps of 1930 and 1936 put on each stretch of road
past.csv     route numbers that are gone, or that went to another road: first and last year, and what took their place
gone.json    roads that are not there any more, traced from old maps, with what happened to them
EVIDENCE.md says how each was made.
"""
import collections
import csv
import json
import re

import numpy as np
import pyogrio
import shapely
from scipy.spatial import cKDTree

from common import COUNTIES, DATA, HERE, RAW, columns, ints, steps, unpack, write
from roads import first_used

Q = 20
HOW = ["log", "built", "name", "by", "past", "map", ""]  # the route log dates it; the road that took over does; only its own name says so; gone by a map; named after a number that is gone; on a map of the 1930s, and nothing says when it left


def table(name):
    return list(csv.DictReader(open(HERE / name, encoding="utf-8")))


def pieces(ids):
    """NCDOT's rows for these route IDs, in any system: ID, mileposts, street name, class, number and line."""
    g = pyogrio.read_dataframe(RAW / "rc" / "NCRouteCharacteristics.gdb", layer="NCRouteCharacteristics", force_2d=True, where="RouteClass IN ('2','3','4','5','7')",
                               columns=["RouteID", "BeginMp1", "EndMp1", "StreetName", "RouteClass", "RouteNumber"])
    g = g[g.RouteID.isin(ids)].reset_index(drop=True)
    g["StreetName"] = [re.sub(r"\s+", " ", s).strip() if isinstance(s, str) else "" for s in g.StreetName]
    return g


def whole(geoms):
    """One line, or as few as possible, out of pieces that touch."""
    parts = [p for g in geoms for p in (g.geoms if g.geom_type == "MultiLineString" else [g])]
    return shapely.get_parts(shapely.line_merge(shapely.MultiLineString(parts)))


def main():
    was, nums, past = table("was.csv"), table("numbers.csv"), table("past.csv")
    g = pieces({w["route_id"] for w in was} | {n["route_id"] for n in nums})
    at = collections.defaultdict(list)
    for i, (r, a, b) in enumerate(zip(g.RouteID, g.BeginMp1, g.EndMp1)):
        at[r].append(((a + b) / 2, i))
    find = lambda w: [i for m, i in at[w["route_id"]] if float(w["from_mp"]) - .001 <= m <= float(w["to_mp"]) + .001]
    n30, n36, old = {}, {}, collections.defaultdict(dict)
    for n in nums:
        for i in find(n):
            (n30 if n["year"] == "1930" else n36)[i] = n["number"]
    for w in was:
        for i in find(w):
            new, have = (int(w["year0"] or 0), int(w["year1"] or 0), w["how"], w["page"]), old[i].get(w["was"])
            if not have or (new[2] == "log", new[1]) > (have[2] == "log", have[1]):
                old[i][w["was"]] = new

    for i in (set(n30) | set(n36)) - set(old):
        old[i][(n36.get(i) or n30[i]).split("/")[0]] = (0, 0, "map", "")

    used, forms = first_used(), collections.defaultdict(list)
    for p in past:
        forms[p["number"]].append((int(p["first"]), int(p["last"])))

    def began(n, y):
        """When the number in use in year y came in. US numbers were laid over state highways that were there from 1921 on."""
        for a, b in forms[n]:
            if a <= y <= b:
                return a
        kind, d = re.match(r"(US|NC) (\d+)", n).groups()
        a = used.get(("2" if kind == "US" else "3", int(d)), 0)
        return a if 0 < a <= y else 0

    def start(a, b, num, last):
        if a:
            return min([began(n, 1930) if n[0] == "N" else 1921 for n in a.split("/")]) or 1921
        if b:
            return min(1936, max(1931, min(began(n, 1936) or 1931 for n in b.split("/"))))
        return max(1921, began(num, last - 1 if last else 9999) or 1931)

    # one line for each stretch where all of that stays the same
    runs = collections.defaultdict(list)
    for i, o in old.items():
        if g.RouteClass[i] in "23":
            continue
        num, v = max(o.items(), key=lambda k: (k[1][1] or 9999, k[1][2] == "log", k[0][0] == "U"))
        now = (int(g.RouteNumber[i]) if g.RouteClass[i] == "4" else 0, g.StreetName[i], int(g.RouteID[i][-3:]) - 1)
        runs[g.RouteID[i], now, num, v, tuple(sorted((n, k[1]) for n, k in o.items() if n != num)), n30.get(i, ""), n36.get(i, "")].append(i)
    lines, rec = [], []
    for (_, now, num, (y0, y1, how, page), more, a, b), ii in runs.items():
        for s in whole(g.geometry[i] for i in ii):
            if s.length > 150:
                lines.append(shapely.get_coordinates(shapely.simplify(s, 40)).tolist())
                y = start(a, b, num, y1)
                rec.append({"n": num, "from": min(y, y1 - 1) if y1 else y, "to": y1, "since": y0 if y0 != y1 else 0, "how": how, "page": page, "now": now, "more": more, "a": a, "b": b, "gone": 0})
    texts = []
    for r in json.loads((HERE / "gone.json").read_text(encoding="utf-8"))["roads"] if (HERE / "gone.json").exists() else []:
        texts.append({k: r[k] for k in ("id", "name", "kind", "t", "seen", "s") if r.get(k)})
        for p in r["g"]:
            lines.append(unpack(p, Q))
            rec.append({"n": r.get("n", ""), "from": r["from"], "to": r["to"], "since": r.get("since", 0), "how": "", "page": "", "now": (0, "", COUNTIES.index(r["county"])), "more": (), "a": r.get("a", ""), "b": r.get("b", ""), "gone": len(texts)})
    order = sorted(range(len(rec)), key=lambda i: (rec[i]["n"], rec[i]["now"]))
    lines, rec = [lines[i] for i in order], [rec[i] for i in order]
    names = sorted({""} | {r[k] for r in rec for k in "nab"} | {n for r in rec for n, _ in r["more"]} | set(n30.values()) | set(n36.values()))
    ix, pages, streets = {n: i for i, n in enumerate(names)}, sorted({r["page"] for r in rec}), sorted({r["now"][1] for r in rec})

    # the numbers of 1930 and 1936 on the pieces of roads1.json
    r1 = json.loads((DATA / "roads1.json").read_text(encoding="utf-8"))
    mains = [i for i in range(len(g)) if g.RouteClass[i] in "23" and (i in n30 or i in n36)]
    mid = shapely.get_coordinates(shapely.line_interpolate_point([max(whole([g.geometry[i]]), key=lambda s: s.length) for i in mains], .5, normalized=True))
    tree, cols = cKDTree(mid), [[], []]
    for p in r1["g"]:
        line = shapely.LineString(unpack(p))
        pts = shapely.get_coordinates(shapely.line_interpolate_point(line, np.linspace(.08, .92, max(3, int(line.length / 1500))), normalized=True))
        d, j = tree.query(pts, distance_upper_bound=700)
        for c, src in zip(cols, (n30, n36)):
            v = collections.Counter(src.get(mains[b]) for a, b in zip(d, j) if np.isfinite(a))
            v.pop(None, None)
            best = v.most_common(1)
            c.append(ix[best[0][0]] if best and best[0][1] * 2 >= len(pts) else 0)

    num = lambda k: ints(steps(ix[r[k]] for r in rec))
    write("old.json", {
        "names": names, "pages": pages, "streets": streets, "how": HOW, "g": columns(lines, Q), "n": num("n"), "a": num("a"), "b": num("b"),
        "from": ints(r["from"] - 1900 for r in rec), "to": ints(r["to"] and r["to"] - 1900 for r in rec), "since": ints(r["since"] and r["since"] - 1900 for r in rec),
        "h": "".join(str(HOW.index(r["how"])) for r in rec), "p": ints(pages.index(r["page"]) for r in rec), "sr": ints(r["now"][0] for r in rec),
        "st": ints(streets.index(r["now"][1]) for r in rec), "k": ints(r["now"][2] for r in rec), "more": {str(i): [[ix[n], y] for n, y in r["more"]] for i, r in enumerate(rec) if r["more"]},
        "gone": {str(i): r["gone"] - 1 for i, r in enumerate(rec) if r["gone"]}, "roads": texts, "past": [[p["number"], int(p["first"]), int(p["last"]), p["became"], p["page"]] for p in past],
        "main": [ints(cols[0]), ints(cols[1])], "began": {f"{'US' if c == '2' else 'NC'} {n}": y for (c, n), y in sorted(used.items())}})
    length = lambda on: sum(float(np.hypot(*np.diff(np.asarray(p, float), axis=0).T).sum()) for p, r in zip(lines, rec) if bool(r["gone"]) == on) / 5280
    print(f"old.json: {len(rec):,} stretches, {length(False):,.0f} miles of old highway that are other roads now and {length(True):,.1f} miles that are gone; "
          f"{sum(map(bool, cols[0])):,} and {sum(map(bool, cols[1])):,} pieces of today's routes have a number of 1930 and 1936")


if __name__ == "__main__":
    main()
