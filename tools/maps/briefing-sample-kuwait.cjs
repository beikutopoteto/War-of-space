// 第二章第1節「ホルムズ撤退」（作戦 id gulfWar3、盤 kuwaitSouth）の作戦説明の見本。ゲームの作戦説明画面（mapStyle:'front'）に俯瞰と作戦を入れて写す。
// 使い方: node tools/maps/briefing-sample-kuwait.cjs <Natural Earth の geojson のフォルダ> <写真を書き出すフォルダ> [俯瞰の JSON] [作戦の JSON]
//   俯瞰の JSON（省略時は tools/maps/briefing-data/ch2-s1-overview.json）:
//     {slides:[{code,num,title,date,span:[開始日,日数],aim,units,est,trg,say,force,regions,line,elines,arrows,labels,drops,mapUnits}],groups:[...]}
//     日は A.E.45.09.03 を 0、A.E.45.09.08 を 5 とする。
//   作戦の JSON（省略時は tools/maps/briefing-data/ch2-s1-operation.json）:
//     {coords:'km'|'lonlat',slides:[{code,num,title,from,to,aim,units,est,trg,say,force,front,convoy,items}],groups:[...]}
//     from・to は 06:00 からの分。経緯度は盤の meta.origin で換算。
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
const NE = path.resolve(args[0]);
const OUT = path.resolve(args[1]);
const OV_PATH = path.resolve(args[2] || path.join(__dirname, 'briefing-data', 'ch2-s1-overview.json'));
const OP_PATH = path.resolve(args[3] || path.join(__dirname, 'briefing-data', 'ch2-s1-operation.json'));

const { chromium } = require(path.join(ROOT, 'node_modules/playwright'));
fs.mkdirSync(path.join(OUT, 'frames'), { recursive: true });

const {loadBoard,preparePreview}=require('./briefing-board.cjs');
const {fitFront}=require('./briefing-fit.cjs');
const terrainId='kuwaitSouth', terrainBoard=loadBoard(terrainId);
preparePreview(OUT,terrainId);

// ---- 俯瞰（エジプト〜イラン、Natural Earth 1:50m）----
const ov = { lon0: 25, lat0: 14, kx: Math.cos(30 * Math.PI / 180) * 111.32 / 30, ky: 110.57 / 30, w: 118.9, h: 103.2 };
const P = (m, lon, lat) => [+((lon - m.lon0) * m.kx).toFixed(2), +((lat - m.lat0) * m.ky).toFixed(2)];
const PP = (m, pts) => pts.map(([a, b]) => P(m, a, b));
const O = (a, b) => P(ov, a, b);
const OL = pts => PP(ov, pts);

const readGeo = f => JSON.parse(fs.readFileSync(path.join(NE, f + '.geojson'), 'utf8'));
const rings = g => g.type === 'Polygon' ? g.coordinates
  : g.type === 'MultiPolygon' ? g.coordinates.flat()
  : g.type === 'LineString' ? [g.coordinates]
  : g.type === 'MultiLineString' ? g.coordinates : [];

function grab(f, m, box, names, step = 1) {
  const out = [];
  for (const ft of readGeo(f).features) {
    const n = ft.properties.name || ft.properties.NAME;
    if (names && !names.includes(n)) continue;
    for (const r of rings(ft.geometry)) {
      if (!((xs=>(ys=>Math.max(...xs)>=box[0]-12&&Math.min(...xs)<=box[2]+12&&Math.max(...ys)>=box[1]-12&&Math.min(...ys)<=box[3]+12)(r.map(c=>c[1])))(r.map(c=>c[0])))) continue;
      out.push(r.filter((_, i) => i % step === 0 || i === r.length - 1).map(c => P(m, c[0], c[1])));
    }
  }
  return out;
}

const OVBOX = [18, 6, 68, 48];
const geo = {
  ov: {
    land: grab('ne_50m_admin_0_countries', ov, OVBOX),
    lakes: grab('ne_50m_lakes', ov, OVBOX),
    rivers: grab('ne_50m_rivers_lake_centerlines', ov, OVBOX, [
      'Al Furat', 'Firat', 'Euphrates', 'Dicle', 'Tigris', 'Nile',
      'Damietta Branch', 'Rosetta Branch', 'Shatt al Arab', 'Suez Canal', 'Jordan'
    ])
  }
};

