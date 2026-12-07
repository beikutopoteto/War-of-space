"""Download OSM water, wetland and land-cover geometry through Overpass."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from geo import DATA, SIZE, lonlat

ENDPOINT = 'https://overpass-api.de/api/interpreter'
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

    def geometry(nodes):
        return [{'lon': n.lon, 'lat': n.lat} for n in nodes if n.location.valid()]

    def nearby(points):
        return any(west <= p['lon'] <= east and south <= p['lat'] <= north for p in points)

    class Extractor(osmium.SimpleHandler):
        def way(self, way):
            if 'channels' not in elements or way.tags.get('waterway') not in (
                    'river', 'canal', 'stream', 'ditch', 'drain'):
                return
            points = geometry(way.nodes)
            if nearby(points):
                elements['channels'].append(dict(type='way', id=way.id,
                                                  tags=dict(way.tags), geometry=points))

        def area(self, area):
            tags = dict(area.tags)
            natural, landuse = tags.get('natural'), tags.get('landuse')
            if natural in ('water', 'wetland') or landuse in ('reservoir', 'basin', 'salt_pond'):
                part = 'water'
            elif natural == 'wood' or landuse in ('farmland', 'orchard', 'forest'):
                part = 'cover'
            else:
                return
            if part not in elements:
                return
            rings = list(area.outer_rings())
            outlines = [geometry(ring) for ring in rings]
            if not any(nearby(points) for points in outlines):
                return
            members = []
            for ring, points in zip(rings, outlines):
                members.append(dict(role='outer', geometry=points))
                members.extend(dict(role='inner', geometry=geometry(inner)) for inner in area.inner_rings(ring))
            elements[part].append(dict(type='relation', id=area.orig_id(), tags=tags, members=members))

    header = osmium.io.Reader(str(pbf)).header()
    timestamp = header.get('osmosis_replication_timestamp') or pbf.name
    Extractor().apply_file(str(pbf), locations=True)
    for part, features in elements.items():
        if not features:
            raise RuntimeError(f'Empty PBF extract for {part}')
        write(part, dict(elements=features, osm3s=dict(timestamp_osm_base=timestamp),
                         source='Geofabrik Iraq PBF'))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('parts', nargs='*', metavar='PART')
    parser.add_argument('--pbf', type=Path, help='Use a Geofabrik Iraq extract if Overpass is unavailable')
    parser.add_argument('--endpoint', default=ENDPOINT)
    args = parser.parse_args()
    DATA.mkdir(exist_ok=True)
    parts = args.parts or SELECTORS
    if any(part not in SELECTORS for part in parts):
        parser.error('PART must be channels, water or cover')
    if args.pbf:
        extract(args.pbf, parts)
    else:
        for part in parts:
            fetch(part, args.endpoint)
