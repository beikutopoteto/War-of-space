"""Baghdad's airfields in 2099, in board kilometres."""
import json
import math

from shapely import get_parts, union_all
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import substring

from geo import DATA, SIZE

# Local axes run down runway 15L and toward its east side.
ORIGIN = (35.35, 31.8)
ANGLE = -math.pi / 3
C, S = math.cos(ANGLE), math.sin(ANGLE)
AIRPORT_ROAD_WIDTH = .15
AIRPORT_ROAD_EDGE = .012


def board(u, v):
    x, y = ORIGIN
    return x + C*u - S*v, y + S*u + C*v


def rounded(points):
    return [[round(x, 5), round(y, 5)] for x, y in points]


def rectangle(u, v, length, width):
    return Polygon([board(u+a*length/2, v+b*width/2) for a, b in
                    ((-1,-1), (1,-1), (1,1), (-1,1))])


def outline(poly):
    return rounded(list(poly.exterior.coords)[:-1])


def arc(u, v, radius, start, end, steps):
    return [board(u + radius*math.sin(t), v + radius*math.cos(t))
            for t in (start + (end-start)*i/steps for i in range(steps+1))]


def cubic(a, b, c, d, steps=12):
    return [tuple((1-t)**3*p + 3*(1-t)**2*t*q + 3*(1-t)*t*t*r + t**3*s
                  for p, q, r, s in zip(a,b,c,d))
            for t in (i/steps for i in range(1, steps+1))]


def airport_roads(roads):
    road = next(r for r in roads if r['id'] == '空港道路')
    join = list(map(tuple, road['points'])).index((37.51,31.114))
    # Tangents are parallel to the runway with a 670 m circular turn between them.
    south_turn = arc(3.28, .87, .67, 0, math.pi, 40)
    east = cubic(road['points'][join], (37.55,31.046), board(2.07,1.54), board(2.22,1.54))
    radius, straight, across = .082, .258, .025
    tip = board(straight + radius, across)
    west = cubic(board(.99,.20), board(.60,.20), board(.55,across), tip)
    road['points'] = road['points'][:join+1] + rounded([*east, *south_turn, board(.99,.20), *west])
    road.update(detail=True, widthKm=AIRPORT_ROAD_WIDTH, edgeKm=AIRPORT_ROAD_EDGE,
                detailContinuation='ターミナル送迎ループ', taperKm=.32)

    # Start at the south tip, go north along the terminal and return on the east side.
    loop = (arc(straight, across, radius, math.pi/2, math.pi, 16)
            + arc(-straight, across, radius, math.pi, 2*math.pi, 32)
            + arc(straight, across, radius, 0, math.pi/2, 16))
    roads.append(dict(id='ターミナル送迎ループ', type='local', oneway=True, detail=True,
                      widthKm=.065, edgeKm=AIRPORT_ROAD_EDGE, points=rounded(loop)))

    # The west leg passes 64 m from the junction. Bring only its visible
    # centreline through the junction, keeping the map/route graph intact.
    junction = road['points'][0]
    for name in ('西部市街〜空港接続路', '西部市街〜空港接続路（2）'):
        leg = next(r for r in roads if r['id'] == name)
        line = LineString(leg['points'])
        distance = line.project(Point(junction))
        leg.update(detail=True, detailJoin=junction, joinWidthKm=AIRPORT_ROAD_WIDTH,
                   joinEdgeKm=AIRPORT_ROAD_EDGE)
        if distance:
            before = substring(line, 0, distance).coords
            after = substring(line, distance, line.length).coords
            leg['detailPoints'] = [*list(before)[:-1], junction, *list(after)[1:]]


def building(kind, u, v, length, width, height, color, shape='box'):
    return dict(kind=kind, shape=shape, at=rounded([board(u,v)])[0],
                size=[length, height, width], yaw=round(ANGLE, 5), color=color)


