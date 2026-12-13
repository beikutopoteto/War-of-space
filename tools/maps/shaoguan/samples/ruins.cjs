/* 見本だけ: 盤 shaoguan の山崩れと落ちた橋の跡の案を、ゲームの描画の上に実行時に足して撮る（ゲームのファイルと data は変えない）。
   出力: tools/maps/shaoguan/out/sample-*.png と sample-ruins.json（三角形数と高さ差）。
   実行（リポジトリのルートで）: node tools/maps/shaoguan/samples/ruins.cjs [landslide|bridge] */
const fs = require('fs');
const path = require('path');
const { openGame, ROOT } = require('../../../browser.cjs');
const OUT = path.join(__dirname, '..', 'out');
const only = process.argv[2];

async function open() {
  const { browser, page, errors } = await openGame({ width: 1600, height: 900 });
  await page.addScriptTag({ path: path.join(ROOT, 'data/terrain/shaoguan.js') });
  await page.evaluate(() => {
    const d = WOS_TERRAIN.shaoguan;
    if (!d.sites.length) d.sites.push(
      { id: 'A', name: '本営（仮・写真用）', x: 40, y: 17, radiusKm: 3, owner: 'blue', role: '本営' },
      { id: 'B', name: '敵本営（仮・写真用）', x: 40, y: 75, radiusKm: 3, owner: 'orange', role: '本営' });
    const [a, b] = d.sites, unit = (name, kind, at) => ({ name, kind, at, band: 'ground' });
    WOS_DATA.operations.push({
      id: 'ruinsSample', hidden: true, debug: true, ground: 'shaoguan', forces: 'fixed', name: '見本（仮）', summary: '', brief: '',
      date: 'A.E. 45.10.03', start: '14:00', scale: 'S', phase: '地形', view: { targetKm: [40, 40], dist: 260, dir: [0, 1, 1], max: 400 },
      groundHQ: { 0: a.id, 1: b.id }, groundSites: [{ site: a.id, owner: 0 }, { site: b.id, owner: 1 }],
      quick: [unit('第1 強化歩兵中隊', 'infantry', [a.x + 1, a.y])], enemies: [unit('仮想敵 歩兵中隊', 'infantry', [b.x + 1, b.y])],
      win: { type: 'ground', text: '—' }, result: { win: '', lose: '', winLog: ['', ''], loseLog: ['', ''] }
    });
    WOS.start({ op: 'ruinsSample' });
    if (typeof talking !== 'undefined' && talking) endTalk();
    setSpeed(0);
    if (typeof deploying !== 'undefined' && deploying) endDeploy();
    select(null);
    // 地面テクスチャの異方性フィルタリングを最大に
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    groundBoard.traverse(m => {
      if (m.isMesh && m.material && m.material.map) {
        m.material.map.anisotropy = maxAniso;
        m.material.map.needsUpdate = true;
      }
    });
    // 近景・地面すれすれの低角度で撮れるように撮影時だけ制限を緩める
    controls.minDistance = 0.4;
    controls.maxPolarAngle = Math.PI * 0.49;
    // 勢力圏の半透明膜（groundTerritory.mesh: 地面の +25 m 上に張られている）を撮影時だけ消す
    if (typeof groundTerritory !== 'undefined' && groundTerritory && groundTerritory.mesh) {
      groundTerritory.mesh.visible = false;
    }
    // UI（ミニマップ・名札・HUD）をすべて消し、3D キャンバスだけ表示する
    renderer.domElement.id = 'sample-main-canvas';
    const st = document.createElement('style');
    st.textContent = 'body *{visibility:hidden !important} #sample-main-canvas{visibility:visible !important}';
    document.head.appendChild(st);
  });
  await page.evaluate(require('../../model-check.cjs').installSurface);
  await page.addScriptTag({ path: path.join(__dirname, 'ruins-models.js') });
  return { browser, page, errors };
}

