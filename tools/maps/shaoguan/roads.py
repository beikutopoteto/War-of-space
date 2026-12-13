"""作業票3: 韶関の盤の主な道路・橋・落ちた橋・山崩れ（OSM の Geofabrik 抽出から）。

- 道路は OSM の道を共有の点（node）でつないだ網から、案内点を通る最短の道として選ぶ（tools/maps/baghdad/roads.py と同じ考え）。
- 武江・湞江・北江の橋は、残す橋（B の組・D）以外は「作戦の前にすでに落ちた橋」として、道路を岸で切り、跡は `objects.brokenBridges` に印だけ残す。
- 爆破できる橋（B の主橋など・D 桂頭橋）は地形の静的な橋（`objects.bridges`）にせず、`objects.opBridgeSites` に置く。
  作戦データの `op.groundBridges` に入れて使う（#580 の仕組み。地点攻撃と台本の bridgeDown で落ちる）。
- 錦江・南水などの支流の橋は通れるまま（`objects.bridges`）。
数値はすべて仮。
"""
from collections import Counter, defaultdict
from heapq import heappop, heappush
from itertools import pairwise
import json
import math

from shapely import STRtree, union_all
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import nearest_points

from geo import DATA, SIZE, project

BOARD = box(0, 0, SIZE, SIZE)
ROAD_SIMPLIFY_KM = .04
ROAD_COST = dict(motorway=1, trunk=1, primary=1.04, secondary=1.13, tertiary=1.28)
MAIN_RIVERS = ('wujiang', 'zhenjiang', 'beijiang')
# 落ちた橋・爆破できる橋で道路を切る幅: 川の中心から 半幅 + この値（ゲームの川の判定は 半幅 + 0.12 km）。
CUT_CLEARANCE_KM = .2
# 川沿いの道を寄せる幅（baghdad と同じ 0.155 km。判定の 0.12 km より少し外）。
BANK_CLEARANCE_KM = .155
# 残す橋。OSM の way の id で選ぶ（理由は docs/terrain/shaoguan.md 6.）。
#  op: 作戦データの op.groundBridges に入れる爆破できる橋。static: 地形の静的な橋（壊れない）。
KEPT_BRIDGES = {
    # B 主橋: 解放路の橋（S248、湞江）。旧市街の半島（武江と湞江のあいだ、敵の来る北の側と陸続き）から東河へ。
    637761568: dict(id='B', name='主橋 B（解放路橋）', river='zhenjiang', kind='op'),
    # B の組: 武江橋（武江）。旧市街の半島から西河（武江の西岸）へ。主橋と同じく落とせる橋。
    637761583: dict(id='B2', name='武江橋（B の組）', river='wujiang', kind='op'),
    # B の組: 百旺大橋（北江）。合流点の 5 km 南で、西河と東河（守る側どうし）をつなぐ。壊れない橋。
    1475445671: dict(id='B3', name='百旺大橋（B の組）', river='beijiang', kind='static'),
    # D 桂頭橋: 桂水線（武江）。作戦中に友軍が爆破する。
    252788550: dict(id='D', name='桂頭橋 D（桂水線）', river='wujiang', kind='op'),
}
# 山崩れ（デナリ落下のあとの長雨）。中心 (x, y)、崩れた斜面の長さ・幅（km）、斜面の下る向きは標高から求める。
LANDSLIDES = [
    # G 犁市から北の仁化（董塘）へ抜ける S246 の峠道。谷底から 80 m ほど上の斜面を巻く所（傾き約8°）。
    # 敵が武江の谷（S248）を通らずに犁市の東を回って南下する脇道を塞ぐ。
    dict(id='slide-s246', name='S246 犁市〜仁化の峠道', road='S246 仁化方面', at=(34.67, 66.2), lengthKm=.9, widthKm=.55),
    # 仁化の丘陵から周田 C へ下る G0422（武深高速）の切り通し（傾き約19°、まわりより 200 m 低い谷の斜面）。
    # 北東から C へ南下する道は G106 の1本に絞られる。
    dict(id='slide-g0422', name='G0422 周田北の切り通し', road='G0422 武深高速', at=(63.75, 70.8), lengthKm=.9, widthKm=.55),
    # 水江 H から大塘丘陵 E へ南へ上る G106 の丘の区間（傾き約12°）。H から E への国道を塞ぎ、
    # H の橋頭堡から南へ出る車両は 2〜3 km 東の G6011 か丘の斜面に回る。
    dict(id='slide-g106', name='G106 水江〜大塘の丘', road='G106', at=(51.14, 47.66), lengthKm=.8, widthKm=.5),
]
SLIDE_COLOR = '#a0583a'  # 赤土のむき出し（見た目）


