"""Seeded candidates for Baghdad's decorative vegetation, in board kilometres."""
from random import Random

from shapely import STRtree, union_all
from shapely.geometry import LineString, Point, Polygon

from road_shape import river_bank


def build_vegetation(data, features, board, dry, areas, coords, rings):
    random = Random(29251)
    objects, display = data['objects'], data['display']
    fields = [Polygon(f['boundary']) for f in display['airfields']]
    airports = union_all(fields)
    forest = union_all([Polygon(o['polygon']) for o in objects['forest']['islands']])
    town = union_all([Polygon(d['polygon']) for d in objects['districts']])
    farms = [Polygon(s['polygon']) for s in data['surface'] if s['type'] == 'field']
    canals = [Polygon(s['polygon']) for s in data['surface'] if s['type'] == 'canal']
    ponds = [Polygon(p) for p in data['water']['ponds']]
    rivers = [river_bank(r, .002) for r in data['water']['rivers']]
    water = STRtree([*canals, *ponds, *rivers])
    paving = []
    for f in display['aeroway']:
        pts = f['pts']
        if f['kind'] == 'apron':
            paving.append(Polygon(pts))
            continue
        # Protect 500 m beyond both ends of the paved strip, in its own direction.
        line = LineString(pts)
        a, b = line.interpolate(0), line.interpolate(min(.01, line.length))
        c, d = line.interpolate(line.length), line.interpolate(max(0, line.length - .01))
        if a != b and c != d:
            pts = [(a.x + (a.x-b.x)*.5/a.distance(b), a.y + (a.y-b.y)*.5/a.distance(b)),
                   *pts,
                   (c.x + (c.x-d.x)*.5/c.distance(d), c.y + (c.y-d.y)*.5/c.distance(d))]
        width = f['width']/2000 + (.015 if f['kind'] == 'runway' else 0)
        paving.append(LineString(pts).buffer(width))
    paving = STRtree(paving)
    candidates = dict(zawraa=[], park=[], treeRow=[], airportRoad=[], airportLoop=[], bank=[], dry=[])
    parks, scrub, wetlands, rows = [], [], [], []
    for element in sorted(features, key=lambda e: (e['type'], e['id'])):
        tags = element['tags']
        if tags.get('natural') == 'tree_row':
            points = coords(element)
            if len(points) >= 2:
                rows.append(LineString(points))
            continue
        for polygon in areas(element):
            polygon = polygon.intersection(board)
            if polygon.is_empty:
                continue
            if tags.get('leisure') == 'park' or tags.get('landuse') == 'grass':
                parks.append((tags, polygon))
            elif tags.get('natural') == 'scrub':
                scrub.append(polygon)
            elif tags.get('natural') == 'wetland':
                wetlands.append(polygon)

    def add(group, p, kind, radius):
        # Check the coordinates that will actually be written.
        x, y = round(p.x, 4), round(p.y, 4)
        p = Point(x, y)
        if not board.contains(p) or board.boundary.distance(p) < radius:
            return False
        if len(water.query(p, predicate='dwithin', distance=radius+.003)):
            return False
        if len(paving.query(p, predicate='dwithin', distance=radius+.004)):
            return False
        if forest.distance(p) < radius+.01:
            return False
        if not group.startswith('airport') and airports.distance(p) < radius+.025:
            return False
        candidates[group].append([x, y, kind])
        return True

    def offset(line, at, side):
        a = line.interpolate(max(0, at-.008))
        b = line.interpolate(min(line.length, at+.008))
        p = line.interpolate(at)
        length = a.distance(b)
        return Point(p.x-(b.y-a.y)*side/length, p.y+(b.x-a.x)*side/length)

    def stations(line, spacing, start=None):
        at = random.uniform(.3, .9)*spacing if start is None else start
        while at < line.length:
            yield at
            at += spacing*random.uniform(.8, 1.2)

    # Preserve named parks and grass polygons, including the holes in OSM multipolygons.
    lawns = []
    for tags, poly in sorted(parks, key=lambda p: (p[0].get('leisure') != 'park', -p[1].area)):
        is_park = tags.get('leisure') == 'park'
        if poly.area < (.001 if is_park else .006) or not poly.intersects(town):
            continue
        lawn = poly.difference(airports.union(forest))
        lawn = lawn.difference(union_all(water.geometries[water.query(lawn)]))
        lawns.extend(rings(lawn, .001, .001))
        left, bottom, right, top = poly.bounds
        # A few samples per small park, many for the large parks, including Zawraa.
        group = 'zawraa' if (tags.get('name:en') or '').lower() == 'zawraa park' else 'park'
        target = 650 if group == 'zawraa' else min(140, max(2, round(poly.area * (95 if is_park else 22))))
        count = 0
        for _ in range(target*12):
            p = Point(random.uniform(left, right), random.uniform(bottom, top))
            kind = 'palm' if random.random() < .58 else 'broad'
            if poly.contains(p) and add(group, p, kind, .087):
                count += 1
                if count == target:
                    break

    for row in rows:
        for at in stations(row, .12):
            add('treeRow', offset(row, at, random.uniform(-.015, .015)), 'palm', .087)

    # Reeds grow on the dry side of visible banks, concentrated in short patches.
    banks = [p.boundary for p in [*canals, *ponds, *wetlands]]
    banks.extend(rivers[i].boundary for i, r in enumerate(data['water']['rivers'])
                 if 'canal' in r['id'] or r['id'] == 'main-outfall')
    for bank in banks:
        parts = bank.geoms if bank.geom_type == 'MultiLineString' else [bank]
        for line in parts:
            for at in stations(line, 1.15):
                if line.length-at < .09:
                    continue
                for side in [1, -1]:
                    if add('bank', offset(line, at, side*.038), 'reed', .019):
                        add('bank', offset(line, at+.047, side*.036), 'reed', .019)
                        add('bank', offset(line, at+.085, side*.073), 'shrub', .034)
                        break

    farm_index = STRtree(farms)
    # The western dry strip follows gaps in the mapped fields; keep the wider southwest steppe sparse.
    west = Polygon([(0, 24), (6, 24), (12, 35), (12, 49), (4, 54), (0, 54)])
    dry_extent = union_all([dry, west, *(p for p in scrub if p.centroid.x < 33 or p.centroid.y < 24)])
    left, bottom, right, top = dry_extent.bounds
    for iy in range(int(bottom), int(top)+1):
        for ix in range(int(left), int(right)+1):
            centre = Point(ix+.5, iy+.5)
            if not dry_extent.covers(centre):
                continue
            for _ in range(32 if west.covers(centre) else 8):
                p = Point(ix+random.random(), iy+random.random())
                if dry_extent.contains(p) and town.distance(p) > .3 and not len(
                        farm_index.query(p, predicate='dwithin', distance=.12)):
                    add('dry', p, 'shrub', .06)

    for f, boundary in zip(display['airfields'], fields):
        group = 'airport-' + f['id']
        candidates[group] = []
        for at in stations(boundary.exterior, .55 if f['id'] == 'baghdad' else .72):
            for side in [1, -1]:
                p = offset(boundary.exterior, at, side*random.uniform(.10, .18))
                if not airports.covers(p) and add(group, p, 'palm', .087):
                    break
        for at in stations(boundary.exterior, .31 if f['id'] == 'baghdad' else .46):
            for side in [1, -1]:
                p = offset(boundary.exterior, at, side*random.uniform(.16, .24))
                if not airports.covers(p) and add(group, p, 'shrub', .034):
                    break
    road = next(r for r in objects['roads'] if r['id'] == '空港道路')
    axis = LineString(road['points'])
    for at in stations(axis, .25, .24):
        if at > axis.length-.32:
            break
        for side in [1, -1]:
            add('airportRoad', offset(axis, at+random.uniform(-.04, .04),
                                     side*random.uniform(.17, .19)), 'palm', .087)
            add('airportRoad', offset(axis, at+.065, side*.137), 'shrub', .034)
    loop = Polygon(next(r['points'] for r in objects['roads'] if r['id'] == 'ターミナル送迎ループ'))
    # Three staggered rows give the fitter alternatives along the narrow island.
    left, bottom, right, top = loop.bounds
    for ix in range(round((right-left)/.013)):
        for iy in range(round((top-bottom)/.013)):
            p = Point(left+ix*.013, bottom+iy*.013)
            if loop.contains(p) and loop.boundary.distance(p) > .025:
                kind = 'palm' if (ix+2*iy) % 5 == 0 else 'shrub'
                add('airportLoop', p, kind, .008)

    # Sampling order interleaves individual parks and spreads bank patches across the board.
    # Keep rows and bank clumps together rather than shuffling the individual plants.
    for group in ('park', 'bank', 'dry'):
        bins = {}
        for p in candidates[group]:
            bins.setdefault((int(p[0]//.5), int(p[1]//.5)), []).append(p)
        patches = list(bins.values())
        random.shuffle(patches)
        candidates[group] = [p for patch in patches for p in patch]
    data['objects']['reeds'].update(count=120,
                                    points=[p[:2] for p in candidates['bank'] if p[2] == 'reed'][:720])
    data['objects']['shrubs'].update(count=193, renderCount=193, varied=True,
                                    points={name: [p[:2] for p in patch if p[2] == 'shrub'][:(7000 if name == 'dry' else 450)]
                                            for name, patch in candidates.items() if any(p[2] == 'shrub' for p in patch)})
    # Retain enough candidates to recover after the generated roads and houses are checked.
    data['scenery']['vegetation'] = dict(lawns=lawns,
                                        paving=list(rings(union_all(paving.geometries), .001, .0000014)),
                                        trees={
        name: [p for p in patch if p[2] in ('palm', 'broad')][:1000]
        for name, patch in candidates.items() if any(p[2] in ('palm', 'broad') for p in patch)
    })
