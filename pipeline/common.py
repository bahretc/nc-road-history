"""Shared bits for the data build. World coordinates everywhere are NAD83 / North Carolina, US survey feet (EPSG:2264)."""
import json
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


def steps(values):
    """Turn a column into differences, which squeezes much smaller."""
    last, out = 0, []
    for v in values:
        out.append(v - last)
        last = v
    return out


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
