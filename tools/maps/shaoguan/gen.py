"""Build the Shaoguan terrain (work tickets 1 and 2: height, rivers, ground kinds, ground forest)
from the local OSM, DEM and imagery caches. Numbers marked 仮 are provisional."""
from collections import Counter
from itertools import groupby
import json
import math
import re

import numpy as np
from PIL import Image
from scipy.ndimage import binary_dilation, gaussian_filter, map_coordinates, median_filter, minimum_filter
from scipy.spatial import cKDTree
from contourpy import FillType, contour_generator
from shapely import contains_xy, make_valid, union_all
from shapely.geometry import LineString, MultiLineString, Point, Polygon, box
from shapely.ops import linemerge, polygonize, split

from geo import CELL_KM, DATA, HERE, KX, KY, LAT0, LON0, OUT, SIZE, lonlat, project
from roads import SLIDE_COLOR, build_roads

BOARD = box(0, 0, SIZE, SIZE)
WATER_EXTENT = BOARD.buffer(1, join_style='mitre')
COLS = ROWS = round(SIZE / CELL_KM)
AXIS = (np.arange(COLS) + .5) * CELL_KM
X, Y = np.meshgrid(AXIS, AXIS)
BOARD_RING = [[0, 0], [SIZE, 0], [SIZE, SIZE], [0, SIZE]]
# 作戦領域は仮に盤の全体（拠点と領域は作戦票で決める）。描画は3点ごとをスプラインの制御点に使う。
DISPLAY_RING = [[round(a[axis] + (b[axis] - a[axis]) * i / 3, 3) for axis in range(2)]
                for a, b in zip(BOARD_RING, BOARD_RING[1:] + BOARD_RING[:1]) for i in range(3)]

DEM_MARGIN = 20          # hires.py と同じ（盤外 km）
DEM_STEP = .1
SCENERY_MARGIN_KM = 20   # 盤外の景観（実際の山並み）。標高格子もここまで持つ。
SCENERY_VALLEYS = 0          # 盤外の谷の明るい面（0 = 置かない。ぼかした角張りが目立ったため）
RELIEF_SHADE = .07           # 地面の陰影の強さ（battle/terrain.js の scenery.reliefShade、仮）
HEIGHT_STEP_KM = .5      # 標高格子の間隔（仮）。地面のメッシュは 0.25 km。
ELEVATION_EXAGGERATION = 1  # 実際の山なので誇張しない（仮）

# 増水（前日までの長雨）。川幅 = 平水の幅 × FLOOD_FACTOR + FLOOD_ADD_KM（仮）。
FLOOD_FACTOR = 1.15
FLOOD_ADD_KM = .015
# 盤の主な川。名前は OSM の name。幅は水面の輪郭から測り、測れない所は仮の幅。
RIVERS = {
    'wujiang': ('武江', ('武江', '武水'), .14, .45),
    'zhenjiang': ('浈江', ('浈江',), .14, .45),
    'beijiang': ('北江', ('北江',), .22, .70),
    'jinjiang': ('锦江', ('锦江',), .07, .30),
    'nanshui': ('南水', ('南水',), .07, .30),
}
RIVER_JA = {'wujiang': '武江', 'zhenjiang': '湞江', 'beijiang': '北江', 'jinjiang': '錦江', 'nanshui': '南水'}
STREAM_FALLBACK = {'river': .03, 'canal': .02, 'stream': .015, 'drain': .01, 'ditch': .008}
MIN_STREAM_KM = 2.5

# 地面の種類の閾値（すべて仮）。
MOUNTAIN_SLOPE_DEG = 12      # セル平均の傾斜
MOUNTAIN_RELIEF_M = 100      # 半径1.5 km の谷底からの高さ
FLOOR_SLOPE_DEG = 4          # 谷底（水田・畑・町）の傾斜の上限
FLOOR_RELIEF_M = 30
FLOOD_ABOVE_RIVER_M = 6      # 川面からこの高さまでの谷底の水田は増水で水に浸かる
FLOOD_REACH_KM = 3
WET_SHARE_FLOOD = .85        # 浸水した水田のうち沼地の割合（残りは畦・盛り土の村の平地）
WET_SHARE_TERRACE = .10      # 一段高い水田のうち沼地の割合（水の抜けない窪み）
FOREST_DARK = 74             # 衛星写真の明るさ（RGB 平均）がこれ未満で緑なら林
FOREST_GREEN = 20            # 2G−R−B
# 遮蔽の森（objects.forest）。木の数の上限（バイコヌールの約3,300本）を守るため、
# 盆地の縁の丘陵（谷底から 0.4 km 以内、谷底からの高さ 100 m 未満、山岳でないセル）の林に絞る。
FOREST_EDGE_KM = .4
FOREST_RELIEF_M = 100        # 低い丘（丘陵）だけ
TREES_PER_KM2 = 20           # 描く木の密度（renderFactor を掛けた後）
TREE_CAP = 3300

