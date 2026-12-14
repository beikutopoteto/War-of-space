/* Shaoguan Ticket 5: generate decorative vegetation (street trees, courtyard/park trees,
   riverbank shrubs, field windbreaks) strictly clear of roads, buildings, water, and landslides,
   and bake scenery.vegetation into data/terrain/shaoguan.js. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createContext} = require('../../terrain-check.cjs');

const id = 'shaoguan';
const boardPath = path.resolve(__dirname, '../../../data/terrain/shaoguan.js');
const c = createContext();
const rawJs = fs.readFileSync(boardPath, 'utf8');
c.run(rawJs);
const noop = () => {};
const canvasContext = new Proxy({
  createImageData: (w, h) => ({data: new Uint8ClampedArray(w * h * 4)}),
  getImageData: (x, y, w, h) => ({data: new Uint8ClampedArray(w * h * 4)}),
  createRadialGradient: () => ({addColorStop: noop}),
  createLinearGradient: () => ({addColorStop: noop}),
}, {get: (t, k) => t[k] ?? noop});
c.ctx.document.createElement = () => ({getContext: () => canvasContext});
c.ctx.document.getElementById = () => ({appendChild: noop, setAttribute: noop, classList: {remove: noop, toggle: noop}});
c.ctx.document.querySelector = () => null;
c.ctx.document.body = c.ctx.document.getElementById();
for (const key of ['grid','starField','skyObj','fieldRocks','debrisObj','cloudObj','farPlanet','rim']) c.ctx[key] = {};
const T = c.ctx.THREE;
Object.assign(c.ctx, {
  scene: new T.Scene(), sun: new T.DirectionalLight(), ambient: new T.AmbientLight(),
  renderer: {shadowMap: {}, capabilities: {maxTextureSize: 4096, getMaxAnisotropy: () => 1}},
});
c.run(c.read('battle/ground-lod.js'));

const result = c.run(`(() => {
  op = {ground:'shaoguan', groundBridges: WOS_TERRAIN.shaoguan.objects.opBridgeSites};
  rebuildGroundRuleSet();
  const d = WOS_TERRAIN.shaoguan;
  // Temporarily clear existing vegetation so we generate fresh
  if (d.scenery) delete d.scenery.vegetation;
  const origPlan = groundPlanTowns, done = {};
  let layouts = null;
  groundPlanTowns = (...args) => { layouts = origPlan(...args); throw done; };
  try { groundSetup('shaoguan'); } catch (e) { if (e !== done) throw e; }

  const rng = townRng(d.meta.seed + 51507);
  const W = d.meta.widthKm, H = d.meta.heightKm;

  // Build spatial indexes for roads (map roads + town streets + bridges)
  const mapRoads = d.objects.roads.map(r => ({
    pts: r.points,
    half: ((r.widthKm ?? 0.10) + (r.edgeKm ?? 0.012)) / 2 + 0.014,
  }));
  const townRoads = [...layouts.values()].flatMap(t => t.roads.filter(r => !r.map).map(r => ({
    pts: r.drawPoints ?? r.pts,
    half: (r.widthKm ?? townRoadWidth(r, t.W.col, t.W.loc)) * 0.5 + 0.006,
  })));
  const allRoads = [...mapRoads, ...townRoads];
  const roadIdx = townStreetIndex(allRoads, 0.35);

  // Building footprints (including standalone landmarks)
  const bBins = new Map();
  const bKey = (x, y) => Math.floor(x / 0.5) * 65536 + Math.floor(y / 0.5);
  const addFoot = (x, y, hw, hd, ang) => {
    const b = {x, y, hw, hd, c: Math.cos(ang), s: Math.sin(ang)};
    const r = Math.hypot(hw, hd) + 0.05;
    for (let ix = Math.floor((x - r) / 0.5); ix <= Math.floor((x + r) / 0.5); ix++)
      for (let iy = Math.floor((y - r) / 0.5); iy <= Math.floor((y + r) / 0.5); iy++) {
        const k = ix * 65536 + iy;
        if (!bBins.has(k)) bBins.set(k, []);
        bBins.get(k).push(b);
      }
  };
  for (const t of layouts.values()) {
    for (const p of [...t.buildings, ...t.facilities]) addFoot(p.b.x, p.b.y, p.b.hw, p.b.hd, p.b.ang);
  }
  for (const lm of d.objects.landmarks || []) {
    addFoot(lm.x, lm.y, (lm.scale ?? 0.15) * 0.7, (lm.scale ?? 0.15) * 0.7, lm.angle ?? 0);
  }
  const hitsBuilding = (x, y, r) => {
    for (const b of bBins.get(bKey(x, y)) || []) {
      const dx = x - b.x, dy = y - b.y;
      const u = dx * b.c + dy * b.s, v = -dx * b.s + dy * b.c;
      if (Math.hypot(Math.max(0, Math.abs(u) - b.hw), Math.max(0, Math.abs(v) - b.hd)) < r + 0.012) return true;
    }
    return false;
  };

  // Exclusion polygons: ponds, streams, landslides, industrial district, forest islands
  const steel = d.objects.settlements.find(s => s.industrial);
  const exclPolys = [
    ...d.water.ponds,
    ...d.surface.filter(s => s.type === 'stream').map(s => s.polygon),
    ...d.objects.landslides.map(s => s.polygon),
    ...d.objects.forest.islands.map(f => f.polygon),
    ...(steel ? [steel.clip] : []),
  ];
  const polyBins = new Map();
  for (const poly of exclPolys) {
    const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
    for (let ix = Math.floor(Math.min(...xs)); ix <= Math.floor(Math.max(...xs)); ix++)
      for (let iy = Math.floor(Math.min(...ys)); iy <= Math.floor(Math.max(...ys)); iy++) {
        const k = ix * 65536 + iy;
        if (!polyBins.has(k)) polyBins.set(k, []);
        polyBins.get(k).push(poly);
      }
  }
  const inExcl = (x, y) => (polyBins.get(Math.floor(x) * 65536 + Math.floor(y)) || []).some(p => groundInside(x, y, p));

  // Existing placed detail plants (prevent overlap)
  const pBins = new Map();
  const nearPlant = (x, y, r) => {
    const ix = Math.floor(x / 0.25), iy = Math.floor(y / 0.25);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const p of pBins.get((ix + dx) * 65536 + (iy + dy)) || []) {
        if (Math.hypot(p.x - x, p.y - y) < p.r + r) return true;
      }
    }
    return false;
  };
  const pushPlant = (x, y, r) => {
    const k = Math.floor(x / 0.25) * 65536 + Math.floor(y / 0.25);
    if (!pBins.has(k)) pBins.set(k, []);
    pBins.get(k).push({x, y, r});
  };

  const clear = (x, y, r) => {
    if (x < 0.5 || y < 0.5 || x > W - 0.5 || y > H - 0.5) return false;
    if (inExcl(x, y) || hitsBuilding(x, y, r) || nearPlant(x, y, r)) return false;
    if (roadIdx(x, y).some(s => townSegDist(x, y, s.A, s.B) < s.road.half + r)) return false;
    for (const rv of d.water.rivers) {
      const at = groundRiverAt(x, y, rv);
      if (at.dist < at.width / 2 + r + 0.018) return false;
    }
    return true;
  };

  const trees = [], shrubs = [], dots = [];
  const counts = {street: 0, urban: 0, bankTree: 0, bankShrub: 0, windbreak: 0};
  const emit = (kind, x, y, s, r, cat, dot) => {
    const rec = [Math.round(x * 10000), Math.round(y * 10000), Math.round(s * 10000), Math.round(rng() * 628)];
    (kind === 'tree' ? trees : shrubs).push(rec);
    pushPlant(x, y, r);
    counts[cat]++;
    if (dot) dots.push([Math.round(x * 1000), Math.round(y * 1000), Math.round(r * 1000)]);
  };

  // 1. 街路樹（市街地の道路沿い）
  for (const [spec, t] of layouts) {
    if (spec.industrial) continue;
    for (const r of t.roads) {
      if (r.map) continue;
      const pts = r.drawPoints ?? r.pts;
      const rw = (r.widthKm ?? townRoadWidth(r, t.W.col, t.W.loc)) / 2;
      const step = spec.tier >= 2 ? 0.085 : 0.11;
      for (const p of townAlong(pts, 0.03, step)) {
        for (const side of [-1, 1]) {
          if (rng() > 0.68) continue;
          const off = rw + 0.026 + rng() * 0.008;
          const x = p.x - p.ty * off * side, y = p.y + p.tx * off * side;
          if (!groundInside(x, y, spec.clip)) continue;
          const s = 0.052 + rng() * 0.020;
          if (clear(x, y, 0.015)) emit('tree', x, y, s, 0.015, 'street', true);
        }
      }
    }
    // 2. 市街地内の公園・空き地の木と低木
    const xs = spec.clip.map(p => p[0]), ys = spec.clip.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const tries = Math.min(360, Math.round((x1 - x0) * (y1 - y0) * 45));
    for (let i = 0; i < tries; i++) {
      const x = x0 + rng() * (x1 - x0), y = y0 + rng() * (y1 - y0);
      if (!groundInside(x, y, spec.clip)) continue;
      if (rng() < 0.65) {
        const s = 0.054 + rng() * 0.026;
        if (clear(x, y, 0.024)) emit('tree', x, y, s, 0.024, 'urban', true);
      } else {
        const s = 0.022 + rng() * 0.014;
        if (clear(x, y, 0.016)) emit('shrub', x, y, s, 0.016, 'urban', false);
      }
    }
  }

  // 3. 河畔の低木・河畔林（武江・湞江・北江・錦江の両岸）
  for (const rv of d.water.rivers) {
    for (const p of townAlong(rv.points, 0.12, 0.11)) {
      const at = groundRiverAt(p.x, p.y, rv);
      for (const side of [-1, 1]) {
        if (rng() > 0.62) continue;
        const off = at.width / 2 + 0.045 + rng() * 0.065;
        const x = p.x - p.ty * off * side, y = p.y + p.tx * off * side;
        if (rng() < 0.42) {
          const s = 0.064 + rng() * 0.032;
          if (clear(x, y, 0.024)) emit('tree', x, y, s, 0.024, 'bankTree', true);
        } else {
          const s = 0.026 + rng() * 0.018;
          if (clear(x, y, 0.016)) emit('shrub', x, y, s, 0.016, 'bankShrub', false);
        }
      }
    }
  }

  // 4. 水田・畑の縁の防風林（4〜7本の短い列）
  const fields = d.surface.filter(s => s.type === 'field');
  for (const f of fields) {
    if (rng() > 0.32) continue;
    const poly = f.polygon;
    if (poly.length < 3) continue;
    const ei = Math.floor(rng() * poly.length);
    const a = poly[ei], b = poly[(ei + 1) % poly.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.25) continue;
    const n = Math.min(7, Math.max(4, Math.floor(len / 0.055)));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      const x = a[0] + (b[0] - a[0]) * t + (rng() - 0.5) * 0.006;
      const y = a[1] + (b[1] - a[1]) * t + (rng() - 0.5) * 0.006;
      const s = 0.056 + rng() * 0.022;
      if (clear(x, y, 0.024)) emit('tree', x, y, s, 0.024, 'windbreak', true);
    }
  }

  // Verify 0 intrusions against all roads and buildings
  let roadHits = 0, bldHits = 0;
  for (const [mx, my] of [...trees, ...shrubs]) {
    const x = mx / 10000, y = my / 10000;
    if (roadIdx(x, y).some(s => townSegDist(x, y, s.A, s.B) < s.road.half)) roadHits++;
    if (hitsBuilding(x, y, 0)) bldHits++;
  }
  return {
    vegetation: {plants: {obTreeBroad: trees, obUnder: shrubs}, dots},
    stats: {trees: trees.length, shrubs: shrubs.length, dots: dots.length, counts, roadHits, bldHits},
  };
})()`);

assert.equal(result.stats.roadHits, 0, 'road intrusion');
assert.equal(result.stats.bldHits, 0, 'building intrusion');

// Inject scenery.vegetation cleanly into data/terrain/shaoguan.js (idempotent)
const vegTagStart = '/*veg*/', vegTagEnd = '/*/veg*/';
let cleaned = rawJs;
const vs = cleaned.indexOf(vegTagStart), ve = cleaned.indexOf(vegTagEnd);
if (vs >= 0 && ve > vs) cleaned = cleaned.slice(0, vs) + cleaned.slice(ve + vegTagEnd.length);
const retMarker = '  return {meta,height,water,display,scenery,';
const idx = cleaned.indexOf(retMarker);
assert(idx >= 0, 'return marker not found');
const vegLine = `${vegTagStart}  scenery.vegetation=${JSON.stringify(result.vegetation)};\n${vegTagEnd}`;
fs.writeFileSync(boardPath, cleaned.slice(0, idx) + vegLine + cleaned.slice(idx));
console.log(JSON.stringify(result.stats, null, 2));
