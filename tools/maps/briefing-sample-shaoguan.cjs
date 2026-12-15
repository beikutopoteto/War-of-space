// 第二章第3節「北江防衛戦（仮）」（韶関）の作戦説明の見本（紙芝居）。ゲームの作戦説明画面に、俯瞰と作戦を入れて写す。
// 使い方: node tools/maps/briefing-sample-shaoguan.cjs <Natural Earth の geojson のフォルダ> <写真を書き出すフォルダ> <俯瞰の JSON> <作戦の JSON> [作戦中の命令の JSON]
//   作戦図だけ: node tools/maps/briefing-sample-shaoguan.cjs --board-only 出力先 - 作戦JSON [差し込みJSON]
//   作戦の JSON: {sites:{記号:[名前,x,y]},slides:[{code,num,title,from,to,aim,units,est,trg,say,items:[{type:unit|label|arrow|area|blast|pontoon,…}],lines}]}。from・to は 14:00 からの分
//   俯瞰の JSON: {slides:[{code,num,title,date,span:[開始日,日数],aim,units,est,trg,say,regions:[[[経度,緯度]…]],line,elines,arrows:[{pts,kind}],labels:[{at,text,team}],drops,mapUnits}],groups:[...]}。日は 09.25 を 0 とする
//   Natural Earth（public domain）は https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ から
//   ne_50m_admin_0_countries・ne_50m_lakes・ne_50m_rivers_lake_centerlines・ne_10m_rivers_lake_centerlines を取る。
// 作戦の sites・at・pts・lines は南西原点 km。文字列は sites の記号。
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', '..'), NE = path.resolve(process.argv[2]), OUT = path.resolve(process.argv[3]);
const { chromium } = require(path.join(ROOT, 'node_modules/playwright'));
fs.mkdirSync(path.join(OUT, 'frames'), { recursive: true });

const {readBoard,preparePreview}=require('./briefing-board.cjs');
preparePreview(OUT);
const boardOnly=process.argv[2]==='--board-only';

// 俯瞰（華南: 経度 104〜122、緯度 20〜33）
const ovKx = Math.cos(26.5 * Math.PI / 180) * 111.32 / 15.5;
const ovKy = 110.57 / 15.5;
const ov = { lon0: 104, lat0: 20, kx: ovKx, ky: ovKy, w: +(18 * ovKx).toFixed(2), h: +(13 * ovKy).toFixed(2) };
// 作戦（韶関: 盤 80×80 km、原点 113.2208, 24.3956、1 km = 1/101.0 度, 1/111.0 度）

const lc = readBoard(path.join(ROOT, 'data/terrain/shaoguan.js'), 'shaoguan');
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
      if (!((xs=>(ys=>Math.max(...xs)>=box[0]-12&&Math.min(...xs)<=box[2]+12&&Math.max(...ys)>=box[1]-12&&Math.min(...ys)<=box[3]+12)(r.map(c=>c[1])))(r.map(c=>c[0])))) continue;
      out.push(r.filter((_, i) => i % step === 0 || i === r.length - 1).map(c => P(m, c[0], c[1])));
    }
  }
  return out;
}

