// 見本専用。盤と同じ南西原点の km。地形 JS はページのグローバルを汚さずに読む。
const fs = require('fs');
const vm = require('vm');

function readBoard(file, id) {
  const window = { WOS_TERRAIN: {} };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { window }, { filename: file });
  const data=window.WOS_TERRAIN[id];
  if(!data) throw Error('盤が未登録 '+id);
  const {meta,water={},objects={},height,terrain,sites=[],display}=data;
  const board={w:meta.widthKm,h:meta.heightKm,cell:meta.cellKm,origin:meta.origin,sites,display,
    water:{rivers:[],ponds:[],...water},grid:height?.grid,terrain};
  if(!board.grid&&height?.points?.length){
    // 格子を持たない演習場はゲームと同じ補間。見本用に1セルずつ外側まで採る。
    const source=fs.readFileSync(path.join(ROOT,'battle/terrain.js'),'utf8');
    const meters=vm.runInNewContext(source+'\n(x,y,d)=>groundElevation(x,y,d)*1000/GROUND_SCALE/d.meta.elevationExaggeration',{});
    const stepKm=board.cell,cols=Math.round(board.w/stepKm)+3,rows=Math.round(board.h/stepKm)+3;
    const m=Array.from({length:cols*rows},(_,i)=>meters((i%cols-1)*stepKm,(Math.floor(i/cols)-1)*stepKm,data));
    board.grid={x0:-stepKm,y0:-stepKm,stepKm,cols,rows,m};
  }
  for(const key of ['roads','bridges','opBridgeSites','brokenBridges','fords','settlements','districts'])
    board[key]=objects[key]||[];
  return board;
}
const path=require('path');
const ROOT=path.resolve(__dirname,'../..');
function loadBoard(id,file=path.join(ROOT,'data/terrain',/^field\d+$/.test(id)?'wide-fields.js':id+'.js')){
  return readBoard(file,id);
}
function sitesOf(board,plan){
  return plan.sites?Object.entries(plan.sites).map(([id,[name,x,y]])=>({id,name,x,y})):board.sites;
}

