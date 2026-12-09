---
name: ship
description: War of Space の変更を出す手順。テスト、コミット、PR、CI の確認、マージ、試遊ページ（claude.ai の非公開ページ）の更新までを決まった手順で行う。変更ができて「PR にする」「マージする」「試遊ページに載せる」ときに使う。
---

# 変更を出す手順（/ship）

毎回同じ手順なので、考え直さずにこの順で進める。

ユーザーの Mac（2026-10-30〜）では GitHub MCP の代わりに `~/.local/bin/gh` を使う: PR は `gh pr create`、見張りは `gh pr checks <番号> --watch`（後ろで走らせる）、マージは `gh pr merge <番号> --squash --delete-branch`。Codex の作業はコミットする前に必ず差分を読み、Codex が回したテストの結果を確かめ、大事な数は自分でも早送りで確かめる（テストを回すのも Codex に任せてよい。2026-10-30）（`docs/collaboration.md`「Codex を手元から呼ぶ」）。

## 1. 確かめる
- 数値や台詞を変えた PR は、`npm test` の前に、変える前の値・言葉で `grep -rn` して確かめの側を直す（`docs/ground-tuning.md` 4。2026-11-29: 「二隻」→「2隻」で第6節、`directMorale===.08` で W.A.S. の確かめが落ちた）。CI の `smoke (ground)` が25分の制限で「取り消し」なら、確かめの失敗ではないので `gh run rerun <id> --failed`。
- `npm test` を走らせ、最後が「すべての確認に通りました。」であることを見る。出力はスクラッチパッドのファイルへ全部残し、`grep -n "✗"` で落ちたものを見る（2026-11-25: `| tail -6` だけを残したら「4件の確認に失敗」しか分からず、約20分の全部のテストをもう1回回した）。「✗ 実行中に例外」で終わったときは、そこから後の分野は走っていない。例外の出た分野と、まだの分野（ブラウザの部分は ground → npc → drill → space の順）を `npm run test:<分野>` で回してから PR にする（2026-11-17: 演習の始めのボタンの時間切れで演習と宇宙が走らず、宇宙だけ回し直したため、演習の名札の確かめの落ちを CI で初めて知った）。
- 分野だけ走らせるときは `npm run test:ground`・`test:drill`・`test:npc`・`test:space`（`tests/smoke.cjs` に分野の名前を渡す）。PR の前には `npm test`（全部）か、変えた分野と CI の結果で確かめる。
- マージは、4つの確認がすべて成功（SUCCESS）になってから。`gh pr checks <番号> --watch` の終わり方だけで決めず、`gh pr view <番号> --json statusCheckRollup` で全部の結論を見る（2026-11-12: 30分の制限で打ち切られた CI のままマージした）。
- 画面が変わる変更は、スクリーンショットを1枚見て確かめる（`test-results/` か、スクラッチパッドの確認用スクリプト）。ユーザーは iPhone でも遊ぶので、文字や部品の大きさが変わるものはスマホの大きさ（390×780、`deviceScaleFactor:3`、`isMobile`）でも撮る（2026-11-06）。
- 足した確かめは、その場合を本当に通るかを見る（2026-11-06: 新しく作った空の打撃群を解散して「支隊も消える」を確かめたつもりで、前提が空のまま落ちた）。
- `npm test` と、ほかのブラウザを使う確かめ（早送り、スクリーンショット）を同時に走らせない。実時間に頼る確認が落ちることがある。
- 宇宙の第6節「第二段階で任務欄に一瞬『目標更新中』…戦艦の道」の確かめは、ユーザーの Mac では、早送りを何回も回したあとに続けて2回落ちた（2026-11-25 #507。地上だけの変更で、CI では通った）。実時間で 1.7秒＋0.3秒待って、戦艦の道が描かれたかを見ているため。変更が宇宙に触れないなら、CI の `smoke (space)` で確かめる。
- 台詞や資料だけの直しでも、push の前に `npm test` を回す。テストは台詞の言葉や話し手を見ている（2026-11-07: 第1節の会話の最初をナレーションにして先に push したら、話し手の名前を見る確かめが CI で落ちた）。テストが走っているあいだは、作業フォルダのファイルを変えない（読み込むたびに今のファイルを使うので、途中で変えると混ざる）。

