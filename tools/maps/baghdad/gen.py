"""Build the game's Baghdad terrain from the local OSM, DEM and imagery caches."""
from collections import Counter
from itertools import groupby
import json
import math
import re
import subprocess

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from shapely import STRtree, contains_xy, make_valid, union_all
from shapely.geometry import LineString, MultiLineString, Point, Polygon, box
from shapely.ops import linemerge, polygonize, split

from airport import airport_roads, build_airfields
from geo import CELL_KM, DATA, HERE, KX, KY, LAT0, LON0, OUT, SIZE, lonlat, project
from road_shape import river_bank
from roads import build_roads, road_report
from towns import build_towns
from vegetation import build_vegetation

BOARD = box(0, 0, SIZE, SIZE)
WATER_EXTENT = BOARD.buffer(1, join_style='mitre')
COLS = ROWS = round(SIZE / CELL_KM)
AXIS = (np.arange(COLS) + .5) * CELL_KM
X, Y = np.meshgrid(AXIS, AXIS)
BOARD_RING = [[0, 0], [SIZE, 0], [SIZE, SIZE], [0, SIZE]]
# 植生の配置範囲は 80×80 km の盤全体（作業票5の見た目を保持）。
FULL_DISPLAY_RING = [[round(a[axis] + (b[axis] - a[axis]) * i / 3, 3) for axis in range(2)]
                     for a, b in zip(BOARD_RING, BOARD_RING[1:] + BOARD_RING[:1]) for i in range(3)]
# 作戦領域の輪郭。ティグリス両岸・1/10/8号線・空港・西の救援進路を収め、
# 南西のユーフラテス以南砂漠・北西の道路外農地端・北東のディヤラ以遠を地形と運用から絞る。
OPERATION_BOARD_RING = [
    [26.0, 80.0], [68.0, 80.0], [76.0, 68.0], [80.0, 48.0],
    [80.0, 0.0], [34.0, 0.0], [24.0, 8.0], [12.0, 18.0],
    [0.0, 26.0], [0.0, 56.0], [12.0, 68.0],
]
# The renderer uses every third vertex as a spline control point.
DISPLAY_RING = [[round(a[axis] + (b[axis] - a[axis]) * i / 3, 3) for axis in range(2)]
                for a, b in zip(OPERATION_BOARD_RING, OPERATION_BOARD_RING[1:] + OPERATION_BOARD_RING[:1])
                for i in range(3)]
SITES = [
    dict(id='A', name='バグダッド東部', x=53.50, y=39.83,
         area=[[50.6, 40.4], [52.2, 38.4], [54.8, 37.8], [57.0, 39.6], [56.6, 42.6], [53.8, 43.6], [51.2, 42.8]],
         radiusKm=4, owner='blue', role='本営'),
    dict(id='B', name='バグダッド西部', x=45.50, y=40.05,
         area=[[42.6, 37.2], [45.6, 36.2], [47.8, 37.4], [48.2, 39.4], [47.4, 40.8], [45.8, 41.6], [44.4, 42.4], [42.8, 41.4]],
         radiusKm=4, owner='orange', role='本営'),
    dict(id='C', name='タージ', x=35.85, y=57.58,
         area=[[33.2, 56.2], [36.2, 55.8], [37.2, 57.4], [35.6, 57.7], [35.6, 60.6], [33.4, 60.4], [32.8, 58.2]],
         radiusKm=3, owner='orange', role='北翼要衝'),
    dict(id='D', name='アブ・グレイブ', x=29.60, y=35.63,
         area=[[26.8, 34.4], [30.0, 34.4], [32.8, 35.2], [32.6, 37.8], [29.4, 38.0], [26.6, 37.2]],
         radiusKm=3, owner='orange', role='補給要衝'),
    dict(id='E', name='マフムーディーヤ', x=47.92, y=8.49,
         area=[[44.4, 6.4], [47.6, 5.6], [49.4, 6.8], [49.2, 10.6], [47.0, 11.2], [44.3, 9.6]],
         radiusKm=3, owner='orange', role='南翼要衝'),
    dict(id='F', name='バグダッド飛行場', x=35.54, y=31.52,
         area=[[34.2, 31.4], [35.1, 30.2], [36.4, 30.6], [36.4, 32.2], [35.4, 32.9], [34.3, 32.4]],
         radiusKm=2.5, owner='orange', role='飛行場'),
    dict(id='N', name='北橋頭堡', x=35.90, y=74.18,
         area=[[33.8, 71.6], [37.6, 71.8], [39.8, 73.2], [39.2, 75.8], [36.2, 76.4], [33.8, 74.8]],
         radiusKm=3, owner='blue', role='橋頭堡'),
    dict(id='S', name='南橋頭堡', x=55.08, y=12.47,
         area=[[52.2, 11.4], [55.2, 10.2], [57.8, 11.0], [57.6, 13.6], [54.8, 14.8], [52.2, 13.8]],
         radiusKm=3, owner='blue', role='橋頭堡'),
]
SCENERY_MARGIN_KM = 48
SCENERY_HEIGHT_BLEND_KM = 12

