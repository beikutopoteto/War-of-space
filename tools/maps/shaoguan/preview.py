"""Overlay the exported map on the imagery: ground kinds (shaoguan-overlay.png) and roads and bridges (shaoguan-roads-overlay.png)."""
import json

import matplotlib
matplotlib.use('Agg')
from matplotlib import pyplot as plt
from matplotlib.collections import LineCollection, PolyCollection
from matplotlib.lines import Line2D
from matplotlib.patches import Patch
from PIL import Image
import numpy as np
from shapely.geometry import LineString

from geo import DATA, OUT, SIZE, project

COLORS = {
    'mountain': '#d9a35b', 'marsh': '#c35ee8', 'field': '#f4e27a', 'open': '#f2f0e0', 'forest': '#20d07a',
    'redrock': '#ff5a3c', 'water': '#56cfff', 'stream': '#9fe3f5', 'river': '#3c94ff',
}
# 作戦説明の見本（tools/maps/briefing-sample-shaoguan.cjs）の拠点（盤 km）。
SAMPLE_SITES = [('A 樟市', 40, 17), ('B 韶関・主橋', 38, 46), ('C 周田の浅瀬', 62, 64), ('D 桂頭橋', 22, 60),
                ('E 大橋丘陵', 60, 58), ('F 馬壩', 40, 30), ('G 犁市', 27, 61), ('H 水江の渡し', 51, 55)]
# 実際の町（OSM place、data/osm-places.json の name）。
PLACES = {'樟市镇': 'Zhangshi', '韶关市': 'Shaoguan', '周田镇': 'Zhoutian', '桂头镇': 'Guitou', '大塘镇': 'Datang',
          '大桥镇': 'Daqiao', '马坝镇': 'Maba', '犁市镇': 'Lishi', '水江村': 'Shuijiang', '仁化县': 'Renhua', '丹霞街道': 'Danxia'}
plt.rcParams['font.family'] = ['Hiragino Sans', 'Arial Unicode MS', 'sans-serif']


def places():
    items = json.loads((DATA / 'osm-places.json').read_text(encoding='utf-8'))['elements']
    out = {}
    for p in items:
        name = p['tags'].get('name')
        if name in PLACES and name not in out:
            out[name] = (PLACES[name], p['x'], p['y'])
    return list(out.values())


def draw(axis, design, image, bounds, detail=False):
    axis.imshow(image, extent=(0, SIZE, 0, SIZE), interpolation='bilinear')
    t = design['terrain']
    cells = np.array(t['cells']).reshape(t['rows'], t['cols'])
    rgba = np.zeros((*cells.shape, 4))
    rgba[cells == 'M'] = matplotlib.colors.to_rgba(COLORS['mountain'], .32)
    rgba[cells == 'S'] = matplotlib.colors.to_rgba(COLORS['marsh'], .62)
    axis.imshow(rgba, extent=(0, SIZE, 0, SIZE), origin='lower', interpolation='nearest')
    surf = design['surface']
    for kind, key, alpha in [('field', 'field', .22), ('grass', 'open', .16), ('redrock', 'redrock', .7), ('stream', 'stream', .9)]:
        rings = [s['polygon'] for s in surf if s['type'] == kind and not s.get('cellPalette')]
        axis.add_collection(PolyCollection(rings, facecolor=COLORS[key], edgecolor=COLORS[key] if kind != 'stream' else 'none',
                                           linewidth=.25, alpha=alpha))
    axis.add_collection(PolyCollection([i['polygon'] for i in design['objects']['forest']['islands']],
                                       facecolor=COLORS['forest'], edgecolor='#0a5a30', linewidth=.3, alpha=.55))
    axis.add_collection(PolyCollection(design['water']['ponds'], facecolor=COLORS['water'], edgecolor='none', alpha=.85))
    river_polys = []
    for river in design['water']['rivers']:
        pts, w = river['points'], river['widths']
        river_polys += [list(LineString([a, b]).buffer((wa + wb) / 4, cap_style='round', quad_segs=3).exterior.coords)
                        for a, b, wa, wb in zip(pts, pts[1:], w, w[1:])]
    axis.add_collection(PolyCollection(river_polys, facecolor=COLORS['river'], edgecolor='none', alpha=.95))
    for f in design['objects']['fords']:
        axis.plot(f['x'], f['y'], marker='s', markersize=9 if detail else 6, color='white', markeredgecolor='#102030', zorder=6)
        axis.annotate(f"浅瀬 {f['id']}", (f['x'], f['y']), xytext=(6, -12), textcoords='offset points', color='white', fontsize=8,
                      bbox=dict(facecolor='#0d2a3a', alpha=.85, pad=1.5, edgecolor='none'), zorder=7)
    west, east, south, north = bounds
    for label, x, y in SAMPLE_SITES:
        if west < x < east and south < y < north:
            axis.plot(x, y, marker='o', markersize=8, markerfacecolor='none', markeredgecolor='#ff9a3c', markeredgewidth=1.6, zorder=6)
            axis.annotate(label, (x, y), xytext=(6, 5), textcoords='offset points', color='#ffd9b0', fontsize=8,
                          bbox=dict(facecolor='#3a2410', alpha=.8, pad=1.5, edgecolor='none'), zorder=7)
    for label, x, y in places():
        if west < x < east and south < y < north:
            axis.plot(x, y, marker='o', markersize=3.5, color='white', markeredgecolor='#222', zorder=6)
            axis.annotate(label, (x, y), xytext=(4, -10), textcoords='offset points', color='white', fontsize=7,
                          bbox=dict(facecolor='#202a29', alpha=.75, pad=1, edgecolor='none'), zorder=6)
    axis.set(xlim=(west, east), ylim=(south, north), aspect='equal')
    step = 4 if detail else 10
    axis.set_xticks(np.arange(west, east + .1, step))
    axis.set_yticks(np.arange(south, north + .1, step))
    axis.grid(color='white', alpha=.18, linewidth=.45)