## 2. コミットと PR
- `main` にいたら `git checkout -b <話題の短い英語名>`。1つの PR は1つの話題。
- コミットの文は日本語で、何をしたかを1行目に書く。末尾にシステムが指定する帰属の行（Co-Authored-By と Claude-Session）を付ける。
- `git push -u origin <ブランチ>`。
- PR は GitHub MCP の `create_pull_request`（owner `beikutopoteto`、repo `war-of-space`、base `main`）。本文は「変更」「確認」の2見出しで短く。末尾にシステムが指定する帰属の行を付ける。
- `subscribe_pr_activity` で PR を見張る。

## 3. CI とマージ
- ユーザーの Mac での CI の待ち方（2026-11-04）: PR を作った直後の `gh pr checks --watch` は「no checks reported」で終わる。20〜40秒おいてから（前に置く `sleep` はハーネスに止められる。2026-11-13 は PR を作った直後の `gh run list` にもう走りが出ていたので、まずそのまま呼ぶ）、最新のコミットの `headSha` で `gh run list` から走りを選び、`gh run watch <id> --exit-status` を後ろで走らせる。`gh run watch` は CI の途中で抜けることがある（2026-11-05）。抜けたら `gh run view <id> --json status,conclusion,headSha` で `completed` と `success`、最新のコミットであることを見てからマージする。同じ PR へ間を空けずに push を重ねない（CI が同時に走り、どの結果か分かりにくく、実時間に頼る確認も落ちやすい）。直しはまとめて1回で push する。
- CI（`smoke (ground)`・`smoke (drill)`・`smoke (npc)`・`smoke (space)` の4つ、2026-11-12 に分けた）の結果は、GitHub の通知で届くのを待つ。通知が来たら `pull_request_read` の `get_check_runs` で確かめる。通知の `head_sha` が PR の最新のコミットか見る（前のコミットの CI の知らせも届く）。
- 成功なら `merge_pull_request`（`merge_method: squash`）。CI の結果を見てから、別のコマンドでマージする（2026-11-04: `gh pr checks` とマージを1行に続けて、落ちた CI のまま #289 をマージした。落ちたのは時々落ちる第6節の確認で、回し直すと通った）。失敗なら原因を直して push する（テストを消したり飛ばしたりしない）。
- 先に別の PR をマージしたせいで食い違いが出たら、`git merge origin/main` で取り込み、テストしてから push する。
- PR の CI は `main` と合わせた形で走る。`main` に別の PR が入ると、前に通った PR でも落ちることがある（2026-11-06 #334: #335 でデバッグの全作戦クリアが巡洋艦6隻も置くようになり、強襲母艦の確かめの「戦闘の規模 34隻」が40隻になった）。長く開いている PR は、マージの直前に最新のコミットの CI を見る。
- マージ後: 作業フォルダ（`~/dev/wos-*`）は `git fetch origin main -q && git checkout -q main && git reset -q --hard origin/main` でよい。本体（`~/dev/War-of-space`）にはユーザーの手元だけの版（`docs/PROJECT_STATUS.md` など）があるので、`git fetch -q origin && git merge --ff-only origin/main` にする（`reset --hard` は手元の版を消す。2026-11-13）。止まったら手元の版を別の場所へ写してから取り込み、戻す。`gh pr merge --delete-branch` で、そのブランチの作業フォルダ（ワークツリー）も消えていることがある（2026-11-06）。`git worktree prune` で表を片付ける。作業フォルダを消す前に、git に入らない写真（`.shots/`・`.samples/`・`test-results/`）と、`docs/PROJECT_STATUS.md` の「消さない」を確かめる（`docs/collaboration.md` の手順 5。2026-11-25 に #500 の写真を消した）。