def refs_of(tags):
    return [r.strip() for r in tags.get('ref', '').split(';') if r.strip()]


class RoadGraph:
    def __init__(self, ways):
        self.ways = {}
        self.tags = {}
        self.points = {}
        self.links = defaultdict(dict)
        self.refs = defaultdict(set)
        self.selected = set()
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
            self.tags[way['id']] = tags
            for a, b in pairwise(nodes):
                # 上下線は向きを見ない（どちらか片方の線をたどって1本にまとめる）。
                weight = math.dist(self.points[a], self.points[b]) * ROAD_COST[kind]
                self.links[a][b] = self.links[b][a] = min(weight, self.links[a].get(b, math.inf))
                for ref in refs_of(tags):
                    self.refs[ref].update((a, b))

    def nearest(self, x, y, ref=None, selected=False):
        candidates = self.selected if selected else self.refs[ref] if ref else self.links.keys()
        node = min(candidates, key=lambda n: math.dist((x, y), self.points[n]))
        if math.dist((x, y), self.points[node]) > 2.5:
            raise ValueError(f'No road node near {(x, y)} on {ref or ("selected" if selected else "OSM roads")}')
        return node

    def path(self, start, end):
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
    """案内点は盤の km。盤の外（4 km まで）の点で始めて、盤の端で切る。"""
    routes = []
    node = graph.nearest

    def used(x, y):
        return node(x, y, selected=True)

    def add(name, kind, path):
        graph.selected.update(path)
        routes.append((name, kind, path))

    # 高速道路（幹線）。
    add('G4 京港澳高速', 'main', graph.chain(node(4.3, 42.6, 'G323'), node(10, 40.5, 'G4'), node(29, 37.7, 'G4'),
                                       node(35.5, 32.8, 'G4'), node(47.3, 16, 'G4'), node(54.5, -1, 'G4')))
    add('G0423 乐广高速', 'main', graph.chain(node(9, 81, 'G0423'), node(18.2, 63, 'G0423'), node(19.3, 50, 'G0423'),
                                         node(26, 33, 'G0423'), node(35.2, 20.8, 'G0423'), node(31.5, 4, 'G0423'),
                                         node(21.7, -1, 'G0423')))
    add('G6011 南韶高速', 'main', graph.chain(node(81, 66, 'G6011'), node(62.6, 64.5, 'G6011'), node(55, 55, 'G6011'),
                                         node(47.5, 48.5, 'G6011'), node(40, 40, 'G6011'), used(35.5, 32.8)))
    add('G0422 武深高速', 'main', graph.chain(node(55.8, 81, 'G0422'), node(64.5, 68, 'G0422'), node(65.6, 64.4, 'G0422'),
                                         node(81, 57.5, 'G0422')))
    add('S84 韶関北環高速', 'main', graph.chain(used(19.8, 55.6), node(26, 54.3, 'S84'), node(32.3, 53.2, 'S84'),
                                          node(42.4, 50.6, 'S84'), used(46.8, 48.6)))
    # 国道（幹線）。
    # G106 は周田 C から湞江の南岸を下り、(51, 53) から南へ大塘 E の東・馬壩 F の東を通って盤の南へ（略図の②）。
    add('G106', 'main', graph.chain(node(54.3, 81, 'G106'), node(57.3, 67, 'G106'), node(60, 63.4, 'G106'),
                                    node(55, 57.8, 'G106'), node(51, 53, 'G106'), node(50.5, 44, 'G106'),
                                    node(49, 36, 'G106'), node(42, 31, 'G106'), node(45, 24, 'G106'),
                                    node(53, 12, 'G106'), node(61.3, -1, 'G106')))
    add('G323', 'main', graph.chain(node(81, 65.5, 'G323'), node(66, 64.6, 'G323'), used(60, 63.4)))
    add('G323 市街東', 'main', graph.chain(used(51, 53), node(44, 51.3, 'G323'), node(40.17, 48.03, 'G323'),
                                        node(38.3, 47.6, 'G323'), node(36.67, 47.53, 'G323'),
                                        node(34.5, 47.7, 'G323'), node(33, 45.2, 'G323')))
    add('G323 乳源方面', 'main', graph.chain(used(33, 45.2), node(28, 42, 'G323'), node(20, 39.6, 'G323'),
                                        node(4.3, 42.6, 'G323'), node(-1, 40.3, 'G323')))
    add('G240 東岸', 'main', graph.chain(used(26, 33), node(30.9, 31.0, 'G240'), node(32, 31, 'G240'), node(37, 25, 'G240'), node(40, 12, 'G240'),
                                       node(31.4, -1, 'G240')))
    # 省道（集散路）。
    add('S248', 'local', graph.chain(node(14.2, 81, 'S248'), node(20.7, 62.3, 'S248'), node(26, 59.6, 'S248'),
                                     node(31, 56, 'S248'), node(33.3, 52, 'S248'), node(34.6, 48.6, 'S248'),
                                     node(36.9, 47.7), node(37.3, 46.2, 'S248'), node(37.98, 44.8, 'S248'),
                                     node(38.4, 44.3, 'S248')))
    add('S248 東岸', 'local', graph.chain(used(38.4, 44.3), node(37.5, 43, 'S248'), node(38.5, 39, 'S248'),
                                        node(39, 32, 'S248'), node(40, 29, 'S248')))
    add('S246 仁化方面', 'local', graph.chain(used(31, 56), node(33.5, 58, 'S246'), node(35, 62.6, 'S246'),
                                         node(40, 69.5, 'S246'), node(45, 75, 'S246'), node(53.1, 75.8, 'S246'), used(54.6, 76.5)))
    add('桂水線・S250', 'local', graph.chain(node(20.2, 61.55), node(19.1, 58.5), node(18.6, 55),
                                         node(18.0, 52.0), node(16.6, 50.5, 'S250'), node(16, 48.5, 'S246')))
    add('S246 西', 'local', graph.chain(used(16, 48.5), node(22, 51, 'S246'), node(27, 54, 'S246'), node(29.6, 55, 'S246')))
    add('S292 北江西岸', 'local', graph.chain(node(30, 31, 'S292'), node(29, 27, 'S292'), node(31, 17, 'S292'),
                                         node(34, 10, 'S292'), node(28, 3, 'S292'), node(23, -1, 'S292')))
    add('S521 大塘', 'local', graph.chain(used(39.5, 33.5), node(43, 38, 'S521'), node(47.7, 41.6, 'S521'),
                                       node(55.6, 43.4, 'S521'), node(58, 44, 'S521')))

    def cross(name, osm_way, west, east):
        """OSM の橋の way を通る連絡路（baghdad と同じ）。"""
        span = graph.ways[osm_way]
        if math.dist(graph.points[span[0]], graph.points[west]) > math.dist(graph.points[span[-1]], graph.points[west]):
            span = span[::-1]
        add(name, 'local', graph.chain(west, span[0])[:-1] + span + graph.chain(span[-1], east)[1:])

    # B の組の武江橋（旧市街の半島 → 西河）と、百旺大橋（北江の西河 → 東河）。
    cross('武江橋連絡路', 637761583, used(33, 45.2), used(37.3, 45.6))
    cross('百旺大橋連絡路', 1475445671, used(31.2, 43.6), used(37.0, 39.5))
    return routes


