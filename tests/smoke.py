"""Opens the page in a real browser and works through it once.

    pip install playwright && playwright install chromium
    python tests/smoke.py
    ENGINE=webkit python tests/smoke.py      (Safari's engine, after `playwright install webkit`; firefox works the same way)
"""
import functools
import http.server
import os
import pathlib
import re
import subprocess
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent


# brings a route's longest dated piece to the middle of the map and gives the spot to press, in screen pixels
SPOT = """name => { const d = __map.D.main, m = __map.map, ids = d.routes.get(name).filter(i => d.route[d.r[i]] === name).sort((a, b) => d.m[b] - d.m[a]);
  for (const i of ids) { const p = d.net.points(i), j = (p.length >> 2) * 2, x = p[j], y = p[j + 1]; if (__map.under(x, y, 5, 2027)[0]?.i !== i) continue;
    m.fly({ x, y, k: 1 / 200 }, 0); const s = document.querySelector('#stage').getBoundingClientRect(), q = m.toScreen(x, y); return [s.left + q[0], s.top + q[1]]; } }"""


YEAR = r"(About |By |After )?\d{4}s?( to \d{4})?"
# a section with no date on file whose year comes from the state's own magazine
UNDATED = """async () => { const C = await import('./js/clues.js'), S = await import('./js/stories.js'), K = await import('./js/card.js'), c = await C.clues(), r = S.route('US 321'), i = r.ids.find(i => C.clue(c, r, i)?.why === 'g'), p = r.net.points(i), j = (p.length >> 2) * 2; K.pick({ main: i }, [p[j], p[j + 1]]); }"""


# brings the middle of something to the middle of the map in a given year, and gives the spot to press: a street in Kinston that was US 70 once, and a road under a lake
SHOW = """([y, k, net, i]) => { const p = net.points(i), j = (p.length >> 2) * 2, x = (p[j] + p[j - 2]) / 2, y0 = (p[j + 1] + p[j - 1]) / 2, m = __map.map; __map.set(y); m.fly({ x, y: y0, k }, 0); const s = document.querySelector('#stage').getBoundingClientRect(), q = m.toScreen(x, y0); return [s.left + q[0], s.top + q[1]]; }"""
OLD = f"""y => {{ const o = __map.D.olds, i = o.n.findIndex((n, i) => n === 'US 70' && o.street[i] === 'W Vernon Ave' && o.m[i] > 1); return ({SHOW})([y, 1 / 60, o.net, i]); }}"""
DROWNED = f"""y => {{ const o = __map.D.lost, i = o.kind.reduce((a, k, i) => k === 'lake' && (a < 0 || o.m[i] > o.m[a]) ? i : a, -1); return ({SHOW})([y, 1 / 200, o.net, i]); }}"""
# the handle in the middle of the drive
HANDLE = """() => { const b = document.querySelector('#pins .mid:not(.ghost)').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }"""