## 4. 試遊ページを載せ直す（ゲームの中身が変わったときだけ）
資料だけ、テストだけの変更なら載せ直さない。Artifact ツールで次のとおり呼ぶ。
- `url`: `https://claude.ai/artifact/TZwfsz3vsyF6sgY3YYxPk1`
- `file_path`: `/home/user/War-of-space/index.html`
- `label`: 変更の短い名前
- `files`:

```json
{"battle/base.js":"battle/base.js","battle/battle.css":"battle/battle.css","battle/cut.js":"battle/cut.js","battle/effects.js":"battle/effects.js","battle/ground-aa.js":"battle/ground-aa.js","battle/ground-air-missions.js":"battle/ground-air-missions.js","battle/ground-air-orders.js":"battle/ground-air-orders.js","battle/ground-air.js":"battle/ground-air.js","battle/ground-air-patrol.js":"battle/ground-air-patrol.js","battle/ground-drone.js":"battle/ground-drone.js","battle/ground-weather.js":"battle/ground-weather.js","battle/ground-area.js":"battle/ground-area.js","battle/ground-ballistics.js":"battle/ground-ballistics.js","battle/ground-drill.js":"battle/ground-drill.js","battle/ground-fx.js":"battle/ground-fx.js","battle/ground-naval.js":"battle/ground-naval.js","battle/ground-plan.js":"battle/ground-plan.js","battle/ground-scatter.js":"battle/ground-scatter.js","battle/ground-shapes.js":"battle/ground-shapes.js","battle/ground-sight.js":"battle/ground-sight.js","battle/ground-strike.js":"battle/ground-strike.js","battle/ground-supply.js":"battle/ground-supply.js","battle/ground-transport.js":"battle/ground-transport.js","battle/ground-visuals.js":"battle/ground-visuals.js","battle/ground-lod.js":"battle/ground-lod.js","battle/ground-map.js":"battle/ground-map.js","battle/ground-volley.js":"battle/ground-volley.js","battle/ground.js":"battle/ground.js","battle/ground-script.js":"battle/ground-script.js","battle/ground-flash.js":"battle/ground-flash.js","battle/ground-mission.js":"battle/ground-mission.js","battle/hud.js":"battle/hud.js","battle/loop.js":"battle/loop.js","battle/npc-core.js":"battle/npc-core.js","battle/npc-ground.js":"battle/npc-ground.js","battle/npc-space.js":"battle/npc-space.js","battle/scene.js":"battle/scene.js","battle/shapes.js":"battle/shapes.js","battle/sim.js":"battle/sim.js","battle/state.js":"battle/state.js","battle/terrain.js":"battle/terrain.js","battle/tutorial.js":"battle/tutorial.js","battle/units.js":"battle/units.js","data/bonuses.js":"data/bonuses.js","data/briefing-gulf-war-3.js":"data/briefing-gulf-war-3.js","data/briefing-mesopotamia.js":"data/briefing-mesopotamia.js","data/briefing-mideast.js":"data/briefing-mideast.js","data/command-icons.js":"data/command-icons.js","data/earth.js":"data/earth.js","data/ground-fields.js":"data/ground-fields.js","data/ground-org.js":"data/ground-org.js","data/ground-rules.js":"data/ground-rules.js","data/npc-doctrines.js":"data/npc-doctrines.js","data/operations.js":"data/operations.js","data/ships.js":"data/ships.js","data/tech.js":"data/tech.js","data/terrain/baghdad.js":"data/terrain/baghdad.js","data/terrain/baikonur2.js":"data/terrain/baikonur2.js","data/terrain/exercise2.js":"data/terrain/exercise2.js","data/terrain/kuwaitSouth.js":"data/terrain/kuwaitSouth.js","data/terrain/wide-fields.js":"data/terrain/wide-fields.js","marks.js":"marks.js","prep-bg.js":"prep-bg.js","prep-dock.js":"prep-dock.js","prep.css":"prep.css","prep.js":"prep.js"}
```

`battle/` や `data/` や最上位にファイルを足したら（2026-11-04 の `prep-bg.js` など）、この表と下の `git archive` にも足す。