PALETTES = {
    'stream': ('平地', '#56766a'),
    'redrock': ('山岳', '#9b6a52'),
    'woodland': ('平地', '#4f6443'),
    'field': ('平地', '#8f915e'),
    'paddy': ('沼地', '#6f7a55'),
    'hillforest': ('山岳', '#4a5c40'),
    'grass': ('平地', '#86875c'),
    'landslide': ('山岳', SLIDE_COLOR),  # 長雨の山崩れ（赤土のむき出し、作業票3）
}


def points(element):
    return [project(p['lon'], p['lat']) for p in element.get('geometry', [])]


def read_osm(part):
    return json.loads((DATA / f'osm-{part}.json').read_text(encoding='utf-8'))


def polygons(geometry):
    if geometry.geom_type == 'Polygon' and not geometry.is_empty:
        yield geometry
    elif hasattr(geometry, 'geoms'):
        for part in geometry.geoms:
            yield from polygons(part)


def lines(geometry):
    if geometry.geom_type == 'LineString' and not geometry.is_empty:
        yield geometry
    elif hasattr(geometry, 'geoms'):
        for part in geometry.geoms:
            yield from lines(part)


def areas(element):
    rings = {'outer': [], 'inner': []}
    for member in element.get('members', []):
        coords = points(member)
        role = member.get('role') or 'outer'
        if role in rings and len(coords) >= 3:
            rings[role].append(LineString(coords + coords[:1]) if coords[0] != coords[-1] else LineString(coords))
    outer = union_all(list(polygonize(rings['outer'])))
    inner = union_all(list(polygonize(rings['inner'])))
    yield from polygons(make_valid(outer.difference(inner)))


def rounded_coords(coords, digits=3):
    result = []
    for x, y in coords:
        point = [round(x, digits), round(y, digits)]
        if not result or result[-1] != point:
            result.append(point)
    return result


def simple_parts(poly):
    """The map schema accepts one ring per entry. Split holes without filling them."""
    if not poly.interiors:
        yield poly
        return
    point = Polygon(poly.interiors[0]).representative_point()
    _, bottom, _, top = poly.bounds
    cutter = LineString([(point.x, bottom - 1), (point.x, top + 1)])
    for part in polygons(split(poly, cutter)):
        yield from simple_parts(part)


def rings_for(geometry, tolerance, min_area, digits=3):
    for poly in polygons(geometry):
        if poly.area < min_area:
            continue
        for part in simple_parts(poly.simplify(tolerance)):
            if part.area < min_area * .25:
                continue
            ring = rounded_coords(list(part.exterior.coords)[:-1], digits)
            if len(ring) >= 3 and Polygon(ring).is_valid:
                yield ring


def grid_mask(geometry):
    return contains_xy(geometry, X, Y)


def mask_union(mask, cell=CELL_KM, x0=0, y0=0):
    strips = []
    for row, values in enumerate(mask):
        changes = np.flatnonzero(np.diff(np.r_[False, values, False]))
        strips.extend(box(x0 + a * cell, y0 + row * cell, x0 + b * cell, y0 + (row + 1) * cell)
                      for a, b in zip(changes[::2], changes[1::2]))
    return union_all(strips)


def smooth_noise(seed, sigma):
    rng = np.random.default_rng(seed)
    noise = gaussian_filter(rng.random((ROWS, COLS)), sigma)
    # 一様な分位に直して、割合をそのまま閾値に使えるようにする。
    order = noise.ravel().argsort().argsort()
    return (order / order.size).reshape(ROWS, COLS)


# ---------- 高さ ----------
def load_dem():
    raw = np.load(DATA / 'elev_km.npy')[::-1].astype(np.float32)  # 行0が南端
    bad = raw < 1
    if bad.any():
        raw[bad] = median_filter(raw, 7)[bad]
    return raw


def dem_index(x, y):
    """Board km → fractional (row, col) on the 0.1 km DEM."""
    return (np.asarray(y) + DEM_MARGIN) / DEM_STEP, (np.asarray(x) + DEM_MARGIN) / DEM_STEP


def elevation(raw):
    # 30 m の DEM のざらつきを 0.15 km でならしてから 0.5 km 格子に取る。
    smooth = gaussian_filter(raw, 1.5)
    axis = np.arange(-SCENERY_MARGIN_KM, SIZE + SCENERY_MARGIN_KM + 1e-6, HEIGHT_STEP_KM)
    gx, gy = np.meshgrid(axis, axis)
    r, c = dem_index(gx, gy)
    grid = np.rint(map_coordinates(smooth, [r, c], order=1, mode='nearest')).astype(int)
    return dict(x0=-SCENERY_MARGIN_KM, y0=-SCENERY_MARGIN_KM, stepKm=HEIGHT_STEP_KM,
                cols=len(axis), rows=len(axis), m=grid.ravel().tolist()), grid


