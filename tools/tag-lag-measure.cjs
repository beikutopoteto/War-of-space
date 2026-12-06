// node tools/tag-lag-measure.cjs [run-name]
// TAG_LAG_SOURCE_DIR selects a saved set of original battle/ or data/ scripts.
// TAG_LAG_SCENARIOS=drill,gulfWar3,denali TAG_LAG_SECONDS=180 TAG_LAG_SPEEDS=1,4,8 TAG_LAG_SHOTS=1
// The clock is driven in 25 ms increments. The usual draw skipping still runs,
// with a fixed draw cost and no wall-clock step budget so runs can be compared.
// Rasterization is bypassed during measurement. Optional shots use the real renderer.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { gzip } = require('node:zlib');
const { promisify } = require('node:util');
const { openGame, ROOT } = require('./browser.cjs');

const runs = (process.env.TAG_LAG_SCENARIOS || 'drill,gulfWar3,denali').split(',');
const seconds = Number(process.env.TAG_LAG_SECONDS || 180);
const speeds = (process.env.TAG_LAG_SPEEDS || '1,4,8').split(',').map(Number);
const name = process.argv[2] || 'current';
const out = path.join(ROOT, 'test-results', 'tag-lag', name);
const shots = process.env.TAG_LAG_SHOTS === '1';
const sourceDir = process.env.TAG_LAG_SOURCE_DIR;

