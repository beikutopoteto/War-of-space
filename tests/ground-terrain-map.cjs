/* 地上戦の地形マップの確認（2026-12-10 から任務欄の中。battle/ground-mission.js）。
   任務欄に出ること・たたんだときの描画スキップ・地図描画・マウスホバーの地点情報（実関数との一致）・クリック視点移動・全盤対応・宇宙戦非表示を検査する。 */
async function checkGroundTerrainMap(page, check) {
  const res = await page.evaluate(() => {
    const out = {};
    // 1. ホルムズ撤退（kuwaitSouth）で起動
    reset({ op: 'gulfWar3' }); setSpeed(0); if (talking) endTalk(); if (deploying) endDeploy();
    const goal = document.getElementById('goal');
    const goalMap = document.getElementById('goalMap');
    const tabs = document.getElementById('groundAltTabs');
    const panel = document.getElementById('groundTerrainTab');
    const base = document.getElementById('groundTerrainBase');
    const overlay = document.getElementById('groundTerrainOverlay');
    const info = document.getElementById('groundTerrainInfo');
    updateGoal();

    out.initialClosed = tabs.hidden && panel.hidden && !goalMap.hidden && goal.classList.contains('gmap') && goalMap.contains(overlay) && groundMapOpen;

    // 任務欄をたたむとオーバーレイを描画しない
    goal.classList.add('fold');
    const beforeClosed = groundMapStats.overlayCount;
    groundMapDraw(true);
    out.skippedWhenClosed = groundMapStats.overlayCount === beforeClosed;
    goal.classList.remove('fold');
    groundMapDraw(true);
    out.opened = groundMapStats.overlayCount === beforeClosed + 1;

    // 地図が描かれている（単色・透明でない）
    const bData = base.getContext('2d').getImageData(0, 0, base.width, base.height).data;
    const colors = new Set();
    for (let i = 0; i < bData.length; i += 40) {
      if (bData[i + 3] > 0) colors.add((bData[i] >> 4) + ',' + (bData[i + 1] >> 4) + ',' + (bData[i + 2] >> 4));
    }
    out.baseDrawn = base.width >= 150 && base.height >= 80 && colors.size >= 8;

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
    out.hoverShowsCard = infoText.includes('標高') && infoText.includes('装軌') && infoText.includes('装輪') && infoText.includes('歩兵') && !document.getElementById('groundPointInfo').hidden;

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
      updateGoal();
      otherMaps[opId] = !goalMap.hidden && base.width >= 150 && document.getElementById('groundTerrainContourNote').textContent.includes('等高線');
    }
    // wide-fields (field150) は terrain 切り替えで確認
    groundTerrainId = 'field150';
    groundMapRenderedData = null;
    groundMapEnsureBase();
    otherMaps.field150 = base.width >= 150 && document.getElementById('groundTerrainContourNote').textContent.includes('等高線');
    groundTerrainId = null;
    out.otherMaps = otherMaps;

    // 地図から離れると地点情報は消える
    overlay.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
    out.closedBack = document.getElementById('groundPointInfo').hidden;

    // 宇宙戦ではタブも地図も出ない
    reset({ op: 'charybdis' });
    updateGoal();
    out.hiddenInSpace = goalMap.hidden && !goal.classList.contains('gmap') && panel.hidden;

    return out;
  });

  check(res.initialClosed && res.skippedWhenClosed && res.opened && res.closedBack,
    '地形マップ: 任務欄に出る・たたむと描画スキップ・地点情報が消える', JSON.stringify(res));
  check(res.baseDrawn && res.overlayDrawn,
    '地形マップ: 地形・等高線とオーバーレイの描画', JSON.stringify({ base: res.baseDrawn, overlay: res.overlayDrawn }));
  check(res.hoverShowsCard && res.matchesGameRules && res.clickMovesCamera,
    '地形マップ: 地点情報・実関数一致・クリック視点移動', JSON.stringify({ hover: res.hoverShowsCard, rules: res.matchesGameRules, click: res.clickMovesCamera }));
  check(res.otherMaps.groundExercise2 && res.otherMaps.baikonur && res.otherMaps.field150,
    '地形マップ: 複数地上盤（exercise2・baikonur2・field150）で動作', JSON.stringify(res.otherMaps));
  check(res.hiddenInSpace,
    '地形マップ: 宇宙戦では非表示', JSON.stringify({ hiddenInSpace: res.hiddenInSpace }));
}