SCANS = "prd-tnm.s3.amazonaws.com"  # the old maps; the tests get by without them


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def main():
    subprocess.run([sys.executable, str(ROOT / "pipeline" / "stamp.py"), "check"], check=True)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}/index.html"
    with sync_playwright() as p:
        chrome, engine = os.environ.get("CHROME"), os.environ.get("ENGINE", "chromium")  # CHROME: a browser that is already installed, if you'd rather use that
        cases = [("phone", (390, 844), True, 0), ("small phone", (360, 640), True, 0), ("sideways", (844, 390), True, 0), ("desktop", (1440, 900), False, 0)]
        if engine == "chromium":
            browsers = [p.chromium.launch(executable_path=chrome, args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox"]),
                        p.chromium.launch(executable_path=chrome, args=["--disable-3d-apis", "--no-sandbox"])]  # the second has 3D graphics turned off
            cases += [("phone without 3D", (390, 844), True, 1), ("desktop without 3D", (1440, 900), False, 1)]
        else:
            browsers = [getattr(p, engine).launch()]
        for name, size, phone, which in cases:
            mobile = {"is_mobile": phone} if engine != "firefox" else {}
            page = browsers[which].new_context(viewport={"width": size[0], "height": size[1]}, has_touch=phone, reduced_motion="reduce", **mobile).new_page()
            bad = []
            page.on("pageerror", lambda e, bad=bad: bad.append(str(e)))
            page.on("console", lambda m, bad=bad: bad.append(m.text) if m.type == "error" and SCANS not in m.location.get("url", "") and SCANS not in m.text else None)
            away = set()  # other sites the page talks to
            page.on("request", lambda r, away=away: away.add(r.url.split("/")[2]) if not r.url.startswith((url.rsplit("/", 1)[0], "blob:", "data:")) else None)
            press = lambda at: page.touchscreen.tap(*at) if phone else page.mouse.click(*at)
            page.goto(url)
            page.wait_for_function("window.__map && window.__map.D.back", timeout=90000)
            assert engine != "chromium" or page.evaluate("!!__map.map.painter.gl") == (not which), "not the way of drawing this run is for"
            text = lambda q: page.text_content(q)
            sign = lambda: text("#sign")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "the page scrolls sideways"
            assert sign() == "2026"
            for year, want in ((1755, "13"), (1860, "992,622"), (1931, "about 56,600 mi"), (1955, "51%"), (2024, "80,590 mi")):
                page.evaluate(f"__map.set({year})")
                assert sign() == str(year) and want in text("#stats"), (year, want, text("#stats"))
            page.focus("#bar"); page.keyboard.press("ArrowLeft"); assert sign() == "2023"
            page.keyboard.press("Home"); assert sign() == "1665"
            page.keyboard.press("End"); assert sign() == "2035"
            # what is planned: the list comes when the slider passes today, a project can be pressed, found by number and opened from a link
            page.wait_for_function("__map.D.plans", timeout=20000); page.evaluate("__map.set(2029)"); assert sign() == "2029" and "billion" in text("#stats") and "July 2028 to June 2029" in text("#caption"), text("#caption")
            press(page.evaluate("""() => { const j = __map.D.plans.by.get('I-5718'), p = j.xy[0], i = (p.length >> 2) * 2, m = __map.map; m.fly({ x: p[i], y: p[i + 1], k: 1 / 60 }, 0); const s = document.querySelector('#stage').getBoundingClientRect(), q = m.toScreen(p[i], p[i + 1]); return [s.left + q[0], s.top + q[1]]; }"""))
            page.wait_for_function("document.querySelector('#card:not([hidden]) .sub')?.textContent.includes('5718')", timeout=10000); assert "fiscal 2029" in text("#card .then") and page.evaluate("location.hash").endswith("-pI_5718"), (text("#card"), page.evaluate("location.hash")); page.click("#card > .x")
            page.fill("#q", "u-5518"); page.wait_for_function("document.querySelector('#hits li b')?.textContent === 'U-5518'", timeout=20000); page.keyboard.press("Enter")
            page.wait_for_function("document.querySelector('#card:not([hidden]) h2')?.textContent.startsWith('US 70')", timeout=20000); assert sign() == "2030", sign(); page.click("#card > .x"); page.evaluate("__map.set(2026)"); assert sign() == "2026"
            # search
            for q, want in (("nc 12", "NC 12"), ("hwy 12", "NC 12"), ("i 40", "I-40"), ("boone", "Boone"), ("dare", "Dare County"), ("blowng rock", "Blowing Rock"), ("28571", "28571"),
                            ("us 17 at nc 55", "US 17 at NC 55"), ("us 17 new bern", "US 17"), ("35.02, -76.95", "35.02, -76.95"), ("sr 1217 dare", "SR 1217")):
                page.fill("#q", q); page.wait_for_function(f"document.querySelector('#hits li b')?.textContent === {want!r}", timeout=20000)
            page.keyboard.press("Enter"); page.wait_for_function("document.querySelector('#card h2')?.textContent === 'SR 1217'", timeout=20000)
            assert "Dare County" in text("#card .sub") and "1931" in text("#card .then"), text("#card")
            assert not away, f"asked other sites for something: {away}"
            page.click("#card > .x")
            # the old trails: there by themselves before the state had roads, found by name, and under the roads that still follow them
            page.evaluate("__map.set(1840)"); page.wait_for_function("__map.D.trails", timeout=20000)
            at = page.evaluate("""() => { const t = __map.D.trails.find(t => t.n === 'Great Wagon Road'), p = t.xy[0], m = __map.map, x = (p[8] + p[10]) / 2, y = (p[9] + p[11]) / 2; m.fly({ x, y, k: 1 / 300 }, 0); const s = document.querySelector('#stage').getBoundingClientRect(), q = m.toScreen(x, y); return [s.left + q[0], s.top + q[1]]; }""")
            press(at); page.wait_for_function("document.querySelector('#card:not([hidden]) h2')?.textContent === 'Great Wagon Road'", timeout=10000); page.click("#card > .x"); page.keyboard.press("Escape")
            page.fill("#q", "unicoi turnpike"); page.wait_for_function("document.querySelector('#hits li b')?.textContent === 'Unicoi Turnpike'", timeout=20000); page.keyboard.press("Enter")
            page.wait_for_function("document.querySelector('#card:not([hidden]) h2')?.textContent === 'Unicoi Turnpike'", timeout=20000); assert "3,000 Cherokee" in text("#card"), text("#card"); page.click("#card > .x"); page.evaluate("__map.set(2026)")
            page.fill("#q", "sr 1326 cherokee"); page.wait_for_function("document.querySelector('#hits li b')?.textContent === 'SR 1326'", timeout=20000); page.keyboard.press("Enter")
            page.wait_for_function("document.querySelector('#card:not([hidden]) h2')?.textContent === 'SR 1326'", timeout=20000); assert "Why then" in text("#card") and "Unicoi Turnpike" in text("#card"), text("#card"); page.click("#card > .x")
            # a road with no date, dated between two of the state's county maps, with a link to the county's page
            page.fill("#q", "sr 1921 lincoln"); page.wait_for_function("document.querySelector('#hits li b')?.textContent === 'SR 1921'", timeout=20000); page.keyboard.press("Enter")
            page.wait_for_function("document.querySelector('#card:not([hidden]) h2')?.textContent === 'SR 1921'", timeout=20000); assert "1944 to 1949" in text("#card .then") and page.query_selector('#card .proof a[href*="1949_county_maps.pdf#page="]'), text("#card"); page.click("#card > .x")
            # one that an old newspaper tells of, with a link to the page it is on
            page.fill("#q", "sr 1281 lincoln"); page.wait_for_function("document.querySelector('#hits li b')?.textContent === 'SR 1281'", timeout=20000); page.keyboard.press("Enter")
            page.wait_for_function("document.querySelector('#card:not([hidden]) h2')?.textContent === 'SR 1281'", timeout=20000); assert "petition" in text("#card .then") and page.query_selector('#card .proof a[href="https://newspapers.digitalnc.org/lccn/sn93065779/1955-01-06/ed-1/seq-10/"]'), text("#card"); page.click("#card > .x")
            # an old highway: its number in each age, and what the road of today says about it
            page.wait_for_function("__map.D.olds", timeout=20000); title = lambda name: page.wait_for_function(f"document.querySelector('#card:not([hidden]) h2')?.textContent === {name!r}", timeout=10000)
            for year, want in ((1930, "NC 10"), (1950, "US 70")):
                press(page.evaluate(OLD, year)); title(want); assert "1957" in text("#card"), text("#card"); page.click("#card > .x")
            press(page.evaluate(OLD, 2026)); page.wait_for_selector("#card:not([hidden]) .sub"); assert "Used to be US 70" in text("#card") and "Vernon" in text("#card"), text("#card"); page.click("#card > .x")
            # a number that is gone, on the roads that carried it, and a highway that is under a lake
            find = lambda q, want: (page.fill("#q", q), page.wait_for_function(f"[...document.querySelectorAll('#hits li b')].some(b => b.textContent === {want!r})", timeout=20000), page.locator("#hits li", has=page.get_by_text(want, exact=True)).first.click())
            find("nc 288", "Old NC 288"); title("Old NC 288"); assert "1929 to 1944" in text("#card") and "Lit up" in text("#card") and page.evaluate("location.hash").endswith("-oNC288x1944"), (text("#card"), page.evaluate("location.hash")); page.click("#card > .x")
            find("nc 288", "NC 288 along the Little Tennessee"); title("NC 288 along the Little Tennessee"); page.wait_for_timeout(300); gone = page.evaluate("location.hash"); assert "Fontana" in text("#card .then") and "-g" in gone and page.query_selector("#card .from a[href], #card a[href*='http']"), (text("#card"), gone); page.click("#card > .x")
            # local roads that are gone come when the map is close
            page.evaluate("""() => { const t = __map.D.towns.find(t => t.n === 'Bryson City'); __map.map.fly({ x: t.at[0], y: t.at[1], k: 1 / 200 }, 0); }"""); page.wait_for_function("__map.D.lost", timeout=30000)
            press(page.evaluate(DROWNED, 2026)); page.wait_for_function("document.querySelector('#card:not([hidden]) .then')?.textContent.includes('covered it')", timeout=10000); assert "USGS map" in text("#card") and "aerial photo" in text("#card"), text("#card"); page.click("#card > .x"); page.evaluate("__map.set(2026)")
            if page.evaluate("__map.S.on.gone"):
                page.evaluate("__map.app.layer('gone')")
            # ferries: one that runs and one that is gone, by name and by a press on the map
            page.evaluate("__map.map.home(0)"); find("hatteras ferry", "Hatteras to Ocracoke"); title("Hatteras to Ocracoke"); page.wait_for_timeout(300); boat = page.evaluate("location.hash")
            assert "Since" in text("#card .then b") and "70 minutes" in text("#card") and boat.endswith("-fhatteras"), (text("#card"), boat); page.click("#card > .x")
            find("avents ferry", "Avent’s Ferry"); title("Avent’s Ferry"); assert "NC\u00a042 bridge" in text("#card"), text("#card"); page.get_by_role("button", name="See it in 1926").click(); assert sign() == "1926"; page.click("#card > .x"); page.evaluate("__map.set(2026)")
            press(page.evaluate("""() => { const f = __map.D.ferries.by.get('bayview'), m = __map.map; m.fly({ x: f.at[0], y: f.at[1], k: 1 / 120 }, 0); const s = document.querySelector('#stage').getBoundingClientRect(), q = m.toScreen(...f.at); return [s.left + q[0], s.top + q[1]]; }""")); title("Bayview to Aurora")
            # the ride from home: story by story, the other way, and out again
            page.get_by_role("button", name=re.compile("Ride along")).click(); page.wait_for_selector("main.ride #r-story .x"); assert text("#r-name") == "To Aurora" and page.evaluate("location.hash").endswith("-wbayview"), (text("#r-name"), page.evaluate("location.hash"))
            first = text("#r-story"); page.click("#r-next"); page.wait_for_timeout(200); assert text("#r-story") != first and "to go" in text("#r-left"), text("#ride"); page.get_by_role("button", name=re.compile("Going the other way")).click(); assert text("#r-name") == "To Bayview"
            page.get_by_role("button", name="Other ferries").click(); assert page.locator("#ride .boats li").count() > 15; page.get_by_role("button", name="Close the ride").click(); page.wait_for_selector("main:not(.ride)"); page.wait_for_timeout(200); assert "-w" not in page.evaluate("location.hash"), page.evaluate("location.hash")
            # and on board: out on Pamlico Sound, where the boat is found, followed past the next story, and nothing is asked of any other site
            page.context.grant_permissions(["geolocation"]); page.context.set_geolocation({"longitude": -76.20, "latitude": 35.10, "accuracy": 20}); page.evaluate("__map.app.ride()"); page.get_by_role("button", name="I’m on a ferry now").click()
            page.wait_for_function("__map.S.ride?.state?.live && __map.S.ride.state.f === 'cedarisland' && __map.S.ride.state.dir === 1", timeout=20000); was = page.evaluate("__map.S.ride.state.i"); page.context.set_geolocation({"longitude": -76.10, "latitude": 35.145, "accuracy": 20})
            page.wait_for_function(f"__map.S.ride.state.i > {was}", timeout=20000); assert re.search(r"side|Ahead|Behind|Straight", text("#r-story .where")) and "8.8 miles" in text("#r-left"), text("#ride"); page.get_by_role("button", name="Close the ride").click(); page.wait_for_selector("main:not(.ride)"); assert not away, away; page.evaluate("__map.set(2026)")
            # the state's historical markers: by name, by a press on the sign, and gone in a year before it was made
            page.evaluate("__map.map.home(0)"); find("parker robbins", "Parker Robbins"); title("Parker Robbins"); page.wait_for_timeout(1300); mark = page.evaluate("location.hash")
            assert "Troops. Legislator, 1868-" in text("#card .plate") and "Duplin County start with F" in text("#card") and mark.endswith("-kD112"), (text("#card"), mark); page.click("#card > .x")
            plate = page.evaluate("""() => { const g = __map.D.signs.by.get('D112'), m = __map.map; m.fly({ x: g.x, y: g.y + 300, k: 1 / 20 }, 0); const s = document.querySelector('#stage').getBoundingClientRect(), q = m.toScreen(g.x, g.y); return [s.left + q[0], s.top + q[1] - 11]; }"""); page.wait_for_timeout(300); press(plate); title("Parker Robbins"); page.click("#card > .x")
            page.evaluate("__map.set(2000)"); page.wait_for_timeout(300); assert page.evaluate("__map.D.signs.by.get('D112').px") is None; page.evaluate("__map.set(2026)")
            find("blackbeard", "Edward Teach"); title("Edward Teach"); assert "Notorious pirate" in text("#card .plate"), text("#card"); page.click("#card > .x")  # by a word that is only on the sign
            # and read out on the road: nothing far from one, then the sign as it comes up
            away.clear(); page.evaluate("() => { const s = window.held = window.speechSynthesis; if (s) s.speak = u => { (window.spoken ||= []).push(u.text); }; }"); up = lambda ft: page.context.set_geolocation(dict(zip(("longitude", "latitude"), page.evaluate("async ft => { const { toLonLat } = await import('./js/geo.js'), g = __map.D.signs.by.get('D112'); return toLonLat(g.x + 20, g.y + ft); }", ft)), accuracy=10)); up(3000); page.evaluate("__map.app.road()"); page.get_by_role("button", name="Start").click()
            page.wait_for_function("__map.S.ride?.state?.live && __map.S.ride.state.next === 'D-112'", timeout=20000); page.wait_for_timeout(4600); up(2400); page.wait_for_timeout(4600); assert not page.evaluate("__map.S.ride.state.now"); up(1700)
            page.wait_for_function("__map.S.ride.state.now === 'D-112'", timeout=20000); assert "PARKER ROBBINS" in text("#o-sign") and "Civil War cavalryman" in (page.evaluate("(window.spoken || ['Civil War cavalryman']).join(' ')")), text("#ride"); page.get_by_role("button", name="Close this").click(); page.wait_for_selector("main:not(.ride)"); assert not away, away; page.evaluate("__map.set(2026)")
            # the drive: two places, the year, the line sent another way, a stop taken out, the link, and out again
            page.click("#t-drive"); page.wait_for_selector("#d-places .none")
            for q, n in (("raleigh", "Raleigh"), ("asheville", "Asheville")):
                page.fill("#q", q); page.wait_for_function(f"document.querySelector('#hits li b')?.textContent === {n!r}", timeout=20000); page.keyboard.press("Enter"); page.wait_for_function(f"document.querySelector('#d-places').textContent.includes({n!r})", timeout=10000)
            took = lambda: page.evaluate("(() => { const t = document.querySelector('#d-sum tbody td').textContent.match(/(?:(\\d+) hr)?(?: ?(\\d+) min)?/); return (+t[1] || 0) * 60 + (+t[2] || 0); })()")
            drive = lambda year: (page.evaluate(f"__map.set({year})"), page.wait_for_function(f"document.querySelector('#d-sum tbody th')?.textContent === '{'Today' if year >= 2026 else year}'", timeout=60000))
            drive(2026); assert 210 < took() < 270, took(); drive(1965); assert 280 < took() < 340, took(); drive(1925); assert 660 < took() < 800, took()
            page.wait_for_function("document.querySelectorAll('#d-sum tbody tr').length === 2 && document.querySelectorAll('#d-steps li').length > 2", timeout=30000); drive(1950); before = took(); page.wait_for_timeout(1300)
            x, y = page.evaluate(HANDLE); page.mouse.move(x, y); page.mouse.down(); [(page.mouse.move(x - 2 * i, y - 7 * i), page.wait_for_timeout(40)) for i in range(1, 9)]; page.mouse.up()
            page.wait_for_function("document.querySelectorAll('#d-places li.stop').length === 1", timeout=10000); page.wait_for_timeout(900); assert took() > before, (took(), before); link = page.evaluate("location.hash"); assert link.count("_") == 2 and "-d" in link, link
            page.wait_for_function("/^\\d+ historical markers on the way/.test(document.querySelector('#d-signs').textContent)", timeout=20000); page.locator("#d-signs li button").first.click(); page.wait_for_selector("#d-signs .plate", timeout=10000)
            page.click("#d-places .stop .side"); page.wait_for_function("!document.querySelector('#d-places li.stop')", timeout=10000); page.click("#d-swap"); page.wait_for_function("document.querySelector('#d-places li').textContent.includes('Asheville')", timeout=10000)
            page.click("#d-back"); page.wait_for_selector("main:not(.drive)"); page.evaluate("__map.set(2026)"); page.wait_for_timeout(200); assert "-d" not in page.evaluate("location.hash"), page.evaluate("location.hash")
            # press a road of each kind, read its story, and come back
            for route in ("I-40", "US 74", "NC 11", "US 70 Business"):
                press(page.evaluate(SPOT, route)); page.wait_for_function(f"document.querySelector('#card:not([hidden]) h2')?.textContent === {route!r}", timeout=10000)
                assert re.fullmatch(YEAR, text("#card .then b")) and page.locator("#card .also li").count(), text("#card")
                page.click("#card .main"); page.wait_for_selector("main.story #s-list li"); page.wait_for_timeout(300)
                n = page.locator("#s-list > li").count(); last = page.locator("#s-list > li").nth(n - 1)
                last.locator("button").click(); page.wait_for_timeout(300)
                year = last.locator("b").text_content(); assert sign() == ("2035" if year == "No year yet" else "2026" if re.match("Now|Due", year) else year if not year.endswith("s") else str(int(year[:4]) + 5)), (route, sign(), year)
                assert "-r" in page.evaluate("location.hash") and page.evaluate("location.hash").endswith("-t"), "the story is not in the link"
                page.click("#s-back"); page.wait_for_selector("main:not(.story)"); page.wait_for_timeout(300); assert sign() == "2026", sign()
                page.wait_for_function(f"document.querySelector('#card:not([hidden]) h2')?.textContent === {route!r}", timeout=5000); page.click("#card > .x")
            # a road with no date on file shows what there is on its age, and its story links to the state's magazine
            page.evaluate(UNDATED); page.wait_for_selector("#card .proof li:nth-child(2) a[href*='archive.org']", timeout=10000)
            assert "No date on file" in text("#card .proof h3") and re.fullmatch(YEAR, text("#card .then b")), text("#card")
            page.click("#card .main"); page.wait_for_selector("#s-list .from a[href*='archive.org']"); page.click("#s-back"); page.wait_for_selector("main:not(.story)"); page.wait_for_timeout(300); page.click("#card > .x")
            # before the Interstate: from a road's pop-up, along the road, to a place on the list, and back
            page.route(f"https://{SCANS}/**", lambda r: r.abort())
            press(page.evaluate(SPOT, "I-26")); page.wait_for_function("document.querySelector('#card:not([hidden]) h2')?.textContent === 'I-26'", timeout=10000)
            page.get_by_role("button", name="What was here before").click(); page.wait_for_function("/^1\\d{3}$/.test(document.querySelector('#b-year').textContent)", timeout=20000); page.wait_for_timeout(400)
            assert "I-26" in text("#b-name") and re.search(r"dates from \d{4}", text("#b-text")) and page.evaluate("location.hash").endswith("-rI26-b"), (text("#b-text"), page.evaluate("location.hash"))
            page.click("#b-now"); assert text("#split .r") == "2026" and text("#split .l") == text("#b-year"); page.click("#b-now")
            was = page.evaluate("__map.map.cam.x + __map.map.cam.y"); page.click("#b-ride"); page.wait_for_timeout(1800); assert abs(page.evaluate("__map.map.cam.x + __map.map.cam.y") - was) > 100, "the map does not follow the road"
            page.click("#b-ride"); page.click("#b-hide"); assert text("#b-hide") == "Show road"; page.click("#b-hide")
            page.locator("#b-list button").first.click(); page.wait_for_function("document.querySelector('#b-name').textContent.includes('NC 147')", timeout=10000)
            page.click("#b-back"); page.wait_for_selector("main:not(.before)"); page.wait_for_function("document.querySelector('#card:not([hidden]) h2')?.textContent === 'I-26'", timeout=5000); page.click("#card > .x")
            press(page.evaluate(SPOT, "I-26")); page.get_by_role("button", name="What was here before").click(); page.wait_for_selector("main.before"); page.wait_for_timeout(300)
            page.click("#b-full"); page.wait_for_selector("main.story:not(.before) #s-list li"); page.wait_for_timeout(300); page.go_back()  # one press of Back closes the story
            page.wait_for_selector("main:not(.story):not(.before)", timeout=5000); page.wait_for_timeout(500)
            if page.locator("#card:not([hidden])").count():
                page.click("#card > .x")
            page.click("#t-table")
            assert "1,465 miles" in text("#sum"), text("#sum")
            page.click("#table .pick button:nth-child(3)"); page.fill("#tq", "NC 540"); assert "2024" in text("#table tbody"), text("#table tbody")
            page.click("#table .x"); page.click("#t-compare"); assert text("#split .l") == "1950" and text("#split .r") == "2026"; page.click("#t-compare")
            page.click("#t-about"); assert "%" in text("#a-close"); page.click("#about .x")
            if phone:
                page.click("#t-layers")
            for box in ("homes", "bridges", "people", "plan", "trails", "plans", "loose"):
                page.click(f"#l-{box}"); page.wait_for_function("!document.querySelector('#busy').textContent", timeout=30000)
            assert "-l" in page.evaluate("location.hash"), "layers are not in the link"
            # a link that opens a story, and one that opens a secondary road
            page.goto("about:blank"); page.goto(url + "#y1999-rNC12-t"); page.wait_for_function("document.querySelector('main.story #s-name')?.textContent === 'NC 12'", timeout=90000)
            page.goto("about:blank"); page.goto(url + "#y2026-rSR1217c28"); page.wait_for_function("document.querySelector('#card:not([hidden]) h2')?.textContent === 'SR 1217'", timeout=90000)
            page.goto("about:blank"); page.goto(url + "#y2026-rI40-b"); page.wait_for_function("document.querySelector('main.before #b-name')?.textContent.includes('I-40')", timeout=90000)
            page.goto("about:blank"); page.goto(url + link); page.wait_for_function("document.querySelectorAll('#d-places li.stop').length === 1 && document.querySelector('#d-sum tbody th')?.textContent === '1950'", timeout=90000)
            page.goto("about:blank"); page.goto(url + gone); page.wait_for_function("document.querySelector('#card:not([hidden]) h2')?.textContent === 'NC 288 along the Little Tennessee'", timeout=90000)
            page.goto("about:blank"); page.goto(url + boat); page.wait_for_function("document.querySelector('#card:not([hidden]) h2')?.textContent === 'Hatteras to Ocracoke'", timeout=90000)
            page.goto("about:blank"); page.goto(url + mark); page.wait_for_function("document.querySelector('#card:not([hidden]) h2')?.textContent === 'Parker Robbins'", timeout=90000)
            page.goto("about:blank"); page.goto(url + "#y2026-wsouthport"); page.wait_for_function("document.querySelector('main.ride #r-name')?.textContent === 'To Fort Fisher'", timeout=90000)
            page.goto("about:blank"); page.goto(url + "#y2027-pR_2576"); page.wait_for_function("document.querySelector('#card:not([hidden]) h2')?.textContent === 'Mid-Currituck Bridge'", timeout=90000)
            assert not bad, bad
            page.context.close(); print("ok", name)
        for b in browsers:
            b.close()
    server.shutdown()


if __name__ == "__main__":
    main()
