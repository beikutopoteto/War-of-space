"""Extract OSM water, land cover and place names for the Shaoguan board from a Geofabrik PBF.

The public Overpass endpoint refused this client (2026-12-12), so the Guangdong extract is the source.
"""
import argparse
import json
from pathlib import Path

from geo import DATA, SIZE, lonlat, project

CHANNELS = ('river', 'canal', 'stream', 'ditch', 'drain')
COVER_LANDUSE = ('farmland', 'orchard', 'forest', 'meadow', 'grass', 'plant_nursery', 'aquaculture',
                 'residential', 'commercial', 'industrial', 'quarry', 'reservoir', 'basin')
COVER_NATURAL = ('wood', 'scrub', 'grassland', 'bare_rock', 'cliff', 'sand', 'heath')
PLACES = ('city', 'town', 'village', 'suburb', 'hamlet', 'neighbourhood', 'locality')


def extract(pbf, margin):
    import osmium

    west, south = lonlat(-margin, -margin)
    east, north = lonlat(SIZE + margin, SIZE + margin)
    out = dict(channels=[], water=[], cover=[], places=[])

    def geometry(nodes):
        return [{'lon': n.lon, 'lat': n.lat} for n in nodes if n.location.valid()]

    def nearby(points):
        return any(west <= p['lon'] <= east and south <= p['lat'] <= north for p in points)

    class Extractor(osmium.SimpleHandler):
        def node(self, node):
            if node.tags.get('place') in PLACES or node.tags.get('natural') == 'peak':
                point = dict(lon=node.lon, lat=node.lat)
                if nearby([point]):
                    x, y = project(node.lon, node.lat)
                    out['places'].append(dict(id=node.id, tags=dict(node.tags), x=round(x, 3), y=round(y, 3), **point))

        def way(self, way):
            if way.tags.get('waterway') in CHANNELS:
                points = geometry(way.nodes)
                if nearby(points):
                    out['channels'].append(dict(type='way', id=way.id, tags=dict(way.tags), geometry=points))

        def area(self, area):
            tags = dict(area.tags)
            natural, landuse = tags.get('natural'), tags.get('landuse')
            if natural in ('water', 'wetland') or landuse in ('reservoir', 'basin') or tags.get('waterway') == 'riverbank':
                part = 'water'
            elif landuse in COVER_LANDUSE or natural in COVER_NATURAL:
                part = 'cover'
            else:
                return
            rings = list(area.outer_rings())
            outlines = [geometry(ring) for ring in rings]
            if not any(nearby(points) for points in outlines):
                return
            members = []
            for ring, points in zip(rings, outlines):
                members.append(dict(role='outer', geometry=points))
                members.extend(dict(role='inner', geometry=geometry(inner)) for inner in area.inner_rings(ring))
            out[part].append(dict(type='relation', id=area.orig_id(), tags=tags, members=members))

    header = osmium.io.Reader(str(pbf)).header()
    timestamp = header.get('osmosis_replication_timestamp') or pbf.name
    Extractor().apply_file(str(pbf), locations=True)
    for part, features in out.items():
        payload = dict(elements=features, osm3s=dict(timestamp_osm_base=timestamp), source='Geofabrik Guangdong PBF')
        (DATA / f'osm-{part}.json').write_text(json.dumps(payload, ensure_ascii=False), encoding='utf-8')
        print(f'{part}: {len(features)} elements · {timestamp}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pbf', type=Path, default=DATA / 'guangdong.osm.pbf')
    parser.add_argument('--margin', type=float, default=4, help='km outside the board')
    args = parser.parse_args()
    extract(args.pbf, args.margin)
