"""Smooth the selected Baghdad routes without moving their connections."""
from collections import Counter
from itertools import pairwise
import math

from shapely import STRtree, get_parts, union_all
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import substring
from shapely.prepared import prep

from geo import SIZE

BRIDGE_CLEARANCE_KM = .6
APPROACH_KM = .72
SHUHADA_ROAD = 'シュハダー橋連絡路（2）'
# The old west approach to Jadriya crossed the narrow mouth of an oxbow.
# Use the opening between standing-water polygons to the north instead.
JADRIYA_ROAD = 'ジャードリヤ橋連絡路'
JADRIYA_WEST_GUIDE = [(46.945, 34.520), (47.115, 34.690), (48.390, 34.700),
                      (48.415, 34.660), (48.415, 34.450)]


def river_bank(river, clearance):
    """Buffer the centreline by the interpolated half-width and a road setback."""
    points = river['points']
    radii = [width / 2 + clearance for width in river['widths']]
    pieces = [Point(p).buffer(radius) for p, radius in zip(points, radii)]
    for (a, b), (ra, rb) in zip(pairwise(points), pairwise(radii)):
        length = math.dist(a, b)
        nx, ny = (a[1] - b[1]) / length, (b[0] - a[0]) / length
        pieces.append(Polygon([(a[0] + nx*ra, a[1] + ny*ra), (b[0] + nx*rb, b[1] + ny*rb),
                               (b[0] - nx*rb, b[1] - ny*rb), (a[0] - nx*ra, a[1] - ny*ra)]))
    return union_all(pieces)


class RiverLine:
    def __init__(self, river):
        self.segments = [LineString(pair) for pair in pairwise(river['points'])]
        self.index = STRtree(self.segments)
        self.widths = river['widths']

    def at(self, point):
        # Match the renderer's nearest segment and its first-segment tie break.
        i = min(self.index.query_nearest(point))
        segment = self.segments[i]
        t = segment.project(point, normalized=True)
        width = self.widths[i] * (1 - t) + self.widths[i+1] * t
        a, b = segment.coords
        nx, ny = (a[1] - b[1]) / segment.length, (b[0] - a[0]) / segment.length
        return point.distance(segment), width, (nx, ny)


def fixed_nodes(roads):
    counts = Counter(tuple(p) for road in roads for p in road['points'])
    return {p for p, count in counts.items() if count > 1 or 0 in p or SIZE in p}


def round_xy(point):
    return tuple(round(v, 3) for v in point)


def turn(a, b, c):
    ux, uy = b[0] - a[0], b[1] - a[1]
    vx, vy = c[0] - b[0], c[1] - b[1]
    return math.degrees(math.atan2(abs(ux*vy - uy*vx), ux*vx + uy*vy))


def towards(a, b, fraction):
    return tuple(x + (y - x)*fraction for x, y in zip(a, b))


def simplify(points, tolerance, blocked):
    if len(points) < 3:
        return points
    line = LineString([points[0], points[-1]])
    deviation, split = max((line.distance(Point(p)), i) for i, p in enumerate(points[1:-1], 1))
    if deviation <= tolerance and not blocked.intersects(line):
        return [points[0], points[-1]]
    return simplify(points[:split+1], tolerance, blocked)[:-1] + simplify(points[split:], tolerance, blocked)


def round_corners(points, locked, centers, main, blocked):
    result = [points[0]]
    for a, b, c in zip(points, points[1:], points[2:]):
        angle = turn(a, b, c)
        setback = min(.28 if main else .17, .30 * min(math.dist(a, b), math.dist(b, c)))
        for neighbor in (a, c):
            if neighbor in centers:
                setback = min(setback, math.dist(neighbor, b) - BRIDGE_CLEARANCE_KM - .001)
        if b in locked or angle < 29 or setback < .017:
            result.append(b)
            continue
        entry = towards(b, a, setback / math.dist(a, b))
        exit = towards(b, c, setback / math.dist(b, c))
        # Use the fewest curve points that fit, especially on short local legs.
        rounded = [b]
        for steps in range(1, 5):
            curve = distinct_points(
                towards(towards(entry, b, i/steps), towards(b, exit, i/steps), i/steps)
                for i in range(steps + 1))
            if len(curve) < 2 or min(math.dist(u, v) for u, v in pairwise(curve)) < .035:
                break
            legs = [a, *curve, c]
            worst = max(turn(*triple) for triple in zip(legs, legs[1:], legs[2:]))
            if blocked.intersects(LineString(curve)):
                continue
            if worst < 29:
                rounded = curve
                break
            # A tight turn right after the straight bridge leg may only fit a chamfer.
            if steps == 1 and (a in centers or c in centers) and worst < angle - 15:
                rounded = curve
        result.extend(rounded)
    return [*result, points[-1]]


