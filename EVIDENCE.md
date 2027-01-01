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
