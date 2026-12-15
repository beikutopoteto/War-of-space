"""第1・2節の作戦図の盤外80 km（韶関は shaoguan/surround.py）。Python 3 + Shapely、盤の読み出しに Node を使う。
python3 tools/maps/board-surround.py <湖・川・市街のGeoJSONディレクトリ> [.shots/ne10]
Natural Earth 10m (public domain), nvkelso/natural-earth-vector/geojson
"""
import json
from pathlib import Path
import subprocess
import sys

from shapely.affinity import affine_transform
from shapely.geometry import box, shape
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[2]
IDS = ['kuwaitSouth', 'baghdad']


def board_frame(name):
    script = """
    global.window = {WOS_TERRAIN:{}};
    const id = process.argv[1];
    require('./data/terrain/'+id+'.js');
    const {origin,widthKm,heightKm} = window.WOS_TERRAIN[id].meta;
    console.log(JSON.stringify([origin,widthKm,heightKm]));
    """
    origin, w, h = json.loads(subprocess.check_output(['node', '-e', script, name], cwd=ROOT))
    x, y = origin['lon'], origin['lat']
    a, b = origin['kmPerDegLon'], origin['kmPerDegLat']
    bounds = box(x-80/a, y-80/b, x+(w+80)/a, y+(h+80)/b)
    return bounds, [a, 0, 0, b, -x*a, -y*b]


def parts(geom, kind):
    if geom.is_empty:
        return
    if geom.geom_type == kind:
        yield geom
    elif hasattr(geom, 'geoms'):
        for item in geom.geoms:
            yield from parts(item, kind)


def points(line):
    return [[round(x, 2), round(y, 2)] for x, y in line.coords]


def extract(features, bounds, transform, key):
    kind = 'LineString' if key == 'rivers' else 'Polygon'
    clipped = []
    for f in features:
        if 'bbox' in f and not bounds.intersects(box(*f['bbox'])):
            continue
        geom = shape(f['geometry'])
        if geom.intersects(bounds):
            clipped.extend(parts(geom.intersection(bounds), kind))
    # 陸の分割線が海岸に見えないよう、間引き前に結合する。
    if key == 'land':
        clipped = parts(unary_union(clipped), kind)
    result = []
    for geom in clipped:
        g = affine_transform(geom, transform).simplify(0.08)
        if kind == 'LineString':
            if g.length >= 0.08:
                result.append(points(g))
        elif g.area >= 0.01:
            result.append([points(r)[:-1] for r in [g.exterior, *g.interiors]])
    return result


def main():
    ne = Path(sys.argv[1])
    land = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / '.shots/ne10'
    frames = {name: board_frame(name) for name in IDS}
    data = {name: {} for name in IDS}
    for key, layer in [('land', 'land'), ('lakes', 'lakes'),
                       ('rivers', 'rivers_lake_centerlines'), ('urban', 'urban_areas')]:
        source = (land if key == 'land' else ne) / f'ne_10m_{layer}.geojson'
        features = json.loads(source.read_text())['features']
        for name in IDS:
            data[name][key] = extract(features, *frames[name], key)
    for name, layers in data.items():
        payload = json.dumps(layers, separators=(',', ':'), allow_nan=False)
        (ROOT / f'data/terrain/{name}-surround.js').write_text(
            '// Natural Earth 10m (public domain) / tools/maps/board-surround.py\n'
            'window.WOS_BOARD_SURROUND ||= {};\n'
            f'window.WOS_BOARD_SURROUND.{name} = {payload};\n')


if __name__ == '__main__':
    main()
