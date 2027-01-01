"""Fingerprints of every file the page uses -> files.json

sw.js keeps copies of the files on the device and goes by this list, so run this last, after any change to the site:

    python pipeline/stamp.py
    python pipeline/stamp.py check      (only says whether the list is up to date)
"""
import hashlib
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
# what a first visit loads anyway; the rest is kept the first time it is used
FIRST = ["index.html", "style.css", "js/*.js", "font/overpass.woff2", "icon.svg", "app.webmanifest", "stories/*.txt",
         "data/start.json", "data/far.json", "data/roads1.json", "data/counties.json", "data/clues.json", "data/relief-small.webp",
         "data/ferries.json", "data/rides.json", "data/signs.json"]  # and the ferry ride, which has to work where there is no signal
LATER = ["data/roads2.json", "data/names.json", "data/base.json", "data/rail.json", "data/relief.webp", "data/bridges.json", "data/homes.json", "data/places.json", "data/before.json", "data/trails.json", "data/stip.json", "data/old.json", "data/lost.json", "data/drive.json", "data/rivers.json", "data/signwords.json", "icon-*.png"]


def main():
    find = lambda pats: sorted(p.relative_to(ROOT).as_posix() for g in pats for p in ROOT.glob(g))
    mark = lambda n: hashlib.sha256((ROOT / n).read_bytes()).hexdigest()[:16]
    first, more = find(FIRST), find(LATER)
    files = {n: mark(n) for n in first + more}
    text = json.dumps({"v": hashlib.sha256(json.dumps(files, sort_keys=True).encode()).hexdigest()[:12], "first": first, "files": files}, indent=0) + "\n"
    out = ROOT / "files.json"
    if "check" in sys.argv:
        ok = out.exists() and out.read_text() == text
        print("files.json is up to date" if ok else "files.json is out of date: run python pipeline/stamp.py")
        sys.exit(not ok)
    out.write_text(text)
    print(f"files.json: {len(files)} files, {sum((ROOT / n).stat().st_size for n in first) / 1e3:,.0f} KB of them kept from the first visit on")


if __name__ == "__main__":
    main()
