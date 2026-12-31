"""County lines through time and the people in each county -> data/counties.json

Lines: Newberry Library, Atlas of Historical County Boundaries (CC0). 528 county versions, 1665 to 2000, each with a first and
last day. People: Census counts for every county at every census, 1790 to 2020.

The 528 outlines are cut into the lines they share, each line is thinned once, and the outlines are put back together, so
neighbours always meet and no border is drawn twice.
"""
import collections
import csv
import datetime
import io
import re
import subprocess
import zipfile

import geopandas as gpd
import numpy as np
import shapely

from common import COUNTIES, CRS, RAW, pack, write

TOL = 700  # feet; county lines are only good to a few hundred feet in the old descriptions anyway
CENSUS = list(range(1790, 2021, 10))


def tidy(n):
    n = re.sub(r"\s*\(.*?\)\s*", " ", n).strip()
    n = re.sub(r"\s*Prec\.?$", " Precinct", n, flags=re.I)
    n = " ".join(w.capitalize() for w in n.split())
    return n.replace("Mcdowell", "McDowell").replace("Dobbs Precinct", "Dobbs")


def when(d):
    d = datetime.date.fromisoformat(str(d)[:10])
    return round(d.year + (d.timetuple().tm_yday - 1) / 365.25, 2)


def cut(g):
    """Split all outlines into shared lines. Returns [(line, county versions that use it)]."""
    rings, owner = [], []
    for i, geom in enumerate(g.geometry.values):
        for r in shapely.get_rings(shapely.get_parts(geom)):
            rings.append(np.round(shapely.get_coordinates(r)).astype(np.int64))
            owner.append(i)
    a = np.concatenate([r[:-1] for r in rings])
    b = np.concatenate([r[1:] for r in rings])
    own = np.concatenate([np.full(len(r) - 1, o) for r, o in zip(rings, owner)])
    keep = (a != b).any(axis=1)
    a, b, own = a[keep], b[keep], own[keep]
    key = lambda p: (p[:, 0] + 2 ** 25) * 2 ** 27 + (p[:, 1] + 2 ** 25)
    ka, kb = key(a), key(b)
    swap = ka > kb
    lo, hi = np.where(swap, kb, ka), np.where(swap, ka, kb)
    order = np.lexsort((own, hi, lo))
    lo, hi, own = lo[order], hi[order], own[order]
    a, b = np.where(swap[:, None], b, a)[order], np.where(swap[:, None], a, b)[order]
    new = np.flatnonzero(np.r_[True, (lo[1:] != lo[:-1]) | (hi[1:] != hi[:-1])])
    groups = collections.defaultdict(list)
    for s, e in zip(new, np.r_[new[1:], len(lo)]):
        groups[tuple(sorted(set(own[s:e].tolist())))].append(s)
    out = []
    for users, idx in groups.items():
        segs = shapely.linestrings(np.stack([a[idx], b[idx]], axis=1).astype(float))
        merged = shapely.line_merge(shapely.multilinestrings(segs))
        for line in shapely.get_parts(merged):
            out.append((line, users))
    return out


def early(text):
    """1790-1880 by column position; the page has blanks where a county did not exist yet."""
    out = collections.defaultdict(dict)
    known = {c.lower(): c for c in COUNTIES} | {"walton": "Walton", "north carolina": "total"}
    cols = None
    on = False
    for line in text.splitlines():
        if re.search(r"POPULATION OF COUNTIES\s+-+", line):
            on = "NORTH CAROL" in line.upper() and "1790-1880" in line
            cols = None
        if not on:
            continue
        if line.startswith("County ") and "1880" in line:
            cols = [(m.end(), int(m.group())) for m in re.finditer(r"1[78]\d0", line)]
            continue
        m = re.match(r"\s*([A-Za-z][A-Za-z ]+?)\s{2,}", line)
        if not m or not cols:
            continue
        nm = m.group(1).strip().lower().replace("hamett", "harnett").replace("suny", "surry")
        if nm not in known:
            continue
        for n in re.finditer(r"(?<![\w*])\d{1,3}(?:[.,;]\s?\w{3})*(?![\w])", line[m.end(1):]):
            s = n.group().replace("G", "6").replace("O", "0")
            v = re.sub(r"\D", "", s)
            if not v or n.start() + m.end(1) > cols[-1][0] + 14:
                continue
            end = n.end() + m.end(1)
            y = min(cols, key=lambda c: abs(c[0] - end))
            if abs(y[0] - end) <= 9:
                out[y[1]][known[nm]] = int(v)
        on = nm != "yancey"  # the last county; the next state's page follows
    return out


def modern():
    out = {y: {} for y in range(1900, 2021, 10)}
    for r in csv.DictReader(open(RAW / "nber_cencounts.csv", encoding="latin-1")):
        if not r["fips"].startswith("37"):
            continue
        n = re.sub(r"^NC ", "", r["name"]).replace(" County", "").strip()
        n = "total" if r["fips"] == "37000" else {"Mc Dowell": "McDowell", "Mcdowell": "McDowell"}.get(n, n)
        for y in range(1900, 2000, 10):
            if r[f"pop{y}"].strip() not in ("", "0", "."):
                out[y][n] = int(r[f"pop{y}"])
    for r in csv.DictReader(open(RAW / "co-est00int.csv", encoding="latin-1")):
        if r["STATE"] == "37":
            n = "total" if r["COUNTY"] in ("0", "000") else r["CTYNAME"].replace(" County", "")
            out[2000][n], out[2010][n] = int(r["ESTIMATESBASE2000"]), int(r["CENSUS2010POP"])
    with zipfile.ZipFile(RAW / "nc2020.pl.zip") as z:
        rec = {}
        for line in io.TextIOWrapper(z.open("ncgeo2020.pl"), encoding="latin-1"):
            f = line.split("|")
            if f[2] in ("040", "050"):
                rec[f[7]] = "total" if f[2] == "040" else f[86].replace(" County", "")
        for line in io.TextIOWrapper(z.open("nc000012020.pl"), encoding="latin-1"):
            f = line.split("|", 6)
            if f[4] in rec:
                out[2020][rec[f[4]]] = int(f[5])
    return out


