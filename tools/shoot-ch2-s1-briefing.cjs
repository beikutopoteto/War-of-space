// 第二章第1節「ホルムズ撤退」（gulfWar3）の実際のゲーム作戦説明画面を全枚（俯瞰3枚＋作戦5枚、動く枚は全コマ）撮影する。
// 使い方: node tools/shoot-ch2-s1-briefing.cjs [出力フォルダ]
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, '.shots/ch2-s1-briefing'));
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', e => { console.error('PAGEERROR:', e); pageErrors.push(e); });
  page.on('console', m => { if (m.type() === 'error') console.error('CONSOLE:', m.text()); });

  // Three.js の CDN をローカルの node_modules/three に差し替え（オフライン・file:// で確実に動かす）
  const threeMap = (url) => {
    if (url.includes('three.min.js')) return path.join(ROOT, 'node_modules/three/build/three.min.js');
    const m = url.match(/three@0\.128\.0\/(.+)$/);
    if (m) return path.join(ROOT, 'node_modules/three', m[1]);
    return null;
  };
  await page.route('**/*', route => {
    const u = route.request().url();
    const local = threeMap(u);
    if (local && fs.existsSync(local)) {
      return route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(local) });
    }
    if (/^https?:\/\/fonts\./.test(u)) return route.abort();
    return route.continue();
  });

  // デバッグの全作戦解放で gulfWar3 を開ける状態にする
  await page.addInitScript(() => {
    localStorage.setItem('wos.debug', JSON.stringify({ free: true }));
  });

  await page.goto('file://' + path.join(ROOT, 'index.html'));
  await page.waitForSelector('#mainNav button', { timeout: 10000 });

  // タイトル → 出撃 → オフライン → ホルムズ撤退 → 作戦説明
  await page.click('#mainNav button[data-go="mode"]');
  await page.waitForSelector('.scr[data-s="mode"] button[data-go="sortie"]');
  await page.click('.scr[data-s="mode"] button[data-go="sortie"]');
  await page.waitForSelector('[data-op="gulfWar3"]');
  await page.click('[data-op="gulfWar3"]');
  await page.waitForSelector('#goBrief');
  await page.click('#goBrief');
  await page.waitForSelector('#briefingView .br-svg');

  // フェードインアニメを止める（見本と同じ条件で撮る）
  await page.addStyleTag({ content: '#briefingView .br-new{animation:none!important}' });

  const plan = [
    [0, 0, 'a-01.png'],
    [1, 0, 'a-02-1.png'],
    [1, 1, 'a-02-2.png'],
    [1, 2, 'a-02-3.png'],
    [2, 0, 'a-03.png'],
    [3, 0, 'b-01.png'],
    [4, 0, 'b-02-1.png'],
    [4, 1, 'b-02-2.png'],
    [4, 2, 'b-02-3.png'],
    [5, 0, 'b-03-1.png'],
    [5, 1, 'b-03-2.png'],
    [5, 2, 'b-03-3.png'],
    [6, 0, 'b-04-1.png'],
    [6, 1, 'b-04-2.png'],
    [7, 0, 'b-05.png']
  ];

  for (const [gi, k, name] of plan) {
    const ok = await page.evaluate(([g, s]) => window.WOS_MENU.showBriefingStage(g, s), [gi, k]);
    if (!ok) throw new Error(`showBriefingStage(${gi}, ${k}) が失敗`);
    await page.waitForTimeout(120);
    await page.screenshot({ path: path.join(OUT, name) });
  }

  // 次へ／前へボタンで俯瞰(3/8)↔作戦(4/8)を往復できることも確認
  const navOk = await page.evaluate(() => {
    window.WOS_MENU.showBriefingStage(2, 0);
    document.getElementById('briefNext').click();
    const afterNext = document.querySelector('#briefingView .br-count').textContent;
    document.getElementById('briefPrev').click();
    const afterPrev = document.querySelector('#briefingView .br-count').textContent;
    return afterNext === '4 / 8' && afterPrev === '3 / 8';
  });
  if (!navOk) throw new Error('俯瞰↔作戦の前後送り確認に失敗');

  await browser.close();
  if (pageErrors.length) throw new AggregateError(pageErrors, '撮影中にページ例外');
  console.log(`撮影完了: ${plan.length}枚 -> ${OUT}`);
})().catch(e => { console.error(e); process.exit(1); });
