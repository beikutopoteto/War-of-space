"""Download imagery and Terrarium tiles, then sample both on the board axes."""
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
import argparse
from urllib.request import Request, urlopen
import time

import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates

from geo import DATA, SIZE, lonlat

SOURCES = {
    'sat': (12, 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'),
    'dem': (12, 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'),
}
TOWN_BOUNDS = (16, 22, 68, 58)


def mercator(lon, lat, zoom):
    pixels = 256 * (2 ** zoom)
    return ((lon + 180) / 360 * pixels,
            (1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) / 2 * pixels)


def load_tile(kind, zoom, url, x, y):
    cache = DATA / 'tiles' / f'{kind}-{zoom}-{x}-{y}'
    for attempt in range(3):
        try:
            if cache.exists():
                body = cache.read_bytes()
            else:
                with urlopen(Request(url.format(z=zoom, x=x, y=y),
                                     headers={'User-Agent': 'War-of-Sol terrain research'}), timeout=35) as response:
                    body = response.read()
            with Image.open(BytesIO(body)) as image:
                if image.size != (256, 256):
                    raise ValueError('expected a 256×256 tile')
                pixels = np.asarray(image.convert('RGB'))
            if not cache.exists():
                cache.write_bytes(body)
            return pixels
        except (OSError, ValueError):
            cache.unlink(missing_ok=True)
            if attempt == 2:
                raise
            time.sleep(attempt + 1)


def sample(kind, west, south, east, north, step, centers=False, zoom=None):
    default_zoom, url = SOURCES[kind]
    zoom = default_zoom if zoom is None else zoom
    offset = step / 2 if centers else 0
    cols = round((east - west) / step) + int(not centers)
    rows = round((north - south) / step) + int(not centers)
    lon, lat = lonlat(west + offset + np.arange(cols) * step,
                      north - offset - np.arange(rows) * step)
    xp, yp = mercator(lon, lat, zoom)
    xp, yp = xp - .5, yp - .5
    left, right = int(xp[0]) // 256, (int(xp[-1]) + 1) // 256
    top, bottom = int(yp[0]) // 256, (int(yp[-1]) + 1) // 256
    tiles = [(x, y) for y in range(top, bottom + 1) for x in range(left, right + 1)]
    (DATA / 'tiles').mkdir(parents=True, exist_ok=True)
    mosaic = np.empty(((bottom - top + 1) * 256, (right - left + 1) * 256, 3), np.uint8)
    with ThreadPoolExecutor(max_workers=6) as pool:
        results = pool.map(lambda xy: load_tile(kind, zoom, url, *xy), tiles)
        for (x, y), pixels in zip(tiles, results):
            i, j = (x - left) * 256, (y - top) * 256
            mosaic[j:j + 256, i:i + 256] = pixels
    xx, yy = np.meshgrid(xp - left * 256, yp - top * 256)
    if kind == 'dem':
        r, g, b = mosaic.astype(np.float32).transpose(2, 0, 1)
        return map_coordinates(r * 256 + g + b / 256 - 32768, [yy, xx], order=1)
    return mosaic[np.rint(yy).astype(int), np.rint(xx).astype(int)]


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--towns', action='store_true', help='Fetch zoom-13 central city imagery only')
    if parser.parse_args().towns:
        image = sample('sat', *TOWN_BOUNDS, .02, centers=True, zoom=13)
        Image.fromarray(image).save(DATA / 'sat-towns-z13.png')
    else:
        np.save(DATA / 'elev_km.npy', sample('dem', -4, -4, SIZE + 4, SIZE + 4, .1))
        Image.fromarray(sample('sat', 0, 0, SIZE, SIZE, .04, centers=True)).save(DATA / 'sat_km.png')