const cities = [
  ['カイロ', 31.24, 30.04], ['アレクサンドリア', 29.92, 31.2], ['エルサレム', 35.22, 31.77],
  ['ダマスカス', 36.29, 33.51], ['アンカラ', 32.85, 39.93], ['バグダッド', 44.37, 33.31],
  ['モスル', 43.13, 36.34], ['クウェート', 47.98, 29.37], ['リヤド', 46.72, 24.71],
  ['ドバイ', 55.27, 25.2], ['テヘラン', 51.39, 35.69], ['バスラ', 47.78, 30.51]
];
const mountains = [
  ['トロス山脈', [[30.5, 37.0], [32.5, 36.8], [34.5, 37.2], [36.5, 37.8], [38.5, 38.1], [40.5, 38.2], [42.5, 37.7], [44.0, 37.4]], [33.2, 38.1]],
  ['ザグロス山脈', [[45.3, 36.3], [46.2, 34.9], [47.2, 33.8], [48.3, 32.8], [49.6, 31.4], [51.0, 30.0], [52.6, 28.8], [54.6, 27.9], [56.6, 27.6]], [49.6, 33.0]]
];

const OV_JSON = JSON.parse(fs.readFileSync(OV_PATH, 'utf8'));
const ovSlides = OV_JSON.slides.map(s => {
  const items = [];
  for (const d of s.drops || []) items.push({ type: 'drop', at: O(...d) });
  for (const r of s.mapUnits || []) items.push({ type: 'unit', at: O(...r.at), kind: r.kind, team: r.team });
  for (const a of s.arrows || []) items.push({ type: 'arrow', pts: OL(a.pts), kind: a.kind });
  for (const l of s.labels || []) items.push({ type: 'label', at: O(...l.at), text: l.text, team: l.team });
  return {
    ...s,
    items,
    regions: (s.regions || []).map(OL),
    line: s.line ? OL(s.line) : null,
    elines: (s.elines || []).map(OL)
  };
});
const OV_GROUPS = OV_JSON.groups;

// ---- 作戦（盤 kuwaitSouth の実座標 km を使用）----
const OJ = JSON.parse(fs.readFileSync(OP_PATH, 'utf8'));
const OP_GROUPS = OJ.groups || null;
const isKm = OJ.coords === 'km';
const origin=terrainBoard.origin;
const toKm = ([a, b]) => isKm ? [a, b] : [+((a - origin.lon) * origin.kmPerDegLon).toFixed(2), +((b - origin.lat) * origin.kmPerDegLat).toFixed(2)];
const toKmL = pts => pts.map(toKm);

// ▲の大きさ（第1節の規模：中隊・大隊・連隊の3段。半径 km）
const UNIT_R = { '中隊': 1.25, '大隊': 1.65, '連隊': 2.2 };
const UNIT_SIZE = {
  '新兵大隊 前衛': '大隊',
  '新兵大隊 機動予備': '中隊',
  'ズール守備隊': '中隊',
  'サバ守備隊': '中隊',
  'ワフラ守備隊': '中隊',
  'ミナー・アブドラ守備隊': '大隊',
  '港湾防衛隊': '大隊',
  '敵主攻（40号線）': '連隊',
  '敵助攻（サバ南東）': '大隊',
  '敵後続梯団': '連隊',
  '敵迂回部隊（推定）': '大隊'
};
const unitR = n => UNIT_R[UNIT_SIZE[n] || '大隊'];

