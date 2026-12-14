/* Shaoguan's actual town generators and geometry in Node VM, without a browser. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createContext} = require('../../terrain-check.cjs');

const id = 'shaoguan';
const c = createContext();
if (!c.ctx.WOS_TERRAIN[id]) c.run(c.read('data/terrain/' + id + '.js'));
const noop = () => {};
const context = new Proxy({
  createImageData: (width, height) => ({data: new Uint8ClampedArray(width * height * 4)}),
  createRadialGradient: () => ({addColorStop: noop}),
  createLinearGradient: () => ({addColorStop: noop}),
}, {get: (target, key) => target[key] ?? noop});
c.ctx.document.createElement = () => ({getContext: () => context});
c.ctx.document.getElementById = () => ({appendChild: noop, setAttribute: noop, classList: {remove: noop, toggle: noop}});
c.ctx.document.querySelector = () => null;
c.ctx.document.body = c.ctx.document.getElementById();
for (const key of ['grid','starField','skyObj','fieldRocks','debrisObj','cloudObj','farPlanet','rim']) c.ctx[key] = {};
const T = c.ctx.THREE;
Object.assign(c.ctx, {
  scene: new T.Scene(), sun: new T.DirectionalLight(), ambient: new T.AmbientLight(),
  renderer: {shadowMap: {}, capabilities: {maxTextureSize: 4096, getMaxAnisotropy: () => 1}},
});
const report = c.run(`(() => {
  // 地形描画の直前に、ゲームの実寸を使った地区ごとの計画を受け取る。
  op={ground:'shaoguan',groundBridges:WOS_TERRAIN.shaoguan.objects.opBridgeSites};
  rebuildGroundRuleSet();
  const original = groundPlanTowns, done = {};
  let plans;
  groundPlanTowns = (...args) => { plans = original(...args); throw done; };
  try { groundSetup(${JSON.stringify(id)}); } catch (e) { if(e !== done) throw e; }
  const d = groundData(), map = d.objects.roads.map(r => r.points);
  const records = Array.from(plans, ([spec,plan]) => ({spec,plan}));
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
    const footprints = buildings.map(({b}) => [[-1,-1],[-1,1],[1,1],[1,-1]].map(([i,j]) =>
      [b.x+i*b.hw*b.u[0]+j*b.hd*b.v[0], b.y+i*b.hw*b.u[1]+j*b.hd*b.v[1]]));
    const streets = own.map(r => ({points:r.drawPoints??r.pts, width:r.widthKm ??
      townRoadWidth(r,plan.W.col,plan.W.loc)*(r.cls==='col'?.72:.68)}));
    return {id:spec.id, buildings:buildings.length, roads:own.length, stubs:stubs.length,
      nearWater, nearMain, gaps, short:own.filter(r => length(r.pts) < .2).length,
      footprints, streets, ends:stubs};
  });
  return {rows,total:rows.reduce((sum,row) => sum + row.buildings, 0)};
})()`);
fs.mkdirSync(path.join(__dirname,'out'),{recursive:true});
fs.writeFileSync(path.join(__dirname,'out','town-check.json'), JSON.stringify(report));
console.table(report.rows.map(({footprints, streets, ends, ...row}) => row));
console.log({buildings:report.total});
assert(report.rows.every(r => r.buildings && !r.short && !r.stubs && !r.gaps));