def approach_join(line, at, sign, limit, center, end, blocked):
    distance = abs(limit - at)
    if math.dist(center, end) < APPROACH_KM - .001:
        return limit
    choices = []
    for offset in sorted({min(distance, .8 + i*.15) for i in range(23)}):
        position = at + sign*offset
        p = line.interpolate(position).coords[0]
        if blocked.intersects(LineString([end, p])):
            continue
        onward = line.interpolate(position + sign*min(.15, distance-offset)).coords[0]
        angle = turn(center, end, p) + turn(end, p, onward)
        choices.append((angle + 60*offset, position))
    if not choices:
        raise ValueError(f'No dry bridge approach from {center} to {end}')
    return min(choices)[1]


def align_bridges(points, bridges, rivers, blocked):
    """Replace each crossing and its approach with the renderer's bridge axis."""
    line = LineString(points)
    result = []
    start = 0
    if len(bridges) > 1:
        raise ValueError(f'Multiple bridges between road junctions: {bridges}')
    for bridge in bridges:
        at = line.project(Point(bridge['x'], bridge['y']))
        center = bridge['x'], bridge['y']
        _, _, normal = rivers[bridge['river']].at(Point(center))
        before = line.interpolate(max(start, at - 1.15)).coords[0]
        after = line.interpolate(min(line.length, at + 1.15)).coords[0]
        if sum((y - x)*n for x, y, n in zip(before, after, normal)) < 0:
            normal = tuple(-n for n in normal)
        legs = []
        for sign, distance, anchor in [(-1, at, points[0]), (1, line.length - at, points[-1])]:
            # A junction on the 1号線 approach sits less than .5 km from the bridge.
            if distance <= APPROACH_KM:
                legs.append(anchor)
            else:
                legs.append(tuple(x + sign*APPROACH_KM*n for x, n in zip(center, normal)))
        if bridge['road'] == JADRIYA_ROAD:
            result.extend([points[0], *JADRIYA_WEST_GUIDE])
        else:
            cut_in = approach_join(line, at, -1, start, center, legs[0], blocked)
            if cut_in > start:
                result.extend(substring(line, start, cut_in).coords)
        cut_out = approach_join(line, at, 1, line.length, center, legs[1], blocked)
        result.extend([legs[0], center, legs[1]])
        start = cut_out
    if start < line.length:
        result.extend(substring(line, start, line.length).coords)
    return distinct_points(result)


def distinct_points(points):
    result = []
    for xy in points:
        p = round_xy(xy)
        if not result or result[-1] != p:
            result.append(p)
    return result


def bank_arc(ring, entry, exit):
    a, b = ring.project(entry), ring.project(exit)
    lo, hi = sorted((a, b))
    if hi - lo <= ring.length / 2:
        path = list(substring(ring, lo, hi).coords)
        return path if a <= b else path[::-1]
    path = [*substring(ring, hi, ring.length).coords, *list(substring(ring, 0, lo).coords)[1:]]
    return path if a > b else path[::-1]


def fit_clearance(points, blocked, banks):
    line = LineString(points)
    if not blocked.intersects(line):
        return points
    intervals = []
    for index in banks.query(line, predicate='intersects'):
        bank = banks.geometries[index]
        for span in get_parts(line.intersection(bank)):
            if span.geom_type != 'LineString' or not blocked.intersects(span):
                continue
            a, b = sorted(line.project(Point(p)) for p in (span.coords[0], span.coords[-1]))
            if a < .001 or line.length - b < .001:
                raise ValueError(f'Fixed point inside a water setback: {points[0]} → {points[-1]}')
            intervals.append((a, b, bank))
    result = []
    start = 0
    for a, b, bank in sorted(intervals, key=lambda interval: interval[0]):
        result.extend(substring(line, start, a).coords)
        result.extend(bank_arc(LineString(bank.exterior.coords), line.interpolate(a), line.interpolate(b)))
        start = b
    result.extend(substring(line, start, line.length).coords)
    fitted = distinct_points(result)
    if blocked.intersects(LineString(fitted)):
        raise ValueError(f'Unable to clear the bank: {points[0]} → {points[-1]}')
    return fitted


