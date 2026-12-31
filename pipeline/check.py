"""Checks the built data against the figures the page and the key dates rely on. Run it after every rebuild."""
import collections
import json

from common import COUNTIES, DATA

read = lambda n: json.loads((DATA / n).read_text(encoding="utf-8"))


def undo(steps):
    v, out = 0, []
    for d in steps:
        v += d
        out.append(v)
    return out


def close(name, got, want, by):
    ok = abs(got - want) <= by
    print(("ok   " if ok else "WRONG"), name, round(got, 1), "expected about", want)
    assert ok, name


def main():
    r1, r2, names, miles, co, towns = (read(n) for n in ("roads1.json", "roads2.json", "names.json", "miles.json", "counties.json", "towns.json"))
    official = {r[0]: r for r in miles["rows"]}
    main_ = list(zip((r1["route"][i] for i in r1["r"]), r1["c"], r1["y"], (COUNTIES[k - 1] for k in r1["k"]), (m / 100 for m in r1["m"]), r1["h"]))
    sr = {int(y): m for y, m in r1["sr"]["added"].items()}

    # columns line up, years make sense
    n = len(r2["g"])
    assert n == len(r2["y"]) == len(r2["h"]) == len(names["r"]) == len(names["k"]) == len(names["m"]) == len(names["n"])
    assert all(1900 < y <= 2026 for y in undo(r2["y"])) and all(1900 < m[2] <= 2026 for m in main_)
    close("secondary miles in the two files", sum(names["m"]) / 100, sum(sr.values()), 60)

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
    print("all good")


if __name__ == "__main__":
    main()
