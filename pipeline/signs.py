"""The state's highway historical markers, the silver signs by the road -> data/signs.json (where each one stands, its name and the
year it went up) and data/signwords.json (what it says, what happened to it and the state's page about it)

Names, words, years and places are the state's own, from the map service of its marker program and, for the newest signs, from its
website. What happened to the signs themselves is in signs.toml, written from the state's notes on them.

    python pipeline/signs.py          (-v lists what looks odd)
"""
import json
import re
import sys
import tomllib

import geopandas as gpd
import numpy as np
import shapely

from common import COUNTIES, CRS, DATA, HERE, RAW, hilbert, ints, steps, write

Q = 20
SAY = "-v" in sys.argv
HALF = {"1/2": "½", "1/4": "¼", "3/4": "¾", "1/3": "⅓", "2/3": "⅔", "1/5": "⅕"}
YEARS = r"\s*\(?((?:ca?\.\s?)?\d{4}(?:\s?[-–]\s?(?:ca?\.\s?)?\d{2,4}))\)?$"  # the years after a person's name


def key(k):
    return re.match(r"([A-Z]+)-(\d+)", k).groups()


def neat(s):
    """Fractions and quotes as they are on the sign, and no stray spaces. The line breaks stay."""
    s = re.sub(r"[ \t\xa0]+", " ", (s or "").replace("\r\n", "\n").replace("\r", "\n"))
    s = re.sub(r"(?<![\d/])(\d+)[ -]([123]/[2345])(?![\d/])", lambda m: m[1] + HALF.get(m[2], " " + m[2]), s)
    s = re.sub(r"(?<![\d/])([123]/[2345])(?![\d/])", lambda m: HALF.get(m[1], m[1]), s)
    s = re.sub(r"(^|[\s(\[“—-])\"", r"\1“", s).replace('"', "”")
    s = re.sub(r"(^|[\s(\[“])'(?=\w)", r"\1‘", s).replace("'", "’")
    s = re.sub(r"(?<!\.)\.\.(?!\.)", ".", s)
    return "\n".join(line.strip() for line in s.split("\n") if line.strip())


SMALL = {"of", "the", "and", "in", "at", "for", "on", "to", "from", "by", "near"}


def cased(sign, web):
    """The name as it is on the sign, which is all capitals in the map service, in small letters. The website has most names in
    small letters already, but it has some of them wrong ("First Printing Express"), so only the size of the letters comes from it."""
    bare = lambda w: re.sub(r"[^a-z0-9]", "", w.lower())
    known, out = {bare(w): w for w in web.split() if bare(w)}, []
    for i, w in enumerate(re.sub(r"\s+", " ", sign).strip().split(" ")):
        k = known.get(bare(w))
        if k:
            size = iter([c for c in k if c.isalnum()])
            out.append("".join(next(size) if c.isalnum() else c for c in w))
        elif i and bare(w) in SMALL:
            out.append(w.lower())
        elif not w.isupper() and w.startswith("Mc"):
            out.append("Mc" + w[2] + w[3:].lower())
        elif re.fullmatch(r"(\w\.)+", w) or not w.isupper() or len(bare(w)) == 1 or w.startswith("O'"):
            out.append(w)
        else:
            out.append(re.sub(r"(^|[-(\"“'‘])([a-z])(?!\b)", lambda m: m[1] + m[2].upper(), w.lower()))
    return " ".join(out)


def page(text):
    """What a page on the state's website gives for one sign."""
    s = "\n".join(line.strip() for line in text.split("\n") if line.strip())
    s = s[s.find("Share to:") + 9:]
    m = re.search(r"\n\(?([A-Z]{1,3}\s?-\s?\d{1,3})\)?\n(.*)", s, re.S)
    if not m:
        return None
    body, out = m[2], {"id": m[1].replace(" ", "")}
    at = re.search(r"(?:^|\n)Location:?\s*(.*?)\nCounty:?\s*(.*?)\n(?:Original )?(?:Date Cast|cast date):?\s*([^\n]*)", body, re.S)
    words = body[:at.start()] if at else body.split("\n")[0]
    out["x"] = " ".join(words.split())
    if at:
        out["at"], out["k"], out["y"] = " ".join(at[1].split()), at[2].replace(" County", "").strip(), at[3].strip()
    return out


