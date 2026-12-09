"""Select the board's road corridors from shared OSM nodes."""
from collections import Counter, defaultdict
from heapq import heappop, heappush
from itertools import pairwise
import json
import math

from shapely import STRtree, union_all
from shapely.geometry import LineString, MultiLineString, Point, Polygon, box
from shapely.ops import nearest_points

from geo import DATA, SIZE, project
from road_shape import fixed_nodes, river_bank, shape_report, shape_roads

BOARD = box(0, 0, SIZE, SIZE)
ROAD_SIMPLIFY_KM = .04
ROAD_COST = dict(motorway=1, trunk=1, primary=1.04, secondary=1.13, tertiary=1.28,
                 unclassified=1.6, residential=1.8, service=2.2)
# Two carriageways of OSM's bridge over the narrow drain mapped as standing water.
ABU_GHRAIB_DRAIN_SPANS = (442086597, 749991868)


def open_drain_crossing(water, ways):
    spans = [LineString([project(p['lon'], p['lat']) for p in w['geometry']])
             for w in ways if w['id'] in ABU_GHRAIB_DRAIN_SPANS]
    if len(spans) != len(ABU_GHRAIB_DRAIN_SPANS):
        raise ValueError('Missing the Abu Ghraib drain bridge')
    # One 0.4 km movement cell centered on the bridge. Standing water has no bridge exception.
    opening = MultiLineString(spans).buffer(.20)
    ponds = []
    opened = 0
    for ring in water['ponds']:
        pond = Polygon(ring)
        if not pond.intersects(opening):
            ponds.append(ring)
            continue
        opened += 1
        remaining = pond.difference(opening)
        for part in remaining.geoms if remaining.geom_type == 'MultiPolygon' else [remaining]:
            if not part.is_empty:
                if part.interiors:
                    raise ValueError('Unexpected hole in drain water polygon')
                ponds.append([[round(x, 3), round(y, 3)] for x, y in list(part.exterior.coords)[:-1]])
    if opened != 1:
        raise ValueError(f'Expected one drain polygon under the bridge, found {opened}')
    water['ponds'] = ponds


class RoadGraph:
    def __init__(self, ways, water):
        self.ways = {}
        self.points = {}
        self.links = defaultdict(dict)
        self.refs = defaultdict(set)
        self.selected = set()
        ponds = STRtree([Polygon(ring) for ring in water['ponds']])
        tigris = LineString(next(r['points'] for r in water['rivers'] if r['id'] == 'tigris'))
        for way in ways:
            tags = way['tags']
            kind = tags.get('highway', '').removesuffix('_link')
            if kind not in ROAD_COST or tags.get('access') in ('no', 'private'):
                continue
            nodes = []
            for node in way['geometry']:
                key = node['id']
                self.points[key] = project(node['lon'], node['lat'])
                nodes.append(key)
            self.ways[way['id']] = nodes
            for a, b in pairwise(nodes):
                if self.points[a] == self.points[b]:
                    # OSM can use distinct node IDs at the same position.
                    self.links[a][b] = self.links[b][a] = 0
                    continue
                segment = LineString([self.points[a], self.points[b]])
                if tigris.intersects(segment) or ponds.query(segment, predicate='intersects').size:
                    continue
                weight = segment.length * ROAD_COST[kind]
                self.links[a][b] = self.links[b][a] = weight
                if tags.get('ref'):
                    self.refs[tags['ref']].update((a, b))

    def nearest(self, x, y, ref=None, selected=False):
        candidates = self.selected if selected else self.refs[ref] if ref else self.links.keys()
        node = min(candidates, key=lambda n: math.dist((x, y), self.points[n]))
        if math.dist((x, y), self.points[node]) > 2:
            raise ValueError(f'No road node near {(x, y)} on {ref or ("selected roads" if selected else "OSM roads")}')
        return node

    def path(self, start, end):
        """Use class-weighted distance between the two corridor guide points."""
        queue = [(0, start)]
        best = {start: 0}
        previous = {}
        while queue:
            cost, node = heappop(queue)
            if node == end:
                path = [node]
                while path[-1] != start:
                    path.append(previous[path[-1]])
                return path[::-1]
            if cost > best[node]:
                continue
            for other, weight in self.links[node].items():
                step = cost + weight
                if step < best.get(other, math.inf):
                    best[other] = step
                    previous[other] = node
                    heappush(queue, (step, other))
        raise ValueError(f'No road path: {self.points[start]} → {self.points[end]}')

    def chain(self, *nodes):
        return [nodes[0], *(n for a, b in pairwise(nodes) for n in self.path(a, b)[1:])]