def clipped_runs(coords):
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
    """交差点は共有の点のまま。同じ OSM の区間は1回だけ書く。"""
    links = defaultdict(set)
    for _, _, nodes in routes:
        for a, b in pairwise(nodes):
            links[a].add(b)
            links[b].add(a)
    leaves = [n for n, adjacent in links.items() if len(adjacent) == 1 and BOARD.contains(Point(graph.points[n]))]
    ends = {n for _, _, path in routes for n in (path[0], path[-1])}
    for n in leaves:
        if len(links[n]) != 1 or n in ends:
            continue
        other = links[n].pop()
        links[other].remove(n)
        if len(links[other]) == 1 and BOARD.contains(Point(graph.points[other])):
            leaves.append(other)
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
                if len(points) > 1 and LineString(points).length > .05:
                    count += 1
                    roads.append(dict(id=name if count == 1 else f'{name}（{count}）', type=kind, points=points))
    return roads


def river_bank(river, clearance):
    """中心線を、補間した半幅＋寄せ幅で太らせる（baghdad の road_shape.river_bank と同じ）。"""
    points = river['points']
    radii = [width / 2 + clearance for width in river['widths']]
    pieces = [Point(p).buffer(radius, quad_segs=6) for p, radius in zip(points, radii)]
    for (a, b), (ra, rb) in zip(pairwise(points), pairwise(radii)):
        length = math.dist(a, b)
        if not length:
            continue
        nx, ny = (a[1] - b[1]) / length, (b[0] - a[0]) / length
        pieces.append(Polygon([(a[0] + nx*ra, a[1] + ny*ra), (b[0] + nx*rb, b[1] + ny*rb),
                               (b[0] - nx*rb, b[1] - ny*rb), (a[0] - nx*ra, a[1] - ny*ra)]))
    return union_all(pieces)


