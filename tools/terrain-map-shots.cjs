/* 地形マップ（C案）の確認写真と描画時間の計測。
   出力: .shots/terrain-map/{kuwait-screen,kuwait-panel,kuwait-hover-screen,kuwait-hover-panel,exercise-screen,exercise-panel,exercise2-panel}.png
   実行: node tools/terrain-map-shots.cjs */
const fs = require('fs');
const path = require('path');
const { openGame, ROOT } = require('./browser.cjs');

(async () => {
  const outDir = path.join(ROOT, '.shots', 'terrain-map');
  fs.mkdirSync(outDir, { recursive: true });
  const { browser, page, errors } = await openGame({ width: 1600, height: 900 });
  try {
    const waitFrames = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

    const cropPanel = async name => {
      const box = await page.locator('#alt').boundingBox();
      if (!box) throw new Error('#alt boundingBox not found');
      const pad = 8;
      await page.screenshot({
        path: path.join(outDir, name),
        clip: {
          x: Math.max(0, Math.floor(box.x - pad)),
          y: Math.max(0, Math.floor(box.y - pad)),
          width: Math.min(1600, Math.ceil(box.width + pad * 2)),
          height: Math.min(900, Math.ceil(box.height + pad * 2))
        }
      });
    };

    const hoverAtKm = async (xKm, yKm) => {
      const pos = await page.evaluate(({ xKm, yKm }) => {
        const d = groundData();
        const rect = document.getElementById('groundTerrainOverlay').getBoundingClientRect();
        return {
          x: rect.left + (xKm / d.meta.widthKm) * rect.width,
          y: rect.top + (1 - yKm / d.meta.heightKm) * rect.height
        };
      }, { xKm, yKm });
      await page.mouse.move(pos.x, pos.y);
      await waitFrames();
    };

    // 1. ホルムズ撤退（kuwaitSouth）
    const kuwaitPerf = await page.evaluate(() => {
      WOS.start({ op: 'gulfWar3' });
      if (talking) endTalk();
      setSpeed(0);
      if (deploying) endDeploy();
      select(null);
      const briefBtn = document.querySelector('#hudTabs [data-tab="brief"]');
      if (briefBtn?.getAttribute('aria-expanded') === 'true') briefBtn.click();
      // 視点をサンプルに近い位置へ寄せる
      camAnim = null;
      const target = groundPoint(59, 30); target.y = 0;
      const v = new THREE.Vector3(0, 1, 0.05).normalize().multiplyScalar(220);
      controls.target.copy(target);
      camera.position.copy(target).add(v);
      camera.lookAt(target);
      controls.update();
      camera.updateMatrixWorld(true);
      groundDraw();
      renderer.render(scene, camera);

      document.getElementById('groundTabTerrain').click();
      const buildMs = groundMapStats.lastBuildMs;
      const t0 = performance.now();
      for (let i = 0; i < 50; i++) groundMapDraw(true);
      const avgOverlayMs = (performance.now() - t0) / 50;
      return { buildMs: +buildMs.toFixed(2), avgOverlayMs: +avgOverlayMs.toFixed(3) };
    });
    await waitFrames();
    await page.screenshot({ path: path.join(outDir, 'kuwait-screen.png') });
    await cropPanel('kuwait-panel.png');

    // 沼地にマウスを載せて札を出す
    const marshPt = await page.evaluate(() => {
      const d = groundData();
      let best = null, bestDist = Infinity;
      for (let i = 0; i < d.terrain.cells.length; i++) {
        if (d.terrain.cells[i] !== '沼地') continue;
        const x = ((i % d.terrain.cols) + 0.5) * d.meta.cellKm;
        const y = (Math.floor(i / d.terrain.cols) + 0.5) * d.meta.cellKm;
        if (!groundPass(x, y, 'vehicle')) continue;
        if (groundFactor(groundWorldX(x), groundWorldZ(y), 'vehicle') !== 0.3) continue;
        const dist = Math.hypot(x - 80.6, y - 22.2);
        if (dist < bestDist) { bestDist = dist; best = { x, y }; }
      }
      return best || { x: 50, y: 30 };
    });
    await hoverAtKm(marshPt.x, marshPt.y);
    const kuwaitHoverText = await page.locator('#groundTerrainInfo').innerText();
    await page.screenshot({ path: path.join(outDir, 'kuwait-hover-screen.png') });
    await cropPanel('kuwait-hover-panel.png');

    // 2. 広域バイコヌール演習（baikonur2）
    const baikonurPerf = await page.evaluate(() => {
      WOS.start({ op: 'baikonur' });
      if (talking) endTalk();
      setSpeed(0);
      if (deploying) endDeploy();
      select(null);
      groundDraw();
      renderer.render(scene, camera);
      document.getElementById('groundTabTerrain').click();
      const buildMs = groundMapStats.lastBuildMs;
      const t0 = performance.now();
      for (let i = 0; i < 50; i++) groundMapDraw(true);
      const avgOverlayMs = (performance.now() - t0) / 50;
      return { buildMs: +buildMs.toFixed(2), avgOverlayMs: +avgOverlayMs.toFixed(3) };
    });
    await waitFrames();
    await hoverAtKm(42, 46);
    const baikonurHoverText = await page.locator('#groundTerrainInfo').innerText();
    await page.screenshot({ path: path.join(outDir, 'exercise-screen.png') });
    await cropPanel('exercise-panel.png');

    // 3. 地上演習（exercise2）＋広域盤（field150 / field300）の生成時間
    const otherPerf = await page.evaluate(() => {
      WOS.start({ op: 'groundExercise2' });
      if (talking) endTalk();
      setSpeed(0);
      if (deploying) endDeploy();
      select(null);
      groundDraw();
      renderer.render(scene, camera);
      document.getElementById('groundTabTerrain').click();
      const exercise2Ms = +groundMapStats.lastBuildMs.toFixed(2);
      const res = { exercise2Ms };
      for (const id of ['field150', 'field300']) {
        groundTerrainId = id;
        groundMapRenderedData = null;
        groundMapEnsureBase();
        res[id + 'Ms'] = +groundMapStats.lastBuildMs.toFixed(2);
      }
      groundTerrainId = null;
      groundMapRenderedData = null;
      groundMapEnsureBase();
      groundMapDraw(true);
      return res;
    });
    await waitFrames();
    await hoverAtKm(23, 21);
    await cropPanel('exercise2-panel.png');

    console.log('PERF', JSON.stringify({ kuwaitSouth: kuwaitPerf, baikonur2: baikonurPerf, other: otherPerf }));
    console.log('KUWAIT_HOVER', kuwaitHoverText.replace(/\n/g, ' | '));
    console.log('BAIKONUR_HOVER', baikonurHoverText.replace(/\n/g, ' | '));
    if (errors.length) {
      console.error('PAGE_ERRORS', errors);
    }
  } finally {
    await browser.close();
  }
})();
