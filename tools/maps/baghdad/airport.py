"""Baghdad International Airport in 2099, in board kilometres."""
import json
import math

from shapely import get_parts
from shapely.geometry import LineString, Polygon

from geo import DATA

# Local axes run down runway 15L and toward its east side.
ORIGIN = (35.35, 31.8)
ANGLE = -math.pi / 3
C, S = math.cos(ANGLE), math.sin(ANGLE)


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
    tip = board(.34, -.018)
    west = cubic(board(.99,.20), board(.60,.20), board(.55,-.018), tip)
    road['points'] = road['points'][:join+1] + rounded([*east, *south_turn, board(.99,.20), *west])

    # Start at the south tip, go north along the terminal and return on the east side.
    radius, straight, across = .082, .258, -.018
    loop = (arc(straight, across, radius, math.pi/2, math.pi, 8)
            + arc(-straight, across, radius, math.pi, 2*math.pi, 16)
            + arc(straight, across, radius, 0, math.pi/2, 8))
    roads.append(dict(id='ターミナル送迎ループ', type='local', oneway=True, widthKm=.022,
                      points=rounded(loop)))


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


def build_airport(roads):
    features = json.loads((DATA / 'osm-aeroway.json').read_text(encoding='utf-8'))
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
    airport_roads(roads)
    if len(buildings) > 120:
        raise ValueError('Airport building limit exceeded')
    return dict(aeroway=aeroway, airfield=dict(boundary=outline(boundary), buildings=buildings))
