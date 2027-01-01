"""Checks the built data against the figures the page and the key dates rely on, and the story files for typing slips.
Run it after every rebuild, and after editing anything in stories/."""
import collections
import json
import math
import re

from common import COUNTIES, DATA, RAW, secondary, uncolumns, undo, unints, unpack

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
    former(read("old.json"), read("lost.json"), len(r1["g"]))
    drives(read("drive.json"))
    boats(read("ferries.json"), read("rides.json"), read("rivers.json"))
    signs(read("signs.json"), read("signwords.json"))
    stories({n for n in r1["route"]} | {n for w in r1["with"] for n in w.split(";") if n})
    print("all good")


def former(d, lost, pieces):
    """Old highways and roads that are gone: columns line up, years run forward, every road that is gone has a line, its words and a source."""
    n, size = len(d["h"]), lambda line: sum(math.dist(p, q) for p, q in zip(line, line[1:])) / 5280
    first, last, lines = unints(d["from"]), unints(d["to"]), uncolumns(d["g"])
    assert all(len(unints(d[k])) == n for k in ("n", "a", "b", "since", "p", "sr", "st", "k")) and len(first) == len(last) == len(lines) == n
    assert all(20 < a <= 126 and (not b or a <= b <= 126) for a, b in zip(first, last)), "a highway that ended before it began"
    assert all(len(unints(c)) == pieces for c in d["main"]), "old.json was made for other road pieces: run old.py"
    assert {g for g in d["gone"].values()} == set(range(len(d["roads"]))) and len({r["id"] for r in d["roads"]}) == len(d["roads"])
    assert all(r["t"].endswith(".") and r["s"] and all(len(k) == 2 and k[1].startswith("http") for k in r["s"]) for r in d["roads"]), "a road that is gone without words or a source"
    assert all(a <= b for _, a, b, *_ in d["past"]) and len(d["past"]) > 100
    gone = [size(lines[int(i)]) for i in d["gone"]]
    close("miles of highway that are gone", sum(gone), 66, 3)
    close("miles of old highway that are other roads now", sum(map(size, lines)) - sum(gone), 2470, 60)
    m, k = len(lost["k"]), len(lost["names"])
    assert len(uncolumns(lost["g"])) == len(lost["c"]) == len(lost["s"]) == m and all(len(unints(lost[c])) == m for c in "flvwab") and all(0 <= i < k for c in "wab" for i in unints(lost[c]))
    assert all(34 <= y <= 75 and 0 <= more <= 41 for y, more in zip(unints(lost["f"]), unints(lost["l"])))
    assert len(lost["n"]) == len(lost["p"]) == m and set(lost["n"]) == set("0123") and set(lost["p"]) <= set("03456") and all(y != "0" or v == "3" for v, y in zip(lost["n"], lost["p"])), "a photo with no year"
    share = {v: sum(size(line) for line, n in zip(uncolumns(lost["g"]), lost["n"]) if n == v) for v in "0123"}
    close("miles of local road with nothing left on the photo", share["0"], 1560, 60)
    close("miles that are still a lane", share["2"], 720, 40)
    print(f"{n:,} stretches of old highway, {len(d['roads'])} highways and {m:,} local roads that are gone")


def drives(d):
    """The roads of the drive hang together in every age, each has a length that fits its ends, and no one drives over a sound before there was a bridge."""
    q, x, y, u, v, m = d["q"], undo(unints(d["x"])), undo(unints(d["y"])), undo(unints(d["u"])), unints(d["v"]), unints(d["m"])
    n, kind, first, last = len(u), [ord(c) - 40 for c in d["k"]], unints(d["from"]), unints(d["to"])
    old = [bool(a or b or o) for a, b, o in zip(unints(d["a"]), unints(d["b"]), unints(d["o"]))]
    assert all(len(k) == n for k in (v, m, kind, first, last, old, d["lim"], d["turn"], d["town"], d["grown"], unints(d["hwy"]), unints(d["n"]), unints(d["c"])))
    assert sum(unints(d["c"])) == len(unints(d["gx"])) == len(unints(d["gy"]))
    off = [i for i in range(n) if str(i) not in d["boat"] and math.dist((x[u[i]] * q, y[u[i]] * q), (x[u[i] + v[i]] * q, y[u[i] + v[i]] * q)) / 5280 > m[i] / 100 + .15]
    assert not off, [(i, m[i]) for i in off[:9]]
    ties = [(a, a + b) for a, b in zip(undo(unints(d["tie"][0])), unints(d["tie"][1]))] + [tuple(j) for j in d["join"]]
    for year, least in ((1925, .97), (1955, .99), (2026, .999)):
        up = list(range(len(x)))

        def root(i):
            while up[i] != i:
                up[i] = i = up[up[i]]
            return i
        wet, on = set(d["wet"]), []
        for i in range(n):
            late = first[i] + 1900 > year and first[i]
            if (last[i] and year >= last[i] + 1900) or (late and (i in wet or str(i) in d["boat"])) or (kind[i] % 5 == 0 and late and not old[i]):
                continue
            on.append(i)
            up[root(u[i])] = root(u[i] + v[i])
        for a, b in ties:
            up[root(a)] = root(b)
        part = collections.Counter()
        for i in on:
            part[root(u[i])] += m[i]
        assert part.most_common(1)[0][1] > least * sum(part.values()), (year, part.most_common(3))
    ferries = {d["names"][unints(d["n"])[int(i)]] for i in d["boat"]}
    assert len(ferries) == 22 and {"Cherry Branch to Minnesott Beach ferry", "Oregon Inlet ferry", "Croatan Sound ferry"} <= ferries and all(t[0][0] == first[int(i)] + 1900 for i, t in d["boat"].items())
    print(f"{n:,} links to drive on, {sum(m) / 100:,.0f} miles, and {len(ferries)} ferries")


