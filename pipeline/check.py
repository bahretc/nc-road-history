"""Checks the built data against the figures the page and the key dates rely on, and the story files for typing slips.
Run it after every rebuild, and after editing anything in stories/."""
import collections
import json
import re

from common import COUNTIES, DATA, RAW, secondary, uncolumns, undo, unints

read = lambda n: json.loads((DATA / n).read_text(encoding="utf-8"))


def close(name, got, want, by):
    ok = abs(got - want) <= by
    print(("ok   " if ok else "WRONG"), name, round(got, 1), "expected about", want)
    assert ok, name


def main():
    r1, miles, co, towns = (read(n) for n in ("roads1.json", "miles.json", "counties.json", "towns.json"))
    r2 = secondary()
    official = {r[0]: r for r in miles["rows"]}
    main_ = list(zip((r1["route"][i] for i in r1["r"]), r1["c"], r1["y"], (COUNTIES[k - 1] for k in r1["k"]), (m / 100 for m in r1["m"]), r1["h"]))
    sr = {int(y): m for y, m in r1["sr"]["added"].items()}

    # columns line up, years make sense
    assert len({len(v) for v in r2.values()}) == 1 and min(map(len, r2["lines"])) > 1
    assert all(1900 < y <= 2026 for y in r2["year"]) and all(1900 < m[2] <= 2026 for m in main_)
    close("secondary miles in the two files", sum(r2["m"]) / 100, sum(sr.values()), 60)

    # the drawn network against NCDOT's year-end table
    run, by = 0, collections.Counter(sr)
    for m in main_:
        by[m[2]] += m[4]
    low, high = 9, 0
    for y in range(1900, 2025):
        run += by[y]
        if y >= 1933 and y in official:
            low, high = min(low, run / official[y][3]), max(high, run / official[y][3])
    print(f"drawn miles are {low:.1%} to {high:.1%} of NCDOT's total in every year from 1933")
    assert low > .88 and high < 1.01
    close("miles drawn at the end of 2024", run, official[2024][3], 400)

    # sections named in the key dates and the About text
    some = lambda route, year, *where: sum(m[4] for m in main_ if m[0] == route and m[2] == year and (not where or m[3] in where))
    close("I-40 in Haywood, 1968", some("I-40", 1968, "Haywood"), 20.5, .5)
    close("I-40 to Wilmington, 1990", some("I-40", 1990, "Johnston", "Sampson", "Duplin"), 57.4, .7)
    close("I-26 in Madison, 2003", some("I-26", 2003, "Madison"), 9.0, .3)
    close("NC 540, 2024", some("NC 540", 2024), 17.2, .5)
    close("I-485, all of it", sum(m[4] for m in main_ if m[0] == "I-485"), 65.6, .6)
    assert {m[3] for m in main_ if m[1] == 1 and m[2] == 1958} == {"Mecklenburg", "Rowan", "Harnett", "Johnston", "Guilford"}
    assert min(m[2] for m in main_ if m[1] == 1) == 1958, "no Interstate before 1958"
    assert official[1949][2] == 17875 and official[1953][2] == 33219
    assert official[1954][1] > official[1954][2] and official[1955][1] < official[1955][2], "paved passes unpaved in 1955"
    close("county roads taken over", official[1933][4], 47000, 500)

    # counties and people
    alive = lambda t: [u["n"] for u in co["units"] if u["s"] < t <= u["e"]]
    assert sorted(alive(2027)) == sorted(COUNTIES) and len(alive(1911)) == 98 and len(alive(1912)) == 100
    for y, total in co["state"].items():
        got = sum(co["pop"][y].values())
        assert abs(got - total) <= (1026 if y == "1810" else 8), y  # 1810 also counted Walton County, Georgia
    assert co["state"]["2020"] == 10439388 and len(towns) == 550
    for y in range(1790, 2021, 10):
        have = {n.replace(" Precinct", "") for n in alive(y + 1)}
        lost = set(co["pop"][str(y)]) - have
        assert not lost, (y, lost)
    clues(r1, r2, read("clues.json"))
    trails = read("trails.json")
    assert trails["of"] == [len(r1["g"]), len(r2["year"])], "trails.json was made for other road pieces: run trails.py"
    planned(read("stip.json"), {n for n in r1["route"]} | {n for w in r1["with"] for n in w.split(";") if n}, set(zip(r2["r"], r2["k"])))
    stories({n for n in r1["route"]} | {n for w in r1["with"] for n in w.split(";") if n})
    print("all good")


