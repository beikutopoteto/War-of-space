// 第二章第1節「ホルムズ撤退」（作戦 id gulfWar3、盤 kuwaitSouth）の作戦説明の見本。ゲームの作戦説明画面（mapStyle:'front'）に俯瞰と作戦を入れて写す。
// 使い方: node tools/maps/briefing-sample-kuwait.cjs <Natural Earth の geojson のフォルダ> <写真を書き出すフォルダ> [俯瞰の JSON] [作戦の JSON]
//   俯瞰の JSON（省略時は tools/maps/briefing-data/ch2-s1-overview.json）:
//     {slides:[{code,num,title,date,span:[開始日,日数],aim,units,est,trg,say,force,regions,line,elines,arrows,labels,drops,mapUnits}],groups:[...]}
//     日は A.E.45.09.03 を 0、A.E.45.09.08 を 5 とする。
//   作戦の JSON（省略時は tools/maps/briefing-data/ch2-s1-operation.json）:
//     {coords:'km'|'lonlat',slides:[{code,num,title,from,to,aim,units,est,trg,say,force,front,convoy,items}],groups:[...]}
//     from・to は 06:00 からの分。盤 kuwaitSouth の座標は x=(経度−47.5)×97.55−6, y=(緯度−28.45)×110.9−2。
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

