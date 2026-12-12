// 第二章第3節「北江防衛戦（仮）」（韶関）の作戦説明の見本（紙芝居）。ゲームの作戦説明画面に、仮の作戦を2つ（俯瞰・作戦）入れて写す。
// 使い方: node tools/maps/briefing-sample-shaoguan.cjs <Natural Earth の geojson のフォルダ> <写真を書き出すフォルダ> [俯瞰の JSON] [作戦の JSON] [作戦中の命令の JSON]
//   作戦の JSON: {slides:[{code,num,title,from,to,aim,units,est,trg,say,items:[{type:unit|label|arrow|area|blast|pontoon,…}],front,lines}]}。from・to は 14:00 からの分
//   俯瞰の JSON: {slides:[{code,num,title,date,span:[開始日,日数],aim,units,est,trg,say,regions:[[[経度,緯度]…]],line,elines,arrows:[{pts,kind}],labels:[{at,text,team}],drops,mapUnits}],groups:[...]}。日は 09.25 を 0 とする
//   Natural Earth（public domain）は https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ から
//   ne_50m_admin_0_countries・ne_50m_lakes・ne_50m_rivers_lake_centerlines・ne_10m_lakes・ne_10m_rivers_lake_centerlines・ne_10m_urban_areas を取る。
// 川（武江・湞江・北江）・道路・拠点は手で置いた仮の線（盤ができたら盤のデータで描き直す。docs/briefing.md 1.6）。
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', '..'), NE = path.resolve(process.argv[2]), OUT = path.resolve(process.argv[3]);
const { chromium } = require(path.join(ROOT, 'node_modules/playwright'));
fs.mkdirSync(path.join(OUT, 'frames'), { recursive: true });

// prep.js の中の関数を外から呼べる写しと、それを読む index.html の写しを書き出しフォルダに作る
{
  let p = fs.readFileSync(path.join(ROOT, 'prep.js'), 'utf8');
  const i = p.lastIndexOf('})();');
  p = p.slice(0, i) + "window.__p={OPS,brForceMarkup,open:id=>{sortieOp=id;briefingSlide=0;briefingStage=0;briefingPinned=false;briefingOpId=null;show('briefing');},slide:i=>{briefingSlide=i;updateBriefingSlide();}};\n" + p.slice(i);
  fs.writeFileSync(path.join(OUT, 'prep-x.js'), p);
  const h = '<meta charset="utf-8"><base href="file://' + ROOT + '/">' +
    fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
      .replace('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', 'node_modules/three/build/three.min.js')
      .replaceAll('https://cdn.jsdelivr.net/npm/three@0.128.0/', 'node_modules/three/')
      .replace('<script src="prep.js"></script>', '<script src="file://' + path.join(OUT, 'prep-x.js') + '"></script>');
  fs.writeFileSync(path.join(OUT, 'index-x.html'), h);
}

// 俯瞰（華南: 経度 104〜122、緯度 20〜33）
const ovKx = Math.cos(26.5 * Math.PI / 180) * 111.32 / 15.5;
const ovKy = 110.57 / 15.5;
const ov = { lon0: 104, lat0: 20, kx: ovKx, ky: ovKy, w: +(18 * ovKx).toFixed(2), h: +(13 * ovKy).toFixed(2) };
// 作戦（韶関: 盤 80×80 km、原点 113.2208, 24.3956、1 km = 1/101.0 度, 1/111.0 度）
const lc = { lon0: 113.2208, lat0: 24.3956, kx: 101.0, ky: 111.0, w: 80, h: 80 };

const P = (m, lon, lat) => [+((lon - m.lon0) * m.kx).toFixed(2), +((lat - m.lat0) * m.ky).toFixed(2)];
const PP = (m, pts) => pts.map(([a, b]) => P(m, a, b));
const read = f => JSON.parse(fs.readFileSync(path.join(NE, f + '.geojson')));
const rings = g => g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
function grab(f, m, box, names, step = 1) {
  const out = [];
  for (const ft of read(f).features) {
    const n = ft.properties.name || ft.properties.NAME;
    if (names && !names.includes(n)) continue;
    for (const r of rings(ft.geometry)) {
      if (!r.some(c => c[0] >= box[0] && c[0] <= box[2] && c[1] >= box[1] && c[1] <= box[3])) continue;
      out.push(r.filter((_, i) => i % step === 0 || i === r.length - 1).map(c => P(m, c[0], c[1])));
    }
  }
  return out;
}

