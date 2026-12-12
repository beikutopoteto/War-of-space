/* 盤 shaoguan（作業票1・2）の検査。tools/terrain-check.cjs の架橋・塗りの検査と、川・浅瀬の通行をゲームの判定で調べる（Node VM、ブラウザなし）。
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
  for(let i=0;i<river.points.length;i++){const [x,y]=river.points[i];if(x<.2||y<.2||x>79.8||y>79.8)continue;n++;
   if(d.objects.fords.some(f=>Math.hypot(x-f.x,y-f.y)<1))continue;if(!groundPass(x,y,'vehicle'))blocked++;}
  out.center[river.id]={points:n,vehicleBlocked:blocked,infantryFactor:groundRiverFactor(...river.points[Math.floor(river.points.length/2)],'infantry')};
 }
 for(const f of d.objects.fords)out.ford.push({id:f.id,vehicle:groundPass(f.x,f.y,'vehicle'),factor:groundRiverFactor(f.x,f.y,'vehicle')});
 for(const k of d.terrain.cells)out.cells[k]=(out.cells[k]||0)+1;
 return out;
})()`);
console.log(JSON.stringify(pass,null,1));
const bad=Object.values(pass.center).filter(v=>v.vehicleBlocked<v.points*.95).length+pass.ford.filter(f=>!f.vehicle).length+r.summary.不合格;
console.log(bad?'不合格 '+bad:'合格');
process.exit(bad?1:0);