def osm_hangar(feature):
    # Fit an oriented box to the surveyed outline while keeping its centre.
    box = Polygon(feature['pts']).minimum_rotated_rectangle
    a, b, c, *_ = box.exterior.coords
    center = box.centroid
    return dict(kind='hangar', shape='box', at=rounded([(center.x, center.y)])[0],
                size=[round(math.dist(a,b),5), .015, round(math.dist(b,c),5)],
                yaw=round(math.atan2(b[1]-a[1], b[0]-a[0]),5), color='#8e8b80')


def build_international(features):
    boundary = Polygon(next(f['pts'] for f in features
                            if f['kind'] == 'aerodrome' and f['name'] == 'Baghdad International Airport'))
    military = Polygon(next(f['pts'] for f in features
                            if f['kind'] == 'military' and f['name'] == 'Mohammed Alaa Airbase'))
    airport = boundary.union(military).buffer(.015)
    # The 2099 passenger building replaces the old gates and their lead-ins.
    terminal = rectangle(0, -.19, .69, .15)
    aeroway = []
    for ref in ('15L/33R', '15R/33L'):
        feature = next(f for f in features if f['kind'] == 'runway' and f['name'] == ref)
        pts = feature['pts'][:]
        if ref == '15L/33R':
            a, b = pts[0], pts[-1]
            length = math.dist(a, b)
            pts.append(rounded([(b[0]+.4*(b[0]-a[0])/length, b[1]+.4*(b[1]-a[1])/length)])[0])
        aeroway.append(dict(kind='runway', ref=ref, width=float(feature['width']), pts=pts))
    for feature in features:
        kind, pts, ref = feature['kind'], feature['pts'], feature['name']
        if kind not in ('apron', 'taxiway', 'stopway') or len(pts) < 2:
            continue
        geometry = Polygon(pts) if kind == 'apron' else LineString(pts)
        if not airport.covers(geometry.centroid):
            continue
        if kind == 'stopway' and ref == '15L/33R' and pts[-1][1] < 31:
            continue  # The southern extension replaces this stopway.
        if kind == 'apron':
            if ref == 'DELTA RAMP':
                pts = outline(geometry.union(rectangle(0, -.43, .67, .30)))
            elif ref == 'Ramp K':
                pts = outline(geometry.union(rectangle(1.20, .64, .34, .20)))
            aeroway.append(dict(kind=kind, pts=pts))
        else:
            width = float(feature['width']) if feature['width'] else 25
            if kind == 'taxiway' and geometry.intersects(terminal.buffer(width/2000)):
                parts = get_parts(geometry.difference(terminal.buffer(width/2000)))
                for part in parts:
                    if part.length > .02:
                        aeroway.append(dict(kind=kind, width=width, pts=rounded(part.coords)))
            else:
                aeroway.append(dict(kind=kind, width=width, pts=pts))

    aeroway.append(dict(kind='apron', pts=outline(rectangle(1.16, -1.56, 1.35, .24))))
    buildings = [
        building('terminal', 0, -.19, .69, .15, .032, '#ded2b5'),
        building('cargo', 1.20, .47, .31, .095, .022, '#b9ad92'),
        building('cargo', 1.42, .47, .10, .090, .018, '#aaa28d'),
        building('cargo', .96, .47, .12, .085, .018, '#b9ad92'),
        building('tower', -.41, -.13, .040, .040, .072, '#b7b1a2', 'tower'),
    ]
    buildings += [osm_hangar(f) for f in features if f['kind'] == 'hangar'
                  and military.covers(Polygon(f['pts']).centroid)]
    buildings += [building('shelter', .59+i*.126, -1.67, .055, .067, .019,
                           '#928b78', 'shelter') for i in range(10)]
    return dict(id='baghdad', name='Baghdad International Airport', boundary=outline(boundary),
                pixelsPerKm=256, buildings=buildings), aeroway


