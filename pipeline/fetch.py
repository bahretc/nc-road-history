"""Download every source file into pipeline/raw (about 500 MB). Files already there are kept.

    python pipeline/fetch.py

Everything is public and needs no key. NCDOT republishes its road file about four times a year at the
same address, so delete pipeline/raw/NCRouteCharacteristics.gdb.zip to pick up a newer one.
"""
import html
import json
import math
import pathlib
import re
import subprocess
import sys
import time
import zipfile

RAW = pathlib.Path(__file__).parent / "raw"

FILES = {
    # NCDOT GIS Unit
    "NCRouteCharacteristics.gdb.zip": "https://xfer.services.ncdot.gov/gisdot/DistDOTData/NCRouteCharacteristics.gdb.zip",
    "CountyBoundaryShoreline.gdb.zip": "https://xfer.services.ncdot.gov/gisdot/DistDOTData-Current/State/shpe/CountyBoundaryShoreline.gdb.zip",
    "MunicipalBoundary.gdb.zip": "https://xfer.services.ncdot.gov/gisdot/DistDOTData-Current/State/shpe/MunicipalBoundary.gdb.zip",
    # NCDOT, Highway and Road Mileage report: state system miles at the end of each year since 1921
    "mileage2024.pdf": "https://connect.ncdot.gov/resources/State-Mapping/Documents/highwayroadmileage_2024.pdf",
    # FHWA National Bridge Inventory
    "nbi_nc_2025.txt": "https://www.fhwa.dot.gov/bridge/nbi/2025/delimited/NC25.txt",
    # Newberry Library, Atlas of Historical County Boundaries
    "ahcb_nc.zip": "https://digital.newberry.org/ahcb/downloads/gis/NC_AtlasHCB.zip",
    # Jeremy Atack, railroads 1826-1911
    "atack_rr.zip": "https://cdn.vanderbilt.edu/t2-my/my-prd/wp-content/uploads/sites/133/2024/09/RR1826-1911Modified103123.zip",
    # Census: counties 1790-1990 (Forstall), 1900-1990 as a table (NBER copy), 2000 and 2010, 2020
    "forstall.pdf": "https://www2.census.gov/library/publications/decennial/1990/population-of-states-and-counties-us-1790-1990/population-of-states-and-counties-of-the-united-states-1790-1990.pdf",
    "nber_cencounts.csv": "https://data.nber.org/census/population/cencounts/cencounts.csv",
    "co-est00int.csv": "https://www2.census.gov/programs-surveys/popest/datasets/2000-2010/intercensal/county/co-est00int-tot.csv",
    "nc2020.pl.zip": "https://www2.census.gov/programs-surveys/decennial/2020/data/01-Redistricting_File--PL_94-171/North_Carolina/nc2020.pl.zip",
    # Census: homes by the decade they were built, by block group (ACS 2020-2024, table B25034)
    "acs_b25034.dat": "https://www2.census.gov/programs-surveys/acs/summary_file/2024/table-based-SF/data/5YRData/acsdt5y2024-b25034.dat",
    "cb_bg.zip": "https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_37_bg_500k.zip",
    "cb_state.zip": "https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_state_500k.zip",
    # Town populations 1790-2010 (US Census Bureau and Erik Steiner, Stanford CESTA)
    "citypop.csv": "https://raw.githubusercontent.com/cestastanford/historical-us-city-populations/master/data/1790-2010_MASTER.csv",
    # The year each route number was first used
    "wiki_nc.html": "https://en.wikipedia.org/wiki/List_of_state_highways_in_North_Carolina",
    "wiki_us.html": "https://en.wikipedia.org/wiki/List_of_U.S._Highways_in_North_Carolina",
}

UNZIP = {
    "NCRouteCharacteristics.gdb.zip": "rc",
    "CountyBoundaryShoreline.gdb.zip": "CountyBoundaryShoreline",
    "MunicipalBoundary.gdb.zip": "MunicipalBoundary",
    "ahcb_nc.zip": "ahcb",
    "atack_rr.zip": "atack",
    "cb_bg.zip": "cb",
    "cb_state.zip": "cb",
}

DEM_ZOOM, DEM_BOX = 9, (-84.9, 33.3, -75.0, 37.2)


def get(url, path):
    if path.exists() and path.stat().st_size > 200:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_suffix(path.suffix + ".part")
    r = subprocess.run(["curl", "-sSfL", "--max-time", "1800", "-o", str(part), url])
    if r.returncode:
        sys.exit(f"could not download {url}")
    part.rename(path)
    return True


def tile(lon, lat, z):
    n = 2 ** z
    return int((lon + 180) / 360 * n), int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)


def stip():
    """NCDOT's project list, a page of 500 at a time: the service's own description, then points (0) and lines (1)."""
    at, out = "https://gis11.services.ncdot.gov/arcgis/rest/services/NCDOT_STIP/MapServer", RAW / "stip"
    get(f"{at}?f=json", out / "service.json")
    for layer in (0, 1):
        if (out / f"f{layer}.json").exists():
            continue
        rows = []
        while True:
            ask = f"{at}/{layer}/query?where=1%3D1&outFields=*&returnGeometry=true&outSR=2264&orderByFields=OBJECTID&resultOffset={len(rows)}&resultRecordCount=500&f=json"
            page = json.loads(subprocess.run(["curl", "-sSf", "--max-time", "120", ask], capture_output=True, check=True).stdout).get("features", [])
            rows += page
            if len(page) < 500:
                break
            time.sleep(.5)
        (out / f"f{layer}.json").write_text(json.dumps(rows))
        print("got  stip", layer, len(rows), flush=True)


