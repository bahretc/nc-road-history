# Roads with no date on file

About 28% of the state road miles (22,600 of 80,800) have no date in NCDOT's Road Characteristics file. Half of that is US and NC routes, because the file has almost no dates for them before about 1960. The other half is secondary roads, and 95% of those are in 29 counties in the mountains and the western Piedmont where the file is mostly blank. So it is a gap in the records, not a set of odd roads.

This is how the evidence on their age was put together. It is evidence, not a date on file, and the map says so.

## What came out of it

| | Miles |
| --- | --- |
| No date on file | 22,600 |
| Something found that bears on the age | 22,400 |
| Already on the first good map of the area | 21,000 |
| On a map by 1955 | 13,400 |
| Missing from an old map, so built later | 1,050 |
| Given a better year than the stand-in | 1,900 |

The 1,900 miles by where the year comes from: SR numbers next to it 470, state projects of the 1920s 410, the state's magazine and newsletter 320, bridges 250, halfway between two maps 160, published histories 90, ordinances 80, the last or first map 95, houses 30.

## The sources

**Old maps.** Every detailed USGS map of North Carolina (2,151 different ones) and 14 Army maps at 1:250,000 from the 1950s. A program followed each undated road across each map and looked for road ink on the road's own line, next to the same measure a little to each side. Before it was used on undated roads it was tried on roads whose age is known:

- Roads from the 1931 takeover were found 96 to 97% of the time on 1:24,000 maps from the 1950s on.
- Road shapes put down in the wrong place still seemed to fit 2 to 3% of the time.
- Old roads were wrongly called missing 1 to 2% of the time.

A road counts as built later only if a map leaves it out while drawing the old roads around it. One weak reading alone is not used.

**The State Highway Commission's own news.** *North Carolina Highways & Public Works* (1945 to 1948) and *North Carolina Roadways* (1950 to 1973), read by route and place, for openings, contracts and work under way. `pipeline/news.csv` has 114 of them with the issue and a link. 84 tell of new road on a route with no date there, and for 73 of those the old maps, read on their own, already showed a stretch at that place that came later and in the right years.

**The Commission's reports of 1922, 1924 and 1926.** They list the first state projects county by county. 240 of them, about 2,400 miles, could be placed on today's roads by their ends and their length. They are in `pipeline/projects.csv` and `pipeline/project_roads.csv`.

**Ordinances.** NCDOT's route change files from 1961 on, 220 of 258. The other 38 are listed but not on the server.

**Bridges.** The year built of the bridges and large culverts on the road, from the National Bridge Inventory.

**SR numbers.** Counties gave out secondary road numbers in batches. Where at least 7 of the 12 nearest numbers have dates within 6 years of each other, a road's own date falls within 3 years of the middle one 93 to 95% of the time (tried on roads that have dates).

**Houses.** Tax records in 30 counties give the year each building was built. The early ones on a new street come about 3 years before NCDOT's date.

**Road board minutes.** The Board of Transportation's minutes for 2024 to 2026 match four short pieces. Older minutes are not online.

## Which map goes under which road

The Before view needs the opposite: for each stretch of highway, the last map that does not have it yet. `pipeline/oldmaps.json` holds the answers, by 7.5-minute cell. It was put together outside the build, from the same 2,151 maps and the same reading:

- A map counts if it is older than the road and the reading says no line runs along it. Where the map is more than 15 years older, a doubtful reading in town streets or mountain contours was let through.
- Maps with a purple update count as of the year of the update.
- Every pick for the Interstates was looked at with the road drawn on it. Seven were thrown out because the road, or the work on it, was already there, or the sheet was blank. Others that the reading had rejected were put back.
- That leaves 1,044 of 1,465 Interstate miles with a detailed map from before the road, dated 1903 to 2002, and 945 miles of US and NC routes. Elsewhere the page falls back on 16 Army maps at 1:250,000, dated 1946 to 1955.
- Each sheet is moved by the shift that lines it up best with today's roads, 0 for most and up to 112 meters for a few of the oldest.

## What could not be reached

- The 1930 county road surveys and the 1936 to 1949 county highway maps at UNC. They are online to look at, but not for a program to read.
- Most old newspapers. DigitalNC's newspaper site did not answer, and the Library of Congress search was too unreliable to depend on.
- County commissioners' and road board minutes from before 2024.

Someone with an afternoon at the State Archives could settle many of these roads. If you know a year, add a line to `pipeline/overrides.csv` with the source. It wins over everything here.

## The files

`pipeline/clues.csv` has one line for each stretch of undated road: NCDOT's route ID and mileposts (October 2026), then

| Column | |
| --- | --- |
| `seen`, `part` | The first map with nearly all of it, and the first with part of it |
| `missing` | The last map that leaves it out |
| `year`, `why` | A better year than the stand-in, and what it rests on |
| `bridge`, `paved`, `houses`, `number` | When its bridges were built, when it was first paved, when the houses start, and what the SR numbers next to it say |
| `news` | A line of `pipeline/news.csv` |
| `subdivision`, `note` | The name in the tax records, and a few words for the pop-up |

The mileposts go with the October 2026 road file. After a new one from NCDOT most lines will still land in the right place, but a route that was moved needs a fresh look.
