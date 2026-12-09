/* Baghdad road and river checks using the existing game rules in Node VM. */
const assert = require('node:assert/strict');
const {createContext, checkTerrain} = require('../../terrain-check.cjs');

const c = createContext();
c.run(c.read('data/terrain/baghdad.js'));
const terrain = c.ctx.WOS_TERRAIN.baghdad;
const bridges = checkTerrain(c, 'baghdad', terrain, {pairs: [], sections: ['bridges']});
assert.equal(bridges.summary.不合格, 0, JSON.stringify(bridges.issues));
console.log('terrain-check bridge locations:', bridges.summary);

const result = c.run(`(() => {
  op = {ground:'baghdad'};
  groundTerrainId = null;
  rebuildGroundRuleSet();
  const d = groundData(), pass = (x,y) => groundPass(x,y,'vehicle');
  const {widthKm, heightKm} = d.meta;
  let roadSamples = 0;
  const blockedSamples = [];
  for (const road of d.objects.roads) {
    const blocked = [];
    for (let i = 1; i < road.points.length; i++) {
      const [ax, ay] = road.points[i-1], [bx, by] = road.points[i];
      const steps = Math.ceil(Math.hypot(bx-ax, by-ay) / .05);
      for (let j = 0; j < steps + Number(i === road.points.length-1); j++) {
        const x = ax + (bx-ax)*j/steps, y = ay + (by-ay)*j/steps;
        if (x <= 0 || y <= 0 || x >= widthKm || y >= heightKm) continue;
        roadSamples++;
        if (!pass(x,y)) blocked.push([+x.toFixed(3),+y.toFixed(3)]);
      }
    }
    if (blocked.length) blockedSamples.push({road:road.id, count:blocked.length, points:blocked.slice(0,8)});
  }
  const bridgeCentersPass = d.objects.bridges.filter(b => pass(b.x,b.y)).length;
  const tigris = d.water.rivers.find(r => r.id === 'tigris');
  const away = tigris.points.filter(([x,y]) => x>0 && x<widthKm && y>0 && y<heightKm &&
    d.objects.bridges.every(b => b.river !== 'tigris' || Math.hypot(x-b.x,y-b.y) >= .9));
  const riverCentersBlocked = away.filter(([x,y]) => !pass(x,y)).length;
  return {roadSamples, blockedSamples, bridgeCentersPass, riverCentersBlocked, riverCentersTested:away.length};
})()`);
console.log(JSON.stringify(result));
assert.equal(result.bridgeCentersPass, terrain.objects.bridges.length);
assert.equal(result.riverCentersBlocked, result.riverCentersTested);
assert.equal(result.blockedSamples.length, 0, 'Some roads have impassable points');