# ---------- 水 ----------
def measured_width(line, at, banks, fallback, search_km):
    center = line.interpolate(at)
    before, after = (line.interpolate(at + offset) for offset in (-.03, .03))
    dx, dy = after.x - before.x, after.y - before.y
    length = math.hypot(dx, dy)
    if not length:
        return None
    nx, ny = -dy / length, dx / length
    cross = LineString([(center.x - nx * search_km, center.y - ny * search_km),
                        (center.x + nx * search_km, center.y + ny * search_km)])
    wet = [segment for segment in lines(banks.intersection(cross))
           if segment.distance(center) <= .04 and .01 < segment.length < 1.9 * search_km]
    return min(wet, key=lambda segment: segment.distance(center)).length if wet else None


def river_entry(ident, line, banks, fallback, max_width):
    simplified = line.simplify(.03)
    coords = rounded_coords(simplified.coords)
    raw = []
    for coord in coords:
        width = measured_width(line, line.project(Point(coord)), banks, fallback, max_width)
        raw.append(np.nan if width is None else min(max_width, width))
    raw = np.array(raw, float)
    measured = np.isfinite(raw)
    # 測れない所（輪郭のない区間）は前後の測れた幅から補い、両端は仮の幅。
    if measured.any():
        idx = np.arange(len(raw))
        filled = np.interp(idx, idx[measured], raw[measured])
        far = np.array([min(abs(i - idx[measured]).min(), 99) for i in idx])
        filled = np.where(far > 12, fallback, filled)
    else:
        filled = np.full(len(raw), fallback)
    filled = median_filter(np.maximum(filled, fallback * .6), 5, mode='nearest')
    normal = np.clip(filled, .025, max_width)
    flooded = normal * FLOOD_FACTOR + FLOOD_ADD_KM
    return dict(id=ident, name=RIVER_JA[ident], points=coords,
                widths=[round(float(w), 3) for w in flooded]), normal, measured.mean()


def build_water(channels, water_areas):
    river_polys = [poly for tags, poly in water_areas
                   if tags.get('water') in ('river', 'canal', 'stream') or tags.get('waterway') == 'riverbank']
    still = [(tags, poly) for tags, poly in water_areas
             if tags.get('water') not in ('river', 'canal', 'stream') and tags.get('waterway') != 'riverbank'
             and tags.get('natural') != 'wetland']
    grouped = {key: [] for key in RIVERS}
    streams = []
    for element in channels:
        tags = element['tags']
        coords = points(element)
        if len(coords) < 2 or tags.get('tunnel') in ('yes', 'culvert') or tags.get('intermittent') == 'yes':
            continue
        name = tags.get('name', '')
        key = next((k for k, (_, names, _, _) in RIVERS.items() if name in names), None)
        if key and tags.get('waterway') == 'river':
            grouped[key].append(LineString(coords))
        else:
            streams.append((LineString(coords), tags))
    axes = {}
    for key, ways in grouped.items():
        axes[key] = chain(ways).intersection(WATER_EXTENT)
        axes[key] = max(lines(axes[key]), key=lambda line: line.length)
    # 川の水面: 川筋に重なる「水」（OSM の water=river と、名前のない水面のうち川筋にかかるもの・ダム湖）。
    axis_union = union_all(list(axes.values()))
    channel_still = [poly for tags, poly in still if axis_union.intersection(poly).length > .08]
    banks = union_all(river_polys + channel_still)
    rivers, normals, coverage = [], {}, {}
    for key, line in axes.items():
        _, _, fallback, max_width = RIVERS[key]
        entry, normal, measured = river_entry(key, line, banks, fallback, max_width)
        rivers.append(entry)
        normals[key] = normal
        coverage[key] = round(float(measured), 2)
    # 池・湖・溜池（川筋にかからない水面）。0.03 km² 以上（仮）。
    standing = union_all([poly for tags, poly in still if axis_union.intersection(poly).length <= .08])
    ponds = list(rings_for(standing.intersection(BOARD), .02, .03))
    # 小さな川と水路は見た目だけ（平地）。2.5 km 以上の線を帯にする（仮）。
    ribbons = []
    river_corridor = union_all([LineString(r['points']).buffer(max(r['widths']) / 2 + .05) for r in rivers])
    for line, tags in streams:
        kind = tags.get('waterway')
        part = line.intersection(BOARD).difference(river_corridor)
        for piece in lines(part):
            if piece.length < MIN_STREAM_KM and kind != 'river':
                continue
            if piece.length < 1.0:
                continue
            if kind != 'river' and not tags.get('name'):
                continue
            width = STREAM_FALLBACK.get(kind, .01) * FLOOD_FACTOR
            ribbons.append(piece.simplify(.08).buffer(width / 2, cap_style='flat', join_style='mitre', mitre_limit=3))
    stream_rings = list(rings_for(union_all(ribbons).intersection(BOARD), .008, .004)) if ribbons else []
    return (dict(coastDistanceMode='segment', coast=[], sea=[], rivers=rivers, ponds=ponds,
                 deepChannel=dict(points=[], widthKm=0)),
            stream_rings, normals, coverage, union_all([standing, banks]))


