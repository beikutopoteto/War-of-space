"""Baghdad's town districts and the 2099 western arc of the OSM R4 proposal."""
import math
from itertools import pairwise

from shapely import concave_hull, union_all
from shapely.geometry import LineString, MultiPoint, Point, Polygon, box
from shapely.ops import nearest_points, split, substring

from geo import SIZE, project
from osm import OLD_CITY_WINDOWS
from road_shape import river_bank, round_corners, round_xy, turn

RING_ID = '西部環状道路（R4）'
R4 = 1127937600
# The place nodes keep the street-based outlines on the historical cores.
OLD_CITY_PLACES = {
    'rusafa': ((2486263829, 4365877190, 4404009561, 4416220766), (12044401998,)),
    'karkh': ((10935530851, 9271083282, 5741930822), (12044401993,)),
}
# Imagery traces, tightened or extended against OSM land use and building locations.
# The river buffer divides the two banks within these traces.
TRACES = {
    'karkh': [(37.5,36.4),(38.1,38.4),(37.8,40.6),(38.5,42.2),(39.7,43.6),(41,44.8),
              (42.1,45.2),(43.7,45.7),(45.2,44.6),(46.8,43.3),(48.3,42.3),(50.7,40.3),
              (52.9,37.9),(53.1,35.4),(51.6,34.2),(48.9,33.9),(47.3,33.1),(46,32.2),
              (43.3,33.1),(41.5,33.5),(39.8,34.1),(39.8,35.1)],
    'rusafa': [(46.5,49.6),(49.8,49.7),(51.1,49.4),(54.6,49.6),(57.4,47.9),(59.4,46.1),
               (61.1,45.5),(63.8,44.1),(64.6,42.6),(63.9,40.3),(63.2,38.7),(64.1,36.5),
               (63.7,34.7),(62.4,33.5),(63.2,31.7),(62.8,29.9),(60.7,29.3),(58.7,28.2),
               (56.6,29.1),(56.7,32.8),(55.6,33.4),(53.5,34.2),(51.1,33.9),(48.4,32.2),
               (47.2,33.2),(47.5,36.3),(46.6,40.3),(45.9,43.7),(44.9,46.9)],
    'dora': [(40.8,33.6),(43.1,33.1),(46,32.2),(47.3,33.1),(49.1,32.9),(51.1,34.1),
             (54.4,33.8),(56.3,33.1),(56.5,31.0),(55.7,29.0),(54.4,28.4),(52.3,27.8),
             (50.5,26.5),(47.9,26.5),(46.8,26.0),(45.1,26.5),(43.9,27.0),(42.3,28.5),
             (41.7,29.4),(40.7,31.5)],
    'abu-ghraib': [(26.4,35.2),(27.3,36.7),(28.3,37.2),(29.4,37.7),(30.1,37.3),(31.4,36.6),
                   (32.8,36.3),(33.6,36.1),(33.9,35.2),(33.3,34.6),(31.9,34.7),(30,35.2),(28.1,34.9)],
    'mahmudiyah': [(45.7,6.1),(46.6,5.4),(47.9,5.8),(48.7,6.1),(48.9,7.4),(49.0,8.8),
                   (48.6,9.9),(47.5,10.1),(46.8,9.7),(46.5,9.0),(45.7,8.6)],
    'yusufiyah': [(34.8,9),(35.6,8.7),(36.6,9.15),(36.5,10.05),(37,10.6),(37.95,10.65),
                  (38.1,11.55),(37.45,11.85),(36.8,11.4),(36.4,10.6),(35.0,10.3)],
}
# Separate growth windows keep the 1–3 km extensions beside existing streets and away
# from the river floodplain and airport. Width is measured from the present trace.
GROWTH = {
    'karkh': (1.6, Polygon([(36,38),(37,36.8),(39.3,37),(41.3,43),(41.5,47),(38.3,46),(36,43)])),
    'rusafa': (2.0, Polygon([(49,49),(50.5,52.2),(53.3,53),(57.2,51.5),(61.1,46.7),(60,43),(55,47)])),
    'dora': (1.3, box(42.5,25.2,52.7,28.5)),
    'abu-ghraib': (1.3, box(25.4,35.5,28.7,38)),
    'mahmudiyah': (1.2, box(46.4,9.15,49.2,11.4)),
}
# One farm corner reaches the small civilian Taji frontage. Paint only the
# part of the existing farm inside this trace; the original field still exists.
TAJI_FRONTAGE = Polygon([(37.08,58.37),(37.42,58.38),(37.55,58.96),(37.11,59.15)])