def main():
    design = json.loads((OUT / 'design.json').read_text(encoding='utf-8'))
    with Image.open(DATA / 'sat_km.png') as image:
        image = image.convert('RGB')
        fig, (overview, detail) = plt.subplots(1, 2, figsize=(16, 9.4), width_ratios=[1, 1])
        fig.suptitle('韶関（shaoguan）作業票1・2: 地形と地面の種類', x=.04, ha='left', y=.975, fontsize=19, weight='bold')
        draw(overview, design, image, (0, SIZE, 0, SIZE))
        draw(detail, design, image, (28, 56, 38, 66), detail=True)
        overview.set_title('80 × 80 km（北が上、目盛り km）', loc='left', fontsize=11)
        detail.set_title('Y 字の合流点と水江・湞江（28〜56, 38〜66 km）', loc='left', fontsize=11)
        overview.add_patch(plt.Rectangle((28, 38), 28, 28, fill=False, edgecolor='white', linewidth=.9, linestyle=(0, (4, 4))))
        keys = [Line2D([], [], color=COLORS['river'], lw=3, label='川（増水の幅）'),
                Line2D([], [], color=COLORS['stream'], lw=2, label='小川・水路（見た目だけ）'),
                Patch(color=COLORS['water'], label='池・溜池'),
                Patch(color=COLORS['mountain'], alpha=.5, label='山岳セル'),
                Patch(color=COLORS['marsh'], alpha=.7, label='沼地セル（浸水した水田）'),
                Patch(color=COLORS['field'], alpha=.5, label='水田（地表）'),
                Patch(color=COLORS['open'], alpha=.5, label='開けた地面（地表）'),
                Patch(color=COLORS['forest'], alpha=.6, label='遮蔽の森'),
                Patch(color=COLORS['redrock'], alpha=.7, label='丹霞の赤い岩'),
                Line2D([], [], linestyle='none', marker='s', markerfacecolor='white', markeredgecolor='#102030', label='浅瀬'),
                Line2D([], [], linestyle='none', marker='o', markerfacecolor='none', markeredgecolor='#ff9a3c', label='見本の拠点'),
                Line2D([], [], linestyle='none', marker='o', markerfacecolor='white', markeredgecolor='#222', label='実際の町（OSM）')]
        fig.legend(handles=keys, loc='lower left', bbox_to_anchor=(.04, .02), frameon=False, ncol=6, fontsize=9)
        fig.text(.04, .005, '衛星写真: Esri World Imagery  |  川・水面・土地利用・地名: © OpenStreetMap contributors, ODbL  |  標高: AWS Terrain Tiles',
                 fontsize=7.5, color='#454748')
        fig.subplots_adjust(left=.04, right=.985, bottom=.12, top=.92, wspace=.1)
        target = OUT / 'shaoguan-overlay.png'
        fig.savefig(target, dpi=140)
        plt.close(fig)
        print(target)