def main():
    at = RAW / "signs"
    gis = [{k.split("DBO.")[1].replace("NCMarkers.", "").replace("NCHHM_Markers.", "T."): v for k, v in f["attributes"].items()} | f["geometry"] for f in json.loads((at / "gis.json").read_text(encoding="utf-8"))["features"]]
    pages, extra = (json.loads((at / f).read_text(encoding="utf-8")) for f in ("pages.json", "extra.json"))
    hand = tomllib.loads((HERE / "signs.toml").read_text(encoding="utf-8"))
    number = re.compile(r"\s*\(([A-Z]{1,3})\s*-\s*(\d{1,3})\)\s*$")
    url, name = {}, {}
    for u, t in pages.items():
        m = number.search(t)
        k = f"{m[1]}-{m[2]}" if m else None
        if not k and u in extra:  # a page that leaves the number out of its title
            k = (page(extra[u]) or {}).get("id")
        if k:
            k = {"C-36": "B-73"}.get(k, k)  # its old number, which the page still has
            url[k], name[k] = u, re.sub(r"\s+", " ", number.sub("", t)).strip()
    more = {(q or {}).get("id"): q for q in (page(t) for t in extra.values())}
    rows = {}
    for r in gis:
        k = r["ID"].strip()
        k = {"E-153": "E-135"}.get(k, k)  # the map service has this one's number wrong
        rows[k] = {"xy": (r["x"], r["y"]), "cast": r["T.MarkerTitle"] or "", "title": r["T.MarkerTitle"] or r["MarkerTitle"] or "", "x": r["T.MarkerTextWithBreaks"] or r["T.MarkerText"] or "", "at": r["T.Location"] or "", "y": r["T.YearCast"] or "", "again": r["T.YearsReplaced"] or ""}
    for k, xy in hand["new"].items():
        rows.setdefault(k, {"xy": tuple(xy), "cast": "", "title": "", "x": "", "at": "", "y": "", "again": ""})
    c = gpd.read_file(RAW / "CountyBoundaryShoreline" / "CountyBoundaryShoreline.gdb").to_crs(CRS)
    c = c[c.CountyName.fillna("").str.strip() != ""]
    shapes, whose = c.geometry.to_numpy(), [next(i for i, n in enumerate(COUNTIES) if n.lower() == v.strip().lower()) for v in c.CountyName]
    tree = shapely.STRtree(shapes)
    out, odd = [], []
    for k, r in rows.items():
        m = more.get(k) or {}
        title = hand["name"].get(k) or (cased(r["cast"], name.get(k, "")) if r["cast"] else name.get(k)) or r["title"]
        title = neat(re.sub(r"\s+", " ", title)).strip()
        y = re.search(YEARS, title)
        life = y[1].replace("-", "–") if y else ""
        title = title[:y.start()].strip(" ,") if y else title
        if title.isupper() and k not in hand["name"]:
            odd.append((k, "no page", title))
            title = title.title()
        words = neat(re.sub(r"<[^>]+>", "", hand["words"].get(k) or r["x"] or m.get("x", "")))
        if re.match(r"(Large|Smaller|Erected in|This marker|The large)\b.*\bmarker\b", words):  # a note about a big board, not what is on it
            words = ""
        when = re.match(r"\d{4}", r["y"] or "") or re.search(r"\d{4}", m.get("y", ""))
        first = int(when[0]) if when else hand["year"].get(k) or int(url[k].split("/")[2])  # or the year its page was put up
        first = max(first, 1936)  # the first five were made late in 1935, and none went up before January 10, 1936
        again = sorted({int(v) for v in re.findall(r"(?:19|20)\d\d", r["again"])} - {first})
        place = neat(re.sub(r"\s+", " ", r["at"] or m.get("at", ""))).strip(" .").replace("neear", "near")
        place = place[:1].upper() + place[1:]
        near = tree.query(shapely.Point(r["xy"]), "dwithin", distance=9000)
        county = whose[min(near, key=lambda i: shapely.distance(shapes[i], shapely.Point(r["xy"])))]
        said = m.get("k")
        if said and said != COUNTIES[county]:
            odd.append((k, "county", said, COUNTIES[county]))
        if not words and not k[1].isalpha():
            odd.append((k, "no words", title))
        if k not in url:
            odd.append((k, "no link", title))
        out.append({"k": k, "n": title, "life": life, "x": words, "at": place, "y": first, "guess": not when, "again": again, "xy": r["xy"], "c": county, "u": url.get(k, "").removeprefix("/blog/"), "note": neat(hand["sign"].get(k, "")), "rough": neat(hand["rough"].get(k, ""))})
    lost = [k for k in (*hand["sign"], *hand["rough"]) if k not in rows]
    assert not lost, lost
    out.sort(key=lambda r: hilbert(int(r["xy"][0] / 900), int((r["xy"][1] + 100000) / 900)))
    x, y = ([round(r["xy"][j] / Q) for r in out] for j in (0, 1))
    write("signs.json", {"id": " ".join(r["k"] for r in out), "n": "\n".join(r["n"] for r in out), "x": ints(steps(x)), "y": ints(steps(y)), "from": ints(r["y"] - 1900 for r in out), "k": "".join(chr(r["c"] + 40) for r in out)})
    write("signwords.json", {"x": [r["x"] for r in out], "at": [r["at"] for r in out], "life": [r["life"] for r in out], "again": [" ".join(map(str, r["again"])) for r in out], "u": [r["u"] for r in out],
                             "note": {str(i): r["note"] for i, r in enumerate(out) if r["note"]}, "rough": {str(i): r["rough"] for i, r in enumerate(out) if r["rough"]}, "guess": [i for i, r in enumerate(out) if r["guess"]]})
    ys = np.array([r["y"] for r in out])
    print(f"{len(out):,} signs, the first from {ys.min()} and the last from {ys.max()}, {sum(1 for r in out if r['again']):,} of them replaced, {sum(1 for r in out if r['note'])} with something that happened to them, {sum(1 for r in out if r['u']):,} with a page")
    if SAY:
        for o in odd:
            print("  ", *o)


if __name__ == "__main__":
    main()
