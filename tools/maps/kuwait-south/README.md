# クウェート南部（kuwaitSouth）の盤を作ったスクリプト

第二章第1節「ホルムズ撤退」の盤（`data/terrain/kuwaitSouth.js`）を 2026-12-01〜02 に作ったときのもの。前は手元の `.shots/kuwait-map/gen/` にだけあったので、2026-12-05 にリポジトリへ移した。作り方の決まりは `docs/terrain.md`「1. 手順」、盤の中身は `docs/terrain/kuwaitSouth.md`。

取得したデータ（約21 MB）は入れていない。作り直すときは `data/` に取り直す。

| ファイル（`data/`） | 中身と取り方 |
|---|---|
| `base.json`・`minor.json` | OpenStreetMap の道路（Overpass API。© OpenStreetMap contributors, ODbL） |
| `wide.json` | 湾全体の海岸線と島（Overpass API） |
| `coast.pkl`・`roads.pkl` | 上の JSON をつないで間引いたもの（`roads.py` ほか） |
| `elev_km.npy` | 標高。AWS Terrain Tiles（terrarium、ズーム11）を 0.1 km 格子にしたもの |
| `sat_km.png`・`cls.npz` | 衛星写真のタイル（`hires.py`）と、その色から読んだ地面の種類 |

| スクリプト | すること |
|---|---|
| `geo.py` | 緯度経度 → 盤の km の式（x = (lon−47.5)×97.55−6、y = (lat−28.45)×110.9−2）と、線の間引き・つなぎ |
| `roads.py` | OSM の道路を上下線1本にまとめる |
| `hires.py` | 衛星写真のタイルを取って1枚にする |
| `gen.py` | 標高・海岸・道路・地面の種類・町の区画から `kuwaitSouth.js` を書き出す（`district-plan.js` は市街の区画の案） |
| `preview.py`・`preview_roads.py`・`ovl.py` | 確かめの図（衛星写真に道路や拠点を重ねる） |
