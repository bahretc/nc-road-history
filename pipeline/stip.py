"""NCDOT's project list for 2026 to 2035 -> data/stip.json

The list is the State Transportation Improvement Program, which NCDOT publishes as two map layers, one of points and one of lines. Its field guide says
what the numbers are: the year is the fiscal year the construction contract is scheduled to be let (July to June), and the cost is the estimate of
what is left to pay for, all remaining phases together. Jobs the list calls complete or deleted are left out.
"""
import collections
import json
import re

import numpy as np
import shapely

from common import COUNTIES, DATA, RAW, columns, hilbert, ints, secondary, steps, unpack, write

LIST = "https://gis11.services.ncdot.gov/arcgis/rest/services/NCDOT_STIP/MapServer"
MODES = {"Highway": 0, "Bike & Ped": 1, "Rail": 2, "Public Transportation (Transit)": 3, "Aviation": 4, "Ferry": 5}
UNFUNDED = {"FUNDED FOR PRELIMINARY ENGINEERING ONLY": 1, "NOT FUNDED": 2, "POST YEAR": 1}
Q = 20


def status(a):
    """0 dated, 1 money for early design only, 2 no money, 3 under construction, 4 listed with no year; None for the ones to leave out."""
    note, year = (a["COMMENT"] or "").upper(), (a["ConstructionYear"] or "").strip()
    if re.search(r"\bCOMPLETE\b", note) and not re.search(r"NOT COMPLETE|TO COMPLETE|INCOMPLETE", note) or note.startswith("DELETED"):
        return None
    if "UNDER CONSTRUCTION" in note or (not year and note.strip().startswith("IN PROGRESS")):
        return 3
    return UNFUNDED[year] if year in UNFUNDED else 0 if year else 4


def words(t):
    return re.sub(r"\bI (?=\d)", "I-", re.sub(r"\s+", " ", (t or "").replace("“", '"').replace("”", '"')).strip())


def work(text):
    """NCDOT's line reads: where. What. -> (where, what). The work starts at the first sentence that opens with a word for work."""
    text = words(text)
    starts = [0] + [m.end() for m in re.finditer(rf"\.+ (?=(?:{VERBS})\b)|(?<=[a-z0-9)])\. (?=[A-Z])", text)]
    at = next((i for i in starts if re.match(rf"(?:{VERBS})\b", text[i:])), starts[1] if len(starts) > 1 else 0)
    return text[:at].rstrip(" ."), text[at:]


VERBS = (r"Widen|Replace|Construct|Upgrade|Rehabilitate|Install|Moderni[sz]e|Improve|Extend|Convert|Realign|Reconstruct|Acquire|Add|Remove|Relocate|Implement|Purchase|Study|Resurface|Build|Close|Provide|Repair|Preserve|Funding|"
         r"Update|Expand|Conduct|Design|Develop|Create|Make|Planning|Raise|Complete|Revise|Restripe|Modify|Perform|Double|Strengthen|Enhance|Reduce|Establish|Overlay|Mill|Pave|Grade|Clear|Apply|Bring|Increase|Lengthen|Procure|Replacement|Renovate|Stabilize")


def roads():
    """Every piece of state road as a line, with the names it goes by: "US 70" for a route, "SR 2112 60" for a secondary road, where 60 is the county."""
    d, lines, names = json.loads((DATA / "roads1.json").read_text(encoding="utf-8")), [], []
    for i, g in enumerate(d["g"]):
        lines.append(shapely.LineString(unpack(g)))
        names.append([d["route"][d["r"][i]], *[n for n in d["with"][d["w"][i]].split(";") if n]])
    b = secondary()
    for p, r, k in zip(b["lines"], b["r"], b["k"]):
        lines.append(shapely.LineString(p))
        names.append([f"SR {r} {k - 1}"])
    return lines, names


