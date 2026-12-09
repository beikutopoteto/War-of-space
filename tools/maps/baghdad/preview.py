"""Overlay the exported map on the imagery in the same kilometre projection."""
import argparse
import json

import matplotlib
matplotlib.use('Agg')
from matplotlib import pyplot as plt
from matplotlib.collections import LineCollection, PolyCollection
from matplotlib.lines import Line2D
from matplotlib.patches import Patch
from PIL import Image
from shapely.geometry import Point
import numpy as np

from geo import DATA, OUT, SIZE, project
from road_shape import RiverLine

COLORS = {
    'field': '#83bd6e', 'pale': '#eee0ae', 'reed': '#e6ad4e', 'sand': '#e3a46c',
    'wood': '#2b8b62', 'water': '#56cfff', 'canal': '#b2e6f5', 'river': '#3c94ff',
}
LANDMARKS = [
    ('Taji', 44.265, 33.530), ('Abu Ghraib', 44.097, 33.305),
    ('Baghdad airport', 44.235, 33.262), ('Mahmudiyah', 44.406, 33.067),
    ('Baghdad', 44.401, 33.328), ('Fallujah edge', 43.872, 33.352),
]
ROAD_COLORS = {'main': '#ffce62', 'local': '#ff806d', 'bridge': '#6cfff5', 'ford': '#f3f2ff'}


def draw(axis, design, image, bounds, detail=False):
    axis.imshow(image, extent=(0, SIZE, 0, SIZE), interpolation='nearest')
    terrain = design['terrain']
    cells = np.array(terrain['cells']).reshape(terrain['rows'], terrain['cols'])
    rgba = np.zeros((*cells.shape, 4))
    for code, kind in [('D', 'sand'), ('S', 'reed')]:
        rgba[cells == code] = matplotlib.colors.to_rgba(COLORS[kind], .48 if detail else .40)
    axis.imshow(rgba, extent=(0, SIZE, 0, SIZE), origin='lower', interpolation='nearest')

    for kind in ('field', 'pale', 'canal', 'wood', 'water'):
        if kind == 'water':
            rings = design['water']['ponds']
        elif kind == 'wood':
            rings = [patch['polygon'] for patch in design['objects']['forest']['islands']]
        else:
            rings = [surface['polygon'] for surface in design['surface'] if surface['type'] == kind]
        axis.add_collection(PolyCollection(rings, facecolor=COLORS[kind],
                            edgecolor=COLORS[kind] if kind in ('canal', 'water', 'wood') else 'none',
                            linewidth=.22, alpha=.36 if kind == 'field' else .75))
    for river in design['water']['rivers']:
        coords = np.array(river['points'])
        segments = np.stack((coords[:-1], coords[1:]), axis=1)
        width = np.array(river['widths'])
        scale = 13 if detail else 6.9
        axis.add_collection(LineCollection(segments, colors=COLORS['river'],
                            linewidths=np.maximum(.5, (width[1:] + width[:-1]) / 2 * scale)))
    west, east, south, north = bounds
    for label, lon, lat in LANDMARKS:
        x, y = project(lon, lat)
        if west + 1 < x < east - 1 and south + 1 < y < north - 1:
            axis.plot(x, y, marker='o', color='#fff9e8', markeredgecolor='#252822', markersize=4)
            axis.annotate(label, (x, y), xytext=(5, 4), textcoords='offset points', color='white',
                          fontsize=8, bbox=dict(facecolor='#202a29', alpha=.84, pad=2, edgecolor='none'))
    if detail:
        axis.annotate('Al-Ridwaniyah Lake', (34.82, 26.79), xytext=(-18, -15),
                      textcoords='offset points', ha='right', color='white', fontsize=8,
                      arrowprops=dict(arrowstyle='-', color='white', linewidth=.7),
                      bbox=dict(facecolor='#202a29', alpha=.84, pad=2, edgecolor='none'))
    axis.set(xlim=(west, east), ylim=(south, north), xlabel='East (km)', ylabel='North (km)', aspect='equal')
    axis.set_xticks(np.arange(west, east + .1, 4 if detail else 10))
    axis.set_yticks(np.arange(south, north + .1, 4 if detail else 10))
    axis.grid(color='white', alpha=.19, linewidth=.45)


