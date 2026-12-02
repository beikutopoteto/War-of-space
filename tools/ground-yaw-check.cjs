/* Compare the battle demo at a fixed 60 fps, without GPU timing affecting the physics steps.
   Usage: node tools/ground-yaw-check.cjs /path/to/was-demo.js [before-source-dir] */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {openGame} = require('./browser.cjs');

const demo = process.argv[2];
if (!demo) throw new Error('戦闘見本の was-demo.js のパスを指定してください');
const baseline = process.argv[3] ?? '.shots/ground-yaw/before';
const out = path.dirname(baseline);
const cases = ['wasC', 'wasG', 'wasL', 'tank', 'inf', 'hinf', 'aa'];
const runs = [
  {name: 'before', before: true, kinds: cases},
  {name: 'no-fire-aim', before: true, fireAim: false, kinds: ['wasC']},
  {name: 'no-interpolation', before: true, interpolation: false, kinds: ['wasC']},
  {name: 'after', before: false, kinds: cases},
];
const demoSource = fs.readFileSync(demo, 'utf8').replace(
  "addEventListener('load',()=>setTimeout(boot,800));",
  `window.yawDemo = {boot, keep, setup(kind) {
    A = kind; B = kind === 'aa' ? 'wasL' : kind; countA = countB = 4; scene();
  }};`
);
assert.ok(demoSource.includes('window.yawDemo'));

function measure({kind, multiple, fireAim, interpolation}) {
  let seed = 20261202;
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2**32);
  const mixAtStart = groundDrawMix;
  groundDrawMix = .5;
  const midpoint = groundDrawAngle(179 * Math.PI / 180, -179 * Math.PI / 180);
  groundDrawMix = mixAtStart;
  if (Math.abs(midpoint - Math.PI) > 1e-9) throw new Error('±πをまたぐyaw補間');

  yawDemo.setup(kind);
  resetGroundSpeed();
  setSpeed(multiple);
  const draw = groundDraw, prepare = groundVisualPrepareShot;
  if (fireAim === false) groundVisualPrepareShot = () => 0;
  const traces = fleets.flatMap(f => f.bodies.map((_, i) => ({team: f.team, kind: f.groundKind, i, yaw: []})));
  const axis = new THREE.Vector3();
  const elapsed = 1 / 60, frames = 720;
  const start = gameSec;
  let maxTicks = 0;
  try {
    for (let frameIndex = 0; frameIndex < frames; frameIndex++) {
      if (frameIndex % 30 === 0) yawDemo.keep();
      const before = groundDrawStep, beforeSec = gameSec;
      const ticks = Math.round(advanceGroundFrame(elapsed, Infinity) / GROUND_STEP_SEC);
      if (ticks && (groundDrawStep - before !== ticks ||
        Math.abs(groundDrawStepStart - (gameSec - (gameSec - beforeSec) / ticks)) > 1e-9)) {
        throw new Error('描画用スナップショットが直前の固定歩みと一致しません');
      }
      maxTicks = Math.max(maxTicks, ticks);
      const mix = interpolation !== false && groundDrawStepEnd === gameSec && speed && !over && !talking && !deploying ?
        Math.min(1, groundStepRemainder / GROUND_STEP_SEC) : 1;
      groundWithVisualRandom(() => draw(elapsed, mix));
      let j = 0;
      for (const f of fleets) {
        const model = f.groundModel;
        const {formation, pose} = model.userData;
        model.updateMatrixWorld(true);
        for (let i = 0; i < formation.bodies.length; i++) {
          const body = formation.bodies[i];
          let drawn = body.visible ? body : pose?.move[i]?.find(mesh => mesh.visible);
          const rig = drawn?.userData.aimParts;
          if (rig && !rig.rig.hasTurret && rig.parts?.parent === drawn) drawn = rig.parts;
          if (drawn && model.visible) axis.set(0, 0, 1).transformDirection(drawn.matrixWorld);
          traces[j++].yaw.push(drawn && model.visible ? Math.atan2(axis.x, axis.z) : null);
        }
      }
    }
    return {frames, maxTicks, gameSeconds: +(gameSec - start).toFixed(3), traces};
  } finally {
    groundVisualPrepareShot = prepare;
  }
}

