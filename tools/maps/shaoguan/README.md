# 韶関（shaoguan）の地形を作る

第二章第3節「北江防衛戦（仮）」の盤。今は作業票1・2（高さ・川と水・地面の種類・遮蔽の森）だけ。設計は [docs/terrain/shaoguan.md](../../../docs/terrain/shaoguan.md)。

## 取得と書き出し

このフォルダから実行する。Python 3.10 以降と NumPy、SciPy、Pillow、Shapely 2.1 以降、Matplotlib（contourpy）、PyOsmium を使う。`data/` と `out/` は手元だけ（コミットしない）。

```sh
mkdir -p data
python3 -m pip install --target data/vendor numpy scipy pillow 'shapely>=2.1' matplotlib osmium
export PYTHONPATH="$PWD/data/vendor${PYTHONPATH:+:$PYTHONPATH}"
curl -fL --retry 3 https://download.geofabrik.de/asia/china/guangdong/guangdong-261211.osm.pbf -o data/guangdong.osm.pbf
python3 hires.py          # 標高と衛星写真（約40秒）
python3 osm.py            # PBF から川・水面・土地利用・地名（約2.5分）
python3 gen.py            # data/terrain/shaoguan.js と out/design.json・out/report.json（約12秒）
python3 preview.py        # out/shaoguan-overlay.png（衛星写真に重ねた図）
cd ../../.. && node tools/maps/shaoguan/check.cjs      # 川・浅瀬の通行、架橋、盤の塗り
node tools/maps/shaoguan/shots.cjs                    # ゲームの描画の写真と重さ（out/game-*.png、game-weight.json）
```

- **OpenStreetMap**: 公開の Overpass（overpass-api.de）はこの端末からの問い合わせを断ったため（2026-12-12）、[Geofabrik の Guangdong 抽出](https://download.geofabrik.de/asia/china/guangdong.html)（2026-12-11T21:21:20Z）を使った。`osm.py` は盤＋4 km の範囲から、川・水路の中心線（`channels`）、水面と湿地（`water`）、土地利用（`cover`: 林・森・農地・草地・低木・裸岩・市街など）、地名と山頂（`places`）を `data/osm-*.json` に書く。日付つきの抽出が消えたら Geofabrik の `guangdong-latest.osm.pbf` を使う（数は少し変わる）。[© OpenStreetMap contributors, ODbL](https://www.openstreetmap.org/copyright)
- **標高**: [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) の Terrarium、ズーム12。`hires.py` が盤の外20 kmまでを 0.1 km 格子で `data/elev_km.npy` に書く（`R×256 + G + B/256 − 32768` m）。1画素だけ負の値（欠測）があり、`gen.py` が周りの中央値で埋める。
- **衛星写真**: [Esri World Imagery](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer) のズーム12を 0.04 km/画素に投影して `data/sat_km.png`。林（暗い緑）の判定と重ね図に使う。
- 元のタイルは `data/tiles/` に残り、2回目からは取りに行かない。macOS の Python が証明書で止まるときは `SSL_CERT_FILE=/etc/ssl/cert.pem python3 hires.py`。
- 座標の式は `geo.py` の1つだけ（作戦説明の見本 `tools/maps/briefing-sample-shaoguan.cjs` と同じ南西原点と係数）。

## ゲームでの見方

`index.html` にはまだ足していない（作業票1・2の確認だけなので）。`shots.cjs` は `data/terrain/shaoguan.js` をページに足し、隠しの仮作戦（見本の A・B を仮の本営にする）を実行時に作って開く。`data/operations.js` は変えない。