def draw_roads(axis, design, image, bounds, detail=False, bridge_axes=False):
    axis.imshow(image, extent=(0, SIZE, 0, SIZE), interpolation='nearest')
    axis.add_collection(PolyCollection(design['water']['ponds'], facecolor='#2391eb',
                                       edgecolor='none', alpha=.5))
    axis.add_collection(PolyCollection([s['polygon'] for s in design['surface'] if s['type'] == 'canal'],
                                       facecolor=COLORS['canal'], edgecolor='none', alpha=.55))
    axis.add_collection(LineCollection([r['points'] for r in design['water']['rivers']],
                                      colors='#57aaff', linewidths=1.05, alpha=.74))
    for kind in ('local', 'main'):
        lines = [road['points'] for road in design['objects']['roads'] if road['type'] == kind]
        width = 1.1 if kind == 'local' else 1.8
        axis.add_collection(LineCollection(lines, colors='#221c19', linewidths=width + .9,
                                          capstyle='round', joinstyle='round', alpha=.8))
        axis.add_collection(LineCollection(lines, colors=ROAD_COLORS[kind], linewidths=width,
                                          capstyle='round', joinstyle='round'))
    if bridge_axes:
        rivers = {river['id']: RiverLine(river) for river in design['water']['rivers']}
        spans = []
        for bridge in design['objects']['bridges']:
            x, y = bridge['x'], bridge['y']
            _, width, (nx, ny) = rivers[bridge['river']].at(Point(x, y))
            half = max(.45, width/2 + .2)
            spans.append([(x - nx*half, y - ny*half), (x + nx*half, y + ny*half)])
        axis.add_collection(LineCollection(spans, colors=ROAD_COLORS['bridge'], linewidths=2.4, zorder=4))
    for key, kind, marker in [('bridges', 'bridge', 'D'), ('fords', 'ford', 's')]:
        crossings = design['objects'][key]
        if key == 'bridges' and bridge_axes:
            continue
        axis.scatter([b['x'] for b in crossings], [b['y'] for b in crossings],
                     s=27 if detail else 18, marker=marker, edgecolor='#1a262c',
                     linewidth=.7, color=ROAD_COLORS[kind], zorder=4)
    west, east, south, north = bounds
    for label, lon, lat in [*LANDMARKS, ('Radwaniyah', 44.205, 33.201)]:
        x, y = project(lon, lat)
        if west + 1 < x < east - 1 and south + 1 < y < north - 1:
            axis.annotate(label, (x, y), xytext=(5, 6), textcoords='offset points', color='white',
                          fontsize=8, bbox=dict(facecolor='#202a29', alpha=.88, pad=2, edgecolor='none'))
    axis.set(xlim=(west, east), ylim=(south, north), xlabel='East (km)', ylabel='North (km)', aspect='equal')
    axis.set_xticks(np.arange(west, east + .1, 5 if detail else 10))
    axis.set_yticks(np.arange(south, north + .1, 5 if detail else 10))
    axis.grid(color='white', alpha=.19, linewidth=.45)


