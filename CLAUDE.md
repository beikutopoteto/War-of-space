# CLAUDE.md

着手時は `node tools/work.cjs` で正本・禁止事項・確認を選び、完了前に `node tools/work.cjs --diff` で漏れを点検（[使い方](docs/work.md)）。

宇宙艦隊戦の 3D リアルタイムストラテジー「War of Space」の試作。ブラウザだけで動く。詳しくは下の資料。

## 会話・共通の行動規範（全モデル共通: `docs/conduct.md`）
- 日本語で、短く結論から。着手前に正本とコードを照合し、確定設定の無断変更・依頼範囲外のついで変更を禁止、完了前に全行 `git diff` を監査する（詳細: `docs/conduct.md`）。
- 判断に迷う点はまず資料・コードを確認し、ユーザーに聞く前に他モデル（Neon・Astra・Opus）へ相談して決める。ユーザー確認は好み・大筋・不可逆操作に限り選択式で（`docs/requests.md`、読み違えや新表現は都度追記）。
- 見た目（アイコン・形・色）は見本画像で許可を得てから入れる（2026-10-03、方向性は `docs/spec.md`）。
- ユーザー決定の仕様（`docs/spec.md`）は変えない。変更前に読む。仮の数値は「仮」と書き `docs/menu.md` へ記録。

## 作業の進め方
- 正本はこのリポジトリ。ブランチを切って PR にし、`main` へ直接 push しない。マージは Claude の判断で随時よい（ユーザー決定 2026-10-02）。テストが通ってから。
- OpenAI Codex と同じリポジトリで交代に作業する（ユーザー決定 2026-10-29）。ブランチは `claude/<話題>`、止まる前に作業中のコミットを push し、PR に引き継ぎを書く。分担（作業票のコードは Codex、計画・測ること・git・資料・試遊ページは Claude）と Codex の呼び方・モデルは `docs/collaboration.md`、今の分担（ふだん／Codex 多め）は `docs/PROJECT_STATUS.md`、Codex の入口は `AGENTS.md`。セッションの最初に試遊ページと `main` を比べ、違えば載せ直す。
- 変更ができたら聞かずに `/ship`（`.claude/skills/ship/SKILL.md`）で最後まで: テスト → PR → CI → マージ → 試遊ページの更新（ゲームが変わったとき）→ 短い報告。止めるのはテストが直せないときと、ユーザーの判断が要るときだけ。
- 資料の整理とこのファイルの圧縮は `/tidy-docs`（「整理して」で、やり方の見直しもまとめて）。物語の叩き台と台詞の書き直しは `/story-draft`（置き場所はスキルの表）。
- サブエージェント（`wos-dev` 実装、`wos-story` 物語の考証、`wos-strategy` 部隊の動き、`wos-balance` 数値、`wos-ai` CPU の動き）の使い分けは `docs/collaboration.md`「サブエージェント」。
- トークン節約: 資料は必要なものだけ。大きなファイルは grep で場所を探してその部分だけ読む。確認用スクリプトはスクラッチパッドに置く。

## 資料（必要なときだけ読む）

| ファイル | 中身 |
|---|---|
| `docs/conduct.md` | 全モデル共通の行動規範（正本照合・設定不改変・Diff 監査・他モデル相談） |
| `docs/collaboration.md` | Codex との共同作業（手順・テスト・ブランチ・引き継ぎ・Git 運用） |
| `docs/PROJECT_STATUS.md` | 作業中のブランチと担当、次の一手（引き継ぎ用の短いメモ） |
| `docs/DECISIONS.md` | コードの形と作業の進め方の判断と理由 |
| `docs/requests.md` | 指示の読み方（言い換え・範囲・質問・承認） |
| `docs/spec.md` | ユーザー決定の仕様（見た目・操作・メニュー・技術ツリー・艦種・索敵・W.A.S.・部隊名） |
| `docs/menu.md` | 画面の流れ・細かい操作・仮の数値 |
| `docs/roadmap.md` | 完成の定義・現在地・次にやること・注意点・フェーズ |
| `docs/history.md` | これまでの経緯・ユーザー判断一覧 |
| `docs/campaign.md` | キャンペーン作戦表・各節の実装メモ |
| `docs/chapter1.md` | 第一章の物語の正本 |
| `docs/chapter2.md` | 第二章の物語の正本（叩き台） |
| `docs/ground-redesign-plan.md` | 地上・海上戦の再設計 |
| `docs/terrain.md` | 地上戦の地形方針（作戦ごとは `docs/terrain/`） |
| `docs/supply.md` | 地上戦の補給と士気 |
| `docs/npc-doctrine.md` | NPC 規範行動（指揮官の層・陣営性格・強さ・確かめ方） |
| `docs/ground-script.md` | 地上の台本 |
| `docs/ground-structure.md` | 地上のコード整理 |
| `docs/weather.md` | 天候（雲・雨・雷・雪） |
| `docs/riko.md` | リコ軍曹の話し方と考え方（台詞前に読む） |
| `docs/story.md` | 世界設定（年表・D-RAMS・W.A.S.・拠点・火星・勢力・暦） |
| `docs/tutorial.md` | チュートリアル（カリュブディス）計画 |
| `docs/maps.md` | 天体とマップの作り方・確かめ方・好み |
| `docs/models.md` | 3Dモデル（好みとノウハウ 4.1・建物と都市 16） |
| `docs/code.md` | コード構成（読み込み順・保存・画面遷移・確認） |
| `docs/reports/` | Codex の評価・価格の見積もり、監査の報告 |
| `docs/plans/` | 作戦の布陣とブリーフィングの図（`.png` と `.py`） |

## ファイルと動かし方（詳しくは `docs/code.md`）
- ビルド不要。`file://` でも動くよう ES モジュールでなく普通の `<script>` で読む。Three.js r128（新しい API はない）、CDN は cdnjs と jsdelivr の `three@0.128.0`。
- `index.html` は骨組みだけ。`data/` はゲームのデータ（`window.WOS_DATA`、数値や作戦はここだけ直す）。`battle/` は戦闘画面。`prep.js` / `prep.css` はタイトル〜出撃〜艦隊編集〜技術ツリー。
- 地上: 規則 `data/ground-rules.js`、台本 `battle/ground-script.js`。
- 保存は localStorage の `wos.save.v1`。形式を変えたら `migrate()` で古いデータを直す。
- 確認: `npm install` のあと `npm test`（ヘッドレス Chromium）と `npm run check-docs`。PR ごとに GitHub Actions でも走る。
- 試遊ページ: https://claude.ai/artifact/TZwfsz3vsyF6sgY3YYxPk1（非公開。GitHub Pages は公開になるので使わない）。

## いつも守ること
- 版権の名前は使わない。自軍「地球連合」（青）、敵「惑星共和国（アストラルリパブリック）」（赤）、要塞「カリュブディス」。「W.A.S.」を使い「M.A.S.」は使わない。
- 画面を隠さない。新しい UI は小さく半透明で、たためるようにする。
- 販売は PC 向けだけ（ユーザー決定 2026-10-03）。スマホ・狭い画面向けの調整は足さない。
