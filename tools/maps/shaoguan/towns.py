"""韶関の地区。座標は Esri z12 と OSM の重ね図から読んだ盤内 km。"""
from shapely import LineString, Point, Polygon, union_all, get_parts
from shapely.ops import nearest_points

from geo import project
from roads import river_bank

# 地名点、街区の向き（rad）、階級、現況の輪郭（製鉄所だけ OSM の土地利用そのもの）。
TRACES = [
    ('old', '韶関・半島旧市街', 244081622, .21, 3,
     [(37,44),(38.2,44.6),(38.4,45.5),(37.8,47.1),(37.6,48),(36,48.4),
      (34.6,48.3),(34.7,47.6),(36.5,47.3),(37,46.7)]),
    ('donghe', '韶関・東河', 244085024, .29, 2,
     [(37.6,47.6),(38.7,47.6),(39.2,46.8),(39.3,45.6),(38.3,44),
      (37.5,42.4),(36.6,41.4),(36.1,41.9),(37.4,44.3),(38.1,45.4)]),
    ('xihe', '韶関・西河', 6416739711, .08, 2,
     [(31,44.3),(32,45.6),(34,45.7),(36.9,46.5),(37.4,46),(37.2,44),
      (36,42.1),(35.7,43.7),(34.6,44.5),(32,44.7)]),
    ('maba', '馬壩', 2065888848, -.13, 2,
     [(36.3,30.3),(36.5,31.1),(35.9,32.6),(36.8,33.5),(37.5,33.3),
      (38.4,32.5),(39.8,32.3),(39.6,31.6),(38.5,31.5),(37.1,30.2)]),
    ('steel', '韶関製鉄所', None, .24, 1, None),
    ('zhangshi', '樟市', 2065840706, -.12, 0,
     [(29.95,17.22),(30.55,17.3),(31.25,17.08),(31.06,16.65),(30.48,16.68)]),
    ('zhoutian', '周田', 1685584288, .85, 1,
     [(60.1,63.34),(60,64.04),(60.68,64.56),(61.16,64.25),(60.83,63.56)]),
    ('guitou', '桂頭', 2588167291, -.66, 1,
     [(19.65,60),(19.66,61.26),(20.15,61.59),(21.22,61.13),(20.65,60.8),(20.25,60)]),
    ('daqiao', '大橋', 1685584248, -.39, 0,
     [(54.38,58.48),(54.77,58.64),(55.66,58.04),(55.25,57.7),(54.57,58.0)]),
    ('lishi', '犁市', 8328191550, -.82, 1,
     [(30.35,55.7),(30.98,55.1),(31.38,55.7),(31.21,56.85),(30.63,56.76)]),
    ('shuijiang', '水江', 2065843591, .18, 0,
     [(50.98,57.44),(51.72,57.47),(51.65,58.01),(51.14,57.97)]),
    ('datang', '大塘', 4558187049, .21, 0,
     [(47.2,41.22),(47.45,41.83),(48.75,41.92),(48.5,41.46),(47.98,41.21)]),
    ('renhua', '仁化', 5072664528, -.28, 2,
     [(51.23,75.8),(51.84,75.45),(52.32,75.58),(52.94,76.8),(53.98,77.59),
      (53.64,78.25),(52.55,77.75),(51.7,77.08)]),
    ('ruyuan', '乳源', 244081707, -.29, 2,
     [(4.21,42.64),(4.45,43.42),(5.67,43.57),(7.65,42.94),(7.33,41.68),(6,42.12),(5,42.27)]),
    ('xilian', '韶関・西聯', 8327546625, -.57, 2,
     [(29,39.14),(30.48,41.8),(32.29,42.9),(34.29,43.08),(32.27,40.86),
      (31.69,40.03),(32.79,38.45),(32.2,38.12),(30.45,39.12)]),
]


