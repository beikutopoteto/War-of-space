"""Overlay the exported map (rivers, water, ground kinds, ford, sample sites) on the imagery."""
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
                ('E 大塘丘陵', 52, 39), ('F 馬壩', 40, 30), ('G 犁市', 27, 61), ('H 水江の渡し', 51, 55)]
# 実際の町（OSM place、data/osm-places.json の name）。
PLACES = {'樟市镇': 'Zhangshi', '韶关市': 'Shaoguan', '周田镇': 'Zhoutian', '桂头镇': 'Guitou', '大塘镇': 'Datang',
          '马坝镇': 'Maba', '犁市镇': 'Lishi', '水江村': 'Shuijiang', '仁化县': 'Renhua', '丹霞街道': 'Danxia'}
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


if __name__ == '__main__':
    main()
