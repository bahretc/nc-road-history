"""What the page draws first -> data/start.json, data/far.json

start.json is the whole state in one small file: the outline, county lines, big lakes, railroads, towns, key dates, the miles by year and
the main roads, with the lines thinned to what shows when you can see the whole state. far.json is the same for the secondary roads.
The full detail (base.json, counties.json, rail.json, roads1.json, roads2.json) comes after, when the map is already up or when you zoom in.
"""
import collections
import json
import math

import numpy as np
import shapely

from common import DATA, HERE, columns, hilbert, ints, pack, secondary, steps, unpack, write

read = lambda n: json.loads((DATA / n).read_text(encoding="utf-8"))
Q = 100  # feet per step here


def thin(line, by):
    return shapely.get_coordinates(shapely.simplify(shapely.LineString(line), by, preserve_topology=False)) if len(line) > 2 else np.asarray(line, float)


def rings(packed, by, least=0):
    """Shapes as packed text, without the ones smaller than `least` square feet."""
    out = []
    for g in packed:
        p = unpack(g)
        if len(p) > 3 and abs(shapely.Polygon(p).area) >= least:
            out.append(pack(thin(p, by), Q))
    return [g for g in out if g]


def join(lines, keys):
    """Joins lines of the same kind and year that meet end to end, going as straight as they can where several meet."""
    ends, mate = collections.defaultdict(list), {}
    for i, p in enumerate(lines):
        ends[(*p[0], keys[i])].append((i, 0))
        ends[(*p[-1], keys[i])].append((i, 1))

    def heading(i, e):
        p = lines[i]
        (x0, y0), (x1, y1) = (p[0], p[1]) if e == 0 else (p[-1], p[-2])
        n = math.hypot(x1 - x0, y1 - y0) or 1
        return (x1 - x0) / n, (y1 - y0) / n

    for v in ends.values():
        way = [heading(*q) for q in v]
        for _, a, b in sorted((way[a][0] * way[b][0] + way[a][1] * way[b][1], a, b) for a in range(len(v)) for b in range(a + 1, len(v)) if v[a][0] != v[b][0]):
            if v[a] not in mate and v[b] not in mate:
                mate[v[a]], mate[v[b]] = v[b], v[a]
    done, out, kinds = set(), [], []
    free = [i for i in range(len(lines)) if (i, 0) not in mate or (i, 1) not in mate]
    for i in free + list(range(len(lines))):
        if i in done:
            continue
        e, whole = (1 if (i, 0) not in mate else 0), []
        while True:  # leave piece i by its end e
            done.add(i)
            p = lines[i] if e else lines[i][::-1]
            whole += p if not whole else p[1:]
            nxt = mate.get((i, e))
            if not nxt or nxt[0] in done:
                break
            i, e = nxt[0], 1 - nxt[1]
        out.append(whole)
        kinds.append(keys[i])
    return out, kinds


def by_place(lines):
    return sorted(range(len(lines)), key=lambda i: hilbert(int(lines[i][0][0] / 800), int((lines[i][0][1] + 60000) / 400)))


def marks(r1):
    """Where route markers can go: the middle of each run, then the quarters, and so on. Only the long runs, which are the ones that show from far out."""
    out = []
    for i, g in enumerate(r1["g"]):
        c, length = r1["c"][i], r1["m"][i] * 52.8
        kind, n, tail = (r1["route"][r1["r"][i]].replace("I-", "I ") + " ").split(" ")[:3]
        if c > 2 or (tail and tail not in "EW"):
            continue
        p = unpack(g)
        run = np.r_[0, np.cumsum([math.dist(a, b) for a, b in zip(p, p[1:])])]
        parts = 2
        while length / parts > 2600 or parts == 2:
            if length / parts * 2 >= 30000:
                for q in range(1, parts, 2):
                    x, y = (np.interp(run[-1] * q / parts, run, [v[k] for v in p]) for k in (0, 1))
                    out.append([r1["r"][i], c - 1, r1["y"][i], int(r1["h"][i]), round(x), round(y), round(length / parts * 2)])
            parts *= 2
    out.sort(key=lambda m: (m[1], -m[6]))
    return out


