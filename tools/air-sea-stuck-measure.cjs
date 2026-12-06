// node tools/air-sea-stuck-measure.cjs [scenario ...]
// SECONDS=180 SEED=1 SPEEDS=4,8. Simulated real seconds, or until the battle ends.
// --probe seeds reproducible shore and flight states. BASE_REF=HEAD uses the revision's ground scripts.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');
const { openGame, ROOT } = require('./browser.cjs');

const probe = process.argv.includes("--probe");
const scenarios = process.argv.slice(2).filter(arg => arg !== "--probe");
const seconds = Number(process.env.SECONDS || 180);
const seed = Number(process.env.SEED || 1);
const speeds = (process.env.SPEEDS || '4,8').split(',').map(Number);
const baseRef = process.env.BASE_REF;
const shotDir = process.env.SHOTS === '1' ? path.join(ROOT, '.shots', 'air-sea-stuck') : null;

function start({ scenario, multiple, seed, probe }) {
  let rng = seed >>> 0;
  Math.random = () => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return rng / 4294967296;
  };
  const id = scenario === 'drill' ? 'baikonur' : scenario;
  const operation = OPS.find(o => o.id === id);
  if (!operation?.ground) throw new Error('Unknown ground operation: ' + scenario);
  operation.npcSeed = seed;
  WOS_OPT.story = false;
  autoMode = false;
  WOS.start({ op: id, tutorial: scenario === 'drill', fleets: operation.quick });
  if (talking) endTalk();
  endDeploy();
  if (!groundSpeeds.includes(multiple)) throw new Error('Unsupported ground speed: ' + multiple);
  setSpeed(multiple);

  const actions = [], episodes = [], histories = new Map(), units = new Set();
  const waterVisits = [], wetUnits = new Map();
  const data = groundData();
  const position = p => [groundMapX(p.x), groundMapY(p.z)].map(x => +x.toFixed(3));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) / GROUND_SCALE;
  const team = f => f.team === 1 ? 'enemy' : f.ally ? 'ally' : 'player';
  const airborne = f => groundFlyingAircraft(f) || groundWasFlying(f) || !!f.groundDrone;
  const present = f => f.alive && !f.embarked && !groundAbsent(f);
  const wet = f => {
    const x = groundMapX(f.pos.x), y = groundMapY(f.pos.z);
    return groundInside(x, y, data.water.sea) || data.water.ponds.some(p => groundInside(x, y, p));
  };
  const describe = f => ({
    order: f.order?.type ?? null, target: f.order?.target?.name ?? f.groundAirSquad?.target?.name ?? null,
    destination: f.order?.dest ? position(f.order.dest) : null, band: f.band, bandTo: f.bandTo ?? null,
    air: f.groundAirState ?? null, patrol: !!f.groundAirPatrol, stance: f.stance,
    phases: f.groundAirSquad?.bodies.map(b => b.phase) ?? null,
    drone: f.groundDrone?.mission?.type ?? null,
    rout: f.groundRout ?? null, supplyTrip: !!f.groundSupplyTrip, unloading: !!f.groundUnloading
  });
  const close = (record, now) => {
    if (!record.event) return;
    record.event.end = +now.toFixed(2);
    record.event.seconds = +(now - record.since).toFixed(2);
    record.event.endState = record.state;
  };
  let waterSeconds = 0, lastSample = gameSec, lastWaterSample = gameSec, frameNumber = 0;
  function sampleWater() {
    waterSeconds += (gameSec - lastWaterSample) * wetUnits.size;
    lastWaterSample = gameSec;
    for (const [f, visit] of wetUnits) {
      visit.seconds = +(gameSec - visit.since).toFixed(2);
      if (!present(f) || airborne(f) || !wet(f)) {
        visit.endState = describe(f);
        wetUnits.delete(f);
      }
    }
    for (const f of fleets) {
      if (!present(f) || f.groundKind === 'sea' || airborne(f) || groundScriptDescending(f) ||
          wetUnits.has(f) || !wet(f)) continue;
      const visit = { team: team(f), name: f.name, unitKind: f.groundKind, since: gameSec,
        at: position(f.pos), seconds: 0, startState: describe(f) };
      waterVisits.push(visit);
      wetUnits.set(f, visit);
    }
  }
  function sample() {
    lastSample = gameSec;
    const active = new Set();
    for (const f of fleets) {
      if (!present(f)) continue;
      units.add(f);
      const air = airborne(f);
      if (f.groundKind === 'sea' || f.groundApproach || groundScriptDescending(f)) continue;
      const height = (f.pos.y - groundSurfaceHeight(f.pos.x, f.pos.z)) / GROUND_SCALE;
      const inWater = wetUnits.has(f);
      // The forced approach case also checks prolonged flight at dive clearance (240 m).
      const lowLimit = probe && groundFlyingAircraft(f) ? .3 : .1;
      const low = air && height <= lowLimit && !f.groundWasLanding && f.bandTo !== 'ground' &&
        !['return', 'base'].includes(f.groundAirState) && !groundTrainingEnemy(f);
      if (!inWater && !low) continue;
      active.add(f);
      const kind = inWater ? 'water' : 'air';
      let record = histories.get(f);
      if (!record || record.kind !== kind || distance(record.anchor, f.pos) > (inWater ? .025 : 2)) {
        if (record) close(record, gameSec);
        record = { kind, anchor: f.pos.clone(), since: gameSec, initial: describe(f),
          at: position(f.pos), minHeight: Infinity, maxHeight: -Infinity };
        histories.set(f, record);
      }
      record.state = describe(f);
      record.minHeight = Math.min(record.minHeight, height);
      record.maxHeight = Math.max(record.maxHeight, height);
      if (!record.event && gameSec - record.since + 1e-8 >= (inWater ? 20 : 30)) {
        record.event = { kind, team: team(f),
          name: f.name, unitKind: f.groundKind, start: +record.since.toFixed(2), at: record.at,
          startState: record.initial, detectedState: record.state };
        episodes.push(record.event);
      }
      if (record.event) {
        record.event.heightKm = [record.minHeight, record.maxHeight].map(h => +h.toFixed(3));
        close(record, gameSec);
      }
    }
    for (const [f, record] of histories) if (!active.has(f)) {
      close(record, gameSec);
      histories.delete(f);
    }
  }

  if (probe) {
    // Seed a stale move leg at the shore, another unit already in water,
    // and an attack run aimed at the junction of two airspace boundaries.
    let coast;
    const cell = data.meta.cellKm;
    for (let y = cell / 2; !coast && y < data.meta.heightKm; y += cell) {
      for (let x = cell / 2; x < data.meta.widthKm; x += cell) {
        if (groundPass(x, y, 'vehicle') && groundPass(x, y - cell, 'sea')) {
          coast = [groundPoint(x, y), groundPoint(x, y - cell)];
          break;
        }
      }
    }
    const [shore, wet] = coast;
    const [mover, stranded, commander] = fleets.filter(f => f.team === 0 && !f.ally &&
      !f.embarked && groundMoveKind(f) === 'vehicle').concat(fleets.filter(f => f.team === 0 &&
      !f.ally && !f.embarked && groundMoveKind(f) === 'infantry'));
    for (const [f, p] of [[mover, shore], [stranded, wet], [commander, shore]]) {
      groundClearOrders(f);
      f.pos.copy(p);
    }
    mover.order = { type: 'move', dest: wet, path: { points: [shore, wet], atIndex: 1, s: 0, L: shore.distanceTo(wet) } };
    order(commander, { type: 'move', dest: wet });
    actions.push({ type: 'move command into water', unit: commander.name, destination: commander.order ? position(commander.order.dest) : null });
    const attacker = fleets.find(f => f.team === 0 && f.groundKind === 'attack');
    const target = fleets.find(f => f.team === 1 && !groundFlyingAircraft(f));
    const space = groundAirEngagementSpace(groundPoint(18, 18), groundRulesFor(attacker).airCombat.sectorKm);
    const aim = new THREE.Vector3(space.minX + .04, 0, space.maxZ - .04);
    attacker.groundAirState = null;
    attacker.groundAirTransit = null;
    attacker.band = 'low';
    attacker.pos.copy(space.center);
    attacker.pos.y = groundSurfaceHeight(attacker.pos.x, attacker.pos.z) + .24 * GROUND_SCALE;
    attacker.groundAirSquad = null;
    const track = groundAirSquadTrack(attacker);
    track.target = target;
    track.aim = aim;
    track.engagementSpace = space;
    window.airSeaProbe = { attacker, target, aim, space, mover };
    actions.push({ type: 'attack with no approach corridor', unit: attacker.name, destination: position(aim) });
  }

  const ship = fleets.find(groundLandingShip);
  if (ship) {
    let nearest = null;
    const cell = data.meta.cellKm;
    for (let y = cell / 2; y < data.meta.heightKm; y += cell) {
      for (let x = cell / 2; x < data.meta.widthKm; x += cell) {
        const pos = groundPoint(x, y), km = distance(pos, ship.pos);
        if ((!nearest || km < nearest.km) && groundCoastCells({ pos }).length) {
          const path = groundPath(ship.pos, pos, 'sea');
          if (path) nearest = { pos, km };
        }
      }
    }
    if (nearest) {
      order(ship, { type: 'move', dest: nearest.pos });
      actions.push({ type: 'sail to beach', destination: position(nearest.pos), accepted: !!ship.order });
    }
  }
  if (!probe && id === 'gulfWar3') {
    const coastal = fleets.filter(f => f.team === 0 && !f.ally && !groundFlyingAircraft(f));
    for (const [i, f] of coastal.entries()) {
      const dest = groundPoint(56 + (i % 3) * .4, 62 + Math.floor(i / 3) * .4);
      order(f, { type: 'move', dest });
      actions.push({ type: 'move to port', unit: f.name, destination: position(dest), accepted: !!f.order });
    }
  }
  let landingAttempted = false;
  const originalStep = step, originalSeen = groundSeenBy;
  const probeSeen = (team, target) => target === window.airSeaProbe.target || originalSeen(team, target);
  step = dt => {
    if (probe) {
      const { attacker, target, aim, space } = window.airSeaProbe;
      // Keep the target at the corner without changing the operation's terrain.
      target.pos.copy(aim);
      target.pos.y = groundHeight(aim.x, aim.z);
      groundSeenBy = probeSeen;
      attacker.order = { type: 'attack', target };
      const track = attacker.groundAirSquad;
      if (track.target === target) {
        track.engagementSpace = space;
        for (const b of track.bodies) b.engagementSpace = space;
      }
    }
    originalStep(dt);
    sampleWater();
    if (ship?.alive && !landingAttempted && groundCoastCells(ship).length && (!ship.order || over)) {
      landingAttempted = true;
      actions.push({ type: 'land', gameSec, accepted: groundLandCommand([ship]) });
    }
    if (gameSec - lastSample >= .25 - 1e-8 || over) sample();
  };
  sampleWater();
  sample();
  window.airSeaMeasure = (frames, limit) => {
    for (let i = 0; i < frames && frameNumber * .025 < limit - 1e-8 && !over; i++) {
      if (talking) endTalk();
      if (speed !== multiple) setSpeed(multiple);
      frameNumber++;
      advanceGroundFrame(.025, Infinity);
    }
    return { scenario, multiple, seed, realSec: frameNumber * .025, gameSec: +gameSec.toFixed(2), over: !!over,
      units: units.size, airStuck: episodes.filter(e => e.kind === 'air').length,
      waterSeconds: +waterSeconds.toFixed(2), waterStuck: episodes.filter(e => e.kind === 'water').length,
      episodes, waterVisits, actions };
  };
}

