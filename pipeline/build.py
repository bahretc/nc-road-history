"""Rebuild everything in data/ except dates.json, which is written by hand, and lost.json, which took some 700 old maps (see EVIDENCE.md).

    pip install -r pipeline/requirements.txt      (also needs curl and pdftotext)
    python pipeline/build.py                      (downloads about 500 MB the first time, then takes about 7 minutes)
"""
import pathlib
import subprocess
import sys

here = pathlib.Path(__file__).parent
for step in ("fetch", "miles", "roads", "counties", "context", "places", "relief", "trails", "stip", "old", "ferries", "signs", "rivers", "drive", "pack", "check", "stamp"):
    print(f"--- {step}", flush=True)
    subprocess.run([sys.executable, "-W", "ignore", str(here / f"{step}.py")], check=True)