const OVBOX = [100, 17, 126, 36], LCBOX = [113.1, 24.3, 114.2, 25.2];
const geo = {
  ov: {
    land: grab('ne_50m_admin_0_countries', ov, OVBOX),
    lakes: grab('ne_50m_lakes', ov, OVBOX),
    rivers: [
      ...grab('ne_50m_rivers_lake_centerlines', ov, OVBOX, ['Chang Jiang', 'Yangtze', 'Gan', 'Han', 'Xi', 'Xun', 'Yuan', 'Min']),
      ...grab('ne_10m_rivers_lake_centerlines', ov, OVBOX, ['Xiang', 'Bei'], 2)
    ]
  },
  lc: {
    lakes: grab('ne_10m_lakes', lc, LCBOX),
    urban: grab('ne_10m_urban_areas', lc, LCBOX),
    // 韶関の川は 10m に無いので手描き（km、増水のため太めに描く）
    rivers: [
      { name: '武江', w: 0.95, pts: [[14.3, 80.2], [17.1, 74.0], [18.5, 67.7], [22.6, 60.1], [27.5, 56.6], [31.6, 55.2], [32.7, 51.1], [35.8, 47.6]] },
      { name: '湞江', w: 0.95, pts: [[81.6, 65.6], [67.7, 65.6], [59.4, 63.6], [55.2, 58.7], [51.1, 54.5], [46.2, 51.8], [42.7, 50.4], [38.6, 48.3], [36.5, 47.6]] },
      { name: '北江', w: 1.15, pts: [[36.5, 47.6], [37.2, 42.7], [31.0, 37.9], [29.6, 33.0], [31.0, 27.5], [35.8, 21.2], [36.5, 16.4], [35.1, 10.8], [31.6, 3.9], [28.2, 0]] }
    ]
  }
};

// ---- 俯瞰（華南）----
const O = (a, b) => P(ov, a, b), OL = pts => PP(ov, pts);
const cities = [
  ['武漢', 114.30, 30.59],
  ['長沙', 112.94, 28.23],
  ['衡陽', 112.57, 26.89],
  ['南昌', 115.86, 28.68],
  ['贛州', 114.93, 25.83],
  ['桂林', 110.29, 25.27],
  ['韶関', 113.60, 24.81],
  ['広州', 113.26, 23.13],
  ['香港', 114.17, 22.32]
];
const mountains = [
  ['南嶺', [[110.2, 25.6], [111.2, 25.4], [112.3, 25.2], [113.3, 25.25], [114.3, 25.2], [115.4, 25.1], [116.2, 24.9]], [110.4, 24.6]]
];
const seas = [
  ['東シナ海', ...O(120.8, 27.6)],
  ['台湾海峡', ...O(119.1, 24.1)],
  ['南シナ海', ...O(116.8, 21.0)]
];

// ---- 作戦（韶関 80×80 km）----
const L = (a, b) => P(lc, a, b), LL = pts => PP(lc, pts);
const roads = [
  ['京広幹線', [[5, 80], [16, 70], [27, 61], [33, 53], [38, 46], [39, 38], [40, 30], [40, 18], [40, 8], [38, 0]], [33.5, 20]],
  ['仁化への道', [[80, 74], [70, 68], [62, 64], [54, 52], [46, 48], [38, 46]], [69, 69.5]],
  ['', [[38, 46], [45, 42], [52, 39], [46, 34], [40, 30]], null],
  ['', [[22, 60], [27, 55], [32, 50], [38, 46]], null]
];
const sites = [
  ['A', '本営（樟市）', 40, 17],
  ['B', '韶関市街・主橋', 38, 46],
  ['C', '周田の浅瀬', 62, 64],
  ['D', '桂頭橋', 22, 60],
  ['E', '大塘丘陵', 52, 39],
  ['F', '馬壩（補給）', 40, 30],
  ['G', '犁市前哨', 27, 61],
  ['H', '水江の渡し', 51, 55]
];

const ovSlides = [], opSlides = [];
let OV_JSON = null, OP_GROUPS = null;

