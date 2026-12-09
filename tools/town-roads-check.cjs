/* 町の道の点検（docs/town-roads.md 7.3）: 地区ごとの行き先のない行き止まり（地区の端・水際・地区の中に分ける）、0.2 km 未満の道、公園の数、木の数と冠の割合（%）。
   ゲームのファイルは変えず、手元の配信の途中で battle/terrain.js の townLayouts を外へ出して数える。
   実行: node tools/town-roads-check.cjs [作戦 id] [盤 id]（既定 gulfWar3 / 作戦の盤）。ブラウザを使うので、ほかのブラウザのテストと同時に回さない */
const http=require('http'),fs=require('fs'),path=require('path');
const ROOT=path.resolve(__dirname,'..'),OP=process.argv[2]||'gulfWar3',BOARD=process.argv[3],{chromium}=require(ROOT+'/node_modules/playwright');
if(BOARD&&!/^[a-zA-Z0-9]+$/.test(BOARD))throw new Error('Invalid board id');
const THREE_DIR=path.dirname(require.resolve(ROOT+'/node_modules/three/package.json'));
const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';const f=path.join(ROOT,p);if(!fs.existsSync(f)){console.log('404',p);r.writeHead(404);return r.end();}
 let body=fs.readFileSync(f);if(p==='/battle/terrain.js'){body=body.toString().replace('const townLayouts=groundPlanTowns(d,buildingFoot,buildingHeights);','const townLayouts=window.__TL=groundPlanTowns(d,buildingFoot,buildingHeights);');}
 if(BOARD&&p==='/index.html'&&!body.includes('data/terrain/'+BOARD+'.js'))body=body.toString().replace(
  '<script src="data/terrain/kuwaitSouth.js"></script>', '$&<script src="data/terrain/'+BOARD+'.js"></script>');
 r.writeHead(200,{'content-type':(p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'text/html')+'; charset=utf-8'});r.end(body);}).listen(8765);