function startRun({ scenario, multiple, shot }) {
  const drill = scenario === 'drill';
  const id = drill ? 'baikonur' : scenario;
  const operation = OPS.find(o => o.id === id);
  if (!operation) throw new Error('Unknown operation: ' + id);
  function random(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }
  Math.random = random(1);
  WOS_OPT.story = false;
  WOS.start({ op: id, tutorial: drill, fleets: operation.quick });
  if (talking) endTalk();
  endDeploy();
  setSpeed(multiple);
  // The space HUD caps speed at 4. Exercise 8× through the same frame loop.
  if (!op.ground) speed = multiple;
  camAnim = null;
  const view = op.view || {};
  const [x, z] = view.target || [0, 24];
  controls.target.set(x, 0, z);
  camera.position.copy(controls.target).addScaledVector(
    new THREE.Vector3(...(view.dir || [.3, .4, .87])).normalize(), view.dist || 190);
  controls.update();

  const own = kind => fleets.find(f => f.team === 0 && f.groundKind === kind && !f.ally && !f.embarked);
  const infantry = own('infantry'), apc = own('apc');
  const actions = [];
  const attempt = (at, action, run) => actions.push({ at, action, run, done: false });
  if (drill) {
    attempt(0, 'board', () => groundBoardCommand([infantry], apc));
    attempt(24, 'transport', () => apc.groundPassenger &&
      (order(apc, { type: 'move', dest: groundPoint(16, 28) }), !!apc.order));
    attempt(72, 'unload', () => groundUnloadCommand([apc]) > 0);
    attempt(0, 'tank move', () => {
      const tank = own('vehicle');
      order(tank, { type: 'move', dest: groundPoint(22, 26) });
      return !!tank.order;
    });
    attempt(65, 'tank turn', () => {
      const tank = own('vehicle');
      order(tank, { type: 'move', dest: groundPoint(10, 25) });
      return !!tank.order;
    });
  }
  if (!op.ground) {
    const patrol = fleets.find(f => f.team === 0 && !f.ally && !f.fixed);
    const dest = patrol.pos.clone().add(new THREE.Vector3(25, 0, 8));
    order(patrol, { type: 'move', dest });
  }

  const draw = drawFrame;
  const advance = advanceGroundFrame;
  const render = renderer.render;
  const visualRandom = random(42);
  if (!op.ground) time = 0;
  let clock = last = 0, rows = [], draws = 0, shotReady = false;
  const history = new WeakMap(), point = new THREE.Vector3(), direction = new THREE.Vector3();
  const shipPoints = new Map();
  const writeShip = drawShip;
  drawShip = (...args) => {
    const [unit, ship, , , , visible = true] = args;
    writeShip(...args);
    if (visible) {
      if (!shipPoints.has(unit)) shipPoints.set(unit, []);
      const matrix = o3.matrix.elements;
      shipPoints.get(unit).push([matrix[12], matrix[14], Math.hypot(ship.off.x, ship.off.z)]);
    }
  };
  renderer.render = () => {};
  advanceGroundFrame = elapsed => advance(elapsed, Infinity);
  drawFrame = (...args) => {
    shipPoints.clear();
    const rng = Math.random;
    if (!op.ground) Math.random = visualRandom;
    try { draw(...args); } finally { Math.random = rng; }
    draws++;
    const displaySec = op.ground && groundDrawMix < 1
      ? groundDrawStepStart + (gameSec - groundDrawStepStart) * groundDrawMix : gameSec;
    for (const f of [...fleets, ...wings]) {
      if (!f.alive || f.embarked || thrOff(f) || !f.el || f.el.classList.contains('lost')) continue;
      const model = f.groundModel;
      const anchor = op.ground ? groundDisplayPosition(f) : f.pos;
      const form = model?.userData.formation;
      let bodies = shipPoints.get(f) || [], plannedRadius = 0, yawTrace = null;
      if (model?.visible) {
        if (form) {
          const pose = model.userData.pose;
          model.updateWorldMatrix(true, true);
          if (drill && f.team === 0 && f.groundKind === 'vehicle') yawTrace = [];
          bodies = form.bodies.flatMap((body, i) => {
            const mesh = body.visible ? body : pose?.move[i]?.find(m => m.visible);
            if (yawTrace) {
              if (mesh) direction.set(0, 0, 1).transformDirection(mesh.matrixWorld);
              yawTrace.push(mesh ? Math.atan2(direction.x, direction.z) : null);
            }
            if (!mesh) return [];
            point.setFromMatrixPosition(mesh.matrixWorld);
            return [[point.x, point.z]];
          });
          const layout = groundLayouts(f, form.spec)[groundFormationState(f)];
          plannedRadius = Math.max(0, ...layout.map(p => layout.march
            ? Math.hypot(p.s - layout.L / 2, p.lat) : Math.hypot(p.x, p.z)));
        } else {
          model.getWorldPosition(point);
          bodies = [[point.x, point.z]];
        }
      } else if (!op.ground && f.kind === 'wing' && shown(f)) {
        bodies = f.ships.map(s => [s.pos.x, s.pos.z, Math.hypot(s.off.x, s.off.z)]);
      }
      if (!bodies.length) continue;
      const x = bodies.reduce((sum, p) => sum + p[0], 0) / bodies.length;
      const z = bodies.reduce((sum, p) => sum + p[1], 0) / bodies.length;
      const previous = history.get(f);
      history.set(f, { x: anchor.x, z: anchor.z, gameSec, displaySec, draws });
      const dx = anchor.x - (previous?.x ?? anchor.x), dz = anchor.z - (previous?.z ?? anchor.z);
      const motion = Math.hypot(dx, dz);
      // Space uses the same 4 world units/km convention as the operation scenery.
      const scale = op.ground ? GROUND_SCALE : 4;
      const distance = Math.hypot(x - anchor.x, z - anchor.z) / scale;
      const radius = Math.max(...bodies.map(([bx, bz]) => Math.hypot(bx - x, bz - z))) / scale;
      plannedRadius = Math.max(plannedRadius, ...bodies.map(p => p[2] || 0)) / scale;
      const threshold = Math.max(.25, 1.5 * Math.max(radius, plannedRadius));
      const state = f.groundUnloading || (previous?.embarked && !f.embarked) ? 'unload' : f.groundBuilding ? 'bridge' :
        f.groundApproach ? 'approach' : f.bandTo ? 'altitude' : f.groundAirState ? 'air:' + f.groundAirState :
        f.groundAirSquad?.target ? 'air:attack' :
        f.groundDrone?.mission ? 'drone:' + f.groundDrone.mission.type :
        f.order?.type ?? (f.fireTarget || f.state === 'attack' ? 'attack' : motion > 1e-5 ? 'move' : 'idle');
      const continuous = previous?.draws === draws - 1;
      const elapsed = continuous ? gameSec - previous.gameSec : 0;
      const displayElapsed = continuous ? displaySec - previous.displaySec : 0;
      const kmPerSec = displayElapsed > 1e-8 ? motion / scale / displayElapsed : 0;
      const labelVisible = f.el.style.visibility === 'visible';
      rows.push([draws, gameSec, f.id, f.name, f.groundKind || f.type || f.kind, state, kmPerSec,
        distance, threshold, labelVisible, anchor.x / scale, anchor.z / scale, x / scale, z / scale, elapsed, args[1], yawTrace]);
    }
    for (const f of fleets) if (f.embarked) history.set(f, { embarked: true });
  };
  window.tagLag = {
    batch(count, until) {
      for (let i = 0; i < count && gameSec < until - 1e-8 && !over; i++) {
        if (talking) endTalk();
        if (op.ground && speed !== multiple) setSpeed(multiple);
        for (const a of actions) if (!a.done && gameSec >= a.at && a.run()) a.done = true;
        groundDrawCost = 0;
        frame(clock += 25);
        if (shot && !shotReady && gameSec >= 35.94 - 1e-8) break;
      }
      const batch = rows;
      rows = [];
      return { rows: batch, gameSec, draws, over, takeShot: shot && !shotReady && gameSec >= 35.94 - 1e-8,
        actions: actions.map(({ action, done }) => [action, done]) };
    },
    shot() {
      shotReady = true;
      const f = fleets.find(unit => unit.name === '共和国 先遣第1 斥候中隊');
      if (!f?.groundModel?.visible) return false;
      const target = groundDisplayPosition(f).clone().add(new THREE.Vector3(14, 0, 15));
      const oldTarget = controls.target.clone(), oldCamera = camera.position.clone();
      controls.target.copy(target);
      camera.position.copy(target).add(new THREE.Vector3(0, 50, 27));
      controls.update();
      camera.updateMatrixWorld();
      render.call(renderer, scene, camera);
      drawFleetLabels();
      window.tagLag.restoreCamera = () => {
        controls.target.copy(oldTarget);
        camera.position.copy(oldCamera);
        controls.update();
      };
      return true;
    }
  };
}