if (process.argv[4]) {
  OV_JSON = JSON.parse(fs.readFileSync(path.resolve(process.argv[4]), 'utf8'));
  for (const s of OV_JSON.slides) {
    const items = [];
    for (const d of s.drops || []) items.push({ type: 'drop', at: O(...d) });
    for (const r of s.mapUnits || []) items.push({ type: 'unit', at: O(...r.at), kind: r.kind, team: r.team });
    for (const a of s.arrows || []) items.push({ type: 'arrow', pts: OL(a.pts), kind: a.kind, dash: a.dash, team: a.team });
    for (const l of s.labels || []) items.push({ type: 'label', at: O(...l.at), text: l.text, team: l.team });
    if (s.code === 'S-03') items.push({ type: 'area', at: O(113.60, 24.81), rx: 2.3, ry: 2.3, kind: 'fire' });
    ovSlides.push({ ...s, items, elines: (s.elines || []).map(OL) });
  }
}
for (const s of ovSlides) {
  if (s.regions) s.regions = s.regions.map(OL);
  if (s.line) s.line = OL(s.line);
}

// ▲の大きさは部隊の規模（大隊・旅団・師団の3段。プレイヤーの大隊は一番小さい水色の▲）
const UNIT_R = { '大隊': 1.25, '旅団': 1.75, '師団': 2.35 };
const UNIT_SIZE = {
  '中央アジア新兵大隊': '大隊',
  '粤北守備師団': '師団',
  '犁市前哨': '大隊',
  '砲兵群': '旅団',
  '北江工兵大隊': '大隊',
  '広州第1機甲旅団': '旅団',
  '敵主力（京広幹線）': '師団',
  '敵先遣隊': '旅団',
  '敵東翼部隊（湞江上流）': '旅団',
  '敵第2梯団（推定）': '師団',
  '敵渡河部隊（H橋頭堡）': '旅団'
};
const unitR = n => UNIT_R[UNIT_SIZE[n] || '旅団'];

const mapOpItem = it => {
  if (it.type === 'arrow') return { ...it, kind: it.team === 'e' ? 'enemy' : it.kind, back: it.kind === 'back', pts: LL(it.pts), r: unitR(it.name) };
  if (it.at) return { ...it, at: L(...it.at), ...(it.type === 'unit' ? { r: unitR(it.name) } : {}) };
  return it;
};

if (process.argv[5]) {
  const OJ = JSON.parse(fs.readFileSync(path.resolve(process.argv[5]), 'utf8'));
  OP_GROUPS = OJ.groups || null;
  for (const s of OJ.slides) {
    opSlides.push({ ...s, items: (s.items || []).map(mapOpItem), ...(s.lines ? { lines: s.lines.map(l => LL(l)) } : {}) });
  }
  if (process.argv[6]) {
    const MJ = JSON.parse(fs.readFileSync(path.resolve(process.argv[6]), 'utf8')), n = OJ.slides.length;
    OP_GROUPS = [...(OP_GROUPS || []), { ...MJ.group, mid: true, subs: MJ.slides.map((_, i) => n + i) }];
    for (const s of MJ.slides) {
      opSlides.push({ ...s, mid: true, items: (s.items || []).map(mapOpItem), ...(s.lines ? { lines: s.lines.map(l => LL(l)) } : {}) });
    }
  }
}

// 前線を km 座標へ変換し、Chaikin 3回でなめらかにする（両端は固定）
{
  const ch = (P, closed) => {
    let Q = P;
    for (let n = 0; n < 3; n++) {
      const R = closed ? [] : [Q[0]], m = closed ? Q.length : Q.length - 1;
      for (let i = 0; i < m; i++) {
        const a = Q[i], b = Q[(i + 1) % Q.length];
        R.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]);
      }
      if (!closed) R.push(Q[Q.length - 1]);
      Q = R;
    }
    return Q;
  };
  for (const s of opSlides) {
    if (s.front) s.frontLine = ch(LL(s.front), false);
    if (s.lines) s.lines = s.lines.map(l => ch(l, false));
  }
}