def main():
    base, rail, co, r1 = (read(n) for n in ("base.json", "rail.json", "counties.json", "roads1.json"))
    lines, kinds = join([unpack(g) for g in r1["g"]], list(zip(r1["c"], r1["y"], (int(h) > 1 for h in r1["h"]))))
    order = sorted(range(len(lines)), key=lambda i: (-kinds[i][0], kinds[i][1]))  # Interstates last, so they are drawn on top
    add = collections.defaultdict(lambda: [0, 0, 0])
    for c, y, m in zip(r1["c"], r1["y"], r1["m"]):
        add[y][c - 1] += m
    s = secondary()
    guess = collections.defaultdict(lambda: [0, 0, 0, 0])  # the part of each year's miles with no date on file, so the page does not call them that
    for c, y, m, h in [*zip(r1["c"], r1["y"], r1["m"], r1["h"]), *((4, y, m, int(h) % 4) for y, m, h in zip(s["year"], s["m"], s["h"]))]:
        if int(h) > 1:
            guess[y][c - 1] += m
    seen = marks(r1)
    old = json.loads((HERE / "oldmaps.json").read_text(encoding="utf-8"))  # which old map goes with which road; see EVIDENCE.md
    assert len(old["old"]) == len(r1["g"]), "oldmaps.json was made for other road pieces"
    write("before.json", {k: v for k, v in old.items() if k != "old"})
    names = sorted({m[0] for m in seen})
    box = lambda u: [f(v[k] for g in u["g"] for v in unpack(g)) for f, k in ((min, 0), (min, 1), (max, 0), (max, 1))]
    latest = {u["n"]: i for i, u in enumerate(co["units"])}
    write("start.json", {
        "q": Q,
        "base": {"nc": rings(base["nc"], 300), "states": {k: rings(v, 900, 5e8) for k, v in base["states"].items()},
                 "lakes": [{"y": k["y"], "g": g} for k in base["lakes"] if k["a"] > 4000 and (g := rings(k["g"], 500, 2e7))]},
        "rail": [{**{k: v for k, v in r.items() if k != "g"}, "g": g} for r in rail if (g := pack(thin(unpack(r["g"]), 400), Q))],
        "arcs": [{"g": pack(thin(unpack(a["g"]), 500), Q), "t": [[s, e] for s, e in a["t"] if e > 1912]} for a in co["arcs"] if any(e > 1912 for _, e in a["t"])],  # older lines come with counties.json
        "units": [{**{k: v for k, v in u.items() if k != "g"}, **({"box": box(u)} if latest[u["n"]] == i else {})} for i, u in enumerate(co["units"])],
        "state": co["state"], "relief": read("relief.json"), "towns": read("towns.json"), "miles": read("miles.json")["rows"], "dates": read("dates.json"),
        "old": old["old"],  # 1: a detailed map from before this piece
        "add": [[y, *(round(v) for v in m)] for y, m in sorted(add.items())], "sr": r1["sr"], "guess": [[y, *(round(v) for v in m)] for y, m in sorted(guess.items())],
        "roads": {**columns([thin(lines[i], 600) for i in order], Q), "t": ints(steps([kinds[i][1] for i in order])),
                  "h": "".join(str(kinds[i][0] - 1 + 4 * kinds[i][2]) for i in order)},
        "marks": {"n": [r1["route"][i] for i in names], "m": [[names.index(m[0]), *m[1:]] for m in seen]}})
    print(f"  {len(lines):,} main lines, {len(seen):,} places for route markers")

    lines, kinds = join(s["lines"], [(y, int(h) > 3, int(h) % 4 > 1) for y, h in zip(s["year"], s["h"])])
    keep = [i for i in by_place(lines) if sum(math.dist(a, b) for a, b in zip(lines[i], lines[i][1:])) > 900]  # about a pixel where the full lines take over
    order = [i for k in range(0, len(keep), 1200) for i in sorted(keep[k:k + 1200], key=lambda i: kinds[i][0])]
    write("far.json", {**columns([thin(lines[i], 800) for i in order], 250), "t": ints(steps([kinds[i][0] for i in order])),
                       "h": "".join(str(kinds[i][1] + 2 * kinds[i][2]) for i in order)})
    print(f"  {len(order):,} secondary lines")


if __name__ == "__main__":
    main()
