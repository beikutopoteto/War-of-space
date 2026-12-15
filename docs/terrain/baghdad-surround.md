# バグダッドの作戦図用周辺地図

[盤の設計図](baghdad.md)と同じ南西原点・北が正の km 座標。各辺から外へ80 km（x は −80～160、y は −80～160）。盤内は元の盤を優先する。

[周辺データ](../../data/terrain/baghdad-surround.js)は Natural Earth 10m（public domain）の陸・湖・川・市街から[生成](../../tools/maps/board-surround.py)する。西側の湖とユーフラテス川、東側のティグリス川沿いの市街を含む。