def local_buildings(ident):
    def place(kind, x, y, yaw=0):
        shape, size, color = {
            'hangar': ('box', [.10, .015, .060], '#8e8b80'),
            'tower': ('tower', [.022, .038, .022], '#b7b1a2'),
            'shelter': ('shelter', [.055, .019, .067], '#928b78'),
            'service': ('box', [.038, .009, .025], '#b9ad92'),
        }[kind]
        return dict(kind=kind, shape=shape, at=[x,y], size=size, yaw=yaw, color=color)

    if ident == 'rasheed':
        return [place('shelter', round(58.39+i*.095, 3), 33.13) for i in range(6)] + [
            place('tower', 58.80, 33.10)]
    if ident == 'taji':
        return [place('shelter', 38.22, round(59.40+i*.11, 3), math.pi/2) for i in range(6)] + [
            place('hangar', 38.22, 60.09, math.pi/2), place('tower', 38.08, 60.10)]
    if ident == 'qasr-tall-mihl':
        return [place('service', 36.69, 36.16), place('service', 36.75, 36.16)]
    return [place('service', 69.00, 67.57), place('service', 69.00, 67.63),
            place('service', 69.06, 67.65)]


def build_local_airfields(features):
    board_extent = box(0, 0, SIZE, SIZE)
    for ident, name in (
        ('rasheed', 'Rasheed Air Base'),
        ('taji', 'Camp Taji'),
        ('qasr-tall-mihl', 'Qasr Tall Mihl Airport'),
        ('khan-bani-sad', 'Khan Bani Sad Airport'),
    ):
        boundary = Polygon(next(f['pts'] for f in features
                                if f['kind'] == 'aerodrome' and f['name'] == name))
        paving, hangars = [], []
        for feature in features:
            kind, pts = feature['kind'], feature['pts']
            if kind not in ('runway', 'taxiway', 'apron', 'stopway', 'hangar') or len(pts) < 2:
                continue
            geometry = Polygon(pts) if kind in ('apron', 'hangar') else LineString(pts)
            if not boundary.covers(geometry.centroid):
                continue
            if kind == 'hangar':
                if ident in ('rasheed', 'taji'):
                    hangars.append(osm_hangar(feature))
                continue
            if kind == 'runway' and not board_extent.covers(geometry):
                continue
            item = dict(kind=kind, pts=pts)
            if kind != 'apron':
                item['width'] = float(feature['width'] or (45 if kind == 'runway' else 25))
            if kind == 'runway':
                item['ref'] = feature['name']
            paving.append(item)
        if not any(p['kind'] == 'runway' for p in paving):
            raise ValueError(f'Missing on-board runway: {name}')
        buildings = [*hangars, *local_buildings(ident)]
        paved_area = union_all([Polygon(p['pts']) if p['kind'] == 'apron' else
                                LineString(p['pts']).buffer((p['width'] + (30 if p['kind'] == 'runway' else 0))/2000)
                                for p in paving])
        for entry in buildings[len(hangars):]:
            x, y = entry['at']
            length, _, width = entry['size']
            footprint = Point(x,y).buffer(math.hypot(length,width)/2)
            if not boundary.covers(footprint) or paved_area.intersects(footprint):
                raise ValueError(f'{name}: building overlaps pavement or leaves the airfield: {entry}')
        yield dict(id=ident, name=name, boundary=outline(boundary), pixelsPerKm=128,
                   buildings=buildings), paving


def build_airfields():
    features = json.loads((DATA / 'osm-aeroway.json').read_text(encoding='utf-8'))
    airfields, aeroway = [], []
    for field, paving in (build_international(features), *build_local_airfields(features)):
        airfields.append(field)
        aeroway.extend(dict(airfield=field['id'], **entry) for entry in paving)
    if sum(len(field['buildings']) for field in airfields) > 160:
        raise ValueError('Airfield building limit exceeded')
    return dict(airfields=airfields, aeroway=aeroway)