def osm_bridges(ways):
    """OSM の橋（道の種類を問わず。歩道・自転車道は分けて印だけにする）。"""
    out = []
    for way in ways:
        tags = way['tags']
        if 'highway' not in tags or tags.get('bridge', 'no') == 'no' or len(way['geometry']) < 2:
            continue
        line = LineString([project(n['lon'], n['lat']) for n in way['geometry']])
        out.append(dict(id=way['id'], tags=tags, line=line))
    return out


def list_river_bridges(water, bridges):
    """武江・湞江・北江と支流にかかる OSM の橋の一覧（上下線は 0.12 km 以内でまとめる）。"""
    rivers = {r['id']: LineString(r['points']) for r in water['rivers']}
    rows = []
    for b in bridges:
        hw = b['tags']['highway']
        if hw in ('footway', 'cycleway', 'path', 'steps', 'pedestrian'):
            continue
        for rid, line in rivers.items():
            hit = line.intersection(b['line'])
            if hit.is_empty:
                continue
            p = hit if hit.geom_type == 'Point' else list(hit.geoms)[0]
            if not BOARD.contains(p):
                continue
            if any(r['river'] == rid and math.dist((r['x'], r['y']), (p.x, p.y)) < .12 for r in rows):
                continue
            rows.append(dict(river=rid, x=round(p.x, 3), y=round(p.y, 3), osm=b['id'], highway=hw,
                             ref=b['tags'].get('ref', ''), name=b['tags'].get('name', '')))
    return sorted(rows, key=lambda r: (r['river'], -r['y'], r['x']))


def crossings(roads, water):
    """選んだ道路と盤の川の中心線の交点。"""
    out = []
    for river in water['rivers']:
        line = LineString(river['points'])
        for road in roads:
            hits = line.intersection(LineString(road['points']))
            if hits.is_empty:
                continue
            points = [hits] if hits.geom_type == 'Point' else list(getattr(hits, 'geoms', []))
            for p in points:
                if p.geom_type != 'Point':
                    raise ValueError(f'{road["id"]} overlaps {river["id"]}: {p.wkt}')
                out.append((river['id'], road['id'], p))
    return out