# 仮。OSM の幅属性がない場所は水面輪郭を優先し、どちらもなければ下記。
WIDE_CANAL_KM = .075
MIN_DETAIL_CANAL_KM = 2
CANAL_SIMPLIFY_KM = .05
CANAL_OVERLAP_KM = .025
RIVERS = {
    'tigris': ('ティグリス川', 'Tigris', 'دجلة', .23),
    'euphrates': ('ユーフラテス川', 'Euphrates', 'الفرات', .16),
    'diyala': ('ディヤラ川', 'Diyala', 'ديالى', .065),
}
CANAL_FALLBACK = {'canal': .025, 'stream': .018, 'drain': .014, 'ditch': .010}
PALETTES = {
    'gravel': ('平地', '#b2a07e'),
    'sand': ('砂漠', '#c9b890'),
    'reed': ('沼地', '#758267'),
    'pale': ('平地', '#d7cdb4'),
    'canal': ('平地', '#577d76'),
    'field': ('平地', '#72804c'),
}

# 衛星モザイクの畑の区画が続く所と、ユーフラテス南西側の乾いた裸地。
# 北西の円形農地は、この外枠の色の条件を満たす区画ごとに拾う。
FARM_ZONES = [
    [(0, 55), (0, 80), (40, 80), (36, 66), (33, 57), (25, 52), (17, 48), (9, 50)],
    [(5, 49), (16, 53), (30, 53), (34, 48), (33, 41), (24, 38), (21, 40), (16, 42), (9, 43)],
    [(0, 23), (0, 34), (10, 37), (20, 35), (25, 40), (32, 38), (31, 33), (36, 29),
     (44, 24), (43, 15), (45, 9), (51, 0), (29, 0), (26, 6), (24, 12), (16, 17), (8, 21)],
    [(36, 61), (40, 80), (67, 80), (63, 70), (59, 60), (53, 55), (46, 49), (42, 52)],
    [(58, 5), (59, 14), (57, 21), (61, 27), (67, 33), (70, 44), (67, 51), (69, 67),
     (80, 66), (80, 0)],
]
DRY_ZONE = Polygon([(0, 0), (30, 0), (26, 5), (23, 12), (18, 16), (11, 20), (6, 20), (0, 22)])
# 色だけ確認した白っぽい裸地。塩分未測定なので平地の見た目にだけ使う。
PALE_PATCH = Polygon([(1.72, 42.61), (2.16, 42.28), (2.79, 42.34), (2.92, 42.88),
                      (2.56, 43.06), (2.12, 42.97)])
