/* 地上戦の左パネル「地形」タブ（C案）の確認。
   タブ開閉・地図描画・マウスホバーの地点情報（実関数との一致）・クリック視点移動・全盤対応・宇宙戦非表示を検査する。 */
async function checkGroundTerrainMap(page, check) {
  const res = await page.evaluate(() => {
    const out = {};
    // 1. ホルムズ撤退（kuwaitSouth）で起動
    reset({ op: 'gulfWar3' }); setSpeed(0); if (talking) endTalk(); if (deploying) endDeploy();
    const alt = document.getElementById('alt');
    const tabs = document.getElementById('groundAltTabs');
    const tabOps = document.getElementById('groundTabOps');
    const tabTerrain = document.getElementById('groundTabTerrain');
    const panel = document.getElementById('groundTerrainTab');
    const base = document.getElementById('groundTerrainBase');
    const overlay = document.getElementById('groundTerrainOverlay');
    const info = document.getElementById('groundTerrainInfo');

    out.initialClosed = !tabs.hidden && panel.hidden && !alt.classList.contains('ground-terrain-open') && tabOps.getAttribute('aria-selected') === 'true';

    // 閉じた状態ではオーバーレイを描画しない
    const beforeClosed = groundMapStats.overlayCount;
    groundMapDraw(true);
    out.skippedWhenClosed = groundMapStats.overlayCount === beforeClosed;

    // タブを開く
    tabTerrain.click();
    out.opened = !panel.hidden && alt.classList.contains('ground-terrain-open') && tabTerrain.getAttribute('aria-selected') === 'true';

    // 地図が描かれている（単色・透明でない）
    const bData = base.getContext('2d').getImageData(0, 0, base.width, base.height).data;
    const colors = new Set();
    for (let i = 0; i < bData.length; i += 40) {
      if (bData[i + 3] > 0) colors.add((bData[i] >> 4) + ',' + (bData[i + 1] >> 4) + ',' + (bData[i + 2] >> 4));
    }
    out.baseDrawn = base.width >= 200 && base.height >= 100 && colors.size >= 8;

    const oData = overlay.getContext('2d').getImageData(0, 0, overlay.width, overlay.height).data;
    let overlayNonEmpty = 0;
    for (let i = 3; i < oData.length; i += 16) if (oData[i] > 0) overlayNonEmpty++;
    out.overlayDrawn = overlayNonEmpty > 20;

    // マウスを載せると地点情報が出る（沼地や平地で実関数と一致）
    const rect = overlay.getBoundingClientRect();
    const hoverX = rect.left + rect.width * 0.55;
    const hoverY = rect.top + rect.height * 0.55;
    overlay.dispatchEvent(new PointerEvent('pointermove', { clientX: hoverX, clientY: hoverY, bubbles: true }));
    const infoText = info.textContent;
    out.hoverShowsCard = infoText.includes('標高') && infoText.includes('装軌') && infoText.includes('装輪') && infoText.includes('歩兵');

    const kmPt = groundMapEventToKm({ clientX: hoverX, clientY: hoverY });
    const inspected = groundMapInspect(kmPt.xKm, kmPt.yKm);
    const wx = groundWorldX(kmPt.xKm), wz = groundWorldZ(kmPt.yKm);
    const expectedVeh = groundPass(kmPt.xKm, kmPt.yKm, 'vehicle') ? groundFactor(wx, wz, 'vehicle') : 0;
    const expectedWhl = groundPass(kmPt.xKm, kmPt.yKm, 'wheel') ? groundFactor(wx, wz, 'wheel') : 0;
    const expectedInf = groundPass(kmPt.xKm, kmPt.yKm, 'infantry') ? groundFactor(wx, wz, 'infantry') : 0;
    out.matchesGameRules = inspected.movement.vehicle === expectedVeh && inspected.movement.wheel === expectedWhl && inspected.movement.infantry === expectedInf;

    // クリックでカメラが移動する
    camAnim = null;
    overlay.dispatchEvent(new MouseEvent('click', { clientX: rect.left + rect.width * 0.4, clientY: rect.top + rect.height * 0.4, bubbles: true }));
    out.clickMovesCamera = !!camAnim;

    // 他の地上盤（exercise2, baikonur2, field150）でも描画できる
    const otherMaps = {};
    for (const opId of ['groundExercise2', 'baikonur']) {
      reset({ op: opId }); setSpeed(0); if (talking) endTalk(); if (deploying) endDeploy();
      tabTerrain.click();
      otherMaps[opId] = !panel.hidden && base.width >= 200 && document.getElementById('groundTerrainContourNote').textContent.includes('等高線');
    }
    // wide-fields (field150) は terrain 切り替えで確認
    groundTerrainId = 'field150';
    groundMapRenderedData = null;
    groundMapEnsureBase();
    otherMaps.field150 = base.width >= 200 && document.getElementById('groundTerrainContourNote').textContent.includes('等高線');
    groundTerrainId = null;
    out.otherMaps = otherMaps;

    // 操作タブへ戻せる
    tabOps.click();
    out.closedBack = panel.hidden && !alt.classList.contains('ground-terrain-open');

    // 宇宙戦ではタブも地図も出ない
    reset({ op: 'charybdis' });
    out.hiddenInSpace = tabs.hidden && panel.hidden && !alt.classList.contains('ground-terrain-open');

    return out;
  });

  check(res.initialClosed && res.skippedWhenClosed && res.opened && res.closedBack,
    '地形マップ: タブ開閉と閉時の描画スキップ', JSON.stringify(res));
  check(res.baseDrawn && res.overlayDrawn,
    '地形マップ: 地形・等高線とオーバーレイの描画', JSON.stringify({ base: res.baseDrawn, overlay: res.overlayDrawn }));
  check(res.hoverShowsCard && res.matchesGameRules && res.clickMovesCamera,
    '地形マップ: 地点情報・実関数一致・クリック視点移動', JSON.stringify({ hover: res.hoverShowsCard, rules: res.matchesGameRules, click: res.clickMovesCamera }));
  check(res.otherMaps.groundExercise2 && res.otherMaps.baikonur && res.otherMaps.field150,
    '地形マップ: 複数地上盤（exercise2・baikonur2・field150）で動作', JSON.stringify(res.otherMaps));
  check(res.hiddenInSpace,
    '地形マップ: 宇宙戦では非表示', JSON.stringify({ hiddenInSpace: res.hiddenInSpace }));
}

module.exports = { checkGroundTerrainMap };