// Playwright の page.evaluate に渡す。陰影は標高格子の北西光、川幅は各断面の実寸。
function drawBoard({ board, labels=[], towns=[], id }) {
  const { el, d } = window.__geo;
  const svg = document.querySelector('#briefingView .br-svg');
  const { w, h, grid, water, terrain, cell } = board;
  const group = before => {
    const g = el('g', { 'clip-path': 'url(#br-front-board)' });
    svg.insertBefore(g, svg.querySelector(before));
    return g;
  };
  const base = group('.br-front-fill'), layer = group('.br-front-lines');
  if(grid){
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w / grid.stepKm);
    canvas.height = Math.round(h / grid.stepKm);
    const ctx = canvas.getContext('2d');
    for (let j = 0; j < canvas.height; j++) for (let i = 0; i < canvas.width; i++) {
      const x = i * grid.stepKm, y = j * grid.stepKm;
      const k = Math.round((y-grid.y0)/grid.stepKm)*grid.cols + Math.round((x-grid.x0)/grid.stepKm);
      const slope = (grid.m[k+1]-grid.m[k-1]+grid.m[k-grid.cols]-grid.m[k+grid.cols]) / (2000*grid.stepKm);
      const mountain = terrain?.cells?.[Math.floor(y/cell)*terrain.cols+Math.floor(x/cell)] === '山岳';
      ctx.fillStyle = slope > 0 ? '#c8c8c8' : '#07111f';
      ctx.globalAlpha = Math.min(.42, Math.abs(slope)*(mountain ? .85 : .45));
      ctx.fillRect(i, canvas.height-1-j, 1, 1);
    }
    el('image', { href: canvas.toDataURL(), x:0, y:-h, width:w, height:h }, base);
  }
  const exercise=id==='exercise2';
  if(exercise&&water.shallow)el('path',{d:d(water.shallow)+'Z',fill:'rgba(42,102,140,.35)'},layer);
  if(exercise&&water.deepChannel)el('path',{d:d(water.deepChannel.points),fill:'none',stroke:'#2c6f96','stroke-width':water.deepChannel.widthKm,'stroke-linecap':'round'},layer);
  if(!id&&water.sea?.length) el('path',{d:d(water.sea)+'Z',fill:'#0b2a44'},layer);
  for (const town of [...board.districts,...(board.settlements.length?board.settlements:towns)]) {
    if (town.polygon&&id==='kuwaitSouth'){
      el('path',{d:d(town.polygon)+'Z',fill:town.kind==='industrial'?'#4a4a4e':'#55524c'},base);
      el('path',{d:d(town.polygon)+'Z',fill:'none',stroke:'rgba(220,226,232,.55)',
        'stroke-width':.22,'stroke-dasharray':'.7 .5'},layer);
    } else if (town.polygon) el('path', { d:d(town.polygon)+'Z', fill:'rgba(200,200,200,.24)', stroke:'#c8c8c8',
      'stroke-width':.15, 'stroke-dasharray':'.4 .4' }, base);
    else if(Number.isFinite(town.x+town.y)) el('circle', { cx:town.x, cy:-town.y, r:.48, fill:'#e9eef3' }, layer);
  }
  for (const lake of water.ponds) el('path', { d:d(lake)+'Z', fill:exercise?'#0f3858':'#0b2a44', stroke:'#5fa4c4', 'stroke-width':.15 }, layer);
  const stroke = (pts, color, width) => el('path', { d:d(pts), fill:'none', stroke:color,
    'stroke-width':width, 'stroke-linejoin':'round', 'stroke-linecap':'round' }, layer);
  for (const r of water.rivers) {
    if(exercise||id==='kuwaitSouth'){
      const width=exercise?+((r.widths?r.widths.reduce((a,b)=>a+b,0)/r.widths.length:.45)*1.15).toFixed(2):.4;
      stroke(r.points,'#5fa4c4',width);
      continue;
    }
    for (let i=1; i<r.points.length; i++)
      stroke([r.points[i-1],r.points[i]], '#5fa4c4', r.widths?(r.widths[i-1]+r.widths[i])/2:r.widthKm||.1);
  }
  for (const road of board.roads) {
    const main = road.type === 'main';
    if(exercise)stroke(road.points,main?'#b8a98a':'#7d7460',main?.28:.18);
    else stroke(road.points, main ? '#a99d82' : '#6f6858', main ? .32 : id==='kuwaitSouth'?.2:.22);
  }
  // 橋は同じ道路の切れ目を結ぶ。落橋は切れ目を残し、既存の爆破印の×を使う。
  for (const b of [...board.bridges, ...board.opBridgeSites]) {
    const [x,y] = b.at || [b.x,b.y];
    if(exercise){
      el('rect',{x:x-.45,y:-y-.25,width:.9,height:.5,fill:'#d6c7a4',stroke:'#2a2216','stroke-width':.08},layer);
      continue;
    }
    const ends = board.roads.filter(r=>r.id?.replace(/・\d+$/,'')===b.road && b.road)
      .flatMap(r=>[r.points[0],r.points.at(-1)]).filter(([u,v])=>Math.hypot(u-x,v-y)<1);
    if (ends.length) stroke([ends[0],[x,y],ends[1] || [2*x-ends[0][0],2*y-ends[0][1]]], '#c9bc9a', .32).dataset.bridge=b.id;
    else el('circle',{cx:x,cy:-y,r:.2,fill:'#c9bc9a'},layer).dataset.bridge=b.id;
  }
  for (const {x,y} of board.brokenBridges) for (const s of [-1,1])
    stroke([[x-.4,y-s*.4],[x+.4,y+s*.4]], '#ffd066', .18);
  for (const {x,y,widthKm} of board.fords)
    el('circle',{cx:x,cy:-y,r:widthKm/2,fill:'#c9bc9a'},layer);
  for (const [name,x,y] of labels) {
    const t = el('text',{x,y:-y,fill:'#c9bc9a',class:'br-lbl'},layer);
    t.style.fontSize='1.15px';
    t.textContent=name;
  }
}