def add_ring(roads, blocked, proposal):
    """Pin the western arc to existing routes. Insert only collinear junction vertices."""
    start = (41.576, 47.552)  # Route 1 / Muthanna Bridge junction.
    planned = [round_xy(project(p['lon'], p['lat'])) for p in proposal['geometry']]
    # Avoid the airport's eastern ponds by passing on their city side.
    guide = LineString([start, *planned[:14], (38.35,36.13), (39.6,35.53),
                        (40.6,34.38), (41.04,33.05), (41.16,31.3), (41.22,29.7),
                        (41.61,28.6), (42.42,27.12), *planned[19:23]])
    locks = {start}
    joins = {'1号線': start}
    for road_id in ('10号線', '空港道路', '8号線'):
        road = next(r for r in roads if r['id'] == road_id)
        line = LineString(road['points'])
        hit = guide.intersection(line)
        if hit.geom_type != 'Point' or hit.is_empty:
            raise ValueError(f'R4 must have one junction with {road_id}: {hit}')
        point = hit.coords[0]
        for i, (a, b) in enumerate(pairwise(road['points']), 1):
            if LineString((a,b)).distance(hit) < 1e-9:
                if point not in (tuple(a), tuple(b)):
                    road['points'].insert(i, list(point))
                break
        locks.add(point)
        joins[road_id] = point
    distances = sorted(guide.project(Point(point)) for point in locks)
    points = []
    anchors = [min(locks, key=lambda p: abs(guide.project(Point(p)) - distance))
               for distance in distances]
    for (lo, hi), a in zip(pairwise(distances), anchors):
        section = list(substring(guide, lo, hi).coords)
        points.extend([a, *section[1:-1]])
    points.append(anchors[-1])
    points = round_corners(points, locks, set(), True, blocked)
    points = [p if p in locks else round_xy(p) for p in points]
    line = LineString(points)
    if not line.is_simple or line.intersects(blocked):
        raise ValueError('R4 crosses water or itself')
    for road in roads:
        intersection = line.intersection(LineString(road['points']))
        expected = start if road['id'] in ('1号線', 'ムサンナー橋連絡路') else joins.get(road['id'])
        if expected is None and not intersection.is_empty:
            raise ValueError(f'Unplanned R4 crossing with {road["id"]}: {intersection}')
        if expected and (intersection.geom_type != 'Point' or Point(expected).distance(intersection) > 1e-8):
            raise ValueError(f'R4 junction with {road["id"]} moved: {intersection}')
    roads.append(dict(id=RING_ID, type='main', points=[list(p) for p in points]))
    return dict(id=RING_ID, osmWay=R4, km=round(line.length, 2), joints=joins,
                maxTurn=round(max(turn(*triple) for triple in zip(points, points[1:], points[2:])), 1))


def largest(geometry):
    return geometry if geometry.geom_type == 'Polygon' else max(
        (p for p in geometry.geoms if p.geom_type == 'Polygon'), key=lambda p: p.area)


def open_holes(outline):
    # Keep an enclosed adjoining district outside this district's single ring.
    while outline.interiors:
        hole = Polygon(outline.interiors[0])
        inner, outer = nearest_points(hole.boundary, outline.exterior)
        cut = LineString([inner, outer]).buffer(.025)
        outline = largest(outline.difference(cut))
    return outline


