/* スマホの大きさ（390×844、画素倍率3）で ?light=0 と ?light=1 を比較計測する。
   使い方: node tools/light-measure.cjs [--breakdown] */
const path = require('path');
const { openGame, ROOT } = require('./browser.cjs');

const VIEWPORT = { width: 390, height: 844 };
const DPR = 3;

async function measureOne(opId, query, { fastForwardSec = 0, breakdown = false, isMobile = false } = {}) {
  const { browser, page, errors } = await openGame(VIEWPORT, { scale: DPR, isMobile });
  try {
    const url = 'file://' + path.join(ROOT, 'index.html') + (query || '');
    await page.goto(url);
    await page.waitForTimeout(800);

    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');

    const startRes = await page.evaluate(async (opId) => {
      const request = requestAnimationFrame.bind(window);
      window.requestAnimationFrame = cb => cb === frame ? 0 : request(cb);
      await new Promise(request);

      let rng = 1;
      Math.random = () => { rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0; return rng / 4294967296; };

      autoMode = false;
      WOS.start({ op: opId });
      if (talking) endTalk();
      setSpeed(0);
      endDeploy();
      camAnim = null;

      groundWithVisualRandom(() => groundDraw());
      renderer.info.autoReset = false;
      renderer.info.reset();
      groundLodRender(scene, camera);
      const renderInfo = { ...renderer.info.render };
      renderer.info.autoReset = true;

      const gl = renderer.getContext();
      const attributes = new Set();
      const attrByGroup = new Map();
      const textures = new Map();
      const addTex = (tex, label) => {
        if (!tex || !tex.isTexture) return;
        if (!textures.has(tex)) textures.set(tex, label);
      };
      addTex(scene.background, 'scene.background');

      scene.traverse(o => {
        const label = o.userData?.groundObject || o.name || o.type;
        if (o.geometry) {
          const addAttr = (a) => {
            const buf = a.data ?? a;
            if (!buf?.array || attributes.has(buf)) return;
            attributes.add(buf);
            attrByGroup.set(label, (attrByGroup.get(label) || 0) + buf.array.byteLength);
          };
          if (o.geometry.index) addAttr(o.geometry.index);
          for (const attr of Object.values(o.geometry.attributes)) addAttr(attr);
        }
        if (o.instanceMatrix) {
          const buf = o.instanceMatrix.data ?? o.instanceMatrix;
          if (buf?.array && !attributes.has(buf)) {
            attributes.add(buf);
            attrByGroup.set(label + ':inst', (attrByGroup.get(label + ':inst') || 0) + buf.array.byteLength);
          }
        }
        if (o.instanceColor) {
          const buf = o.instanceColor.data ?? o.instanceColor;
          if (buf?.array && !attributes.has(buf)) {
            attributes.add(buf);
            attrByGroup.set(label + ':col', (attrByGroup.get(label + ':col') || 0) + buf.array.byteLength);
          }
        }
        if (o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const mat of mats) {
            for (const [k, v] of Object.entries(mat)) if (v?.isTexture) addTex(v, `${label}.${k}`);
            for (const [k, u] of Object.entries(mat.uniforms ?? {})) if (u?.value?.isTexture) addTex(u.value, `${label}.u.${k}`);
          }
        }
        if (o.userData?.airfieldTextures) {
          o.userData.airfieldTextures.forEach((t, i) => addTex(t, `airfield[${i}]`));
        }
      });

      let geoBytes = 0;
      for (const buf of attributes) geoBytes += buf.array.byteLength;

      let texBytes = 0;
      const texList = [];
      for (const [tex, label] of textures.entries()) {
        if (!tex.image) continue;
        const w = tex.image.width || 0, h = tex.image.height || 0;
        if (!w || !h) continue;
        const bytes = Math.round(w * h * 4 * (tex.generateMipmaps ? 4 / 3 : 1));
        texBytes += bytes;
        texList.push({ label, w, h, mip: !!tex.generateMipmaps, mb: +(bytes / 1048576).toFixed(2) });
      }
      texList.sort((a, b) => b.mb - a.mb);

      const geoList = [...attrByGroup.entries()]
        .map(([label, bytes]) => ({ label, mb: +(bytes / 1048576).toFixed(2) }))
        .sort((a, b) => b.mb - a.mb);

      const shadowBytes = sun.shadow.map ? sun.shadow.map.width * sun.shadow.map.height * 8 : 0;

      return {
        light: !!window.WOS_LIGHT,
        canvas: [gl.drawingBufferWidth, gl.drawingBufferHeight],
        dpr: renderer.getPixelRatio(),
        triangles: renderInfo.triangles,
        calls: renderInfo.calls,
        geoMB: +(geoBytes / 1048576).toFixed(2),
        texMB: +(texBytes / 1048576).toFixed(2),
        totalMB: +((geoBytes + texBytes) / 1048576).toFixed(2),
        shadowMB: +(shadowBytes / 1048576).toFixed(2),
        texList,
        geoList: geoList.slice(0, 12),
      };
    }, opId);

    const perfMetrics = (await cdp.send('Performance.getMetrics')).metrics;
    const jsHeap = perfMetrics.find(m => m.name === 'JSHeapUsedSize')?.value || 0;
    startRes.jsMB = +(jsHeap / 1048576).toFixed(1);

    let combat = null;
    if (fastForwardSec > 0) {
      combat = await page.evaluate(async (targetSec) => {
        autoMode = false;
        setSpeed(1);
        let maxCalls = 0, maxCallsAt = 0, maxTris = 0;
        let callsAtEnd = 0, trisAtEnd = 0;
        let nextSample = 150, steps = 0;
        const gl = renderer.getContext();
        renderer.info.autoReset = false;
        while (gameSec < targetSec && !over && steps < 20000) {
          step(0.05);
          groundVisualTick(0.05);
          steps++;
          if (gameSec >= nextSample) {
            nextSample += 10;
            groundWithVisualRandom(() => groundDraw());
            renderer.info.reset();
            groundLodRender(scene, camera);
            const r = renderer.info.render;
            if (r.calls > maxCalls) { maxCalls = r.calls; maxCallsAt = Math.round(gameSec); }
            if (r.triangles > maxTris) maxTris = r.triangles;
            callsAtEnd = r.calls;
            trisAtEnd = r.triangles;
            await new Promise(res => setTimeout(res, 0));
          }
        }
        renderer.info.autoReset = true;
        return { sec: Math.round(gameSec), steps, lost: gl.isContextLost(), maxCalls, maxCallsAt, callsAtEnd, maxTris, trisAtEnd };
      }, fastForwardSec);
    }

    if (errors.length) startRes.errors = errors;
    if (!breakdown) {
      delete startRes.texList;
      delete startRes.geoList;
    }
    return { ...startRes, combat };
  } finally {
    await browser.close();
  }
}