def build_towns(data, places, covers):
    nodes = {p['id']: project(p['lon'], p['lat']) for p in places}
    obj, water = data['objects'], data['water']
    data['scenery']['townRules'] = dict(roadCleanup=True, industrialBlocks=True,
                                        buildingStyle='eastAsia', coreDistrict=True,
                                        minRoad=.21, canalSetbackKm=.04, compactStreets=True)
    # 狭小な中心区画（半島旧市街）を縦貫する道は幅を細めて沿道に建物を詰める（中心区画ルール）
    for r in obj['roads']:
        if r.get('id') in ('S248（2）', '武江橋連絡路'):
            r['widthKm'] = 0.068
    # 水江の村道は OSM 未収録。北岸の谷を通り、落橋の北で G106 に接続（仮）。
    obj['roads'].append(dict(id='水江村道', type='local', points=[
        [51.23,57.66],[51.43,57.82],[51.58,58.41],[51.55,58.94],
        [51.87,59.4],[52.23,60.17],[52.2,60.75],[52.88,61.43],
        [53.63,62.44],[54.42,62.81],[55.28,63.52],[55.61,64.44],
        [56.23,65.25],[56.55,65.87],[57.458,66.163]]))
    # 府前東・中・西路と厂北大道。上下線をまとめ、S248 の節へ合わせる。
    obj['roads'].extend([
        dict(id='馬壩・府前路', type='local', points=[
            [39.194,31.894],[38.915,32.18],[38.496,32.166],[37.907,32.241],[37.23,32.32],
            [37.235,31.81],[37.718,31.702],[37.966,31.695],[38.39,31.87],[38.496,32.166]]),
        dict(id='製鉄所・厂北大道', type='local', points=[
            [40.48,34.018],[42.34,34.41],[42.416,34.488]])])
    streams = [Polygon(s['polygon']).buffer(.05) for s in data['surface'] if s['type']=='stream']
    exclusion = union_all([*streams, *(river_bank(r, .105) for r in water['rivers']),
                           *(Polygon(p).buffer(.03) for p in water['ponds']),
                           *(Polygon(s['polygon']) for s in obj['landslides']),
                           *(Point(f['x'],f['y']).buffer(f['widthKm']) for f in obj['fords'])])
    residential = [p for t,p in covers if t.get('landuse') in ('residential','commercial')]
    paved = []
    used = Polygon()
    for ident, name, node, angle, tier, trace in TRACES:
        industrial = ident == 'steel'
        if industrial:
            current = max((p for t,p in covers if t.get('name') == '韶关钢铁厂'), key=lambda p:p.area)
            center = current.representative_point().coords[0]
        else:
            center = nodes[node]
            core = Polygon(trace)
            fringe = core.buffer(.32 if tier >= 2 else .18)
            grow = .22 if tier >= 2 else .12
            current = core.union(union_all([p for p in residential if fringe.intersects(p)]).intersection(fringe)).buffer(grow)
        # 小さな切れ込みだけ整える。水面・先に確定した隣区を除き、単一の外周にする。
        free = current.buffer(.065).buffer(-.045).difference(exclusion).difference(used.buffer(.025))
        shape = max(get_parts(free), key=lambda p:p.area)
        while shape.interiors:
            a,b = nearest_points(Polygon(shape.interiors[0]).boundary, shape.exterior)
            shape = max(get_parts(shape.difference(LineString([a,b]).buffer(.02))), key=lambda p:p.area)
        ring = [[round(x,3),round(y,3)] for x,y in list(shape.simplify(.035).exterior.coords)[:-1]]
        poly = Polygon(ring)
        if not poly.is_valid or poly.intersects(used) or poly.distance(Point(center)) > .25:
            raise ValueError((ident, poly.distance(Point(center))))
        used = used.union(poly)
        layout = 'roadside' if tier < 2 and not industrial or ident == 'old' else 'grid'
        spec = dict(id=ident, name=name, x=round(center[0],3), y=round(center[1],3),
                    type='市街地', district=ident, layout=layout, tier=tier, angle=angle,
                    detail=dict(landmarks=2 if tier >= 2 else 0), count=max(10, round(poly.area * (14 if industrial else 54))), damage=0, fires=0)
        if industrial:
            spec['industrial'] = True
        else:
            spec['streetCorridors'] = True
        if ident == 'old':
            spec['landmarks'] = [dict(key='obFengcai', name='風采楼', at=[37.45, 46.04], scale=.13, vertical=1.05)]
        elif ident == 'xihe':
            spec['landmarks'] = [dict(key='obSuper', name='西河都心タワー', scale=.13, vertical=1.15)]
        elif ident == 'donghe':
            spec['landmarks'] = [dict(key='obTowerTwin', name='東河ツインタワー', scale=.13, vertical=1.15)]
        elif ident == 'maba':
            spec['landmarks'] = [dict(key='obTowerTwin', name='馬壩商業タワー', scale=.12, vertical=1.1)]
        obj['settlements'].append(spec)
        obj['districts'].append(dict(id=ident, name=name, kind='industrial' if industrial else 'urban', polygon=ring))
        paved.append(dict(id='urban-'+ident, type='urban', **{'as':'平地'}, polygon=ring))
    # 蓮花山頂の韶陽楼（Y字合流点を見下ろす韶関の象徴的楼閣）
    obj['landmarks'] = [dict(id='shaoyang', name='韶陽楼', key='obShaoyang', x=39.26, y=44.50, scale=.15, vertical=1.15, angle=.2)]
    surface = data['surface']
    index = next(i for i,s in enumerate(surface) if s['type']=='field')
    surface[index:index] = paved
