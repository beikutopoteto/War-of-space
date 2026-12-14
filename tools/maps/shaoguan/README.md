# 韶関（shaoguan）の地形を作る

第二章第3節「北江防衛戦（仮）」の盤。作業票1〜5（高さ・川と水・地面の種類・遮蔽の森・道路・橋・山崩れ・ランドマーク・町・細かい植生）まで完了。設計は [docs/terrain/shaoguan.md](../../../docs/terrain/shaoguan.md)。

## 取得と書き出し

このフォルダから実行する。Python 3.10 以降と NumPy、SciPy、Pillow、Shapely 2.1 以降、Matplotlib（contourpy）、PyOsmium を使う。`data/` と `out/` は手元だけ（コミットしない）。

```sh
mkdir -p data
python3 -m pip install --target data/vendor numpy scipy pillow 'shapely>=2.1' matplotlib osmium
export PYTHONPATH="$PWD/data/vendor${PYTHONPATH:+:$PYTHONPATH}"
curl -fL --retry 3 https://download.geofabrik.de/asia/china/guangdong/guangdong-261211.osm.pbf -o data/guangdong.osm.pbf
python3 hires.py          # 標高と衛星写真（約40秒）
python3 osm.py            # PBF から川・水面・土地利用・地名・道路と鉄道（約2.5分。--parts roads で道路だけ）
python3 gen.py            # data/terrain/shaoguan.js と out/design.json・out/report.json（約20秒。道路は roads.py、町は towns.py）
python3 preview.py        # out/shaoguan-overlay.png と shaoguan-roads-overlay.png（衛星写真に重ねた図）
cd ../../.. && node tools/maps/shaoguan/place-vegetation.cjs  # 作業票5: 細かい植生を data/terrain/shaoguan.js に焼き込み
node tools/maps/shaoguan/check.cjs                            # 川・浅瀬の通行、架橋、盤の塗り、道路・橋・落ちた橋・山崩れ
node tools/maps/shaoguan/check-towns.cjs                      # 町・街路の接続検査
node tools/maps/shaoguan/shots-towns.cjs                      # 市街・ランドマーク・植生の描画確認と接地検査
```

- **OpenStreetMap**: 公開の Overpass（overpass-api.de）はこの端末からの問い合わせを断ったため（2026-12-12）、[Geofabrik の Guangdong 抽出](https://download.geofabrik.de/asia/china/guangdong.html)（2026-12-11T21:21:20Z）を使った。`osm.py` は盤＋4 km の範囲から、川・水路の中心線（`channels`）、水面と湿地（`water`）、土地利用（`cover`: 林・森・農地・草地・低木・裸岩・市街など）、地名と山頂（`places`）を `data/osm-*.json` に書く。日付つきの抽出が消えたら Geofabrik の `guangdong-latest.osm.pbf` を使う（数は少し変わる）。[© OpenStreetMap contributors, ODbL](https://www.openstreetmap.org/copyright)
- **標高**: [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) の Terrarium、ズーム12。`hires.py` が盤の外20 kmまでを 0.1 km 格子で `data/elev_km.npy` に書く（`R×256 + G + B/256 − 32768` m）。1画素だけ負の値（欠測）があり、`gen.py` が周りの中央値で埋める。
- **衛星写真**: [Esri World Imagery](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer) のズーム12を 0.04 km/画素に投影して `data/sat_km.png`。林（暗い緑）の判定と重ね図に使う。
- 元のタイルは `data/tiles/` に残り、2回目からは取りに行かない。macOS の Python が証明書で止まるときは `SSL_CERT_FILE=/etc/ssl/cert.pem python3 hires.py`。
- **道路と橋**（`roads.py`）: `osm.py` が `data/osm-roads.json` に、高速〜県道（motorway〜tertiary）と、どの種類の道でも橋（`bridge`）、鉄道を書く。`roads.py` は案内点（`select_routes`）を通る最短の道を選び、三川（武江・湞江・北江）の交点を、残す橋（`KEPT_BRIDGES`、OSM の way の id）・落ちた橋（道路を岸で切る）に分ける。爆破できる橋は `objects.opBridgeSites`（作戦データの `op.groundBridges` に入れる）。山崩れは `LANDSLIDES`。macOS では `python3.10` と `PYTHONPATH=$PWD/data/vendor` で動かした。
- 座標の式は `geo.py` の1つだけ（作戦説明の見本 `tools/maps/briefing-sample-shaoguan.cjs` と同じ南西原点と係数）。

## ゲームでの見方

`index.html` にはまだ足していない（地形の確認だけなので）。`shots.cjs` は `data/terrain/shaoguan.js` をページに足し、隠しの仮作戦（見本の A と北の山を仮の本営にし、爆破できる橋を `op.groundBridges` で置く）を実行時に作って開く。`data/operations.js` は変えない。