// prep.js の中の関数を外から呼べる写しと、それを読む index.html の写しを書き出しフォルダに作る
{
  let p = fs.readFileSync(path.join(ROOT, 'prep.js'), 'utf8');
  const i = p.lastIndexOf('})();');
  p = p.slice(0, i)
    + "window.__p={OPS,brForceMarkup,open:id=>{sortieOp=id;briefingSlide=0;briefingStage=0;briefingPinned=false;briefingOpId=null;show('briefing');},slide:i=>{briefingSlide=i;updateBriefingSlide();}};\n"
    + p.slice(i);
  fs.writeFileSync(path.join(OUT, 'prep-x.js'), p);
  const h = '<meta charset="utf-8"><base href="file://' + ROOT + '/">'
    + fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
      .replace('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', 'node_modules/three/build/three.min.js')
      .replaceAll('https://cdn.jsdelivr.net/npm/three@0.128.0/', 'node_modules/three/')
      .replace('<script src="prep.js"></script>', '<script src="file://' + path.join(OUT, 'prep-x.js') + '"></script>');
  fs.writeFileSync(path.join(OUT, 'index-x.html'), h);
}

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
      if (!r.some(c => c[0] >= box[0] && c[0] <= box[2] && c[1] >= box[1] && c[1] <= box[3])) continue;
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
const toKm = ([a, b]) => isKm ? [a, b] : [+((a - 47.5) * 97.55 - 6).toFixed(2), +((b - 28.45) * 110.9 - 2).toFixed(2)];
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

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', error => { console.error('PAGEERROR:', error); pageErrors.push(error); });
  page.on('console', msg => { if (msg.type() === 'error') console.error('CONSOLE:', msg.text()); });

  await page.goto('file://' + path.join(OUT, 'index-x.html'));
  await page.waitForTimeout(1500);

  await page.evaluate(({ geo, ovSlides, opSlides, opGroups, cities, mountains, O }) => {
    const NS = 'http://www.w3.org/2000/svg';
    const el = (t, a, p) => {
      const e = document.createElementNS(NS, t);
      for (const k in a) e.setAttribute(k, a[k]);
      p && p.appendChild(e);
      return e;
    };
    const d = pts => 'M' + pts.map(([x, y]) => x + ',' + (-y)).join('L');
    window.__geo = { geo, cities, mountains, el, d };

    const board = (w, h) => ({ meta: { widthKm: w, heightKm: h }, display: { board: [[0, 0], [w, 0], [w, h], [0, h]] } });
    window.WOS_TERRAIN.__ov = board(O.w, O.h);

    __p.OPS.push({
      id: '__ov',
      name: '中東戦線の推移（ホルムズ撤退・案）',
      ground: '__ov',
      date: 'A.E. 45.09.08',
      start: '06:00',
      briefing: {
        en: 'MIDDLE EAST FRONT',
        command: 'EARTH FEDERATION / MIDDLE EAST COMMAND',
        file: 'OV-2-01',
        theater: 'EGYPT — IRAN',
        duration: 1440,
        map: { viewBox: [0, -O.h, O.w, O.h], labels: [] },
        slides: ovSlides.map(s => ({ ...s, from: 0, to: 0 }))
      }
    });

    __p.OPS.push({
      id: '__op',
      name: 'ホルムズ撤退（案）',
      ground: 'kuwaitSouth',
      date: 'A.E. 45.09.08',
      start: '06:00',
      briefing: {
        en: 'HORMUZ WITHDRAWAL',
        command: 'EARTH FEDERATION / MIDDLE EAST COMMAND',
        file: 'OP-2-01',
        theater: 'KUWAIT SOUTH',
        mapStyle: 'front',
        groups: opGroups,
        duration: 1440,
        map: {
          viewBox: [22, -75, 88, 87],
          roads: [
            '40号線', '95号線（サウジ側）', '30号線（ファハヒール高速道路）', '306号線',
            'ワフラ道路', '309号線', '西部幹線', 'サバ・アル・アハマド南東道路',
            'シュアイバ港アクセス道路', 'サバ・アル・アハマド東道路',
            '304号線（ミナー・アハマディ道路）', 'ブルガン油田道路', 'マグワ連絡道路',
            'ズール連絡路', 'キラン連絡路', '国境道路'
          ],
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
    });
  }, {
    geo,
    ovSlides,
    opSlides,
    opGroups: OP_GROUPS,
    cities: cities.map(([n, a, b]) => [n, ...O(a, b)]),
    mountains: mountains.map(([n, pts, at]) => [n, OL(pts), O(...at)]),
    O: { w: ov.w, h: ov.h }
  });

  await page.evaluate(() => {
    const { geo, cities, mountains, el, d } = window.__geo;
    const st = document.createElement('style');
    st.id = 'x-noanim';
    st.textContent = '#briefingView .br-new{animation:none!important}';
    document.head.appendChild(st);

    // 作戦の地図：盤 kuwaitSouth の市街地・工業地区に濃い点線縁取りを追加し、水路を描画。前線は盤内陸地だけにマスク
    window.__addOpBase = () => {
      const svg = document.querySelector('#briefingView .br-svg');
      const terrain = window.WOS_TERRAIN.kuwaitSouth;
      const defs = svg.querySelector('defs');
      const lines = svg.querySelector('.br-front-lines');
      // 盤内かつ海の外（陸地）だけ前線を見せるマスク（盤外の閉じ線・海上の延長線を隠す）
      const mask = el('mask', { id: 'x-land-mask' }, defs);
      if (terrain.display?.board?.length) el('path', { d: d(terrain.display.board) + 'Z', fill: '#fff' }, mask);
      if (terrain.water?.sea?.length) el('path', { d: d(terrain.water.sea) + 'Z', fill: '#000' }, mask);
      if (lines) lines.setAttribute('mask', 'url(#x-land-mask)');
      const overlay = el('g', { class: 'x-kuwait-detail' });
      svg.insertBefore(overlay, lines);
      for (const dist of terrain.objects?.districts || []) {
        if (dist.polygon?.length) {
          el('path', {
            d: d(dist.polygon) + 'Z',
            fill: 'none',
            stroke: 'rgba(220,226,232,.55)',
            'stroke-width': 0.22,
            'stroke-dasharray': '.7 .5'
          }, overlay);
        }
      }
      for (const rv of terrain.water?.rivers || []) {
        if (rv.points?.length) {
          el('path', { d: d(rv.points), fill: 'none', stroke: '#5fa4c4', 'stroke-width': 0.4, 'stroke-linejoin': 'round' }, overlay);
        }
      }
      // 凡例の「大きさ＝規模」を第1節の規模に合わせる
      const lg = document.querySelector('#briefingView .br-legend');
      if (lg) {
        lg.innerHTML = lg.innerHTML.replace(
          '大きさ＝規模（旅団・師団・軍団。一番小さい水色はプレイヤーの大隊）',
          '大きさ＝規模（中隊・大隊・連隊）'
        );
      }
    };

    // 海上の撤退船団矢印と沖の通過地点（陸上▲を付けずに金色矢印＋矢頭＋通過点マーカーで描く）
    window.__drawConvoy = convoy => {
      const svg = document.querySelector('#briefingView .br-svg');
      svg.querySelectorAll('.x-convoy').forEach(n => n.remove());
      if (!convoy) return;
      const layer = svg.querySelector('.br-layer');
      const g = el('g', { class: 'x-convoy' }, layer);
      if (convoy.pts && convoy.pts.length >= 2) {
        const pts = convoy.pts;
        const a = pts[pts.length - 2], b = pts[pts.length - 1];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
        const w = 0.72, hl = 2.2, hw = 1.35;
        const pathPts = [...pts.slice(0, -1), [b[0] - ux * hl * 0.6, b[1] - uy * hl * 0.6]];
        el('path', {
          d: d(pathPts),
          fill: 'none',
          stroke: '#ffd27a',
          'stroke-width': w,
          'stroke-dasharray': convoy.dashed ? '1.6 1.1' : '',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          opacity: convoy.dashed ? 0.8 : 1
        }, g);
        const base = [b[0] - ux * hl, b[1] - uy * hl];
        el('path', {
          d: d([b, [base[0] - uy * hw, base[1] + ux * hw], [base[0] + uy * hw, base[1] - ux * hw]]) + 'Z',
          fill: '#ffd27a',
          opacity: convoy.dashed ? 0.85 : 1
        }, g);
        if (convoy.label) {
          const t = el('text', { x: convoy.label.at[0], y: -convoy.label.at[1], fill: '#ffd27a', class: 'br-lbl', 'text-anchor': 'middle' }, g);
          t.textContent = convoy.label.text;
        }
      }
      if (convoy.checkpoint) {
        const cp = convoy.checkpoint;
        const [cx, cy] = cp.at;
        const col = cp.passed ? '#ffe6a3' : '#ffd27a';
        el('line', {
          x1: cx - 7.5, y1: -cy, x2: cx + 7.5, y2: -cy,
          stroke: col, 'stroke-width': 0.45,
          'stroke-dasharray': cp.passed ? '' : '1.2 0.8',
          opacity: cp.passed ? 0.95 : 0.75
        }, g);
        el('circle', { cx, cy: -cy, r: 1.55, fill: 'none', stroke: col, 'stroke-width': 0.45 }, g);
        el('circle', { cx, cy: -cy, r: 0.65, fill: col }, g);
        if (cp.label) {
          const t1 = el('text', { x: cx + 2.2, y: -cy - 1.2, fill: col, class: 'br-lbl' }, g);
          t1.textContent = cp.label;
        }
        if (cp.sub) {
          const t2 = el('text', { x: cx + 2.2, y: -cy + 1.3, fill: col, class: 'br-lbl', opacity: 0.9 }, g);
          t2.textContent = cp.sub;
        }
      }
    };

    window.__decorateOverview = s => {
      const svg = document.querySelector('#briefingView .br-svg');
      const layer = svg.querySelector('.br-layer');
      let base = svg.querySelector('.x-base');
      if (!base) {
        base = el('g', { class: 'x-base' });
        svg.insertBefore(base, layer);
        const vb = svg.getAttribute('viewBox').split(' ').map(Number);
        el('rect', { x: vb[0] - 5, y: vb[1] - 5, width: vb[2] + 10, height: vb[3] + 10, fill: '#0b2a44' }, base);
        const cp = el('clipPath', { id: 'x-land' }, svg.querySelector('defs'));
        for (const r of geo.ov.land) {
          el('path', { d: d(r) + 'Z' }, cp);
          el('path', { d: d(r) + 'Z', fill: '#2a2f33', stroke: '#46525e', 'stroke-width': 0.12 }, base);
        }
        for (const r of geo.ov.lakes) el('path', { d: d(r) + 'Z', fill: '#0b2a44' }, base);
        el('g', { class: 'x-occ', 'clip-path': 'url(#x-land)' }, base);
        for (const r of geo.ov.rivers) el('path', { d: d(r), fill: 'none', stroke: '#5fa4c4', 'stroke-width': 0.22 }, base);
        for (const [n, pts, at] of mountains) {
          el('path', { d: d(pts), fill: 'none', stroke: 'rgba(160,128,86,.38)', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, base);
          const t = el('text', { x: at[0], y: -at[1], fill: '#bda57e', class: 'br-lbl' }, base);
          t.textContent = n;
        }
        el('g', { class: 'x-line' }, base);
        for (const [n, x, y] of cities) {
          el('circle', { cx: x, cy: -y, r: 0.45, fill: '#e9eef3' }, base);
          const t = el('text', { x: x + 0.8, y: -y + 0.5, fill: '#e9eef3', class: 'br-lbl' }, base);
          t.style.fontSize = '1.3px';
          t.textContent = n;
        }
        for (const [n, x, y] of [['地中海', 4, 77], ['紅海', 10, 32], ['ペルシャ湾', 75, 42], ['カスピ海', 78, 96], ['黒海', 30, 99], ['アラビア海', 100, 8]]) {
          const t = el('text', { x, y: -y, fill: '#5f8fae', class: 'br-lbl' }, base);
          t.textContent = n;
        }
      }
      const occ = base.querySelector('.x-occ');
      const line = base.querySelector('.x-line');
      occ.replaceChildren();
      line.replaceChildren();
      for (const r of s.regions || []) {
        el('path', { d: d(r) + 'Z', fill: 'rgba(255,120,100,.2)', stroke: '#ff8f7e', 'stroke-width': 0.15, 'stroke-dasharray': '.6 .4' }, occ);
      }
      if (s.line) el('path', { d: d(s.line), fill: 'none', stroke: '#8bdfff', 'stroke-width': 0.55, 'stroke-linejoin': 'round' }, line);
      for (const l of s.elines || []) {
        el('path', { d: d(l), fill: 'none', stroke: '#ff6a55', 'stroke-width': 0.6, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, line);
      }
    };
  });

  await page.evaluate(([n, m]) => { window.__ovCount = n; window.__opN = m; }, [OV_GROUPS.length, OP_GROUPS ? OP_GROUPS.length : opSlides.length]);

  const shoot = async (which, opId, slides, prefix) => {
    await page.evaluate(({ id, which }) => {
      __p.open(id);
      if (which === 'op') window.__addOpBase();
    }, { id: opId, which });

    const GR = which === 'ov' ? OV_GROUPS : OP_GROUPS;
    const frames = GR ? GR.flatMap((g, gi) => g.subs.map((i, k) => ({ i, gi, k }))) : slides.map((s, i) => ({ i }));

    for (const fr of frames) {
      const i = fr.i;
      const grp = GR ? GR[fr.gi] : null;

      if (which === 'op') {
        await page.evaluate(({ fr, i, n, convoy }) => {
          if (!WOS_MENU.showBriefingStage(fr.gi ?? i, fr.k ?? 0)) throw new Error('作戦の撮影段階が見つからない');
          window.__drawConvoy(convoy);
          const root = document.getElementById('briefingView');
          root.querySelector('.br-count').textContent = (window.__ovCount + (fr.gi ?? i) + 1) + ' / ' + (window.__ovCount + window.__opN);
          root.querySelector('#briefPrev').disabled = i === 0;
          root.querySelector('#briefNext').disabled = i === n - 1;
        }, { fr, i, n: slides.length, convoy: slides[i].convoy || null });
      } else {
        await page.evaluate(({ i, s, slides, grp, fr, groups }) => {
          __p.slide(i);
          window.__decorateOverview(s);
          const NS = 'http://www.w3.org/2000/svg';
          const svg = document.querySelector('#briefingView .br-svg');
          const layer = svg.querySelector('.br-layer');
          layer.querySelectorAll('g').forEach((g, k) => {
            const items = slides[k].items || [];
            for (const it of items) {
              if (it.type === 'drop') {
                const p = document.createElementNS(NS, 'path');
                p.setAttribute('d', `M${it.at[0] - 1.4},${-it.at[1] - 1.4}L${it.at[0] + 1.4},${-it.at[1] - 1.4}L${it.at[0]},${-it.at[1] + 1}Z`);
                p.setAttribute('fill', '#ff8f7e');
                g.appendChild(p);
              }
            }
            const arrows = [...g.querySelectorAll('path[marker-end]')];
            const planItems = items.filter(it => it.type === 'arrow');
            arrows.forEach((a, j) => {
              const it = planItems[j];
              if (it?.team === 'g') a.setAttribute('stroke', '#8fe8c0');
              if (it?.dash) a.setAttribute('stroke-dasharray', '1 .6');
            });
          });
          const kScale = 1.9;
          layer.querySelectorAll('path[marker-end]').forEach(p => {
            const w = parseFloat(p.getAttribute('stroke-width')) * kScale;
            p.setAttribute('stroke-width', w);
            const da = p.getAttribute('stroke-dasharray');
            if (da) p.setAttribute('stroke-dasharray', da.split(/[ ,]+/).map(v => parseFloat(v) * kScale).join(' '));
          });
          const gs = [...layer.querySelectorAll(':scope > g')];
          gs.forEach((g, j) => {
            const cur = j === gs.length - 1;
            if (!cur) {
              g.setAttribute('opacity', 0.5);
              // 前の枚は矢印だけを薄い点線で残し、古い名札・部隊箱・降下印は消して重なりを防ぐ
              g.querySelectorAll('text, rect, path:not([marker-end])').forEach(n => n.remove());
            }
            g.querySelectorAll('path[marker-end]').forEach(p => {
              if (cur) {
                if (p.getAttribute('stroke') === '#ff8f7e') p.removeAttribute('stroke-dasharray');
              } else {
                p.setAttribute('stroke-dasharray', '1.4 1');
              }
            });
          });
          const lg = document.querySelector('#briefingView .br-legend');
          if (lg) {
            lg.innerHTML =
              '<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#ff8f7e" stroke-width="2"/></svg>侵攻（この時期）</span>' +
              '<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#ff8f7e" stroke-width="2" stroke-dasharray="4 3" opacity=".5"/></svg>それ以前の侵攻</span>' +
              '<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#7fe0c2" stroke-width="2"/></svg>味方の後退</span>' +
              '<span><svg viewBox="0 0 26 8" aria-hidden="true"><rect x="1" y="1" width="22" height="6" fill="rgba(255,120,100,.3)" stroke="#ff8f7e"/></svg>敵の占領地域</span>' +
              '<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#8bdfff" stroke-width="2"/></svg>防衛線</span>';
          }
          const root = document.getElementById('briefingView');
          const caps = root.querySelectorAll('.br-side .br-cap b');
          const names = ['OVERVIEW　俯瞰', 'SITUATION　状況', 'FORCES　我が部隊', 'ENEMY　敵情', 'RESULT　結果'];
          caps.forEach((c, idx) => { if (names[idx]) c.textContent = names[idx]; });
          root.querySelector('.br-title span').textContent = s.date;
          root.querySelector('.br-mapbox .br-cap .end').textContent = 'EGYPT — IRAN　約3,600 × 3,100 km';
          const tl = root.querySelector('.br-timeline');
          tl.querySelectorAll('.br-tick').forEach(t => t.remove());
          const totalDays = 5.5;
          const days = [['09.03', 0], ['09.04', 1], ['09.05', 2], ['09.06', 3], ['09.07', 4], ['09.08', 5]];
          for (const [txt, dd] of days) {
            const t = document.createElement('span');
            t.className = 'br-tick';
            t.style.left = (dd / totalDays * 100) + '%';
            t.textContent = txt;
            tl.appendChild(t);
          }
          const seg = root.querySelector('.br-seg');
          const pos = s.span || [0, 1];
          seg.style.left = (pos[0] / totalDays * 100) + '%';
          seg.style.width = (pos[1] / totalDays * 100) + '%';
          root.querySelector('.br-status span').textContent = 'A.E.45.09.03–09.08';
          const esc = x => String(x).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
          const ph = root.querySelector('.br-phases');
          ph.style.setProperty('--n', groups.length);
          ph.innerHTML = groups.map((g, gi) => {
            const s0 = slides[g.subs[0]];
            return `<button type="button" class="br-plate br-ph" aria-pressed="${gi === fr.gi}"><code>${esc(g.code || s0.code)}　${esc(g.num || s0.num)}</code>${esc(g.title || s0.title)}</button>`;
          }).join('');
          if (grp.subs.length > 1) {
            const gs = grp.span || grp.seg;
            seg.style.left = (gs[0] / totalDays * 100) + '%';
            seg.style.width = (gs[1] / totalDays * 100) + '%';
            root.querySelector('.br-side').innerHTML =
              `<div class="br-sec"><div class="br-cap"><b>OVERVIEW　俯瞰</b><span class="end">${esc(grp.code)}</span></div><div class="br-title"><b>${esc(grp.title)}</b><span>${esc(grp.date)}</span></div></div>` +
              `<div class="br-sec"><div class="br-cap"><b>SITUATION　状況</b></div><p>${esc(grp.aim)}</p></div>` +
              `<div class="br-sec"><div class="br-cap"><b>SEQUENCE　経過</b><span class="end">${fr.k + 1} / ${grp.subs.length}</span></div><ul class="x-steps">${grp.steps.map((x, j) => `<li class="${j === fr.k ? 'on' : j < fr.k ? 'done' : ''}">${esc(x)}</li>`).join('')}</ul></div>` +
              `<div class="br-sec br-trg"><div class="br-cap"><b>RESULT　結果</b></div><ul>${grp.trg.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
          }
          root.querySelector('.br-count').textContent = (fr.gi + 1) + ' / ' + (groups.length + window.__opN);
          root.querySelector('.br-side .br-cap .end').textContent = grp.code || s.code;
          if (grp.subs.length === 1) {
            root.querySelector('.br-title b').textContent = s.title;
            root.querySelector('.br-side .br-cap .end').textContent = grp.code;
          }
          root.querySelector('.br-side .br-title').insertAdjacentHTML('beforeend', __p.brForceMarkup(s.force));
        }, { i, s: slides[i], slides, grp, fr, groups: GR });
      }

      await page.waitForTimeout(150);
      const name = grp
        ? (grp.subs.length > 1 ? `frames/${prefix}${String(fr.gi + 1).padStart(2, '0')}-${fr.k + 1}.png` : `${prefix}${String(fr.gi + 1).padStart(2, '0')}.png`)
        : `${prefix}${String(i + 1).padStart(2, '0')}.png`;
      await page.screenshot({ path: path.join(OUT, name) });
    }
  };

  await shoot('ov', '__ov', ovSlides, 'a-');
  await shoot('op', '__op', opSlides, 'b-');
  await browser.close();
  if (pageErrors.length) throw new AggregateError(pageErrors, '撮影中にページ例外');

  // 動く枚を GIF に（全部の GIF で共通の色の表・ぼかしなし・厳密一致パレット）
  const PY = [
    "import glob, sys",
    "from collections import Counter",
    "from PIL import Image",
    "import numpy as np",
    "out, fr = sys.argv[1], sys.argv[2]",
    "groups = {}",
    "for f in sorted(glob.glob(fr + '/[ab]-*-*.png')):",
    "    groups.setdefault(f.split('/')[-1].rsplit('-', 1)[0], []).append(f)",
    "rgb = {f: Image.open(f).convert('RGB').resize((1280, 720), Image.LANCZOS) for fs in groups.values() for f in fs}",
    "cnt = Counter()",
    "for im in rgb.values(): cnt.update({c: n for n, c in im.getcolors(1 << 24)})",
    "top = [c for c, n in cnt.most_common(230)]",
    "sheet = Image.new('RGB', (1280, 720 * len(rgb)))",
    "for i, im in enumerate(rgb.values()): sheet.paste(im, (0, 720 * i))",
    "rest = sheet.quantize(colors=25, method=1).getpalette()[:25 * 3]",
    "pal = [v for c in top for v in c] + rest",
    "pal += [0] * (768 - len(pal))",
    "pi = Image.new('P', (1, 1)); pi.putpalette(pal)",
    "key = lambda a: (a[..., 0].astype(np.int64) << 16) | (a[..., 1].astype(np.int64) << 8) | a[..., 2]",
    "pk = key(np.array(pal[:768], dtype=np.int64).reshape(-1, 3)[:255])",
    "def exact(im):",
    "    q = np.array(im.quantize(palette=pi, dither=0), dtype=np.uint8)",
    "    k = key(np.array(im))",
    "    order = np.argsort(pk); pos = np.searchsorted(pk[order], k); pos = np.clip(pos, 0, len(pk) - 1); hit = pk[order][pos] == k",
    "    q[hit] = order[pos][hit]",
    "    o = Image.fromarray(q, 'P'); o.putpalette(pal); return o",
    "for name, fs in groups.items():",
    "    ims = [exact(rgb[f]) for f in fs]",
    "    d = [2200] * len(ims); d[-1] = 4000",
    "    ims[0].save(out + '/' + name + '.gif', save_all=True, append_images=ims[1:], duration=d, loop=0, optimize=False)"
  ].join('\n');

  if (process.argv.includes('--skip-gif')) {
    console.log('ok (png only)');
    return;
  }
  require('child_process').execFileSync('python3', ['-c', PY, OUT, path.join(OUT, 'frames')]);
  console.log('ok');
})().catch(e => { console.error(e); process.exit(1); });
