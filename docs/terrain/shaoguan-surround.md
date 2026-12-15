# 韶関の作戦図用周辺地図

[盤の設計図](shaoguan.md)と同じ南西原点・北が正の km 座標。各辺から外へ60 km（x・y ともに −60～140）。盤内は元の盤を優先する。

[周辺データ](../../data/terrain/shaoguan-surround.js)は[生成ツール](../../tools/maps/shaoguan/surround.py)で作る。広東省の [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)（ODbL、Geofabrik 抽出）から川・水面・主な道路・鉄道・町名を取得する。省外は抽出範囲に含まれない。

陰影は AWS Terrain Tiles（Terrarium、ズーム11）を盤と同じ 0.5 km 格子に取り、盤の周囲20 km は盤の景観用標高を優先する。北西光と山岳・その他の濃さは `prep.js` の `brDrawBoard` に合わせる。