const OVBOX = [100, 17, 126, 36];
const geo = boardOnly ? {} : {
  ov: {
    land: grab('ne_50m_admin_0_countries', ov, OVBOX),
    lakes: grab('ne_50m_lakes', ov, OVBOX),
    rivers: [
      ...grab('ne_50m_rivers_lake_centerlines', ov, OVBOX, ['Chang Jiang', 'Yangtze', 'Gan', 'Han', 'Xi', 'Xun', 'Yuan', 'Min']),
      ...grab('ne_10m_rivers_lake_centerlines', ov, OVBOX, ['Xiang', 'Bei'], 2)
    ]
  },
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
const OJ = JSON.parse(fs.readFileSync(path.resolve(process.argv[5]), 'utf8'));
const sites = Object.entries(OJ.sites).map(([id, values])=>[id,...values]);
const site = p => typeof p==='string' ? OJ.sites[p].slice(1) : p;
for (const b of [...lc.opBridgeSites, ...lc.fords]) {
  if (OJ.sites[b.id] && String(site(b.id))!==String(b.at||[b.x,b.y])) throw Error('盤と拠点が不一致 '+b.id);
}
const ovSlides = [], opSlides = [];
let OV_JSON = null, OP_GROUPS = null;

if (!boardOnly && process.argv[4]) {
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
  if (it.type === 'arrow') return { ...it, kind: it.team === 'e' ? 'enemy' : it.kind, back: it.kind === 'back', pts: it.pts.map(site), r: unitR(it.name) };
  if (it.at) return { ...it, at: site(it.at), ...(it.type === 'unit' ? { r: unitR(it.name) } : {}) };
  return it;
};

{
  OP_GROUPS = OJ.groups || null;
  for (const s of OJ.slides) {
    opSlides.push({ ...s, items: (s.items || []).map(mapOpItem), ...(s.lines ? { lines: s.lines.map(l => l.map(site)) } : {}) });
  }
  if (process.argv[6]) {
    const MJ = JSON.parse(fs.readFileSync(path.resolve(process.argv[6]), 'utf8')), n = OJ.slides.length;
    OP_GROUPS = [...(OP_GROUPS || []), { ...MJ.group, mid: true, subs: MJ.slides.map((_, i) => n + i) }];
    for (const s of MJ.slides) {
      opSlides.push({ ...s, mid: true, items: (s.items || []).map(mapOpItem), ...(s.lines ? { lines: s.lines.map(l => l.map(site)) } : {}) });
    }
  }
}

// 川筋を等距離で取り直し、蛇行を平均してから左岸側（地球側）へ 1 km。
const dist = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
const mix = (a,b,t) => a.map((v,i)=>v+(b[i]-v)*t);
function sample(points, step) {
  const out = [points[0]];
  let left = step;
  for (let i=1;i<points.length;i++) {
    const a=points[i-1], b=points[i], len=dist(a,b);
    for (;left<len;left+=step) out.push(mix(a,b,left/len));
    left-=len;
  }
  return [...out,points.at(-1)];
}
function smooth(points) {
  for (let k=0;k<3;k++) {
    const out=[points[0]];
    for (let i=1;i<points.length;i++) out.push(mix(points[i-1],points[i],.25),mix(points[i-1],points[i],.75));
    points=[...out,points.at(-1)];
  }
  return points;
}
function riverFront(s) {
  const river = id => lc.water.rivers.find(r=>r.id===id).points;
  const path=sample([...river('zhenjiang'),...river('wujiang').slice(0,-1).reverse()],.25);
  const mean=path.map((_,i)=>{
    const part=path.slice(Math.max(0,i-13),i+14);
    return [0,1].map(j=>part.reduce((v,p)=>v+p[j],0)/part.length);
  });
  let line=sample(mean,2.5).map(([x,y],i,P)=>{
    const a=P[Math.max(0,i-1)], b=P[Math.min(P.length-1,i+1)], len=dist(a,b);
    return [x-(b[1]-a[1])/len,y+(b[0]-a[0])/len];
  });
  line[0][0]=lc.w;
  line.at(-1)[1]=lc.h;
  // G の収容前と H の差し込みだけ。川上の最近点を中心に、部隊を収める半円で置換。
  const outpost=s.items.find(it=>it.type==='unit' && it.name==='犁市前哨');
  const unit=s.mid ? s.items.find(it=>it.name==='敵渡河部隊（H橋頭堡）') :
    outpost && dist(outpost.at,site('G'))<1 ? outpost : null;
  if (unit) {
    const q=site(s.mid?'H':'G'), dense=sample(line,.1);
    const c=dense.reduce((a,b)=>dist(a,q)<dist(b,q)?a:b);
    const radius=Math.max(5.5,dist(c,unit.at)+unit.r*1.155+2);
    const start=dense.findIndex(p=>dist(p,c)<radius), end=dense.findLastIndex(p=>dist(p,c)<radius);
    const angle=p=>Math.atan2(p[1]-c[1],p[0]-c[0]);
    const a=angle(dense[start]), sign=s.mid?-1:1;
    const span=((angle(dense[end])-a)*sign+2*Math.PI)%(2*Math.PI);
    const arc=Array.from({length:10},(_,i)=>{
      const t=a+sign*span*i/9;
      return [c[0]+radius*Math.cos(t),c[1]+radius*Math.sin(t)];
    });
    line=sample([...dense.slice(0,start),...arc,...dense.slice(end+1)],2);
  }
  return smooth(line);
}
for (const s of opSlides) {
  s.frontLine=riverFront(s);
  if (s.lines) s.lines=s.lines.map(smooth);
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
      else if (it.type === 'arrow' && it.kind !== 'enemy') {
        const n = it.pts.length;
        it.pts[n - 1] = fix(s, it.pts[n - 1], it.team, it.r || unitR(it.name));
      }
    }
  }
}

// 名前のある地球側の部隊の矢印は、前の枚でその部隊がいた所から始める（差し込みも含む）
{
  const last = {};
  for (const s of opSlides) {
    for (const it of s.items || []) {
      if (it.type === 'arrow' && it.name && it.kind !== 'enemy' && !it.fromUnit && last[it.name]) {
        it.pts = [last[it.name], ...it.pts.slice(1)];
      }
    }
    const moving = new Set(s.items.filter(it=>it.type==='arrow' && it.team!=='e').map(it=>it.name));
    for (const it of s.items || []) {
      if (it.type === 'unit' && it.name && !moving.has(it.name)) last[it.name] = it.at;
      if (it.type === 'arrow' && it.name && it.kind !== 'enemy') last[it.name] = it.pts[it.pts.length - 1];
    }
  }
}