const opSlides = OJ.slides.map(s => {
  const items = (s.items || []).map(it => {
    if (it.type === 'arrow') {
      return {
        ...it,
        kind: it.team === 'e' ? 'enemy' : it.kind,
        back: it.kind === 'back',
        pts: toKmL(it.pts),
        r: unitR(it.name)
      };
    }
    if (it.at) {
      return {
        ...it,
        at: toKm(it.at),
        ...(it.type === 'unit' ? { r: unitR(it.name) } : {})
      };
    }
    return it;
  });
  return {
    ...s,
    items,
    frontLine: toKmL(s.front),
    ...(s.lines ? { lines: s.lines.map(toKmL) } : {}),
    ...(s.convoy ? {
      convoy: {
        ...s.convoy,
        ...(s.convoy.pts ? { pts: toKmL(s.convoy.pts) } : {}),
        ...(s.convoy.label ? { label: { ...s.convoy.label, at: toKm(s.convoy.label.at) } } : {}),
        ...(s.convoy.checkpoint ? { checkpoint: { ...s.convoy.checkpoint, at: toKm(s.convoy.checkpoint.at) } } : {})
      }
    } : {})
  };
});

// 前線をなめらかにする（Chaikin 3回。盤外の閉じ用2点 [16,80],[16,y] は角を保ち、盤内部分だけ丸める）
{
  const ch = P => {
    let Q = P;
    for (let n = 0; n < 3; n++) {
      const R = [Q[0]];
      for (let i = 0; i < Q.length - 1; i++) {
        const a = Q[i], b = Q[i + 1];
        R.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
      R.push(Q[Q.length - 1]);
      Q = R;
    }
    return Q;
  };
  for (const s of opSlides) {
    if (s.frontLine && s.frontLine.length > 3) {
      s.frontLine = [s.frontLine[0], ...ch(s.frontLine.slice(1))];
    }
  }
}

// 全部の▲（部隊と地球側の矢印の先）を、前線から「▲の大きさ×1.155＋1.2 km」自分の側へ離す
// 前線は西→東に引かれているため、左（北）が地球側（wantLeft=true）、右（南）が敵側（wantLeft=false）
{
  const near = (P, q) => {
    let best = null;
    // 先頭の縦線（盤外閉じ用 [16,80]->[16,y]）を除いた前線本体で距離を測る
    for (let i = 1; i < P.length - 1; i++) {
      const A = P[i], B = P[i + 1], dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy;
      if (!L2) continue;
      let t = ((q[0] - A[0]) * dx + (q[1] - A[1]) * dy) / L2;
      t = Math.max(0, Math.min(1, t));
      const c = [A[0] + dx * t, A[1] + dy * t], d = Math.hypot(q[0] - c[0], q[1] - c[1]);
      if (!best || d < best.d) {
        const L = Math.sqrt(L2);
        best = { d, c, n: [-dy / L, dx / L] };
      }
    }
    return best;
  };
  const keep = (q, P, wantLeft, R) => {
    const b = near(P, q);
    if (!b) return q;
    const sd = (q[0] - b.c[0]) * b.n[0] + (q[1] - b.c[1]) * b.n[1];
    if (wantLeft && sd < R) return [+(b.c[0] + b.n[0] * R).toFixed(2), +(b.c[1] + b.n[1] * R).toFixed(2)];
    if (!wantLeft && sd > -R) return [+(b.c[0] - b.n[0] * R).toFixed(2), +(b.c[1] - b.n[1] * R).toFixed(2)];
    return q;
  };
  const fix = (s, q, team, r) => {
    const R = r * 1.155 + 1.2;
    let p = q;
    for (let k = 0; k < 4; k++) p = keep(p, s.frontLine, team !== 'e', R);
    return p;
  };
  for (const s of opSlides) {
    for (const it of s.items || []) {
      if (it.type === 'unit') {
        it.at = fix(s, it.at, it.team, it.r || unitR(it.name));
      } else if (it.type === 'arrow' && it.kind !== 'enemy') {
        const n = it.pts.length;
        it.pts[n - 1] = fix(s, it.pts[n - 1], it.team, it.r || unitR(it.name));
      }
    }
  }
}

// 名前のある地球側の部隊の矢印は、前の枚でその部隊がいた所から始める（▲が飛ばないように）
{
  const last = {};
  for (const s of opSlides) {
    for (const it of s.items || []) {
      if (it.type === 'arrow' && it.name && it.kind !== 'enemy' && !it.fromUnit && last[it.name]) {
        it.pts = [last[it.name], ...it.pts.slice(1)];
      }
    }
    for (const it of s.items || []) {
      if (it.type === 'unit' && it.name) last[it.name] = it.at;
      if (it.type === 'arrow' && it.name && it.kind !== 'enemy') last[it.name] = it.pts[it.pts.length - 1];
    }
  }
}

fitFront(opSlides,terrainBoard,terrainId);
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', error => { console.error('PAGEERROR:', error); pageErrors.push(error); });
  page.on('console', msg => { if (msg.type() === 'error') console.error('CONSOLE:', msg.text()); });

  await page.goto('file://' + path.join(OUT, 'index-x.html'));
  await page.waitForTimeout(1500);

  const op = {
    id: '__op',
    name: 'ホルムズ撤退（案）',
    ground: terrainId,
    date: 'A.E. 45.09.08',
    start: '06:00',
    briefing: {
      en: 'HORMUZ WITHDRAWAL',
      command: 'EARTH FEDERATION / MIDDLE EAST COMMAND',
      file: 'OP-2-01',
      theater: 'KUWAIT SOUTH',
      mapStyle: 'front',
      groups: OP_GROUPS,
      duration: 1440,
      map: {
        viewBox: [22, -75, 88, 87],
        labels: [
          { text: '40号線', at: [66.8, 43.0], color: '#c9bc9a', size: 1.15 },
          { text: '30号線', at: [61.5, 53.6], color: '#c9bc9a', size: 1.15 },
          { text: '306号線', at: [41.5, 29.0], color: '#c9bc9a', size: 1.15 },
          { text: '95号線（サウジへ）', at: [83.2, -3.5], color: '#c9bc9a', size: 1.15 },
          { text: '国境道路', at: [56.0, 9.0], color: '#c9bc9a', size: 1.15 },
          { text: 'ペルシャ湾', at: [75.0, 56.5], color: '#5f8fae' },
          { text: 'サウジアラビア（盤の外）', at: [67.0, -9.0], color: '#8a96a3', size: 1.2 }
        ]
      },
      slides: opSlides
    }
  };
  const out = op.briefing;
  // WOS_EXPORT=<出力先.js> では、撮影と同じ座標補正後のデータを保存する。
  out.scaleLabel = '大きさ＝規模（中隊・大隊・連隊）';
  out.map.detailed=true;
  out.map.roads = terrainBoard.roads.map(r => r.id);
  for (const l of out.map.labels) if (l.at[1] < 0) l.offboard = true;
  out.slides = out.slides.map(({ front, ...s }) => s);
  out.overview = {
    en: 'MIDDLE EAST FRONT', command: out.command, file: 'OV-2-01',
    theater: 'EGYPT — IRAN　約3,600 × 3,100 km', dateRange: 'A.E.45.09.03–09.08',
    totalDays: 5.5, days: Array.from({length: 6}, (_, i) => ['09.0' + (i + 3), i]),
    mapId: 'mideast', viewBox: [0,-ov.h,ov.w,ov.h], groups: OV_GROUPS,
    slides: ovSlides.map(({ arrows, labels, drops, mapUnits, ...s }) => ({...s,from:0,to:0}))
  };
  if(process.env.WOS_EXPORT){
    await browser.close();
    if(pageErrors.length)throw new AggregateError(pageErrors);
    fs.writeFileSync(path.resolve(process.env.WOS_EXPORT),
      '/* 第二章 第1節「ホルムズ撤退」の作戦説明。tools/maps/briefing-sample-kuwait.cjs の WOS_EXPORT で作成。 */\n' +
      'window.WOS_BRIEFING_DATA=window.WOS_BRIEFING_DATA||{};\n' +
      'window.WOS_BRIEFING_DATA.gulfWar3=' + JSON.stringify(out) + ';\n');
    console.log('wrote', process.env.WOS_EXPORT);
    return;
  }
  await require('./briefing-capture.cjs')({page,browser,pageErrors,op,OUT,
    board:terrainBoard,skipGif:process.argv.includes('--skip-gif'),
    map:{...geo.ov,cities:cities.map(([n,a,b])=>[n,...O(a,b)]),
      mountains:mountains.map(([n,pts,at])=>[n,OL(pts),O(...at)])}
  });
})().catch(e => { console.error(e); process.exit(1); });
