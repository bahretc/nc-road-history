"""Old trails and wagon roads -> data/trails.json

pipeline/trails.json is written by hand. Most lines in it only join the places that a marker or a book names, so they are rough. Three
come from the Army's survey of the Cherokee country in 1837, as the National Park Service has put it on the map. Those are good enough
to show which of today's roads still run on them, and that goes in too, by the place of each piece in the road files.
"""
import json
import math

import numpy as np
from pyproj import Transformer
from scipy.spatial import cKDTree

from common import CRS, DATA, HERE, pack, secondary, unpack, write

TO = Transformer.from_crs(4326, CRS, always_xy=True)
NEAR = 300  # feet


def dense(line, step=100.0):
    out = [np.asarray(line[0], float)]
    for a, b in zip(line, line[1:]):
        n = max(1, int(math.dist(a, b) // step))
        out += [np.asarray(a, float) + (np.asarray(b, float) - np.asarray(a, float)) * (k + 1) / n for k in range(n)]
    return np.array(out)


def secondary_count():
    return json.loads((DATA / "roads2.json").read_text(encoding="utf-8"))["n"]


def main():
    src = json.loads((HERE / "trails.json").read_text(encoding="utf-8"))
    out, trees = [], []
    for t in src:
        lines = [[TO.transform(*p[-2:]) for p in line] for line in t.get("survey") or t["through"]]
        out.append({"n": t["name"], "k": t["kind"], "y": t["year"], "when": t["when"], "t": t["text"], "s": t["source"], "g": [pack(p, 20 if "survey" in t else 100) for p in lines],
                    **({"on": t["along"]} if "survey" in t else {"rough": 1, "by": [[p[0], *(round(v) for v in TO.transform(p[1], p[2]))] for line in t["through"] for p in line]})})
        trees.append(cKDTree(np.concatenate([dense(p, 60) for p in lines])) if "survey" in t else None)
    r1 = json.loads((DATA / "roads1.json").read_text(encoding="utf-8"))
    on = []
    for lines in ([unpack(g) for g in r1["g"]], secondary()["lines"]):
        hit = {}
        for n, tree in enumerate(trees):
            if tree is None:
                continue
            (x0, y0), (x1, y1) = tree.mins - 500, tree.maxes + 500
            for i, p in enumerate(lines):
                if not any(x0 < x < x1 and y0 < y < y1 for x, y in p):
                    continue
                q = dense(p)
                close = tree.query(q, distance_upper_bound=NEAR)[0] < NEAR
                feet = sum(math.dist(a, b) for a, b in zip(p, p[1:]))
                if close.mean() >= .6 and feet > 700 or close.mean() * feet > 2600:
                    hit[i] = n
        on.append(hit)
    write("trails.json", {"trails": out, "on": on, "of": [len(r1["g"]), secondary_count()]})  # of: how many pieces there were, so check.py can tell if the roads were rebuilt since
    print(f"  {len(out)} trails and roads; {len(on[0])} pieces of main road and {len(on[1])} of secondary road run on the surveyed ones")


if __name__ == "__main__":
    main()
