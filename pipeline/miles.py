"""NCDOT's own table of state system miles at the end of each year, 1921 on -> data/miles.json

From the Highway and Road Mileage report, table "Paved and Unpaved Mileage by Year". Rows are [year, unpaved, paved, total,
secondary]. 1921 and 1922 are NCDOT's approximations with no paved split. County roads joined on July 1, 1931 but the table only
starts counting them in 1933. The 2015 row is blank in the report.
"""
import re
import subprocess

from common import RAW, write


def main():
    text = subprocess.run(["pdftotext", "-layout", str(RAW / "mileage2024.pdf"), "-"], capture_output=True, text=True, check=True).stdout
    rows = {}
    for line in text.split("EXISTING MILEAGE CLASSIFIED")[0].splitlines():
        m = re.match(r"\s*(19[2-9]\d|20[0-2]\d)\s+(\S.*)", line)
        if not m:
            continue
        n = [int(x.replace(",", "")) for x in re.findall(r"[\d,]*\d", m.group(2).replace("*", ""))]
        y = int(m.group(1))
        if len(n) < (1 if y < 1923 else 3):
            continue
        if y < 1923:
            rows[y] = [y, None, None, n[-1], 0]
            continue
        un, paved, total = n[-3:]
        second = n[-4] if y >= 1933 else 0
        if un + paved != total:
            print("  check", y, un, "+", paved, "=", un + paved, "but the report says", total)
        rows[y] = [y, un, paved, total, second]
    want = [y for y in range(1921, 2025) if y != 2015]
    assert sorted(rows) == want, sorted(set(want) ^ set(rows))
    for a, b in zip(want, want[1:]):  # a misread digit would show up as a jump
        if a not in (1932,) and abs(rows[b][3] / rows[a][3] - 1) > .12:
            print("  jump", a, rows[a], b, rows[b])
    write("miles.json", {"rows": [rows[y] for y in want]})
    print(rows[1933], rows[1955], rows[2024])


if __name__ == "__main__":
    main()
