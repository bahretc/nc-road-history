"""Shared bits for the data build. World coordinates everywhere are NAD83 / North Carolina, US survey feet (EPSG:2264)."""
import json
import math
import pathlib

HERE = pathlib.Path(__file__).parent
RAW, DATA = HERE / "raw", HERE.parent / "data"
CRS = 2264
Q = 20  # feet per step in the packed coordinates

COUNTIES = (
    "Alamance,Alexander,Alleghany,Anson,Ashe,Avery,Beaufort,Bertie,Bladen,Brunswick,Buncombe,Burke,Cabarrus,Caldwell,"
    "Camden,Carteret,Caswell,Catawba,Chatham,Cherokee,Chowan,Clay,Cleveland,Columbus,Craven,Cumberland,Currituck,Dare,"
    "Davidson,Davie,Duplin,Durham,Edgecombe,Forsyth,Franklin,Gaston,Gates,Graham,Granville,Greene,Guilford,Halifax,"
    "Harnett,Haywood,Henderson,Hertford,Hoke,Hyde,Iredell,Jackson,Johnston,Jones,Lee,Lenoir,Lincoln,Macon,Madison,"
    "Martin,McDowell,Mecklenburg,Mitchell,Montgomery,Moore,Nash,New Hanover,Northampton,Onslow,Orange,Pamlico,Pasquotank,"
    "Pender,Perquimans,Person,Pitt,Polk,Randolph,Richmond,Robeson,Rockingham,Rowan,Rutherford,Sampson,Scotland,Stanly,"
    "Stokes,Surry,Swain,Transylvania,Tyrrell,Union,Vance,Wake,Warren,Washington,Watauga,Wayne,Wilkes,Wilson,Yadkin,Yancey"
).split(",")
assert len(COUNTIES) == 100


def num(v):
    """One signed whole number as text, five bits a character (the idea behind Google's encoded polylines)."""
    v = ~(v << 1) if v < 0 else v << 1
    out = ""
    while v >= 0x20:
        out += chr((0x20 | (v & 0x1F)) + 63)
        v >>= 5
    return out + chr(v + 63)


def pack(coords, q=Q):
    """A line as text: each point is the step from the one before, in units of q feet."""
    out, px, py = [], 0, 0
    for x, y in coords:
        x, y = round(x / q), round(y / q)
        if out and x == px and y == py:
            continue
        out.append(num(x - px) + num(y - py))
        px, py = x, y
    return "".join(out) if len(out) > 1 else ""


def ints(values):
    """A whole column as one piece of text. Columns squeeze better than rows, and one long text reads faster than 90,000 short ones."""
    return "".join(num(int(v)) for v in values)


def unints(text):
    out, v, sh = [], 0, 0
    for c in text.encode():
        c -= 63
        v |= (c & 31) << sh
        sh += 5
        if c < 32:
            out.append(~(v >> 1) if v & 1 else v >> 1)
            v = sh = 0
    return out


def unpack(text, q=Q):
    """The points of a line that pack() wrote."""
    v, x, y, out = unints(text), 0, 0, []
    for i in range(0, len(v), 2):
        x += v[i]
        y += v[i + 1]
        out.append((x * q, y * q))
    return out


def columns(lines, q=Q):
    """Many lines as five columns: points after the first (c), the step to each line's start from the end of the one before (a, b),
    and the steps along the lines (x, y)."""
    c, a, b, x, y, ex, ey = [], [], [], [], [], 0, 0
    for line in lines:
        pts = []
        for u, v in line:
            p = (round(u / q), round(v / q))
            if not pts or p != pts[-1]:
                pts.append(p)
        if len(pts) == 1:
            pts *= 2
        c.append(len(pts) - 1)
        a.append(pts[0][0] - ex)
        b.append(pts[0][1] - ey)
        for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
            x.append(x1 - x0)
            y.append(y1 - y0)
        ex, ey = pts[-1]
    return {"q": q, "c": ints(c), "a": ints(a), "b": ints(b), "x": ints(x), "y": ints(y)}


def uncolumns(d):
    c, a, b, x, y = (unints(d[k]) for k in "cabxy")
    out, ex, ey, j = [], 0, 0, 0
    for n, u, v in zip(c, a, b):
        ex += u
        ey += v
        line = [(ex * d["q"], ey * d["q"])]
        for _ in range(n):
            ex += x[j]
            ey += y[j]
            j += 1
            line.append((ex * d["q"], ey * d["q"]))
        out.append(line)
    return out


def steps(values):
    """Turn a column into differences, which squeezes much smaller."""
    last, out = 0, []
    for v in values:
        out.append(v - last)
        last = v
    return out


def undo(diffs):
    v, out = 0, []
    for d in diffs:
        v += d
        out.append(v)
    return out


def secondary():
    """The secondary roads, read back out of roads2.json and names.json: lines, years, digits, miles x 100, numbers, counties and names."""
    d, n = (json.loads((DATA / f).read_text(encoding="utf-8")) for f in ("roads2.json", "names.json"))
    lines, words, last, seen, names = uncolumns(d), n["s"].split("\n"), {}, 0, []
    far = [round(sum(math.dist(a, b) for a, b in zip(p, p[1:])) / 52.8) for p in lines]
    num_, county = undo(unints(n["r"])), undo(unints(n["k"]))
    for r, k, c in zip(num_, county, unints(n["n"])):
        if c == 1:
            seen += 1
        last[r, k] = last[r, k] if c == 0 else words[seen - 1] if c == 1 else "" if c == 2 else words[seen - 1 - (c - 3)]
        names.append(last[r, k])
    return {"lines": lines, "year": undo(unints(d["t"])), "h": d["h"], "m": [a + b for a, b in zip(unints(d["m"]), far)], "r": num_, "k": county, "name": names}


def write(name, obj):
    DATA.mkdir(exist_ok=True)
    p = DATA / name
    p.write_text(json.dumps(obj, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    import gzip
    print(f"{name}: {p.stat().st_size / 1e3:,.0f} KB, {len(gzip.compress(p.read_bytes(), 6)) / 1e3:,.0f} KB sent")


def hilbert(x, y, n=1 << 12):
    d, s = 0, n >> 1
    while s:
        rx, ry = int((x & s) > 0), int((y & s) > 0)
        d += s * s * ((3 * rx) ^ ry)
        if not ry:
            if rx:
                x, y = n - 1 - x, n - 1 - y
            x, y = y, x
        s >>= 1
    return d
