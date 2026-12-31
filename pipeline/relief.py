"""Shaded relief -> data/relief.webp, and a half-size copy that is enough for the whole state on a phone

A gray picture on the state plane grid: 128 is flat ground, lighter faces the light (northwest), darker faces away.
Elevation: Mapzen/Tilezen terrain tiles on AWS (USGS 3DEP and SRTM here).
"""
import glob
import math

import numpy as np
import geopandas as gpd
from PIL import Image
from rasterio.features import rasterize
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject

from common import CRS, DATA, RAW, write

X0, Y1, STEP = 380000, 1062000, 1000
W, H = 2712, 1044
EARTH = 20037508.342789244


def main():
    files = {tuple(map(int, f.split("/")[-1][:-4].split("_"))): f for f in glob.glob(str(RAW / "dem" / "*.png"))}
    z = next(iter(files))[0]
    xs, ys = sorted({k[1] for k in files}), sorted({k[2] for k in files})
    dem = np.zeros((256 * len(ys), 256 * len(xs)), np.float32)
    for (_, x, y), f in files.items():
        a = np.asarray(Image.open(f).convert("RGB"), np.float32)
        i, j = ys.index(y) * 256, xs.index(x) * 256
        dem[i:i + 256, j:j + 256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    px = 2 * EARTH / 2 ** z / 256
    src = from_origin(-EARTH + xs[0] * 256 * px, EARTH - ys[0] * 256 * px, px, px)
    out = np.zeros((H, W), np.float32)
    reproject(np.maximum(dem, 0), out, src_transform=src, src_crs="EPSG:3857", dst_transform=from_origin(X0, Y1, STEP, STEP),
              dst_crs=f"EPSG:{CRS}", resampling=Resampling.cubic)
    m = STEP * 1200 / 3937
    # the coastal plain needs a stronger hand than the mountains to show at all
    lift = 3 + 11 * np.exp(-out / 160)
    gy, gx = np.gradient(out * 1.0, m)
    gx, gy = gx * lift, -gy * lift
    n = 1 / np.sqrt(gx * gx + gy * gy + 1)
    shade = np.zeros_like(out)
    for az, w in ((315, .6), (270, .2), (0, .2)):  # three soft lights read better than one hard one
        t, alt = math.radians(90 - az), math.radians(45)
        shade += w * (-gx * math.cos(t) * math.cos(alt) - gy * math.sin(t) * math.cos(alt) + math.sin(alt)) * n
    flat = math.sin(math.radians(45))
    v = np.where(shade < flat, (shade / flat) ** 1.1 * 128, 128 + (shade - flat) / (1 - flat) * 100)
    nc = gpd.read_file(RAW / "cb" / "cb_2024_us_state_500k.shp")
    nc = nc[nc.STUSPS == "NC"].to_crs(CRS).geometry.iloc[0].buffer(3000)
    v[rasterize([nc], (H, W), transform=from_origin(X0, Y1, STEP, STEP)) == 0] = 128  # only the state is shown
    whole = Image.fromarray(np.clip(v, 0, 255).astype(np.uint8))
    for name, im in (("relief.webp", whole), ("relief-small.webp", whole.resize((W // 2, H // 2), Image.LANCZOS))):
        im.convert("RGB").save(DATA / name, "WEBP", quality=45, method=6)
        print(name, (DATA / name).stat().st_size // 1000, "KB")
    write("relief.json", {"x": X0, "y": Y1, "step": STEP, "w": W, "h": H})
    print("highest", round(float(out.max())), "m")


if __name__ == "__main__":
    main()