def water():
    """For the ferries: the Census water areas of every county, its lines where a river is too narrow to be one, and NCDOT's ferry lines."""
    tiger = "https://www2.census.gov/geo/tiger/TIGER2026"
    for c in range(1, 200, 2):
        get(f"{tiger}/AREAWATER/tl_2026_37{c:03}_areawater.zip", RAW / "water" / f"tl_2026_37{c:03}_areawater.zip")
    for c in (1, 3, 7, 17, 35, 37, 45, 47, 51, 53, 57, 59, 67, 71, 79, 83, 85, 91, 97, 101, 107, 109, 117, 119, 123, 125, 131, 133, 135, 141, 147, 151, 153, 155, 159, 161, 163, 167, 191, 197):
        get(f"{tiger}/LINEARWATER/tl_2026_37{c:03}_linearwater.zip", RAW / "wline" / f"tl_2026_37{c:03}_linearwater.zip")
    get("https://services.arcgis.com/NuWFvHYDMVmmxMeM/ArcGIS/rest/services/NCDOT_FerryRoutes/FeatureServer/0/query?where=1%3D1&outFields=*&outSR=4326&f=geojson", RAW / "ferry" / "routes.json")
    print("have water and ferry lines", flush=True)


def signs():
    """The state's highway historical markers: its map service, its website's list of their pages, and the pages of the signs the map service has no words for."""
    out, site = RAW / "signs", "https://www.dncr.nc.gov"
    get("https://gis2.ncdcr.gov/dncrgis/rest/services/NCHHM_Public/NC_Highway_Historical_Markers/MapServer/0/query?where=1%3D1&outFields=*&returnGeometry=true&outSR=2264&resultRecordCount=2000&f=json", out / "gis.json")
    if (out / "extra.json").exists():
        return

    def ask(url):
        time.sleep(.8)
        return subprocess.run(["curl", "-sSf", "--max-time", "90", "--retry", "3", url], capture_output=True, check=True).stdout.decode()

    pages, number = {}, re.compile(r"\(([A-Z]{1,3})\s*-\s*(\d{1,3})\)\s*$")
    found = lambda t: pages.update({u: html.unescape(n).strip() for u, n in re.findall(r'<a href="(/blog/[^"]+)" itemprop="url" title="([^"]*)">', t)})
    first = ask(f"{site}/historicalmarkers")
    for i in range(int(max(re.findall(r"\?page=(\d+)", first), key=int)) + 1):
        found(ask(f"{site}/historicalmarkers?page={i}"))
    tag = lambda t: (m := number.search(t)) and f"{m[1]}-{m[2]}"
    rows = {f["attributes"]["HPOPUB.DBO.NCMarkers.ID"]: f["attributes"] for f in json.loads((out / "gis.json").read_text())["features"]}
    for k in [k for k in rows if k not in {tag(t) for t in pages.values()}]:  # the list leaves some out from one page to the next, so those are asked for by number
        found(ask(f"{site}/historicalmarkers?field_subtitle_value={k}"))
    (out / "pages.json").write_text(json.dumps(pages, indent=0, ensure_ascii=False))
    bare, extra = {k for k, a in rows.items() if not (a["HPOPUB.DBO.NCHHM_Markers.MarkerText"] or "").strip()}, {}
    for u, t in pages.items():
        if tag(t) in bare or tag(t) not in rows:
            s = ask(site + u)
            s = re.sub(r"(?s)<(script|style|svg).*?</\1>", "", s[s.find("<main"):s.find("</main>")])
            s = html.unescape(re.sub(r"<[^>]+>", "", re.sub(r"(?i)<(br|/p|/div|/h\d|/li|/strong)[^>]*>", "\n", s)))
            extra[u] = re.sub(r"\n\s*\n+", "\n", re.sub(r"[ \t\xa0]+", " ", s))[:2600]
    (out / "extra.json").write_text(json.dumps(extra, indent=0, ensure_ascii=False))
    print("got  signs", len(rows), len(pages), len(extra), flush=True)


def main():
    stip()
    water()
    signs()
    for name, url in FILES.items():
        new = get(url, RAW / name)
        print("got " if new else "have", name, flush=True)
        if new and "wikipedia" in url:
            time.sleep(5)
    for name, folder in UNZIP.items():
        out = RAW / folder
        if not out.exists() or name == "cb_state.zip":
            with zipfile.ZipFile(RAW / name) as z:
                z.extractall(out)
    if not (RAW / "old-maps").exists():  # place names, for the search box
        old = str(RAW / "old-maps")
        subprocess.run(["git", "clone", "-q", "--depth", "1", "--filter=blob:none", "--sparse", "https://github.com/bahretc/old-maps", old], check=True)
        subprocess.run(["git", "-C", old, "sparse-checkout", "set", "names"], check=True)
    lakes = "https://raw.githubusercontent.com/bahretc/old-maps/main/lakes/"
    get(lakes + "index.json", RAW / "lakes" / "index.json")
    for i, _, _, w, s, e, n in json.loads((RAW / "lakes" / "index.json").read_text()):
        if e > -84.4 and w < -75.3 and n > 33.8 and s < 36.75:
            get(lakes + f"{i}.json", RAW / "lakes" / f"{i}.json")
    x0, y0 = tile(DEM_BOX[0], DEM_BOX[3], DEM_ZOOM)
    x1, y1 = tile(DEM_BOX[2], DEM_BOX[1], DEM_ZOOM)
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            get(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{DEM_ZOOM}/{x}/{y}.png", RAW / "dem" / f"{DEM_ZOOM}_{x}_{y}.png")
    print("elevation tiles ready")


if __name__ == "__main__":
    main()