def chain(ways, gap=.3):
    """Join OSM ways (each drawn downstream) into the longest downstream line, bridging gaps under `gap` km.
    Short side branches (another way leaving the same node) are dropped."""
    ways = [list(way.coords) for way in ways]
    best = []
    for start in ways:
        line, used = list(start), {id(start)}
        while True:
            end = line[-1]
            nxt = [w for w in ways if id(w) not in used and math.dist(end, w[0]) < gap]
            if not nxt:
                break
            w = max(nxt, key=lambda w: LineString(w).length)
            used.add(id(w))
            line += w[1:] if math.dist(end, w[0]) < 1e-6 else w
        if LineString(line).length > (LineString(best).length if best else 0):
            best = line
    return LineString(best)


def river_levels(rivers, raw):
    """Water level along each river: the low DEM values near the centreline, made non-increasing downstream."""
    low = minimum_filter(gaussian_filter(raw, 1), size=5)
    pts, levels = [], []
    for river in rivers:
        line = LineString(river['points'])
        n = max(2, int(line.length / .1))
        samples = [line.interpolate(i / (n - 1), normalized=True) for i in range(n)]
        r, c = dem_index([p.x for p in samples], [p.y for p in samples])
        h = map_coordinates(low, [r, c], order=1, mode='nearest')
        h = median_filter(h, 15, mode='nearest')
        h = np.minimum.accumulate(h)  # 下流ほど低い
        pts += [(p.x, p.y) for p in samples]
        levels += h.tolist()
    return cKDTree(np.array(pts)), np.array(levels)


# ---------- 地面の種類 ----------
FINE_KM = .08  # 林・水田の輪郭を取る細かい格子（衛星写真 0.04 km の 2×2）


def contour_geom(field, level, cell=FINE_KM):
    """Smooth outline of field >= level on a board grid with spacing `cell` (cell centres)."""
    ny, nx = field.shape
    xs, ys = (np.arange(nx) + .5) * cell, (np.arange(ny) + .5) * cell
    generator = contour_generator(xs, ys, field, fill_type=FillType.OuterOffset)
    polys = []
    for pts, offsets in zip(*generator.filled(level, np.inf)):
        rings = [pts[offsets[i]:offsets[i + 1]] for i in range(len(offsets) - 1)]
        if len(rings[0]) >= 4:
            polys.append(make_valid(Polygon(rings[0], [r for r in rings[1:] if len(r) >= 4])))
    return union_all(polys)