def select_routes(graph):
    """Guide points in board km. Crossings are pinned to specific OSM ways."""
    routes = []
    node = graph.nearest

    def used(x, y):
        return node(x, y, selected=True)

    def add(name, kind, path):
        graph.selected.update(path)
        routes.append((name, kind, path))

    add('1号線', 'main', graph.chain(node(37.4, 81, '1'), node(35.7, 60, '1'),
                                 node(42.1, 46, '1'), node(45.5, 42.3, '1')))
    add('10号線', 'main', graph.chain(node(-1, 41.3, '11'), node(21.5, 35.2, '11'),
                                  node(42.1, 36.5, '11'), node(45.5, 36.6)))
    add('西岸市街連絡路', 'local', graph.chain(used(45.5, 42.3), node(45.5, 40), used(45.5, 36.6)))
    add('8号線', 'main', graph.chain(node(47.2, -1, '8'), node(45.9, 8, '8'),
                                 node(48.4, 26, '8'), node(46.8, 35.1, '8'), used(45.5, 36.6)))
    add('マフムーディーヤ市街連絡路', 'local',
        graph.chain(used(47.6, 3.7), node(48.1, 9.3), used(48, 13)))
    add('アブ・グレイブ〜タージ連絡路', 'local',
        graph.chain(used(21.5, 35.2), node(25, 42.5), node(26.7, 54.6), used(36.5, 55.5)))
    add('アブ・グレイブ〜ラドワニヤ〜マフムーディーヤ連絡路', 'local',
        graph.chain(used(21.5, 35.2), node(22, 33.7, 'M1'), node(33.2, 25.4, 'M1'),
                    node(46.8, 16.8, 'M1'), used(47.5, 16.2)))
    city_airport = graph.ways[1299033312][0]
    add('西部市街〜空港接続路', 'local',
        graph.chain(used(42.1, 36.5), city_airport, used(47, 34.8)))

    # The terminal has separate mapped approach and departure roads.
    # Follow both to retain the connection at the airport.
    terminal_in = graph.ways[451930836]
    terminal_out = graph.ways[451930838]
    stem = graph.chain(city_airport, terminal_in[0])
    loop = terminal_in + graph.chain(terminal_in[-1], terminal_out[-1])[1:] + terminal_out[-2::-1]
    loop += graph.chain(terminal_out[0], terminal_in[0])[1:]
    add('空港道路', 'main', stem + loop[1:])

    def cross(name, osm_way, west, east):
        span = graph.ways[osm_way]
        if math.dist(graph.points[span[0]], graph.points[west]) > math.dist(graph.points[span[-1]], graph.points[west]):
            span = span[::-1]
        approach = graph.chain(west, span[0])
        departure = graph.chain(span[-1], east)
        add(name, 'local', approach[:-1] + span + departure[1:])

    add('東岸幹線', 'main',
        graph.chain(node(56.4, 81, '2'), node(49.6, 55.5, '2'), node(50.5, 46.6, '2'),
                    node(53.4, 43), node(57.6, 39.5), node(60.8, 36.5),
                    node(65, 31.3, '6'), node(80.7, 13, '6')))
    cross('ムサンナー橋連絡路', 4076965, used(41.5, 48), used(50.5, 46.6))
    cross('サラフィーヤ橋連絡路', 4493480, used(45.5, 42.3), used(54, 42.4))
    cross('シュハダー橋連絡路', 4080031, used(45.5, 39.8), used(54.8, 41))
    cross('共和国橋連絡路', 4080878, used(45.5, 36.6), used(56.9, 39.8))
    cross('ジャードリヤ橋連絡路', 494461243, used(46.8, 34.6), used(60.8, 36.5))
    cross('タージ北方・タルミーヤ橋連絡路', 10744369, used(35.8, 74), used(53.2, 74))
    cross('平和浮橋連絡路', 682519455, used(47.5, 16.2), used(74, 18.9))
    return routes