def classify_crossings(roads, water, bridges, river_rows):
    """交点ごとに、残す橋（静的・爆破できる）・落ちた橋・支流の橋に分ける。"""
    spans = STRtree([b['line'] for b in bridges])
    static, op_sites, broken = [], [], []
    for river, road, p in sorted(crossings(roads, water), key=lambda c: (c[0], -c[2].y, c[2].x)):
        near = [bridges[i] for i in spans.query(p, predicate='dwithin', distance=.15)]
        near.sort(key=lambda b: b['line'].distance(p))
        kept = next((KEPT_BRIDGES[b['id']] for b in near if b['id'] in KEPT_BRIDGES
                     and KEPT_BRIDGES[b['id']]['river'] == river), None)
        name = next((b['tags'].get('name') or b['tags'].get('ref') for b in near
                     if b['tags'].get('name') or b['tags'].get('ref')), '')
        entry = dict(river=river, x=round(p.x, 3), y=round(p.y, 3), road=road)
        if river not in MAIN_RIVERS:
            if any(b['river'] == river and math.dist((b['x'], b['y']), (p.x, p.y)) < .12 for b in static):
                continue
            count = 1 + sum(b['river'] == river for b in static)
            static.append(dict(id=f'{river}-bridge-{count}', **entry, name=name, mapped=bool(near)))
        elif kept and kept['kind'] == 'static':
            if not any(b['id'] == kept['id'] for b in static):
                static.append(dict(id=kept['id'], **entry, name=kept['name'], mapped=True))
        elif kept:
            if not any(b['id'] == kept['id'] for b in op_sites):
                op_sites.append(dict(id=kept['id'], **entry, name=kept['name'], at=[entry['x'], entry['y']]))
        else:
            if any(b['river'] == river and math.dist((b['x'], b['y']), (p.x, p.y)) < .12 for b in broken):
                continue
            broken.append(dict(id=f'{river}-down-{1 + sum(b["river"] == river for b in broken)}', **entry,
                               name=name, mapped=bool(near)))
    missing = set(KEPT_BRIDGES) - {b['id'] for b in bridges}
    if missing:
        raise ValueError(f'Kept bridges not in OSM: {missing}')
    found = {b['id'] for b in static + op_sites}
    lost = [k['id'] for k in KEPT_BRIDGES.values() if k['id'] not in found]
    if lost:
        raise ValueError(f'Kept bridges not on the selected roads: {lost}')
    return static, op_sites, broken


def cut_roads(roads, cutters):
    """落ちた橋・爆破できる橋・山崩れの所で道路を切る。cutters は {道路の id: [切る形]}（None は全部の道路）。"""
    out = []
    for road in roads:
        shapes = cutters.get(road['id'], []) + cutters.get(None, [])
        line = LineString(road['points'])
        cutter = union_all(shapes) if shapes else None
        if cutter is None or not line.intersects(cutter):
            out.append(road)
            continue
        rest = line.difference(cutter)
        parts = [g for g in getattr(rest, 'geoms', [rest]) if g.geom_type == 'LineString' and g.length > .03]
        for i, part in enumerate(parts, 1):
            points = []
            for xy in part.coords:
                q = [round(v, 3) for v in xy]
                if not points or q != points[-1]:
                    points.append(q)
            out.append(dict(road, id=road['id'] if i == 1 else f'{road["id"]}・{i}', points=points))
    return out


def crossing_span(road, river, point):
    """渡る道路のうち、川の判定の帯（半幅 + 0.2 km）に入る、この交点のひと続きの区間だけ。"""
    line = LineString(road['points'])
    # 川沿いに続く区間まで消さないよう、交点から 半幅 + 0.5 km の円の中だけ。
    reach = max(w for w in river['widths']) / 2 + .5
    inside = line.intersection(river_bank(river, CUT_CLEARANCE_KM).intersection(point.buffer(reach)))
    pieces = [g for g in getattr(inside, 'geoms', [inside]) if g.geom_type == 'LineString']
    piece = min(pieces, key=lambda g: g.distance(point))
    return piece.buffer(.01, cap_style='flat')


