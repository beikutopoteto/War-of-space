// 第二章 第4〜6節 共通の作戦説明（紙芝居）見本生成道具。
// 使い方: node tools/maps/briefing-sample-ch2-s46.cjs <s4|s5|s6> [出力先]
//   入力（既定）:
//     仮の盤: .shots/s46brief/board-<sec>.json（build-mock-board.py で生成）
//     Natural Earth: /Users/bpoteto/dev/wos-ch2s3-brief/.shots/ne
//     JSON: tools/maps/briefing-data/ch2-<sec>-overview.json / operation.json / midop.json
//   出力:
//     <出力先>/ に各枚の PNG、frames/、動く枚の GIF、a-all.gif・b-all.gif、audit.json
const fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const SEC = process.argv[2];
if (!['s4', 's5', 's6'].includes(SEC)) {
  console.error('Usage: node tools/maps/briefing-sample-ch2-s46.cjs <s4|s5|s6> [outDir]');
  process.exit(1);
}

const NE = process.env.WOS_NE_DIR || '/Users/bpoteto/dev/wos-ch2s3-brief/.shots/ne';
const BOARD_FILE = path.join(ROOT, '.shots/s46brief', `board-${SEC}.json`);
const OUT = path.resolve(process.argv[3] || path.join(ROOT, '.shots/s46brief', SEC));
const DATA_DIR = path.join(__dirname, 'briefing-data');
const OV_FILE = path.join(DATA_DIR, `ch2-${SEC}-overview.json`);
const OP_FILE = path.join(DATA_DIR, `ch2-${SEC}-operation.json`);
const MID_FILE = path.join(DATA_DIR, `ch2-${SEC}-midop.json`);

const { chromium } = require(path.join(ROOT, 'node_modules/playwright'));
const { drawBoard, saveAudit, preparePreview } = require('./briefing-board.cjs');
const { fitFront, measure } = require('./briefing-fit.cjs');

