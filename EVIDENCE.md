# Roads with no date on file

About 28% of the state road miles (22,600 of 80,800) have no date in NCDOT's Road Characteristics file. Half of that is US and NC routes, because the file has almost no dates for them before about 1960. The other half is secondary roads, and 95% of those are in 29 counties in the mountains and the western Piedmont where the file is mostly blank. So it is a gap in the records, not a set of odd roads.

This is how the evidence on their age was put together. It is evidence, not a date on file, and the map says so.

## What came out of it

| | Miles |
| --- | --- |
| No date on file | 22,600 |
| Secondary roads among them | 11,000 |
| of those, on the state's survey of 1930, the year before it took over the county roads | 8,700 |
| of those, on the state's county maps by 1936 | 9,700 |
| US and NC routes among them | 11,500 |
| of those, state highways on the survey of 1930 | 5,700 |
| of those, still county roads on the survey of 1930 | 3,000 |
| Given a later year than 1931 | 2,350 |

So the takeover of 1931 is the right year for about 90% of the undated secondary roads.

Where the later years come from:

| | Secondary, miles | US and NC, miles |
| --- | --- | --- |
| The state's county maps | 910 | 400 |
| The state's own road news | | 320 |
| Bridges | | 260 |
| Petitions to the road board | 100 | |
| SR numbers next to it | 95 | |
| Ordinances | | 80 |
| Two USGS maps, one without it and a later one with it | | 60 |
| The road it comes off of | 55 | |
| Published histories | | 50 |
| Houses | 20 | |
| Old newspapers | 3 | |

Three things change the stand-in year without going past 1931. US and NC routes that were still county roads on the survey are drawn from 1931 (3,000 miles). NC routes that got their number later but were state highways on the survey are drawn from 1930 (750). About 380 miles take the year of a state project of the 1920s.

## The state's county maps