GROVE_ZONES = union_all([box(38, 49, 54, 80), box(59, 17, 68, 28), box(12, 14, 27, 27)])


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
    if element['type'] == 'way':
        coords = points(element)
        if len(coords) >= 4 and coords[0] == coords[-1]:
            yield from polygons(make_valid(Polygon(coords)))
        return
    rings = {'outer': [], 'inner': []}
    for member in element.get('members', []):
        coords = points(member)
        role = member.get('role') or 'outer'
        if role in rings and len(coords) >= 2:
            rings[role].append(LineString(coords))
    # An outer or inner ring can consist of several Overpass ways.
    outer = union_all(list(polygonize(rings['outer'])))
    inner = union_all(list(polygonize(rings['inner'])))
    yield from polygons(outer.difference(inner))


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


def rings_for(geometry, tolerance, min_area):
    for poly in polygons(geometry):
        if poly.area < min_area:
            continue
        for part in simple_parts(poly.simplify(tolerance)):
            ring = rounded_coords(list(part.exterior.coords)[:-1])
            if len(ring) >= 3 and Polygon(ring).is_valid:
                yield ring


def grid_mask(geometry):
    return contains_xy(geometry, X, Y)


def mask_polygons(mask, minimum_area):
    strips = []
    for row, values in enumerate(mask):
        changes = np.flatnonzero(np.diff(np.r_[False, values, False]))
        strips.extend(box(a * CELL_KM, row * CELL_KM, b * CELL_KM, (row + 1) * CELL_KM)
                      for a, b in zip(changes[::2], changes[1::2]))
    return list(rings_for(union_all(strips), .14, minimum_area))


def elevation():
    raw = np.load(DATA / 'elev_km.npy')[::-1]
    # Keep the original wetland classification and field boundaries.
    cover_dem = gaussian_filter(raw, 3.5)
    cover_heights = map_coordinates(cover_dem, [(Y + 4) * 10, (X + 4) * 10], order=1)

    median = np.median(raw[40:-40, 40:-40])
    smoothed = gaussian_filter(np.clip(raw, median - 10, median + 10), 20)
    edge = SCENERY_HEIGHT_BLEND_KM
    axis = np.arange(-edge, SIZE + edge + 1)
    samples = np.clip((axis + 4) * 10, 0, raw.shape[0] - 1)
    distance = np.maximum(-axis, axis - SIZE)
    t = np.clip(np.maximum.outer(distance, distance) / edge, 0, 1)
    weight = 1 - t * t * (3 - 2 * t)
    grid = np.round(median + (smoothed[np.ix_(samples, samples)] - median) * .2 * weight, 2)
    return dict(x0=-edge, y0=-edge, stepKm=1, cols=len(axis), rows=len(axis),
                m=grid.ravel().tolist()), cover_heights


def osm_width(tags):
    raw = tags.get('width', '').strip()
    if re.fullmatch(r'\d+(?:\.\d+)?\s*m?', raw):
        return float(raw.rstrip('m')) / 1000
    return None


def measured_width(line, at, banks, fallback, search_km):
    center = line.interpolate(at)
    before, after = (line.interpolate(at + offset) for offset in (-.025, .025))
    dx, dy = after.x - before.x, after.y - before.y
    length = math.hypot(dx, dy)
    if not length:
        return fallback
    nx, ny = -dy / length, dx / length
    cross = LineString([(center.x - nx * search_km, center.y - ny * search_km),
                        (center.x + nx * search_km, center.y + ny * search_km)])
    wet = [segment for segment in lines(banks.intersection(cross))
           if segment.distance(center) <= .025 and .006 < segment.length < 1.9 * search_km]
    return min(wet, key=lambda segment: segment.distance(center)).length if wet else fallback


def source_name(tags):
    return tags.get('name:en') or tags.get('name') or ''


