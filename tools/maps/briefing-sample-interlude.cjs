// 第一章と第二章の間の戦域俯瞰（O-01: 3D地球儀＋軌道、O-02〜O-04: 世界地図）＋チュートリアル2（カスピ海沿岸演習場・exercise2 盤）の作戦説明の見本（紙芝居）。
// 使い方: node tools/maps/briefing-sample-interlude.cjs <Natural Earth の geojson のフォルダ> <写真を書き出すフォルダ> <俯瞰の JSON> <作戦の JSON>
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', '..'), NE = path.resolve(process.argv[2]), OUT = path.resolve(process.argv[3]);
const { chromium } = require(path.join(ROOT, 'node_modules/playwright'));
fs.mkdirSync(path.join(OUT, 'frames'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'zoom'), { recursive: true });

// prep.js の中の関数を外から呼べる写しと、それを読む index.html の写しを書き出しフォルダに作る
{
  let p = fs.readFileSync(path.join(ROOT, 'prep.js'), 'utf8');
  const triStroke = "const style={stroke,'stroke-width':.55*brK,'stroke-linejoin':'round'};";
  if (!p.includes(triStroke)) throw new Error('brDrawTriangle の stroke-width が見つからない');
  p = p.replace(triStroke, "const style={stroke,'stroke-width':+(r*.25).toFixed(3),'stroke-linejoin':'round'};");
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

// 俯瞰（世界地図: 経度 -165〜+166、緯度 0〜+75。北緯35度の cos ≈ 0.82 に合わせた正距円筒投影）
const ov = { lon0: -165, lat0: 0, kx: 0.82, ky: 1.0, w: +(331 * 0.82).toFixed(2), h: 75 };
const P = (m, lon, lat) => [+((lon - m.lon0) * m.kx).toFixed(2), +((lat - m.lat0) * m.ky).toFixed(2)];
const PP = (m, pts) => pts.map(([a, b]) => P(m, a, b));

const read = f => JSON.parse(fs.readFileSync(path.join(NE, f + '.geojson')));
const rings = g => g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];

function hasDatelineJump(r) {
  for (let i = 1; i < r.length; i++) {
    if (Math.abs(r[i][0] - r[i - 1][0]) > 120) return true;
  }
  return false;
}

function grabWorld(f, m, box, names) {
  const out = [];
  for (const ft of read(f).features) {
    const n = ft.properties.name || ft.properties.NAME;
    if (names && !names.includes(n)) continue;
    for (const r of rings(ft.geometry)) {
      if (hasDatelineJump(r)) continue;
      if (!r.some(c => c[0] >= box[0] && c[0] <= box[2] && c[1] >= box[1] && c[1] <= box[3])) continue;
      const step = r.length > 40 ? 3 : r.length > 16 ? 2 : 1;
      out.push(r.filter((_, i) => i % step === 0 || i === r.length - 1).map(c => P(m, c[0], c[1])));
    }
  }
  return out;
}

// 3D 地球儀・拡大図用の全地球の陸地リング（経緯度そのまま、軽量間引き）
function grabGlobeLonLat(f, box = null) {
  const out = [];
  for (const ft of read(f).features) {
    for (const r of rings(ft.geometry)) {
      if (hasDatelineJump(r)) continue;
      if (box && !r.some(c => c[0] >= box[0] && c[0] <= box[2] && c[1] >= box[1] && c[1] <= box[3])) continue;
      const step = box ? (r.length > 80 ? 2 : 1) : (r.length > 60 ? 3 : r.length > 20 ? 2 : 1);
      out.push(r.filter((_, i) => i % step === 0 || i === r.length - 1).map(c => [+c[0].toFixed(2), +c[1].toFixed(2)]));
    }
  }
  return out;
}

const OVBOX = [-165, 0, 166, 75];
const landFile = fs.existsSync(path.join(NE, 'ne_110m_admin_0_countries.geojson')) ? 'ne_110m_admin_0_countries' : 'ne_50m_admin_0_countries';
const geo = {
  ov: {
    land: grabWorld(landFile, ov, OVBOX),
    lakes: grabWorld('ne_50m_lakes', ov, OVBOX),
    rivers: grabWorld('ne_50m_rivers_lake_centerlines', ov, OVBOX, [
      'Huang He', 'Yellow', 'Chang Jiang', 'Yangtze', 'Amur', 'Ob', 'Yenisey', 'Lena', 'Volga', 'Ural', 'Danube', 'Mississippi', 'Mackenzie', 'Yukon'
    ])
  },
  globeLand: grabGlobeLonLat(landFile)
};

const DENALI_RAW = JSON.parse(fs.readFileSync(path.join(ROOT, '.shots', 'denali-final2.json'), 'utf8'));
const DENALI = { ...DENALI_RAW.planB, miss_path: DENALI_RAW.miss_path, miss_info: DENALI_RAW.miss_info };

// ---- 俯瞰（世界地図）の基準地名 ----
const O = (a, b) => P(ov, a, b), OL = pts => PP(ov, pts);
const cities = [
  ['北京', 116.4, 39.9],
  ['蘭州', 103.8, 36.0]
];
const seas = [
  ['太平洋', ...O(-152, 22)],
  ['大西洋', ...O(-42, 30)],
  ['インド洋', ...O(76, 8)],
  ['地中海', ...O(2.0, 35.5)]
];

// 経緯度上の円（半径 km）を多角形点列に展開（O-02 ゴビ焼失域など）
function geoCirclePoly(lon, lat, rKm, n = 36) {
  const dLat = rKm / 111.32;
  const dLon = rKm / (111.32 * Math.cos(lat * Math.PI / 180));
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([+(lon + Math.cos(a) * dLon).toFixed(2), +(lat + Math.sin(a) * dLat).toFixed(2)]);
  }
  return pts;
}

const ovSlides = [], opSlides = [];
let OV_JSON = null, OP_GROUPS = null;

if (process.argv[4]) {
  OV_JSON = JSON.parse(fs.readFileSync(path.resolve(process.argv[4]), 'utf8'));
  for (const s of OV_JSON.slides) {
    const items = [];
    for (const d of s.drops || []) items.push({ type: 'drop', at: O(...d) });
    for (const r of s.mapUnits || []) items.push({ type: 'unit', at: O(...r.at), kind: r.kind, team: r.team });
    for (const a of s.arrows || []) items.push({ type: 'arrow', pts: OL(a.pts), kind: a.kind, dash: a.dash, team: a.team, thin: a.thin });
    for (const l of s.labels || []) items.push({ type: 'label', at: O(...l.at), text: l.text, team: l.team });
    ovSlides.push({
      ...s,
      items,
      regions: (s.regions || []).map(OL),
      line: s.line ? OL(s.line) : null,
      lines: (s.lines || []).map(OL),
      elines: (s.elines || []).map(OL),
      impacts: (s.impacts || []).map(im => ({ ...im, at: O(...im.at) })),
      fallTracks: (s.fallTracks || []).map(ft => ({ ...ft, pts: OL(ft.pts) })),
      tsunamiMajor: (s.tsunamiMajor || []).map(OL),
      tsunamiMid: (s.tsunamiMid || []).map(OL),
      tsunami: (s.tsunami || []).map(OL),
      burnZones: (s.burnZones || []).map(OL),
      burnCircles: (s.burnCircles || []).map(bc => ({
        outer: OL(geoCirclePoly(bc.at[0], bc.at[1], bc.rKm)),
        inner: bc.innerKm ? OL(geoCirclePoly(bc.at[0], bc.at[1], bc.innerKm)) : null
      })),
      airburstBelt: (s.airburstBelt || []).map(OL),
      airburstCircles: (s.airburstCircles || []).map(ac => ({
        at: O(ac.at[0], ac.at[1]),
        poly: OL(geoCirclePoly(ac.at[0], ac.at[1], ac.rKm, 32)),
        rKm: ac.rKm
      })),
      airbursts: (s.airbursts || []).map(c => O(...c)),
      dust: (s.dust || []).map(OL)
    });
  }
}

// ---- 作戦（チュートリアル2: exercise2 盤 48×36 km）----
const UNIT_R = 0.82;
const mapOpItem = it => {
  if (it.type === 'arrow') return { ...it, kind: it.team === 'e' ? 'enemy' : it.kind, back: it.kind === 'back', r: UNIT_R };
  if (it.type === 'unit') return { ...it, r: UNIT_R };
  return it;
};

if (process.argv[5]) {
  const OJ = JSON.parse(fs.readFileSync(path.resolve(process.argv[5]), 'utf8'));
  OP_GROUPS = OJ.groups || null;
  for (const s of OJ.slides) {
    opSlides.push({
      ...s,
      items: (s.items || []).filter(it => it.type !== 'ray').map(mapOpItem),
      rays: (s.items || []).filter(it => it.type === 'ray')
    });
  }
}

// 前線を Chaikin 3回でなめらかにする（両端は固定）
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
    if (s.front) s.frontLine = ch(s.front, false);
  }
}