def classify(raw, water, water_geom, covers):
    smooth = gaussian_filter(raw, 1)
    gy, gx = np.gradient(smooth, DEM_STEP * 1000)
    slope = np.degrees(np.arctan(np.hypot(gx, gy)))
    floor_dem = minimum_filter(smooth, size=31)
    inner = slice(DEM_MARGIN * 10, DEM_MARGIN * 10 + SIZE * 10)

    def cells(a):
        return a[inner, inner].reshape(ROWS, 4, COLS, 4).mean(axis=(1, 3))

    # 山岳はセルごとの傾斜のちらつきを抑えるため、近くのセルとならしてから閾値（仮 σ=0.8 セル）。
    cell_slope = gaussian_filter(cells(slope), .8)
    cell_h = cells(smooth)
    relief = gaussian_filter(cell_h - cells(floor_dem), .8)

    nf = round(SIZE / FINE_KM)
    fine_axis = (np.arange(nf) + .5) * FINE_KM
    fx, fy = np.meshgrid(fine_axis, fine_axis)
    fr, fc = dem_index(fx, fy)
    fine_slope = map_coordinates(slope, [fr, fc], order=1)
    fine_relief = map_coordinates(smooth - floor_dem, [fr, fc], order=1)

    rgb = np.asarray(Image.open(DATA / 'sat_km.png').convert('RGB'), dtype=float)[::-1]
    fine_rgb = rgb.reshape(nf, 2, nf, 2, 3).mean(axis=(1, 3))
    bright = gaussian_filter(fine_rgb.sum(-1) / 3, 1.5)
    green = gaussian_filter(2 * fine_rgb[..., 1] - fine_rgb[..., 0] - fine_rgb[..., 2], 1.5)

    def cover_union(test):
        return union_all([poly for tags, poly in covers if test(tags)])

    urban = cover_union(lambda t: t.get('landuse') in ('residential', 'commercial', 'industrial', 'quarry'))
    osm_wood = cover_union(lambda t: t.get('natural') == 'wood' or t.get('landuse') == 'forest')
    rock = cover_union(lambda t: t.get('natural') in ('bare_rock', 'cliff'))
    wet_geom = union_all([water_geom, *(LineString(r['points']).buffer(float(np.mean(r['widths'])) / 2)
                                        for r in water['rivers'])])

    def fine_mask(geom):
        return contains_xy(geom, fx, fy)

    urban_fine = fine_mask(urban.buffer(.05))
    water_fine = fine_mask(wet_geom)
    # 林: 衛星写真で暗い緑（RGB 平均 < 74、2G−R−B > 20、仮）か、OSM の林・森。
    forest_fine = ((bright < FOREST_DARK) & (green > FOREST_GREEN)) | fine_mask(osm_wood)
    forest_fine &= ~urban_fine & ~water_fine
    floor_fine = (fine_slope < FLOOR_SLOPE_DEG) & (fine_relief < FLOOR_RELIEF_M) & ~water_fine
    paddy_fine = floor_fine & ~urban_fine & ~forest_fine
    forest_geom = contour_geom(gaussian_filter(forest_fine.astype(float), 1.2), .5)
    paddy_geom = contour_geom(gaussian_filter(paddy_fine.astype(float), 1.2), .5)

    def fine_share(mask):
        return mask.reshape(ROWS, 5, COLS, 5).mean(axis=(1, 3))

    forest = fine_share(forest_fine) >= .5
    paddy = fine_share(paddy_fine) >= .5
    urban_cells = fine_share(urban_fine) >= .3
    floor_cells = fine_share(floor_fine) >= .5

    mountain = (cell_slope >= MOUNTAIN_SLOPE_DEG) & (relief >= MOUNTAIN_RELIEF_M) & ~urban_cells
    tree, levels = river_levels(water['rivers'], raw)
    dist, idx = tree.query(np.c_[X.ravel(), Y.ravel()])
    above = (cell_h.ravel() - levels[idx]).reshape(ROWS, COLS)
    near = dist.reshape(ROWS, COLS) <= FLOOD_REACH_KM
    flooded = paddy & near & (above <= FLOOD_ABOVE_RIVER_M)
    terrace = paddy & ~flooded
    noise = smooth_noise(31307, 1.2)
    wet = (flooded & (noise < WET_SHARE_FLOOD)) | (terrace & (noise > 1 - WET_SHARE_TERRACE))

    kinds = np.full((ROWS, COLS), 'P')
    kinds[mountain] = 'M'
    kinds[wet & ~mountain] = 'S'

    # 遮蔽の森: 山岳でない林のうち、谷底（水田・町）から FOREST_EDGE_KM 以内で、谷底からの高さが低い丘陵。
    valley = floor_cells | urban_cells
    edge = binary_dilation(valley, iterations=int(round(FOREST_EDGE_KM / CELL_KM)))
    zone = ~mountain & edge & ~valley & (relief < FOREST_RELIEF_M)
    zone_geom = contour_geom(gaussian_filter(np.kron(zone, np.ones((5, 5))).astype(float), 2.5), .5)
    cover_geom = forest_geom.intersection(zone_geom).buffer(-.04).buffer(.04)
    cover_rings = list(rings_for(cover_geom.intersection(BOARD), .06, .25, 2))
    area = sum(Polygon(r).area for r in cover_rings)

    mountain_geom = mask_union(mountain)
    stats = dict(slope=cell_slope, relief=relief, above=above, forest=forest, paddy=paddy, flooded=flooded,
                 terrace=terrace, urban=urban_cells, valley=valley,
                 forest_geom=forest_geom, paddy_geom=paddy_geom.difference(mountain_geom), mountain_geom=mountain_geom)
    return kinds, cover_rings, area, rock, stats


def rounded(geom, r=.18):
    """Round the 0.4 km cell staircase of a mask outline (same area roughly, no square corners)."""
    return geom.buffer(r, quad_segs=3).buffer(-r * 1.6, quad_segs=3).buffer(r * .6, quad_segs=3)


# 丹霞山の赤い砂岩（仁化の南）。盤のほかの bare_rock（花崗岩の露頭・採石）は含めない。
DANXIA = box(44, 64, 62, 80)


def river_mask(rivers):
    corridor = union_all([LineString(r['points']).buffer(float(np.mean(r['widths'])) / 2) for r in rivers])
    return grid_mask(corridor)


def surface_entry(ident, kind, polygon, **options):
    as_kind, color = PALETTES[kind]
    return dict(id=ident, type=kind, **{'as': as_kind}, color=color, polygon=polygon, **options)


def build_surface(kinds, stats, stream_rings, rock, cover_rings):
    surface = [surface_entry(f'stream-{i}', 'stream', ring) for i, ring in enumerate(stream_rings, 1)]
    redrock = rock.buffer(.15).intersection(mask_union(kinds == 'M').buffer(.2)).intersection(DANXIA)
    surface += [surface_entry(f'danxia-{i}', 'redrock', ring)
                for i, ring in enumerate(rings_for(redrock, .03, .02), 1)]
    # 谷底の田畑（水田）は区画の模様で描く。沼地と平地のどちらのセルにも重ねる（見た目は同じ水田）。
    surface += [surface_entry(f'paddy-field-{i}', 'field', ring, plotCells=1)
                for i, ring in enumerate(rings_for(stats['paddy_geom'].intersection(BOARD), .1, .4, 2), 1)]
    # 平地のセルの下地は林の濃い緑（盤の平地の大半は林の丘）。林でも水田でもない開けた所（草地・低木・町の外れ）だけ明るい色の地表を重ねる。
    plain = BOARD.difference(stats['mountain_geom'])
    open_ground = plain.difference(stats['forest_geom']).difference(stats['paddy_geom']).buffer(-.06).buffer(.06)
    surface += [surface_entry(f'open-{i}', 'grass', ring)
                for i, ring in enumerate(rings_for(open_ground, .15, .8, 2), 1)]
    surface += [surface_entry(kind, kind, BOARD_RING, cellPalette=True) for kind in ('paddy', 'hillforest', 'woodland')]
    return surface