def river_entry(ident, name, line, banks, fallback, max_width):
    simplified = line.simplify(.03)
    coords = rounded_coords(simplified.coords)
    widths = []
    for coord in coords:
        at = line.project(Point(coord))
        upper = .85 if ident in RIVERS or ident.startswith(('tigris-', 'euphrates-')) else .50
        width = measured_width(line, at, banks, fallback, upper)
        widths.append(round(min(max_width, max(.025, width)), 3))
    return dict(id=ident, name=name, points=coords, widths=widths)


def detail_canal_rings(candidates):
    # Prefer longer lines. An almost coincident mapped side channel adds no visible detail.
    candidates.sort(key=lambda item: -item[0].length)
    corridors = [line.buffer(CANAL_OVERLAP_KM, cap_style='flat') for line, _ in candidates]
    index = STRtree(corridors)
    kept, ribbons = set(), []
    for i, (line, width) in enumerate(candidates):
        overlaps = [corridors[j] for j in index.query(line, predicate='intersects') if j in kept]
        if overlaps and line.difference(union_all(overlaps)).length <= .1 * line.length:
            continue
        kept.add(i)
        ribbons.append(line.buffer(width / 2, cap_style='flat', quad_segs=2))

    # Dissolve the remaining overlapping ribbons before drawing their outlines.
    footprint = union_all(ribbons).intersection(BOARD)
    return list(rings_for(footprint, .004, .004))


def build_water(channels, source_areas):
    river_banks = union_all([poly for tags, poly in source_areas
                             if tags.get('water') in ('river', 'canal', 'stream')
                             or tags.get('waterway') == 'riverbank'])
    # Some water outlines, notably canals, omit water=*. Include them for width measurements.
    banks = union_all([river_banks, *(poly for tags, poly in source_areas
                       if tags.get('natural') == 'water' and not tags.get('water'))])
    relation_members = {}
    for element in channels:
        if element['type'] == 'relation':
            for member in element.get('members', []):
                relation_members[member['ref']] = source_name(element.get('tags', {}))
    rivers, small_canals = [], []
    grouped = {}
    for element in channels:
        if element['type'] != 'way':
            continue
        tags = element.get('tags', {})
        coords = points(element)
        if len(coords) < 2 or tags.get('tunnel') in ('yes', 'culvert') or tags.get('covered') == 'yes':
            continue
        way = LineString(coords)
        kind = tags.get('waterway')
        name = source_name(tags) or relation_members.get(element['id'], '')
        if kind == 'canal' and name == 'ذراع دجلة':
            # Both mapped ways form the same continuous broad canal in the imagery.
            grouped.setdefault('tigris-west-canal', ('西へ延びるティグリス導水路', .078, []))[2].append(way)
            continue
        if kind == 'river':
            if tags.get('intermittent') == 'yes':
                continue
            words = ' '.join([name, tags.get('name', ''), tags.get('name:ar', '')]).lower()
            ident = next((key for key, (_, en, ar, _) in RIVERS.items()
                          if en.lower() in words or ar in words), None)
            known = RIVERS.get(ident, (name, '', '', .065))
            title, _, _, fallback = known
            ident = ident or ('main-outfall' if name == 'المصب العام' else f'river-{element["id"]}')
            grouped.setdefault(ident, (title or '河川', osm_width(tags) or fallback, []))[2].append(way)
            continue
        for line in lines(way.intersection(WATER_EXTENT)):
            on_board = line.intersection(BOARD)
            if on_board.length < 1.0 or tags.get('intermittent') == 'yes':
                continue
            fallback = osm_width(tags) or CANAL_FALLBACK[kind]
            sampled = [measured_width(line, at, river_banks, fallback, .25)
                       for at in np.linspace(0, line.length, max(5, math.ceil(line.length / .2)))]
            if kind in ('canal', 'drain') and np.median(sampled) >= WIDE_CANAL_KM:
                rivers.append(river_entry(f'canal-{element["id"]}', name or '用排水路', line, river_banks, fallback, .24))
            else:
                width = min(WIDE_CANAL_KM, max(.012, float(np.median(sampled))))
                small_canals.extend((part.simplify(CANAL_SIMPLIFY_KM), width)
                                    for part in lines(on_board) if part.length >= MIN_DETAIL_CANAL_KM)
    for ident, (name, fallback, ways) in grouped.items():
        merged = linemerge(MultiLineString(ways)).intersection(WATER_EXTENT)
        fragments = sorted(lines(merged), key=lambda line: -line.length)
        for index, line in enumerate(fragments):
            if line.intersection(BOARD).length < .35:
                continue
            # Preserve the mapped downstream direction when linemerge chose the reverse.
            segment = min(ways, key=lambda way: way.distance(line.interpolate(.5, normalized=True)))
            if segment.project(Point(line.coords[0])) > segment.project(Point(line.coords[-1])):
                line = line.reverse()
            key = ident if index == 0 else f'{ident}-{index + 1}'
            max_width = {'tigris': .55, 'euphrates': .42, 'diyala': .24}.get(ident, .24)
            rivers.append(river_entry(key, name, line, banks, fallback, max_width))
    duplicates = Counter(entry['id'] for entry in rivers)
    for entry in rivers:
        ident = entry['id']
        if duplicates[ident] > 1:
            entry['id'] += f'-{entry["points"][0][0]:.3f}-{entry["points"][0][1]:.3f}'
    rivers.sort(key=lambda entry: (entry['id'] not in RIVERS, entry['id']))

    # River bank polygons only measure width. Rendering them as ponds would also block bridges.
    channel_axis = union_all([LineString(entry['points']) for entry in rivers])
    standing = union_all([poly for tags, poly in source_areas
                          if tags.get('water') not in ('river', 'canal', 'stream')
                          and tags.get('natural') != 'wetland' and tags.get('waterway') != 'riverbank'
                          and tags.get('landuse') != 'salt_pond' and tags.get('intermittent') != 'yes'
                          and not (not tags.get('water') and channel_axis.intersection(poly).length > .08)])
    ponds = list(rings_for(standing.intersection(BOARD), .018, .025))
    return dict(coastDistanceMode='segment', coast=[], sea=[], rivers=rivers, ponds=ponds,
                deepChannel=dict(points=[], widthKm=0)), detail_canal_rings(small_canals), standing