// ▲の下とそのまわりは、必ずその部隊の陣営の色にする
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
  const fix = (s, q, team, r) => {
    if (!s.frontLine) return q;
    const R = r * 1.155 + 0.6;
    for (let k = 0; k < 4; k++) {
      const b = near(s.frontLine, q);
      if (!b) break;
      const sd = (q[0] - b.c[0]) * b.n[0] + (q[1] - b.c[1]) * b.n[1];
      if (team !== 'e' && sd < R) q = [+(b.c[0] + b.n[0] * R).toFixed(2), +(b.c[1] + b.n[1] * R).toFixed(2)];
      if (team === 'e' && sd > -R) q = [+(b.c[0] - b.n[0] * R).toFixed(2), +(b.c[1] - b.n[1] * R).toFixed(2)];
    }
    return q;
  };
  for (const s of opSlides) {
    for (const it of s.items || []) {
      if (it.type === 'unit') {
        const inPocket = it.team === 'e' && (s.pockets || []).some(pk => Math.hypot(it.at[0] - pk.at[0], it.at[1] - pk.at[1]) < pk.rx);
        if (!inPocket) it.at = fix(s, it.at, it.team, it.r || UNIT_R);
      } else if (it.type === 'arrow' && it.kind !== 'enemy' && it.kind !== 'back') {
        const n = it.pts.length;
        it.pts[n - 1] = fix(s, it.pts[n - 1], it.team, it.r || UNIT_R);
      }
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
        const f = snap(it.face), E = P[P.length - 1], L = 5.5;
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
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist']
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error));
  await page.goto('file://' + path.join(OUT, 'index-x.html'));
  await page.waitForTimeout(1500);

  await page.evaluate(({ geo, denali, ovSlides, opSlides, opGroups, cities, seas, O }) => {
    const NS = 'http://www.w3.org/2000/svg';
    const el = (t, a, p) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); p && p.appendChild(e); return e; };
    const d = pts => 'M' + pts.map(([x, y]) => x + ',' + (-y)).join('L');
    window.__geo = { geo, denali, cities, seas, el, d, ovMeta: O };
    const board = (w, h) => ({ meta: { widthKm: w, heightKm: h }, display: { board: [[0, 0], [w, 0], [w, h], [0, h]] } });
    window.WOS_TERRAIN.__ov = board(O.w, O.h);
    const ex = window.WOS_TERRAIN.exercise2;
    window.WOS_TERRAIN.__op = {
      ...ex,
      meta: { ...ex.meta, widthKm: 48, heightKm: 36 },
      display: { ...ex.display, board: [[0, 0], [48, 0], [48, 36], [0, 36]] },
      sites: (ex.sites || []).map(s =>
        s.id === 'B' ? { ...s, name: '北橋（本営）' } :
        s.id === 'F' ? { ...s, name: '北東観測地（敵本営）' } : s
      )
    };
    __p.OPS.push({
      id: '__ov', name: '地上戦の幕開け（仮）', ground: '__ov', date: 'A.E. 45.04.28–08.20', start: '08:00',
      briefing: {
        en: 'EARTH THEATER OVERVIEW', command: 'EARTH FEDERATION / CENTRAL COMMAND', file: 'OV-2-00', theater: 'EARTH-MOON / NORTHERN HEMISPHERE', duration: 1440,
        map: { viewBox: [0, -O.h, O.w, O.h], labels: [] },
        slides: ovSlides.map(s => ({ ...s, from: 0, to: 0 }))
      }
    });
    __p.OPS.push({
      id: '__op', name: 'カスピ海沿岸 統合地上戦演習（チュートリアル2・仮）', ground: '__op', date: 'A.E. 45.08.20', start: '08:00',
      briefing: {
        en: 'CASPIAN COASTAL EXERCISE', command: 'EARTH FEDERATION / CENTRAL ASIA COMMAND', file: 'OP-2-T2', theater: 'URAL RIVER DELTA', mapStyle: 'front',
        scaleLabel: '大きさ＝中隊（陸・空9中隊＋艦艇2隊）',
        duration: 180, groups: opGroups,
        map: {
          viewBox: [-1, -37, 50, 38], roads: [],
          labels: [
            { text: 'ウラル川本流', at: [19.5, 34.4], color: '#5f8fae', size: 1.05 },
            { text: 'カスピ海（演習海域）', at: [25.5, 3.0], color: '#5f8fae', size: 1.15 },
            { text: '西の葦原（沼地）', at: [3.5, 14.4], color: '#7ea888', size: 0.95 },
            { text: '東の葦原（沼地）', at: [27.0, 13.8], color: '#7ea888', size: 0.95 }
          ]
        },
        slides: opSlides
      }
    });
  }, {
    geo, denali: DENALI, ovSlides, opSlides, opGroups: OP_GROUPS,
    cities: cities.map(([n, a, b]) => [n, ...O(a, b)]),
    seas,
    O: { w: ov.w, h: ov.h, lon0: ov.lon0, lat0: ov.lat0, kx: ov.kx, ky: ov.ky }
  });

  await page.evaluate(() => {
    const { geo, denali, cities, seas, el, d, ovMeta } = window.__geo;
    const st = document.createElement('style');
    st.id = 'x-noanim';
    st.textContent = '#briefingView .br-new{animation:none!important}';
    document.head.appendChild(st);

    // =========================================================================
    // O-01: Three.js 3D 地球儀＋デナリ軌道ビューア
    // =========================================================================
    let globeApp = null;

    function initGlobeApp() {
      const wrap = document.querySelector('#briefingView .br-svgwrap');
      if (!wrap) return null;
      let host = wrap.querySelector('.x-globe-wrap');
      if (host && globeApp) return globeApp;

      host = document.createElement('div');
      host.className = 'x-globe-wrap';
      host.style.cssText = 'position:absolute;inset:0;overflow:hidden;background:#07101c;display:none;border:1px solid #35506a';
      wrap.appendChild(host);

      const rect = wrap.getBoundingClientRect();
      let W = Math.max(640, Math.round(rect.width || 920));
      let H = Math.max(360, Math.round(rect.height || 520));

      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
      renderer.setPixelRatio(2);
      renderer.setSize(W, H);
      renderer.setClearColor(0x07101c, 1);
      renderer.domElement.style.cssText = 'width:100%;height:100%;display:block';
      host.appendChild(renderer.domElement);

      // 2D SVG オーバーレイ（枠なし名札・引き出し線・注記）
      const hud = el('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none' }, host);
      hud.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(38, W / H, 0.04, 1500);

      // ECI J2000 (km) → Three.js (1 unit = 10,000 km, +Y = North)
      const S = 1 / 10000;
      const eci = p => new THREE.Vector3(p[0] * S, p[2] * S, -p[1] * S);
      const R_E = 6371 * S; // 0.6371

      const poleVec = new THREE.Vector3(denali.pole_J2000[0], denali.pole_J2000[2], -denali.pole_J2000[1]).normalize();
      const sunDir = new THREE.Vector3(denali.sun_dir_J2000[0], denali.sun_dir_J2000[2], -denali.sun_dir_J2000[1]).normalize();
      const febGraze = eci(denali.feb_graze);
      const moonGraze = eci(denali.moon_graze);
      const febImpact = eci(denali.feb_impact);
      const moonImpact = eci(denali.moon_impact);
      const orbNormal = new THREE.Vector3().crossVectors(febGraze, febImpact).normalize();

      // ---- 1. 背景の薄い格子＋星 ----
      const starGeo = new THREE.BufferGeometry();
      const starPos = [];
      let seed = 4219;
      const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
      for (let i = 0; i < 420; i++) {
        const u = rand() * 2 - 1, th = rand() * Math.PI * 2, rr = 320 + rand() * 180;
        const s = Math.sqrt(1 - u * u);
        starPos.push(rr * s * Math.cos(th), rr * u, rr * s * Math.sin(th));
      }
      starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
      const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0x8fb8e8, size: 0.9, transparent: true, opacity: 0.42, sizeAttenuation: false }));
      scene.add(stars);

      // ---- 2. デナリ用ルート（O-01）----
      const denaliRoot = new THREE.Group();
      scene.add(denaliRoot);

      // 軌道面の基準円（月・フェブルアーリア軌道円と迎撃圏。格子の床は描かない）
      const planeGroup = new THREE.Group();
      planeGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), orbNormal);
      denaliRoot.add(planeGroup);

      const makePlaneRing = (rad, color, opacity, dashed = false) => {
        const pts = [];
        for (let i = 0; i <= 128; i++) {
          const a = (i / 128) * Math.PI * 2;
          pts.push(new THREE.Vector3(Math.cos(a) * rad, 0.02, Math.sin(a) * rad));
        }
        const g = new THREE.BufferGeometry().setFromPoints(pts);
        const mat = dashed
          ? new THREE.LineDashedMaterial({ color, transparent: true, opacity, dashSize: 1.4, gapSize: 1.0 })
          : new THREE.LineBasicMaterial({ color, transparent: true, opacity });
        const ln = new THREE.Line(g, mat);
        if (dashed) ln.computeLineDistances();
        return ln;
      };
      const moonOrbitRing = makePlaneRing(denali.feb_r_km * S, 0x5fa4c4, 0.30, false);
      planeGroup.add(moonOrbitRing);
      const interceptRing = makePlaneRing(denali.c09.intercept.r_km * S, 0x7fc8ff, 0.36, true);
      planeGroup.add(interceptRing);

      // ---- 3. 地球儀（俯瞰の地図と同じ海 #0b2a44・陸 #2a2f33・国境 #46525e ＋ 昼夜の明暗） ----
      const texCanvas = document.createElement('canvas');
      texCanvas.width = 2048;
      texCanvas.height = 1024;
      const tctx = texCanvas.getContext('2d');
      tctx.fillStyle = '#0b2a44';
      tctx.fillRect(0, 0, 2048, 1024);
      tctx.fillStyle = '#2a2f33';
      tctx.strokeStyle = '#536270';
      tctx.lineWidth = 1.5;
      tctx.lineJoin = 'round';
      for (const ring of geo.globeLand) {
        if (ring.length < 3) continue;
        tctx.beginPath();
        for (let i = 0; i < ring.length; i++) {
          const x = (ring[i][0] + 180) / 360 * 2048;
          const y = (90 - ring[i][1]) / 180 * 1024;
          if (i === 0) tctx.moveTo(x, y); else tctx.lineTo(x, y);
        }
        tctx.closePath();
        tctx.fill();
        tctx.stroke();
      }
      const earthTex = new THREE.CanvasTexture(texCanvas);
      earthTex.anisotropy = 4;

      const earthAxisGroup = new THREE.Group();
      earthAxisGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), poleVec);
      scene.add(earthAxisGroup);

      const earthMat = new THREE.ShaderMaterial({
        uniforms: {
          uTex: { value: earthTex },
          uSun: { value: sunDir.clone() },
          uRimColor: { value: new THREE.Color(0x6bb8e8) }
        },
        vertexShader: `
          varying vec2 vUv;
          varying vec3 vNormalW;
          varying vec3 vPosW;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vPosW = wp.xyz;
            vNormalW = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform sampler2D uTex;
          uniform vec3 uSun;
          uniform vec3 uRimColor;
          varying vec2 vUv;
          varying vec3 vNormalW;
          varying vec3 vPosW;
          void main() {
            vec3 col = texture2D(uTex, vUv).rgb;
            vec3 N = normalize(vNormalW);
            vec3 V = normalize(cameraPosition - vPosW);
            float ndl = dot(N, normalize(uSun));
            float day = smoothstep(-0.22, 0.28, ndl);
            float shade = mix(0.42, 1.24, day);
            col *= shade;
            // 控えめな大気縁（水色）
            float rim = pow(1.0 - max(dot(N, V), 0.0), 3.6);
            col += uRimColor * rim * 0.42;
            gl_FragColor = vec4(col, 1.0);
          }
        `
      });

      const earthMesh = new THREE.Mesh(new THREE.SphereGeometry(R_E, 64, 48), earthMat);
      earthMesh.rotation.y = denali.greenwich_J2000_deg * Math.PI / 180;
      earthAxisGroup.add(earthMesh);

      // 地球の外縁の薄い大気リム
      const haloMat = new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color(0x6bb8e8) } },
        vertexShader: `
          varying vec3 vN;
          varying vec3 vV;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vN = normalize(mat3(modelMatrix) * normal);
            vV = normalize(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          varying vec3 vN;
          varying vec3 vV;
          void main() {
            float f = pow(max(0.0, 0.65 - abs(dot(vN, vV))), 2.8);
            gl_FragColor = vec4(uColor, f * 0.40);
          }
        `,
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide
      });
      const earthHalo = new THREE.Mesh(new THREE.SphereGeometry(R_E * 1.04, 48, 32), haloMat);
      earthAxisGroup.add(earthHalo);

      // ---- 4. 緯度経度→地球固定 3D 位置（05.06 06:00 自転角） ----
      const lonlatToEarthWorld = (lon, lat, altKm = 0) => {
        const ra = (lon + denali.greenwich_J2000_deg) * Math.PI / 180;
        const dec = lat * Math.PI / 180;
        const r = (6371 + altKm) * S;
        const local = new THREE.Vector3(r * Math.cos(dec) * Math.cos(ra), r * Math.sin(dec), -r * Math.cos(dec) * Math.sin(ra));
        return local.applyQuaternion(earthAxisGroup.quaternion);
      };

      // ---- 5. 月・フェブルアーリア（広域表示用） ----
      const bodiesGroup = new THREE.Group();
      denaliRoot.add(bodiesGroup);
      const moonMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.95, 24, 18),
        new THREE.MeshBasicMaterial({ color: 0xaec8e8 })
      );
      const moonRing = new THREE.Mesh(
        new THREE.RingGeometry(1.3, 1.55, 32),
        new THREE.MeshBasicMaterial({ color: 0x7fc8ff, side: THREE.DoubleSide, transparent: true, opacity: 0.7 })
      );
      moonRing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), orbNormal);
      const moonNode = new THREE.Group();
      moonNode.add(moonMesh, moonRing);
      bodiesGroup.add(moonNode);

      const febMesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.75, 1),
        new THREE.MeshBasicMaterial({ color: 0xffd27a })
      );
      const febRing = new THREE.Mesh(
        new THREE.RingGeometry(1.15, 1.4, 32),
        new THREE.MeshBasicMaterial({ color: 0xffd27a, side: THREE.DoubleSide, transparent: true, opacity: 0.8 })
      );
      febRing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), orbNormal);
      const febNode = new THREE.Group();
      febNode.add(febMesh, febRing);
      bodiesGroup.add(febNode);

      // ---- 6. 軌道チューブ生成（進むにつれ色が変わるグラデーション） ----
      function makeGradTube(pts3, radius, colorsHex, closed = false, segs = 96) {
        const curve = new THREE.CatmullRomCurve3(pts3, closed, 'catmullrom', 0.25);
        const geoT = new THREE.TubeGeometry(curve, segs, radius, 8, closed);
        const count = geoT.attributes.position.count;
        const cols = new Float32Array(count * 3);
        const stops = colorsHex.map(h => new THREE.Color(h));
        const uvs = geoT.attributes.uv;
        const tmp = new THREE.Color();
        for (let i = 0; i < count; i++) {
          const t = Math.max(0, Math.min(1, uvs.getX(i)));
          const f = t * (stops.length - 1);
          const idx = Math.min(stops.length - 2, Math.floor(f));
          tmp.copy(stops[idx]).lerp(stops[idx + 1], f - idx);
          cols[i * 3] = tmp.r; cols[i * 3 + 1] = tmp.g; cols[i * 3 + 2] = tmp.b;
        }
        geoT.setAttribute('color', new THREE.BufferAttribute(cols, 3));
        return new THREE.Mesh(geoT, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95 }));
      }

      // デナリの元の軌道円（半径 ~50.2）
      const denaliCirclePts = denali.circle.slice(0, -1).map(eci);
      const denaliCircleTube = makeGradTube(denaliCirclePts, 0.055, [0x7fc8ff, 0xa8dcff, 0x7fc8ff], true, 128);
      denaliCircleTube.material.opacity = 0.55;
      denaliRoot.add(denaliCircleTube);

      // デナリの落ち込み軌道（04.28 → 05.02 23:00）：白 → 黄 → 桃色
      const prePts = denali.pre.map(x => eci(x.p));
      const preTube = makeGradTube(prePts, 0.10, [0xf5f9ff, 0xffdc75, 0xff7e96], false, 80);
      denaliRoot.add(preTube);

      // 外れていた場合の線（miss_path: 05.02 23:00〜05.06 10:00、細い点線）
      // 引き図の誇張地球（R_E * 5 = 3.19）の裏（夜の側）を約170度回り込んで抜ける姿が見えるよう、
      // 近地点（index 16）前後に滑らかな回り込み点を入れて誇張地球の外側を通す
      const missRaw = denali.miss_path.map(x => eci(x.p));
      const missPeriRaw = missRaw[16]; // 05.05 17:24, r=7,054km（夜の側）
      const missInRaw = missRaw[15];   // 05.05 13:15
      const missOutRaw = missRaw[17];  // 05.05 21:33
      const uPeri = missPeriRaw.clone().normalize();
      const vIn = missInRaw.clone().addScaledVector(uPeri, -missInRaw.dot(uPeri)).normalize();
      const minMissR = R_E * 5.0 + 0.58;
      const missBuildPts = [];
      for (let idx = 0; idx <= 15; idx++) missBuildPts.push(missRaw[idx].clone());
      // 近地点を挟んで夜の側を半周回り込む補助点（接近側→近地点→離脱側）
      const wrapAngles = [65, 35, 0, -35, -65];
      for (const deg of wrapAngles) {
        const rad = deg * Math.PI / 180;
        const rWrap = minMissR + (1 - Math.cos(rad)) * 1.15;
        missBuildPts.push(
          uPeri.clone().multiplyScalar(Math.cos(rad) * rWrap)
            .addScaledVector(vIn, Math.sin(rad) * rWrap)
        );
      }
      for (let idx = 17; idx < missRaw.length; idx++) missBuildPts.push(missRaw[idx].clone());
      const missCurve = new THREE.CatmullRomCurve3(missBuildPts, false, 'catmullrom', 0.35);
      const missSamplePts = missCurve.getPoints(180);
      const missGeo = new THREE.BufferGeometry().setFromPoints(missSamplePts);
      const missMat = new THREE.LineDashedMaterial({
        color: 0xb6d4ee, transparent: true, opacity: 0.78, dashSize: 0.75, gapSize: 0.55
      });
      const missLine = new THREE.Line(missGeo, missMat);
      missLine.computeLineDistances();
      denaliRoot.add(missLine);
      const missPeriPos3 = uPeri.clone().multiplyScalar(minMissR);
      const missExitPos3 = missRaw[missRaw.length - 1].clone();

      // コマ2: かすめ＆3分裂マーカー（フェブルアーリア位置）
      const splitGroup = new THREE.Group();
      splitGroup.position.copy(febGraze);
      const splitCore = new THREE.Mesh(new THREE.SphereGeometry(1.15, 20, 16), new THREE.MeshBasicMaterial({ color: 0xfff0b8 }));
      const splitHalo = new THREE.Mesh(new THREE.SphereGeometry(2.3, 20, 16), new THREE.MeshBasicMaterial({ color: 0xff7e5a, transparent: true, opacity: 0.34 }));
      const splitRing = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.05, 36), new THREE.MeshBasicMaterial({ color: 0xff9e66, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }));
      splitRing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), orbNormal);
      splitGroup.add(splitCore, splitHalo, splitRing);
      // 3方向への短い分裂の筋（コマ2用）
      const splitDirPts = [
        [denali.c18.orbit[0].p, denali.c18.orbit[4].p],
        [denali.c12.orbit[0].p, denali.c12.orbit[4].p],
        [denali.c09.orbit[0].p, denali.c09.orbit[4].p]
      ];
      for (const pair of splitDirPts) {
        const a = eci(pair[0]).sub(febGraze), b = eci(pair[1]).sub(febGraze);
        const dir = b.clone().sub(a).normalize();
        const pts = [a, a.clone().addScaledVector(dir, 6.0)];
        splitGroup.add(makeGradTube(pts, 0.075, [0xfff2b2, 0xff7c5c], false, 16));
      }
      denaliRoot.add(splitGroup);

      // コマ3: 3つの塊の軌道（白→黄→桃/橙）＋ 0.9km 塊の 20.8万km 迎撃閃光
      const chunksGroup = new THREE.Group();
      const c18Tube = makeGradTube(denali.c18.orbit.map(x => eci(x.p)), 0.11, [0xffffff, 0xffd86b, 0xff6e54], false, 96);
      const c12Tube = makeGradTube(denali.c12.orbit.map(x => eci(x.p)), 0.085, [0xffffff, 0xffe485, 0xffa652], false, 96);
      // c09 は迎撃点（index ~9, r=207,626km）まで実線、それ以降は破片散弾
      const c09PreIntercept = denali.c09.orbit.filter(x => Math.hypot(x.p[0], x.p[1], x.p[2]) >= denali.c09.intercept.r_km).map(x => eci(x.p));
      c09PreIntercept.push(eci(denali.c09.intercept.p));
      const c09Tube = makeGradTube(c09PreIntercept, 0.075, [0xffffff, 0xffe896, 0xff829c], false, 64);
      chunksGroup.add(c18Tube, c12Tube, c09Tube);

      // 0.9km 破片の散弾ドット（迎撃点から地球側へ）
      const c09PostPts = [eci(denali.c09.intercept.p), ...denali.c09.orbit.filter(x => Math.hypot(x.p[0], x.p[1], x.p[2]) < denali.c09.intercept.r_km).map(x => eci(x.p))];
      const c09PostCurve = new THREE.CatmullRomCurve3(c09PostPts);
      const debrisDotPos = [];
      for (let i = 1; i <= 26; i++) {
        const pt = c09PostCurve.getPoint(i / 27);
        const spread = 0.25 + (i / 27) * 1.1;
        for (let j = 0; j < 2; j++) {
          debrisDotPos.push(
            pt.x + (rand() - 0.5) * spread,
            pt.y + (rand() - 0.5) * spread,
            pt.z + (rand() - 0.5) * spread
          );
        }
      }
      const debrisGeo = new THREE.BufferGeometry();
      debrisGeo.setAttribute('position', new THREE.Float32BufferAttribute(debrisDotPos, 3));
      chunksGroup.add(new THREE.Points(debrisGeo, new THREE.PointsMaterial({ color: 0xffd27a, size: 3.0, sizeAttenuation: false, transparent: true, opacity: 0.78 })));

      // 迎撃点の核閃光（20.8万km）
      const intPos = eci(denali.c09.intercept.p);
      const interceptNode = new THREE.Group();
      interceptNode.position.copy(intPos);
      interceptNode.add(new THREE.Mesh(new THREE.SphereGeometry(0.95, 20, 16), new THREE.MeshBasicMaterial({ color: 0xe8fbff })));
      interceptNode.add(new THREE.Mesh(new THREE.SphereGeometry(2.1, 20, 16), new THREE.MeshBasicMaterial({ color: 0x6ce8ff, transparent: true, opacity: 0.35 })));
      const intRing = new THREE.Mesh(new THREE.RingGeometry(2.3, 2.75, 32), new THREE.MeshBasicMaterial({ color: 0x8ef2ff, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }));
      intRing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), orbNormal);
      interceptNode.add(intRing);
      chunksGroup.add(interceptNode);
      denaliRoot.add(chunksGroup);

      // ---- 7. コマ4（地球儀クローズアップ）: 昼の空からの落下の筋＋落着の光 ----
      const closeupGroup = new THREE.Group();
      denaliRoot.add(closeupGroup);

      // 05.06 06:00 の地球に揃えた last60 曲線（最後の15分・高度 ~7,500km 〜 地表 0km）
      function buildDescentArrow(last60, radiusTube, headLen, headRad) {
        const sub = last60.slice(9);
        const pts = sub.map(pt => lonlatToEarthWorld(pt.lonlat[0], pt.lonlat[1], pt.alt_km));
        const grp = new THREE.Group();
        const curve = new THREE.CatmullRomCurve3(pts);
        const endPt = pts[pts.length - 1];
        const prevPt = curve.getPoint(0.92);
        const dir = endPt.clone().sub(prevPt).normalize();
        const shaftPts = [];
        for (let i = 0; i <= 32; i++) shaftPts.push(curve.getPoint((i / 32) * 0.94));
        const tube = makeGradTube(shaftPts, radiusTube, [0xfff4b8, 0xffd27a, 0xffae4b], false, 40);
        grp.add(tube);
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(headRad, headLen, 16),
          new THREE.MeshBasicMaterial({ color: 0xffd27a })
        );
        cone.position.copy(endPt).addScaledVector(dir, -headLen * 0.45);
        cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        grp.add(cone);
        return grp;
      }

      closeupGroup.add(buildDescentArrow(denali.c18.last60, 0.013, 0.065, 0.032));
      closeupGroup.add(buildDescentArrow(denali.c12.last60, 0.010, 0.056, 0.028));

      // 落着点の光（中心の光点＋光輪。他作品風の半透明ドーム膜は使わない）
      function buildImpactFlash(lon, lat, coreRad) {
        const pos = lonlatToEarthWorld(lon, lat, 12);
        const norm = pos.clone().normalize();
        const g = new THREE.Group();
        g.position.copy(pos);
        g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), norm);
        const core = new THREE.Mesh(
          new THREE.SphereGeometry(coreRad, 20, 16),
          new THREE.MeshBasicMaterial({ color: 0xffe9b0 })
        );
        g.add(core);
        const glow = new THREE.Mesh(
          new THREE.SphereGeometry(coreRad * 2.1, 20, 16),
          new THREE.MeshBasicMaterial({ color: 0xffae4b, transparent: true, opacity: 0.34, depthWrite: false })
        );
        g.add(glow);
        const ring1 = new THREE.Mesh(
          new THREE.RingGeometry(coreRad * 1.5, coreRad * 2.0, 32),
          new THREE.MeshBasicMaterial({ color: 0xffd27a, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
        );
        ring1.rotation.x = -Math.PI / 2;
        ring1.position.y = 0.008;
        g.add(ring1);
        const ring2 = new THREE.Mesh(
          new THREE.RingGeometry(coreRad * 2.8, coreRad * 3.1, 36),
          new THREE.MeshBasicMaterial({ color: 0xffae4b, side: THREE.DoubleSide, transparent: true, opacity: 0.5 })
        );
        ring2.rotation.x = -Math.PI / 2;
        ring2.position.y = 0.006;
        g.add(ring2);
        return g;
      }

      const ionianPos3 = lonlatToEarthWorld(18.5, 36.8, 0);
      const gobiPos3 = lonlatToEarthWorld(106.0, 43.0, 0);
      closeupGroup.add(buildImpactFlash(18.5, 36.8, 0.032));
      closeupGroup.add(buildImpactFlash(106.0, 43.0, 0.026));

      // ---- 7b. 衛星の掃討用ルート（O-03）----
      const satRoot = new THREE.Group();
      satRoot.visible = false;
      scene.add(satRoot);
      const satAxisGroup = new THREE.Group();
      satAxisGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), poleVec);
      satRoot.add(satAxisGroup);

      // 低軌道の殻（400〜1,300 km: 赤い点の雲・鉄の粒を撒いた破片の帯）
      // 地球スケール 1.25 (半径 0.796) のすぐ外 0.87〜1.06 に分布
      const leoPos = [];
      let sSeed = 7731;
      const sRand = () => { sSeed = (sSeed * 16807) % 2147483647; return (sSeed - 1) / 2147483646; };
      for (let i = 0; i < 1500; i++) {
        const lat = (sRand() * 2 - 1) * (84 * Math.PI / 180);
        const lon = sRand() * Math.PI * 2;
        const rr = 0.87 + sRand() * 0.19;
        leoPos.push(rr * Math.cos(lat) * Math.cos(lon), rr * Math.sin(lat), rr * Math.cos(lat) * Math.sin(lon));
      }
      const leoGeo = new THREE.BufferGeometry();
      leoGeo.setAttribute('position', new THREE.Float32BufferAttribute(leoPos, 3));
      satAxisGroup.add(new THREE.Points(leoGeo, new THREE.PointsMaterial({
        color: 0xff6252, size: 1.55, sizeAttenuation: false, transparent: true, opacity: 0.64
      })));
      satAxisGroup.add(new THREE.Mesh(
        new THREE.SphereGeometry(0.96, 40, 28),
        new THREE.MeshBasicMaterial({ color: 0xff5444, transparent: true, opacity: 0.06, depthWrite: false, side: THREE.DoubleSide })
      ));

      // 中軌道 約2万 km の測位の輪（傾き55度の面を6つ、細い線。消えた衛星は×）
      const MEO_R = 1.9; // 模式（実際は約4.2倍の地球半径）
      const meoInc = 55 * Math.PI / 180;
      const meoSats = []; // { posLocal, alive }
      for (let p = 0; p < 6; p++) {
        const raan = (p * 60) * Math.PI / 180;
        const pts = [];
        for (let k = 0; k <= 96; k++) {
          const u = (k / 96) * Math.PI * 2;
          const x0 = MEO_R * Math.cos(u), y0 = MEO_R * Math.sin(u);
          const x = x0 * Math.cos(raan) - y0 * Math.cos(meoInc) * Math.sin(raan);
          const z = x0 * Math.sin(raan) + y0 * Math.cos(meoInc) * Math.cos(raan);
          const y = y0 * Math.sin(meoInc);
          pts.push(new THREE.Vector3(x, y, z));
        }
        const g = new THREE.BufferGeometry().setFromPoints(pts);
        satAxisGroup.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0x7fc8ff, transparent: true, opacity: 0.34 })));
        // 各面に4機（計24機、うち3機だけ残存＝約1割）
        for (let m = 0; m < 4; m++) {
          const u = ((m * 90 + p * 23) % 360) * Math.PI / 180;
          const x0 = MEO_R * Math.cos(u), y0 = MEO_R * Math.sin(u);
          const x = x0 * Math.cos(raan) - y0 * Math.cos(meoInc) * Math.sin(raan);
          const z = x0 * Math.sin(raan) + y0 * Math.cos(meoInc) * Math.cos(raan);
          const y = y0 * Math.sin(meoInc);
          const alive = (p === 1 && m === 1) || (p === 3 && m === 2) || (p === 5 && m === 0);
          meoSats.push({ pos: new THREE.Vector3(x, y, z), alive });
        }
      }

      // 静止軌道 3万5,800 km の輪（7割を灰色、3割を青白）
      const GEO_R = 2.85; // 模式（実際は約6.6倍の地球半径）
      const makeGeoArc = (a0Deg, a1Deg, color, opacity) => {
        const pts = [];
        const steps = Math.max(16, Math.round(Math.abs(a1Deg - a0Deg) / 2.5));
        for (let i = 0; i <= steps; i++) {
          const a = (a0Deg + (a1Deg - a0Deg) * (i / steps)) * Math.PI / 180;
          pts.push(new THREE.Vector3(GEO_R * Math.cos(a), 0, GEO_R * Math.sin(a)));
        }
        const g = new THREE.BufferGeometry().setFromPoints(pts);
        return new THREE.Line(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity }));
      };
      // 70%（252度）を灰色、30%（108度）を青白で残存
      satAxisGroup.add(makeGeoArc(-30, 222, 0x808c99, 0.72));
      satAxisGroup.add(makeGeoArc(222, 330, 0x7fc8ff, 0.90));
      const geoSats = [];
      for (let i = 0; i < 20; i++) {
        const deg = -30 + i * 18;
        const a = deg * Math.PI / 180;
        const alive = deg >= 222 && deg < 330;
        geoSats.push({ pos: new THREE.Vector3(GEO_R * Math.cos(a), 0, GEO_R * Math.sin(a)), alive });
      }

      // 共和国の艦隊の道（中軌道を回る赤い矢印）
      function addFleetArc(raanDeg, u0Deg, u1Deg, rad = MEO_R + 0.08) {
        const raan = raanDeg * Math.PI / 180;
        const pts = [];
        const n = 36;
        for (let i = 0; i <= n; i++) {
          const u = (u0Deg + (u1Deg - u0Deg) * (i / n)) * Math.PI / 180;
          const x0 = rad * Math.cos(u), y0 = rad * Math.sin(u);
          const x = x0 * Math.cos(raan) - y0 * Math.cos(meoInc) * Math.sin(raan);
          const z = x0 * Math.sin(raan) + y0 * Math.cos(meoInc) * Math.cos(raan);
          const y = y0 * Math.sin(meoInc);
          pts.push(new THREE.Vector3(x, y, z));
        }
        const grp = new THREE.Group();
        grp.add(makeGradTube(pts, 0.036, [0xff9e8a, 0xff5a48, 0xff3b2d], false, 40));
        const end = pts[pts.length - 1], prev = pts[pts.length - 3];
        const dir = end.clone().sub(prev).normalize();
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(0.11, 0.28, 14),
          new THREE.MeshBasicMaterial({ color: 0xff5a48 })
        );
        cone.position.copy(end);
        cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        grp.add(cone);
        satAxisGroup.add(grp);
        return pts[Math.floor(pts.length * 0.65)].clone();
      }
      const fleetLblLocal = addFleetArc(60, 15, 135);
      addFleetArc(180, 195, 315);
      addFleetArc(300, 100, 215);

      const satLocalToWorld = v => v.clone().applyQuaternion(satAxisGroup.quaternion);

      // ---- 8. カメラ軌道パラメータ（引き ↔ 寄り / O-03 衛星掃討） ----
      const grazeDir = febGraze.clone().normalize();
      const inPlanePerp = new THREE.Vector3().crossVectors(orbNormal, grazeDir).normalize();
      // 案B: 横から接近（約125度）と外れていた場合の地球裏回り込みがはっきり見える俯瞰角
      const camWidePos = orbNormal.clone().multiplyScalar(82)
        .addScaledVector(inPlanePerp, -56)
        .addScaledVector(grazeDir, 12);
      const camWideTarget = new THREE.Vector3(4.5, 0.0, -1.5);

      // 寄り（コマ4）: 経度 52°E・緯度 32°N の上空から地球儀を見る（イオニア海とゴビ砂漠、昼の側からの2本の落下筋を収める）
      const closeDir = lonlatToEarthWorld(52, 32, 0).normalize();
      const camClosePos = closeDir.clone().multiplyScalar(2.85);
      const camCloseTarget = new THREE.Vector3(0, 0.02, 0);

      // O-03 衛星掃討カメラ: 静止軌道（半径 4.22）と地球・昼夜境界・中軌道6面が収まる斜め俯瞰
      const satCamDir = lonlatToEarthWorld(38, 26, 0).normalize();
      const satCamPos = satCamDir.clone().multiplyScalar(7.6);
      const satCamTarget = new THREE.Vector3(0, 0, 0);
      // 昼と夜の境目が地球の中央付近を斜めに通る太陽方向（左斜め前から照射）
      const satSunDir = lonlatToEarthWorld(-40, 18, 0).normalize();

      // 3D→2D 投影ヘルパー
      const proj = v => {
        const p = v.clone().project(camera);
        return { x: (p.x * 0.5 + 0.5) * W, y: (-p.y * 0.5 + 0.5) * H, z: p.z };
      };

      // 枠なし名札を描画（今の作戦説明の地図と同じく枠・縁取りなし）
      function drawLabel(parent, x, y, text, color, ax = null, ay = null, align = 'middle') {
        if (ax !== null && ay !== null) {
          const ly = y > ay ? y - 13 : y + 5;
          el('line', { x1: ax, y1: ay, x2: x, y2: ly, stroke: color, 'stroke-width': 1.0, opacity: 0.65 }, parent);
          el('circle', { cx: ax, cy: ay, r: 2.3, fill: color, opacity: 0.9 }, parent);
        }
        const t = el('text', {
          x, y, fill: color, 'text-anchor': align,
          'font-size': 12, 'font-weight': 600, 'font-family': '"Zen Kaku Gothic New","Hiragino Sans",sans-serif'
        }, parent);
        t.textContent = text;
      }

      // ---- 9. レンダリング関数（mode: 'denali' | 'sat', stage: 0..3, zoomT: 0..1） ----
      // 描く時点の実際の枠に合わせる（初期化時の大きさと違うと縦横が伸び縮みする）
      function fitSize() {
        const r = host.getBoundingClientRect();
        const w = Math.round(r.width), h = Math.round(r.height);
        if (w > 50 && h > 50 && (w !== W || h !== H)) {
          W = w; H = h;
          renderer.setSize(W, H, false);
          camera.aspect = W / H;
          camera.updateProjectionMatrix();
          hud.setAttribute('viewBox', `0 0 ${W} ${H}`);
        }
        window.__globeSize = [W, H, Math.round(r.width), Math.round(r.height)];
      }
      function render(stage, zoomT = 0, mode = 'denali') {
        fitSize();
        if (mode === 'sat') {
          denaliRoot.visible = false;
          satRoot.visible = true;
          earthAxisGroup.scale.setScalar(1.25);
          earthMat.uniforms.uSun.value.copy(satSunDir);
          camera.position.copy(satCamPos);
          camera.lookAt(satCamTarget);
          camera.updateMatrixWorld();
          renderer.render(scene, camera);

          hud.replaceChildren();
          el('defs', {}, hud);

          // 衛星マーカー（中軌道: 消えた衛星は赤い×、残存は青い点 / 静止軌道: 灰色×、残存は青点）
          const drawCross = (p, col, sz = 3.2, op = 0.92) => {
            el('path', {
              d: `M${p.x - sz},${p.y - sz}L${p.x + sz},${p.y + sz}M${p.x - sz},${p.y + sz}L${p.x + sz},${p.y - sz}`,
              stroke: col, 'stroke-width': 1.35, opacity: op
            }, hud);
          };
          for (const ms of meoSats) {
            const p = proj(satLocalToWorld(ms.pos));
            if (ms.alive) el('circle', { cx: p.x, cy: p.y, r: 3.1, fill: '#9fe0ff', stroke: '#07101c', 'stroke-width': 0.8 }, hud);
            else drawCross(p, '#ff7d6b', 3.3, 0.92);
          }
          for (const gs of geoSats) {
            const p = proj(satLocalToWorld(gs.pos));
            if (gs.alive) el('circle', { cx: p.x, cy: p.y, r: 3.0, fill: '#7fc8ff', stroke: '#07101c', 'stroke-width': 0.8 }, hud);
            else drawCross(p, '#9aa6b5', 3.0, 0.82);
          }

          drawLabel(hud, 16, 22, '☀ 太陽方向（昼の側）', '#ffd27a', null, null, 'start');

          const pLeo = proj(satLocalToWorld(new THREE.Vector3(0.95, 0.35, 0.25)));
          drawLabel(hud, pLeo.x + 115, pLeo.y - 86, '低軌道 破片帯（400〜1,300 km・鉄の粒）', '#ff8f7e', pLeo.x, pLeo.y, 'start');

          const pMeo = proj(satLocalToWorld(new THREE.Vector3(-1.85, 1.85, 0.4).multiplyScalar(MEO_R / 2.64)));
          drawLabel(hud, pMeo.x - 40, Math.max(48, pMeo.y - 30), '中軌道 測位の輪（約2万 km・6面／×＝破壊）', '#7fc8ff', pMeo.x, pMeo.y, 'end');

          const pGeoGrey = proj(satLocalToWorld(new THREE.Vector3(GEO_R * Math.cos(1.1), 0, GEO_R * Math.sin(1.1))));
          drawLabel(hud, pGeoGrey.x - 10, pGeoGrey.y + 42, '静止軌道（3万5,800 km・7割喪失／灰色）', '#b6c2cf', pGeoGrey.x, pGeoGrey.y, 'middle');

          const pGeoAlive = proj(satLocalToWorld(new THREE.Vector3(GEO_R * Math.cos(4.9), 0, GEO_R * Math.sin(4.9))));
          drawLabel(hud, pGeoAlive.x + 18, pGeoAlive.y - 18, '静止衛星 残存域（約3割）', '#7fc8ff', pGeoAlive.x, pGeoAlive.y, 'start');

          const pFleet = proj(satLocalToWorld(fleetLblLocal));
          drawLabel(hud, pFleet.x + 68, pFleet.y - 12, '共和国艦隊の掃討経路（中軌道）', '#ff7d6b', pFleet.x, pFleet.y, 'start');

          // 昼と夜の境目（地球表面のターミネーター付近）
          const pTerm = proj(lonlatToEarthWorld(50, -10, 0).multiplyScalar(1.25));
          drawLabel(hud, pTerm.x + 110, pTerm.y + 72, '昼と夜の境目', '#ffd27a', pTerm.x, pTerm.y, 'start');

          const note = el('text', {
            x: W - 14, y: H - 12, fill: 'rgba(180,205,235,0.78)', 'text-anchor': 'end',
            'font-size': 11, 'font-family': '"Zen Kaku Gothic New","Hiragino Sans",sans-serif'
          }, hud);
          note.textContent = '軌道の高さ・地球の大きさは模式';
          return;
        }

        // O-01 デナリの行方
        denaliRoot.visible = true;
        satRoot.visible = false;
        earthMat.uniforms.uSun.value.copy(sunDir);

        // stage 0,1,2: 引き（earthScale=5）、stage 3: 寄り（earthScale=1）、zoomT>0: コマ3→4の滑らか遷移
        const isTransition = zoomT > 0 && zoomT < 1;
        const z = stage === 3 ? 1 : isTransition ? zoomT : 0;
        const ez = z * z * (3 - 2 * z); // smoothstep

        // 地球の拡大率: 引き=5倍 → 寄り=1倍
        const earthScale = 5.0 * (1 - ez) + 1.0 * ez;
        earthAxisGroup.scale.setScalar(earthScale);

        // カメラ位置（対数的に距離を補間するとズームが自然）
        const dWide = camWidePos.length(), dClose = camClosePos.length();
        const dist = dWide * Math.pow(dClose / dWide, ez);
        const dirWide = camWidePos.clone().normalize();
        const dirClose = camClosePos.clone().normalize();
        const dir = dirWide.clone().lerp(dirClose, ez).normalize();
        camera.position.copy(dir).multiplyScalar(dist);
        camera.lookAt(camWideTarget.clone().lerp(camCloseTarget, ez));
        camera.updateMatrixWorld();

        // 月・フェブルアーリアの位置
        const bodyT = stage >= 2 ? 0.65 : 0.0;
        const curMoon = moonGraze.clone().lerp(moonImpact, bodyT).normalize().multiplyScalar(moonGraze.length());
        const curFeb = febGraze.clone().lerp(febImpact, bodyT).normalize().multiplyScalar(febGraze.length());
        moonNode.position.copy(curMoon);
        febNode.position.copy(curFeb);

        // 各レイヤーの表示切替
        const showWide = ez < 0.85;
        bodiesGroup.visible = showWide;
        denaliCircleTube.visible = showWide;
        preTube.visible = showWide;
        missLine.visible = showWide;
        missMat.opacity = stage === 0 ? 0.84 : stage === 1 ? 0.72 : 0.48;
        splitGroup.visible = (stage === 1 || stage === 2 || isTransition) && showWide;
        chunksGroup.visible = (stage >= 2 || isTransition) && ez < 0.82;
        interceptRing.visible = (stage === 2 || isTransition) && ez < 0.7;
        moonOrbitRing.visible = showWide;
        closeupGroup.visible = stage === 3 || ez > 0.55;

        renderer.render(scene, camera);

        // 2D オーバーレイの再描画
        hud.replaceChildren();
        el('defs', {}, hud);

        // 太陽方向インジケータ（右上・枠なし）
        drawLabel(hud, W - 16, 22, '☀ 太陽方向（昼の側）', '#ffd27a', null, null, 'end');

        // ステージ別の名札（枠なし）
        if (!isTransition && stage <= 2) {
          const pEarth = proj(new THREE.Vector3(0, 0, 0));
          const pMoon = proj(curMoon);
          const pFeb = proj(curFeb);
          const pGraze = proj(febGraze);
          const pPre0 = proj(prePts[0]);
          const pMissPeri = proj(missPeriPos3);
          const pMissExit = proj(missExitPos3);

          drawLabel(hud, pEarth.x, pEarth.y + 42, '地球', '#7fc8ff', pEarth.x, pEarth.y + 20, 'middle');
          drawLabel(hud, pMoon.x, pMoon.y - 22, '月', '#7fc8ff', pMoon.x, pMoon.y - 8, 'middle');

          if (stage === 0) {
            drawLabel(hud, pFeb.x + 12, pFeb.y + 48, 'フェブルアーリア（L3・総基地）', '#7fc8ff', pFeb.x, pFeb.y + 8, 'middle');
            const pCircLbl = proj(denaliCirclePts[32]);
            drawLabel(hud, pCircLbl.x + 16, pCircLbl.y + 26, 'デナリ元の軌道（半径約50万km）', '#7fc8ff', pCircLbl.x, pCircLbl.y, 'start');
            const pPreMid = proj(prePts[9]);
            drawLabel(hud, pPreMid.x - 16, pPreMid.y - 54, '横から接近（地球へ落ちる軌道には見えない）', '#ffd27a', pPreMid.x, pPreMid.y, 'end');
            drawLabel(hud, pMissPeri.x - 24, pMissPeri.y - 52, '外れていた場合：地球の裏を半周して抜ける（人質の軌道）', '#b6d4ee', pMissPeri.x, pMissPeri.y, 'end');
            drawLabel(hud, pMissExit.x + 14, pMissExit.y + 26, '近地点 05.05 17:24・7,054 km', '#9ec2e2', pMissExit.x, pMissExit.y, 'start');
          } else if (stage === 1) {
            drawLabel(hud, pGraze.x - 8, pGraze.y - 34, '05.02 23:00 かすめて3塊に分裂', '#ff8f7e', pGraze.x, pGraze.y - 10, 'end');
            drawLabel(hud, pFeb.x + 10, pFeb.y + 44, 'フェブルアーリア（L3）', '#7fc8ff', pFeb.x, pFeb.y + 10, 'middle');
            drawLabel(hud, pMissPeri.x - 20, pMissPeri.y - 46, '外れていた場合：地球の裏を半周して抜ける（人質の軌道）', '#b6d4ee', pMissPeri.x, pMissPeri.y, 'end');
          } else if (stage === 2) {
            const pInt = proj(intPos);
            drawLabel(hud, pInt.x - 10, pInt.y - 48, '05.05 06:20 核迎撃（20.8万km・0.9km塊破砕）', '#7fc8ff', pInt.x, pInt.y - 10, 'end');
            const pC18 = proj(eci(denali.c18.orbit[6].p));
            drawLabel(hud, pC18.x + 12, pC18.y + 46, '3つの塊の軌道（昼の側へ落ちる）', '#ffd27a', pC18.x, pC18.y, 'middle');
            drawLabel(hud, pGraze.x + 22, pGraze.y - 34, '分裂点（05.02 23:00）', '#ff8f7e', pGraze.x, pGraze.y - 8, 'start');
          }
        } else if (!isTransition && stage === 3) {
          const pIonian = proj(ionianPos3);
          const pGobi = proj(gobiPos3);
          const pEarthC = proj(new THREE.Vector3(0, -R_E * 1.05, 0));

          drawLabel(hud, pEarthC.x, Math.min(H - 12, pEarthC.y + 24), '地球（05.06 06:00 UTC の向き・実寸）', '#7fc8ff', null, null, 'middle');
          drawLabel(hud, pIonian.x - 42, pIonian.y - 46, '最大塊 → イオニア海（06:50・仮）', '#ffd27a', pIonian.x, pIonian.y - 8, 'end');
          drawLabel(hud, pGobi.x + 42, pGobi.y - 42, '次の塊 → ゴビ砂漠（06:00・仮）', '#ffd27a', pGobi.x, pGobi.y - 8, 'start');
        }

        // 地球の大きさを誇張している間の右下注記
        if (earthScale > 1.15) {
          const note = el('text', {
            x: W - 14, y: H - 12, fill: 'rgba(180,205,235,0.78)', 'text-anchor': 'end',
            'font-size': 11, 'font-family': '"Zen Kaku Gothic New","Hiragino Sans",sans-serif'
          }, hud);
          note.textContent = '地球の大きさは誇張';
        }
      }

      globeApp = {
        show: v => { host.style.display = v ? 'block' : 'none'; },
        render
      };
      return globeApp;
    }
    window.__globe = () => initGlobeApp();

    // =========================================================================
    // 演習場（exercise2）の地形下地
    // =========================================================================
    window.__addOpBase = () => {
      const ex = window.WOS_TERRAIN.exercise2;
      const svg = document.querySelector('#briefingView .br-svg');
      const fill = svg.querySelector('.br-front-fill'), lines = svg.querySelector('.br-front-lines');
      const baseBg = el('g', { class: 'x-ex-bg', 'clip-path': 'url(#br-front-board)' });
      svg.insertBefore(baseBg, fill);
      for (const sf of ex.surface || []) {
        if (sf.type === 'reed') el('path', { d: d(sf.polygon) + 'Z', fill: 'rgba(72,118,86,.26)', stroke: 'rgba(110,165,125,.35)', 'stroke-width': .15 }, baseBg);
        else if (sf.type === 'salt') el('path', { d: d(sf.polygon) + 'Z', fill: 'rgba(195,180,140,.18)', stroke: 'rgba(195,180,140,.3)', 'stroke-width': .15 }, baseBg);
      }
      if (ex.water?.sea) el('path', { d: d(ex.water.sea) + 'Z', fill: '#0b2a44' }, baseBg);
      if (ex.water?.shallow) el('path', { d: d(ex.water.shallow) + 'Z', fill: 'rgba(42,102,140,.35)' }, baseBg);

      const waterAndRoads = el('g', { class: 'x-water-roads', 'clip-path': 'url(#br-front-board)' });
      svg.insertBefore(waterAndRoads, lines);
      for (const pond of ex.water?.ponds || []) el('path', { d: d(pond) + 'Z', fill: '#0f3858', stroke: '#5fa4c4', 'stroke-width': .15 }, waterAndRoads);
      if (ex.water?.deepChannel) el('path', { d: d(ex.water.deepChannel.points), fill: 'none', stroke: '#2c6f96', 'stroke-width': ex.water.deepChannel.widthKm, 'stroke-linecap': 'round' }, waterAndRoads);
      for (const rv of ex.water?.rivers || []) {
        const wAvg = rv.widths ? rv.widths.reduce((a, b) => a + b, 0) / rv.widths.length : 0.45;
        el('path', { d: d(rv.points), fill: 'none', stroke: '#5fa4c4', 'stroke-width': +(wAvg * 1.15).toFixed(2), 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, waterAndRoads);
      }
      for (const rd of ex.objects?.roads || []) {
        el('path', { d: d(rd.points), fill: 'none', stroke: rd.type === 'main' ? '#b8a98a' : '#7d7460', 'stroke-width': rd.type === 'main' ? .28 : .18, 'stroke-linejoin': 'round' }, waterAndRoads);
      }
      for (const br of ex.objects?.bridges || []) {
        el('rect', { x: br.x - .45, y: -br.y - .25, width: .9, height: .5, fill: '#d6c7a4', stroke: '#2a2216', 'stroke-width': .08 }, waterAndRoads);
      }
      const defs = svg.querySelector('defs');
      if (defs && !defs.querySelector('#x-ray-g')) {
        const m = el('marker', { id: 'x-ray-g', viewBox: '0 0 10 10', refX: 7, refY: 5, markerWidth: 4.5, markerHeight: 4.5, orient: 'auto' }, defs);
        el('path', { d: 'M0,1L10,5L0,9z', fill: '#8fe8c0' }, m);
      }
      const sitePos = {
        'A 西方集落': { x: 1.5, y: -30.8, anchor: 'start' },
        'B 北橋（本営）': { x: 22.8, y: -30.8, anchor: 'end' },
        'C 中央渡河地': { x: 21.3, y: -20.6, anchor: 'end' },
        'F 北東観測地（敵本営）': { x: 40.2, y: -29.3, anchor: 'middle' }
      };
      svg.querySelectorAll(':scope > text.br-lbl').forEach(t => {
        const p = sitePos[t.textContent];
        if (p) {
          t.setAttribute('x', p.x);
          t.setAttribute('y', p.y);
          if (p.anchor) t.setAttribute('text-anchor', p.anchor);
        }
      });
      el('g', { class: 'x-op-extra' }, svg);
    };

    window.__decorateOp = s => {
      const g = window.__globe();
      if (g) g.show(false);
      const svg = document.querySelector('#briefingView .br-svg');
      svg.style.visibility = '';
      const fill = svg.querySelector('.br-front-fill');
      const circlePoly = (cx, cy, rx, ry, n = 28) => {
        const pts = [];
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          pts.push([+(cx + Math.cos(a) * rx).toFixed(2), +(cy + Math.sin(a) * ry).toFixed(2)]);
        }
        return pts;
      };
      if (fill && s.frontLine && s.frontLine.length > 1) {
        const fl = s.frontLine;
        const friendPoly = [...fl, [0, 36], [0, 0]];
        const enemyPoly = [...fl, [48, 36], [48, 0]];
        const holes = (s.pockets || []).map(pk => d(circlePoly(pk.at[0], pk.at[1], pk.rx, pk.ry)) + 'Z').join('');
        fill.replaceChildren();
        var K = (() => { const vb = svg.getAttribute('viewBox').split(' ').map(Number), bx = svg.getBoundingClientRect(); return Math.max(vb[2] / (bx.width / bx.height || 1.9), vb[3]) / 80; })();
        el('path', { d: d(friendPoly) + 'Z' + holes, 'fill-rule': 'evenodd', fill: 'rgba(80,165,255,.18)', 'clip-path': 'url(#br-front-board)' }, fill);
        el('path', { d: d(enemyPoly) + 'Z', fill: 'rgba(255,100,80,.20)', 'clip-path': 'url(#br-front-board)' }, fill);
        for (const pk of s.pockets || []) {
          const pd = d(circlePoly(pk.at[0], pk.at[1], pk.rx, pk.ry)) + 'Z';
          el('path', { d: pd, fill: 'rgba(255,100,80,.26)', stroke: '#ff7e6e', 'stroke-width': .24 * K, 'stroke-dasharray': `${.6 * K} ${.35 * K}`, 'clip-path': 'url(#br-front-board)' }, fill);
          el('path', { d: pd, fill: 'url(#br-front-hatch)', 'clip-path': 'url(#br-front-board)' }, fill);
        }
      }
      // 記号の大きさは prep.js が盤の大きさに比例させる（brK）。ここで決め打ちの大きさに戻さない
      const extra = svg.querySelector('.x-op-extra');
      if (extra) {
        extra.replaceChildren();
        const vb2 = svg.getAttribute('viewBox').split(' ').map(Number), bx2 = svg.getBoundingClientRect();
        const K2 = Math.max(vb2[2] / (bx2.width / bx2.height || 1.9), vb2[3]) / 80;
        for (const ray of s.rays || []) {
          el('path', {
            d: d(ray.pts), fill: 'none', stroke: '#8fe8c0', 'stroke-width': .42 * K2,
            'stroke-dasharray': `${.85 * K2} ${.55 * K2}`, 'marker-end': 'url(#x-ray-g)'
          }, extra);
        }
      }
    };

    // =========================================================================
    // 俯瞰（平らな世界地図: O-02〜O-04）の装飾（今の俯瞰の地図と同じ海 #0b2a44・陸 #2a2f33）
    // =========================================================================
    window.__decorateOverview = s => {
      const svg = document.querySelector('#briefingView .br-svg'), layer = svg.querySelector('.br-layer');
      let base = svg.querySelector('.x-base');
      if (!base) {
        const defs = svg.querySelector('defs');
        const vb = svg.getAttribute('viewBox').split(' ').map(Number);
        const frameClip = el('clipPath', { id: 'x-ov-frame' }, defs);
        el('rect', { x: vb[0], y: vb[1], width: vb[2], height: vb[3] }, frameClip);
        if (!defs.querySelector('#x-fall-arrow')) {
          const fm = el('marker', { id: 'x-fall-arrow', viewBox: '0 0 10 10', refX: 7, refY: 5, markerWidth: 4.2, markerHeight: 4.2, orient: 'auto' }, defs);
          el('path', { d: 'M0,1L10,5L0,9z', fill: '#ffd27a' }, fm);
        }
        if (!defs.querySelector('#x-debris-arrow')) {
          const dm = el('marker', { id: 'x-debris-arrow', viewBox: '0 0 10 10', refX: 7, refY: 5, markerWidth: 3.8, markerHeight: 3.8, orient: 'auto' }, defs);
          el('path', { d: 'M0,1L10,5L0,9z', fill: '#ffb470' }, dm);
        }
        base = el('g', { class: 'x-base', 'clip-path': 'url(#x-ov-frame)' });
        svg.insertBefore(base, layer);
        // 海（今の俯瞰の地図と同じ #0b2a44）
        el('rect', { x: vb[0], y: vb[1], width: vb[2], height: vb[3], fill: '#0b2a44' }, base);
        // 陸地（今の俯瞰の地図と同じ #2a2f33・国境 #46525e）
        const cp = el('clipPath', { id: 'x-land' }, defs);
        for (const r of geo.ov.land) {
          el('path', { d: d(r) + 'Z' }, cp);
          el('path', { d: d(r) + 'Z', fill: '#2a2f33', stroke: '#46525e', 'stroke-width': .22 }, base);
        }
        for (const r of geo.ov.lakes) el('path', { d: d(r) + 'Z', fill: '#0b2a44' }, base);
        el('g', { class: 'x-dust' }, base);
        el('g', { class: 'x-occ', 'clip-path': 'url(#x-land)' }, base);
        for (const r of geo.ov.rivers) el('path', { d: d(r), fill: 'none', stroke: '#5fa4c4', 'stroke-width': .26 }, base);
        el('g', { class: 'x-line' }, base);
        el('g', { class: 'x-fx' }, base);
        for (const [n, x, y] of cities) {
          el('circle', { cx: x, cy: -y, r: .7, fill: '#e9eef3' }, base);
          const t = el('text', { x: x + 1.2, y: -y + 0.9, fill: '#e9eef3', 'text-anchor': 'start', class: 'br-lbl' }, base);
          t.style.fontSize = '2.7px';
          t.textContent = n;
        }
        for (const [n, x, y] of seas) {
          const t = el('text', { x, y: -y, fill: '#5f8fae', class: 'br-lbl' }, base);
          t.style.fontSize = '3.1px';
          t.textContent = n;
        }
        el('rect', { x: vb[0], y: vb[1], width: vb[2], height: vb[3], fill: 'none', stroke: '#35506a', 'stroke-width': .45 }, base);
      }
      const dust = base.querySelector('.x-dust');
      const occ = base.querySelector('.x-occ');
      const line = base.querySelector('.x-line');
      const fx = base.querySelector('.x-fx');
      dust.replaceChildren();
      occ.replaceChildren();
      line.replaceChildren();
      fx.replaceChildren();

      // 塵の帯（O-02）
      for (const r of s.dust || []) {
        el('path', { d: d(r) + 'Z', fill: 'rgba(215,190,145,.13)', stroke: 'rgba(225,200,155,.32)', 'stroke-width': .28, 'stroke-dasharray': '1.6 1.1' }, dust);
      }
      // ゴビ焼失域の円（O-02: 半径 150〜230 km）
      for (const bc of s.burnCircles || []) {
        el('path', { d: d(bc.outer) + 'Z', fill: 'rgba(255,95,45,.26)', stroke: '#ff8048', 'stroke-width': .42, 'stroke-dasharray': '1.2 .6' }, fx);
        if (bc.inner) el('path', { d: d(bc.inner) + 'Z', fill: 'rgba(255,115,50,.40)', stroke: '#ffa658', 'stroke-width': .32 }, fx);
      }
      for (const r of s.burnZones || []) {
        el('path', { d: d(r) + 'Z', fill: 'rgba(255,95,45,.34)', stroke: '#ff8048', 'stroke-width': .4, 'stroke-dasharray': '1.2 .6' }, occ);
      }
      // 敵占領地域
      for (const r of s.regions || []) {
        el('path', { d: d(r) + 'Z', fill: 'rgba(255,105,88,.30)', stroke: '#ff8f7e', 'stroke-width': .32, 'stroke-dasharray': '1.1 .7' }, occ);
      }
      // 戦線が止まった線（青の太線）
      for (const l of s.lines || []) {
        el('path', { d: d(l), fill: 'none', stroke: '#8bdfff', 'stroke-width': 1.05, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, line);
      }
      if (s.line) el('path', { d: d(s.line), fill: 'none', stroke: '#8bdfff', 'stroke-width': 1.05, 'stroke-linejoin': 'round' }, line);
      // 敵の前線（赤の太線）
      for (const l of s.elines || []) {
        el('path', { d: d(l), fill: 'none', stroke: '#ff6a55', 'stroke-width': 1.0, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, line);
      }
      // 破片の空中爆発（O-02: 爆発した場所ごとの半透明の円）
      for (const ac of s.airburstCircles || []) {
        el('path', { d: d(ac.poly) + 'Z', fill: 'rgba(255,195,95,.22)', stroke: 'rgba(255,210,115,.68)', 'stroke-width': .34 }, fx);
        el('circle', { cx: ac.at[0], cy: -ac.at[1], r: .42, fill: '#fff3c4', opacity: .9 }, fx);
      }
      for (const r of s.airburstBelt || []) {
        el('path', { d: d(r) + 'Z', fill: 'rgba(255,195,95,.14)', stroke: 'rgba(255,205,110,.55)', 'stroke-width': .35, 'stroke-dasharray': '1.4 .8' }, fx);
      }
      for (const [ax, ay] of s.airbursts || []) {
        const y = -ay;
        el('path', { d: `M${ax - 1.25},${y}L${ax + 1.25},${y}M${ax},${y - 1.25}L${ax},${y + 1.25}M${ax - .85},${y - .85}L${ax + .85},${y + .85}M${ax - .85},${y + .85}L${ax + .85},${y - .85}`, stroke: '#ffe08a', 'stroke-width': .36 }, fx);
        el('circle', { cx: ax, cy: y, r: .46, fill: '#fff3c4' }, fx);
      }
      // 津波被害沿岸（O-02: 波の高さで3段階色分け — 全域 / 中〜高 / 100m超）
      for (const l of s.tsunami || []) {
        el('path', { d: d(l), fill: 'none', stroke: '#3c8cd4', 'stroke-width': .75, 'stroke-dasharray': '1.1 .7', 'stroke-linecap': 'round', opacity: .88 }, fx);
      }
      for (const l of s.tsunamiMid || []) {
        el('path', { d: d(l), fill: 'none', stroke: '#5cd0ff', 'stroke-width': 1.15, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: .95 }, fx);
      }
      for (const l of s.tsunamiMajor || []) {
        el('path', { d: d(l), fill: 'none', stroke: 'rgba(130,248,255,.38)', 'stroke-width': 3.0, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, fx);
        el('path', { d: d(l), fill: 'none', stroke: '#b0fbff', 'stroke-width': 1.45, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, fx);
      }
      // デナリ落下の筋（O-02: 計算済みの真下経緯度列 — イオニア海・ゴビ・0.9km破片中心筋）
      for (const ft of s.fallTracks || []) {
        if (ft.size === 'debris') {
          el('path', { d: d(ft.pts), fill: 'none', stroke: '#ffb470', 'stroke-width': 0.9, 'stroke-dasharray': '1.1 1.0', 'stroke-linecap': 'round', 'marker-end': 'url(#x-debris-arrow)', opacity: .9 }, fx);
        } else {
          const sw = ft.size === 'large' ? 1.4 : 1.1;
          el('path', { d: d(ft.pts), fill: 'none', stroke: '#ffd27a', 'stroke-width': sw, 'stroke-dasharray': '2.2 1.1', 'stroke-linecap': 'round', 'marker-end': 'url(#x-fall-arrow)' }, fx);
        }
      }
      // デナリ落着点（イオニア海＝最大塊、ゴビ＝次の塊）
      for (const im of s.impacts || []) {
        const [x, y] = [im.at[0], -im.at[1]], op = im.fade ? .35 : .96;
        const isLarge = im.size !== 'medium';
        if (im.fade) {
          el('circle', { cx: x, cy: y, r: isLarge ? 2.2 : 1.6, fill: 'rgba(255,175,75,.22)', stroke: '#ffae4b', 'stroke-width': .55, opacity: op }, fx);
          el('circle', { cx: x, cy: y, r: isLarge ? .9 : .65, fill: '#ffd27a', opacity: op }, fx);
        } else {
          if (isLarge) {
            el('circle', { cx: x, cy: y, r: 5.0, fill: 'none', stroke: '#ffae4b', 'stroke-width': .4, 'stroke-dasharray': '1.2 .8', opacity: .68 }, fx);
          }
          el('circle', { cx: x, cy: y, r: isLarge ? 3.4 : 2.4, fill: 'rgba(255,175,75,.28)', stroke: '#ffae4b', 'stroke-width': isLarge ? .65 : .55, opacity: op }, fx);
          el('circle', { cx: x, cy: y, r: isLarge ? 1.5 : 1.05, fill: '#ffd878', opacity: op }, fx);
          const cr = isLarge ? 2.5 : 1.7;
          el('path', { d: `M${x - cr},${y}L${x + cr},${y}M${x},${y - cr}L${x},${y + cr}`, stroke: '#ffe9b0', 'stroke-width': .45 }, fx);
        }
      }
    };
  });

  const OV_GROUPS = OV_JSON ? OV_JSON.groups : [{ subs: [0] }];
  await page.evaluate(([n, m]) => { window.__ovCount = n; window.__opN = m; }, [OV_GROUPS.length, OP_GROUPS ? OP_GROUPS.length : opSlides.length]);

  const gifManifest = [];

  const shoot = async (which, opId, slides, prefix) => {
    await page.evaluate(({ id, which }) => {
      __p.open(id);
      if (which === 'op') window.__addOpBase();
    }, { id: opId, which });
    const GR = which === 'ov' ? OV_GROUPS : OP_GROUPS;
    const frames = GR ? GR.flatMap((g, gi) => g.subs.map((i, k) => ({ i, gi, k }))) : slides.map((s, i) => ({ i }));
    const groupShotLists = new Map();

    for (const fr of frames) {
      const i = fr.i, grp = GR ? GR[fr.gi] : null;
      const s = slides[i];
      if (which === 'op') {
        await page.evaluate(({ fr, i, n, s }) => {
          if (!WOS_MENU.showBriefingStage(fr.gi ?? i, fr.k ?? 0)) throw new Error('作戦の撮影段階が見つからない');
          window.__decorateOp(s);
          const root = document.getElementById('briefingView');
          root.querySelector('.br-count').textContent = (window.__ovCount + (fr.gi ?? i) + 1) + ' / ' + (window.__ovCount + window.__opN);
          root.querySelector('#briefPrev').disabled = i === 0;
          root.querySelector('#briefNext').disabled = i === n - 1;
        }, { fr, i, n: slides.length, s });
      } else {
        await page.evaluate(({ i, s, slides, grp, fr, groups }) => {
          __p.slide(i);
          const isGlobe = typeof s.globeStage === 'number' || Boolean(s.globeMode);
          const globeMode = s.globeMode || 'denali';
          const svg = document.querySelector('#briefingView .br-svg'), layer = svg.querySelector('.br-layer');
          const gApp = window.__globe();
          if (isGlobe) {
            svg.style.visibility = 'hidden';
            gApp.show(true);
            gApp.render(s.globeStage ?? 0, 0, globeMode);
          } else {
            if (gApp) gApp.show(false);
            svg.style.visibility = '';
            window.__decorateOverview(s);
            const NS = 'http://www.w3.org/2000/svg';
            layer.querySelectorAll('g').forEach((g, k) => {
              const items = slides[k].items || [];
              for (const it of items) {
                if (it.type === 'drop') {
                  const p = document.createElementNS(NS, 'path');
                  p.setAttribute('d', `M${it.at[0] - 2.2},${-it.at[1] - 2.1}L${it.at[0] + 2.2},${-it.at[1] - 2.1}L${it.at[0]},${-it.at[1] + 1.7}Z`);
                  p.setAttribute('fill', '#ff8f7e');
                  g.appendChild(p);
                }
              }
              const arrows = [...g.querySelectorAll('path[marker-end]')], planItems = items.filter(it => it.type === 'arrow');
              arrows.forEach((a, j) => {
                const it = planItems[j];
                if (it?.team === 'g') a.setAttribute('stroke', '#8fe8c0');
                if (it?.dash) a.setAttribute('stroke-dasharray', '1.4 .9');
                if (it?.thin) a.setAttribute('data-thin', '1');
              });
            });
            const k = 2.4;
            layer.querySelectorAll('path[marker-end]').forEach(p => {
              const mult = p.getAttribute('data-thin') === '1' ? 1.3 : k;
              const w = parseFloat(p.getAttribute('stroke-width')) * mult;
              p.setAttribute('stroke-width', w);
              const da = p.getAttribute('stroke-dasharray');
              if (da) p.setAttribute('stroke-dasharray', da.split(/[ ,]+/).map(v => parseFloat(v) * mult).join(' '));
            });
            layer.querySelectorAll('text.br-lbl').forEach(t => {
              t.style.fontSize = '2.7px';
            });
            layer.querySelectorAll('rect').forEach(r => {
              const cx = parseFloat(r.getAttribute('x')) + parseFloat(r.getAttribute('width')) / 2;
              const cy = parseFloat(r.getAttribute('y')) + parseFloat(r.getAttribute('height')) / 2;
              r.setAttribute('x', cx - 1.6);
              r.setAttribute('y', cy - 1.1);
              r.setAttribute('width', 3.2);
              r.setAttribute('height', 2.2);
              r.setAttribute('stroke-width', .28);
              const nt = r.nextElementSibling;
              if (nt && nt.tagName === 'text') {
                nt.setAttribute('y', cy + 0.65);
                nt.style.fontSize = '1.7px';
              }
            });
            const gs = [...layer.querySelectorAll(':scope > g')];
            let prevWithArrows = -1;
            for (let j = gs.length - 2; j >= 0; j--) {
              if ((slides[j].arrows || []).length > 0) { prevWithArrows = j; break; }
            }
            gs.forEach((g, j) => {
              const cur = j === gs.length - 1;
              if (!cur) {
                if (j === prevWithArrows) {
                  g.setAttribute('opacity', .5);
                  g.querySelectorAll('text, circle, rect').forEach(el => el.remove());
                  g.querySelectorAll('path:not([marker-end])').forEach(el => el.remove());
                  g.querySelectorAll('path[marker-end]').forEach(p => p.setAttribute('stroke-dasharray', '1.6 1.1'));
                } else {
                  g.style.display = 'none';
                }
              } else {
                g.querySelectorAll('path[marker-end]').forEach(p => {
                  if (p.getAttribute('stroke') === '#ff8f7e') p.removeAttribute('stroke-dasharray');
                });
              }
            });
          }

          const lg = document.querySelector('#briefingView .br-legend');
          if (lg) {
            if (isGlobe && globeMode === 'sat') {
              lg.innerHTML =
                '<span><svg viewBox="0 0 18 10" aria-hidden="true"><circle cx="5" cy="5" r="1.5" fill="#ff6252"/><circle cx="10" cy="3.5" r="1.3" fill="#ff6252"/><circle cx="13" cy="6.5" r="1.4" fill="#ff6252"/></svg>低軌道 破片帯（400〜1,300 km）</span>' +
                '<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#7fc8ff" stroke-width="1.5" opacity=".75"/></svg>中軌道 測位の輪（× 破壊）</span>' +
                '<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="17" y2="4" stroke="#808c99" stroke-width="2"/><line x1="17" y1="4" x2="24" y2="4" stroke="#7fc8ff" stroke-width="2"/></svg>静止軌道（7割喪失／3割残存）</span>' +
                '<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#ff5a48" stroke-width="2.2"/></svg>共和国艦隊の掃討経路</span>';
            } else if (isGlobe) {
              lg.innerHTML =
                '<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#7fc8ff" stroke-width="1.8"/></svg>デナリ元の軌道・月軌道</span>' +
                '<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#ffd875" stroke-width="2.2"/></svg>落下・3塊の軌道</span>' +
                '<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#b6d4ee" stroke-width="1.6" stroke-dasharray="3 2"/></svg>外れていた場合の軌道</span>' +
                '<span><svg viewBox="0 0 18 10" aria-hidden="true"><circle cx="9" cy="5" r="3.8" fill="rgba(108,232,255,.35)" stroke="#7fc8ff" stroke-width="1"/><circle cx="9" cy="5" r="1.5" fill="#e8fbff"/></svg>20.8万km 核迎撃</span>' +
                '<span><svg viewBox="0 0 18 10" aria-hidden="true"><circle cx="9" cy="5" r="4" fill="rgba(255,175,75,.32)" stroke="#ffae4b" stroke-width="1"/><circle cx="9" cy="5" r="1.6" fill="#ffd27a"/></svg>落着点（ゴビ／イオニア海）</span>';
            } else if (s.code === 'O-02') {
              lg.innerHTML =
                '<span><svg viewBox="0 0 18 10" aria-hidden="true"><circle cx="9" cy="5" r="4" fill="rgba(255,175,75,.28)" stroke="#ffae4b" stroke-width="1"/><circle cx="9" cy="5" r="1.6" fill="#ffd27a"/></svg>落着点（大／次）</span>' +
                '<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="22" y2="4" stroke="#ffd27a" stroke-width="2" stroke-dasharray="4 2"/></svg>落下の筋</span>' +
                '<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="22" y2="4" stroke="#ffb470" stroke-width="1.6" stroke-dasharray="2 2"/></svg>0.9km破片中心筋</span>' +
                '<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#b0fbff" stroke-width="2.6"/></svg>津波100m超</span>' +
                '<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#4ca8e8" stroke-width="2"/></svg>津波（中〜全域）</span>' +
                '<span><svg viewBox="0 0 26 8" aria-hidden="true"><rect x="1" y="1" width="22" height="6" fill="rgba(255,95,45,.36)" stroke="#ff8048"/></svg>焼失域</span>' +
                '<span><svg viewBox="0 0 18 10" aria-hidden="true"><circle cx="9" cy="5" r="4" fill="rgba(255,195,95,.26)" stroke="#ffce6e" stroke-width="1"/><circle cx="9" cy="5" r="1.2" fill="#fff3c4"/></svg>破片の空中爆発</span>' +
                '<span><svg viewBox="0 0 26 8" aria-hidden="true"><rect x="1" y="1" width="22" height="6" fill="rgba(215,190,145,.22)" stroke="rgba(225,200,155,.45)" stroke-dasharray="3 2"/></svg>塵の帯</span>';
            } else {
              lg.innerHTML =
                '<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#ff8f7e" stroke-width="2"/></svg>侵攻（この時期）</span>' +
                '<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#ff8f7e" stroke-width="2" stroke-dasharray="4 3" opacity=".5"/></svg>それ以前の侵攻</span>' +
                '<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#8bdfff" stroke-width="2"/></svg>戦線が止まった線</span>' +
                '<span><svg viewBox="0 0 26 8" aria-hidden="true"><rect x="1" y="1" width="22" height="6" fill="rgba(255,110,92,.32)" stroke="#ff8f7e"/></svg>敵の占領地域</span>' +
                '<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#ff6a55" stroke-width="2.2"/></svg>敵の前線</span>';
            }
          }

          const root = document.getElementById('briefingView');
          const secs = [...root.querySelectorAll('.br-side > .br-sec')];
          if (secs.length >= 5) secs[2].remove();
          const caps = root.querySelectorAll('.br-side .br-cap b');
          const names = s.code === 'O-02'
            ? ['OVERVIEW　俯瞰', 'SITUATION　状況', 'DAMAGE　落着・被害（推定・仮）', 'RESULT　結果']
            : s.code === 'O-03'
              ? ['OVERVIEW　俯瞰', 'SITUATION　状況', 'ACTION　掃討の状況', 'RESULT　結果']
              : ['OVERVIEW　俯瞰', 'SITUATION　状況', 'ENEMY　状況・敵情', 'RESULT　結果'];
          caps.forEach((c, idx) => { if (names[idx]) c.textContent = names[idx]; });
          root.querySelector('.br-title span').textContent = s.date;
          root.querySelector('.br-mapbox .br-cap .end').textContent = isGlobe
            ? (globeMode === 'sat'
              ? 'EARTH ORBITAL SHELLS / 3D GLOBE（LEO・MEO・GEO・仮）'
              : 'EARTH–MOON ORBIT / 3D GLOBE（案B・J2000 計算軌道・仮）')
            : 'NORTHERN HEMISPHERE　アラスカ〜カムチャツカ（西経165°〜東経166°）';
          const tl = root.querySelector('.br-timeline');
          tl.querySelectorAll('.br-tick').forEach(t => t.remove());
          const days = [['04.28', 0], ['05.06', 8], ['05.20', 22], ['07.06', 69], ['07.20', 83], ['08.10', 104], ['08.20', 114]];
          for (const [txt, dd] of days) {
            const t = document.createElement('span');
            t.className = 'br-tick';
            t.style.left = (dd / 114 * 100) + '%';
            t.textContent = txt;
            tl.appendChild(t);
          }
          const seg = root.querySelector('.br-seg'), pos = s.span || [0, 5];
          seg.style.left = (pos[0] / 114 * 100) + '%';
          seg.style.width = (pos[1] / 114 * 100) + '%';
          root.querySelector('.br-status span').textContent = 'A.E.45.04.28–08.20';
          const esc = x => String(x).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
          const ph = root.querySelector('.br-phases');
          ph.style.setProperty('--n', groups.length);
          ph.innerHTML = groups.map((g, gi) => {
            const s0 = slides[g.subs[0]];
            return `<button type="button" class="br-plate br-ph" aria-pressed="${gi === fr.gi}"><code>${esc(g.code || s0.code)}　${esc(g.num || s0.num)}</code>${esc(g.title || s0.title)}</button>`;
          }).join('');
          if (grp.subs.length > 1) {
            const gs2 = grp.span || grp.seg;
            seg.style.left = (gs2[0] / 114 * 100) + '%';
            seg.style.width = (gs2[1] / 114 * 100) + '%';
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
          if (s.force) root.querySelector('.br-side .br-title').insertAdjacentHTML('beforeend', __p.brForceMarkup(s.force));
        }, { i, s, slides, grp, fr, groups: GR });
      }
      await page.waitForTimeout(160);
      const grpKey = `${prefix}${String((fr.gi ?? i) + 1).padStart(2, '0')}`;
      const name = grp
        ? (grp.subs.length > 1 ? `frames/${grpKey}-${fr.k + 1}.png` : `${grpKey}.png`)
        : `${grpKey}.png`;
      const fullPath = path.join(OUT, name);
      await page.screenshot({ path: fullPath });

      if (grp && grp.subs.length > 1) {
        if (!groupShotLists.has(grpKey)) groupShotLists.set(grpKey, { name: grpKey, is3D: typeof s.globeStage === 'number', frames: [] });
        const entry = groupShotLists.get(grpKey);
        const isLast = fr.k === grp.subs.length - 1;
        entry.frames.push({ path: fullPath, ms: isLast ? 3800 : 2200 });

        // O-01 コマ3（globeStage===2）のあと、コマ4へ寄せる途中のなめらか遷移コマを5枚撮る
        if (s.globeStage === 2 && (s.globeMode || 'denali') === 'denali') {
          const steps = 5;
          for (let z = 1; z <= steps; z++) {
            const zt = z / (steps + 1);
            await page.evaluate(t => { window.__globe().render(2, t, 'denali'); }, zt);
            await page.waitForTimeout(80);
            const zp = path.join(OUT, 'zoom', `${grpKey}-z${z}.png`);
            await page.screenshot({ path: zp });
            entry.frames.push({ path: zp, ms: 160 });
          }
        }
      }
    }
    for (const item of groupShotLists.values()) gifManifest.push(item);
  };

  await shoot('ov', '__ov', ovSlides, 'a-');
  await shoot('op', '__op', opSlides, 'b-');
  await browser.close();
  if (pageErrors.length) throw new AggregateError(pageErrors, '撮影中にページ例外');

  // 動く枚（O-01 地球儀、O-04 戦線拡大）を GIF に組む
  const manifestPath = path.join(OUT, 'zoom', 'gif-manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(gifManifest));
  const PY = `
import json, sys
from collections import Counter
from PIL import Image
import numpy as np

out, mpath = sys.argv[1], sys.argv[2]
jobs = json.load(open(mpath))
for job in jobs:
    name = job['name']
    frs = job['frames']
    rgb = [Image.open(f['path']).convert('RGB').resize((1280, 720), Image.LANCZOS) for f in frs]
    durs = [f['ms'] for f in frs]
    if job.get('is3D'):
        # 3D地球儀の階調を保つため共有 256色 MEDIANCUT パレット
        sheet = Image.new('RGB', (1280, 720 * len(rgb)))
        for idx, im in enumerate(rgb):
            sheet.paste(im, (0, 720 * idx))
        pal_im = sheet.quantize(colors=256, method=Image.MEDIANCUT)
        ims = [im.quantize(palette=pal_im, dither=Image.FLOYDSTEINBERG) for im in rgb]
    else:
        cnt = Counter()
        for im in rgb:
            cnt.update({c: n for n, c in im.getcolors(1 << 24)})
        top = [c for c, n in cnt.most_common(230)]
        sheet = Image.new('RGB', (1280, 720 * len(rgb)))
        for idx, im in enumerate(rgb):
            sheet.paste(im, (0, 720 * idx))
        rest = sheet.quantize(colors=25, method=1).getpalette()[:25 * 3]
        pal = [v for c in top for v in c] + rest
        pal += [0] * (768 - len(pal))
        pi = Image.new('P', (1, 1)); pi.putpalette(pal)
        key = lambda a: (a[..., 0].astype(np.int64) << 16) | (a[..., 1].astype(np.int64) << 8) | a[..., 2]
        pk = key(np.array(pal[:768], dtype=np.int64).reshape(-1, 3)[:255])
        ims = []
        for im in rgb:
            q = np.array(im.quantize(palette=pi, dither=0), dtype=np.uint8)
            k = key(np.array(im))
            order = np.argsort(pk); pos = np.searchsorted(pk[order], k); pos = np.clip(pos, 0, len(pk) - 1); hit = pk[order][pos] == k
            q[hit] = order[pos][hit]
            o = Image.fromarray(q, 'P'); o.putpalette(pal)
            ims.append(o)
    ims[0].save(out + '/' + name + '.gif', save_all=True, append_images=ims[1:], duration=durs, loop=0, optimize=False)
`;
  require('child_process').execFileSync('python3', ['-c', PY, OUT, manifestPath]);
  console.log('ok');
})().catch(e => { console.error(e); process.exit(1); });