def fit_river_banks(roads, water, static):
    """川沿いの区間を、川の判定の外（半幅 + 0.155 km）へ寄せる。静的な橋の近く（0.72 km）は寄せない。"""
    exclusions = [Polygon(ring).buffer(.025) for ring in water['ponds']]
    for river in water['rivers']:
        openings = [Point(b['x'], b['y']).buffer(.72) for b in static if b['river'] == river['id']]
        bank = river_bank(river, BANK_CLEARANCE_KM)
        exclusions.append(bank.difference(union_all(openings)) if openings else bank)
    exclusion = union_all(exclusions)
    boundary = exclusion.boundary
    shifted = {}
    for road in roads:
        maximum = 0
        coords = [road['points'][0]]
        if exclusion.contains(Point(coords[0])):
            q = nearest_points(Point(coords[0]), boundary)[1]
            maximum = Point(coords[0]).distance(q)
            coords[0] = q.coords[0]
        for a, b in pairwise(road['points']):
            leg = LineString([a, b])
            if not exclusion.intersects(leg):
                coords.append(b)
                continue
            count = max(1, math.ceil(leg.length / .035))
            fitted = []
            for i in range(count + 1):
                p = leg.interpolate(i / count, normalized=True)
                q = nearest_points(p, boundary)[1] if exclusion.contains(p) else p
                maximum = max(maximum, p.distance(q))
                fitted.append(q)
            if fitted[0].coords[0] != tuple(coords[-1]) and math.dist(fitted[0].coords[0], coords[-1]) > 1e-6:
                coords.append(fitted[0].coords[0])
            coords.extend(list(LineString(fitted).simplify(.008).coords)[1:] if len(fitted) > 1 else [])
        road['points'] = []
        for xy in coords:
            p = [round(v, 3) for v in xy]
            if not road['points'] or road['points'][-1] != p:
                road['points'].append(p)
        if maximum > .001:
            shifted[road['id']] = round(maximum, 3)
    return shifted


def slide_shape(slide, slope_dir):
    """斜面を下る向きに長い、少し不揃いな楕円（決まった形）。"""
    x, y = slide['at']
    ux, uy = slope_dir
    vx, vy = -uy, ux
    a, b = slide['lengthKm'] / 2, slide['widthKm'] / 2
    ring = []
    for k in range(18):
        t = 2 * math.pi * k / 18
        wobble = 1 + .12 * math.sin(3 * t + len(slide['id'])) + .06 * math.cos(5 * t)
        # 上（崩れ始め）は細く、下（土砂のたまり）は広い。
        along = a * math.cos(t) * wobble
        across = b * math.sin(t) * wobble * (1.15 if math.cos(t) > 0 else .8)
        ring.append([round(x + ux * along + vx * across, 3), round(y + uy * along + vy * across, 3)])
    return Polygon(ring)


def build_landslides(height_at):
    """山崩れの形と、塞ぐ範囲。height_at(x, y) は標高（m）。"""
    out = []
    for slide in LANDSLIDES:
        x, y = slide['at']
        e = .15
        gx = (height_at(x + e, y) - height_at(x - e, y)) / (2 * e * 1000)
        gy = (height_at(x, y + e) - height_at(x, y - e)) / (2 * e * 1000)
        norm = math.hypot(gx, gy) or 1
        downhill = (-gx / norm, -gy / norm)
        poly = slide_shape(slide, downhill)
        out.append(dict(slide, polygon=[list(p) for p in list(poly.exterior.coords)[:-1]],
                        slopeDeg=round(math.degrees(math.atan(math.hypot(gx, gy))), 1),
                        elevationM=round(float(height_at(x, y)))))
    return out


def road_report(roads):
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
    return dict(roads=dict(Counter(r['type'] for r in roads)), count=len(roads),
                lengthKm=round(sum(LineString(r['points']).length for r in roads), 1),
                components=components, deadEnds=len(dead_ends), edgeNodes=len(boundary))