def clipped_runs(coords):
    """Clip after choosing real road paths on both sides of the board edge."""
    run = []
    for a, b in pairwise(coords):
        if BOARD.covers(Point(a)) and BOARD.covers(Point(b)):
            start, end = a, b
        else:
            segment = LineString([a, b]).intersection(BOARD)
            if segment.geom_type != 'LineString' or segment.is_empty:
                if run:
                    yield run
                    run = []
                continue
            start, end = segment.coords
        if run and run[-1] != start:
            yield run
            run = []
        if not run:
            run = [start]
        run.append(end)
    if run:
        yield run


def write_routes(graph, routes):
    """Keep shared junctions exact, and write shared OSM edges only once."""
    links = defaultdict(set)
    for _, _, nodes in routes:
        for a, b in pairwise(nodes):
            links[a].add(b)
            links[b].add(a)
    # A guide point on a side street can make the shortest path double back.
    # Remove those stubs while keeping roads continuing beyond the board.
    leaves = [n for n, adjacent in links.items()
              if len(adjacent) == 1 and BOARD.contains(Point(graph.points[n]))]
    for n in leaves:
        if len(links[n]) != 1:
            continue
        other = links[n].pop()
        links[other].remove(n)
        if len(links[other]) == 1 and BOARD.contains(Point(graph.points[other])):
            leaves.append(other)
    ends = {n for _, _, path in routes for n in (path[0], path[-1])}
    junctions = ends | {n for n, adjacent in links.items() if len(adjacent) != 2}
    seen = set()
    roads = []
    for name, kind, nodes in sorted(routes, key=lambda route: route[1] != 'main'):
        chunks = []
        current = [nodes[0]]
        for a, b in pairwise(nodes):
            key = tuple(sorted((a, b)))
            if key in seen or b not in links[a]:
                if len(current) > 1:
                    chunks.append(current)
                current = [b]
            else:
                seen.add(key)
                current.append(b)
        if len(current) > 1:
            chunks.append(current)
        count = 0
        for chunk in chunks:
            keep = [0, *(i for i, n in enumerate(chunk[1:-1], 1) if n in junctions), len(chunk) - 1]
            coords = [graph.points[chunk[0]]]
            for i, j in pairwise(keep):
                line = LineString([graph.points[n] for n in chunk[i:j + 1]])
                coords.extend(list(line.simplify(ROAD_SIMPLIFY_KM).coords)[1:])
            for run in clipped_runs(coords):
                points = []
                for xy in run:
                    p = [round(v, 3) for v in xy]
                    if not points or p != points[-1]:
                        points.append(p)
                if len(points) > 1:
                    count += 1
                    roads.append(dict(id=name if count == 1 else f'{name}（{count}）', type=kind, points=points))
    return roads


def get_crossings(roads, water, ways):
    """Place crossings where the final road actually meets the game's water line."""
    spans = []
    for way in ways:
        if len(way['geometry']) > 1 and way['tags'].get('bridge', 'no') != 'no':
            spans.append(LineString([project(n['lon'], n['lat']) for n in way['geometry']]))
    source_bridges = STRtree(spans)
    bridges = []
    candidates = []
    for river in water['rivers']:
        line = LineString(river['points'])
        for road in roads:
            hits = line.intersection(LineString(road['points']))
            if hits.is_empty:
                continue
            if hits.geom_type == 'Point':
                points = [hits]
            elif hits.geom_type == 'MultiPoint':
                points = list(hits.geoms)
            else:
                raise ValueError(f'{road["id"]} overlaps {river["id"]}: {hits.wkt}')
            candidates.extend((river['id'], road['id'], p) for p in points)
    for river, road, p in sorted(candidates, key=lambda hit: (hit[0], hit[2].y, hit[2].x)):
        if any(b['river'] == river and p.distance(Point(b['x'], b['y'])) < .12 for b in bridges):
            continue
        # The centerline in the terrain may be simplified away from the mapped span.
        if not source_bridges.query(p, predicate='dwithin', distance=.08).size:
            raise ValueError(f'No mapped bridge near {road} crossing {river}: {p.wkt}')
        count = 1 + sum(b['river'] == river for b in bridges)
        bridges.append(dict(id=f'{river}-bridge-{count}', river=river, x=round(p.x, 3),
                            y=round(p.y, 3), road=road))
    return bridges