// 節ごとの共通設定（第5・6節はここへ追記して使い回す）
const SECTIONS = {
  s4: {
    ov: {
      name: '華南戦線の推移（仮）',
      en: 'SOUTH CHINA FRONT',
      file: 'OV-2-04',
      theater: 'SHAOGUAN — GUANGZHOU',
      spanText: 'A.E.45.10.03–10.07',
      areaNote: 'SHAOGUAN — PEARL RIVER DELTA　約820 × 560 km',
      // 華南（韶関・清遠・広州・肇慶・江門・中山・東莞・恵州・汕頭・深圳・香港）
      lon0: 108.7, lat0: 21.3, dLon: 10.0, dLat: 4.5, div: 7.0,
      maxDay: 4, // 10.03 = 0, 10.07 = 4
      days: [['10.03', 0], ['10.04', 1], ['10.05', 2], ['10.06', 3], ['10.07', 4]],
      focusCity: '広州',
      focusArea: [113.35, 23.38, 1.8, 1.8],
      cities: [
        ['韶関', 113.59, 24.81],
        ['英徳', 113.40, 24.21, -3.4, 0.4],
        ['清遠', 113.05, 23.68, -3.4, 0.4],
        ['河源', 114.70, 23.75],
        ['広州', 113.26, 23.13, 0.85, 0.65],
        ['肇慶', 112.46, 23.05, -3.4, 0.3],
        ['仏山(高明)', 112.56, 22.86, -6.2, 0.6],
        ['東莞', 113.75, 23.02, 0.85, 1.2],
        ['恵州', 114.41, 23.11, 0.85, 1.1],
        ['汕尾', 115.37, 22.79],
        ['汕頭', 116.68, 23.36],
        ['江門', 113.08, 22.58, -3.4, 0.6],
        ['中山', 113.39, 22.52, 0.85, 0.8],
        ['深圳', 114.05, 22.54],
        ['香港', 114.16, 22.28],
        ['澳門', 113.54, 22.19]
      ],
      mountains: [],
      seas: [
        ['南シナ海', 115.6, 21.7]
      ]
    },
    op: {
      id: 'ch2s4',
      name: '撤退戦（仮）',
      en: 'GUANGZHOU REARGUARD',
      file: 'OP-2-04',
      theater: 'G4 CORRIDOR (BAIYUN — GUANGZHOU)',
      date: 'A.E. 45.10.07',
      start: '05:00',
      duration: 1440,
      scaleLabel: '大きさ＝規模（大隊・旅団・師団）',
      viewBox: [-10, -76, 120, 74],
      friendlyClose: [[-20, 40], [-20, -20], [100, -20], [100, 40]],
      unitR: { '大隊': 1.25, '旅団': 1.75, '師団': 2.35 },
      unitSize: {
        '中央アジア新兵大隊': '大隊',
        '広州第1機甲旅団': '旅団',
        '華南主力（撤退縦隊）': '師団',
        '広州外周守備隊': '師団',
        '北の敵主力': '師団',
        '北の敵追撃隊': '旅団',
        '白雲空港降下部隊': '旅団',
        '白雲空港突進隊': '旅団'
      },
      roadFilter: r => (r.hw === 'motorway' || r.hw === 'trunk' || (r.ref && r.ref.includes('G4'))),
      roadLabels: [['京港澳高速 (G4)', 55, 51]],
      mapLabels: [
        { text: '白雲の北の山地', at: [48, 70], color: '#8a96a3', size: 1.3 },
        { text: '清遠・韶関へ', at: [38, 72], color: '#8a96a3', size: 1.2 },
        { text: '広州市街へ', at: [35, 11], color: '#8a96a3', size: 1.3 }
      ],
      outsideLabels: [
        ['清遠', 14.37, 72.24],
        ['花都', 31.15, 41.63],
        ['三水', -1.84, 14.28],
        ['従化', 68.50, 57.59],
        ['増城', 91.54, 25.79]
      ],
      airports: [{ name: '白雲空港', at: [40.52, 39.18] }]
    }
  },
  s5: {
    ov: {
      name: '華南戦線の推移（仮）', en: 'SOUTH CHINA FRONT', file: 'OV-2-05',
      theater: 'GUANGZHOU — SHENZHEN', spanText: 'A.E.45.10.07–10.09',
      areaNote: 'PEARL RIVER DELTA　約560 × 330 km',
      lon0: 110.5, lat0: 21.6, dLon: 6.7, dLat: 3.0, div: 4.8,
      maxDay: 2, days: [['10.07', 0], ['10.08', 1], ['10.09', 2]],
      focusCity: '深圳', focusArea: [113.85, 22.65, 1.5, 1.5],
      cities: [
        ['清遠', 113.05, 23.68],
        ['広州', 113.26, 23.13, 0.85, -0.35],
        ['肇慶', 112.46, 23.05, -3.3, -0.3],
        ['仏山(高明)', 112.56, 22.86],
        ['東莞', 113.75, 23.02, 0.85, -0.35],
        ['恵州', 114.41, 23.11],
        ['汕尾', 115.37, 22.79],
        ['江門', 113.08, 22.58, -3.3, 0.55],
        ['中山', 113.39, 22.52],
        ['深圳', 114.05, 22.54, 0.9, 1.0],
        ['香港', 114.16, 22.28],
        ['澳門', 113.54, 22.19]
      ],
      mountains: [],
      seas: [['南シナ海', 114.6, 21.85]]
    },
    op: {
      id: 'ch2s5', name: '深圳へ（仮）', en: 'ROAD TO SHENZHEN', file: 'OP-2-05',
      theater: 'S3 CORRIDOR (HUANGPU — SHENZHEN)', date: 'A.E. 45.10.09', start: '06:00', duration: 1440,
      scaleLabel: '大きさ＝規模（大隊・旅団・師団）',
      viewBox: [-24, -80, 128, 80],
      friendlyClose: [[-20, 100], [-20, -20]],
      unitR: { '大隊': 1.25, '旅団': 1.75, '師団': 2.35 },
      unitSize: {
        '中央アジア新兵大隊': '大隊',
        '技術者部隊': '大隊',
        '広州第1機甲旅団': '旅団',
        '華南支援旅団（仮）': '旅団',
        '南シナ海艦隊（仮）': '旅団',
        '東莞方面敵主力': '師団',
        '深圳敵守備隊': '旅団',
        '深圳港敵守備隊': '旅団',
        '港湾第2波降下部隊': '旅団'
      },
      roadFilter: r => (r.hw === 'motorway' || r.ref === 'S3' || (r.name && r.name.includes('广深沿江'))),
      roadLabels: [['広深沿江高速 (S3)', 22, 55]],
      mapLabels: [
        { text: '珠江河口（海軍支援域）', at: [14, 22], color: '#5f8fae', size: 1.35 },
        { text: '香港へ', at: [70, 3.5], color: '#8a96a3', size: 1.3 }
      ],
      outsideLabels: [
        ['広州', -11.09, 75.85],
        ['番禺', -4.26, 59.57],
        ['順徳', -13.40, 44.83],
        ['中山', -3.36, 13.24],
        ['恵州', 98.30, 75.97],
        ['龍崗', 84.45, 35.72],
        ['大鵬', 97.50, 26.71]
      ],
      airports: []
    }
  },
  s6: {
    ov: {
      name: '華南戦線の推移（仮）', en: 'SOUTH CHINA FRONT', file: 'OV-2-06',
      theater: 'HONG KONG — HUIZHOU', spanText: 'A.E.45.10.10–10.14',
      areaNote: 'EAST GUANGDONG　約680 × 340 km',
      lon0: 110.9, lat0: 21.6, dLon: 6.9, dLat: 3.1, div: 5.2,
      maxDay: 4, days: [['10.10', 0], ['10.11', 1], ['10.12', 2], ['10.13', 3], ['10.14', 4]],
      focusCity: '恵州', focusArea: [114.41, 23.11, 1.8, 1.8],
      cities: [
        ['清遠', 113.05, 23.68],
        ['広州', 113.26, 23.13],
        ['仏山(高明)', 112.56, 22.86],
        ['河源', 114.70, 23.75],
        ['東莞', 113.75, 23.02, 0.85, 1.15],
        ['恵州', 114.41, 23.11, -3.4, -0.55],
        ['恵東', 114.72, 22.98, -1.2, 1.9],
        ['汕尾', 115.37, 22.79],
        ['汕頭', 116.68, 23.36],
        ['中山', 113.39, 22.52],
        ['深圳', 114.05, 22.54, -3.4, 0.4],
        ['香港', 114.16, 22.28],
        ['澳門', 113.54, 22.19]
      ],
      mountains: [],
      seas: [['南シナ海', 115.2, 21.9]]
    },
    op: {
      id: 'ch2s6', name: '恵州へ（仮）', en: 'LANDING AT DAYA BAY', file: 'OP-2-06',
      theater: 'DAYA BAY — HUIZHOU', date: 'A.E. 45.10.14', start: '04:00', duration: 1440,
      scaleLabel: '大きさ＝規模（大隊・旅団・師団）',
      viewBox: [-18, -84, 148, 92],
      friendlyClose: [[-20, -25], [135, -25]],
      unitR: { '大隊': 1.25, '旅団': 1.75, '師団': 2.35 },
      unitSize: {
        '中央アジア新兵大隊（W.A.S.付）': '大隊',
        '第1陸戦旅団（仮）': '旅団',
        '第2陸戦旅団（仮）': '旅団',
        '南シナ海艦隊（仮）': '旅団',
        '沿岸警備隊': '大隊',
        '恵州守備隊': '旅団',
        '恵東方面敵増援': '師団',
        '東莞方面敵反撃隊': '旅団',
        '敵W.A.S.予備隊': '大隊'
      },
      roadFilter: r => (r.hw === 'motorway' || r.hw === 'trunk'),
      roadLabels: [['海岸の道 (G324)', 78, 35]],
      mapLabels: [
        { text: '大亜湾', at: [52, 3.0], color: '#5f8fae', size: 1.45 },
        { text: '東莞へ（西）', at: [8, 56], color: '#8a96a3', size: 1.25 },
        { text: '汕尾へ（東）', at: [98, 28], color: '#8a96a3', size: 1.25 }
      ],
      outsideLabels: [
        ['常平', -11.52, 36.28],
        ['塘厦', -3.35, 17.65],
        ['龍華', -6.16, 5.47],
        ['大鵬', 31.91, -0.93],
        ['海豊', 124.80, 35.35]
      ],
      airports: []
    }
  }
};

const CFG = SECTIONS[SEC];
fs.mkdirSync(path.join(OUT, 'frames'), { recursive: true });
preparePreview(OUT);

// 俯瞰の座標変換
const ovMidLat = CFG.ov.lat0 + CFG.ov.dLat / 2;
const ovKx = Math.cos(ovMidLat * Math.PI / 180) * 111.32 / CFG.ov.div;
const ovKy = 110.57 / CFG.ov.div;
const ov = {
  lon0: CFG.ov.lon0, lat0: CFG.ov.lat0, kx: ovKx, ky: ovKy,
  w: +(CFG.ov.dLon * ovKx).toFixed(2), h: +(CFG.ov.dLat * ovKy).toFixed(2)
};
const P = (m, lon, lat) => [+((lon - m.lon0) * m.kx).toFixed(2), +((lat - m.lat0) * m.ky).toFixed(2)];
const PP = (m, pts) => pts.map(([a, b]) => P(m, a, b));
const O = (a, b) => P(ov, a, b), OL = pts => PP(ov, pts);