/* 地上戦の画面の組み替え（2026-12-10）と、作戦中の緊急通信（2026-12-09）の確認 */
async function checkGroundMissionHud(page, check) {
  const res = await page.evaluate(() => {
    const out = {};
    reset({ op: 'mesopotamia' }); setSpeed(0); if (talking) endTalk(); if (deploying) endDeploy();
    updateGoal();
    out.goal = document.getElementById('gmGoal').textContent === op.groundScript.goalShort && /^\d+:\d\d$/.test(document.getElementById('gmRemain').textContent)
      && document.querySelectorAll('#gmSites div').length === groundSites.length && document.querySelectorAll('#gmSites div.key').length === 2;
    // 自動⇄命令（歩兵）と高度（航空機）の切り替え
    const inf = fleets.find(f => f.team === 0 && f.alive && f.groundKind === 'infantry' && groundCommandAllowed(f, 'stance'));
    select(inf); groundHud();
    const st = document.getElementById('groundStanceToggle'), s0 = inf.stance;
    st.click(); const s1 = inf.stance; st.click();
    out.stance = s0 === 'engage' && s1 === 'evade' && inf.stance === 'engage' && document.getElementById('groundBandToggle').hidden;
    // 重ねるもの: 雲を消すと雲の群れが見えなくなる、前線の線を足すと戦場とミニマップに出る
    groundScriptApply({ frontLine: { id: 't', label: '試験の線', pts: [[20, 20], [30, 20]] } });
    out.front = groundFrontLines.length === 1 && !!groundFrontLines[0].visual?.mesh?.parent;
    groundLayerSet('front', false); out.frontOff = !groundFrontLines[0].visual; groundLayerSet('front', true);
    groundLayerSet('clouds', false); groundWeatherDraw(.05);
    const st2 = groundWeatherLookState; out.cloudsOff = !st2?.clouds || !st2.clouds.group.visible; groundLayerSet('clouds', true);
    // 作戦中の緊急通信: 一言 → 枠 → 命令の枚 → 一言。止まっている間は進まない
    const fl = op.groundScript.events.find(e => e.id === 'reliefMain').do.find(a => a.flash).flash;
    const sec0 = gameSec;
    groundFlashStart(fl);
    out.pre = talking && talkWho.textContent === fl.pre[0];
    nextTalk();
    out.flash = groundFlashOn && !document.getElementById('groundFlash').hidden;
    document.querySelector('#groundFlash .gf-go').click();
    out.orders = menuOpen && !document.getElementById('menu').hidden && document.getElementById('briefTitle').textContent.startsWith('作戦中の命令');
    document.getElementById('briefResume').click();
    out.post = !menuOpen && talking && talkText.textContent.startsWith('……新兵と見抜かれた');
    endTalk();
    out.resumed = !talking && !groundFlashOn && !menuOpen && gameSec === sec0;
    // 任務欄の「作戦説明」: 命令が出たあとは命令の段も並ぶ
    document.getElementById('gmBrief').click();
    out.brief = menuOpen && document.getElementById('briefTitle').textContent.startsWith('作戦説明') && WOS_MENU.briefingGroupCodes().length === op.briefing.groups.length + op.briefing.midop.groups.length && WOS_MENU.briefingGroupCodes().at(-1) === op.briefing.midop.groups[0].code;
    WOS_MENU.closeMidBriefing();
    out.closed = !menuOpen && document.getElementById('menu').hidden;
    reset({ op: 'charybdis' });
    return out;
  });
  check(res.goal && res.stance, '地上の画面: 任務欄（短い目標・残り時間・拠点の一覧）と自動⇄命令', JSON.stringify(res));
  check(res.front && res.frontOff && res.cloudsOff, '地上の画面: 引いた線と、重ねるもの（前線・雲）のオンオフ', JSON.stringify(res));
  check(res.pre && res.flash && res.orders && res.post && res.resumed && res.brief && res.closed, '緊急通信: 一言→枠→命令の枚→一言→戦闘に戻る、作戦説明に命令の段', JSON.stringify(res));
}

module.exports = { checkGroundTerrainMap, checkGroundMissionHud };