def on(jobs, reach=130):
    """Which roads each project is on: the ones it runs along for a good part of its length, or that pass through its point."""
    lines, names = roads()
    tree = shapely.STRtree(lines)
    for j in jobs:
        far = collections.Counter()
        here = [shapely.LineString(p) for p in j["lines"]]
        whole = sum(g.length for g in here)
        for g in here:
            near = g.buffer(reach, cap_style="flat")
            for i in tree.query(near, predicate="intersects"):
                # what runs with it counts, what only crosses it does not
                run = lines[i].intersection(near).length
                if run > 3 * reach:
                    for n in names[i]:
                        far[n] += run
        found = {n for n, m in far.items() if m > min(.3 * whole, 2600)}
        for p in j["pts"]:
            hit = [(lines[i].distance(shapely.Point(p)), i) for i in tree.query(shapely.Point(p).buffer(reach), predicate="intersects")]
            found |= {n for _, i in hit for n in names[i]}
        # the ones NCDOT names come first, in the order it names them, even where its line stops a little short of the road
        said = [a for a in re.findall(r"\b(I-\d+|US \d+(?: (?:Business|Bypass|Alternate|Truck))?|NC \d+(?: (?:Business|Bypass|Alternate|Truck))?|SR \d+)", j["Route"] or "")]
        if said and here + j["pts"]:
            shape = shapely.union_all(here + [shapely.Point(p) for p in j["pts"]]).buffer(700)
            found |= {n for i in tree.query(shape, predicate="intersects") for n in names[i] if (n.rsplit(" ", 1)[0] if n[0] == "S" else n) in said}
        rank = lambda n: (next((i for i, s in enumerate(said) if (n.rsplit(" ", 1)[0] if n[0] == "S" else n) == s), 9), {"I": 0, "U": 1, "N": 2, "S": 3}[n[0]], -far[n])
        if MODES.get(j["Mode"], 0) > 1:  # a train or an airport is only on a road if NCDOT names the road
            found = {n for n in found if (n.rsplit(" ", 1)[0] if n[0] == "S" else n) in said}
        j["on"] = sorted(found, key=rank)[:4]


def main():
    raw = [json.loads((RAW / "stip" / f"f{k}.json").read_text()) for k in (0, 1)]
    when = re.search(r"Latest Publication Date: ([\d/]+)", (RAW / "stip" / "service.json").read_text()).group(1)
    jobs, out = {}, 0
    for layer in raw:
        for f in layer:
            a, g, s = f["attributes"], f.get("geometry") or {}, status(f["attributes"])
            if s is None:
                out += 1
                continue
            j = jobs.setdefault(a["TIP"], {**a, "s": s, "pts": [], "lines": []})
            j["pts"] += [tuple(p[:2]) for p in g.get("points", [])]
            j["lines"] += [[tuple(p[:2]) for p in path] for path in g.get("paths", []) if len(path) > 1]
    for j in jobs.values():
        whole = shapely.line_merge(shapely.MultiLineString(j["lines"])) if j["lines"] else None
        parts = [g for g in shapely.get_parts(whole) if g.length > 60] if whole is not None else []
        j["lines"] = [shapely.get_coordinates(shapely.simplify(g, 45)).tolist() for g in parts]
        if not parts and whole is not None:  # too short to see as a line
            j["pts"].append(tuple(shapely.get_coordinates(whole)[0]))
        first = j["lines"][0][0] if j["lines"] else j["pts"][0]
        j["at"] = hilbert(int(first[0] / 800), int((first[1] + 60000) / 400))
    order = sorted(jobs.values(), key=lambda j: j["at"])
    on(order)
    year = lambda t: int(t) if (t or "").strip().isdigit() else 0
    split = [work(j["Description"]) for j in order]
    cats = sorted({words(j["Category"]) for j in order})
    pts, ln = [(n, p) for n, j in enumerate(order) for p in j["pts"]], [(n, p) for n, j in enumerate(order) for p in j["lines"]]
    write("stip.json", {
        "when": when, "q": Q, "cats": cats, "tip": [j["TIP"] for j in order], "road": [words(j["Route"]) for j in order], "where": [a for a, _ in split], "what": [b for _, b in split],
        "on": [";".join(j["on"]) for j in order],
        # s: see status(), y and land: fiscal years less 2000, cost in thousands of dollars, rw: whether land is being bought now
        "s": "".join(str(j["s"]) for j in order), "y": ints(max(0, year(j["ConstructionYear"]) - 2000) for j in order), "land": ints(max(0, year(j["RightOfWayYear"]) - 2000) for j in order),
        "cost": ints(round((j["ProjectCost"] or 0) / 1e3) for j in order), "mode": "".join(str(MODES.get(j["Mode"], 0)) for j in order),
        "rw": "".join("01"[bool(re.search(r"RIGHT.OF.WAY (IS )?IN PROGRESS", (j["COMMENT"] or "").upper()))] for j in order),
        "k": ["".join(chr(COUNTIES.index(c.strip()) + 40) for c in (j["Counties"] or "").split(",") if c.strip() in COUNTIES) for j in order], "cat": ints(cats.index(words(j["Category"])) for j in order),
        "pn": ints(steps(n for n, _ in pts)), "px": ints(steps(round(p[0] / Q) for _, p in pts)), "py": ints(steps(round(p[1] / Q) for _, p in pts)),
        "ln": ints(steps(n for n, _ in ln)), "g": columns([p for _, p in ln], Q),
    })
    none = sum(not j["on"] for j in order if j["Mode"] == "Highway")
    print(f"stip.json: {len(order):,} projects ({out} finished or dropped ones left out), {len(pts):,} points, {len(ln):,} lines, list of {when}; {none} road projects touch no state road")


if __name__ == "__main__":
    main()