const readNE = f => JSON.parse(fs.readFileSync(path.join(NE, f + '.geojson'), 'utf8'));
const rings = g => g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
function grabNE(f, m, box, names, step = 1) {
  const out = [];
  for (const ft of readNE(f).features) {
    const n = ft.properties.name || ft.properties.NAME;
    if (names && !names.includes(n)) continue;
    for (const r of rings(ft.geometry)) {
      if (!((xs=>(ys=>Math.max(...xs)>=box[0]-12&&Math.min(...xs)<=box[2]+12&&Math.max(...ys)>=box[1]-12&&Math.min(...ys)<=box[3]+12)(r.map(c=>c[1])))(r.map(c=>c[0])))) continue;
      out.push(r.filter((_, i) => i % step === 0 || i === r.length - 1).map(c => P(m, c[0], c[1])));
    }
  }
  return out;
}

const OVBOX = [CFG.ov.lon0 - 3, CFG.ov.lat0 - 3, CFG.ov.lon0 + CFG.ov.dLon + 3, CFG.ov.lat0 + CFG.ov.dLat + 3];
const geo = {
  ov: {
    land: grabNE('ne_50m_admin_0_countries', ov, OVBOX),
    lakes: grabNE('ne_50m_lakes', ov, OVBOX),
    rivers: [
      ...grabNE('ne_50m_rivers_lake_centerlines', ov, OVBOX, ['Xi', 'Xun', 'Han', 'Gan', 'Min', 'Chang Jiang', 'Yangtze']),
      ...grabNE('ne_10m_rivers_lake_centerlines', ov, OVBOX, ['Bei', 'Dong', 'Xi', 'Xiang', 'Han', 'Rong', 'Liu', 'Duliu', 'Mei'], 1)
    ]
  }
};

// 西の縁に沿わせる Natural Earth の川（柳江 Liu → 融江 Rong → 都柳江 Duliu、南→北）
function buildWestRiverChain() {
  const data = readNE('ne_10m_rivers_lake_centerlines');
  const get = name => {
    const ft = data.features.find(f => (f.properties.name || f.properties.NAME) === name);
    if (!ft) return [];
    return ft.geometry.type === 'LineString' ? ft.geometry.coordinates : ft.geometry.coordinates[0];
  };
  const liu = get('Liu');
  const rong = get('Rong');
  const duliu = get('Duliu');
  // Liu: [109.53,23.80]->[109.49,24.42], Rong: [109.49,24.42]->[109.46,25.65], Duliu: [109.46,25.65]->[107.6,25.81]
  return [...liu, ...rong.slice(1), ...duliu.slice(1)];
}
const WEST_RIVER = buildWestRiverChain();

// 仮の盤の読み込みと道路フィルタ
const rawBoard = JSON.parse(fs.readFileSync(BOARD_FILE, 'utf8'));
const segLen = pts => {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return l;
};
const boardPoly = rawBoard.display.board;
const [vbX, vbY, vbW, vbH] = CFG.op.viewBox;
const rx0 = vbX - 60, rx1 = vbX + vbW + 60;
const ry0 = -(vbY + vbH) - 30, ry1 = -vbY + 30;
const lc = {
  ...rawBoard,
  roads: rawBoard.roads.filter(r =>
    CFG.op.roadFilter(r) &&
    r.points.some(p => p[0] >= rx0 && p[0] <= rx1 && p[1] >= ry0 && p[1] <= ry1) &&
    (segLen(r.points) >= 0.35 || (r.ref && (r.ref.includes('G4') || r.ref.includes('S3'))))
  )
};

// 俯瞰の前線・占領地域をなめらかにする（Chaikin 3回。枠の縁の点は固定して角を崩さない）
const mix2 = (a, b, t) => [+(a[0] + (b[0] - a[0]) * t).toFixed(3), +(a[1] + (b[1] - a[1]) * t).toFixed(3)];
function chaikinOpen(pts, iter = 3) {
  if (!pts || pts.length < 3) return pts;
  let cur = pts;
  for (let k = 0; k < iter; k++) {
    const out = [cur[0]];
    for (let i = 1; i < cur.length; i++) out.push(mix2(cur[i - 1], cur[i], 0.25), mix2(cur[i - 1], cur[i], 0.75));
    out.push(cur[cur.length - 1]);
    cur = out;
  }
  return cur;
}
function chaikinClosed(pts, iter = 3) {
  if (!pts || pts.length < 3) return pts;
  let cur = pts;
  for (let k = 0; k < iter; k++) {
    const out = [];
    for (let i = 0; i < cur.length; i++) {
      const a = cur[i], b = cur[(i + 1) % cur.length];
      out.push(mix2(a, b, 0.25), mix2(a, b, 0.75));
    }
    cur = out;
  }
  return cur;
}
function smoothOvRegion(pts, w, h, iter = 3) {
  if (!pts || pts.length < 3) return pts;
  const eps = 0.25;
  const onEdge = ([x, y]) => x <= eps || x >= w - eps || y <= eps || y >= h - eps;
  const edgeIdx = pts.map((p, i) => onEdge(p) ? i : -1).filter(i => i >= 0);
  const clamp = ([x, y]) => [+Math.max(0, Math.min(w, x)).toFixed(3), +Math.max(0, Math.min(h, y)).toFixed(3)];
  if (!edgeIdx.length) return chaikinClosed(pts, iter).map(clamp);
  // 枠の縁の頂点から始め、内部を通る前線区間だけを Chaikin で丸める
  const n = pts.length, start = edgeIdx[0];
  const rot = Array.from({ length: n }, (_, i) => pts[(start + i) % n]);
  const out = [];
  let i = 0;
  while (i < n) {
    if (onEdge(rot[i])) {
      out.push(rot[i]);
      i++;
    } else {
      const prevEdge = rot[i - 1];
      const seg = [prevEdge];
      while (i < n && !onEdge(rot[i])) { seg.push(rot[i]); i++; }
      const nextEdge = rot[i % n];
      seg.push(nextEdge);
      const sm = chaikinOpen(seg, iter);
      for (let j = 1; j < sm.length - 1; j++) out.push(sm[j]);
    }
  }
  return out.map(clamp);
}

