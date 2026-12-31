# NC road history

A map of North Carolina's state road system that runs through time. Each road shows up in the year it was built or joined the system, on top of the county lines, railroads and towns of that year. It covers 1665 to 2026, with roads from 1921.

**Open the map:** https://bahretc.github.io/nc-road-history/

- **Year:** drag the slider, use the arrow keys, or press play. The chart over the slider is paved and unpaved state miles.
- **Tap a road** for its number, county, length, date and project number, and a link to [old maps](https://github.com/bahretc/old-maps) of that spot near that year. Towns, bridges, railroads and counties work too.
- **Layers:** route classes, planned roads, bridges by year built, railroads, towns by population, homes by decade built, people per square mile, county lines, relief.
- **Key dates:** 17 dates with sources. Each one sets the year and moves the map.
- **Table:** every Interstate, US and NC section with county, year, miles and project. Pick a row to go there.
- **Compare:** any year beside 2026.
- **Link:** the address bar keeps the year, place and layers.

## Run it

There is no build step and there are no libraries. From this folder:

    python3 -m http.server

Then open http://localhost:8000. The live page is GitHub Pages serving the `main` branch, so a push to `main` updates it.

## What the years mean

The year is NCDOT's `AddDate`: "The construction date for the section of the road (or, if built already, the date when the road was added to the state maintenance system)." Colors and route numbers are today's.

About 28% of the miles have no date (`12/31/1901` in the file means unknown). Those are drawn from a stand-in year, marked as such when you tap them, and can be turned off:

| Kind of road | Drawn from |
| --- | --- |
| New construction or relocation on record | The year of that work |
| Sections listed in `pipeline/overrides.csv` | The published opening year |
| Other freeways | The nearest dated freeway on the same route |
| US routes | 1921, when the state highway system began |
| NC routes | The year the number was first used, no later than 1931 |
| Secondary roads | 1931, when the state took over the county roads |

About 30,000 miles are dated 12/31/1930 in the file. Those are the county roads the state took over on July 1, 1931, so they are drawn in 1931.

I-485 uses published opening dates throughout, because the dates on file for it are up to 14 years off. Other urban freeways could have the same problem. If you find one, add a line to `pipeline/overrides.csv` and rebuild.

**How close it is:** added up, the roads drawn for any year since 1933 come to 89% to 100% of the state miles NCDOT published for that year. It runs low in the middle decades because roads that have since left the state system aren't in today's file. `pipeline/check.py` tests this and the figures in the key dates.

**Not shown:** city streets the state doesn't maintain, abandoned roads, and where a road ran before it was moved. Railroads stop at 1911. Homes and bridges are the ones standing today.

## Rebuild the data

NCDOT updates its road file about four times a year. To pick up a new one, delete `pipeline/raw/NCRouteCharacteristics.gdb.zip` and the `rc` folder beside it, then:

    pip install -r pipeline/requirements.txt
    python pipeline/build.py

The first run downloads about 500 MB of public files into `pipeline/raw`, which is not in the repository. `python tests/smoke.py` then opens the page in a browser and works through it.

## Files

| | |
| --- | --- |
| `index.html`, `style.css` | The page. Every color, for the map too, is at the top of `style.css` |
| `js/main.js` | Loading, the clock, panels, find, table, tap details |
| `js/map.js` | Camera, touch and mouse, land, names, route markers |
| `js/gl.js` | Draws the roads, homes and bridges with WebGL 2, or on a plain canvas where that is turned off |
| `js/geo.js` | State plane to latitude and longitude, and unpacking of lines |
| `data/` | What the page loads. All but `dates.json` comes from the pipeline |
| `pipeline/` | Downloads, processing and checks |

The map is drawn in NAD83 / North Carolina state plane, US survey feet (EPSG 2264). Lines are thinned to within 45 feet of NCDOT's.

## Where things come from

- **Roads, towns, project numbers and year-end miles:** NCDOT GIS Unit, [Road Characteristics](https://connect.ncdot.gov/resources/gis/pages/gis-data-layers.aspx) (October 2026) and the [2024 Highway and Road Mileage report](https://connect.ncdot.gov/resources/State-Mapping/Documents/highwayroadmileage_2024.pdf).
- **First use of route numbers and some opening dates:** Wikipedia, CC BY-SA 4.0. The pages are listed in `pipeline/fetch.py` and `pipeline/overrides.csv`.
- **County lines:** *Atlas of Historical County Boundaries*, ed. by John H. Long. Chicago: [The Newberry Library](https://publications.newberry.org/ahcb). CC0.
- **Railroads:** Jeremy Atack, "Historical Geographic Information Systems (GIS) database of U.S. Railroads for 1826 to 1911" (May 2016; revised October 31, 2023), [from his page](https://my.vanderbilt.edu/jeremyatack/data-downloads/).
- **People and homes:** US Census Bureau: *Population of States and Counties of the United States: 1790 to 1990*, the 2000, 2010 and 2020 censuses, and the 2020 to 2024 American Community Survey (table B25034). County counts for 1900 to 1990 by way of [NBER](https://data.nber.org/census/population/cencounts/cencounts.csv).
- **Town populations:** US Census Bureau and Erik Steiner, Spatial History Project, [Center for Spatial and Textual Analysis](https://github.com/cestastanford/historical-us-city-populations), Stanford University.
- **Bridges:** FHWA, [National Bridge Inventory](https://www.fhwa.dot.gov/bridge/nbi.cfm), 2025.
- **Reservoirs:** USGS and US Army Corps of Engineers, by way of [old-maps](https://github.com/bahretc/old-maps).
- **Relief:** [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) on AWS, from USGS 3DEP and SRTM.
- **Lettering:** Overpass, SIL Open Font License, see `font/LICENSE.txt`.
