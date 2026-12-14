# 地上の台本

実装 2026-11-14（Codex、レビュー前）。第二章の作戦用の土台。既存の宇宙の出来事は使わない。

```js
groundScript:{
  objective:'本営 B を守る',
  loseText:'本営 B を失うか全滅で敗北',
  win:{any:[{hold:{site:'B',team:0,until:300}},{wiped:1}]},
  lose:{any:[{lost:'B',team:0},{wiped:0}]},
  events:[{id:'reinforce',when:{at:60},do:[{say:['演習管制','増援']}],once:true}]
}
```

作戦の始めから置く壊せる橋は作戦データの `groundBridges:[{id:'B',at:[xKm,yKm],hp:40,team:0,label:'橋名'}]`（2026-12-11、`battle/ground-transport.js` の `groundOpBridgesInit`）。reset で完成済みの工兵の橋として登録し、川を直角にまたぐ短い橋になる。地点攻撃で壊れ、`{bridgeDown:'B'}` でも落ちる。hp の既定は工兵の橋（仮）、team の既定は0、label の既定は「仮設橋（両軍通行可）」。地形の静的な橋（`objects.bridges`）の無い川の上に置く。川幅の上限は見ない。

時刻はすべて `gameSec`（地上の時間倍率を掛けたゲーム秒）。`opClock` / `CLOCK_RATE`（作戦時計の分）とは別。任務欄は `hold` の期限を「あと N 秒」で示す。勝敗は拠点の占拠更新後に毎ステップ、負けから先に判定。出来事だけ0.5ゲーム秒ごと。`once` は省略時true。falseなら条件が真の間、判定のたびに繰り返す。`after` はその出来事が直近に発生したゲーム秒から数える。

## 条件（when・win・loseで共通）

| 部品 | 意味 |
|---|---|
| `{at:秒}` | 時刻が秒以上 |
| `{site:'B',owner:0}` | 拠点の現在の持ち主。nullは中立 |
| `{lost:'B',team:0}` | 初めか試合中にその軍が持った拠点が、今その軍のものでない |
| `{power:{team:1,below:.5}}` | 生きている隊の耐久＋離脱時の耐久が、初期耐久＋増援出現時の耐久の合計の割合を下回る（境界と同値では偽） |
| `{inside:{team:0,at:[x,y],radiusKm:3,count:1}}` | 円内にその軍の生きている隊がcount隊以上。搭乗中・出口から離脱済みは数えない。player:true で友軍を除外 |
| `{flag:'名前'}` | 旗が立っている |
| `{after:{event:'id',sec:30}}` | 指定出来事が起きてからsec秒以上 |
| `{hold:{site:'B',team:0,until:300}}` | 時刻がuntil以上、その時点でその軍の拠点（連続保持の条件ではない） |
| `{exited:{team:0,count:3}}` | 出口から離脱した隊がcount以上 |
| `{wiped:1}` | 生きている隊が0、かつ出口から離脱した隊も0 |
| `{all:[…]}`・`{any:[…]}` | 全部・どれか |

`win` / `lose` は条件の代わりに `[{when:<条件>,text:'結果の文',log:['話し手','通信']},…]` とも書ける。上から最初の成立理由を結果画面と通信に使う。textやlogの省略時は従来の `op.result` を使う。

## すること（do）