def fit_river_banks(roads, water, bridges):
    """Move bank-side sections clear of water and the river movement margin."""
    exclusions = [Polygon(ring).buffer(.025) for ring in water['ponds']]
    for river in water['rivers']:
        # Keep a margin beyond the river movement setback for the initial route.
        openings = [Point(b['x'], b['y']).buffer(.72) for b in bridges if b['river'] == river['id']]
        exclusions.append(river_bank(river, .155).difference(union_all(openings)))
    exclusion = union_all(exclusions)
    boundary = exclusion.boundary
    shifted = {}
    for road in roads:
        maximum = 0
        coords = [road['points'][0]]
        for a, b in pairwise(road['points']):
            leg = LineString([a, b])
            if not exclusion.intersects(leg):
                coords.append(b)
                continue
            count = math.ceil(leg.length / .035)
            fitted = []
            for i in range(count + 1):
                p = leg.interpolate(i / count, normalized=True)
                q = nearest_points(p, boundary)[1] if exclusion.contains(p) else p
                maximum = max(maximum, p.distance(q))
                fitted.append(q)
            coords[-1] = fitted[0].coords[0]
            coords.extend(list(LineString(fitted).simplify(.008).coords)[1:])
        road['points'] = []
        for xy in coords:
            p = [round(v, 3) for v in xy]
            if not road['points'] or road['points'][-1] != p:
                road['points'].append(p)
        if maximum:
            shifted[road['id']] = round(maximum, 3)
    return shifted


def road_report(roads, bridges, fords):
    neighbors = defaultdict(set)
    for road in roads:
        for a, b in pairwise(map(tuple, road['points'])):
            neighbors[a].add(b)
            neighbors[b].add(a)
    boundary = sorted(p for p in neighbors if 0 in p or SIZE in p)
    dead_ends = sorted(p for p, links in neighbors.items() if len(links) == 1 and p not in boundary)
    remaining = set(neighbors)
    components = 0
    while remaining:
        queue = [remaining.pop()]
        for p in queue:
            for q in neighbors[p] & remaining:
                remaining.remove(q)
                queue.append(q)
        components += 1
    outlets = {road['id']: [p for p in road['points'] if tuple(p) in boundary]
               for road in roads if road['type'] == 'main'}
    return dict(roads=dict(Counter(r['type'] for r in roads)), components=components,
                deadEnds=dead_ends, edgeNodes=boundary, mainRoadOutlets=outlets,
                bridges=dict(Counter(b['river'] for b in bridges)), fords=len(fords))


def build_roads(water, canals):
    ways = json.loads((DATA / 'osm-roads.json').read_text(encoding='utf-8'))['elements']
    open_drain_crossing(water, ways)
    graph = RoadGraph(ways, water)
    routes = select_routes(graph)
    roads = write_routes(graph, routes)
    bridges = get_crossings(roads, water, ways)
    shifted = fit_river_banks(roads, water, bridges)
    bridges = get_crossings(roads, water, ways)
    shaped = shape_roads(roads, water, bridges, [Polygon(ring) for ring in canals])
    if fixed_nodes(shaped) != fixed_nodes(roads):
        raise ValueError('Road junctions or board exits moved during smoothing')
    # Cross-check the finished lines against their original, fixed bridges.
    finished_crossings = get_crossings(shaped, water, ways)
    if finished_crossings != bridges:
        raise ValueError(f'Road smoothing changed crossings: {finished_crossings}')
    report = dict(before=shape_report(roads, water, bridges), after=shape_report(shaped, water, bridges))
    if any(road['within150m'] for road in report['after'].values()):
        raise ValueError('Road points inside the river setback')
    return shaped, bridges, [], shifted, report
