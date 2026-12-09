"""Extract OSM water, land cover, roads, aeroways and vegetation for Baghdad."""
import argparse
from collections import Counter
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from geo import DATA, SIZE, lonlat, project

ENDPOINT = 'https://overpass-api.de/api/interpreter'
ROAD_CLASSES = ('motorway', 'trunk', 'primary', 'secondary', 'tertiary')
ROAD_HIGHWAYS = (*ROAD_CLASSES, *(kind + '_link' for kind in ROAD_CLASSES))
AEROWAY_KINDS = {'aerodrome', 'runway', 'taxiway', 'apron', 'stopway', 'hangar', 'military'}
# Minor streets are needed only on the approaches to the two outlying bridges.
BRIDGE_APPROACHES = ((34, 53, 52, 80), (54, 4, 79, 28))
# Central riverfront windows include the adjacent streets for boundary tracing.
OLD_CITY_WINDOWS = {
    'rusafa': [(50.0, 38.0, 52.5, 40.5), (47.0, 42.5, 48.5, 44.0)],
    'karkh': [(48.45, 37.95, 50.5, 40.45), (44.45, 43.45, 46.5, 45.05)],
}
LOCAL_HIGHWAYS = ('residential', 'living_street', 'unclassified', 'pedestrian', 'tertiary')
APPROACH_HIGHWAYS = ('unclassified', 'residential', 'service')
SELECTORS = {
    'channels': ('way["waterway"~"^(river|canal|stream|ditch|drain)$"]',
                 'relation["waterway"="river"]'),
    'water': ('wr["natural"~"^(water|wetland)$"]', 'wr["landuse"~"^(reservoir|basin|salt_pond)$"]'),
    'cover': ('wr["landuse"~"^(farmland|orchard|forest)$"]', 'wr["natural"="wood"]'),
}


def write(part, payload):
    (DATA / f'osm-{part}.json').write_text(json.dumps(payload), encoding='utf-8')
    print(f'{part}: {len(payload["elements"])} elements · {payload["osm3s"]["timestamp_osm_base"]}')


def fetch(part, endpoint):
    west, south = lonlat(-2, -2)
    east, north = lonlat(SIZE + 2, SIZE + 2)
    bounds = f'({south:.6f},{west:.6f},{north:.6f},{east:.6f})'
    query = '[out:json][timeout:120];(' + ''.join(
        f'{selector}{bounds};' for selector in SELECTORS[part]) + ');out geom;'
    request = Request(f'{endpoint}?{urlencode({"data": query})}',
                      headers={'User-Agent': 'War-of-Sol terrain research'})
    with urlopen(request, timeout=145) as response:
        payload = json.load(response)
    if payload.get('remark') or not payload.get('elements'):
        raise RuntimeError(payload.get('remark') or f'Empty Overpass result for {part}')
    write(part, payload)