// 描画後の SVG を検査。▲の外接円と余白、現行の移動線と底辺、前線の端・折れを測る。
function inspectMap({slide:s,w,h,bridges=[],ends,scale,sea=[]}) {
  const svg=document.querySelector('#briefingView .br-svg');
  const sides=[...svg.querySelectorAll('.br-front-fill path')];
  const enemy={isPointInFill:q=>sides.some(p=>p.getAttribute('fill').startsWith('rgba(255,')&&p.isPointInFill(q))};
  const friend=sides.find(p=>p.getAttribute('fill').startsWith('rgba(80,165,255,'))||sides[1];
  const pts=p=>p.getAttribute('d').slice(1).replace(/Z$/,'').split('L').map(v=>v.split(',').map(Number));
  const shapes=[...svg.querySelectorAll('.br-layer .br-new path')];
  const units=shapes.filter(p=>p.hasAttribute('stroke') && p.getAttribute('fill')?.startsWith('rgba') && pts(p).length===3);
  const front=svg.querySelector('.br-front-lines g path');
  const [,,vw,vh]=svg.getAttribute('viewBox').split(' ').map(Number);
  const box=svg.getBoundingClientRect(), k=scale??Math.max(vw*box.height/box.width,vh)/80;
  const boundaries=[...svg.querySelectorAll('.br-front-lines > g > path:first-child')].map(pts);
  const clip=svg.querySelector('#br-front-board path');
  const border=clip?pts(clip):[[0,0],[w,0],[w,-h],[0,-h]];
  const edge=([x,y])=>border.some(([a,b],i)=>{
    const [u,v]=border[(i+1)%border.length],dx=u-a,dy=v-b;
    const t=Math.min(1,Math.max(0,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1)));
    return Math.hypot(x-a-t*dx,y-b-t*dy)<.001;
  });
  const touches=([x,y],side)=>({east:x===w,west:x===0,north:y===-h,south:y===0})[side];
  for (const id of bridges) {
    if (!svg.querySelector('[data-bridge="'+id+'"]')) throw Error('橋が不足 '+id);
  }
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
  const outside=([x,y])=>!Number.isFinite(x+y)||x<0||x>w||y>0||y< -h||
    (clip&&!clip.isPointInFill(new DOMPoint(x,y))&&!edge([x,y]));
  const report={code:s.code,fronts:svg.querySelectorAll('.br-front-lines > g').length,triangles:units.length,triangleErrors:0,arrows:0,arrowErrors:0,frontErrors:0,maxTurn:0,overlap:[],outside:{triangles:0,arrows:0,fronts:0},endErrors:0,turnErrors:0};
  const water=new Path2D(sea.length?'M'+sea.map(([x,y])=>[x,-y]).join('L')+'Z':'');
  const ctx=document.createElement('canvas').getContext('2d');
  report.sea=[];
  report.badArrows=[];
  const bases=[];
  for (const u of units) {
    const [tip,a,b]=pts(u), base=mid(a,b);
    const c=[(tip[0]+a[0]+b[0])/3,(tip[1]+a[1]+b[1])/3];
    const side=u.getAttribute('stroke')==='#ff8f7e'?enemy:friend;
    const r=distance(a,b)/2*1.155+1.2*k-0.01; // 配置の 0.01 km 丸めを許容
    bases.push({base,c});
    const out=[tip,a,b].some(outside);
    if(out) report.outside.triangles++;
    if (out || !side.isPointInFill(new DOMPoint(...c)) || c[0]<r || c[0]>w-r || -c[1]<r || -c[1]>h-r ||
        boundaries.some(boundary=>boundary.slice(1).some(([x,y],i)=>{
          const [u,v]=boundary[i], dx=x-u,dy=y-v;
          const t=Math.min(1,Math.max(0,((c[0]-u)*dx+(c[1]-v)*dy)/(dx*dx+dy*dy)));
          return distance(c,[u+dx*t,v+dy*t])<r;
        }))) report.triangleErrors++;
  }
  const arrows=(s.items||[]).filter(it=>it.type==='arrow');
  const paths=shapes.filter(p=>p.getAttribute('stroke-linecap')==='butt');
  const expected=__p.brCollectFrontUnits(s.items||[],arrows).length+
    arrows.filter(a=>a.team!=='e'&&a.kind!=='enemy').length;
  if(units.length!==expected || paths.length!==arrows.length || !s.frontLine?.length || !front) throw Error('描画数が不一致 '+s.code);
  for (const [i,path] of paths.entries()) {
    report.arrows++;
    const P=pts(path), a=P.at(-2), b=P.at(-1);
    let out=P.some(outside),bad=false;
    if (arrows[i].team!=='e' && arrows[i].kind!=='enemy') {
      const hit=bases.find(({c})=>distance(c,b)<.01);
      const straight=Math.min(5.5*k,distance(P[0],b)*.6);
      bad ||= distance(a,b)<straight-.01;
      bad ||= !hit || Math.abs(distance(a,hit.base)+distance(hit.base,b)-distance(a,b))>.0001;
    } else {
      const head=pts(path.nextElementSibling);
      out ||= head.some(outside);
      bad ||= head.some(q=>!enemy.isPointInFill(new DOMPoint(...q)));
    }
    if(out) report.outside.arrows++;
    if(out||bad){report.arrowErrors++;report.badArrows.push(arrows[i].name);}
    if(sea.length&&!arrows[i].name?.endsWith('艦')){
      const n=Math.ceil(path.getTotalLength()*20);
      for(let j=0;j<=n;j++){
        const q=path.getPointAtLength(j/20);
        if(ctx.isPointInPath(water,q.x,q.y)){report.sea.push([arrows[i].name,q.x,q.y]);break;}
      }
    }
  }
  for (const path of svg.querySelectorAll('.br-front-lines > g > path:first-child')) {
    const P=pts(path);
    if(P.some(outside)) report.outside.fronts++;
    if (path===front && (ends
      ? !touches(P[0],ends[0]) || !touches(P.at(-1),ends[1])
      : !edge(P[0]) || !edge(P.at(-1)))) report.endErrors++;
    for(let i=2;i<P.length;i++) {
      const [a,b,c]=P.slice(i-2,i+1);
      const angle=Math.atan2(c[1]-b[1],c[0]-b[0])-Math.atan2(b[1]-a[1],b[0]-a[0]);
      const turn=Math.acos(Math.cos(angle))*180/Math.PI;
      report.maxTurn=Math.max(report.maxTurn,turn);
      if(turn>15) report.turnErrors++;
    }
  }
  for(const tooth of svg.querySelectorAll('.br-front-lines path[fill]:not([fill="none"])'))
    if(pts(tooth).some(outside)) report.outside.fronts++;
  report.frontErrors=report.outside.fronts+report.endErrors+report.turnErrors;
  const texts=[...svg.querySelectorAll('text')].filter(t=>t.getBoundingClientRect().width);
  texts.forEach((t,i)=>{
    const a=t.getBoundingClientRect();
    for(const other of texts.slice(i+1)){
      const b=other.getBoundingClientRect();
      if(a.left<b.right && b.left<a.right && a.top<b.bottom && b.top<a.bottom) report.overlap.push([t.textContent,other.textContent]);
    }
  });
  return report;
}

