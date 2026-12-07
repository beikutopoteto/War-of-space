# バグダッド（baghdad）の地形を作る

第二章第2節「オペレーション・メソポタミア」の作業票1。設計は [docs/terrain/baghdad.md](../../../docs/terrain/baghdad.md)。

## 取得と書き出し

このフォルダから実行する。Python 3.10 以降と NumPy、SciPy、Pillow、Shapely 2.1 以降、Matplotlib を使う。PyOsmium は PBF を使う場合にだけ必要。

```sh
mkdir -p data
python3 -m pip install --target data/vendor numpy scipy pillow 'shapely>=2.1' matplotlib
export PYTHONPATH="$PWD/data/vendor${PYTHONPATH:+:$PYTHONPATH}"
python3 osm.py
python3 hires.py
python3 gen.py
python3 preview.py
node --check ../../../data/terrain/baghdad.js
```

- `osm.py` は盤＋2 km を Overpass API で取得する。`channels` は河川・水路の中心線、`water` は水面と湿地、`cover` は農地・果樹園・森林。個別に再取得する場合は `python3 osm.py water`。接続先は `--endpoint` で指定できる。 [OpenStreetMap、© OpenStreetMap contributors、ODbL](https://www.openstreetmap.org/copyright)
- `hires.py` は AWS Terrarium と Esri World Imagery のズーム12を取得する。元タイルは `data/tiles/`、標高の 0.1 km 格子は `data/elev_km.npy`、衛星画像の 0.04 km/画素のモザイクは `data/sat_km.png`。RGB 標高は `R×256 + G + B/256 − 32768` m で復号する。 [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/)・[Esri World Imagery](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer)
- `geo.py` が取得・変換・図で共通の座標式を定義する。`gen.py` は `data/terrain/baghdad.js` と `out/design.json` を書き出す。`preview.py` は衛星画像に地形を重ねた `out/baghdad-overlay.png` を作る。
- `data/` と `out/` はローカル用。macOS の Python が証明書エラーを出す場合は、システムの CA ファイルがある環境で `SSL_CERT_FILE=/etc/ssl/cert.pem python3 hires.py` のように指定できる。

`data/` に OSM の JSON 3点・標高格子・衛星モザイクが残っていれば、取得を省いて `python3 gen.py` から再開できる。`out/design.json` が書き出し済みなら `python3 preview.py` だけで重ね図を作り直せる。

## 今回と同じ OSM スナップショットを使う

公開 Overpass の接続先から有効な応答を取得できなかったため、今回の生成には Geofabrik の Iraq 抽出（2026-12-05T21:22:02Z）を使用した。PyOsmium で同じ範囲・属性の河川と地表を抽出する。

```sh
python3 -m pip install --target data/vendor osmium
curl -fL --retry 3 https://download.geofabrik.de/asia/iraq/iraq-261205.osm.pbf -o data/iraq.osm.pbf
python3 osm.py --pbf data/iraq.osm.pbf
```

日付付きの抽出が公開期間を過ぎた場合は [Geofabrik の Iraq ダウンロードページ](https://download.geofabrik.de/asia/iraq.html) から現行版を取得する。OSM や衛星サービス側の更新で地形の数や色は変わり得る。
