/* 地上戦 8倍速（mesopotamia）の計測道具。
   実行: node tools/ground-8x-perf.cjs [--sec=40] [--seed=1] [--profile]
   tools/browser.cjs の openGame（gpu:true）で mesopotamia を開き、実時間 40 秒（既定）での
   ゲーム秒/実秒、groundStep 1回の中央値・95%点、--profile で V8 CPU サンプリングの上位20関数（自己時間）を出す。 */
const { openGame } = require('./browser.cjs');

function parseArgs(argv) {
  const flag = (k, d) => {
    const a = argv.find(x => x.startsWith('--' + k + '='));
    return a ? Number(a.split('=')[1]) : d;
  };
  return {
    sec: flag('sec', 40),
    seed: flag('seed', 1),
    profile: argv.includes('--profile'),
  };
}

function summarizeProfile(profile) {
  const nodes = new Map(profile.nodes.map(n => [n.id, n]));
  const parents = new Map();
  for (const n of profile.nodes) {
    for (const child of n.children || []) parents.set(child, n.id);
  }
  const keyOf = node => {
    const cf = node.callFrame;
    const fn = cf.functionName || '(anonymous)';
    const url = cf.url ? cf.url.split('/').pop() : '';
    const loc = url ? `${url}:${cf.lineNumber + 1}` : '';
    return loc ? `${fn} (${loc})` : fn;
  };
  const selfMs = new Map();
  const inclMs = new Map();
  let totalMs = 0;
  let idleMs = 0;
  for (let i = 0; i < profile.samples.length; i++) {
    const sampleId = profile.samples[i];
    const node = nodes.get(sampleId);
    const ms = (profile.timeDeltas[i] || 0) / 1000;
    totalMs += ms;
    const cf = node.callFrame;
    const fn = cf.functionName || '(anonymous)';
    if (fn === '(idle)') {
      idleMs += ms;
      continue;
    }
    const key = keyOf(node);
    selfMs.set(key, (selfMs.get(key) || 0) + ms);
    const seen = new Set();
    for (let id = sampleId; id; id = parents.get(id)) {
      const k = keyOf(nodes.get(id));
      if (!seen.has(k)) {
        seen.add(k);
        inclMs.set(k, (inclMs.get(k) || 0) + ms);
      }
    }
  }
  const activeMs = Math.max(1e-6, totalMs - idleMs);
  const fmt = map => [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([name, ms]) => ({
      name,
      ms: +ms.toFixed(1),
      pctActive: +(100 * ms / activeMs).toFixed(2),
      pctTotal: +(100 * ms / Math.max(1e-6, totalMs)).toFixed(2),
    }));
  return {
    totalMs: +totalMs.toFixed(1),
    activeMs: +activeMs.toFixed(1),
    idleMs: +idleMs.toFixed(1),
    top20: fmt(selfMs),
    top20Inclusive: fmt(inclMs),
  };
}

function stats(arr) {
  if (!arr.length) return { count: 0, medianMs: null, p95Ms: null, meanMs: null };
  const s = [...arr].sort((a, b) => a - b);
  const mean = s.reduce((a, b) => a + b, 0) / s.length;
  return {
    count: s.length,
    medianMs: +s[Math.floor(s.length / 2)].toFixed(3),
    p95Ms: +s[Math.min(s.length - 1, Math.ceil(s.length * 0.95) - 1)].toFixed(3),
    meanMs: +mean.toFixed(3),
  };
}