def extract(pbf, parts):
    # Same feature selection as Overpass. pyosmium assembles multipolygon rings.
    import osmium

    west, south = lonlat(-2, -2)
    east, north = lonlat(SIZE + 2, SIZE + 2)
    elements = {part: [] for part in parts}
    building_cells = Counter()
    local_streets = []
    old_city = [bounds for windows in OLD_CITY_WINDOWS.values() for bounds in windows]

    def geometry(nodes):
        return [{'lon': n.lon, 'lat': n.lat} for n in nodes if n.location.valid()]

    def nearby(points):
        return any(west <= p['lon'] <= east and south <= p['lat'] <= north for p in points)

    class Extractor(osmium.SimpleHandler):
        def way(self, way):
            if 'vegetation' in elements and way.tags.get('natural') == 'tree_row':
                points = geometry(way.nodes)
                if nearby(points):
                    elements['vegetation'].append(dict(type='way', id=way.id,
                                                       tags=dict(way.tags), geometry=points))
            if 'aeroway' in elements:
                kind = way.tags.get('aeroway') or ('military' if way.tags.get('landuse') == 'military' else None)
                if kind in AEROWAY_KINDS:
                    points = [project(p['lon'], p['lat']) for p in geometry(way.nodes)]
                    if len(points) >= 2 and len(points) == len(way.nodes):
                        xs, ys = zip(*points)
                        if max(xs) >= 0 and min(xs) <= SIZE and max(ys) >= 0 and min(ys) <= SIZE:
                            name = way.tags.get('name:en') or way.tags.get('name') or way.tags.get('ref', '')
                            elements['aeroway'].append(dict(kind=kind, name=name, width=way.tags.get('width', ''),
                                                            pts=[[round(x, 3), round(y, 3)] for x, y in points]))
            highway = way.tags.get('highway')
            if 'towns' in elements:
                if way.is_closed() and way.tags.get('building') not in (None, 'no'):
                    nodes = geometry(way.nodes)
                    if len(nodes) >= 4 and nearby(nodes):
                        x, y = project(sum(n['lon'] for n in nodes[:-1]) / (len(nodes) - 1),
                                       sum(n['lat'] for n in nodes[:-1]) / (len(nodes) - 1))
                        building_cells[int(x // .5), int(y // .5)] += 1
                if highway in LOCAL_HIGHWAYS:
                    points = [project(p['lon'], p['lat']) for p in geometry(way.nodes)]
                    if len(points) > 1 and any(
                        x0 - .25 <= x <= x1 + .25 and y0 - .25 <= y <= y1 + .25
                        for x, y in points for x0, y0, x1, y1 in old_city
                    ):
                        local_streets.append([[round(x, 4), round(y, 4)] for x, y in points])
                if highway in ('proposed', 'construction'):
                    points = geometry(way.nodes)
                    if nearby(points):
                        elements['towns'].append(dict(type='way', id=way.id,
                                                      tags=dict(way.tags), geometry=points))
            crossing = highway in APPROACH_HIGHWAYS and (
                way.tags.get('bridge', 'no') != 'no' or way.tags.get('ford', 'no') != 'no')
            if 'roads' in elements and (highway in ROAD_HIGHWAYS or highway in APPROACH_HIGHWAYS):
                nodes = [dict(id=n.ref, lon=n.lon, lat=n.lat)
                         for n in way.nodes if n.location.valid()]
                approach = highway in APPROACH_HIGHWAYS and any(
                    x0 <= x <= x1 and y0 <= y <= y1
                    for x, y in (project(n['lon'], n['lat']) for n in nodes)
                    for x0, y0, x1, y1 in BRIDGE_APPROACHES)
                if len(nodes) == len(way.nodes) and nearby(nodes) and (
                        highway in ROAD_HIGHWAYS or crossing or approach):
                    elements['roads'].append(dict(id=way.id, tags=dict(way.tags), geometry=nodes))
            if 'channels' not in elements or way.tags.get('waterway') not in (
                    'river', 'canal', 'stream', 'ditch', 'drain'):
                return
            points = geometry(way.nodes)
            if nearby(points):
                elements['channels'].append(dict(type='way', id=way.id,
                                                  tags=dict(way.tags), geometry=points))

        def node(self, node):
            if 'towns' in elements and node.tags.get('place') in (
                    'city', 'town', 'village', 'hamlet', 'suburb', 'neighbourhood'):
                point = dict(lon=node.lon, lat=node.lat)
                if nearby([point]):
                    elements['towns'].append(dict(type='node', id=node.id, tags=dict(node.tags), **point))
            if 'roads' in elements and (node.tags.get('ford', 'no') != 'no' or
                                        node.tags.get('highway') == 'ford'):
                point = dict(id=node.id, lon=node.lon, lat=node.lat)
                if nearby([point]):
                    elements['roads'].append(dict(id=node.id, tags=dict(node.tags), geometry=[point]))

        def area(self, area):
            if not {'water', 'cover', 'towns', 'vegetation'}.intersection(elements):
                return
            tags = dict(area.tags)
            natural, landuse = tags.get('natural'), tags.get('landuse')
            if natural in ('water', 'wetland') or landuse in ('reservoir', 'basin', 'salt_pond'):
                part = 'water'
            elif natural == 'wood' or landuse in ('farmland', 'orchard', 'forest'):
                part = 'cover'
            elif landuse in ('residential', 'commercial', 'industrial') or tags.get('aeroway') == 'aerodrome':
                part = 'towns'
            else:
                part = None
            selected = [part] if part in elements else []
            if 'vegetation' in elements and (tags.get('leisure') == 'park' or
                    natural in ('scrub', 'wetland') or landuse in ('grass', 'orchard', 'farmland')):
                selected.append('vegetation')
            if not selected:
                return
            rings = list(area.outer_rings())
            outlines = [geometry(ring) for ring in rings]
            if not any(nearby(points) for points in outlines):
                return
            members = []
            for ring, points in zip(rings, outlines):
                members.append(dict(role='outer', geometry=points))
                members.extend(dict(role='inner', geometry=geometry(inner)) for inner in area.inner_rings(ring))
            for part in selected:
                elements[part].append(dict(type='relation', id=area.orig_id(), tags=tags, members=members))

    header = osmium.io.Reader(str(pbf)).header()
    timestamp = header.get('osmosis_replication_timestamp') or pbf.name
    Extractor().apply_file(str(pbf), locations=True)
    for part, features in elements.items():
        if not features:
            raise RuntimeError(f'Empty PBF extract for {part}')
        if part == 'aeroway':
            (DATA / 'osm-aeroway.json').write_text(json.dumps(features, ensure_ascii=False), encoding='utf-8')
            print(f'{part}: {len(features)} ways · {timestamp}')
            continue
        payload = dict(elements=features, osm3s=dict(timestamp_osm_base=timestamp), source='Geofabrik Iraq PBF')
        if part == 'towns':
            payload['oldCityStreets'] = local_streets
            payload['buildingCells500m'] = [[x, y, n] for (x, y), n in sorted(building_cells.items())]
        write(part, payload)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('parts', nargs='*', metavar='PART')
    parser.add_argument('--pbf', type=Path, help='Use a Geofabrik Iraq extract if Overpass is unavailable')
    parser.add_argument('--endpoint', default=ENDPOINT)
    args = parser.parse_args()
    DATA.mkdir(exist_ok=True)
    parts = args.parts or SELECTORS
    allowed = (*SELECTORS, 'roads', 'towns', 'aeroway', 'vegetation') if args.pbf else SELECTORS
    if any(part not in allowed for part in parts):
        parser.error('PART must be channels, water or cover (roads, towns, aeroway and vegetation require --pbf)')
    if args.pbf:
        extract(args.pbf, parts)
    else:
        for part in parts:
            fetch(part, args.endpoint)