票3のkm変換・出撃配備は既存の `battle/terrain.js` に含まれる。`tools/ground-start-snapshot.cjs` と `tests/ground-forces.cjs`、固定配備の実測JSONは確認用で、filesの表・`git archive` の配信一覧・`index.html` のscriptには加えない。

ユーザーの Mac（2026-10-31）: 載せるファイルは作業ディレクトリかスクラッチパッドの中に限られる。`git archive origin/main index.html battle data marks.js prep.js prep.css prep-bg.js prep-dock.js battle/terrain.js battle/ground.js battle/ground-script.js battle/ground-naval.js battle/ground-plan.js battle/ground-volley.js battle/ground-area.js battle/ground-sight.js battle/ground-ballistics.js battle/ground-air.js battle/ground-air-patrol.js battle/ground-drone.js battle/ground-air-orders.js battle/ground-air-missions.js battle/ground-scatter.js battle/ground-shapes.js battle/ground-aa.js battle/ground-strike.js battle/ground-transport.js battle/ground-drill.js battle/ground-supply.js battle/ground-map.js data/ground-org.js data/ground-rules.js data/briefing-mideast.js data/briefing-gulf-war-3.js data/briefing-mesopotamia.js data/terrain/baghdad.js data/terrain/exercise2.js data/terrain/baikonur2.js data/terrain/kuwaitSouth.js data/terrain/wide-fields.js data/ground-fields.js data/command-icons.js data/npc-doctrines.js battle/npc-core.js battle/npc-ground.js battle/npc-space.js | tar -x -C <スクラッチパッド>/play` で写し、`file_path` を `<スクラッチパッド>/play/index.html`、`root` を `<スクラッチパッド>/play` にする。前の会話のページなので、先に `action:"read"` で読む。

コミット・push・マージがオートモードの安全チェックで止まったら、回り道をせずユーザーに承認を聞く（`開発環境/.claude/settings.local.json` の許可は、セッションを開き直すと効く）。

### 公開が断られたとき
- 前の会話の試遊ページは、載せる前に `action:"read"` を `paths` なしで読む（ページそのもの）。`paths` でファイルだけ読んでも「今の版を見ていない」と断られる（2026-11-06）。断られて渡された今の版が前の `main` と同じなら、同じ中身をもう一度送れば通る。
- 「前に載せたファイルを読んでいない」と断られたら、`action:"read"` の `paths` で出ているファイルを読み、中身が前の `main` と同じこと（`git show <前のmain>:<file> | sha256sum`）を確かめてから載せ直す。

### 「先に乗せて」と言われたとき（2026-11-05）
- 作業中の版（コミット前でも）を、いつもの試遊ページへ先に載せる（写すのは `git archive` でなく作業フォルダから `cp -R index.html battle data marks.js prep.js prep.css prep-bg.js prep-dock.js <スクラッチパッド>/play/`）。テスト・PR・マージはそのあと続け、マージ後に `main` と同じ中身なら載せ直さない。

### マージの前に試したいと言われたとき（2026-10-30）
- いつもの試遊ページは `main` のまま。PR の版はスクラッチパッドに `index.html`・`battle/`・`data/`・`prep.js`・`prep.css` を写し、`root` をその場所にして新しい試しのページとして載せる（`url` は付けない。同じ `file_path` で載せ直せば同じページ）。マージしたら、いつものページを更新し、試しのページは聞いてから消す（2026-10-30 の試しのページは消した）。
- 試しのページはセーブが別（最初から始まる）。載せたときに、いつものページと何が違うか、どこを見ればよいか（デバッグで何を押すか。例: 戦艦は「全作戦クリア」）を添える（2026-11-06: ユーザーがいつものページで探して「変わってない」と言った）。
- 大きな変更を試しのページで遊んでもらう間に `main` が進んだら、PR に `main` を取り込み、試しのページにも載せ直す。承認でマージしたら、いつものページを載せ直し、試しのページを消してよいか聞く。

## 5. 報告
- ユーザーへは日本語で短く: 何が変わったか、PR 番号、試遊ページを更新したか。
- 「PR がマージされた」という通知には一言だけ返す。
