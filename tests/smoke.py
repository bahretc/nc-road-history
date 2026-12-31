"""Opens the page in a real browser and works through it once.

    pip install playwright && playwright install chromium
    python tests/smoke.py
"""
import functools
import http.server
import os
import pathlib
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def main():
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}/index.html"
    with sync_playwright() as p:
        chrome = os.environ.get("CHROME")  # a browser that is already installed, if you'd rather use that
        browser = p.chromium.launch(executable_path=chrome, args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox"])
        plain = p.chromium.launch(executable_path=chrome, args=["--disable-3d-apis", "--no-sandbox"])  # a browser with 3D graphics turned off
        for name, size, phone, use in (("phone", (390, 844), True, browser), ("small phone", (360, 640), True, browser), ("sideways", (844, 390), True, browser),
                                       ("desktop", (1440, 900), False, browser), ("phone without 3D", (390, 844), True, plain), ("desktop without 3D", (1440, 900), False, plain)):
            page = use.new_context(viewport={"width": size[0], "height": size[1]}, has_touch=phone, is_mobile=phone, reduced_motion="reduce").new_page()
            bad = []
            page.on("pageerror", lambda e: bad.append(str(e)))
            page.on("console", lambda m: bad.append(m.text) if m.type == "error" else None)
            page.goto(url)
            page.wait_for_function("window.__map && window.__map.D.back", timeout=90000)
            assert page.evaluate("!!__map.map.painter.gl") == (use is browser), "not the way of drawing this run is for"
            text = lambda q: page.text_content(q)
            sign = lambda: text("#sign")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "the page scrolls sideways"
            assert sign() == "2026"
            for year, want in ((1755, "13"), (1860, "992,622"), (1931, "about 56,600 mi"), (1955, "51%"), (2024, "80,590 mi")):
                page.evaluate(f"__map.set({year})")
                assert sign() == str(year) and want in text("#stats"), (year, want, text("#stats"))
            page.focus("#bar"); page.keyboard.press("ArrowLeft"); assert sign() == "2023"
            page.keyboard.press("Home"); assert sign() == "1665"
            page.keyboard.press("End"); assert sign() == "2026"
            for q, want in (("nc 12", "NC 12"), ("i 40", "I-40"), ("boone", "Boone"), ("dare", "Dare County"), ("sr 1217 dare", "SR 1217")):
                page.fill("#q", q); page.wait_for_function(f"document.querySelector('#hits li b')?.textContent === {want!r}", timeout=20000)
            page.keyboard.press("Enter"); page.wait_for_timeout(600)
            assert "SR 1217" in text("#card h2") and "Dare" in text("#card .sub"), text("#card")
            page.click("#card .x"); page.click("#t-table")
            assert "1,465 miles" in text("#sum"), text("#sum")
            page.click("#table .pick button:nth-child(3)"); page.fill("#tq", "NC 540"); assert "2024" in text("#table tbody"), text("#table tbody")
            page.click("#table .x"); page.click("#t-compare"); assert text("#split .l") == "1950" and text("#split .r") == "2026"; page.click("#t-compare")
            page.click("#t-about"); assert "%" in text("#a-close"); page.click("#about .x")
            if phone:
                page.click("#t-layers")
            for box in ("homes", "bridges", "people", "plan"):
                page.click(f"#l-{box}"); page.wait_for_function("!document.querySelector('#busy').textContent", timeout=30000)
            assert "-l" in page.evaluate("location.hash"), "layers are not in the link"
            assert not bad, bad
            print("ok", name)
        browser.close()
        plain.close()
    server.shutdown()


if __name__ == "__main__":
    main()