def main():
    g = gpd.read_file(RAW / "ahcb" / "NC_AtlasHCB" / "NC_Historical_Counties" / "NC_Historical_Counties.shp").to_crs(CRS)
    g = g[g.CNTY_TYPE == "County"].reset_index(drop=True)
    g.geometry = shapely.set_precision(g.geometry.values, 1)
    lines = cut(g)
    thin = shapely.simplify(np.array([l for l, _ in lines]), TOL, preserve_topology=False)
    start, end = [when(d) for d in g.START_DATE], [when(d) for d in g.END_DATE]
    end = [9999 if e >= 2000.9 else e for e in end]

    # the coast and the state line are drawn from a better source, so the county layer leaves them out
    edge = shapely.boundary(shapely.unary_union(shapely.buffer(g.geometry[[e == 9999 for e in end]].values, 1)))
    shapely.prepare(edge)
    arcs = []
    by = collections.defaultdict(list)
    for line, (whole, users) in zip(thin, lines):
        if line.is_empty or line.length < 50:
            continue
        for u in users:
            by[u].append(line)
        if shapely.dwithin(edge, shapely.line_interpolate_point(whole, .5, normalized=True), 60):
            continue
        span = []
        for s, e in sorted((start[u], end[u]) for u in users):
            if span and s <= span[-1][1] + .02:
                span[-1][1] = max(span[-1][1], e)
            else:
                span.append([s, e])
        arcs.append({"g": pack(shapely.get_coordinates(line)), "t": span})
    arcs = [a for a in arcs if a["g"]]

    pop = modern()
    text = subprocess.run(["pdftotext", "-layout", str(RAW / "forstall.pdf"), "-"], capture_output=True, text=True, check=True).stdout
    old = early(text)
    for y in range(1790, 1890, 10):
        pop[y] = old[y]
    pop[1890] = nineties(text)
    pop[1790]["Dobbs"] = pop[1790].pop("Greene")  # "Greene ... 1790: Dobbs" in the Census table
    for y in CENSUS:
        t = pop[y].pop("total", None)
        s = sum(pop[y].values())
        print(y, len(pop[y]), "counties", f"{s:,}", "state", f"{t:,}" if t else t, "" if s == t else f"  off by {s - t:,}")

    # 1890: the printed total has 2 people in prison counted in no county, and the scan has one digit misread somewhere (6 people)
    state = {str(y): sum(v.values()) for y, v in pop.items()} | {"1890": 1617949}
    pop[1810].pop("Walton")  # a Georgia county that turned out to lie in North Carolina; it has no outline here

    units = []
    for i, row in g.iterrows():
        n = tidy(row.NAME)
        polys = [p for p in shapely.get_parts(shapely.polygonize(by[i])) if p.area > 1e6]
        body = shapely.unary_union(shapely.make_valid(np.array(polys))) if polys else shapely.simplify(row.geometry, TOL)
        want = row.geometry.area
        if abs(body.area / want - 1) > .06:
            body = shapely.simplify(row.geometry, TOL)
        big = max(shapely.get_parts(body), key=lambda p: p.area)
        at = shapely.maximum_inscribed_circle(big, 3000)
        c = shapely.get_coordinates(at)[0]
        units.append({"n": n, "s": start[i], "e": end[i], "a": round(float(row.AREA_SQMI)), "at": [round(float(c[0])), round(float(c[1]))],
                      "g": [pack(shapely.get_coordinates(p.exterior)) for p in shapely.get_parts(body) if p.area > 5e6]})
    names = {u["n"].replace(" Precinct", "") for u in units}
    for y in CENSUS:
        for n in pop[y]:
            assert n in names, (y, n)
    write("counties.json", {"arcs": arcs, "units": units, "pop": {str(y): pop[y] for y in CENSUS},
                            "state": state})
    print(len(arcs), "lines", len(units), "county versions")


def nineties(text):
    """The 1890 column, the last one on the 1890-1990 pages."""
    out, on = {}, False
    known = {c.lower(): c for c in COUNTIES} | {"north carolina": "total"}
    for line in text.splitlines():
        if re.search(r"POPULATION OF COUNTIES\s+-+", line):
            on = "NORTH CAROL" in line.upper() and "1890-1990" in line
        m = re.match(r"\s*([A-Za-z][A-Za-z ]+?)\s{2,}(.*)", line)
        if not on or not m:
            continue
        nm = m.group(1).strip().lower().replace("hamett", "harnett").replace("suny", "surry")
        n = re.findall(r"\d{1,3}(?:[.,;]\d{3})+", m.group(2))
        if nm in known and len(n) == 11:
            out[known[nm]] = int(re.sub(r"\D", "", n[-1]))
        on = nm != "yancey"
    return out


if __name__ == "__main__":
    main()