def surface_entry(ident, kind, polygon, **options):
    as_kind, color = PALETTES[kind]
    return dict(id=ident, type=kind, **{'as': as_kind}, color=color, polygon=polygon, **options)


def build_cover(cover, water_areas, standing, canals, heights):
    farms = union_all([poly for tags, poly in cover if tags.get('landuse') in ('farmland', 'orchard')])
    woods = union_all([poly for tags, poly in cover
                       if tags.get('natural') == 'wood' or tags.get('landuse') == 'forest'])
    woods = woods.difference(standing)
    wetland = union_all([poly for tags, poly in water_areas if tags.get('natural') == 'wetland'])
    wetland = wetland.difference(standing)
    rgb = np.asarray(Image.open(DATA / 'sat_km.png').convert('RGB'), dtype=float)[::-1]
    pixels_per_cell = rgb.shape[0] // ROWS
    r, g, b = rgb.transpose(2, 0, 1)
    # Within visually traced farming belts only: pixels richer in green/yellow than adjacent soil.
    green = ((g >= r - 8) & (g > b + 10) & (g < 150))
    fraction = green.reshape(ROWS, pixels_per_cell, COLS, pixels_per_cell).mean(axis=(1, 3))
    farm_candidate = gaussian_filter(fraction, .75) > .21
    farm = grid_mask(farms) | (grid_mask(union_all([Polygon(zone) for zone in FARM_ZONES])) & farm_candidate)
    wet = grid_mask(wetland.buffer(.09)) & (heights <= gaussian_filter(heights, 5) + 1)
    dry = grid_mask(DRY_ZONE) & ~farm & ~wet
    standing_cells = grid_mask(standing)

    orchards = union_all([poly for tags, poly in cover if tags.get('landuse') == 'orchard'])
    dark_green = green & (g < 112)
    canopy = dark_green.reshape(ROWS, pixels_per_cell, COLS, pixels_per_cell).mean(axis=(1, 3))
    dense = (canopy > .56) & grid_mask(orchards.intersection(GROVE_ZONES)) & ~standing_cells & ~wet
    dense_rings = mask_polygons(dense, .32)
    woods = union_all([woods, *(Polygon(ring).intersection(orchards) for ring in dense_rings)])
    cells = np.full((ROWS, COLS), 'P')
    cells[dry & ~standing_cells] = 'D'
    cells[wet & ~standing_cells] = 'S'

    wood_rings = list(rings_for(woods.intersection(BOARD), .026, .04))
    field_rings = mask_polygons(farm & ~(dry | wet | standing_cells | grid_mask(woods)), .32)
    surface = [surface_entry(f'irrigation-{i}', 'canal', ring) for i, ring in enumerate(canals, 1)]
    surface.append(surface_entry('pale-abughraib-west', 'pale', rounded_coords(list(PALE_PATCH.exterior.coords)[:-1])))
    surface += [surface_entry(f'field-{i}', 'field', ring, plotCells=1)
                for i, ring in enumerate(field_rings, 1)]
    surface += [surface_entry(kind, kind, BOARD_RING, cellPalette=True) for kind in ('reed', 'sand', 'gravel')]
    return surface, wood_rings, cells