(async()=>{const b=await chromium.launch(),page=await b.newPage({viewport:{width:1280,height:800}});const errs=[];page.on('pageerror',e=>errs.push(e.message));
await page.route(/cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net/,route=>{const u=route.request().url();const rel=u.includes('cdnjs')?'build/three.min.js':u.split('three@0.128.0/')[1];route.fulfill({path:path.join(THREE_DIR,rel),contentType:'text/javascript'});});
await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.fulfill({body:''}));
await page.goto('http://localhost:8765/index.html');await page.waitForTimeout(1200);
await page.evaluate(({op,board})=>{autoMode=false;WOS.start({op});if(talking)endTalk();setSpeed(0);if(board)groundSetup(board);},{op:OP,board:BOARD});
const out=await page.evaluate(()=>{const d=groundData(),W=d.meta.widthKm,H=d.meta.heightKm,res=[];
 const segD=(x,y,a,b)=>{const dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/l)):0;return Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy);};
 const near=(x,y,pts)=>{let m=1e9;for(let i=1;i<pts.length;i++)m=Math.min(m,segD(x,y,pts[i-1],pts[i]));return m;};
 const len=pts=>{let L=0;for(let i=1;i<pts.length;i++)L+=Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]);return L;};
 const polyArea=pts=>{if(!pts||pts.length<3)return 0;let s=0;for(let i=0,j=pts.length-1;i<pts.length;j=i++)s+=pts[j][0]*pts[i][1]-pts[i][0]*pts[j][1];return Math.abs(s)/2;};
 const PALM_R=.512; // obPalm の上から見た平均半径（scale=1 あたり）
 const all=[...window.__TL.entries()];const mapRoads=d.objects.roads.map(r=>r.points);
 for(const [spec,t] of all){if(spec.sceneryOnly)continue;const id=spec.site||spec.id,own=t.roads.filter(r=>!r.map),others=[...all.flatMap(([,u])=>u.roads.map(r=>r.pts)),...mapRoads];
  const bld=[...t.buildings,...t.facilities].map(p=>p.b);let stubs=[],short=0,short250=0,shortList=[];
  for(const r of own){const L=len(r.pts);if(L<.25)short250++;if(L<.2){short++;if(shortList.length<4)shortList.push([+r.pts[0][0].toFixed(2),+r.pts[0][1].toFixed(2),r.cls,+L.toFixed(2)]);}
   const first=r.pts[0],last=r.pts.at(-1);
   if(Math.hypot(first[0]-last[0],first[1]-last[1])<1e-7)continue;
   for(const e of [first,last]){if(e[0]<.3||e[1]<.3||e[0]>W-.3||e[1]>H-.3)continue;
    const joined=others.some(p=>p!==r.pts&&near(e[0],e[1],p)<.03);if(joined)continue;
    const hasB=bld.some(b=>Math.hypot(b.x-e[0],b.y-e[1])<.15);const clip=spec.clip;const edge=clip?near(e[0],e[1],[...clip,clip[0]]):9;const wet=!groundPass(e[0],e[1],'vehicle')||[[.2,0],[-.2,0],[0,.2],[0,-.2]].some(([a,c])=>!groundPass(e[0]+a,e[1]+c,'vehicle'));stubs.push({x:+e[0].toFixed(2),y:+e[1].toFixed(2),cls:r.cls,building:hasB,edge:edge<.15,wet});}}
  const real=stubs.filter(s=>!s.building);
  const trs=t.trees||[],area=polyArea(spec.clip);
  const parts=(spec.parts||[]).map(p=>{
   const boundary=[...p.polygon,p.polygon[0]];
   const endpoints=own.flatMap(r=>[r.pts[0],r.pts.at(-1)]).filter(e=>near(...e,boundary)<.003);
   const externalLinks=[];
   const addLink=point=>{if(!externalLinks.some(q=>Math.hypot(q[0]-point[0],q[1]-point[1])<.01))externalLinks.push(point);};
   const sides=boundary.slice(1).map((b,i)=>townSegment(boundary[i],b));
   for(const road of own)for(let i=1;i<road.pts.length;i++){
    const seg=townSegment(road.pts[i-1],road.pts[i]);
    if(seg.len<1e-8)continue;
    for(const side of sides){
     const t=townCross(seg,side);
     if(t===null)continue;
     const e=[seg.A[0]+t*seg.dx,seg.A[1]+t*seg.dy];
     const a=t*seg.len<.001&&i>1?road.pts[i-2]:seg.A;
     const b=(1-t)*seg.len<.001&&i+1<road.pts.length?road.pts[i+1]:seg.B;
     if(groundInside(...a,p.polygon)!==groundInside(...b,p.polygon))addLink(e);
    }
    if(i===1&&groundInside(...seg.A,p.polygon)&&mapRoads.some(pts=>near(...seg.A,pts)<.001))addLink(seg.A);
    if(i===road.pts.length-1&&groundInside(...seg.B,p.polygon)&&mapRoads.some(pts=>near(...seg.B,pts)<.001))addLink(seg.B);
   }
   const buildings=t.buildings.filter(({b})=>groundInside(b.x,b.y,p.polygon)).length;
   const innerRoads=own.filter(r=>r.pts.some(e=>groundInside(...e,p.polygon)&&near(...e,boundary)>.035)).length;
   return {area:+polyArea(p.polygon).toFixed(2),buildings,innerRoads,boundaryEndpoints:endpoints.length,externalLinks:externalLinks.length};
  });
  const canopy=trs.reduce((s,tr)=>{const r=tr.kind==='palm'?tr.s*PALM_R:tr.s;return s+Math.PI*r*r;},0);
  res.push({parts,atEdge:real.filter(s=>s.edge).length,atWater:real.filter(s=>!s.edge&&s.wet).length,inner:real.filter(s=>!s.edge&&!s.wet).length,innerSamples:real.filter(s=>!s.edge&&!s.wet).slice(0,3).map(s=>`${s.x},${s.y}`),id,ind:!!spec.industrial,roads:own.length,km:+own.reduce((s,r)=>s+len(r.pts),0).toFixed(1),deadEnds:stubs.length,stubsNoBuilding:real.length,stubSamples:real.slice(0,4).map(s=>`${s.x},${s.y}(${s.cls})`),shortUnder200m:short,short250,shortSamples:shortList,buildings:t.buildings.length,depot:t.compound?t.facilities.length:0,parks:(t.parks||[]).length,trees:trs.length,canopyPct:area?+(canopy/area*100).toFixed(1):0});}
 return res;});
console.table(out.map(o=>({id:o.id,ind:o.ind,roads:o.roads,km:o.km,dead:o.deadEnds,stub:o.stubsNoBuilding,edge:o.atEdge,water:o.atWater,inner:o.inner,short:o.shortUnder200m,short250:o.short250,bld:o.buildings,depot:o.depot,parks:o.parks,trees:o.trees,'canopy%':o.canopyPct})));
for(const o of out){
 if(o.inner)console.log(o.id,'中の例',o.innerSamples.join(' '));
 if(o.parts.length)console.log(o.id,'地区内の型',JSON.stringify(o.parts));
}
console.log('errors',errs.slice(0,3));await b.close();srv.close();if(errs.length)process.exitCode=1;})().catch(e=>{console.error(e);process.exit(1);});