def scenery_surfaces(raw):
    """Outside the board: valley floors lighter than the forested hills, on a 1 km grid."""
    smooth = gaussian_filter(raw, 2)
    gy, gx = np.gradient(smooth, DEM_STEP * 1000)
    slope = np.degrees(np.arctan(np.hypot(gx, gy)))
    relief = smooth - minimum_filter(smooth, size=31)
    n = raw.shape[0] // 10
    s = slope[:n * 10, :n * 10].reshape(n, 10, n, 10).mean(axis=(1, 3))
    r = relief[:n * 10, :n * 10].reshape(n, 10, n, 10).mean(axis=(1, 3))
    valley = (s < 5) & (r < 40)
    geom = mask_union(valley, 1, -DEM_MARGIN, -DEM_MARGIN).difference(BOARD.buffer(-.5))
    out = [dict(polygon=[[-DEM_MARGIN - 2, -DEM_MARGIN - 2], [SIZE + DEM_MARGIN + 2, -DEM_MARGIN - 2],
                         [SIZE + DEM_MARGIN + 2, SIZE + DEM_MARGIN + 2], [-DEM_MARGIN - 2, SIZE + DEM_MARGIN + 2]],
                color='#4d6142')]
    # 盤外の面はぼかして1枚ずつ塗るので重い（1枚で約0.1〜0.15秒）。大きい谷だけ（仮に7枚）。
    valleys = sorted(rings_for(geom, .3, 4), key=lambda ring: -Polygon(ring).area)[:SCENERY_VALLEYS]
    out += [dict(polygon=ring, color='#8d8c62') for ring in valleys]
    return out


def place_fords(rivers, normals, places):
    """C 周田の浅瀬: 湞江の周田鎮（OSM の place=town）から 3 km 以内で、いちばん狭い所。"""
    town = next((p['x'], p['y']) for p in places if p['tags'].get('name') == '周田镇')
    river = next(r for r in rivers if r['id'] == 'zhenjiang')
    normal = normals['zhenjiang']
    best = None
    for i, (p, w) in enumerate(zip(river['points'], river['widths'])):
        d = math.hypot(p[0] - town[0], p[1] - town[1])
        if d <= 3.0 and (best is None or w < best[1]):
            best = (i, w, d)
    i, w, d = best
    x, y = river['points'][i]
    return [dict(id='C', name='周田の浅瀬', river='zhenjiang', x=round(x, 3), y=round(y, 3), widthKm=.3,
                 normalWidthKm=round(float(normal[i]), 3), floodWidthKm=round(w, 3))]


def emit(data, cells):
    def js(value):
        return json.dumps(value, ensure_ascii=False, separators=(',', ':'))

    runs = []
    for kind, group in groupby(cells.ravel().tolist()):
        count = sum(1 for _ in group)
        runs.append(f'{kind}{count if count > 1 else ""}')
    grid = data['height']['grid']
    heights = grid.pop('m')
    header = """/* 第二章 第3節「北江防衛戦（仮）」地形（作業票1〜4: 高さ・川・地面の種類・遮蔽の森・主な道路と橋・都市）。設計図は docs/terrain/shaoguan.md。
   tools/maps/shaoguan/gen.py で生成。水・土地利用・道路 © OpenStreetMap contributors (ODbL)。標高 AWS Terrain Tiles。 */
(function(){
 let cached;
 Object.defineProperty(window.WOS_TERRAIN,'shaoguan',{enumerable:true,get(){return cached||(cached=create());}});
 function create(){
"""
    fields = '\n'.join(f'  const {key}={js(value)};' for key, value in data.items())
    body = rf"""
  // 標高（m、整数）。南の行から、西→東。前の値との差を36進で（区切りは , 、負は -）。
  const heightDelta={js(delta36(heights))};
  {{let v=0;height.grid.m=heightDelta.split(',').map(s=>v+=parseInt(s,36));}}
  // 地形セルの連長圧縮。南の行から、西→東。
  const cellsRle={js(''.join(runs))};
  const cols={COLS},rows={ROWS},cells=[],kinds={{P:'平地',D:'砂漠',S:'沼地',M:'山岳'}};
  for(const [,kind,count] of cellsRle.matchAll(/([PDSM])(\d*)/g)){{
   for(let i=0,n=Number(count||1);i<n;i++)cells.push(kinds[kind]);
  }}
  const districts=new Map(objects.districts.map(d=>[d.id,d.polygon]));
  for(const s of objects.settlements)Object.defineProperty(s,'clip',{{value:districts.get(s.district)}});
  return {{meta,height,water,display,scenery,surface,objects,sites,terrain:{{cols,rows,cells}}}};
 }}
}})();
"""
    text = header + fields + body
    (HERE.parents[2] / 'data' / 'terrain' / 'shaoguan.js').write_text(text, encoding='utf-8')
    grid['m'] = heights
    OUT.mkdir(exist_ok=True)
    data = dict(data, terrain=dict(cols=COLS, rows=ROWS, cells=cells.ravel().tolist()))
    (OUT / 'design.json').write_text(js(data), encoding='utf-8')
    return len(text.encode('utf-8'))