function summarize(rows) {
  const groups = new Map();
  function add(key, row, episode) {
    if (!groups.has(key)) groups.set(key, { distances: [], aboveSec: 0, longestSec: 0, aboveFrames: 0, max: null });
    const group = groups.get(key);
    group.distances.push(row[7]);
    if (!group.max || row[7] > group.max[7]) group.max = row;
    if (row[7] > row[8]) {
      group.aboveSec += episode.delta;
      group.aboveFrames++;
      group.longestSec = Math.max(group.longestSec, episode.duration);
      if (episode.viewDuration !== undefined) {
        group.longestViewSec = Math.max(group.longestViewSec || 0, episode.viewDuration);
      }
    }
  }
  const episodes = new Map();
  for (const row of rows) {
    const [frame, , id, , kind, state, speed, distance, threshold, visible, , , , , elapsed, viewElapsed] = row;
    const band = speed < .001 ? 'stopped' : speed < .1 ? '<0.1' : speed < .5 ? '0.1–0.5' : '≥0.5';
    const key = [kind, state, band].join('/');
    const entry = episodes.get(id);
    const continuous = entry?.frame === frame - 1 && entry.above && distance > threshold;
    const delta = continuous ? elapsed : 0;
    const duration = continuous ? entry.duration + delta : 0;
    const viewDuration = continuous ? entry.viewDuration + viewElapsed : 0;
    const binDuration = continuous && entry.key === key ? entry.binDuration + delta : 0;
    const visibleDuration = continuous && entry.visible && visible ? entry.visibleDuration + delta : 0;
    episodes.set(id, { frame, key, above: distance > threshold, duration, viewDuration, binDuration, visible, visibleDuration });
    add('all', row, { delta, duration, viewDuration });
    if (visible) add('visible', row, { delta: entry?.visible ? delta : 0, duration: visibleDuration });
    add(key, row, { delta, duration: binDuration });
  }
  return Object.fromEntries([...groups].map(([key, group]) => {
    const { distances, max, ...stats } = group;
    distances.sort((a, b) => a - b);
    return [key, { ...stats, samples: distances.length, maxKm: max[7],
      p99Km: distances[Math.ceil(distances.length * .99) - 1],
      worst: { gameSec: max[1], name: max[3], state: max[5], kmPerSec: max[6], thresholdKm: max[8] } }];
  }));
}

async function main() {
  assert.ok(/^[\w-]+$/.test(name) && Number.isFinite(seconds) && seconds > 0);
  assert.ok(speeds.every(multiple => [1, 4, 8].includes(multiple)), 'Use 1, 4 or 8 for TAG_LAG_SPEEDS');
  await fs.mkdir(out, { recursive: true });
  for (const scenario of runs) for (const multiple of speeds) {
    const { browser, page, errors } = await openGame({ width: 1600, height: 900 }, { sourceDir });
    try {
      await page.evaluate(async () => {
        const raf = window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame = callback => callback.name === 'frame' ? 0 : raf(callback);
        await new Promise(raf);
      });
      await page.evaluate(startRun, { scenario, multiple, shot: shots && scenario === 'gulfWar3' && multiple === 1 });
      let result;
      const rows = [];
      do {
        result = await page.evaluate(({ seconds }) => window.tagLag.batch(200, seconds), { seconds });
        rows.push(...result.rows);
        if (result.takeShot && await page.evaluate(() => window.tagLag.shot())) {
          const dir = path.join(ROOT, '.shots', 'tag-lag');
          await fs.mkdir(dir, { recursive: true });
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          await page.screenshot({ path: path.join(dir, name + '-' + scenario + '-' + multiple + 'x.png') });
          await page.evaluate(() => window.tagLag.restoreCamera());
        }
        assert.deepEqual(errors, []);
      } while (result.gameSec < seconds - 1e-8 && !result.over);
      assert.ok(rows.length, 'No model samples for ' + scenario);
      delete result.rows;
      const report = { scenario, multiple, ...result, groups: summarize(rows) };
      const file = path.join(out, scenario + '-' + multiple + 'x');
      await fs.writeFile(file + '.json', JSON.stringify(report, null, 2));
      const columns = 'frame,gameSec,id,name,kind,state,kmPerGameSec,distanceKm,thresholdKm,labelVisible,labelXKm,labelZKm,bodyXKm,bodyZKm,elapsedGameSec,elapsedViewSec,groundTankBodyYaws'.split(',');
      await fs.writeFile(file + '.frames.json.gz', await promisify(gzip)(JSON.stringify({ columns, rows })));
      assert.deepEqual(errors, []);
      console.log(scenario, multiple + '×', result.gameSec.toFixed(2), JSON.stringify(report.groups.all), JSON.stringify(result.actions));
    } finally {
      await browser.close();
    }
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