def old_city_parts(ident, outline, residential, streets, density, places):
    """Find the connected built-up core in each old-city search window."""
    parts = []
    for bounds, ids in zip(OLD_CITY_WINDOWS.get(ident, ()), OLD_CITY_PLACES.get(ident, ())):
        window = box(*bounds).intersection(outline)
        local = [line.intersection(window) for line in streets if line.intersects(window)]
        local = [line for line in local if line.length > .015]
        use = residential.intersection(window)
        built = density.intersection(window)
        core = union_all([use, built, *(line.buffer(.07) for line in local)])
        if not local or core.is_empty:
            raise ValueError(f'Missing OSM street evidence for {ident}: {bounds}')
        anchors = MultiPoint([project(places[i]['lon'], places[i]['lat']) for i in ids]).convex_hull
        supported = core.intersection(anchors.buffer(.94))
        historic_core = anchors.buffer(.32)
        footprint = concave_hull(supported.union(historic_core), ratio=.38)
        footprint = open_holes(largest(footprint.buffer(.08).union(historic_core).intersection(window)))
        footprint = footprint.simplify(.055, preserve_topology=True)
        for anchor in (list(anchors.exterior.coords) if anchors.geom_type == 'Polygon' else anchors.coords):
            if footprint.distance(Point(anchor)) > .08:
                raise ValueError(f'Old-town anchor outside {ident}: {anchor}')
        # Use the prevalent street direction modulo 180 degrees as a starting
        # direction. Gameplay streets still join the simplified district boundary.
        axes = []
        for line in local:
            fragments = list(line.geoms) if hasattr(line, 'geoms') else [line]
            for fragment in fragments:
                if fragment.geom_type != 'LineString':
                    continue
                for (ax, ay), (bx, by) in pairwise(fragment.coords):
                    angle = math.atan2(by-ay, bx-ax)
                    axes.append((angle, math.hypot(bx-ax, by-ay)))
        angle = math.atan2(sum(math.sin(2*a)*w for a,w in axes),
                           sum(math.cos(2*a)*w for a,w in axes))/2
        polygon = [list(round_xy(p)) for p in list(footprint.exterior.coords)[:-1]]
        parts.append(dict(layout='organic', angle=round(angle, 3), polygon=polygon))
    return parts