def road_preview(design, image):
    fig, (overview, detail) = plt.subplots(1, 2, figsize=(15, 9), width_ratios=[1.22, 1])
    fig.suptitle('Baghdad road network', x=.055, ha='left', y=.971, fontsize=22, weight='bold')
    draw_roads(overview, design, image, (0, SIZE, 0, SIZE))
    draw_roads(detail, design, image, (35, 60, 30, 55), detail=True)
    overview.set_title('80 × 80 km board', loc='left', fontsize=11)
    detail.set_title('Airport, Baghdad and the Tigris bridges', loc='left', fontsize=11)
    overview.add_patch(plt.Rectangle((35, 30), 25, 25, fill=False, edgecolor='white',
                                     linewidth=.85, linestyle=(0, (4, 4))))
    legend = [
        Line2D([], [], color=ROAD_COLORS['main'], lw=2, label='Main road'),
        Line2D([], [], color=ROAD_COLORS['local'], lw=2, label='Collector road'),
        Line2D([], [], color='#57aaff', lw=2, label='River / broad channel'),
        Line2D([], [], linestyle='none', marker='D', markerfacecolor=ROAD_COLORS['bridge'],
               markeredgecolor='#1a262c', label='Bridge'),
    ]
    if design['objects']['fords']:
        legend.append(Line2D([], [], linestyle='none', marker='s', markerfacecolor=ROAD_COLORS['ford'],
                             markeredgecolor='#1a262c', label='Ford'))
    fig.legend(handles=legend, loc='lower left', bbox_to_anchor=(.05, .066),
               frameon=False, ncol=len(legend), fontsize=10)
    fig.text(.055, .042, 'Imagery: Esri World Imagery and contributors  |  Roads and water: © OpenStreetMap contributors, ODbL',
             fontsize=8, color='#454748')
    fig.subplots_adjust(left=.055, right=.985, bottom=.15, top=.91, wspace=.13)
    target = OUT / 'baghdad-roads-overlay.png'
    fig.savefig(target, dpi=150)
    plt.close(fig)
    print(target)

    fig, axes = plt.subplots(2, 2, figsize=(15, 9))
    panels = [
        ('Peace Pontoon Bridge', (67, 75, 7, 15)),
        ('Tarmiyah Bridge north of Taji', (47, 55, 72, 79)),
        ('Main Outfall and the north–south collector', (23, 33, 37, 47)),
        ('Jadriya and the central Baghdad bridges', (44, 55, 31, 42)),
    ]
    for axis, (title, bounds) in zip(axes.flat, panels):
        draw_roads(axis, design, image, bounds, detail=True, bridge_axes=True)
        axis.set_title(title, loc='left', fontsize=12)
    fig.suptitle('Baghdad bridge approaches and banks', y=.975, fontsize=19, weight='bold')
    fig.legend(handles=[*legend[:3], Line2D([], [], color=ROAD_COLORS['bridge'], lw=2, label='Bridge span')],
               loc='lower center', bbox_to_anchor=(.5, .042), frameon=False, ncol=4)
    fig.text(.5, .025, 'Imagery: Esri World Imagery and contributors  |  Roads and water: © OpenStreetMap contributors, ODbL',
             ha='center', fontsize=8)
    fig.subplots_adjust(left=.065, right=.97, bottom=.15, top=.90, hspace=.32, wspace=.13)
    target = OUT / 'baghdad-road-details.png'
    fig.savefig(target, dpi=150)
    plt.close(fig)
    print(target)


def terrain_preview(design, image):
    fig, (overview, detail) = plt.subplots(1, 2, figsize=(15, 9.3), width_ratios=[1.55, 1])
    fig.suptitle('Baghdad terrain  |  Mesopotamia', x=.055, ha='left', y=.978, fontsize=21, weight='bold')
    draw(overview, design, image, (0, SIZE, 0, SIZE))
    draw(detail, design, image, (24, 48, 20, 44), detail=True)
    overview.set_title('80 × 80 km board', loc='left', fontsize=11)
    detail.set_title('Radwaniyah and airport vicinity', loc='left', fontsize=11)
    overview.add_patch(plt.Rectangle((24, 20), 24, 24, fill=False, edgecolor='white',
                                      linewidth=.8, linestyle=(0, (4, 4))))
    keys = [Line2D([], [], color=COLORS['river'], lw=2, label='River / broad channel'),
            Line2D([], [], color=COLORS['canal'], lw=2, label='Narrow channel'),
            Patch(color=COLORS['water'], label='Standing water'),
            Patch(color=COLORS['wood'], label='Wood / grove'),
            Patch(color=COLORS['field'], label='Cropland'),
            Patch(color=COLORS['reed'], label='Marsh cell'),
            Patch(color=COLORS['sand'], label='Desert cell')]
    if any(entry['type'] == 'pale' for entry in design['surface']):
        keys.append(Patch(color=COLORS['pale'], label='Pale ground'))
    fig.legend(handles=keys, loc='lower left', bbox_to_anchor=(.05, .055),
               frameon=False, ncol=4, fontsize=9, columnspacing=1.7)
    fig.text(.055, .046, 'Plain cells use the imagery background. Cropland and pale ground are plain surfaces.',
             fontsize=8, color='#454748')
    fig.text(.055, .024, 'Imagery: Esri World Imagery and contributors  •  Vectors: © OpenStreetMap contributors, ODbL',
             fontsize=8, color='#454748')
    fig.subplots_adjust(left=.055, right=.98, bottom=.174, top=.922, wspace=.14)
    target = OUT / 'baghdad-overlay.png'
    fig.savefig(target, dpi=150)
    plt.close(fig)
    print(target)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--roads', action='store_true', help='Draw the main and collector roads and their crossings')
    args = parser.parse_args()
    design = json.loads((OUT / 'design.json').read_text(encoding='utf-8'))
    with Image.open(DATA / 'sat_km.png') as image:
        (road_preview if args.roads else terrain_preview)(design, image)
