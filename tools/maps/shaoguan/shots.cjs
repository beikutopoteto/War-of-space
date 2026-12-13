/* 盤 shaoguan（作業票1・2・3）の俯瞰の写真と重さ。地形のデータだけを読み込み、隠しの仮作戦を実行時に足して開く（data/operations.js は変えない）。
   出力: tools/maps/shaoguan/out/game-*.png と game-weight.json。比べるためにバグダッドも同じ仮作戦で開く。
   実行（リポジトリのルートで）: node tools/maps/shaoguan/shots.cjs [--gpu] */
const fs = require('fs');
const path = require('path');
const { openGame, ROOT } = require('../../browser.cjs');
const OUT = path.join(__dirname, 'out');
const gpu = process.argv.includes('--gpu');

async function open(ground) {
  const { browser, page, errors } = await openGame({ width: 1600, height: 900 }, { gpu });
  if (ground === 'shaoguan') await page.addScriptTag({ path: path.join(ROOT, 'data/terrain/shaoguan.js') });
  const result = await page.evaluate(ground => {
    const d = WOS_TERRAIN[ground];
    // 仮の拠点は写真のためだけ（A は見本の位置。敵の本営は市街の色が橋を隠さないよう北の山へ）。地形のデータには書かない。
    if (!d.sites.length) d.sites.push(
      { id: 'A', name: '本営（樟市・見本）', x: 40, y: 17, radiusKm: 3, owner: 'blue', role: '本営' },
      { id: 'B', name: '敵本営（仮・写真用）', x: 40, y: 75, radiusKm: 3, owner: 'orange', role: '本営' });
    const [a, b] = d.sites;
    const unit = (name, kind, at) => ({ name, kind, at, band: 'ground' });
    WOS_DATA.operations.push({
      id: 'terrainShot', hidden: true, debug: true, ground, forces: 'fixed', name: '地形の写真（仮）', summary: '', brief: '',
      date: 'A.E. 45.10.03', start: '14:00', scale: 'S', phase: '地形', view: { targetKm: [40, 40], dist: 260, dir: [0, 1, 1], max: 400 },
      groundHQ: { 0: a.id, 1: b.id }, groundSites: [{ site: a.id, owner: 0 }, { site: b.id, owner: 1 }],
      quick: [unit('第1 強化歩兵中隊', 'infantry', [a.x + 1, a.y])], enemies: [unit('仮想敵 歩兵中隊', 'infantry', [b.x + 1, b.y])],
      win: { type: 'ground', text: '—' }, result: { win: '', lose: '', winLog: ['', ''], loseLog: ['', ''] },
      // 爆破できる橋（B・B2・D）は作戦データの橋として置く（地形の objects.opBridgeSites から）。
      groundBridges: (d.objects.opBridgeSites || []).map(s => ({ id: s.id, at: s.at, label: s.name }))
    });
    const t0 = performance.now();
    WOS.start({ op: 'terrainShot' });
    const startMs = performance.now() - t0;
    if (typeof talking !== 'undefined' && talking) endTalk();
    setSpeed(0);
    if (typeof deploying !== 'undefined' && deploying) endDeploy();
    select(null);
    return { startMs: Math.round(startMs) };
  }, ground);
  return { browser, page, errors, result };
}

async function view(page, file, xKm, yKm, dist, tilt, yaw = 0) {
  const stats = await page.evaluate(({ xKm, yKm, dist, tilt, yaw }) => {
    camAnim = null;
    const target = groundPoint(xKm, yKm);
    const v = new THREE.Vector3(Math.sin(yaw) * tilt, 1, Math.cos(yaw) * tilt).normalize().multiplyScalar(dist);
    controls.target.copy(target);
    camera.position.copy(target).add(v);
    camera.lookAt(target);
    controls.update();
    camera.updateMatrixWorld(true);
    groundDraw();
    renderer.info.autoReset = false; renderer.info.reset();
    renderer.render(scene, camera);
    const tri = renderer.info.render.triangles, calls = renderer.info.render.calls;
    renderer.info.autoReset = true;
    return { triangles: tri, calls };
  }, { xKm, yKm, dist, tilt, yaw });
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.screenshot({ path: path.join(OUT, file) });
  return stats;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const report = {};
  {
    const { browser, page, errors, result } = await open('shaoguan');
    try {
      const counts = await page.evaluate(() => {
        const d = groundData();
        const c = {};
        for (const k of d.terrain.cells) c[k] = (c[k] || 0) + 1;
        let ruinsTris = 0, bridgeTris = 0, slideTris = 0, ruinsMeshes = 0;
        groundBoard.traverse(m => {
          if (m.isMesh && m.userData && m.userData.groundObject === 'ruins') {
            const t = Math.round((m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3);
            ruinsTris += t; ruinsMeshes++;
            if (m.userData.ruinKind === 'brokenBridge') bridgeTris += t; else slideTris += t;
          }
        });
        return { cells: c, forestTrees: groundForests.length, rivers: d.water.rivers.length, roads: d.objects.roads.length, bridges: d.objects.bridges.length, opBridges: groundBridges.length,
          ruins: { count: (d.objects.ruins || []).length, meshes: ruinsMeshes, tris: ruinsTris, bridgeTris, slideTris } };
      });
      report.shaoguan = { ...result, ...counts,
        whole: await view(page, 'game-whole.png', 40, 40, 330, .02),
        oblique: await view(page, 'game-oblique.png', 40, 38, 210, 1.1),
        confluence: await view(page, 'game-confluence.png', 39, 47, 70, .55),
        shuijiang: await view(page, 'game-shuijiang-zhoutian.png', 54, 59, 80, .6),
        // 作業票3: 合流点 B の組・桂頭 D・山崩れ（S246 の峠道）の近景。
        bridgeB: await view(page, 'game-bridge-b.png', 37.4, 45.8, 30, .75),
        bridgeD: await view(page, 'game-bridge-d.png', 20.4, 61.3, 24, .75),
        landslide: await view(page, 'game-landslide-s246.png', 34.67, 66.2, 14, .7),
        // 廃墟（落ちた橋 A・山崩れ B2）の近景と全体
        ruinsWhole: await view(page, 'game-ruins-whole.png', 40, 40, 330, .02),
        ...(await page.evaluate(() => { controls.minDistance = 2; return {}; })),
        ruinsBridgeHw: await view(page, 'game-ruins-bridge-hw.png', 29.014, 37.679, 4.2, 1.45, 1.85),
        ruinsBridgeRoad: await view(page, 'game-ruins-bridge-road.png', 58.215, 65.631, 3.2, 1.45, 1.98),
        ruinsLandslide: await view(page, 'game-ruins-landslide.png', 34.471, 66.208, 4.5, 1.35, 2.3),
        errors };
    } finally { await browser.close(); }
  }
  {
    const { browser, page, errors, result } = await open('baghdad');
    try {
      const baghdadRuins = await page.evaluate(() => {
        let n = 0; groundBoard.traverse(m => { if (m.isMesh && m.userData && m.userData.groundObject === 'ruins') n++; }); return n;
      });
      report.baghdad = { ...result, ruinsMeshes: baghdadRuins, whole: await view(page, 'game-baghdad-whole.png', 40, 40, 330, .02), errors };
    } finally { await browser.close(); }
  }
  fs.writeFileSync(path.join(OUT, 'game-weight.json'), JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report, null, 1));
})();