async function run() {
  const opt = parseArgs(process.argv.slice(2));
  const { browser, page, errors } = await openGame({ width: 1600, height: 900 }, { gpu: true });
  try {
    const setup = await page.evaluate(({ seed }) => {
      let rng = (seed >>> 0) || 1;
      Math.random = () => {
        rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
        return rng / 4294967296;
      };
      const idx = WOS_DATA.operations.findIndex(o => o.id === 'mesopotamia');
      WOS_DATA.operations[idx] = { ...WOS_DATA.operations[idx], npcSeed: seed };
      autoMode = false;
      reset({ op: 'mesopotamia' });
      if (talking) endTalk();
      if (deploying) endDeploy();
      menuOpen = false;
      document.body.classList.remove('inmenu');
      const menuEl = document.getElementById('menu');
      if (menuEl) menuEl.hidden = true;
      setSpeed(0);

      const gl = renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '?';

      window._perfSteps = [];
      const origGroundStep = groundStep;
      groundStep = function (...args) {
        const t0 = performance.now();
        try {
          return origGroundStep.apply(this, args);
        } finally {
          window._perfSteps.push(performance.now() - t0);
        }
      };

      const mine = t => fleets.filter(f => f.team === t && f.alive && !f.groundConvoy).length;
      return { gpu, companies: [mine(0), mine(1)], startGameSec: gameSec };
    }, { seed: opt.seed });

    const cdp = opt.profile ? await page.context().newCDPSession(page) : null;
    if (cdp) {
      await cdp.send('Profiler.enable');
      await cdp.send('Profiler.start');
    }

    const startWall = await page.evaluate(() => {
      setSpeed(8);
      return { wall: performance.now(), gameSec };
    });

    let talksClosed = 0;
    const endTarget = Date.now() + opt.sec * 1000;
    while (Date.now() < endTarget) {
      const rem = endTarget - Date.now();
      await page.waitForTimeout(Math.min(1000, Math.max(50, rem)));
      const closed = await page.evaluate(() => {
        if (talking) { endTalk(); return 1; }
        return 0;
      });
      talksClosed += closed;
      const isOver = await page.evaluate(() => over);
      if (isOver) break;
    }

    const endData = await page.evaluate(() => {
      const wall = performance.now();
      const gs = gameSec;
      setSpeed(0);
      const mine = t => fleets.filter(f => f.team === t && f.alive && !f.groundConvoy).length;
      return {
        wall,
        gameSec: gs,
        over,
        steps: window._perfSteps,
        alive: [mine(0), mine(1)],
      };
    });

    const profile = cdp ? summarizeProfile((await cdp.send('Profiler.stop')).profile) : null;
    if (cdp) await cdp.detach();

    if (errors.length) throw new Error('Page errors:\n' + errors.join('\n'));

    const realSec = (endData.wall - startWall.wall) / 1000;
    const gameDelta = endData.gameSec - startWall.gameSec;
    const rate = gameDelta / Math.max(1e-6, realSec);
    const stepStats = stats(endData.steps);

    const out = {
      op: 'mesopotamia',
      seed: opt.seed,
      gpu: setup.gpu,
      companiesStart: setup.companies,
      companiesEnd: endData.alive,
      realSec: +realSec.toFixed(2),
      gameSec: +gameDelta.toFixed(2),
      gameSecPerRealSec: +rate.toFixed(3),
      talksClosed,
      over: endData.over,
      groundStep: stepStats,
    };

    console.log(JSON.stringify(out, null, 2));
    if (profile) {
      console.log('\n--- V8 CPU Profile (self time, top 20 active) ---');
      console.log(`total: ${profile.totalMs} ms | active: ${profile.activeMs} ms | idle: ${profile.idleMs} ms`);
      for (let i = 0; i < profile.top20.length; i++) {
        const r = profile.top20[i];
        console.log(`${String(i + 1).padStart(2)}. ${String(r.pctActive.toFixed(2)).padStart(6)}% (${String(r.ms.toFixed(1)).padStart(7)} ms)  ${r.name}`);
      }
      console.log('\n--- V8 CPU Profile (inclusive time, top 20 active) ---');
      for (let i = 0; i < profile.top20Inclusive.length; i++) {
        const r = profile.top20Inclusive[i];
        console.log(`${String(i + 1).padStart(2)}. ${String(r.pctActive.toFixed(2)).padStart(6)}% (${String(r.ms.toFixed(1)).padStart(7)} ms)  ${r.name}`);
      }
    }
  } finally {
    await browser.close();
  }
}

run().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