function saveAudit(out,audit){
  fs.writeFileSync(path.join(out,'audit.json'),JSON.stringify(audit,null,2));
  console.table(audit,['code','triangleErrors','arrowErrors','frontErrors']);
  if(!audit.length || audit.some(r=>r.triangleErrors || r.arrowErrors || r.frontErrors || r.overlap.length ||
      r.outsideText?.length || r.sea?.length || Object.values(r.outside).some(Boolean) ||
      r.sites?.some(([,km])=>km>.001) || r.clearanceKm?.some(([,km])=>km<=0)))
    throw Error('作戦図の検査に失敗');
}

function preparePreview(OUT,id){
  let p = fs.readFileSync(path.join(ROOT, 'prep.js'), 'utf8');
  // 見本では矢印の終点を次の枚と共通の▲重心に合わせる。
  p = p.replace('at[0]-dir[0]*r*.57,at[1]-dir[1]*r*.57', 'at[0],at[1]');
  if(id==='exercise2')p=p.replace("'stroke-width':.55*brK,'stroke-linejoin':'round'","'stroke-width':+(r*.25).toFixed(3),'stroke-linejoin':'round'");
  const i = p.lastIndexOf('})();');
  p = p.slice(0, i) + "window.__p={OPS,brDrawFrontItems,brCollectFrontUnits,brForceMarkup,open:id=>{sortieOp=id;briefingSlide=0;briefingStage=0;briefingPinned=false;briefingOpId=null;show('briefing');},slide:i=>{briefingSlide=i;updateBriefingSlide();}};\n" + p.slice(i);
  fs.writeFileSync(path.join(OUT, 'prep-x.js'), p);
  const h = '<meta charset="utf-8"><base href="file://' + ROOT + '/">' +
    fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
      .replace('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', 'node_modules/three/build/three.min.js')
      .replaceAll('https://cdn.jsdelivr.net/npm/three@0.128.0/', 'node_modules/three/')
      .replace('<script src="prep.js"></script>', '<script src="file://' + path.join(OUT, 'prep-x.js') + '"></script>');
  // 俯瞰の地名と第2節の名札だけ。縁幅は字の大きさに比例させる。
  const labels = id === 'baghdad' ? '.br-svg text' : '.x-base text.br-lbl';
  const contrast = `<style>
    #briefingView ${labels} {
      paint-order:stroke; stroke:#020710; stroke-linejoin:round; stroke-width:.42em !important;
    }
    #briefingView ${labels}[fill="#e9eef3"] { fill:#fff }
    #briefingView ${labels}[fill="#5f8fae"] { fill:#98cde9 }
    #briefingView ${labels}[fill="#bda57e"], #briefingView ${labels}[fill="#c9bc9a"] { fill:#efdab0 }
    #briefingView ${labels}[fill="#ff8f7e"] { fill:#ffafa1 }
    #briefingView ${labels}[fill="#8bdfff"] { fill:#b2edff }
    #briefingView ${labels}[fill="#8fe8c0"] { fill:#affada }
  </style>`;
  fs.writeFileSync(path.join(OUT, 'index-x.html'), contrast + h);
}