function summarize({frames, maxTicks, gameSeconds, traces}, kind) {
  const selected = kind === 'aa' ? traces.filter(body => body.team === 0) : traces;
  let samples = 0, jumps = 0, reversals = 0, signCrossings = 0, max = 0;
  for (const {yaw} of selected) {
    let sign = 0;
    for (let i = 1; i < yaw.length; i++) {
      if (yaw[i - 1] === null || yaw[i] === null) { sign = 0; continue; }
      samples++;
      const delta = yaw[i] - yaw[i - 1];
      const degrees = Math.atan2(Math.sin(delta), Math.cos(delta)) * 180 / Math.PI;
      if (Math.abs(degrees) >= 10) jumps++;
      if (Math.abs(degrees) >= 0.5) {
        const next = Math.sign(degrees);
        if (sign && sign !== next) reversals++;
        sign = next;
      }
      if (Math.sign(yaw[i - 1]) * Math.sign(yaw[i]) < 0) signCrossings++;
      max = Math.max(max, Math.abs(degrees));
    }
  }
  return {frames, maxTicks, gameSeconds, bodies: selected.length, samples, jumps, reversals, signCrossings, max: +max.toFixed(2)};
}

async function run(config) {
  const {browser, page, errors} = await openGame({width: 1600, height: 900}, {gpu: true, sourceDir: config.before ? baseline : undefined});
  const consoleErrors = [];
  page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  try {
    await page.evaluate(async () => {
      const request = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = callback => ['frame', 'follow'].includes(callback.name) ? 0 : request(callback);
      await new Promise(request);
    });
    assert.equal(await page.evaluate(() => typeof groundAimTurn === 'function'), !config.before, '比較する描画コード');
    await page.addScriptTag({content: demoSource});
    await page.evaluate(() => {
      const interval = window.setInterval;
      window.setInterval = (fn, ...args) => fn === yawDemo.keep ? 0 : interval(fn, ...args);
      try { yawDemo.boot(); } finally { window.setInterval = interval; }
    });
    for (const kind of config.kinds) for (const multiple of [1, 4]) {
      const result = await page.evaluate(measure, {kind, multiple, fireAim: config.fireAim, interpolation: config.interpolation});
      assert.deepEqual([...errors, ...consoleErrors], []);
      assert.equal(result.gameSeconds, 14.4 * multiple);
      assert.equal(result.maxTicks, multiple === 4 ? 2 : 1);
      const summary = summarize(result, kind);
      assert.ok(summary.samples > 0);
      fs.writeFileSync(path.join(out, `${config.name}-${kind}-${multiple}x.json`), JSON.stringify(result));
      console.log(config.name, kind, `${multiple}×`, JSON.stringify(summary));
      if (config.name === 'after' && kind === 'wasC' && multiple === 1) {
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => {
          document.querySelector('#demoPanel').classList.add('closed');
          document.querySelector('#demoStats').classList.add('closed');
          for (const f of fleets) if (f.arrow) f.arrow.visible = false;
          groundWithVisualRandom(() => renderer.render(scene, camera));
          resolve();
        })));
        await page.screenshot({path: path.join(out, 'was-cruise.png')});
        assert.deepEqual(errors, []);
      }
    }
  } finally {
    await browser.close();
  }
}

(async () => {
  fs.mkdirSync(out, {recursive: true});
  for (const config of runs.filter(r => !process.env.YAW_RUN || process.env.YAW_RUN === r.name)) await run(config);
})().catch(error => { console.error(error); process.exitCode = 1; });