def draw_roads(axis, design, image, bounds, osm, detail=False):
    """作業票3: OSM の道（細い白）と、選んだ道路・橋・落ちた橋・爆破できる橋・山崩れ。"""
    axis.imshow(image, extent=(0, SIZE, 0, SIZE), interpolation='bilinear')
    axis.add_collection(LineCollection(osm, colors='white', linewidths=.35, alpha=.45))
    river_polys = []
    for river in design['water']['rivers']:
        pts, w = river['points'], river['widths']
        river_polys += [list(LineString([a, b]).buffer((wa + wb) / 4, cap_style='round', quad_segs=3).exterior.coords)
                        for a, b, wa, wb in zip(pts, pts[1:], w, w[1:])]
    axis.add_collection(PolyCollection(river_polys, facecolor=COLORS['river'], edgecolor='none', alpha=.8))
    o = design['objects']
    axis.add_collection(PolyCollection([s['polygon'] for s in o['landslides']], facecolor='#c0603a', edgecolor='#ffd0a0', linewidth=.8, zorder=5))
    for road in o['roads']:
        p = np.array(road['points'])
        axis.plot(p[:, 0], p[:, 1], color='#ff3b30' if road['type'] == 'main' else '#ffd60a', lw=2.2 if detail else 1.4, zorder=4)
    ms = 1.5 if detail else 1
    for b in o['bridges']:
        axis.plot(b['x'], b['y'], 's', ms=7 * ms, color='#39ff7a', markeredgecolor='#0b3', zorder=6)
    for b in o['opBridgeSites']:
        axis.plot(*b['at'], 'D', ms=8 * ms, color='#ff9f0a', markeredgecolor='#3a2000', zorder=7)
        axis.annotate(b['id'], b['at'], xytext=(6, 4), textcoords='offset points', color='#ffd9b0', fontsize=9, weight='bold', zorder=8,
                      bbox=dict(facecolor='#3a2410', alpha=.85, pad=1.2, edgecolor='none'))
    for b in o['brokenBridges']:
        axis.plot(b['x'], b['y'], 'x', ms=8 * ms, mew=2.2, color='#ff4fd8', zorder=7)
    for f in o['fords']:
        axis.plot(f['x'], f['y'], '^', ms=8 * ms, color='white', markeredgecolor='#102030', zorder=7)
        axis.annotate(f['id'], (f['x'], f['y']), xytext=(6, -12), textcoords='offset points', color='white', fontsize=9, zorder=8,
                      bbox=dict(facecolor='#0d2a3a', alpha=.85, pad=1.2, edgecolor='none'))
    west, east, south, north = bounds
    for label, x, y in places():
        if west < x < east and south < y < north:
            axis.annotate(label, (x, y), xytext=(4, -10), textcoords='offset points', color='white', fontsize=7,
                          bbox=dict(facecolor='#202a29', alpha=.7, pad=1, edgecolor='none'), zorder=6)
    axis.set(xlim=(west, east), ylim=(south, north), aspect='equal')
    step = 2 if detail else 10
    axis.set_xticks(np.arange(west, east + .1, step))
    axis.set_yticks(np.arange(south, north + .1, step))
    axis.grid(color='white', alpha=.18, linewidth=.45)


def main_roads():
    design = json.loads((OUT / 'design.json').read_text(encoding='utf-8'))
    ways = json.loads((DATA / 'osm-roads.json').read_text(encoding='utf-8'))['elements']
    osm = [[project(n['lon'], n['lat']) for n in w['geometry']] for w in ways if 'highway' in w['tags']]
    with Image.open(DATA / 'sat_km.png') as image:
        image = image.convert('RGB')
        fig, axes = plt.subplots(1, 3, figsize=(22, 8.6), width_ratios=[1.25, 1, 1])
        fig.suptitle('韶関（shaoguan）作業票3: 主な道路と橋', x=.03, ha='left', y=.975, fontsize=19, weight='bold')
        draw_roads(axes[0], design, image, (0, SIZE, 0, SIZE), osm)
        draw_roads(axes[1], design, image, (33, 41, 40, 50), osm, detail=True)
        draw_roads(axes[2], design, image, (15, 25, 56, 66), osm, detail=True)
        axes[0].set_title('80 × 80 km（北が上、目盛り km）', loc='left', fontsize=11)
        axes[1].set_title('合流点・B の組（33〜41, 40〜50 km）', loc='left', fontsize=11)
        axes[2].set_title('桂頭 D（15〜25, 56〜66 km）', loc='left', fontsize=11)
        keys = [Line2D([], [], color='#ff3b30', lw=2, label='幹線（高速・国道）'),
                Line2D([], [], color='#ffd60a', lw=2, label='集散路（省道・連絡路）'),
                Line2D([], [], color='white', lw=1, alpha=.6, label='OSM の道（作業票3の元）'),
                Line2D([], [], linestyle='none', marker='s', color='#39ff7a', label='通れる橋（静的）'),
                Line2D([], [], linestyle='none', marker='D', color='#ff9f0a', label='爆破できる橋（op.groundBridges）'),
                Line2D([], [], linestyle='none', marker='x', mew=2, color='#ff4fd8', label='作戦前に落ちた橋（印だけ）'),
                Line2D([], [], linestyle='none', marker='^', color='white', markeredgecolor='#102030', label='浅瀬'),
                Patch(color='#c0603a', label='山崩れ（山岳・赤土）')]
        fig.legend(handles=keys, loc='lower left', bbox_to_anchor=(.03, .02), frameon=False, ncol=8, fontsize=9)
        fig.text(.03, .005, '衛星写真: Esri World Imagery  |  道路・川: © OpenStreetMap contributors, ODbL', fontsize=7.5, color='#454748')
        fig.subplots_adjust(left=.03, right=.99, bottom=.12, top=.91, wspace=.12)
        target = OUT / 'shaoguan-roads-overlay.png'
        fig.savefig(target, dpi=130)
        plt.close(fig)
        print(target)


if __name__ == '__main__':
    main()
    main_roads()
