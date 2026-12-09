"""Plot the exported town boundaries, damage and R4 against Esri imagery."""
import json

import matplotlib
matplotlib.use('Agg')
from matplotlib import pyplot as plt
from matplotlib.collections import LineCollection, PolyCollection
from matplotlib.lines import Line2D
from matplotlib.patches import Patch, Rectangle
from PIL import Image
from shapely.geometry import MultiPoint

from geo import DATA, OUT, SIZE
from hires import TOWN_BOUNDS
from towns import RING_ID

LABELS = {
    'rusafa': ('A · Rusafa', (56.3, 44.2)),
    'karkh': ('B · Karkh', (43.7, 40.5)),
    'taji': ('C · Taji', (37.1, 60)),
    'abu-ghraib': ('D · Abu Ghraib', (29.8, 38.2)),
    'mahmudiyah': ('E · Mahmudiyah', (49.4, 9.2)),
    'baghdad-airport': ('F · Baghdad Airport', (30.8, 32.2)),
    'dora': ('Dora', (47.3, 28.6)),
    'dora-refinery': ('Dora Refinery', (55.8, 32.5)),
    'mushahidah': ('Al-Mushahidah', (34.7, 71)),
    'tarmiyah': ('Tarmiyah', (51.4, 76.6)),
    'yusufiyah': ('Yusufiyah', (37, 12.6)),
}
COLORS = {'grid':'#73d9ff', 'organic':'#ceadff', 'roadside':'#f5d16a',
          'industry':'#f4a9de', 'airport':'#7cf0b6'}
DAMAGE = {0:'#ffffff', 1:'#ff6554', 2:'#dd3bff'}
WEST, SOUTH, EAST, NORTH = TOWN_BOUNDS
DETAIL = (WEST, EAST, SOUTH, NORTH)


def draw(ax, bounds, design, sources, small_outlines, image, detail=None):
    ax.imshow(image, extent=(0, SIZE, 0, SIZE), interpolation='nearest')
    if detail is not None:
        ax.imshow(detail, extent=DETAIL, interpolation='nearest')
    objects = design['objects']
    ax.add_collection(LineCollection([r['points'] for r in objects['roads'] if r['id'] != RING_ID],
                                     colors='#ffdf9b', linewidths=.62, alpha=.74))
    ring = next(r['points'] for r in objects['roads'] if r['id'] == RING_ID)
    districts = {d['id']:d['polygon'] for d in objects['districts']}
    xmin,xmax,ymin,ymax = bounds
    for s in objects['settlements']:
        ident, x, y = s['id'], s['x'], s['y']
        if not (xmin <= x <= xmax and ymin <= y <= ymax):
            continue
        category = 'airport' if 'airfield' in s.get('facilities',[]) else 'industry' if s.get('industrial') else s['layout']
        color = COLORS[category]
        outline = DAMAGE[s['damage']]
        polygon = districts.get(ident) or small_outlines.get(ident)
        if polygon:
            ax.add_collection(PolyCollection([polygon], facecolors=color, linewidths=0, alpha=.28, zorder=3))
            for part in s.get('parts', []):
                ax.add_collection(PolyCollection([part['polygon']], facecolors=COLORS[part['layout']],
                                                 linewidths=0, alpha=.58, zorder=3))
            ax.plot(*zip(*[*polygon, polygon[0]]), c=outline, lw=1, zorder=4)
            if sources['footprints'][ident].get('growthKm2', 0) > 1:
                current = sources['footprints'][ident]['current']
                ax.add_collection(LineCollection([p + [p[0]] for p in current],
                    colors='#e3f4ff', linewidths=.65, linestyles='dashed', zorder=4))
        else:
            ax.scatter(x, y, s=46, c=color, edgecolors=outline, zorder=6)
        label, position = LABELS[ident]
        ax.annotate(label, (x,y), xytext=position, color='white', fontsize=7.7,
                    bbox=dict(facecolor='#182524', edgecolor='none', alpha=.9, pad=2.3),
                    arrowprops=dict(arrowstyle='-',color=outline,lw=.65), zorder=8)
    ax.plot(*zip(*ring), c='#141a19', lw=3, zorder=5)
    ax.plot(*zip(*ring), c='#f9a12b', lw=1.7, zorder=6)
    for x,y in sources['ring']['joints'].values():
        ax.scatter(x,y,s=20,c='#fff3b8',edgecolors='#5b3708',zorder=7)
    ax.set(xlim=(xmin,xmax),ylim=(ymin,ymax),aspect='equal',xlabel='East (km)',ylabel='North (km)')
    ax.grid(color='white',alpha=.20,lw=.5)


def main():
    design = json.loads((OUT/'design.json').read_text())
    sources = json.loads((OUT/'town-source.json').read_text())
    audit = OUT/'town-check.json'
    small_outlines = {}
    if audit.exists():
        for row in json.loads(audit.read_text())['rows']:
            samples = row.get('outlineSamples')
            if samples:
                small_outlines[row['id']] = list(MultiPoint(samples).convex_hull.exterior.coords)[:-1]
    img = Image.open(DATA/'sat_km.png')
    fine_path = DATA/'sat-towns-z13.png'
    fine = Image.open(fine_path) if fine_path.exists() else None
    fig, (overview, detail) = plt.subplots(1,2,figsize=(15,9),gridspec_kw={'width_ratios':[1,1.25]})
    fig.suptitle('Baghdad · Towns and the western R4 arc in 2099', x=.067, y=.956, ha='left',
                 fontsize=22, fontweight='bold')
    draw(overview, (0,SIZE,0,SIZE), design, sources, small_outlines, img)
    x0,x1,y0,y1 = DETAIL
    overview.add_patch(Rectangle((x0,y0),x1-x0,y1-y0,fill=False,ls=':',lw=.8,ec='#fff3b8'))
    draw(detail, DETAIL, design, sources, small_outlines, img, fine)
    overview.set_title('80 × 80 km board · north up',loc='left')
    detail.set_title('Urban area and road junctions',loc='left')
    handles = [Patch(facecolor=c,label=name) for c,name in zip(COLORS.values(),
                ['District grid','Organic','Roadside','Industrial grid','Airport precinct'])]
    handles += [Line2D([],[],c='#9d9d9d',label='Damage 0 (white)'),Line2D([],[],c=DAMAGE[1],label='Damage 1'),
                Line2D([],[],c='#757575',ls='--',label='2026 edge at growth sites'),
                Line2D([],[],c='#f9a12b',lw=2,label='2099 R4 arc')]
    fig.legend(handles=handles,loc='lower center',bbox_to_anchor=(.5,.065),ncol=5,frameon=False,fontsize=9)
    fig.text(.067,.040,'Sources: Esri World Imagery · © OpenStreetMap contributors, ODbL '
             '(Geofabrik Iraq, 5 Dec 2026).  2099 footprints are scenario design.',fontsize=8)
    fig.subplots_adjust(left=.065,right=.985,bottom=.16,top=.90,wspace=.18)
    fig.savefig(OUT/'baghdad-towns-overlay.png',dpi=150)
    plt.close(fig)


if __name__ == '__main__':
    main()