def planned(d, routes, srs):
    """The project list: every column as long as the list, nothing lost between NCDOT's layers and the file, and a few projects read by eye."""
    n, y, cost = len(d["tip"]), unints(d["y"]), unints(d["cost"])
    assert all(len(d[k]) == n for k in ("road", "where", "what", "on", "s", "mode", "rw", "k")) and len(y) == len(cost) == len(unints(d["land"])) == len(unints(d["cat"])) == n == len(set(d["tip"]))
    assert all(0 <= v <= 35 for v in y) and not any(y[i] == 0 and d["s"][i] == "0" for i in range(n)), "a dated project with no year"
    assert set(undo(unints(d["pn"]))) | set(undo(unints(d["ln"]))) == set(range(n)), "a project with no place"
    assert all(1e5 < x < 3.4e6 and -2e5 < v < 1.3e6 for line in uncolumns(d["g"]) for x, v in line)
    for names in d["on"]:
        for name in filter(None, names.split(";")):
            p = name.split(" ")
            assert name in routes if p[0] != "SR" else (int(p[1]), int(p[2]) + 1) in srs, name
    at = {t: i for i, t in enumerate(d["tip"])}
    for tip, year, millions, road in (("U-5518", 2030, 472, "US 70"), ("I-5718", 2029, 4313, "I-77"), ("R-2576", 2027, 1155, ""), ("HB-0039", 2026, 1047, "US 421")):
        i = at[tip]
        assert y[i] + 2000 == year and round(cost[i] / 1e3) == millions and road in d["on"][i], (tip, y[i], cost[i], d["on"][i])
    raw = RAW / "stip"
    if raw.exists():  # the same money and the same count by year as in NCDOT's own layers
        rows = {f["attributes"]["TIP"]: f["attributes"] for k in (0, 1) for f in json.loads((raw / f"f{k}.json").read_text())}
        for year in range(2027, 2036):
            want = [a for t, a in rows.items() if (a["ConstructionYear"] or "").strip() == str(year) and t in at]
            got = [i for i in range(n) if y[i] + 2000 == year]
            assert len(want) == len(got) and abs(sum(a["ProjectCost"] or 0 for a in want) / 1e3 - sum(cost[i] for i in got)) < len(got) + 1, year
        assert len([1 for a in rows.values() if (a["ConstructionYear"] or "").strip() in ("NOT FUNDED", "FUNDED FOR PRELIMINARY ENGINEERING ONLY", "POST YEAR")]) - sum(s in "12" for s in d["s"]) <= 3
    print(f"project list of {d['when']}: {n:,} projects, {sum(s in '12' for s in d['s'])} with no construction money")


