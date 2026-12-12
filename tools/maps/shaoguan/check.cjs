/* 盤 shaoguan（作業票1・2・3）の検査。tools/terrain-check.cjs の架橋・塗り・橋の検査と、川・浅瀬の通行、
   道路・橋・落ちた橋・山崩れ（作業票3）をゲームの判定で調べる（Node VM、ブラウザなし）。
   実行（リポジトリのルートで）: node tools/maps/shaoguan/check.cjs */
const {createContext,checkTerrain}=require('../../terrain-check.cjs');
const c=createContext();
c.run(c.read('data/terrain/shaoguan.js'));
const r=checkTerrain(c,'shaoguan',undefined,{sections:['bridges','engineering','coverage'],pairs:[]});
for(const row of r.rows)console.log(row.status,row.check,row.count);
const pass=c.run(`(()=>{
 const d=WOS_TERRAIN.shaoguan;op={ground:'shaoguan'};groundTerrainId=null;rebuildGroundRuleSet();
 const out={center:{},ford:[],cells:{}};
 for(const river of d.water.rivers){
  let blocked=0,n=0;
  for(let i=0;i<river.points.length;i++){const [x,y]=river.points[i];if(x<.2||y<.2||x>79.8||y>79.8)continue;
   if(d.objects.fords.some(f=>Math.hypot(x-f.x,y-f.y)<1)||d.objects.bridges.some(b=>b.river===river.id&&Math.hypot(x-b.x,y-b.y)<.9))continue;n++;if(!groundPass(x,y,"vehicle"))blocked++;}
  out.center[river.id]={points:n,vehicleBlocked:blocked,infantryFactor:groundRiverFactor(...river.points[Math.floor(river.points.length/2)],'infantry')};
 }
 for(const f of d.objects.fords)out.ford.push({id:f.id,vehicle:groundPass(f.x,f.y,'vehicle'),factor:groundRiverFactor(f.x,f.y,'vehicle')});
 for(const k of d.terrain.cells)out.cells[k]=(out.cells[k]||0)+1;
 return out;
})()`);
console.log(JSON.stringify(pass,null,1));
// 作業票3: 道路・橋・落ちた橋・山崩れ。
const roads=c.run(`(()=>{
 const d=WOS_TERRAIN.shaoguan;op={ground:'shaoguan'};groundTerrainId=null;rebuildGroundRuleSet();groundBridges=[];
 const o=d.objects,main=['wujiang','zhenjiang','beijiang'],rows=[];
 const add=(check,bad,count,detail)=>rows.push({check,status:bad?'不合格':'合格',bad,count,detail});
 const seg=(a,b,p,q)=>{const d1=(b[0]-a[0])*(q[1]-p[1])-(b[1]-a[1])*(q[0]-p[0]);if(!d1)return null;
  const t=((p[0]-a[0])*(q[1]-p[1])-(p[1]-a[1])*(q[0]-p[0]))/d1,u=((p[0]-a[0])*(b[1]-a[1])-(p[1]-a[1])*(b[0]-a[0]))/d1;
  return t>=0&&t<=1&&u>=0&&u<=1?[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]:null;};
 // 1. 道路の上は車両が通れる（0.05 km ごと）。
 let n=0;const blocked=[];
 for(const r of o.roads)for(let i=1;i<r.points.length;i++){const a=r.points[i-1],b=r.points[i],L=Math.hypot(b[0]-a[0],b[1]-a[1]),k=Math.max(1,Math.ceil(L/.05));
  for(let j=0;j<=k;j++){const x=Math.max(.001,Math.min(79.999,a[0]+(b[0]-a[0])*j/k)),y=Math.max(.001,Math.min(79.999,a[1]+(b[1]-a[1])*j/k));n++;if(!groundPass(x,y,'vehicle'))blocked.push([r.id,+x.toFixed(3),+y.toFixed(3)]);}}
 add('道路の上を車両が通れる',blocked.length,n,blocked.slice(0,8));
 // 2. 三川を渡る道路は静的な橋（B3）の所だけ。支流は橋の所だけ。
 const wrong=[];
 for(const river of d.water.rivers)for(const r of o.roads)for(let i=1;i<r.points.length;i++)for(let j=1;j<river.points.length;j++){
  const h=seg(r.points[i-1],r.points[i],river.points[j-1],river.points[j]);if(!h)continue;
  if(!o.bridges.some(b=>b.river===river.id&&Math.hypot(h[0]-b.x,h[1]-b.y)<.15))wrong.push([r.id,river.id,+h[0].toFixed(2),+h[1].toFixed(2)]);}
 add('川を渡る道路は橋の所だけ',wrong.length,o.bridges.length,wrong);
 // 3. 静的な橋の中心は車両が通れる。
 const sb=o.bridges.filter(b=>!groundPass(b.x,b.y,'vehicle'));add('静的な橋を車両が通れる',sb.length,o.bridges.length,sb.map(b=>b.id));
 // 4. 落ちた橋: 川の中心は車両が通れず、渡っていた道路の端は川の判定の外。
 const down=o.brokenBridges.filter(b=>groundPass(b.x,b.y,'vehicle'));add('落ちた橋の所は車両が通れない',down.length,o.brokenBridges.length,down.map(b=>b.id));
 // 5. 爆破できる橋（op.groundBridges の候補）: 置く前は通れず、置くと通れ、落とすとまた通れない。
 const ops=[];
 for(const s of o.opBridgeSites){
  const before=groundPass(s.at[0],s.at[1],'vehicle');
  op={ground:'shaoguan',groundBridges:[{id:s.id,at:s.at,label:s.name}]};groundBridges=[];groundOpBridgesInit();
  const b=groundBridges[0],ok=!!b,after=groundPass(s.at[0],s.at[1],'vehicle'),banks=ok&&b.banks.every(p=>groundPass(groundMapX(p.x),groundMapY(p.z),'vehicle'));
  groundBridgeDown(s.id);const dropped=groundPass(s.at[0],s.at[1],'vehicle');
  ops.push({id:s.id,before,after,banks,dropped,spanKm:ok?+(b.halfSpanKm*2).toFixed(3):null});
 }
 op={ground:'shaoguan'};groundBridges=[];
 add('爆破できる橋（置く前×・置いて○・両岸○・落として×）',ops.filter(s=>s.before||!s.after||!s.banks||s.dropped).length,ops.length,ops);
 // 6. 山崩れ: 中心は山岳のセル、道路は崩れた所を通らない。
 const cellAt=(x,y)=>d.terrain.cells[Math.floor(y/d.meta.cellKm)*d.terrain.cols+Math.floor(x/d.meta.cellKm)];
 const slides=o.landslides.map(s=>({id:s.id,cell:cellAt(s.x,s.y),road:o.roads.some(r=>r.points.some(p=>groundInside(p[0],p[1],s.polygon))),
  near:+Math.min(...o.roads.map(r=>groundDistance(s.x,s.y,r.points))).toFixed(3)}));
 add('山崩れは山岳で、道路が通らない',slides.filter(s=>s.cell!=='山岳'||s.road||s.near<.15).length,slides.length,slides);
 return rows;
})()`);
for(const row of roads)console.log(row.status,row.check,row.count,JSON.stringify(row.detail));
const bad=Object.values(pass.center).filter(v=>v.vehicleBlocked<v.points).length+pass.ford.filter(f=>!f.vehicle).length+r.summary.不合格+roads.filter(x=>x.bad).length;
console.log(bad?'不合格 '+bad:'合格');
process.exit(bad?1:0);
