# バグダッド（baghdad）の地形を作る

第二章第2節「オペレーション・メソポタミア」の地形・道路・町。設計は [docs/terrain/baghdad.md](../../../docs/terrain/baghdad.md)。

## 取得と書き出し

このフォルダから実行する。Python 3.10 以降と NumPy、SciPy、Pillow、Shapely 2.1 以降、Matplotlib を使う。抽出からやり直す場合は PyOsmium と、下の手順の Geofabrik の `data/iraq.osm.pbf` も用意する。

```sh
mkdir -p data
python3 -m pip install --target data/vendor numpy scipy pillow 'shapely>=2.1' matplotlib osmium
export PYTHONPATH="$PWD/data/vendor${PYTHONPATH:+:$PYTHONPATH}"
python3 osm.py --pbf data/iraq.osm.pbf
python3 hires.py
python3 hires.py --towns
python3 osm.py --pbf data/iraq.osm.pbf roads
python3 osm.py --pbf data/iraq.osm.pbf towns
python3 osm.py --pbf data/iraq.osm.pbf aeroway
python3 osm.py --pbf data/iraq.osm.pbf vegetation
python3 gen.py
python3 preview.py
python3 preview.py --roads
python3 preview-towns.py
node --check ../../../data/terrain/baghdad.js
```

- `osm.py` は盤＋2 km を Overpass API で取得する。`channels` は河川・水路の中心線、`water` は水面と湿地、`cover` は農地・果樹園・森林。個別に再取得する場合は `python3 osm.py water`。接続先は `--endpoint` で指定できる。 [OpenStreetMap、© OpenStreetMap contributors、ODbL](https://www.openstreetmap.org/copyright)
- `hires.py` は AWS Terrarium と Esri World Imagery のズーム12を取得する。元タイルは `data/tiles/`、標高の 0.1 km 格子は `data/elev_km.npy`、衛星画像の 0.04 km/画素のモザイクは `data/sat_km.png`。RGB 標高は `R×256 + G + B/256 − 32768` m で復号する。 [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/)・[Esri World Imagery](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer)
- `geo.py` が取得・変換・図で共通の座標式を定義する。`gen.py` は `data/terrain/baghdad.js`、`out/design.json` と道路接続の集計 `out/roads-check.json` を書き出す。`preview.py` は衛星画像に地形を重ねた `out/baghdad-overlay.png`、`--roads` を付けると道路を重ねた `out/baghdad-roads-overlay.png` を作る。
- `data/` と `out/` はローカル用。macOS の Python が証明書エラーを出す場合は、システムの CA ファイルがある環境で `SSL_CERT_FILE=/etc/ssl/cert.pem python3 hires.py` のように指定できる。

`data/` に OSM の JSON 7点・標高格子・衛星モザイクが残っていれば、取得を省いて `python3 gen.py` から再開できる。`vegetation` は公園・草地・農地・果樹園・低木地・湿地の面と既存の並木を抽出する。旧市街の生活道路を含まない旧版の `osm-towns.json` は、既存の PBF から `osm.py --pbf data/iraq.osm.pbf towns` で作り直す。市街の重ね図は `out/design.json` と `out/town-source.json` を使う。`hires.py --towns` は市街の細部用のズーム13画像だけ取得し、地形の生成には影響しない。

## 今回と同じ OSM スナップショットを使う

公開 Overpass の接続先から有効な応答を取得できなかったため、今回の生成には Geofabrik の Iraq 抽出（2026-12-05T21:22:02Z）を使用した。PyOsmium で同じ範囲・属性の河川と地表を抽出する。

```sh
curl -fL --retry 3 https://download.geofabrik.de/asia/iraq/iraq-261205.osm.pbf -o data/iraq.osm.pbf
python3 osm.py --pbf data/iraq.osm.pbf
python3 osm.py --pbf data/iraq.osm.pbf roads
python3 osm.py --pbf data/iraq.osm.pbf towns
python3 osm.py --pbf data/iraq.osm.pbf aeroway
```

`roads` は盤＋2 km の `motorway`、`trunk`、`primary`、`secondary`、`tertiary` とそのランプ、自動車道の橋・渡り場タグ、郊外の橋へつなぐ一部の下位道路を `data/osm-roads.json` に抽出する。道路の交点を判別するために元のノード ID を保持する。`roads.py` が採用する経路を組み立て、盤の境界で切る。同じ PBF が手元にあれば `curl` は飛ばせる。

`towns` は同じ PBF から住宅・商業・工業用地、集落の位置、0.5 km 格子の建物ウェイ件数、飛行場と計画道路、両岸の旧市街周辺の生活道路を `data/osm-towns.json` に抽出する。`towns.py` は衛星写真から引いた輪郭とこれらを重ね、町・旧市街の分散型の部分・仮の2099年の拡張・環状道路の西側区間を生成する。ユースフィーヤの道沿いの町は `osm-roads.json` の地元の街路を使う。

`aeroway` は飛行場関連のウェイと軍用地を盤 km に投影し、OSM の幅（m）を保って `data/osm-aeroway.json` に書く。`airport.py` がバグダッド国際空港の形を選び、2099年の拡張と空港道路を生成する。

日付付きの抽出が公開期間を過ぎた場合は [Geofabrik の Iraq ダウンロードページ](https://download.geofabrik.de/asia/iraq.html) から現行版を取得する。OSM や衛星サービス側の更新で地形の数や色は変わり得る。

## 道路の確認

リポジトリのルートから `node tools/maps/baghdad/check-roads.cjs`。既存の `terrain-check.cjs` の橋の位置検査を使い、さらに道路上とティグリス川上をゲームの車両通行判定で調べる。

植生は `gen.py` が Node.js（`npm ci` で入る Three.js を使用）を呼び、最終配置した道路・建物と照合して焼き込む。種類別の本数、地区別の緑の割合、近景・遠景の三角形数は `out/vegetation-check.json` に出る。

町の画面描画は `node tools/town-roads-check.cjs gulfWar3 baghdad`。町のデータ点検は `node tools/maps/baghdad/check-towns.cjs`。Node VM で既存の生成を実行し、棟数・形状の頂点・街路の短道と未接続端を数える。