// ▲の下とそのまわりは、必ずその部隊の陣営の色にする（前線から ▲の大きさ＋1.2 km 自分の側へ離す）
{
  const near = (P, q) => {
    let best = null;
    for (let i = 0; i < P.length - 1; i++) {
      const A = P[i], B = P[i + 1], dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy;
      if (!L2) continue;
      let t = ((q[0] - A[0]) * dx + (q[1] - A[1]) * dy) / L2;
      t = Math.max(0, Math.min(1, t));
      const c = [A[0] + dx * t, A[1] + dy * t], d = Math.hypot(q[0] - c[0], q[1] - c[1]);
      if (!best || d < best.d) {
        const len = Math.sqrt(L2);
        best = { d, c, n: [-dy / len, dx / len] };
      }
    }
    return best;
  };
  // 前線は東→西に引いてあり、進行方向の左側（南）が地球側、右側（北）が敵側
  const keep = (q, P, wantLeft, R) => {
    const b = near(P, q);
    if (!b) return q;
    const sd = (q[0] - b.c[0]) * b.n[0] + (q[1] - b.c[1]) * b.n[1];
    if (wantLeft && sd < R) return [+(b.c[0] + b.n[0] * R).toFixed(2), +(b.c[1] + b.n[1] * R).toFixed(2)];
    if (!wantLeft && sd > -R) return [+(b.c[0] - b.n[0] * R).toFixed(2), +(b.c[1] - b.n[1] * R).toFixed(2)];
    return q;
  };
  const fix = (s, q, team, r) => {
    if (!s.frontLine) return q;
    const R = r * 1.155 + 1.2;
    for (let k = 0; k < 4; k++) q = keep(q, s.frontLine, team !== 'e', R);
    return q;
  };
  for (const s of opSlides) {
    for (const it of s.items || []) {
      if (it.type === 'unit') it.at = fix(s, it.at, it.team, it.r || unitR(it.name));
      else if (it.type === 'arrow' && it.kind !== 'enemy' && it.kind !== 'back') {
        const n = it.pts.length;
        it.pts[n - 1] = fix(s, it.pts[n - 1], it.team, it.r || unitR(it.name));
      }
    }
  }
}

