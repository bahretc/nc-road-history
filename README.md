# NC road history

A map of North Carolina's state road system that runs through time. Each road shows up in the year it was built or joined the system, on top of the county lines, railroads and towns of that year. Tap one and it tells how it got built and what else was going on then. It runs from 1665 to 2035: old trails and wagon roads at first, state roads from 1921, and what NCDOT plans to build after 2026.

**Open the map:** https://bahretc.github.io/nc-road-history/

- **Year:** drag the slider, use the arrow keys, or press play. The chart over the slider is paved and unpaved state miles.
- **Search:** road numbers and names (`I-40`, `hwy 12`, `SR 1217 Dare`, `Mill Creek Rd`), a road near a place (`US 17 New Bern`), crossings (`US 17 at NC 55`), towns, counties, landmarks, historical markers by name, number or a word on the sign (`D-112`, `Blackbeard`), ZIP codes, street addresses, latitude and longitude, and state plane feet. The target button finds the roads around you.
- **Tap a road** for a pop-up with its history there, what else happened that year, its date and project number, the other routes on it, and a link to [old maps](https://github.com/bahretc/old-maps) of that spot near that year. Towns, bridges, railroads and counties work too.
- **Full story:** a timeline beside the map. Scroll it, or press play, and the road gets built as you read.
- **Before:** today's Interstates, and the freeways and bypasses on US and NC routes, as see-through bands over the last detailed USGS map from before they were built. Follow a road end to end, hide it, wipe between then and now, or pick from a list of places. The pop-up of a road that has such a map goes straight there.
- **Drive:** pick two places and see how long the drive took in any year from 1921 on. Drag the line to send it another way, or add stops. The chart over the slider turns into the time by year.
- **Old highways and roads that are gone:** slide back and local roads turn into the highways they used to be. Roads under lakes, inside bases, washed out or left behind when the highway was moved show as dashes, with what happened to them.
- **What is left of them:** each old local road says whether the state's newest aerial photo still shows a lane there, and can show the photo with the road marked on it.
- **Ferries:** every one that runs and 141 that are gone, with their years, what took their place, stories and sources.
- **Ride a ferry:** on board, the page follows the boat by the phone's location and tells what it is passing. It also works from home, and out on the water without a signal once it has been opened. The location never leaves the phone. Straight there: https://bahretc.github.io/nc-road-history/#y2026-w
- **Why then:** the pop-up of a secondary road says why it came into the state system when it did, with the statute or the newspaper it comes from.
- **Historical markers:** 1,669 of the state's silver signs, each from the year it was made, with its words the way they are cast, what has happened to it since and the state's write-up. A drive and a road's story list the ones they pass.
- **Markers on the road:** reads each one out loud as you come up to it, by the phone's location, so nobody has to slow down to read it. Straight there: https://bahretc.github.io/nc-road-history/#y2026-k
- **Layers:** route classes, planned roads, roads that are gone, old highways, ferries, historical markers, bridges by year built, old trails and wagon roads, railroads, towns by population, homes by decade built, people per square mile, county lines, relief.
- **Dates:** 21 dates with sources. Each one sets the year and moves the map.
- **Table:** every Interstate, US and NC section with county, year, miles and project. Pick a row to go there.
- **Compare:** any year beside 2026.
- **Link:** the address bar keeps the year, place, layers, road, story, drive, ferry and marker, so any view can be sent to someone.

## Run it

There is no build step and there are no libraries. From this folder:

    python3 -m http.server

Then open http://localhost:8000. The live page is GitHub Pages serving the `main` branch, so a push to `main` updates it.

After changing anything but the stories, run `python pipeline/stamp.py`. It writes `files.json`, the list of fingerprints that `sw.js` goes by to keep a copy of the site on the visitor's device. Without it, people who have been here before keep getting the old version. `pipeline/build.py` runs it at the end.

## How it stays quick

- The first picture comes from one small file, `data/start.json`. The rest loads around it, and the full secondary roads (1.2 MB) only when you zoom in or the connection is a roomy one.
- Unpacking happens in a background worker, so the page answers while it loads.
- Moving the map only slides layers that are already drawn. They reach past the edges of the screen and are redrawn one at a time.
- A failed download is tried again, or waits for the signal to come back.
- `sw.js` keeps a copy on the device, so the next visit starts at once, with or without a signal. A new version comes in by itself.

## What the years mean

The year is NCDOT's `AddDate`: "The construction date for the section of the road (or, if built already, the date when the road was added to the state maintenance system)." Colors are today's. Route numbers are too from 1941 on, and before that they come from the state's county maps of 1930 and 1936 where a road is on them.

About 28% of the miles have no date (`12/31/1901` in the file means unknown). Those are marked as such when you tap them, and can be turned off. The pop-up lists what there is on their age: the state's county maps, USGS maps, bridges, the state's own road news, old newspapers, ordinances, petitions, houses, the SR numbers next to it. Where that shows a road came later, it is drawn from the year the evidence points to. [EVIDENCE.md](EVIDENCE.md) has the method, the numbers and what could not be found. The rest are drawn from a stand-in year:

| Kind of road | Drawn from |
| --- | --- |
| New construction or relocation on record | The year of that work |
| Sections listed in `pipeline/overrides.csv` | The published opening year |
| Other freeways | The nearest dated freeway on the same route |
| US routes | 1921, when the state highway system began |
| NC routes | The year the number was first used, no later than 1931 |
| NC routes numbered later that were state highways on the survey of 1930 | 1930 |
| US and NC routes that were county roads on that survey | 1931 |
| Secondary roads | 1931, when the state took over the county roads |

About 30,000 miles are dated 12/31/1930 in the file. Those are the county roads the state took over on July 1, 1931, so they are drawn in 1931.

I-485 uses published opening dates throughout, because the dates on file for it are up to 14 years off. Other urban freeways could have the same problem. If you find one, add a line to `pipeline/overrides.csv` and rebuild.

**How close it is:** added up, the roads drawn for any year since 1933 come to 89% to 100% of the state miles NCDOT published for that year. It runs low in the middle decades because roads that have since left the state system aren't in today's file. `pipeline/check.py` tests this and the figures in the key dates.

**Not shown:** city streets the state doesn't maintain, and most of the small roads that were given up before a good map had them. Railroads stop at 1911. Homes and bridges are the ones standing today.

## Edit the stories

The histories are plain text in `stories/`, and the page reads those files as they are. Edit one on GitHub, save it to `main`, and the site has it a minute later. The top of each file says how it is laid out. In `interstate.txt`, `us.txt` and `nc.txt` a route looks like this:

    NC 12 | North Carolina Highway 12
    A sentence or two that sums up the road.
    1963 What happened that year. [Dare]

The counties in brackets are where the map goes for that event. `meanwhile.txt` has one line for each of the other events:

    1968 US Dr. King is killed in Memphis. | Assassination of Martin Luther King Jr.

The part after the bar is the Wikipedia article it came from. `python pipeline/check.py` reads all four files and points at any line it can't make out. Secondary roads and business, alternate and bypass routes have no file: `js/stories.js` puts theirs together from the data.

## Rebuild the data

NCDOT updates its road file about four times a year. To pick up a new one, delete `pipeline/raw/NCRouteCharacteristics.gdb.zip` and the `rc` folder beside it, then:

    pip install -r pipeline/requirements.txt
    python pipeline/build.py

The first run downloads about 500 MB of public files into `pipeline/raw`, which is not in the repository. `python tests/smoke.py` then opens the page in a browser and works through it.

## Files

| | |
| --- | --- |
| `index.html`, `style.css` | The page. Every color, for the map too, is at the top of `style.css` |
| `js/main.js` | Loading, the clock, panels, table, tapping and hovering, the link |
| `js/search.js` | The search box |
| `js/card.js` | The pop-up |
| `js/tale.js` | The full story and its play button |
| `js/stories.js` | Reads the story files, and writes stories for roads without one |
| `js/clues.js` | What shows the age of a road with no date on file |
| `js/why.js` | Why a secondary road joined when it did, by era |
| `js/before.js`, `js/scans.js` | Before the Interstate, and the reader for the scanned maps |
| `js/plan.js` | NCDOT's project list, for the years after 2026 |
| `js/gone.js` | Old highways, the numbers roads used to have, and roads that are gone |
| `js/drive.js`, `js/way.js`, `js/wayworker.js` | The drive: the panel and the pins, how fast each road was and the way through them, and the background half |
| `js/ferry.js`, `js/ride.js` | The ferries' pop-ups, and the ride |
| `js/sign.js`, `js/road.js` | The historical markers, and reading them out on the road |
| `js/here.js` | Following the device's location, for the ride and the markers |
| `js/shield.js` | Route signs |
| `js/core.js` | What the other scripts share: the year, the layers, the data, downloads and retries |
| `js/build.js`, `js/worker.js`, `js/net.js` | Unpacking the data in the background |
| `js/map.js` | Camera, touch and mouse, land, names, route markers, and what gets redrawn when |
| `js/gl.js` | Draws the roads, homes and bridges with WebGL 2, or on a plain canvas where that is turned off |
| `js/geo.js` | State plane to latitude and longitude, and unpacking of lines |
| `stories/` | The route histories and what else was going on, in plain text |
| `data/` | What the page loads. All but `dates.json`, which is written by hand, and `lost.json`, which took some 700 old maps and the state's aerial photos, comes from the pipeline. What is known about the ferries is written in `pipeline/ferries.toml`, and the stories for the ride in `pipeline/rides.toml`, so edit those and run `pipeline/ferries.py`. What happened to the historical markers themselves is in `pipeline/signs.toml` (`pipeline/signs.py`). `pipeline/pack.py` makes the small files for the first picture out of the others |
| `sw.js`, `files.json`, `app.webmanifest` | The copy kept on the device, and what a home screen icon needs |
| `pipeline/` | Downloads, processing and checks |
| `EVIDENCE.md` | How the roads with no date were looked into, where the old highways, lost roads and ferries come from, and how the drive times are worked out |

The map is drawn in NAD83 / North Carolina state plane, US survey feet (EPSG 2264). Lines are thinned to within 45 feet of NCDOT's.

## Where things come from

- **Roads, towns, project numbers and year-end miles:** NCDOT GIS Unit, [Road Characteristics](https://connect.ncdot.gov/resources/gis/pages/gis-data-layers.aspx) (October 2026) and the [2024 Highway and Road Mileage report](https://connect.ncdot.gov/resources/State-Mapping/Documents/highwayroadmileage_2024.pdf).
- **First use of route numbers and some opening dates:** Wikipedia, CC BY-SA 4.0. The pages are listed in `pipeline/fetch.py` and `pipeline/overrides.csv`.
- **Old highways, route numbers that are gone and when roads were moved:** [NC Roads Annex](http://www.vahighways.com/ncannex/). `pipeline/was.csv`, `past.csv` and `gone.json` name the page for each. The newest of the highways that are gone were traced from the Census Bureau's road files of 2010.
- **Ferries and the stories on the ride:** `pipeline/ferries.toml` and `pipeline/rides.toml` name the source of every entry. Most are the state's own magazine and reports, its highway markers, its county maps, the state map of 1833 at the Library of Congress, the National Park Service and Wikipedia.
- **Historical markers:** NC Highway Historical Marker Program, Department of Natural and Cultural Resources: its public map service, its website and, for the newest ones, the crossing its page names.
- **Rivers:** USGS National Hydrography Dataset, and the Census Bureau's water areas for how wide they are.
- **Aerial photos:** [NC OneMap](https://www.nconemap.gov/), NC Center for Geographic Information and Analysis and the NC 911 Board, 2023 to 2026. Farm tracks to learn from: OpenStreetMap contributors, ODbL.
- **Drive speeds:** the sources are in [EVIDENCE.md](EVIDENCE.md#how-long-a-drive-took).
- **Route histories and other events:** Wikipedia, CC BY-SA 4.0. Each story and event names its article.
- **Road news and reports:** State Highway Commission of North Carolina, *North Carolina Highways & Public Works* (1945 to 1948), *North Carolina Roadways* (1950 to 1973) and the biennial reports of 1922, 1924 and 1926, put online by the State Library of North Carolina at the [Internet Archive](https://archive.org/details/statelibrarynorthcarolina). `pipeline/news.csv` names the issue for each item.
- **County maps:** NCDOT, [old county maps](https://xfer.services.ncdot.gov/imgdot/DOTCountyMaps/historic/), 1930 to 2000. `pipeline/county_maps.json` has the page each county is on.
- **Planned projects:** NCDOT's [2026 to 2035 STIP](https://gis11.services.ncdot.gov/arcgis/rest/services/NCDOT_STIP/MapServer), the list published December 9, 2026. The year is the fiscal year the construction contract is due, and the cost is what is left to pay for.
- **Old trails and wagon roads:** the state's highway markers ([NCDNCR](https://www.dncr.nc.gov/)), W. E. Myer, [Indian Trails of the Southeast](https://archive.org/details/annualreportofbu42smithso) (1928), [NCpedia](https://www.ncpedia.org/), and the [National Park Service](https://www.nps.gov/trte/learn/historyculture/upload/NC_Counties_sm.pdf) for the ones the Army surveyed in 1837. `pipeline/trails.json` names the source of each.
- **Why roads joined:** North Carolina General Statutes, chapter 136, and newspapers at [DigitalNC](https://newspapers.digitalnc.org/). `js/why.js` has them, and `pipeline/papers.csv` has what old papers say about particular roads.
- **Old maps:** US Geological Survey, [Historical Topographic Map Collection](https://www.usgs.gov/programs/national-geospatial-program/historical-topographic-maps-preserving-past), with the Army Map Service's maps of the 1950s in it. The page loads the ones under Before from the Survey's file store as you look.
- **State ordinances and road board petitions:** NCDOT's route change files, 1961 on, the petition numbers in its road file, and the Board of Transportation's minutes, 1996 on.
- **Building years:** county tax records in 30 counties, by way of [NC OneMap](https://www.nconemap.gov/).
- **Place names:** US Geological Survey and US Census Bureau, by way of [old-maps](https://github.com/bahretc/old-maps).
- **Street addresses:** [NC OneMap](https://www.nconemap.gov/), AddressNC. The page asks it as you type an address. That, the old maps under Before and an aerial photo you ask for are the only times it talks to another site.
- **County lines:** *Atlas of Historical County Boundaries*, ed. by John H. Long. Chicago: [The Newberry Library](https://publications.newberry.org/ahcb). CC0.
- **Railroads:** Jeremy Atack, "Historical Geographic Information Systems (GIS) database of U.S. Railroads for 1826 to 1911" (May 2016; revised October 31, 2023), [from his page](https://my.vanderbilt.edu/jeremyatack/data-downloads/).
- **People and homes:** US Census Bureau: *Population of States and Counties of the United States: 1790 to 1990*, the 2000, 2010 and 2020 censuses, and the 2020 to 2024 American Community Survey (table B25034). County counts for 1900 to 1990 by way of [NBER](https://data.nber.org/census/population/cencounts/cencounts.csv).
- **Town populations:** US Census Bureau and Erik Steiner, Spatial History Project, [Center for Spatial and Textual Analysis](https://github.com/cestastanford/historical-us-city-populations), Stanford University.
- **Bridges:** FHWA, [National Bridge Inventory](https://www.fhwa.dot.gov/bridge/nbi.cfm), 2025.
- **Reservoirs:** USGS and US Army Corps of Engineers, by way of [old-maps](https://github.com/bahretc/old-maps).
- **Relief:** [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) on AWS, from USGS 3DEP and SRTM.
- **Lettering:** Overpass, SIL Open Font License, see `font/LICENSE.txt`.