def emit(data, cells):
    def js(value):
        return json.dumps(value, ensure_ascii=False, separators=(',', ':'))

    runs = []
    for kind, group in groupby(cells.ravel().tolist()):
        count = sum(1 for _ in group)
        runs.append(f'{kind}{count if count > 1 else ""}')
    header = """/* 第二章 第2節「オペレーション・メソポタミア」地形。設計図は docs/terrain/baghdad.md。
   tools/maps/baghdad/gen.py で生成。水・土地利用・道路・飛行場 © OpenStreetMap contributors (ODbL)。 */
(function(){
 let cached;
 Object.defineProperty(window.WOS_TERRAIN,'baghdad',{enumerable:true,get(){return cached||(cached=create());}});
 function create(){
"""
    def fields():
        return '\n'.join(f'  const {key}={js(value)};' for key, value in data.items())

    body = rf"""
  // 地形セルの連長圧縮。南の行から、西→東。
  const cellsRle={js(''.join(runs))};
  const cols={COLS},rows={ROWS},cells=[],kinds={{P:'平地',D:'砂漠',S:'沼地',M:'山岳'}};
  for(const [,kind,count] of cellsRle.matchAll(/([PDSM])(\d*)/g)){{
   for(let i=0,n=Number(count||1);i<n;i++)cells.push(kinds[kind]);
  }}
  const districts=new Map(objects.districts.map(d=>[d.id,d.polygon]));
  for(const s of objects.settlements)if(s.district)Object.defineProperty(s,'clip',{{value:districts.get(s.district)}});
  return {{meta,height,water,display,scenery,surface,objects,sites,terrain:{{cols,rows,cells}}}};
 }}
}})();
"""
    OUT.mkdir(exist_ok=True)
    op_board = data['display']['board']
    data['display']['board'] = FULL_DISPLAY_RING
    placement = json.loads(subprocess.run(
        ['node', str(HERE / 'place-vegetation.cjs')], input=header + fields() + body,
        cwd=HERE.parents[2], text=True, stdout=subprocess.PIPE, check=True).stdout)
    data['display']['board'] = op_board
    data['scenery']['vegetation'] = placement.pop('vegetation')
    for layer in ('shrubs', 'reeds'):
        data['objects'][layer].pop('points')
    (OUT / 'vegetation-check.json').write_text(json.dumps(placement, ensure_ascii=False, indent=2) + '\n',
                                              encoding='utf-8')
    (HERE.parents[2] / 'data' / 'terrain' / 'baghdad.js').write_text(header + fields() + body, encoding='utf-8')
    data['terrain'] = dict(cols=COLS, rows=ROWS, cells=cells.ravel().tolist())
    (OUT / 'design.json').write_text(js(data), encoding='utf-8')