module.exports={readBoard,loadBoard,sitesOf,drawBoard,inspectMap,saveAudit,preparePreview};

// 作戦図だけを全コマ描く。入力は prep.js と同じ slides / groups、任意で仮拠点 sites。
async function preview({id,plan,out,places,file}){
  const board=loadBoard(id,file),{w,h}=board,sites=sitesOf(board,plan);
  const checks=places?require('./site-check.cjs').checkSites(board,sites,places):[];
  const towns=[...new Map(checks.filter(r=>r.node).map(r=>[r.node,r.town])).values()];
  if(board.origin&&!board.settlements.length&&!towns.length&&sites.length) throw Error('町未生成。OSM地名表を指定');
  const at=p=>{
    if(typeof p!=='string') return p;
    const site=sites.find(q=>q.id===p);
    if(!site) throw Error('不明な拠点 '+p);
    return [site.x,site.y];
  };
  const slides=[],groups=[];
  for(const part of [plan,plan.midop].filter(Boolean)){
    const offset=slides.length;
    for(const s of part.slides) slides.push({...s,frontLine:s.frontLine?.map(at),
      pocketLine:s.pocketLine?.map(at),lines:s.lines?.map(line=>line.map(at)),items:(s.items||[]).map(it=>({...it,
      at:at(it.at),pts:it.pts?.map(at),kind:it.team==='e'&&it.type==='arrow'?'enemy':it.kind}))});
    for(const g of part.groups||part.slides.map((s,i)=>({...s,subs:[i]})))
      groups.push({...g,subs:g.subs.map(i=>i+offset)});
  }
  const frames=groups.flatMap((g,gi)=>g.subs.map((i,k)=>({gi,k,i})));
  if(frames.length!==slides.length||new Set(frames.map(f=>f.i)).size!==slides.length) throw Error('段階に欠落または重複');
  fs.mkdirSync(out,{recursive:true});
  preparePreview(out);
  const browser=await require('playwright').chromium.launch();
  try{
    const page=await browser.newPage({viewport:{width:1600,height:900}});
    const errors=[],audit=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('https://**/*',r=>r.abort());
    await page.goto('file://'+path.join(out,'index-x.html'));
    await page.addStyleTag({content:'.br-new{animation:none!important}'});
    const briefing={...plan,slides,groups,overview:null,midop:null,mapStyle:'front',
      map:{...plan.map,viewBox:[0,-h,w,h],roads:[]}};
    await page.evaluate(({w,h,sites,briefing,id,display})=>{
      window.__geo={
        el(tag,attrs,parent){
          const e=document.createElementNS('http://www.w3.org/2000/svg',tag);
          for(const key in attrs) e.setAttribute(key,attrs[key]);
          parent?.appendChild(e);
          return e;
        },
        d:pts=>'M'+pts.map(([x,y])=>x+','+(-y)).join('L')
      };
      WOS_TERRAIN.__sample={meta:{widthKm:w,heightKm:h},sites,display};
      __p.OPS.push({id:'__sample',ground:'__sample',name:id,start:briefing.start||'00:00',date:briefing.date||'仮',briefing});
      __p.open('__sample');
    },{w,h,sites,briefing,id,display:board.display});
    await page.evaluate(drawBoard,{board,towns});
    for(const {gi,k,i} of frames){
      await page.evaluate(async({gi,k})=>{
        if(!WOS_MENU.showBriefingStage(gi,k)) throw Error('段階なし '+gi+','+k);
        await document.fonts.ready;
        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      },{gi,k});
      audit.push(await page.evaluate(inspectMap,{slide:slides[i],w,h}));
      await page.screenshot({path:path.join(out,String(i+1).padStart(2,'0')+'.png')});
    }
    if(errors.length) throw Error(errors.join('\n'));
    saveAudit(out,audit);
  }finally{await browser.close();}
}
module.exports.preview=preview;