// 移動の線: 先の▲の向きに最後の区間をそろえて（線が▲の底辺の真ん中から入る）、細く・なめらかにする
{
  const snap = f => { const a = Math.round(Math.atan2(f[1], f[0]) / (Math.PI / 4)) * (Math.PI / 4); return [Math.cos(a), Math.sin(a)]; };
  for (const s of opSlides) {
    for (const it of s.items || []) {
      if (it.type !== 'arrow') continue;
      let P = it.pts.map(p => [...p]);
      if (it.kind !== 'enemy' && it.face) {
        const f = snap(it.face), E = P[P.length - 1], S0 = P[0], L = Math.min(5.5, Math.hypot(E[0] - S0[0], E[1] - S0[1]) * .6);
        // 直線部は丸めず、接線をそろえた曲線をその手前まで描く。
        const behind = l => [E[0]-f[0]*l,E[1]-f[1]*l];
        const via = P.slice(1,-1).filter(q=>dist(q,E)>L+3);
        const lead = Math.min(2,L*.45,dist(S0,E)*.2);
        P = [...smooth([S0,...via,behind(L+lead),behind(L)]),E];
        it.face = f;
      } else if (P.length>2) {
        P = [...smooth([...P.slice(0,-1),mix(P.at(-2),P.at(-1),.5)]),P.at(-1)];
      }
      it.pts = P;
      it.w = it.w === 'main' ? 'sub' : undefined;
    }
  }
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error));
  await page.route('https://**/*', route=>route.abort());
  await page.goto('file://' + path.join(OUT, 'index-x.html'));
  await page.waitForTimeout(1500);

  const terrainId='shaoguan';
  const op = {
    id: '__op', name: '北江防衛戦（仮）', ground: terrainId, date: 'A.E. 45.10.03', start: '14:00',
    briefing: {
      en: 'BEIJIANG DEFENSE', command: 'EARTH FEDERATION / SOUTH CHINA COMMAND', file: 'OP-2-03', theater: 'SHAOGUAN', mapStyle: 'front',
      scaleLabel: '大きさ＝規模（大隊・旅団・師団）',
      duration: 1440, groups: OP_GROUPS,
      map: {
        viewBox: [-2, -lc.h, lc.w + 2, lc.h], roads: [],
        labels: [
          { text: '武江', at: [14, 67], color: '#5f8fae' },
          { text: '湞江', at: [70, 61.5], color: '#5f8fae' },
          { text: '北江', at: [25, 22], color: '#5f8fae' },
          { text: '衡陽・長沙へ', at: [0.5, 76], color: '#8a96a3', size: 1.2 },
          { text: '贛州へ', at: [71, 77], color: '#8a96a3', size: 1.2 },
          { text: '広州へ（約200km）', at: [42, 2.5], color: '#8a96a3', size: 1.2 }
        ]
      },
      slides: opSlides
    }
  };
  const out = op.briefing;
  // WOS_EXPORT=data/briefing-beijiang.js と --board-only で作戦図と P-05 を出力。
  delete out.map.roads;
  out.map.detailed=true;
  out.map.roadLabels=[['京広幹線',20,65],['仁化への道',55,70]];
  out.map.hideSites=['N1','N2'];
  out.map.friendlyClose=[[-22,100],[-22,-20],[100,-20],[100,65]];
  if(process.env.WOS_EXPORT){
    const group=out.groups.find(g=>g.mid);
    if(!group)throw Error('差し込み命令の JSON が必要です');
    const {mid,subs,...info}=group;
    out.midop={duration:1440,groups:[{...info,subs:subs.map((_,i)=>i)}],slides:out.slides.splice(subs[0])};
    out.groups=out.groups.filter(g=>!g.mid);
    if(pageErrors.length)throw new AggregateError(pageErrors);
    fs.writeFileSync(path.resolve(process.env.WOS_EXPORT),'/* tools/maps/briefing-sample-shaoguan.cjs WOS_EXPORT */\nwindow.WOS_BRIEFING_DATA=window.WOS_BRIEFING_DATA||{};\nwindow.WOS_BRIEFING_DATA.beijiang='+JSON.stringify(out)+';\n');
    await browser.close();
    return;
  }

  if(!boardOnly) out.overview={
    en:'SOUTH CHINA FRONT',command:out.command,file:'OV-2-03',theater:'WUHAN — GUANGZHOU　約1,800 × 1,400 km',
    dateRange:'A.E.45.09.25–10.03',totalDays:8,days:[['09.25',0],['09.28',3],['10.02',7],['10.03',8]],
    mapId:'southChina',viewBox:[0,-ov.h,ov.w,ov.h],groups:OV_JSON.groups,slides:ovSlides
  };
  const expected=sites.map(([id,name,x,y])=>({id,name,x,y}));
  require('./site-check.cjs').checkSites(lc,expected,require('./shaoguan/places.json'));
  await require('./briefing-capture.cjs')({page,browser,pageErrors,op,OUT,
    board:lc,expected,skipGif:boardOnly,
    map:{...geo.ov,cities:cities.map(([n,a,b])=>[n,...O(a,b)]),
      mountains:mountains.map(([n,pts,at])=>[n,OL(pts),O(...at)]),seas}
  });
})().catch(e => { console.error(e); process.exit(1); });