// 敵の占領地域（北の帯＋東の海岸）を共通の形で生成する。
// - 東は地図の右端・海岸線まで（#x-land でクリップするため海は塗られない）
// - 西は表示範囲内に融江・都柳江があれば川沿いに北へ上げ、なければ地図の左端へ抜ける
// - 破線（stroke）は南の前線（＋西の川沿い）だけに描き、地図の枠辺に縦横の破線を出さない
function buildEnemyRegion(frontLonLat) {
  const clamp = ([x, y]) => [+Math.max(0, Math.min(ov.w, x)).toFixed(3), +Math.max(0, Math.min(ov.h, y)).toFixed(3)];
  const clampIn = ([x, y]) => [+Math.max(0.02, Math.min(ov.w - 0.02, x)).toFixed(3), +Math.max(0.02, Math.min(ov.h - 0.02, y)).toFixed(3)];
  const latMax = CFG.ov.lat0 + CFG.ov.dLat;
  const lonMin = CFG.ov.lon0;
  const hasWestRiver = lonMin < 109.5 && WEST_RIVER.length > 0;

  const front = frontLonLat.map(p => [...p]);
  let westPts = [];
  if (hasWestRiver) {
    const targetLat = front[front.length - 1][1];
    let bestIdx = 0, bestDiff = Infinity;
    for (let i = 0; i < WEST_RIVER.length; i++) {
      const [lo, la] = WEST_RIVER[i];
      if (la > latMax || lo < lonMin) continue;
      const df = Math.abs(la - targetLat);
      if (df < bestDiff) { bestDiff = df; bestIdx = i; }
    }
    front[front.length - 1] = [WEST_RIVER[bestIdx][0], WEST_RIVER[bestIdx][1]];
    // 川を北へたどり、上端(latMax)または左端(lonMin)との交点で止める
    const chain = [[WEST_RIVER[bestIdx][0], WEST_RIVER[bestIdx][1]]];
    for (let i = bestIdx + 1; i < WEST_RIVER.length; i++) {
      const prev = WEST_RIVER[i - 1], cur = WEST_RIVER[i];
      if (cur[1] >= latMax) {
        const t = (latMax - prev[1]) / (cur[1] - prev[1] || 1);
        chain.push([prev[0] + (cur[0] - prev[0]) * t, latMax]);
        break;
      }
      if (cur[0] <= lonMin) {
        const t = (lonMin - prev[0]) / (cur[0] - prev[0] || 1);
        chain.push([lonMin, prev[1] + (cur[1] - prev[1]) * t]);
        break;
      }
      chain.push([cur[0], cur[1]]);
    }
    westPts = chain.map(([lo, la]) => clamp(O(lo, la)));
  }

  const frontSmooth = chaikinOpen(OL(front), 3).map(clamp);
  const strokePts = hasWestRiver ? [...frontSmooth, ...westPts.slice(1)] : frontSmooth;
  const fillPts = [...strokePts];
  const last = fillPts[fillPts.length - 1];
  if (last[1] < ov.h - 0.05) fillPts.push([0, ov.h]);
  fillPts.push([ov.w, ov.h], [ov.w, frontSmooth[0][1]]);
  return { fill: fillPts.map(clamp), stroke: strokePts.map(clampIn), closed: false };
}

// 俯瞰 JSON の読み込み
const OV_JSON = JSON.parse(fs.readFileSync(OV_FILE, 'utf8'));
const ovSlides = [];
for (const s of OV_JSON.slides) {
  const items = [];
  for (const d of s.drops || []) items.push({ type: 'drop', at: O(...d) });
  for (const r of s.mapUnits || []) items.push({ type: 'unit', at: O(...r.at), kind: r.kind, team: r.team });
  for (const a of s.arrows || []) items.push({ type: 'arrow', pts: OL(a.pts), kind: a.kind, dash: a.dash, team: a.team });
  for (const l of s.labels || []) items.push({ type: 'label', at: O(...l.at), text: l.text, team: l.team });
  if (s.focusArea) {
    const [lon, lat, rx, ry] = s.focusArea;
    items.push({ type: 'area', at: O(lon, lat), rx, ry, kind: 'fire' });
  }
  const regionObjs = [];
  if (s.enemyFront) regionObjs.push(buildEnemyRegion(s.enemyFront));
  for (const r of s.regions || []) {
    const pts = smoothOvRegion(OL(r), ov.w, ov.h, 3);
    regionObjs.push({ fill: pts, stroke: pts, closed: true });
  }
  ovSlides.push({
    ...s,
    items,
    regions: regionObjs,
    line: s.line ? chaikinOpen(OL(s.line), 3) : null,
    elines: (s.elines || []).map(l => chaikinOpen(OL(l), 3))
  });
}
const OV_GROUPS = OV_JSON.groups || ovSlides.map((s, i) => ({ code: s.code, num: s.num, title: s.title, subs: [i] }));

// 作戦 JSON と差し込み JSON の読み込み
const OJ = JSON.parse(fs.readFileSync(OP_FILE, 'utf8'));
const sites = Object.entries(OJ.sites || {}).map(([id, values]) => [id, ...values]);
const site = p => typeof p === 'string' ? OJ.sites[p].slice(1) : p;
const unitR = n => CFG.op.unitR[CFG.op.unitSize[n] || '旅団'] || 1.75;
const mapOpItem = it => {
  if (it.type === 'arrow') return { ...it, kind: it.team === 'e' ? 'enemy' : it.kind, back: it.kind === 'back', pts: it.pts.map(site), r: it.r || unitR(it.name) };
  if (it.at) return { ...it, at: site(it.at), ...(it.type === 'unit' ? { r: it.r || unitR(it.name) } : {}) };
  return it;
};

const opSlides = [];
let OP_GROUPS = OJ.groups ? [...OJ.groups] : OJ.slides.map((s, i) => ({ code: s.code, num: s.num, title: s.title, subs: [i] }));
for (const s of OJ.slides) {
  opSlides.push({
    ...s,
    frontLine: s.frontLine ? s.frontLine.map(site) : null,
    pocketLine: s.pocketLine ? s.pocketLine.map(site) : null,
    lines: s.lines ? s.lines.map(l => l.map(site)) : undefined,
    items: (s.items || []).map(mapOpItem)
  });
}
if (fs.existsSync(MID_FILE)) {
  const MJ = JSON.parse(fs.readFileSync(MID_FILE, 'utf8'));
  const offset = opSlides.length;
  OP_GROUPS.push({ ...MJ.group, mid: true, subs: MJ.slides.map((_, i) => offset + i) });
  for (const s of MJ.slides) {
    opSlides.push({
      ...s,
      mid: true,
      frontLine: s.frontLine ? s.frontLine.map(site) : null,
      pocketLine: s.pocketLine ? s.pocketLine.map(site) : null,
      lines: s.lines ? s.lines.map(l => l.map(site)) : undefined,
      items: (s.items || []).map(mapOpItem)
    });
  }
}

// 前線を盤（display.board）の輪郭にぴったり合わせて平滑化
fitFront(opSlides, lc, CFG.op.id);