def signs(d, words):
    """Every historical marker has a name, a year, a place inside the state and something to read, and the ones with a story of their own line up with it."""
    ids, names, years = d["id"].split(" "), d["n"].split("\n"), [y + 1900 for y in unints(d["from"])]
    x, y = (undo(unints(d[k])) for k in "xy")
    n = len(ids)
    assert n == len(set(ids)) == len(names) == len(years) == len(x) == len(y) == len(d["k"]) > 1600 and all(len(words[k]) == n for k in ("x", "at", "life", "again", "u"))
    assert all(re.fullmatch(r"[A-Q]{1,3}-\d+", i) for i in ids) and all(names) and min(years) == 1936 and max(years) <= 2026
    assert all(400000 < a * 20 < 3100000 and 0 < b * 20 < 1050000 for a, b in zip(x, y)) and {ord(c) - 40 for c in d["k"]} == set(range(100))  # at least one in every county
    bare = [i for i, t in zip(ids, words["x"]) if not t]
    assert len(bare) < 30 and not any(re.search(r"<|\bnan\b|None|_", t) for t in words["x"] + names), bare
    i = ids.index("D-112")
    assert names[i] == "Parker Robbins" and words["x"][i].startswith("Civil War cavalryman.\nAmong highest ranking") and words["life"][i] == "1834–1917" and "start with F" in words["note"][str(i)] and words["u"][i].endswith("parker-robbins-1834-1917-d-112")
    assert len(words["note"]) == 113 and all(int(k) < n for k in (*words["note"], *words["rough"]))
    print(f"{n:,} historical markers, {len(bare)} of them big boards or too new to have their words online, and {len(words['note'])} with something that happened to them")


def boats(d, rides, rivers):
    """Every ferry has its place, its years in order, its words and a source, and every story comes up somewhere on a ride."""
    span, ids = lambda g: unpack(g, 20), [f["id"] for f in d["list"]]
    assert len(set(ids)) == len(ids) > 150 and all(re.fullmatch(r"[a-z0-9]+", i) for i in ids)
    for f in d["list"]:
        line = span(f["g"])
        assert len(line) > 1 and all(4.5e5 < x < 3.1e6 and 0 < y < 1.05e6 for x, y in line), f["id"]
        assert 1700 < f["a"] <= 2026 and f.get("z", 2026) >= f["a"] and f["src"] and max(f["src"]) < len(d["src"]) and all(0 <= k < 100 for k in f["k"]), f["id"]
        assert ("short" in f) != ("lead" in f) and ("z" not in f or "short" in f or "after" in f or "near" in f or f.get("end") == "none"), f["id"]
        assert abs(sum(math.dist(p, q) for p, q in zip(line, line[1:])) / 5280 - f["m"]) < .02, f["id"]
        for t, *src in f.get("facts", []):
            assert t[-1] in ".”" and src and max(src) < len(d["src"]) and "'" not in t, t
    assert all(u.startswith("http") and t for t, u in d["src"] + rides["src"])
    ends = {f["id"]: (span(f["g"])[0], span(f["g"])[-1]) for f in d["list"]}
    for a, b in (("cedarisland", "swanquarter"), ("cedarisland", "express"), ("hatteras", "express")):  # rides that share a landing, so each line runs the way its name says
        side = 0 if a == "hatteras" else 1
        assert math.dist(ends[a][side], ends[b][side]) < 2500, (a, b)
    for s in rides["list"]:
        assert s["on"] and set(s["on"]) <= set(rides["ends"]) <= set(ids) and all(0 <= v <= 1000 for v in s["on"].values()), s["t"]
        assert s["x"][-1] in ".”" and len(s["x"]) < 300 and s["src"] and max(s["src"]) < len(rides["src"]) and "'" not in s["x"] + s["t"], s["t"]
    for k in rides["ends"]:
        assert sum(k in s["on"] for s in rides["list"]) == next(f["ride"] for f in d["list"] if f["id"] == k) > 2, k
    assert len(rivers["names"]) > 40 and all(0 <= k < len(rivers["names"]) and 100 <= w <= 1100 and len(span(g)) > 1 for k, w, g in rivers["list"]) and all(len(span(g)) > 3 for g in rivers["wide"])
    now = sum("z" not in f for f in d["list"])
    print(f"{len(ids)} ferries, {now} of them running, {sum(len(f.get('facts', [])) for f in d['list'])} facts, and {len(rides['list'])} stories on {len(rides['ends'])} rides")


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