(async () => {
  const breakdown = process.argv.includes('--breakdown');
  const results = [];
  for (const [opId, label, ff] of [
    ['gulfWar3', 'ホルムズ撤退', 250],
    ['mesopotamia', 'メソポタミア', 0],
  ]) {
    for (const [q, mode] of [['?light=0', '前 (?light=0)'], ['?light=1', '後 (?light=1)']]) {
      const r = await measureOne(opId, q, { fastForwardSec: ff, breakdown });
      results.push({ opId, label, mode, ...r });
    }
  }
  // クエリなし（スマホ環境での自動判定）の確認
  const autoCheck = await measureOne('gulfWar3', '', { fastForwardSec: 0, breakdown: false, isMobile: true });

  console.log('\n=== スマホ計測 (390x844, DPR=3) ===');
  console.log('| 作戦 | 条件 | キャンバス | 三角形 | 描画回数 | 形MB | 絵MB | 形+絵MB | JS MB | 撃ち合い最大描画(時刻) |');
  console.log('|---|---|---|---:|---:|---:|---:|---:|---:|---:|');
  for (const r of results) {
    const c = r.combat ? `${r.combat.maxCalls} (${r.combat.maxCallsAt}s / 終${r.combat.callsAtEnd})` : '-';
    console.log(`| ${r.label} | ${r.mode} | ${r.canvas.join('x')} | ${r.triangles.toLocaleString()} | ${r.calls} | ${r.geoMB} | ${r.texMB} | ${r.totalMB} | ${r.jsMB} | ${c} |`);
    if (r.combat && !r.combat.maxCalls) console.log('  combat debug:', JSON.stringify(r.combat));
  }
  console.log(`\n自動判定 (クエリなし 390x844 touch): WOS_LIGHT=${autoCheck.light}, canvas=${autoCheck.canvas.join('x')}`);

  const errs = results.filter(r => r.errors?.length);
  if (errs.length) {
    console.error('ページ例外:', errs.map(e => `${e.label} ${e.mode}: ${e.errors.join('; ')}`));
    process.exitCode = 1;
  }

  if (breakdown) {
    for (const r of results) {
      console.log(`\n--- 内訳: ${r.label} ${r.mode} ---`);
      console.log('テクスチャ (MB):', r.texList.slice(0, 10));
      console.log('ジオメトリ (MB):', r.geoList.slice(0, 10));
    }
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