// 斜め上または地面すれすれの低角度から。yaw はカメラ方位、tilt が大きいほど低い角度（tilt=5 で仰角約11°）
async function view(page, file, xKm, yKm, dist, tilt, yaw = 0) {
  await page.evaluate(({ xKm, yKm, dist, tilt, yaw }) => {
    camAnim = null;
    const target = groundPoint(xKm, yKm);
    // 描画地面の高さに合わせてターゲット Y を正確に設定
    target.y = SAMPLE_RUINS.surfY(xKm, yKm) * GROUND_SCALE;
    const v = new THREE.Vector3(Math.sin(yaw) * tilt, 1, Math.cos(yaw) * tilt).normalize().multiplyScalar(dist);
    const camPos = target.clone().add(v);
    // カメラが地面の下に潜らないように最小高さを確保
    const camXKm = groundMapX(camPos.x), camYKm = groundMapY(camPos.z);
    const minY = (SAMPLE_RUINS.surfY(camXKm, camYKm) + 0.015) * GROUND_SCALE;
    if (camPos.y < minY) camPos.y = minY;
    controls.target.copy(target);
    camera.position.copy(camPos);
    camera.lookAt(target);
    controls.update();
    camera.updateMatrixWorld(true);
    groundDraw();
    renderer.render(scene, camera);
  }, { xKm, yKm, dist, tilt, yaw });
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.screenshot({ path: path.join(OUT, file) });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const reportPath = path.join(OUT, 'sample-ruins.json');
  const report = fs.existsSync(reportPath) ? JSON.parse(fs.readFileSync(reportPath, 'utf8')) : {};
  const { browser, page, errors } = await open();
  try {
    if (!only || only === 'landslide') {
      for (const v of ['A', 'B']) {
        const res = await page.evaluate(v => {
          SAMPLE_RUINS.clear();
          return SAMPLE_RUINS.landslide(groundData().objects.landslides.find(s => s.id === 'slide-s246'), v);
        }, v);
        report[`landslide${v}2`] = res;
        const [cx, cy] = res.center;
        const yaw = Math.atan2(res.down[0], -res.down[1]) + 0.55;
        // 近景（幅 ~1.0 km）、地面すれすれ低角度（仰角 ~11°）、遠景（幅 ~4.0 km）
        await view(page, `sample-landslide-${v}2-near.png`, cx, cy, 2.4, 1.25, yaw);
        await view(page, `sample-landslide-${v}2-low.png`, cx, cy, 2.4, 5.2, yaw + 0.25);
        await view(page, `sample-landslide-${v}2-far.png`, cx, cy, 9.8, 1.35, yaw);
      }
      await page.evaluate(() => SAMPLE_RUINS.clear());
    }
    if (!only || only === 'bridge') {
      const specs = await page.evaluate(() => {
        const d = groundData(), ends = id => {
          const b = d.objects.brokenBridges.find(b => b.id === id);
          const pts = d.objects.roads.flatMap(r => [r.points[0], r.points[r.points.length - 1]]).filter(p => Math.hypot(p[0] - b.x, p[1] - b.y) < 1.0);
          pts.sort((p, q) => Math.hypot(p[0] - b.x, p[1] - b.y) - Math.hypot(q[0] - b.x, q[1] - b.y));
          const [e0, e1] = pts.slice(0, 2);
          const len = Math.hypot(e1[0] - e0[0], e1[1] - e0[1]);
          const u = [(e1[0] - e0[0]) / len, (e1[1] - e0[1]) / len];
          return { id: b.id, road: b.road, x: b.x, y: b.y, river: b.river, ends: [e0, e1], yaw: Math.atan2(u[0], -u[1]) + 0.95 };
        };
        return {
          hw: { ...ends('beijiang-down-1'), wide: true, nearDist: 2.2 },
          road: { ...ends('zhenjiang-down-1'), wide: false, nearDist: 1.5 }
        };
      });
      report.bridgeSpecs = specs;
      for (const [kind, spec] of Object.entries(specs)) {
        for (const v of ['A', 'B']) {
          const res = await page.evaluate(({ spec, v }) => {
            SAMPLE_RUINS.clear();
            return SAMPLE_RUINS.bridge(spec, v);
          }, { spec, v });
          report[`bridge-${kind}-${v}`] = res;
          const [cx, cy] = res.center;
          // 近景、地面すれすれ低角度（橋の側面から水面と橋台・橋脚の接地を確認）、遠景
          await view(page, `sample-bridge-${kind}-${v}-near.png`, cx, cy, spec.nearDist, 1.32, spec.yaw);
          await view(page, `sample-bridge-${kind}-${v}-low.png`, cx, cy, spec.nearDist, 5.5, spec.yaw + 0.35);
          await view(page, `sample-bridge-${kind}-${v}-far.png`, cx, cy, 9.6, 1.35, spec.yaw);
        }
      }
      await page.evaluate(() => SAMPLE_RUINS.clear());
    }
    report.errors = errors;
  } finally { await browser.close(); }
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report, null, 1));
})();
