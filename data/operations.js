/* War of Space data: operations (maps). Values are provisional (see docs/menu.md).
   Classic script; goes into window.WOS_DATA. The first operation is the exercise (演習) 要塞カリュブディス攻略戦; its quick fleets are used for クイック出撃. */
window.WOS_DATA=window.WOS_DATA||{};

/* 作戦。座標は [x, z]（-z が北＝敵側）、alt は高度（上が +）。要塞は戦場の中央に置く。
   艦隊の書き方は docs/code.md の「艦隊の仕様の形式」と同じ。艦の形は type（全艦同じ艦種）か comp（{艦種: 隻数}）で決まる。
   name / summary / threat: 出撃画面に出す名前と説明　brief: 作戦開始時の作戦概要
   shipNames: {艦種: 呼び名} この作戦の艦隊の札で、艦種をこの名前で出す（まだ知らない艦種。第1・2節の突撃揚陸艦）
   date / start: 画面左上の日付と開始時刻。宇宙の時計は1秒で15分進む（下の span か clockScale を書いた作戦は別）。地上戦はゲームの1秒で1分進む。日をまたぐと日付も進む
   deploy: 出撃した戦区軍の立方体の中心 [x, z]（立方体の前方は北）
   deployZone: 始まる前に戦区軍を置ける範囲 {pos:[x,z], r}（書かなければ deploy から半径60の円）
   sectors: 戦場に出す宙域の名前　fortress: 要塞（装甲 hp を0にすると勝利）
     fortress.hangar / launchR: 要塞の艦載機（母艦と同じ {ftr, was}）と発進距離
     fortress.sortie: 装甲が below（割合）を切ったら、fleets（名前）の敵艦隊が持ち場を離れて迎撃に出る [{below, fleets, every?, log?}]。
       every（秒）を書くと、自軍に近い隊から every 秒ごとに1隊ずつ出る（書かなければ全隊が一斉に出る）
   chase: 要塞を壊したあとの追撃 {fleet（逃げる艦隊の名前）, exit:{pos, alt}（逃げる先、地図に輪を出す）, reach, text（任務欄）, phase, log, escapeLog}。
     その艦隊は exit へ逃げ、ほかの敵艦隊は自軍を攻撃しに来る。沈めれば完全勝利（result.perfect / perfectLog）、
     reach 以内まで逃げられたら普通の勝利（result.escape）。書かなければ要塞の撃破で勝ち
   quick: 決まった艦隊の作戦と、演習のクイック出撃で使う自軍　enemies: 開戦時の敵艦隊
     ai:'guard' は持ち場から leash 以内に来た敵だけを追う。ai:'hunt' は見えている敵を追い、
     見えないときは watch の位置で待つ。
   reinforcements: 増援。after は開戦から何分後か（作戦の時計）、arrow は登場時の矢印の向かう先、log は通知
   result: 勝敗の文。win / lose は結果画面、winLog / loseLog は解説パネル
   ここから下は省略できる:
   chapter: 出撃画面に出す章と節　forces:'fixed' なら戦区軍を使わず quick の艦隊で戦う（ストーリーの作戦）
   center: 中央の物。'station' は中継ステーション（攻撃の対象ではない）。fortress を書かなければ要塞は出ない
   phase: 開始時の段階の名前　exit: 離脱点 {pos, alt}（地図に輪を出す）　view: 最初の視点 {target:[x,z], dist, dir?:カメラの向き [x,y,z]}
   events: 時刻の出来事 [{after, log?, phase?, fleet?, arrow?, blast?:[x,z,alt]}]（reinforcements と同じ形で、まとめて時刻順に起きる）
   convoy: 輸送船団 {fleet, depart, route:[{pos, alt}…], boardText?, escortText?}。depart 分まで乗船して動かず、そのあと route をたどる。最後の点が離脱点。
     boardText / escortText は左上の任務欄に出す指示（乗船中 / 出港後）
   win: {type:'escort', lose} なら、船団が離脱点を越えれば勝ち、輸送船を lose 隻失えば負け（書かなければ要塞の撃破で勝ち）
   onEnemyWAS: 敵の W.A.S. が初めて出撃したときの通知 [見出し, 本文]、または [[見出し, 本文], …]（続けて出す）
   station: 守るステーション {name, sub, hp, dps, range, radius, vis, hangar?:{ftr}, launchR?}（hangar は近づいた敵へ出す艦載機）
   talk: 作戦の前後の会話 {before, win, lose}。どれも [[話し手, 台詞], …]。話し手を '' にすると地の文
     台詞の {player} は主人公の名前（オプション、空ならミナセ。ユーザー決定 2026-11-29）。ふだんは階級で呼び、名前は辞令など決まった場面だけ
   reward: クリアでもらえる資金（技術ツリーに使う。2回目からは data/tech.js の reward.replay、演習は reward.exercise の割合）
   aid: 初めてクリアしたときに一度だけもらえる資金 {funds, name, by?}（name は結果に出す名前。by:'prep' はクリアでは渡さず、準備画面のチュートリアル（data/tech.js prepTutorial の aid）で渡す）
   group: {name, sync} 決まった艦隊（quick）で戦うとき、全艦隊をこの戦区軍にまとめる
   result.loseBlast: 負けたときに爆発させる位置 [x, z, alt]
   field:'convoy' なら作戦フィールドの中心が輸送船団になり、船団と一緒に動く（枠の半径215、自軍は枠の外へ出られない）。
     convoy.depart を 0 にすると最初から航行する。convoy.sailSub は航行中の説明、pointName は任務欄でのゴールの名前
   clouds: プラズマ雲 [{pos, alt, r}]。中の艦は見える距離が半分、外から見つかる距離も半分（両方中なら4分の1）、速度1.1倍
   events の rel:true: fleet.pos と arrow.pos を作戦フィールドの中心からの位置で書く
   events の onSpot:{min, delay}: 敵に見つかったら delay 分後（min 分より前にはしない）に早める
   ai:'scout' は戦わずに見張る（見つけた相手から距離を取ってついていく）。patrol:[[x,z],…] はフィールドの中心からの巡回点（高度は watch.alt）
   ai:'pursue' は見えている相手を攻撃し、見えなければ最後に見つけた位置へ、そのあとは前方の雲を近い順に探す
   spotLog / shakeLog: 敵に見つかったとき / 振り切ったときの通知
   rescue: 救難信号 {after, pos（フィールドの中心から）, fleet, need（秒）, reach, lure?（向かってくる偵察隊の名前）, log, doneLog, lostLog}
   talk の台詞に3つ目の要素 'rescued' / '!rescued' を付けると、救助した / しなかったときだけ出す
   ここから下は第4節「デナリの盾」で足したもの（数値はすべて仮）:
   body: 戦場の中央の大きな天体 {name, sub, r, blocks:[{name, sub, pos, alt}], port:{name, pos, alt, r}}。艦は中に入れない（表面の外へ押し出す）。
     blocks は居住区。そのまわりが民間区画（civil.r）。port は宇宙港の輪（carrier が着陸する場所）
   civil: 民間区画と住民の被害 {pop, cap, r, perDmg, perCraft, perSink, perRaid, logs:[[割合, 話し手, 台詞]…], firstLog}。
     自軍と友軍の砲が区画の中の敵艦（小型機は除く）に与えた打撃 1 につき perDmg 人（艦載機は perCraft 人）、区画の中で敵艦が沈むと perSink 人、
     敵の ai:'raid' が居住区を撃った打撃 1 につき perRaid 人。cap を超えると負け。友軍は区画の中の敵を撃たない
   debris: 採掘の岩くずの雲 [{pos:[x,z], alt, r}]（球をいくつも重ねて塊にする）。debrisTilt: 見た目の傾き（度、東西の軸のまわり。北が高い）。見る艦と見られる艦を結ぶ線が雲を通ると見えない（DEBRIS_NEAR 以内は見える）。中の艦は遅くなる
   carrier: この節だけの艦（戦闘母艦）{fleet, at:[x,z], exit:{pos, alt, r}, landEvents, evacEvents, 会話と文}。
     出撃すると自動で自軍の一覧の最後に出る（技術ツリーと部隊編成には入らない。研究の3割も効かない）。
     宇宙港の輪の中で止まると着陸し（landPhase の段階。占領）、そこから動けない。evac:{lost, max} のきっかけ（友軍の隊がひとつ全滅、
     line（友軍の戦艦の隊の名前）が lost の割合だけ沈む、着陸から max 分）で作戦変更（evacLogs）になり、収容が始まる（段階「収容」）。
     収容は1時間に rate 人で、people 人（上限）で満員（fullLogs）。cut:{min, sunk, carrier} があると、収容を min 分したあと、
     line が sunk の割合だけ沈むか、carrier の耐久が carrier の割合を切ると切り上げる（doneLogs）。evacLogs・doneLogs・fullLogs は
     戦闘を止めて見せる会話（ログにも残る）。そのあと exit に着けば勝ち、沈めば負け。会話と通知の {boarded} は乗せた人数、
     {remain} は残った住民（civil.pop − 乗せた人数）。slowFull は満員のときに遅くなる割合（乗せた人数に比例）。landEvents は着陸から、evacEvents は作戦変更から何分後かの出来事（events と同じ形）。
     友軍の hold:true は、敵（艦隊と砲台）を倒し終えると、持ち場へ戻らず、ばらけて居住区の近く（民間区画の縁の外）で待つ（ユーザー決定 2026-10-13）。友軍の protect は ai:'protect' で守るもの（'carrier' か 'block:N'）。
   keepOut:true の艦隊（events の ai でも付けられる）は民間区画の中に入らない（区画の縁へ押し出す）
   events の ai:{fleets:[名前], ai, ...} は、その名前の艦隊の ai を変える（敵も友軍も）。ai.log は、その艦隊が一つでも残っていれば出す通知
     ai:'withdraw'（敵。第2節で足した）は戦うのをやめ（撃たず、小型機を出さずに戻し）、北へ向かい、作戦フィールドの枠の外（20）へ出ると戦場から消える
   ai:'shield' は損害が below（割合）を超えると持ち場の居住区（block の番号）のそばへ下がる。ai:'raid' は居住区を撃ちに行き、
     間にいる艦を先に撃つ。友軍の ai:'protect' は受け持ち（protect。なければいちばん近いもの）の carrier か居住区と、近くの敵の真ん中の間に出て守る（区画の外に立つ）。prey:'carrier' の艦隊は carrier を先に狙う。ai:'leave' は離脱点へ向かい、着くと戦場から抜ける
   spare:['carrier'] の艦隊（とその小型機）は carrier を狙わない。prey:'ally' の艦隊（と小型機）は友軍を先に狙う。居住区は ai:'raid' の艦隊しか撃たない
   ace:true の艦隊は別の色（TEAM_COL の 3、アルバレスの隊）で描く。craft:{was:{dmg, hp, eva}} は小型機の強さの倍率。
   ace と letGo:true の艦隊は、撤退になると追わず（持ち場を守るだけ）、小型機を戻し、離脱点へ向かう友軍を撃たない。
     ほかの敵は撤退になると ai:'chase'（まわり45のこちらの艦を先に叩き、いなければユーコンを追って撃つ。spare は外れる。2026-10-17）。
     carrier.cut.allies: 本軍（友軍の隊）の隻数がその割合だけ沈むと切り上げ（sunk と carrier の代わり。第4節は lastWave.allies に移した）。撤退ではユーコンにいちばん近い友軍の1隊がつき（leave）、
     残りは mode 'rear'（残ってユーコンに近い敵から叩く）。doneLogs・fullLogs の {escort} はつく隊の名前。evac を書かなければ着陸と同時に作戦変更（2026-10-17）
     events の mass.units: 隊の数を決める（書けば plus の代わり。own も数に入る）。events の mass.tag: その波の隊に付ける印。carrier.lastWave:{of, lost, gap, allies, after, mass, log, atRetreat}: 収容中、印 of の隊の隻数の lost が沈み、その波から gap 分たつか、本軍の隻数の allies が沈むと mass の波が来て、after 分後に撤退が始まる（log は1行か行の並び。{units} は隊の数。2026-10-17）。atRetreat: ほかの理由で先に撤退になっても、撤退の始まりにその波が来る。pullBack: その波が来たら ace と letGo の隊が引き上げる
   clockScale: 作戦の時計の進み方の倍率（書かなければ 1。0.5 なら戦闘の1秒で7.5分。span を書いた作戦では使わない）
   weather: 地上戦の天候 [{at:作戦開始からの分, type:'rain'|'storm'|'snow'|'blizzard'|'fog'|'sandstorm'|'heat'|null}]。書いた作戦だけに降る（ユーザー決定 2026-12-09）。夜は書かなくても作戦の時計で来る。効き目と見た目は data/ground-rules.js の weather
   ここから下は第5節「フェブルアーリア防衛戦」で足したもの（数値はすべて仮）:
   sky: 背景の天体 {sun:[x,y,z]（太陽光の向き）, earth / moon / mars / februaria:{pos:[x,y,z], r}}。位置はカメラからの相対（寄り引きで大きさが変わらない）。
     書かなければ今までの青い星。大きさと位置は docs/maps.md 6.5（物理の4倍に誇張する案2）
   base.garrison.troop と base.troops（2026-10-18、ユーザー決定: 揚陸艇が共和国の強化歩兵を降ろす。仕組みは battle/sim.js の「the landing craft」と「the enemy's armoured infantry」。数値は仮）:
     敵の type:'lc'（揚陸艇）・ai:'drop' の隊は、drop / drops のゲートのそばの砲台（尽きたらゲート）の脇の岩に降り、troops.unload 秒で1隻 troops 点の強化歩兵を降ろして北へ帰る（2026-10-20 から1点は約1個中隊＝4個小隊。前の点の4つ分）。
     強化歩兵は troops.seek の中の近い砲台、なければ近い開いたゲートへ troops.speed で岩の上を進み、出会ったこちらの強化歩兵（砲台とゲートのまわり）と撃ち合う
     （1点が1秒に相手を troops.kill 点。こちらは陰にいるので troops.cover 分の1）。こちらがいなければ、砲台は1点1秒に troops.gun（耐久の倍率をかける）削り、
     ゲートは最後のゲートのシールドが尽きてから、作戦の1時間に troops.enter 点ずつ中へ入り、1点ごとに garrison.troop 守備隊が減る。log は降りたとき、inLog は初めて入ったとき
   body の c:[x,y,z] は天体の中心（書かなければ原点）。sq は3軸の比、face / faceA は戦場に向いた側だけを作るときの向きと広さ（ラジアン）、seg はその細かさ。
     pits / pitA / crag / fine はクレーターの数・大きさ・岩の突起の高さ・細かい凹凸。label は天体の名札の位置。c を書くと blocks の向きは中心から測る
   （2026-10-12 の landing（降下点と占拠）は、2026-10-16 に下の body.blocks の gate と base に置き換えた）
   win:{type:'repel', share, until, text, surge:{share, at, events（by:'share' / 'time' はその来方のときだけ）}}: main:true の敵の share を沈めるか、until 分まで持てば勝ち（時間なら result.winTime）。
     wasShort:true なら、敵の W.A.S.（揚陸艦に乗っている分と、これから来る分）× garrison.was と強化歩兵（岩の上・揚陸艇の中・これから来る分）× garrison.troop の合計が基地守備隊の耐久を下回っても勝ち（result.winWas。強化歩兵は 2026-10-18 から）。share を書かなければ撃沈では勝たない。goalGatesOnly: 任務欄をゲートと基地守備隊だけにする（たたんでも出す）
     surge は share を沈めるか at 分で起きる出来事（events と同じ形。after はそこからの分）
   events の scene: 戦闘を止めて見せる会話。ai の shift:[dx, dz] は友軍の持ち場をずらす。敵の postAt:[x,z] は guard の持ち場（出る場所と別）
   events の ai の post:[x, z, 高さ]（友軍、2026-10-20）: 持ち場をそこへ。stack:N を付けると1か所（まわり15）に N 隊まで（超えたら横へ20ずつ次の場所へ）、同じ敵へ向かうのも N 隊まで。
     gateFirst:true はゲートへ向かう揚陸艦・揚陸艇を先に受ける。前のゲートが塞がれると残りのゲートの前へ移る（battle/sim.js の frontPost。数値は仮）
   phases: 段階 [{at（分）, name, centre:[x,z], text, slide?（秒）, log?, scene?, events?}]。時刻になると作戦フィールドの中心が centre へ滑り（カメラも）、輪で示す。
     events の after はその段階の始まりから。外に残った自軍の艦は引きずられず、そこより外へは出られない。text は任務欄の指示
   scale: 戦闘の規模（上の WOS_DATA.scales の 'S' / 'M' / 'L' / 'XL'）。出撃画面に規模と目安の長さが出て、出撃できる艦の合計が cap までになる
   span: 作戦の時計で何分続く作戦か。書くと時計の速さが span ÷ 規模の sec になる（clockScale より先）
   pace: 1倍速の長さの倍率（書かなければ1）。時計の速さが span ÷（sec × pace）になる。作戦の時刻は変えずに実時間だけ縮める（動く距離は別に縮める）
   given: この節だけ預かる艦 [艦隊]（自軍の一覧の最後、戦区軍の外。研究は効かない）。opens: クリアで開く兵科（data/tech.js の need）
   ここから下は第4・5節を大規模の長さにしたときに足したもの（2026-10-12。数値はすべて仮）:
   body.port.openAt: その時刻（分）まで宇宙港に着陸できない（輪の中で止まっていても待つ。任務欄に「管制 閉鎖中」）
   body.port.hangar / launchR / prey: 宇宙港から出る小型機（母艦と同じ形）。hangar は [{was:60, prey:'nuke'}, …] の並びにもでき、格納庫ごとに狙うものを変える（第6節）。
     prey は 'nuke'（核を積んだ隊と戦艦が先）・'near'（核を積んでいない、まわりの艦隊が先）
   carrier.evac.min: 着陸から min 分たつまでは作戦変更にしない。carrier.cut.max: 収容を max 分したら必ず切り上げる
   carrier.doneEvents: 切り上げ（か満員）から何分後かの出来事（events と同じ形）。evacEvents などの wave:true の出来事は、そのときまだ来ていなければ捨てる
   events の mass:{plus, own:[艦隊], types:[{n, was?, nums, fleet}], at:[[x,z,alt],…]}（2026-10-15、第4節の後半）: 敵を一度に出す。隊の数は、そのとき残っている
     自軍と友軍の隊の数＋plus。own はそのまま出る隊（数に入る）。残りの隊に、types の艦種ごとの隻数 n（と W.A.S. の was）を隻数の割合で分ける（艦種ごとに1隊以上）。
     fleet は形の見本で、名前の {n} に nums の番号が順に入る。at の場所に順に出る。log の {units} に出た隊の数が入る
   ai:'detail'（各個撃破。2026-10-15）: この隊どうしで動きを合わせ、いちばん孤立したこちらの隊（まわり45以内のこちらの隻数が少ない。preyLast は最後）に
     2隊以上で当たり、ほかの隊にはその近くから1隊ずつ当てて足止めする
   talk の {lost}: 本軍の戦艦の隊（carrier.line）のうち帰らなかった割合（「7割」。離脱点から抜けた艦は帰ったと数える。全部なら「すべて」）
   phases の given: その段階の始めに預かる艦 [艦隊]（op.given と同じ。自軍の一覧の最後に足す）
   （第3節からある仕組み）友軍の retreat:{below, to:[x,z], alt?, log?}: 隻数が below（割合）を切ると持ち場を to へ下げる（半分の below で to まで。log は下がり始めたときの通知）
   ここから下は 2026-10-13 のバランスの変更で足したもの（ユーザー決定。数値は仮）:
   wipeLose:false: 自軍の艦隊がすべて沈んでも負けにしない（2026-10-21、ユーザー決定。第5節は守備隊が尽きる負けだけ）
   stage: 技術の段階（2026-10-20、ユーザー決定。最大までのどこまでか、0〜1。両陣営でそろえる）。hp を書いていない戦う艦隊（敵・友軍・自分の決まった艦隊）は、
     陣営の艦種の表（data/ships.js の WOS_DATA.sides）のこの段階の値になる。hp を書いた艦隊（ユーコン、砲台、輸送船、揚陸艇、演習）は書いた値のまま。
     side:'earth' の敵は鹵獲した地球の艦の隊。作戦ごとの耐久・打撃の倍率（前の hpScale・enemyHp・enemyDmg）は使わない
   timeUp: 時間切れの負け {at（分）, until:'fortress'|'land', warn?:{at, log}, lose, loseLog}。at 分になっても until が済んでいなければ負け
     （'fortress' は要塞を壊す、'land' は carrier が着陸する）。warn.at 分に警告の通知
   prey:'mine' の敵の W.A.S. は、駐屯隊（友軍でも砲台でもない、プレイヤーの艦）を先に狙う（第5節のアルバレス隊）。第5節では、ほかの敵の W.A.S. は自分の母艦を撃っている艦を先に狙う（2026-10-17）。
   prey:'battery' の敵は、沈黙していない地表の砲台（友軍の fixed）を先に狙う（第5節の護衛の重巡洋艦）。base.gunLostLog は砲台が初めて沈んだときの通知（任意。第5節では使わない。ユーザー決定 2026-10-14 で消した）
   evacEvents: 避難（win の type 'defend'）が at（割合）を越えたときの出来事 [{at, ...events と同じ形}]
   艦載機と W.A.S. も、preyLast の艦隊はほかに狙えるものがないときだけ狙う
   ここから下は第5節を共和国のドクトリン「隊は小さく、一撃は大きく＋雲の中の予備」に作り直したときに足したもの（2026-10-14、ユーザー決定。数値は仮）:
   fallBack: 敵の隊の隻数がこの割合を切ると ai:'withdraw' になって雲へ下がる（あとの events の ai では戻らない）。下がった艦は撃沈に数えない
   events の ai の drops:[ゲートの名前…]: そのとき、候補のうち塞がれていないゲートで、まわり60以内の自軍と友軍（砲台を除く）の隻数がいちばん少ないものを選ぶ
     （同じなら先に書いたほう）。ai:'land' の隊はそこへ揚陸し（drop）、ほかの隊はそこで待つ（watch）。ai.log の {drop} はその名前
   win.retreat:{sec, text, log}（type 'repel'）: share を沈めると、全部の敵が ai:'withdraw'（撃たず、小型機を戻して北へ。輪の中の揚陸艦も降ろすのをやめる）になり、
     そのあとの出来事と段階は起きない。sec 秒（戦闘の時間）たつと勝利の結果へ。text はその間の任務欄、log は退き始めたときの通知
   ai:'guard' の敵は prey:'battery' でも砲台へ向かわない（雲の中で待つ予備。events の ai で放つと向かう）
   ここから下は第5節の基地の作り直しで足したもの（2026-10-16、ユーザー決定。数値は仮。仕組みは battle/sim.js の「the base's three gates」、見た目は battle/base.js）:
   body.blocks の gate:true: 町を建てず、その施設のクレーターの底に総基地のゲート（シールドのふた）を置く。名前はゲートの名前（drop / drops で使う）
   base: 総基地のゲート {shield, r, up, radius, garrison:{hp, was, every, log, logs:[[割合, 話し手, 台詞]…]}, infantry:{n, dmg, line, rocket}, halfLog, sealLog, lastLog, moveLog}。
     shield は各ゲートのシールドの耐久（耐久の倍率がかかる）。敵の艦と W.A.S. は、先に狙うものが届く所になければ近いゲートのシールドを撃つ（見えている敵のいない hunt の隊は、
     watch に近いゲートの上へ寄って撃つ）。最後のゲートでなければ、シールドが尽きると中を爆破して塞ぎ（sealLog）、そのゲートのまわり（90）の友軍の持ち場・敵の watch・
     段階の持ち場（phases の gate）は残りのゲートへ移る（moveLog）。最後のゲートはシールドが尽きても開いたまま（lastLog）で、上の輪（up、半径 r）にいる ai:'land' の艦1隻につき、
     積んだ W.A.S. を garrison.every 分に1機ずつ中へ降ろし、1機ごとに garrison.was ずつ基地守備隊（garrison.hp）が減る（減り始めに garrison.log、割合ごとに logs）。0で負け（result.loseGarrison / loseGarrisonLog、talk の 'lost:garrison'）。
     infantry はゲートのまわりの強化歩兵（点 n。シールドの残りに合わせて減り、塞ぐと消える）。近くの W.A.S. と突撃揚陸艦だけを、1点 dmg の弱い打撃で撃つ（line と rocket は1点あたりの撃つ見た目の多さ）。
     halfLog はシールドが半分になったとき。radius は射程に足すゲートの大きさ
   phases の gate: その段階の持ち場のゲートの名前。始まるときに塞がれていれば、残りのゲートへ同じだけずらす（中心と任務欄の文の名前）
   every / shotK（地表の砲台）: 撃ち続ける代わりに every 秒（戦闘の秒）ごとに1発、撃ち続けたその秒数分の shotK 倍をまとめて当てる（装填が済んでいれば、目標が入るとすぐ撃つ）
   shot（地表の砲台）: 1門の1発の打撃（耐久の倍率をかける前の値。書けば every・shotK・dmg の代わり）。pit:true の砲台は案I の形（岩の竪穴の中に案D の砲塔、砲身だけが外。向きと仰角（48〜90度）を目標へ合わせ、それより低い相手は撃たない。battle/base.js）で、pos は岩の表面の実際の [x, z]。inf はまわりを守る強化歩兵の点の数（第5節。2026-10-17。2026-10-20 から1点は約1個中隊）
   ここから下は第5節の敵の流れの作り直し（三方面の押し合い）で足したもの（2026-10-16、ユーザー決定。数値は仮）:
   fieldC:[x,z] / fieldR / reach: 作戦フィールドの中心と半径（書かなければ原点と215）、移動の指示をクリックできる中心からの距離（書かなければ200）。自軍は枠の外へ出られない。view.max は引ける距離（書かなければ330）
   ai:'guard' の press:{goal:[x,z,alt], slow, fast, hold}（敵の列）: 持ち場（postAt、高さは postAlt）を goal へ少しずつ寄せる。地表の砲台の届く所は作戦の1時間に slow（20）、
     届かなくなった所は fast（80）。まわりのこちらの隻数（砲台は2）が自分たちの hold（1.5）倍以上なら止まる。events の ai で hunt にすると終わる
   events の text: 任務欄の指示を変える（段階のない作戦）。events の given: その時刻に預かる艦（phases の given と同じ）
   events の fleet の drops:[ゲートの名前…]: 出るときに、候補のうち守りのいちばん薄いゲートを選ぶ（events の ai の drops と同じ）。log の {drop} はその名前
   craft の speed: 小型機の速さの倍率（dmg / hp / eva と同じ。射程と行動範囲は変えない）
   fronts:{from, gap, again, who, say:{press, fall, ok}, causes, list:[{name, gate, x:[西, 東], voice:[話し手, 隊の名前], press, fall}]}: 押されている方面の知らせ。
     from 分から、方面（x の範囲、作戦フィールドの中）ごとに「押されている」「崩れかけ」を決め、上がったときに方面の指揮官（voice の隊が残っていれば press / fall）と who（say）が言う。
     持ち直すと say.ok。全体で gap 秒、同じ方面は again 分あける（悪くなったときは除く）。駐屯隊の過半がその方面にいれば言わない。ゲートが塞がれるとその方面は閉じる。判定は battle/sim.js の stepFronts
   allyFall:{collapse, back, toGate, rings, gap, arc, lift, log, lastLog}: 友軍の後退（2026-10-20）。fronts の方面の戦線が崩れると（段階2か、戦線の艦が collapse を切る）
     残った隊が toGate だけゲートのまわり（rings の弧）へ、ほかは持ち場を back だけゲートへ寄せる。ゲートが残り一つで全部隊がそのまわりへ。1か所に2隊まで。battle/sim.js の stepAllyFall
   roleAI:true: 艦種別の動き（2026-10-22、ユーザー決定。第6節からの作戦に付ける。第1〜5節と演習には付けない）。表は data/ships.js の WOS_DATA.roles。
     この作戦の敵と友軍は、作戦が書いていないところ（どの敵を狙うか、どこに立つか、いつ下がるか）を艦種の役目で決め、自軍の隊は命令のないときの狙いだけを役目で決める。
     ai・leash・fallBack・retreat など作戦が書いたことが先（例: ai:'hunt' の戦艦は追う。fallBack や retreat のある隊は役目の退き際を使わない）
   packs: ドクトリンの型（2026-10-22、ユーザー決定。第6節からの作戦に付ける。共和国の隊だけ）[{doctrine, fleets:[隊の名前…], goal?, from?, ward?, start?, backTo?}]。
     型は data/ships.js の WOS_DATA.doctrines.mars（spear 槍 / mistHammer 霧と鎚 / rockShield 岩の盾）。fleets の隊を艦種で型の枠に入れ、段の手順で動かす（あとから出る隊も名前で入る）。
     goal: 目標。隊の名前か艦種（'bb' など）、または並び（前ほど先。例 ['工作艦の隊の名前', 'bb'] なら工作艦が出たらそちらへ切り替える）。
     from: 槍の向き [[x, z, 上], …]（目標から見た向き。枠ごとの k 番目の隊が k 番目の向きから来る）。ward: 守るもの（隊・ゲート・居住区の名前、または点 [x, z, alt]）。
     start: 型が動き出す時刻（分。それまでは作戦の ai のまま）。backTo: 退く先 [x, z, alt]（書かなければ各隊の出た所）。
     作戦が書いたこと（ai、guard の leash、fallBack、events の ai）は型より先。型の行き先は艦種別の動きの立ち位置より先。合図は通信や印で知らせない
   ここから下は第5節のアルバレス隊の出入りで足したもの（2026-10-23、ユーザー決定。数値は仮。仕組みは battle/sim.js の rotStep・stepRotate）:
   rotate:{名前:{leave:[割合…], recall, wait, surgeFirst, waves:[分…], surgeWaves:[分…], leaveLog, backLog, lastLog, backEvents:[[出来事…]…]}}: 出入りする隊の決まり。
     艦隊の rotate:'名前' の隊は、k 回目の登場で艦の耐久の合計（出たときの満タンに対する割合。小型機は数えない）が leave[k-1] を下回ると、撃つのをやめ、出ている小型機を呼び戻して待ち
     （recall 分まで。それでも出ている機は失う。recall:0 なら待たずにすぐ下がり、小型機は後を追って戻る。消えるときに戻りきっていない機も一緒に消える）、北の近い雲へ下がって戦場から消える（撃沈に数えない）。leave の数だけ出て、最後に退くと戻らない（lastLog）。
     戻るときは全快で、はじめに出た所から出る（backLog）。時刻は退いたあとの次の波: waves（作戦の分）と、総攻撃のあとの surgeWaves（総攻撃からの分）のうち、
     退いた時刻より後でいちばん早いもの。surgeFirst は2回目の登場を総攻撃より前にしない（総攻撃の時刻も波に数える）。波がもうなければ退いてから wait 分後。
     backEvents[k-2] は k 回目の登場（その名前の隊で先に出たほう）から何分後かの出来事（events と同じ形）。台詞は同じものを ROT_SAY 分（20、仮）に一度だけ
   ここから下は第6節「デナリ破砕」の舞台・動く作戦フィールドで足したもの（2026-10-24。数値は仮。書かなければ今までどおり。防衛線の突破 breach は 2026-10-28 にやめた）:
   hidden:true: 作りかけの作戦。出撃画面とキャンペーンの流れに出さない（prep.js。WOS.start({op}) でだけ開ける）
   phases の linear:true: 中心が一定の速さで滑る（書かなければ滑らかに加速と減速。戦艦が置いていかれないように）。
   packs の name: 組の名前（lure・オートモードで使う）。shade:'ward': 岩の盾の陰（予備の待つ所）を天体の裏でなく守るものの後ろにし、予備は守るものの上か下を回る
     （天体から離れた所の拠点）。spare:[艦種…]: 壁と縁がその艦種を相手に選ばない（砲は届けば撃つ。予備はその艦種でも守るものを撃った相手へ行く）。
     ward の並び [名前, 名前, …]: いちばん前の残っているものを守り、どれかが撃たれたら「撃たれた」、全部落ちたら「落ちた」。
     ward の点 [x, z, alt]: 組の隊のうち点から型の holdR 以内にいる隊が撃たれたら「撃たれた」（点は落ちない）。
     start:'名前': その合図（packCue。'ignite' 点火・'descend' 降下・'land' 着底）まで動かない（合図は核を積んだ戦艦の仕組みが出す）。
     ai:'guard' の予備は、向かう相手が leash の外なら陰で待つ
   敵の type:'thr'（推進器、fixed）: 地表の砲台と同じく岩の面に付けるが、軸（形の上）はデナリの中心から外の向き。restore:true は「戻せる推進器」（東と北。印だけ）
   友軍の hurt: 艦の耐久をその割合にして始める（隻数は減らさない。第5節の損害を見せる）。ownPost:true: 艦種別の動きの「戦艦のそばにいる」を使わず、自分の持ち場を守る（脇の隊）
   body.dark: 町の窓と鉱山の作業灯と宇宙港の輪の灯を消す（第6節のデナリ）
   sky の februaria の grow:{deg, d, v, from}: 時刻で大きくなる（半径 = 1050 × tan(θ/2)、θ = deg × d ÷ (d − v × (t − from)) × 4、t は時。battle/scene.js の growSky）。
     glow:true は淡い光のにじみ（加算のスプライト、半径の5倍で最小14）、sq は3軸の比、rot は傾き（ラジアン）。grow のない光点（第4節）は今までどおり
   ここから下は第6節の核を積んだ戦艦と着弾予想点で足したもの（2026-10-27。数値は仮。書かなければ今までどおり。仕組みは battle/sim.js の stepNukes、任務欄は battle/hud.js の nukeHtml）:
   友軍の nuke:N: 隊の戦艦（bb）が核弾頭を N 発ずつ積む（印。沈むと失われる）。
   nukes:{at, board, mineR, fuse, shift, max, end, pull, stop, back, allOut, route, text, logs}: 核を積んだ戦艦の移乗・降下・着底・起爆と着弾予想点。書き方は第6節の作戦のコメント。
     移乗で戦艦は1隻ずつの友軍の隊に分かれ（名前は「隊の名前 N番艦」）、作戦が動かす（プレイヤーは動かせない。空になったら撃たない）。合図 packCue の
     'descend'（降下）・'land'（初めの着底）・'ignite'（起爆）を出す
   win:{type:'deflect', need, due, text}: 着弾予想点の勝ち負け（決まった時点で終える）。result.loseBy:{理由:[結果の文, 通知の見出し, 通知の本文]}
   ここから下は第6節の型の切り替えと砲撃線で足したもの（2026-10-27。数値は仮。書かなければ今までどおり）:
   packs の goal の 'nuke': 隊を離れた核を積んだ戦艦（鉱山へ降りている途中か着底）。packs の turns:[{on, doctrine, ward, rest?, backTo?}]: 合図（on:
     packCue の名前）で型と守るものを替える（並びの順。型も守るものも同じなら何もしない）。替えるとすぐ最初の段から動き、隊は新しい型の枠に艦種で入り直す
     （枠のない艦種は rest の枠、なければ最初の枠）。ai:'guard' は外れ、持ち場は守るものの位置（battle/sim.js の packTurn）。槍の「そろう」は型の sync 分（15）で打ち切る
   ここから下は第6節を陽動の形に作り直したときに足したもの（2026-10-28、ユーザー決定。数値は仮。書かなければ今までどおり。ウォン中将の砲撃線 ai:'shell' はやめた）:
   cap: その作戦の出撃の上限（規模の cap より先）
   packs の doctrine:'screen'（方角守備隊。data/ships.js の WOS_DATA.doctrines.mars.screen）: ward は推進器の名前と点 [x, z, alt] を混ぜた並び、post:[x, z, alt] は持ち場の中心。
     say:[話し手, 台詞] は友軍の陽動が初めて守るものの reach に入ったときに一度だけ（battle/sim.js の screenSpot・screenAI）
   友軍の ai:'feint'・feint:'側'・touch:true と feints:{側:{screen, via, lane, from, dwell, ring, end, assault:{min, lost}}}: 友軍の陽動（battle/sim.js の feintAI。書き方は第6節の作戦のコメント）
   友軍の ai:'escort'（2026-10-29）: 核を積んだ戦艦の護衛（battle/sim.js の escortAI。待つあいだは戦艦の隊、移乗からは1隻ずつの戦艦、起爆のあとは乗員を乗せた隊のそば。戦艦を狙う W.A.S. と揚陸艦を先に）
   lure:{packs:[組の名前…], out, share, from, at, phase, logs:{share, time}}: 第二段階の合図（battle/sim.js の stepLure）。合図の前は推進器（type:'thr'）の印を出さない。
     packCue の 'lure' も出す。events の unless:'lure': 合図のあとなら起きない
   nukes の route:[[x, z, alt]…]（降りる道の経由点）・max（ずれの上限 km）・allOut（起爆の前にこの隻数の戦艦を失うと陽動が本気の攻撃へ。logs.allOut）。
     lure がある作戦では移乗は合図で（restore はやめた。at は lure がないときだけ） */
/* 戦闘の規模（ユーザー決定 2026-10-12: 4つ。1倍速での長さの目安）。作戦の scale に書く。
   min / max: 1倍速の長さ（分）　sec: 作戦の時計を合わせる目標の秒数（span ÷ sec で時計の速さが決まる。仮）
   cap: 自分の戦区軍で出撃できる艦の合計（全兵科、選んだ戦区軍すべて。ユーザー決定 2026-10-12: 規模で出撃の上限を制限する。数は仮） */
WOS_DATA.scales={
  S: {name:'小規模',   min:5,  max:10, sec:450,  cap:45},
  M: {name:'中規模',   min:9,  max:15, sec:750,  cap:70},   // 目安の短いほうを9分に（ユーザー決定 2026-10-13）
  L: {name:'大規模',   min:15, max:20, sec:1050, cap:100},
  XL:{name:'特大規模', min:20,           sec:1500, cap:140},
};
/* 全体の釣り合い（ユーザー決定 2026-10-13: 敵味方とも耐久2倍。2 は仮）。
   hp: 耐久の倍率。戦闘の生成のとき（battle/state.js の reset）に、すべての艦隊（敵・友軍・自軍・船団・ユーコン・砲台）、艦載機と W.A.S.、
   要塞とステーションの耐久に掛ける（データと部隊編成の表示は倍率をかける前の値）。民間の被害（civil.perDmg / perCraft）は倍率で割る。
   全部の作戦で同じ（2026-10-20、ユーザー決定: 作戦ごとの倍率は使わない）。
   speed: 艦の速さの倍率（2026-10-20、ユーザー決定「両方とも全艦艇少し早く」。1.2 は仮）。両軍の艦隊すべて（自分で編成した艦隊も）に、戦闘の生成のときに掛ける。
   輸送船・避難船と砲台、小型機には掛けない */
WOS_DATA.balance={hp:2, speed:1.2};

/* デナリの砲台（第4節の「対空砲台」。第6節の「共和国が新しく据えた砲台」はこれをもとに、形 rgun・耐久40・射程90・打撃2に変える（#270）。
   もとは地球連合が賊よけに作った単装の小型砲台（battle/shapes.js の aa）。2門、耐久20、打撃1、射程22、対空9。置き場所と名前は各節で */
WOS_DATA.denaliGun={type:'aa', n:2, hp:20, dmg:1, eva:0, range:22, speed:0, scale:1.1, aa:9, leash:0, vis:6, stl:5, fixed:true};
WOS_DATA.operations=[
  {
    id:'charybdis',
    // 2026-11-11: 案内なしの演習だけ指揮官へ。拠点の値は仮、表示しない（docs/menu.md）。
    npc:{1:{doctrine:'mars',level:'standard',intent:{type:'hold',zones:['fort']}}},
    npcZones:[
      {id:'fort',name:'要塞',pos:[0,0],alt:3,r:30,owner:1,base:1,final:true},
      {id:'north',name:'北方防空',pos:[0,-52],alt:18,r:25,owner:1},
      {id:'south',name:'南方防空',pos:[0,52],alt:-14,r:25,owner:1},
      {id:'east',name:'東方防空',pos:[54,0],alt:4,r:25,owner:1},
      {id:'west',name:'西方防空',pos:[-54,0],alt:22,r:25,owner:1},
      {id:'outerN',name:'北宙域',pos:[22,-82],alt:0,r:35,owner:null},
      {id:'outerE',name:'東宙域',pos:[86,10],alt:0,r:35,owner:null},
      {id:'outerS',name:'南宙域',pos:[-20,92],alt:0,r:35,owner:0,base:0},
      {id:'outerW',name:'西宙域',pos:[-92,-12],alt:0,r:35,owner:null},
    ],
    npcLinks:[['fort','north'],['fort','east'],['fort','south'],['fort','west'],
      ['north','east'],['east','south'],['south','west'],['west','north'],
      ['north','outerN'],['east','outerE'],['south','outerS'],['west','outerW'],
      ['outerN','outerE'],['outerE','outerS'],['outerS','outerW'],['outerW','outerN']],
    /* チュートリアルの始めの視点（view と同じ形）。下のセリフの板より上に自軍と目標 A〜E が映るよう、ふだんの [0,24] より手前（2026-11-05、仮） */
    tutorialView:{target:[-15,79], dist:190},
    tutorial:[
      {name:'選んで動かす', condition:'move', targets:['#roster'], marks:[{label:'A',pos:[-45,85],alt:0}], text:'本日付で、少尉の副官に配属されました。リコ軍曹です。……よろしくお願いします。まずは卒業演習から始めます。金色の輪「目標 A」まで、艦隊を動かしてください。選ぶのは地図の艦隊か右下のマス、1〜9 のキー。輪のあたりの宙域をクリックで移動です。'},
      {name:'高度', condition:'altitude', targets:['#alt'], marks:[{label:'B',pos:[30,95],alt:20}], text:'艦隊は、上下にも動けます。「目標 B」は高度 +20 です。左下の高度バーか Q／E で +20 に合わせてから、輪をクリックしてください。'},
      {name:'予約と戻す', condition:'queue', targets:['#roster','#undoBtn'], marks:[{label:'C',pos:[-80,70],alt:0},{label:'D',pos:[-60,125],alt:0}], text:'Shift+クリックで、経由地を予約できます。「目標 C」「目標 D」の順に Shift+クリックして、C を通って D へ。……間違えたら、右上の「戻す」か Ctrl+Z で取り消せます。'},
      {name:'戦区軍で動かす', condition:'group', targets:['#newGrp'], marks:[{label:'E',pos:[50,105],alt:0}], text:'艦隊は、戦区軍にまとめて動かせます。Shift+クリックで2つ以上選んで、右下の「＋」で戦区軍に。そのまま「目標 E」へ動かしてください。戦区軍の全軍は、G キーで選べます。'},
      {name:'時間', condition:'speed', targets:['#speed'], text:'時間は右上で、止めることも速めることもできます。一時停止は Space キーです。止めているあいだも、命令は出せます。'},
      {name:'視点', condition:'view', targets:['#camSticks','#camView'], text:'戦場を見渡してみてください。視点はドラッグか左下のスティックで回して、ホイールで寄ります。右上の VIEW でも切り替えられます。'},
      {name:'索敵', condition:'sight', targets:[], text:'北の防空隊は、まだ見えていません。……敵は、味方の視界に入るまで映りません。艦隊を北へ回り込ませてください。'},
      {name:'攻撃', condition:'attack', targets:[], text:'敵をクリックすると、「攻撃」と「ここへ移動」を選べます。防空隊を一つ、攻撃してください。'},
      {name:'艦載機', condition:'launch', targets:['#fl3'], text:'空母航空打撃群は、近くの敵へ艦載機を自動で出します。敵に近づけてみてください。'},
      {name:'自動交戦／命令優先', condition:'stance', targets:['#stance'], text:'ふだんは、射程内の敵を自動で撃ちます。命令優先にすると、命じた相手だけを撃ちます。R キーでも切り替えられます。'},
      {name:'仕上げ', condition:'win', targets:['#goal'], text:'ここからは本番です。時計が動き出して、増援も来ます。……防空隊を一つずつ叩いて、要塞の装甲を0にしてください。'},
    ],
    scale:'S',   // 戦闘の規模（ユーザー決定 2026-10-12）
    /* 作戦の時計で450分（08:00〜15:30）を1倍速の約7分半に合わせる（時計は戦闘の1秒で1分。ストラテジーの専門家の案、ユーザー採用 2026-10-12）。
       クイック出撃の用意された艦隊（61隻）は規模の上限（45隻）の外（ユーザー決定 2026-10-12） */
    span:450,
    reward:300,   // 1.5倍に（ユーザー決定 2026-11-06。再戦は data/tech.js の reward.exercise で初回の2/3＝200）
    name:'要塞カリュブディス攻略戦',
    summary:'士官学校の卒業演習。二つの小惑星を接合した架空の敵要塞。防空4隊と近衛艦隊が守り、開戦2時間半後から北と東に増援が来る。16:00 には本国の主力が着く。17:00 までに要塞を落とせなければ失敗。要塞が落ちると近衛艦隊は撤退する。',
    threat:'敵戦力：艦隊5・要塞1／難易度：標準',
    brief:'士官学校の卒業演習。二つの小惑星を接合した架空の敵要塞。周囲の防空圏は東西南北の4隊と近衛艦隊が守る。艦隊を分けて防空隊を各個撃破し、要塞の装甲を0にすれば勝利。17:00 までに落とせなければ作戦は失敗。要塞が落ちると近衛艦隊は北の本国航路へ撤退を始める。逃がさず撃破すれば完全勝利。敵艦隊は味方の視界に入るまで見えない。',
    date:'A.E. 44.09.10', start:'08:00',
    deploy:[0,112],
    sectors:[
      {name:'北宙域', sub:'本国航路・増援の出口', pos:[22,-82]},
      {name:'東宙域', sub:'暗礁帯', pos:[86,10]},
      {name:'南宙域', sub:'連合艦隊の進入方向', pos:[-20,92]},
      {name:'西宙域', sub:'哨戒線のみ', pos:[-92,-12]},
    ],
    /* 2026-10-13（ユーザー決定）: 耐久を3倍（耐久2倍の倍率込みで9,600。基準は4,800）、火力を半分、艦載機を120から60に。数値は仮 */
    fortress:{name:'要塞カリュブディス', hp:4800, dps:9, range:46, radius:11, vis:8, hangar:{ftr:60}, launchR:70,
      sortie:[
        {below:.75, fleets:['第5 要塞近衛 エスカドラ'], log:['第5 要塞近衛 エスカドラ 出撃', '要塞の装甲が75%を切った。直掩の近衛艦隊が持ち場を離れ、迎撃に出てきた。']},
        /* 50%を切ると防空隊が全隊一斉に迎撃に来る（ユーザー決定 2026-10-04。前は近い隊から20秒ごと） */
        {below:.5, fleets:['第14 北方防空 戦闘隊','第15 南方防空 戦闘隊','第16 東方防空 戦闘隊','第17 西方防空 戦闘隊'], log:['防空隊 迎撃', '要塞の装甲が50%を切った。四方の防空隊がすべて持ち場を離れ、一斉に迎撃に向かってくる。']},
      ]},
    /* 要塞を壊すと近衛艦隊が北の本国航路へ撤退し、ほかの艦隊はそれを援護して攻めてくる。近衛を沈めれば完全勝利、逃げられたら普通の勝利（ユーザー決定 2026-10-04） */
    /* 時間切れ（ユーザー決定 2026-10-13: 何もしないと確実に負ける）: 17:00（540分）までに要塞を落とせなければ負け。警告は 16:30（仮） */
    timeUp:{at:540, until:'fortress', warn:{at:510, log:['残り30分', '17:00 までに要塞の装甲を0にできなければ、作戦は失敗する。']},
      lose:'要塞を落とせないまま、時間切れになった。', loseLog:['時間切れ', '要塞カリュブディスは落ちなかった。本国艦隊が要塞の守りについた。']},
    chase:{fleet:'第5 要塞近衛 エスカドラ', exit:{pos:[10,-195], alt:30}, reach:10, phase:'追撃', text:'近衛艦隊の撤退を阻止せよ',
      log:['近衛艦隊 撤退開始', '要塞を失った第5 要塞近衛 エスカドラが、北の本国航路へ撤退を始めた。残る敵艦隊は撤退を援護しようと向かってくる。近衛を逃がすな。'],
      escapeLog:['近衛艦隊 離脱', '第5 要塞近衛 エスカドラは本国航路へ逃れた。']},
    quick:[
      {name:'第3 突撃艇 打撃群', sub:'高速・軽装', type:'cv', n:24, hp:10, dmg:1.25, range:15, speed:10, scale:.75, pos:[-24,112], alt:-8, vis:8, stl:7},
      {name:'第2 巡洋 打撃群', sub:'主力巡洋艦', type:'cl', n:10, hp:42, dmg:4.2, range:22, speed:5.5, scale:1.5, pos:[12,118], alt:6, vis:6, stl:4},
      {name:'第5 巡洋 打撃群', sub:'主力巡洋艦', type:'cl', n:10, hp:42, dmg:4.2, range:22, speed:5.5, scale:1.5, pos:[100,64], alt:24, vis:6, stl:4},
      {name:'第4 空母航空 打撃群', sub:'戦闘母艦', type:'cvb', n:3, hp:70, dmg:1.6, range:14, speed:5, scale:1.6, pos:[-108,46], alt:-26, vis:7, stl:3, hangar:{ftr:120}},
      /* 戦艦を主軸とした主力艦隊: 硬く射程が長いが遅い（数値は仮） */
      {name:'第1 主力戦艦 打撃群', sub:'戦艦主軸', comp:{bb:6, cl:4, dd:4}, n:14, hp:46, dmg:4.6, range:26, speed:4, scale:1.6, pos:[-46,132], alt:0, vis:6, stl:2},
    ],
    enemies:[
      {name:'第14 北方防空 戦闘隊', sub:'北宙域守備', comp:{ff:10, dd:6}, n:16, hp:12, dmg:1.3, range:16, speed:7, scale:.8, pos:[0,-52], alt:18, ai:'guard', leash:42, vis:5, stl:5},
      {name:'第15 南方防空 戦闘隊', sub:'南宙域守備', comp:{ff:10, dd:6}, n:16, hp:12, dmg:1.3, range:16, speed:7, scale:.8, pos:[0,52], alt:-14, ai:'guard', leash:42, vis:5, stl:5},
      {name:'第16 東方防空 戦闘隊', sub:'東宙域守備', comp:{ff:10, dd:6}, n:16, hp:12, dmg:1.3, range:16, speed:7, scale:.8, pos:[54,0], alt:4, ai:'guard', leash:42, vis:5, stl:5},
      {name:'第17 西方防空 戦闘隊', sub:'西宙域守備', comp:{ff:10, dd:6}, n:16, hp:12, dmg:1.3, range:16, speed:7, scale:.8, pos:[-54,0], alt:22, ai:'guard', leash:42, vis:5, stl:5},
      {name:'第5 要塞近衛 エスカドラ', sub:'要塞直掩', comp:{bb:4, cl:8}, n:12, hp:36, dmg:3.4, range:20, speed:5, scale:1.4, pos:[-8,-22], alt:-6, ai:'guard', leash:30, vis:6, stl:3},
    ],
    /* 増援（ユーザー採用 2026-10-12: 波を足し、480分に本国主力で時間の圧力。時刻と第7・第8はストラテジーの専門家の案、第9 本国主力の数値は Claude の仮） */
    reinforcements:[
      {after:150,
       fleet:{name:'第6 本国増援 エスカドラ', sub:'本国からの増援', comp:{bb:4, cl:6, dd:4}, n:14, hp:30, dmg:3, range:20, speed:6.5, scale:1.3, pos:[10,-150], alt:34, ai:'hunt', watch:{pos:[0,-38], alt:22}},
       arrow:{pos:[0,-60], alt:20},
       log:['北宙域に艦影の反応', '本国航路の出口で大きな反応。惑星共和国の増援とみられる。位置をつかむには視界に捉える必要がある。']},
      {after:240,
       fleet:{name:'第7 暗礁帯 伏兵 戦闘隊', sub:'東の暗礁帯に潜んでいた隊', comp:{ff:6, dd:4}, n:10, hp:12, dmg:1.3, range:16, speed:8, scale:.8, pos:[175,40], alt:-20, ai:'hunt', watch:{pos:[60,60], alt:-10}, vis:5, stl:7},
       arrow:{pos:[110,50], alt:-15},
       log:['東宙域に反応', '暗礁帯の陰から、隠れていた戦闘隊が出てきた。側面に注意。']},
      {after:330,
       fleet:{name:'第8 本国増援 エスカドラ', sub:'本国からの第二陣', comp:{cl:6, dd:4}, n:10, hp:30, dmg:3, range:20, speed:6.5, scale:1.3, pos:[-130,-160], alt:40, ai:'hunt', watch:{pos:[-30,-40], alt:20}},
       arrow:{pos:[-70,-80], alt:30},
       log:['北西宙域に艦影の反応', '本国航路の西の出口に第二陣。上から来る。']},
      /* 16:00（480分）: 本国の主力。目安の長さ（450分）を過ぎても要塞が落ちていなければ、これと戦うことになる（数値は仮） */
      {after:480,
       fleet:{name:'第9 本国主力 エスカドラ', sub:'本国艦隊の主力', comp:{bb:6, cl:6, dd:4}, n:16, hp:36, dmg:3.6, range:21, speed:6.5, scale:1.5, pos:[0,-170], alt:30, ai:'hunt', watch:{pos:[0,-38], alt:22}},
       arrow:{pos:[0,-70], alt:25},
       log:['本国主力 到着', '本国航路から、惑星共和国の主力艦隊が出てきた。正面から戦える数ではない。要塞を急いで落とせ。']},
    ],
    result:{
      win:'要塞カリュブディス陥落。',
      perfect:'要塞カリュブディス陥落。近衛艦隊も撃破し、完全勝利。',
      escape:'要塞カリュブディス陥落。近衛艦隊は本国航路へ逃れた。',
      perfectLog:['完全勝利', '要塞は沈黙し、近衛艦隊も宙域から消えた。惑星共和国の防衛線は完全に崩壊した。'],
      lose:'連合艦隊は壊滅した。防空隊を一つずつ引き剥がしてから要塞を叩こう。',
      winLog:['要塞カリュブディス陥落', '要塞の主砲が沈黙した。惑星共和国の防衛線は崩壊。'],
      loseLog:['連合艦隊 壊滅', '作戦は失敗に終わった。'],
    },
  },
  {
    id:'shinano', place:{st:7},
    scale:'S',   // 戦闘の規模（ユーザー決定 2026-10-12）
    /* 作戦の時計で720分（06:00〜18:00）を1倍速の約7分半に合わせる（時計は戦闘の1秒で1.6分）。乗船中の6波、16:15 の本隊、延ばした航路は
       ストラテジーの専門家の案（ユーザー採用 2026-10-12） */
    span:720,
    /* 1倍速の長さを規模の目安の75%に（ユーザー決定 2026-10-13: 遊んで長かった。敵の量は変えない）。作戦の時刻はそのまま、時計が速くなる。
       2026-10-14 にさらに半分（.375。ユーザー決定: 全体に長く、内容が淡白。時計を速める）。乗船は1倍速で約2分20秒、出港から離脱まで約1分 */
    pace:.375,
    stage:0,   // 技術の段階（ユーザー決定 2026-10-20。開戦）
    /* 背景の地球と月（ユーザー決定 2026-10-11: 物理の4倍に誇張する案2、docs/maps.md 6.5）。中継ステーションからは、地球は青白い小さな円盤、月はその横の点 */
    sky:{earth:{pos:[520,-120,-900], r:3}, moon:{pos:[556,-108,-884], r:1}},
    reward:300,
    chapter:'第一章 第1節',
    name:'ネオ信濃奇襲',
    summary:'開戦の日。中継ステーション「ネオ信濃」が惑星共和国の奇襲を受ける。司令は戦死。残った警備艦隊で、避難民を乗せた輸送船団を逃がす。',
    threat:'敵戦力：前衛（増援多数）・未確認の艦・本隊／目標：輸送船団の護衛',
    shipNames:{mas:'未確認艦'},   // 突撃揚陸艦はまだ誰も知らない（ユーザー決定 2026-11-07）
    brief:'惑星共和国の奇襲で司令が戦死した。輸送船団（5隻）の乗船が終わる 16:00 まで敵を近づけず、出港した船団を離脱点まで守る。輸送船を3隻失えば作戦は失敗。',
    forces:'fixed', center:'station', phase:'警戒', view:{target:[0,40], dist:150},
    date:'A.E. 45.04.12', start:'06:00',
    deploy:[0,40],
    exit:{pos:[-10,200], alt:0},   // 2026-10-12 に [0,175] から移した（航路を延ばした。ユーザー採用）
    sectors:[
      {name:'ネオ信濃', sub:'第8中継ステーション', pos:[16,-16]},
      {name:'火星側航路', sub:'共和国艦隊の進入方向', pos:[34,-150]},
      {name:'離脱点', sub:'ナイル方面', pos:[4,203]},
    ],
    quick:[
      {name:'第12 沿岸哨戒 支隊', sub:'コルベット・哨戒', type:'cv', n:12, scale:.73, pos:[-30,-25], alt:6, vis:8, stl:9},
      {name:'第18 護送護衛 支隊', sub:'フリゲート・護衛', type:'ff', n:10, scale:.82, pos:[28,-22], alt:-4, vis:7, stl:7},
      {name:'第24 駆逐突撃 支隊', sub:'駆逐艦・雷撃', type:'dd', n:8, scale:.91, pos:[-6,22], alt:0, vis:6, stl:6},
      {name:'第19 護送護衛 支隊', sub:'フリゲート・予備', type:'ff', n:8, scale:.82, pos:[0,-40], alt:10, vis:7, stl:7},
    ],
    group:{name:'第2 ネオ信濃駐屯 戦区軍', sync:false},
    convoy:{
      fleet:{name:'輸送船団', sub:'白鷺ほか', type:'tr', n:5, hp:30, speed:4, scale:1.4, pos:[16,10], alt:-4, vis:4, stl:2},
      depart:600,
      boardText:'乗船が終わるまで、敵を輸送船団に近づけるな', escortText:'輸送船団を離脱点（南の輪）まで守れ',
      /* 航路（約240）は出港から1倍速で約1分（2026-10-12 に延ばした。ユーザー採用） */
      route:[{pos:[40,58], alt:-4}, {pos:[20,105], alt:0}, {pos:[-30,135], alt:0}, {pos:[-40,175], alt:0}, {pos:[-10,200], alt:0}],
    },
    win:{type:'escort', lose:3},
    /* 開戦時の前衛1隊のあと、乗船中に6波（07:00 第15 前衛、08:30 第16 上方、09:40 第19 揚陸、11:20 第17 側面、12:20 第20 揚陸、14:00 第21 前衛）。
       前衛は小さめの隊で、見えないときは船団の近く（watch）で待つ。数値は仮（ストラテジーの専門家の案、ユーザー採用 2026-10-12） */
    enemies:[
      {name:'第14 前衛 戦闘隊', sub:'自治軍 前衛', comp:{ff:2, dd:2}, n:4, scale:.9, pos:[-60,-150], alt:12, ai:'hunt', watch:{pos:[0,-15], alt:5}, vis:6, stl:6},
    ],
    events:[
      {after:6, phase:'奇襲', blast:[0,0,3], log:['司令室に直撃', 'ネオ信濃の司令室を、遠距離からの砲撃が貫いた。通信が途絶。']},
      {after:30, log:['全周波数で放送', '「我々は惑星共和国（アストラルリパブリック）である。火星は本日をもって地球連合を離れ、独立する」']},
      {after:60, phase:'乗船', log:['リコ軍曹', '「司令室……応答なし。状況を照会します、お待ちを……。どうやら敵の砲撃が、司令室ごと貫いたみたいです。指揮系統システムが、最上位の階級を検索中です。……結果、出ました。……少尉、指揮を取ってください。16:00 の乗船完了まで、敵を船団に近づけないでください。全隊は右下の『全軍』か G キーです」']},
      {after:60, fleet:{name:'第15 前衛 戦闘隊', sub:'自治軍 前衛', comp:{ff:2, dd:2}, n:4, scale:.9, pos:[120,-140], alt:-10, ai:'hunt', watch:{pos:[10,-10], alt:-5}, vis:6, stl:6},
        arrow:{pos:[50,-60], alt:-5}, log:['リコ軍曹', '「右前方にもう1隊。……照合しました。さっきと同じ型です」']},
      {after:150, log:['リコ軍曹', '「敵、上下からも来ます。高さは左の高度バーか Q/E で合わせてください。敵をクリックすれば、攻撃か移動を選べます」'],
        fleet:{name:'第16 上方 前衛 戦闘隊', sub:'自治軍 前衛', comp:{ff:2, dd:1}, n:3, scale:.9, pos:[-20,-170], alt:50, ai:'hunt', watch:{pos:[16,10], alt:20}, vis:6, stl:6},
        arrow:{pos:[0,-60], alt:30}},
      {after:220, fleet:{name:'第19 未確認 戦闘隊', sub:'自治軍 未確認艦', type:'mas', n:2, scale:1, pos:[-110,-120], alt:-24, ai:'hunt', watch:{pos:[16,14], alt:-10}, vis:5, stl:7, },
        arrow:{pos:[-40,-40], alt:-18}, log:['リコ軍曹', '「下方に大型艦。……識別します。……照合、できません。登録にない艦です。船団のほうへ向かっています」']},
      {after:320, fleet:{name:'第17 側面 戦闘隊', sub:'自治軍 前衛', comp:{ff:2, dd:1}, n:3, scale:.9, pos:[195,30], alt:0, ai:'hunt', watch:{pos:[16,14], alt:0}, vis:6, stl:6},
        arrow:{pos:[100,30], alt:0}, log:['リコ軍曹', '「東から1隊。ステーションの陰を回ってきます。……このままだと、船団の真横に出ます」']},
      {after:380, fleet:{name:'第20 未確認 戦闘隊', sub:'自治軍 未確認艦', type:'mas', n:1, scale:1, pos:[-150,-60], alt:40, ai:'hunt', watch:{pos:[16,14], alt:10}, vis:5, stl:7, },
        arrow:{pos:[-60,-10], alt:25}, log:['傍受：アルバレス隊', '「二番隊、出ろ。狙うのは輸送船だけだ」']},
      {after:470, log:['リコ軍曹', '「白鷺から入電です。乗船、8割。……あと2時間、持たせてほしいそうです」']},
      {after:480, fleet:{name:'第21 前衛 戦闘隊', sub:'自治軍 前衛', comp:{ff:2, dd:1}, n:3, scale:.9, pos:[-205,20], alt:-20, ai:'hunt', watch:{pos:[16,14], alt:-10}, vis:6, stl:6},
        arrow:{pos:[-110,20], alt:-15}, log:['リコ軍曹', '「左舷下方、また前衛です」']},
      {after:540, log:['リコ軍曹', '「北に大きな反応！ ……照合します。共和国の本隊です。……数が、違いすぎます」']},
      {after:600, phase:'出港', log:['白鷺', '「乗船完了、5隻とも出港します。……少尉、頼みます」']},
      /* 本隊は 16:15（2026-10-12 に 21:00 から早めた。ユーザー採用） */
      {after:615, phase:'離脱', fleet:{name:'第1 主力砲撃 エスカドラ', sub:'主力艦隊', comp:{bb:2, cl:4}, n:6, scale:1.5, pos:[30,-160], alt:18, ai:'hunt', watch:{pos:[0,60], alt:0}, vis:6, stl:3},
        arrow:{pos:[0,-90], alt:12}, log:['第1 主力砲撃 エスカドラ 到着', 'ネオ信濃の周りに共和国の主力艦隊。正面から戦っても勝ち目はない。R キーで「命令優先」に切り替えれば、撃たずに船団に付いて離れられる。']},
      {after:615, fleet:{name:'第22 追撃 戦闘隊', sub:'自治軍 前衛', comp:{ff:2}, n:2, scale:.9, pos:[205,70], alt:10, ai:'hunt', watch:{pos:[0,130], alt:0}, vis:6, stl:6},
        arrow:{pos:[110,115], alt:5}, log:['リコ軍曹', '「右舷から足の速い隊。……船団の横腹を狙っているみたいです」']},
      {after:630, log:['リコ軍曹', '「船団の航路は決まっています。Shift+クリックで経由地を足せば、船団に並んで進めます」']},
    ],
    onEnemyWAS:['リコ軍曹', '「小型の機影、多数。艦載機……いえ、識別が合いません！ ……人の形をしています。輸送船に取り付こうとしています」'],
    talk:{
      before:[
        ['', 'A.E. 45.04.12。中継ステーション、ネオ信濃。夜勤の予備指揮所に、火星側の航路から近づく大きな反応が映った。'],
        ['リコ軍曹', '定期便の予定を照会しました。……ありません。問い合わせにも、応答なし。D-RAMS の反応、三十を超えました。'],
        ['ネオ信濃司令室', '駐屯隊は待機、輸送船の乗船を急げ。……老いぼれ最後の仕事だ。'],
        ['リコ軍曹', '司令室の指示、確認しました。駐屯隊は待機します。'],
        ['リコ軍曹', '……反応、さらに近づいています。'],
      ],
      win:[
        ['白鷺', '全船、離脱点を通過しました。……ありがとうございます。'],
        ['リコ軍曹', '船団の通過、確認しました。'],
        ['リコ軍曹', 'ネオ信濃に、共和国の旗が上がりました。……ほかのステーションも、同じ時刻に襲われたみたいです。'],
        ['リコ軍曹', '針路をナイルへ。全艦、船団に続きます。'],
      ],
      lose:[
        ['リコ軍曹', '船団の反応が……。少尉、ここにも敵弾が――'],
        ['', '予備指揮所に直撃。リコ軍曹の通信は、爆音とともに途絶えた。'],
      ],
    },
    result:{
      win:'輸送船団はネオ信濃を脱出した。',
      lose:'輸送船団を守りきれなかった。',
      winLog:['ネオ信濃 脱出', '船団と駐屯隊はナイルへ向かう。背後のネオ信濃には共和国の旗が上がった。'],
      loseLog:['船団 壊滅', '予備指揮所に直撃。ネオ信濃からの脱出は失敗に終わった。'],
      loseBlast:[0,0,3],
    },
  },
  {
    id:'retreat', place:{route:[7,0],f:.35},
    scale:'M',   // 戦闘の規模（ユーザー決定 2026-10-12）
    stage:0,   // 技術の段階（ユーザー決定 2026-10-20。開戦）
    /* 作戦の時計で1620分（04:00〜翌07:00）を1倍速の約12分半に合わせる（時計は戦闘の1秒で2.16分）。船団の速さはそのままで航路を約3,250に延ばし、
       雲を35個並べた（ストラテジーの専門家の案、ユーザー採用 2026-10-12） */
    span:1620,
    /* 1倍速の長さを規模の目安の75%に（ユーザー決定 2026-10-13: 遊んで長かった。敵の量は変えない）。作戦の時刻はそのまま、時計が速くなる。
       2026-10-14 にさらに半分ぐらい（.375。ユーザー決定: 全体に長い。航路を約1,125 に縮め、船団が着くのは1倍速で約4分40秒） */
    pace:.375,
    /* 背景の地球と月（ユーザー決定 2026-10-11: 物理の4倍に誇張する案2、docs/maps.md 6.5）。中継ステーションからは、地球は青白い小さな円盤、月はその横の点 */
    sky:{earth:{pos:[520,-120,-900], r:3}, moon:{pos:[556,-108,-884], r:1}},
    reward:400,
    /* 第3節の前に強化する資金（ユーザー決定 2026-10-03）。準備画面のチュートリアルの「技術ツリーを開く」の段で渡す（by:'prep'、2026-11-06） */
    aid:{funds:1000, name:'司令部からの緊急援助', by:'prep'},
    chapter:'第一章 第2節',
    name:'後退',
    summary:'ネオ信濃を出て3日目。共和国の偵察と本隊が追ってくる。プラズマ雲に隠れながら、輸送船団をナイルまで護衛する。',
    threat:'敵戦力：偵察隊6・本隊・追撃隊（新型）／目標：輸送船団の護衛（撤退）',
    shipNames:{mas:'新型艦'},   // 第2節は「新型」。名前は第3節でナイルから聞く
    brief:'作戦フィールドの中心は輸送船団で、船団と一緒に動く。プラズマ雲の中は見つかりにくいが、こちらも前が見えない。偵察隊に見つかると、共和国の本隊が見つかった部隊へ向かってくる。雲に隠れるか偵察を沈めて振り切り、船団を撤退地点まで守れ。輸送船を3隻失えば作戦は失敗。',
    forces:'fixed', field:'convoy', phase:'航行', view:{target:[0,30], dist:170, dir:[.25,.45,-.86]},
    date:'A.E. 45.04.15', start:'04:00',
    deploy:[0,0],
    exit:{pos:[0,969], alt:0},
    sectors:[
      {name:'撤退地点', sub:'ジャディード・ナイル方面', pos:[10,970]},
      {name:'信濃側航路', sub:'共和国の追撃が来る方向', pos:[0,-70]},
    ],
    /* 第1節の4隊。損害は引き継がず、2〜3割減らした数（ユーザー決定 2026-10-03） */
    quick:[
      {name:'第12 沿岸哨戒 支隊', sub:'コルベット・哨戒', type:'cv', n:9, scale:.73, pos:[-26,-8], alt:6, vis:8, stl:9},
      {name:'第18 護送護衛 支隊', sub:'フリゲート・護衛', type:'ff', n:8, scale:.82, pos:[24,4], alt:-4, vis:7, stl:7},
      {name:'第24 駆逐突撃 支隊', sub:'駆逐艦・雷撃', type:'dd', n:6, scale:.91, pos:[0,24], alt:0, vis:6, stl:6},
      {name:'第19 護送護衛 支隊', sub:'フリゲート・予備', type:'ff', n:6, scale:.82, pos:[0,-28], alt:8, vis:7, stl:7},
    ],
    group:{name:'第2 ネオ信濃駐屯 戦区軍', sync:false},
    convoy:{
      fleet:{name:'輸送船団', sub:'白鷺ほか', type:'tr', n:5, hp:30, speed:4, scale:1.4, pos:[0,0], alt:0, vis:4, stl:2},
      depart:0, sailSub:'ナイルへ航行中', pointName:'撤退地点',
      escortText:'輸送船団を撤退地点まで守れ。雲に隠れ、偵察を振り切れ',
      /* 航路（2026-10-14、ユーザー決定: 距離を短く、曲がりくねらせる）: ばら撒いた雲から雲へ渡るように曲がり、長さ約1,125（前の約2,440 の半分弱）。
         最後の約2割（z 約790〜969）は雲がない。作り方はスクラッチパッドの決まった乱数（seed 7）。数値は仮 */
      route:[{pos:[-78,133], alt:0}, {pos:[-33,216], alt:0}, {pos:[43,253], alt:0}, {pos:[116,357], alt:0}, {pos:[69,437], alt:0}, {pos:[66,529], alt:0}, {pos:[-24,622], alt:0}, {pos:[-36,671], alt:0}, {pos:[-21,751], alt:0}, {pos:[-14,805], alt:0}, {pos:[-4,859], alt:0}, {pos:[-1,914], alt:0}, {pos:[0,969], alt:0}]
    },
    win:{type:'escort', lose:3},
    /* 雲（2026-10-14、ユーザー決定: 航路の上だけにあるのはご都合すぎるので、ばら撒く）: 戦場一面に大小の雲（半径16〜60）を決まった乱数で散らし、
       航路はそのうちのいくつかを渡る（航路の約6割が雲の中）。最後の区間には雲がない。最後の1つはカワセミ（10:00 に現れる位置）を包む。数値は仮 */
    clouds:[
      {pos:[-138,-150], alt:-5, r:19}, {pos:[-212,-133], alt:7, r:44}, {pos:[205,-116], alt:-11, r:29}, {pos:[51,-109], alt:-1, r:55}, {pos:[296,-101], alt:-13, r:27}, {pos:[145,-96], alt:0, r:38},
      {pos:[-158,-74], alt:1, r:37}, {pos:[-47,-52], alt:-6, r:61}, {pos:[-300,-40], alt:-12, r:32}, {pos:[-247,-8], alt:12, r:31}, {pos:[90,3], alt:7, r:38}, {pos:[-109,60], alt:4, r:22},
      {pos:[108,72], alt:3, r:20}, {pos:[-192,86], alt:-13, r:25}, {pos:[285,97], alt:0, r:21}, {pos:[-300,123], alt:7, r:48}, {pos:[58,139], alt:14, r:34}, {pos:[-70,139], alt:-5, r:48},
      {pos:[292,153], alt:-8, r:19}, {pos:[240,165], alt:-8, r:17}, {pos:[-278,179], alt:4, r:19}, {pos:[-41,207], alt:-7, r:33}, {pos:[174,249], alt:-8, r:16}, {pos:[44,255], alt:10, r:23},
      {pos:[-174,263], alt:8, r:48}, {pos:[189,284], alt:-8, r:20}, {pos:[-106,307], alt:13, r:33}, {pos:[-151,320], alt:4, r:27}, {pos:[250,339], alt:13, r:54}, {pos:[103,369], alt:12, r:53},
      {pos:[8,369], alt:14, r:47}, {pos:[-159,392], alt:-9, r:23}, {pos:[225,398], alt:-1, r:20}, {pos:[-66,424], alt:-1, r:55}, {pos:[46,433], alt:6, r:55}, {pos:[126,437], alt:-6, r:19},
      {pos:[-204,439], alt:-5, r:36}, {pos:[210,444], alt:12, r:38}, {pos:[-257,514], alt:9, r:57}, {pos:[-38,519], alt:-12, r:16}, {pos:[72,529], alt:-5, r:54}, {pos:[-113,533], alt:10, r:18},
      {pos:[-97,584], alt:10, r:55}, {pos:[136,584], alt:-11, r:17}, {pos:[176,591], alt:-12, r:32}, {pos:[-252,611], alt:-11, r:20}, {pos:[-27,615], alt:-14, r:26}, {pos:[266,619], alt:12, r:32},
      {pos:[218,658], alt:7, r:51}, {pos:[-196,667], alt:-8, r:23}, {pos:[-125,683], alt:3, r:23}, {pos:[34,695], alt:10, r:34}, {pos:[261,706], alt:-13, r:35}, {pos:[-265,716], alt:-1, r:42},
      {pos:[-178,732], alt:8, r:17}, {pos:[259,772], alt:7, r:35}, {pos:[-279,795], alt:10, r:16}, {pos:[-255,837], alt:-9, r:20},
      {pos:[88,237], alt:-4, r:30},
    ],
    enemies:[
      {name:'第10 偵察 戦闘隊', sub:'自治軍 偵察', type:'cv', n:3, scale:.73, pos:[0,-200], alt:10, ai:'scout', stance:'evade', patrol:[[-70,-110],[70,-110]], watch:{pos:[0,0], alt:10}, vis:8, stl:8},
    ],
    events:[
      {after:15, log:['リコ軍曹', '「船団は止まりません。作戦フィールドの中心は、いつも船団です。枠の外へは出られないので、予約指示（Shift+クリック）で先回りしてください」']},
      {after:60, log:['リコ軍曹', '「雲の中は見つかりにくいです。ただ、こちらの目も半分になります。撃てば、位置が知られます。……隠れるなら、R で命令優先に」']},
      {after:90, rel:true, fleet:{name:'第11 偵察 戦闘隊', sub:'自治軍 偵察', type:'cv', n:3, scale:.73, pos:[-215,10], alt:0, ai:'scout', stance:'evade', patrol:[[-120,50],[-120,-50]], watch:{pos:[0,0], alt:0}, vis:8, stl:8},
        arrow:{pos:[-140,10], alt:0}, log:['リコ軍曹', '「左舷の外に、小さな反応。……照合します。偵察です」']},
      {after:180, rel:true, fleet:{name:'第12 偵察 戦闘隊', sub:'自治軍 偵察', type:'cv', n:3, scale:.73, pos:[215,30], alt:-10, ai:'scout', stance:'evade', patrol:[[120,70],[115,-40]], watch:{pos:[0,0], alt:-10}, vis:8, stl:8},
        arrow:{pos:[140,30], alt:-10}, log:['リコ軍曹', '「右舷にも偵察。どうやら、網を張られているみたいです」']},
      {after:270, rel:true, fleet:{name:'第13 偵察 戦闘隊', sub:'自治軍 偵察', type:'cv', n:3, scale:.73, pos:[20,-40], alt:80, ai:'scout', stance:'evade', patrol:[[0,70],[-30,-60]], watch:{pos:[0,0], alt:45}, vis:8, stl:8},
        arrow:{pos:[10,0], alt:50}, log:['リコ軍曹', '「真上に偵察。高度を上げないと、届きません」']},
      {after:450, rel:true, fleet:{name:'第14 偵察 戦闘隊', sub:'自治軍 偵察', type:'cv', n:3, scale:.73, pos:[-20,10], alt:-80, ai:'scout', stance:'evade', patrol:[[40,-60],[-40,40]], watch:{pos:[0,0], alt:-45}, vis:8, stl:8},
        arrow:{pos:[-10,0], alt:-50}, log:['リコ軍曹', '「下方にも偵察です。上下とも、見張られています」']},
      /* 本隊と揚陸隊は、2026-10-12 に時計を遅くして戦う時間が長くなったぶん弱めた（戦艦2・巡洋艦6、耐久40、火力3.6、W.A.S.20 から。案の第21 の W.A.S.16 も6に。
         研究なしの駐屯隊が船団のそばで戦えば勝てるように、node tools/retreat-sim.cjs a で合わせた。数値は仮） */
      {after:540, rel:true, phase:'追撃', onSpot:{min:450, delay:90},
        fleet:{name:'第1 主力砲撃 エスカドラ', sub:'追撃艦隊', comp:{bb:1, cl:4}, n:5, scale:1.5, pos:[0,-215], alt:10, ai:'pursue', vis:6, stl:3},
        arrow:{pos:[0,-140], alt:10}, log:['リコ軍曹', '「後方に大型艦の光！ ……本隊です。見つかれば、その隊のほうへ向かってきます」']},
      {after:555, rel:true, onSpot:{min:465, delay:105},
        fleet:{name:'第20 新型追撃 戦闘隊', sub:'自治軍 新型艦', type:'mas', n:2, scale:1, pos:[-30,-215], alt:-30, ai:'pursue', vis:5, stl:7, },
        arrow:{pos:[-20,-140], alt:-25}},
      /* 2026-10-12: 時計を遅くして空いた時間に、追撃の波と出来事を足した（時刻と方向はストラテジーの専門家の案、ユーザー採用。数値は仮） */
      /* 第16 は 07:00 ごろに出す（ユーザー決定 2026-10-13: 早める。前は 09:30。仮） */
      {after:180, rel:true, onSpot:{min:150, delay:30},
        fleet:{name:'第16 追跡 戦闘隊', sub:'自治軍 追撃', comp:{ff:4}, n:4, scale:.9, pos:[-215,-60], alt:0, ai:'pursue', vis:6, stl:6},
        arrow:{pos:[-140,-40], alt:0}, log:['リコ軍曹', '「左後方から、足の速い隊。偵察が呼んだ追手みたいです」']},
      /* 19:00: 本隊は重水素が尽きて北へ引き返し、枠の外で戦場から消える（ai:'withdraw'。ユーザー決定 2026-10-12） */
      {after:900, ai:{fleets:['第1 主力砲撃 エスカドラ'], ai:'withdraw',
        log:['リコ軍曹', '「本隊、回頭しました。……引き返していきます。どうやら、重水素が尽きたみたいです」']}},
      {after:900, rel:true,
        fleet:{name:'第17 左舷 追撃 戦闘隊', sub:'自治軍 追撃', comp:{ff:3, dd:2}, n:5, scale:.9, pos:[-170,30], alt:10, ai:'pursue', vis:6, stl:6},
        arrow:{pos:[-140,30], alt:10}, log:['リコ軍曹', '「左舷に追撃分隊。……本隊とは別の隊です」']},
      {after:1050, rel:true,
        fleet:{name:'第21 新型追撃 戦闘隊', sub:'自治軍 新型艦', type:'mas', n:2, scale:1, pos:[120,-120], alt:-40, ai:'pursue', vis:5, stl:7, },
        arrow:{pos:[80,-80], alt:-30}, log:['リコ軍曹', '「右後方の下に、新型の大型艦。……ネオ信濃で見た艦です。また、人型を出してきます」']},
      {after:1150, rel:true,
        fleet:{name:'第18 偵察 戦闘隊', sub:'自治軍 偵察', type:'cv', n:3, scale:.73, pos:[60,-60], alt:30, ai:'scout', stance:'evade', patrol:[[60,40],[-60,-40]], watch:{pos:[0,0], alt:20}, vis:8, stl:8},
        arrow:{pos:[30,-20], alt:20}, log:['リコ軍曹', '「右上に、また偵察。雲の切れ目を見張っているみたいです」']},
      {after:1260, log:['リコ軍曹', '「この先、雲が切れます。……ナイルまで、隠れる場所はありません」']},
      /* 最後の区間（雲のない 2,800〜3,250）: 追撃隊が3方向から。右（第15）、左上（第22）、後ろの下から追ってくる第21 新型追撃（ユーザー採用 2026-10-12）。
         第15 はフリゲート6・駆逐艦4から、第22 はフリゲート4・駆逐艦2の案から減らした（数値は仮） */
      {after:1380, rel:true, phase:'最後の区間',
        fleet:{name:'第15 追撃 戦闘隊', sub:'自治軍 駆逐隊', comp:{ff:3, dd:2}, n:5, scale:.9, pos:[215,-40], alt:20, ai:'pursue', vis:6, stl:6},
        arrow:{pos:[140,-20], alt:20}, log:['リコ軍曹', '「右から追撃分隊。もう雲はありません。船団の上下を固めて、一気に抜けてください」']},
      {after:1425, rel:true,
        fleet:{name:'第22 追撃 戦闘隊', sub:'自治軍 追撃', comp:{ff:3, dd:1}, n:4, scale:.9, pos:[-215,-20], alt:40, ai:'pursue', vis:6, stl:6},
        arrow:{pos:[-140,-10], alt:30}, log:['リコ軍曹', '「左上からも。……挟むつもりみたいです」']},
      {after:1500, log:['リコ軍曹', '「ジャディード・ナイルから入電です。……読み上げます。『灯は見えているか。あと少しだ』」']},
    ],
    spotLog:['リコ軍曹', '「見つかりました！ 本隊がこちらへ向きを変えています。雲に入るか、偵察を沈めてください」'],
    shakeLog:['リコ軍曹', '「……見失ったみたいです。本隊は、最後に見た位置へ向かっています」'],
    rescue:{after:360, pos:[120,20], need:10, reach:18, lure:'第12 偵察 戦闘隊',
      fleet:{name:'貨客船カワセミ', sub:'救難信号', type:'tr', n:1, hp:30, scale:1.2, alt:-4, vis:3, stl:3},
      log:['救難信号：カワセミ', '「こちら貨客船カワセミ、機関停止。乗客が……誰か、聞こえますか」　右舷の雲の端。寄るなら、乗客を移すあいだ（10秒）そばに付くこと。信号は共和国にも聞こえている。'],
      doneLog:['カワセミ 救助', 'カワセミの乗客を駐屯隊の艦に移した。船体は放棄する。'],
      lostLog:['救難信号 途絶', 'カワセミの救難信号が途切れた。'],
    },
    onEnemyWAS:['リコ軍曹', '「下方から、新型の人型！ ……船団の腹を狙っています」'],
    talk:{
      before:[
        ['', 'A.E. 45.04.15。ネオ信濃を出て3日目。駐屯隊は輸送船団を囲み、ナイルへの航路を進んでいる。'],
        ['リコ軍曹', 'ミシシッピ、ドナウ、ともに応答なし。……共和国の放送を傍受しました。「解放した」とのことです。'],
        ['リコ軍曹', '重水素の残り、4割です。タンクの半分は、火星産でした。……皮肉ですね。'],
        ['リコ軍曹', 'ネオ信濃で見た人型と大型艦は、どの記録とも照合できませんでした。……今は、新型と呼ぶしかないみたいです。'],
        ['白鷺', '船団は雲の中を通りますので、速くは進めません。'],
        ['リコ軍曹', '船団から離れないでください。撃つのは、見つかったときだけに。'],
      ],
      win:[
        ['リコ軍曹', 'ジャディード・ナイルから入電です。読み上げます。「船団の入港を誘導する。……よく来た」。'],
        ['リコ軍曹', 'カワセミの機関士から、通信です。……「ドナウを出てから、初めて味方の声を聞いた」とのことです。', 'rescued'],
        ['', 'カワセミの救難信号は、いつの間にか途切れていた。リコ軍曹は何も言わなかった。', '!rescued'],
        ['リコ軍曹', 'ナイルは……まだ、地球連合の旗を掲げています。'],
      ],
      lose:[
        ['', 'ナイルに届いたのは、船団の最後の通信だけだった。'],
      ],
    },
    result:{
      win:'輸送船団はナイルにたどり着いた。',
      lose:'輸送船団を守りきれなかった。',
      winLog:['撤退地点 到着', '船団はジャディード・ナイルの誘導に入った。ナイルはまだ、地球連合の旗を掲げている。'],
      loseLog:['船団 壊滅', 'ナイルへの撤退は失敗に終わった。'],
    },
  },
  {
    id:'nile', place:{st:0},
    scale:'M',   // 戦闘の規模（ユーザー決定 2026-10-12）
    stage:.15,   // 技術の段階（ユーザー決定 2026-10-20）
    /* 作戦の時計で933分（被害がないときの避難の長さ。06:00〜21:33）を1倍速の約12分半に合わせる（時計は戦闘の1秒で約1.24分）。
       波の時刻と方向はストラテジーの専門家の案（ユーザー採用 2026-10-12。強さの釣り合いはまだ合わせていない） */
    span:933,
    /* 1倍速の長さを半分に（ユーザー決定 2026-10-14: 全体に長く、内容が淡白。時計を速める。敵の量は変えない）。被害がなければ約6分15秒 */
    pace:.5,
    /* 背景の地球と月（ユーザー決定 2026-10-11: 物理の4倍に誇張する案2、docs/maps.md 6.5）。中継ステーションからは、地球は青白い小さな円盤、月はその横の点 */
    sky:{earth:{pos:[520,-120,-900], r:3}, moon:{pos:[556,-108,-884], r:1}},
    reward:500,
    chapter:'第一章 第3節',
    name:'ナイル防衛線',
    summary:'ナイルに集まった友軍と防衛線を引く。避難が終わるまで、ジャディード・ナイルを共和国の先遣艦隊から守る。',
    threat:'敵戦力：先遣艦隊・突破隊・主力（W.A.S.）／目標：避難が終わるまでステーションを守る（防衛）',
    brief:'ナイルの避難が終わるまでステーションを守れ。友軍3隊が左翼・中央・右翼を受け持つ（友軍は操作できない）。駐屯隊は予備として、崩れたところへ回る。ステーションが撃たれると避難が遅れ、耐久が0になれば作戦は失敗。敵を全部沈めなくてもよい。',
    phase:'布陣', view:{target:[0,-10], dist:200, dir:[.2,.55,.81]},
    date:'A.E. 45.04.20', start:'06:00',
    /* 戦区軍で出撃する（最初から持っている艦隊はネオ信濃駐屯隊。ユーザー決定 2026-10-03）。展開はステーションの後ろ */
    deploy:[0,42],
    sectors:[
      {name:'火星側', sub:'共和国の先遣艦隊が来る方向', pos:[0,-150]},
      {name:'地球側', sub:'避難船の航路', pos:[10,150]},
    ],
    /* 守るステーション（数値は仮）。耐久が削られた割合の半分だけ避難が遅れる（ユーザー決定 2026-10-03） */
    station:{name:'ジャディード・ナイル', sub:'中継ステーション', hp:700, dps:9, range:24, radius:9, vis:7, hangar:{ftr:30}, launchR:60},
    /* speed: 避難の速さの倍率（ユーザー決定 2026-10-04 で 0.9。被害がなければ 06:00 から 840÷0.9 ≒ 933分で 21:33 に終わる） */
    win:{type:'defend', need:840, speed:.9, text:'避難が終わるまでナイルを守れ'},
    evacShip:{name:'避難船', sub:'地球へ'},
    evacLast:{name:'病院船', sub:'アイゼンハウアー大元帥ほか'},
    evacLogs:[
      [.5, 'リコ軍曹', '「避難、半分を越えました」'],
      [.9, 'リコ軍曹', '「病院船へ、長官の移送が始まりました。……最後の船です」'],
    ],
    /* 避難が90%を越えたとき、小さな敵の波を1つ（ユーザー決定 2026-10-13。隊の中身と位置は仮） */
    evacEvents:[
      {at:.9, fleet:{name:'第26 最終 強襲 戦闘隊', sub:'自治軍 重巡洋艦・駆逐艦', comp:{cl:1, dd:1}, n:2, scale:1.1, pos:[-60,-160], alt:20, ai:'siege', vis:6, stl:6},
        arrow:{pos:[-20,-50], alt:10}, log:['リコ軍曹', '「北から1隊、ステーションへまっすぐ。どうやら、病院船の出港に気付いたみたいです」']},
    ],
    /* 決まった艦隊で始めるとき（戦区軍がないとき・テスト）の代わり。ふだんは戦区軍で出撃する */
    quick:[
      {name:'第9 前衛巡洋 支隊', sub:'巡洋艦', type:'cl', n:6, scale:1.2, pos:[0,42], alt:0, vis:6, stl:4},
      {name:'第12 沿岸哨戒 支隊', sub:'コルベット', type:'cv', n:9, scale:.73, pos:[-16,42], alt:10, vis:8, stl:9},
      {name:'第18 護送護衛 支隊', sub:'フリゲート', type:'ff', n:8, scale:.82, pos:[16,42], alt:-10, vis:7, stl:7},
      {name:'第24 駆逐突撃 支隊', sub:'駆逐艦', type:'dd', n:6, scale:.91, pos:[0,26], alt:0, vis:6, stl:6},
      {name:'第19 護送護衛 支隊', sub:'フリゲート', type:'ff', n:6, scale:.82, pos:[0,58], alt:10, vis:7, stl:7},
    ],
    group:{name:'第2 ネオ信濃駐屯 戦区軍', sync:false},
    /* 友軍（操作できない。ユーザー決定 2026-10-03）。持ち場から leash 以内の敵だけを追う。
       ドナウ残存隊（前衛と主力の2隊）は隻数が3分の2を切ると、減るほどステーションの後ろへ下がる（ユーザー決定 2026-10-03） */
    allies:[
      /* アマゾンとナイルは巡洋艦が中心、ドナウは戦艦を持つそれなりの艦隊（ユーザー決定 2026-10-04）。
         ドナウ残存隊は前衛（フリゲート・駆逐艦）と主力（戦艦・巡洋艦）の2隊（ユーザー決定 2026-10-04。数値は仮） */
      {name:'第10 アマゾン残存 支隊', sub:'友軍 巡洋艦・駆逐艦', comp:{cl:4, dd:4}, n:8, scale:1.1, pos:[-70,-48], alt:0, vis:6, stl:5, leash:40},
      {name:'第11 ナイル警備 支隊', sub:'友軍 巡洋艦・フリゲート', comp:{cl:5, ff:5}, n:10, scale:1.1, pos:[0,-55], alt:0, vis:6, stl:5, leash:40},
      {name:'第20 ドナウ前衛 支隊', sub:'友軍 ドナウ残存 フリゲート・駆逐艦', comp:{ff:5, dd:4}, n:9, scale:.95, pos:[72,-64], alt:0, vis:7, stl:6, leash:40,
        retreat:{below:2/3, to:[34,18], log:['リコ軍曹', '「ドナウ前衛、損害が大きいです。主力の後ろへ下がります」']}},
      {name:'第13 ドナウ主力 支隊', sub:'友軍 ドナウ残存 戦艦・巡洋艦', comp:{bb:3, cl:4}, n:7, scale:1.4, pos:[70,-40], alt:0, vis:6, stl:4, leash:40,
        retreat:{below:2/3, to:[24,26], log:['リコ軍曹', '「ドナウ残存隊、後退を始めました。……もう持たないそうです」'],
          heldIf:'第15 右翼突破 戦闘隊', heldLog:['リコ軍曹', '「ドナウ残存隊、持ち場を維持しています。……『助かった』とのことです」']}},
    ],
    enemies:[],
    /* 時刻の出来事（作戦の時計の分。06:00 から）。敵の数値はすべて仮で、自分で編成した艦隊（研究前は3割）に合わせて弱めにしてある。
       2026-10-12: 時計を遅くして空いた時間に波を足した（第16・第17・第18・第25・第22・第23・第24。時刻と方向はストラテジーの専門家の案、ユーザー採用。
       強さの釣り合いは別に合わせる） */
    events:[
      {after:15, log:['リコ軍曹', '「友軍は、自分の持ち場を守ります。こちらからは動かせません。崩れた所へ回るのが、駐屯隊の役目です」']},
      {after:45, log:['リコ軍曹', '「巡洋艦は遅いぶん、硬いです。線の正面に置いてください」']},
      {after:30, phase:'先遣', fleet:{name:'第11 先遣 戦闘隊', sub:'自治軍 重巡洋艦・突撃揚陸艦', comp:{cl:2, mas:1, dd:2}, n:5, scale:1.1, pos:[-60,-150], alt:6, ai:'hunt', watch:{pos:[-10,-14], alt:4}, vis:6, stl:6}, arrow:{pos:[-50,-60]}},
      {after:30, fleet:{name:'第12 先遣 戦闘隊', sub:'自治軍 重巡洋艦・突撃揚陸艦', comp:{cl:2, mas:1, dd:2}, n:5, scale:1.1, pos:[55,-150], alt:-6, ai:'hunt', watch:{pos:[10,-14], alt:-4}, vis:6, stl:6}, arrow:{pos:[50,-60]}},
      {after:90, log:['リコ軍曹', '「アマゾン残存隊、左翼につきました」']},
      {after:120, fleet:{name:'第16 左翼 先遣 戦闘隊', sub:'自治軍 重巡洋艦・駆逐艦', comp:{cl:1, dd:2}, n:3, scale:1.1, pos:[-175,-60], alt:10, ai:'hunt', watch:{pos:[-70,-48], alt:0}, vis:6, stl:6},
        arrow:{pos:[-110,-55], alt:5}, log:['リコ軍曹', '「左の外から1隊。……アマゾン残存隊の正面です」']},
      {after:180, phase:'上下から', log:['リコ軍曹', '「上と下からも来ます。友軍は、自分の高さしか見ていません」'],
        fleet:{name:'第13 上方強襲 戦闘隊', sub:'自治軍 重巡洋艦・突撃揚陸艦', comp:{cl:2, mas:2}, n:4, scale:1.1, pos:[-20,-110], alt:58, ai:'siege', vis:6, stl:5}, arrow:{pos:[-6,-30], alt:30}},
      {after:180, fleet:{name:'第14 下方強襲 戦闘隊', sub:'自治軍 重巡洋艦・突撃揚陸艦', comp:{cl:2, mas:2}, n:4, scale:1.1, pos:[20,-110], alt:-58, ai:'siege', vis:6, stl:5}, arrow:{pos:[6,-30], alt:-30}},
      {after:240, fleet:{name:'第17 中央 先遣 戦闘隊', sub:'自治軍 重巡洋艦・駆逐艦', comp:{cl:2, dd:2}, n:4, scale:1.1, pos:[10,-175], alt:0, ai:'hunt', watch:{pos:[0,-55], alt:0}, vis:6, stl:6},
        arrow:{pos:[5,-100], alt:0}, log:['リコ軍曹', '「正面、ナイル警備隊の前に、もう1隊」']},
      {after:280, log:['リコ軍曹', '「後ろに艦影！ 地球側へ回り込んでいます。……避難船の航路です」']},
      {after:300, fleet:{name:'第18 背面 強襲 戦闘隊', sub:'自治軍 重巡洋艦・突撃揚陸艦', comp:{cl:1, mas:1}, n:2, scale:1.1, pos:[-150,125], alt:-25, ai:'siege', vis:6, stl:7},
        arrow:{pos:[-70,70], alt:-15}},
      {after:360, fleet:{name:'第25 下方 浸透 戦闘隊', sub:'自治軍 駆逐艦', comp:{dd:2}, n:2, scale:1.1, pos:[-90,-150], alt:-50, ai:'siege', vis:6, stl:7},
        arrow:{pos:[-40,-60], alt:-35}, log:['リコ軍曹', '「左下から駆逐艦。ステーションの下へ潜り込むつもりみたいです」']},
      {after:420, phase:'右翼の突破', log:['リコ軍曹', '「右から巡洋艦。……ドナウ残存隊が、押されています」'],
        fleet:{name:'第15 右翼突破 戦闘隊', sub:'自治軍 重巡洋艦・突撃揚陸艦', comp:{cl:2, mas:2}, n:4, scale:1.2, pos:[150,-70], alt:0, ai:'hunt', watch:{pos:[8,-6], alt:0}, vis:6, stl:5}, arrow:{pos:[80,-50]}},
      /* 右翼の突破に続いて、ドナウ残存隊へ突撃揚陸艦の2隊が上と下から突っ込む（ユーザー決定 2026-10-04。数値は仮）。
         2026-10-13（ユーザー決定）: 右翼の突破と同時だったのを、第20 は40分、第21 は80分遅らせ、W.A.S. を15から10に（数値は仮）。
         2026-10-14（ユーザー決定）: 共和国のドクトリン（同じ一撃の隊は15分以内に着く。docs/story.md 6.1）に合わせ、右翼の突破（420分）と±15分にそろえた。
         第20 は 425分、第21 は 430分に出る（仮）。どれも出てから10〜15分ほどでドナウ残存隊に着く */
      {after:425, log:['リコ軍曹', '「右上から揚陸艦。ドナウ残存隊に取り付くつもりみたいです」'], fleet:{name:'第20 突撃揚陸 戦闘隊', sub:'自治軍 突撃揚陸艦', type:'mas', n:2, scale:1, pos:[165,-30], alt:12, ai:'hunt', watch:{pos:[66,-46], alt:0}, vis:5, stl:7}, arrow:{pos:[105,-36], alt:8}},
      {after:430, log:['リコ軍曹', '「揚陸艦、もう1隊。こちらもドナウ残存隊へ向かっています」'],
        fleet:{name:'第21 突撃揚陸 戦闘隊', sub:'自治軍 突撃揚陸艦', type:'mas', n:2, scale:1, pos:[155,-105], alt:-14, ai:'hunt', watch:{pos:[66,-46], alt:0}, vis:5, stl:7}, arrow:{pos:[100,-78], alt:-10}},
      {after:480, log:['リコ軍曹', '「アマゾン残存隊から。……左翼は心配いらないそうです」']},
      {after:540, fleet:{name:'第22 上方 再強襲 戦闘隊', sub:'自治軍 重巡洋艦・突撃揚陸艦', comp:{cl:2, mas:1}, n:3, scale:1.1, pos:[80,-120], alt:55, ai:'siege', vis:6, stl:6},
        arrow:{pos:[30,-40], alt:30}, log:['リコ軍曹', '「上から、また来ます。今度は右寄りです」']},
      {after:600, phase:'主力の影', log:['リコ軍曹', '「北に大きな反応！ ……照合します。重巡洋艦の群れです。……かなりの数です」']},
      {after:630, log:['リコ軍曹', '「ナイル司令部から入電です。読み上げます。『主力と撃ち合うな。時間を稼げばいい』」'],
        fleet:{name:'第23 左翼 牽制 戦闘隊', sub:'自治軍 重巡洋艦・駆逐艦', comp:{cl:1, dd:2}, n:3, scale:1.1, pos:[-180,-110], alt:15, ai:'hunt', watch:{pos:[-70,-48], alt:0}, vis:6, stl:6},
        arrow:{pos:[-110,-80], alt:10}},
      {after:690,
        fleet:{name:'第5 重巡洋 エスカドラ', sub:'主力艦隊 重巡洋艦・突撃揚陸艦', comp:{cl:4, mas:2}, n:6, scale:1.4, pos:[0,-150], alt:12, ai:'siege', vis:6, stl:3}, arrow:{pos:[0,-60]}},
      {after:780, phase:'最後の2時間', log:['リコ軍曹', '「下方から W.A.S.、多数！ ステーションに取り付くつもりみたいです」'], fleet:{name:'第19 突撃揚陸 戦闘隊', sub:'自治軍 突撃揚陸艦', type:'mas', n:2, scale:1, pos:[-40,-120], alt:-30, ai:'siege', vis:5, stl:7, }},
      {after:810, log:['リコ軍曹', '「敵の通信を拾いました。……アルバレス隊、ネオ信濃で輸送船を狙った隊です。『ナイルは本隊に任せろ。俺たちの出番は次だ』」']},
      {after:870, fleet:{name:'第24 追撃 戦闘隊', sub:'自治軍 重巡洋艦・突撃揚陸艦', comp:{cl:2, mas:1}, n:3, scale:1.1, pos:[150,-120], alt:20, ai:'siege', vis:6, stl:6},
        arrow:{pos:[70,-50], alt:10}, log:['リコ軍曹', '「右上、主力の後ろの隊。……どうやら、最後の一押しみたいです」']},
    ],
    /* 敵の W.A.S. が初めて出たとき（ユーザー決定 2026-10-04） */
    onEnemyWAS:[['リコ軍曹', '「W.A.S.、多数。……ナイルの情報と一致しました。突撃揚陸艦が運んできた、武装装甲化外骨格です」'], ['リコ軍曹', '「ナイル司令部から。『艦に取り付かせるな。寄る前に叩け』」']],
    talk:{
      before:[
        ['', 'A.E. 45.04.20。ジャディード・ナイル。陥落したステーションから逃れてきた艦が、港の外にばらばらに浮かんでいる。'],
        ['リコ軍曹', 'ナイル司令部から、辞令が届いています。読み上げます。……「{player}少尉、本日付で中尉に任ずる」。信濃の駐屯隊は、正式に中尉の隊です。'],
        ['リコ軍曹', 'ナイル警備の巡洋艦が6隻、駐屯隊に入ります。足は遅いですが、硬い艦です。'],
        ['リコ軍曹', '司令部から、新型の情報も届いています。……人型は W.A.S.、武装装甲化外骨格。運んでくる大型艦は、突撃揚陸艦と呼ぶそうです。'],
        ['白鷺', '白鷺は第一陣を乗せて、先に地球へ発ちます。……地球で待っています。'],
        ['リコ軍曹', 'カワセミの機関士が、白鷺に乗り組みました。……機関の面倒を見るそうです。', 'kawasemi'],
        ['リコ軍曹', '医療区画の名簿を照会しました。……宇宙軍の参謀長官がいます。アイゼンハウアー大元帥。ドナウで負傷して、まだ動かせないみたいです。'],
        ['リコ軍曹', '長官は、最後の病院船に乗せます。それまで右翼は、ドナウ残存隊が持たせるそうです。'],
        ['リコ軍曹', '避難が終わるのは、21:30 過ぎの計算です。……それまで、ここを動けません。'],
        ['リコ軍曹', '今度は、動かずに守る戦いです。全艦、線の後ろで待機させてください。'],
      ],
      win:[
        ['リコ軍曹', '病院船、離脱を確認しました。……長官を乗せた、最後の船です。'],
        ['リコ軍曹', 'ドナウ残存隊から。……「ドナウでやり残したことが、一つ減った」とのことです。', 'ally:第13 ドナウ主力 支隊'],
        ['リコ軍曹', 'ナイル司令部から入電です。読み上げます。「全艦後退。駐屯隊は友軍を連れて地球へ」。'],
        ['リコ軍曹', '……ナイルは、残ります。砲台に人を置いて、打って出るそうです。'],
        ['', '「老いぼれ最後の仕事だ」。ネオ信濃の司令の言葉が、まだ耳に残っていた。答えが出ないまま、中尉は後退を命じた。'],
        ['', '駐屯隊がナイルを離れて3時間後、ナイルとの通信が途切れた。8基の中継ステーションは、すべて共和国の手に落ちた。'],
      ],
      lose:[
        ['', 'ナイルの灯が消えた。乗りきれなかった避難船が、港の中に残っていた。'],
      ],
    },
    result:{
      win:'避難は終わった。',
      lose:'ジャディード・ナイルは陥落した。',
      winLog:['避難完了', '最後の病院船がナイルを離れた。駐屯隊と友軍は地球へ後退する。'],
      loseLog:['ナイル 陥落', 'ステーションの耐久が尽きた。避難は終わらなかった。'],
    },
  },
  {
    id:'denali', place:{body:'デナリ'},
    scale:'L',   // 戦闘の規模（ユーザー決定 2026-10-12）
    stage:.25,   // 技術の段階（ユーザー決定 2026-10-20）
    /* 背景（ユーザー決定 2026-10-11: 案2、物理の4倍。04.24 12時の位置を wos-story が計算、2026-10-12。上は月の軌道の北極から地球の向きを軸に20度傾けた）。
       地球は南（82%照る）、月は南西の半月、フェブルアーリアは南東の光点、火星は北北東の赤い点。太陽は北西の低い空 */
    sky:{sun:[-95,29,-83], earth:{pos:[0,0,1050], r:53.5}, moon:{pos:[-575,209,853], r:11}, februaria:{pos:[631,-230,807], r:2.5}, mars:{pos:[449,-118,-942], r:1.6}},
    reward:600,
    chapter:'第一章 第4節',
    name:'デナリの盾',
    summary:'臨時部隊として本軍に入り、共和国に占拠された資源衛星デナリへ向かう。採掘公社の幹部と技術者を救い出し、住民を避難させる。預かった戦闘母艦ユーコンを宇宙港に降ろし、乗せられるだけ乗せて逃がす。',
    threat:'敵戦力：守備隊・対空砲台・帰ってくる W.A.S. 部隊／目標：要人と住民を乗せたユーコンを離脱点へ（撤退）',
    brief:'作戦はデナリの要人（採掘公社の幹部と技術者）の救出と、住民の避難。本軍の戦艦（友軍）が守備隊を押し返すあいだに、戦闘母艦ユーコン（一覧のいちばん下）をデナリの宇宙港へ降ろせ。宇宙港は、デナリの管制が開けるまで降りられない。12:00 までに着陸できなければ失敗。着陸すると収容が始まる。まず要人、続いて住民（上限8,000人。初めは早く、遠くの区画の人ほどゆっくり集まる）。本軍が持つほど多く乗せられ、持たなくなると切り上げて発進する。そのあとユーコンを離脱点まで逃がせば作戦は終わる。居住区のまわりの民間区画の中で撃つと住民に被害が出る。被害が上限を超えるか、ユーコンが沈めば失敗。',
    phase:'突入', view:{target:[0,40], dist:230, dir:[.15,.6,.79]},   // 段階の名前（2026-10-30 に「奪還」から。作戦は初めから救出と避難）
    date:'A.E. 45.04.24', start:'08:00',
    /* 作戦の時計（ユーザー決定 2026-10-12: 大規模の長さに合わせ、時計だけ遅くする）。08:00〜18:30 の10時間半を1倍速の17.5分に合わせる
       （戦闘の1秒で0.6分。span は仮。wos-strategy の案を早送りで確かめた。2026-10-10 の clockScale .5 から置き換え） */
    span:630,
    /* 1倍速の長さを少し短く（ユーザー決定 2026-10-14: もう少し短く。時計を15%速める。数は仮） */
    pace:.85,
    /* 本軍を「持ち場を守る隊」と「攻める隊」に分ける（ユーザー決定 2026-10-14: 1つの敵に全員で向かわない。狙いを分けるのと同じ要領）。
       1つの敵に向かうのは本軍の3割まで（ALLY_SHARE_MAX）。ほかは持ち場に残る。2026-10-10 の「全隊で守備隊を叩く」はこれで置き換えた */
    allySplit:true,
    /* 戦区軍で出撃する。本軍の後ろ（地球側）に展開する */
    deploy:[0,108], deployZone:{pos:[0,110], r:34},
    sectors:[
      {name:'火星側', sub:'共和国の守備隊', pos:[0,-170]},
      {name:'地球側', sub:'月軌道（本軍が来た方向）', pos:[0,175]},
      {name:'岩くずの雲', sub:'採掘の砂利と鉱滓。見通せない', pos:[150,-40]},
    ],
    /* 資源衛星デナリ（ユーザー決定 2026-10-09: 大きめ。半径30、仮）。居住区3つと宇宙港 */
    /* 形（ユーザー決定 2026-10-09）: 東の下へふくらんだこぶのある岩。町はそれぞれクレーターの中にあり、町どうしと露天掘りの鉱山は溝（鉄道）でつながる。
       一か所の大きなクレーターは露天掘りの鉱山（段々に掘ってある）。大きさと位置は仮 */
    body:{name:'デナリ', sub:'資源衛星　住民 約2万人', r:30, lobe:{c:[18,-14,12], r:19}, craterA:.3,
      mine:{dir:[-.45,.45,.75], a:.48, depth:6, steps:4}, groove:{w:.045, depth:1.3},
      blocks:[
        {name:'居住区A', sub:'北港', pos:[-12,-36], alt:4},
        {name:'居住区B', sub:'採掘区画', pos:[-36,6], alt:-2},
        {name:'居住区C', sub:'宇宙港', pos:[18,34], alt:2},
      ],
      /* openAt: 管制主任が港の管制を開けるまで（08:00 から117分、仮）は着陸できない。早く降ろして前半が抜けるのを防ぐ（2026-10-12、wos-strategy の案） */
      port:{name:'宇宙港', sub:'戦闘母艦の着陸点', pos:[26,46], alt:0, r:8, openAt:117}},
    /* 民間区画と住民の被害（上限2,000人はユーザー決定 2026-10-09。ほかは仮）。被害は居住区にいる住民（まだユーコンに乗っていない人）の死傷者 */
    civil:{pop:20000, cap:2000, r:18, perDmg:2, perCraft:.5, perSink:60, perRaid:8,
      firstLog:['リコ軍曹', '「居住区の外壁に被弾。……民間の被害、出ました」'],
      logs:[[.5, 'リコ軍曹', '「被害が、上限の半分を越えました。……これ以上は」'], [.8, 'リコ軍曹', '「被害、8割です。……居住区の近くでは、撃たないでください」']]},
    /* 採掘の岩くずの雲（ユーザー決定 2026-10-09: 視界が通らない）。デナリの採掘で出た砂利と鉱滓が、デナリを中心に大きく巻いている。
       ユーザーが図に描いた線のとおり、上から見て東（デナリから約110）から北を回って北西（約92）まで、およそ125度の弧（ユーザー決定: 中心から少し離す）。
       始まりの東は太く、北西へ行くほど細い（ユーザー決定）。巻く面は戦場の平面から35度傾く（ユーザー決定: 30〜40度。東西の軸のまわりに傾け、
       北ほど高い。平面の下に出てもよい）。でこぼこは仮 */
    debrisTilt:35,
    debris:(()=>{ const out=[], tt=Math.tan(35*Math.PI/180), N=18;
      for(let i=0;i<N;i++){ const u=i/(N-1), th=(-3+125*u)*Math.PI/180, R=110-18*u+(i%3===1?6:i%3===2?-5:0), r=Math.round((30-20*u)*(1+.14*Math.sin(i*2.3)));
        const x=Math.round(R*Math.cos(th)), z=Math.round(-R*Math.sin(th));
        out.push({pos:[x,z], alt:Math.round(-z*tt), r});
        if(i%4===1){ const R2=R+r*.6, x2=Math.round(R2*Math.cos(th+.05)), z2=Math.round(-R2*Math.sin(th+.05)); out.push({pos:[x2,z2], alt:Math.round(-z2*tt)+3, r:Math.round(r*.55)}); } }
      return out; })(),
    /* 時間切れ（ユーザー決定 2026-10-13: 何もしないと確実に負ける）: 12:00（240分）までにユーコンが宇宙港に着陸していなければ負け。警告は 11:00（仮） */
    timeUp:{at:240, until:'land', warn:{at:180, log:['リコ軍曹', '「本軍から。『正午までにユーコンを降ろせ』。……それを過ぎると、住民を乗せる時間がなくなります」']},
      lose:'ユーコンは宇宙港に降りられなかった。正午を過ぎ、住民を乗せる時間がなくなった。', loseLog:['時間切れ', 'ユーコンは宇宙港に降りられなかった。住民を乗せる時間は、もう残っていない。']},
    /* 戦闘母艦ユーコン（ユーザー決定 2026-10-09: 出撃すると自動で一覧の最後に出る。この節だけの艦）。
       収容は途中で切り上げる（ユーザー決定 2026-10-10: 100% にはしない）。計画は8時間で8,000人（仮）。5時間（5,000人）が過ぎたあと、
       本軍の戦艦の6割が沈むか、ユーコンの耐久が6割を切ると、ウォン中将が切り上げを命じる（cut。2026-10-16 に7割・半分から早めた。ユーザー決定: 本軍が持たなくなったら。乗せられたのは約5,000人）。
       7時間で必ず切り上げる（仮） */
    carrier:{
      fleet:{name:'ユーコン', sub:'戦闘母艦　住民を乗せる', type:'cvb', n:1, hp:160, dmg:.8, eva:.04, range:12, speed:8, scale:1.4, hangar:{ftr:40}, vis:7, stl:3, aa:6},
      at:[14,124],
      /* 着陸は宇宙港を押さえるため（占領）。作戦は初めから要人（採掘公社の幹部と技術者）の救出と住民の避難で、着陸で収容が始まる（ユーザー決定 2026-10-30。前は 2026-10-10 の「着陸＝占領、そのあと作戦を変えて避難」）。
         2026-10-17（ユーザー決定）: 敵の奇襲（着陸で戻る奇襲部隊）が始まったら収容する。着陸と同時に作戦変更（evac を書かない）。
         前は本軍の隊がひとつ全滅するか、戦艦の隊が2割沈むか、着陸から96分で、78分までは待った（evac:{lost:.2, min:78, max:96}） */
      landPhase:'占領', landSub:'戦闘母艦　宇宙港を確保中', occupyText:'宇宙港を押さえるあいだ、ユーコンを守れ', occupyLabel:'宇宙港を確保中',
      /* 本軍の戦艦の隊（任務欄の「本軍の戦艦 残り」と、切り上げの判定） */
      line:['第1 主力戦艦 打撃群','第2 主力戦艦 打撃群','第13 ドナウ主力 支隊','第20 ドナウ前衛 支隊'],
      /* 収容: ユーコンに乗せられるのは8,000人まで（ユーザー決定 2026-10-10: 収容限界）。1時間に3,000人（2026-10-16、ユーザー決定: 1,500人の2倍。2026-10-15 に1,000人の1.5倍の1,500人。最初は計画の「8時間で8,000人」と同じ1,000人）。
         切り上げ（cut。ユーザー決定: 本軍が持たなくなったら）: 本軍6隊の隻数の5割が沈んだとき（allies。2026-10-17、ユーザー決定。前は収容48分のあと、戦艦の隊が6割沈むかユーコンの耐久が6割を切ったとき）。
         2026-10-17（ユーザー決定）: 本軍の5割では最後の波の2つ目を呼び（lastWave.allies）、撤退は2つ目が来てから20分後（lastWave.after）。
         撤退では、ユーコンにいちばん近い本軍の1隊がユーコンにつき、残りはすべて残って敵を食い止める（ユーザー決定 2026-10-17）。
         収容は330分（5.5時間。max、仮）で必ず切り上げる（3,000人なら160分で満員になるので、ほぼ効かない。1,000人のときは5,500人）（2026-10-12、wos-strategy の案: 研究ありで満員になるのを防ぐ）。
         本軍が長く持つほど多く乗せられる（ユーザー決定 2026-10-10: 守り方しだいで変わる。早送りではふつう約4,600人、3,600〜5,500人） */
      /* #241: r(t)=9000 exp(-t/35) 人/時、t は収容開始からの分。積分は5250(1-exp(-t/35))人。数は仮（2026-10-30 に初めの速さを6000の1.5倍に。ユーザー決定） */
      people:8000, rate:9000, rateDecay:35, cut:{max:330},
      /* after/release は着陸からの分。港から outR 以上、ほかの本軍から isolateR 以上離れるまで狩らない。位置と数は仮。 */
      patrol:{fleet:'第6 巡洋護衛 支隊', after:20, pos:[-65,-75], alt:65, outR:85, isolateR:45, release:39,
        outLogs:[['リコ軍曹', '「本軍から、第6 巡洋護衛に哨戒の命令です。港の外を回って、雲の縁まで」'], ['リコ軍曹', '「第6、雲の縁へ向かいます」']],
        attackLogs:[['リコ軍曹', '「第6から入電！ ……『雲の中に、赤い光……数は――』」'], ['リコ軍曹', '「第6との通信、途切れました。……呼びかけます。……応答、ありません」'], ['傍受：アルバレス隊', '「群れから離れた艦からだ。急ぐな、一隻ずつだ」']],
        lostLogs:[['リコ軍曹', '「第6 巡洋護衛、反応なし。……全滅です」'], ['リコ軍曹', '「……沈めたのは、アルバレス隊みたいです。巡洋艦と駆逐艦の5隻を、数分で。ほかの W.A.S. とは、動きがまるで違います」'], ['リコ軍曹', '「本軍から。……『誰も港の外へ出るな』。まわりを固めます」']],
        safeLogs:[['リコ軍曹', '「第6、警戒を終えて戻ってきます。港のまわりを固めます」']]},
      /* 乗せた人数に比例して遅くなる。満員で70%遅い（ユーザー決定 2026-10-10） */
      slowFull:.7,
      /* 離脱点は西南（2026-10-12 に [-100,100] から遠くした。撤退に回り込む駆逐艦を見せるため。仮） */
      exit:{pos:[-127,127], alt:0, r:12},   // 2026-10-15 に [-150,150] から内側へ（ユーザーの指摘: 行動範囲の外でクリックできなかった。輪ごと中心から200以内）
      landText:'ユーコンを宇宙港（居住区C のそば）の輪へ降ろせ',
      boardText:'本軍が持つあいだに、一人でも多く乗せろ。ユーコンを守れ',
      exitText:'ユーコンを離脱点まで逃がせ',
      landLog:['リコ軍曹', '「ユーコン、着陸しました。陸戦隊が港を押さえます」'],
      /* 作戦変更（一時停止する会話） */
      evacLogs:[
        ['リコ軍曹', '「港、確保。ユーコン、ハッチを開けます。公社の幹部と技術者が先、あとは乗せられるだけ乗せるそうです」'],
        ['リコ軍曹', '「ユーコンの収容人数を照会しました。……8,000人までです」'],
        ['リコ軍曹', '「デナリ管制室から。公社の人たちは、港の脇に集めてあるそうです。住民も港へ向かっています」'],
        ['リコ軍曹', '「本軍の戦艦は、居住区とユーコンの前に。……持たせた時間の分だけ、人が乗れます」'],
      ],
      boardLogs:[
        [500, 'リコ軍曹', '「ユーコン、公社の幹部と技術者を収容しました。次は住民です」'],
        [2000, 'リコ軍曹', '「2,000人。……子どもと怪我人は、全員乗りました」'],
        [5000, 'リコ軍曹', '「港の列、まだ途切れません」'],
      ],
      /* 切り上げ（一時停止する会話。ユーザー決定 2026-10-10: ウォン中将が「これ以上は無理だ、退避しろ」と命じ、艦長が食い下がる）。{boarded} は乗せた人数 */
      doneLogs:[
        ['本軍', '「ユーコン、ハッチを閉めて退避しろ」'],
        ['リコ軍曹', '「ユーコンからです。『港には、まだ人が……』」'],
        ['本軍', '「……盾が尽きれば、ユーコンも沈む。乗せた人ごとだ」'],
        ['デナリ管制室', '「……管制室に残る。残った人を、誰かが見ていなければならない」'],
        ['リコ軍曹', '「ハッチ閉鎖を確認。収容、{boarded}人。ユーコン、発進します」'],
        ['リコ軍曹', '「本軍、撤退します。{escort}はユーコンの護衛に。残りの隊が、ここで食い止めるそうです。……駐屯隊はユーコンを連れて、西南へ」'],
        ['リコ軍曹', '「アマゾン残存隊が、追手を引き受けるそうです」'],
      ],
      /* 満員（8,000人）になったとき */
      fullLogs:[
        ['リコ軍曹', '「ユーコン、満員です。8,000人。……これ以上は乗せられないそうです。発進します」'],
        ['デナリ管制室', '「……管制室に残る。残った人を、誰かが見ていなければならない」'],
        ['リコ軍曹', '「本軍、撤退します。{escort}はユーコンの護衛に。残りの隊が、ここで食い止めるそうです。……駐屯隊はユーコンを連れて、西南へ」'],
      ],
      /* 着陸から何分後かの出来事。着陸すると W.A.S. 部隊が岩くずの雲の陰から戻ってくる（ユーザー決定 2026-10-09）。
         来るのは雲の北西の細い端から（ユーザー決定 2026-10-10: 宇宙港から遠いところ。約150離れていて、雲に隠れたまま待っている）。
         戻ってきた敵と守備隊の残りは、民間区画の中に入らない（keepOut。本軍が撃ち返せるように。2026-10-10、サブエージェントの評価から）。
         大規模の長さにしたとき（2026-10-12、wos-strategy の案。時刻はすべて仮）: 着陸ですぐ出るのは第7（アルバレス）と第5 重巡洋艦だけにし、
         第8 と第4 重巡洋艦は27分後の第2波（雲の中ほど、北の上から）、第9 は作戦変更のあとの第3波にした。2026-10-14 に第8 と第4 も着陸と同時にした（ユーザー決定）。初撃は36〜40分の4分だけ（遅い時計で長く撃たせないため） */
      landEvents:[
        /* 着陸すると、守備隊と、着陸までに来た哨戒隊・予備隊の残りがこちらの艦を狙う。ユーコンは狙わない（入れないと、着陸のあとに出た隊がユーコンを沈める） */
        {after:0, ai:{fleets:['第11 巡洋阻止 戦闘隊','第12 巡洋阻止 戦闘隊','第14 巡洋阻止 戦闘隊','第15 機動駆逐 戦闘隊','第16 巡洋阻止 戦闘隊','第17 機動駆逐 戦闘隊','第13 巡洋阻止 戦闘隊','第19 機動駆逐 戦闘隊','第20 巡洋阻止 戦闘隊'], ai:'hunt', spare:['carrier'], keepOut:true}},
        /* 強襲母艦は第一章ではまだ出さない（ユーザー決定 2026-10-09: 敵も味方も開発していない）。アルバレスの隊は突撃揚陸艦だけ */
        {after:0, fleet:{name:'第7 試験強襲 エスカドラ', sub:'惑星先進装備開発局 アルバレス隊 突撃揚陸艦', type:'mas', n:4, scale:1.1,
          hangar:{was:40}, ace:true, patrolHunter:true, spare:['carrier'], prey:'ally', keepOut:true, pos:[-16,-89], alt:62, ai:'hunt', watch:{pos:[20,60], alt:0}, vis:7, stl:6, }},
        /* 重巡洋艦はこちらの艦を狙う（ユーザー決定 2026-10-10）。居住区を撃つのは「初撃」だけ（ユーザー決定 2026-10-10: 脅しだけで初撃だけ） */
        /* 2026-10-17（ユーザー決定: 着陸から後の波には、ユーコンを狙う隊を1隊ずつ）: 第5 重巡洋艦がユーコンを狙う（prey:'carrier'） */
        {after:35, fleet:{name:'第5 重巡洋 エスカドラ', sub:'自治軍 重巡洋艦', type:'cl', n:3, scale:1.25, pos:[20,-91], alt:64, ai:'hunt', prey:'carrier', keepOut:true, watch:{pos:[20,60], alt:0}, vis:6, stl:4}},
        {after:7, log:['リコ軍曹', '「岩くずの雲の北西の端から、反応多数！ ……識別、出ました。突撃揚陸艦です。月面へ向かったはずの……」']},
        {after:9, log:['リコ軍曹', '「雲の中ほど、北の上からも。……同時です。居住区A の上へ向かっています」']},
        /* 敵が来たら、本軍の各隊は受け持ちのユーコンか居住区の前へ出て守る（ユーザー決定 2026-10-10。ai:'protect'。受け持ちは本軍の protect） */
        {after:12, log:['本軍', '「全艦、受け持ちの居住区とユーコンの前へ。戦艦は、居住区より硬い」'],
          ai:{fleets:['第1 主力戦艦 打撃群','第2 主力戦艦 打撃群','第13 ドナウ主力 支隊','第20 ドナウ前衛 支隊','第10 アマゾン残存 支隊','第6 巡洋護衛 支隊'], ai:'protect'}},
        {after:21, log:['傍受：アルバレス隊', '「ここからは俺たちの番だ。居住区には当てるな。狙うのは軍艦だけだ」']},
        /* アルバレスの指揮の下の第8（居住区とユーコンは狙わず、撤退も追わない letGo。W.A.S. は20、仮）と第4 重巡洋艦。
           2026-10-30（ユーザー決定）: 第8も第5節と同じく開発局の補正（ace）を付ける（前はふつうの赤で補正なし）。
           2026-10-12 から27分後の第2波だったのを、2026-10-14 に第7・第5 と同時にした（ユーザー決定: 後半の奇襲のタイミングを合わせ、同時に出す） */
        {after:0, fleet:{name:'第8 試験強襲 エスカドラ', sub:'惑星先進装備開発局 アルバレス隊 突撃揚陸艦', type:'mas', n:4, scale:1.1,
          hangar:{was:20}, ace:true, patrolHunter:true, spare:['carrier'], prey:'ally', letGo:true, keepOut:true, pos:[10,-118], alt:78, ai:'hunt', watch:{pos:[20,60], alt:0}, vis:7, stl:6, },
          arrow:{pos:[-12,-50]}},
        {after:35, fleet:{name:'第4 重巡洋 エスカドラ', sub:'自治軍 重巡洋艦', type:'cl', n:3, scale:1.25, pos:[-8,-125], alt:82, ai:'hunt', spare:['carrier'], keepOut:true, watch:{pos:[20,60], alt:0}, vis:6, stl:4}},
        {after:36, log:['リコ軍曹', '「共和国の放送です。……読み上げます。『地球連合の艦隊が去らない限り、居住区への砲撃を続ける』」'], ai:{fleets:['第5 重巡洋 エスカドラ'], ai:'raid'}},
        {after:38, log:['リコ軍曹', '「居住区に着弾！ ……第5 重巡洋 エスカドラが撃っています」']},
        {after:40, log:['リコ軍曹', '「砲撃が止みました。……今のは、見せしめみたいです」'], ai:{fleets:['第5 重巡洋 エスカドラ'], ai:'hunt'}},
        {after:66, log:['リコ軍曹', '「赤い W.A.S.……色が違います！ 照合します。……アルバレス隊の隊長機です。一撃が、ほかの機体の何倍も重いです。艦に近づけないでください」']},
      ],
      /* 作戦変更から何分後かの出来事。
         2026-10-15（ユーザー決定）: 後半の敵は、総数を変えずに一度に襲わせる。隊の数は、そのとき残っている自軍と本軍の隊の数＋1。
         敵は各個撃破を狙う（ai:'detail'。孤立した隊に2隊以上で当たり、ほかの隊は1隊ずつで足止めする）。前は、下の重巡洋艦と突撃揚陸艦の
         8隊（50隻、W.A.S. 220）が約42分（実時間の約70秒）ごとに方向を変えて1隊ずつ来た（2026-10-12、wos-strategy の案）。
         ユーコンを狙う第6 重巡洋艦（ユーザー決定 2026-10-10: ユーコンも少し狙う。prey:'carrier'）はそのまま1隊で来て、数に入る。
         残りの44隻を、重巡洋艦18隻・突撃揚陸艦26隻（W.A.S. 220）として隊に分け直す。来る場所は前の7隊の場所（時刻は前の第6 と同じ24分。仮）
         2026-10-17（ユーザー決定）: 最後の波を2つに分ける。1つ目（第6 を入れて20隻、4割）は40分に（後半の間をあける。前は24分）、2つ目（30隻、6割）は1つ目の隻数の6割が沈んだときに来て、
         2つ目が来たら撤退を始める（carrier.lastWave。本軍の5割での撤退も残す）。1つ目は tag:'w1'。
         2026-10-17（ユーザー決定: 1〜3隻の小さな隊が並んで多く見えた）: 隊の数を「こちら＋1」から決まった数（units）に。1つ目は第6 を入れて4隊。
         2026-10-17（ユーザー決定: 敵がまだ弱い。脱出のころに味方（本軍と駐屯隊）の半数近くが沈むように。強め方は Claude）: 主力の突撃揚陸艦（1つ目と2つ目）は
         本軍を先に狙わない（prey:'ally' を外した。W.A.S. も近い艦から叩くので、駐屯隊も狙われる）。本軍を先に狙うのはアルバレスの隊（第7・第8）だけ */
      evacEvents:[
        {after:40, wave:true, mass:{units:4, tag:'w1',
          own:[{name:'第6 重巡洋 エスカドラ', sub:'自治軍 重巡洋艦', type:'cl', n:3, scale:1.25, pos:[110,-60], alt:20, ai:'hunt', prey:'carrier', keepOut:true, watch:{pos:[20,60], alt:0}, vis:6, stl:4}],
          types:[
            {n:2, nums:[3,2,1,7,8,9,10,11,12,13,14], fleet:{name:'第{n} 重巡洋 エスカドラ', sub:'共和国主力 重巡洋艦', type:'cl', scale:1.25, ai:'detail', spare:['carrier'], keepOut:true, watch:{pos:[20,60], alt:0}, vis:6, stl:4}},
            {n:4, nums:[9,10,11,12,13,14,15,16,17,18,19], fleet:{name:'第{n} 局地強襲 エスカドラ', sub:'共和国主力 突撃揚陸艦', type:'mas', scale:1.1,
              spare:['carrier'], keepOut:true, ai:'detail', watch:{pos:[20,60], alt:0}, vis:7, stl:6, }},
          ],
          at:[[-118,-25,-45],[-30,-200,35],[130,-20,-25],[-110,-120,70],[20,-190,50],[140,60,10],[-150,-60,-30]]},
          log:['リコ軍曹', '「全方位から艦影、{units}隊！ ……月面へ向かった主力が、一度に戻ってきました」']},
        {after:42, wave:true, log:['リコ軍曹', '「本軍から。『離れるな』。……はぐれた隊から狙われます」']},
      ],
      /* 最後の波の2つ目（2026-10-17、ユーザー決定）: 1つ目の波（tag:'w1'）の隻数の6割が沈むと来て、撤退が始まる。ただし1つ目から30分（gap）はあける（ユーザー決定: 後半の間をあける）。
         重巡洋艦4隻・突撃揚陸艦17隻（W.A.S. 144）。重巡洋艦の残り9隻は前半の隙間（34・70・104分）に回した（events）。場所は1つ目と同じ（仮）。
         2026-10-17（ユーザー決定）: 104分の第17 重巡洋（3隻）をここへ戻した（own。隊は6隊に）。揚陸艦の出る場所は前と同じになるよう at を並べた
         2026-10-17（ユーザー決定）: 隊はまとまった5隊（units）。重巡洋艦4隻は1隊でユーコンを狙う（own、prey:'carrier'）。揚陸艦17隻は4隊。
         atRetreat（2026-10-17、ユーザー決定: 敵がまだ弱い。強め方は Claude）: 2つ目が来る前に本軍の5割で撤退になっても、撤退の始まりに2つ目が来て追ってくる
         （前はいちばん大きいこの波が来ないまま終わり、撤退がすぐ済んだ）。
         2026-10-17（ユーザー決定）: 本軍の5割が沈んだときも2つ目が来る（allies。1つ目の6割と早いほう）。撤退は2つ目が来てから20分後に自動で始まる（after）。
         atRetreat は、満員か330分で先に撤退になったとき。
         2026-10-17（ユーザー決定: 本軍を研究半分の値にし、脱出のころに味方の半数近くが沈むよう敵を合わせる。合わせ方は Claude）: 20分持たせるあいだに味方を削るのは、
         主にアルバレスの隊の W.A.S. と着陸で戻った重巡洋艦だった。2つ目が来たらアルバレスの隊（第7・第8）は雲へ引き上げ（pullBack。撤退のときと同じ）、
         2つ目の W.A.S. は144→36（仮）
         2026-10-20（両陣営の表）: この節の共和国の隊は、隻数・W.A.S.・波の隻数を0.5倍にした（docs/campaign.md の第4節。上の数は経緯） */
      lastWave:{of:'w1', lost:.6, gap:30, allies:.5, after:20, atRetreat:true, pullBack:true,
        log:[['リコ軍曹', '「また全方位から、{units}隊。……主力の残りが、全部来ます」'], ['リコ軍曹', '「アルバレス隊が、雲へ戻っていきます。通信を拾いました。『あとは任せる』」'], ['リコ軍曹', '「本軍から。『あと20分、持たせろ。それで退く』」']],
        mass:{units:6,
          own:[{name:'第18 重巡洋 エスカドラ', sub:'共和国主力 重巡洋艦', type:'cl', n:2, scale:1.25, pos:[130,-20], alt:-25, ai:'hunt', prey:'carrier', keepOut:true, watch:{pos:[20,60], alt:0}, vis:6, stl:4},
            {name:'第17 重巡洋 エスカドラ', sub:'共和国主力 重巡洋艦', type:'cl', n:2, scale:1.25, pos:[60,-150], alt:-40, ai:'hunt', spare:['carrier'], keepOut:true, watch:{pos:[20,60], alt:0}, vis:6, stl:4}],
          types:[
            {n:4, nums:[20,21,22,23,24,25,26,27,28,29,30], fleet:{name:'第{n} 局地強襲 エスカドラ', sub:'共和国主力 突撃揚陸艦', type:'mas', scale:1.1,
              spare:['carrier'], keepOut:true, ai:'detail', watch:{pos:[20,60], alt:0}, vis:7, stl:6, }},
          ],
          at:[[-118,-25,-45],[140,60,10],[-30,-200,35],[130,-20,-25],[-110,-120,70],[20,-190,50],[-150,-60,-30]]}},
      /* 切り上げ（か満員）から何分後かの出来事（2026-10-12、wos-strategy の案。時刻・位置・隻数は仮）: 西の下から駆逐艦が離脱点へ回り込み、ユーコンを狙う */
      doneEvents:[
        {after:2, fleet:{name:'第18 機動駆逐 戦闘隊', sub:'自治軍 駆逐艦', type:'dd', n:3, scale:.95, pos:[-205,60], alt:-30, ai:'hunt', prey:'carrier', watch:{pos:[-127,127], alt:0}, vis:6, stl:6},
          arrow:{pos:[-110,90]}, log:['リコ軍曹', '「西の下から駆逐艦。離脱点へ回り込んできます」']},
        {after:8, log:['リコ軍曹', '「アマゾン残存隊が、前に出ます。……駐屯隊は、ユーコンから離れないでください」']},
      ],
    },
    /* 決まった艦隊で始めるとき（戦区軍がないとき・テスト）の代わり。ふだんは戦区軍で出撃する */
    quick:[
      {name:'第9 前衛巡洋 支隊', sub:'巡洋艦', type:'cl', n:6, scale:1.2, pos:[0,104], alt:0, vis:6, stl:4},
      {name:'第12 沿岸哨戒 支隊', sub:'コルベット', type:'cv', n:9, scale:.73, pos:[-16,104], alt:10, vis:8, stl:9},
      {name:'第18 護送護衛 支隊', sub:'フリゲート', type:'ff', n:8, scale:.82, pos:[16,104], alt:-10, vis:7, stl:7},
      {name:'第24 駆逐突撃 支隊', sub:'駆逐艦', type:'dd', n:6, scale:.91, pos:[0,92], alt:0, vis:6, stl:6},
      {name:'第19 護送護衛 支隊', sub:'フリゲート', type:'ff', n:6, scale:.82, pos:[0,116], alt:10, vis:7, stl:7},
    ],
    group:{name:'第2 ネオ信濃駐屯 戦区軍', sync:false},
    /* 本軍（友軍、AI が動かす。ユーザー決定 2026-10-09: 戦艦が主力）。区画の中の敵は撃たない。
       後ろに残る隊はなく、まず全隊で守備隊を叩く（ユーザー決定 2026-10-10。leash を広く）。叩き終えたら、持ち場へ戻らない（hold。ユーザー決定 2026-10-10）。対空砲台も敵に含め、すべて倒したら、ばらけて居住区の近く（区画の縁の外）で待つ（ユーザー決定 2026-10-13）。奇襲部隊が来ると、各隊は受け持ちのユーコンか居住区を守る（ai:'protect'。受け持ちは protect: 'carrier' か 'block:N'。
       ウォン中将の第1 とアマゾン残存隊がユーコン、第2 と巡洋護衛が居住区C、第3 が居住区B、第4 が居住区A。2026-10-10、偏りを直すため。仮）。
       戦艦の7割が沈む（ユーザー決定 2026-10-09。数値は早送りで合わせる）。撤退で離脱点へ下がる。
       大規模の長さにしたとき（2026-10-12、wos-strategy の案）、戦艦の4隊の耐久を5倍（110→550）、巡洋艦の2隊を3倍（22→66）にした（仮。収容のあいだ持つように）。
       アマゾン残存隊もウォン中将の隊と同じく最後に狙われる（preyLast、仮）。
       2026-10-13（ユーザー決定）: 耐久2倍の倍率がかかるので、データは戦艦550→275、巡洋艦66→33（戦闘では前と同じ値）。物語では、第5節の艦は修理中で装甲が十分でない
       2026-10-15（ユーザー決定）: 後半を一度に出したあと持たないので、6隊とも1.2倍（戦艦275→330、巡洋艦33→40。40は39.6を丸めた） */
    /* 2026-10-17（ユーザー決定: 味方の艦隊のステータスをプレイヤーと同じぐらいに）: 本軍6隊を、研究をすべて終えた自軍の同じ艦種の値にそろえた（prep.js の armyToFleet と同じ計算。
       戦艦4・巡洋艦4 → 耐久44・打撃3.8・回避.12・射程21、巡洋艦3・駆逐艦2 → 耐久30・打撃2.9・回避.19・射程19。速さは今のまま）。前は耐久330（戦艦の隊）・40（巡洋艦の隊）
       2026-10-17（ユーザー決定: 味方が強すぎるかも。こちらの無研究のときのステータスを試す → 研究半分の値に）: 無研究の自軍の値（戦艦の隊 耐久17・打撃1.4・回避.04・射程13）は、
       早送りで着陸の前に本軍が5割沈み、ユーコンも沈んだ。研究を半分すませた自軍の値（研究の効き65%、無研究30%と全研究100%の間）にした。
       戦艦の隊 → 耐久30・打撃2.6・回避.08・射程17（30.4・2.59・.078・17.3 を丸めた）、巡洋艦の隊 → 耐久22・打撃2・回避.12・射程16（21.6・2.04・.125・15.9）。速さは今のまま（ユーザー決定）
       2026-10-20（ユーザー決定: 両陣営の表）: 本軍も地球の表のこの節の段階（0.25）の値になった（データに耐久などを書かない）。上の値は経緯 */
    allies:[
      {name:'第1 主力戦艦 打撃群', sub:'本軍 戦艦・巡洋艦', comp:{bb:4, cl:4}, n:8, scale:1.45, pos:[-32,90], alt:0, vis:6, stl:3, leash:300, hold:true, protect:'carrier', preyLast:true},
      {name:'第13 ドナウ主力 支隊', sub:'本軍 戦艦・巡洋艦（ドナウ残存隊）', comp:{bb:3, cl:3}, n:6, scale:1.45, pos:[38,90], alt:0, vis:6, stl:3, leash:300, hold:true, protect:'block:1'},
      {name:'第10 アマゾン残存 支隊', sub:'友軍 巡洋艦・駆逐艦', comp:{cl:3, dd:2}, n:5, scale:1.1, pos:[-60,92], alt:0, vis:6, stl:5, leash:300, hold:true, protect:'carrier', preyLast:true},
      /* 本軍の隊の数は2倍（ユーザー決定 2026-10-10）。足した3隊の位置は仮 */
      {name:'第2 主力戦艦 打撃群', sub:'本軍 戦艦・巡洋艦', comp:{bb:4, cl:4}, n:8, scale:1.45, pos:[4,72], alt:-8, vis:6, stl:3, leash:300, hold:true, protect:'block:2'},
      {name:'第20 ドナウ前衛 支隊', sub:'本軍 戦艦・巡洋艦（ドナウ残存隊）', comp:{bb:3, cl:3}, n:6, scale:1.45, pos:[64,94], alt:8, vis:6, stl:3, leash:300, hold:true, protect:'block:0'},
      {name:'第6 巡洋護衛 支隊', sub:'本軍 巡洋艦・駆逐艦', comp:{cl:3, dd:2}, n:5, scale:1.1, pos:[70,100], alt:0, vis:6, stl:5, leash:35, hold:true, protect:'block:2'},
    ],
    /* 守備隊（盾）: 損害が半分を超えると持ち場の居住区のそばへ下がる。着陸すると、こちらの艦を狙いに出る（ai:'hunt'。ユーザー決定 2026-10-10: 居住区は撃たない）。
       対空砲台: デナリの表面に置く動かない敵（ユーザー決定 2026-10-09）。艦載機をよく落とす。撃っても住民に被害は出ない（岩の上。ユーザー決定 2026-10-10）。
       本軍は対空砲台も敵として守備隊と同じように狙い、目標を分ける（ユーザー決定 2026-10-10、2026-10-13） */
    enemies:[
      {name:'第11 巡洋阻止 戦闘隊', sub:'デナリ守備隊 重巡洋艦・駆逐艦', comp:{cl:2, dd:2}, n:4, scale:1.1, pos:[-24,-62], alt:4, ai:'shield', block:0, below:.5, leash:50, vis:6, stl:5},
      {name:'第12 巡洋阻止 戦闘隊', sub:'デナリ守備隊 重巡洋艦・駆逐艦', comp:{cl:2, dd:2}, n:4, scale:1.1, pos:[-88,12], alt:-2, ai:'shield', block:1, below:.5, leash:50, vis:6, stl:5},
      {name:'第14 巡洋阻止 戦闘隊', sub:'デナリ守備隊 重巡洋艦・駆逐艦', comp:{cl:2, dd:2}, n:4, scale:1.1, pos:[46,72], alt:2, ai:'shield', block:2, below:.5, leash:50, vis:6, stl:5},
      ...[[0,[-22,-25],4],[0,[2,-33],4],[1,[-32,-8],-2],[1,[-28,18],-2],[2,[5,33],2],[2,[26,20],2]].map(([b,pos,alt],i)=>(
        {name:`第${i+1} デナリ対空砲台`, sub:'対空砲台', ...WOS_DATA.denaliGun, pos, alt})),   // 強さは WOS_DATA.denaliGun（第6節は改造）
    ],
    /* 時刻の出来事（08:00 から何分後か）。着陸のあとの出来事は carrier.landEvents。
       大規模の長さにしたとき（2026-10-12、wos-strategy の案。時刻・位置・隻数は仮）: 守備隊は今の数のまま（ユーザー決定 2026-10-10）にし、外から戻る哨戒隊（駆逐艦）と
       予備隊（重巡洋艦・駆逐艦）を2隊ずつ3回、別の方向から足した。管制主任が港の管制を開ける117分（body.port.openAt）までは着陸できない */
    events:[
      {after:9, log:['リコ軍曹', '「本軍は友軍です。こちらからは動かせません。ユーコンは一覧のいちばん下です。宇宙港まで、連れていってください」']},
      {after:18, fleet:{name:'第15 機動駆逐 戦闘隊', sub:'デナリ哨戒隊 駆逐艦', type:'dd', n:2, scale:.95, pos:[110,40], alt:-30, ai:'hunt', prey:'carrier', watch:{pos:[14,110], alt:0}, vis:6, stl:6},
        arrow:{pos:[30,100]}, log:['リコ軍曹', '「東の下、岩くずの雲の端から駆逐艦。……ユーコンを狙っています」']},
      {after:19, fleet:{name:'第16 巡洋阻止 戦闘隊', sub:'デナリ予備隊 重巡洋艦・駆逐艦', comp:{cl:2, dd:2}, n:4, scale:1.1, pos:[0,-120], alt:50, ai:'hunt', watch:{pos:[20,60], alt:0}, vis:6, stl:5},
        arrow:{pos:[-15,-50]}},
      {after:27, log:['リコ軍曹', '「デナリの表面に、対空砲台があります。艦載機は、あれの届かないところで使ってください」']},
      /* 2026-10-17（ユーザー決定: 前半が少なく後半が詰まりすぎ）: 最後の波の2つ目から重巡洋艦9隻を、前半の隙間に3隊（3隻ずつ）で回した。時刻・位置は仮。
         2026-10-17（ユーザー決定）: 104分の第17 は最後の波の2つ目へ戻した（carrier.lastWave） */
      {after:34, fleet:{name:'第15 重巡洋 エスカドラ', sub:'共和国主力 重巡洋艦（先遣）', type:'cl', n:2, scale:1.25, pos:[140,-90], alt:30, ai:'hunt', spare:['carrier'], keepOut:true, watch:{pos:[20,60], alt:0}, vis:6, stl:4},
        arrow:{pos:[50,10]}, log:['リコ軍曹', '「北東の上から重巡洋艦。……照合します。守備隊の色ではありません。共和国の主力の艦です」']},
      {after:42, log:['リコ軍曹', '「共和国の放送です。……読み上げます。『デナリの住民は、惑星共和国の保護下にある。撃てば、その弾は住民に当たる』」']},
      /* 居住区B の陰に隠れる駆逐艦（shield。命令優先で撃つ相手） */
      {after:51, fleet:{name:'第17 機動駆逐 戦闘隊', sub:'デナリ哨戒隊 駆逐艦', type:'dd', n:2, scale:.95, pos:[-125,-15], alt:-40, ai:'shield', block:1, below:.8, leash:60, postAt:[-60,2], vis:6, stl:6},
        arrow:{pos:[-58,2]}, log:['リコ軍曹', '「西の下、居住区B の陰に駆逐艦。……区画へ入るつもりみたいです」']},
      {after:52, fleet:{name:'第13 巡洋阻止 戦闘隊', sub:'デナリ予備隊 重巡洋艦・駆逐艦', comp:{cl:2, dd:2}, n:4, scale:1.1, pos:[95,-70], alt:40, ai:'hunt', spare:['carrier'], watch:{pos:[20,60], alt:0}, vis:6, stl:5},
        arrow:{pos:[45,15]}},
      {after:66, log:['リコ軍曹', '「本軍から。『居住区のそばは、駐屯隊に任せる』。戦艦の砲では、区画の中の敵だけは撃てないそうです」']},
      {after:69, log:['リコ軍曹', '「区画の中は、命令優先で。勝手に撃たせないでください」']},
      {after:70, fleet:{name:'第16 重巡洋 エスカドラ', sub:'共和国主力 重巡洋艦（先遣）', type:'cl', n:2, scale:1.25, pos:[-150,-80], alt:40, ai:'hunt', spare:['carrier'], keepOut:true, watch:{pos:[20,60], alt:0}, vis:6, stl:4},
        arrow:{pos:[-50,0]}, log:['リコ軍曹', '「北西の上からも、主力の重巡洋艦。月面へ向かった本隊から、少しずつ戻ってきているみたいです」']},
      {after:90, fleet:{name:'第19 機動駆逐 戦闘隊', sub:'デナリ哨戒隊 駆逐艦', type:'dd', n:2, scale:.95, pos:[-60,-140], alt:-45, ai:'hunt', spare:['carrier'], watch:{pos:[20,60], alt:0}, vis:6, stl:6},
        arrow:{pos:[-30,-40]}, log:['リコ軍曹', '「北の下、デナリの裏から駆逐艦。……予備は、これで最後の隊みたいです」']},
      {after:91, fleet:{name:'第20 巡洋阻止 戦闘隊', sub:'デナリ予備隊 重巡洋艦・駆逐艦', comp:{cl:2, dd:2}, n:4, scale:1.1, pos:[-150,110], alt:-20, ai:'hunt', spare:['carrier'], watch:{pos:[20,60], alt:0}, vis:6, stl:5},
        arrow:{pos:[-60,70]}, log:['リコ軍曹', '「南西、後ろからも。哨戒に出ていた隊が戻ってきます」']},
      {after:117, log:['デナリ管制室', '「こちらデナリ管制室。宇宙港は居住区C だ。港の管制を開けた。住民は港へ集める」']},
      {after:126, log:['リコ軍曹', '「岩くずの雲の向こうに、排気の光……のようなもの。雲の中は見通せません。……確かめようがありません」']},
    ],
    shieldLog:['リコ軍曹', '「守備隊が、居住区のそばへ下がりました。……わざとみたいです」'],
    talk:{
      before:[
        ['', 'A.E. 45.04.24。月軌道。ナイルから逃れてきた艦が、地球連合の本軍に合流した。'],
        ['リコ軍曹', '本軍から入電です。駐屯隊は本日付で、臨時部隊として本軍に入ります。'],
        ['リコ軍曹', '共和国の主力は、デナリを離れて月面へ向かいました。残っているのは、守備隊だけです。主力が戻るまで……計算では、およそ8時間。'],
        ['リコ軍曹', 'デナリを取り返すには、足りません。でも、人を連れ出すには足ります。採掘公社の幹部と技術者、それに住民です。'],
        ['リコ軍曹', '戦闘母艦ユーコンが、駐屯隊に入ります。宇宙港に降りられる艦は、ユーコンだけです。'],
        ['リコ軍曹', '全艦、本軍に続きます。'],
      ],
      win:[
        ['リコ軍曹', 'ユーコン、離脱点を通過しました。……アルバレス隊だけは、最後まで追ってきませんでした。'],
        ['傍受：アルバレス隊', 'あの母艦は撃つな。今日の仕事は済んだ。'],
        ['傍受：アルバレス隊', '……住民を餌にする作戦は、これっきりにしてもらいたい。'],
        ['リコ軍曹', 'アルバレス隊は、惑星先進装備開発局の部隊だそうです。……機体も、乗っている人の腕も、ほかの W.A.S. とは別物です。'],
        ['リコ軍曹', '本軍の戦艦は、{lost}が帰りませんでした。'],
        ['リコ軍曹', 'ユーコンに乗せたのは、{boarded}人。……数え終わりました。'],
        ['リコ軍曹', '残りは、{remain}人……'],
        ['', '「老いぼれ最後の仕事だ」。管制室に残った人も、そう思ったのかもしれない。乗せられなかった人のほうが、ずっと多かった。'],
        ['リコ軍曹', '中尉。駐屯隊の艦に、W.A.S. が1機、取り付いたまま止まっています。中の人は……もう。'],
        ['リコ軍曹', '本軍から。フェブルアーリアの工廠へ回せ、とのことです。……あれの中身を、調べるそうです。'],
        ['', '翌日、地球の報道は、居住区の前で沈んでいく戦艦の映像で埋まった。人々はそれを「デナリの盾」と呼んだ。'],
      ],
      lose:[
        ['', 'ユーコンは、デナリの宙域から戻らなかった。乗っていた人々も。', 'lost:carrier'],
        ['', '居住区の灯が、一つずつ消えていった。', 'lost:civil'],
        ['', '駐屯隊は帰ってこなかった。デナリの宙域には、地球連合の艦の残骸だけが残った。', 'lost:army'],
        ['', 'ユーコンは宇宙港に降りられないまま、デナリを離れた。港に集まった住民は、それを見送るしかなかった。', 'lost:time'],
      ],
    },
    result:{
      win:'ユーコンはデナリを離れた。作戦は失敗した。',
      lose:'駐屯隊は全滅した。',
      loseCarrier:'ユーコンが沈んだ。',
      loseCivil:'民間の被害が上限を超えた。',
      winLog:['ユーコン 離脱', '要人と住民を乗せたユーコンが離脱点を抜けた。本軍と駐屯隊は月軌道へ後退する。'],
      loseLog:['駐屯隊 全滅', 'ユーコンを守る艦がいなくなった。'],
      loseCarrierLog:['ユーコン 撃沈', '住民を乗せる母艦が沈んだ。'],
      loseCivilLog:['民間の被害 上限超過', '居住区の被害が上限を超えた。作戦は中止された。'],
    },
  },
  {
    id:'februaria', place:{body:'フェブルアーリア'},
    scale:'L',   // 戦闘の規模（ユーザー決定 2026-10-12）
    wipeLose:false,   // 駐屯隊が全滅しても負けにしない。負けは守備隊が尽きたときだけ（ユーザー決定 2026-10-21）
    stage:.35,   // 技術の段階（ユーザー決定 2026-10-20）。前の作戦ごとの倍率（敵の打撃2倍など）は外した。経緯と早送りの結果は docs/campaign.md の第5節「早送り」
    reward:700,
    chapter:'第一章 第5節',
    name:'フェブルアーリア防衛戦',
    summary:'地球に残る最後の資源惑星フェブルアーリア。地球連合宇宙軍の総基地を、共和国の主力から守る。初めて戦艦を預かる。',
    threat:'敵戦力：共和国の主力（重巡洋艦・駆逐艦、約90隻）・鹵獲した戦艦（約15隻）・突撃揚陸艦（約50隻）・揚陸艇（強化歩兵）／目標：揚陸艦と揚陸艇を沈めて W.A.S. と強化歩兵を足りなくするか、18:00 まで総基地を守る（防衛）',
    brief:'共和国の本隊が北から来る。友軍の主力は総基地の前に戦線を張って受け、東西のゲートには護衛の艦隊がつく。方面の戦線が崩れると、友軍は一部が戦線を下げ、ほかはゲートの守りに回る。ゲートが残り一つになると、友軍はすべてそのまわりへ下がる。駐屯隊は持ち場を持たない即応部隊だ。戦線を援護し、押されている方面へ駆けつけろ（通信で知らせる）。突撃揚陸艦は戦線の外や隙間を抜けて、ゲートの上の輪へ向かう。揚陸艦と揚陸艇は、三方面から時刻をそろえた波で来る。それを迎え撃つのが駐屯隊の一番の仕事だ。総基地には3つのゲート（西・中央・東）があり、シールドで閉じている。破られたゲートは中を爆破して塞ぐ。最後のゲートが破られると、そばの揚陸艦が W.A.S. を中へ降ろし、基地守備隊を削る。揚陸艇は砲台のそばの岩に降りて強化歩兵を降ろす。敵の強化歩兵は味方の強化歩兵と撃ち合い、砲台を壊し、最後のゲートが開くと中へ入って守備隊を削る。岩の低い所の強化歩兵には、艦の砲が届かないことがある。命令で寄せるか、高度を下げて撃て。守備隊が尽きれば失敗。揚陸艦の護衛の重巡洋艦は地表の砲台を先に狙う。揚陸艦と揚陸艇を沈めて、W.A.S. と強化歩兵を守備隊を削りきれない数まで減らせば、共和国は退く。18:00 まで持たせても勝利。共和国の総攻撃では、地球の戦艦が前へ出て戦線を押し上げる。工廠から戦艦を1隻預かる（一覧のいちばん下）。',
    /* 作戦フィールドは基地全体を覆う1つ（ユーザー決定 2026-10-16。動かさない。fieldC / fieldR / reach、view.max は引ける距離。数値は仮） */
    phase:'前衛', view:{target:[0,110], dist:400, dir:[0,.78,.62], max:720},
    date:'A.E. 45.04.26', start:'06:00',
    /* 作戦の時計（ユーザー決定 2026-10-12: 大規模の長さに合わせ、時計だけ遅くする）。06:00〜18:00 の12時間を1倍速の17.5分に合わせる
       （戦闘の1秒で約0.69分。span は仮。wos-strategy の案を早送りで確かめた。前は clockScale .25） */
    span:720,
    deploy:[0,110], deployZone:{pos:[0,110], r:60},   // 配置は基地の真ん中の前だけ（ユーザー決定 2026-10-16）
    fieldC:[0,120], fieldR:480, reach:465, altMax:90, cap:150, goalGatesOnly:true,   // 任務欄はゲートと基地守備隊だけ（たたんでも出す。2026-10-18）   // 2026-10-18（ユーザー決定）: 範囲を半径480に、上下を±90に、出撃の上限を150に（前は360・±60・100）
    sectors:[
      {name:'火星側', sub:'共和国の主力', pos:[0,-250]},
      {name:'排気の雲', sub:'D-RAMS の排気。中は見通せない', pos:[-150,-280]},
    ],
    /* 背景（ユーザー決定 2026-10-11: 案2、物理の4倍。04.26 12時を wos-story が計算、2026-10-12）。地球は真南の地平線に半分かかる、33%照る太い三日月
       （明るい縁は西）。月は地球の真裏で見えない。太陽は西南西の低い空、火星は北北西の赤い点 */
    sky:{sun:[-117,36,44], earth:{pos:[0,-60,1048], r:70}, mars:{pos:[-527,235,-877], r:1.6}},
    /* 資源惑星フェブルアーリア（ユーザー決定 2026-10-11: 長径40 km の横長の岩、40×20×16 km。2026-10-12 に見本を見て ok、突起はもっとあってもよい）。
       戦場より大きいので、中心を南の枠の外の下に置き、表面の北の面（総基地のある側）だけを作る（face）。持ち場が西へ移るので、東西に長くした。
       総基地の3つのゲート（ユーザー決定 2026-10-16。docs/story.md の「総基地の作り」）: 中央ゲートを岩の真ん中、西と東を左右へ約160（仮）。
       blocks の gate:true は町を建てず、クレーターの底にゲートを置く（battle/base.js）。pos は向きで、底が x=-160 / 0 / 160 に来るよう -187 / 0 / 182 にした（仮） */
    body:{name:'フェブルアーリア', sub:'資源惑星　地球連合宇宙軍 総基地', r:520, sq:[1,.36,.42], c:[0,-175,250], seed:1.7, label:[0,215],
      face:[-.25,.8,-.55], faceA:1.35, seg:[400,160], pits:260, pitA:.3, crag:2.2, fine:.3, craterA:.03, groove:{w:.005, depth:1.2},
      blocks:[
        {name:'西ゲート', sub:'総基地の軍港', pos:[-187,150], alt:-30, gate:true},
        {name:'中央ゲート', sub:'総基地の軍港', pos:[0,140], alt:-30, gate:true},
        {name:'東ゲート', sub:'総基地の軍港', pos:[182,150], alt:-30, gate:true},
      ]},
    /* 敵の流れ（2026-10-16 に全線の押し合い、2026-10-18 に兵力155隻と総基地の前の戦線へ作り直した。時刻・位置・隻数は仮。表は docs/campaign.md の第5節「今の作り」、
       共和国側から見た段階別の図は docs/plans/februaria-mars-1〜5.png）。作戦フィールドは基地全体を覆う1つ（fieldC / fieldR）で動かない。
       はじめから: 北の雲の陰に予備（重巡洋艦12・揚陸艦6）。総攻撃の20分後に守りの薄いゲートへ（drops）。待つあいだも、60以内のこちらの艦を撃ちに来る。
       前衛（10〜57分、15隻、主力に数えない）: 東の端と真上、次に三方面から。戦線のすぐ北に張り付き、下がらない（ユーザー決定 2026-10-16）。
       全線（100〜114分に出る、主力78隻: 東29・真上20・西29。各列の芯は鹵獲戦艦5隻）: 友軍の弧の約28北の持ち場（postAt）に並んで撃ち合い、方面のゲート（press.goal）へ少しずつ寄る
       （砲台の届く所はゆっくり、届かなくなった所は速く、こちらが数で勝つ所では止まる。battle/sim.js の pressPost）。砲台狩り5隊（prey:'battery'）は弧の約60北で待ち、115分に一度に砲台へ（2026-10-20。前は 115〜260分に1隊ずつ）。
       一般艦艇90（重巡洋・駆逐の隊は3〜4隻）、転用した揚陸艦50（3隻ずつ、W.A.S. は1隻6機。アルバレス隊は4隻ずつ・W.A.S. 40機ずつ）、鹵獲した戦艦15（強さは地球の戦艦の隊と同じ）。
       揚陸艦: 160〜363分に40分おきに2組。1組は決まった方面のゲートへ、1組は出るときに守りの薄いゲートを選ぶ（fleet の drops）。行き先と方向は出るときの通信で言う
       2026-10-20（ユーザー決定: wos-strategy の案 E＋G＋H＋A）: 揚陸艦と揚陸艇は時刻をそろえた三つの波（07:52〜、09:12〜、10:32〜）と最後の門（12:32〜、戦線の外から）に。
       第1・第3 鹵獲戦艦は戦線の外を回って東西のゲートの脇へ。経緯は下の events の各所 */
    events:[
      {after:0, text:'前衛を迎え撃ち、三方面の様子を見よ'},
      {after:0, fleet:{name:'第1 重巡洋 エスカドラ', sub:'自治軍 重巡洋艦', type:'cl', n:4, scale:1.25, pos:[-20,-320], alt:0, ai:'guard', leash:60, watch:{pos:[0,140], alt:0}, main:true, vis:6, stl:4}},
      {after:0, fleet:{name:'第2 重巡洋 エスカドラ', sub:'自治軍 重巡洋艦', type:'cl', n:4, scale:1.25, pos:[20,-320], alt:0, ai:'guard', leash:60, watch:{pos:[0,140], alt:0}, main:true, vis:6, stl:4}},
      {after:0, fleet:{name:'第28 重巡洋 エスカドラ', sub:'自治軍 重巡洋艦', type:'cl', n:4, scale:1.25, pos:[0,-300], alt:10, ai:'guard', leash:60, watch:{pos:[0,140], alt:0}, main:true, vis:6, stl:4}},
      {after:0, fleet:{name:'第26 局地強襲 エスカドラ', sub:'自治軍 突撃揚陸艦', type:'mas', n:3, scale:1.1, pos:[-150,-300], alt:5, ai:'guard', leash:60, drop:'西ゲート', vis:7, stl:6}},
      {after:0, fleet:{name:'第14 局地強襲 エスカドラ', sub:'自治軍 突撃揚陸艦', type:'mas', n:3, scale:1.1, pos:[150,-300], alt:5, ai:'guard', leash:60, drop:'東ゲート', vis:7, stl:6}},
      {after:7, log:['リコ軍曹', '「前衛が来ます。友軍は持ち場で受けます。……中尉は、足りない所へ」']},
      {after:10, fleet:{name:'第4 重巡洋 エスカドラ', sub:'自治軍 重巡洋艦', type:'cl', n:3, scale:1.25, pos:[300,-330], alt:10, ai:'hunt', watch:{pos:[261,8], alt:0}, vis:6, stl:4}, arrow:{pos:[261,8]}, log:['リコ軍曹', '「排気の雲から前衛。東の端と、真上からです」']},
      {after:12, fleet:{name:'第2 機動駆逐 エスカドラ', sub:'自治軍 駆逐艦', type:'dd', n:3, scale:.95, pos:[0,-330], alt:55, ai:'hunt', watch:{pos:[0,-38], alt:40}, vis:6, stl:6}, arrow:{pos:[0,-38]}},
      {after:55, fleet:{name:'第7 重巡洋 エスカドラ', sub:'自治軍 重巡洋艦', type:'cl', n:3, scale:1.25, pos:[-300,-330], alt:15, ai:'hunt', watch:{pos:[-261,8], alt:0}, vis:6, stl:4}, arrow:{pos:[-261,8]}, log:['リコ軍曹', '「また前衛。今度は三方面ともです。西の端、東の端、真上」']},
      {after:55, fleet:{name:'第6 重巡洋 エスカドラ', sub:'自治軍 重巡洋艦', type:'cl', n:3, scale:1.25, pos:[0,-330], alt:55, ai:'hunt', watch:{pos:[0,-38], alt:40}, vis:6, stl:4}, arrow:{pos:[0,-38]}},
      {after:57, fleet:{name:'第5 機動駆逐 エスカドラ', sub:'自治軍 駆逐艦', type:'dd', n:3, scale:.95, pos:[310,-330], alt:-30, ai:'hunt', watch:{pos:[270,14], alt:-25}, vis:6, stl:6}, arrow:{pos:[270,14]}},
      {after:85, log:['リコ軍曹', '「雲の奥で、全部が動きました。東の端、西の端、真上……三方面とも、本隊です」']},
      {after:95, log:['リコ軍曹', '「本軍から入電です。『持ち場を守れ、砲台の傘から出るな』。……穴を埋めるのは、駐屯隊の役目です」']},
      {after:96, log:['リコ軍曹', '「どのみち、出ても戻る分の重水素はありません」']},
      /* 鹵獲戦艦に気づく（2026-10-21、ユーザー決定。docs/story.md 6 の食い違いの直し） */
      {after:102, log:['リコ軍曹', '「本隊に戦艦！ ……照合します。形が、地球連合の艦です。火星の港にいた艦みたいです」']},
      {after:103, log:['本軍', '「撃て。乗っているのは、もう向こうの人間だ」']},
      {after:100, phase:'全線', text:'押されている方面へ駆けつけろ。揚陸艦を輪に入れるな。護衛より揚陸艦が先'},
      /* アルバレス隊（第7・第8 試験強襲。ユーザー決定 2026-10-23: 全線で主力と一緒に北から出し、耐久が減ると退いて次の波で全快して戻る。三度目で終わり。下の rotate）。
         前は総攻撃の after:0 に戦線の約60北（[±40,-90]）に出た。出る位置は主力の真上の隊にそろえた（仮）。役目は前と同じ前線の艦狩り。
         艦の耐久はその段階の火星の値の1.5倍（ユーザー決定 2026-10-23。data/ships.js の sides.mars.ace.hp。ほかは1.25倍のまま） */
      {after:100, fleet:{name:'第8 試験強襲 エスカドラ', sub:'惑星先進装備開発局 アルバレス隊 突撃揚陸艦', type:'mas', n:4, scale:1.1, hangar:{was:80}, prey:'front', pos:[-40,-335], alt:55, ace:true, ai:'hunt', watch:{pos:[0,-38], alt:40}, rotate:'alvarez', vis:7, stl:6}, arrow:{pos:[0,-30]}},
      {after:100, fleet:{name:'第7 試験強襲 エスカドラ', sub:'惑星先進装備開発局 アルバレス隊 突撃揚陸艦', type:'mas', n:4, scale:1.1, hangar:{was:80}, prey:'front', pos:[40,-335], alt:55, ace:true, ai:'hunt', watch:{pos:[0,-38], alt:40}, rotate:'alvarez', vis:7, stl:6}, arrow:{pos:[0,-30]}},
      {after:100, fleet:{name:'第15 重巡洋 エスカドラ', sub:'自治軍 重巡洋艦', type:'cl', n:3, scale:1.25, pos:[115,-330], alt:20, ai:'guard', leash:45, postAt:[100,-51], postAlt:5, press:{goal:[131,145,-25]}, main:true, vis:6, stl:4}, arrow:{pos:[100,-51]}, log:['リコ軍曹', '「本隊、東の端から」']},
      {after:100, fleet:{name:'第22 重巡洋 エスカドラ', sub:'自治軍 重巡洋艦', type:'cl', n:3, scale:1.25, pos:[150,-330], alt:0, ai:'guard', leash:45, postAt:[130,-47], postAlt:-15, press:{goal:[140,150,-25]}, main:true, vis:6, stl:4}, arrow:{pos:[130,-47]}},
      /* 2026-10-20（ユーザー決定: wos-strategy の案 G）: 第1・第3 鹵獲戦艦は戦線の外（東西の端の外、岩すれすれの低い所）を回り、東西のゲートの脇に持ち場を取る（友軍の弧の leash の外）。
         前は北（[±184〜253,-330]、高さ−5）から来て弧の約28北（[160,-44] / [-220,-29]、高さ−10）に並び、ゲートの前（[149,148] / [-168,148]）へ寄った */
      {after:100, fleet:{name:'第1 鹵獲戦艦 エスカドラ', side:'earth', sub:'自治軍 戦艦（鹵獲した主力艦）', type:'bb', n:5, scale:1.45, pos:[500,120], alt:-30, ai:'guard', leash:45, postAt:[255,170], postAlt:-15, press:{goal:[200,158,-20], slow:20, fast:80}, main:true, vis:6, stl:3}, arrow:{pos:[255,170]}, log:['リコ軍曹', '「東の外、岩すれすれに戦艦。戦線の外を回って、東ゲートの脇へ向かっています」']},
      {after:100, fleet:{name:'第16 重巡洋 エスカドラ', sub:'自治軍 重巡洋艦', type:'cl', n:3, scale:1.25, pos:[285,-330], alt:10, ai:'guard', leash:60, prey:'battery', postAt:[248,-50], main:true, vis:6, stl:4}, arrow:{pos:[248,-50]}},
      {after:100, fleet:{name:'第20 重巡洋 エスカドラ', sub:'自治軍 重巡洋艦', type:'cl', n:3, scale:1.25, pos:[298,-330], alt:-20, ai:'guard', leash:60, prey:'battery', postAt:[259,-43], main:true, vis:6, stl:4}, arrow:{pos:[259,-43]}},
      {after:102, fleet:{name:'第3 機動駆逐 エスカドラ', sub:'自治軍 駆逐艦', type:'dd', n:3, scale:.95, pos:[218,-330], alt:-10, ai:'guard', leash:45, postAt:[190,-37], postAlt:-10, press:{goal:[158,140,-20]}, main:true, vis:6, stl:6}, arrow:{pos:[190,-37]}},
      {after:102, fleet:{name:'第7 機動駆逐 エスカドラ', sub:'自治軍 駆逐艦', type:'dd', n:3, scale:.95, pos:[253,-330], alt:35, ai:'guard', leash:45, postAt:[220,-29], postAlt:30, press:{goal:[167,140,-10]}, main:true, vis:6, stl:6}, arrow:{pos:[220,-29]}},
      {after:102, fleet:{name:'第24 機動駆逐 エスカドラ', sub:'自治軍 駆逐艦', type:'dd', n:3, scale:.95, pos:[288,-330], alt:10, ai:'guard', leash:45, postAt:[250,-17], postAlt:15, press:{goal:[176,135,-15]}, main:true, vis:6, stl:6}, arrow:{pos:[250,-17]}},
      {after:104, fleet:{name:'第8 機動駆逐 エスカドラ', sub:'自治軍 駆逐艦', type:'dd', n:3, scale:.95, pos:[322,-330], alt:-35, ai:'guard', leash:45, postAt:[280,2], postAlt:-35, press:{goal:[185,155,-30]}, main:true, vis:6, stl:6}, arrow:{pos:[280,2]}},
      {after:104, fleet:{name:'第19 重巡洋 エスカドラ', sub:'自治軍 重巡洋艦', type:'cl', n:3, scale:1.25, pos:[-92,-330], alt:55, ai:'guard', leash:45, postAt:[-80,-53], postAlt:45, press:{goal:[-32,145,-15]}, main:true, vis:6, stl:4}, arrow:{pos:[-80,-53]}, log:['リコ軍曹', '「真上からも。……砲台の届かない高さです」']},
      {after:104, fleet:{name:'第3 重巡洋 エスカドラ', sub:'自治軍 重巡洋艦', type:'cl', n:3, scale:1.25, pos:[25,-330], alt:55, ai:'guard', leash:60, prey:'battery', postAt:[22,-87], main:true, vis:6, stl:4}, arrow:{pos:[22,-87]}},
      {after:104, fleet:{name:'第2 鹵獲戦艦 エスカドラ', side:'earth', sub:'自治軍 戦艦（鹵獲した主力艦）', type:'bb', n:5, scale:1.45, pos:[-46,-330], alt:60, ai:'guard', leash:45, postAt:[-40,-54], postAlt:60, press:{goal:[-16,142,-10]}, main:true, vis:6, stl:3}, arrow:{pos:[-40,-54]}},
      {after:106, fleet:{name:'第27 重巡洋 エスカドラ', sub:'自治軍 重巡洋艦', type:'cl', n:3, scale:1.25, pos:[0,-330], alt:50, ai:'guard', leash:45, postAt:[0,-56], postAlt:42, press:{goal:[0,145,-15]}, main:true, vis:6, stl:4}, arrow:{pos:[0,-56]}},
      {after:106, fleet:{name:'第10 機動駆逐 エスカドラ', sub:'自治軍 駆逐艦', type:'dd', n:3, scale:.95, pos:[46,-330], alt:50, ai:'guard', leash:45, postAt:[40,-54], postAlt:42, press:{goal:[16,145,-15]}, main:true, vis:6, stl:6}, arrow:{pos:[40,-54]}},
      {after:108, fleet:{name:'第23 機動駆逐 エスカドラ', sub:'自治軍 駆逐艦', type:'dd', n:3, scale:.95, pos:[92,-330], alt:55, ai:'guard', leash:45, postAt:[80,-53], postAlt:50, press:{goal:[32,140,-5]}, main:true, vis:6, stl:6}, arrow:{pos:[80,-53]}},
      {after:110, fleet:{name:'第18 重巡洋 エスカドラ', sub:'自治軍 重巡洋艦', type:'cl', n:3, scale:1.25, pos:[-322,-330], alt:20, ai:'guard', leash:45, postAt:[-280,2], postAlt:5, press:{goal:[-186,145,-25]}, main:true, vis:6, stl:4}, arrow:{pos:[-280,2]}, log:['リコ軍曹', '「西の端からも本隊。アマゾン残存隊の正面です」']},
      {after:110, fleet:{name:'第25 重巡洋 エスカドラ', sub:'自治軍 重巡洋艦', type:'cl', n:3, scale:1.25, pos:[-288,-330], alt:0, ai:'guard', leash:45, postAt:[-250,-17], postAlt:-15, press:{goal:[-177,150,-25]}, main:true, vis:6, stl:4}, arrow:{pos:[-250,-17]}},
      {after:110, fleet:{name:'第3 鹵獲戦艦 エスカドラ', side:'earth', sub:'自治軍 戦艦（鹵獲した主力艦）', type:'bb', n:5, scale:1.45, pos:[-500,120], alt:-30, ai:'guard', leash:45, postAt:[-255,170], postAlt:-15, press:{goal:[-200,158,-20], slow:20, fast:80}, main:true, vis:6, stl:3}, arrow:{pos:[-255,170]}, log:['リコ軍曹', '「西の外にも。鹵獲戦艦が、岩の上を這って西ゲートへ」']},
      {after:110, fleet:{name:'第17 重巡洋 エスカドラ', sub:'自治軍 重巡洋艦', type:'cl', n:3, scale:1.25, pos:[-285,-330], alt:10, ai:'guard', leash:60, prey:'battery', postAt:[-248,-50], main:true, vis:6, stl:4}, arrow:{pos:[-248,-50]}},
      {after:110, fleet:{name:'第5 重巡洋 エスカドラ', sub:'自治軍 重巡洋艦', type:'cl', n:3, scale:1.25, pos:[-298,-330], alt:-20, ai:'guard', leash:60, prey:'battery', postAt:[-259,-43], main:true, vis:6, stl:4}, arrow:{pos:[-259,-43]}},
      {after:112, fleet:{name:'第21 機動駆逐 エスカドラ', sub:'自治軍 駆逐艦', type:'dd', n:3, scale:.95, pos:[-218,-330], alt:-10, ai:'guard', leash:45, postAt:[-190,-37], postAlt:-10, press:{goal:[-159,140,-20]}, main:true, vis:6, stl:6}, arrow:{pos:[-190,-37]}},
      {after:112, fleet:{name:'第4 機動駆逐 エスカドラ', sub:'自治軍 駆逐艦', type:'dd', n:3, scale:.95, pos:[-184,-330], alt:35, ai:'guard', leash:45, postAt:[-160,-44], postAlt:30, press:{goal:[-150,140,-10]}, main:true, vis:6, stl:6}, arrow:{pos:[-160,-44]}},
      {after:112, fleet:{name:'第6 機動駆逐 エスカドラ', sub:'自治軍 駆逐艦', type:'dd', n:3, scale:.95, pos:[-150,-330], alt:10, ai:'guard', leash:45, postAt:[-130,-47], postAlt:15, press:{goal:[-141,135,-15]}, main:true, vis:6, stl:6}, arrow:{pos:[-130,-47]}},
      {after:114, fleet:{name:'第9 機動駆逐 エスカドラ', sub:'自治軍 駆逐艦', type:'dd', n:3, scale:.95, pos:[-115,-330], alt:-35, ai:'guard', leash:45, postAt:[-100,-51], postAlt:-35, press:{goal:[-132,155,-30]}, main:true, vis:6, stl:6}, arrow:{pos:[-100,-51]}},
      /* 揚陸艇（2026-10-18、ユーザー決定: 新しい艦種。共和国の強化歩兵を砲台のそばに降ろす。155隻の外。1隻12人。時刻・位置・数は仮。
         2026-10-18（ユーザー決定: 砲台の射角を20度に広げて易しくなった分、揚陸艇を増やす。ただし速さと耐久は低めに）: 1隊3隻→5隻、耐久8→6、速さ11→8（仮。一時は1隻16人で試した）
         2026-10-19（ユーザー決定）: 耐久を0.8倍（6→4.8）、1隻の強化歩兵を1.2倍（12→14.4。降ろすときに四捨五入するので、5隻そろえば72点。2026-10-20 に点を4分の1にして 3.6、5隻で18点）、隊の数を2倍（13→26。足した隊は下と総攻撃のあと）
         2026-10-19（ユーザー決定）: 揚陸艦と揚陸艇の耐久の倍率0.7（前の WOS_DATA.classHp）を地の値に入れた: 揚陸艇 4.8→3.36、この節の突撃揚陸艦 18→12.6、アルバレス隊 54→37.8。
         ほかの作戦の突撃揚陸艦と、突撃揚陸艦を含む隊も同じく（いくつもの艦種の隊は隻数で平均した割合） */
      /* 2026-10-19（ユーザー決定: 揚陸艇の耐久を0.8倍にする代わりに、収容を1.2倍、隊の数を2倍に）: 足した13隊。今の波の合間に1隊ずつ（ユーザー決定。時刻・位置は仮）。残りの4隊は総攻撃のあと（surge） */
      /* 2026-10-20（ユーザー決定: wos-strategy の案 E＋G＋H＋A。時刻・位置は仮）: 砲台狩り5隊を一度に（前は 115〜260分に1隊ずつ）。揚陸は時刻をそろえた三つの波と最後の門
         （前は揚陸艦が 160〜363分に40分おきに2組、揚陸艇が 140〜440分に1〜2隊ずつ）。波1 07:52〜07:58 揚陸艇6隊、波2 09:12〜09:18 両翼から揚陸艦4・揚陸艇4、
         波3 10:32〜10:38 三方面から揚陸艦4・揚陸艇4、最後の門 12:32〜12:38 揚陸艦4・揚陸艇6（東西の端の低い所と岩の裏から、戦線の外を回る）。
         第25 降下揚陸は前は西の端の低い所から西ゲートへ。上の2つのコメントの時刻（波の合間に1隊ずつ）は前の作りのとき */
      {after:112, fleet:{name:'第12 降下揚陸 エスカドラ', sub:'自治軍 揚陸艇', type:'lc', n:8, hp:3.36, dmg:.3, eva:.2, range:8, speed:8, scale:.6, troops:3.6, pos:[-520,90], alt:0, ai:'drop', drop:'西ゲート', vis:7, stl:7}, arrow:{pos:[-200,150]}, log:['リコ軍曹', '「三方面から揚陸艇。どうやら、砲台のそばに歩兵を降ろすつもりみたいです」']},
      {after:112, fleet:{name:'第13 降下揚陸 エスカドラ', sub:'自治軍 揚陸艇', type:'lc', n:8, hp:3.36, dmg:.3, eva:.2, range:8, speed:8, scale:.6, troops:3.6, pos:[520,90], alt:0, ai:'drop', drop:'東ゲート', vis:7, stl:7}, arrow:{pos:[200,150]}},
      {after:114, fleet:{name:'第14 降下揚陸 エスカドラ', sub:'自治軍 揚陸艇', type:'lc', n:8, hp:3.36, dmg:.3, eva:.2, range:8, speed:8, scale:.6, troops:3.6, pos:[0,-240], alt:60, ai:'drop', drop:'中央ゲート', vis:7, stl:7}, arrow:{pos:[0,120]}},
      {after:115, ai:{fleets:['第16 重巡洋 エスカドラ'], ai:'hunt', log:['リコ軍曹', '「砲台狙いの重巡洋艦、三方面とも一度に。揚陸艇も砲台へ向かっています」']}},
      {after:115, ai:{fleets:['第17 重巡洋 エスカドラ'], ai:'hunt'}},
      {after:115, ai:{fleets:['第3 重巡洋 エスカドラ'], ai:'hunt'}},
      {after:115, ai:{fleets:['第20 重巡洋 エスカドラ'], ai:'hunt'}},
      {after:115, ai:{fleets:['第5 重巡洋 エスカドラ'], ai:'hunt'}},
      {after:116, fleet:{name:'第25 降下揚陸 エスカドラ', sub:'自治軍 揚陸艇', type:'lc', n:8, hp:3.36, dmg:.3, eva:.2, range:8, speed:8, scale:.6, troops:3.6, pos:[-60,-240], alt:60, ai:'drop', drop:'中央ゲート', vis:7, stl:7}, arrow:{pos:[-30,120]}},
      {after:116, fleet:{name:'第26 降下揚陸 エスカドラ', sub:'自治軍 揚陸艇', type:'lc', n:8, hp:3.36, dmg:.3, eva:.2, range:8, speed:8, scale:.6, troops:3.6, pos:[520,90], alt:0, ai:'drop', drop:'東ゲート', vis:7, stl:7}, arrow:{pos:[200,150]}},
      {after:118, fleet:{name:'第27 降下揚陸 エスカドラ', sub:'自治軍 揚陸艇', type:'lc', n:8, hp:3.36, dmg:.3, eva:.2, range:8, speed:8, scale:.6, troops:3.6, pos:[0,-240], alt:60, ai:'drop', drop:'中央ゲート', vis:7, stl:7}, arrow:{pos:[0,120]}},
      /* 波2（両翼） */
      {after:192, fleet:{name:'第15 降下揚陸 エスカドラ', sub:'自治軍 揚陸艇', type:'lc', n:8, hp:3.36, dmg:.3, eva:.2, range:8, speed:8, scale:.6, troops:3.6, pos:[-520,130], alt:-30, ai:'drop', drop:'西ゲート', vis:7, stl:7}, arrow:{pos:[-200,150]}, log:['リコ軍曹', '「両翼から揚陸艇。西の端と東の端の、低い所からです」']},
      {after:192, fleet:{name:'第16 降下揚陸 エスカドラ', sub:'自治軍 揚陸艇', type:'lc', n:8, hp:3.36, dmg:.3, eva:.2, range:8, speed:8, scale:.6, troops:3.6, pos:[520,130], alt:-30, ai:'drop', drop:'東ゲート', vis:7, stl:7}, arrow:{pos:[200,150]}},
      {after:194, fleet:{name:'第28 降下揚陸 エスカドラ', sub:'自治軍 揚陸艇', type:'lc', n:8, hp:3.36, dmg:.3, eva:.2, range:8, speed:8, scale:.6, troops:3.6, pos:[-520,90], alt:0, ai:'drop', drops:['西ゲート', '中央ゲート'], vis:7, stl:7}, arrow:{pos:[-200,150]}, log:['リコ軍曹', '「揚陸艇、西の端から{drop}へ」']},
      {after:194, fleet:{name:'第29 降下揚陸 エスカドラ', sub:'自治軍 揚陸艇', type:'lc', n:8, hp:3.36, dmg:.3, eva:.2, range:8, speed:8, scale:.6, troops:3.6, pos:[520,130], alt:-30, ai:'drop', drops:['東ゲート', '中央ゲート'], vis:7, stl:7}, arrow:{pos:[200,150]}, log:['リコ軍曹', '「揚陸艇、東の端の低い所から{drop}へ」']},
      {after:196, fleet:{name:'第11 局地強襲 エスカドラ', sub:'自治軍 突撃揚陸艦', type:'mas', n:3, scale:1.1, pos:[520,60], alt:0, ai:'land', drop:'東ゲート', vis:7, stl:6}, arrow:{pos:[156,100]}},
      {after:196, fleet:{name:'第9 局地強襲 エスカドラ', sub:'自治軍 突撃揚陸艦', type:'mas', n:3, scale:1.1, pos:[-520,60], alt:0, ai:'land', drop:'西ゲート', vis:7, stl:6}, arrow:{pos:[-156,100]}, log:['リコ軍曹', '「両翼から揚陸艦。西の端から西ゲート、東の端から東ゲートへ」']},
      {after:198, fleet:{name:'第18 局地強襲 エスカドラ', sub:'自治軍 突撃揚陸艦', type:'mas', n:3, scale:1.1, pos:[520,130], alt:-30, ai:'land', drop:'東ゲート', vis:7, stl:6}, arrow:{pos:[156,100]}},
      {after:198, fleet:{name:'第12 局地強襲 エスカドラ', sub:'自治軍 突撃揚陸艦', type:'mas', n:3, scale:1.1, pos:[-520,60], alt:0, ai:'land', drop:'西ゲート', vis:7, stl:6}, arrow:{pos:[-156,100]}},
      /* 波3（三方面） */
      {after:272, fleet:{name:'第17 降下揚陸 エスカドラ', sub:'自治軍 揚陸艇', type:'lc', n:8, hp:3.36, dmg:.3, eva:.2, range:8, speed:8, scale:.6, troops:3.6, pos:[0,-240], alt:60, ai:'drop', drop:'中央ゲート', vis:7, stl:7}, arrow:{pos:[0,120]}},
      {after:272, fleet:{name:'第18 降下揚陸 エスカドラ', sub:'自治軍 揚陸艇', type:'lc', n:8, hp:3.36, dmg:.3, eva:.2, range:8, speed:8, scale:.6, troops:3.6, pos:[-520,90], alt:0, ai:'drop', drops:['西ゲート', '中央ゲート'], vis:7, stl:7}, arrow:{pos:[-200,150]}, log:['リコ軍曹', '「揚陸艇、西の端から{drop}へ」']},
      {after:274, fleet:{name:'第19 降下揚陸 エスカドラ', sub:'自治軍 揚陸艇', type:'lc', n:8, hp:3.36, dmg:.3, eva:.2, range:8, speed:8, scale:.6, troops:3.6, pos:[520,90], alt:0, ai:'drop', drops:['東ゲート', '中央ゲート'], vis:7, stl:7}, arrow:{pos:[200,150]}},
      {after:274, fleet:{name:'第20 降下揚陸 エスカドラ', sub:'自治軍 揚陸艇', type:'lc', n:8, hp:3.36, dmg:.3, eva:.2, range:8, speed:8, scale:.6, troops:3.6, pos:[0,-240], alt:60, ai:'drop', drops:['西ゲート', '中央ゲート', '東ゲート'], vis:7, stl:7}, arrow:{pos:[0,120]}, log:['リコ軍曹', '「揚陸艇、真上から{drop}へ」']},
      {after:276, fleet:{name:'第15 局地強襲 エスカドラ', sub:'自治軍 突撃揚陸艦', type:'mas', n:3, scale:1.1, pos:[0,-230], alt:55, ai:'land', drop:'中央ゲート', vis:7, stl:6}, arrow:{pos:[0,100]}},
      {after:276, fleet:{name:'第16 局地強襲 エスカドラ', sub:'自治軍 突撃揚陸艦', type:'mas', n:3, scale:1.1, pos:[0,-230], alt:55, ai:'land', drop:'中央ゲート', vis:7, stl:6}, arrow:{pos:[0,100]}},
      {after:278, fleet:{name:'第10 局地強襲 エスカドラ', sub:'自治軍 突撃揚陸艦', type:'mas', n:3, scale:1.1, pos:[520,60], alt:0, ai:'land', drop:'東ゲート', vis:7, stl:6}, arrow:{pos:[156,100]}, log:['リコ軍曹', '「揚陸艦、三方面から。東の端と真上、それに西の端の低い所から」']},
      {after:278, fleet:{name:'第19 局地強襲 エスカドラ', sub:'自治軍 突撃揚陸艦', type:'mas', n:3, scale:1.1, pos:[-520,130], alt:-30, ai:'land', drop:'西ゲート', vis:7, stl:6}, arrow:{pos:[-156,100]}},
      /* 最後の門（戦線の外から） */
      {after:392, fleet:{name:'第21 降下揚陸 エスカドラ', sub:'自治軍 揚陸艇', type:'lc', n:8, hp:3.36, dmg:.3, eva:.2, range:8, speed:8, scale:.6, troops:3.6, pos:[-500,135], alt:-25, ai:'drop', drops:['西ゲート', '中央ゲート', '東ゲート'], vis:7, stl:7}, arrow:{pos:[-200,135]}, log:['リコ軍曹', '「東西の端の低い所から揚陸艇。……岩の裏からもです」']},
      {after:392, fleet:{name:'第22 降下揚陸 エスカドラ', sub:'自治軍 揚陸艇', type:'lc', n:8, hp:3.36, dmg:.3, eva:.2, range:8, speed:8, scale:.6, troops:3.6, pos:[500,135], alt:-25, ai:'drop', drops:['西ゲート', '中央ゲート', '東ゲート'], vis:7, stl:7}, arrow:{pos:[200,135]}},
      {after:394, fleet:{name:'第30 降下揚陸 エスカドラ', sub:'自治軍 揚陸艇', type:'lc', n:8, hp:3.36, dmg:.3, eva:.2, range:8, speed:8, scale:.6, troops:3.6, pos:[-480,190], alt:-30, ai:'drop', drops:['西ゲート', '中央ゲート', '東ゲート'], vis:7, stl:7}, arrow:{pos:[-200,190]}},
      {after:394, fleet:{name:'第31 降下揚陸 エスカドラ', sub:'自治軍 揚陸艇', type:'lc', n:8, hp:3.36, dmg:.3, eva:.2, range:8, speed:8, scale:.6, troops:3.6, pos:[480,190], alt:-30, ai:'drop', drops:['西ゲート', '中央ゲート', '東ゲート'], vis:7, stl:7}, arrow:{pos:[200,190]}},
      {after:396, fleet:{name:'第17 局地強襲 エスカドラ', sub:'自治軍 突撃揚陸艦', type:'mas', n:3, scale:1.1, pos:[500,150], alt:-25, ai:'land', drops:['西ゲート', '中央ゲート', '東ゲート'], vis:7, stl:6}, arrow:{pos:[200,150]}},
      {after:396, fleet:{name:'第13 局地強襲 エスカドラ', sub:'自治軍 突撃揚陸艦', type:'mas', n:3, scale:1.1, pos:[-500,150], alt:-25, ai:'land', drop:'中央ゲート', vis:7, stl:6}, arrow:{pos:[-200,150]}, log:['リコ軍曹', '「揚陸艦も、東西の端の低い所から。戦線の外を回って、ゲートへ」']},
      {after:396, fleet:{name:'第32 降下揚陸 エスカドラ', sub:'自治軍 揚陸艇', type:'lc', n:8, hp:3.36, dmg:.3, eva:.2, range:8, speed:8, scale:.6, troops:3.6, pos:[-300,520], alt:30, ai:'drop', drops:['西ゲート', '中央ゲート', '東ゲート'], vis:7, stl:7}, arrow:{pos:[-200,330]}},
      {after:396, fleet:{name:'第33 降下揚陸 エスカドラ', sub:'自治軍 揚陸艇', type:'lc', n:8, hp:3.36, dmg:.3, eva:.2, range:8, speed:8, scale:.6, troops:3.6, pos:[300,520], alt:30, ai:'drop', drops:['西ゲート', '中央ゲート', '東ゲート'], vis:7, stl:7}, arrow:{pos:[200,330]}},
      {after:398, fleet:{name:'第20 局地強襲 エスカドラ', sub:'自治軍 突撃揚陸艦', type:'mas', n:3, scale:1.1, pos:[-500,175], alt:-30, ai:'land', drops:['西ゲート', '中央ゲート', '東ゲート'], vis:7, stl:6}, arrow:{pos:[-200,175]}},
      {after:398, fleet:{name:'第21 局地強襲 エスカドラ', sub:'自治軍 突撃揚陸艦', type:'mas', n:3, scale:1.1, pos:[500,175], alt:-30, ai:'land', drops:['西ゲート', '中央ゲート', '東ゲート'], vis:7, stl:6}, arrow:{pos:[200,175]}},
    ],
    /* 総基地のゲート（ユーザー決定 2026-10-16。2026-10-12 の降下点と揚陸の阻止を置き換えた。仕組みは battle/sim.js、見た目は battle/base.js。数値は仮）:
       shield は各ゲートのシールドの耐久（耐久の倍率がかかる）。敵はどの艦も削れる（先に狙うものが届く所になければ、近いゲートのシールドを撃つ）。
       最後のゲートでなければ、破られると中を爆破して塞ぐ（両軍とも残りのゲートへ）。最後のゲートは、シールドが尽きたあと、輪（ゲートの上 up、半径 r）の中の
       突撃揚陸艦が、積んでいる W.A.S. を1隻につき作戦の時計の garrison.every 分ごとに1機ずつ中へ降ろし、1機につき garrison.was ずつ基地守備隊（耐久 garrison.hp）を削る。
       削れるのは W.A.S. だけ（ユーザー決定 2026-10-17 夜。突入して中で戦うから）。積んだ W.A.S. が尽きた揚陸艦は削れない。0で負け（result.loseGarrison）。
       耐久500・1機で5はユーザー決定（2026-10-17 夜。前は耐久100、揚陸艦1隻につき1分で0.5）。every 2 は仮（前と同じ速さで削れる）。
       2026-10-17 夜（ユーザー決定）: 守備隊を倍の1000に、シールドはその増えた分（500）だけ実際の値（耐久の倍率12をかけたあと）から削った: 1ゲート 7200 → 6700（データでは 6700/12 ≈ 558。前は600）。
       2026-10-18（兵力の作り直し）: 敵の打撃が2.5倍（enemyDmg）になった分、シールドの実際の値も2.5倍の16,750に（倍率18で割って 16750/18 ≈ 931。仮）。守備隊は1000のまま（W.A.S. の数がほぼ同じなので）。
       infantry は強化歩兵（ゲートのまわりの点 n。近い W.A.S. と揚陸艦だけを、1点 dmg の弱い打撃で撃つ。line と rocket は1点あたりの撃つ見た目の多さ）。radius は射程に足すゲートの大きさ */
    base:{shield:16750/36, r:14,   // shield: 2026-10-21（ユーザー決定「ゲートの強さを弱く」）に半分（16750/18 から）。仮
      up:10, radius:7,   // r: 2026-10-18 に10から（揚陸艦が輪の中で散らばるので。仮）
      /* 2026-10-18（ユーザー決定）: 守備隊を2倍の2000に。共和国の強化歩兵も中へ入って削る（1点で troop。仮）
         2026-10-20（ユーザー決定: 処理が重いので、両軍とも強化歩兵の点を4分の1にし、1点を4倍強くする）: もとの点1つは1個小隊の想定、いまの点1つは
         4個小隊＝約1個中隊。数に掛かる値はすべて4分の1、1点あたりの値は4倍にして、合計の効き目は前と同じ。troop 4→16、infantry.n 72→18、
         infantry.dmg .03→.12・line .35→1.4・rocket .04→.16（撃つ見た目の多さも合計で同じ）、troops.hp 10→40、troops.gun .06→.24、troops.enter 60→15（点/時）、
         揚陸艇1隻の troops 14.4→3.6、砲台の inf 16→4。troops.kill は点どうしの撃ち合いで、両軍とも4分の1になるので同じ値のまま釣り合う（仮） */
      garrison:{hp:2000, was:5, troop:16, every:2, log:['リコ軍曹', '「揚陸艦が{name}に取り付きました。基地守備隊が、中で交戦中です」'],
        logs:[[.5, 'リコ軍曹', '「基地守備隊、半数を失いました」'], [.25, 'リコ軍曹', '「総基地から入電です。『守備隊はもう持たない、揚陸艦をゲートから引き剥がせ』」']]},
      infantry:{n:18, dmg:.12, line:1.4, rocket:.16},   // 2026-10-20: 72・.03・.35・.04 から（点を4分の1、1点を4倍。上）
      troops:{speed:2, kill:.02, cover:1.5, gun:.24, hp:40,   // gun: 2026-10-18（ユーザー決定: 砲台を攻撃させて）に .03 から2倍（仮）。gun は砲台とゲートのシールドを削る1点の速さ（ゲートは2026-10-19 から）。hp: 艦の砲から見た1点の耐久（2026-10-19、仮）。2026-10-20: gun .06→.24・hp 10→40・enter 60→15（1点を4倍。上）
        seek:90, enter:15, unload:4,
        log:['リコ軍曹', '「揚陸艇、{gate}のそばに降りました。……識別、出ました。敵の強化歩兵です！」'], inLog:['リコ軍曹', '「敵の歩兵、{name}から入ってきます。守備隊が迎え撃ちます」']},   // 2026-10-18（ユーザー決定）: 強化歩兵を2倍に（前は36）
      halfLog:['リコ軍曹', '「{name}のシールド、残り半分です」'],
      sealLog:['リコ軍曹', '「{name}が破られました。総基地が、中の区画を爆破して塞ぎます。……各隊は、残りのゲートへ」'],
      lastLog:['リコ軍曹', '「最後のゲート、{name}のシールドが尽きました。……揚陸艦を近づけないでください。中は、基地守備隊が迎え撃ちます」'],
      moveLog:['リコ軍曹', '「持ち場を、{name}へ移します」']},
    /* 押されている方面の知らせ（ユーザー決定 2026-10-16: 通信と小さな印で知らせ、プレイヤーは自由に駆けつける。声は方面の指揮官と、まとめのリコ軍曹）。
       x は方面の東西の範囲。判定のしかたと数は battle/sim.js の stepFronts（仮）。指揮官の隊が沈んでいれば、曹長だけが言う */
    fronts:{from:100, gap:20, again:40, who:'リコ軍曹',
      say:{press:'「{front}が押されています。{cause}」', fall:'「{gate}が持ちません。{cause}」', ok:'「{front}、持ち直しました」'},
      causes:{line:'敵の列がゲートへ寄ってきます', few:'友軍が足りません', shield:'{gate}のシールドが削られています', guns:'砲台が沈黙しました'},
      list:[
        {name:'西の端', gate:'西ゲート', x:[-1e9,-90]},
        {name:'真上', gate:'中央ゲート', x:[-90,90]},
        {name:'東の端', gate:'東ゲート', x:[90,1e9]},
      ]},
    /* 友軍の後退（ユーザー決定 2026-10-20: 後半に東の友軍が棒立ちになった。持ち場が前のままで、回り込んだ敵がゲートのシールドを削っても leash の外だった）。
       戦線の隊（はじめの持ち場が z<100。ウォン中将の予備とユーコンは入らない）は、持ち場のある方面（fronts の x）に属する。方面の段階が2（「持ちません」）になるか、
       その方面の戦線の艦が collapse（5割）を切ると、その方面の戦線は崩れる（一度だけ）。残った隊のうち toGate（半分、切り上げ）がゲートの守りへ（護衛のフリゲートから、次に損害の大きい隊から。
       ゲートの北の弧に、戦艦は外の輪、巡洋艦は中の輪、護衛と母艦は内の輪 rings、間隔 gap、左右 arc 度、ゲートより lift 上）、ほかは持ち場をゲートへ back（半分）寄せて第二線を張る。
       総攻撃で戦線の前へ出た戦艦（stack）はそのまま。方面のゲートが塞がれると、その方面の隊は残りのゲートへ移り、同じように分かれる。
       ゲートが残り一つになると、友軍すべて（戦艦・予備・ユーコンも）がそのゲートのまわりの弧に下がる。どの場合も1か所に2隊まで（battle/sim.js の stepAllyFall・lastStand）。数値と台詞は仮 */
    allyFall:{collapse:.5, back:.5, toGate:.5, rings:[35,55,75], gap:22, arc:80, lift:8,
      log:['リコ軍曹', '「{front}の友軍、戦線を下げます。一部は{gate}の守りへ」'],
      lastLog:['リコ軍曹', '「本軍から。『全艦、{gate}へ下がれ』。ゲートのまわりで受けるそうです」']},
    /* 勝利条件（ユーザー決定 2026-10-12。数値は仮）: 共和国の主力（main の隊）を沈めるか、18:00（12時間）まで持たせる。4つの段階に分けたので、
       半分では総攻撃の前に終わってしまう（全研究の早送りで 12:30）。7割にした（仮）。大規模の長さにしたとき8割にした（2026-10-12、wos-strategy の案。仮）。
       兵力の見直し（2026-10-14、ユーザー決定: 本隊だけを主力に）: main は2つ目の段階（前の港の正面）からあとの重巡洋艦と駆逐艦（110隻）だけ。前衛と突撃揚陸艦は数えない。
       2026-10-14（ユーザー決定）: 本隊の5割で共和国はいったん退く（その分、本隊の耐久を2倍にした）。退くところを retreat.sec 秒（約20秒、仮）見せてから勝利の結果へ。
       雲へ下がった隊（fallBack）の残りの艦は撃沈に数えない（分母は本隊の110隻のまま） */
    /* 2026-10-18（ユーザー決定）: 主力の6割（前は5割）か、敵の W.A.S.（揚陸艦に乗っている分とこれから来る分）が基地守備隊を削りきるのに足りなくなるか（wasShort）、18:00 まで持てば勝ち */
    /* 2026-10-18（ユーザー決定）: 主力の6割で退くのをやめ、W.A.S. と強化歩兵で守備隊を削りきれなくなったときか、18:00 まで持ったときだけ勝ち */
    win:{type:'repel', until:720, wasShort:true, text:'揚陸艦と揚陸艇を沈めて W.A.S. と強化歩兵を守備隊を削りきれない数まで減らすか、18:00 まで総基地を守れ',
      retreat:{sec:20, text:'共和国の本隊が北へ退いていく', log:['リコ軍曹', '「本軍から。『追うな、岩から離れるな』」']},
      /* 総攻撃（ユーザー決定 2026-10-16: 本隊の3割を沈めたときか 13:30 の早いほう）: 列と砲台狩りが全部前へ（hunt）。アルバレス隊（第7・第8、W.A.S. 40機ずつ）は真上から中央ゲートへ
         （ユーザー決定 2026-10-16。W.A.S. の打撃・耐久・回避・速さは、ほかの共和国の W.A.S. の1.5倍。射程と行動範囲はそのまま）。ウォン中将の戦艦が中央の前へ出る（2026-10-20 から、戦線の戦艦の隊とともに戦線の前へ。下の post）。
         修理の済んだフリゲート8隻を預かる。20分後に予備が守りの薄いゲートへ（drops）。数値は仮
         2026-10-17（ユーザー決定: アルバレス隊の強さを敵の基本の2倍に。射程はそのまま）: 艦はほかの突撃揚陸艦の耐久・打撃の2倍、W.A.S. はほかの共和国の W.A.S.
         （打撃1.3・耐久1.2）の打撃・耐久・速さの2倍。回避は2倍にすると W.A.S. の回避が.9になり打撃がほぼ通らない（それだけで硬さが5倍を超える）ので、基本のままにした
         （耐久2倍で硬さがちょうど2倍。艦の回避もそのまま）。艦の速さは揚陸の隊とそろえて今のまま
         2026-10-18（ユーザー決定: 赤い部隊をほかの3倍に。速さ・射程は1.2倍、回避は1.5倍で試す）: 艦は耐久54・打撃3.3（ほかの揚陸艦の3倍）、回避.24、射程15.6、速さ12。
         W.A.S. は打撃3.9・耐久3.6（ほかの W.A.S. の3倍）、回避1.5倍、速さと射程1.2倍（craft の range は小型機の射程の倍率）。機数（40）は今のまま
         2026-10-20（ユーザー決定: wos-strategy の案 A）: W.A.S. を1隻あたりでなく隊で80機ずつに（前は40）。強さは今のまま（艦も W.A.S. も段階の値の1.25倍、W.A.S. の打撃だけ3倍） */
      surge:{share:.3, at:450, events:[
        /* by（2026-10-21、ユーザー決定: 動きでなく台詞を合わせる）: 主力の撃沈で早く来たとき（share）と、時刻で来たとき（time）で傍受の台詞を変える */
        {after:0, by:'share', phase:'総攻撃', text:'総攻撃。押されている方面を支え、揚陸艦を輪に入れるな', scene:[['リコ軍曹', '「敵の通信を拾いました。……共和国艦隊の司令部です。『全艦、前へ。今日でフェブルアーリアを取る』」'], ['本軍', '「戦艦、前へ。デナリと違うのは、今日は後ろに砲台があることだ」'], ['リコ軍曹', '「敵、三方面とも前へ出てきます」']]},
        {after:0, by:'time', phase:'総攻撃', text:'総攻撃。押されている方面を支え、揚陸艦を輪に入れるな', scene:[['リコ軍曹', '「敵の通信です。『全艦、前へ。今日でフェブルアーリアを取る』」'], ['本軍', '「戦艦、前へ。デナリと違うのは、今日は後ろに砲台があることだ」'], ['リコ軍曹', '「敵、三方面とも前へ出てきます」']]},
        {after:0, ai:{fleets:['第15 重巡洋 エスカドラ', '第22 重巡洋 エスカドラ', '第3 機動駆逐 エスカドラ', '第7 機動駆逐 エスカドラ', '第24 機動駆逐 エスカドラ', '第8 機動駆逐 エスカドラ', '第18 重巡洋 エスカドラ', '第25 重巡洋 エスカドラ', '第21 機動駆逐 エスカドラ', '第4 機動駆逐 エスカドラ', '第6 機動駆逐 エスカドラ', '第9 機動駆逐 エスカドラ', '第19 重巡洋 エスカドラ', '第27 重巡洋 エスカドラ', '第10 機動駆逐 エスカドラ', '第23 機動駆逐 エスカドラ', '第1 鹵獲戦艦 エスカドラ', '第2 鹵獲戦艦 エスカドラ', '第3 鹵獲戦艦 エスカドラ'], ai:'hunt'}},
        {after:0, ai:{fleets:['第16 重巡洋 エスカドラ', '第20 重巡洋 エスカドラ', '第3 重巡洋 エスカドラ', '第17 重巡洋 エスカドラ', '第5 重巡洋 エスカドラ'], ai:'hunt'}},
        /* 2026-10-18（ユーザー決定）: 第8は前線で敵狩り（prey:'front'。ゲートより北の、友軍と駐屯隊の近い艦から。艦と W.A.S. とも）、第7は中央ゲートへ。
           2026-10-21（ユーザー決定）: 第7も第8と同じ敵狩りに。名前は「第N 試験強襲 エスカドラ」（惑星先進装備開発局のアルバレス隊と、ぱっと見でわかるように。第4節も） */
        /* 2026-10-23（ユーザー決定）: アルバレス隊はここで出なくなった。全線（after:100）で出て、二度目の登場がこの時刻（下の rotate の surgeFirst） */
        /* 2026-10-20（ユーザー決定）: 地球の戦艦（ウォン中将の4隊と、戦線にいる戦艦の隊4つ）が前へ出て戦線を押し上げ、シールドへ向かう敵を受ける。1か所に重なるのは2隊まで。
           post は持ち場 [x, z, 高さ]（戦線の約30北。位置は仮）。stack:2 で、まわり15に2隊以上の持ち場があれば横へ20ずつずらし、同じ敵へ向かうのも2隊まで。
           gateFirst: ゲートへ向かう揚陸艦・揚陸艇を近いものとして先に受ける。持ち場の前のゲートが塞がれると、残りのゲートの前へ移る（battle/sim.js の frontPost）。
           前はウォン中将の4隊だけが shift:[±5,-45] で中央の後ろからゲートの前（z 約120〜130）へ出た。wos-strategy の案 W（-120、戦線のすぐ後ろまで）は試しただけで、これに置き換えた */
        {after:0, ai:{fleets:['第1 主力戦艦 打撃群'], ai:'guard', post:[-40,-57,0], stack:2, gateFirst:true}},
        {after:0, ai:{fleets:['第2 主力戦艦 打撃群'], ai:'guard', post:[40,-57,0], stack:2, gateFirst:true}},
        {after:0, ai:{fleets:['第29 主力戦艦 打撃群'], ai:'guard', post:[-115,-52,5], stack:2, gateFirst:true}},
        {after:0, ai:{fleets:['第30 主力戦艦 打撃群'], ai:'guard', post:[115,-52,5], stack:2, gateFirst:true}},
        {after:0, ai:{fleets:['第16 主力戦艦 打撃群'], ai:'guard', post:[-170,-44,-10], stack:2, gateFirst:true}},
        {after:0, ai:{fleets:['第3 主力戦艦 打撃群'], ai:'guard', post:[-218,-30,20], stack:2, gateFirst:true}},
        {after:0, ai:{fleets:['第4 主力戦艦 打撃群'], ai:'guard', post:[194,-38,15], stack:2, gateFirst:true}},
        {after:0, ai:{fleets:['第21 主力戦艦 打撃群'], ai:'guard', post:[240,-22,20], stack:2, gateFirst:true}},
        {after:1, given:[{name:'第26 護送護衛 支隊', sub:'フリゲート（工廠で修理済み）', type:'ff', n:8, scale:.82, pos:[0,185], alt:0, vis:7, stl:7}], log:['リコ軍曹', '「工廠から、修理の済んだフリゲートが8隻。駐屯隊に入ります。一覧のいちばん下です」']},
        {after:20, log:['リコ軍曹', '「敵の通信を拾いました。『予備も出せ。今日で終わらせる』」']},
        {after:20, ai:{fleets:['第26 局地強襲 エスカドラ', '第14 局地強襲 エスカドラ'], ai:'land', drops:['西ゲート', '中央ゲート', '東ゲート'], log:['リコ軍曹', '「北の雲から予備。{drop}へ向かっています」']}},
        {after:20, ai:{fleets:['第1 重巡洋 エスカドラ', '第2 重巡洋 エスカドラ', '第28 重巡洋 エスカドラ'], ai:'hunt', drops:['西ゲート', '中央ゲート', '東ゲート']}},
        {after:20, fleet:{name:'第23 降下揚陸 エスカドラ', sub:'自治軍 揚陸艇', type:'lc', n:8, hp:3.36, dmg:.3, eva:.2, range:8, speed:8, scale:.6, troops:3.6, pos:[-150,-300], alt:5, ai:'drop', drops:['西ゲート', '中央ゲート', '東ゲート'], vis:7, stl:7}},
        {after:21, fleet:{name:'第24 降下揚陸 エスカドラ', sub:'自治軍 揚陸艇', type:'lc', n:8, hp:3.36, dmg:.3, eva:.2, range:8, speed:8, scale:.6, troops:3.6, pos:[150,-300], alt:5, ai:'drop', drops:['西ゲート', '中央ゲート', '東ゲート'], vis:7, stl:7}},
        /* 2026-10-19（ユーザー決定）: 足した揚陸艇の残りの4隊（時刻・位置は仮） */
        {after:8, fleet:{name:'第34 降下揚陸 エスカドラ', sub:'自治軍 揚陸艇', type:'lc', n:8, hp:3.36, dmg:.3, eva:.2, range:8, speed:8, scale:.6, troops:3.6, pos:[0,-240], alt:60, ai:'drop', drops:['西ゲート', '中央ゲート', '東ゲート'], vis:7, stl:7}, arrow:{pos:[0,120]}, log:['リコ軍曹', '「揚陸艇、真上から{drop}へ」']},
        {after:40, fleet:{name:'第35 降下揚陸 エスカドラ', sub:'自治軍 揚陸艇', type:'lc', n:8, hp:3.36, dmg:.3, eva:.2, range:8, speed:8, scale:.6, troops:3.6, pos:[-520,90], alt:0, ai:'drop', drops:['西ゲート', '中央ゲート', '東ゲート'], vis:7, stl:7}, arrow:{pos:[-200,150]}, log:['リコ軍曹', '「揚陸艇、西の端から{drop}へ」']},
        {after:60, fleet:{name:'第36 降下揚陸 エスカドラ', sub:'自治軍 揚陸艇', type:'lc', n:8, hp:3.36, dmg:.3, eva:.2, range:8, speed:8, scale:.6, troops:3.6, pos:[520,90], alt:0, ai:'drop', drops:['西ゲート', '中央ゲート', '東ゲート'], vis:7, stl:7}, arrow:{pos:[200,150]}, log:['リコ軍曹', '「揚陸艇、東の端から{drop}へ」']},
        {after:90, fleet:{name:'第37 降下揚陸 エスカドラ', sub:'自治軍 揚陸艇', type:'lc', n:8, hp:3.36, dmg:.3, eva:.2, range:8, speed:8, scale:.6, troops:3.6, pos:[0,-320], alt:-5, ai:'drop', drops:['西ゲート', '中央ゲート', '東ゲート'], vis:7, stl:7}, log:['リコ軍曹', '「北の雲から揚陸艇。{drop}へ」']},
        {after:40, ai:{fleets:['第10 アマゾン残存 支隊'], ai:'guard', log:['リコ軍曹', '「アマゾン残存隊から。……左翼は、まだ持っているそうです」']}},
      ]},
    },
    /* アルバレス隊の出入り（ユーザー決定 2026-10-23。仕組みは battle/sim.js の rotStep・stepRotate）: 第7と第8を別々に、隊の艦の耐久の合計
       （出たときの満タンに対する割合。W.A.S. は数えない）が leave を下回ると（ユーザー決定 2026-10-23。前は15%）、（2026-10-23 のユーザー決定で、アルバレス隊だけは W.A.S. の収容を待たずに、recall:0）すぐ下がり、W.A.S. は後を追って戻る。前は収容してから（recall 分で打ち切り、仮）北の雲へ下がって
       戦場から消える（撃沈に数えない）。1回目・2回目は20%、3回目は10%で、3回目に退くともう戻らない。戻るときは全快（沈んだ艦も W.A.S. も元の数）で、
       はじめに出た所から出る。2回目の登場は総攻撃の時刻（surgeFirst。1回目でまだ退いていなければ、退いたあとの次の波）、3回目は2回目で退いたあとの次の波。
       「次の波」は退いたあとのいちばん早い揚陸の波の始まり: waves（作戦の分。上の events の波1 07:52・波2 09:12・波3 10:32・最後の門 12:32）と、
       総攻撃のあとの surgeWaves（総攻撃からの分。揚陸艇の after:8・20・40・60・90）。揚陸の時刻を変えたらここも直す。残りの波がなければ退いてから wait 分（仮）。
       退く・戻る・最後に退くときの台詞は仮（docs/chapter1.md の第5節の会話の案）。backEvents[0] は2回目の登場（2隊のうち先に出たほう）からの出来事で、
       前の総攻撃の after:6・after:8 の通信をここへ移した。W.A.S. の数（wasShort）では、戻ってくる隊は全部の W.A.S. を「これから来る分」に数え、もう戻らない隊は数えない */
    rotate:{alvarez:{leave:[.2,.2,.1], recall:0, wait:20, surgeFirst:true, waves:[112,192,272,392], surgeWaves:[8,20,40,60,90],
      leaveLog:['リコ軍曹', '「赤い W.A.S.、退いていきます。……でも、まだ終わりではないみたいです」'],
      backLog:['リコ軍曹', '「赤い隊が戻ってきました。……修理を済ませているみたいです」'],
      lastLog:['リコ軍曹', '「赤い隊、退きます。……今度は、戻らないみたいです」'],
      backEvents:[[
        {after:6, log:['リコ軍曹', '「真上から赤い W.A.S.。アルバレス隊です。一隊は中央ゲートへ、もう一隊は戦線を荒らしています。……正面から当たると、持っていかれます」']},
        {after:8, log:['傍受：アルバレス隊', '「ここは軍の基地だ。遠慮はいらない。全機、降ろせ」']},
      ]]}},
    /* 排気の雲（プラズマ雲の仕組み）: 共和国が D-RAMS の排気を前に押し立てて来る。北の遠くに3つ（位置と大きさは仮） */
    clouds:[{pos:[-150,-300], alt:5, r:42}, {pos:[0,-320], alt:-5, r:46}, {pos:[150,-300], alt:5, r:42}],
    /* 総基地の工廠から預かる戦艦（ユーザー決定 2026-10-12: この節から1隻。数値は仮） */
    given:[
      {name:'第7 砲戦突破 支隊', sub:'戦艦（総基地の工廠から）', type:'bb', n:1, scale:1.7, pos:[0,90], alt:0, vis:5, stl:2},
    ],
    quick:[
      {name:'第9 前衛巡洋 支隊', sub:'巡洋艦', type:'cl', n:6, scale:1.2, pos:[0,0], alt:0, vis:6, stl:4},
      {name:'第12 沿岸哨戒 支隊', sub:'コルベット', type:'cv', n:9, scale:.73, pos:[-16,0], alt:10, vis:8, stl:9},
      {name:'第18 護送護衛 支隊', sub:'フリゲート', type:'ff', n:8, scale:.82, pos:[16,0], alt:-10, vis:7, stl:7},
      {name:'第24 駆逐突撃 支隊', sub:'駆逐艦', type:'dd', n:6, scale:.91, pos:[0,-12], alt:0, vis:6, stl:6},
      {name:'第19 護送護衛 支隊', sub:'フリゲート', type:'ff', n:6, scale:.82, pos:[0,12], alt:10, vis:7, stl:7},
    ],
    group:{name:'第2 ネオ信濃駐屯 戦区軍', sync:false},
    /* 2026-10-18（ユーザー決定）: 地球連合は開戦前1260隻。奇襲で−400、第4節の裏の主力艦隊の会戦で−200、修理・燃料・行方不明で300隻が動かない。
       2026-10-21（ユーザー決定）: 動ける360隻のうち100隻は月の PKO として月の指揮下にあり、ここにいない。戦線の19隊の隻数をそれぞれ約半分にし、友軍は180隻（下の数は前の経緯）。
       残る360隻でこの防衛に挑み、駐屯隊（60〜100隻の想定）を除く友軍は280隻: 27隊（三方面の持ち場に西81・東85・真上64（2026-10-20 から東65、東西のゲートの守りに20）、予備にウォン中将の戦艦43、ユーコン）。
       隊の強さは今までと同じ。三方面の持ち場はさらに30前へ（西は西、東は東、真上は30上へ・10北へ）。隊の名前・位置・数は仮。下は前の説明 */
    /* 友軍（AI が動かす）: 三方面の持ち場で受ける（ユーザー決定 2026-10-16。wos-strategy の案、実際の座標。仮）。西の端は第9・第11 巡洋、第3 主力戦艦、アマゾン残存隊（西ゲートの輪）。
       東の端は第8・第6 巡洋、第4 主力戦艦、第12 護衛（東ゲートの輪。2026-10-20 から第12は東ゲート、第22は西ゲートの守り。下の guardGate）。真上は第5 巡洋、第14 護衛（中央ゲートの輪）、ユーコン（艦載機で W.A.S. を払う）。
       本軍の残り（ウォン中将の戦艦の隊。第4節で7割を失ったので2隊）は中央の後ろの予備で、総攻撃で前へ（surge の shift。2026-10-20 から post で戦線の前へ、戦線の戦艦の隊も）。ゲートが塞がれると、そのゲートの隊は残りのゲートへ移る（battle/sim.js の sealGate）。
       地表の砲台14基（2026-10-17 夜に8基から）（味方の青。艦にも当てる。射程の中の突撃揚陸艦を先に撃つ）。2026-10-17 からゲートのそば（下の pit）。前は左右対称に x=±50, ±110, ±235, ±300（2026-10-16）。
       ユーザー決定 2026-10-16: 射程を長く、撃つ間隔を長く、1発を少し強く。射程 60→90、4秒（戦闘の秒）ごとに1発で、1発は撃ち続けた4秒分の1.15倍（every・shotK。数は仮）
       ユーザー決定 2026-10-17: 1発でコルベット1隻を沈める威力にし、撃つ間隔を長くする。1門の1発 shot は耐久の倍率をかける前の値で17.5（研究をすべて終えたコルベットの耐久11 ÷（1 − 回避.36）≈ 17.2）。
       shot は耐久の倍率（2026-10-20 から全部の作戦で balance.hp。前はこの節だけ hpScale 12）をかけて撃つので、硬さを変えても1発でコルベット1隻のまま。dmg は shot があると使わない。
       間隔は64秒（仮。4秒から。早送りで砲台の撃沈が全体の2割ほどになる長さ。16秒では、硬さを上げても砲台だけで敵の6〜7割を沈めた）
       兵力の見直し（2026-10-14。数値は仮）: 友軍は60隻（総基地の艦隊を足した）。何もしないと負けるように、友軍の艦の打撃を0.7倍にし（戦艦2.4→1.68、巡洋艦2→1.4）、
       地表の砲台を弱めた（耐久30→20、打撃2.6→1.8。砲台が敵の主力の約半分を沈めていた。ユーザー「強すぎたら弱体化も検討」2026-10-14）
       友軍は砲台の傘から出ない（ユーザー決定 2026-10-14）: 持ち場から追うのは leash 60 まで（前は90〜150。ユーコンは30、仮）
       2026-10-17（ユーザー決定: 味方は第4節と同じ強さに）: 第4節の本軍と同じ、研究を半分すませた自軍の値にした（上の0.7倍はやめた）。
       戦艦の隊（前は耐久110・80）→ 耐久30・打撃2.6・回避.08・射程17、巡洋艦の隊 → 耐久22・打撃2・回避.12・射程16、
       フリゲートの隊も同じ計算で → 耐久12.5・打撃1.3・回避.18・射程14（12.5・1.28・.182・14.2）。速さ・ユーコン・砲台はそのまま
       2026-10-18（ユーザー決定: 防衛艦隊の戦線をもう少し前に）: 三方面の持ち場の隊を20前へ（西の端は西へ、東の端は東へ、真上は北へ。20は仮）。ウォン中将の戦艦（予備）とユーコンはそのまま */
    allies:[
      /* 中央の後ろの予備で、総攻撃で前へ（surge の post。2026-10-20 に shift から）: 本軍（ウォン中将の隊。第4節で戦艦の7割を失い、総基地の艦で組み直した）と、総基地の戦艦の隊2つ */
      {name:'第1 主力戦艦 打撃群', sub:'本軍（組み直し） 戦艦・巡洋艦', comp:{bb:6, cl:6}, n:12, scale:1.45, pos:[-25,165], alt:-35, vis:6, stl:3, leash:40, preyLast:true},
      {name:'第2 主力戦艦 打撃群', sub:'本軍（組み直し） 戦艦・巡洋艦', comp:{bb:6, cl:5}, n:11, scale:1.45, pos:[25,165], alt:-35, vis:6, stl:3, leash:40},
      {name:'第29 主力戦艦 打撃群', sub:'総基地の艦隊 戦艦・巡洋艦', comp:{bb:5, cl:5}, n:10, scale:1.45, pos:[-60,175], alt:-35, vis:6, stl:3, leash:40},
      {name:'第30 主力戦艦 打撃群', sub:'総基地の艦隊 戦艦・巡洋艦', comp:{bb:5, cl:5}, n:10, scale:1.45, pos:[60,175], alt:-35, vis:6, stl:3, leash:40},
      /* 真上（中央ゲートの前）: 2026-10-18 に持ち場を30上げ、10北へ（ユーザー決定「防衛前線をさらに上げ」） */
      {name:'第5 巡洋 打撃群', sub:'総基地の艦隊 巡洋艦・駆逐艦', comp:{cl:3, dd:3}, n:6, scale:1.1, pos:[-20,-27], alt:-8, vis:6, stl:5, leash:60},
      {name:'第14 護衛 打撃群', sub:'総基地の艦隊 フリゲート', type:'ff', n:7, scale:.82, pos:[20,-27], alt:26, vis:7, stl:7, leash:60},
      {name:'第24 巡洋 打撃群', sub:'総基地の艦隊 巡洋艦・駆逐艦', comp:{cl:3, dd:3}, n:6, scale:1.1, pos:[-100,-23], alt:0, vis:6, stl:5, leash:60},
      {name:'第25 巡洋 打撃群', sub:'総基地の艦隊 巡洋艦・駆逐艦', comp:{cl:3, dd:3}, n:6, scale:1.1, pos:[100,-23], alt:-14, vis:6, stl:5, leash:60},
      {name:'第27 護衛 打撃群', sub:'総基地の艦隊 フリゲート', type:'ff', n:5, scale:.82, pos:[-60,-26], alt:18, vis:7, stl:7, leash:60},
      {name:'第28 護衛 打撃群', sub:'総基地の艦隊 フリゲート', type:'ff', n:5, scale:.82, pos:[60,-26], alt:6, vis:7, stl:7, leash:60},
      /* 西の端（西ゲートの前）。アマゾン残存隊は最後に狙われ、損害が大きいと中央ゲートの方へ下がる（retreat。2026-10-12） */
      {name:'第10 アマゾン残存 支隊', sub:'友軍 巡洋艦・駆逐艦', comp:{cl:2, dd:2}, n:4, scale:1.1, pos:[-292,48], alt:0, vis:6, stl:5, leash:60, preyLast:true,
        retreat:{below:.8, to:[-90,165], alt:10, log:['リコ軍曹', '「アマゾン残存隊、後退します。……『ここは任せる』」']}},
      {name:'第9 巡洋 打撃群', sub:'総基地の艦隊 巡洋艦・駆逐艦', comp:{cl:3, dd:3}, n:6, scale:1.1, pos:[-268,22], alt:18, vis:6, stl:5, leash:60},
      {name:'第11 巡洋 打撃群', sub:'総基地の艦隊 巡洋艦・駆逐艦', comp:{cl:3, dd:3}, n:6, scale:1.1, pos:[-244,8], alt:-8, vis:6, stl:5, leash:60},
      {name:'第3 主力戦艦 打撃群', sub:'総基地の艦隊 戦艦・巡洋艦', comp:{bb:3, cl:3}, n:6, scale:1.45, pos:[-220,-1], alt:26, vis:6, stl:3, leash:60},
      {name:'第15 巡洋 打撃群', sub:'総基地の艦隊 巡洋艦・駆逐艦', comp:{cl:3, dd:3}, n:6, scale:1.1, pos:[-196,-8], alt:6, vis:6, stl:5, leash:60},
      {name:'第16 主力戦艦 打撃群', sub:'総基地の艦隊 戦艦・巡洋艦', comp:{bb:3, cl:3}, n:6, scale:1.45, pos:[-172,-14], alt:-14, vis:6, stl:3, leash:60},
      {name:'第17 護衛 打撃群', sub:'総基地の艦隊 フリゲート', type:'ff', n:6, scale:.82, pos:[-148,-17], alt:12, vis:7, stl:7, leash:60},
      {name:'第18 巡洋 打撃群', sub:'総基地の艦隊 巡洋艦・駆逐艦', comp:{cl:3, dd:3}, n:6, scale:1.1, pos:[-124,-20], alt:30, vis:6, stl:5, leash:60},
      /* 東西のゲートの守り（ユーザー決定 2026-10-20: 東西のゲートにも最初から守備の艦隊を置く。戦力は東翼から回す。東翼は6隊65隻に）。
         guardGate: 最初からそのゲートのまわりの弧（allyFall の rings。護衛は内の輪）に持ち場を取り、近づく揚陸艦・揚陸艇・W.A.S.・強化歩兵を叩く。
         ゲートが塞がれると残りのゲートへ移り、残り一つで全部隊と同じくそのまわりへ（battle/sim.js の allyFallInit・allyFallSeal・lastStand） */
      {name:'第12 護衛 打撃群', sub:'総基地の艦隊 フリゲート（東ゲートの守り）', type:'ff', n:12, scale:.82, pos:[175,130], alt:-35, vis:7, stl:7, leash:60, guardGate:'東ゲート'},
      {name:'第22 護衛 打撃群', sub:'総基地の艦隊 フリゲート（西ゲートの守り）', type:'ff', n:8, scale:.82, pos:[-176,130], alt:-38, vis:7, stl:7, leash:60, guardGate:'西ゲート'},
      /* 東の端（東ゲートの前） */
      {name:'第8 巡洋 打撃群', sub:'総基地の艦隊 巡洋艦・駆逐艦', comp:{cl:3, dd:3}, n:6, scale:1.1, pos:[148,-17], alt:30, vis:6, stl:5, leash:60},
      {name:'第6 巡洋 打撃群', sub:'総基地の艦隊 巡洋艦・駆逐艦', comp:{cl:3, dd:3}, n:6, scale:1.1, pos:[172,-14], alt:0, vis:6, stl:5, leash:60},
      {name:'第4 主力戦艦 打撃群', sub:'総基地の艦隊 戦艦・巡洋艦', comp:{bb:3, cl:3}, n:6, scale:1.45, pos:[196,-8], alt:18, vis:6, stl:3, leash:60},
      {name:'第20 巡洋 打撃群', sub:'総基地の艦隊 巡洋艦・駆逐艦', comp:{cl:3, dd:3}, n:6, scale:1.1, pos:[220,-1], alt:-8, vis:6, stl:5, leash:60},
      {name:'第21 主力戦艦 打撃群', sub:'総基地の艦隊 戦艦・巡洋艦', comp:{bb:3, cl:3}, n:6, scale:1.45, pos:[244,8], alt:26, vis:6, stl:3, leash:60},
      {name:'第23 巡洋 打撃群', sub:'総基地の艦隊 巡洋艦・駆逐艦', comp:{cl:2, dd:3}, n:5, scale:1.1, pos:[292,48], alt:-14, vis:6, stl:5, leash:60},
      {name:'ユーコン', sub:'戦闘母艦', type:'cvb', n:1, hp:160, dmg:.8, eva:.04, range:12, speed:4, scale:1.4, hangar:{ftr:40}, pos:[0,170], alt:-30, vis:7, stl:3, aa:6, leash:30},
      /* 2026-10-17（ユーザー決定）: 砲台はゲートのそば（少しだけ離れた所）に置き、少数の強化歩兵（inf）に守らせる。西ゲートと東ゲートに3基（東西の脇と前）、
         射程200・48秒ごと（2026-10-18、ユーザー決定。前は120・64秒、その前は90。仰角48度より低い相手は撃てないので、横へ届くのは約130）。
         2026-10-18（ユーザー決定: 射程1.2倍、間隔0.75倍、射角をもう少し広く、強化歩兵2倍）: 射程240・36秒ごと、仰角38度から（battle/base.js の PIT_EL。横へ届くのは約190）、強化歩兵16人（2026-10-20 に点を4分の1にして4点）。同じ日に「さらに広げて」で仰角20度から（ユーザー決定。横へ届くのは約225）。
         中央ゲートに2基（東西の脇）。2026-10-17 夜（ユーザー決定）: 各ゲートに2基ずつ足して14基に。脇のさらに外（ゲートから約60）に1基ずつ（位置は仮）。pit:true は案I の形（岩の竪穴に案D の砲塔、砲身だけが外に出る。battle/base.js）で、pos は岩の表面の実際の [x, z]。位置と人数は仮 */
      ...[[-159,129],[-159,199],[-194,164],[-124,164],[-228,164],[0,121],[0,191],[-35,156],[35,156],[158,127],[158,197],[123,162],[193,162],[227,162]].map(([x,z],i)=>({name:`第${i+1} 総基地砲台`, sub:'地表の砲台（二門連装）', type:'aa', n:2, hp:20, dmg:1.8, eva:0, range:240, every:36, shot:17.5, speed:0, scale:1.1,
        pos:[x,z], alt:-35, aa:8, leash:0, vis:6, stl:5, fixed:true, pit:true, inf:4})),
    ],
    enemies:[],
    talk:{
      before:[
        ['', 'A.E. 45.04.25。月の反対側。人類初の資源惑星フェブルアーリアには、地球連合宇宙軍の総基地がある。'],
        ['リコ軍曹', 'ユーコンから入電です。デナリの5,000人、全員を降ろしました。'],
        ['リコ軍曹', 'デナリの人たちは、白鷺が地球へ運ぶそうです。'],
        ['リコ軍曹', '工廠から、取り付いたままだった W.A.S. の解析が出ました。……量産型でも、艦の装甲を剥がせるそうです。赤い隊の機体は、その上の試作機みたいです。'],
        ['リコ軍曹', '主力艦隊の残りが、入港しました。……あれで、全部だそうです。'],
        ['リコ軍曹', '敵は、太陽の方向から来たそうです。……誰も、見ていませんでした。'],
        ['リコ軍曹', '司令部から、一斉通信です。……エベレストとキリマンジャロが、降伏しました。'],
        ['リコ軍曹', '総基地から、全軍へ。地球に残る資源は、このフェブルアーリアだけになった、とのことです。……退く場所は、もうありません。'],
        ['リコ軍曹', '本軍から。駐屯隊に、持ち場はありません。三方面のうち、穴の開いた所へ。工廠から、戦艦が1隻入ります。'],
        ['', 'A.E. 45.04.26 06:00。北の空に、共和国の D-RAMS の排気が雲のように広がっていた。'],
        ['リコ軍曹', '今度は、退きません。全艦、配置につけてください。'],
      ],
      win:[
        ['リコ軍曹', '共和国の艦隊……退いていきます。北へ。'],
        ['リコ軍曹', '総基地から全軍へ。フェブルアーリアは、守られました。'],
        ['リコ軍曹', '……信濃を出てから、初めての勝利です。'],
        ['リコ軍曹', '本軍から。整備と補給を急げ、とのことです。……払ったものも、大きいです。'],
        ['リコ軍曹', '中尉。退却する艦隊の通信を拾いました。……共和国艦隊の司令部です。'],
        ['リコ軍曹', '「落とせないなら、ぶつければいい。……デナリを動かせ」'],
        ['リコ軍曹', '……デナリには、まだ人が残っています。'],
      ],
      lose:[
        ['', '総基地の地表に、共和国の旗が立った。地球に残る最後の資源が、失われた。', 'lost:garrison'],
        ['', '総基地の空に立った駐屯隊の艦は、一隻も戻らなかった。', 'lost:army'],
      ],
    },
    result:{
      win:'共和国の主力は北へ退いた。フェブルアーリアは守られた。',
      winTime:'18:00 まで持ちこたえ、共和国の主力は北へ退いた。フェブルアーリアは守られた。',
      winWas:'揚陸艦と揚陸艇の多くを失い、総基地を取れなくなった共和国の主力は北へ退いた。フェブルアーリアは守られた。',
      lose:'駐屯隊は全滅した。',
      loseGarrison:'最後のゲートが破られ、基地守備隊が力尽きた。',
      winLog:['共和国 退却', '共和国の主力が北へ退いていく。地球連合は、初めて守り切った。'],
      loseLog:['駐屯隊 全滅', '総基地を守る駐屯隊の艦がいなくなった。'],
      loseGarrisonLog:['基地守備隊 全滅', '最後のゲートから W.A.S. がなだれ込んだ。フェブルアーリアは陥落した。'],
    },
    /* クリアで戦艦の兵科を解放する（data/tech.js の branches の need。案） */
    opens:['bb'],
  },
];

/* 第一章 第6節「デナリ破砕」（2026-10-24 から作り、2026-10-28 にキャンペーンの流れ（第5節のあと）に載せた。舞台・動く作戦フィールド、2026-10-27 に核を積んだ戦艦と着弾予想点・勝ち負け、
   2026-10-28 に会話（前・戦闘中・勝ち負けのあと）と釣り合わせ（wos-balance の案A: 戻せる推進器の耐久、本軍の傷み、槍1の内訳）。
   2026-10-28 に陽動の形に作り直した（ユーザー決定。docs/campaign.md 第6節「作り直しの構想」「作り直しの案」の16の決めごと、docs/spec.md「第6節の形」）:
   防衛線の突破と2回目の滑り・ウォン中将の砲撃線をやめ、友軍の陽動（左上・右下）が方角守備隊を引き出し、3分の2剥がれたら（合図 lure。2026-10-30 に半分から上げた）第二段階で戦艦が左上の道から鉱山へ。数値はすべて仮。
   第4節のデナリの天体（形・町・鉱山）をそのまま使う（灯は消す: body.dark）。北がデナリの裏、南が地球。 */
WOS_DATA.operations.push((()=>{
  const D4=WOS_DATA.operations.find(o=>o.id==='denali');
  /* デナリの中心から見た向き（方位は南から東へ、高さは上が正、度）と距離 → 置き場所 {pos:[x,z], alt}。地表の砲台と推進器は reset() で岩の面に付く */
  const at=(az,el,r=30)=>{ const a=az*Math.PI/180, e=el*Math.PI/180, k=v=>Math.round(v*10)/10; return {pos:[k(r*Math.sin(a)*Math.cos(e)), k(r*Math.cos(a)*Math.cos(e))], alt:k(r*Math.sin(e))}; };
  const pt=(az,el,r)=>{ const p=at(az,el,r); return [p.pos[0],p.pos[1],p.alt]; };   // 同じ向きを点 [x, z, alt] で
  /* 推進器12基（ユーザー決定 2026-10-24、docs/maps.md 5.1 の案A）: 西（方位−90度・高さ0度）、西の上（−90度・40度）、東（こぶの下）、北（裏）に3基ずつ。
     restore:true は「戻せる推進器」（東と北。核のあとに着弾予想点を総基地へ戻す）。耐久は戻せる推進器が東・北とも600（ユーザー決定 2026-10-30。前は 2026-10-29 の釣り合わせの東520・北430、その前は wos-balance の案A の東2400・北2000）、ほかは40。武器なし。
     3基の並びと東・北の向きは仮。西は居住区B のクレーター（方位−80度）にかからないよう、少し北（−97度のまわり）へ寄せた。印は第二段階から（見本の案C） */
  const thr=(name,az,el,restore)=>({name:`推進器 ${name}`, sub:restore?'共和国の誘導推進器':'共和国の推進器', type:'thr', n:1, hp:restore?600:40, dmg:0, eva:0, range:0, speed:0, scale:1,
    ...at(az,el), leash:0, vis:5, stl:2, fixed:true, ...(restore?{restore:true}:{})});
  const THR=[['西1',-94,11],['西2',-99,0],['西3',-94,-11], ['西の上1',-100,44],['西の上2',-90,36],['西の上3',-80,44],
    ['東1',72,-36,1],['東2',80,-45,1],['東3',88,-36,1], ['北1',176,7,1],['北2',171,-4,1],['北3',165,7,1]].map(([n,az,el,r])=>thr(n,az,el,!!r));
  const names=w=>[2,1,3].map(i=>`推進器 ${w}${i}`);   // 守るものの並び（前ほど先。真ん中から）
  /* 共和国が新しく据えた砲台6基（射程90・打撃2・耐久40（射程は100程度の範囲で仮調整）。ユーザー決定 2026-11-01）: 鉱山の縁に2、西の上・西・東・北に1ずつ（向きは仮） */
  const GUNS=[at(-64,30),at(0,20),at(-112,46),at(-112,-14),at(104,-22),at(156,16)].map((p,i)=>({name:`第${i+1} デナリ砲台`, sub:'共和国が新しく据えた砲台', ...WOS_DATA.denaliGun, shape:'rgun', hp:40, range:90, dmg:2, reload:2, ...p}));
  /* 鉱山の砲台2基（ユーザー決定 2026-11-05: 第6節が勝ちやすい。坑道の付近を4基に。もとからある縁の2基（第1・第2）に足す）: 鉱山（body.mine、デナリの中心から
     方位−31°・高さ27°）の縁の外（31°）に、4基が鉱山のまわりにほぼ等間隔に並ぶ向き（仮）。強さは上の砲台と同じ */
  const MINE_GUNS=[at(-21,57),at(-36,-3)].map((p,i)=>({name:`鉱山砲台 ${i+1}`, sub:'共和国が新しく据えた砲台', ...WOS_DATA.denaliGun, shape:'rgun', hp:40, range:90, dmg:2, reload:2, ...p}));
  /* 共和国 74隻＋砲台6基（ユーザー決定 2026-10-28: 65/35）。正面48（拠点3つ20、槍1 12、槍2 8、霧と鎚 8）、方角守備隊26（西上9・東下9・北8）。
     正面の拠点（デナリから南、z 190〜200）。岩の盾の型で、壁フリゲート・縁の重巡洋艦2・予備の突撃揚陸艦2（西と東は7、中は6。内訳は仮）。
     ai:'guard' で持ち場（拠点の点）から leash 90 の外へは出ない。壁と縁は立つ点から80以内（型の holdR）の相手とだけ戦う。初めの位置は南を向いたときの型の立つ点 */
  const LINE=[['西',-95,200,15,31,3],['中',0,195,0,34,2],['東',95,190,-15,37,3]];
  const lineFleet=([w,x,z,alt,n,ff])=>{ const g={postAt:[x,z], postAlt:alt, ai:'guard', leash:90, vis:6};
    return [{name:`第${n} 南線護衛 戦闘隊`, sub:`正面 ${w}の拠点 フリゲート（壁）`, type:'ff', n:ff, scale:.75, pos:[x,z+10], alt, stl:6, ...g},
      {name:`第${n+1} 南線巡洋 戦闘隊`, sub:`正面 ${w}の拠点 重巡洋艦（縁）`, type:'cl', n:2, scale:1.1, pos:[x+26,z+10], alt, stl:4, ...g},
      {name:`第${n+2} 南線揚陸 戦闘隊`, sub:`正面 ${w}の拠点 突撃揚陸艦（予備）`, type:'mas', n:2, scale:.9, pos:[x,z-30], alt, stl:5, ...g}]; };
  /* 方角守備隊（呼び名。ユーザー決定 2026-10-28）。西上守備隊（西の上の推進器と鉱山の西の縁）と東下守備隊（東の推進器）は型 screen: フリゲート3・重巡洋艦2×2・突撃揚陸艦2（予備）。
     持ち場の中心 post（陽動が引き出すと、ここから60の外へ出た艦を合図 lure で数える）。北守備隊は岩の盾で、点火まで動かない（start:'ignite'。それまでは ai:'guard'）。位置は仮 */
  const SCR=[['西上',-78,38,'14','11','41','19'],['東下',80,-42,'15','12','42','20']];
  const screen=([w,az,el,ff,c1,c2,mas])=>[{name:`第${ff} 護衛警衛 戦闘隊`, sub:`${w}守備隊 フリゲート`, type:'ff', n:3, scale:.75, ...at(az,el,58), vis:6, stl:6},
    {name:`第${c1} 巡洋阻止 戦闘隊`, sub:`${w}守備隊 重巡洋艦`, type:'cl', n:2, scale:1.1, ...at(az+8,el+2*Math.sign(el),58), vis:6, stl:4},
    {name:`第${c2} 巡洋阻止 戦闘隊`, sub:`${w}守備隊 重巡洋艦`, type:'cl', n:2, scale:1.1, ...at(az-8,el-2*Math.sign(el),58), vis:6, stl:4},
    {name:`第${mas} 突撃揚陸 戦闘隊`, sub:`${w}守備隊 突撃揚陸艦（予備）`, type:'mas', n:2, scale:.9, ...at(az,el+2*Math.sign(el),44), vis:6, stl:5}];
  const NORTH=[{name:'第16 護衛警衛 戦闘隊', sub:'北守備隊 フリゲート', type:'ff', n:2, scale:.75, ...at(172,0,48), vis:6, stl:6, ai:'guard', leash:40},
    {name:'第16 護衛警衛 戦闘隊 分隊', sub:'北守備隊 フリゲート', type:'ff', n:1, scale:.75, ...at(172,0,48), vis:6, stl:6, ai:'guard', leash:40},
    {name:'第13 巡洋阻止 戦闘隊', sub:'北守備隊 重巡洋艦', type:'cl', n:3, scale:1.1, ...at(172,0,48), vis:6, stl:4, ai:'guard', leash:40},
    {name:'第21 突撃揚陸 戦闘隊', sub:'北守備隊 突撃揚陸艦（予備）', type:'mas', n:2, scale:.9, ...at(180,8,80), vis:6, stl:5, ai:'guard', leash:40}];
  /* 槍1（2組。14:00 に正面の両端の陰から出て、待っている戦艦へ。組の内訳は仮）、槍2（2組。戦艦が鉱山へ向かうと。1組フリゲート1・突撃揚陸艦3、計8。
     待つ所は東下守備隊付近と北の上（作業票 #251 の難しさ調整、仮）。内訳と位置は仮）。出るまでは ai なしでその場にいる。
     槍2の突撃揚陸艦は 2026-10-29 に駆逐艦に替え、2026-10-30 に突撃揚陸艦へ戻した（作業票 #251 の釣り合わせ、仮。勝ち負けが shatter になり、駆逐艦のままでは戦艦が毎回4〜5隻着いて 15:33 に勝った。戻すと着くのは2〜3隻）。mt: 2つ目の隊の艦種、nf: フリゲートの隻数、dt: 3つ目の隊の艦種 */
  const spear=(k,x,z,alt,dd=8+k,nm=2,nd=2,w='槍',mt='mas',nf=2,dt='dd')=>[{name:`第${22+k} 護衛警衛 戦闘隊`, sub:`${w} フリゲート（盾）`, type:'ff', n:nf, scale:.75, pos:[x,z], alt, vis:6, stl:6, leash:90},
    mt==='dd'?{name:`第${22+k} 駆逐強襲 戦闘隊`, sub:`${w} 駆逐艦`, type:'dd', n:nm, scale:.85, pos:[x,z-6], alt, vis:6, stl:6, leash:90}
      :{name:`第${22+k} 突撃揚陸 戦闘隊`, sub:`${w} 突撃揚陸艦`, type:'mas', n:nm, scale:.9, pos:[x,z-6], alt, vis:6, stl:5, leash:90},
    {name:`第${dd} ${dt==='mas'?'突撃揚陸':'駆逐強襲'} 戦闘隊`, sub:`${w} ${dt==='mas'?'突撃揚陸艦':'駆逐艦'}`, type:dt, n:nd, scale:dt==='mas' ? .9 : .85, pos:[x+(x<0?-6:6),z-3], alt, vis:6, stl:dt==='mas' ? 5 : 6, leash:90}];
  const S2=[[2,at(80,-42,58),10],[3,at(160,60,70),7]].flatMap(([k,p,dd])=>spear(k,p.pos[0],p.pos[1],p.alt,dd,2,1,'槍2','mas',1,'mas'));
  /* 霧と鎚（着底した戦艦を狙う。W.A.S. の突撃揚陸艦3隊と重巡洋艦1隊、計8。待つ所はデナリの南の上の陰（2026-10-28。前は西の上で、左上の陽動とぶつかった）。内訳と位置は仮） */
  const HAM=[{name:'第26 突撃揚陸 戦闘隊', sub:'霧と鎚 突撃揚陸艦（霧）', type:'mas', n:2, scale:.9, ...at(-20,62,60), vis:6, stl:5},
    {name:'第27 突撃揚陸 戦闘隊', sub:'霧と鎚 突撃揚陸艦（霧）', type:'mas', n:2, scale:.9, ...at(10,66,62), vis:6, stl:5},
    {name:'第17 巡洋阻止 戦闘隊', sub:'霧と鎚 重巡洋艦（鎚）', type:'cl', n:2, scale:1.1, ...at(-35,58,58), vis:6, stl:4},
    {name:'第28 突撃揚陸 戦闘隊', sub:'霧と鎚 突撃揚陸艦（霧）', type:'mas', n:2, scale:.9, ...at(25,58,60), vis:6, stl:5}].map(f=>({...f,leash:90}));
  /* 起爆のあと（合図 ignite）、霧と鎚の残りは残った戻せる推進器の守りへ（岩の盾。駆逐艦は縁に入る）。拠点は正面に残る（2026-10-29）。
     槍1・槍2は推進器の守りに回らず、デナリの北へ退く（2026-10-29 の釣り合わせ、仮。前は回り、推進器を壊しに来た自軍を守りの W.A.S. と一緒に削った） */
  const guardThr=(on,...w)=>({on, doctrine:'rockShield', ward:w.flatMap(names), rest:'rim', guardUmbrella:true});
  /* 友軍（ユーザー決定 2026-10-28・29）: 核を積んだ本軍の戦艦の2隊（今のまま）と、総基地の艦隊の動ける約100隻のうち陽動の2つ（左上・右下に40隻ずつ。巡洋艦12・駆逐艦12・フリゲート8・
     コルベット4・戦闘母艦4。戦艦なし）と、陽動から割いた戦艦の護衛の第29・第30 支隊（ESCORT。2026-10-29 に戻した。陽動の護送護衛の4隊を9隻から6隻に）。陽動は第5節の生き残りで傷んでいる（hurt。docs/spec.md「両陣営の技術と強さ」の例外。割合は仮）。touch:true は触れる隊（駆逐艦） */
  const BB=['第1 主力戦艦 打撃群','第2 主力戦艦 打撃群'];
  const feint=(side,k,x,dz,alt)=>{ const w=side==='左上'?'左上の陽動':'右下の陽動', g={ai:'feint', feint:side, hurt:.75, leash:40};
    return [{name:`第${k} 前衛巡洋 支隊`, sub:`${w} 巡洋艦（総基地の艦隊）`, type:'cl', n:6, scale:1.1, pos:[x,370+dz], alt, vis:6, stl:5, ...g},
      {name:`第${k+1} 前衛巡洋 支隊`, sub:`${w} 巡洋艦（総基地の艦隊）`, type:'cl', n:6, scale:1.1, pos:[x*1.3,376+dz], alt, vis:6, stl:5, ...g},
      {name:`第${k+2} 駆逐突撃 支隊`, sub:`${w} 駆逐艦（先頭の隊）`, type:'dd', n:6, scale:.91, pos:[x*.8,362+dz], alt, vis:6, stl:6, touch:true, ...g},
      {name:`第${k+3} 駆逐突撃 支隊`, sub:`${w} 駆逐艦（総基地の艦隊）`, type:'dd', n:6, scale:.91, pos:[x*1.1,360+dz], alt, vis:6, stl:6, touch:true, ...g},
      {name:`第${k+4} 護送護衛 支隊`, sub:`${w} フリゲート・コルベット（総基地の艦隊）`, comp:{ff:4, cv:2}, n:6, scale:.82, pos:[x*.9,382+dz], alt, vis:7, stl:7, ...g},
      {name:`第${k+5} 護送護衛 支隊`, sub:`${w} フリゲート・コルベット（総基地の艦隊）`, comp:{ff:4, cv:2}, n:6, scale:.82, pos:[x*1.2,388+dz], alt, vis:7, stl:7, ...g},
      {name:`第${k+6} 航空戦闘 支隊`, sub:`${w} 戦闘母艦（総基地の艦隊）`, type:'cvb', n:4, scale:1.3, pos:[x,394+dz], alt, vis:5, stl:4, hangar:{ftr:160}, ...g}]; };
  const FEINTS=[...feint('左上',41,-50,0,8), ...feint('右下',51,50,0,-8)];
  /* 戦艦の護衛（ai:'escort'。battle/sim.js の escortAI。ユーザー決定 2026-10-29）: 戦艦の待つ所のそばに立ち、第二段階は戦艦について道を降り、戦艦を狙う W.A.S. と揚陸艦を先に叩く。
     陽動と同じく傷んでいる（hurt。割合は仮）。初めの位置は戦艦の脇（仮） */
  const ESCORT=[{name:'第29 前衛巡洋 支隊', sub:'戦艦の護衛 巡洋艦・駆逐艦（総基地の艦隊）', comp:{cl:3, dd:3}, n:6, scale:1.1, pos:[-34,340], alt:4, vis:6, stl:5, ai:'escort', hurt:.8, leash:40},
    {name:'第30 護衛 支隊', sub:'戦艦の護衛 フリゲート・コルベット（総基地の艦隊）', comp:{ff:4, cv:2}, n:6, scale:.82, pos:[34,346], alt:-4, vis:7, stl:7, ai:'escort', hurt:.8, leash:40}];
  return {
    id:'denaliBreak', place:{body:'デナリ'},
    scale:'L',   // 大規模（span 600 = 13:00〜23:00）
    cap:60,   // 出撃の上限（ユーザー決定 2026-10-28）
    stage:.4,   // 技術の段階（仮。第5節は0.35）
    pace:1.25,   // 作戦の1時間＝131秒（ユーザー決定 2026-10-23）
    span:600,
    roleAI:true,
    reward:800,   // 仮
    chapter:'第一章 第6節',
    name:'デナリ破砕',
    summary:'陽動で守備隊を引き出し、核を積んだ戦艦を鉱山へ送り、デナリを砕く。',
    threat:'敵戦力：正面の拠点3つ・槍・方角守備隊／目標：デナリを砕くか誘導の推進器を壊す',
    brief:'共和国はデナリの南の正面を厚くしている（7割近く）。総基地の艦隊（友軍）は左上と右下へ分かれ、陽動で方角守備隊を持ち場から引き離す。守りが3分の2剥がれたら（遅くとも 15:00）第二段階: 本軍の戦艦（核弾頭を積む）の乗員が移り、空の戦艦が左上の道で鉱山の底へ降りて、着底から15分で起爆する。それまで戦艦を、正面の両端の陰から来る槍から守れ。陽動を助ければ第二段階は早まる。3隻以上の起爆でデナリを砕ける。2隻以下になったら東と北の誘導の推進器6基を18:30までに壊す。',
    date:'A.E. 45.05.02', start:'13:00',
    /* 背景（docs/maps.md 6.5、05.02 13:00）。地球は真南（高さ y は仮で0）、94%照る。月は見えない。フェブルアーリアは南東の低い空で時刻とともに大きくなる
       （見本の案C、ユーザー決定 2026-10-24: 月と同じ灰色の円盤を横長 (1, .5, .4) にして rotation (.3, .9, .2) で傾け、淡い光のにじみ。battle/scene.js の growSky）。
       grow: 半径 = 1050 × tan(θ/2)、θ = deg × d ÷ (d − v × (t − from)) × 4（t は時。13:00 に2.2、21:00 に10.5）。火星は北東、太陽は北北西の低い空 */
    sky:{sun:[-58,13,-116], earth:{pos:[0,0,1050], r:66}, mars:{pos:[783,-250,-654], r:1.6},
      februaria:{pos:[762,-277,666], r:2.2, grow:{deg:.06, d:39000, v:3852, from:13}, glow:true, sq:[1,.5,.4], rot:[.3,.9,.2]}},
    /* 動く作戦フィールド（ユーザー決定 2026-10-23。近づくときの滑りを1回だけ残す、2026-10-28）。デナリ（原点）は動かず、作戦フィールドが艦隊と一緒に北へ進む。
       開始 z300 → 13:01 から52秒で z140（13:24 ごろ止まる。正面の拠点・待つ戦艦と駐屯隊・デナリの裏の北守備隊まで入る）。linear: 一定の速さ。
       本軍の戦艦は駐屯隊の出撃位置のそばで待つ（作戦フィールドが北へ進んでも、戦艦と駐屯隊は止まったまま中に入る）。位置は仮 */
    fieldC:[0,300], deploy:[0,330],
    phase:'接近', view:{target:[0,285], dist:210, dir:[.12,.42,.9]},
    phases:[
      {at:0, name:'接近', centre:[0,300], text:'陽動が方角守備隊を引き剥がすまで、戦艦を守る',
        log:['リコ軍曹', '「デナリまで、あと少しです。フェブルアーリアまでは、あと10時間。……東と北の推進器が、最後に狙いを総基地へ寄せるつもりみたいです」']},
      {at:1, name:'陽動', centre:[0,140], slide:52, linear:true, text:'陽動が方角守備隊を引き剥がすまで、戦艦を守る',
        scene:[['リコ軍曹', '「正面が厚いです。……7割近くが南に。どうやら、こちらの排気の色を見て、薄めた燃料だと読まれているみたいです」'], ['リコ軍曹', '「本軍から。『正面は抜かない』。戦艦は、陽動が守りを剥がすまで待つそうです」']],
        /* 本軍の戦艦は正面の約95後ろ（拠点の予備の W.A.S. の届かない所）で待つ */
        events:[{after:0, ai:{fleets:[BB[0]], ai:'guard', post:[-14,328,0]}}, {after:0, ai:{fleets:[BB[1]], ai:'guard', post:[14,334,-6]}}]},
    ],
    /* 陽動（2026-10-30 #248）: press は全隊で表面から110〜120の帯を動き、届く相手を撃つ。
       lane は dwell ごとに点を飛ばさず連続補間。仮: 表面から110〜120、目標115、
       ring 12、guns 65以内の砲台も脅かす。道中は襲撃者を同じ側の全隊で迎え撃ち、残りの via に戻る。推進器は狙わない。陽動の hurt は0.75（2026-11-05 に0.8から。ユーザー決定: 第6節が勝ちやすい。2026-11-04 に0.9から0.8）。 */
    feints:{
      '左上':{press:true, surfaceMin:110, surfaceMax:120, surfaceAt:115, guns:65, screen:'西上守備隊', via:[[-140,260,20],[-185,150,45]], lane:[[-106,53,44],[-101,-26,51],[-62,-88,44]], from:22, dwell:25, ring:12, end:480, assault:{role:'cover', support:'右下'}},
      '右下':{press:true, surfaceMin:110, surfaceMax:120, surfaceAt:115, guns:65, screen:'東下守備隊', via:[[170,280,-20],[185,150,-45]], lane:[[110,44,-48],[104,-22,-53],[66,-84,-48]], from:22, dwell:25, ring:12, end:480, assault:{role:'thr'}},
    },
    /* 第二段階の合図（ユーザー決定 2026-10-28。battle/sim.js の stepLure）: packs の守備隊の艦のうち、持ち場の中心（packs の post）から out の外へ出た艦と沈んだ艦が
       share になれば from 分（14:15。2026-11-05 に 14:10 から、ユーザー決定）以降に、遅くとも at 分（15:00）。 */
    lure:{packs:['西上守備隊','東下守備隊'], out:60, share:2/3, from:75, at:120, phase:'第二段階',
      logs:{share:[['リコ軍曹', '「方角守備隊、3分の2が剥がれました」'], ['リコ軍曹', '「本軍から。『移乗にかかれ』。左上から、鉱山へ降ろします」'], ['リコ軍曹', '「推進器、12基を確認。誘導に使っているのは、東と北の6基です」']],
        time:[['リコ軍曹', '「本軍から。『剥がれきらないが、時間だ。移乗にかかれ』」'], ['リコ軍曹', '「左上から、鉱山へ降ろします」'], ['リコ軍曹', '「推進器、12基を確認。誘導に使っているのは、東と北の6基です」']]}},
    sectors:[
      {name:'正面', sub:'共和国の拠点3つ', pos:[0,275]},
      {name:'地球側', sub:'総基地の艦隊が来た方向', pos:[0,420]},
    ],
    /* 第4節のデナリをそのまま（灯を消す: dark）。居住区の名前は残す。宇宙港の W.A.S. は80機。60機は核を積んだ隊と戦艦を先に狙い（prey:'nuke'。ユーザー決定 2026-11-05: 40機から+20）、
       足した20機はまわりの艦隊を狙う（prey:'near'。同日、ユーザー決定: +40 から +20 にして最終） */
    body:{...D4.body, sub:'資源衛星　灯が消えている', dark:true, port:{...D4.body.port, hangar:[{was:60, prey:'nuke'}, {was:20, prey:'near'}], launchR:160, hp:600, mark:'site', tag:'港', destroyLog:['リコ軍曹','「宇宙港、沈黙。W.A.S. の発進が止まります」']}, blocks:D4.body.blocks.map(b=>({...b, sub:'無人'}))},
    /* 第6節の岩くずの雲はなくした（ユーザー決定 2026-11-01）。 */
    /* 核を積んだ戦艦と着弾予想点（ユーザー決定 2026-10-23・24・28、docs/campaign.md「核を積んだ戦艦」「着弾予想点と推進器」「作り直しの案」。数値はすべて仮）。
       第二段階の合図（lure）で、友軍の nuke の印の隊の戦艦が移乗（board 分その場で止まる。隊の巡洋艦とフリゲートも一緒に止まる）。そのあと空の戦艦は route を通って
       （左上の道。正面拠点に近い [-35,230]+25 → [-70,85]+35 → [-50,40]+40。作業票 #251 の難しさ調整、仮）
       鉱山（body.mine の底）へ遠隔で降り、mineR の輪で着底。生きている戦艦がみな着底したら fuse 分後に起爆（一度だけ。撃たれても遅れない）。着弾予想点は着底した戦艦1隻につき
       （end − 起爆の時刻）時間 × shift km ずれ（上限 max）、そのあと生きている戻せる推進器1基につき1時間に pull km 戻る（stop 分まで）。乗員を乗せた隊は起爆のあと back
       （作戦フィールドの中心から [x, z]）へ下がる。speed は分かれた戦艦の速さの倍率（戦艦の表の速さに掛ける。2026-11-05 に 0.85、ユーザー決定: 第6節が勝ちやすい）。起爆の前に戦艦を allOut 隻失うと、陽動が本気の攻撃に移る（logs.allOut）。at は lure のない作戦の移乗の時刻（使わない）。
       text は段ごとの任務欄の指示、logs は段ごとの通知（どちらも仮） */
    nukes:{at:120, board:8, mineR:6, fuse:15, back:[0,170], allOut:3, feintHalf:true, speed:.85, route:[[-35,230,25],[-70,85,35],[-50,40,40]],
      text:{board:'戦艦の乗員が巡洋艦とフリゲートへ移っている。戦艦を守れ', descend:'空の戦艦が左上の道で鉱山へ降りる。鉱山の縁の砲台を払え', armed:'起爆を待つ。着底した戦艦を守れ', fired:'誘導の推進器（東と北）を壊せ'},
      /* logs（docs/chapter1.md「第6節」の会話の案）: 一つの台詞か、いくつかの並び。fire は戦闘を止めて見せる（会話が入のとき）。
         thr・thrAfter は戻せる推進器を壊したとき（起爆の前・後。{n} は残り）、lost は核を積んだ戦艦が沈んだとき（起爆の前。{n} は残り）、pull は起爆のあと推進器が残っているとき、
         allOut は核の戦艦を allOut 隻失ったとき。残りの数（{n}）は台詞の案に足した（仮） */
      logs:{board:['リコ軍曹', '「戦艦から、重水素を抜きました。……あとは、軽い艦です」'],
        descend:[['リコ軍曹', '「移乗、完了。……無人で降ろします」'], ['リコ軍曹', '「敵の護衛艦隊が、鉱山へ回り込んできます！」']],
        armed:['リコ軍曹', '「戦艦、着底を確認。起爆まで、{min}分」'],
        fire:[['リコ軍曹', '「総基地、一つ目の鍵」'], ['本軍', '「二つ目の鍵。……長いあいだ、ご苦労だった」'], ['リコ軍曹', '「戦艦{n}隻、起爆を確認しました」']],
        shatter:['リコ軍曹', '「デナリ、割れました。……推進器の誘導、止まりました」'],
        destroyed:['リコ軍曹', '「最後の推進器、沈黙。……もう誰も、デナリを寄せられません」'],
        thr:['リコ軍曹', '「誘導の推進器を、1基撃破。残り{n}基」'],
        thrAfter:['リコ軍曹','「推進器を撃破。残り{n}基」'],
        lost:['リコ軍曹','「戦艦が1隻……弾頭3発、失われました。残り{n}隻」'],
        allOut:[['リコ軍曹', '「本軍から。『2隻では砕けない。陽動はデナリに取り付いて、東と北の推進器を潰せ』」'], ['リコ軍曹', '「アマゾン残存隊、デナリへ向かいます」']]}},
    /* 勝ち負け（type 'deflect'。battle/sim.js の stepNukes）: 起爆のあと、23:00 の見込み（今の予想点 − 生きている戻せる推進器が stop まで戻す分）が need km 以上と
       決まった時点で勝ち。今の予想点が need を割る（もう届かない）、due 分（18:30）までに起爆できない、戦艦が全部沈む、駐屯隊が全滅で負け */
    /* オートモード（battle/sim.js の autoDenali。ユーザーの依頼 2026-10-28、陽動の形に作り直した）: 第一段階は対空の強い隊から自軍の escort が戦艦の護衛、ほかは戦艦に寄る敵、
       いなければ help（西上守備隊）のうち岩の砲台から gunR より離れた（陽動が引き出した）隊を叩いて左上の陽動を助ける（正面の南からは helpVia を回る）。第二段階は escort2 が戦艦の護衛、ほかは先に鉱山へ行き、鉱山から mineR の中の砲台と敵を払う（いなければ護衛）。起爆のあとは thr の順に戻せる推進器（そばの砲台から）。
       西と西の上は噴射の側なので撃たない。数値は仮（docs/menu.md「第6節の舞台」） */
    auto:{help:'西上守備隊', helpVia:[[-170,300,30],[-190,190,40]], frontZ:200, gunR:90, thr:[...names('東'), ...names('北')], nukeR:30, objR:25, craftR:60, escort:.5, escort2:.5, mineR:40, escortR:7},
    win:{type:'shatter', breakN:3, due:330, text:'戦艦を鉱山へ送りデナリを砕け'},
    /* 友軍。初めは駐屯隊の北側。本軍の戦艦は陽動の段階で正面の後ろへ（上の phases の post）。待つあいだ持ち場から leash 20 の外の敵は追わない（仮。前へ出て道が正面にかからないように）。
       陽動は初めから lane へ向かう */
    allies:[
      {name:BB[0], sub:'本軍 戦艦・巡洋艦・フリゲート（核弾頭を積む。耐久8割）', comp:{bb:3, cl:2, ff:2}, n:7, scale:1.45, pos:[-18,345], alt:0, vis:6, stl:3, leash:20, hurt:.8, nuke:3},
      {name:BB[1], sub:'本軍 戦艦・巡洋艦・フリゲート（核弾頭を積む。耐久8割）', comp:{bb:2, cl:2, ff:2}, n:6, scale:1.45, pos:[18,350], alt:-6, vis:6, stl:3, leash:20, hurt:.8, nuke:3},
      ...ESCORT, ...FEINTS,
    ],
    enemies:[
      ...LINE.flatMap(lineFleet),
      ...SCR.flatMap(screen), ...NORTH,
      ...spear(0,-185,215,-18,8,1,3), ...spear(1,185,205,20,9,1,3), ...S2, ...HAM,
      ...GUNS, ...MINE_GUNS, ...[[18,46],[34,46],[26,38],[26,54]].map((pos,i)=>({name:`宇宙港砲台 ${i+1}`, sub:'共和国が新しく据えた砲台', ...WOS_DATA.denaliGun, shape:'rgun', hp:40, range:90, dmg:2, reload:2, pos, alt:0})), ...THR,
    ],
    /* ドクトリンの型（wos-strategy の案、2026-10-28 に陽動の形へ）。正面の拠点は陰を拠点の後ろにする（shade:'ward'。天体の裏に隠れないように）。
       spare:['bb']: 拠点は戦艦を狙いに行かない（寄られたら砲と W.A.S. は撃つ）。goal の 'nuke' は隊を離れた核を積んだ戦艦（降りている途中か着底）。
       方角守備隊は型 screen（post: 持ち場の中心。say: 陽動が初めて触れたときの台詞）。turns: 合図（ignite）で型と守るものを替える（battle/sim.js の packTurn） */
    packs:[
      /* 仮（#248）: 西・東は対応する守備隊の34%以上が持ち場外か沈没なら、縁2隻と予備2隻を一度だけ配置換え。　壁は残す。lure の18隻には配置換えした艦を加えない。watch 半径7で合図前も3点を回る。 */
      ...LINE.map(([w,x,z,alt,n])=>({doctrine:'rockShield', name:`${w}の拠点`, fleets:[`第${n} 南線護衛 戦闘隊`,`第${n+1} 南線巡洋 戦闘隊`,`第${n+2} 南線揚陸 戦闘隊`], ward:[x,z,alt], shade:'ward', holdR:80, spare:['bb'], watch:{r:7}, ...(w==='中'?{}:{relief:{to:w==='西'?'西上守備隊':'東下守備隊',share:.34,slots:['rim','reserve']}})})),
      ...SCR.map(([w,az,el,ff,c1,c2,mas])=>({doctrine:'screen', name:`${w}守備隊`, fleets:[`第${ff} 護衛警衛 戦闘隊`,`第${c1} 巡洋阻止 戦闘隊`,`第${c2} 巡洋阻止 戦闘隊`,`第${mas} 突撃揚陸 戦闘隊`],
        umbrella:true, ward:w==='西上'?[...names('西の上'), pt(-64,30,30)]:names('東'), post:pt(az,el,58), ...(w==='西上'?{say:['リコ軍曹','「左上の陽動、接触。守りが出てきます」']}:{})})),
      {doctrine:'rockShield', name:'北守備隊', fleets:NORTH.map(o=>o.name), umbrella:true, reinforcement:{share:1/3, groups:[['第16 護衛警衛 戦闘隊','第21 突撃揚陸 戦闘隊'],['第16 護衛警衛 戦闘隊 分隊','第13 巡洋阻止 戦闘隊']]}, post:pt(172,0,48), ward:names('北'), start:'ignite', watch:{r:7}},
      /* 槍1: 待っている戦艦へ、西の下と東の上から。退く先はデナリの北 */
      {doctrine:'spear', name:'槍1', fleets:[...spear(0,0,0,0),...spear(1,0,0,0)].map(o=>o.name), goal:[...BB,'bb'], from:[[-1,-.3,-.5],[1,-.3,.6]], watch:{r:7}, start:60, backTo:[0,-70,0]},
      /* 槍2: 戦艦へ向かい、切り替え後は誘導の推進器を守る */
      {doctrine:'spear', name:'槍2', fleets:S2.map(o=>o.name), goal:['nuke'], from:[[.9,.3,-.6],[-.5,-.8,.8]], watch:{r:7}, start:'descend', backTo:[0,-70,0], turns:[guardThr('allOut','東','北')]},
      /* 霧と鎚: 着底した戦艦を襲い、切り替えまたは起爆後は誘導の推進器を守る */
      {doctrine:'mistHammer', name:'霧と鎚', fleets:HAM.map(o=>o.name), goal:['nuke'], watch:{r:7}, start:'land', turns:[guardThr('allOut','東','北'),guardThr('ignite','北','東')]},
    ],
    events:[
      /* 14:00 に槍1が出る（packs の start:60） */
      {after:60, log:['リコ軍曹', '「正面の両端の陰から、2方向！ 敵が本軍の戦艦へ向かっています」']},
      /* 14:45 になっても第二段階でなければ（遅くとも 15:00） */
      {after:105, unless:'lure', log:['リコ軍曹', '「本軍から。『15:00 に出る』。……もう待てないそうです」']},
      /* 17:30 になっても起爆していなければ（期限は 18:30） */
      {after:270, unless:'fired', log:['リコ軍曹', '「本軍から。『急げ』。18:30 までに、誘導を止めます」']},
    ],
    quick:[
      {name:'第9 前衛巡洋 支隊', sub:'巡洋艦', type:'cl', n:6, scale:1.2, pos:[0,330], alt:0, vis:6, stl:4},
      {name:'第7 砲戦突破 支隊', sub:'戦艦', type:'bb', n:2, scale:1.5, pos:[0,342], alt:0, vis:5, stl:2},
      {name:'第12 沿岸哨戒 支隊', sub:'コルベット', type:'cv', n:9, scale:.73, pos:[-16,330], alt:10, vis:8, stl:9},
      {name:'第18 護送護衛 支隊', sub:'フリゲート', type:'ff', n:8, scale:.82, pos:[16,330], alt:-10, vis:7, stl:7},
      {name:'第24 駆逐突撃 支隊', sub:'駆逐艦', type:'dd', n:6, scale:.91, pos:[0,318], alt:0, vis:6, stl:6},
    ],
    group:{name:'第2 ネオ信濃駐屯 戦区軍', sync:false},
    /* 会話（docs/chapter1.md「第6節」の会話の案。ユーザー決定 2026-10-12・2026-10-23・2026-10-28）。前はデナリの住民の死と、核を積んだ戦艦と陽動の決まるまで。
       勝ちのあとは、かすめて割れ、地球へ落ちるまで（地の文と報道の声と、リン船長の通信だけ。地上の戦闘はしない。地上の絵は出さない、ユーザー決定 2026-10-28）。
       4つ目の要素は会話の後ろに出す絵（battle/cut.js。見本の案A、ユーザー決定 2026-10-28: approach 22:00 近づく、graze 23:00 かすめる、split 割れて地球へ、none で戦場へ戻す）。負けは理由ごと（lost:short・late・sunk・army） */
    talk:{
      before:[
        ['', 'A.E. 45.04.30。フェブルアーリアの防衛から、4日。3日前から、月の向こうに大きな噴射の光が見えていた。'],
        ['リコ軍曹', '偵察隊から、映像が届きました。……デナリの表面に、大型の推進器。数は……12基。噴射は、もう終わっています。'],
        ['リコ軍曹', '居住区の灯は……一つも、点いていません。'],
        ['リコ軍曹', '共和国の放送です。……読み上げます。「デナリの住民は、施設の事故により全員が死亡した」。'],
        ['リコ軍曹', '……中尉。中継を経由して、古い通信の記録が届きました。発信元を照会します。……デナリ管制室です。'],
        ['デナリ管制室（記録）', 'こちらデナリ管制室。……誰か聞いているか。連中が港を閉めた。空気が、止められた。……ユーコンは、行けたか。行けたなら、それでいい。'],
        ['リコ軍曹', '記録は、ここで終わっています。'],
        ['', '「老いぼれ最後の仕事だ」。デナリに残った人は、誰も帰ってこなかった。'],
        ['リコ軍曹', '推進器の向きを照合しました。……デナリは、フェブルアーリアへ向かっています。東と北の推進器が最後に噴けば、総基地に当たります。'],
        ['リコ軍曹', '敵の通信を拾いました。共和国艦隊の司令部です。……「人の住まない岩なら、ただの岩だ」。'],
        ['リコ軍曹', 'もう一つ、傍受です。アルバレス隊は、開発局の命令でローウェルへ戻るみたいです。……あの隊がいないのは、正直、助かります。'],
        ['リコ軍曹', '総基地から。「デナリを砕く」。倉庫に、惑星防衛の弾頭が15発あるそうです。……ただ、運ぶものがありません。'],
        ['リコ軍曹', '艦隊に、ミサイルはありません。あの戦争のあと、宇宙には核の運び手を置かないと決めましたから。'],
        ['本軍', '戦艦5隻で運ぶ。乗員は護衛の艦に移し、戦艦は遠隔で鉱山の底へ降ろす。'],
        ['リコ軍曹', '計算では、3隻着けば砕けます。2隻では、ひびが入るだけ。砕ければ、推進器はつかむものを失います。'],
        ['リコ軍曹', '向こうは、こちらに燃料がないと知っています。まっすぐ来ると読んで、正面を厚くするはずです。……その読みに乗る、とのことです。総基地の艦隊を二つに分けて、方角守備隊を引き剥がします。'],
        ['リコ軍曹', '陽動の燃料は、動けない艦から抜いたものです。'],
        ['本軍', '中尉、戦艦を鉱山まで連れていってくれ。デナリの鉱山を知っているのは、駐屯隊だけだ。'],
        ['リコ軍曹', '了解しました。……駐屯隊、本軍に続きます。'],
        ['', 'A.E. 45.05.02 13:00。北の空に、デナリが見えてきた。フェブルアーリアは後ろの空の、まだ小さな光の点だった。到達まで、10時間。'],
      ],
      win:[
        ['リコ軍曹', '本軍から。「全艦、デナリから離れろ。帰る分の重水素を残せ」。'],
        ['リコ軍曹', '軌道を計算しました。……誘導は止まりましたが、デナリはフェブルアーリアへ、まっすぐです。狙いは反対の端寄り。総基地には当たりません。……外れても、地球をすれすれでかすめます。'],
        ['', '22:00。地球の艦隊はデナリを離れた。南東のフェブルアーリアは、もう空の半分を覆っていた。', '', 'approach'],
        ['リコ軍曹', 'デナリ……総基地を、外れます。'],
        ['', '23:00。デナリは、フェブルアーリアの反対側のふちをかすめた。岩が岩を削り、二つの天体が揺れた。', '', 'graze'],
        ['リコ軍曹', '総基地、無事です。'],
        ['リコ軍曹', '待ってください！ ……軌道を再計算します。……デナリの軌道が、変わりました。三つに割れて、地球へ。79時間後です。', '', 'split'],
        ['リコ軍曹', '迎撃に出られる艦を照会します。……ありません。集めた重水素は、帰り着く分で空です。どこにも、もう残っていません。'],
        ['リコ軍曹', '外すには、さっきの十倍が要ります。……地球の核しか、ありません。'],
        ['リコ軍曹', '総基地から、地球連合政府へ。惑星防衛の核の使用を求める、とのことです。'],
        ['', '三日のあいだに、地上と軌道から核ミサイルが撃ち上げられた。いちばん小さな塊は砕けた。大きな塊は、ひびが入っただけだった。', '', 'none'],
        ['', 'A.E. 45.05.06。06:00 にゴビ砂漠へ、50分後の 06:50 にいちばん大きな塊が地中海のイオニア海へ落ちた。地中海は朝だった。'],
        ['リコ軍曹', '地上の報道です。……シチリア東岸、カラブリア、ギリシャ西岸に、百メートルを超える津波。マルタ、クレタとも、連絡が取れません。'],
        ['リコ軍曹', 'ゴビの衝突で、モンゴルと内モンゴルの町が……。北京でも、窓が割れているそうです。'],
        ['', '上空で使われた核は、大陸の明かりを消した。火事は消せないまま燃え広がり、北半球の空はかすんだ。人々は、来るはずの夏を「核の冬」と呼んだ。'],
        ['白鷺', 'こちら白鷺、地上からです。……みんな生きています。でも、空が暗いです。'],
        ['', 'フェブルアーリアは、まだ使えた。ゆっくりと転がりながら。反対の端にいた分遣隊の艦は溝の中に消えたが、乗員は岩の中へ下がって無事だった。'],
        ['', '報道は、フェブルアーリアを守った艦隊を称えなかった。人々は、空から落ちてきたものの名前だけを覚えた。'],
        ['', '勝った。勝って、負けた。すべてを。'],
        ['', '共和国が、地球の地上への降下作戦を準備している。司令部からの知らせに、中尉は何も言わず、次の地図を開いた。'],
        ['', '地球の病院で、ひとりの老将が目を覚ましていた。アイゼンハウアー大元帥。ナイルから、最後の病院船で運ばれた人だった。地球の反攻は、ここから始まる。'],
      ],
      lose:[
        ['', '戦艦は、鉱山の底に届かなかった。', 'lost:late'],
        ['', 'デナリは、総基地の真上に落ちた。三つのゲートも、その奥の基地も、フェブルアーリアの地図から消えた。', 'lost:late'],
        ['', 'デナリに取り付いた艦は、一隻も戻らなかった。', 'lost:army'],
      ],
    },
    /* 結果の文（仮）。loseBy は負けの理由ごと（late: 18:30 までに起爆できない、sunk: 戦艦が全部沈んだ、short: 予想点が15 km を割った） */
    result:{
      win:'デナリの誘導を止めた。',
      lose:'駐屯隊は全滅した。',
      winLog:['リコ軍曹', '「……誘導、止まりました」'],
      loseLog:['駐屯隊 全滅', 'デナリへ向かう駐屯隊の艦がいなくなった。'],
      loseBy:{late:['18:30 までに誘導を止められなかった。', '誘導を阻止できず', 'デナリは総基地へ向かう。'],
},
    },
  };
})());

// 地上演習の核。キャンペーンには出さない。性能は地形データの地上専用表。
WOS_DATA.operations.push((()=>{
  const unit=(name,kind,x,y,band='ground')=>({name,kind,at:[x,y],band,vis:9,stl:0});
  const sea=(team,type,x,y)=>({name:(team?'共和国 ':'連合 ')+({cv:'高速艇',ff:'高速艇',dd:'イージス艦',cl:'イージス艦'}[type]||WOS_DATA.ships.find(s=>s.id===type).name),kind:'sea',at:[x,y],band:'sea',team,type});
  return {id:'groundExercise2',hidden:true,ground:'exercise2',groundStaticEnemies:true,name:'地上演習（試作）',summary:'歩兵・戦車・占拠の演習',
    brief:'強化歩兵か地上の W.A.S. を拠点の小さな円へ進め、3拠点をすべて占拠する。中立は短時間で占拠。敵の拠点は占拠可能な敵部隊がいない状態で、時間をかけて占拠。両軍がいる間は停止し、離れても進捗は残る。戦車・重強化歩兵などは2隊以上で占拠でき、航空は占拠しない。戦車には重強化歩兵を当てよう。揚陸艦は歩兵と戦車を搭載済み。海岸へ着けて「上陸」を押し、降りた歩兵を拠点へ進めよう。',
    date:'A.E. 44.09.10',start:'08:00',scale:'S',phase:'地上演習',win:{type:'ground',text:'3拠点をすべて占拠せよ'},
    groundHQ:{0:'B',1:'F'},groundSupportSites:['B'],
    groundSortie:{slots:[[8,27],[10,28],[12,27],[19,26],[15,18],[17,25]]},
    groundSites:[{site:'A',owner:null},{site:'B',owner:0},{site:'C',owner:1},{site:'F',owner:1}],
    // groundCargo は固定配備の中隊の定義。海の揚陸艦（駆逐艦の元性能・モデルを仮使用）に初めから載せる。
    groundSea:[sea(0,'dd',12,5),sea(0,'cl',17,4),sea(1,'dd',28,5),sea(1,'cl',33,4),
      {...sea(0,'dd',10,4),name:'連合 揚陸艦（仮）',groundLanding:true,groundCargo:[unit('第7 上陸歩兵中隊','infantry',10,4),unit('第8 上陸戦車中隊','vehicle',10,4)]}], // 艦種・隻数・位置は試作用の仮配置。
    result:{win:'3拠点をすべて占拠した。地上演習を完了。',lose:'自軍の地上演習部隊は全滅した。',winLog:['演習完了','3拠点をすべて占拠した。'],loseLog:['演習失敗','自軍の演習部隊は全滅した。']},
    view:{targetKm:[24,18],dist:230,dir:[0,1,1],max:350},
    quick:[unit('第1 戦車中隊','vehicle',8,27),unit('第2 強化歩兵中隊','infantry',10,28),unit('第3 重強化歩兵中隊','heavyInfantry',12,27),unit('第4 戦闘航空隊','fighter',19,26,'high'),unit('第5 攻撃航空隊','attack',15,18,'low'),unit('第6 陸戦型 W.A.S. 試験隊','was',17,25)],
    enemies:[unit('第1 守備戦車中隊','vehicle',24,21),unit('第2 守備歩兵中隊','infantry',22.5,21),unit('第3 守備歩兵中隊','infantry',41,27)]};
})());

// バイコヌール演習と、その固定配備を案内付きで始めるチュートリアル2。配置と文は仮。
WOS_DATA.operations.push((()=>{
  const unit=(name,kind,x,y,band='ground')=>({name,kind,at:[x,y],band,stance:'evade'});
  const names={inf:'第1 強化歩兵中隊',tank:'第2 主力戦車中隊',heavy:'第3 重強化歩兵中隊',scout:'第4 斥候中隊',air:'第5 攻撃航空隊',aa:'第6 自走対空砲中隊',gun:'第7 自走砲中隊',apc:'第8 装甲兵員輸送車中隊',eng:'第9 工兵中隊',ship:'演習砲撃艦',landing:'演習揚陸艦',cargo:'第10 上陸歩兵中隊'};
  const sea=(name,type,x,y)=>({...unit(name,'sea',x,y,'sea'),type,team:0});
  const mark=(label,x,y)=>({label,at:[x,y],alt:0});
  const row=(section,name,condition,actor,text,extra={})=>({section,name,condition,actor:names[actor],text,targets:['#roster'],marks:[],...extra});
  return {id:'baikonur',requires:'tutorial2',tag:'演習',ground:'baikonur2',npc:{1:{doctrine:'mars',level:'standard'}},
    name:'バイコヌール演習',place:{body:'地球'},date:'A.E. 45.08.20',start:'08:00',scale:'S',phase:'地上演習',reward:300,
    summary:'カスピ海沿岸演習場（広域）。敵の東方本営を占領するか、敵の全戦力を撃破する。',
    threat:'仮想敵10隊（仮）: 強化歩兵4、主力戦車2、自走砲1、自走対空砲1、斥候1、戦闘機1。共和国の指揮官が拠点へ部隊を動かす。',brief:'案内なしの広域地上演習です。北幹線橋 C・中央渡河地 D・河口橋 H の3経路から進み、敵の東方本営 F の占領、または敵の全戦力の撃破で勝利です。自軍全滅で敗北です。',
    win:{type:'groundHQ',text:'敵の本営（東方本営）を占領、または敵の全戦力を撃破せよ'},
    groundTutorial:{name:'チュートリアル2',tag:'チュートリアル',requires:'denaliBreak',forces:'fixed',reward:100,groundDrill:true,npc:null,ground:'exercise2',
      groundHQ:{0:'B',1:'F'},groundSupportSites:['B','C','F'],view:{targetKm:[10,28],dist:100,dir:[0,1,.65],max:350},
      groundSea:[sea(names.ship,'cl',17,4),{...sea(names.landing,'dd',12,5),groundLanding:true,groundCargo:[unit(names.cargo,'infantry',12,5)]}],
      quick:[unit(names.inf,'infantry',7,27),unit(names.tank,'vehicle',11,25),unit(names.heavy,'heavyInfantry',17,25),unit(names.scout,'scout',24.5,29),unit(names.air,'attack',29,20,'high'),unit(names.aa,'mobileAA',33,18),unit(names.gun,'artillery',13,19),unit(names.apc,'apc',9,29),unit(names.eng,'engineer',24,12)],
      enemies:[unit('仮想敵 歩兵','infantry',14,25),unit('仮想敵 戦車','vehicle',20,25),unit('仮想敵 斥候','scout',41,27),unit('仮想敵 航空','fighter',33,17,'low')],
      summary:'リコ軍曹の案内で、地上・航空・海岸・補給と士気の操作を26手順で確かめる。敵は攻撃しない。',
      threat:'仮想敵は全手順・とばした後も攻撃しない。',brief:'リコ軍曹の案内に沿って、10項目の訓練を順に終えてください。編成は固定です。自軍に W.A.S. は配備されません。勝利は全手順の完了、敗北は自軍全滅です。案内をとばした場合は、西方集落の占拠で演習完了です。',
      win:{type:'groundDrill',text:'リコ軍曹の案内に沿って、補給と士気まで全手順を終える'},
      groundSites:[{site:'A',owner:null}],
      result:{win:'チュートリアル2を完了した。',lose:'演習部隊は全滅した。',winLog:['リコ軍曹','「全手順の完了、確認しました」'],loseLog:['リコ軍曹','「演習を終了します」']}},
    groundHQ:{0:'A',1:'F'},groundSupportSites:['B','E','G','I'],
    groundSites:[{site:'A',owner:0},{site:'B',owner:0},{site:'C',owner:null},{site:'D',owner:null},{site:'E',owner:1},{site:'F',owner:1},{site:'G',owner:0},{site:'H',owner:null},{site:'I',owner:1}],
    view:{targetKm:[12,54],dist:145,dir:[0,1,.65],max:650},
    groundScale:'division',
    // W.A.S. は第二章第5節クリアまで解放しない（ユーザー決定 2026-12-12）。初期部隊の W.A.S. 中隊も出撃画面で外れる。
    groundSortie:{site:'A',radiusKm:4,supplyBase:95,bannedKinds:['was']}, // 半径4km・補給の基本95は仮（#522）。格子間隔1.5km、最大8kmまで広げる。
    // 試遊用の編成（docs/menu.md「試遊用の編成」。中身は仮）: 第二章第1節より前、研究の前。クイック出撃と同じ11中隊。
    testForces:{name:'試遊旅団（演習）',note:'第二章 第1節の前の想定　研究の前・W.A.S. なし',battalions:[
      [['infantry',4],['infantry',4],['artillery',4],['engineer',4]],
      [['vehicle',4],['heavyInfantry',4],['apc',4],['supply',4]],
      [['scout',4],['mobileAA',4],['attack',1]]]},
    // 広域演習専用の仮配備。チュートリアル2は地形・本営・海上を含め従来配置を保持。
    quick:[unit(names.inf,'infantry',9,55),unit(names.tank,'vehicle',12,56),unit(names.heavy,'heavyInfantry',11,58),unit(names.scout,'scout',13,55),unit(names.air,'attack',10,54,'high'),unit(names.aa,'mobileAA',8,57),unit(names.gun,'artillery',9,58),unit(names.apc,'apc',10,55.5),unit(names.eng,'engineer',11,54),unit('第11 強化歩兵中隊','infantry',8,54),unit('第12 補給中隊','supply',10,57)],
    groundSea:[sea(names.ship,'cl',23,12),{...sea(names.landing,'dd',23,14),groundLanding:true,groundCargo:[unit(names.cargo,'infantry',23,14)]}],
    enemies:[unit('仮想敵 歩兵','infantry',68,43),unit('仮想敵 戦車','vehicle',70,45),
      unit('仮想敵 第2歩兵','infantry',84,55),unit('仮想敵 第3歩兵','infantry',86,57),unit('仮想敵 第4歩兵','infantry',75,21),
      unit('仮想敵 第2戦車','vehicle',87,54),unit('仮想敵 自走砲','artillery',88,56),unit('仮想敵 対空','mobileAA',85,56),
      unit('仮想敵 斥候','scout',68,46),unit('仮想敵 航空','fighter',84,57,'low')].map(f=>({...f,stance:'engage'})),
    tutorial:[
      row(1,'① 部隊を選ぶ','groundSelect','inf','少佐、演習場との照合が済みました。リコ軍曹です。……地上の手順を一つずつ確かめます。まず、右下の「第1 強化歩兵中隊」を選んでください。'),
      row(1,'① 地上を移動','groundMove','inf','選択、確認しました。地上では地形に沿って進みます。金色の輪「移動」をクリックして、第1 強化歩兵中隊を動かしてください。',{marks:[mark('移動',7,25)]}),
      row(2,'② 地形と視界','groundMove','inf','川や建物で視線が遮られ、沼地では足が遅くなります。道を確認します……。第1 強化歩兵中隊を「地形」の輪へ進め、低地の沼を渡ってください。見えない仮想敵は、味方の視界に入るまで表示されません。',{marks:[mark('地形',9,22.5)]}),
      row(3,'③ 強化歩兵で占拠','groundCapture','inf','西方集落、占拠の訓練です。第1 強化歩兵中隊を「占拠」の輪へ進めてください。ここは中立の集落です。小さな円の中で少し待つと占拠できます。戦車や重強化歩兵などは、2隊そろうと占拠できます。',{site:'A',marks:[mark('占拠',7,29)]}),
      row(4,'④ 戦車と歩兵','groundAttack','tank','兵科の相性を照合しました。主力戦車は歩兵に有効です。第2 主力戦車中隊を選び、「仮想敵 歩兵」をクリックし、出た小さなメニューで「攻撃」を選んでください。撃破まで待ちます。',{target:'仮想敵 歩兵',marks:[mark('歩兵',14,25)]}),
      row(4,'④ 重強化歩兵と戦車','groundAttack','heavy','次は対戦車です。重強化歩兵は戦車に有効です。第3 重強化歩兵中隊を選び、「仮想敵 戦車」をクリックし、出た小さなメニューで「攻撃」を選んでください。撃破まで待ちます。',{target:'仮想敵 戦車',marks:[mark('戦車',20,25)]}),
      row(5,'⑤ 斥候の視界','groundSight','scout','東側に未確認の反応です。斥候は遠くまで見渡せます。第4 斥候中隊を選び、「偵察」の輪へ進めてください。この中隊の視界で仮想敵を確認します。',{target:'仮想敵 斥候',marks:[mark('偵察',38,27)]}),
      row(6,'⑥ 低高度へ','groundBand','air','仮想敵は引き続き攻撃しません。第5 攻撃航空隊を選び、下の命令の「高度」を押して「低」にしてください。切り替えには5秒かかります。攻撃機は低高度で対地・対艦10km、対空15kmです。射程は仮値です。接敵しても飛行を続けます。',{band:'low',targets:['#groundBandToggle']}),
      row(6,'⑥ 高高度へ','groundBand','air','低高度への到着、確認しました。同じ航空隊で、もう一度「高度」を押して「高」にしてください。この攻撃機は高高度で対地攻撃できません。戦闘機は仮に対空2kmで旋回追尾します。別兵科の支援機は高高度で地点・範囲を指定すると自動進入し、無誘導で爆弾を投下します。',{band:'high',targets:['#groundBandToggle']}),
      row(6,'⑥ 自動対空','groundAutoAA','aa','対空の反応を照合します。第6 自走対空砲中隊を選んでください。航空機以外の対空装備は、発見済みの航空目標を射程と射線に応じて自動迎撃します。「命令優先」でも移動や地上への命令を続けながら迎撃します。ここでは「仮想敵 航空」の撃破まで待ちます。',{target:'仮想敵 航空',marks:[mark('対空',33,17)]}),
      row(7,'⑦ 地点攻撃','groundStrike','gun','第7 自走砲中隊を選び、「地点攻撃」で「砲撃」の輪を中心に指定し、もう一度クリックして散布半径を決めてください。横の1〜30は各隊の斉射回数です。残存車両が各1発を撃ち、飛翔時間は距離と弾道で変わります。爆風は指定円の外にも届きます。ロケットは仮に1両6発を0.25秒間隔で連射し、最後の発射後30秒で再装填します。',{marks:[mark('砲撃',17,17)],targets:['#groundStrike']}),
      row(8,'⑧ 輸送車へ搭乗','groundBoard','inf','輸送の手順です。第1 強化歩兵中隊を選び、下の「搭乗」を押して「第8 装甲兵員輸送車中隊」をクリックしてください。歩兵が車まで歩いて乗ります。',{target:names.apc,targets:['#groundBoard']}),
      row(8,'⑧ 輸送して移動','groundMove','apc','搭乗、確認しました。第8 装甲兵員輸送車中隊を選び、「輸送」の輪へ動かしてください。中の歩兵も一緒に移動します。',{marks:[mark('輸送',13,29)]}),
      row(8,'⑧ 輸送車から降車','groundUnload','apc','輸送車、到着しました。そのまま下の「降車」を押してください。歩兵が通れる隣の地面へ降ります。',{targets:['#groundUnload']}),
      row(8,'⑧ 工兵で架橋','groundBridge','eng','東の細い分流で、架橋の訓練です。第9 工兵中隊を選び、下の「架橋」を押して「架橋」の輪をクリックしてください。川岸へ着いてから20秒で完成します。広い本流には架けられません。',{marks:[mark('架橋',23.6,10.95)],targets:['#groundBridge']}),
      row(9,'⑨ 海の艦を動かす','groundMove','ship','海岸の訓練区画へ移ります。演習砲撃艦を選び、「航行」の輪へ動かしてください。海の艦は海面だけを進みます。海上の戦闘艦は高速艇・イージス艦・大型主砲中心の戦艦に整理し、揚陸艦は別扱いです。宇宙の艦種は変わりません。',{marks:[mark('航行',17,6)]}),
      row(9,'⑨ 艦砲の地点攻撃','groundStrike','ship','演習砲撃艦で「地点攻撃」を押し、「艦砲」の輪で始点と終点、次に幅を指定してください。飛翔時間は距離と弾道で変わり、艦砲も味方に当たります。直射は地平線と射線で制限されます。陸へも海面へも、弾道が通れば間接射撃できます。',{marks:[mark('艦砲',17,10)],targets:['#groundStrike']}),
      row(9,'⑨ 揚陸艦を海岸へ','groundMove','landing','演習揚陸艦には第10 上陸歩兵中隊が乗っています。演習揚陸艦を選び、「海岸」の輪へ動かしてください。岸に接する場所まで寄せます。',{marks:[mark('海岸',12.2,7.4)],coast:true}),
      row(9,'⑨ 歩兵を上陸','groundLand','landing','海岸への接岸、確認しました。演習揚陸艦を選んだまま、下の「上陸」を押してください。10秒で歩兵が浜へ降ります。上陸中は被弾が増えます。……次は本営と補給の区画へ進みます。',{targets:['#groundLand']}),
      row(10,'⑩ 本営から配置','groundSupplyDeploy','inf','補給区画を用意しました。北橋が本営です。専用の第11 補給訓練歩兵中隊を本営内に配置し、「作戦開始」を押してください。',{actor:'第11 補給訓練歩兵中隊',targets:['#deployGo']}),
      row(10,'⑩ 道路で補充','groundSupplyRoad','inf','本営からつながる道で補充します。第11 補給訓練歩兵中隊を「補充」の輪へ進めてください。士気は味方の道と拠点で100%、その外では80%まで回復します。',{actor:'第11 補給訓練歩兵中隊',marks:[mark('補充',18.5,29.5)]}),
      row(10,'⑩ 道路を奪還','groundSupplyRecapture','inf','訓練敵が道路を占領しました。敵が去っても補給は切れたままです。「奪還」の輪へ進め、5秒で道を取り戻してください。',{actor:'第11 補給訓練歩兵中隊',marks:[mark('奪還',16,29.857)]}),
      row(10,'⑩ 競合の先も半速','groundSupplyHalf','inf','道路の競合を照合します……。第11 補給訓練歩兵中隊を「競合」の輪へ進めてください。補充はその先へも半分の速さで流れます。',{actor:'第11 補給訓練歩兵中隊',marks:[mark('競合',18.5,29.5)]}),
      row(10,'⑩ 補給を集中','groundSupplyGive','inf','道路外では、近くの補給中隊が残量8割未満の隊へ自動で補給します。第12 補給中隊を選び、「補給」を押して第11 補給訓練歩兵中隊を指定してください。選んだ1隊に補給を集中できます。',{actor:'第12 補給中隊',target:'第11 補給訓練歩兵中隊',targets:['#groundSupply']}),
      row(10,'⑩ 士気と敗走','groundSupplyRout','inf','敵の射撃を使わず、士気が尽きた状態を再現します。第11 補給訓練歩兵中隊を「敗走」の輪へ動かしてください。士気が尽きると、操作を受け付けず最寄りの味方へ逃げ続けます。',{actor:'第11 補給訓練歩兵中隊',marks:[mark('敗走',15,26)]}),
      row(10,'⑩ 味方の道で再集結','groundSupplyRally','inf','敗走先へ着きました。移動と搭乗だけ操作できます。「回復」の輪へ進め、味方の道で士気30まで回復してください。',{actor:'第11 補給訓練歩兵中隊',marks:[mark('回復',18.5,29.5)]})
    ],
    talk:{before:[['リコ軍曹','カスピ海沿岸の演習場へ到着しました。少佐、中央アジアの新兵と訓練を始めます。']],win:[['リコ軍曹','演習完了、確認しました。……少佐、次の配属に備えてください。']]},
    result:{win:'バイコヌール演習を完了した。',lose:'演習部隊は全滅した。',winLog:['リコ軍曹','「演習完了、確認しました」'],loseLog:['リコ軍曹','「自軍の反応、ありません。……演習を終了します」']}
  };
})());

// 台本の検証用。時刻・隊数・位置は仮。dbg.free の演習一覧からだけ開く。
WOS_DATA.operations.push((()=>{
  const base=WOS_DATA.operations.find(o=>o.id==='groundExercise2');
  const unit=(name,kind,at)=>({name,kind,at,band:'ground'});
  return {id:'groundScriptTest',hidden:true,debug:true,ground:'exercise2',forces:'fixed',name:'地上台本の演習（仮）',
    summary:'本営防衛・増援・空挺降下の検証',brief:'本営 B を守る。60秒に東から増援、100秒に西への降下予告、120秒に降下。時刻はゲーム秒。',
    date:base.date,start:base.start,scale:base.scale,phase:'台本の演習',view:base.view,
    groundHQ:{0:'B',1:'F'},groundSites:base.groundSites.map(s=>({...s})),
    quick:base.quick.map(u=>({...u,at:[...u.at]})),enemies:base.enemies.map(u=>({...u,at:[...u.at]})),
    npc:{1:{doctrine:'mars',level:'standard'}},
    win:{type:'groundHQ',text:'本営 B を300秒守る、または敵を全滅させる'},
    result:{win:'地上台本の演習を完了した。',lose:'本営を失うか、自軍が全滅した。',winLog:['演習管制','地上台本の演習を完了。'],loseLog:['演習管制','地上台本の演習は失敗。']},
    groundScript:{objective:'本営 B を300秒守る、または敵を全滅させる',loseText:'本営 B を失うか全滅で敗北',
      win:{any:[{hold:{site:'B',team:0,until:300}},{wiped:1}]},lose:{any:[{lost:'B',team:0},{wiped:0}]},
      events:[
        {id:'east',when:{at:60},do:[{spawn:{team:1,via:'edge',units:[unit('増援 歩兵中隊','infantry',[47,26]),unit('増援 戦車中隊','vehicle',[47,28])]}},{say:['演習管制','敵の増援、東から']}]},
        {id:'drop',when:{at:100},do:[{spawn:{team:1,via:'air',warnSec:20,descentSec:10,units:[unit('降下 第1歩兵中隊','infantry',[4,27]),unit('降下 第2歩兵中隊','infantry',[5,28])]}},{say:['演習管制','本営 B の西へ敵が降下する。あと20秒。']}]}
      ]}
  };
})());

// 輸送・上陸・東分流の架橋を試す隠し演習。隊数・配備・600秒は仮。
WOS_DATA.operations.push((()=>{
  const base=WOS_DATA.operations.find(o=>o.id==='groundExercise2');
  const unit=(name,kind,at)=>({name,kind,at,band:'ground'});
  return {id:'groundLiftExercise',hidden:true,debug:true,ground:'exercise2',forces:'fixed',npcLift:true,
    name:'渡河と上陸の防衛演習（仮）',summary:'東分流の架橋と海からの上陸に対する本営防衛',
    brief:'演習港 H を600秒守るか、敵の全戦力を撃破してください。敵の工兵は東の分流、揚陸艦は西の葦原 D 側から進みます。隊数と配備は仮です。',
    date:base.date,start:base.start,scale:base.scale,phase:'渡河・上陸演習',view:{targetKm:[24,13],dist:170,dir:[0,1,1],max:350},
    groundHQ:{0:'H',1:'D'},groundSupportSites:['H','D'],groundSites:[{site:'D',owner:1},{site:'H',owner:0},{site:'G',owner:null}],
    npc:{1:{doctrine:'earth',level:'standard'}},
    quick:[unit('第1 守備歩兵中隊','infantry',[40,10]),unit('第2 守備戦車中隊','vehicle',[41,10]),unit('第3 重強化歩兵中隊','heavyInfantry',[39,10])],
    enemies:[unit('仮想敵 工兵中隊','engineer',[24.2,10]),unit('仮想敵 第1歩兵中隊','infantry',[24,10]),
      unit('仮想敵 第2歩兵中隊','infantry',[24.4,10]),unit('仮想敵 第3歩兵中隊','infantry',[24.6,10]),
      unit('仮想敵 第1戦車中隊','vehicle',[24.1,10.2]),unit('仮想敵 第2戦車中隊','vehicle',[24.5,10.2]),
      unit('仮想敵 輸送車中隊','apc',[24.3,9.8]),unit('仮想敵 補給中隊','supply',[24.7,9.8])],
    groundSea:[{name:'仮想敵 揚陸艦',kind:'sea',type:'dd',band:'sea',team:1,at:[40,4],groundLanding:true,
      groundCargo:[unit('仮想敵 上陸歩兵中隊','infantry',[40,4]),unit('仮想敵 上陸戦車中隊','vehicle',[40,4])]}],
    win:{type:'groundHQ',text:'敵の渡河と上陸から演習港 H を守る'},
    result:{win:'演習港 H の防衛演習を完了した。',lose:'演習港 H を失うか、自軍が全滅した。',winLog:['演習管制','防衛演習、完了。'],loseLog:['演習管制','防衛演習は失敗。']},
    groundScript:{objective:'敵の渡河と上陸から演習港 H を守る',loseText:'演習港 H を失うか全滅で敗北',
      win:{any:[{hold:{site:'H',team:0,until:600}},{wiped:1}]},lose:{any:[{lost:'H',team:0},{wiped:0}]},
      events:[{id:'enemyBridge',when:{flag:'npcBridgeStarted'},do:[{say:['演習管制','東の分流で、敵の工兵が架橋を開始。']}]}]}
  };
})());

// 第二章 第1節「ホルムズ撤退」。クウェート南部での遅滞防御戦（ドバイ撤退船団がシュアイバ港へ入り切る時刻まで港 A を守る）。
WOS_DATA.operations.push((()=>{
  const unit=(name,kind,x,y,band='ground',extra={})=>({name,kind,at:[x,y],band,stance:'engage',...extra});
  const enemy=(name,kind,x,y,band='ground',extra={})=>unit('共和国 '+name,kind,x,y,band,extra);
  const coastApproach={path:[[86,-12],[83,2],[81.62,7.31]]};
  const flankApproach={path:[[40,-8],[41.5,4],[42.92,16.11]]};
  const convoyStart=1200,holdUntil=1440;
  return {
    id:'gulfWar3',chapter:'第二章 第1節',chapterTitle:'重力',requires:'tutorial2',
    forces:'fixed',stage:0,ground:'kuwaitSouth',
    name:'ホルムズ撤退',place:{body:'地球'},date:'A.E. 45.09.08',start:'06:00',scale:'M',phase:'遅滞防御',reward:450,
    summary:'ホルムズ海峡・シナイ半島への第2回降下を受け、ドバイから海路撤退する湾岸守備隊の船団最後尾が翌06:00にシュアイバ沖通過点（仮）を通過するまで、崩れかけたクウェート南部前線で遅滞戦を行う。',
    threat:'敵情推定は、40号線を北上する主攻と、サバ・アル・アハマド南東道路を進む助攻。国境外から後続梯団進出のおそれ（規模・時期不明）。',
    brief:'40号線と30号線の分岐に集結した8個中隊をもって、アッ・ズール前面にて敵主攻を遅滞せよ。南西からの迂回には機動予備で対処し、前線喪失時は第二線へ後退せよ。翌06:00に撤退船団の最後尾がシュアイバ沖通過点（仮）を通過するまで敵を遅滞せよ。突破されても部隊は港 A・北方道路より逃げ切れる。',
    groundHQ:{0:'A',1:'H'},groundSupportSites:['A','B','C'],
    groundSites:[
      {site:'A',owner:0,captureSec:20},{site:'B',owner:0,captureSec:20},{site:'C',owner:0,captureSec:20},{site:'D',owner:0,captureSec:20},
      {site:'E',owner:0},{site:'F',owner:0},{site:'G',owner:1},{site:'H',owner:1}
    ],
    groundForces:[
      {id:'guardF',team:0,name:'アッ・ズール守備隊',echelon:'battalion',troops:400,respawn:false},
      {id:'guardD',team:0,name:'サバ・アル・アハマド守備隊',echelon:'battalion',troops:400,respawn:false},
      {id:'guardE',team:0,name:'アル・ワフラ守備隊',echelon:'battalion',troops:200,respawn:false},
      {id:'guardC',team:0,name:'ミナー・アブドラ守備隊',echelon:'battalion',troops:600,respawn:false},
      {id:'guardA',team:0,name:'シュアイバ港守備隊',echelon:'battalion',troops:200,respawn:false},
      {id:'gulfAirDef',team:0,name:'湾岸防空',echelon:'battalion',troops:400,respawn:false},
      {id:'enemyMain',team:1,name:'敵主攻（40号線）',echelon:'brigade',troops:2000,maxOnBoard:6,respawnDelaySec:30,approach:coastApproach},
      {id:'enemySub',team:1,name:'敵助攻（サバ南東）',echelon:'battalion',troops:1000,maxOnBoard:3,respawnDelaySec:30,approach:coastApproach},
      {id:'enemyFollow',team:1,name:'敵後続梯団',echelon:'brigade',troops:1500,maxOnBoardAt:[[75,2],[450,4],[600,5]],respawnDelaySec:30,approach:coastApproach},
      {id:'enemyFlank',team:1,name:'敵迂回隊',echelon:'battalion',troops:1000,maxOnBoardAt:[[255,2],[680,3]],respawnDelaySec:30,approach:flankApproach},
      {id:'wasGuard',team:1,name:'陸戦W.A.S.・親衛隊',echelon:'battalion',troops:800,maxOnBoardAt:[[780,4]],respawnDelaySec:30,approach:coastApproach}
    ],
    view:{targetKm:[58,38],dist:235,dir:[0,1,.75],max:650},
    npc:{
      0:{side:'ally',doctrine:'earth',level:'standard',fixedHold:true,intent:{type:'hold',zones:['F','D','E','C','A']}},
      1:{doctrine:'mars',level:'hard',intent:{type:'seize',zones:['F','E','D']},axes:[
        {id:'north',stage:'E',targets:['E','B','A'],via:[[39.5,22.18],[28.91,29.75],[26.12,51.14],[39.0,56.8],[47.0,66.34]]},
        {id:'center',stage:'D',targets:['D','C','A'],via:[[47.27,38.69],[54.77,54.64]]},
        {id:'coast',stage:'F',targets:['F','C','A'],via:[[69.23,36.6],[63.68,48.86],[60.87,52.23]]}
      ]}
    },
    quick:[
      unit('第1 強化歩兵中隊','infantry',60.5,49.5),
      unit('第2 強化歩兵中隊','infantry',60.7,48.6),
      unit('第3 重強化歩兵中隊','heavyInfantry',61.8,48.3),
      unit('第4 主力戦車中隊','vehicle',62.7,47.8),
      unit('第5 装甲兵員輸送車中隊','apc',62.8,48.8),
      unit('第6 斥候中隊','scout',61.1,47.6),
      unit('第7 自走砲中隊','artillery',60.5,50.4),
      unit('第1 支援攻撃航空隊','attack',63.4,49.5,'low',{groundAirborneAtStart:true})
    ],
    groundAllies:[
      unit('守備第1 強化歩兵中隊','infantry',70.51,30.0,'ground',{platoons:3,groundHoldSite:'F',force:'guardF'}),
      unit('守備第2 重強化歩兵中隊','heavyInfantry',70.97,30.84,'ground',{platoons:3,groundHoldSite:'F',force:'guardF'}),
      unit('守備第3 強化歩兵中隊','infantry',47.3,38.69,'ground',{platoons:2,groundHoldSite:'D',force:'guardD'}),
      unit('守備第4 主力戦車中隊','vehicle',48.21,39.0,'ground',{platoons:2,groundHoldSite:'D',force:'guardD'}),
      unit('守備第5 強化歩兵中隊','infantry',42.92,16.11,'ground',{platoons:2,groundHoldSite:'E',force:'guardE'}),
      unit('守備第6 自走砲中隊','artillery',57.48,56.49,'ground',{platoons:3,groundHoldSite:'C',force:'guardC'}),
      unit('守備第7 強化歩兵中隊','infantry',58.4,56.1,'ground',{platoons:4,groundHoldSite:'C',force:'guardC'}),
      unit('守備第8 港湾防衛中隊','heavyInfantry',55.8,64.0,'ground',{platoons:4,groundHoldSite:'A',force:'guardA'}),
      // 2026-12-07 ユーザー決定: C に自走対空砲、操作できない友軍の戦闘機2隊（数・位置は仮）
      unit('守備第9 自走対空砲中隊','mobileAA',59.03,56.88,'ground',{platoons:2,groundHoldSite:'C',force:'guardC'}),
      unit('湾岸防空 第1 戦闘航空隊','fighter',56.4,64.0,'low',{groundAirborneAtStart:true,force:'gulfAirDef'}),
      unit('湾岸防空 第2 戦闘航空隊','fighter',58.4,56.1,'low',{groundAirborneAtStart:true,force:'gulfAirDef'})
    ],
    groundConvoy:{
      startSec:convoyStart,durationSec:273,
      route:[[106.0,-2.0],[102.0,12.0],[97.5,28.0],[92.5,46.0],[88.5,62.0],[87.8,65.0],[85.0,76.5]],
      ships:[
        {type:'cl',name:'護衛軽巡 アル・アハマディ',offsetKm:[-0.5,2.0]},
        {type:'tr',name:'ドバイ輸送船 第1番船',offsetKm:[-0.25,1.0]},
        {type:'tr',name:'ドバイ輸送船 第2番船',offsetKm:[0,0]},
        {type:'tr',name:'ドバイ輸送船 第3番船',offsetKm:[0.25,-1.0]},
        {type:'ff',name:'護衛フリゲート ジュベル・アリ',offsetKm:[0.5,-2.0]}
      ]
    },
    // 仮。北は盤外のクウェート市・シュワイフ港方面。時刻は作戦開始からの秒数。
    groundSeaTraffic:[
      {name:'クウェート撤退 北上船団',startSec:20,everySec:240,untilSec:holdUntil,durationSec:130,
        route:[[124,-18],[110,10],[101,31],[93,56],[86,80],[92,85]],
        ships:[
          {type:'cl',name:'護衛軽巡',offsetKm:[0,4]},
          {type:'tr',name:'輸送船 第1番船',offsetKm:[-1.4,1.5]},
          {type:'tr',name:'輸送船 第2番船',offsetKm:[1.1,-.9]},
          {type:'tr',name:'輸送船 第3番船',offsetKm:[0,-3.6]}
        ]},
      {name:'クウェート撤退 南下船団',startSec:105,everySec:240,untilSec:holdUntil,durationSec:130,
        route:[[98,85],[92,80],[99,56],[107,31],[116,10],[130,-18]],
        ships:[
          {type:'ff',name:'護衛フリゲート',offsetKm:[1,-5.5]},
          {type:'tr',name:'輸送船 第1番船',offsetKm:[0,-3.6]},
          {type:'tr',name:'輸送船 第2番船',offsetKm:[1.1,-.9]},
          {type:'tr',name:'輸送船 第3番船',offsetKm:[-1.4,1.5]},
          {type:'tr',name:'輸送船 第4番船',offsetKm:[0,4]}
        ]}
    ],
    enemies:[
      enemy('先遣第1 歩兵中隊','infantry',72.2,23.8,'ground',{force:'enemyMain'}),
      enemy('先遣第2 戦車中隊','vehicle',73.0,23.2,'ground',{force:'enemyMain'}),
      enemy('先遣第3 重歩兵中隊','heavyInfantry',71.2,23.6,'ground',{force:'enemyMain'}),
      enemy('先遣第4 歩兵中隊','infantry',57.5,27.5,'ground',{force:'enemySub'}),
      enemy('先遣第5 歩兵中隊','infantry',58.4,26.8,'ground',{force:'enemySub'}),
      enemy('先遣第1 斥候中隊','scout',56.6,28.0,'ground',{force:'enemySub'}),
      enemy('先遣第6 突撃中隊','mechanicalAssault',59.2,26.2,'ground',{force:'enemySub'}),
      enemy('国境第4 歩兵中隊','infantry',72.8,22.0,'ground',{force:'enemyMain'}),
      enemy('国境第5 戦車中隊','vehicle',73.6,21.4,'ground',{force:'enemyMain'}),
      enemy('国境第6 自走砲中隊','artillery',74.2,20.6,'ground',{force:'enemyMain'}),
      enemy('国境第7 対空砲中隊','mobileAA',71.8,22.2,'ground',{force:'enemyMain'}),
      enemy('湾岸第1 戦闘航空隊','fighter',75.0,20.0,'low',{force:'enemyMain'})
    ],
    groundScript:{
      objective:'翌06:00に撤退船団の最後尾がシュアイバ沖通過点（仮）を通過するまで敵を遅滞せよ。突破されても部隊は港 A・北方道路より逃げ切れる',
      goalShort:'船団の通過まで敵を遅らせる',
      loseText:'港（A）陥落 または 自軍全滅で敗北',
      win:{hold:{site:'A',team:0,until:holdUntil,label:'通過期限 09.09 06:00'}},
      lose:{any:[{lost:'A',team:0},{playerWiped:true}]},
      events:[
        {id:'wave1',when:{at:75},do:[
          {forceSurge:{force:'enemyFollow',approach:coastApproach,units:[
            enemy('第2梯団 歩兵中隊','infantry',86,-12,'ground'),
            enemy('第2梯団 歩兵第2中隊','infantry',85.6,-13.0,'ground'),
            enemy('第2梯団 重歩兵中隊','heavyInfantry',86.3,-14.1,'ground')
          ]}},
          {say:['リコ軍曹','南の国境外に機械化部隊の反応。ズールへ向かう後続みたいです。']}
        ]},
        {id:'flank',when:{at:255},do:[
          {forceSurge:{force:'enemyFlank',approach:flankApproach,units:[
            enemy('迂回第1 歩兵中隊','infantry',40,-8,'ground'),
            enemy('迂回第2 戦車中隊','vehicle',40.4,-9.0,'ground'),
            enemy('迂回第3 重歩兵中隊','heavyInfantry',39.7,-10.1,'ground'),
            enemy('迂回第4 突撃中隊','mechanicalAssault',40.2,-11.2,'ground')
          ]}},
          {say:['リコ軍曹','南西の国境外に敵影。アル・ワフラの農園を経て、こちらの背後に回る構えのようです。']}
        ]},
        {id:'blockFlank',when:{at:270},do:[
          {say:['中東方面司令部','機動予備をサバ・アル・アハマドへ進出させ、306号線を閉塞せよ。アル・ワフラ守備隊は農園にて敵を遅滞せよ。']}
        ]},
        {id:'wave2',when:{at:450},do:[
          {forceSurge:{force:'enemyFollow',approach:coastApproach,units:[
            enemy('第3梯団 戦車中隊','vehicle',86,-12,'ground'),
            enemy('第3梯団 自走砲中隊','artillery',85.6,-13.0,'ground'),
            enemy('第3梯団 歩兵中隊','infantry',86.3,-14.1,'ground'),
            enemy('湾岸第2 戦闘航空隊','fighter',85.8,-15.2,'low')
          ]}},
          {say:['リコ軍曹','南の国境外に新たな縦隊。40号線の敵主攻に合流するようです。']}
        ]},
        {id:'wave3',when:{at:600},do:[
          {forceSurge:{force:'enemyFollow',rushQueue:true,approach:coastApproach,units:[
            enemy('湾岸第1 攻撃航空隊','attack',86,-12,'low'),
            enemy('第4梯団 戦車中隊','vehicle',85.6,-13.0,'ground'),
            enemy('第4梯団 重歩兵中隊','heavyInfantry',86.3,-14.1,'ground'),
            enemy('第4梯団 自走砲中隊','artillery',85.8,-15.2,'ground'),
            enemy('第4梯団 歩兵第2中隊','infantry',86.2,-16.3,'ground'),
            enemy('第4梯団 歩兵中隊','infantry',85.7,-17.4,'ground')
          ]}},
          {say:['リコ軍曹','南の国境外に後続部隊。照合しました。戦車と自走砲を確認しました。']}
        ]},
        {id:'flankReserve',when:{at:680},do:[
          {forceSurge:{force:'enemyFlank',rushQueue:true,approach:flankApproach,units:[
            enemy('迂回予備 歩兵第2中隊','infantry',40,-8,'ground'),
            enemy('迂回予備 重歩兵中隊','heavyInfantry',40.4,-9,'ground'),
            enemy('迂回予備 自走砲中隊','artillery',39.7,-10.1,'ground'),
            enemy('迂回予備 補給中隊','supply',40.2,-11.2,'ground'),
            enemy('迂回予備 歩兵中隊','infantry',39.9,-12.3,'ground')
          ]}}
        ]},
        {id:'secondLine',when:{all:[{lost:'F',team:0},{not:{flag:'outerDefense'}}]},do:[
          {intent:{team:0,type:'hold',zones:['D','E','C','A'],posts:{F:'C'}}},
          {say:['中東方面司令部','アッ・ズールを放棄する。守備隊はミナー・アブドラへ後退せよ。大隊前衛はアリー・サバーフ市街、機動予備はアハマディ丘陵を確保せよ。']}
        ]},
        {id:'wasClimax',when:{at:780},do:[
          {forceSurge:{force:'wasGuard',approach:coastApproach,units:[
            enemy('第1 陸戦W.A.S.中隊','was',86,-12,'ground'),
            enemy('第2 陸戦W.A.S.中隊','was',85.6,-13.0,'ground'),
            enemy('親衛 戦車中隊','vehicle',86.3,-14.1,'ground'),
            enemy('親衛 重歩兵中隊','heavyInfantry',85.8,-15.2,'ground')
          ]}},
          {say:['南部守備隊','南の国境外に陸戦型 W.A.S. を確認！ 消耗分の補填を終えて投入してきたぞ！']},
          {say:['リコ軍曹','識別、照合しました。……少佐、第二線への到達が早まりそうです。港湾外周への後退に備えてください。']}
        ]},
        {id:'enemyAdvance',when:{at:720},do:[
          {intent:{team:1,type:'seize',zones:['F','E','D','C','B']}}
        ]},
        {id:'enemyPortAssault',when:{at:900},do:[
          {intent:{team:1,type:'seize',zones:['A']}},
          {forceSurge:{force:'wasGuard',order:{type:'seize',zone:'A'}}}
        ]},
        {id:'outerDefense',when:{all:[{at:720},{inside:{team:1,at:[58.4,56.1],radiusKm:6,land:true}}]},do:[
          {flag:'outerDefense'},
          {intent:{team:0,type:'hold',zones:['A','B','C'],posts:{F:'C',D:'B',E:'B'}}},
          {say:['中東方面司令部','敵がミナー・アブドラに接近。全隊は港湾外周にて敵を拘束せよ。砲兵は港の西へ陣地変換せよ。']}
        ]},
        {id:'portGarrison',when:{all:[{flag:'outerDefense'},{lost:'C',team:0}]},do:[
          {intent:{team:0,type:'hold',zones:['A','B'],posts:{F:'A',C:'A',D:'B',E:'B'}}}
        ]},
        {id:'convoyNear',when:{at:1380},do:[
          {say:['中東方面司令部','撤退船団はシュアイバ沖を北上中。06:00の最後尾通過まで敵を遅滞せよ。']}
        ]}
      ]
    },
    result:{
      win:'撤退船団の最後尾はシュアイバ沖通過点（仮）を抜け、北のクウェートの港へ向かった。クウェート南部での遅滞戦に成功し、部隊は防衛線構築のため北上を開始する。',
      lose:'シュアイバ港の防衛線が崩れた。敵に沿岸を押さえられ、沖を北上する撤退船団の安全が脅かされている。',
      winLog:['撤退船団通過','翌06:00まで敵を遅滞し、湾岸守備隊の船団がシュアイバ沖を抜け切るのを見届けた。'],
      loseLog:['防衛失敗','シュアイバ港（A）が敵手に落ちたか、自軍大隊が全滅した。']
    },
    briefing:(typeof window!=='undefined'&&window.WOS_BRIEFING_DATA&&window.WOS_BRIEFING_DATA.gulfWar3)||null,
    talk:{
      before:[
        [null,'A.E.45年9月――惑星共和国軍が地球への第2回大規模降下を強行。ホルムズ海峡の両岸とシナイ半島を抑え、西からの増援と湾の出口を封じた。'],
        [null,'アラビア半島各地の湾岸守備隊はドバイ港へ集結し、輸送船団でクウェートへの海路撤退を開始。バイコヌールで訓練を終えた{player}少佐の中央アジア新兵大隊は、南から迫る敵を遅らせるためクウェート南部へ急派された。'],
        ['中東方面司令部','大隊前衛はアッ・ズール前面にて敵主攻を遅滞せよ。翌06:00に撤退船団の最後尾がシュアイバ沖通過点（仮）を通過するまで敵を遅滞せよ。突破されても部隊は港 A・北方道路より逃げ切れる。'],
        ['リコ軍曹','少佐、40号線と30号線の分岐に集結しました。砲兵はブルガン油田の東、斥候はサバ・アル・アハマド南東道路へ。支援攻撃航空隊は40号線の敵縦隊に向けられます。']
      ],
      win:[
        ['南部守備隊','撤退船団の最後尾、シュアイバ沖通過点（仮）を通過！ 北の港へ向かっている、湾岸守備隊は無事だ！'],
        ['リコ軍曹','最後尾の通過を確認しました、少佐。港 A と北の道から撤収できます。守備隊とともに北へ後退し、クウェート方面で次の防衛線を構築しましょう。']
      ],
      lose:[
        ['リコ軍曹','少佐、これ以上の遅滞は困難です……。撤退船団に警戒態勢への移行を伝えます。']
      ]
    }
  };
})());

// 第二章 第2節「オペレーション・メソポタミア」（仮。メニューにはまだ出さない）
WOS_DATA.operations.push((()=>{
  const unit=(name,kind,x,y,band='ground',extra={})=>({name,kind,at:[x,y],band,stance:'evade',...extra});
  const enemy=(name,kind,x,y,band='ground',extra={})=>({name,kind,at:[x,y],band,stance:'engage',...extra});
  const holdUntil=1740; // 09.24 05:00 〜 09.25 10:00（案A・仮）
  // 盤外増援の進入路（10号線西端・8号線南端・南西からラドワニヤ経由）
  const westApproach={path:[[-8,41.3],[0.6,41.3],[6.1,41.1],[14.7,37.9],[20.5,35.1]],kmPerSec:.18};
  const southApproach={path:[[47.3,-8],[47.3,0.6],[47.6,3.5],[45.2,5.8],[44.6,8.5]],kmPerSec:.18};
  const swApproach={path:[[-8,34.0],[2.0,34.0],[14.0,33.5],[22.2,33.1],[28.9,28.4],[33.8,24.1]],kmPerSec:.18};
  return {
    id:'mesopotamia',chapter:'第二章 第2節',chapterTitle:'重力',requires:'gulfWar3',
    stage:0.15,ground:'baghdad',groundScale:'division',
    name:'オペレーション・メソポタミア',briefing:(typeof window!=='undefined'&&window.WOS_BRIEFING_DATA&&window.WOS_BRIEFING_DATA.mesopotamia)||null,place:{body:'地球'},date:'A.E. 45.09.24',start:'05:00',scale:'M',phase:'包囲反攻',reward:600,
    weather:[{at:1200,type:'rain'}],  // 翌 01:00 から雨（作戦開始からの分。ユーザー決定 2026-12-08）。夜は作戦の時計で自動に来る
    summary:'バグダッド市街の8割を奪われた危機に、南北の橋頭堡から両翼を破って市街の敵主力を包囲し、バグダッド飛行場 F を確保・保持する反攻作戦。',
    threat:'市街西岸 B に損耗した敵主力、タージ C・マフムーディーヤ E に二線級守備隊、市街西方に機甲予備。西の10号線・南の8号線から外部救援のおそれ。',
    brief:'北橋頭堡 N から第1打撃群とともに南下し、タージ C・アブ・グレイブ D を突破して1号線・10号線を遮断せよ。南北合流ののちバグダッド飛行場 F を占領し、翌10:00まで飛行場 F と東岸本営 A を保持せよ。',
    groundHQ:{0:'A',1:'B'},groundHQs:{0:['A','N','S'],1:['B','D','E']},groundSupportSites:['A','N','S'],  // 本営は地球 A・N・S、敵 B・D・E（ユーザー決定 2026-12-13）
   
    groundSortie:{site:'N',radiusKm:4,supplyBase:110,bannedKinds:['was']},
    // 試遊用の編成（docs/menu.md「試遊用の編成」。中身は仮）: 第1節の新兵大隊を広げた形。研究の前・W.A.S. なし。
    testForces:{name:'試遊旅団（第2節）',note:'第二章 第2節の時点の想定　研究の前・W.A.S. なし',battalions:[
      [['infantry',4],['infantry',4],['heavyInfantry',4],['apc',4]],
      [['vehicle',4],['vehicle',4],['scout',2],['supply',2]],
      [['artillery',4],['mobileAA',2],['engineer',2],['attack',1]]]},
    groundSites:[
      {site:'A',owner:0,captureSec:20},{site:'B',owner:1,captureSec:20},
      {site:'C',owner:1},{site:'D',owner:1},{site:'E',owner:1},
      {site:'F',owner:1,captureSec:20},{site:'N',owner:0,captureSec:20},{site:'S',owner:0,captureSec:20}
    ],
    groundForces:[
      {id:'strike1',team:0,name:'第1打撃群',echelon:'corps',troops:35000,respawnDelaySec:30},
      {id:'strike2',team:0,name:'第2打撃群',echelon:'corps',troops:35000,respawnDelaySec:30},
      {id:'strike3',team:0,name:'第3打撃群',echelon:'division',troops:15000,respawnDelaySec:30},
      {id:'baghdadGuard',team:0,name:'バグダッド守備隊',echelon:'division',troops:20000,respawnDelaySec:30},
      {id:'eastArty',team:0,name:'東岸砲兵群',echelon:'division',troops:10000,respawnDelaySec:30},
      {id:'enemyMain',team:1,name:'敵主力',echelon:'corps',troops:70000,respawnDelaySec:30},
      {id:'enemyReserve',team:1,name:'機甲予備',echelon:'division',troops:15000,respawnDelaySec:30,approach:westApproach},
      {id:'tajiGuard',team:1,name:'タージの守備隊',echelon:'brigade',troops:5000,respawnDelaySec:30},
      {id:'mahmudiyaGuard',team:1,name:'マフムーディーヤの守備隊',echelon:'brigade',troops:5000,respawnDelaySec:30},
      {id:'westRelief',team:1,name:'西の救援',echelon:'division',troops:15000,respawnDelaySec:30,approach:westApproach},
      {id:'southRelief',team:1,name:'南の救援',echelon:'brigade',troops:5000,respawnDelaySec:30,approach:southApproach},
      {id:'alvarez',team:1,name:'先進開発局 アルバレス隊',echelon:'company',troops:200,respawn:false,approach:swApproach}
    ],
    view:{targetKm:[42,42],dist:245,dir:[0,1,.75],max:650},
    npc:{
      0:{side:'ally',doctrine:'earth',level:'standard',intent:{type:'hold',zones:['A','N','S']}},
      1:{doctrine:'mars',level:'hard',intent:{type:'seize',zones:['A']}}
    },
    quick:[
      unit('第1 強化歩兵中隊','infantry',35.4,74.8),
      unit('第2 強化歩兵中隊','infantry',36.3,74.6),
      unit('第3 重強化歩兵中隊','heavyInfantry',35.6,73.8),
      unit('第4 主力戦車中隊','vehicle',36.5,73.7),
      unit('第5 主力戦車中隊','vehicle',35.1,73.2),
      unit('第6 装甲兵員輸送車中隊','apc',36.2,72.9),
      unit('第7 斥候中隊','scout',35.8,72.3),
      unit('第8 自走砲中隊','artillery',34.8,75.2),
      unit('第9 自走対空砲中隊','mobileAA',36.8,75.0),
      unit('第1 支援攻撃航空隊','attack',37.2,74.2,'low',{groundAirborneAtStart:true})
    ],
    groundAllies:[
      // 第1打撃群＋中央アジア新兵師団（北橋頭堡 N・10中隊）
      unit('第1打撃 第1 強化歩兵中隊','infantry',34.4,73.6,'ground',{platoons:3,force:'strike1'}),
      unit('第1打撃 第2 重強化歩兵中隊','heavyInfantry',34.9,72.5,'ground',{platoons:3,force:'strike1'}),
      unit('第1打撃 第3 主力戦車中隊','vehicle',36.8,72.8,'ground',{platoons:3,force:'strike1'}),
      unit('第1打撃 第4 装甲兵員輸送車中隊','apc',37.5,73.4,'ground',{platoons:3,force:'strike1'}),
      unit('第1打撃 第5 強化歩兵中隊','infantry',37.7,72.4,'ground',{platoons:3,force:'strike1'}),
      unit('第1打撃 第6 重強化歩兵中隊','heavyInfantry',37.7,75.2,'ground',{platoons:3,force:'strike1'}),
      unit('第1打撃 第7 主力戦車中隊','vehicle',36.1,75.4,'ground',{platoons:3,force:'strike1'}),
      unit('第1打撃 第8 自走砲中隊','artillery',36.9,75.8,'ground',{platoons:3,force:'strike1'}),
      unit('新兵師団 第1 強化歩兵中隊','infantry',38.2,73.8,'ground',{platoons:3,force:'strike1'}),
      unit('新兵師団 第2 主力戦車中隊','vehicle',38.5,74.6,'ground',{platoons:3,force:'strike1'}),
      unit('第1打撃 第1 補給中隊','supply',35.5,75.0,'ground',{force:'strike1'}), // 仮: 西回り行軍の補給維持
      // 第2打撃群（南橋頭堡 S・10中隊）
      unit('第2打撃 第1 強化歩兵中隊','infantry',54.6,12.8,'ground',{platoons:3,force:'strike2'}),
      unit('第2打撃 第2 主力戦車中隊','vehicle',55.6,12.2,'ground',{platoons:3,force:'strike2'}),
      unit('第2打撃 第3 装甲兵員輸送車中隊','apc',54.2,13.6,'ground',{platoons:3,force:'strike2'}),
      unit('第2打撃 第4 自走砲中隊','artillery',56.2,12.8,'ground',{platoons:3,force:'strike2'}),
      unit('第2打撃 第5 重強化歩兵中隊','heavyInfantry',53.5,12.4,'ground',{platoons:3,force:'strike2'}),
      unit('第2打撃 第6 強化歩兵中隊','infantry',54.8,11.6,'ground',{platoons:3,force:'strike2'}),
      unit('第2打撃 第7 主力戦車中隊','vehicle',55.4,13.0,'ground',{platoons:3,force:'strike2'}),
      unit('第2打撃 第8 装甲兵員輸送車中隊','apc',55.8,11.2,'ground',{platoons:3,force:'strike2'}),
      unit('第2打撃 第9 重強化歩兵中隊','heavyInfantry',56.6,11.8,'ground',{platoons:3,force:'strike2'}),
      unit('第2打撃 第1 補給中隊','supply',55.0,13.4,'ground',{force:'strike2'}), // 仮: 南回り行軍の補給維持
      // バグダッド守備隊（東岸 A・5中隊）＋東岸砲兵群（4中隊）
      unit('東岸守備 第1 強化歩兵中隊','infantry',52.6,39.6,'ground',{platoons:2,force:'baghdadGuard'}),
      unit('東岸守備 第2 重強化歩兵中隊','heavyInfantry',53.2,40.8,'ground',{platoons:2,force:'baghdadGuard'}),
      unit('東岸守備 第3 強化歩兵中隊','infantry',54.4,39.2,'ground',{platoons:2,force:'baghdadGuard'}),
      unit('東岸守備 第4 強化歩兵中隊','infantry',53.6,39.7,'ground',{platoons:2,force:'baghdadGuard'}),
      unit('東岸守備 第5 主力戦車中隊','vehicle',53.6,38.7,'ground',{platoons:2,force:'baghdadGuard'}),
      unit('東岸砲兵 第1 自走砲中隊','artillery',55.8,41.6,'ground',{platoons:2,force:'eastArty'}),
      unit('東岸砲兵 第2 自走砲中隊','artillery',56.2,40.4,'ground',{platoons:2,force:'eastArty'}),
      unit('東岸砲兵 第3 自走砲中隊','artillery',57.0,40.6,'ground',{platoons:2,force:'eastArty'}),
      unit('東岸砲兵 第4 無誘導ロケット中隊','guidedRocket',56.8,39.6,'ground',{platoons:2,force:'eastArty'}),
      // 第3打撃群（東岸予備・4中隊）
      unit('第3打撃 第1 強化歩兵中隊','infantry',55.2,42.8,'ground',{platoons:2,force:'strike3'}),
      unit('第3打撃 第2 主力戦車中隊','vehicle',56.0,42.4,'ground',{platoons:2,force:'strike3'}),
      unit('第3打撃 第3 重強化歩兵中隊','heavyInfantry',56.6,41.6,'ground',{platoons:2,force:'strike3'}),
      unit('第3打撃 第4 装甲兵員輸送車中隊','apc',55.0,41.8,'ground',{platoons:2,force:'strike3'})
    ],
    enemies:[
      // バグダッド西部 B 主力（14中隊・敵主力）
      enemy('市街主力 第1 歩兵中隊','infantry',48.0,39.8,'ground',{force:'enemyMain'}),
      enemy('市街主力 第2 歩兵中隊','infantry',49.2,37.0,'ground',{force:'enemyMain'}),
      enemy('市街主力 第3 重歩兵中隊','heavyInfantry',47.6,39.2,'ground',{force:'enemyMain'}),
      enemy('市街主力 第4 重歩兵中隊','heavyInfantry',46.8,37.8,'ground',{force:'enemyMain'}),
      enemy('市街主力 第5 戦車中隊','vehicle',47.2,40.2,'ground',{force:'enemyMain'}),
      enemy('市街主力 第6 戦車中隊','vehicle',48.4,36.6,'ground',{force:'enemyMain'}),
      enemy('市街主力 第7 自走砲中隊','artillery',44.5,39.8,'ground',{force:'enemyMain'}),
      enemy('市街主力 第8 対空砲中隊','mobileAA',44.8,41.0,'ground',{force:'enemyMain'}),
      enemy('市街主力 第9 歩兵中隊','infantry',47.5,38.3,'ground',{force:'enemyMain'}),
      enemy('市街主力 第10 歩兵中隊','infantry',46.7,38.9,'ground',{force:'enemyMain'}),
      enemy('市街主力 第11 重歩兵中隊','heavyInfantry',46.3,39.7,'ground',{force:'enemyMain'}),
      enemy('市街主力 第12 戦車中隊','vehicle',46.1,38.1,'ground',{force:'enemyMain'}),
      enemy('市街主力 第13 自走砲中隊','artillery',45.7,38.9,'ground',{force:'enemyMain'}),
      enemy('バグダッド防空 第1 戦闘航空隊','fighter',43.5,38.5,'low',{force:'enemyMain'}),
      // タージ C 守備隊（4中隊・二線級）
      enemy('タージ守備 第1 歩兵中隊','infantry',35.5,58.2,'ground',{platoons:2,force:'tajiGuard'}),
      enemy('タージ守備 第2 歩兵中隊','infantry',34.8,57.2,'ground',{platoons:2,force:'tajiGuard'}),
      enemy('タージ守備 第3 戦車中隊','vehicle',36.0,56.8,'ground',{platoons:2,force:'tajiGuard'}),
      enemy('タージ守備 第4 歩兵中隊','infantry',35.2,56.4,'ground',{platoons:2,force:'tajiGuard'}),
      // アブ・グレイブ D 守備隊（5中隊・敵主力の一部）
      enemy('アブ・グレイブ 第1 歩兵中隊','infantry',29.8,36.2,'ground',{force:'enemyMain'}),
      enemy('アブ・グレイブ 第2 戦車中隊','vehicle',28.8,35.6,'ground',{force:'enemyMain'}),
      enemy('アブ・グレイブ 第3 重歩兵中隊','heavyInfantry',30.6,35.8,'ground',{force:'enemyMain'}),
      enemy('アブ・グレイブ 第4 歩兵中隊','infantry',28.9,36.5,'ground',{force:'enemyMain'}),
      enemy('アブ・グレイブ 第5 戦車中隊','vehicle',29.7,35.3,'ground',{force:'enemyMain'}),
      // マフムーディーヤ E 守備隊（4中隊・二線級）
      enemy('マフムーディーヤ 第1 歩兵中隊','infantry',47.8,8.8,'ground',{platoons:2,force:'mahmudiyaGuard'}),
      enemy('マフムーディーヤ 第2 戦車中隊','vehicle',46.8,8.2,'ground',{platoons:2,force:'mahmudiyaGuard'}),
      enemy('マフムーディーヤ 第3 歩兵中隊','infantry',47.1,7.3,'ground',{platoons:2,force:'mahmudiyaGuard'}),
      enemy('マフムーディーヤ 第4 重歩兵中隊','heavyInfantry',46.1,7.5,'ground',{platoons:2,force:'mahmudiyaGuard'}),
      // バグダッド飛行場 F 守備隊（3中隊・敵主力の一部）
      enemy('飛行場守備 第1 歩兵中隊','infantry',35.2,31.8,'ground',{force:'enemyMain'}),
      enemy('飛行場守備 第2 対空砲中隊','mobileAA',35.8,31.2,'ground',{force:'enemyMain'}),
      enemy('飛行場守備 第3 重歩兵中隊','heavyInfantry',35.1,30.5,'ground',{force:'enemyMain'})
    ],
    groundScript:{
      objective:'タージ C を 11:00 までに占領せよ', // 仮: 段階2 任務
      goalShort:'タージ C を 11:00 までに占領',   // 仮: 任務欄の短い目標（battle/ground-mission.js）
      deadline:{until:360,label:'11:00'}, // 仮: 段階2 期限
      loseText:'各段階の期限切れ・飛行場 F 占領後の喪失・東岸本営 A 陥落・自軍全滅で敗北', // 仮
      win:{all:[{hold:{site:'F',team:0,until:holdUntil,label:'保持期限 09.25 10:00'}},{site:'A',owner:0}]},
      lose:[
        {when:{lost:'F',team:0},text:'確保したバグダッド飛行場 F を奪回され、作戦は失敗した。',label:'飛行場 F 喪失'},
        {when:{lost:'A',team:0},text:'東岸本営 A が陥落し、作戦は失敗した。',label:'東岸本営 A 陥落'},
        {when:{playerWiped:true},text:'新兵大隊は全滅し、作戦は失敗した。',label:'自軍全滅'},
        // 仮: 段階ごとの占領期限。期限までに一度でも team 0 が持てば果たした（友軍占領可、のちの喪失は F・A の条件で見る）
        {when:{all:[{at:360},{not:{flag:'metC'}},{not:{site:'C',owner:0}}]},text:'11:00 までにタージ C を占領できず、北翼の突破に失敗した。',label:'段階2 期限切れ（11:00 C 未占領）'},
        {when:{all:[{at:840},{not:{flag:'metD'}},{not:{site:'D',owner:0}}]},text:'19:00 までにアブ・グレイブ D を占領できず、10号線の遮断に失敗した。',label:'段階5 期限切れ（19:00 D 未占領）'},
        {when:{all:[{at:1020},{not:{flag:'metF'}},{not:{site:'F',owner:0}}]},text:'22:00 までにバグダッド飛行場 F を占領できず、作戦は失敗した。',label:'段階6 期限切れ（22:00 F 未占領）'},
        {when:{all:[{at:holdUntil},{not:{site:'F',owner:0}}]},text:'翌 10:00 の保持期限にバグダッド飛行場 F を確保できず、作戦は失敗した。',label:'保持期限 F 未占領（翌10:00）'}
      ],
      events:[
        // 段階任務を果たした印（期限の時点またはそれより前に一度 team 0 が持てば、その後奪い返されても期限切れにしない）
        {id:'metC',when:{site:'C',owner:0},do:[{flag:'metC'}]},
        {id:'metD',when:{site:'D',owner:0},do:[{flag:'metD'}]},
        {id:'metF',when:{site:'F',owner:0},do:[{flag:'metF'}]},
        // 段階1〜7の友軍 intent の時刻と目標は仮（進行表 docs/chapter2.md に合わせる）
        {id:'stage1Hold',when:{at:0},do:[
          // 仮: 段階1（05:00）東岸は A で牽制・砲撃、各打撃群は持ち場（N・S・A）で待機
          {intent:{team:0,force:['baghdadGuard','eastArty'],type:'hold',zones:['A']}},
          {intent:{team:0,force:'strike1',type:'hold',zones:['N']}},
          {intent:{team:0,force:'strike2',type:'hold',zones:['S']}},
          {intent:{team:0,force:'strike3',type:'hold',zones:['A']}}
        ]},
        {id:'prepFire',when:{at:1},do:[
          {say:['中東方面司令部','東岸砲兵群、砲撃開始。バグダッド守備隊は正面から牽制をかけ、敵の目を市街に釘付けにしろ。']},
          {say:['リコ軍曹','東岸からの砲撃、始まりました。……タージ周辺の敵陣地、連絡が混乱しているみたいです。突撃発起位置へ進めてください。']}
        ]},
        {id:'northBreak',when:{at:90},do:[
          // 仮: 段階2（06:30）第1打撃群はタージ C を奪取
          {intent:{team:0,force:'strike1',type:'seize',zones:['C']}},
          {objective:'タージ C を 11:00 までに占領せよ',goalShort:'タージ C を 11:00 までに占領',deadline:{until:360,label:'11:00'}}, // 仮
          {say:['中東方面司令部','06時30分、北翼主攻を開始。新兵大隊はタージを突き破れ。第1打撃群は西側を回り込み、敵の退路を塞げ。']},
          {say:['リコ軍曹','タージの守備隊は二線級、装甲は薄いようです。第1打撃群と歩調を合わせて1号線を断ちましょう。']}
        ]},
        {id:'southBreak',when:{at:210},do:[
          // 仮: 段階3（08:30）第2打撃群はマフムーディーヤ E を奪取
          {intent:{team:0,force:'strike2',type:'seize',zones:['E']}},
          {say:['中東方面司令部','08時30分、南翼も突撃せよ。第2打撃群はマフムーディーヤを落とし、南の8号線を完全に断ち切れ。']},
          {say:['リコ軍曹','南の第2打撃群も動きました。……こちらはタージから南西へ転進する準備をしてください。']}
        ]},
        {id:'enemyReserve',when:{at:360},do:[
          {spawn:{team:1,approach:westApproach,units:[
            enemy('機甲予備 第1 戦車中隊','vehicle',-8,41.3,'ground',{force:'enemyReserve'}),
            enemy('機甲予備 第2 戦車中隊','vehicle',-9,41.3,'ground',{force:'enemyReserve'}),
            enemy('機甲予備 第3 重歩兵中隊','heavyInfantry',-10,41.3,'ground',{force:'enemyReserve'}),
            enemy('機甲予備 第4 突撃中隊','mechanicalAssault',-11,41.3,'ground',{force:'enemyReserve'}),
            enemy('機甲予備 第5 戦車中隊','vehicle',-12,41.3,'ground',{force:'enemyReserve'})
          ]}},
          {intent:{team:1,type:'seize',zones:['C','A']}},
          {objective:'敵機甲予備を撃破し、アブ・グレイブ D を 19:00 までに占領せよ',goalShort:'アブ・グレイブ D を 19:00 までに占領',deadline:{until:840,label:'19:00'}}, // 仮
          {say:['リコ軍曹','少佐、南方に大規模な装甲反応！ 照合します……市街西方の敵機甲予備です。']},
          {say:['中東方面司令部','新兵大隊は正面で受け止めろ。第1打撃群が西から回り込み、東岸砲兵群が火力を被せる。ここで叩き潰せ。']}
        ]},
        {id:'advanceRoute10',when:{at:420},do:[ // 仮: 12:00 に南北打撃群の D 行きを前倒し（台詞 cutRoute10 は 540 秒のまま）
          // 仮: 第1打撃群は C の西から運河の橋（28.2,45.1）を越えて D の西へ回り込む（B・F から離れた西側）
          {intent:{team:0,force:'strike1',type:'seize',zones:['D'],via:[[26.9,54.5],[28.2,45.1],[24.5,38.3]]}},
          // 仮: 第2打撃群は E からラドワニヤ連絡路で D の南へ入る
          {intent:{team:0,force:'strike2',type:'seize',zones:['E','D'],via:[[38.2,19.8],[30.0,27.7]]}}
        ]},
        {id:'cutRoute10',when:{at:540},do:[
          // 仮: 段階5（14:00）任務文を更新
          {objective:'アブ・グレイブ D を 19:00 までに占領し、10号線を遮断せよ',goalShort:'アブ・グレイブ D を 19:00 までに占領',deadline:{until:840,label:'19:00'}}, // 仮
          {say:['中東方面司令部','敵予備の足が止まった。新兵大隊はアブ・グレイブへ突入し、10号線を断て。南の第2打撃群も急げ。']},
          {say:['リコ軍曹','アブ・グレイブまでの道、開きました。10号線を抑えれば、市街の敵の最大の補給路を断てます。']}
        ]},
        {id:'closePocket',when:{at:780},do:[
          // 仮: 段階6（18:00）B の北・東に独立した拠点がないため、第3打撃群は東岸 A の hold を維持（段階7で C へ展開）
          {intent:{team:0,force:'strike3',type:'hold',zones:['A']}},
          {objective:'バグダッド飛行場 F を 22:00 までに占領せよ',goalShort:'飛行場 F を 22:00 までに占領',deadline:{until:1020,label:'22:00'}}, // 仮
          {say:['中東方面司令部','18時00分、南北の部隊が合流し包囲網が閉じた。新兵大隊は東へ進み、バグダッド飛行場を押さえろ。線はまだ薄い、直ちに固めろ。']},
          {say:['リコ軍曹','南北の合流、確認しました。飛行場 F を確保して西の内周を引き受けましょう。補給と損耗も確認しておいてください。']}
        ]},
        {id:'twoLayers',when:{at:960},do:[
          // 仮: 段階7（21:00）二層包囲の配置（D・E・C・A を各部隊で hold）
          {intent:{team:0,force:'strike1',type:'hold',zones:['D']}},
          {intent:{team:0,force:'strike2',type:'hold',zones:['E']}},
          {intent:{team:0,force:'strike3',type:'hold',zones:['C']}},
          {intent:{team:0,force:['baghdadGuard','eastArty'],type:'hold',zones:['A']}},
          {say:['中東方面司令部','21時00分、包囲網を二層に固めろ。西の内周は新兵師団、飛行場は新兵大隊が守れ。第3打撃群は北の内周へ回れ。']},
          {say:['リコ軍曹','内周と外周の配置、照合しました。夜間は市街の敵の脱出と、西・南からの救援に備えます。']}
        ]},
        {id:'holdPhase',when:{at:1020},do:[ // 仮: 22:00 期限通過後は翌 10:00 までの保持任務へ切替
          {objective:'翌09.25 10:00まで飛行場 F と東岸本営 A を保持せよ',goalShort:'翌10:00まで F・A を保持',deadline:null}
        ]},
        {id:'breakout',when:{at:1140},do:[
          {intent:{team:1,type:'seize',zones:['F','D','A']}},
          {say:['リコ軍曹','市街の敵に動き！ 東から飛行場と10号線の方向へ装甲部隊が押し出してきます。']},
          {say:['バグダッド守備隊','東岸から輪を押している！ 敵の背中はこっちが引っ張る、西の内周は持ちこたえてくれ！']}
        ]},
        {id:'rain',when:{at:1200},do:[  // 翌 01:00 の雨（weather と同じ時刻）
          {say:['リコ軍曹','……降ってきました。気象データを照合します……雨です。視界が落ちています。敵の動きも、こちらから見えにくくなります。夜明けまで、内周から目を離さないでください。']}
        ]},
        {id:'reliefWave1',when:{at:1260},do:[
          {forceSurge:{force:'westRelief',approach:westApproach,units:[
            enemy('西方救援 第1 歩兵中隊','infantry',-8,41.3,'ground',{force:'westRelief'}),
            enemy('西方救援 第2 戦車中隊','vehicle',-9,41.3,'ground',{force:'westRelief'}),
            enemy('西方救援 第3 戦車中隊','vehicle',-10,41.3,'ground',{force:'westRelief'}),
            enemy('西方救援 第4 自走砲中隊','artillery',-11,41.3,'ground',{force:'westRelief'})
          ]}},
          {forceSurge:{force:'southRelief',approach:southApproach,units:[
            enemy('南方救援 第1 歩兵中隊','infantry',47.3,-8,'ground',{force:'southRelief'}),
            enemy('南方救援 第2 戦車中隊','vehicle',47.3,-9,'ground',{force:'southRelief'}),
            enemy('南方救援 第3 重歩兵中隊','heavyInfantry',47.3,-10,'ground',{force:'southRelief'})
          ]}},
          {intent:{team:1,type:'seize',zones:['D','E','F','A']}},
          {say:['リコ軍曹','西のファルージャ方面と南のヒッラ方面から敵反応。外周の第1・第2打撃群が交戦に入りました。……こちらは内周を離れず、合流を防いでください。']}
        ]},
        {id:'reliefMain',when:{at:1380},do:[
          {forceSurge:{force:'enemyMain',order:{type:'seize',zone:'F'}}},
          {forceSurge:{force:'westRelief',approach:swApproach,units:[
            enemy('解囲主攻 第1 戦車中隊','vehicle',-8,34.0,'ground',{force:'westRelief'}),
            enemy('解囲主攻 第2 戦車中隊','vehicle',-9,34.0,'ground',{force:'westRelief'}),
            enemy('解囲主攻 第3 重歩兵中隊','heavyInfantry',-10,34.0,'ground',{force:'westRelief'}),
            enemy('解囲主攻 第4 突撃中隊','mechanicalAssault',-11,34.0,'ground',{force:'westRelief'}),
            enemy('解囲主攻 第5 自走砲中隊','artillery',-12,34.0,'ground',{force:'westRelief'}),
            enemy('解囲主攻 陸戦W.A.S.中隊','was',-13,34.0,'ground',{force:'westRelief'})
          ]}},
          {spawn:{team:1,approach:swApproach,units:[
            enemy('先進開発局 アルバレス隊','was',-14,34.0,'ground',{force:'alvarez',elite:{attack:1.25,hp:1.25,evade:.10,speed:1.2,supply:1.5},retreat:{hpRatio:.7,at:swApproach.path[1],radiusKm:2.5,say:['リコ軍曹','少佐、敵の新型 W.A.S. が後退していきます！ ……深追いはしなくていいです。飛行場の南を固めましょう。']}})
          ]}},
          {forceSurge:{force:'westRelief',approach:westApproach,units:[
            enemy('10号線足止め 第1 戦車中隊','vehicle',-8,41.3,'ground',{force:'westRelief'}),
            enemy('10号線足止め 第2 戦車中隊','vehicle',-9,41.3,'ground',{force:'westRelief'})
          ]}},
          {forceSurge:{force:'southRelief',approach:southApproach,units:[
            enemy('8号線足止め 第1 戦車中隊','vehicle',47.3,-8,'ground',{force:'southRelief'}),
            enemy('8号線足止め 第2 戦車中隊','vehicle',47.3,-9,'ground',{force:'southRelief'})
          ]}},
          {intent:{team:1,type:'seize',zones:['F','A']}},
          {objective:'【緊急命令】飛行場 F の南に新前線を築き、翌09.25 10:00まで解囲主攻を阻止して飛行場 F と東岸本営 A を保持せよ',goalShort:'【緊急】新しい前線で解囲を止め、F・A を保持'},
          // 翌04:00 の緊急通信（battle/ground-flash.js）: 軍曹の一言 → 司令部の緊急通信（第1打撃群あて）→ 命令の枚（briefing.midop）→ 軍曹の一言。台詞はユーザー決定 2026-12-09（Neon の案 1B・2B改・3A）
          {flash:{
            pre:['リコ軍曹','少佐、南西と市街側から同時に動き……お待ちを、司令部から緊急入電です。回線を開きます。'],
            from:'中東方面司令部',to:'第1打撃群',
            text:'第1打撃群に通達。敵の奇襲による解囲攻撃を捕捉した――昼の進みの遅さから、飛行場の区画を新兵と見抜かれたと推察される。市街の敵と西の救援が内と外から向かっている。02時00分からの10号線・8号線への攻勢は、外周を釘付けにするための陽動と考えられる。各隊、これより示す命令に従い、防衛へ移行せよ。',
            orders:'midop',
            post:['リコ軍曹','……新兵と見抜かれた、ですか。命令どおり飛行場の南、自陣の中に新しい前線を築きます。師団の一部と並び、前に出すぎず飛行場の手前で受け止めましょう――少佐、指揮をお願いします。']
          }}
        ]},
        {id:'newFront',when:{at:1410},do:[
          // 新しい前線（命令の枚 P-11 の線。盤の km、西から東へ引くので右＝南が敵の側）。戦場とミニマップに出す（ユーザー OK 2026-12-10）
          {frontLine:{id:'newFront',label:'新しい前線',pts:[[23.26,26.09],[26.05,25.76],[28.84,25.54],[31.63,25.65],[34.43,24.88],[36.75,23.22],[38.33,21.01]]}},
          {intent:{team:0,type:'hold',zones:['F','A','D','E','B']}}
        ]},
        {id:'finalStand',when:{at:1680},do:[
          {say:['リコ軍曹','敵救援の攻勢、鈍ってきました！ 砲兵の阻止射撃も効いています。……あと少しです、少佐。このまま押し切らせないでください。']}
        ]}
      ]
    },
    result:{
      win:'西の救援部隊が後退を始め、解囲の企図は完全に挫かれた。バグダッドの敵主力は孤立し、オペレーション・メソポタミアは成功した。',
      lose:'飛行場 F または東岸本営 A の防衛線が崩れた。内外の敵の合流を許し、包囲網の維持は困難となった。',
      winLog:['包囲完成・解囲阻止','飛行場 F と東岸 A を守り切り、バグダッドの敵主力を完全に孤立させた。'],
      loseLog:['作戦失敗','飛行場 F または東岸本営 A を失ったか、自軍大隊が全滅した。']
    },
    talk:{
      before:[
        [null,'A.E.45年9月下旬――ホルムズ撤退ののち、クウェートとアラビア半島全域が共和国軍に落ちた。地球連合軍はトロス山脈・チグリス川・ザグロス山脈の線へ退き、辛うじて防衛線を築く。'],
        [null,'だが敵主力は防衛線の中央、バグダッドへ殺到し市街の8割を占領した。デナリ落下の余波で中東の空は乱れ続けている。9月24日未明――夜明け前の闇を突いて、大規模反攻『オペレーション・メソポタミア』が始まる。'],
        ['中東方面司令部','05時00分、反攻作戦を開始する。敵主力は市街に釘付けだ。第1打撃群は北橋頭堡よりタージを突破し、アブ・グレイブを経て包囲網を閉じよ。新兵大隊は師団の先鋒を務めよ。'],
        ['リコ軍曹','少佐、北橋頭堡 N への展開、終わりました。……空が重いですね。天候データを照合しました。今夜半から雨になる見込みです。9月のバグダッドでは、本来降らないはずなんですが……。降り出せば、敵もこちらも目が利かなくなります。夜明け前の暗いうちに、北翼を動かしましょう。']
      ],
      win:[
        ['中東方面司令部','西の救援部隊が後退を始めた。解囲の企図は完全に挫いたぞ。バグダッドの敵主力は孤立した――オペレーション・メソポタミア、成功だ。'],
        ['リコ軍曹','……敵の攻撃、止まりました。飛行場も、包囲網も無事です。……よかった。本当によく持ちこたえましたね、少佐。'],
        ['リコ軍曹','中東方面司令部から続けて入電です。……読み上げます。『中東戦線の安定に見通しが立った。中央アジア新兵大隊の緊急配備を解き、本来の任務である極東戦線へ転出を命ずる』。……次は華南、広州方面です。火星の最接近が、もうすぐそこまで来ています。']
      ],
      lose:[
        ['リコ軍曹','少佐、防衛線が持ちません……。外の救援と市街の敵が繋がってしまいます。……これ以上の維持は困難です、後退を要請します。']
      ]
    }
  };
})());

// 第二章 第3節。配置・小隊数・控えは仮。
WOS_DATA.operations.push((()=>{
  const nwApproach={path:[[14.3,81],[14.285,79.935]]};
  const neApproach={path:[[54.3,81],[54.277,79.641]]};
  const southApproach={path:[[31.6,-1],[31.91,.944],[30.6,16.9],[37.7,31.6],[46,52]]};
  const battalions=[
    [['infantry',4],['infantry',4],['heavyInfantry',4],['heavyInfantry',4]],
    [['vehicle',4],['vehicle',4],['apc',4],['scout',2]],
    [['supply',2],['artillery',4],['mobileAA',2],['engineer',2]],
    [['attack',1]]
  ];
  const names={infantry:'強化歩兵',heavyInfantry:'重強化歩兵',vehicle:'主力戦車',apc:'装甲兵員輸送車',
    scout:'斥候',supply:'補給',artillery:'自走砲',mobileAA:'自走対空砲',engineer:'工兵',attack:'攻撃機',
    fighter:'戦闘機',was:'陸戦型 W.A.S.',mechanicalAssault:'機械化突撃兵'};
  function units(force,label,kinds,points,platoons=3){
    return kinds.map((kind,i)=>{
      const air=kind==='fighter'||kind==='attack';
      return {name:label+' 第'+(i+1)+' '+names[kind]+(air?'隊':'中隊'),kind,force,
        groundHoldSite:force==='hnDiv'?'BBBBDDFFBB'[i]:force==='arty'?'B':undefined,
        at:points[i],platoons:air?1:platoons,stance:force?'engage':'evade',band:air?'low':'ground',groundAirborneAtStart:air};
    });
  }
  const quick=units(null,'新兵',battalions.flat().map(r=>r[0]),
    [[37.7,31.6],[37.37,31.9],[37.76,30.97],[38.17,32.22],[36.81,31.44],[38.55,31.06],[37.41,32.66],
     [37.15,30.54],[38.9,32.04],[36.45,32.11],[38.3,30.31],[38.15,33.02],[36.35,30.82]]);
  battalions.flat().forEach(([,n],i)=>quick[i].platoons=n);
  const owned=site=>({site,owner:0}),missing=site=>({not:owned(site)});
  const unmet=site=>({all:[{not:{flag:'met'+site}},missing(site)]});
  const deadline=(at,condition,text)=>({when:{all:[{at},condition]},label:text,text});
  const checkLine=(at,text)=>deadline(at,{all:[{not:{flag:'checked'+at}},{any:['C','E'].map(missing)}]},text);
  const goal=(objective,until,label)=>({objective,goalShort:objective,deadline:{until,label}});
  const intent=(team,force,type,zones,via)=>({intent:{team,force,type,zones,via}});
  const push=(force,zones,via)=>intent(1,force,'seize',zones,via);
  const spawn=(units,approach,ally=false)=>({spawn:{team:ally?0:1,ally,via:'edge',units,approach}});
  const event=(id,at,...actions)=>({id,when:typeof at==='number'?{at}:at,do:actions});
  const march=(force,at,until,kinds,via)=>({march:{force,at,until,kinds,via}});
  const mark=(label,at,sec)=>({mark:{label,at,sec}});
  const C=[62.178,64.702],E=[58.6,60.2],B=[37.99,44.814],H=[51.3,57],bridge=[51.219,57.319];
  return {
    id:'beijiang',chapter:'第二章 第3節',chapterTitle:'重力',requires:'mesopotamia',
    stage:0.25,ground:'shaoguan',groundScale:'division',
    name:'北江防衛戦（仮）',briefing:(typeof window!=='undefined'&&window.WOS_BRIEFING_DATA?.beijiang)||null,place:{body:'地球'},
    date:'A.E. 45.10.03',start:'14:00',scale:'M',phase:'河川防衛',reward:750,
    summary:'広州前面の防衛線が整うまで、韶関で共和国軍の南下を24時間阻止する。',
    threat:'北西の京広幹線に敵先遣隊。東の湞江上流にも偵察反応あり。',
    brief:'17:30 までに周田の浅瀬 C と大橋丘陵 E を確保せよ。前哨収容後の主橋爆破は任意。翌14:00まで本営 A を守れ。',
    groundBridges:[{id:'B',at:B,label:'主橋 B（解放路橋）'},{id:'B2',at:[37.133,45.311],label:'武江橋'},
      {id:'D',at:[20.202,61.552],label:'桂頭橋 D'}],
    groundSupplyLinks:[{points:[[37.732,45.057],B,[38.176,44.534]]}],
    groundHQ:{0:'A',1:'N1'},groundHQs:{0:['A','F'],1:['N1','N2']},groundSupportSites:['A','F'],
    groundSortie:{site:'F',radiusKm:5,supplyBase:110,bannedKinds:['was']},
    testForces:{name:'試遊旅団（第3節）',stage:0.25,note:'第二章 第3節の時点の想定　研究約1/4・W.A.S. なし',battalions},
    groundSites:[...['A','B','D','F','G'].map(owned),...['C','E','H'].map(site=>({site,owner:null})),
      {site:'N1',owner:1},{site:'N2',owner:1}],
    groundForces:[
      {id:'hnDiv',team:0,name:'粤北守備師団',echelon:'division',troops:15000,respawnDelaySec:30},
      {id:'picket',team:0,name:'犁市前哨',echelon:'brigade',troops:400,respawn:false},
      {id:'arty',team:0,name:'極東戦線砲兵群',echelon:'brigade',troops:3000,respawnDelaySec:30},
      {id:'armorBde',team:0,name:'広州第1機甲旅団',echelon:'brigade',troops:5000,respawnDelaySec:30,approach:southApproach},
      {id:'van',team:1,name:'先遣隊',echelon:'brigade',troops:4000,respawnDelaySec:15,maxOnBoard:6,approach:nwApproach},
      {id:'mainBody',team:1,name:'敵主力',echelon:'division',troops:15000,respawnDelaySec:15,maxOnBoardAt:[[300,6],[480,11],[930,13]],approach:nwApproach},
      {id:'crossing',team:1,name:'渡河隊',echelon:'brigade',troops:6000,respawnDelaySec:120,maxOnBoardAt:[[420,10]],approach:neApproach},
      {id:'second',team:1,name:'第2梯団',echelon:'division',troops:10000,respawnDelaySec:120,maxOnBoard:8,approach:nwApproach}
    ],
    view:{targetKm:[42,45],dist:245,dir:[0,1,.75],max:650},
    npc:{0:{side:'ally',doctrine:'earth',level:'standard',fixedHold:true,intent:{type:'hold',zones:['B','D','F']}},
      1:{doctrine:'mars',level:'hard',intent:{type:'seize',zones:['G']}}},
    quick,
    groundAllies:[
      ...units('hnDiv','粤北守備',['infantry','heavyInfantry','vehicle','mobileAA','infantry','vehicle','infantry','vehicle','fighter','fighter'],
        [[38.3,44.6],[38.36,43.97],[38.77,45.22],[39.15,44.06],[20.07,61.16],[20.06,60.67],[36.81,31.44],[38.55,31.06],[37.75,43.54],[39.5,45.04]]),
      ...units('picket','犁市前哨',['scout','apc'],[[30.8,56],[30.47,56.3]]),
      ...units('arty','極東戦線',['artillery','artillery'],[[39.28,31.25],[37.76,30.97]])
    ],
    enemies:units('van','先遣隊',['heavyInfantry','heavyInfantry','vehicle'],[[29,60],[28.67,60.3],[29.06,59.37]],2),
    groundScript:{
      ...goal('周田の浅瀬 C と大橋丘陵 E を確保せよ',210,'17:30'),
      loseText:'本営 A 喪失・自軍全滅・段階任務の期限切れで敗北',
      win:{all:[{hold:{site:'A',team:0,until:1440}},...['C','E','H'].map(owned)]},
      lose:[
        {when:{lost:'A',team:0},text:'本営 A が陥落した。',label:'本営 A 喪失'},
        {when:{playerWiped:true},text:'新兵大隊が全滅した。',label:'自軍全滅'},
        deadline(210,{any:['C','E'].map(unmet)},'浅瀬と丘陵に布陣できなかった'),
        checkLine(660,'東の線を破られた'),checkLine(930,'夜明け前に東の線が崩れた'),
        deadline(1200,unmet('H'),'橋頭堡を押し返せなかった'),
        deadline(1440,{any:['C','E','H'].map(missing)},'北江の防衛線を保持できなかった')
      ],
      events:[
        ...['C','E','H'].map(site=>event('met'+site,owned(site),{flag:'met'+site})),
        event('hold',0,intent(0,'hnDiv','hold',['B','D','F']),intent(0,'arty','hold',['B']),
          intent(0,'picket','hold',['G']),push('van',['G']),march('van',null,120)),
        event('contact',120,march('van',[30.8,58.3],345),spawn(units('van','東翼偵察',['scout','infantry','apc'],[[61,68],[60.67,68.3],[61.06,67.37]])),
          push('van',['G','C','H','D']),march('van',C,480,['scout','infantry','apc']),{say:["犁市前哨", "北西の幹線より敵先遣隊が接近！ 砲撃を受けている、交戦に入る！"]},{say:["リコ軍曹", "北岸の前哨 G が交戦に入りました。東の周田の浅瀬 C 付近にも敵の偵察反応があります。17時30分までに、C と E の確保を済ませてください。"]}),
        event('line',210,goal('浅瀬 C・丘陵 E を保持せよ',660,'01:00')),
        event('withdraw',290,intent(0,'picket','withdraw',['B'],[B]),march('picket',[38.3,44.6],1440,null,[B]),{say:["犁市前哨", "前哨 G の維持は限界だ！ これより主橋 B へ向けて撤退する！"]},{say:["リコ軍曹", "前哨が主橋へ下がり始めました。全員が南岸へ渡り切るまで、橋は落とさないでください。"]}),
        event('clear',320,mark('主橋 B 爆破可能（任意）',B,70),{say:["リコ軍曹", "確認しました。前哨、主橋 B を渡り切りました！ 敵の奪取班が追ってきています。主橋の位置、作戦図に出しました。……地点攻撃で落とせるなら、今のうちです。"]}),
        event('demolition',330,{bridgeDown:'D'},{say:["北江工兵大隊", "後退部隊の通過を確認、桂頭橋 D を爆破する！ ……よし、落ちた！"]},{say:["リコ軍曹", "桂頭橋 D の落橋を確認しました。……日が完全に落ちます。夜間は視界が狭まりますので、ご注意ください。"]}),
        event('rush',345,push('van',['B'],[B]),march('van',[38.3,44.6],420,['vehicle','heavyInfantry']),mark('敵奪取班',B,30)),
        event('feint',360,spawn(units('mainBody','主力',['vehicle','vehicle','apc','artillery','fighter','attack'],
          [[38,49],[37.67,49.3],[38.06,48.37],[38.47,49.62],[37.11,48.84],[38.85,48.46]])),push('mainBody',['B']),march('mainBody',[38.3,44.6],570,['vehicle','apc']),{say:["粤北守備師団", "主橋 B の正面に敵主力！ 戦車と自走砲が押し寄せている、新兵大隊、手の空いた隊があれば支援を頼む！"]},{say:["リコ軍曹", "武江の正面、敵の反応が急に増えました。……ただ、少し動きが大げさな気もします。東の湞江側から目を離さないでください。"]}),
        event('heat',420,spawn(units('crossing','渡河隊',['was','was','mechanicalAssault','mechanicalAssault','mechanicalAssault',
          'infantry','infantry','infantry','engineer','apc'],[[52.01,61.93],[51.57,62.28],[52.06,61.37],[52.47,62.62],[51.11,61.84],
          [52.85,61.46],[51.71,63.06],[51.45,60.94],[53.2,62.44],[50.75,62.51]],2)),
          march('crossing',[51.5,59.5],480),mark('北岸に熱源反応',[52,62],60),{say:["リコ軍曹", "少佐、北岸の東で大きな熱源反応！ 解析します……陸戦型 W.A.S. を含む渡河部隊みたいです。橋のない水江の渡し H へ向かっています。位置、作戦図に出しました。"]}),
        event('ford',480,push('crossing',['H'],[[51.5,58]]),march('crossing',H,810,['was','mechanicalAssault','infantry']),
          march('crossing',[51.17,58.3],660,['engineer','apc'])),
        event('bridge',570,{bridge:{team:1,id:'hBridge',at:bridge,buildSec:60,builder:'crossing'}},
          mark('敵仮橋 架橋中',bridge,60),push('mainBody',['H','E','C']),{say:["リコ軍曹", "水江の渡し H に敵の工兵！ 仮橋を架け始めています、完成までおよそ60秒の見込みです！ 架かってしまうと敵の戦車が南岸へ渡ってきます。工兵を直接叩くか、地点攻撃で止めてください。"]}),
        event('expand',650,march('crossing',E,810,['mechanicalAssault','infantry'])),
        // 両渡河点が空けば、浅瀬を抜けた主力の別働隊が百旺大橋を渡って本営へ南下する。
        event('breakthrough',{all:[{at:480},{not:{at:570}},{site:'C',owner:1},{site:'H',owner:1}]},
          spawn(units('mainBody','浅瀬突破',['vehicle','vehicle','vehicle','vehicle','apc'],
            [[61.3,64.1],[61.5,64.2],[61.9,63.9],[61,64.1],[62.4,64.1]],4)),
          march('mainBody',[30.6,16.9],1440,['vehicle','apc'],[E,[40,38],[35.087,38.969],[32,36]]),
          march('crossing',[30.6,16.9],660,['mechanicalAssault'],[[43,42],[32,36]])),
        event('night',660,{flag:'checked660'},goal('夜明けまで C・E を保持せよ',930,'05:30')),
        event('infiltrate',810,push('crossing',['F'],[[46,52],[42,39]]),march('crossing',[37.7,31.6],1440,['was'],[[46,52],[42,39]]),{say:["リコ軍曹", "大橋丘陵 E の西を敵反応がすり抜けました！ 識別、出ました……陸戦型 W.A.S. です。南の補給拠点 F を狙っているみたいです。朝に着く増援の道もそこを通ります。"]},{say:["粤北守備師団", "補給拠点 F の予備隊、迎撃に出る！ 持ち場からは離れん、新兵大隊も挟んでくれ！"]}),
        event('dawn',930,{flag:'checked930'},spawn(units('armorBde','広州第1機甲',['vehicle','vehicle','vehicle','apc','infantry'],[]),southApproach,true),
          intent(0,'armorBde','hold',['B'],[[30.6,16.9],[37.7,31.6],[46,52]]),
          goal('橋頭堡 H を押し返せ',1200,'10:00'),{flash:{pre:["広州第1機甲旅団", "広州第1機甲旅団、南の幹線より到着した！ これより B の南東へ展開し、敵橋頭堡の側面を押さえる！"],from:'華南戦区司令部',to:'中央アジア新兵大隊',
          text:"緊急命令を下す。夜間の渡河で水江の渡し H に橋頭堡を許した。第1機甲旅団が西の側面を蓋する間に、新兵大隊は10時00分までに渡し H を奪還し、敵の仮橋を断て！",orders:'midop',post:["リコ軍曹", "緊急命令、作戦図に反映されました。夜が明けて視界が戻ります。少佐、H の橋頭堡を押し返しましょう。"]}}),
        event('counter',{all:[{at:930},{inside:{team:0,player:true,land:true,at:H,radiusKm:5}}]},
          spawn(units('mainBody','北岸反撃',['vehicle','heavyInfantry'],[[51.5,58],[51.17,58.3]],2)),push('mainBody',['H']),march('mainBody',H,1100,['heavyInfantry'])),
        event('second',{any:[{at:1200},{after:{event:'metH',sec:30}}]},
          spawn(units('second','第2梯団',['vehicle','vehicle','vehicle','heavyInfantry','was','apc','infantry','infantry'],
            [[38,49],[37.67,49.3],[38.06,48.37],[38.47,49.62],[37.11,48.84],[61,68],[60.67,68.3],[61.06,67.37]],2)),
          push('second',['B','C']),march('second',C,1440,['infantry','apc']),
          march('second',[38.3,44.6],1440,['was','vehicle','heavyInfantry']),push('mainBody',['B','C']),{say:["リコ軍曹", "北から新たな敵集団！ 識別、出ました……第2梯団と W.A.S. の補充みたいです。主橋 B と周田の浅瀬 C の両面へ来ます。"]}),
        event('final',1200,goal('本営 A・浅瀬 C・丘陵 E・渡し H を保持せよ',1440,'14:00')),
        event('slow',1380,{stopReinforcements:1},{say:["リコ軍曹", "……少佐、少し変ですね。敵の追加投入が急に止まりました。あれだけの数がいながら、深追いしてこないみたいです。……とにかく、予定時刻の14時00分まであと少しです。"]})
      ]
    },
    result:{winLog:['作戦成功','北江の防衛線を保持した。'],loseLog:['作戦失敗','防衛線を維持できなかった。'],
      win:'広州前面の主防衛線が整い、北江の防衛に成功した。',lose:'北江の防衛線を維持できなかった。'},
    talk:{
      before:[
        [null, "A.E.45年10月初め――バグダッドの解囲攻撃を挫いた中央アジア新兵大隊は、中東への緊急配備を解かれ、夜間空輸で本来の任地・極東戦線へ急行した。"],
        [null, "火星の最接近まで、あとわずか。極東から南下した共和国軍の先鋒は南嶺の山間を抜け、広州の北の玄関口・韶関へ迫っている。前日までの長雨で増水した北江を挟み、広州前面の防衛線を間に合わせるための24時間が始まろうとしていた。"],
        ["華南戦区司令部", "広州前面の主防衛線はまだ整っていない。明日14時00分まで、この川で敵の先鋒を止めろ。主攻は北西の京広幹線・主橋 B と見ている。新兵大隊は東の湞江――周田の浅瀬 C と大橋丘陵 E に入り、陣地を固めよ。"],
        ["リコ軍曹", "少佐、曲江南東の集結地へ展開しました。広州の備蓄廠から受領した車輌も、照合が終わっています。……気象と水位のデータを照会しました。雨は上がっていますが、前日までの長雨で武江も湞江も大きく増水しています。戦車が渡れるのは主橋と桂頭橋、それに東の周田の浅瀬 C だけみたいです。日が落ちる前に、まず C と E を押さえて陣地を作りましょう。"]
      ],
      win:[
        ["華南戦区司令部", "14時00分、広州前面の主防衛線が整った。よく持ちこたえたな、新兵大隊。これより計画どおり広州前面へ後退せよ。"],
        ["リコ軍曹", "……間に合いましたね。お疲れ様でした、少佐。北江工兵大隊から入電です。H の川岸の泥濘に足を取られた敵の W.A.S. が1機、自爆も回収もされずに残っていたそうです。広州の技術班が回収して運ぶと連絡がありました。"],
        ["リコ軍曹", "……少佐、もう一つ。軌道監視網の速報を照会しました。お待ちを……。……結果、出ました。火星の最接近に合わせた、低軌道での大規模な減速光です。進路の計算は……華南の沿岸。広州の、後ろ側です。……敵がここで深追いしなかった理由、どうやらそれみたいです。"]
      ],
      lose:[
        ["リコ軍曹", "少佐、北江の防衛線が破られました……。敵の先遣隊が南下路へ抜けています。……広州前面の布陣が間に合いません。これ以上の維持は困難です、後退を要請します。"]
      ]
    }
  };
})());
