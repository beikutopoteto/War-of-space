"""One projection for OSM geometry, tile sampling and the game board."""
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / 'data'
OUT = HERE / 'out'
SIZE = 80
LON0, LAT0 = 43.85, 32.98
KX, KY = 93.03, 110.57
CELL_KM = 0.4


def project(lon, lat):
    return (lon - LON0) * KX, (lat - LAT0) * KY


def lonlat(x, y):
    return LON0 + x / KX, LAT0 + y / KY