NCDOT keeps its old county maps online, [13 books from 1930 to 2020](https://xfer.services.ncdot.gov/imgdot/DOTCountyMaps/historic/). The first is the North Carolina County Road Survey of 1930, made by the Highway Commission with the State Tax Commission and the U.S. Bureau of Public Roads. It has every county road in all 100 counties. State highways have a number in a diamond on them, and county roads a letter in a circle.

Eleven of the books were used: 1930, 1936, 1944, 1949, 1953, 1957, 1962, 1968, 1980, 1990 and 2000. Each county's page was lined up with today's roads. A program then followed each road across each page, measured the ink under its line next to the same measure a little to each side, and looked for a line of the same shape nearby. What counts as a road was learned from the roads that do have dates, with every county and every length of road given the same weight. `pipeline/county_maps.json` has the page each county is on, and the pop-up links to it.

How far to trust it:

- 80 undated roads were judged by eye on the survey and the later maps. Those judgments were used to set the reading right. An earlier version had put only half of the undated secondary miles on the survey, and this is what showed it was wrong.
- 36 more were picked at random afterward, most of them from the roads given a later year, and judged by eye without knowing that year. 30 were clear enough to judge. The year was within 5 years of what the maps show for 24 of them, and within 10 for 28.
- 260 long stretches of US and NC route, 1,900 miles, that seemed to be missing from the early maps were looked at one at a time. About 390 miles of them really were. For 340 miles it was not possible to tell, and those keep the stand-in year.
- State highway or county road was first read from how wide the line on the survey is. That made state highways of about 1,270 miles that were still county roads, because the survey draws some county roads wide and dashed. A newspaper showed it: the [Cleveland Star of October 1, 1934](https://newspapers.digitalnc.org/lccn/sn97064509/1934-10-01/ed-1/seq-7/) has the state taking on today's NC 198 as a highway, and this file had it as one by 1930. 671 stretches, 2,980 miles, were then looked at one at a time for the number or the letter on them, and the years were put right. The paper's count fits. It says the state highways grew by 1,630 miles from the survey to July 1934 ([August 13, 1934](https://newspapers.digitalnc.org/lccn/sn97064509/1934-08-13/ed-1/seq-5/)).
- Where the state's reports of the 1920s say it built the road, the survey is not used.
- The survey has mistakes of its own. Some roads on it were not there at all, says [The Pilot of August 17, 1934](https://newspapers.digitalnc.org/lccn/sn92073968/1934-08-17/ed-1/seq-3/).

The survey pages for Chatham, Clay and Dare don't line up, and neither do a few later ones, so nothing is said from those. The year is the one on NCDOT's book. A single page can be a year or two older.

## Why roads joined when they did

On July 1, 1931 the state took every county road in the state, about 47,000 miles, because the counties could no longer pay for them ([G.S. 136-51](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_136/GS_136-51.html)). After that a road had to be added one at a time. The pop-up of a secondary road gives the rule in force in the year it is drawn. That is the rule of the time, not something on file for that road.

- **1932 to 1941.** People asked the county commissioners, and the commissioners asked the state ([G.S. 136-62](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_136/GS_136-62.html)). By 1936 the state had added 2,054 miles to the county road system, says the Commission's report of that year. It took on another 1,717 from July 1937 to July 1941 ([Bryson City Times, October 30, 1941](https://newspapers.digitalnc.org/lccn/sn91068047/1941-10-30/ed-1/seq-8/)).
- **1942 to 1945.** The highway chairman said no roads would be added until the war was over ([Transylvania Times, April 16, 1942](https://newspapers.digitalnc.org/lccn/sn91068098/1942-04-16/ed-1/seq-9/)).
- **1946 to 1949.** Petitions again, with a yearly limit for each county, 7½ miles in Duplin, and at least four families to the mile ([Wallace Enterprise, September 12, 1949](https://newspapers.digitalnc.org/lccn/sn94058243/1949-09-12/ed-1/)). Each highway division could add 75 miles a year, and the one around Asheville had used that up by April 1950 ([Yancey Record, April 6, 1950](https://newspapers.digitalnc.org/lccn/sn95072281/1950-04-06/ed-1/seq-1/)).
- **1950 on.** The state doubled what it took on, from 750 to 1,500 miles a year ([Journal-Patriot, June 15, 1950](https://newspapers.digitalnc.org/lccn/sn85042127/1950-06-15/ed-1/seq-11/)).
- **1955.** 75 miles of unimproved road a year for each of the 14 divisions, four houses to the mile, and at least three in all ([Kings Mountain Herald, December 1, 1955](https://newspapers.digitalnc.org/lccn/sn98058845/1955-12-01/ed-1/seq-15/)).
- **1957 on.** A street in a subdivision had to be paved first ([Taylorsville Times, October 24, 1957](https://newspapers.digitalnc.org/lccn/sn97064600/1957-10-24/ed-1/seq-10/)).
- **1958 on.** In August 1957 the state said it would add no more until January. After that a road had to be a fifth of a mile long, with four homes or other users, or five to the mile over a mile, and a 60-foot right of way ([Forest City Courier, August 22, 1957](https://newspapers.digitalnc.org/lccn/sn91068175/1957-08-22/ed-1/seq-1/)). It was still like that in 1966 ([Yancey Record, July 28, 1966](https://newspapers.digitalnc.org/lccn/sn95072281/1966-07-28/ed-1/seq-3/)).
- **1970 on.** Five families on a road up to a mile long, and four homes for each tenth of a mile of subdivision street ([Cherokee Scout, October 9, 1969](https://newspapers.digitalnc.org/lccn/sn95072291/1969-10-09/ed-1/seq-12/)).
- **October 1975 on.** Developers build public streets to the state's standards, and the state takes them over on petition ([G.S. 136-102.6](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_136/GS_136-102.6.html)).

## The other sources

**USGS maps.** Every detailed USGS map of North Carolina (2,151 different ones) and 14 Army maps at 1:250,000 from the 1950s, read the same way. It was first tried on roads whose age is known:

- Roads from the 1931 takeover were found 96 to 97% of the time on 1:24,000 maps from the 1950s on.
- Road shapes put down in the wrong place still seemed to fit 2 to 3% of the time.
- Old roads were wrongly called missing 1 to 2% of the time.

A road counts as built later only if a map leaves it out while drawing the old roads around it. One weak reading alone is not used. Where a USGS map and a county map disagree, the USGS map wins, since it is drawn much larger.

**The State Highway Commission's own news.** *North Carolina Highways & Public Works* (1945 to 1948) and *North Carolina Roadways* (1950 to 1973), read by route and place, for openings, contracts and work under way. `pipeline/news.csv` has 114 of them with the issue and a link. 84 tell of new road on a route with no date there, and for 73 of those the USGS maps, read on their own, already showed a stretch at that place that came later and in the right years.

**The Commission's reports of 1922, 1924 and 1926.** They list the first state projects county by county. 240 of them, about 2,400 miles, could be placed on today's roads by their ends and their length. They are in `pipeline/projects.csv` and `pipeline/project_roads.csv`.

**Petitions.** NCDOT's road file has a road board petition number on about 130 miles of undated secondary road. On roads that have a date, the year of the petition and the date agree within a year 95% of the time. The board's minutes are in the state's web archive back to 1996.

**Ordinances.** NCDOT's route change files from 1961 on, 220 of 258. The other 38 are listed but not on the server.

**Bridges.** The year built of the bridges and large culverts on the road, from the National Bridge Inventory.

**SR numbers.** The state started numbering the secondary roads in the summer of 1959 ([The Pilot, October 22, 1959](https://newspapers.digitalnc.org/lccn/sn92073968/1959-10-22/ed-1/seq-15/)), and each county gave the numbers out in batches. Where at least 7 of the 12 nearest numbers have dates within 6 years of each other, a road's own date falls within 3 years of the middle one 93 to 95% of the time (tried on roads that have dates).

**The road it comes off of.** A road whose only way out is a road that came in 1975 did not come in before that. On roads with dates this holds 98% of the time up to 1950 and 91 to 95% after.

**Houses.** Tax records in 30 counties give the year each building was built. The early ones on a new street come about 3 years before NCDOT's date. The census count of homes by decade was one of the clues the program had.

**Old newspapers.** The papers on [DigitalNC](https://newspapers.digitalnc.org/) in 87 counties, 1932 to 1995, searched for road petitions and for roads the state added. That brought up about 5,800 pages, from 78 of them. The other 13 counties have no paper there from after 1932, or next to nothing: Anson, Bladen, Cabarrus, Camden, Caswell, Chatham, Cumberland, Currituck, Graham, Greene, Montgomery, Stanly and Wilson. Petitions mostly name a road by the people on it, so few could be matched to a number of today. `pipeline/papers.csv` has the ones that could, with a link to each page:

- 65 roads that have a date, as a test. The paper and NCDOT's file agree on the year for 44 of them and are a year apart or less for 57. A petition passed on from October to December counts for the next year, which is how it came out on these roads.
- 13 roads with no date, which take their year from the paper.
- 4 more where the paper only has the state at work on the road by then, so they are not drawn later than that.

## Old trails and wagon roads

`pipeline/trails.json` has 14 of them, with the source of each: the state's highway markers, W. E. Myer's *Indian Trails of the Southeast* (1928), NCpedia, and a 2006 study of the Cherokee removal by Brett Riggs and Lance Greene for the National Park Service. Eleven are rough lines that join the places the source names. The Unicoi Turnpike, the state road from Franklin to Murphy and the Army road over the Snowbirds follow the Army's survey of 1837, as the Park Service has mapped it. About 50 miles of today's state roads still run on those three, and their pop-ups say so.

## Places that were tried and gave little

- **County commissioners' minutes.** Petitions went through the commissioners, so this is where the rest of the answers are. [Gaston County](https://www.gastongov.com/952/Agendas-Minutes-Videos) has its minutes from 1879 to 2020 online for people to read. They are closed to programs, so they were not searched. Most counties' older minutes are at the State Archives in Raleigh.
- **Family records.** The State Archives' Bible records and family histories tell about people, not roads. Court minutes of the 1800s name the overseer of each road and the neighbors who worked on it. Both can show that a road is older than the state's date, not when the state took it.

If you know a year, add a line to `pipeline/overrides.csv` with the source. It wins over everything here.

## Which map goes under which road

The Before view needs the opposite: for each stretch of highway, the last map that does not have it yet. `pipeline/oldmaps.json` holds the answers, by 7.5-minute cell. It was put together outside the build, from the same 2,151 USGS maps and the same reading:

- A map counts if it is older than the road and the reading says no line runs along it. Where the map is more than 15 years older, a doubtful reading in town streets or mountain contours was let through.
- Maps with a purple update count as of the year of the update.
- Every pick for the Interstates was looked at with the road drawn on it. Seven were thrown out because the road, or the work on it, was already there, or the sheet was blank. Others that the reading had rejected were put back.
- That leaves 1,044 of 1,465 Interstate miles with a detailed map from before the road, dated 1903 to 2002, and 945 miles of US and NC routes. Elsewhere the page falls back on 16 Army maps at 1:250,000, dated 1946 to 1955.
- Each sheet is moved by the shift that lines it up best with today's roads, 0 for most and up to 112 meters for a few of the oldest.

## Old highways

`pipeline/was.csv` lists about 1,880 miles of today's secondary roads and town streets that used to carry a US or NC route, with the number and the last year.

| How the year is known | Miles |
| --- | --- |
| The route's own page in the [NC Roads Annex](http://www.vahighways.com/ncannex/), which was put together from the state's official maps | 1,125 |
| The road that took over has a year in NCDOT's file | 411 |
| The name is all there is, such as Old US 70, so no year | 271 |
| Named after a number that is gone, and the Annex has the years of that number | 55 |
| Gone by a certain map | 17 |

A program read what each page of the Annex says was left behind and matched it with NCDOT's file by road number, name and place. Where a page only gives two maps with a few years between them, the later one counts, and the pop-up shows both.

`pipeline/numbers.csv` has the route numbers on the state's county maps of 1930 and 1936. State highways are the heavy lines on those maps. A program laid each heavy line over the roads of today that follow it best, and the numbers beside the lines were read by eye. That gave 4,800 miles a number of 1930 and 8,700 miles a number of 1936. It also turned up 760 more miles of old highway that nothing gives a last year for. Those are drawn as a highway only as long as one of the two maps shows it.

The two lists can be checked against each other. The first has 506 miles that were a highway until after 1937 and also have a number on the 1936 map. The numbers agree on 412 of them, or 81%.

`pipeline/past.csv` has 149 route numbers that are gone or went to another road, with their years and what took their place. It comes from the Annex and from Wikipedia's list of state highways.

## Roads that are gone

**Highways.** `pipeline/gone.json` has 18 of them, 66 miles. They were traced by hand on old maps: USGS maps for most, the state's county map of 1936 for NC 268, and the Census Bureau's road files of 2010 for the newest. Each one has its years, what happened and its sources.

**Local roads.** `data/lost.json` has 18,636 pieces, 4,057 miles, and a program found them:

- It went through 683 USGS maps from 1934 to 1975, which is the oldest detailed map of every 7.5-minute square and a later one for some. It looked for the double lines and the red lines that stand for roads, lined each map up with today's roads, and kept what had no road within about 110 feet.
- A second program scored how much each line looks like a road. It learned from 276 pieces that were sorted by eye. Only pieces with a score of .6 or better were kept.
- Lines that the Census Bureau's map of 2026 still has as a lane were left out, 1,600 miles of them.
- What took a road's place comes from outlines: reservoirs and the year of the dam, freeways and their year, and bases, airports and parks. Where both ends meet the same road and that road runs close by all the way, it counts as an old piece of it.
- 60 pieces picked at random were looked at on their maps. 55 are roads. The rest are two railroads, a runway, a shoal and the edge of a map.
- Nobody wrote down when most of these went. Each is drawn up to the last map that shows it, and it may have lasted much longer.

**What is left of them.** The state has aerial photos of every county, sharp to 6 inches, taken in winter when the leaves are off ([NC OneMap](https://www.nconemap.gov/pages/imagery), 2023 to 2026). A program looked along all 18,636 pieces for a lane:

- About 1,300 of the 4,057 miles still show as a farm lane, a driveway or a track in the woods. The other 2,700 or so left nothing that can be seen from the air. A track under pines can hide, so a few more may be there.
- The program is a small neural network. It learned what a lane looks like from today's small roads and farm tracks (Census Bureau and OpenStreetMap), and then from 408 of the old roads that were looked at by eye.
- In the pop-ups there are three answers. "It's still there" means a lane along most of it, 3,378 pieces. "Nothing of it shows" is 7,285 pieces. For the 7,882 in between, part of it may be there. 91 pieces have no photo, most of them on bases.
- How often it is right, on roads it had not learned from: of 71 it called still there, 93% had a lane along at least half. Of 159 it called gone, 90% had a tenth or less. Then 62 more were picked at random and looked at without knowing its answer: 11 of 12 and 26 of 27.
- The same lines moved over by 500 to 900 feet, where no road was on the old map, came out as a lane for 4% of their length. On the old roads it is 30%.
- The pop-up can show the photo with the old road marked on it. That picture comes from the state's server when it is asked for.

## Ferries

`pipeline/ferries.toml` has 161 of them, 20 running and 141 gone, each with its sources. `pipeline/ferries.py` puts them on the map.

**The ones that run.** NCDOT's seven car routes, its summer boat for people, its emergency route and its three small river ferries, the boats to the national seashore, Bear Island, Bald Head Island and Hazel Creek. The lines of the state's own are NCDOT's ([ferry routes](https://www.ncdot.gov/travel-maps/ferry-tickets-services/routes/Pages/default.aspx)). Minutes are from its 2026 schedule, and tolls from its announcement of December 22, 2026: every route has one from January 1, 2027.

**The state's old ones** are in *North Carolina Roadways* and the Highway Commission's reports, which give the first and last years, the boats and what took their place. Where two accounts differ the entry says so or takes the one that fits other records. The magazine's article of 1970 has the Southport ferry open on February 8, 1965, for instance, but its own account of the opening day and its traffic table only fit 1966.

**The old river ferries.** Most were private, and hardly any have a date. They come from four places:

- The [state map of 1833](https://www.loc.gov/item/2006459002/). Every ferry with a name on it was read off at full size and moved to today's map by way of towns, river mouths and courthouses nearby. Checked against ferries whose place is known, half of them land within 1.7 miles.
- The federal list of place names, which still has 46.
- Roads named for a ferry. Where the road still runs down to the river, that is taken as the spot.
- State highway markers, and the word FERRY on the county maps of 1930 to 1962.

A ferry with no end date stops before the first county map that has no road across there. For most that is the survey of 1930. Their pop-ups say that nobody wrote it down, and whether the spot is a guess. There were many more: a county court licensed every ferry, and the ones that left no name on a map or a road are not here.

**The closest bridge today** is the closest one over the same water in the National Bridge Inventory.

**The ride.** `pipeline/rides.toml` has 82 stories for 17 ferries, most of them from Wikipedia, the state's history pages and highway markers, its old road magazine and the National Park Service. Each has its source under it. On board, the page takes the device's location, finds the closest ferry line and works out how far along it the boat is. Side and distance are measured from there. The time left goes by the boat's speed over the last few minutes, or by the schedule until that is known. The location is not sent or saved.

## Historical markers

`pipeline/signs.py` puts 1,669 of them on the map. The state's marker program keeps the list: number, name, words, place, the year the sign was first cast and the years it was replaced, and a point for each ([map service](https://gis2.ncdcr.gov/dncrgis/rest/services/NCHHM_Public/NC_Highway_Historical_Markers/MapServer)).

- **Years.** A sign appears in the year it was first cast. The first five were cast late in 1935, but none went up before January 10, 1936, so those start in 1936. Ten of the newest have no year in the list, so theirs is the year the state put their page up.
- **Words.** Line for line as they are on the sign, where the state has the line breaks. They are the words of the newest sign at that spot, even when the slider is on an older year.
- **The newest ones.** The map service stops in 2025 and has no words for the last few years. Those come from the program's [website](https://www.dncr.nc.gov/historicalmarkers), and 11 that only the website has are placed at the crossing or address it gives. Three of those are guesses, and their pop-ups say so. Two more are left out because the page names no spot.
- **Names.** The website misspells some of them, so the names are the ones on the signs.
- **What happened to them.** `pipeline/signs.toml` has 113, written by hand from the notes the state keeps with each sign: crashes, hurricanes, bullet holes, bad spelling and the like.
- **How close they are.** Half of them stand within 40 feet of a state road on this map and 1,392 within 100. The rest are mostly on city streets, which the map leaves out.

**Markers on the road** goes by the device's location, speed and direction. It starts to read about 14 seconds before the sign, which is about as long as most of them take. On three made-up drives, 180 miles in all, it read every sign within 200 feet of the road, and one that stood on another road. Where many stand close together it can fall behind: at 35 mph it got through all eight in downtown Hillsborough, and at 60 the last one only went in the list under the others. It has not been tried in a car yet.

## Rivers

These (`pipeline/rivers.py`) are the USGS's 1:100,000 lines, about as wide as the Census Bureau's water areas make them. Lakes stay out of it, because they came with the dams.

## How long a drive took

`pipeline/drive.py` puts the roads together and `js/way.js` finds the way.

**The roads.** 31,500 miles: every Interstate, US and NC route, the secondary roads that NCDOT counts as more than local, the old highways and the ones that are gone, and 22 ferries (the ones with `go` in `pipeline/ferries.toml` that have a road at both ends). The times across are NCDOT's for the state's own ferries and guesses from the distance for the rest. A road opens in the year the map shows it, with these exceptions:

- A road with a number on the county maps of 1930 or 1936 was there by then, even if NCDOT's date is that of a later rebuilding.
- Where a freeway took the place of an old road for a short way and nothing else is left, 14 miles in all, the old road is taken to have run there.
- The long bridges over sounds and inlets open with the first bridge there. Before that the only way over is a ferry, or none.
- Where a road has no earlier date and going around would take much longer, the drive follows the newer road at a lower speed. The line is paler there and the panel says how many miles it is.

**The speeds.** Average speed on the open road, in miles an hour:

| | 1921 | 1928 | 1935 | 1941 | 1943 | 1948 | 1960 | 1973 | 1974 | 1988 | 2026 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Two lanes, paved | 23 | 31 | 37 | 44 | 37 | 45 | 49 | 53 | 50 | 53 | 54 |
| Four lanes | | | | | | 47 | 53 | 58 | 53 | 56 | 61 |
| Freeway | | | | | | | 57 | 64 | 56 | 63 | 69 |
| Not paved | 15 | 21 | 25 | 26 | 27 | 28 | 29 | 29 | 29 | 30 | 32 |
| In town | 13 | 17 | 20 | 22 | 22 | 23 | 26 | 29 | 29 | 30 | 31 |

- 1942 to 1948 are the state's own checks at seven rural points: 44 before the war, 37.1 in October 1942 under the wartime limit, 43.4 in October 1945, 45.2 in October 1946 and 45.2 in March 1948 ([October 25, 1946](https://archive.org/details/northcarolinahig02elra_7), [October 24, 1947](https://archive.org/details/northcarolinahig03tcwa_7), [April 30, 1948](https://archive.org/details/northcarolinahig04tcwa_6)).
- Before that there are no counts from North Carolina. The years follow Rhode Island, Connecticut and New York, from 22 in 1925 to 34 in 1934 and about 44 in 1939 ([Raff, Highway Research Board, 1950](https://onlinepubs.trb.org/Onlinepubs/hrbproceedings/30/30-032.pdf)).
- 1973 is the federal check of rural Interstates in North Carolina, 65.4 at a limit of 65 ([FHWA](https://www.ibiblio.org/rdu/pre-NMSL.html)). The years of the 55 limit follow the national figures in [Highway Statistics](https://ibiblio.org/rdu/gov-stat/speed-tr.html).
- Nothing was found for roads that were not paved or for streets in town. Those two lines are estimates.
- A road never goes faster than about its speed limit today, and curves slow it down, more so in the early years. A town counts as a circle that grows with its census count, so a road through today's suburbs is open country in 1935.

**Pavement.** How much of each kind of road was paved comes from NCDOT's yearly miles, not from a list of which ones. So every NC route of 1933 is taken as 45% paved. NC 10 is the exception, because the Annex says it was paved almost end to end by the end of 1926.

**Which way.** It is the quickest way, with a lean toward what people did: away from unpaved and unnumbered roads before 1960, toward US routes until 1990, and away from a ferry unless it saves 20 minutes. Two ways that take about the same time can come out either way.

**Checks.**

- For today, 22 trips across the state come out 4% off the usual driving time on average, and not longer or shorter as a group. Those usual times were written down from general knowledge, not looked up one by one.
- *North Carolina Roadways* wrote in 1955 that the new road to Fontana cut the trip from Bryson City from 70 miles to 33. Here it goes from 62 to 32.
- The same magazine said in 1965 that the new US 52 saves at least 20 minutes from Winston-Salem to Mount Airy. Here the trip takes 70 minutes in 1955 and 42 in 1965.
- Raleigh to Asheville: 16 hours 36 minutes in 1921, 9:34 in 1930, 6:52 in 1941, 7:42 in 1943, 6:04 in 1955, 4:58 in 1975, 4:08 in 1995 and 3:53 today.

**Route numbers.** Before 1934 the drive uses the numbers of the 1930 map, and from 1934 to 1940 those of the 1936 map. After that they are mostly today's. A business or alternate route gets its ending about when the newer road beside it opened.

## The files

`pipeline/clues.csv` has one line for each stretch of undated road: NCDOT's route ID and mileposts (October 2026), then

| Column | |
| --- | --- |
| `seen`, `part` | The first USGS map with nearly all of it, and the first with part of it |
| `missing` | The last USGS map that leaves it out |
| `county_map`, `county_missing` | The first of the state's county maps that has it, and the last that leaves it out |
| `year`, `why` | A better year than the stand-in, and what it rests on |
| `bridge`, `paved`, `houses`, `number` | When its bridges were built, when it was first paved, when the houses start, and what the SR numbers next to it say |
| `news`, `paper` | A line of `pipeline/news.csv` or `pipeline/papers.csv` |
| `subdivision`, `note` | The name in the tax records, and a few words for the pop-up |

The mileposts go with the October 2026 road file. After a new one from NCDOT most lines will still land in the right place, but a route that was moved needs a fresh look.
