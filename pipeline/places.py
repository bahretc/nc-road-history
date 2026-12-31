"""Places to search for -> data/places.json

Towns, neighborhoods, landmarks and ZIP codes in North Carolina: public names from the USGS and the Census Bureau, already
cleaned up for github.com/bahretc/old-maps, whose names folder fetch.py copies. Roads come from the road files instead.

One letter says what each place is: t town or neighborhood, z ZIP code, and the letters of KINDS for the rest. `p` is how big a
town is, 0 to 20, on the scale of the old-maps lists (about twice the base 2 log of its head count in hundreds).
"""
import collections

from pyproj import Transformer

from common import COUNTIES, CRS, RAW, hilbert, write

TO = Transformer.from_crs(4326, CRS, always_xy=True)
NAMES = RAW / "old-maps" / "names"
KINDS = dict(c="Church", s="School", g="Cemetery", l="Lake", m="Mountain", p="Park", d="Dam", a="Airport", i="Island", h="Hospital",
             b="Bay", w="Gap", r="Bridge", f="Waterfall", e="Beach", o="Forest", u="Harbor", t="Trail", v="Tunnel", y="College",
             n="Mine", q="Swamp", z="Historic district")
SWAP = {"t": "T", "z": "H"}  # so trails and historic districts don't clash with towns and ZIP codes


def rows(files):
    for f in files:
        for line in open(f, encoding="utf-8"):
            name, _, rest = line.rstrip("\n").partition("|")
            for one in rest.split(";"):
                a = one.split(",")
                if a[0] == "NC" and len(a) >= 5 and a[4]:
                    yield (a[5] if len(a) > 5 and a[5] else name), a[1], float(a[2]), float(a[3]), a[4]


def main():
    out, seen = [], set()

    def add(name, county, lat, lon, kind, size=0):
        x, y = TO.transform(lon, lat)
        key = (name.lower(), kind, round(x / 3000), round(y / 3000))
        if key in seen or not (300000 < x < 3200000 and -100000 < y < 1150000):
            return
        seen.add(key)
        out.append((name, COUNTIES.index(county) + 1 if county in COUNTIES else 0, x, y, kind, size))

    for name, county, lat, lon, k in rows(sorted(NAMES.glob("[a-z0-9][a-z0-9].txt"))):
        if k == "c" or k.endswith("x"):  # counties are already on the map; x marks a place that is gone
            continue
        if k[0] == "z":  # a historic district or a neighborhood of a city
            add(name, county, lat, lon, "H")
        elif k[0] == "y":  # a college
            add(name, county, lat, lon, "y", int(k[1:] or 0))
        else:
            add(name, county, lat, lon, "t", int(k))
    for name, county, lat, lon, k in rows(sorted((NAMES / "m").glob("*.txt"))):
        if k.endswith("x") or k[0] not in KINDS:
            continue
        add(name, county, lat, lon, SWAP.get(k[0], k[0]))
    for f in ("27", "28"):
        for line in open(NAMES / "z" / f"{f}.txt"):
            z, lat, lon = line.strip().split("|")
            if "27006" <= z <= "28909":
                add(z, "", float(lat), float(lon), "z")
    out.sort(key=lambda r: hilbert(int(r[2] / 800), int((r[3] + 100000) / 400)))
    from common import num
    g, px, py = [], 0, 0
    for r in out:
        x, y = round(r[2] / 100), round(r[3] / 100)
        g.append(num(x - px) + num(y - py))
        px, py = x, y
    write("places.json", {"n": "\n".join(r[0] for r in out), "k": "".join(r[4] for r in out), "c": "".join(chr(40 + r[1]) for r in out),
                          "p": "".join(chr(48 + r[5]) for r in out), "g": "".join(g)})
    print(collections.Counter(r[4] for r in out).most_common())


if __name__ == "__main__":
    main()
