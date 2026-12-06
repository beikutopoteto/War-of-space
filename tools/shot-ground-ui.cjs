/* 2026-12-06 地上戦UI改修の確認写真（.shots/ground-ui/）と、項目6の見本画像（sample/）を撮る台本。
   ゲームのファイルは変更せず、見本画像は撮った画面の #roster の座標をもとに Canvas 合成で3案を書き出す。 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const SHOTS_DIR = path.resolve('.shots/ground-ui');
const SAMPLE_DIR = '/private/tmp/claude-501/-Users-bpoteto-Desktop-----/19da5eed-3029-4d09-a5e8-57855673ed38/scratchpad/ground-ui/sample';

(async () => {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  fs.mkdirSync(SAMPLE_DIR, { recursive: true });

  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  const waitFrames = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

  await page.goto('file://' + path.resolve('index.html'));
  await page.waitForFunction(() => typeof WOS !== 'undefined');

  // 1. 共有命令バー（移動・停止防衛なし）
  await page.evaluate(() => {
    const op = OPS.find(o => o.id === 'baikonur');
    WOS.start({ op: op.id, fleets: op.quick, quickOrg: true });
    setSpeed(0);
    if (talking) endTalk();
    endDeploy();
    const inf = fleets.find(f => f.team === 0 && f.groundKind === 'infantry');
    select(inf);
    camAnim = null;
    controls.target.copy(inf.pos);
    camera.position.copy(inf.pos).add(new THREE.Vector3(0, 55, 70));
    camera.lookAt(controls.target);
    controls.update();
    syncViewFromAngle();
    groundHud();
    groundDraw();
  });
  await waitFrames();
  await page.screenshot({ path: path.join(SHOTS_DIR, '01-command-bar.png') });

  // 2. 航空機巡回（確定ボタンなし・マスを押しただけで即巡回）
  await page.evaluate(() => {
    const air = fleets.find(f => f.team === 0 && ['fighter', 'attack'].includes(f.groundKind));
    if (air) {
      air.groundAirState = null;
      air.groundAirTransit = null;
      air.band = 'low';
      air.pos.copy(groundPoint(18, 22)).setY(10);
      select(air);
      camAnim = null;
      controls.target.copy(groundPoint(18, 22));
      camera.position.copy(groundPoint(18, 22)).add(new THREE.Vector3(0, 95, 70));
      camera.lookAt(controls.target);
      controls.update();
      syncViewFromAngle();
      groundAirPatrolToggle();
      groundAirPatrolTap(groundPoint(18, 22));
      groundAirPatrolTap(groundPoint(18, 12));
      groundHud();
      groundDraw();
    }
  });
  await waitFrames();
  await page.screenshot({ path: path.join(SHOTS_DIR, '02-air-patrol.png') });

  // 3. 統合で前線に入れる（＋ 項目6の見本用 #roster 撮影）
  const rosterInfo = await page.evaluate(() => {
    groundClearAiming();
    const infs = fleets.filter(f => f.team === 0 && ['infantry', 'heavyInfantry', 'vehicle'].includes(f.groundKind));
    const frontUnits = infs.slice(0, 2);
    const joinUnit = infs[2];
    const secondFrontUnits = infs.slice(3, 5);

    const p1 = groundPoint(14, 24), p2 = groundPoint(20, 24), fwd1 = groundPoint(17, 20);
    setSel(frontUnits);
    groundPlanToggle('deploy'); groundPlanTap(p1); groundPlanTap(p2); groundPlanTap(fwd1);
    const front1 = frontUnits[0].groundFrontOf;

    if (secondFrontUnits.length) {
      const q1 = groundPoint(23, 24), q2 = groundPoint(29, 24), fwd2 = groundPoint(26, 20);
      setSel(secondFrontUnits);
      groundPlanToggle('deploy'); groundPlanTap(q1); groundPlanTap(q2); groundPlanTap(fwd2);
    }

    // 前線未所属の joinUnit を選択して統合で front1 へ入れる
    setSel([joinUnit]);
    groundPlanToggle('edit');
    groundEditSetMode('merge');
    groundEditLineAction({ kind: 'front', front: front1 });
    groundClearAiming();

    camAnim = null;
    controls.target.copy(groundPoint(20, 24));
    camera.position.copy(groundPoint(20, 24)).add(new THREE.Vector3(0, 60, 75));
    camera.lookAt(controls.target);
    controls.update();
    syncViewFromAngle();
    buildRoster();
    updateRoster();
    groundHud();
    groundDraw();

    // 項目6の見本用に、前線に所属している隊の #roster ボタンの座標と前線色を取得（2つの前線の違いが分かるよう見本用の別色を付与）
    const rosterRect = document.getElementById('roster').getBoundingClientRect();
    const frontPalette = ['#4cd3ff', '#5ee08a', '#ff8c66'];
    const items = [];
    for (const f of fleets) {
      if (f.team !== 0 || !f.groundFrontOf) continue;
      const btn = document.getElementById('fl' + f.id);
      if (!btn) continue;
      const r = btn.getBoundingClientRect();
      const fi = Math.max(0, groundFronts.indexOf(f.groundFrontOf));
      const color = frontPalette[fi % frontPalette.length];
      items.push({ id: f.id, name: f.name, color, x: r.x, y: r.y, w: r.width, h: r.height });
    }
    return {
      roster: { x: rosterRect.x, y: rosterRect.y, w: rosterRect.width, h: rosterRect.height },
      items,
    };
  });
  await waitFrames();
  const frontMergePath = path.join(SHOTS_DIR, '03-front-merge.png');
  await page.screenshot({ path: frontMergePath });

  // 5. 視点の角度自動切替（真上 → 斜め）
  await page.evaluate(() => {
    setAngles(35, 80);
    controls.update();
    syncViewFromAngle();
    groundDraw();
  });
  await waitFrames();
  await page.screenshot({ path: path.join(SHOTS_DIR, '05-view-topdown.png') });

  await page.evaluate(() => {
    setAngles(35, 30);
    controls.update();
    syncViewFromAngle();
    groundDraw();
  });
  await waitFrames();
  await page.screenshot({ path: path.join(SHOTS_DIR, '05-view-oblique.png') });

  // 6. 見本画像3案（ゲームのファイルは一切変更せず、撮った画面にCanvasで枠色を描いて保存）
  const basePngB64 = fs.readFileSync(frontMergePath).toString('base64');
  const samples = [
    { file: 'sample-a-border2px.png', mode: 'a', label: '案A: 外枠 2px（前線色）' },
    { file: 'sample-b-leftbar-border.png', mode: 'b', label: '案B: 左端 4px帯＋外枠 1.5px（前線色）' },
    { file: 'sample-c-border3px-glow.png', mode: 'c', label: '案C: 外枠 3px＋内側うっすら発光（前線色）' },
  ];

  const samplePage = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  for (const s of samples) {
    const outB64 = await samplePage.evaluate(async ({ basePngB64, rosterInfo, mode, label }) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + basePngB64;
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; });

      // 右下の #roster 周辺を拡大見本として切り出し（周囲に余白 24px + 上に見出し 34px）
      const pad = 24, head = 38;
      const rx = Math.max(0, Math.floor(rosterInfo.roster.x - pad));
      const ry = Math.max(0, Math.floor(rosterInfo.roster.y - pad));
      const rw = Math.min(img.width - rx, Math.ceil(rosterInfo.roster.w + pad * 2));
      const rh = Math.min(img.height - ry, Math.ceil(rosterInfo.roster.h + pad * 2));

      const canvas = document.createElement('canvas');
      canvas.width = rw;
      canvas.height = rh + head;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#070c16';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // 見出し
      ctx.fillStyle = '#e4f0ff';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText(label, 12, 24);

      // 元画像の #roster 部分を転写
      ctx.drawImage(img, rx, ry, rw, rh, 0, head, rw, rh);

      // 各前線所属マスの枠を描画
      for (const it of rosterInfo.items) {
        const x = it.x - rx;
        const y = it.y - ry + head;
        const w = it.w;
        const h = it.h;
        ctx.save();
        if (mode === 'a') {
          ctx.strokeStyle = it.color;
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
        } else if (mode === 'b') {
          ctx.strokeStyle = it.color;
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5);
          ctx.fillStyle = it.color;
          ctx.fillRect(x, y, 4, h);
        } else if (mode === 'c') {
          ctx.fillStyle = it.color;
          ctx.globalAlpha = 0.14;
          ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
          ctx.globalAlpha = 1;
          ctx.strokeStyle = it.color;
          ctx.lineWidth = 3;
          ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
        }
        ctx.restore();
      }
      return canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
    }, { basePngB64, rosterInfo, mode: s.mode, label: s.label });

    fs.writeFileSync(path.join(SAMPLE_DIR, s.file), Buffer.from(outB64, 'base64'));
  }

  await browser.close();
  if (errors.length) {
    console.error('Page errors:', errors);
    process.exit(1);
  }
  console.log('Screenshots and samples saved successfully. Roster items:', rosterInfo.items.length);
})();