// 名前のある地球側の部隊の矢印は、前の枚でその部隊がいた所から始める（ただし midop の差し込み枚は予定の最終枚から引き継がない）
{
  const last = {};
  for (const s of opSlides) {
    if (s.mid) continue;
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

// 移動の線: 先の▲の向きに最後の区間をそろえて（線が▲の底辺の真ん中から入る）、細く・なめらかにする
{
  const snap = f => { const a = Math.round(Math.atan2(f[1], f[0]) / (Math.PI / 4)) * (Math.PI / 4); return [Math.cos(a), Math.sin(a)]; };
  const ch = P => {
    let Q = P;
    for (let n = 0; n < 3; n++) {
      const R = [Q[0]];
      for (let i = 0; i < Q.length - 1; i++) {
        const a = Q[i], b = Q[i + 1];
        R.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]);
      }
      R.push(Q[Q.length - 1]);
      Q = R;
    }
    return Q;
  };
  for (const s of opSlides) {
    for (const it of s.items || []) {
      if (it.type !== 'arrow') continue;
      let P = it.pts.map(p => [...p]);
      if (it.kind !== 'enemy' && it.kind !== 'back' && it.face) {
        const f = snap(it.face), E = P[P.length - 1], S0 = P[0], L = Math.min(5.5, Math.hypot(E[0] - S0[0], E[1] - S0[1]) * .6);
        // 終点から L km 以内の途中の点は外し、向きに沿った手前の点を足す
        P = P.filter((q, i) => i === 0 || i === P.length - 1 || Math.hypot(q[0] - E[0], q[1] - E[1]) > L * 1.6);
        P.splice(P.length - 1, 0, [E[0] - f[0] * L, E[1] - f[1] * L]);
        it.face = f;
      }
      it.pts = P.length > 2 ? ch(P) : P;
      it.w = it.w === 'main' ? 'sub' : undefined;
    }
  }
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error));
  await page.goto('file://' + path.join(OUT, 'index-x.html'));
  await page.waitForTimeout(1500);

  await page.evaluate(({ geo, ovSlides, opSlides, opGroups, cities, mountains, seas, roads, sites, O, lcSize }) => {
    const NS = 'http://www.w3.org/2000/svg';
    const el = (t, a, p) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); p && p.appendChild(e); return e; };
    const d = pts => 'M' + pts.map(([x, y]) => x + ',' + (-y)).join('L');
    window.__geo = { geo, cities, mountains, seas, roads, el, d };
    const board = (w, h) => ({ meta: { widthKm: w, heightKm: h }, display: { board: [[0, 0], [w, 0], [w, h], [0, h]] } });
    window.WOS_TERRAIN.__ov = board(O.w, O.h);
    window.WOS_TERRAIN.__op = { ...board(lcSize.w, lcSize.h), sites: sites.map(([id, name, x, y]) => ({ id, name, x, y })) };
    __p.OPS.push({
      id: '__ov', name: '華南戦線の推移（仮）', ground: '__ov', date: 'A.E. 45.10.03', start: '14:00',
      briefing: {
        en: 'SOUTH CHINA FRONT', command: 'EARTH FEDERATION / SOUTH CHINA COMMAND', file: 'OV-2-03', theater: 'WUHAN — GUANGZHOU', duration: 1440,
        map: { viewBox: [0, -O.h, O.w, O.h], labels: [] },
        slides: ovSlides.map(s => ({ ...s, from: 0, to: 0 }))
      }
    });
    __p.OPS.push({
      id: '__op', name: '北江防衛戦（仮）', ground: '__op', date: 'A.E. 45.10.03', start: '14:00',
      briefing: {
        en: 'BEIJIANG DEFENSE', command: 'EARTH FEDERATION / SOUTH CHINA COMMAND', file: 'OP-2-03', theater: 'SHAOGUAN', mapStyle: 'front',
        scaleLabel: '大きさ＝規模（大隊・旅団・師団）',
        duration: 1440, groups: opGroups,
        map: {
          viewBox: [-2, -lcSize.h, lcSize.w + 2, lcSize.h], roads: [],
          labels: [
            { text: '武江', at: [16.5, 69], color: '#5f8fae' },
            { text: '湞江', at: [66, 61.5], color: '#5f8fae' },
            { text: '北江', at: [25, 24], color: '#5f8fae' },
            { text: '衡陽・長沙へ', at: [0.5, 76], color: '#8a96a3', size: 1.2 },
            { text: '贛州へ', at: [71, 77], color: '#8a96a3', size: 1.2 },
            { text: '広州へ（約200km）', at: [42, 2.5], color: '#8a96a3', size: 1.2 }
          ]
        },
        slides: opSlides
      }
    });
  }, {
    geo, ovSlides, opSlides, opGroups: OP_GROUPS,
    cities: cities.map(([n, a, b]) => [n, ...O(a, b)]),
    mountains: mountains.map(([n, pts, at]) => [n, OL(pts), O(...at)]),
    seas,
    roads,
    sites,
    O: { w: ov.w, h: ov.h },
    lcSize: { w: lc.w, h: lc.h }
  });

  await page.evaluate(() => {
    const { geo, cities, mountains, seas, roads, el, d } = window.__geo;
    const st = document.createElement('style');
    st.id = 'x-noanim';
    st.textContent = '#briefingView .br-new{animation:none!important}';
    document.head.appendChild(st);

    // 作戦の地図の下地（市街地・増水した川・道路）をゲームの陣営色と前線の前後に置く
    window.__addOpBase = () => {
      const svg = document.querySelector('#briefingView .br-svg');
      const fill = svg.querySelector('.br-front-fill'), lines = svg.querySelector('.br-front-lines');
      const urban = el('path', { d: geo.lc.urban.map(r => d(r) + 'Z').join(''), 'fill-rule': 'evenodd', fill: 'rgba(200,200,200,.24)', 'clip-path': 'url(#br-front-board)' });
      svg.insertBefore(urban, fill);
      const waterAndRoads = el('g', { class: 'x-water-roads' });
      svg.insertBefore(waterAndRoads, lines);
      for (const r of geo.lc.lakes) el('path', { d: d(r) + 'Z', fill: '#0b2a44', stroke: '#5fa4c4', 'stroke-width': .15 }, waterAndRoads);
      for (const r of geo.lc.rivers) el('path', { d: d(r.pts), fill: 'none', stroke: '#5fa4c4', 'stroke-width': r.w, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, waterAndRoads);
      for (const [n, pts, at] of roads) {
        el('path', { d: d(pts), fill: 'none', stroke: n ? '#a99d82' : '#6f6858', 'stroke-width': n ? .32 : .22, 'stroke-linejoin': 'round' }, waterAndRoads);
        if (at) {
          const t = el('text', { x: at[0], y: -at[1], fill: '#c9bc9a', class: 'br-lbl' }, waterAndRoads);
          t.style.fontSize = '1.15px';
          t.textContent = n;
        }
      }
      el('g', { class: 'x-op-extra' }, svg);
    };

    // 東西横断の前線の塗りつぶし（北＝敵赤、南＝地球水色）を補正し、爆破・仮橋マークを描く
    window.__decorateOp = s => {
      const svg = document.querySelector('#briefingView .br-svg');
      const fill = svg.querySelector('.br-front-fill');
      if (fill && s.frontLine && s.frontLine.length > 1) {
        // frontLine は東(x=80)→西(x=0)。北(y=80)が敵、南(y=0)が地球
        const fl = s.frontLine;
        const friendPoly = [...fl, [0, fl[fl.length - 1][1]], [0, 0], [80, 0]];
        const enemyPoly = [...fl, [0, 80], [80, 80]];
        fill.replaceChildren();
        el('path', { d: d(enemyPoly) + 'Z', fill: 'rgba(255,112,96,.16)', 'clip-path': 'url(#br-front-board)' }, fill);
        el('path', { d: d(friendPoly) + 'Z', fill: 'rgba(110,190,255,.14)', 'clip-path': 'url(#br-front-board)' }, fill);
      }
      const extra = svg.querySelector('.x-op-extra');
      if (extra) {
        extra.replaceChildren();
        for (const it of s.items || []) {
          if (it.type === 'blast') {
            const [x, y] = [it.at[0], -it.at[1]];
            el('circle', { cx: x, cy: y, r: 1.9, fill: 'rgba(255,180,70,.22)', stroke: '#ffb84d', 'stroke-width': .35, 'stroke-dasharray': '.8 .5' }, extra);
            el('path', { d: `M${x - 1.1},${y - 1.1}L${x + 1.1},${y + 1.1}M${x + 1.1},${y - 1.1}L${x - 1.1},${y + 1.1}`, stroke: '#ffd066', 'stroke-width': .45, 'stroke-linecap': 'round' }, extra);
          } else if (it.type === 'pontoon') {
            const [x, y] = [it.at[0], -it.at[1]];
            el('circle', { cx: x, cy: y, r: 2.0, fill: 'rgba(255,100,85,.18)', stroke: '#ff7060', 'stroke-width': .35, 'stroke-dasharray': '.7 .5' }, extra);
            el('path', { d: `M${x - 1.5},${y - .7}L${x + 1.5},${y + .5}M${x - 1.3},${y + .4}L${x + 1.7},${y + 1.6}`, stroke: '#ff9688', 'stroke-width': .42, 'stroke-linecap': 'round' }, extra);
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
        el('rect', { x: vb[0] - 5, y: vb[1] - 5, width: vb[2] + 10, height: vb[3] + 10, fill: '#0b2a44' }, base);
        const cp = el('clipPath', { id: 'x-land' }, svg.querySelector('defs'));
        for (const r of geo.ov.land) {
          el('path', { d: d(r) + 'Z' }, cp);
          el('path', { d: d(r) + 'Z', fill: '#2a2f33', stroke: '#46525e', 'stroke-width': .12 }, base);
        }
        for (const r of geo.ov.lakes) el('path', { d: d(r) + 'Z', fill: '#0b2a44' }, base);
        el('g', { class: 'x-occ', 'clip-path': 'url(#x-land)' }, base);
        for (const r of geo.ov.rivers) el('path', { d: d(r), fill: 'none', stroke: '#5fa4c4', 'stroke-width': .24 }, base);
        for (const [n, pts, at] of mountains) {
          el('path', { d: d(pts), fill: 'none', stroke: 'rgba(160,128,86,.42)', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, base);
          const t = el('text', { x: at[0], y: -at[1], fill: '#bda57e', class: 'br-lbl' }, base);
          t.textContent = n;
        }
        el('g', { class: 'x-line' }, base);
        for (const [n, x, y] of cities) {
          el('circle', { cx: x, cy: -y, r: .48, fill: n === '韶関' ? '#8bdfff' : '#e9eef3' }, base);
          const t = el('text', { x: x + .85, y: -y + .45, fill: n === '韶関' ? '#8bdfff' : '#e9eef3', class: 'br-lbl' }, base);
          t.style.fontSize = n === '韶関' ? '1.45px' : '1.3px';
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
      for (const r of s.regions || []) el('path', { d: d(r) + 'Z', fill: 'rgba(255,120,100,.2)', stroke: '#ff8f7e', 'stroke-width': .15, 'stroke-dasharray': '.6 .4' }, occ);
      // 俯瞰の前線は歯のない太線
      if (s.line) el('path', { d: d(s.line), fill: 'none', stroke: '#8bdfff', 'stroke-width': .55, 'stroke-linejoin': 'round', 'stroke-dasharray': s.code === 'S-02b' ? '1.2 .7' : '' }, line);
      for (const l of s.elines || []) el('path', { d: d(l), fill: 'none', stroke: '#ff6a55', 'stroke-width': .6, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, line);
    };
  });

  const OV_GROUPS = OV_JSON ? OV_JSON.groups : [{ subs: [0] }];
  await page.evaluate(([n, m]) => { window.__ovCount = n; window.__opN = m; }, [OV_GROUPS.length, OP_GROUPS ? OP_GROUPS.length : opSlides.length]);

  const shoot = async (which, opId, slides, prefix) => {
    await page.evaluate(({ id, which }) => {
      __p.open(id);
      if (which === 'op') window.__addOpBase();
    }, { id: opId, which });
    const GR = which === 'ov' ? OV_GROUPS : OP_GROUPS;
    const frames = GR ? GR.flatMap((g, gi) => g.subs.map((i, k) => ({ i, gi, k }))) : slides.map((s, i) => ({ i }));
    for (const fr of frames) {
      const i = fr.i, grp = GR ? GR[fr.gi] : null;
      if (which === 'op') {
        await page.evaluate(({ fr, i, n, s }) => {
          if (!WOS_MENU.showBriefingStage(fr.gi ?? i, fr.k ?? 0)) throw new Error('作戦の撮影段階が見つからない');
          window.__decorateOp(s);
          const root = document.getElementById('briefingView');
          root.querySelector('.br-count').textContent = (window.__ovCount + (fr.gi ?? i) + 1) + ' / ' + (window.__ovCount + window.__opN);
          root.querySelector('#briefPrev').disabled = i === 0;
          root.querySelector('#briefNext').disabled = i === n - 1;
        }, { fr, i, n: slides.length, s: slides[i] });
      } else {
        await page.evaluate(({ i, s, slides, grp, fr, groups }) => {
          __p.slide(i);
          window.__decorateOverview(s);
          const NS = 'http://www.w3.org/2000/svg', svg = document.querySelector('#briefingView .br-svg'), layer = svg.querySelector('.br-layer');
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
            const arrows = [...g.querySelectorAll('path[marker-end]')], planItems = items.filter(it => it.type === 'arrow');
            arrows.forEach((a, j) => {
              const it = planItems[j];
              if (it?.team === 'g') a.setAttribute('stroke', '#8fe8c0');
              if (it?.dash) { a.setAttribute('stroke-dasharray', '1 .6'); a.dataset.prior = '1'; }
            });
          });
          // 矢印を濃く・太く
          const k = 1.9;
          layer.querySelectorAll('path[marker-end]').forEach(p => {
            const w = parseFloat(p.getAttribute('stroke-width')) * k;
            p.setAttribute('stroke-width', w);
            const da = p.getAttribute('stroke-dasharray');
            if (da) p.setAttribute('stroke-dasharray', da.split(/[ ,]+/).map(v => parseFloat(v) * k).join(' '));
          });
          // 俯瞰は実際に起きたこと: その枚の侵攻は実線、前の枚は濃さ5割の点線
          const gs = [...layer.querySelectorAll(':scope > g')];
          gs.forEach((g, j) => {
            const cur = j === gs.length - 1;
            if (!cur) g.setAttribute('opacity', .5);
            g.querySelectorAll('path[marker-end]').forEach(p => {
              if (cur && p.dataset.prior) { p.setAttribute('stroke-dasharray', '1.4 1'); p.setAttribute('opacity', .5); } // それ以前の侵攻（前の枚と同じ見た目）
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
          root.querySelector('.br-mapbox .br-cap .end').textContent = 'WUHAN — GUANGZHOU　約1,800 × 1,400 km';
          const tl = root.querySelector('.br-timeline');
          tl.querySelectorAll('.br-tick').forEach(t => t.remove());
          const days = [['09.25', 0], ['09.28', 3], ['10.02', 7], ['10.03', 8]];
          for (const [txt, dd] of days) {
            const t = document.createElement('span');
            t.className = 'br-tick';
            t.style.left = (dd / 8 * 100) + '%';
            t.textContent = txt;
            tl.appendChild(t);
          }
          const seg = root.querySelector('.br-seg'), pos = s.span || [0, 1];
          seg.style.left = (pos[0] / 8 * 100) + '%';
          seg.style.width = (pos[1] / 8 * 100) + '%';
          root.querySelector('.br-status span').textContent = 'A.E.45.09.25–10.03';
          const esc = x => String(x).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
          const ph = root.querySelector('.br-phases');
          ph.style.setProperty('--n', groups.length);
          ph.innerHTML = groups.map((g, gi) => {
            const s0 = slides[g.subs[0]];
            return `<button type="button" class="br-plate br-ph" aria-pressed="${gi === fr.gi}"><code>${esc(g.code || s0.code)}　${esc(g.num || s0.num)}</code>${esc(g.title || s0.title)}</button>`;
          }).join('');
          if (grp.subs.length > 1) {
            const gs2 = grp.span || grp.seg;
            seg.style.left = (gs2[0] / 8 * 100) + '%';
            seg.style.width = (gs2[1] / 8 * 100) + '%';
            root.querySelector('.br-side').innerHTML =
              `<div class="br-sec"><div class="br-cap"><b>OVERVIEW　俯瞰</b><span class="end">${esc(grp.code)}</span></div><div class="br-title"><b>${esc(grp.title)}</b><span>${esc(grp.date)}</span></div></div>` +
              `<div class="br-sec"><div class="br-cap"><b>SITUATION　状況</b></div><p>${esc(grp.aim)}</p></div>` +
              `<div class="br-sec"><div class="br-cap"><b>SEQUENCE　経過</b><span class="end">${fr.k + 1} / ${grp.subs.length}</span></div><ul class="x-steps">${grp.steps.map((x, j) => `<li class="${j === fr.k ? 'on' : j < fr.k ? 'done' : ''}">${esc(x)}</li>`).join('')}</ul></div>` +
              `<div class="br-sec br-trg"><div class="br-cap"><b>RESULT　結果</b></div><ul>${grp.trg.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
          }
          root.querySelector('.br-count').textContent = (fr.gi + 1) + ' / ' + (groups.length + window.__opN);
          root.querySelector('.br-side .br-cap .end').textContent = grp.code || s.code;
          const n = root.querySelector('.br-side .br-cap b');
          if (n && grp.subs.length === 1) root.querySelector('.br-title b').textContent = s.title;
          if (grp.subs.length === 1) root.querySelector('.br-side .br-cap .end').textContent = grp.code;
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

  // 動く枚（俯瞰2、作戦段階1）を GIF に。1段階2.2秒、最後は4秒止める。Python の Pillow で組む
  const PY = "import glob,sys\nfrom collections import Counter\nfrom PIL import Image\nout,fr=sys.argv[1],sys.argv[2]\ngroups={}\nfor f in sorted(glob.glob(fr+'/[ab]-*-*.png')):\n    groups.setdefault(f.split('/')[-1].rsplit('-',1)[0],[]).append(f)\nif not groups: sys.exit(0)\nrgb={f:Image.open(f).convert('RGB').resize((1280,720),Image.LANCZOS) for fs in groups.values() for f in fs}\ncnt=Counter()\nfor im in rgb.values(): cnt.update({c:n for n,c in im.getcolors(1<<24)})\ntop=[c for c,n in cnt.most_common(230)]\nsheet=Image.new('RGB',(1280,720*len(rgb)))\nfor i,im in enumerate(rgb.values()): sheet.paste(im,(0,720*i))\nrest=sheet.quantize(colors=25,method=1).getpalette()[:25*3]\npal=[v for c in top for v in c]+rest\npal+=[0]*(768-len(pal))\npi=Image.new('P',(1,1));pi.putpalette(pal)\nimport numpy as np\nkey=lambda a:(a[...,0].astype(np.int64)<<16)|(a[...,1].astype(np.int64)<<8)|a[...,2]\npk=key(np.array(pal[:768],dtype=np.int64).reshape(-1,3)[:255])\ndef exact(im):\n    q=np.array(im.quantize(palette=pi,dither=0),dtype=np.uint8)\n    k=key(np.array(im))\n    order=np.argsort(pk);pos=np.searchsorted(pk[order],k);pos=np.clip(pos,0,len(pk)-1);hit=pk[order][pos]==k\n    q[hit]=order[pos][hit]\n    o=Image.fromarray(q,'P');o.putpalette(pal);return o\nfor name,fs in groups.items():\n    ims=[exact(rgb[f]) for f in fs]\n    d=[2200]*len(ims);d[-1]=4000\n    ims[0].save(out+'/'+name+'.gif',save_all=True,append_images=ims[1:],duration=d,loop=0,optimize=False)";
  require('child_process').execFileSync('python3', ['-c', PY, OUT, path.join(OUT, 'frames')]);
  console.log('ok');
})().catch(e => { console.error(e); process.exit(1); });