def delta36(values):
    out, prev = [], 0
    for v in values:
        d = v - prev
        prev = v
        out.append(('-' if d < 0 else '') + np.base_repr(abs(d), 36).lower())
    return ','.join(out)


def main():
    datasets = {part: read_osm(part) for part in ('channels', 'water', 'cover', 'places')}
    water_areas, covers = (
        [(element['tags'], poly) for element in datasets[part]['elements']
         for poly in areas(element) if poly.intersects(WATER_EXTENT)] for part in ('water', 'cover'))
    raw = load_dem()
    height, grid = elevation(raw)
    water, stream_rings, normals, coverage, water_geom = build_water(datasets['channels']['elements'], water_areas)
    kinds, cover_rings, cover_area, rock, stats = classify(raw, water, water_geom, covers)
    surface = build_surface(kinds, stats, stream_rings, rock, cover_rings)
    fords = place_fords(water['rivers'], normals, datasets['places']['elements'])
    # 作業票3: 主な道路・橋・落ちた橋・山崩れ。
    smooth = gaussian_filter(raw, 1)

    def height_at(x, y):
        return float(map_coordinates(smooth, [[(y + DEM_MARGIN) / DEM_STEP], [(x + DEM_MARGIN) / DEM_STEP]], order=1)[0])

    roads, bridges, op_bridges, broken, slides, ruins, road_info = build_roads(water, height_at)
    # 山崩れ: 崩れた斜面にかかるセルは山岳（通りにくい荒れた斜面）。見た目は赤土の地表。
    slide_geom = union_all([Polygon(sl['polygon']) for sl in slides])
    slide_cells = contains_xy(slide_geom.buffer(.15), X, Y)
    kinds = np.where(slide_cells, 'M', kinds)
    surface += [surface_entry(sl['id'], 'landslide', sl['polygon']) for sl in slides]
    tree_count = min(TREE_CAP, round(cover_area * TREES_PER_KM2))
    lon, lat = lonlat(SIZE / 2, SIZE / 2)
    edge = round(SCENERY_MARGIN_KM / HEIGHT_STEP_KM)
    board = grid[edge:-edge, edge:-edge]
    data = {
        'meta': dict(id='shaoguan', name='韶関・北江の Y 字合流', location='広東省韶関市（武江と湞江が合わさって北江になる所）',
                     latitude=round(lat, 6), longitude=round(lon, 6),
                     origin=dict(lat=LAT0, lon=LON0, kmPerDegLon=KX, kmPerDegLat=KY,
                                 x=f'(lon - {LON0}) * {KX}', y=f'(lat - {LAT0}) * {KY}'),
                     widthKm=SIZE, heightKm=SIZE, cellKm=CELL_KM,
                     terrainTypes=['河谷盆地', '丘陵・山地（丹霞の赤い砂岩を含む）'],
                     terrainReason=('DEM で盤の標高の中央値 {:.0f} m、谷底は 50〜80 m、周りの山は 500〜1,000 m 超。'
                                    '武江・湞江・北江の谷底の水田と町を、森に覆われた丘陵と山地が囲む。'
                                    '北の仁化側には丹霞山の赤い砂岩の崖（OSM の bare_rock）がある。').format(float(np.median(board))),
                     season='A.E.45年10月（西暦2099年ごろ）。前日までの長雨で川は増水。',
                     flood=dict(factor=FLOOD_FACTOR, addKm=FLOOD_ADD_KM,
                                rule='川幅 = 平水の幅 × 1.15 + 0.015 km（仮）。谷底の水田は川面から 6 m までを浸水とみなす。'),
                     elevationExaggeration=ELEVATION_EXAGGERATION, seed=30301, seaLevelM=0,
                     townPattern='合流点の半島旧市街と両岸の市街、谷沿いの町、馬壩北東の製鉄所',
                     sources=['© OpenStreetMap contributors (ODbL): Geofabrik Guangdong ' +
                              datasets['channels']['osm3s']['timestamp_osm_base'],
                              'AWS Terrain Tiles Terrarium z12', 'Esri World Imagery z12']),
        'height': dict(grid=height, baseM=60, noiseM=0, points=[]),
        'water': water,
        'display': dict(board=DISPLAY_RING, units=[]),
        'scenery': dict(marginKm=SCENERY_MARGIN_KM, meshStepKm=1, surfaceBlendKm=.5, reliefShade=RELIEF_SHADE, fieldPlots='random',
                        coast=[[0, -SCENERY_MARGIN_KM - 2], [SIZE, -SCENERY_MARGIN_KM - 2]],
                        surfaces=scenery_surfaces(raw), settlements=[], roads=[], farRidges=[]),
        'surface': surface,
        'objects': dict(
            forest=dict(type='森林', kind='broad', species=['常緑広葉樹', 'マツ', 'スギ（コウヨウザン）'],
                        count=round(tree_count / .55), seed=30311, renderFactor=.55, roadClearanceKm=0,
                        avoidWater=True, terraceMaxYKm=SIZE, islandShare=1, minSpacingKm=.12,
                        rule='盆地の縁の丘陵（谷底から1.2 km 以内、山岳でないセル）の林だけを遮蔽の森にする（木の数の上限のため）',
                        bands=[], islands=[dict(polygon=r) for r in cover_rings]),
            shrubs=dict(count=0, renderCount=0, seed=30321, zones=[]),
            reeds=dict(count=0, seed=30331, coverIds=[]),
            settlements=[], districts=[], roads=roads, bridges=bridges, fords=fords,
            # 爆破できる橋（作戦データの op.groundBridges に {id, at, label} で入れる。地形の静的な橋ではない）。
            opBridgeSites=op_bridges,
            # 作戦の前にすでに落ちた橋の跡と山崩れの見た目（battle/terrain.js の populateRuins が描く）。
            brokenBridges=broken,
            landslides=[dict(id=sl['id'], name=sl['name'], road=sl['road'], x=sl['at'][0], y=sl['at'][1],
                             polygon=sl['polygon']) for sl in slides],
            ruins=ruins),
        'sites': [
            {'id': 'A', 'name': '本営（樟市）', 'x': 30.6, 'y': 16.9, 'radiusKm': 2, 'owner': 'blue'},
            {'id': 'B', 'name': '韶関市街・主橋', 'x': 38.3, 'y': 44.6, 'radiusKm': 2, 'owner': 'blue'},
            {'id': 'C', 'name': '周田の浅瀬', 'x': 62.178, 'y': 64.702, 'radiusKm': 2, 'owner': 'neutral'},
            {'id': 'D', 'name': '桂頭橋', 'x': 20.07, 'y': 61.16, 'radiusKm': 2, 'owner': 'blue'},
            {'id': 'E', 'name': '大橋丘陵', 'x': 58.6, 'y': 60.2, 'radiusKm': 2, 'owner': 'neutral'},
            {'id': 'F', 'name': '馬壩（補給）', 'x': 37.7, 'y': 31.6, 'radiusKm': 2, 'owner': 'blue'},
            {'id': 'G', 'name': '犁市前哨', 'x': 30.8, 'y': 56, 'radiusKm': 2, 'owner': 'blue'},
            {'id': 'H', 'name': '水江の渡し', 'x': 51.3, 'y': 57, 'radiusKm': 2, 'owner': 'neutral'},
            {'id': 'N1', 'name': '京広幹線北端（楽昌方面）', 'x': 14.285, 'y': 79.935, 'radiusKm': 2, 'owner': 'red'},
            {'id': 'N2', 'name': '仁化方面', 'x': 54.277, 'y': 79.641, 'radiusKm': 2, 'owner': 'red'},
        ],
    }
    from towns import build_towns
    build_towns(data, datasets['places']['elements'], covers)
    size = emit(data, kinds)
    report = dict(
        bytes=size,
        cells={dict(P='平地', S='沼地', M='山岳', D='砂漠')[k]: int(v) for k, v in Counter(kinds.ravel()).items()},
        elevationBoard=dict(min=int(board.min()), max=int(board.max()), median=float(np.median(board))),
        rivers={r['id']: dict(points=len(r['points']), lengthKm=round(LineString(r['points']).length, 1),
                              flood=[min(r['widths']), max(r['widths'])],
                              normal=[round(float(normals[r['id']].min()), 3), round(float(normals[r['id']].max()), 3)],
                              measuredShare=coverage[r['id']])
                for r in water['rivers']},
        ponds=len(water['ponds']), streamRings=len(stream_rings),
        forest=dict(islands=len(cover_rings), areaKm2=round(cover_area, 1), trees=tree_count,
                    allForestKm2=round(float(stats['forest'].sum()) * CELL_KM ** 2, 1)),
        paddy=dict(cellsKm2=round(float(stats['paddy'].sum()) * CELL_KM ** 2, 1),
                   floodedKm2=round(float(stats['flooded'].sum()) * CELL_KM ** 2, 1)),
        surfaces=Counter(s['type'] for s in surface), fords=fords,
        roads=road_info, slideCells=int(slide_cells.sum()),
    )
    (OUT / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding='utf-8')
    print(json.dumps(report, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