async function main() {
  assert.ok(Number.isFinite(seconds) && seconds > 0 && Number.isInteger(seed));
  for (const scenario of scenarios.length ? scenarios : probe ? ['gulfWar3'] : ['gulfWar3', 'drill', 'groundExercise2']) {
    for (const multiple of speeds) {
      const { browser, page, errors } = await openGame({ width: 1600, height: 900 });
      try {
        if (baseRef) {
          await page.route(/\/battle\/(ground[^/]*|terrain)\.js$/, route => {
            const file = new URL(route.request().url()).pathname.split('/').at(-1);
            const body = execFileSync('git', ['show', baseRef + ':battle/' + file], { cwd: ROOT, encoding: 'utf8' });
            return route.fulfill({ body, contentType: 'application/javascript' });
          });
          await page.reload();
        }
        await page.evaluate(async () => {
          const raf = requestAnimationFrame.bind(window);
          window.requestAnimationFrame = callback => callback.name === 'frame' ? 0 : raf(callback);
          await new Promise(raf);
        });
        await page.evaluate(start, { scenario, multiple, seed, probe });
        let result;
        do {
          result = await page.evaluate(limit => window.airSeaMeasure(100, limit), seconds);
          assert.deepEqual(errors, []);
        } while (result.realSec < seconds - 1e-8 && !result.over);
        if (shotDir && probe && multiple === 8) {
          await fs.mkdir(shotDir, { recursive: true });
          for (const subject of ['air', 'shore']) {
            await page.evaluate(async subject => {
              const { attacker, mover } = window.airSeaProbe;
              const f = subject === 'air' ? attacker : mover;
              camAnim = null;
              controls.target.copy(f.pos);
              camera.position.copy(f.pos).add(new THREE.Vector3(18, 25, 34));
              controls.update();
              await new Promise(requestAnimationFrame);
              drawFrame(performance.now(), .1, .1, 0);
              await new Promise(requestAnimationFrame);
            }, subject);
            const file = path.join(shotDir, [scenario, baseRef ? 'before' : 'after', subject].join('-') + '.png');
            await page.screenshot({ path: file });
            assert.deepEqual(errors, []);
          }
        }
        console.log(JSON.stringify(result));
      } finally {
        await browser.close();
      }
    }
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
