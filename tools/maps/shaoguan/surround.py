"""韶関の作戦図。PYTHONPATH=.../data/vendor python3.10 tools/maps/shaoguan/surround.py .../data/guangdong.osm.pbf
依存は PyOsmium, Shapely 2, NumPy, SciPy, Pillow。標高タイルは .shots/tiles に保存。
"""
import base64
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
import json
from pathlib import Path
import subprocess
import sys

import numpy as np
import osmium
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates, minimum_filter
from shapely import box, LineString, line_merge, MultiLineString, Point, Polygon

from geo import HERE, SIZE, lonlat, project

ROOT = HERE.parents[2]
MARGIN = 60
END = SIZE + MARGIN
CACHE = ROOT / '.shots/tiles'


def tile(pair):
    x, y = pair
    path = CACHE / f'11-{x}-{y}.png'
    if not path.exists():
        url = f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/11/{x}/{y}.png'
        subprocess.run(['curl', '-fsSL', '--retry', '3', url, '-o', str(path)], check=True)
    rgb = np.asarray(Image.open(path).convert('RGB'), dtype=np.float32)
    return rgb[:,:,0]*256 + rgb[:,:,1] + rgb[:,:,2]/256 - 32768


def shade():
    CACHE.mkdir(parents=True, exist_ok=True)
    # Terrarium の画素中心を南西原点の 100 m 格子へ。山岳判定用に外周 2 km を足す。
    axis = np.arange(-MARGIN-2, END+2, .1)
    lon, lat = lonlat(axis, axis)
    u = (lon+180)/360 * 2**19 - .5
    v = (1-np.arcsinh(np.tan(np.radians(lat)))/np.pi) * 2**18 - .5
    xs = range(int(u.min()//256), int(u.max()//256)+1)
    ys = range(int(v.min()//256), int(v.max()//256)+1)
    with ThreadPoolExecutor(6) as pool:
        tiles = list(pool.map(tile, [(x,y) for y in ys for x in xs]))
    mosaic = np.block([tiles[i:i+len(xs)] for i in range(0,len(tiles),len(xs))])
    raw = map_coordinates(mosaic, np.meshgrid(v-ys.start*256,u-xs.start*256,indexing='ij'), order=1)

    # gen.py の山岳判定と 0.5 km 標高格子。境界近くは盤の景観用標高そのものを使う。
    def cells(a):
        return a.reshape(len(axis)//4,4,-1,4).mean(axis=(1,3))
    smooth = gaussian_filter(raw, 1)
    slope = np.degrees(np.arctan(np.hypot(*np.gradient(smooth, 100))))
    mountain = ((gaussian_filter(cells(slope), .8) >= 12) &
                (gaussian_filter(cells(smooth-minimum_filter(smooth,31)), .8) >= 100))
    grid = np.rint(gaussian_filter(raw, 1.5)[::5,::5])
    script = "console.log(JSON.stringify(require('./tools/maps/briefing-board.cjs').loadBoard('shaoguan').grid))"
    g = json.loads(subprocess.check_output(['node','-e',script], cwd=ROOT))
    start = round((MARGIN+2+g['x0'])/g['stepKm'])
    grid[start:start+g['rows'],start:start+g['cols']] = np.reshape(g['m'], (g['rows'],g['cols']))

    # prep.js brDrawBoard と同じ北西光。内側はゲームが描く。
    gy, gx = np.gradient(grid, 500)
    light = (gx-gy)[4:-4,4:-4]
    idx = np.arange(20,len(axis)-20,5)//4
    alpha = np.minimum(.42, abs(light)*np.where(mountain[np.ix_(idx,idx)], .85, .45))
    rgba = np.empty((*light.shape,4), dtype=np.uint8)
    rgba[:,:,:3] = np.where(light[:,:,None]>0, [200,200,200], [7,17,31])
    rgba[:,:,3] = np.rint(alpha*255)
    rgba[MARGIN*2:END*2,MARGIN*2:END*2] = 0
    out = BytesIO()
    Image.fromarray(rgba[::-1]).save(out, format='PNG')
    return 'data:image/png;base64,' + base64.b64encode(out.getvalue()).decode()


def parts(g, kind):
    if not g.is_empty and g.geom_type == kind:
        yield g
    for part in getattr(g, 'geoms', []):
        yield from parts(part, kind)


def points(line):
    return [[round(x,2),round(y,2)] for x,y in line.coords]


def extract(pbf):
    # 線の簡略化が縁で切れないように盤側へ 1 km 重ね、表示時にクリップ。
    bounds = box(-MARGIN,-MARGIN,END,END) - box(1,1,SIZE-1,SIZE-1)
    lines = {k: [] for k in ('rivers','main','secondary','rail')}
    towns, lakes = [], []
    highways = ('motorway','trunk','primary','secondary')
    tags = osmium.filter.TagFilter(('place','city'),('place','town'),('natural','water'),
                                   ('waterway','river'),('railway','rail'),
                                   *(('highway',h) for h in highways))

    def coords(nodes):
        return [project(n.lon,n.lat) for n in nodes if n.location.valid()]

    for obj in osmium.FileProcessor(pbf).with_locations().with_areas().with_filter(tags):
        t = obj.tags
        if obj.is_node() and t.get('place') in ('city','town') and 'name' in t:
            x,y = project(obj.lon,obj.lat)
            if bounds.contains(Point(x,y)):
                towns.append([t['name'],round(x,2),round(y,2)])
        elif obj.is_way():
            if t.get('waterway') == 'river':
                key = 'rivers'
            elif t.get('railway') == 'rail':
                key = 'rail'
            elif t.get('highway') in highways:
                key = 'main' if t['highway'] in ('motorway','trunk') or t.get('ref','').startswith('G') else 'secondary'
            else:
                continue
            xy = coords(obj.nodes)
            if len(xy) >= 2:
                lines[key].extend(parts(LineString(xy) & bounds, 'LineString'))
        elif obj.is_area() and t.get('natural') == 'water':
            for ring in obj.outer_rings():
                poly = Polygon(coords(ring), [coords(r) for r in obj.inner_rings(ring)])
                if poly.area < .01 or not poly.intersects(bounds):
                    continue
                for p in parts(poly.buffer(0) & bounds, 'Polygon'):
                    if p.area >= .01:
                        p = p.simplify(.04)
                        lakes.append([points(r)[:-1] for r in [p.exterior,*p.interiors]])
    data = dict(towns=towns,lakes=lakes)
    for key, paths in lines.items():
        merged = line_merge(MultiLineString(paths))
        data[key] = [points(p.simplify(.06)) for p in parts(merged,'LineString') if p.length >= .02]
    return data


if __name__ == '__main__':
    data = extract(sys.argv[1])
    print({k:len(v) for k,v in data.items()})
    data.update(margin=MARGIN, shade=shade())
    payload = json.dumps(data,ensure_ascii=False,separators=(',',':'),allow_nan=False)
    (ROOT / 'data/terrain/shaoguan-surround.js').write_text(
        '// © OpenStreetMap contributors (ODbL) https://www.openstreetmap.org/copyright\n'
        '// AWS Terrain Tiles (Terrarium z11) / tools/maps/shaoguan/surround.py\n'
        'window.WOS_BOARD_SURROUND ||= {};\n'
        f'window.WOS_BOARD_SURROUND.shaoguan = {payload};\n')