def main():
    datasets = {part: read_osm(part) for part in ('channels', 'water', 'cover')}
    water_areas, covers = (
        [(element['tags'], poly) for element in datasets[part]['elements']
         for poly in areas(element) if poly.intersects(WATER_EXTENT)] for part in ('water', 'cover'))
    water, canals, standing = build_water(datasets['channels']['elements'], water_areas)
    if any(not any(entry['id'] == key for entry in water['rivers']) for key in ('tigris', 'euphrates')):
        raise ValueError('Expected both Tigris and Euphrates river centerlines')
    airports = build_airfields()
    new_airfields = union_all([Polygon(f['boundary']) for f in airports['airfields']
                               if f['id'] != 'baghdad'])
    if any(new_airfields.intersects(river_bank(r, 0)) for r in water['rivers']):
        raise ValueError('A new airfield intersects a river corridor')

    # Leave enough clearance for the terrain file's 1 m coordinate rounding.
    cutout = new_airfields.buffer(.002)

    def outside_airfields(ring):
        poly = Polygon(ring)
        if not poly.intersects(cutout):
            return [ring]
        return list(rings_for(poly.difference(cutout), 0, 0))

    water['ponds'] = [part for ring in water['ponds'] for part in outside_airfields(ring)]
    standing = standing.difference(cutout)
    height, heights = elevation()
    surface, woods, cells = build_cover(covers, water_areas, standing, canals, heights)
    woods = [part for ring in woods for part in outside_airfields(ring)]
    surface = [dict(entry, polygon=part, id=entry['id'] if i == 0 else f"{entry['id']}-part-{i+1}")
               for entry in surface
               for i, part in enumerate(outside_airfields(entry['polygon']) if entry['type'] == 'canal'
                                        else [entry['polygon']])]
    epochs = sorted({f'{payload.get("source", "Overpass")} {payload["osm3s"]["timestamp_osm_base"]}'
                     for payload in datasets.values()})
    lon, lat = lonlat(SIZE / 2, SIZE / 2)
    roads, bridges, fords, shifted, shape = build_roads(water, canals)
    data = {
        'meta': dict(id='baghdad', name='バグダッド西部と周辺', location='ティグリス・ユーフラテスの沖積平野',
                     latitude=round(lat, 6), longitude=round(lon, 6),
                     origin=dict(lat=LAT0, lon=LON0, kmPerDegLon=KX, kmPerDegLat=KY,
                                 x='(lon - 43.85) * 93.03', y='(lat - 32.98) * 110.57'),
                     widthKm=SIZE, heightKm=SIZE, cellKm=CELL_KM, terrainTypes=['沖積平野（氾濫原）'],
                     elevationExaggeration=3, seed=29201, seaLevelM=0,
                     townPattern='中東の大都市圏。両岸の区画に曲がった旧市街を残し、郊外には分散型と道沿いの町がある。',
                     sources=['© OpenStreetMap contributors (ODbL): ' + ', '.join(epochs),
                              'AWS Terrain Tiles Terrarium z12', 'Esri World Imagery z12']),
        'height': dict(grid=height, baseM=35, noiseM=0, points=[]),
        'water': water,
        'display': dict(board=DISPLAY_RING, units=[], **airports),
        # Keep the existing shoreline spline off the texture. The inland water mask is empty.
        'scenery': dict(marginKm=SCENERY_MARGIN_KM, meshStepKm=2, surfaceBlendKm=.6, fieldPlots='random',
                        coast=[[0, -SCENERY_MARGIN_KM - 2], [SIZE, -SCENERY_MARGIN_KM - 2]],
                        settlements=[], roads=[], farRidges=[],
                        townRules=dict(roadCleanup=True, industrialBlocks=True, minRoad=.25, compactStreets=True,
                                       canalSetbackKm=.04)),
        'surface': surface,
        'objects': dict(
            forest=dict(type='森林', kind='palm', species=['ナツメヤシ等'], count=round(sum(Polygon(r).area for r in woods) * 90),
                        seed=29221, renderFactor=.55, roadClearanceKm=0,
                        avoidWater=True, terraceMaxYKm=SIZE,
                        islandShare=1, minSpacingKm=.06, bands=[], islands=[dict(polygon=r) for r in woods]),
            shrubs=dict(count=0, renderCount=0, seed=29231, zones=[]),
            reeds=dict(count=0, seed=29241, coverIds=[]),
            settlements=[], districts=[], roads=roads, bridges=bridges, fords=fords),
        'sites': SITES,
    }
    towns = build_towns(data['objects'], water, surface, read_osm('towns'), read_osm('roads'),
                        areas, rings_for, new_airfields)
    airport_roads(roads)
    if any(LineString(road['points']).intersects(new_airfields) for road in roads):
        raise ValueError('A map road intersects a new airfield')
    vegetation = read_osm('vegetation')
    build_vegetation(data, vegetation['elements'], BOARD, DRY_ZONE, areas, points, rings_for)
    data['meta']['sources'].append('© OpenStreetMap contributors (ODbL), vegetation: ' +
                                   vegetation['osm3s']['timestamp_osm_base'])
    urban = union_all([Polygon(district['polygon']) for district in data['objects']['districts']
                       if district['kind'] == 'urban'])
    # Draw the arterial surface at the same detail as the streets at the T junctions.
    detail_extent = urban.buffer(.20)
    data['scenery']['detailRoads'] = [rounded_coords(line.coords)
        for road in roads if not road.get('detail')
        for line in lines(LineString(road['points']).intersection(detail_extent))
        if line.length > .10]
    # Paint the banks above the urban ground and below the actual water.
    green_banks = union_all([Polygon(ring).buffer(.04) for ring in canals
                             if urban.intersects(Polygon(ring).buffer(.04))]).intersection(urban)
    canal_layers = sum(entry['type'] == 'canal' for entry in surface)
    surface[canal_layers:canal_layers] = [
        dict(id=f'canal-green-{i}', type='canalGreen', **{'as': '平地'}, color='#84916b', polygon=ring)
        for i, ring in enumerate(rings_for(green_banks, .001, .0001), 1)]
    report = road_report(roads, bridges, fords)
    report['bankFitKm'] = shifted
    report['shape'] = shape
    if report['components'] != 1 or report['deadEnds']:
        raise ValueError(f'Disconnected road network: {report}')
    for name in ('1号線', '10号線', '8号線'):
        if not report['mainRoadOutlets'].get(name):
            raise ValueError(f'{name} does not reach the board edge')
    emit(data, cells)
    (OUT / 'town-source.json').write_text(json.dumps(towns, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    (OUT / 'roads-check.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('Road network:', {key: value for key, value in report.items() if key != 'shape'})
    edge = SCENERY_HEIGHT_BLEND_KM
    board_grid = np.asarray(height['m']).reshape(height['rows'], height['cols'])[edge:-edge, edge:-edge]
    print(f'Elevation on board: {board_grid.min()}–{board_grid.max()} m; stddev {board_grid.std():.2f} m')
    print('Cells:', Counter(cells.ravel()), 'Ponds:', len(water['ponds']), 'Forests:', len(woods))
    print('Ground surfaces:', Counter(entry['type'] for entry in surface))
    print('Detail canal vertices:', sum(map(len, canals)))
    for river in water['rivers']:
        print(river['id'], river['name'], round(LineString(river['points']).length, 2),
              [min(river['widths']), max(river['widths'])])


if __name__ == '__main__':
    main()