| 部品 | 中身 |
|---|---|
| `{spawn:{team:1,units:[…],via:'edge'}}` | 自軍0または敵1の部隊を出す。unitsは `{name,kind,at:[xKm,yKm],band}`。edge / sea は指定地点に出す。海の艦もseaで書ける（kind:'sea', type等） |
| `{spawn:{team:1,units:[…],via:'air',warnSec:20,descentSec:10}}` | 出来事発生時に赤い予告円と残り秒。warnSec後に出現、descentSecの間は移動・攻撃不可、被弾1.5倍（仮） |
| `{say:['話し手','文']}` | logEventで通信 |
| `{objective:'文'}` | 任務欄の目標を更新。初期文はgroundScript.objective、省略時op.win.text |
| `{goalShort:'文'}` | 任務欄（地形マップつき、2026-12-10）の上に出す短い目標。初期文は groundScript.goalShort、省略時は objective |
| `{flash:{pre,from,to,text,orders,post}}` | 作戦中の緊急通信（2026-12-09、`battle/ground-flash.js`）。pre（会話欄の一言）→ 緊急通信の枠（from → to、text）→ 命令の枚（`op.briefing[orders]`、作戦説明の画面）→ post（会話欄の一言）。その間は戦闘が止まり、速さは変えない。物語の設定がオフでも出す。台詞は全部記録にも残す。自動モードと step 直叩きの早送りでは記録だけ |
| `{frontLine:{id,label,pts:[[x,y],…]}}` | 戦場とミニマップに線を引く（新しい前線など、2026-12-10）。西から東へ引くと右（南）が敵の側で、そちらに歯。左下のマップの「前線」で隠せる |
| `{setWin:<条件>}`・`{setLose:<条件>}` | 試合中の勝敗条件を差し替える。結果理由の一覧も使用可 |
| `{intent:{team:1,type:'hold',zones:['F'],until:600,style:'firm'}}` | 指揮官の意図を上書き。既存seize / hold / delay / withdrawだけ。次の判断で読む |
| `{bridge:{team:1,id:'hBridge',at:[x,y],buildSec:60,builder:'敵工兵中隊'}}` | 台本で架ける仮橋（2026-12-11）。builder はその軍の工兵の中隊名（無ければ同じ `force` の工兵の一番近い隊）。工兵が川岸へ行き buildSec 秒（省略時は工兵の架橋秒）かけて架ける。見せ方は工兵の架橋と同じ。工兵が倒れる・別命令で中止。途中の橋も耐久 hp（省略時は工兵の橋）を持ち、地点攻撃で0になると中止。工兵が居ない・死んでいる・岸へ行けない・同じ id がある時は何もしない。川幅の上限は見ない |
| `{bridgeDown:'B'}` | その id の橋（作戦データの `op.groundBridges` や台本の橋。途中でも）を落とす。完成した橋なら経路を引き直す |
| `{owner:{site:'C',team:1}}` | 拠点の持ち主を変更。両軍の占拠進捗を0へ |
| `{march:{force:'crossing',kinds:['was'],at:[37.7,31.6],via:[[46,52]],until:1440}}` | 指定戦力の地上部隊へ移動命令。kinds 省略は全兵科。until まで NPC の再配分を止める。at 省略なら移動させない |
| `{stopReinforcements:1}` | 以降に失った指定軍の中隊を出直しの列に加えない。手配済みの増援は残す |
| `{flag:'名前'}` | 旗を立てる |
| `{mark:{label:'敵の増援',at:[x,y],sec:30}}` | 地図に印。sec後に消す、省略で永続 |
| `{exit:{id:'west',team:0,at:[x,y],radiusKm:2}}` | 出口と印。その軍の地上の隊が円内に入れば離脱。死亡扱いにせずfleetsに残し、描画・選択・被弾・占拠から除く |
| `{end:'win'}`・`{end:'lose'}` | 即終了 |

地形の座標はkm。初期部隊と増援は共通の `groundInitUnit(f)` で高さ・通行可能地点・持ち場・モデル・名札・索敵・補給を初期化。自軍増援は編成の独立中隊に、敵増援は指揮官がいる場合に次の判断から入る。

## 状態と互換性

`battle/ground-script.js` の判定 `groundScriptEval(script,state)` は純粋関数。stateは time、sites（id / owner / heldBy）、teams（initial / power / alive / exited）、units（team / alive / exited / embarked / at）、flags、done（出来事id→秒）、eventsDueを持つ。返り値は actions / end / why と発生したidの fired。入力は書き換えない。

適用 `groundScriptStep(dt)` は試合中の状態に旗・済んだ出来事・印・出口・増援・予告待ち・条件と目標と意図の上書き・持ち主の履歴を持つ。現在の持ち主は従来どおり試合中のgroundSites。作戦データのopは書き換えない。resetで作り直す。

台本がなくても従来の `win.type` は動く。敵本営の占領か全滅、支援以外の全拠点占拠、自軍全滅を内部で条件へ変換する。案内の進行と完了は既存の処理、スキップ時はA占拠。既存の任務欄の文は維持。groundScriptのwin / lose指定があれば優先する。

天候変更・友軍として出す部隊は後で（ユーザー決定2026-11-14）。プレイヤーと敵の共有命令（布陣・進撃計画・実行・停止防衛）はこの票では扱わない。

## 確認

- `node tests/ground-script.cjs`：条件・組合せ・once・after・全アクション返却・入力不変。
- `node tools/ground-script-check.cjs`：実画面の適用と早送り。1600×900の写真は `test-results/ground-script-warning.png`、結果は同じ場所のground-script-browser.json。
- `npm run test:ground`：上記のNode検証と実画面検証を既存の地上検証と一緒に実行。
- 演習 `groundScriptTest` はhidden:true / debug:true。デバッグの「作戦と画面を自由に選ぶ」が有効なときだけ演習一覧に表示。ほかの隠し作戦は出さない。

仮の数値は `docs/menu.md`「地上の台本の仮の数値」。