// 地球側の移動線の滑らか化（fitFront + measure の operation() と組み合わせて底辺中央入りを保証）
{
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const smooth = pts => {
    for (let k = 0; k < 3; k++) {
      const out = [pts[0]];
      for (let i = 1; i < pts.length; i++) out.push(mix(pts[i - 1], pts[i], .25), mix(pts[i - 1], pts[i], .75));
      pts = [...out, pts.at(-1)];
    }
    return pts;
  };
  for (const s of opSlides) {
    for (const it of s.items || []) {
      if (it.type !== 'arrow') continue;
      if (it.kind === 'enemy' && it.pts.length > 2) {
        it.pts = [...smooth([...it.pts.slice(0, -1), mix(it.pts.at(-2), it.pts.at(-1), .5)]), it.pts.at(-1)];
      }
      // 主攻は細め（sub）、それ以外は既定
      it.w = it.w === 'main' ? 'sub' : undefined;
    }
  }
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error));
  await page.route('https://**/*', route => route.abort());
  await page.goto('file://' + path.join(OUT, 'index-x.html'));
  await page.waitForTimeout(1200);

  await page.evaluate(({ geo, ovSlides, opSlides, opGroups, cities, mountains, seas, sites, O, lcSize, boardPoly, cfg }) => {
    const NS = 'http://www.w3.org/2000/svg';
    const el = (t, a, p) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); p && p.appendChild(e); return e; };
    const d = pts => 'M' + pts.map(([x, y]) => x + ',' + (-y)).join('L');
    window.__geo = { geo, cities, mountains, seas, el, d, cfg };
    const rectBoard = (w, h) => ({ meta: { widthKm: w, heightKm: h }, display: { board: [[0, 0], [w, 0], [w, h], [0, h]] } });
    window.WOS_TERRAIN.__ov = rectBoard(O.w, O.h);
    window.WOS_TERRAIN.__op = {
      meta: { widthKm: lcSize.w, heightKm: lcSize.h },
      display: { board: boardPoly },
      sites: sites.map(([id, name, x, y]) => ({ id, name, x, y }))
    };
    __p.OPS.push({
      id: '__ov', name: cfg.ov.name, ground: '__ov', date: cfg.op.date, start: cfg.op.start,
      briefing: {
        en: cfg.ov.en, command: 'EARTH FEDERATION / SOUTH CHINA COMMAND', file: cfg.ov.file, theater: cfg.ov.theater, duration: cfg.op.duration,
        map: { viewBox: [0, -O.h, O.w, O.h], labels: [] },
        slides: ovSlides.map(s => ({ ...s, from: 0, to: 0 }))
      }
    });
    __p.OPS.push({
      id: '__op', name: cfg.op.name, ground: '__op', date: cfg.op.date, start: cfg.op.start,
      briefing: {
        en: cfg.op.en, command: 'EARTH FEDERATION / SOUTH CHINA COMMAND', file: cfg.op.file, theater: cfg.op.theater, mapStyle: 'front',
        scaleLabel: cfg.op.scaleLabel,
        duration: cfg.op.duration, groups: opGroups,
        map: {
          viewBox: cfg.op.viewBox,
          roads: [],
          friendlyClose: cfg.op.friendlyClose,
          labels: cfg.op.mapLabels
        },
        slides: opSlides
      }
    });
  }, {
    geo, ovSlides, opSlides, opGroups: OP_GROUPS,
    cities: CFG.ov.cities.map(([n, a, b, dx, dy]) => [n, ...O(a, b), dx ?? 0.85, dy ?? 0.45]),
    mountains: CFG.ov.mountains.map(([n, pts, at]) => [n, OL(pts), O(...at)]),
    seas: CFG.ov.seas.map(([n, a, b]) => [n, ...O(a, b)]),
    sites,
    O: { w: ov.w, h: ov.h },
    lcSize: { w: lc.w, h: lc.h },
    boardPoly: lc.display.board,
    cfg: { ov: CFG.ov, op: { ...CFG.op, roadFilter: undefined } }
  });

  await page.evaluate(() => {
    const { geo, cities, mountains, seas, el, d, cfg } = window.__geo;
    const st = document.createElement('style');
    st.id = 'x-noanim';
    st.textContent = '#briefingView .br-new{animation:none!important}';
    document.head.appendChild(st);

    window.__decorateOp = s => {
      const svg = document.querySelector('#briefingView .br-svg');
      // 作戦域の外にも陣営の色（敵・味方）を塗る（前線を外向き接線でなめらかに延長、陸地のみ・作戦域外のみ）
      const outFill = svg.querySelector('.x-op-outside-fill');
      if (outFill && window.__opOuterBox) {
        outFill.replaceChildren();
        const { bx0, by0, bx1, by1 } = window.__opOuterBox;
        const outerD = d([[bx0, by0], [bx1, by0], [bx1, by1], [bx0, by1]]) + 'Z';
        const front = s.frontLine;
        const pocket = s.pocketLine;
        const holeD = pocket && pocket.length >= 3 ? d(pocket) + 'Z' : '';
        let friendlyD = outerD;
        if (front && front.length > 1) {
          const tangentOut = (pts, atStart) => {
            const p0 = atStart ? pts[0] : pts[pts.length - 1];
            let p1 = atStart ? pts[1] : pts[pts.length - 2];
            let acc = 0;
            if (atStart) {
              for (let i = 1; i < pts.length; i++) {
                acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
                p1 = pts[i];
                if (acc >= 3.0) break;
              }
            } else {
              for (let i = pts.length - 2; i >= 0; i--) {
                acc += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
                p1 = pts[i];
                if (acc >= 3.0) break;
              }
            }
            const dx = p0[0] - p1[0], dy = p0[1] - p1[1], len = Math.hypot(dx, dy) || 1;
            return [dx / len, dy / len];
          };
          const rayToBox = (origin, dir) => {
            const [ox, oy] = origin, [dx, dy] = dir;
            let bestT = Infinity, hitSide = -1, hitPt = null;
            const test = (t, side, x, y) => {
              if (t > 1e-6 && t < bestT && x >= bx0 - 1e-4 && x <= bx1 + 1e-4 && y >= by0 - 1e-4 && y <= by1 + 1e-4) {
                bestT = t; hitSide = side; hitPt = [x, y];
              }
            };
            if (Math.abs(dy) > 1e-9) {
              test((by0 - oy) / dy, 0, ox + dx * ((by0 - oy) / dy), by0);
              test((by1 - oy) / dy, 2, ox + dx * ((by1 - oy) / dy), by1);
            }
            if (Math.abs(dx) > 1e-9) {
              test((bx1 - ox) / dx, 1, bx1, oy + dy * ((bx1 - ox) / dx));
              test((bx0 - ox) / dx, 3, bx0, oy + dy * ((bx0 - ox) / dx));
            }
            return { pt: hitPt, side: hitSide };
          };
          const perimParam = (pt, side) => {
            const w = bx1 - bx0, h = by1 - by0;
            if (side === 0) return (pt[0] - bx0) / w;
            if (side === 1) return 1 + (pt[1] - by0) / h;
            if (side === 2) return 2 + (bx1 - pt[0]) / w;
            return 3 + (by1 - pt[1]) / h;
          };
          const corners = [[bx1, by0], [bx1, by1], [bx0, by1], [bx0, by0]];
          const aHit = rayToBox(front[0], tangentOut(front, true));
          const bHit = rayToBox(front[front.length - 1], tangentOut(front, false));
          if (aHit.pt && bHit.pt) {
            let sb = perimParam(bHit.pt, bHit.side), sa = perimParam(aHit.pt, aHit.side);
            if (sa <= sb) sa += 4;
            const arc = [];
            for (let k = Math.floor(sb) + 1; k < sa; k++) arc.push(corners[(k - 1) % 4]);
            friendlyD = d([aHit.pt, ...front, bHit.pt, ...arc]) + 'Z';
          }
        }
        el('path', { d: outerD + friendlyD + holeD, 'fill-rule': 'evenodd', fill: 'rgba(255,100,80,.24)' }, outFill);
        el('path', { d: friendlyD + holeD, 'fill-rule': 'evenodd', fill: 'rgba(80,165,255,.22)' }, outFill);
        if (holeD) el('path', { d: holeD, fill: 'url(#br-front-hatch)' }, outFill);
      }
      // 特殊マーク（降下点・空港等）
      const extra = svg.querySelector('.x-op-extra');
      if (extra) {
        extra.replaceChildren();
        for (const it of s.items || []) {
          if (it.type === 'drop') {
            const [x, y] = [it.at[0], -it.at[1]];
            el('circle', { cx: x, cy: y, r: 2.0, fill: 'rgba(255,112,96,.18)', stroke: '#ff8f7e', 'stroke-width': .3, 'stroke-dasharray': '.7 .5' }, extra);
            el('path', { d: `M${x - 1.2},${y - 1.2}L${x + 1.2},${y - 1.2}L${x},${y + 1.0}Z`, fill: '#ff8f7e' }, extra);
          }
        }
      }
    };

    window.__decorateOverview = s => {
      const svg = document.querySelector('#briefingView .br-svg'), layer = svg.querySelector('.br-layer');
      let base = svg.querySelector('.x-base');
      if (!base) {
        base = el('g', { class: 'x-base' });
        svg.insertBefore(base, layer);
        const vb = svg.getAttribute('viewBox').split(' ').map(Number);
        el('rect', { x: vb[0] - 50, y: vb[1] - 50, width: vb[2] + 100, height: vb[3] + 100, fill: '#0b2a44' }, base);
        const cp = el('clipPath', { id: 'x-land' }, svg.querySelector('defs'));
        for (const r of geo.ov.land) {
          el('path', { d: d(r) + 'Z' }, cp);
          el('path', { d: d(r) + 'Z', fill: '#2a2f33', stroke: '#46525e', 'stroke-width': .12 }, base);
        }
        for (const r of geo.ov.lakes) el('path', { d: d(r) + 'Z', fill: '#0b2a44' }, base);
        el('g', { class: 'x-occ', 'clip-path': 'url(#x-land)' }, base);
        for (const r of geo.ov.rivers) el('path', { d: d(r), fill: 'none', stroke: '#5fa4c4', 'stroke-width': .24 }, base);
        for (const [n, pts, at] of mountains) {
          el('path', { d: d(pts), fill: 'none', stroke: 'rgba(160,128,86,.42)', 'stroke-width': 2.0, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, base);
          const t = el('text', { x: at[0], y: -at[1], fill: '#bda57e', class: 'br-lbl' }, base);
          t.textContent = n;
        }
        el('g', { class: 'x-line' }, base);
        for (const [n, x, y, dx, dy] of cities) {
          const focus = n === cfg.ov.focusCity;
          el('circle', { cx: x, cy: -y, r: .48, fill: focus ? '#8bdfff' : '#e9eef3' }, base);
          const t = el('text', { x: x + dx, y: -y + dy, fill: focus ? '#8bdfff' : '#e9eef3', class: 'br-lbl' }, base);
          t.style.fontSize = focus ? '1.45px' : '1.25px';
          t.textContent = n;
        }
        for (const [n, x, y] of seas) {
          const t = el('text', { x, y: -y, fill: '#5f8fae', class: 'br-lbl' }, base);
          t.textContent = n;
        }
      }
      const occ = base.querySelector('.x-occ'), line = base.querySelector('.x-line');
      occ.replaceChildren();
      line.replaceChildren();
      for (const r of s.regions || []) {
        if (r.fill) {
          el('path', { d: d(r.fill) + 'Z', fill: 'rgba(255,120,100,.2)', stroke: 'none' }, occ);
          el('path', { d: d(r.stroke) + (r.closed ? 'Z' : ''), fill: 'none', stroke: '#ff8f7e', 'stroke-width': .15, 'stroke-dasharray': '.6 .4' }, occ);
        } else {
          el('path', { d: d(r) + 'Z', fill: 'rgba(255,120,100,.2)', stroke: '#ff8f7e', 'stroke-width': .15, 'stroke-dasharray': '.6 .4' }, occ);
        }
      }
      if (s.line) el('path', { d: d(s.line), fill: 'none', stroke: '#8bdfff', 'stroke-width': .55, 'stroke-linejoin': 'round', 'stroke-dasharray': s.lineDash || '' }, line);
      for (const l of s.elines || []) el('path', { d: d(l), fill: 'none', stroke: '#ff6a55', 'stroke-width': .6, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, line);
    };
  });

  await page.evaluate(([n, m]) => { window.__ovCount = n; window.__opN = m; }, [OV_GROUPS.length, OP_GROUPS.length]);

  const audit = [];
  const shoot = async (which, opId, slides, prefix) => {
    await page.evaluate(({ id }) => { __p.open(id); }, { id: opId });
    if (which === 'op') {
      await page.evaluate(drawBoard, { board: lc, labels: CFG.op.roadLabels });
      // 共通の決まり（第4〜6節）: 盤の全体（作戦域の外も）を地図として描き、作戦域の外に灰色の半透明層をかぶせてくすませる。
      await page.evaluate(({ land, boardPoly, outsideLabels }) => {
        const svg = document.querySelector('#briefingView .br-svg');
        const { el, d } = window.__geo;
        const [vx, vy, vw, vh] = svg.getAttribute('viewBox').split(' ').map(Number);
        const pad = 100, fx0 = vx - pad, fy0 = vy - pad, fw = vw + pad * 2, fh = vh + pad * 2;
        const outerRect = `M${fx0},${fy0}L${fx0 + fw},${fy0}L${fx0 + fw},${fy0 + fh}L${fx0},${fy0 + fh}Z`;
        // km 座標での外枠（y は SVG の -y）
        window.__opOuterBox = { bx0: fx0, by0: -(fy0 + fh), bx1: fx0 + fw, by1: -fy0 };

        // defs: 作戦域外マスクと陸地クリップ（作戦域の外の陣営色は陸地のみに塗り、作戦域内の見た目は変えない）
        const defs = svg.querySelector('defs');
        const outMask = el('mask', { id: 'x-op-outside-only', maskUnits: 'userSpaceOnUse', x: fx0, y: fy0, width: fw, height: fh }, defs);
        el('rect', { x: fx0, y: fy0, width: fw, height: fh, fill: '#fff' }, outMask);
        el('path', { d: d(boardPoly) + 'Z', fill: '#000' }, outMask);
        const landClip = el('clipPath', { id: 'x-op-land-clip' }, defs);
        if (land && land.length) {
          for (const r of land) el('path', { d: d(r) + 'Z' }, landClip);
        } else {
          el('rect', { x: fx0, y: fy0, width: fw, height: fh }, landClip);
        }

        // 1. 盤全体の陸地背景を作戦域下地の手前へ敷く
        const boardFillPath = [...svg.children].find(n => n.tagName === 'path' && n.getAttribute('fill') === '#2a2f33');
        const fullLand = el('rect', { class: 'x-op-full-land', x: fx0, y: fy0, width: fw, height: fh, fill: '#2a2f33' });
        if (boardFillPath) svg.insertBefore(fullLand, boardFillPath);
        else svg.insertBefore(fullLand, svg.querySelector('.br-front-fill'));

        // 1.5 作戦域外の陣営塗りレイヤー（.br-front-fill の直後・道路/川/海/灰色マスクの下）
        const frontFill = svg.querySelector('.br-front-fill');
        const outFillWrap = el('g', { class: 'x-op-outside-fill-wrap', mask: 'url(#x-op-outside-only)' });
        el('g', { class: 'x-op-outside-fill', 'clip-path': 'url(#x-op-land-clip)' }, outFillWrap);
        svg.insertBefore(outFillWrap, frontFill.nextSibling);

        // 2. brDrawBoard が作った地図レイヤー（市街・川・池・道路・道路名札）のクリップを外し、作戦域の外も描く
        for (const g of svg.querySelectorAll(':scope > g[clip-path="url(#br-front-board)"]')) {
          if (g.classList.contains('br-front-fill')) continue;
          g.removeAttribute('clip-path');
        }

        const frontLines = svg.querySelector('.br-front-lines');

        // 3. 海と海岸線（作戦域の外も全面に描く）
        if (land && land.length) {
          const g = el('g', { class: 'x-op-sea' });
          const holes = land.map(r => d(r) + 'Z').join('');
          el('path', { d: outerRect + holes, 'fill-rule': 'evenodd', fill: '#0b2a44', opacity: '0.88' }, g);
          for (const r of land) el('path', { d: d(r) + 'Z', fill: 'none', stroke: '#46627a', 'stroke-width': 0.22 }, g);
          svg.insertBefore(g, frontLines);
        }

        // 4. 作戦域の外の主な地名（灰色マスクの下に置く）
        if (outsideLabels && outsideLabels.length) {
          const g = el('g', { class: 'x-op-outside-labels' });
          for (const [name, x, y] of outsideLabels) {
            el('circle', { cx: x, cy: -y, r: 0.38, fill: '#b8c4d0' }, g);
            const t = el('text', { x: x + 0.8, y: -y + 0.4, fill: '#b8c4d0', class: 'br-lbl' }, g);
            t.style.fontSize = '1.25px';
            t.textContent = name;
          }
          svg.insertBefore(g, frontLines);
        }

        // 5. 作戦域の外を灰色の半透明の層でくすませ、作戦域の縁を点線で明示する（作戦域の中はそのまま）
        const maskG = el('g', { class: 'x-op-outside-mask' });
        el('path', {
          d: outerRect + d(boardPoly) + 'Z',
          'fill-rule': 'evenodd',
          fill: 'rgba(30, 36, 44, 0.58)'
        }, maskG);
        el('path', {
          d: d(boardPoly) + 'Z',
          fill: 'none',
          stroke: '#4d6a86',
          'stroke-width': 0.22,
          'stroke-dasharray': '.6 .4'
        }, maskG);
        svg.insertBefore(maskG, frontLines);

        el('g', { class: 'x-op-extra' }, svg);
      }, { land: lc.water?.land || [], boardPoly: lc.display.board, outsideLabels: CFG.op.outsideLabels || [] });
    }
    const GR = which === 'ov' ? OV_GROUPS : OP_GROUPS;
    const frames = GR.flatMap((g, gi) => g.subs.map((i, k) => ({ i, gi, k })));
    for (const fr of frames) {
      const i = fr.i, grp = GR[fr.gi];
      if (which === 'op') {
        await page.evaluate(({ fr, i, n, s }) => {
          if (!WOS_MENU.showBriefingStage(fr.gi, fr.k)) throw new Error('作戦の撮影段階が見つからない');
          window.__decorateOp(s);
          const root = document.getElementById('briefingView');
          root.querySelector('.br-count').textContent = (window.__ovCount + fr.gi + 1) + ' / ' + (window.__ovCount + window.__opN);
          root.querySelector('#briefPrev').disabled = i === 0;
          root.querySelector('#briefNext').disabled = i === n - 1;
        }, { fr, i, n: slides.length, s: slides[i] });
      } else {
        await page.evaluate(({ i, s, slides, grp, fr, groups, ovCfg }) => {
          __p.slide(i);
          window.__decorateOverview(s);
          const NS = 'http://www.w3.org/2000/svg', svg = document.querySelector('#briefingView .br-svg'), layer = svg.querySelector('.br-layer');
          layer.querySelectorAll('g').forEach((g, k) => {
            const items = slides[k].items || [];
            for (const it of items) {
              if (it.type === 'drop') {
                const p = document.createElementNS(NS, 'path');
                p.setAttribute('d', `M${it.at[0] - 1.3},${-it.at[1] - 1.3}L${it.at[0] + 1.3},${-it.at[1] - 1.3}L${it.at[0]},${-it.at[1] + 1.0}Z`);
                p.setAttribute('fill', '#ff8f7e');
                g.appendChild(p);
              }
            }
            const arrows = [...g.querySelectorAll('path[marker-end]')], planItems = items.filter(it => it.type === 'arrow');
            arrows.forEach((a, j) => {
              const it = planItems[j];
              if (it?.team === 'g') a.setAttribute('stroke', '#8fe8c0');
              if (it?.dash) { a.setAttribute('stroke-dasharray', '1 .6'); a.dataset.prior = '1'; }
            });
          });
          const k = 1.9;
          layer.querySelectorAll('path[marker-end]').forEach(p => {
            const w = parseFloat(p.getAttribute('stroke-width')) * k;
            p.setAttribute('stroke-width', w);
            const da = p.getAttribute('stroke-dasharray');
            if (da) p.setAttribute('stroke-dasharray', da.split(/[ ,]+/).map(v => parseFloat(v) * k).join(' '));
          });
          const gs = [...layer.querySelectorAll(':scope > g')];
          gs.forEach((g, j) => {
            const cur = j === gs.length - 1;
            if (!cur) {
              g.setAttribute('opacity', .5);
              g.querySelectorAll('text,rect,path:not([marker-end])').forEach(n => n.remove());
            }
            g.querySelectorAll('path[marker-end]').forEach(p => {
              if (cur && p.dataset.prior) { p.setAttribute('stroke-dasharray', '1.4 1'); p.setAttribute('opacity', .5); }
              else if (cur) { if (p.getAttribute('stroke') === '#ff8f7e') p.removeAttribute('stroke-dasharray'); }
              else p.setAttribute('stroke-dasharray', '1.4 1');
            });
          });
          const lg = document.querySelector('#briefingView .br-legend');
          if (lg) lg.innerHTML =
            '<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#ff8f7e" stroke-width="2"/></svg>侵攻（この時期）</span>' +
            '<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#ff8f7e" stroke-width="2" stroke-dasharray="4 3" opacity=".5"/></svg>それ以前の侵攻</span>' +
            '<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#7fe0c2" stroke-width="2"/></svg>味方の後退</span>' +
            '<span><svg viewBox="0 0 26 8" aria-hidden="true"><rect x="1" y="1" width="22" height="6" fill="rgba(255,120,100,.3)" stroke="#ff8f7e"/></svg>敵の占領地域</span>' +
            '<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#8bdfff" stroke-width="2"/></svg>防衛線</span>';
          const root = document.getElementById('briefingView');
          const caps = root.querySelectorAll('.br-side .br-cap b');
          const names = ['OVERVIEW　俯瞰', 'SITUATION　状況', 'FORCES　我が部隊', 'ENEMY　敵情', 'RESULT　結果'];
          caps.forEach((c, idx) => { if (names[idx]) c.textContent = names[idx]; });
          root.querySelector('.br-title span').textContent = s.date;
          root.querySelector('.br-mapbox .br-cap .end').textContent = ovCfg.areaNote;
          const tl = root.querySelector('.br-timeline');
          tl.querySelectorAll('.br-tick').forEach(t => t.remove());
          for (const [txt, dd] of ovCfg.days) {
            const t = document.createElement('span');
            t.className = 'br-tick';
            t.style.left = (dd / ovCfg.maxDay * 100) + '%';
            t.textContent = txt;
            tl.appendChild(t);
          }
          const seg = root.querySelector('.br-seg'), pos = s.span || [0, 1];
          seg.style.left = (pos[0] / ovCfg.maxDay * 100) + '%';
          seg.style.width = (pos[1] / ovCfg.maxDay * 100) + '%';
          root.querySelector('.br-status span').textContent = ovCfg.spanText;
          const esc = x => String(x).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
          const ph = root.querySelector('.br-phases');
          ph.style.setProperty('--n', groups.length);
          ph.innerHTML = groups.map((g, gi) => {
            const s0 = slides[g.subs[0]];
            return `<button type="button" class="br-plate br-ph" aria-pressed="${gi === fr.gi}"><code>${esc(g.code || s0.code)}　${esc(g.num || s0.num)}</code>${esc(g.title || s0.title)}</button>`;
          }).join('');
          if (grp.subs.length > 1) {
            const gs2 = grp.span || grp.seg || [0, 1];
            seg.style.left = (gs2[0] / ovCfg.maxDay * 100) + '%';
            seg.style.width = (gs2[1] / ovCfg.maxDay * 100) + '%';
            root.querySelector('.br-side').innerHTML =
              `<div class="br-sec"><div class="br-cap"><b>OVERVIEW　俯瞰</b><span class="end">${esc(grp.code)}</span></div><div class="br-title"><b>${esc(grp.title)}</b><span>${esc(grp.date)}</span></div></div>` +
              `<div class="br-sec"><div class="br-cap"><b>SITUATION　状況</b></div><p>${esc(grp.aim)}</p></div>` +
              `<div class="br-sec"><div class="br-cap"><b>SEQUENCE　経過</b><span class="end">${fr.k + 1} / ${grp.subs.length}</span></div><ul class="x-steps">${grp.steps.map((x, j) => `<li class="${j === fr.k ? 'on' : j < fr.k ? 'done' : ''}">${esc(x)}</li>`).join('')}</ul></div>` +
              `<div class="br-sec br-trg"><div class="br-cap"><b>RESULT　結果</b></div><ul>${grp.trg.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
          }
          root.querySelector('.br-count').textContent = (fr.gi + 1) + ' / ' + (groups.length + window.__opN);
          root.querySelector('.br-side .br-cap .end').textContent = grp.code || s.code;
          if (grp.subs.length === 1) root.querySelector('.br-title b').textContent = s.title;
          root.querySelector('.br-side .br-title').insertAdjacentHTML('beforeend', __p.brForceMarkup(s.force));
        }, { i, s: slides[i], slides, grp, fr, groups: GR, ovCfg: CFG.ov });
      }
      await page.waitForTimeout(150);
      const name = grp.subs.length > 1
        ? `frames/${prefix}${String(fr.gi + 1).padStart(2, '0')}-${fr.k + 1}.png`
        : `${prefix}${String(fr.gi + 1).padStart(2, '0')}.png`;
      audit.push(await measure(page, {
        s: slides[i], which, i, name,
        id: CFG.op.id, board: lc,
        expected: sites.map(([id, name, x, y]) => ({ id, name, x, y }))
      }));
      await page.screenshot({ path: path.join(OUT, name) });
    }
  };

  await shoot('ov', '__ov', ovSlides, 'a-');
  await shoot('op', '__op', opSlides, 'b-');
  await browser.close();
  if (pageErrors.length) throw new AggregateError(pageErrors, '撮影中にページ例外');

  saveAudit(OUT, audit);
  execFileSync('python3', [path.join(__dirname, 'briefing-gif.py'), OUT, JSON.stringify([])], { stdio: 'inherit' });
  console.log('ok:', OUT);
})().catch(e => { console.error(e); process.exit(1); });
