/* Baghdad's actual town generators and geometry in Node VM, without a browser. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createContext} = require('../../terrain-check.cjs');

const id = process.argv[2] || 'baghdad';
const c = createContext();
if (!c.ctx.WOS_TERRAIN[id]) c.run(c.read('data/terrain/' + id + '.js'));
const noop = () => {};
const context = new Proxy({
  createImageData: (width, height) => ({data: new Uint8ClampedArray(width * height * 4)}),
  createRadialGradient: () => ({addColorStop: noop}),
  createLinearGradient: () => ({addColorStop: noop}),
}, {get: (target, key) => target[key] ?? noop});
c.ctx.document.createElement = () => ({getContext: () => context});
c.ctx.document.getElementById = () => ({setAttribute: noop, classList: {remove: noop, toggle: noop}});
for (const key of ['grid','starField','skyObj','fieldRocks','debrisObj','cloudObj','farPlanet','rim']) c.ctx[key] = {};
const T = c.ctx.THREE;
Object.assign(c.ctx, {
  scene: new T.Scene(), sun: new T.DirectionalLight(), ambient: new T.AmbientLight(),
  renderer: {shadowMap: {}, capabilities: {maxTextureSize: 4096, getMaxAnisotropy: () => 1}},
});
const report = c.run(`(() => {
  const district = districtPlan, town = townPlan, plans = new Map();
  const capture = generator => o => {
    const plan = generator(o);
    plans.set(o.seed, plan);
    return plan;
  };
  districtPlan = capture(district);
  townPlan = capture(town);
  groundSetup(${JSON.stringify(id)});
  const d = groundData(), map = d.objects.roads.map(r => r.points);
  const getPlan = spec => plans.get(d.meta.seed + Array.from(spec.site || spec.id)
    .reduce((n, char) => n + char.charCodeAt(0), 0));
  const records = d.objects.settlements.map(spec => ({spec, plan: getPlan(spec)}));
  const allRoads = [...map, ...records.flatMap(({plan}) => plan.roads.map(r => r.pts))];
  const length = pts => pts.slice(1).reduce((sum, point, i) => sum +
    Math.hypot(point[0]-pts[i][0], point[1]-pts[i][1]), 0);
  const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
  const riverAt = (x,y,r) => {
    const at = groundRiverAt(x,y,r);
    return Math.max(0, at.dist-at.width/2);
  };
  const bounds = points => {
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
  };
  const close = (x,y,[x0,y0,x1,y1],pad) => x >= x0-pad && x <= x1+pad && y >= y0-pad && y <= y1+pad;
  const rivers = d.water.rivers.map(r => [r,bounds(r.points)]);
  const ponds = d.water.ponds.map(p => [p,bounds(p),[...p,p[0]]]);
  const wetNear = (x,y) => Math.min(
    ...rivers.filter(([,box]) => close(x,y,box,.5)).map(([r]) => riverAt(x,y,r)),
    ...ponds.filter(([,box]) => close(x,y,box,.25))
      .map(([p,,ring]) => groundInside(x,y,p) ? 0 : groundDistance(x,y,ring)));
  const blocked = (x,y) => x < 0 || y < 0 || x >= d.meta.widthKm || y >= d.meta.heightKm ||
    !groundInside(x,y,d.display.board) || groundStandingWater(x,y,d) ||
    rivers.some(([r,box]) => close(x,y,box,.5) && riverAt(x,y,r) < .1);
  const surface = new Map(['field','urban','canal'].map(kind => [kind,
    d.surface.filter(s => s.type === kind).map(s => [s.polygon,bounds(s.polygon)])]));
  const onSurface = (p,kind) => surface.get(kind).some(([poly,box]) =>
    close(...p,box,0) && groundInside(...p,poly));
  const shapes = new Map();
  const vertices = key => {
    if (!shapes.has(key)) {
      const geo = groundShapeGeo(key);
      shapes.set(key, geo.attributes.position.count);
      geo.dispose();
    }
    return shapes.get(key);
  };
  const rows = records.map(({spec, plan}) => {
    const buildings = [...plan.buildings, ...plan.facilities],
      own = plan.roads.filter(r => !r.map), stubs = [], collectorEnds = [];
    let nearWater = 0, nearMain = 0;
    for (const r of own) {
      const points = r.pts;
      for (const [point, inward] of [[points[0],points[1]],[points.at(-1),points.at(-2)]]) {
        const [x,y] = point;
        if (x < .3 || y < .3 || x > d.meta.widthKm-.3 || y > d.meta.heightKm-.3) continue;
        if (allRoads.some(pts => pts !== points && townNear(x,y,pts,.03).d < .03)) continue;
        const hasBuilding = buildings.some(({b}) => Math.hypot(b.x-x,b.y-y) < .15);
        if (!hasBuilding) stubs.push(point);
        if (r.cls === 'col') collectorEnds.push({point,inward,r});
        const waterDist = wetNear(x,y), mainDist = Math.min(...map.map(pts => townNear(x,y,pts,.25).d));
        if (waterDist >= .05 && waterDist <= .25) nearWater++;
        if (mainDist >= .05 && mainDist <= .25) nearMain++;
      }
    }
    let gaps = 0;
    const facing = (a,b) => {
      const [x,y] = a.point, [ix,iy] = a.inward, [bx,by] = b.point;
      return ((x-ix)*(bx-x)+(y-iy)*(by-y))/(distance(a.point,a.inward)*distance(a.point,b.point)) > .985;
    };
    for (const [i,a] of collectorEnds.entries()) for (const b of collectorEnds.slice(i+1)) {
      const gap = distance(a.point,b.point);
      if (a.r !== b.r && gap >= .1 && gap <= .5 && facing(a,b) && facing(b,a)) gaps++;
    }
    const footprints = buildings.map(({b}) => [[0,0],[-1,-1],[-1,1],[1,-1],[1,1]].map(([i,j]) =>
      [b.x+i*b.hw*b.u[0]+j*b.hd*b.v[0], b.y+i*b.hw*b.u[1]+j*b.hd*b.v[1]]));
    const unsafe = footprints.filter(points => points.some(p => blocked(...p))).length;
    const visibleFields = footprints.filter(points => points.some(p =>
      onSurface(p,'field') && !onSurface(p,'urban'))).length;
    const narrowCanals = footprints.filter(points => points.some(p => onSurface(p,'canal'))).length;
    const buildingVertices = buildings.reduce((sum,p) => sum + vertices(p.key), 0);
    return {id:spec.id, center:plan.c, target:groundTownCount(spec), buildings:plan.buildings.length,
      planVertices:buildingVertices, roads:own.length, stubs:stubs.length, nearWater, nearMain, gaps,
      unsafe, visibleFields, narrowCanals,
      short:own.filter(r => length(r.pts) < .2).length, parks:plan.parks.length,
      sampleStubs:stubs.slice(0,4).map(p=>p.map(n=>+n.toFixed(3))),
      outlineSamples:spec.clip ? undefined : [...footprints.flat(), ...own.flatMap(r=>r.pts)]};
  });
  const total = rows.reduce((sum,row) => sum + row.buildings, 0);
  return {rows,total,vertices:rows.reduce((sum,r)=>sum+r.planVertices,0), forest:groundForests.length};
})()`);
console.table(report.rows.map(({center, sampleStubs, outlineSamples, ...row}) => row));
console.log({buildings:report.total, vertices:report.vertices, forest:report.forest});
if (id === 'baghdad') {
  fs.writeFileSync(path.join(__dirname,'out','town-check.json'), JSON.stringify(report,null,2) + '\n');
  assert(report.total > 0 && report.total <= 3100);
  assert(report.rows.every(r => r.buildings > 0 && r.short === 0 && r.unsafe === 0 && r.visibleFields === 0));
}
