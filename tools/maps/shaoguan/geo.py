"""One projection for OSM geometry, tile sampling and the game board (Shaoguan)."""
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / 'data'
OUT = HERE / 'out'
SIZE = 80
# 作戦説明の見本（tools/maps/briefing-sample-shaoguan.cjs）と同じ南西原点と係数。
# 北緯24.76°で経度1°≈101.1 km、緯度1°≈110.7 km。見本の 101.0・111.0 にそろえる。
LON0, LAT0 = 113.2208, 24.3956
KX, KY = 101.0, 111.0
CELL_KM = 0.4


def project(lon, lat):
    return (lon - LON0) * KX, (lat - LAT0) * KY


def lonlat(x, y):
    return LON0 + x / KX, LAT0 + y / KY