def shape_roads(roads, water, bridges, canals=()):
    rivers = {r['id']: RiverLine(r) for r in water['rivers']}
    exclusion = [Polygon(ring).buffer(.002) for ring in water['ponds']]
    for river in water['rivers']:
        openings = [Point(b['x'], b['y']).buffer(BRIDGE_CLEARANCE_KM)
                    for b in bridges if b['river'] == river['id']]
        exclusion.append(river_bank(river, .152).difference(union_all(openings)))
    blocked_area = union_all(exclusion)
    junctions = fixed_nodes(roads)
    shaped = []
    for road in roads:
        road_bridges = [b for b in bridges if b['road'] == road['id']]
        centers = {(b['x'], b['y']) for b in road_bridges}
        main = road['type'] == 'main'
        tolerance = .12 if main else .095
        # Two parallel city approaches nearly touch. Preserve their separation.
        if road['id'] in ('共和国橋連絡路', SHUHADA_ROAD):
            tolerance = .04
        points = list(map(tuple, road['points']))
        line = LineString(points)
        # Ignore brief crossings of minor irrigation ditches. Move sections
        # that run along a ditch away from its actual mapped water polygon.
        parallel = [canal.buffer(.155) for canal in canals if line.intersection(canal).length >= .12]
        hazards = union_all([blocked_area, *parallel]) if parallel else blocked_area
        blocked = prep(hazards)
        room = .002 if road['id'] == JADRIYA_ROAD else .025
        banks = STRtree(get_parts(hazards.buffer(room)))
        indices = [0, *(i for i, p in enumerate(points[1:-1], 1) if p in junctions), len(points)-1]
        result = []
        for i, j in pairwise(indices):
            run = points[i:j+1]
            line = LineString(run)
            crossings = [b for b in road_bridges if line.distance(Point(b['x'], b['y'])) < .002]
            run = align_bridges(run, crossings, rivers, blocked)
            # Keep the three approach points through simplification. Rounding
            # may trim the outer ends while retaining .6 km on either bank.
            keep = {0, len(run)-1}
            keep.update(k for i, p in enumerate(run) if p in centers for k in (i-1, i, i+1))
            reduced = []
            for a, b in pairwise(sorted(keep)):
                fitted = fit_clearance(run[a:b+1], blocked, banks)
                # Suppress short block-by-block detours on the Rusafa
                # through routes. Keep the fixed junctions and bridge legs.
                urban_link = road['id'] in ('東岸幹線', 'サラフィーヤ橋連絡路', SHUHADA_ROAD)
                city = urban_link and all(48.8 < x < 60 and 36 < y < 46.3 for x, y in fitted)
                reduced.extend(simplify(fitted, .85 if city else tolerance, blocked)[:-1])
            reduced.append(run[-1])
            smoothed = round_corners(reduced, junctions | centers, centers, main, blocked)
            if road['id'] == SHUHADA_ROAD and crossings:
                # Turn steadily through Karkh into the existing straight bridge leg.
                west_start = smoothed.index((48.440, 40.109))
                bridge = crossings[0]
                west_foot = smoothed.index((bridge['x'], bridge['y'])) - 1
                smoothed[west_start+1:west_foot] = [(48.960, 39.300), (49.320, 39.100)]
            result.extend(smoothed[:-1])
        result.append(points[-1])
        if blocked.intersects(LineString(result)):
            raise ValueError(f'Smoothed road crosses a water setback: {road["id"]}')
        shaped.append(dict(road, points=result))
    return shaped


def shape_report(roads, water, bridges):
    rivers = {r['id']: RiverLine(r) for r in water['rivers']}
    bridge_points = {
        river: [(b['x'], b['y']) for b in bridges if b['river'] == river]
        for river in rivers
    }
    report = {}
    for road in roads:
        points = road['points']
        nearby = [0, 0]
        for xy in points:
            p = Point(xy)
            clearance = math.inf
            for river, line in rivers.items():
                if any(math.dist(xy, b) <= BRIDGE_CLEARANCE_KM for b in bridge_points[river]):
                    continue
                distance, width, _ = line.at(p)
                clearance = min(clearance, distance - width/2)
            nearby[0] += clearance < .10
            nearby[1] += clearance < .15
        report[road['id']] = dict(type=road['type'], points=len(points),
                                 turns30=sum(turn(*p) >= 30 for p in zip(points, points[1:], points[2:])),
                                 within100m=nearby[0], within150m=nearby[1])
    return report