def build_towns(objects, water, surface, osm, osm_roads, areas, rings_for):
    """Add the town layers while retaining the farm and water entries verbatim."""
    features = osm['elements']
    mapped = {e['id']: e for e in features if e['type'] == 'node'}
    airfield = union_all([p for e in features if e['id'] == 949531944
                          and e['type'] == 'relation' for p in areas(e)])
    refinery = union_all([p for e in features if e['id'] == 4235761
                          and e['type'] == 'relation' for p in areas(e)])
    yusufiyah_ways = {e['id']: LineString([project(p['lon'], p['lat']) for p in e['geometry']])
                      for e in osm_roads['elements'] if e['id'] in (351886705, 351886709)}
    upper, lower = (list(yusufiyah_ways[i].simplify(.035).coords) for i in (351886705, 351886709))
    # The two tertiary ways follow one local street through the settlement.
    if Point(upper[-1]).distance(Point(lower[0])) > .10:
        raise ValueError('Yusufiyah frontage ways no longer meet')
    frontage = LineString([*upper, *lower])
    trace = Polygon(TRACES['yusufiyah'])
    # Keep the road from the place node to the southwest edge, including the
    # stretch just outside the original imagery trace.
    exits = frontage.intersection(trace.boundary)
    crossings = [exits] if exits.geom_type == 'Point' else list(exits.geoms)
    yusufiyah_frontage = substring(frontage, 0, max(frontage.project(p) for p in crossings))
    landuse = [p for e in features if e['tags'].get('landuse') in ('residential','commercial','industrial')
               for p in areas(e)]
    residential = union_all([p for e in features if e['tags'].get('landuse') in ('residential','commercial')
                             for p in areas(e)])
    streets = [LineString(points) for points in osm['oldCityStreets']]
    density = union_all([box(x*.5, y*.5, (x+1)*.5, (y+1)*.5)
                         for x,y,n in osm['buildingCells500m'] if n >= 30])
    waterline = union_all([river_bank(r, .04) for r in water['rivers']])
    ponds = union_all([Polygon(p) for p in water['ponds']])
    ring = add_ring(objects['roads'], waterline.union(ponds.buffer(.025)),
                    next(e for e in features if e['id'] == R4 and e['type'] == 'way'))
    exclusion = waterline.buffer(.10).union(airfield.buffer(.12))
    tigris = next(r for r in water['rivers'] if r['id'] == 'tigris')
    bank = LineString(tigris['points'])
    # The two banks are selected by a point on each side of the river, independent
    # of the river geometry's direction in the source.
    banks = split(box(0,0,SIZE,SIZE), bank).geoms
    west = next(p for p in banks if p.covers(Point(42,37)))
    east = next(p for p in banks if p.covers(Point(55,44)))
    ring_rows = next(r['points'] for r in objects['roads'] if r['id'] == RING_ID)
    ring_line = LineString(ring_rows)
    ring_inside = Polygon([*ring_rows, (48.65,0), (80,0), (80,80), (41.576,80)]).buffer(-.15)
    ring['canalCrossings'] = [s['id'] for s in surface if s['type'] == 'canal'
                             and ring_line.intersects(Polygon(s['polygon']))]
    settlements, districts, paved, sources = [], [], [], {}
    used = Polygon()

    def paint_urban(ident, polygon):
        paved.append(dict(id=f'urban-{ident}', type='urban', **{'as':'平地'}, polygon=polygon))

    def district(ident, name, center, tier, count, angle, damage, *, landmarks=None,
                 polygon=None, industrial=False, facilities=(), layout='grid', focus=()):
        nonlocal used
        if polygon is None:
            traced = Polygon(TRACES[ident])
            if ident == 'yusufiyah':
                traced = traced.union(yusufiyah_frontage.buffer(.18))
            nearby = union_all([p for p in landuse if p.intersects(traced)])
            fringe = traced.buffer(.35)
            current = traced.union(nearby.union(density).intersection(fringe))
        else:
            current = polygon
        growth = GROWTH.get(ident)
        expanded = current.union(current.buffer(growth[0]).intersection(growth[1])) if growth else current
        if ident in ('karkh','dora','rusafa'):
            bank_side = east if ident == 'rusafa' else west
            current, expanded = (p.intersection(bank_side) for p in (current, expanded))
        if ident in ('karkh','dora'):
            expanded = expanded.intersection(ring_inside)
        excluded = used.buffer(.003).union(exclusion if ident != 'baghdad-airport' else waterline)
        simplified = expanded.simplify(.055, preserve_topology=True)
        outline = open_holes(largest(simplified.difference(excluded)))
        ring_coords = [list(round_xy(p)) for p in list(outline.exterior.coords)[:-1]]
        outline = Polygon(ring_coords)
        if not outline.is_valid or outline.intersection(used).area > 1e-6:
            raise ValueError(f'Invalid or overlapping town footprint: {ident}')
        used = used.union(outline)
        spec = dict(id=ident, name=name, x=center[0], y=center[1], type='市街地', culture='ME',
                    district=ident, layout=layout, tier=tier, count=count, angle=angle,
                    damage=damage, fires=6 if damage else 0)
        if ident in ('karkh', 'rusafa', 'dora', 'mahmudiyah', 'yusufiyah'):
            spec['streetCorridors'] = True
        if ident == 'mahmudiyah':
            spec['splitRoad'] = 'マフムーディーヤ市街連絡路'
        parts = old_city_parts(ident, outline, residential, streets, density, mapped)
        if parts:
            spec['parts'] = parts
        if ident == 'yusufiyah':
            front = yusufiyah_frontage.intersection(outline)
            lines = [front] if front.geom_type == 'LineString' else [
                p for p in front.geoms if p.geom_type == 'LineString']
            spec['frontages'] = [[list(round_xy(p)) for p in line.coords] for line in lines]
        if focus:
            spec['focus'] = focus
        if landmarks is not None:
            spec['detail'] = dict(landmarks=landmarks)
        if industrial:
            spec['industrial'] = True
        if facilities:
            spec['facilities'] = list(facilities)
        settlements.append(spec)
        districts.append(dict(id=ident, name=name, kind='industrial' if industrial else 'urban',
                              polygon=ring_coords))
        # Use the same ring as the placement mask. Water paints above the
        # urban ground; independently simplified rings exposed farm slivers.
        paint_urban(ident, ring_coords)
        sources[ident] = dict(area=round(outline.area, 2), current=list(rings_for(
            current.intersection(outline), .055, .1)),
            growthKm2=round(outline.difference(current).area, 2) if growth else 0)

    district('dora-refinery', 'ドーラ製油所', (54.35,32.4), 1, 26, .53, 0,
             landmarks=0, polygon=refinery, industrial=True)
    district('karkh', 'バグダッド西部市街（カルフ）', (45.5,40.0), 2, 1339, -.30, 1, landmarks=5, focus=((48.5,39.1,4.4),(45.7,43.8,3.0)))
    district('rusafa', 'バグダッド東部市街（ルサーファ）', (53.5,41.4), 3, 1580, -.74, 1, landmarks=6, focus=((52.5,39.8,4.8),(49.2,43.2,3.1),(57.8,42.8,4.4)))
    district('dora', 'ドーラ', (49.0,29.9), 1, 571, .04, 0, landmarks=4, focus=((48.8,31.1,3.2),(53.3,30.4,2.7)))
    district('abu-ghraib', 'アブ・グレイブ', (29.6,36.98), 1, 83, .16, 0, landmarks=3)
    district('mahmudiyah', 'マフムーディーヤ', (47.91,8.49), 1, 92, -.04, 0, landmarks=3, layout='organic')
    district('yusufiyah', 'ユースフィーヤ', (37.59,11.29), 1, 35, -.08, 0, landmarks=2, layout='roadside',
             focus=((37.59,11.29,.7),))
    district('tarmiyah', 'タルミーヤ', (49.25,75.91), 1, 40, .02, 0, landmarks=2, layout='roadside',
             polygon=union_all([p for e in features if e['id']==10744809 and e['type']=='relation' for p in areas(e)]))
    district('baghdad-airport', 'バグダッド国際空港', (35.82,31.18), 1, 23, -1.05, 0,
             landmarks=0, polygon=Polygon([(35.42,31.65),(35.77,32.12),(36.16,32.51),(36.69,32.14),
                                            (37.03,31.45),(36.7,30.7),(36.19,30.57),(35.81,31.08)]),
             industrial=True, facilities=('airfield',))

    def small_town(ident, name, node_id, center, layout, tier, count):
        place = mapped[node_id]
        settlements.append(dict(id=ident, name=name, x=center[0], y=center[1], type='市街地',
                                culture='ME', tier=tier, layout=layout, count=count, damage=0, fires=0))
        sources[ident] = dict(osmPlace=node_id, place=list(round_xy(project(place['lon'], place['lat']))))

    small_town('taji', 'タージ', 2480100629, (35.83,58.30), 'organic', 1, 65)
    small_town('mushahidah', 'アル・ムシャーヒダ', 2488483421, (35.85,72.51), 'roadside', 0, 19)
    fields = union_all([Polygon(s['polygon']) for s in surface if s['type'] == 'field'])
    for i, part in enumerate(rings_for(TAJI_FRONTAGE.intersection(fields).buffer(.008), .008, .003)):
        paint_urban(f'taji-{i+1}', part)
    objects.update(settlements=settlements, districts=districts)
    # The painter runs backwards. Urban fill covers old farm patterns, while
    # canal polygons and the rest of the original entries keep their draw order.
    index = next(i for i,s in enumerate(surface) if s['type'] == 'field')
    surface[index:index] = paved
    return dict(osmEpoch=osm['osm3s']['timestamp_osm_base'], ring=ring, footprints=sources)