def build_roads(water, height_at):
    ways = json.loads((DATA / 'osm-roads.json').read_text(encoding='utf-8'))['elements']
    graph = RoadGraph(ways)
    roads = write_routes(graph, select_routes(graph))
    bridges = osm_bridges(ways)
    river_rows = list_river_bridges(water, bridges)
    static, op_sites, broken = classify_crossings(roads, water, bridges, river_rows)
    rivers = {r['id']: r for r in water['rivers']}
    # 落ちた橋と爆破できる橋は、岸から岸まで道路を切る（爆破できる橋は作戦の橋の模型が渡す）。
    by_id = {r['id']: r for r in roads}
    cutters = defaultdict(list)
    for b in broken + op_sites:
        x, y = b.get('at') or (b['x'], b['y'])
        cutters[b['road']].append(crossing_span(by_id[b['road']], rivers[b['river']], Point(x, y)))
    slides = build_landslides(height_at)
    cutters[None] = [Polygon(s['polygon']).buffer(.05) for s in slides]
    for slide in slides:
        if not any(r['id'].startswith(slide['road']) and LineString(r['points']).intersects(Polygon(slide['polygon']))
                   for r in roads):
            raise ValueError(f'{slide["id"]} is not on {slide["road"]}')
    before = road_report(roads)
    orig_by_id = {r['id']: LineString(r['points']) for r in roads}
    roads = cut_roads(roads, cutters)
    shifted = fit_river_banks(roads, water, static)
    after_static, after_op, after_broken = [], [], []
    for river, road, p in crossings(roads, water):
        if river in MAIN_RIVERS and not any(b['river'] == river and Point(b['x'], b['y']).distance(p) < .9 for b in static):
            raise ValueError(f'{road} still crosses {river} at {p.wkt}')
    for road in roads:
        for slide in slides:
            if LineString(road['points']).intersects(Polygon(slide['polygon'])):
                raise ValueError(f'{road["id"]} still runs through {slide["id"]}')
    for b in op_sites:
        b.pop('x'), b.pop('y')
    ruins = build_ruins(roads, orig_by_id, water, broken, slides, height_at)
    report = dict(before=before, after=road_report(roads), shifted=shifted,
                  riverBridges=river_rows, kept=dict(static=[b for b in static if b['river'] in MAIN_RIVERS],
                                                       op=op_sites),
                  tributaryBridges=[b for b in static if b['river'] not in MAIN_RIVERS], broken=broken,
                  landslides=[{k: v for k, v in s.items() if k != 'polygon'} for s in slides],
                  ruins=dict(brokenBridges=sum(r['kind'] == 'brokenBridge' for r in ruins),
                             landslides=sum(r['kind'] == 'landslide' for r in ruins)),
                  rail=rail_report(ways))
    for b in static + broken:
        b.pop('mapped', None)
    return roads, static, op_sites, broken, slides, ruins, report