def clues(r1, r2, c):
    """Every clue belongs to a road with no date on file, its years make sense, and most of those roads have one."""
    n, miles, have = 0, 0, 0
    for rows, how, size in ((undo(c["on"][0]), r1["h"], r1["m"]), (undo(c["on"][1]), [int(h) % 4 for h in r2["h"]], None)):
        assert all(int(how[i]) > 1 for i in rows), "a clue on a road that has a date"
        n += len(rows)
        if size:
            miles, have = sum(m for m, h in zip(size, how) if int(h) > 1) / 100, sum(size[i] for i in rows) / 100
    for k in ("seen", "part", "missing", "bridge", "paved", "houses", "number"):
        c[k] = undo(c[k])
        assert len(c[k]) == n and all(not y or 1880 < y <= 2026 for y in c[k]), k
    assert len(c["why"]) == n and all(not m or not s or m < s for m, s in zip(c["missing"], c["seen"])), "missing from a map after one that shows it"
    has, lacks = undo(c["has"]), undo(c["lacks"])
    assert len(has) == len(lacks) == n and all(not a or not b or a > b for a, b in zip(has, lacks)), "a county map leaves a road out after an earlier one that has it"
    assert all(not y or str(y) in c["maps"] for y in (*has, *lacks)) and all(len(m[2]) == 100 for m in c["maps"].values()), "a county map that is not in county_maps.json"
    assert set(c["why"]) <= set(".ckvwbohnlmsargp"), "a reason the page has no words for"
    assert all(1919 < p[2] <= p[10] and p[3] in ("done", "by", "way") and p[0] in COUNTIES and p[6] > 0 for p in c["projects"])
    assert all(q < len(c["projects"]) for d in c["built"] for v in d.values() for q in v)
    told = {n for r in r1["route"] for n in [r]} | {n for w in r1["with"] for n in w.split(";") if n}
    paper = [n[6].startswith("lccn/") for n in c["news"]]
    assert all((old or set(r) <= told) and k and max(k) < 100 and (1932 if old else 1945) <= y < 1975 and str(y) in (when or str(y)) and t.endswith(".") and item for old, (r, k, y, when, t, issue, item) in zip(paper, c["news"])), "news.csv or papers.csv: a route, county or year is wrong"
    assert all(q < len(c["news"]) and (paper[q] or c["why"][int(i)] == "g") for i, q in c["told"].items()) and {int(i) for i in c["told"]} >= {i for i, w in enumerate(c["why"]) if w == "g"}
    assert have > .97 * miles, (have, miles)
    print(f"{n:,} undated sections have a clue, {have:,.0f} of {miles:,.0f} miles of the numbered routes among them, {len(c['projects'])} state projects from the 1920s, and {len(c['news'])} reports from the state's magazine and newsletter and old newspapers")


def stories(routes):
    """Every numbered route has a story, and every line in the files reads the way the page expects."""
    here, told, lines = DATA.parent / "stories", set(), 0
    for f in ("interstate", "us", "nc"):
        text = re.sub(r"^#.*\n?", "", (here / f"{f}.txt").read_text(encoding="utf-8"), flags=re.M)
        for block in re.split(r"\n\s*\n", text.strip()):
            head, lead, *events = block.split("\n")
            name, _, title = head.partition(" | ")
            assert name in routes and name not in told, f"{f}.txt: no such route, or it is there twice: {head}"
            assert title and lead and not re.match(r"\d{4}s? ", lead), f"{f}.txt, {name}: the article or the summary line is missing"
            told.add(name)
            last = 0
            for line in events:
                m = re.fullmatch(r"(\d{4})(s?) (.+?)(?: *\[([^\]]+)\])?", line.strip())
                assert m, f"{f}.txt, {name}: can't read this line: {line}"
                assert last <= int(m[1]) <= 2030, f"{f}.txt, {name}: out of order: {line}"
                assert all(c.strip() in COUNTIES for c in (m[4] or COUNTIES[0]).split(",")), f"{f}.txt, {name}: not a county: {line}"
                last, lines = int(m[1]), lines + 1
    lost = {n for n in routes if re.fullmatch(r"(I-|US |NC )\d+( East| West)?", n)} - told
    assert not lost, f"no story for {sorted(lost)}"
    years = collections.Counter()
    for line in (here / "meanwhile.txt").read_text(encoding="utf-8").splitlines():
        if line.strip() and line[0] != "#":
            m = re.fullmatch(r"(\d{4}) (NC|US|World) (.+) \| (.+)", line)
            assert m, f"meanwhile.txt: can't read this line: {line}"
            years[int(m[1])] += 1
    assert all(years[y] > 1 for y in range(1921, 2027)), [y for y in range(1921, 2027) if years[y] < 2]
    print(f"{len(told)} route stories with {lines} events, and {sum(years.values())} other events")


if __name__ == "__main__":
    main()
