/* NPC の指揮官のドクトリン（規範）と強さの段階。設計は docs/npc-doctrine.md。数値はすべて仮。
   普通の <script> で読むと window.WOS_DATA.npc に入る。頭（battle/npc-core.js）はこの表だけで性格が変わる。
   時間はゲーム内の秒、力の比は「自軍の力 ÷ 知っている敵の力」。 */
(() => {
  const base = {
    // 姿勢を決める比
    attack: 1.3,        // この比以上なら攻める
    break_: 0.45,       // この比より下なら遅滞（下がりながら守る）
    band: 0.15,         // 姿勢を変えにくくする幅（行ったり来たりを防ぐ）
    commit: 30,         // 姿勢を変えたあと、次に変えるまでの最短の秒
    alarm: 1,           // 本営にいる自軍の力の何倍の脅威で警報を出すか
    minInfo: 0.35,      // 敵地のうち最近見た割合がこれより低いと、攻める前に偵察する
    probeMax: 50,       // 偵察だけで待つ最長の秒
    assume: 1,          // 見ていない敵地にいると仮定する守備（平均的な1隊の何倍か）
    // 兵力の配り方
    mass: 0.6,          // 主攻に集める機動兵力の割合
    reserve: 0.2,       // 予備として残す割合
    garrison: 1,        // 前線の拠点に置く守備（平均的な1隊の何倍か）
    economy: 0.5,       // 攻めているあいだ、守備を減らす倍率
    baseGuard: 1,       // 本営に必ず置く守備
    holdRatio: 1,       // 脅威に対して守りに置く力の比
    fix: 0.5,           // 助攻（拘束）に使う力の比
    counter: 1.2,       // 取られた拠点を取り返すのに要る比
    counterWindow: 120, // 取られてから取り返しを考える秒
    cutMax: 0.5,        // 遮断の対象にするのは、守備がこの倍率以下の拠点
    // 主攻の段取り
    massing: 0.7,       // 集結で、この割合が集まったら前進
    assembleMax: 80,    // 集結を待つ最長の秒
    consolidate: 20,    // 拠点を取ったあと、次の攻撃までの秒
    abort: 0.5,         // 割り当てた力がこの割合まで減ったら攻撃を中止
    retry: 150,         // 中止した拠点を避ける秒
    layers: {
      kinds: { infantry:1, heavyInfantry:1, commando:1, vehicle:2, mechanicalAssault:2, artillery:3, guidedRocket:3 },
      tankFront: 0.1,   // 第一層に回す戦車の割合
      trailKm: 4,       // 接敵前に第二層が第一層の先頭から離れる km
      pin: { sec: 60, share: .5 }, // 膠着: 接敵後に第一層の share 以上が押し下げられたまま sec 秒続くと、砲と第二層の戦車で撃ってくる敵を破る（ユーザー決定 2026-12-05、値は仮）
      shotsToGo: 4,     // 前進を始めるまでの斉射数
      goWait: 60,       // 砲撃を待つ最長のゲーム秒
      burst: 5,         // ふだん同じ地点を撃つ斉射数
      form: { envelopRatio: 1.5, groupKm: 3, clusterKm: 1.5, reachKm: 0.5, nearSite: 1.5 },
      block: { share: 0.3, flankKm: 3, rearKm: 4, watchKm: 3 },
      raid: {
        count: 2,   // 1任務で遮断に出す偵察隊の上限
        deepKm: 6,  // 目標拠点から敵側へ補給路を探す距離
        flankKm: 3, // 目標拠点の側面に取る経由点の距離
        raidKm: 3,  // 補給路の持ち場から離れる上限
        maxSec: 240, // 補給路に到着してから支援に戻るまでの上限（ゲーム秒）
      },
      was: {
        deepKm: 8,        // 目標拠点から敵側へ進む距離
        reinforceKm: 1.5, // 増援と見る敵の、目標拠点から敵側への最小距離
        searchKm: 6,      // W.A.S. が増援を探す距離
        huntLeave: .5,    // 増援との交戦を切り上げる補給の残存割合
        scanSec: 60,      // 奥へ着いてから増援を待つゲーム秒
        returnKm: 3,      // 出発拠点から味方側へ戻る距離
        refill: 2/3,      // 前線支援を始める最大補給に対する割合
      },
    },
    // 目標の選び方（重み）
    wGoal: 2, wDist: 1, wFoe: 0.6, wCut: 0, wLost: 1, wFail: 1.5, stickObj: 0.5, vary: 0.2,
    avoid: 0,           // 経路で守りの固い拠点を避ける強さ（0 は最短を通る）
    feint: false,       // 助攻（拘束）を出すか
    // 傷んだ隊の扱い
    pull: 0.35,         // 耐久がこの割合より減った隊は、攻めに使わない（耐久は休んでも戻らない）
    pullMorale: 0.3, pullSupply: 0.2, resume: 0.7, // 士気か補給がここまで減ったら下げ、resume まで戻ったら復帰
    refitMax: 90,       // 再編で待つ最長の秒
    // 割り当ての安定
    sticky: 60, roleBias: 30, counterBias: 90, // 戦車が迫る守備への割り当て費用（ゲーム秒、仮）
    // 友軍の制限: プレイヤーの先頭の拠点より、この数の拠点ぶんまでしか先へ出ない
    allyLead: 0,
    /* 友軍が先導（プレイヤーの隊）に合わせるときの値（docs/npc-doctrine.md 5.）
       commit: 攻めに出してよい力の割合　easy: 取ってよい拠点の敵の上限（平均的な1隊の何倍か）
       rescue: 先導の力が初めのこの割合以下になったら助けに入る　finish: 知っている敵がいちばん多かったときのこの割合を切ったら攻めをやめる
       main: 先導の力のこの割合以上が向かっている拠点を、先導の攻撃目標と見る */
    ally: { commit: 0.5, easy: 0.5, rescue: 0.5, finish: 0.2, main: 0.3 },
    /* 手順のある任務（架橋・上陸・補給）の値（docs/npc-doctrine.md 9.8）
       gap / sea: 橋を架ける・海を渡るときに道のりへ上乗せする km（手間と時間のぶん）
       gapMax / seaMax: 架橋・渡海をあきらめるまでの秒　supplyGo: 主攻の補給の平均がこれ未満なら、集結で補給を待つ
       supplyWait: 補給を待つ最長の秒　supplyNeed: 補給部隊を付けるのは、任務の隊の補給の減りの合計がこれを超えたとき */
    lift: { gap: 6, sea: 8, gapMax: 120, seaMax: 240, supplyGo: 0.5, supplyWait: 40, supplyNeed: 0.3 },
    // 作戦の脳と戦闘団（地上戦の共通土台。値はすべて仮）
    brain: {
      minSize: 4,           // 戦闘団の最小隊数
      maxSize: 8,           // 戦闘団の最大隊数
      targetSize: 6,        // 戦闘団の目安隊数
      thinkSec: 20,         // 作戦の脳が全体を見直す間隔（ゲーム秒）
      attackShare: 0.65,    // 攻めに回す戦闘団の割合
      reserveShare: 0.25,   // 予備に残す戦闘団の割合
      subAttack: true,      // 主攻と別に助攻を出すか
      waveCutPower: 0.5,    // 攻め戦闘団の兵力が開始時のこの割合未満で波を切り替え
      waveCutSupply: 0.5,   // 攻め戦闘団の平均補給がこの割合未満で波を切り替え
      waveResume: 0.7,      // 予備・立て直しから次の波に出せる平均補給・士気の下限
      reinforceSplitKm: 12, // 増援が既存戦闘団からこれ以上離れていれば新戦闘団にする
    },
    defense: 'firm',    // 守るときの型（作戦が指定しなければこれ）
  };
  /* 守り方の型（docs/npc-doctrine.md 9.7）。攻めていないときの守りの値を上書きする。
     garrison: 前線の拠点に置く守備（平均的な1隊の何倍か）　holdRatio: 脅威に対して置く力の比
     abandon: 捨ててよい拠点を手放す境目（その場の自軍 ÷ 脅威 がこれ未満。0 は手放さない）
     counter: 取り返す対象（must=捨てない拠点だけ、any=何でも、depth=線が2本残るあいだ、none=しない）
     lines: front=前の線だけ持つ、all=後ろの線にも置く、threat=前線と脅威のある所　reach: 脅威に反応する距離の倍率（小さいほど近くだけ）
     opportunism: 隣の守りの薄い拠点を余力で取るか */
  const styles = {
    firm:   { name: '固守',     garrison: 1.5, holdRatio: 1.5, abandon: 0.45, counter: 'must',  counterRatio: 1.0, lines: 'threat', reach: 1,    opportunism: false },
    delay:  { name: '遅滞',     garrison: 1,   holdRatio: 1,   abandon: 0.7,  counter: 'none',  counterRatio: 1.0, lines: 'front',  reach: 1,    opportunism: false },
    mobile: { name: '機動防御', garrison: 0.3, holdRatio: 1.2, abandon: 1.0,  counter: 'any',   counterRatio: 1.0, lines: 'threat', reach: 0.35, opportunism: true,
      defense: { kinds:{was:2}, middleKm:5, rearKm:10, withdrawKm:4, flankKm:2, stopKm:4, chaseMax:2/3, lureKm:1, lureSec:20,
        keepMiddle:1, // 攻勢中に中衛が空なら主攻から戻す隊数
      } },
    depth:  { name: '縦深',     garrison: 0.8, holdRatio: 1,   abandon: 0.6,  counter: 'depth', counterRatio: 1.2, lines: 'all',    reach: 1,    opportunism: false },
  };
  const doctrines = {
    /* 地球連合: 火力と線。集めてから一方向を押す。予備を厚く持ち、補給線を守る。 */
    earth: { ...base, name: '地球連合', attack: 1.5, band: 0.3, mass: 0.7, reserve: 0.25, massing: 0.8, assembleMax: 90, consolidate: 30, feint: false, wCut: 0, avoid: 0, counter: 1.2,
      brain: { ...base.brain, attackShare: 0.6, reserveShare: 0.35, subAttack: true, waveCutPower: 0.55, waveCutSupply: 0.55, waveResume: 0.75 } },
    /* 惑星共和国: 機動と浸透。固い所を避けて回り込み、助攻で釣り、補給線を切る。予備は薄い。 */
    mars: { ...base, name: '惑星共和国', attack: 1.1, break_: 0.4, commit: 20, minInfo: 0.25, probeMax: 35, assume: 0.7,
      mass: 0.5, reserve: 0.1, garrison: 0.5, economy: 0.3, holdRatio: 0.8, massing: 0.6, assembleMax: 50, consolidate: 10,
      abort: 0.4, retry: 110, feint: true, wCut: 1.2, avoid: 1.5, counter: 1.0, pull: 0.3, defense: 'mobile',
      brain: { ...base.brain, attackShare: 0.75, reserveShare: 0.2, subAttack: true, waveCutPower: 0.45, waveCutSupply: 0.4, waveResume: 0.65 } },
  };
  /* 強さの段階: 規範は同じで、判断の速さと読みの深さだけが違う。
     think: 考える間隔（秒）　react: 状況が変わってから姿勢を変えるまでの秒　memory: 見失った敵を覚えている秒
     horizon: 脅威として数える距離（マップの差し渡しに対する割合）　tasks: 同時に出せる攻めの任務の数（1=主攻だけ、2=＋助攻、3=＋遮断）
     error: 敵の力の見積もりの誤差（±の割合） */
  const levels = {
    easy:     { think: 6,   react: 12, memory: 30,  horizon: 0.25, tasks: 1, error: 0.4 },
    standard: { think: 3,   react: 5,  memory: 60,  horizon: 0.5,  tasks: 2, error: 0.2 },
    hard:     { think: 1.5, react: 2,  memory: 120, horizon: 0.8,  tasks: 3, error: 0.05 },
  };
  /* 兵科の役。line=線を張り拠点を取る　shock=突破　fires=間接火力　screen=対空・護衛
     recon=偵察　strike=航空・W.A.S. の打撃　support=補給・工兵　escort=歩兵・戦車の随伴 */
  const roles = {
    ground: { infantry: 'line', heavyInfantry: 'line', commando: 'line', vehicle: 'shock', was: 'shock', mechanicalAssault: 'shock',
      artillery: 'fires', guidedRocket: 'fires', mobileAA: 'screen', scout: 'recon',
      fighter: 'screen', attack: 'strike', supportAircraft: 'strike', apc: 'escort', engineer: 'support', supply: 'support', sea: 'fires' },
    space: { bb: 'shock', cl: 'line', dd: 'screen', ff: 'screen', cv: 'strike', cvb: 'strike', mas: 'strike', masc: 'strike' },
  };
  // 重強化歩兵は対戦車ミサイルを持つ（ground-rules.js の weapons）。
  const counters = {ground:{heavyInfantry:['vehicle']}};
  window.WOS_DATA = window.WOS_DATA || {};
  // 兵科の力（仮）。残存耐久の割合を掛け、隻数・台数とは別に指揮官の見積もりへ渡す。
  const power = {ground:{infantry:1,heavyInfantry:1.5,commando:1,vehicle:2,was:2,mechanicalAssault:2,
    artillery:1.5,guidedRocket:1.5,mobileAA:1,scout:.4,fighter:1,attack:1.2,supportAircraft:1.2,
    apc:.2,engineer:.2,supply:.2,sea:2}};
  window.WOS_DATA.npc = { doctrines, levels, roles, counters, power, styles, auto:{returnSec:20} };
})();