def build_ruins(roads, orig_by_id, water, broken, slides, height_at):
    """見た目用の廃墟データ（objects.ruins）: 落ちた橋 11 か所と山崩れ 3 か所の位置・向き・長さ・種類。"""
    rivers = {r['id']: r for r in water['rivers']}
    # 重複を除いた道路の端点
    seen_ep, endpoints = set(), []
    for r in roads:
        for p in (r['points'][0], r['points'][-1]):
            k = (round(p[0], 3), round(p[1], 3))
            if k not in seen_ep:
                seen_ep.add(k)
                endpoints.append(p)
    out = []
    for b in broken:
        bx, by = b['x'], b['y']
        # 切断前の元の道路線から、交点における正確な道路の向きを取る
        orig_line = orig_by_id.get(b['road'])
        if orig_line is not None:
            proj = orig_line.project(Point(bx, by))
            p_prev = orig_line.interpolate(max(0.0, proj - .15))
            p_next = orig_line.interpolate(min(orig_line.length, proj + .15))
            dx, dy = p_next.x - p_prev.x, p_next.y - p_prev.y
            dl = math.hypot(dx, dy) or 1.0
            ux, uy = dx / dl, dy / dl
        else:
            ux, uy = 1.0, 0.0
        # 交点から正側・負側それぞれの最も近い道路の端点を探す
        cands = [p for p in endpoints if math.hypot(p[0] - bx, p[1] - by) < 1.2]
        neg = min((p for p in cands if (p[0] - bx) * ux + (p[1] - by) * uy < 0),
                  key=lambda p: math.hypot(p[0] - bx, p[1] - by), default=None)
        pos = min((p for p in cands if (p[0] - bx) * ux + (p[1] - by) * uy > 0),
                  key=lambda p: math.hypot(p[0] - bx, p[1] - by), default=None)
        rv = rivers[b['river']]
        best_i, best_d = 0, 1e9
        for i in range(len(rv['points']) - 1):
            a, c = rv['points'][i], rv['points'][i + 1]
            d0 = LineString([a, c]).distance(Point(bx, by))
            if d0 < best_d:
                best_d, best_i = d0, i
        a, c = rv['points'][best_i], rv['points'][best_i + 1]
        sx, sy = c[0] - a[0], c[1] - a[1]
        sl = math.hypot(sx, sy) or 1.0
        sin_th = max(.45, abs(ux * sy - uy * sx) / sl)
        rw = (rv['widths'][best_i] + rv['widths'][best_i + 1]) / 2
        water_span = rw / sin_th
        style = 'highway' if '高速' in b.get('road', '') else 'road'
        bank_pad = .18 if style == 'highway' else .13
        half_len = (water_span + bank_pad) / 2
        e0 = neg if neg is not None else [bx - ux * half_len, by - uy * half_len]
        e1 = pos if pos is not None else [bx + ux * half_len, by + uy * half_len]
        out.append(dict(
            id=b['id'], kind='brokenBridge', style=style, river=b['river'],
            x=round(bx, 3), y=round(by, 3),
            dir=[round(ux, 4), round(uy, 4)],
            lengthKm=round(water_span + bank_pad, 3),
            waterSpanKm=round(water_span, 3),
            ends=[[round(e0[0], 3), round(e0[1], 3)], [round(e1[0], 3), round(e1[1], 3)]],
        ))
    for sl in slides:
        cx0, cy0 = sl['at']
        r_ends = sorted([p for p in endpoints if math.hypot(p[0] - cx0, p[1] - cy0) < .85],
                        key=lambda p: math.hypot(p[0] - cx0, p[1] - cy0))[:2]
        if len(r_ends) == 2:
            rmx, rmy = (r_ends[0][0] + r_ends[1][0]) / 2, (r_ends[0][1] + r_ends[1][1]) / 2
        else:
            rmx, rmy = cx0, cy0
        # 道の切れ目の周囲 0.55 km で最も標高の高い山側を上端（滑落崖）にする
        best_top, best_el = (rmx - .45, rmy + .35), -1e9
        for k in range(24):
            ang = k / 24 * math.pi * 2
            tx, ty = rmx + math.cos(ang) * .55, rmy + math.sin(ang) * .55
            el = float(height_at(tx, ty))
            if el > best_el:
                best_el, best_top = el, (tx, ty)
        ddx, ddy = rmx - best_top[0], rmy - best_top[1]
        dl = math.hypot(ddx, ddy) or 1.0
        ux, uy = ddx / dl, ddy / dl
        top = [best_top[0] + ux * .05, best_top[1] + uy * .05]
        bot = [rmx + ux * .16, rmy + uy * .16]
        L = math.hypot(bot[0] - top[0], bot[1] - top[1])
        out.append(dict(
            id=sl['id'], kind='landslide',
            x=round((top[0] + bot[0]) / 2, 3), y=round((top[1] + bot[1]) / 2, 3),
            top=[round(top[0], 3), round(top[1], 3)],
            bot=[round(bot[0], 3), round(bot[1], 3)],
            dir=[round(ux, 4), round(uy, 4)],
            lengthKm=round(L, 3), widthKm=.5,
            roadEnds=[[round(p[0], 3), round(p[1], 3)] for p in r_ends],
        ))
    return out


def rail_report(ways):
    """鉄道（ゲームに描く仕組みがないので、長さだけ報告に残す）。"""
    out = Counter()
    for way in ways:
        tags = way['tags']
        if tags.get('railway') != 'rail' or tags.get('usage') not in ('main',):
            continue
        line = LineString([project(n['lon'], n['lat']) for n in way['geometry']]).intersection(BOARD)
        out[tags.get('name', '?')] += line.length
    return {k: round(v, 1) for k, v in out.items()}
