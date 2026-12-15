/* 地上演習の盤。見本 ground-b.html と同じ地形・水系・高度を使う。座標は 1 km = 4 戦闘単位。 */
const GROUND_SCALE=4;
function groundBandHeight(band){
  const rules=groundRuleSet();
  return band==='cruise'?rules.wasFlight.heightKm*GROUND_SCALE:rules.bands.heights[band||'ground']||0;
}
function groundAirTarget(f){return f.groundKind!=='drone'&&(f.band==='low'||f.band==='high');}
function groundWasCruising(f){return f.groundKind==='was'&&(f.band==='cruise'||f.band==='ground'&&f.bandTo==='cruise');}
function groundWasFlying(f){return f.groundKind==='was'&&(groundWasCruising(f)||groundAirTarget(f));}
function groundAATargetable(f){return groundAirTarget(f)||groundWasCruising(f)||f.groundKind==='drone';}
const GROUND_MIN_VIEW=7;   // カメラが寄れる最も近い距離（地上。約1.7km。ユーザー決定 2026-11-18「もう少し大きく」で10から。前は宇宙と同じ35）
let groundBoard=null, groundWaterMaterial=null;
let groundTerrainId=null, groundDimensionCache=null;
// setup の明示IDを優先。setup前のNode確認等では作戦、最後に旧演習を使う。
function groundData(){ return WOS_TERRAIN[groundTerrainId||(typeof op!=='undefined'&&op.ground)||'exercise2']; }
// 仮の性能上限。距離の尺度（4 world/km）とデータの物体密度は変えない。
const GROUND_MESH_MAX_SEGMENTS=512, GROUND_TEXTURE_MAX_SIZE=2048;
const groundLight=()=>typeof WOS_LIGHT!=='undefined'&&WOS_LIGHT;
function groundDimensions(){
  const d=groundData(),widthKm=d.meta.widthKm,heightKm=d.meta.heightKm,light=groundLight();
  if(groundDimensionCache?.data===d&&groundDimensionCache.widthKm===widthKm&&groundDimensionCache.heightKm===heightKm&&groundDimensionCache.light===light)return groundDimensionCache;
  const widthWorld=widthKm*GROUND_SCALE,heightWorld=heightKm*GROUND_SCALE;
  const spacing=Math.max(1,2**Math.ceil(Math.log2(Math.max(widthWorld,heightWorld)/GROUND_MESH_MAX_SEGMENTS)));
  const segmentsX=Math.max(1,Math.ceil(widthWorld/spacing)),segmentsZ=Math.max(1,Math.ceil(heightWorld/spacing));
  const textureScale=Math.min(light?12:24,(light?GROUND_TEXTURE_MAX_SIZE/2:GROUND_TEXTURE_MAX_SIZE)/Math.max(widthKm,heightKm));
  const mesh=Object.freeze({originX:-widthWorld/2,originZ:-heightWorld/2,stepX:widthWorld/segmentsX,stepZ:heightWorld/segmentsZ,segmentsX,segmentsZ,verticesX:segmentsX+1,verticesZ:segmentsZ+1});
  return groundDimensionCache=Object.freeze({data:d,light,widthKm,heightKm,widthWorld,heightWorld,halfWidthWorld:widthWorld/2,halfHeightWorld:heightWorld/2,halfWidthKm:widthKm/2,halfHeightKm:heightKm/2,
    minX:-widthWorld/2,maxX:widthWorld/2,minZ:-heightWorld/2,maxZ:heightWorld/2,mesh,
    texture:Object.freeze({scale:textureScale,width:Math.ceil(widthKm*textureScale),height:Math.ceil(heightKm*textureScale)})});
}
function groundMeshGrid(){ return groundDimensions().mesh; }
function groundMapX(worldX){ return worldX/GROUND_SCALE+groundDimensions().halfWidthKm; }
function groundMapY(worldZ){ return groundDimensions().halfHeightKm-worldZ/GROUND_SCALE; }
function groundWorldX(mapX){ return (mapX-groundDimensions().halfWidthKm)*GROUND_SCALE; }
function groundWorldZ(mapY){ return (groundDimensions().halfHeightKm-mapY)*GROUND_SCALE; }
// 作戦のkm表記を、既存の艦隊生成が読む形へ直す唯一の入口。旧表記はそのまま使える。
// 小隊の数（docs/spec.md「地上の部隊編成」）: 作戦のデータ・台本の部隊（km表記）で指定（platoons）がなければ4（満員の中隊。ユーザー決定 2026-11-18）。編成から出撃する中隊は編成の数。
// 旧表記（km表記でない）はそのまま返し、小隊の数がなければ groundInitUnit で1になる
const groundSpecPlatoons=u=>({groundPlatoons:window.WOS_GROUND_RULES.unitTypes[u.kind]?.maxPlatoons===1?1:u.groundPlatoons??u.platoons??4});
function groundUnitSpec(u){
  if(!u.at)return u;
  const {kind,at,...rest}=u;
  return {type:'cv',n:1,scale:.3,alt:0,...rest,...groundSpecPlatoons(u),groundKind:kind,band:u.band||'ground',
    pos:[groundWorldX(at[0]),groundWorldZ(at[1])],
    ...(u.groundCargo?{groundCargo:u.groundCargo.map(groundUnitSpec)}:{})};
}
// 編成は位置を持たない。出撃する中隊を作戦の枠または拠点周辺へ置く。
function groundSortieForces(operation,value,battalionIds){
  const config=operation.groundSortie;
  if(!config)throw new Error(operation.id+': groundSortie がありません');
  const {org,fleets:units,load}=window.WOS_GROUND_ORG.sortie(value,operation,battalionIds);
  if(config.slots){
    if(!config.slots.length)throw new Error('groundSortie.slots が空です');
    return {org,load,fleets:units.map((f,i)=>{const slot=config.slots[i%config.slots.length];
      return groundUnitSpec({...f,kind:f.groundKind,at:[slot[0]+Math.floor(i/config.slots.length)*.6,slot[1]]});})};
  }
  const center=groundData().sites.find(s=>s.id===config.site),radius=config.radiusKm;
  if(!center||!Number.isFinite(radius)||radius<=0)throw new Error('groundSortie の拠点・半径が不正です');
  const spacing=1.5,limit=Math.ceil(radius*2/spacing),points=[]; // 間隔1.5km、最大半径2倍（仮）
  for(let y=-limit;y<=limit;y++)for(let x=-limit;x<=limit;x++){
    const distance=Math.hypot(x,y)*spacing;
    if(distance<=radius*2)points.push({at:[center.x+x*spacing,center.y+y*spacing],distance});
  }
  points.sort((a,b)=>a.distance-b.distance||a.at[1]-b.at[1]||a.at[0]-b.at[0]);
  const used=new Set();
  const fleets=units.map(f=>{
    const moveKind=groundMoveKind(f),air=moveKind==='air';let slot;
    const valid=p=>!used.has(p)&&groundPass(...p.at,moveKind,false)&&(air||groundData().water.rivers.every(r=>{
      const river=groundRiverAt(...p.at,r);return river.dist>=river.width/2+.12;
    }));
    for(let reach=radius;!slot;reach=Math.min(radius*2,reach+1)){
      slot=points.find(p=>p.distance<=reach&&valid(p));
      if(reach===radius*2)break;
    }
    if(!slot)throw new Error(operation.id+': '+f.name+' の出撃地点が半径'+radius*2+'km以内にありません');
    used.add(slot);return groundUnitSpec({...f,kind:f.groundKind,at:slot.at});
  });
  return {org,fleets,load};
}
// 宇宙の部隊選択も従来どおり返す。state.js に地上用の分かれ目を増やさない。
function groundResolveForces(operation,cfg){
  const sortie=operation.ground&&!operation.groundDrill&&operation.forces!=='fixed'&&!(cfg?.fleets?.length)?groundSortieForces(operation,cfg?.groundOrg,cfg?.groundBattalions):null;
  let spec=operation.groundDrill?operation.quick:sortie?sortie.fleets:cfg?.fleets?.length?cfg.fleets:operation.quick;
  // 既存の段階指定なしの演習は最大。自編成の通常出撃だけ保存済みの研究を使う。
  const research=cfg?.groundResearch;
  if(sortie&&research&&(operation.stage!=null||operation.chapter)&&cfg?.groundStage==null&&cfg?.stage==null){
    spec=spec.map(f=>({...f,groundTechStage:research[f.groundKind]}));
  }
  return {fleets:operation.ground?spec.map(groundUnitSpec):spec,
    enemies:operation.ground?operation.enemies.map(groundUnitSpec):operation.enemies,
    org:sortie?.org||(operation.ground&&cfg?.quickOrg?'quick':null),supplyPenalty:sortie?.load.penaltyPercent??0};
}
function groundSetupCoordinates(){
  if(op.view?.targetKm)op.view.target=op.view.targetKm.map((v,i)=>i?groundWorldZ(v):groundWorldX(v));
  const guide=op.groundTutorial?.ground;
  const d=guide?WOS_TERRAIN[guide]:groundData();
  for(const row of op.tutorial||[])for(const mark of row.marks||[])if(mark.at)
    mark.pos=[(mark.at[0]-d.meta.widthKm/2)*GROUND_SCALE,(d.meta.heightKm/2-mark.at[1])*GROUND_SCALE];
}
function forestBandWidth(b,y){const t=Math.max(0,Math.min(1,(y-b.yMin)/(b.fadeStartYKm-b.yMin)));return b.bankMaxSouthKm+(b.bankMaxNorthKm-b.bankMaxSouthKm)*t}
function groundForestSampler(d,random){
 const spec=d.objects.forest,inside=groundInside;
 function bankCandidate(){
  if(!spec.bands?.length)return null;
  const band=spec.bands[Math.floor(random()*spec.bands.length)],river=d.water.rivers.find(r=>r.id===band.river),i=Math.floor(random()*(river.points.length-1)),a=river.points[i],b=river.points[i+1],t=random(),cx=a[0]+(b[0]-a[0])*t,cy=a[1]+(b[1]-a[1])*t;
  if(cy<band.yMin||cy>band.yMax||cy>spec.terraceMaxYKm)return null;
  const fade=Math.max(0,Math.min(1,(cy-band.yMin)/(band.fadeStartYKm-band.yMin)));if(random()>.18+.82*fade)return null;
  const gap=(Math.sin((cy/band.gapPeriodKm)*Math.PI*2+band.gapFraction*7)+1)/2;if(gap<band.gapFraction)return null;
  const width=forestBandWidth(band,cy),distance=band.bankMinKm+random()*Math.max(0,width-band.bankMinKm),side=random()<.5?-1:1,dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
  return {x:cx-side*dy/len*distance,y:cy+side*dx/len*distance,zone:'bank'};
 }
 return (count,treeCount)=>{
  // Optional sources use only their declared lines/polygons. Old maps keep their seeded river placement.
  if(!spec.windbreaks&&!spec.islands)return bankCandidate();
  const source=(count+.5)/treeCount;
  if(source<(spec.windbreakShare||0)){
   const row=spec.windbreaks[Math.floor(random()*spec.windbreaks.length)],i=Math.floor(random()*(row.points.length-1)),a=row.points[i],b=row.points[i+1],t=random(),side=(random()-.5)*row.widthKm,dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
   return {x:a[0]+dx*t-dy/len*side,y:a[1]+dy*t+dx/len*side,zone:'windbreak'};
  }
  if(source<(spec.windbreakShare||0)+(spec.islandShare||0)){
   const p=spec.islands[Math.floor(random()*spec.islands.length)].polygon,xs=p.map(p=>p[0]),ys=p.map(p=>p[1]),x=Math.min(...xs)+random()*(Math.max(...xs)-Math.min(...xs)),y=Math.min(...ys)+random()*(Math.max(...ys)-Math.min(...ys));
   return inside(x,y,p)?{x,y,zone:'island'}:null;
  }
  return bankCandidate();
 };
}
// 描画と同じ樹冠・建物の位置を地上の索敵に渡す（戦闘単位）。
let groundForests=[], groundBuildings=[];
function groundInsidePlain(x,y,poly){ let hit=false; for(let i=0,j=poly.length-1;i<poly.length;j=i++){ const a=poly[i],b=poly[j]; if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]) hit=!hit; } return hit; }
/* 多角形の内外判定を升で速くする（2026-12-04。結果は groundInsidePlain と同じ）。辺が通らない升の中では内外が一定なので、升ごとに1回だけ調べて覚える。
   辺の通る升と外枠のすぐそばだけ、毎回すべての辺を調べる。多角形は配列ごと差し替える決まり（同じ配列の点を書き換えない） */
const groundInsideGrids=new WeakMap(),GROUND_INSIDE_N=64,GROUND_INSIDE_PAD=1e-9;
function groundInsideGrid(poly){
  let g=groundInsideGrids.get(poly);
  if(g&&g.n===poly.length&&g.ax===poly[0][0]&&g.ay===poly[0][1])return g;
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(const [x,y] of poly){if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y;}
  const N=GROUND_INSIDE_N,sx=(maxX-minX)/N||1,sy=(maxY-minY)/N||1,state=new Int8Array(N*N);   // 0 未調査、1 内、-1 外、2 辺が通る
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const a=poly[i],b=poly[j];
    const c0=Math.max(0,Math.floor((Math.min(a[0],b[0])-GROUND_INSIDE_PAD-minX)/sx)),c1=Math.min(N-1,Math.floor((Math.max(a[0],b[0])+GROUND_INSIDE_PAD-minX)/sx));
    const r0=Math.max(0,Math.floor((Math.min(a[1],b[1])-GROUND_INSIDE_PAD-minY)/sy)),r1=Math.min(N-1,Math.floor((Math.max(a[1],b[1])+GROUND_INSIDE_PAD-minY)/sy));
    // 斜めの辺は外接の箱の升をすべて「辺が通る」にする（広めに取るぶんには結果は変わらない）
    for(let r=r0;r<=r1;r++)for(let c=c0;c<=c1;c++)state[r*N+c]=2;
  }
  g={n:poly.length,ax:poly[0][0],ay:poly[0][1],minX,minY,maxX,maxY,sx,sy,state};
  groundInsideGrids.set(poly,g);return g;
}
function groundInside(x,y,poly){
  if(poly.length<16)return groundInsidePlain(x,y,poly);
  const g=groundInsideGrid(poly),P=GROUND_INSIDE_PAD;
  // 外枠の外は必ず外（横の線と交わる辺がない、または交点がすべて片側）
  if(x<g.minX-P||x>g.maxX+P||y<g.minY-P||y>g.maxY+P)return false;
  const c=Math.floor((x-g.minX)/g.sx),r=Math.floor((y-g.minY)/g.sy);
  if(c<0||r<0||c>=GROUND_INSIDE_N||r>=GROUND_INSIDE_N)return groundInsidePlain(x,y,poly);
  // 升の端に近い点は、隣の升の辺に触れうるので毎回調べる
  const fx=(x-g.minX)/g.sx-c,fy=(y-g.minY)/g.sy-r;
  if(fx<1e-6||fx>1-1e-6||fy<1e-6||fy>1-1e-6)return groundInsidePlain(x,y,poly);
  const k=r*GROUND_INSIDE_N+c,v=g.state[k];
  if(v===2)return groundInsidePlain(x,y,poly);
  if(v)return v===1;
  const hit=groundInsidePlain(x,y,poly);g.state[k]=hit?1:-1;return hit;
}
// 端に乗った部隊は円と同じく拠点内。多角形の座標は地図上の km。
const groundSiteAreaBounds=new WeakMap();
function groundSiteAreaContains(area,x,y){
 // 外枠から十分に離れた点は、内でも辺の上でもない（辺までの距離が 1e-8 を超える）
 let b=groundSiteAreaBounds.get(area);
 if(!b||b.n!==area.length){b={n:area.length,minX:Math.min(...area.map(p=>p[0])),maxX:Math.max(...area.map(p=>p[0])),minY:Math.min(...area.map(p=>p[1])),maxY:Math.max(...area.map(p=>p[1]))};groundSiteAreaBounds.set(area,b);}
 if(x<b.minX-1e-6||x>b.maxX+1e-6||y<b.minY-1e-6||y>b.maxY+1e-6)return false;
 if(groundInside(x,y,area))return true;
 return area.some((a,i)=>townSegDist(x,y,a,area[(i+1)%area.length])<=1e-8);
}
function groundSiteRatio(s,x,y){
 if(s.area&&!groundSiteAreaContains(s.area,x,y))return Infinity;
 const ratio=Math.hypot(x-s.x,y-s.y)/s.radiusKm;
 return s.area?Math.min(1,ratio):ratio;
}
// 道や補給への経路を拠点の輪郭で切る。渡す値は線分 a→b 上の比率。
function groundSiteAreaCuts(area,a,b,add){
 const dx=b[0]-a[0],dy=b[1]-a[1],length2=dx*dx+dy*dy;
 if(length2===0)return;
 for(const [i,p] of area.entries()){
  const q=area[(i+1)%area.length],ex=q[0]-p[0],ey=q[1]-p[1],x=p[0]-a[0],y=p[1]-a[1],den=dx*ey-dy*ex;
  if(Math.abs(den)<1e-10){
   if(Math.abs(dx*y-dy*x)<1e-10){
    add((x*dx+y*dy)/length2);
    add(((q[0]-a[0])*dx+(q[1]-a[1])*dy)/length2);
   }
   continue;
  }
  const u=(x*dy-y*dx)/den;
  if(u>=0&&u<=1)add((x*ey-y*ex)/den);
 }
}
function groundDistance(x,y,points){
  // 地形の陰影を作るときも多用する。線分ごとの比較は二乗距離で行い、最後に1回だけ平方根を取る。
  let best2=Infinity;
  for(let i=0,n=points.length-1;i<n;i++){
    const a=points[i],b=points[i+1],dx=b[0]-a[0],dy=b[1]-a[1],l2=dx*dx+dy*dy;
    let t=l2>0?((x-a[0])*dx+(y-a[1])*dy)/l2:0;
    if(t<0)t=0;else if(t>1)t=1;
    const ex=x-a[0]-t*dx,ey=y-a[1]-t*dy,d2=ex*ex+ey*ey;
    if(d2<best2)best2=d2;
  }
  return Math.sqrt(best2);
}
function groundElevation(x,y,d=groundData()){
  const spec=d.height;
  if(groundInside(x,y,d.water.sea))return 0;
  let h;
  if(spec.grid){
   // 標高の格子（設計図の height.grid、m）を双一次で読む。格子の外は端の値。
   const g=spec.grid,u=Math.max(0,Math.min(g.cols-1.001,(x-g.x0)/g.stepKm)),v=Math.max(0,Math.min(g.rows-1.001,(y-g.y0)/g.stepKm)),i=Math.floor(u),j=Math.floor(v),fu=u-i,fv=v-j,m=g.m,k=j*g.cols+i;
   h=(m[k]*(1-fu)+m[k+1]*fu)*(1-fv)+(m[k+g.cols]*(1-fu)+m[k+g.cols+1]*fu)*fv;
  }else{
   let sum=0,weight=0;
   for(const p of spec.points){const w=1/(1+((x-p.x)**2+(y-p.y)**2)/spec.interpolationRadiusKm**2);sum+=p.m*w;weight+=w;}
   h=weight?sum/weight:spec.baseM;
  }
  const l=spec.levee,river=l&&d.water.rivers.find(r=>r.id===l.river);
  if(river){const dist=groundDistance(x,y,river.points);h+=l.heightM*Math.exp(-(((dist-l.bankOffsetKm)/l.widthKm)**2))-l.channelCutM*Math.exp(-((dist/l.channelHalfWidthKm)**2));}
  const t=spec.terrace;if(t)h+=t.heightM/(1+Math.exp(-(y-t.edgeYKm)/t.widthKm));
  const hill=p=>Math.exp(-(((x-p.x)/p.widthXKm)**2+((y-p.y)/p.widthYKm)**2));
  for(const p of spec.depressions||[])h-=p.depthM*hill(p);
  for(const p of spec.sandbars||[])h+=p.heightM*hill(p);
  if(spec.observationHill)h+=spec.observationHill.heightM*hill(spec.observationHill);
  for(const p of spec.ridges||[])h+=p.heightM*hill(p);
  for(const p of spec.observationHills||[])h+=p.heightM*hill(p);
  h+=(spec.noiseM||0)*Math.sin(x*1.71+y*.62)*Math.cos(y*1.19);
  return Math.max(0,h*d.meta.elevationExaggeration/1000)*GROUND_SCALE;
}
function groundHeight(x,z){ return groundElevation(groundMapX(x),groundMapY(z)); }
function groundPoint(x,y){ return new THREE.Vector3(groundWorldX(x),groundElevation(x,y),groundWorldZ(y)); }
// 川幅は各区間で補間し、橋と浅瀬は川ごとに判定する。
function groundRiverAt(x,y,river){
  let best=null;
  for(let i=0;i<river.points.length-1;i++){
    const a=river.points[i],b=river.points[i+1],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy),t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(len*len))),cx=a[0]+t*dx,cy=a[1]+t*dy,dist=Math.hypot(x-cx,y-cy);
    if(!best||dist<best.dist)best={river:river.id,x:cx,y:cy,dist,width:river.widths[i]*(1-t)+river.widths[i+1]*t,tx:dx/len,ty:dy/len};
  }
  return best;
}
// 幅の最大値まで届きうる線分だけを升に入れる。幅の狭い最近接線分も
// 候補に含め、元と同じ線分順・幅補間で橋と浅瀬を判定する。
const groundRiverIndexes=new WeakMap(),RIVER_CELL=.5;
function groundRiverIndex(rivers){
  let bins=groundRiverIndexes.get(rivers);
  if(bins)return bins;
  bins=new Map();
  for(const river of rivers){
    const pad=Math.max(...river.widths)/2+.120001;
    for(let i=0;i<river.points.length-1;i++){
      const [ax,ay]=river.points[i],[bx,by]=river.points[i+1],dx=bx-ax,dy=by-ay,len=Math.hypot(dx,dy);
      if(!len)continue;
      const seg={ax,ay,dx,dy,len,l2:len*len,i};
      for(let x=Math.floor((Math.min(ax,bx)-pad)/RIVER_CELL);x<=Math.floor((Math.max(ax,bx)+pad)/RIVER_CELL);x++)
       for(let y=Math.floor((Math.min(ay,by)-pad)/RIVER_CELL);y<=Math.floor((Math.max(ay,by)+pad)/RIVER_CELL);y++){
        const key=x*65536+y;let list=bins.get(key);if(!list)bins.set(key,list=[]);
        let group=list[list.length-1];if(group?.river!==river){group={river,segments:[]};list.push(group);}
        group.segments.push(seg);
       }
    }
  }
  groundRiverIndexes.set(rivers,bins);
  return bins;
}
function groundNearbyRivers(x,y,rivers){
  return groundRiverIndex(rivers).get(Math.floor(x/RIVER_CELL)*65536+Math.floor(y/RIVER_CELL))||[];
}
function groundNearestRiverSegment(x,y,{river,segments}){
  let best=null,tBest=0,dist=Infinity;
  for(const s of segments){
    const t=Math.max(0,Math.min(1,((x-s.ax)*s.dx+(y-s.ay)*s.dy)/s.l2));
    const d=Math.hypot(x-(s.ax+t*s.dx),y-(s.ay+t*s.dy));
    if(d<dist){best=s;tBest=t;dist=d;}
  }
  return {dist,width:river.widths[best.i]*(1-tBest)+river.widths[best.i+1]*tBest,tx:best.dx/best.len,ty:best.dy/best.len};
}
function groundRiverFactor(x,y,kind,includeBuilt=true){
  const d=groundData(); let factor=1;
  for(const group of groundNearbyRivers(x,y,d.water.rivers)){
    const {river}=group,r=groundNearestRiverSegment(x,y,group);
    if(r.dist>=r.width/2+.12)continue;
    const bridge=d.objects.bridges.some(b=>b.river===river.id&&Math.hypot(x-b.x,y-b.y)<.9)||(includeBuilt&&groundBuiltBridgeAt(x,y,river.id));
    const ford=d.objects.fords.some(f=>f.river===river.id&&Math.abs((x-f.x)*r.tx+(y-f.y)*r.ty)<=(f.widthKm+d.meta.cellKm)/2&&Math.hypot(x-f.x,y-f.y)<r.width/2+d.meta.cellKm);
    if(!bridge&&!ford)factor=Math.min(factor,groundRuleSet().movement.river[kind]??0);
  }
  return factor;
}
// 町に実際に建てる数。地図のデータの count の0.8倍（建物が重なって見えたため。ユーザー 2026-11-16）
const GROUND_TOWN_DENSITY=.8;function groundTownCount(spec){return Math.round(spec.count*GROUND_TOWN_DENSITY);}
// 池は 1 km の升ごとに、外枠が重なるものだけを持つ（2026-12-10。バグダッドは池が多く、1歩に約18万回の内外判定をしていた。結果は前と同じ）
const groundPondBins=new WeakMap(),GROUND_POND_CELL=1;
function groundPondIndex(ponds){
  let c=groundPondBins.get(ponds);
  if(c&&c.n===ponds.length&&c.first===ponds[0])return c;
  const bins=new Map(),P=1e-6;
  for(const p of ponds){
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
    for(const [x,y] of p){if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y;}
    for(let cy=Math.floor((minY-P)/GROUND_POND_CELL);cy<=Math.floor((maxY+P)/GROUND_POND_CELL);cy++)
      for(let cx=Math.floor((minX-P)/GROUND_POND_CELL);cx<=Math.floor((maxX+P)/GROUND_POND_CELL);cx++){
        const k=cy*100000+cx;let a=bins.get(k);if(!a)bins.set(k,a=[]);a.push(p);
      }
  }
  c={n:ponds.length,first:ponds[0],bins};groundPondBins.set(ponds,c);return c;
}
function groundStandingWater(x,y,d=groundData()){
  if(groundInside(x,y,d.water.sea))return true;
  const ponds=d.water.ponds;if(!ponds.length)return false;
  const list=groundPondIndex(ponds).bins.get(Math.floor(y/GROUND_POND_CELL)*100000+Math.floor(x/GROUND_POND_CELL));
  return !!list&&list.some(p=>groundInside(x,y,p));
}
function groundPass(x,y,kind='vehicle',includeBuilt=true){
  const d=groundData();
  return x>=0&&x<d.meta.widthKm&&y>=0&&y<d.meta.heightKm&&groundInside(x,y,d.display.board)&&
    (kind==='air'||(kind==='sea'?groundInside(x,y,d.water.sea):!groundStandingWater(x,y,d)&&groundRiverFactor(x,y,kind,includeBuilt)>0));
}
function groundNearestLand(pos,kind){
  const d=groundData(),cell=d.meta.cellKm,x=groundMapX(pos.x),y=groundMapY(pos.z);
  let best=null,distance=Infinity;
  for(let row=0;row<d.terrain.rows;row++)for(let col=0;col<d.terrain.cols;col++){
    const xx=(col+.5)*cell,yy=(row+.5)*cell,dist=(xx-x)**2+(yy-y)**2;
    if(dist<distance&&groundPass(xx,yy,kind)){best=groundPoint(xx,yy);distance=dist;}
  }
  return best;
}
// 道路帯は所有・補給の状態から独立した幾何。探索中の各サンプルで全道路を走査しない。
const groundRoadGeometry=new WeakMap();
function groundRoadQuery(d=groundData()){
  let cache=groundRoadGeometry.get(d);const roads=d.objects.roads,width=groundRuleSet().capture.roadWidthKm/2;
  if(!cache||cache.roads!==roads||cache.roadCount!==roads.length||cache.width!==width){
    const bins=new Map();
    for(const road of roads)for(let i=1;i<road.points.length;i++){
      const a=road.points[i-1],b=road.points[i],dx=b[0]-a[0],dy=b[1]-a[1],length2=dx*dx+dy*dy;if(!length2)continue;
      const s={x:a[0],y:a[1],dx,dy,length2};
      for(let x=Math.floor(Math.min(a[0],b[0])-width);x<=Math.floor(Math.max(a[0],b[0])+width);x++)for(let y=Math.floor(Math.min(a[1],b[1])-width);y<=Math.floor(Math.max(a[1],b[1])+width);y++){
        const key=y*d.meta.widthKm+x;let list=bins.get(key);if(!list)bins.set(key,list=[]);list.push(s);
      }
    }
    const limit=(width+1e-8)**2;
    const contains=(x,y)=>{for(const s of bins.get(Math.floor(y)*d.meta.widthKm+Math.floor(x))||[]){const px=x-s.x,py=y-s.y,t=Math.max(0,Math.min(1,(px*s.dx+py*s.dy)/s.length2));if((px-t*s.dx)**2+(py-t*s.dy)**2<=limit)return true;}return false;};
    // 道路1線分の帯（カプセル）は凸。両端が同じ帯内なら線全体が道路。
    contains.coversLeg=(ax,ay,bx,by)=>{
      for(const s of bins.get(Math.floor(ay)*d.meta.widthKm+Math.floor(ax))||[]){
        const distance=(x,y)=>{const px=x-s.x,py=y-s.y,t=Math.max(0,Math.min(1,(px*s.dx+py*s.dy)/s.length2));return (px-t*s.dx)**2+(py-t*s.dy)**2;};
        if(distance(ax,ay)<=limit&&distance(bx,by)<=limit)return true;
      }return false;
    };
    cache={roads,roadCount:roads.length,width,contains};groundRoadGeometry.set(d,cache);
  }
  return cache.contains;
}
// 道路の速さの倍率。移動の種類（groundMoveKind）ごと（2026-11-25）。
function groundRoadFactor(kind){const m=groundRuleSet().movement;return m.road?.[kind]??m.roadFactor;}
function groundFactor(x,z,kind){
  if(kind==='air'||kind==='sea')return 1;
  const d=groundData(),gx=groundMapX(x),gy=groundMapY(z),river=groundRiverFactor(gx,gy,kind);
  if(groundStandingWater(gx,gy,d))return 0;
  // 道路でも通行不能な川は渡れない。橋はriver=1なので道路加速を受ける。
  if(groundRoadQuery(d)(gx,gy))return groundRoadFactor(kind)*river;
  const c=Math.floor(gx/d.meta.cellKm),r=Math.floor(gy/d.meta.cellKm),marsh=d.terrain.cells[r*d.terrain.cols+c]==='沼地'?(groundRuleSet().movement.marsh[kind]??1):1;
  // 雪・吹雪は道のない所を遅くする（ユーザー決定 2026-12-09）
  return marsh*river*(typeof groundWeatherNow==='function'?groundWeatherNow().offroad:1);
}
/* 町の作り（docs/town-roads.md 5.、docs/terrain.md 3.5）。座標は km（地図の x 東・y 北）。
   ① 幹線（地図の道）を中心から外へたどる → ② 型と段階で集散路を引く → ③ 生活道路を集散路から直角に伸ばし、別の道に当たれば T 字、町の外れや水に当たれば行き止まり
   → ④ 生活道路・集散路・幹線の順に、道に面して建物を置く（重ならない、水と道にかからない、外形はなるべく円く）。
   承認済みの見本 towngen.js から移植（THREE を使わない）。高さだけ地図の段階で決める。 */
function townRng(seed){return ()=>{seed=seed*16807%2147483647;return (seed-1)/2147483646}}
const TOWN_W={art:.19,col:[.1,.11,.13,.14],loc:[.07,.08,.09,.09]};
const TOWN_ART_PAVEMENT=.10;
function townRoadWidth(r,col,loc){
 if(r.cls==='art')return TOWN_W.art;
 return r.cls==='col'?col*(r.narrow?.75:1):loc*(r.narrow?.65:1);
}
function townSegDist(x,y,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/l)):0;return Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy);}
// 有限距離の問い合わせだけを0.25kmの線分索引で絞る。
// 距離式・同距離の優先順は元と同じ。返す線分番号も変えない。
const townSegmentIndexes=new WeakMap();
function townNear(x,y,pts,limit=Infinity){
 let index=townSegmentIndexes.get(pts);
 if(Number.isFinite(limit)&&pts.length>8&&!index){const bins=new Map(),segments=[],seen=new Uint32Array(pts.length-1);let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(let i=0;i<pts.length-1;i++){const a=pts[i],b=pts[i+1],x0=Math.min(a[0],b[0]),x1=Math.max(a[0],b[0]),y0=Math.min(a[1],b[1]),y1=Math.max(a[1],b[1]);segments.push({a,b,x0,x1,y0,y1});minX=Math.min(minX,x0);maxX=Math.max(maxX,x1);minY=Math.min(minY,y0);maxY=Math.max(maxY,y1);
   for(let ix=Math.floor(x0/.25);ix<=Math.floor(x1/.25);ix++)for(let iy=Math.floor(y0/.25);iy<=Math.floor(y1/.25);iy++){const key=ix*65536+iy;let list=bins.get(key);if(!list)bins.set(key,list=[]);list.push(i);}}
  index={bins,segments,seen,tick:0,minX,maxX,minY,maxY};townSegmentIndexes.set(pts,index);
 }
 let m=Infinity,k=0;
 if(index&&Number.isFinite(limit)){
  if(x<index.minX-limit||x>index.maxX+limit||y<index.minY-limit||y>index.maxY+limit)return {d:m,i:k};
  if(++index.tick===4294967295){index.seen.fill(0);index.tick=1;}
  for(let ix=Math.floor((x-limit)/.25);ix<=Math.floor((x+limit)/.25);ix++)for(let iy=Math.floor((y-limit)/.25);iy<=Math.floor((y+limit)/.25);iy++)for(const i of index.bins.get(ix*65536+iy)||[]){
   if(index.seen[i]===index.tick)continue;index.seen[i]=index.tick;const seg=index.segments[i];if(x<seg.x0-limit||x>seg.x1+limit||y<seg.y0-limit||y>seg.y1+limit)continue;
   const d=townSegDist(x,y,seg.a,seg.b);if(d<m||d===m&&i<k){m=d;k=i;}
  }
 }else for(let i=0;i<pts.length-1;i++){const a=pts[i],b=pts[i+1];if(Number.isFinite(limit)&&(x<Math.min(a[0],b[0])-limit||x>Math.max(a[0],b[0])+limit||y<Math.min(a[1],b[1])-limit||y>Math.max(a[1],b[1])+limit))continue;const d=townSegDist(x,y,a,b);if(d<m){m=d;k=i;}}
 return {d:m,i:k};
}
function townLen(pts){let L=0;for(let i=0;i<pts.length-1;i++)L+=Math.hypot(pts[i+1][0]-pts[i][0],pts[i+1][1]-pts[i][1]);return L;}
// 折れ線の上を一定の間隔で歩き、その点と向きを返す
function townAlong(pts,s0,step,s1=Infinity){const out=[];let acc=0,next=s0;for(let i=0;i<pts.length-1;i++){const [ax,ay]=pts[i],[bx,by]=pts[i+1],L=Math.hypot(bx-ax,by-ay);if(L<1e-9)continue;while(next<=acc+L&&next<=s1){const t=(next-acc)/L;out.push({x:ax+(bx-ax)*t,y:ay+(by-ay)*t,tx:(bx-ax)/L,ty:(by-ay)/L,s:next});next+=step;}acc+=L;}return out;}

// 街路を切る条件と端の接続判定を、放射・分散・地区の境目で共用する。
const TOWN_MIN_ROAD=.25+1e-8;
function townStreetIndex(lines,pad){
 const bins=new Map(),key=(x,y)=>Math.floor(x/.5)*65536+Math.floor(y/.5);
 for(const road of lines)for(let i=1;i<road.pts.length;i++){
  const A=road.pts[i-1],B=road.pts[i],dx=B[0]-A[0],dy=B[1]-A[1],len=Math.hypot(dx,dy);
  if(len<1e-8)continue;
  const seg={road,A,B,dx,dy,len};
  const bottom=Math.floor((Math.min(A[1],B[1])-pad)/.5),top=Math.floor((Math.max(A[1],B[1])+pad)/.5);
  for(let y=bottom;y<=top;y++){
   const t=dy?Math.max(0,Math.min(1,(y*.5-pad-A[1])/dy)):0;
   const u=dy?Math.max(0,Math.min(1,((y+1)*.5+pad-A[1])/dy)):1;
   const a=A[0]+dx*t,b=A[0]+dx*u;
   for(let x=Math.floor((Math.min(a,b)-pad)/.5);x<=Math.floor((Math.max(a,b)+pad)/.5);x++){
    const k=x*65536+y;let list=bins.get(k);if(!list)bins.set(k,list=[]);list.push(seg);
   }
  }
 }
 return (x,y)=>bins.get(key(x,y))||[];
}
function townProject(p,{A,dx,dy,len}){
 const t=Math.max(0,Math.min(1,((p[0]-A[0])*dx+(p[1]-A[1])*dy)/(len*len)));
 const q=[A[0]+t*dx,A[1]+t*dy];
 return {p:q,d:Math.hypot(p[0]-q[0],p[1]-q[1])};
}
function townCross(a,b){
 const den=a.dx*b.dy-a.dy*b.dx;
 if(Math.abs(den)<1e-9)return null;
 const x=b.A[0]-a.A[0],y=b.A[1]-a.A[1];
 const t=(x*b.dy-y*b.dx)/den,u=(x*a.dy-y*a.dx)/den;
 return t>=-1e-8&&t<=1+1e-8&&u>=-1e-8&&u<=1+1e-8?Math.max(0,Math.min(1,t)):null;
}
function townSegment(A,B){const dx=B[0]-A[0],dy=B[1]-A[1];return {A,B,dx,dy,len:Math.hypot(dx,dy)};}
function townStreetCutter(map,wet,step=.02,joinWet=wet){
 const nearby=townStreetIndex(map,.2);
 return (pts,cls,{inside=()=>true,openEnd=false,ring=false}={})=>{
  const out=[];let run=[];
  const flush=()=>{if(run.length>1&&townLen(run)>=TOWN_MIN_ROAD)out.push({pts:run,cls,openEnd:false,ring});run=[];};
  const append=p=>{if(!run.length||Math.hypot(p[0]-run.at(-1)[0],p[1]-run.at(-1)[1])>1e-7)run.push(p);};
  let wasOpen=false,lastHit=null,lastGood=null;
  for(let i=1;i<pts.length;i++){
   const seg=townSegment(pts[i-1],pts[i]),n=Math.max(1,Math.ceil(seg.len/step));
   if(seg.len<1e-8)continue;
   for(let j=0;j<=n;j++){
    const p=[seg.A[0]+seg.dx*j/n,seg.A[1]+seg.dy*j/n];
    let hit=null,dist=.10;
    for(const m of nearby(...p)){
     const q=townProject(p,m);if(q.d<dist){dist=q.d;hit={...q,m};}
    }
    const good=inside(...p)&&!wet(...p);
    // 幹線の帯を横切る場合だけ中心線まで接続する。斜めに重なる道は切る。
    const join=(h,dry)=>{
     if(!h||!dry||Math.abs(seg.dx*h.m.dx+seg.dy*h.m.dy)>.866*seg.len*h.m.len)return null;
     // 元の街路をそのまま延ばせる交点を優先する。
     const extra=.24/seg.len;
     const ext=townSegment([seg.A[0]-extra*seg.dx,seg.A[1]-extra*seg.dy],[seg.B[0]+extra*seg.dx,seg.B[1]+extra*seg.dy]);
     const t=townCross(ext,h.m);
     if(t===null)return null;
     const q=[ext.A[0]+t*ext.dx,ext.A[1]+t*ext.dy];
     const l=Math.hypot(q[0]-dry[0],q[1]-dry[1]);
     if(l>.25)return null;
     for(let k=1,n=Math.ceil(l/.012);k<=n;k++)if(joinWet(dry[0]+(q[0]-dry[0])*k/n,dry[1]+(q[1]-dry[1])*k/n))return null;
     return q;
    };
    if(good&&!hit){
     if(!wasOpen){const q=join(lastHit,p);if(q)append(q);append(p);}
     if(j===n)append(p);
     lastGood=p;
    }else if(wasOpen){
     if(lastGood)append(lastGood);
     const q=good&&join(hit,lastGood);if(q)append(q);
     flush();
    }
    wasOpen=good&&!hit;lastHit=good?hit:null;
   }
  }
  flush();
  if(ring&&out.length>1&&Math.hypot(out[0].pts[0][0]-out.at(-1).pts.at(-1)[0],out[0].pts[0][1]-out.at(-1).pts.at(-1)[1])<1e-7){
   out[0].pts=[...out.pop().pts,...out[0].pts.slice(1)];
  }
  if(openEnd&&out.length&&Math.hypot(out.at(-1).pts.at(-1)[0]-pts.at(-1)[0],out.at(-1).pts.at(-1)[1]-pts.at(-1)[1])<1e-6)out.at(-1).openEnd=true;
  return out;
 };
}
// 水路は両岸を横切る直線だけ通す。水面の端へ向かう道や斜めに沿う道は水際で切る。
function townCanalCrossings(A,B,nearby){
 const line=townSegment(A,B),hits=new Map(),seen=new Set();
 const steps=Math.max(1,Math.ceil(line.len/.2));
 for(let i=0;i<=steps;i++)for(const bank of nearby(A[0]+line.dx*i/steps,A[1]+line.dy*i/steps)){
  if(seen.has(bank))continue;
  seen.add(bank);
  const t=townCross(line,bank);
  if(t===null)continue;
  if(!hits.has(bank.road))hits.set(bank.road,[]);
  const perpendicular=Math.abs(line.dx*bank.dx+line.dy*bank.dy)<=.5*line.len*bank.len+1e-9;
  hits.get(bank.road).push({t,perpendicular});
 }
 return [...hits].flatMap(([road,list])=>{
  list.sort((a,b)=>a.t-b.t);
  const spans=[];
  for(let i=1;i<list.length;i++){
   const a=list[i-1],b=list[i],mid=(a.t+b.t)/2;
   if(b.t-a.t>1e-8&&groundInside(A[0]+line.dx*mid,A[1]+line.dy*mid,road.polygon))
    spans.push({lo:a.t,hi:b.t,bridge:a.perpendicular&&b.perpendicular&&a.t>1e-8&&b.t<1-1e-8});
  }
  return spans;
 });
}
// 位相の判定は中心線、描画は舗装の縁で止めて T 字の取り付きを作る。
function townArterialEnds(road,nearby){
 const pts=road.pts.slice(),joined=[false,false];
 for(const dir of [1,-1]){
  const end=dir===1?0:pts.length-1,p=pts[end];
  if(!nearby(...p).some(s=>townProject(p,s).d<1e-5))continue;
  const inPavement=p=>nearby(...p).some(s=>townProject(p,s).d<TOWN_ART_PAVEMENT/2);
  let i=end+dir;
  while(i>=0&&i<pts.length&&inPavement(pts[i]))i+=dir;
  if(i<0||i>=pts.length)continue;
  const {A,dx,dy}=townSegment(pts[i-dir],pts[i]);
  const away=t=>[A[0]+dx*t,A[1]+dy*t];
  let lo=0,hi=1;
  for(let n=0;n<16;n++){const mid=(lo+hi)/2;if(inPavement(away(mid)))lo=mid;else hi=mid;}
  if(dir===1)pts.splice(0,i,away(hi));
  else pts.splice(i+1,pts.length-i-1,away(hi));
  joined[dir===1?0:1]=true;
 }
 if(joined.some(Boolean)){road.drawPoints=pts;road.arterialEnds=joined;}
}
function townOrganicStreets(bounds,angle,seed,cut,inside,compact=false){
 const {cx,cy,rx,ry}=bounds,rnd=townRng(seed),u=[Math.cos(angle),Math.sin(angle)],v=[-u[1],u[0]];
 const xy=(s,t)=>[cx+s*u[0]+t*v[0],cy+s*u[1]+t*v[1]];
 const out=[];
 // 曲がる裏通りを交差させ、斜めの生活道路は両側の裏通りへ通す。
 const rows=[0];
 for(const side of [-1,1])for(let y=side*.42;Math.abs(y)<ry+.42;y+=side*(.55+rnd()*.20))rows.push(y);
 rows.sort((a,b)=>a-b);
 const phase=rnd()*6.28;
 const curve=(x,y)=>y+(compact?.075:.15)*Math.sin(x*2.7+phase+y*1.8)+(compact?.025:.065)*Math.sin(x*5.1+phase);
 const step=.14;
 const rowPoint=(x,y)=>{
  if(!compact)return xy(x,curve(x,y));
  const start=-rx-.4,left=start+Math.floor((x-start)/step)*step,f=(x-left)/step;
  return xy(x,curve(left,y)*(1-f)+curve(left+step,y)*f);
 };
 for(const y of rows){
  const pts=[];for(let x=-rx-.4;x<=rx+.54;x+=step)pts.push(xy(x,curve(x,y)));
  out.push(...cut(pts,'col',{inside}));
 }
 for(let i=1;i<rows.length;i++){
  const a=rows[i-1],b=rows[i],gap=b-a,stagger=i%2*.25;
  for(let x=-rx-.4+stagger;x<rx+.4;x+=.43+rnd()*.12){
   const drift=(compact?.11+rnd()*.22:.45+rnd()*.35)*(i%2?1:-1),finish=x+gap*drift;
   const start=curve(x,a),end=curve(finish,b);
   const pts=[rowPoint(x,a),xy(x+(finish-x)*.43+.055,start+(end-start)*.48),rowPoint(finish,b)];
   out.push(...cut(pts,'loc',{inside}));
   if(rnd()<.34){
    const side=x+.30,base=curve(side,a);
    const p=rowPoint(side,a),q=xy(side-drift*.19,base+.25),r=xy(side+.03-drift*.30,base+.35);
    if([p,q,r].every(point=>inside(...point)))out.push(...cut([p,q,r],'loc',{inside,openEnd:true}));
   }
  }
 }
 return out;
}
// 幅の狭い街路も、交差点の取り付き以外は中心線を120 m離す。
// 交点がある線分の組だけでなく、曲がった先の線分も調べる。
function townSpaceStreets(roads,anchors){
 if(!roads.some(r=>r.narrow))return roads;
 const GAP=.12,JOIN=.21,COS=Math.cos(40*Math.PI/180);
 const index=townStreetIndex([...roads,...anchors],JOIN);
 const accepted=new Set(anchors);
 for(const road of roads){
  const pairs=new Map();
  for(let i=1;i<road.pts.length;i++){
   const a=townSegment(road.pts[i-1],road.pts[i]);if(a.len<1e-8)continue;
   const nearby=new Set(),steps=Math.ceil(a.len/.12);
   for(let j=0;j<=steps;j++)for(const b of index(a.A[0]+a.dx*j/steps,a.A[1]+a.dy*j/steps)){
    if(accepted.has(b.road)&&(road.narrow||b.road.narrow))nearby.add(b);
   }
   for(const b of nearby){
    let list=pairs.get(b.road);if(!list)pairs.set(b.road,list=[]);list.push([a,b]);
   }
  }
  let fits=true;
  for(const list of pairs.values()){
   const joins=[];
   for(const [a,b] of list){
    const t=townCross(a,b);
    if(t===null)continue;
    if(Math.abs(a.dx*b.dx+a.dy*b.dy)>COS*a.len*b.len+1e-9){fits=false;break;}
    joins.push([a.A[0]+t*a.dx,a.A[1]+t*a.dy]);
   }
   if(!fits)break;
   for(const [a,b] of list){
    // 取り付きの外側と相手の道全体との距離を、双方から確かめる。
    const clears=(seg,other)=>{
     let spans=[[0,1]];
     for(const q of joins){
      const x=q[0]-seg.A[0],y=q[1]-seg.A[1],perp=(x*seg.dy-y*seg.dx)/seg.len;
      if(Math.abs(perp)>=JOIN)continue;
      const t=(x*seg.dx+y*seg.dy)/(seg.len*seg.len),r=Math.sqrt(JOIN*JOIN-perp*perp)/seg.len;
      spans=spans.flatMap(([lo,hi])=>t+r<=lo||t-r>=hi?[[lo,hi]]:
       [...(lo<t-r?[[lo,t-r]]:[]),...(t+r<hi?[[t+r,hi]]:[])]);
     }
     return spans.every(([lo,hi])=>{
      const part=townSegment([seg.A[0]+lo*seg.dx,seg.A[1]+lo*seg.dy],[seg.A[0]+hi*seg.dx,seg.A[1]+hi*seg.dy]);
      return townCross(part,other)===null&&[part.A,part.B].every(p=>townProject(p,other).d>=GAP-1e-8)&&
       [other.A,other.B].every(p=>townProject(p,part).d>=GAP-1e-8);
     });
    };
    if(!clears(a,b)||!clears(b,a)){fits=false;break;}
   }
   if(!fits)break;
  }
  if(fits)accepted.add(road);
 }
 return roads.filter(r=>accepted.has(r));
}
function townDryStreets(roads,water){
 const step=.01,cut=townStreetCutter([],water,step);
 return roads.flatMap(r=>!r.frontage&&r.pts.slice(1).some((p,i)=>{
  const {A,dx,dy,len}=townSegment(r.pts[i],p),steps=Math.max(1,Math.ceil(len/step));
  for(let j=0;j<=steps;j++)if(water(A[0]+dx*j/steps,A[1]+dy*j/steps))return true;
  return false;
 })?cut(r.pts,r.cls,r).map(section=>({...r,...section})):r);
}
function townRadialStreets({cx,cy,radius,angle,plaza,arms,skip,tier},cut,inside){
 const out=[],radii=[radius*.76];if(tier>=3)radii.unshift(radius*.46);
 const ring=(r,n)=>{
  const pts=[];for(let k=0;k<=n;k++){const a=angle+k/n*Math.PI*2;pts.push([cx+Math.cos(a)*r,cy+Math.sin(a)*r]);}pts[n]=pts[0];
  out.push(...cut(pts,'col',{inside,ring:true}));
 };
 ring(plaza,24);
 for(const r of radii)ring(r,Math.max(36,Math.ceil(2*Math.PI*r/.14)));
 const angles=Array.from({length:tier>=2?8:6},(_,i)=>angle+i*Math.PI/(tier>=2?4:3));
 const gaps=angles.filter(a=>arms.every(b=>Math.cos(a-b)<.90)&&(skip==null||Math.cos(a-skip)<.91));
 for(const a of gaps){
  const p=r=>[cx+Math.cos(a)*r,cy+Math.sin(a)*r],outer=radii.at(-1);
  out.push(...cut([p(plaza),p(outer)],'col',{inside}));
  // 放射の通りと隣の通りを、環状路の内側で結ぶ。
  const next=gaps.find(b=>b>a+1e-6)??gaps[0]+Math.PI*2;
  if(next-a<1.4){
   const r=.74*outer;
   const pts=[p(r),[cx+Math.cos(next)*r,cy+Math.sin(next)*r]];
   out.push(...cut(pts,'loc',{inside}));
  }
 }
 return out;
}
// 交差点の外に残った端を落とす。折れ線は交差点間の曲がりを保つ。
// 分散型の短い袋小路は、完成時に家がある場合だけ残す。
function townTrimNetwork(roads,anchors,keepEnd=()=>false,fronts=null){
 let current=roads;
 for(;;){
  const index=townStreetIndex([...current,...anchors],.04),next=[];let changed=false;
  for(const r of current){
   const pts=r.pts,L=townLen(pts),joins=[];
   if(L<TOWN_MIN_ROAD){changed=true;continue;}
   const closed=Math.hypot(pts[0][0]-pts.at(-1)[0],pts[0][1]-pts.at(-1)[1])<1e-7;
   let s=0;
   for(let i=1;i<pts.length;i++){
    const seg=townSegment(pts[i-1],pts[i]);if(!seg.len)continue;
    const candidates=new Set();
    const n=Math.ceil(seg.len/.12);
    for(let j=0;j<=n;j++)for(const q of index(seg.A[0]+seg.dx*j/n,seg.A[1]+seg.dy*j/n))if(q.road!==r)candidates.add(q);
    for(const q of candidates){
     const t=townCross(seg,q);if(t!==null)joins.push(s+t*seg.len);
     // T 字の端と、工区の境界に沿った折れ点。
     if(i===1&&townProject(seg.A,q).d<.028)joins.push(0);
     if(i===pts.length-1&&townProject(seg.B,q).d<.028)joins.push(L);
     for(const p of [q.A,q.B]){
      const hit=townProject(p,seg);
      if(hit.d<.012)joins.push(s+Math.hypot(hit.p[0]-seg.A[0],hit.p[1]-seg.A[1]));
     }
    }
    s+=seg.len;
   }
   const front=fronts?.get(r);
   if(front?.length){
    joins.push(...front);
    const first=Math.min(...joins),last=Math.max(...joins),minLength=Math.min(L,TOWN_MIN_ROAD+1e-7);
    if(last-first<minLength){
     const lo=Math.max(0,Math.min(L-minLength,(first+last-minLength)/2));
     joins.push(lo,lo+minLength);
    }
   }
   if(closed){if(joins.length)next.push(r);else changed=true;continue;}
   if(!joins.length){changed=true;continue;}
   const lo=Math.max(0,Math.min(...joins)),last=Math.min(L,Math.max(...joins));
   const hi=r.openEnd&&L-last>=TOWN_MIN_ROAD&&keepEnd(pts.at(-1))?L:last;
   if(hi-lo<TOWN_MIN_ROAD-1e-8){changed=true;continue;}
   if(lo<1e-6&&L-hi<1e-6){next.push(r);continue;}
   const section=[];s=0;
   for(let i=1;i<pts.length;i++){
    const {A,dx,dy,len}=townSegment(pts[i-1],pts[i]);
    if(len&&s+len>lo+1e-8&&s<hi-1e-8){
     const a=Math.max(0,(lo-s)/len),b=Math.min(1,(hi-s)/len);
     if(!section.length)section.push([A[0]+dx*a,A[1]+dy*a]);
     section.push([A[0]+dx*b,A[1]+dy*b]);
    }
    s+=len;
   }
   const trimmed={...r,pts:section};
   if(front)fronts.set(trimmed,front.map(p=>p-lo));
   next.push(trimmed);changed=true;
  }
  if(!changed)return next;
  current=next;
 }
}

// 交差点で区切った有界面をたどり、30 度未満の三角街区を空ける。
// 折れ線の途中の点は街区を囲むが、道の交差点としては数えない。
function townAcutePlots(roads){
 const index=townStreetIndex(roads,.025),nodes=new Map(),visited=new Set(),plots=new Map();
 const key=(x,y)=>x*65536+y;
 let nextId=0;
 function node(x,y){
  const k=Math.round(x*1e5)+','+Math.round(y*1e5);
  if(!nodes.has(k))nodes.set(k,{x,y,id:nextId++,links:new Set()});
  return nodes.get(k);
 }
 for(const road of roads)for(let i=1;i<road.pts.length;i++){
  const seg=townSegment(road.pts[i-1],road.pts[i]);if(seg.len<1e-8)continue;
  const n=Math.ceil(seg.len/.12),near=new Set(),cuts=[0,1];
  for(let j=0;j<=n;j++)for(const q of index(seg.A[0]+seg.dx*j/n,seg.A[1]+seg.dy*j/n))if(q.road!==road)near.add(q);
  for(const q of near){
   const t=townCross(seg,q);if(t!==null)cuts.push(t);
  }
  let prev=null;
  for(const t of cuts.sort((a,b)=>a-b)){
   const v=node(seg.A[0]+seg.dx*t,seg.A[1]+seg.dy*t);
   if(prev&&prev!==v){prev.links.add(v);v.links.add(prev);}
   prev=v;
  }
 }
 for(const v of nodes.values())v.around=[...v.links].sort((a,b)=>Math.atan2(a.y-v.y,a.x-v.x)-Math.atan2(b.y-v.y,b.x-v.x));
 for(const start of nodes.values())for(const to of start.around){
  const face=[];let a=start,b=to,area=0;
  while(!visited.has(a.id*nextId+b.id)){
   visited.add(a.id*nextId+b.id);face.push(a);area+=a.x*b.y-b.x*a.y;
   const i=b.around.indexOf(a),c=b.around[(i+b.around.length-1)%b.around.length];a=b;b=c;
  }
  if(a!==start||b!==to||area<=1e-8||face.length<3)continue;
  const corners=face.map((v,i)=>v.around.length>=3?i:-1).filter(i=>i>=0);
  if(corners.length!==3)continue;
  const acute=corners.some(i=>{
   const a=face[(i+face.length-1)%face.length],b=face[i],c=face[(i+1)%face.length];
   const x=a.x-b.x,y=a.y-b.y,u=c.x-b.x,v=c.y-b.y;
   return x*u+y*v>.8660254*Math.hypot(x,y)*Math.hypot(u,v);
  });
  if(!acute)continue;
  const poly=face.map(p=>[p.x,p.y]),xs=face.map(p=>p.x),ys=face.map(p=>p.y);
  for(let x=Math.floor(Math.min(...xs)*2);x<=Math.floor(Math.max(...xs)*2);x++)
   for(let y=Math.floor(Math.min(...ys)*2);y<=Math.floor(Math.max(...ys)*2);y++){
    const k=key(x,y);if(!plots.has(k))plots.set(k,[]);plots.get(k).push(poly);
   }
 }
 return (x,y)=>(plots.get(key(Math.floor(x*2),Math.floor(y*2)))||[]).some(p=>groundInside(x,y,p));
}

function townSegmentHitsBox(b,seg,pad){
 if(Math.max(seg.A[0],seg.B[0])<b.x-b.hw-b.hd-pad||Math.min(seg.A[0],seg.B[0])>b.x+b.hw+b.hd+pad||
    Math.max(seg.A[1],seg.B[1])<b.y-b.hw-b.hd-pad||Math.min(seg.A[1],seg.B[1])>b.y+b.hw+b.hd+pad)return false;
 let lo=0,hi=1;
 for(const [axis,extent] of [[b.u,b.hw],[b.v,b.hd]]){
  const p=(seg.A[0]-b.x)*axis[0]+(seg.A[1]-b.y)*axis[1],dv=seg.dx*axis[0]+seg.dy*axis[1],limit=extent+pad;
  if(Math.abs(dv)<1e-9){if(Math.abs(p)>limit)return false;continue;}
  const a=(-limit-p)/dv,c=(limit-p)/dv;
  lo=Math.max(lo,Math.min(a,c));hi=Math.min(hi,Math.max(a,c));if(hi<lo)return false;
 }
 return true;
}

function townPolygonFrame(poly,ang){
 const u=[Math.cos(ang),Math.sin(ang)],v=[-u[1],u[0]];
 const a=poly.map(([x,y])=>x*u[0]+y*u[1]),b=poly.map(([x,y])=>x*v[0]+y*v[1]);
 const amin=Math.min(...a),amax=Math.max(...a),bmin=Math.min(...b),bmax=Math.max(...b),m=(amin+amax)/2,n=(bmin+bmax)/2;
 return {cx:m*u[0]+n*v[0],cy:m*u[1]+n*v[1],rx:(amax-amin)/2,ry:(bmax-bmin)/2};
}
function townArea(poly){
 let area=0;for(let i=0,j=poly.length-1;i<poly.length;j=i++)area+=poly[j][0]*poly[i][1]-poly[i][0]*poly[j][1];
 return Math.abs(area)/2;
}
function townRoadsideStreets(map,inside,cut,angle,curved=false){
 const out=[];
 for(const road of map)for(const p of townAlong(road.pts,.25,.38)){
  if(!inside(p.x,p.y))continue;
  const a=Math.atan2(p.ty,p.tx),side=Math.cos(a-angle)>0?1:-1;
  for(const sign of [side,-side]){
   const b=a+sign*1.4,pts=[[p.x,p.y],[p.x+Math.cos(b)*.36,p.y+Math.sin(b)*.36]];
   if(curved){
    const c=b+(Math.floor(p.s/.38)%2?.32:-.32);
    pts.push([pts[1][0]+Math.cos(c)*.22,pts[1][1]+Math.sin(c)*.22]);
   }
   if(!inside(...pts[1]))continue;
   const sections=cut(pts,'loc',{inside,openEnd:true});
   out.push(...sections.filter(r=>!curved||Math.hypot(r.pts[0][0]-p.x,r.pts[0][1]-p.y)<.012));
  }
 }
 return out;
}
// 地区を1つの町として埋める（docs/terrain.md 3.5「市街地・工場は範囲を埋める」）。
// 向き o.angle の集散路を D おきに地区の端から端まで通し、あいだに生活道路を .48 km おき（列ごとに半分ずらして T 字）に張る。
// 道は水と地区の外（o.wet）で切り、地図の幹線に当たる所は幹線の縁までで止める（幹線とつながる）。
// 建物は道の両側と、指定のある地区では街区の奥にも置く。遮蔽は 2.4 km の升（p.zone）ごとに分ける。
// 返す形は townPlan と同じ。
function districtPlan(o){
 const rnd=townRng(o.seed),T=o.tier,Wc=TOWN_W.col[T],Wl=TOWN_W.loc[T],a=o.angle??0,u=[Math.cos(a),Math.sin(a)],n=[-u[1],u[0]];
 const rules=o.rules||{},clean=!!rules.roadCleanup,minRoad=o.minRoad??.205,indBlocks=!!(rules.industrialBlocks&&o.industrial),addTrees=!!rules.trees;
 const poly=o.clip,wet=o.wet,parts=o.parts||[],layout=o.layout||'grid';
 const corridors=!!o.streetCorridors&&!o.industrial;
 const linkedParts=corridors&&parts.length>0;
 const modern=(corridors||o.modern||parts.length||layout!=='grid')&&!o.industrial;
 const compact=!!rules.compactStreets&&!o.industrial;
 const preserveFronts=compact&&!linkedParts&&(parts.length>0||layout==='roadside');
 const W=r=>townRoadWidth(r,Wc,Wl);
 const partAt=(x,y)=>parts.findIndex(p=>groundInside(x,y,p.polygon));
 const D=indBlocks?1.0:[.8,.9,.95,1][T],STEP=indBlocks?.96:.48;
 const toST=([x,y])=>[x*u[0]+y*u[1],x*n[0]+y*n[1]],toXY=(s,t)=>[u[0]*s+n[0]*t,u[1]*s+n[1]*t];
 const st=poly.map(toST),s0=Math.min(...st.map(p=>p[0])),s1=Math.max(...st.map(p=>p[0])),t0=Math.min(...st.map(p=>p[1])),t1=Math.max(...st.map(p=>p[1]));
 // 地図の幹線の辺を 0.5 km の升に入れる
 const BIN=.5,mapBins=new Map(),addBin=(bins,key,v)=>{let l=bins.get(key);if(!l)bins.set(key,l=[]);l.push(v);};
 for(const pts of o.mapRoads)for(let i=0;i<pts.length-1;i++){const A=pts[i],B=pts[i+1];for(let bx=Math.floor((Math.min(A[0],B[0])-.3)/BIN);bx<=Math.floor((Math.max(A[0],B[0])+.3)/BIN);bx++)for(let by=Math.floor((Math.min(A[1],B[1])-.3)/BIN);by<=Math.floor((Math.max(A[1],B[1])+.3)/BIN);by++)addBin(mapBins,bx*65536+by,[A,B]);}
 const mapDist=(x,y)=>{let best=9;for(const [A,B] of mapBins.get(Math.floor(x/BIN)*65536+Math.floor(y/BIN))||[])best=Math.min(best,townSegDist(x,y,A,B));return best;};
 const snapMap=(x,y,lim)=>{let best=null;for(const [A,B] of mapBins.get(Math.floor(x/BIN)*65536+Math.floor(y/BIN))||[]){const dx=B[0]-A[0],dy=B[1]-A[1],l2=dx*dx+dy*dy;if(!l2)continue;const t=Math.max(0,Math.min(1,((x-A[0])*dx+(y-A[1])*dy)/l2)),px=A[0]+dx*t,py=A[1]+dy*t,d=Math.hypot(x-px,y-py);if(d<lim&&(!best||d<best.d)){const l=Math.sqrt(l2);best={x:px,y:py,d,tx:dx/l,ty:dy/l};}}return best;};
 // 路面同士が接する位置まで枝道を伸ばす。
 const MAIN=.05+Wl*.68/2;
 let roads=[];
 const arteries=o.mapRoads.flatMap(pts=>{
  const sections=[];let run=[];
  for(let i=1;i<pts.length;i++){
   const A=pts[i-1],B=pts[i],[ax,ay]=toST(A),[bx,by]=toST(B);
   if(Math.max(ax,bx)>=s0-.5&&Math.min(ax,bx)<=s1+.5&&Math.max(ay,by)>=t0-.5&&Math.min(ay,by)<=t1+.5){
    if(!run.length)run.push(A);run.push(B);
   }else if(run.length){sections.push({cls:'art',pts:run,map:true});run=[];}
  }
  if(run.length)sections.push({cls:'art',pts:run,map:true});
  return sections;
 });
 const cut=modern&&townStreetCutter(arteries,wet);
 const cutGrid=corridors&&townStreetCutter(arteries,o.landWater,.02,o.water);
 const divider=o.splitRoad&&townStreetIndex(o.mapRoadSpecs.filter(r=>r.id.startsWith(o.splitRoad)),2.8);
 const streetSide=(x,y)=>{
  let distance=Infinity,east=false;
  for(const seg of divider(x,y)){
   const d=townProject([x,y],seg).d;
   if(d>=distance)continue;
   distance=d;
   east=((x-seg.A[0])*seg.dy-(y-seg.A[1])*seg.dx)*Math.sign(seg.dy)>0;
  }
  return east?1:0;
 };
 const regions=parts.map(p=>({...p,area:townArea(p.polygon)}));
 const warp=(linkedParts?regions:[]).map((p,i)=>{
  const ring=[...p.polygon,p.polygon[0]],frame=townPolygonFrame(p.polygon,p.angle??a);
  const direction=i+1,seed=o.seed%37;
  return ([x,y])=>{
   if(!groundInside(x,y,p.polygon))return [x,y];
   const distance=townNear(x,y,ring,.45).d;
   const weight=Math.min(distance,.38)*.65;
   const dx=x-frame.cx,dy=y-frame.cy;
   return [x+weight*Math.sin(3*dy+dx+direction+seed),y+weight*Math.sin(3*dx-dy+seed)];
  };
 });
 const gridAt=(x,y)=>partAt(x,y)<0;
 const seams=parts.flatMap(p=>p.polygon.map((A,i)=>townSegment(A,p.polygon[(i+1)%p.polygon.length])));
 function joinSeam(road){
  if(!seams.length)return road;
  const pts=road.pts;
  for(const [i,j] of [[0,1],[pts.length-1,pts.length-2]]){
   const p=pts[i],q=pts[j],l=Math.hypot(p[0]-q[0],p[1]-q[1]);
   if(l<1e-8)continue;
   const ray=townSegment(p,[p[0]+(p[0]-q[0])*.026/l,p[1]+(p[1]-q[1])*.026/l]);
   let hit=Infinity;
   for(const seam of seams){const t=townCross(ray,seam);if(t!==null)hit=Math.min(hit,t);}
   if(hit!==Infinity){const end=[p[0]+hit*ray.dx,p[1]+hit*ray.dy];if(!wet(...end))pts[i]=end;}
  }
  return road;
 }
 function typedStreets(type,polygon,ang,seed,interior){
  if(type==='grid')return [];
  const frame=townPolygonFrame(polygon,ang);
  if(type==='radial'){
   const radius=Math.min(frame.rx,frame.ry);
   return townRadialStreets({...frame,radius,angle:ang,plaza:Math.min(.21,radius*.35),arms:[],tier:T},cut,interior);
  }
  if(type==='roadside'){
   const mappedCut=corridors?townStreetCutter(arteries,(x,y)=>o.landWater(x,y)||!groundInside(x,y,poly)):cut;
   const frontage=(o.frontages??(o.frontage?[o.frontage]:[])).flatMap(pts=>mappedCut(pts,'col',{inside:interior}));
   if(corridors)for(const road of frontage)road.frontage=true;
   const source=frontage.length?frontage:arteries;
   const cutBranches=frontage.length?townStreetCutter([...arteries,...frontage],wet):cut;
   return [...frontage,...townRoadsideStreets(source,interior,cutBranches,ang,compact)];
  }
  return townOrganicStreets(frame,ang,seed,cut,interior,compact);
 }
 // 線を .04 km ごとに歩き、水・地区の外・幹線の帯で切る。幹線で切れた端は幹線の縁まで延ばす。
 function lay(sA,tA,sB,tB,cls){const N=Math.max(2,Math.ceil(Math.hypot(sB-sA,tB-tA)/.04));let start=null,end=null,prevMain=false,prev=null;
  const pA=toXY(sA,tA),pB=toXY(sB,tB),dL=Math.hypot(pB[0]-pA[0],pB[1]-pA[1])||1,ddx=(pB[0]-pA[0])/dL,ddy=(pB[1]-pA[1])/dL;
  const minLen=clean?minRoad:.2;
  const close=()=>{if(start&&end&&Math.hypot(end[0]-start[0],end[1]-start[1])>minLen)roads.push({cls,pts:[start,end]});start=end=null;};
  for(let k=0;k<=N;k++){const f=k/N,p=toXY(sA+(sB-sA)*f,tA+(tB-tA)*f);
   if(wet(p[0],p[1])){close();prevMain=false;prev=p;continue;}
   if(mapDist(p[0],p[1])<MAIN){
    if(start){
     if(clean){const hit=snapMap(p[0],p[1],MAIN+.08);if(hit&&Math.abs(ddx*hit.tx+ddy*hit.ty)<=.866&&(!o.water||!o.water(hit.x,hit.y)))end=[hit.x,hit.y];}
     else end=p;
     close();
    }
    prevMain=true;prev=p;continue;
   }
   if(!start){
    if(clean&&prevMain&&prev){const hit=snapMap(prev[0],prev[1],MAIN+.08);start=hit&&Math.abs(ddx*hit.tx+ddy*hit.ty)<=.866&&(!o.water||!o.water(hit.x,hit.y))?[hit.x,hit.y]:p;}
    else start=prevMain&&prev?prev:p;
   }
   end=p;prevMain=false;prev=p;}
  close();}
 const rows=[];for(let t=Math.ceil(t0/D)*D;t<=t1;t+=D)rows.push(t);
 const drawGrid=(sA,tA,sB,tB,cls,interior=gridAt)=>{
  if(corridors){
   const A=toXY(sA,tA),B=toXY(sB,tB),line=townSegment(A,B);
   const crossings=townCanalCrossings(A,B,o.canalEdges);
   for(const span of crossings){
    if([span.lo,(span.lo+span.hi)/2,span.hi].some(t=>mapDist(A[0]+line.dx*t,A[1]+line.dy*t)<.13))span.bridge=false;
   }
   const gridInside=(x,y)=>{
    if(!groundInside(x,y,poly)||interior!==gridAt&&!interior(x,y))return false;
    if(!o.canalAt(x,y))return true;
    const t=((x-A[0])*line.dx+(y-A[1])*line.dy)/(line.len*line.len);
    return crossings.some(({lo,hi,bridge})=>bridge&&t>=lo&&t<=hi);
   };
   const samples=[0,1,...crossings.filter(c=>!c.bridge).map(c=>(c.lo+c.hi)/2)];
   const onLine=t=>[A[0]+line.dx*t,A[1]+line.dy*t];
   if(linkedParts){
    const cuts=[0,1];
    for(const seam of seams){const t=townCross(line,seam);if(t!==null)cuts.push(t);}
    cuts.sort((a,b)=>a-b);
    samples.push(...cuts);
    for(let i=1;i<cuts.length;i++){
     const lo=cuts[i-1],hi=cuts[i];
     if(partAt(...onLine((lo+hi)/2))<0)continue;
     const steps=Math.ceil((hi-lo)*line.len/.09);
     for(let j=1;j<steps;j++)samples.push(lo+(hi-lo)*j/steps);
     // 生活道路との交点の座標を、曲げる前の集散路にも入れる。
     if(tA===tB)for(const off of [0,STEP/2]){
      const from=sA+(sB-sA)*lo,to=sA+(sB-sA)*hi;
      for(let s=Math.ceil((from-off)/STEP)*STEP+off;s<to;s+=STEP)samples.push((s-sA)/(sB-sA));
     }
    }
   }
   const pts=samples.sort((a,b)=>a-b).map(t=>{
    const p=onLine(t);
    // 水路の前後は曲げずに同じ直線で渡る。
    if(crossings.some(({lo,hi})=>t>=lo-.14/line.len&&t<=hi+.14/line.len))return p;
    return warp.reduce((p,move)=>move(p),p);
   });
   const sections=cutGrid(pts,cls,{inside:gridInside});
   if(interior!==gridAt)for(const road of sections)road.narrow=true;
   roads.push(...sections);
  }else if(modern)roads.push(...cut([toXY(sA,tA),toXY(sB,tB)],cls,{inside:interior}).map(joinSeam));
  else lay(sA,tA,sB,tB,cls);
 };
 if(layout==='grid')for(const t of rows)drawGrid(s0-.2,t,s1+.2,t,'col');
 // 生活道路: 集散路の列と列のあいだ（端の外側の帯も）に、列ごとに半分ずらして張る
 const bands=[t0-.01,...rows,t1+.01];
 if(layout==='grid')for(let b=0;b<bands.length-1;b++){const ta=bands[b],tb=bands[b+1],off=(b%2)*STEP/2;
  for(let s=Math.floor(s0/STEP)*STEP+off;s<=s1;s+=STEP)drawGrid(s,ta,s,tb,'loc');}
 if(linkedParts){
  const start=roads.length;
  for(const part of regions){
   const {cx,cy,ry}=townPolygonFrame(part.polygon,a),[,middle]=toST([cx,cy]);
   const inside=(x,y)=>groundInside(x,y,part.polygon);
   for(let t=Math.floor((middle-ry)/D)*D+D*.49;t<middle+ry;t+=D)
    drawGrid(s0-.2,t,s1+.2,t,'loc',inside);
  }
  roads=townSpaceStreets(roads.slice(start),[...arteries,...roads.slice(0,start)]).concat(roads.slice(0,start));
 }
 if(modern){
  const typed=[];
  if(divider){
   const frame=townPolygonFrame(poly,a);
   for(const side of [0,1]){
    const inside=(x,y)=>streetSide(x,y)===side;
    typed.push(...townOrganicStreets({...frame,cy:frame.cy+side*.22},a,o.seed+side*719,
     townStreetCutter(arteries,wet,.01),inside,true));
   }
  }else if(layout!=='grid')typed.push(...typedStreets(layout,poly,a,o.seed,gridAt));
  for(const [i,p] of (linkedParts?[]:regions).entries()){
   const ring=[...p.polygon,p.polygon[0]];
   if(!compact||p.layout!=='organic')typed.push(...cut(ring,'col',{ring:true}));
   const interior=(x,y)=>groundInside(x,y,p.polygon);
   const type=p.layout;
   if(type==='grid'){
    for(const t of rows)drawGrid(s0-.2,t,s1+.2,t,'col',interior);
    for(let b=0;b<bands.length-1;b++){
     const ta=bands[b],tb=bands[b+1],off=(b%2)*STEP/2;
     for(let s=Math.floor(s0/STEP)*STEP+off;s<=s1;s+=STEP)drawGrid(s,ta,s,tb,'loc',interior);
    }
   }else typed.push(...typedStreets(type,p.polygon,p.angle??a,o.seed+(i+1)*719,interior).map(joinSeam));
  }
  if(compact)for(const r of typed)r.narrow=true;
  roads=compact?[...typed,...roads]:[...roads,...typed];
  if(compact&&typed.length){
   // 境界や幹線へ伸ばした端も含め、橋・浅瀬の位置とは独立に水で切る。
   roads=townSpaceStreets(townDryStreets(roads,o.water),arteries);
  }
 }
 // 地区の外にある外周道路まで、指定された側の集散路だけを直進させる。
 const extensions=[];
 if(!modern&&(o.edgeLinks||clean)){
  const limit=o.edgeLinks?.maxKm??.65;
  for(const road of roads){
   const links=road.cls==='col'?o.edgeLinks:o.edgeLinks?.local;
   const autoCol=clean&&road.cls==='col';
   if(!links&&!autoCol)continue;
   const axis=road.cls==='col'?u:n;
   for(const [side,direction,idx] of [['south',-1,0],['north',1,road.pts.length-1]]){
    const point=road.pts[idx];
    const target=links?.[side];
    if(!target&&!autoCol)continue;
    if(mapDist(...point)<(clean?.03:MAIN))continue;
    const [x,y]=point,[dx,dy]=axis.map(v=>v*direction);
    let nearest=null;
    for(const {id,pts} of o.mapRoadSpecs||[])for(let i=1;i<pts.length;i++){
     const [ax,ay]=pts[i-1],ex=pts[i][0]-ax,ey=pts[i][1]-ay;
     const cross=dx*ey-dy*ex;
     if(Math.abs(cross)<1e-8)continue;
     if(!target){const el=Math.hypot(ex,ey)||1;if(Math.abs((dx*ex+dy*ey)/el)>.906)continue;}
     const distance=((ax-x)*ey-(ay-y)*ex)/cross;
     const position=((ax-x)*dy-(ay-y)*dx)/cross;
     if(distance>0&&distance<=limit&&position>=0&&position<=1&&(!nearest||distance<nearest.distance)){
      nearest={id,distance};
     }
    }
    if(!nearest)continue;
    if(target&&!(Array.isArray(target)?target.includes(nearest.id):nearest.id===target))continue;
    const steps=Math.ceil(nearest.distance/.025);
    let clear=true;
    for(let i=1;i<=steps;i++){
     const d=nearest.distance*i/steps;
     if(o.water&&o.water(x+dx*d,y+dy*d)){clear=false;break;}
    }
    if(clear){
     const dest=[x+dx*nearest.distance,y+dy*nearest.distance];
     if(clean)road.pts[idx]=dest;
     else extensions.push({cls:road.cls,pts:[point,dest]});
    }
   }
  }
 }
 // 行き先のない行き止まりと短道を整理（roadCleanup 有効時のみ）
 const clipRing=[...poly,poly[0]];
 const nearClipEdge=p=>townNear(p[0],p[1],clipRing,.2).d<.16;
 const nearWaterPt=p=>!!o.water&&(o.water(p[0],p[1])||[[.2,0],[-.2,0],[0,.2],[0,-.2]].some(([dx,dy])=>o.water(p[0]+dx,p[1]+dy)));
 const onBoardEdge=p=>o.boardW!=null&&(p[0]<.3||p[1]<.3||p[0]>o.boardW-.3||p[1]>o.boardH-.3);
 function trimRoads(list,blds){
  for(let iter=0;iter<(blds?6:8);iter++){
   let changed=false;
   const next=[];
   for(const r of list){
    const A=r.pts[0],B=r.pts[r.pts.length-1],dx=B[0]-A[0],dy=B[1]-A[1],L=Math.hypot(dx,dy);
    if(L<minRoad){changed=true;continue;}
    const l2=dx*dx+dy*dy,ts=[];
    if(onBoardEdge(A))ts.push(0);
    if(onBoardEdge(B))ts.push(1);
    const left=Math.min(A[0],B[0])-.03,right=Math.max(A[0],B[0])+.03;
    const bottom=Math.min(A[1],B[1])-.03,top=Math.max(A[1],B[1])+.03;
    const addSeg=(P,Q)=>{
     if(Math.max(P[0],Q[0])<left||Math.min(P[0],Q[0])>right||Math.max(P[1],Q[1])<bottom||Math.min(P[1],Q[1])>top)return;
     const ex=Q[0]-P[0],ey=Q[1]-P[1],den=dx*ey-dy*ex;
     if(Math.abs(den)>1e-8){
      const t=((P[0]-A[0])*ey-(P[1]-A[1])*ex)/den,s=((P[0]-A[0])*dy-(P[1]-A[1])*dx)/den;
      if(t>=-.025/L&&t<=1+.025/L&&s>=-.025/(Math.hypot(ex,ey)||1)&&s<=1+.025/(Math.hypot(ex,ey)||1))ts.push(Math.max(0,Math.min(1,t)));
     }
     for(const q of [P,Q]){const t=Math.max(0,Math.min(1,((q[0]-A[0])*dx+(q[1]-A[1])*dy)/l2));if(Math.hypot(A[0]+dx*t-q[0],A[1]+dy*t-q[1])<.028)ts.push(t);}
     if(townSegDist(A[0],A[1],P,Q)<.028)ts.push(0);
     if(townSegDist(B[0],B[1],P,Q)<.028)ts.push(1);
    };
    for(const q of list){if(q===r)continue;for(let i=1;i<q.pts.length;i++)addSeg(q.pts[i-1],q.pts[i]);}
    const minBx=Math.floor((Math.min(A[0],B[0])-.3)/BIN),maxBx=Math.floor((Math.max(A[0],B[0])+.3)/BIN);
    const minBy=Math.floor((Math.min(A[1],B[1])-.3)/BIN),maxBy=Math.floor((Math.max(A[1],B[1])+.3)/BIN);
    for(let bx=minBx;bx<=maxBx;bx++)for(let by=minBy;by<=maxBy;by++)for(const [P,Q] of mapBins.get(bx*65536+by)||[])addSeg(P,Q);
    let t0n=0,t1n=1;
    if(!blds){
     if(!ts.length){changed=true;continue;}
     const tMin=Math.min(...ts),tMax=Math.max(...ts);
     if(r.cls==='col'){if(tMin>1e-4)t0n=tMin;if(tMax<1-1e-4)t1n=tMax;}
     else{
      if(tMin>1e-4&&nearWaterPt(A))t0n=tMin;
      if(tMax<1-1e-4&&nearWaterPt(B))t1n=tMax;
     }
    }else{
     const tMin=ts.length?Math.min(...ts):1,tMax=ts.length?Math.max(...ts):0;
     const hasB=p=>blds.some(b=>Math.hypot(b.b.x-p[0],b.b.y-p[1])<.145);
     const bts=[];
     for(const b of blds){const t=Math.max(0,Math.min(1,((b.b.x-A[0])*dx+(b.b.y-A[1])*dy)/l2));if(Math.hypot(A[0]+dx*t-b.b.x,A[1]+dy*t-b.b.y)<.14)bts.push(t);}
     if(tMin>1e-4&&!hasB(A)){
      const candT=bts.filter(t=>t<tMin);
      const tCand=candT.length?Math.min(...candT):tMin;
      const pt=[A[0]+dx*tCand,A[1]+dy*tCand];
      t0n=(!hasB(pt)||nearWaterPt(pt))?tMin:tCand;
     }
     if(tMax<1-1e-4&&!hasB(B)){
      const candT=bts.filter(t=>t>tMax);
      const tCand=candT.length?Math.max(...candT):tMax;
      const pt=[A[0]+dx*tCand,A[1]+dy*tCand];
      t1n=(!hasB(pt)||nearWaterPt(pt))?tMax:tCand;
     }
    }
    const newL=(t1n-t0n)*L;
    if(newL<minRoad){changed=true;continue;}
    if(t0n>1e-4||t1n<1-1e-4){
     r.pts=[[A[0]+dx*t0n,A[1]+dy*t0n],[A[0]+dx*t1n,A[1]+dy*t1n]];
     changed=true;
    }
    next.push(r);
   }
   list=next;
   if(!changed)break;
  }
  return list;
 }
 const safeEnd=p=>!nearClipEdge(p)&&!nearWaterPt(p)&&mapDist(...p)>.22;
 if(modern){
  if(preserveFronts){
   const narrow=roads.filter(r=>r.narrow);
   roads=[...narrow,...townTrimNetwork(roads.filter(r=>!r.narrow),[...arteries,...narrow],safeEnd)];
  }else roads=townTrimNetwork(roads,arteries,safeEnd);
 }
 else if(clean)roads=trimRoads(roads,null);
 const streetIndex=modern&&townStreetIndex([...roads,...arteries],.34);
 const acute=modern&&townAcutePlots([...roads,...arteries]);
 // 斜めの幹線に浅く当たる街路は取り付きを省く。その街路が作る細い区画も空ける。
 const wedgeIndex=corridors&&layout==='grid'&&townStreetIndex(arteries,Math.hypot(D,STEP));
 const wedges=new Map();
 function inGridWedge(x,y){
  if(!wedgeIndex)return false;
  const [s,t]=toST([x,y]),band=bands.findIndex((v,i)=>i>0&&t>=bands[i-1]&&t<v);
  if(band<0)return false;
  const offset=(band-1)%2*STEP/2,col=Math.floor((s-offset)/STEP);
  const key=band+','+col;
  if(!wedges.has(key)){
   const left=col*STEP+offset,right=left+STEP,top=bands[band],bottom=bands[band-1];
   const ul=toXY(left,top),ur=toXY(right,top),ll=toXY(left,bottom),lr=toXY(right,bottom);
   const sides=[townSegment(ul,ur),townSegment(ur,lr),townSegment(lr,ll),townSegment(ll,ul)];
   const triangles=[];
   for(const m of wedgeIndex(...toXY((left+right)/2,(top+bottom)/2))){
    const cuts=sides.map(side=>townCross(side,m));
    if(cuts.filter(t=>t!==null).length!==2)continue;
    for(let i=0;i<sides.length;i++){
     const j=(i+1)%sides.length,a=sides[i],b=sides[j];
     if(cuts[i]===null||cuts[j]===null)continue;
     const shallow=[a,b].some(seg=>Math.abs(m.dx*seg.dx+m.dy*seg.dy)>.8660254*m.len*seg.len);
     if(shallow)triangles.push([[a.A[0]+a.dx*cuts[i],a.A[1]+a.dy*cuts[i]],a.B,
      [b.A[0]+b.dx*cuts[j],b.A[1]+b.dy*cuts[j]]]);
    }
   }
   wedges.set(key,triangles);
  }
  return wedges.get(key).some(poly=>groundInside(x,y,poly));
 }
 // 道の辺を升に入れ、建物が道にかからないようにする
 const roadBins=new Map();
 for(const r of [...roads,...extensions])for(let i=0;i<r.pts.length-1;i++){const A=r.pts[i],B=r.pts[i+1];for(let bx=Math.floor((Math.min(A[0],B[0])-.3)/BIN);bx<=Math.floor((Math.max(A[0],B[0])+.3)/BIN);bx++)for(let by=Math.floor((Math.min(A[1],B[1])-.3)/BIN);by<=Math.floor((Math.max(A[1],B[1])+.3)/BIN);by++)addBin(roadBins,bx*65536+by,[A,B,W(r)]);}
 const useCore=!o.industrial&&(o.core||o.rules?.coreDistrict&&T>=2);
 const cf=useCore?townPolygonFrame(poly,a):null;
 const narrowCore=!!(useCore&&(layout==='roadside'||Math.min(cf.rx,cf.ry)<1.1));
 const artClearW=narrowCore?TOWN_ART_PAVEMENT*.72:TOWN_W.art;
 const roadClear=(x,y,m)=>{for(const [A,B,w] of roadBins.get(Math.floor(x/BIN)*65536+Math.floor(y/BIN))||[])if(townSegDist(x,y,A,B)<(narrowCore?w*.72:w)/2+m)return false;return mapDist(x,y)>=artClearW/2+m;};
 // 小公園（住宅地区・trees 有効時のみ。建物を置く前に区画を確保する）
 const blocks=[],parks=[];
 const inPark=(x,y,m=0)=>blocks.some(b=>{const dx=x-b.x,dy=y-b.y,bu=dx*b.u[0]+dy*b.u[1],bv=-dx*b.u[1]+dy*b.u[0];return Math.abs(bu)<b.hu+m&&Math.abs(bv)<b.hv+m;});
 if(addTrees&&o.detail&&!o.industrial){
  const isAhmadi=o.id==='ahmadi',isKhiran=o.id==='khiran';
  const parkTarget=Math.max(1,Math.min(20,Math.round(o.target/(isAhmadi?65:isKhiran?110:105))));
  const pRnd=townRng(o.seed+7717),pCands=[];
  for(let band=0;band<bands.length-1;band++){
   const ta=bands[band],tb=bands[band+1],start=Math.floor(s0/STEP)*STEP+(band%2)*STEP/2;
   for(let block=0;start+block*STEP<s1;block++){
    const [x,y]=toXY(start+block*STEP+STEP/2,(ta+tb)/2);
    pCands.push({x,y,k:pRnd()});
   }
  }
  pCands.sort((A,B)=>A.k-B.k);
  const hu=.13,hv=.12;
  for(const q of pCands){
   if(parks.length>=parkTarget)break;
   if(parks.some(p=>Math.hypot(p.x-q.x,p.y-q.y)<(isAhmadi?.48:.62)))continue;
   const pts=[[-1,-1],[1,-1],[1,1],[-1,1],[0,0]].map(([i,j])=>[q.x+u[0]*hu*i+n[0]*hv*j,q.y+u[1]*hu*i+n[1]*hv*j]);
   if(!pts.every(([x,y])=>!wet(x,y)&&roadClear(x,y,.03)))continue;
   const pk={kind:'park',x:q.x,y:q.y,u:[u[0],u[1]],hu,hv,ang:a};
   blocks.push(pk);parks.push(pk);
  }
 }
 // 詳細地区では生活道路の間の街区を列で埋める。既存の街路とその接続は上で確定済み。
 const cand=[];
 const detail=o.detail;
 if(detail&&layout==='grid'){
  const offsets=indBlocks?[.14,.34,.62,.82]:o.industrial?[.12,.36]:[.105,.24,.375],spacing=o.industrial?.18:.115;
  for(let band=0;band<bands.length-1;band++){
   const ta=bands[band],tb=bands[band+1],start=Math.floor(s0/STEP)*STEP+(band%2)*STEP/2;
   for(let block=0;start+block*STEP<s1;block++)for(const [row,offset] of offsets.entries()){
    const s=start+block*STEP+offset;
    for(let t=ta+.075;t<tb-.065;t+=spacing){
     const [x,y]=toXY(s,t+(rnd()-.5)*.02);
     if(gridAt(x,y)&&!wet(x,y)&&roadClear(x,y,.045)&&(!blocks.length||!inPark(x,y,.02)))cand.push({x,y,ang:a+(row===0?-1:1)*Math.PI/2,k:rnd(),row,block,band,part:-1});
    }
   }
  }
 }
 if(!detail||layout!=='grid'||parts.length){
  const frontage=layout==='roadside'||compact&&parts.length&&!linkedParts?[...roads,...arteries]:roads;
  for(const r of frontage){
   const width=r.map?artClearW:(narrowCore?W(r)*.72:W(r)),front=compact&&(linkedParts||layout==='roadside'||r.narrow||r.map);
   const setbacks=narrowCore?[.026,.048,.072,.098]:linkedParts?[.037,.049,.062,.076,.090]:front?
    (layout==='organic'?[.055,.075]:[.045,.062]):modern?[.10,.23]:r.cls==='loc'?[.1,.29]:[.1];
   const sites=townAlong(r.pts,narrowCore?.025:front?.045:modern?.055:.06,narrowCore?.038:linkedParts?.041:front?.061:modern?.075:.1);
   if(r.openEnd||r.frontage)sites.push(...townAlong(r.pts,townLen(r.pts)-.026,1));
   for(const p of sites){
    if(r.map&&wet(p.x,p.y))continue;
    const ang=Math.atan2(p.ty,p.tx);
    for(const sd of [-1,1])for(const setback of setbacks){
     const off=width/2+setback;
     const x=p.x-p.ty*off*sd,y=p.y+p.tx*off*sd,part=partAt(x,y);
     if((!detail||layout!=='grid'||part>=0)&&(!modern||!wet(x,y)))cand.push({x,y,ang,k:rnd(),part,front,road:r,along:p.s});
    }
   }
  }
 }
 // 旧市街の面積あたりの配分は格子の2.5倍。町全体の枠の内側で振り替える。
 const totalArea=townArea(poly),areas=[totalArea-regions.reduce((sum,p)=>sum+p.area,0),...regions.map(p=>p.area)];
 const weights=divider?[1,1]:areas.map((area,i)=>area*(compact&&regions[i-1]?.layout==='organic'?2.5:1));
 const totalWeight=weights.reduce((sum,w)=>sum+w,0);
 const quotas=weights.map(w=>w/totalWeight*o.target),counts=quotas.map(Math.floor),placedCounts=counts.map(()=>0);
 const overflowOrder=quotas.map((q,i)=>i).sort((i,j)=>(quotas[j]-counts[j])-(quotas[i]-counts[i]));
 for(let i=0,remaining=o.target-counts.reduce((a,b)=>a+b,0);i<remaining;i++)counts[overflowOrder[i]]++;
 // 小さな旧市街は街路沿いの候補を先に使い、街区の内側でも枠を埋められるようにする。
 if(detail&&!compact)for(const [part,p] of regions.entries()){
  const ang=p.angle??a,{cx,cy,rx,ry}=townPolygonFrame(p.polygon,ang),u=Math.cos(ang),v=Math.sin(ang);
  for(let i=-rx;i<=rx;i+=.065)for(let j=-ry;j<=ry;j+=.068){
   const x=cx+i*u-j*v,y=cy+i*v+j*u;
   if(partAt(x,y)===part&&!wet(x,y)&&roadClear(x,y,.012))cand.push({x,y,ang,part,compact:true,k:1+rnd()});
  }
 }
 // 中心区画ルール（基本密度はそのまま維持し、主要市街の中心区画だけ高密度・高層化。狭小地では道を細くして建物を詰める）
 let coreX=0,coreY=0,coreR=0;
 if(useCore){
  coreX=o.core?.at?.[0]??cf.cx; coreY=o.core?.at?.[1]??cf.cy;
  coreR=o.core?.radius??(narrowCore?Math.max(1.2,Math.min(2.6,Math.hypot(cf.rx,cf.ry)*.78)):Math.max(.65,Math.min(1.6,Math.hypot(cf.rx,cf.ry)*.45)));
  const cu=Math.cos(a),cv=Math.sin(a),step=narrowCore?.056:.072;
  for(const q of cand)if(Math.hypot(q.x-coreX,q.y-coreY)<=coreR){q.core=true;q.k*=.6;}
  for(let i=-coreR;i<=coreR;i+=step)for(let j=-coreR;j<=coreR;j+=step){
   if(i*i+j*j>coreR*coreR)continue;
   const x=coreX+i*cu-j*cv,y=coreY+i*cv+j*cu,part=partAt(x,y);
   if(!wet(x,y)&&roadClear(x,y,narrowCore?.004:.008)&&(!blocks.length||!inPark(x,y,.012)))cand.push({x,y,ang:a,part,core:true,k:.15+rnd()*.6});
  }
  const boost=Math.round(o.target*((o.core?.densityMult??(narrowCore?2.4:1.55))-1));
  if(boost>0)counts[0]+=boost;
 }
 if(o.focus)for(const q of cand){
  const distance=Math.min(...o.focus.map(([x,y,r])=>Math.hypot(x-q.x,y-q.y)/r));
  q.k+=.8*Math.min(distance*distance,2);
  q.central=compact&&layout==='grid'&&q.part<0&&distance<=1;
 }
 cand.sort((A,B)=>A.k-B.k);
 const keys=o.industrial?[['obTanks',.3],['obWarehouse',.32],['obHangar',.14],['obDepot',.12],['obContainers',.12]]:null;
 const foot=o.foot,heights=o.heights,shapeRnd=townRng(o.seed+100003),hr=townRng(o.seed+9133);
 function shapeFor(h){const ratio=h/.17,choice=shapeRnd();shapeRnd();
  if(keys){let k=0,acc=keys[0][1];while(choice>acc&&k<keys.length-1)acc+=keys[++k][1];return {key:keys[k][0],vertical:1};}
  let pair,first;if(ratio<.85){pair=['obHouseFlat','obBlockFlat'];first=choice<.75?0:1;}else if(ratio<1.2){pair=['obBlockFlat','obDome'];first=choice<.7?0:1;}else if(ratio<1.6){pair=['obDome','obOffice'];first=choice<.5?0:1;}else{pair=['obOffice','obTowerME'];first=choice<.55?0:1;}
  const scale=k=>ratio/heights[k],valid=k=>scale(k)>=.7&&scale(k)<=1.35;let key=pair[first];if(!valid(key)){const ot=pair[1-first];key=valid(ot)?ot:(Math.abs(scale(key)-1)<=Math.abs(scale(ot)-1)?key:ot);}
  return {key,vertical:Math.max(.7,Math.min(1.35,scale(key)))};}
 const box=(x,y,ang,w,d)=>({x,y,u:[Math.cos(ang),Math.sin(ang)],v:[-Math.sin(ang),Math.cos(ang)],hw:w/2,hd:d/2,ang});
 const corners=b=>[[-1,-1],[1,-1],[1,1],[-1,1],[0,0]].map(([i,j])=>[b.x+b.u[0]*b.hw*i+b.v[0]*b.hd*j,b.y+b.u[1]*b.hw*i+b.v[1]*b.hd*j]);
 const overlap=(p,q,m)=>{for(const ax of [p.u,p.v,q.u,q.v]){const dist=Math.abs((q.x-p.x)*ax[0]+(q.y-p.y)*ax[1]);const rp=(p.hw+m)*Math.abs(p.u[0]*ax[0]+p.u[1]*ax[1])+(p.hd+m)*Math.abs(p.v[0]*ax[0]+p.v[1]*ax[1]);const rq=(q.hw+m)*Math.abs(q.u[0]*ax[0]+q.u[1]*ax[1])+(q.hd+m)*Math.abs(q.v[0]*ax[0]+q.v[1]*ax[1]);if(dist>rp+rq)return false;}return true;};
 const placed=[],placedBins=new Map(),ZONE=2.4;
 const fronts=new Map();
 const eastAsia=o.rules?.buildingStyle==='eastAsia';
 function placeBuilding(q,key,scale,vertical,h,tint,stretch=1){
  const b=box(q.x,q.y,q.ang,foot[key][0]*scale*stretch,foot[key][1]*scale),margin=detail&&!o.industrial?.005:.012;
  const bMargin=q.core?.0016:eastAsia&&!o.industrial?.0035:detail&&!o.industrial?.006:T>=2&&!o.industrial?.007:margin;
  const bucket=divider?streetSide(q.x,q.y):q.part+1;
  if(placedCounts[bucket]>=counts[bucket])return false;
  if(o.waterHits?.(b)||modern&&(corners(b).some(p=>acute(...p)||inGridWedge(...p))||streetIndex(b.x,b.y).some(s=>townSegmentHitsBox(
   b,s,(s.road.map?artClearW:(narrowCore?W(s.road)*.72:W(s.road)))/2+margin))))return false;
  if(!corners(b).every(([x,y])=>!wet(x,y)&&(!parts.length||partAt(x,y)===q.part)&&roadClear(x,y,margin)&&(!blocks.length||!inPark(x,y,margin))))return false;
  const bk=Math.floor(b.x/BIN)*65536+Math.floor(b.y/BIN);let hit=false;
  for(let dx=-1;dx<=1&&!hit;dx++)for(let dy=-1;dy<=1&&!hit;dy++)for(const p of placedBins.get(bk+dx*65536+dy)||[])if(overlap(p.b,b,bMargin)){hit=true;break;}
  if(hit)return false;
  const [s,t]=toST([b.x,b.y]),zone=o.id+':'+Math.floor(s/ZONE)+','+Math.floor(t/ZONE);
  if(preserveFronts&&q.road?.narrow)addBin(fronts,q.road,q.along);
  const p={key,b,s:scale,vertical,h,damage:0,zone,tint,stretch};placed.push(p);placedCounts[bucket]++;addBin(placedBins,bk,p);return true;
 }
 const effTarget=counts.reduce((a,b)=>a+b,0);
 if(detail&&!o.industrial){
  if(Array.isArray(o.landmarks)&&o.landmarks.length){
   for(const lm of o.landmarks){
    const key=lm.key, sc=lm.scale??.16, vert=lm.vertical??1, tint=lm.tint??0xffffff;
    const tx=lm.at?.[0]??(useCore?coreX:o.x), ty=lm.at?.[1]??(useCore?coreY:o.y);
    let ok=placeBuilding({x:tx,y:ty,ang:lm.ang??a,part:partAt(tx,ty),core:true},key,sc,vert,heights[key]*sc*vert,tint);
    if(!ok){
     const near=[...cand].sort((A,B)=>Math.hypot(A.x-tx,A.y-ty)-Math.hypot(B.x-tx,B.y-ty));
     for(const q of near){ if(placeBuilding(q,key,sc,vert,heights[key]*sc*vert,tint)){ ok=true; break; } }
    }
   }
  }
  const landmarks=eastAsia
   ?[['obTowerTwin',.12,1.15,0xd0d6dc],['obOffice',.15,1.15,0xcfd6dc],['obSchool',.18,1,0xd4d0c8],['obWaterTower',.10,1.55,0xc8d0d6]]
   :[['obDome',.145,1,0xe5caaa],['obSchool',.18,1,0xc7bca4],['obWaterTower',.10,1.55,0xd0d8ce]];
  const maxLm=(Array.isArray(o.landmarks)?o.landmarks.length:0)+(detail.landmarks??0);
  for(const q of cand){
   if(placed.length>=Math.min(maxLm,effTarget))break;
   if(placed.some(p=>Math.hypot(p.b.x-q.x,p.b.y-q.y)<1.1))continue;
   const [key,scale,vertical,tint]=landmarks[placed.length%landmarks.length];
   placeBuilding(q,key,scale,vertical,heights[key]*scale*vertical,tint);
  }
 }
 const works=[
  ['obTanks','obPipeRack'],['obWarehouse','obWarehouse'],['obPipeRack','obFactory'],['obFactory','obTanks'],
 ];
 const indSets=[
  ['obTanks','obTanks','obTanks','obPipeRack'],
  ['obWarehouse','obWarehouse','obWarehouse','obFactory'],
  ['obPipeRack','obFactory','obPipeRack','obTanks'],
  ['obFactory','obWarehouse','obTanks','obPipeRack']
 ];
 const stucco=eastAsia?[0xd8dad6,0xc9cfd3,0xdcd6cb,0xc1c8cd,0xcec8bf,0xbdc4c8]:[0xe1c9aa,0xd3b99a,0xcbb89b,0xdad0be,0xe8d7b7,0xbca992];
 if(corridors&&preserveFronts&&detail){
  const index=townStreetIndex([...roads,...arteries],.04);
  // 道沿いの町では、枝道の奥と集落の通りの両端にも家を配る。
  for(const r of roads)for(const end of [r.pts[0],r.pts.at(-1)]){
   if(index(...end).some(seg=>seg.road!==r&&townProject(end,seg).d<.028)||
      placed.some(({b})=>Math.hypot(b.x-end[0],b.y-end[1])<.145))continue;
   for(const q of cand){
    if(q.road!==r||Math.hypot(q.x-end[0],q.y-end[1])>=.12)continue;
    const key=eastAsia?'obHouseFlat':'obCourtyardHouse',scale=eastAsia?.105:.066;
    if(placeBuilding(q,key,scale,1,heights[key]*scale,stucco[0]))break;
   }
  }
 }
 for(const q of cand){
  if(placed.length>=effTarget)break;
  if(detail){
   const r=shapeRnd(),small=q.front&&layout!=='organic';
   if(eastAsia&&!o.industrial){
    const key=q.core?(r<.28?'obBlockFlat':r<.56?'obOffice':r<.78?'obTower':r<.94?'obTowerME':'obTowerTwin')
     :T>=2?(r<.44?'obBlockFlat':r<.72?'obOffice':r<.86?'obTowerME':'obHouseFlat')
     :(r<.58?'obHouseFlat':'obBlockFlat');
    const scale=(narrowCore&&q.core?.064:q.core?.080:T>=2?.086:.076)+r*(narrowCore?.018:.022);
    const vertical=q.core?(['obTower','obTowerME','obTowerTwin'].includes(key)?1.28+r*.38:1.10+r*.32):(key==='obTowerME'?1.12+r*.32:1.0+r*.32);
    const tint=stucco[Math.floor(shapeRnd()*stucco.length)];
    placeBuilding(q,key,scale,vertical,heights[key]*scale*vertical,tint);
    continue;
   }
   const scale=o.industrial?.12+r*.028:(linkedParts&&q.part>=0?.054:small?.059:q.compact?.062:.077)+r*.025;
   const key=indBlocks?indSets[(q.block+q.band*3)%indSets.length][q.row%4]:o.industrial?works[(q.block+q.band*3)%works.length][q.row]:r<.52?'obCourtyardHouse':'obCourtyardVilla';
   const tint=o.industrial?(key==='obTanks'?0xc4c6b7:key==='obPipeRack'?0xc7ac84:0xc2b9a7):stucco[Math.floor(shapeRnd()*stucco.length)];
   if(q.central&&placeBuilding(q,key,scale*1.12,1/1.12,heights[key]*scale,tint,1.8))continue;
   placeBuilding(q,key,scale,1,heights[key]*scale,tint);
  }else{
   const h0=(.16+hr()*.2)*(T>=2?.75:.5),{key,vertical}=shapeFor(h0);
   placeBuilding(q,key,.17,vertical,keys?heights[key]*.17:h0);
  }
 }
 if(modern)roads=townTrimNetwork(roads,arteries,p=>safeEnd(p)&&placed.some(({b})=>Math.hypot(b.x-p[0],b.y-p[1])<.145),preserveFronts?fronts:null);
 else if(clean)roads=trimRoads(roads,placed);
 if(corridors){
  const mapIndex=townStreetIndex(arteries,.16);
  for(const road of roads)townArterialEnds(road,mapIndex);
 }
 // 工業地区の外周柵（見た目のみ）
 const fences=[];
 if(indBlocks){
  for(let i=0;i<poly.length;i++){
   const A=poly[i],B=poly[(i+1)%poly.length],L=Math.hypot(B[0]-A[0],B[1]-A[1]),steps=Math.max(1,Math.ceil(L/.14));
   for(let k=0;k<steps;k++){
    const p=[A[0]+(B[0]-A[0])*k/steps,A[1]+(B[1]-A[1])*k/steps],q=[A[0]+(B[0]-A[0])*(k+1)/steps,A[1]+(B[1]-A[1])*(k+1)/steps];
    const mx=(p[0]+q[0])/2,my=(p[1]+q[1])/2;
    if((!o.water||!o.water(mx,my))&&roadClear(mx,my,.05))fences.push([p,q]);
   }
  }
 }
 // 街路樹・中庭の木・小公園の木・キラン水際のヤシ並木（見た目のみ。groundForests には入れない）
 const trees=[];
 if(addTrees&&!o.industrial){
  const tRnd=townRng(o.seed+49157),isAhmadi=o.id==='ahmadi',isKhiran=o.id==='khiran';
  const bldClear=(x,y,m)=>{const bk=Math.floor(x/BIN)*65536+Math.floor(y/BIN);for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(const p of placedBins.get(bk+dx*65536+dy)||[]){const b=p.b,vx=x-b.x,vy=y-b.y,bu=vx*b.u[0]+vy*b.u[1],bv=vx*b.v[0]+vy*b.v[1];if(Math.abs(bu)<b.hw+m&&Math.abs(bv)<b.hd+m)return false;}return true;};
  const treeBins=new Map();
  const tryTree=(x,y,kind,minGap=.048)=>{
   const isPalm=kind==='palm';
   if(wet(x,y)||!roadClear(x,y,isPalm?.022:.016)||!bldClear(x,y,isPalm?.015:.009))return false;
   const bk=Math.floor(x/BIN)*65536+Math.floor(y/BIN);
   for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(const t of treeBins.get(bk+dx*65536+dy)||[]){
    const g=(isPalm&&t.kind==='palm')?minGap:(!isPalm&&t.kind!=='palm')?minGap*.52:minGap*.72;
    if(Math.hypot(t.x-x,t.y-y)<g)return false;
   }
   const item={x,y,kind,s:isPalm?.049+tRnd()*.02:.012+tRnd()*.008,rot:tRnd()*Math.PI*2};
   trees.push(item);addBin(treeBins,bk,item);return true;
  };
  // 1) 小公園内のヤシと低木（公園は木を密に）
  for(const pk of parks){
   for(let i=0;i<10;i++){
    const lx=(tRnd()*2-1)*(pk.hu-.022),ly=(tRnd()*2-1)*(pk.hv-.022);
    const x=pk.x+pk.u[0]*lx-pk.u[1]*ly,y=pk.y+pk.u[1]*lx+pk.u[0]*ly;
    tryTree(x,y,'palm',.044);
   }
   for(let i=0;i<48;i++){
    const lx=(tRnd()*2-1)*(pk.hu-.015),ly=(tRnd()*2-1)*(pk.hv-.015);
    const x=pk.x+pk.u[0]*lx-pk.u[1]*ly,y=pk.y+pk.u[1]*lx+pk.u[0]*ly;
    tryTree(x,y,'shrub',.042);
   }
  }
  // 2) 街路樹（集散路と生活道路の両側。生活道路はまばら）
  for(const r of roads){
   if(r.cls!=='col'&&r.cls!=='loc')continue;
   const isCol=r.cls==='col';
   const step=isCol?(isAhmadi?.085:isKhiran?.11:.12):(isAhmadi?.13:isKhiran?.19:.22);
   const prob=isCol?(isAhmadi?.92:isKhiran?.82:.78):(isAhmadi?.85:isKhiran?.62:.55);
   const palmP=isCol?.6:.4,off=W(r)/2+.03;
   for(const p of townAlong(r.pts,.06,step)){
    for(const sd of [-1,1]){
     if(tRnd()>prob)continue;
     const kind=tRnd()<palmP?'palm':'shrub';
     const x=p.x-p.ty*off*sd+(tRnd()-.5)*.012,y=p.y+p.tx*off*sd+(tRnd()-.5)*.012;
     tryTree(x,y,kind,isAhmadi?.042:.048);
    }
   }
  }
  // 3) 中庭の木（建物の周囲・街区内の空き地）
  const yardTries=isAhmadi?3:2,yardProb=isAhmadi?.85:isKhiran?.55:.42,yardPalmP=isAhmadi?.38:isKhiran?.42:.35;
  for(const p of placed){
   const b=p.b;
   for(let k=0;k<yardTries;k++){
    if(tRnd()>yardProb)continue;
    const kind=tRnd()<yardPalmP?'palm':'shrub';
    const ang=tRnd()*Math.PI*2,dist=Math.max(b.hw,b.hd)+(kind==='palm'?.026:.015)+tRnd()*.034;
    const x=b.x+Math.cos(ang)*dist,y=b.y+Math.sin(ang)*dist;
    tryTree(x,y,kind,isAhmadi?.042:.05);
   }
  }
  // 4) キランの水際ヤシ並木
  if(isKhiran&&o.water){
   const xs=poly.map(p=>p[0]),ys=poly.map(p=>p[1]);
   const xMin=Math.min(...xs),xMax=Math.max(...xs),yMin=Math.min(...ys),yMax=Math.max(...ys);
   for(let x=xMin;x<=xMax;x+=.095)for(let y=yMin;y<=yMax;y+=.095){
    if(wet(x,y))continue;
    const nearW=[[.12,0],[-.12,0],[0,.12],[0,-.12],[.09,.09],[-.09,.09],[.09,-.09],[-.09,-.09]].some(([dx,dy])=>o.water(x+dx,y+dy));
    if(nearW)tryTree(x+(tRnd()-.5)*.028,y+(tRnd()-.5)*.028,tRnd()<.8?'palm':'shrub',.068);
   }
  }
 }
 const xs=poly.map(p=>p[0]),ys=poly.map(p=>p[1]),c=[(Math.min(...xs)+Math.max(...xs))/2,(Math.min(...ys)+Math.max(...ys))/2],Redge=Math.max(...poly.map(p=>Math.hypot(p[0]-c[0],p[1]-c[1])));
 const tee=roads.filter(r=>r.cls==='loc').length;
 if(narrowCore)for(const r of roads)r.widthKm=(r.widthKm??townRoadWidth(r,Wc,Wl))*.72;
 return {c,R0:Redge/1.24,Redge,grow:1,arms:[],roads:[...roads,...extensions],blocks,plaza:null,compound:null,parks,fences,trees,facilities:[],buildings:placed,tee,dead:0,W:{art:artClearW,col:narrowCore?Wc*.72:Wc,loc:narrowCore?Wl*.72:Wl}};
}

function townPlan(o){
 const grow=o.grow||1,rnd=townRng(o.seed),T=o.tier,layout=o.layout,Wc=TOWN_W.col[T],Wl=TOWN_W.loc[T];
 const compact=!!o.rules?.compactStreets&&layout==='organic';
 const R0=Math.sqrt(o.target*.19*.17/(.42*Math.PI))*grow,Redge=R0*1.24,wob=[rnd()*6.3,rnd()*6.3];
 // ① 幹線: 地図の道のうち、拠点の近くを通るものを、中心から外へ向かう腕に分ける。拠点にいちばん近い道の点を町の中心にする
 let best=null;for(const r of o.roads){const n=townNear(o.site[0],o.site[1],r.pts,.6);if(n.d<.6&&(!best||n.d<best.d))best={...n,r};}
 let c=o.site.slice();if(best){const a=best.r.pts[best.i],b=best.r.pts[best.i+1],dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy,t=Math.max(0,Math.min(1,((o.site[0]-a[0])*dx+(o.site[1]-a[1])*dy)/l));c=[a[0]+dx*t,a[1]+dy*t];}
 const [cx,cy]=c,reach=Redge+1.2,arms=[];
 for(const r of o.roads){const n=townNear(cx,cy,r.pts,.6);if(n.d>.6)continue;const a=r.pts[n.i],b=r.pts[n.i+1],dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy,t=Math.max(0,Math.min(1,((cx-a[0])*dx+(cy-a[1])*dy)/l)),p=[a[0]+dx*t,a[1]+dy*t];
  for(const dir of [1,-1]){const pts=[p];let L=0,i=dir>0?n.i+1:n.i;while(i>=0&&i<r.pts.length&&L<reach){const q=r.pts[i],last=pts[pts.length-1],d=Math.hypot(q[0]-last[0],q[1]-last[1]);if(d<1e-9){i+=dir;continue;}if(L+d>reach){const f=(reach-L)/d;pts.push([last[0]+(q[0]-last[0])*f,last[1]+(q[1]-last[1])*f]);L=reach;break;}pts.push(q);L+=d;i+=dir;}
   if(L>.4){const q=townAlong(pts,Math.min(.8,L*.5),1)[0];arms.push({pts,ang:Math.atan2(q.y-cy,q.x-cx),main:r.type==='main',id:r.id});}}}
 arms.sort((a,b)=>(b.main-a.main)||(townLen(b.pts)-townLen(a.pts)));
 // 地区を埋める町（o.angle あり）は、隣の区画と街路の向きを揃える。
 const mainAng=o.angle??(arms.length?arms[0].ang:rnd()*Math.PI*2);
 const roads=arms.map(a=>({cls:'art',pts:a.pts,map:true}));
 const W=r=>townRoadWidth(r,Wc,Wl);
 const edge=(x,y)=>{const t=Math.atan2(y-cy,x-cx);return Redge*(1+.07*Math.sin(2*t+wob[0])+.05*Math.sin(3*t+wob[1]));};
 const outside=(x,y)=>Math.hypot(x-cx,y-cy)>edge(x,y);
 const blocks=[];   // 広場・本営の敷地・公園（向きのある長方形）
 let plazaRadius=0;
 const inBlock=(x,y,m=0)=>blocks.some(b=>{const dx=x-b.x,dy=y-b.y,u=dx*b.u[0]+dy*b.u[1],v=-dx*b.u[1]+dy*b.u[0];return Math.abs(u)<b.hu+m&&Math.abs(v)<b.hv+m;});
 const addBlock=(kind,x,y,ang,hu,hv)=>{const b={kind,x,y,u:[Math.cos(ang),Math.sin(ang)],hu,hv,ang};blocks.push(b);return b;};
 const wet=o.wet;
 // 水と町の外で道を切る
 function cut(pts,cls,extra={}){let cur=[];const out=[];const fine=[];for(let i=0;i<pts.length-1;i++){const [ax,ay]=pts[i],[bx,by]=pts[i+1],n=Math.max(1,Math.ceil(Math.hypot(bx-ax,by-ay)/.05));for(let k=0;k<n;k++)fine.push([ax+(bx-ax)*k/n,ay+(by-ay)*k/n]);}fine.push(pts[pts.length-1]);
  for(const p of fine){if(wet(p[0],p[1])||inBlock(p[0],p[1],.02)){if(cur.length>1)out.push(cur);cur=[];}else cur.push(p);}if(cur.length>1)out.push(cur);
  for(const s of out)if(townLen(s)>.25)roads.push({cls,pts:s,...extra});}
 // 道を伸ばす。別の道に当たれば T 字、町の外れ・水・広場に当たれば行き止まり。平行に近い生活道路に寄りすぎたら止める
 const junctions=[];
 function march(x,y,ang,{from=null,max=3,turn=0,stopNear=null,curve=0}={}){const pts=[[x,y]];let L=0,a=ang,end='dead',hit=null;
  while(L<max){a+=turn+(curve?(rnd()-.5)*curve:0);const nx=x+Math.cos(a)*.04,ny=y+Math.sin(a)*.04;
   if(outside(nx,ny)||wet(nx,ny)||inBlock(nx,ny,.03)){if(wet(nx,ny)&&pts.length>2){pts.pop();}break;}
   if(stopNear&&stopNear(nx,ny)){break;}
   let h=null;for(const r of roads){if(r===from&&L<.2)continue;const n=townNear(nx,ny,r.pts,Math.max(W(r)/2+Wl/2,.3));if(n.d<W(r)/2+Wl/2){h={r,n};break;}
    if(r.cls==='loc'&&L>.12&&n.d<.3){const p=r.pts[n.i],q=r.pts[n.i+1],dl=Math.hypot(q[0]-p[0],q[1]-p[1])||1,cos=Math.abs(((q[0]-p[0])*Math.cos(a)+(q[1]-p[1])*Math.sin(a))/dl);if(cos>.75){h={near:true};break;}}}
   if(h){if(!h.near){const r=h.r,p=r.pts[h.n.i],q=r.pts[h.n.i+1],dx=q[0]-p[0],dy=q[1]-p[1],l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((nx-p[0])*dx+(ny-p[1])*dy)/l)):0;pts.push([p[0]+dx*t,p[1]+dy*t]);end='tee';hit=r;}break;}
   x=nx;y=ny;L+=.04;if(pts.length===1||Math.hypot(x-pts[pts.length-1][0],y-pts[pts.length-1][1])>.12)pts.push([x,y]);}
  if(end==='dead'&&(pts[pts.length-1][0]!==x||pts[pts.length-1][1]!==y)&&!wet(x,y))pts.push([x,y]);
  return {pts,end,hit};}
 function addLocal(res,{min=.25,trim=0}={}){let {pts,end}=res;if(townLen(pts)<min)return null;
  if(trim&&end==='tee'&&townLen(pts)>min+trim+.1){const keep=townAlong(pts,0,.04,townLen(pts)-trim);pts=keep.map(p=>[p.x,p.y]);end='dead';}
  const r={cls:'loc',pts,end};roads.push(r);if(end==='tee')junctions.push(pts[pts.length-1]);junctions.push(pts[0]);return r;}
 const tooCloseJ=(x,y,m=.2)=>junctions.some(j=>Math.hypot(j[0]-x,j[1]-y)<m);
 // 道から直角に生活道路を出す（両側、片側ずつ半分ずらして十字を避ける）
 function ribs(road,{step=.48,s0=.2,sides=[1,-1],max=3,deadP=.2,jitter=0,curve=0,turn=0,min=.25,sEnd=Infinity,len=null,stopNear=null}={}){
  for(const sd of sides){for(const p of townAlong(road.pts,s0+(sd<0?step/2:0),step,sEnd)){if(tooCloseJ(p.x,p.y,.22))continue;const a=Math.atan2(p.tx*sd,-p.ty*sd)+(jitter?(rnd()-.5)*jitter:0);
   const x=p.x+Math.cos(a)*(W(road)/2),y=p.y+Math.sin(a)*(W(road)/2);const res=march(x,y,a,{from:road,max:len?len[0]+rnd()*(len[1]-len[0]):max,curve,turn:turn*(rnd()-.5),stopNear});res.pts[0]=[p.x,p.y];addLocal(res,{min,trim:rnd()<deadP?.22:0});}}}

 // ② 集散路と ③ 生活道路
 const modern=layout==='organic'||layout==='radial';
 const anchors=modern?o.roads.filter(r=>townNear(cx,cy,r.pts,reach).d<=reach).map(r=>({cls:'art',pts:r.pts,map:true})):[];
 const safeEnd=p=>Math.hypot(p[0]-cx,p[1]-cy)<edge(...p)-.18&&
  [[0,0],[.19,0],[-.19,0],[0,.19],[0,-.19]].every(([x,y])=>!wet(p[0]+x,p[1]+y))&&
  !anchors.some(r=>townNear(...p,r.pts,.18).d<.18);
 let plaza=null,compound=null;
 if(o.hq){const angs=arms.map(a=>a.ang).sort((a,b)=>a-b);let best=mainAng+Math.PI,g=0;for(let i=0;i<angs.length;i++){const a=angs[i],b=i+1<angs.length?angs[i+1]:angs[0]+Math.PI*2;if(b-a>g){g=b-a;best=a+g/2;}}
  const L=T>=2?.73:.55,hv=T>=2?.36:.28;let d0=.14;const tries=[];for(const dd of (layout==='radial'?[.31,.55,.8,1.1]:[.14,.45,.8,1.1]))for(let k=0;k<=8;k++)for(const sg of (k?[1,-1]:[1]))tries.push([sg*k*.2,dd]);for(const [off,dd] of tries){d0=dd;const a=best+off,mx=cx+Math.cos(a)*(d0+L/2),my=cy+Math.sin(a)*(d0+L/2),u=[Math.cos(a),Math.sin(a)];let dry=true;for(const i of [-1,0,1])for(const j of [-1,0,1]){const x=mx+u[0]*L/2*i-u[1]*hv*j,y=my+u[1]*L/2*i+u[0]*hv*j;if(wet(x,y)||o.roads.some(r=>townNear(x,y,r.pts,TOWN_W.art/2+.04).d<TOWN_W.art/2+.04))dry=false;}if(dry){compound=addBlock('hq',mx,my,a,L/2,hv);compound.d0=d0;compound.L=L;break;}}}
 if(modern){
  const cut=townStreetCutter(anchors,(x,y)=>wet(x,y)||inBlock(x,y,.025));
  const interior=(x,y)=>!outside(x,y);
  let local;
  if(layout==='radial'){
   const radius=Math.min(.85,Math.max(.33,R0*.43)),width=radius*.48;
   // 広場は環状路の内側。幹線の通る中央部分も建物の候補から外す。
   plaza={kind:'plaza',x:cx,y:cy,u:[Math.cos(mainAng),Math.sin(mainAng)],hu:width,hv:width,ang:mainAng};
   local=townRadialStreets({cx,cy,radius:Redge,angle:mainAng,plaza:radius,arms:arms.map(a=>a.ang),
    skip:compound?.ang,tier:T},cut,interior);
   blocks.push(plaza);plazaRadius=radius;
  }else{
   const angle=mainAng+.82;
   local=townOrganicStreets({cx,cy,rx:Redge,ry:Redge},angle,o.seed,cut,interior,compact);
   if(compact){
    for(const r of local)r.narrow=true;
    local=townSpaceStreets(townDryStreets(local,wet),anchors);
   }
  }
  roads.push(...townTrimNetwork(local,anchors,safeEnd));
 }else if(layout==='grid'){
  const u=[Math.cos(mainAng),Math.sin(mainAng)],n=[-u[1],u[0]],D=[.8,.9,.95,1][T],K=Math.ceil(Redge/D);
  const line=(off,along0,along1)=>[[cx+n[0]*off+u[0]*along0,cy+n[1]*off+u[1]*along0],[cx+n[0]*off+u[0]*along1,cy+n[1]*off+u[1]*along1]];
  const rails=[];
  if(T>=1){for(let k=-K;k<=K;k++){if(k===0)continue;const off=k*D;if(Math.abs(off)>Redge*.95)continue;const h=Math.sqrt(Math.max(0,Redge*Redge-off*off))*1.05;const before=roads.length;cut(line(off,-h,h),'col');for(let i=before;i<roads.length;i++)rails.push({r:roads[i],k});}
   if(arms.length<2){const before=roads.length;cut(line(0,-Redge*1.05,-.0),'col');for(let i=before;i<roads.length;i++)rails.push({r:roads[i],k:0});}
   cut(line(0,0,0).map((p,i)=>[cx+n[0]*(i?Redge:-Redge),cy+n[1]*(i?Redge:-Redge)]),'col',{cross:true});}
  else{const before=roads.length;cut(line(0,-Redge,Redge),'col');}
  const art=roads.filter(r=>r.cls==='art');
  for(const {r,k} of rails){if(k===0)continue;const stagger=(Math.abs(k)%2)*.24,inner=Math.abs(k)===1;
   // 内側へ: 隣の列に T 字（幹線の手前では止めて行き止まり）。いちばん外の列は外へ短い行き止まり
   ribs(r,{s0:.2+stagger,step:.48,sides:[k>0?-1:1],deadP:.15});
   if(Math.abs(k)===Math.max(...rails.map(q=>Math.abs(q.k))))ribs(r,{s0:.44+stagger,step:.48,sides:[k>0?1:-1],len:[.3,.5],deadP:0,min:.22});}
  if(T===0)for(const r of roads.filter(r=>r.cls==='col'))ribs(r,{s0:.25,step:.48,len:[.3,.5],deadP:.5});
 }else{   // roadside（村）: 幹線から 2〜4 本の短い行き止まり
  const n=2+Math.floor(rnd()*3)+Math.floor(o.target*grow/10);let made=0,tries=0;
  while(made<n&&tries++<40){const arm=arms[Math.floor(rnd()*arms.length)];if(!arm)break;const p=townAlong(arm.pts,.15+rnd()*R0*.8,1)[0];if(!p||tooCloseJ(p.x,p.y,.35))continue;const sd=rnd()<.5?1:-1,a=Math.atan2(p.tx*sd,-p.ty*sd)+(rnd()-.5)*.4;const res=march(p.x+Math.cos(a)*.1,p.y+Math.sin(a)*.1,a,{max:.3+rnd()*.25,curve:.1});res.pts[0]=[p.x,p.y];if(addLocal(res,{min:.22}))made++;}
 }
 // 公園: 地方都市以上の盤目・放射状で、中心から少し離れた区画の真ん中を1つ空ける
 const parks=[];
 if(T>=1&&(layout==='radial'||layout==='grid')){for(let i=0;i<24;i++){const a=mainAng+.6+i*.9,r=.5*R0,x=cx+Math.cos(a)*r,y=cy+Math.sin(a)*r,b={x,y,u:[Math.cos(mainAng),Math.sin(mainAng)],hu:.13,hv:.12};
  const ok=!wet(x,y)&&!inBlock(x,y,.25)&&roads.every(rd=>townNear(x,y,rd.pts,W(rd)/2+.16).d>W(rd)/2+.16);if(ok){parks.push(addBlock('park',x,y,mainAng,.13,.12));break;}}}

 // ④ 建物
 const keys=o.keys,foot=o.foot,heights=o.heights,shapeRnd=townRng(o.seed+100003),hr=townRng(o.seed+9133);
 const INDUSTRY=[['obTanks',.3],['obWarehouse',.32],['obHangar',.14],['obDepot',.12],['obContainers',.12]];
 function shapeFor(h){const ratio=h/.17,choice=shapeRnd();shapeRnd();let pair,first;
  // 工場の地区: タンク・倉庫・格納庫・集積所を割合で選ぶ（高さは模型のまま）
  if(o.industrial){let k=0,acc=INDUSTRY[0][1];while(choice>acc&&k<INDUSTRY.length-1)acc+=INDUSTRY[++k][1];return {key:INDUSTRY[k][0],vertical:1};}
  if(ratio<.85){pair=['obHouseFlat','obBlockFlat'];first=choice<.75?0:1;}else if(ratio<1.2){pair=['obBlockFlat','obDome'];first=choice<.7?0:1;}else if(ratio<1.6){pair=['obDome','obOffice'];first=choice<.5?0:1;}else{pair=['obOffice','obTowerME'];first=choice<.55?0:1;}
  const scale=k=>ratio/heights[k],valid=k=>scale(k)>=.7&&scale(k)<=1.35;let key=pair[first];if(!valid(key)){const ot=pair[1-first];key=valid(ot)?ot:(Math.abs(scale(key)-1)<=Math.abs(scale(ot)-1)?key:ot);}
  return {key,vertical:Math.max(.7,Math.min(1.35,scale(key)))};}
 const box=(x,y,a,w,d)=>({x,y,u:[Math.cos(a),Math.sin(a)],v:[-Math.sin(a),Math.cos(a)],hw:w/2,hd:d/2,ang:a});
 const pts9=(b)=>{const out=[];for(const [i,j] of [[-1,-1],[1,-1],[1,1],[-1,1],[0,-1],[0,1],[-1,0],[1,0],[0,0]])out.push([b.x+b.u[0]*b.hw*i+b.v[0]*b.hd*j,b.y+b.u[1]*b.hw*i+b.v[1]*b.hd*j]);return out;};
 const overlap=(p,q,m)=>{for(const ax of [p.u,p.v,q.u,q.v]){const dist=Math.abs((q.x-p.x)*ax[0]+(q.y-p.y)*ax[1]);const rp=(p.hw+m)*Math.abs(p.u[0]*ax[0]+p.u[1]*ax[1])+(p.hd+m)*Math.abs(p.v[0]*ax[0]+p.v[1]*ax[1]);const rq=(q.hw+m)*Math.abs(q.u[0]*ax[0]+q.u[1]*ax[1])+(q.hd+m)*Math.abs(q.v[0]*ax[0]+q.v[1]*ax[1]);if(dist>rp+rq)return false;}return true;};
 const streetIndex=modern&&townStreetIndex([...roads.filter(r=>!r.map),...anchors],.34);
 const acute=modern&&townAcutePlots([...roads.filter(r=>!r.map),...anchors]);
 const otherRoads=modern?[]:o.otherRoads||[];
 const clear=(b,m)=>pts9(b).every(([x,y])=>!wet(x,y)&&(!plazaRadius||Math.hypot(x-cx,y-cy)>=plazaRadius)&&!inBlock(x,y,m)&&roads.every(r=>townNear(x,y,r.pts,W(r)/2+m).d>=W(r)/2+m)&&otherRoads.every(r=>townNear(x,y,r,TOWN_W.art/2+m).d>=TOWN_W.art/2+m));
 const facilities=[];
 if(compound){const s=T>=2?1:.8;const F=[['obHQ',.27,0,0,.3],['obWarehouse',.57,.22,0,.2],['obWarehouse',.57,-.22,0,.2],['obHangar',.57,0,Math.PI/2,.2],['obTanks',.09,-.24,0,.13],['obRadar',.09,.25,0,.14],['obContainers',.29,.27,0,.13],['obDepot',.29,-.27,0,.14]];
  for(const [key,a,b,rot,sc] of F){if(a*s>compound.L-.08||Math.abs(b*s)>compound.hv-.06)continue;const d=compound.d0+a*s,x=cx+compound.u[0]*d-compound.u[1]*b*s,y=cy+compound.u[1]*d+compound.u[0]*b*s;facilities.push({key,b:box(x,y,compound.ang+Math.PI+rot,foot[key][0]*sc*s,foot[key][1]*sc*s),s:sc*s,vertical:1,h:heights[key]*sc*s});}}
 const pri={loc:0,col:.22,art:layout==='roadside'?.15:.6},cand=[],dense=T>=2&&!o.industrial;
 for(const r of roads){const back=r.cls==='loc'||(r.cls==='col'&&r.ring)||(r.cls==='art'&&layout==='roadside');
  const offs=modern?[W(r)/2+(dense?.088:.093),W(r)/2+(dense?.205:.225)]:back?[W(r)/2+(dense?.095:.1),W(r)/2+(dense?.255:.29)]:[W(r)/2+(dense?.095:.1)];
  const sites=townAlong(r.pts,.06,modern?(dense?.074:.082):(dense?.088:.1));if(r.openEnd)sites.push(...townAlong(r.pts,townLen(r.pts)-.026,1));
  for(const p of sites){if(r.map&&Math.hypot(p.x-cx,p.y-cy)>Redge)continue;const ang=Math.atan2(p.ty,p.tx);for(const sd of [-1,1])offs.forEach((off,row)=>{const x=p.x-p.ty*off*sd,y=p.y+p.tx*off*sd;cand.push({x,y,ang,k:Math.hypot(x-cx,y-cy)+pri[r.cls]+row*.1+rnd()*.15});});}}
 cand.sort((a,b)=>a.k-b.k);
 const placed=[],bMargin=dense?.007:.012;
 for(const q of cand){if(placed.length>=o.target)break;if(outside(q.x,q.y))continue;const r=hr(),h0=(.16+r*.2)*(T>=2?.75:.5),{key,vertical}=shapeFor(h0),h=o.industrial?heights[key]*.17:h0,b=box(q.x,q.y,q.ang,foot[key][0]*.17,foot[key][1]*.17);
  if(o.waterHits?.(b)||modern&&(acute(b.x,b.y)||streetIndex(b.x,b.y).some(s=>townSegmentHitsBox(b,s,W(s.road)/2+.012))))continue;
  if(!clear(b,.012))continue;if(placed.some(p=>overlap(p.b,b,bMargin))||facilities.some(f=>overlap(f.b,b,.03)))continue;placed.push({key,b,s:.17,vertical,h,damage:0});}
 if(placed.length<o.target&&grow<1.9)return townPlan({...o,grow:grow*1.12});
 if(modern){
  const keep=townTrimNetwork(roads.filter(r=>!r.map),anchors,p=>safeEnd(p)&&
   [...placed,...facilities].some(({b})=>Math.hypot(b.x-p[0],b.y-p[1])<.145));
  roads.splice(0,roads.length,...roads.filter(r=>r.map),...keep);
 }else if(o.rules?.roadCleanup){
  const allB=[...placed,...facilities].map(p=>p.b);
  const keep=[];
  for(const r of roads){
   if(r.map){keep.push(r);continue;}
   let pts=r.pts.slice();
   const others=roads.filter(q=>q!==r).map(q=>q.pts);
   const isConn=p=>others.some(q=>townNear(p[0],p[1],q,.03).d<.03);
   const hasB=p=>allB.some(b=>Math.hypot(b.x-p[0],b.y-p[1])<.145);
   // 建物のない自由端（末尾）を、道に沿う最後の建物まで切り詰める
   if(!isConn(pts[pts.length-1])&&!hasB(pts[pts.length-1])){
    const L=townLen(pts);
    let maxS=0,acc=0;
    for(let i=1;i<pts.length;i++){
     const a=pts[i-1],b=pts[i],dx=b[0]-a[0],dy=b[1]-a[1],l2=dx*dx+dy*dy,l=Math.sqrt(l2)||1;
     for(const bl of allB){
      const t=Math.max(0,Math.min(1,((bl.x-a[0])*dx+(bl.y-a[1])*dy)/l2));
      if(Math.hypot(a[0]+dx*t-bl.x,a[1]+dy*t-bl.y)<.14)maxS=Math.max(maxS,acc+t*l);
     }
     acc+=l;
    }
    if(maxS>=.205&&maxS<L){
     const trimmed=townAlong(pts,0,.04,maxS).map(p=>[p.x,p.y]);
     if(trimmed.length>=2)pts=trimmed;
    }else if(maxS<.205)pts=[];
   }
   if(pts.length>=2&&townLen(pts)>=.205)keep.push({...r,pts});
  }
  roads.length=0;roads.push(...keep);
 }
 const tee=roads.filter(r=>r.cls==='loc'&&r.end==='tee').length,dead=roads.filter(r=>r.end==='dead').length;
 return {c,R0,Redge,grow,arms,roads,blocks,plaza,compound,parks,facilities,buildings:placed,tee,dead,W:{art:TOWN_W.art,col:Wc,loc:Wl}};
}

function groundNearestRoadPoint(d,x,y){let best=Infinity,result={x,y,dx:1,dy:0};for(const road of d.objects.roads)for(let i=0;i<road.points.length-1;i++){const a=road.points[i],b=road.points[i+1],dx=b[0]-a[0],dy=b[1]-a[1],len=dx*dx+dy*dy,t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/len)),px=a[0]+t*dx,py=a[1]+t*dy,dist=Math.hypot(x-px,y-py);if(dist<best){best=dist;result={x:px,y:py,dx:dx/Math.sqrt(len),dy:dy/Math.sqrt(len)}}}return result}
function groundPlanTowns(d,buildingFoot,buildingHeights){
  const W=d.meta.widthKm,H=d.meta.heightKm;
  // 町の最大生成範囲を20m格子の配列へ一度だけ塗る。
  // 多角形の内部は走査線でまとめて記録。水際・川幅に触れるセルだけは
  // 正確な座標で元の判定を行い、道と建物の位置を格子丸めで変えない。
  const wetExact=(x,y)=>!groundPass(x,y,'vehicle')||groundNearbyRivers(x,y,d.water.rivers).some(group=>{const q=groundNearestRiverSegment(x,y,group);return q.dist<q.width/2+.1;});
  const canals=d.surface.filter(s=>s.type==='canal').map(s=>s.polygon);
  const canalSetback=d.scenery?.townRules?.canalSetbackKm??0;
  const canalEdges=canalSetback&&townStreetIndex(canals.map(polygon=>({pts:[...polygon,polygon[0]],polygon})),.2);
  const canalBins=new Map();
  for(const poly of canals){
   const xs=poly.map(p=>p[0]),ys=poly.map(p=>p[1]);
   for(let x=Math.floor(Math.min(...xs)/.5);x<=Math.floor(Math.max(...xs)/.5);x++)
    for(let y=Math.floor(Math.min(...ys)/.5);y<=Math.floor(Math.max(...ys)/.5);y++){
     const key=x*65536+y;let list=canalBins.get(key);if(!list)canalBins.set(key,list=[]);list.push(poly);
    }
  }
  const waterEdges=townStreetIndex([d.water.sea,...d.water.ponds,...(canalSetback?[]:canals)].filter(p=>p.length)
   .map(p=>({pts:[...p,p[0]]})),.24);
  const waterHits=b=>waterEdges(b.x,b.y).some(seg=>townSegmentHitsBox(b,seg,0))||
   !!canalEdges&&canalEdges(b.x,b.y).some(seg=>townSegmentHitsBox(b,seg,canalSetback));
  const canalAt=(x,y)=>(canalBins.get(Math.floor(x/.5)*65536+Math.floor(y/.5))||[]).some(p=>groundInside(x,y,p));
  function townWater(cx,cy,extent,includeCanals=false){const step=.02,x0=Math.floor((cx-extent)/step),y0=Math.floor((cy-extent)/step),cols=Math.ceil((cx+extent)/step)-x0+1,rows=Math.ceil((cy+extent)/step)-y0+1,cells=new Uint8Array(cols*rows);cells.fill(2);
   function paint(poly,value){
    if(!poly.length)return;
    const xs=poly.map(p=>p[0]),ys=poly.map(p=>p[1]);
    if(Math.max(...xs)<x0*step||Math.min(...xs)>(x0+cols)*step)return;
    const lower=Math.max(0,Math.floor(Math.min(...ys)/step)-y0),upper=Math.min(rows,Math.floor(Math.max(...ys)/step)-y0+1);
    for(let iy=lower;iy<upper;iy++){const y=(y0+iy+.5)*step,cross=[];
    for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if((a[1]>y)!==(b[1]>y))cross.push((b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]);}
    cross.sort((a,b)=>a-b);for(let i=0;i+1<cross.length;i+=2){const left=Math.max(0,Math.ceil(cross[i]/step-x0-.5)),right=Math.min(cols,Math.ceil(cross[i+1]/step-x0-.5));if(right>left)cells.fill(value,iy*cols+left,iy*cols+right);}
   }}
   paint(d.display.board,1);paint(d.water.sea,2);for(const pond of d.water.ponds)paint(pond,2);
   if(includeCanals)for(const poly of canals)paint(poly,2);
   function boundary(a,b,pad){const left=Math.max(0,Math.floor((Math.min(a[0],b[0])-pad)/step)-x0),right=Math.min(cols-1,Math.floor((Math.max(a[0],b[0])+pad)/step)-x0),bottom=Math.max(0,Math.floor((Math.min(a[1],b[1])-pad)/step)-y0),top=Math.min(rows-1,Math.floor((Math.max(a[1],b[1])+pad)/step)-y0);
    if(left>right||bottom>top)return;
    const dy=b[1]-a[1],dx=b[0]-a[0];
    for(let iy=bottom;iy<=top;iy++){
     let lo=left,hi=right;
     if(dy){
      const t=Math.max(0,Math.min(1,((y0+iy)*step-pad-a[1])/dy));
      const u=Math.max(0,Math.min(1,((y0+iy+1)*step+pad-a[1])/dy));
      const xa=a[0]+t*dx,xb=a[0]+u*dx;
      lo=Math.max(lo,Math.floor((Math.min(xa,xb)-pad)/step)-x0);
      hi=Math.min(hi,Math.floor((Math.max(xa,xb)+pad)/step)-x0);
     }
     if(lo<=hi)cells.fill(3,iy*cols+lo,iy*cols+hi+1);
    }
   }
   for(const poly of [d.display.board,d.water.sea,...d.water.ponds])for(let i=0,j=poly.length-1;i<poly.length;j=i++)boundary(poly[i],poly[j],step);
   if(includeCanals)for(const poly of canals)for(let i=0,j=poly.length-1;i<poly.length;j=i++)boundary(poly[i],poly[j],step);
   for(const river of d.water.rivers){const pad=Math.max(...river.widths)/2+.12+Math.SQRT2*.01;for(let i=1;i<river.points.length;i++)boundary(river.points[i-1],river.points[i],pad);}
   boundary([0,0],[W,0],step);boundary([0,H],[W,H],step);boundary([0,0],[0,H],step);boundary([W,0],[W,H],step);
   const exact=(x,y)=>wetExact(x,y)||(includeCanals&&canalAt(x,y));
   return (x,y)=>{const ix=Math.floor(x/step)-x0,iy=Math.floor(y/step)-y0;if(ix<0||iy<0||ix>=cols||iy>=rows||x<0||x>=W||y<0||y>=H)return exact(x,y);const value=cells[iy*cols+ix];return value===3?exact(x,y):value===2;};
  }
  const townLayouts=new Map(),mapRoads=d.objects.roads.map(r=>({id:r.id,type:r.type,pts:r.points})),townRules=d.scenery?.townRules||null;
  for(const spec of d.objects.settlements){const site=d.sites.find(s=>s.id===spec.site)||spec,id=spec.site||spec.id,target=groundTownCount(spec),tier=spec.tier??(target>=60?2:target>=30?1:0);
   const seed=d.meta.seed+Array.from(id).reduce((n,c)=>n+c.charCodeAt(0),0);
   // 地区（spec.clip）は1つの町として地区全体に街路網を張る（districtPlan）。
   if(spec.clip){const xs=spec.clip.map(p=>p[0]),ys=spec.clip.map(p=>p[1]),cx=(Math.min(...xs)+Math.max(...xs))/2,cy=(Math.min(...ys)+Math.max(...ys))/2,ext=Math.max(Math.max(...xs)-cx,Math.max(...ys)-cy)+.5,water=townWater(cx,cy,ext,!spec.industrial);
    const landWater=canalSetback&&!spec.industrial?townWater(cx,cy,ext):water;
    const t=districtPlan({id,clip:spec.clip,layout:spec.layout==='district'?'grid':spec.layout,minRoad:spec.industrial?null:townRules?.minRoad,parts:spec.parts,focus:spec.focus,frontage:spec.frontage,frontages:spec.frontages,splitRoad:spec.splitRoad,streetCorridors:spec.streetCorridors,wet:(x,y)=>water(x,y)||!groundInside(x,y,spec.clip),water,landWater,canalAt,canalEdges,boardW:W,boardH:H,rules:townRules,edgeLinks:spec.edgeLinks,mapRoadSpecs:mapRoads,angle:spec.angle,tier,target,industrial:!!spec.industrial,waterHits:spec.industrial?null:waterHits,detail:spec.detail,landmarks:spec.landmarks,x:spec.x,y:spec.y,mapRoads:mapRoads.map(r=>r.pts),seed,foot:buildingFoot,heights:buildingHeights});
    t.R=t.Redge;townLayouts.set(spec,t);continue;}
   const nearest=groundNearestRoadPoint(d,site.x,site.y),center=Math.hypot(nearest.x-site.x,nearest.y-site.y)<.6?[nearest.x,nearest.y]:[site.x,site.y],redge=Math.sqrt(target*.19*.17/(.42*Math.PI))*1.24;
   const water=townWater(...center,redge*1.9+1.2,spec.layout!=='roadside');
   const field=spec.avoidAirfield&&d.display.airfields?.find(a=>a.id===spec.avoidAirfield);
   const perimeter=field&&[...field.boundary,field.boundary[0]],setback=.12;
   const wet=field?(x,y)=>water(x,y)||groundInside(x,y,field.boundary)||townNear(x,y,perimeter,setback).d<setback:water;
   const t=townPlan({site:[site.x,site.y],roads:mapRoads,layout:spec.layout||['roadside','organic','radial','radial'][tier],tier,target,wet,seed,rules:townRules,hq:(spec.facilities||[]).includes('depot'),angle:spec.angle,industrial:!!spec.industrial,waterHits:spec.layout==='roadside'?null:waterHits,foot:buildingFoot,heights:buildingHeights});
   t.R=Math.max(0,...t.buildings.map(p=>Math.hypot(p.b.x-t.c[0],p.b.y-t.c[1])))+.25;townLayouts.set(spec,t);
  }
  return townLayouts;
}

let groundBackground=null;
// 舗装と柵を局所キャンバスに描き、地面メッシュに合成する。
function groundAirfieldTiles(airfields,paving){
 const light=groundLight();
 return airfields.map(field=>{
  const aeroway=paving.filter(s=>s.airfield===field.id),scale=light?field.pixelsPerKm/2:field.pixelsPerKm;
  const points=[...field.boundary,...aeroway.flatMap(s=>s.pts)];
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const left=Math.min(...xs)-.25,top=Math.max(...ys)+.25;
  return {field,aeroway,scale,left,top,width:Math.ceil((Math.max(...xs)-left+.25)*scale),
   height:Math.ceil((top-Math.min(...ys)+.25)*scale),x:0,y:0};
 });
}

const GROUND_LAWN_COLOR='#819467';
function groundDrawAirfield(ctx,tile,roads,edgeWidth,loopLawn){
 const {field,aeroway,scale,left,top,x,y,width,height}=tile;
 ctx.save();
 ctx.beginPath();ctx.rect(x,y,width,height);ctx.clip();
 ctx.setTransform(scale,0,0,-scale,x-left*scale,y+top*scale);
 function path(pts,closed=false){
  ctx.beginPath();ctx.moveTo(...pts[0]);
  for(let i=1;i<pts.length;i++)ctx.lineTo(...pts[i]);
  if(closed)ctx.closePath();
 }
 function stroke(pts,width,color,cap='butt',closed=false){
  path(pts,closed);ctx.lineCap=cap;ctx.lineJoin='round';
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
 }
 stroke(field.boundary,.006,'#807665','butt',true);
 // 帯の道は地面の上に重なる。地面に描く道の箇所だけ柵線を切る。
 ctx.globalCompositeOperation='destination-out';
 for(const road of roads)stroke(road.points,edgeWidth(road),'#fff','round');
 ctx.globalCompositeOperation='source-over';
 ctx.fillStyle='#a9a393';
 for(const {pts} of aeroway.filter(s=>s.kind==='apron')){path(pts,true);ctx.fill();}
 if(loopLawn&&field.id==='baghdad'){
  // The landside island cuts through the older apron outline.
  path(loopLawn,true);ctx.globalCompositeOperation='destination-out';ctx.fill();
  ctx.globalCompositeOperation='source-over';ctx.fillStyle=GROUND_LAWN_COLOR;ctx.fill();
 }
 const taxiways=aeroway.filter(s=>s.kind==='taxiway');
 for(const {pts,width} of taxiways)stroke(pts,width/1000,'#66625a','round');
 for(const {pts} of taxiways)stroke(pts,.0016,'#c6a64c','round');
 for(const {pts,width} of aeroway.filter(s=>s.kind==='stopway'))stroke(pts,width/1000,'#7a766c');
 for(const {pts,width} of aeroway.filter(s=>s.kind==='runway')){
  const [a,b]=[pts[0],pts.at(-1)],w=width/1000,length=Math.hypot(b[0]-a[0],b[1]-a[1]);
  const dx=(b[0]-a[0])/length,dy=(b[1]-a[1])/length;
  const at=(along,across=0)=>[a[0]+dx*along-dy*across,a[1]+dy*along+dx*across];
  stroke(pts,w+.030,'#8d8779');stroke(pts,w,'#4f4c46');
  ctx.setLineDash([.032,.026]);
  stroke([at(.10),at(length-.10)],.005,'#e6e2d6');ctx.setLineDash([]);
  for(const along of [.023,.045,.067,length-.023,length-.045,length-.067])
   stroke([at(along,-w*.39),at(along,w*.39)],.005,'#e6e2d6');
 }
 ctx.restore();
}

function groundAirfieldAtlases(tiles,roads,edgeWidth,loopLawn){
 const atlases=[];
 const add=(tiles,width,height,mipmaps)=>{
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');
  for(const tile of tiles)groundDrawAirfield(ctx,tile,roads,edgeWidth,loopLawn);
  const texture=new THREE.CanvasTexture(canvas);
  if(!mipmaps){texture.generateMipmaps=false;texture.minFilter=THREE.LinearFilter;}
  atlases.push({texture,tiles,width,height});
 };
 const pow2=n=>2**Math.ceil(Math.log2(n));
 for(const tile of tiles.filter(t=>t.scale>128)){
  add([tile],pow2(tile.width),pow2(tile.height),true);
 }
 // 小さな飛行場を列に詰め、1枚のテクスチャにまとめる。
 const small=tiles.filter(t=>t.scale<=128).sort((a,b)=>b.height-a.height);
 if(small.length){
  const height=small[0].height;
  let x=0,y=0,colWidth=0;
  for(const tile of small){
   if(y+tile.height>height){x+=colWidth;y=0;colWidth=0;}
   tile.x=x;tile.y=y;y+=tile.height;colWidth=Math.max(colWidth,tile.width);
  }
  add(small,x+colWidth,height,false);
 }
 return atlases;
}

function groundUnitGeo(key){
 const g=groundShapeGeo(key);g.computeBoundingBox();
 const b=g.boundingBox,s=b.getSize(new THREE.Vector3());
 g.translate(-(b.min.x+b.max.x)/2,-b.min.y,-(b.min.z+b.max.z)/2);
 g.scale(1/(s.x||1),1/(s.y||1),1/(s.z||1));
 g.computeBoundingBox();g.computeBoundingSphere();
 return g;
}
function groundPlaceAirfieldBuildings(buildings,material,world,elevation,toX,toZ){
 const shapes={
  box:groundUnitGeo('obWarehouse'),
  shelter:groundUnitGeo('obHangar'),
  tower:groundUnitGeo('obControl')
 };
 const dummy=new THREE.Object3D(),tint=new THREE.Color();
 for(const [shape,geometry] of Object.entries(shapes)){
  const items=buildings.filter(b=>b.shape===shape);
  if(!items.length){geometry.dispose();continue;}
  const mesh=new THREE.InstancedMesh(geometry,material,items.length);
  for(const [i,{at:[x,y],size,yaw,color}] of items.entries()){
   dummy.position.set(toX(x),elevation(x,y),toZ(y));
   dummy.rotation.y=yaw;dummy.scale.set(...size);dummy.updateMatrix();
   mesh.setMatrixAt(i,dummy.matrix);mesh.setColorAt(i,tint.set(color));
  }
  mesh.castShadow=mesh.receiveShadow=true;
  mesh.userData.groundObject='airfieldBuildings';world.add(mesh);
 }
}


// Decorative vegetation baked against the final town plan by tools/maps/baghdad.
function groundDetailVegetation(spec,world,elevation,toX,toZ){
 const dummy=new THREE.Object3D(),tint=new THREE.Color(),light=groundLight();
 const random=townRng(29251),colors=[0x737e58,0x9da26f,0x869064,0x8e805f,0x778c78];
 for(const [kind,items] of Object.entries(spec.plants)){
  const key=kind==='obPalm'?'detailPalm':kind==='obTreeBroad'?'detailBroad':kind;
  const geo=groundShapeGeo(key);
  const cap=light?Math.ceil(items.length/2):items.length;
  const mesh=new THREE.InstancedMesh(geo,
   new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:!!geo.attributes.color}),cap);
  mesh.userData.groundObject='detailVegetation';mesh.receiveShadow=true;
  let kept=0;
  for(const [i,[mx,my,ms,angle]] of items.entries()){
   const x=mx/10000,y=my/10000,s=ms/10000*(['detailPalm','detailBroad'].includes(key)?.44:1),rot=angle/100;
   const rounded=kind==='baghdadShrub',shrub=rounded||kind==='detailLowShrub';
   const h=shrub?s*(rounded?.88+.12*random():.48+.28*random()):s;
   const color=shrub?colors[i%colors.length]:0xffffff;
   const shade=.82+random()*.18;
   if(light&&i%2)continue;
   dummy.position.set(toX(x),elevation(x,y),toZ(y));
   dummy.rotation.set(0,rot,0);dummy.scale.set(s,h,s);dummy.updateMatrix();
   mesh.setMatrixAt(kept,dummy.matrix);
   mesh.setColorAt(kept,tint.setHex(color).multiplyScalar(shade));
   kept++;
  }
  mesh.count=kept;
  world.add(mesh);
 }
}

const FIELD_PLOT_COLORS=['#ac996e','#88935c','#a0a66c','#968462','#70824f','#baac87'],FIELD_PLOT_BLOCK_KM=3;
// The board generator uses the same parcel edges for the short windbreaks.
function groundFarm(s){return !s.cellPalette&&(s.type==='field'||s.type==='paddy');}
function groundFieldPlots(d,startTile,plot,endTile){
 const rng=townRng(d.meta.seed+7),B=FIELD_PLOT_BLOCK_KM,R=B*.75,fields=d.surface.filter(groundFarm);
 const xs=fields.flatMap(s=>s.polygon.map(p=>p[0])),ys=fields.flatMap(s=>s.polygon.map(p=>p[1]));
 const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
 for(let by=Math.floor(y0/B)*B;by<y1;by+=B)for(let bx=Math.floor(x0/B)*B;bx<x1;bx+=B){
  const angle=rng()<.5?0:(rng()-.5)*1.2,width=.12+rng()*.35,depth=.35+rng()*.8;
  startTile(bx,by,B,angle);
  for(let v=-R;v<R;){
   const dv=depth*(.7+rng()*.6);
   for(let u=-R;u<R;){
    const du=width*(.6+rng()*.9),color=Math.floor(rng()*FIELD_PLOT_COLORS.length);
    plot(u,v,du,dv,color);u+=du;
   }
   v+=dv;
  }
  endTile();
 }
}

function groundSetup(id){
  groundTerrainId=id||null;groundDimensionCache=null;
  if(id){rebuildGroundRuleSet();groundSetupCoordinates();}
  if(typeof groundSightReset==='function')groundSightReset();
  if(typeof groundWeatherClear==='function')groundWeatherClear();
  if(typeof groundBallisticReset==='function')groundBallisticReset();
  if(groundWaterMaterial){ groundWaterMaterial.uniforms.mask.value.dispose(); groundWaterMaterial=null; }
  if(groundBoard){
    if(typeof groundFxReset==='function')groundFxReset();
    scene.remove(groundBoard);
    const geometries=new Set(),materials=new Set(),textures=new Set();
    groundBoard.traverse(o=>{
      if(o.isInstancedMesh)o.dispose();
      if(o.geometry)geometries.add(o.geometry);
      for(const g of o.userData.geometries||[])geometries.add(g);
      if(o.userData.fieldRows)textures.add(o.userData.fieldRows);
      if(o.userData.deckMap)textures.add(o.userData.deckMap);
      for(const texture of o.userData.soilMaps||[])textures.add(texture);
      if(o.userData.grain)textures.add(o.userData.grain);
      for(const texture of o.userData.airfieldTextures||[])textures.add(texture);
      if(o.material){materials.add(o.material);if(o.material.map)textures.add(o.material.map);}
    });
    for(const g of geometries)g.dispose();
    for(const material of materials)material.dispose();
    for(const texture of textures)texture.dispose();
    groundBoard=null;
  }
  groundForests=[]; groundBuildings=[];
  const active=!!id; groundConfigure(active);
  scene.fog=null;
  grid.visible=!active; starField.visible=!active; skyObj.visible=!active; fieldRocks.visible=!active; debrisObj.visible=!active; cloudObj.visible=!active; if(active) farPlanet.visible=false;
  renderer.shadowMap.enabled=active&&!groundRuleSet().visual?.terrainShadowsOff&&window.WOS_OPT?.shadows!=='off';
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  // Ground shadow casters are static scenery. Clear and repaint whenever the board is rebuilt.
  sun.shadow.autoUpdate=!renderer.shadowMap.enabled;
  sun.shadow.needsUpdate=renderer.shadowMap.enabled;
  renderer.toneMapping=active?THREE.NoToneMapping:THREE.ACESFilmicToneMapping;
  ambient.color.setHex(active?0xb7cbd0:0x3a4a66); ambient.intensity=active?.5:.9;
  sun.intensity=active?1.1:1.6; sun.castShadow=renderer.shadowMap.enabled; rim.visible=!active;
  if(!active){ scene.background=new THREE.Color(0x05080f); return; }
  const dimensions=groundDimensions(),shadowScale=Math.max(1,dimensions.widthWorld/192,dimensions.heightWorld/144);
  const shadowSize=groundLight()?1024:2048;
  sun.position.set(-144*shadowScale,72*shadowScale,-104*shadowScale); sun.shadow.mapSize.set(shadowSize,shadowSize); Object.assign(sun.shadow.camera,{left:-140*shadowScale,right:140*shadowScale,top:120*shadowScale,bottom:-120*shadowScale,near:.5,far:440*shadowScale}); sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias=-.0003;
  if(!groundBackground){ const bg=document.createElement('canvas'); bg.width=512; bg.height=512; const c=bg.getContext('2d'),gradient=c.createRadialGradient(256,230,0,256,230,360); gradient.addColorStop(0,'#122c42'); gradient.addColorStop(.5,'#071422'); gradient.addColorStop(1,'#020913'); c.fillStyle=gradient; c.fillRect(0,0,512,512); groundBackground=new THREE.CanvasTexture(bg); }
  scene.background=groundBackground;
  const d=groundData(),W=d.meta.widthKm,H=d.meta.heightKm,seaMode='real',inside=groundInside,segmentDistance=groundDistance,elevation=(x,y)=>groundElevation(x,y)/GROUND_SCALE,toX=x=>groundWorldX(x)/GROUND_SCALE,toZ=y=>groundWorldZ(y)/GROUND_SCALE;
  const nearestRoadPoint=(x,y)=>groundNearestRoadPoint(d,x,y);
  const world=groundBoard=new THREE.Group(); world.scale.setScalar(GROUND_SCALE); scene.add(world);
  if(d.scenery){
   const horizon=new THREE.Color(0xa7bbc6);
   scene.fog=new THREE.Fog(horizon,430,1520);
   const sky=new THREE.Mesh(new THREE.SphereGeometry(620,16,8),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,
    uniforms:{horizon:{value:horizon},zenith:{value:new THREE.Color(0x5689b5)}},
    vertexShader:`varying vec3 skyPoint;
      void main(){vec4 p=modelMatrix*vec4(position,1.0);skyPoint=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`,
    fragmentShader:`uniform vec3 horizon,zenith; varying vec3 skyPoint;
      void main(){float h=normalize(skyPoint-cameraPosition).y;
        gl_FragColor=vec4(mix(horizon,zenith,smoothstep(0.0,0.55,h)),1.0);}`
   }));
   sky.renderOrder=-4;world.add(sky);
  }

  // 同じ形を町ごとにまとめる。底面と高さは見本と同じく実際の頂点から測る。
  const buildingKeys=['obHouseFlat','obBlockFlat','obDome','obOffice','obTowerME','obTower','obTowerTwin','obSuper','obFengcai','obShaoyang','obHQ','obWarehouse','obHangar','obTanks','obRadar','obDepot','obContainers'],buildingGeos={},buildingHeights={},buildingFoot={};
  if(d.objects.settlements.some(s=>s.detail)||d.scenery?.districts?.some(s=>s.detail)){
   buildingKeys.push('obCourtyardHouse','obCourtyardVilla','obSchool','obWaterTower','obFactory','obPipeRack');
  }
  for(const key of buildingKeys){const geo=groundShapeGeo(key);geo.computeBoundingBox();const b=geo.boundingBox;
   buildingFoot[key]=[b.max.x-b.min.x,b.max.z-b.min.z];buildingHeights[key]=b.max.y-b.min.y;
   geo.translate(-(b.min.x+b.max.x)/2,-b.min.y,-(b.min.z+b.max.z)/2);geo.userData.groundShapeKey=key;
   const colors=geo.attributes.color;for(let i=0;i<colors.count*3;i++)colors.array[i]=.62+.38*colors.array[i];buildingGeos[key]=geo;
  }
  const townLayouts=groundPlanTowns(d,buildingFoot,buildingHeights);
  const townList=[...townLayouts.values()],vegetationBins=new Map();
  for(const t of townList)for(const p of [...t.buildings,...t.facilities]){const b=p.b,ex=Math.abs(b.u[0])*b.hw+Math.abs(b.v[0])*b.hd,ey=Math.abs(b.u[1])*b.hw+Math.abs(b.v[1])*b.hd;
   for(let ix=Math.floor((b.x-ex-1)/.5);ix<=Math.floor((b.x+ex+1)/.5);ix++)for(let iy=Math.floor((b.y-ey-1)/.5);iy<=Math.floor((b.y+ey+1)/.5);iy++){const key=ix*65536+iy;let list=vegetationBins.get(key);if(!list)vegetationBins.set(key,list=[]);list.push(b);}
  }
  function nearTownBuilding(x,y,radius,padding=.05){for(const b of vegetationBins.get(Math.floor(x/.5)*65536+Math.floor(y/.5))||[]){const dx=x-b.x,dy=y-b.y,u=dx*b.u[0]+dy*b.u[1],v=dx*b.v[0]+dy*b.v[1];if(Math.hypot(Math.max(0,Math.abs(u)-b.hw),Math.max(0,Math.abs(v)-b.hd))<=radius+padding)return true;}return false;}
  // 地面の絵・街路の帯・橋で共通の舗装。路肩には下の地色を残す。
  const SURF={art:'#938f85',col:'#a59d8d',loc:'#b7a88b'};
  const EDGE={art:'#797262',col:'#847a67',loc:'#958568'},shoulderAlpha=.68;
  const blockColors={hq:'#a49a80',park:'#788557',plaza:'#b3a68e'};
  const RANK={loc:0,col:1,art:2},FADE=.1;
  function roadWidth(t,r,surface){
   if(r.widthKm!=null)return r.widthKm+(surface?0:r.edgeKm??.012);
   if(r.cls==='art')return surface?TOWN_ART_PAVEMENT:TOWN_W.art;
   return townRoadWidth(r,t.W.col,t.W.loc)*(surface?(r.cls==='col'?.72:.68):1);
  }
  const roadColorIndexes=new WeakMap();
  function joinAt(t,r,p){
   let nearby=roadColorIndexes.get(t);
   if(!nearby){nearby=townStreetIndex(t.roads,.05);roadColorIndexes.set(t,nearby);}
   let best=null,bd=.05;
   for(const {road,A,B} of nearby(...p)){
    if(road===r||RANK[road.cls]<=RANK[r.cls])continue;
    const dist=townSegDist(p[0],p[1],A,B);
    if(dist<bd){bd=dist;best=road.cls;}
   }
   return best;
  }
  function roadColors(t,r){const own=new THREE.Color(SURF[r.cls]),j0=r.arterialEnds?.[0]?'art':joinAt(t,r,r.pts[0]),j1=r.arterialEnds?.[1]?'art':joinAt(t,r,r.pts[r.pts.length-1]),c0=j0&&new THREE.Color(SURF[j0]),c1=j1&&new THREE.Color(SURF[j1]);
   return (s,L,c=new THREE.Color())=>{c.copy(own);if(c0&&s<FADE)c.lerp(c0,1-s/FADE);if(c1&&L-s<FADE)c.lerp(c1,1-(L-s)/FADE);return c;};
  }
  const denseRoadCache=new WeakMap(),denseRoadStep=groundLight()?.20:.03;
  function denseRoad(pts){if(denseRoadCache.has(pts))return denseRoadCache.get(pts);const out=[{p:pts[0],s:0}],L=townLen(pts);let acc=0;
   for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],len=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.max(1,Math.ceil(len/denseRoadStep));for(let k=1;k<=n;k++)out.push({p:[a[0]+(b[0]-a[0])*k/n,a[1]+(b[1]-a[1])*k/n],s:acc+len*k/n});acc+=len;}const result={points:out,L};denseRoadCache.set(pts,result);return result;
  }
const scenery=d.scenery,margin=scenery?.marginKm??0,renderW=W+2*margin,renderH=H+2*margin;
const renderCoast=scenery?.coast??d.water.coast,renderSea=scenery?.sea??d.water.sea;
const farLand=scenery?.farLand??[],harbor=scenery?.harbor,portDeckHeight=.15;
const quayOutline=harbor&&[...harbor.quay,harbor.quay[0]];
const portBounds=harbor&&{
 minX:Math.min(...harbor.quay.map(p=>p[0])),maxX:Math.max(...harbor.quay.map(p=>p[0])),
 minY:Math.min(...harbor.quay.map(p=>p[1])),maxY:Math.max(...harbor.quay.map(p=>p[1]))
};
const inFarLand=(x,y)=>farLand.some(poly=>inside(x,y,poly));
const farCoasts=farLand.map(poly=>[...poly,poly[0]]);
const renderWet=(x,y)=>inside(x,y,renderSea)&&!inFarLand(x,y);
function renderElevation(x,y){
 if(!scenery)return elevation(x,y);
 if(renderWet(x,y))return 0;
 if(!inFarLand(x,y)){
  const h=elevation(x,y);
  if(!portBounds||!groundPathWithin(x,y,portBounds,1.05))return h;
  const distance=inside(x,y,harbor.quay)?0:segmentDistance(x,y,quayOutline);
  const blend=1-THREE.MathUtils.smoothstep(distance,.44,1.05);
  return h+(Math.min(h,portDeckHeight-.025)-h)*blend;
 }
 return (scenery.farRidges||[]).reduce((h,r)=>{
  const t=((x-r.x)/r.widthXKm)**2+((y-r.y)/r.widthYKm)**2;
  return h+r.heightKm*Math.max(0,Math.exp(-t)-.15);
 },0);
}
// 盤外へ続く地区は街路と建物だけを描き、戦闘用の地形データには登録しない。
for(const spec of scenery?.districts??[]){
 const clip=spec.polygon,seed=d.meta.seed+Array.from(spec.id).reduce((n,c)=>n+c.charCodeAt(0),0);
 const t=districtPlan({
  id:spec.id,clip,tier:spec.tier,angle:spec.angle,seed,target:groundTownCount(spec),detail:spec.detail,rules:scenery.townRules,
  wet:(x,y)=>renderWet(x,y)||!inside(x,y,clip),water:renderWet,
  mapRoads:scenery.detailRoads??[],foot:buildingFoot,heights:buildingHeights
 });
 townLayouts.set({...spec,sceneryOnly:true},t);
}
const px=(x,scale)=>(x+margin)*scale,py=(y,scale)=>(H+margin-y)*scale;
function polyPath(ctx,points,scale,append=false){if(!append)ctx.beginPath();points.forEach(([x,y],i)=>{const cx=px(x,scale),cy=py(y,scale);i?ctx.lineTo(cx,cy):ctx.moveTo(cx,cy)});ctx.closePath()}
function smoothPath(ctx,points,scale){ctx.beginPath();const n=points.length;for(let i=0;i<n;i++){const a=points[(i+n-1)%n],b=points[i],c=points[(i+1)%n],start=[(a[0]+b[0])/2,(a[1]+b[1])/2],end=[(b[0]+c[0])/2,(b[1]+c[1])/2];if(i===0)ctx.moveTo(px(start[0],scale),py(start[1],scale));ctx.quadraticCurveTo(px(b[0],scale),py(b[1],scale),px(end[0],scale),py(end[1],scale))}ctx.closePath()}
function smoothOutline(points){const curve=new THREE.CatmullRomCurve3(points.map(([x,y])=>new THREE.Vector3(...onGround(x,y,.03))),true,'centripetal');return curve.getPoints(points.length*8).map(p=>[p.x,p.y,p.z])}
function drawLine(ctx,points,width,color,scale){ctx.beginPath();points.forEach(([x,y],i)=>{const cx=px(x,scale),cy=py(y,scale);i?ctx.lineTo(cx,cy):ctx.moveTo(cx,cy)});ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=width*scale;ctx.strokeStyle=color;ctx.stroke()}
const roadEdgeWidth=road=>road.widthKm==null ? .19 : road.widthKm+.012;
const roadPavementWidth=road=>road.widthKm??TOWN_ART_PAVEMENT;
const groundRoads=d.objects.roads.filter(r=>!r.detail),airfields=d.display.airfields??[];
const outlineControl=d.display.board.filter((_,i)=>i%3===0),outlineCurve=new THREE.CatmullRomCurve3(outlineControl.map(([x,y])=>new THREE.Vector3(x,y,0)),true,'centripetal'),boardOutline=outlineCurve.getPoints(320).map(p=>[p.x,p.y]);
const light=groundLight();
const textureLimit=Math.min(renderer.capabilities.maxTextureSize??GROUND_TEXTURE_MAX_SIZE,light?2048:4096);
const scale=margin?Math.min(dimensions.texture.scale,textureLimit/Math.max(renderW,renderH)):dimensions.texture.scale,canvas=document.createElement('canvas');
canvas.width=Math.ceil(renderW*scale);canvas.height=Math.ceil(renderH*scale);
const ctx=canvas.getContext('2d');ctx.fillStyle=scenery?'#b9ae8d':'#988e64';ctx.fillRect(0,0,canvas.width,canvas.height);
ctx.save();if(scenery)ctx.filter='blur(14px)';
for(const surface of scenery?.surfaces??[]){
 polyPath(ctx,surface.polygon,scale);ctx.fillStyle=surface.color;ctx.fill();
}
ctx.restore();
function seaPath(ctx,points,scale){
 if(!scenery){smoothPath(ctx,points,scale);return;}
 polyPath(ctx,points,scale);
 for(const land of farLand)polyPath(ctx,land,scale,true);
}
// Draw cell colours to an offscreen map, then interpolate for continuous ground texture.
const cell=d.meta.cellKm,ground=document.createElement('canvas');ground.width=d.terrain.cols;ground.height=d.terrain.rows;const groundCtx=ground.getContext('2d');if(!scenery){groundCtx.fillStyle='#a29c75';groundCtx.fillRect(0,0,ground.width,ground.height);}
const terrainColors={'平地':'#a4aa7b','沼地':'#526e59','山岳':'#85818e','砂漠':'#c4b69a'};
function plotHash(col,row,surface){
 const x=Math.floor(col/(surface.plotCells??10)),y=Math.floor(row/(surface.plotCells??3));
 return (Math.imul(x,73856093)^Math.imul(y,19349663))>>>0;
}
function surfaceColor(type,surface,col=0,row=0){
 if(surface?.color&&surface.type!=='field')return surface.color;
 if(type==='平地'&&surface?.type==='field'){
  return FIELD_PLOT_COLORS[plotHash(col,row,surface)%FIELD_PLOT_COLORS.length];
 }
 if(type==='平地'&&surface?.type==='urban')return '#9d9d95';
 if(type==='平地'&&surface?.type==='gravel')return '#b9ae8d';
 if(type==='沼地'&&surface?.type==='reed')return '#496550';
 if(type==='砂漠'&&surface?.type==='salt')return '#c5bda6';
 return terrainColors[type];
}
// 広い自然の地表（油田の砂地・砂丘・塩の平地・礫・岩）は縁から内へだんだん濃くし、角張った面に見せない。
// 形は変えない: 多角形の外へははみ出さず、縁から約 surfaceFeatherKm（仮 1.0 km）で周りの色から地表の色へ移る（ユーザー決定 2026-12-02）。
const SURFACE_FEATHER_TYPES=new Set(['oilfield','sand','sabkha','gravel','rock']);
function featherSurface(ctx,surface,scale,color=surfaceColor(surface.as,surface)){
 const width=SURFACE_FEATHER_TYPES.has(surface.type)?(scenery?.surfaceFeatherKm??1.0):.09;
 const w=Math.max(2,width*scale),pad=Math.ceil(w);
 const xs=surface.polygon.map(p=>px(p[0],scale)),ys=surface.polygon.map(p=>py(p[1],scale));
 const left=Math.floor(Math.min(...xs))-pad,top=Math.floor(Math.min(...ys))-pad;
 const layer=document.createElement('canvas');layer.width=Math.ceil(Math.max(...xs))+pad-left;layer.height=Math.ceil(Math.max(...ys))+pad-top;
 const g=layer.getContext('2d');g.translate(-left,-top);
 polyPath(g,surface.polygon,scale);g.fillStyle=color;g.fill();
 // 縁から w/2 内側までを消し、残りを w/4 でぼかす。縁で 0、縁から約 w 内側で元の色になる。
 g.globalCompositeOperation='destination-out';g.lineWidth=w;g.lineJoin='round';
 // 小さな露頭が隣り合う場所は地色を少し残し、隙間を深い緑にしない。
 if(!SURFACE_FEATHER_TYPES.has(surface.type))g.globalAlpha=.45;
 g.stroke();
 ctx.save();polyPath(ctx,surface.polygon,scale);ctx.clip();ctx.filter=`blur(${w/4}px)`;ctx.drawImage(layer,left,top);ctx.restore();
}
// 畑の区画（ユーザー決定 2026-12-07「B案の畑…今後のルールにも」）: 盤の設定 scenery.fieldPlots='random' の盤は、
// 3 km 四方ごとに畑の幅・奥行きと向き（半分は傾ける）を変え、6色から色をランダムに選ぶ。碁盤の目に見せない。
// 乱数は盤の seed から決まるので、開くたびに同じ形になる。旧形式は plotCells の区画を維持。
// 畑の縁の明暗。窪んだ畑、影は見本の4割の濃さ。
const FIELD_PLOT_SHADE='rgba(30,26,12,.12)',FIELD_PLOT_LIGHT='rgba(255,248,215,.22)';
// 盤内だけに畝の向きと濃さを記録。地表本体（通常でも約42 m/画素）は拡大しない。
const paddyColors=['#849e88','#92a973','#a6b575','#789179','#728f58','#8fa799'];
// 旧データは水田も field で、paddy は浸水セルの下地。
const riceBase=d.surface.some(s=>s.type==='paddy'&&s.cellPalette);
const rice=s=>s.type==='paddy'||(riceBase&&!!s.id?.startsWith('paddy-'));
const fieldLayers=new Map();
let rowsCtx=null;
const rowScale=Math.min(12,1200/Math.max(W,H));
if(!light&&d.surface.some(groundFarm)){
 const rows=document.createElement('canvas');
 rows.width=Math.ceil(W*rowScale);rows.height=Math.ceil(H*rowScale);
 rowsCtx=rows.getContext('2d',{willReadFrequently:true});
 rowsCtx.setTransform(rowScale,0,0,rowScale,-margin*rowScale,-margin*rowScale);
 polyPath(rowsCtx,d.display.board,1);rowsCtx.clip();
 // 地表と同じ重なり順。用水路・市街などが畑を覆う場所は抜く。
 for(const s of d.surface.slice().reverse()){
  if(s.cellPalette)continue;
  rowsCtx.globalCompositeOperation=groundFarm(s)?'source-over':'destination-out';
  polyPath(rowsCtx,s.polygon,1);rowsCtx.fill();
 }
 rowsCtx.globalCompositeOperation='source-atop';
}
function plotRows(x,y,w,h,angle,wet,strength){
 if(!rowsCtx)return;
 // RG は畝の法線、B の低域は水面、高域は畑。
 const b=(wet?30:165)+Math.floor(strength*86);
 rowsCtx.fillStyle=`rgb(${Math.round(127*Math.cos(angle)+128)},${Math.round(127*Math.sin(angle)+128)},${b})`;
 rowsCtx.fillRect(x,y,w,h);
}
function drawRandomFieldPlots(ctx,surface,scale){
 const wet=rice(surface);
 let fieldPlotLayer=fieldLayers.get(wet);
 if(!fieldPlotLayer){
  fieldPlotLayer=document.createElement('canvas');fieldPlotLayer.width=ctx.canvas.width;fieldPlotLayer.height=ctx.canvas.height;
  const g=fieldPlotLayer.getContext('2d');
  // 防風林と共通の区画乱数は進めず、作物の帯と刈り跡の濃淡を焼く。
  const next=townRng(d.meta.seed+31),strength=townRng(d.meta.seed+32);
  fieldLayers.set(wet,fieldPlotLayer);
  // 混作の盤では畝情報も作物別に切り抜く。
  rowsCtx?.save();
  if(rowsCtx&&d.surface.some(s=>groundFarm(s)&&rice(s)!==wet)){
   rowsCtx.beginPath();
   for(const s of d.surface)if(groundFarm(s)&&rice(s)===wet)polyPath(rowsCtx,s.polygon,1,true);
   rowsCtx.clip();
  }
  // 区画の乱数列を変えずに、農地に掛からないタイルの描画を省く。
  const bounds=d.surface.filter(s=>groundFarm(s)&&rice(s)===wet).map(s=>{
   const xs=s.polygon.map(p=>p[0]),ys=s.polygon.map(p=>p[1]);
   return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
  });
  let direction,active,extent;
  groundFieldPlots(d,(bx,by,B,angle)=>{
   active=bounds.some(([l,b,r,t])=>bx<r&&by<t&&bx+B>l&&by+B>b);
   if(!active)return;
   direction=angle;
   // 水田は区画群の向きを記録し、畦と稲の列を同じ座標で描く。
   if(wet)plotRows(px(bx,1),py(by+B,1),B,B,angle,true,.5);
   extent=B*.5*(Math.cos(angle)+Math.abs(Math.sin(angle)));
   for(const c of [g,rowsCtx]){
    if(!c)continue;
    const k=c===g?scale:1;
    c.save();c.beginPath();c.rect(px(bx,k),py(by+B,k),B*k,B*k);c.clip();
    c.translate(px(bx+B/2,k),py(by+B/2,k));c.rotate(angle);
   }
  },(u,v,du,dv,color)=>{
   if(!active||u>extent||v>extent||u+du< -extent||v+dv< -extent)return;
   const X=u*scale,Y=v*scale,W2=du*scale+.6,H2=dv*scale+.6,e=Math.min(.85,Math.min(W2,H2)*.14);
   if(!wet)plotRows(u,v,du,dv,direction+(strength()<.28?Math.PI/2:0),false,strength());
   g.fillStyle=(wet?paddyColors:FIELD_PLOT_COLORS)[color];g.fillRect(X,Y,W2,H2);
   const band=W2*(.14+next()*.25);
   g.fillStyle=next()<.5?'rgba(55,48,21,.13)':'rgba(255,240,182,.14)';
   g.fillRect(X+next()*(W2-band),Y+next()*H2*.2,band,H2*.8);
   g.fillStyle=FIELD_PLOT_SHADE;g.fillRect(X,Y,W2,e);g.fillRect(X,Y,e,H2);
   g.fillStyle=wet?'rgba(216,205,143,.66)':FIELD_PLOT_LIGHT;g.fillRect(X,Y+H2-e,W2,e);g.fillRect(X+W2-e,Y,e,H2);
  },()=>{if(active){g.restore();rowsCtx?.restore();}});
  rowsCtx?.restore();
 }
 // 全盤分のレイヤーから、今の多角形が占める画素だけを等倍で転写する。
 const xs=surface.polygon.map(p=>px(p[0],scale)),ys=surface.polygon.map(p=>py(p[1],scale));
 const x=Math.floor(Math.min(...xs)),y=Math.floor(Math.min(...ys));
 const w=Math.ceil(Math.max(...xs))-x,h=Math.ceil(Math.max(...ys))-y;
 ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(fieldPlotLayer,x,y,w,h,x,y,w,h);ctx.restore();
}

function softSurface(s){
 return SURFACE_FEATHER_TYPES.has(s.type)||(!light&&(s.type==='redrock'||s.type==='landslide'));
}
// 地形セルの判定を再利用。乾いた面（砂・塩・岩）と湿った面（湿地・草・樹冠）の混合率。
// 各チャンネルは独立。市街・水・区画別の畝などには追加の模様を置かない。
const soilWeights={
 '砂漠':['#ff0000','#000000'],'山岳':['#00009a','#009000'],'平地':['#000000','#00ff00'],'沼地':['#000000','#ff0000'],
 sand:['#ff0000','#000000'],oilfield:['#920041','#000000'],gravel:['#000058','#000000'],
 rock:['#0000ff','#000000'],redrock:['#0000ff','#000000'],landslide:['#0000df','#000000'],
 salt:['#00ff00','#000000'],sabkha:['#00ff00','#640000'],reed:['#000000','#ff0000'],
 grass:['#000000','#00ff00'],woodland:['#000030','#00ffff'],hillforest:['#00009a','#00c0ff']
};
function soilCanvas(w,h){
 const c=document.createElement('canvas');c.width=w;c.height=h;
 return c.getContext('2d');
}
const soilCells=light?null:[groundCtx.createImageData(ground.width,ground.height),groundCtx.createImageData(ground.width,ground.height)];
const soilRGB=new Map();
function soilPixel(image,i,color){
 let rgb=soilRGB.get(color);
 if(rgb===undefined){rgb=parseInt(color.slice(1),16);soilRGB.set(color,rgb);}
 image.data[i]=rgb>>16;image.data[i+1]=(rgb>>8)&255;image.data[i+2]=rgb&255;image.data[i+3]=255;
}
function soilMap(cells,index){
 // 盤外の余白に解像度を使わず、補助画像を最大 1024 px に制限。
 const k=Math.min(10,1024/Math.max(W,H)),g=soilCanvas(Math.ceil(W*k),Math.ceil(H*k));
 const source=soilCanvas(ground.width,ground.height);
 source.putImageData(cells,0,0);
 g.drawImage(source.canvas,0,0,g.canvas.width,g.canvas.height);
 g.setTransform(g.canvas.width/W,0,0,g.canvas.height/H,-margin*g.canvas.width/W,-margin*g.canvas.height/H);
 polyPath(g,d.display.board,1);g.clip();
 if(index===1&&!['palm','conifer'].includes(d.objects.forest.kind)){
  g.fillStyle='#00aaff';
  for(const patch of d.objects.forest.islands||[]){polyPath(g,patch.polygon,1);g.fill();}
 }
 if(blendKm)for(const s of d.surface.slice().reverse()){
  if(s.cellPalette)continue;
  const color=soilWeights[s.type]?.[index]??'#000';
  if(softSurface(s)){
   g.save();g.scale(1/k,1/k);featherSurface(g,s,k,color);g.restore();
  }else{
   polyPath(g,s.polygon,1);g.fillStyle=color;g.fill();
  }
 }
 for(const poly of [...(scenery?.vegetation?.lawns??[]),...airfields.map(f=>f.boundary),...d.water.ponds]){
  polyPath(g,poly,1);g.fillStyle='#000';g.fill();
 }
 for(const r of d.water.rivers)drawLine(g,r.points,Math.max(...r.widths)+.06,'black',1);
 for(const road of groundRoads)drawLine(g,road.points,roadEdgeWidth(road)+.04,'black',1);
 const soft=soilCanvas(g.canvas.width,g.canvas.height);
 soft.filter='blur(1px)';soft.drawImage(g.canvas,0,0);
 return new THREE.CanvasTexture(soft.canvas);
}
const wooded=type=>type==='woodland'||type==='hillforest';
const forestCells=['broad','conifer'].includes(d.objects.forest.kind)&&d.surface.some(s=>wooded(s.type))
 ?new Uint8Array(d.terrain.cells.length):null;
const blendKm=scenery?.surfaceBlendKm,cellSurfaces=blendKm?d.surface.filter(s=>s.cellPalette):d.surface;
for(let row=0;row<d.terrain.rows;row++)for(let col=0;col<d.terrain.cols;col++){
 const type=d.terrain.cells[row*d.terrain.cols+col];if(!type)continue;
 const x=(col+.5)*cell,y=(row+.5)*cell,surface=cellSurfaces.find(s=>s.as===type&&inside(x,y,s.polygon));
 if(forestCells&&surface?.cellPalette){
  if(wooded(surface.type))forestCells[row*d.terrain.cols+col]=1;
  else if(rice(surface))forestCells[row*d.terrain.cols+col]=2;
 }
 if(soilCells){
  const weights=soilWeights[surface?.type??type];
  const offset=((ground.height-1-row)*ground.width+col)*4;
  if(weights)for(let i=0;i<2;i++)soilPixel(soilCells[i],offset,weights[i]);
 }
 groundCtx.fillStyle=surfaceColor(type,surface,col,row);groundCtx.fillRect(col,d.terrain.rows-1-row,1,1);
}
ctx.save();ctx.imageSmoothingEnabled=true;ctx.filter=`blur(${blendKm?blendKm*scale:5}px)`;
ctx.drawImage(ground,px(0,scale),py(H,scale),margin?W*scale:canvas.width,margin?H*scale:canvas.height);ctx.restore();
if(blendKm||d.surface.some(groundFarm)){
 // 描画専用の地表は、セルを拾う代わりに設計図の輪郭を直接塗る。
 ctx.save();polyPath(ctx,d.display.board,scale);ctx.clip();
 for(const surface of d.surface.slice().reverse()){
  if(surface.cellPalette||(!blendKm&&!groundFarm(surface)))continue;
  polyPath(ctx,surface.polygon,scale);
  if(!groundFarm(surface)){
   if(surface.type==='canal'||surface.type==='stream'){
    ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
    ctx.lineWidth=Math.max(1.5,.065*scale);ctx.strokeStyle='rgba(56,64,48,.34)';ctx.stroke();
    ctx.fillStyle='#2f5a64';ctx.fill();
    ctx.clip();ctx.lineWidth=Math.max(1.2,.04*scale);ctx.strokeStyle='rgba(88,128,132,.36)';ctx.stroke();
    ctx.restore();continue;
   }
   if(softSurface(surface)){featherSurface(ctx,surface,scale);continue;}
   ctx.fillStyle=surfaceColor(surface.as,surface);ctx.fill();continue;
  }
  ctx.save();ctx.clip();
  if(scenery?.fieldPlots==='random'){drawRandomFieldPlots(ctx,surface,scale);ctx.restore();continue;}
  const xs=surface.polygon.map(p=>p[0]),ys=surface.polygon.map(p=>p[1]),cols=surface.plotCells??10,rows=surface.plotCells??3;
  const left=Math.floor(Math.min(...xs)/cell/cols)*cols,right=Math.ceil(Math.max(...xs)/cell);
  const bottom=Math.floor(Math.min(...ys)/cell/rows)*rows,top=Math.ceil(Math.max(...ys)/cell);
  for(let row=bottom;row<top;row+=rows)for(let col=left;col<right;col+=cols){
   // 隣接区画で同じ作物が続く帯を作り、格子の色の交互反復を抑える。
   const hash=plotHash(col,row,surface),wet=rice(surface);
   const crop=hash%5<2?hash:plotHash(col-col%(cols*3),row,surface);
   const x=px(col*cell,1),y=py((row+rows)*cell,1),w=cols*cell,h=rows*cell;
   plotRows(x,y,w,h,(hash%4)*Math.PI/2+((hash>>>8)%7-3)*.055,wet,(hash%97)/97);
   const palette=wet?paddyColors:FIELD_PLOT_COLORS;
   ctx.fillStyle=palette[(crop>>>5)%palette.length];
   ctx.fillRect(x*scale,y*scale,w*scale+.4,h*scale+.4);
   ctx.strokeStyle='rgba(223,203,152,.3)';ctx.lineWidth=.7;
   ctx.strokeRect(x*scale,y*scale,w*scale,h*scale);
  }
  // 旧農園の基準区画を下地に残し、作付けの境界と畝は不整形の小区画に合わせる。
  if(surface.plotCells){
   ctx.globalAlpha=.8;
   drawRandomFieldPlots(ctx,surface,scale);
  }
  ctx.restore();
 }
 ctx.restore();
}
if(rowsCtx){
 rowsCtx.globalCompositeOperation='destination-out';
 for(const poly of [...(scenery?.vegetation?.lawns??[]),...airfields.map(f=>f.boundary),...d.water.ponds]){
  polyPath(rowsCtx,poly,1);rowsCtx.fill();
 }
 for(const r of d.water.rivers)drawLine(rowsCtx,r.points,Math.max(...r.widths)+.06,'black',1);
 for(const road of groundRoads)drawLine(rowsCtx,road.points,roadEdgeWidth(road)+.04,'black',1);
 for(const t of townLayouts.values())for(const r of t.roads)drawLine(rowsCtx,r.drawPoints??r.pts,roadWidth(t,r,false)+.04,'black',1);
}
for(const lawn of scenery?.vegetation?.lawns??[]){
 polyPath(ctx,lawn,scale);ctx.fillStyle=GROUND_LAWN_COLOR;ctx.fill();
}
for(const field of airfields){
 polyPath(ctx,field.boundary,scale);ctx.fillStyle='#c9bc9e';ctx.fill();
}
 // Baked canopy colour reaches the same coordinates as the trees and also fills gaps between homes.
 const greens=scenery?.vegetation?.ground;
 const treeRoots=new Set();
 for(const [key,items] of Object.entries(scenery?.vegetation?.plants??{})){
  if(['obPalm','detailPalm','obTreeBroad','detailBroad'].includes(key))
   for(const [x,y] of items)treeRoots.add(x*1e7+y);
 }
 for(const [i,dots] of (greens??[]).entries()){
  ctx.beginPath();
  for(let j=0;j<dots.length;j+=3){
   const x=px(dots[j]/10000,scale),y=py(dots[j+1]/10000,scale),radius=dots[j+2]/10000;
   // 空き地の緑は薄くし、樹下の色だけを樹冠の縮尺に合わせる。
   const rooted=treeRoots.has(dots[j]*1e7+dots[j+1]);
   const r=radius*scale*(radius>.022&&rooted?.5:1);
   if(!rooted&&i<2){
    ctx.save();ctx.globalAlpha=.18;ctx.fillStyle='#778561';
    ctx.fillRect(x-r,y-r*.8,r*2,r*1.6);ctx.restore();continue;
   }
   ctx.moveTo(x+r,y);ctx.ellipse(x,y,r,r*.8,0,0,Math.PI*2);
  }
  ctx.fillStyle=['#59694b','#687552','#777956','rgba(57,45,29,.24)'][i];ctx.fill();
 }

// 盤外まで広い盤は小さな点描を繰り返し使い、全面サイズのキャンバスでの多数の描画を避ける。
const noisePalette=['rgba(58,79,47,.12)','rgba(230,218,164,.15)','rgba(74,68,43,.09)'];
function textureNoise(target,w,h,count){
 const next=townRng(d.meta.seed);
 for(let i=0;i<count;i++){
  const x=next()*w,y=next()*h;target.fillStyle=noisePalette[Math.floor(next()*noisePalette.length)];
  const size=1+next()*5;target.fillRect(x,y,size,size*(.4+next()));
 }
}
if(blendKm){
 const tile=document.createElement('canvas');tile.width=tile.height=512;
 textureNoise(tile.getContext('2d'),tile.width-6,tile.height-9,Math.round(55000*tile.width*tile.height/(canvas.width*canvas.height)));
 ctx.fillStyle=ctx.createPattern(tile,'repeat');ctx.fillRect(0,0,canvas.width,canvas.height);
}else textureNoise(ctx,canvas.width,canvas.height,55000);
// A low-angle relief shade makes metre-scale banks and hollows readable at map scale.
// 山の多い盤は scenery.reliefShade（傾きに掛ける倍率、既定1）で弱める。平らな盤向けの強さのままだと、山の斜面がみな上限に張り付いて縞になる（2026-12-12、shaoguan）。
const reliefShade=scenery?.reliefShade??1,shade=document.createElement('canvas');const shadeScale=Math.min(5,512/Math.max(renderW,renderH));shade.width=Math.ceil(renderW*shadeScale);shade.height=Math.ceil(renderH*shadeScale);const sh=shade.getContext('2d'),shadePixels=sh.createImageData(shade.width,shade.height);for(let py=0;py<shade.height;py++)for(let px=0;px<shade.width;px++){const x=px/shade.width*renderW-margin,y=H+margin-py/shade.height*renderH,k=(py*shade.width+px)*4;if(renderWet(x,y))continue;const h=renderElevation(x,y),slope=((renderElevation(x+.18,y)-h)*38+(renderElevation(x,y+.18)-h)*24)*reliefShade;let light=Math.max(-.22,Math.min(.22,slope));shadePixels.data[k]=light>0?240:25;shadePixels.data[k+1]=light>0?229:38;shadePixels.data[k+2]=light>0?190:29;shadePixels.data[k+3]=Math.round(Math.abs(light)*255)}sh.putImageData(shadePixels,0,0);ctx.save();ctx.globalAlpha=.85;ctx.drawImage(shade,0,0,canvas.width,canvas.height);ctx.restore();
// Light undergrowth follows the same discontinuous river bands as the trees.
ctx.save();ctx.filter='blur(5px)';for(const band of d.objects.forest.bands){const river=d.water.rivers.find(r=>r.id===band.river);for(let i=0;i<river.points.length-1;i++){const a=river.points[i],b=river.points[i+1],y=(a[1]+b[1])/2;if(y<band.yMin||y>band.yMax||y>d.objects.forest.terraceMaxYKm)continue;const fade=Math.max(0,Math.min(1,(y-band.yMin)/(band.fadeStartYKm-band.yMin)));ctx.globalAlpha=.08+.15*fade;drawLine(ctx,[a,b],2*(band.bankMinKm+(band.bankMaxNorthKm-band.bankMinKm)*fade),'#30563e',scale)}}ctx.restore();
ctx.save();ctx.globalAlpha=.2;
for(const row of d.objects.forest.windbreaks||[])drawLine(ctx,row.points,row.widthKm,'#30563e',scale);
for(const patch of d.objects.forest.islands||[]){polyPath(ctx,patch.polygon,scale);ctx.fillStyle='#30563e';ctx.fill();}
ctx.restore();
// 全盤共通: 発展した市街地（tier>=2・工業・高層あり）は車道以外も風化コンクリート舗装＋微細目地で下地を敷く（水域描画より前）。
const HIGHRISE_KEYS=new Set(['obOffice','obTowerME','obTower','obTowerTwin','obSuper','obArco','obMega']);
const isPavedTown=(spec,t)=>(spec.tier??1)>=2||!!spec.industrial||t.buildings.some(p=>HIGHRISE_KEYS.has(p.key));
const paveTile=document.createElement('canvas');paveTile.width=paveTile.height=32;
{
 const pt=paveTile.getContext('2d');
 pt.fillStyle='rgba(0,0,0,0)';pt.fillRect(0,0,32,32);
 pt.strokeStyle='rgba(66,70,74,.11)';pt.lineWidth=1;
 pt.strokeRect(.5,.5,15,15);pt.strokeRect(16.5,16.5,15,15);
 pt.fillStyle='rgba(235,236,230,.07)';pt.fillRect(2,2,12,12);pt.fillRect(18,18,12,12);
}
const pavePattern=ctx.createPattern(paveTile,'repeat');
ctx.save();
for(const [spec,t] of townLayouts){
 if(!isPavedTown(spec,t))continue;
 ctx.save();
 if(spec.clip?.length){
  polyPath(ctx,spec.clip,scale);ctx.clip();
  ctx.fillStyle=spec.industrial?'rgba(148,151,146,.72)':'rgba(162,163,157,.68)';
  ctx.fill();
  ctx.fillStyle=pavePattern;ctx.fill();
 }else{
  if(!t.c||!Number.isFinite(t.c[0])||!Number.isFinite(t.c[1])){ctx.restore();continue;}
  const cx=px(t.c[0],scale),cy=py(t.c[1],scale),rad=Math.max(.35,Number.isFinite(t.R)?t.R:0)*scale;
  const g=ctx.createRadialGradient(cx,cy,rad*.55,cx,cy,rad*1.04);
  const col=spec.industrial?'148,151,146':'162,163,157';
  g.addColorStop(0,`rgba(${col},.72)`);g.addColorStop(.78,`rgba(${col},.48)`);g.addColorStop(1,`rgba(${col},0)`);
  ctx.beginPath();ctx.arc(cx,cy,rad*1.04,0,Math.PI*2);ctx.clip();
  ctx.fillStyle=g;ctx.fill();
  ctx.globalAlpha=.65;ctx.fillStyle=pavePattern;ctx.fill();
 }
 ctx.restore();
}
ctx.restore();
ctx.save();seaPath(ctx,renderSea,scale);ctx.clip('evenodd');
if(seaMode==='board'){
  // Four stepped depth bands measured outwards from the coastline.
  ctx.fillStyle='#081d35';ctx.fillRect(0,0,canvas.width,canvas.height);
  for(const [width,color] of [[9,'#10354c'],[6.2,'#195365'],[3.6,'#28777b'],[1.5,'#54a4a0']])drawLine(ctx,d.water.coast,width,color,scale);
  for(const offset of [.7,1.8,3.1,4.4])drawLine(ctx,d.water.coast.map(([x,y])=>[x,y-offset]),.045,'rgba(153,232,222,.72)',scale);
}else if(d.water.coastDistanceMode==='segment'){
  const seaCanvas=document.createElement('canvas');const seaScale=Math.min(10,1024/Math.max(renderW,renderH));seaCanvas.width=Math.ceil(renderW*seaScale);seaCanvas.height=Math.ceil(renderH*seaScale);const seaCtx=seaCanvas.getContext('2d'),seaPixels=seaCtx.createImageData(seaCanvas.width,seaCanvas.height);
  const mouths=d.water.rivers.map(r=>{const a=r.points[r.points.length-2]||r.points[r.points.length-1],end=r.points[r.points.length-1],len=Math.hypot(end[0]-a[0],end[1]-a[1])||1;return {x:end[0]+(end[0]-a[0])/len*.7,y:end[1]+(end[1]-a[1])/len*.7};});
  const cols=Array.from({length:seaCanvas.width},(_,px)=>{const x=(px+.5)/seaCanvas.width*renderW-margin;return {x,sunX:((x-W*39/48)/8)**2};});
  // 海岸線の辺を 4 km の升に分け、8 km より近い辺だけ測る（8 km より沖は色が変わらない）。海の内外は行ごとの交点で決める。
  const BIN=4,CAP=8,bins=new Map();
  for(const line of [renderCoast,...farCoasts])for(let i=0;i<line.length-1;i++){const a=line[i],b=line[i+1];if(a[0]===b[0]&&a[1]===b[1])continue;
    for(let bx=Math.floor((Math.min(a[0],b[0])-CAP)/BIN);bx<=Math.floor((Math.max(a[0],b[0])+CAP)/BIN);bx++)for(let by=Math.floor((Math.min(a[1],b[1])-CAP)/BIN);by<=Math.floor((Math.max(a[1],b[1])+CAP)/BIN);by++){const k=bx+','+by;if(!bins.has(k))bins.set(k,[]);bins.get(k).push([a,b]);}}
  const coastDepth=(x,y)=>{const list=bins.get(Math.floor(x/BIN)+','+Math.floor(y/BIN));if(!list)return CAP;let best=CAP;for(const [a,b] of list){const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy))),d=Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy);if(d<best)best=d;}return best;};
  for(let py=0;py<seaCanvas.height;py++){
    const y=H+margin-(py+.5)/seaCanvas.height*renderH,cross=[];
    for(let i=0,j=renderSea.length-1;i<renderSea.length;j=i++){const a=renderSea[i],b=renderSea[j];if((a[1]>y)!==(b[1]>y))cross.push((b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]);}
    cross.sort((a,b)=>a-b);let ci=0;
    for(let px=0;px<seaCanvas.width;px++){
      const c=cols[px],x=c.x;
      while(ci<cross.length&&cross[ci]<x)ci++;
      if(ci%2===0){const k=(py*seaCanvas.width+px)*4;seaPixels.data[k]=9;seaPixels.data[k+1]=32;seaPixels.data[k+2]=57;seaPixels.data[k+3]=255;continue;}
      const depth=coastDepth(x,y);
      const f=Math.max(0,Math.min(1,(depth-1)/2)),t=f*f*(3-2*f),sun=Math.exp(-(c.sunX+((depth-1.5)/2.6)**2))*.34;
      const shoal=.5+.5*Math.sin(x*.53+y*.91+Math.sin(y*1.64)*.8);
      const sand=Math.exp(-((depth-.45)**2)/.55)*(.24+.24*shoal);
      let red=92*(1-t)+15*t,green=185*(1-t)+45*t,blue=169*(1-t)+69*t;
      red+=(198-red)*sand;green+=(188-green)*sand;blue+=(143-blue)*sand;
      red=red+(255-red)*sun;green=green+(255-green)*sun;blue=blue+(255-blue)*sun;
      for(const m of mouths){const plume=Math.exp(-(((x-m.x)/2.5)**2+((y-m.y)/1.2)**2))*.52;red=red*(1-plume)+180*plume;green=green*(1-plume)+158*plume;blue=blue*(1-plume)+118*plume;}
      const k=(py*seaCanvas.width+px)*4;seaPixels.data[k]=red;seaPixels.data[k+1]=green;seaPixels.data[k+2]=blue;seaPixels.data[k+3]=255;
    }
  }
  seaCtx.putImageData(seaPixels,0,0);ctx.imageSmoothingEnabled=true;ctx.drawImage(seaCanvas,0,0,canvas.width,canvas.height);
}else{
  // Distances from the local coast control shallow water and deeper offshore colour.
  const seaCanvas=document.createElement('canvas');const seaScale=Math.min(10,1024/Math.max(W,H));seaCanvas.width=Math.ceil(W*seaScale);seaCanvas.height=Math.ceil(H*seaScale);const seaCtx=seaCanvas.getContext('2d'),seaPixels=seaCtx.createImageData(seaCanvas.width,seaCanvas.height);function coastAt(x){const coast=d.water.coast;for(let i=0;i<coast.length-1;i++){const a=coast[i],b=coast[i+1];if(x<=b[0]){const t=Math.max(0,Math.min(1,(x-a[0])/(b[0]-a[0])));return a[1]+(b[1]-a[1])*t}}return coast[coast.length-1][1]}
  // 同じ画素値を、画素ごとの配列生成なしで求める。列・行だけで決まる項も先に計算する。
  const seaCols=Array.from({length:seaCanvas.width},(_,px)=>{const x=(px+.5)/seaCanvas.width*W;return {x,coast:coastAt(x),sunX:((x-W*39/48)/8)**2};});
  const mouths=d.water.rivers.map(r=>{const end=r.points[r.points.length-1];return {mouthY:coastAt(end[0]),xs:seaCols.map(c=>((c.x-end[0])/2.5)**2)};});
  for(let py=0;py<seaCanvas.height;py++){const y=H-(py+.5)/seaCanvas.height*H,plumeY=mouths.map(m=>((y-(m.mouthY-.7))/1.2)**2);
   for(let px=0;px<seaCanvas.width;px++){const c=seaCols[px],depth=Math.max(0,c.coast-y),f=Math.max(0,Math.min(1,(depth-1)/2)),t=f*f*(3-2*f),sun=Math.exp(-(c.sunX+((depth-1.5)/2.6)**2))*.34;
    let red=115*(1-t)+9*t,green=192*(1-t)+32*t,blue=179*(1-t)+57*t;
    red=red+(255-red)*sun;green=green+(255-green)*sun;blue=blue+(255-blue)*sun;
    for(let i=0;i<mouths.length;i++){const plume=Math.exp(-(mouths[i].xs[px]+plumeY[i]))*.52;red=red*(1-plume)+180*plume;green=green*(1-plume)+158*plume;blue=blue*(1-plume)+118*plume;}
    const k=(py*seaCanvas.width+px)*4;seaPixels.data[k]=red;seaPixels.data[k+1]=green;seaPixels.data[k+2]=blue;seaPixels.data[k+3]=255;
   }
  }
  seaCtx.putImageData(seaPixels,0,0);ctx.imageSmoothingEnabled=true;ctx.drawImage(seaCanvas,0,0,canvas.width,canvas.height);

}
ctx.restore();if(seaMode==='real'){const shorelineCurve=new THREE.CatmullRomCurve3(renderCoast.map(([x,y])=>new THREE.Vector3(x,y,0)),false,'centripetal'),pts=shorelineCurve.getPoints(500);
  const offsetSea=(arr,amp,freq,base)=>arr.map((p,i)=>{const a=pts[Math.max(0,i-1)],b=pts[Math.min(pts.length-1,i+1)],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1;let nx=-dy/len,ny=dx/len;const px=Array.isArray(p)?p[0]:p.x,py=Array.isArray(p)?p[1]:p.y;if(!inside(px+nx*.3,py+ny*.3,renderSea)){nx=-nx;ny=-ny;}const dd=base+amp*Math.sin(i*freq);return [px+nx*dd,py+ny*dd];});
  const foam=d.water.coastDistanceMode==='segment'?offsetSea(pts,.035,.19,.06):pts.map((p,i)=>[p.x,p.y-.06+.035*Math.sin(i*.19)]);
  const foam2=d.water.coastDistanceMode==='segment'?offsetSea(foam,.018,.29,.12):foam.map(([x,y],i)=>[x,y-.12+.018*Math.sin(i*.29)]);
  drawLine(ctx,pts.map(p=>[p.x,p.y]),.18,'rgba(88,82,64,.26)',scale);
  drawLine(ctx,foam,.085,'rgba(224,238,232,.56)',scale);drawLine(ctx,foam2,.032,'rgba(216,232,228,.30)',scale)}
// 池: 湿った岸辺のにじみ＋深い中心＋浅い縁（全盤共通）
for(const pond of d.water.ponds){
 ctx.save();polyPath(ctx,pond,scale);ctx.lineJoin='round';
 ctx.lineWidth=Math.max(1.5,.075*scale);ctx.strokeStyle='rgba(54,64,46,.36)';ctx.stroke();
 ctx.fillStyle='#284d57';ctx.fill();
 ctx.clip();ctx.lineWidth=Math.max(1.5,.06*scale);ctx.strokeStyle='rgba(76,118,122,.44)';ctx.stroke();
 ctx.restore();
}
// 川（地面キャンバス下地）: 湿った土手のにじみ＋落ち着いた川床色（通常画質では3D川帯を上に重ねる）
for(const river of d.water.rivers){
 const path=new THREE.CatmullRomCurve3(river.points.map(p=>new THREE.Vector3(p[0],p[1],0)),false,'centripetal'),points=path.getPoints((river.points.length-1)*8);
 const segs=[];
 for(let i=0;i<points.length-1;i++){let t=i/(points.length-1)*(river.widths.length-1),k=Math.floor(t),width=river.widths[k]*(1-(t-k))+river.widths[Math.min(k+1,river.widths.length-1)]*(t-k);segs.push([[[points[i].x,points[i].y],[points[i+1].x,points[i+1].y]],width]);}
 for(const [seg,width] of segs)drawLine(ctx,seg,width*1.42+.07,'rgba(56,64,48,.30)',scale);
 for(const [seg,width] of segs)drawLine(ctx,seg,width*.98,'#315b65',scale);
 for(const [seg,width] of segs)drawLine(ctx,seg,width*.54,'#244854',scale);
}
if(!harbor)drawLine(ctx,d.water.deepChannel.points,d.water.deepChannel.widthKm,'#1e4554',scale);
const detailPose=new THREE.Object3D();
function batch(name,geometry,count,color){
 const mesh=new THREE.InstancedMesh(geometry,new THREE.MeshLambertMaterial({color,vertexColors:!!geometry.attributes.color}),count);
 mesh.userData.groundObject=name;world.add(mesh);
 return mesh;
}
function place(mesh,i,x,y,h,rotation,sx,sy,sz){
 detailPose.position.set(toX(x),h,toZ(y));detailPose.rotation.y=rotation;
 detailPose.scale.set(sx,sy,sz);detailPose.updateMatrix();mesh.setMatrixAt(i,detailPose.matrix);
}
if(harbor){
 // angle は岸壁の向き（地図の x 軸から反時計回り）。指定がなければ前の地図の斜め45°。
 const angle=harbor.angle??-Math.PI/4,deckHeight=portDeckHeight,ca=Math.cos(angle),sa=Math.sin(angle),detail=harbor.detail;
 const box=new THREE.BoxGeometry(1,1,1);
 // 基部と先端に同じ岸壁方向の幅を持たせ、斜めに張り出す平行四辺形を作る。
 const piers=harbor.piers.map(({from,to,widthKm})=>{
  const half=widthKm/2;
  const shift=([x,y],side)=>[x+side*half*ca,y+side*half*sa];
  return [shift(from,-1),shift(to,-1),shift(to,1),shift(from,1)];
 });
 const footprints=[harbor.quay,...piers];
 const shapes=footprints.map(points=>new THREE.Shape(points.map(([x,y])=>new THREE.Vector2(toX(x),-toZ(y)))));
 const deckGeometry=new THREE.ExtrudeGeometry(shapes,{depth:deckHeight,bevelEnabled:false});
 deckGeometry.rotateX(-Math.PI/2);
 const decks=new THREE.Mesh(deckGeometry,new THREE.MeshLambertMaterial({color:0x999386}));
 decks.userData.groundObject='sceneryPiers';decks.receiveShadow=true;world.add(decks);

 const craneRows=[];
 if(detail){
  const fascia=[],piles=[],fenders=[],bollards=[];
  const segment=(a,b)=>{
   const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
   return [(a[0]+b[0])/2,(a[1]+b[1])/2,Math.atan2(dy,dx),length];
  };
  function waterfront(a,b,insidePoint,pier=false,crane=false){
   const length=Math.hypot(b[0]-a[0],b[1]-a[1]),rx=(b[0]-a[0])/length,ry=(b[1]-a[1])/length;
   const sign=Math.sign((insidePoint[0]-a[0])*-ry+(insidePoint[1]-a[1])*rx),nx=-ry*sign,ny=rx*sign;
   const rotation=Math.atan2(ry,rx);
   const along=(t,offset)=>[a[0]+rx*t+nx*offset,a[1]+ry*t+ny*offset];
   fascia.push([...along(length/2,-.003),deckHeight-.024,rotation,length,.035,.023]);
   fascia.push([...along(length/2,-.002),deckHeight-.076,rotation,length,.024,.016]);
   for(let t=.055;t<length-.035;t+=.095){
    if(!pier&&piers.some(poly=>inside(...along(t,-.025),poly)))continue;
    piles.push([...along(t,.011),.053,rotation,.037,.129,.053]);
    fenders.push([...along(t,-.018),deckHeight-.053,rotation,.022,.066,.018]);
    bollards.push([...along(t,.025),deckHeight,rotation,.026,.038,.026]);
   }
   if(crane)for(let t=.12;t<length-.08;t+=.21){
    craneRows.push({at:along(t,.05),rotation:Math.atan2(-nx,ny),scale:[.106,.145,.15]});
   }
  }
  const [q0,q1,q2,q3]=harbor.quay;
  waterfront(q0,q1,q2);waterfront(q1,q2,q0);waterfront(q2,q3,q1);
  for(const [a,b,c,e] of piers){
   waterfront(a,b,c,true,true);waterfront(c,e,b,true,true);waterfront(b,c,a,true);
  }
  const fences=[];
  for(const line of detail.fences){
   for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i],n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.10);
    const point=k=>a.map((v,j)=>v+(b[j]-v)*k/n);
    for(let k=0;k<n;k++){
     const [x,y,rotation,length]=segment(point(k),point(k+1));
     fences.push([x,y,inside(x,y,harbor.quay)?deckHeight:renderElevation(x,y),rotation,length,.03,.04]);
    }
   }
  }
  const gates=detail.gates.flatMap(([a,b])=>{
   const [x,y,rotation,length]=segment(a,b),h=inside(x,y,harbor.quay)?deckHeight:renderElevation(x,y);
   return [[x,y,h+.045,rotation,length,.015,.017],...[a,b].map(([x,y])=>[x,y,h+.026,rotation,.028,.052,.027])];
  });
  const lights=detail.lights.map(([x,y])=>[x,y,deckHeight,angle,.095,.16,.095]);
  for(const [name,shape,color,instances] of [
   ['sceneryPortFascia',null,0x77736a,fascia],['sceneryPortPiles',null,0x8a8274,piles],
   ['sceneryFenders',null,0x393e3e,fenders],['sceneryBollards','obMooringBollard',0x4b4b44,bollards],
   ['sceneryPortLights','obPortLight',0xc3c5b8,lights],['sceneryPortFences','obPortFence',0x676c63,fences],
   ['sceneryPortGates',null,0x696e65,gates]
  ]){
   if(!instances.length)continue;
   const mesh=batch(name,shape?groundShapeGeo(shape):box,instances.length,color);
   for(const [i,pose] of instances.entries())place(mesh,i,...pose);
  }
 }

 const ferry=harbor.ferry;
 const ramp=batch('sceneryFerryRamp',box,1,0x656867);
 place(ramp,0,...ferry.at,deckHeight+.007,ferry.rotation,.23,.014,.18);
 const berthMarks=batch('sceneryBerthMarks',box,harbor.quayBerths.length,0xc6b889);
 for(const [i,berth] of harbor.quayBerths.entries()){
  const [x,y]=berth.from,[u,v]=berth.to,inset=.045;
  place(berthMarks,i,(x+u)/2-inset,(y+v)/2-inset,deckHeight+.003,Math.atan2(v-y,u-x),Math.hypot(u-x,v-y)-.19,.006,.016);
 }

 const queueMarks=batch('sceneryFerryQueue',box,ferry.queue.length,0xc6b889);
 for(const [i,[[x,y],[u,v]]] of ferry.queue.entries()){
  place(queueMarks,i,(x+u)/2,(y+v)/2,deckHeight+.004,Math.atan2(v-y,u-x),Math.hypot(u-x,v-y),.007,.018);
 }

 const laneSegments=harbor.lanes.flatMap(lane=>lane.slice(1).map((end,i)=>[lane[i],end]));
 const lanes=batch('sceneryPortLanes',box,laneSegments.length,0x595b57);
 for(const [i,[[x,y],[u,v]]] of laneSegments.entries()){
  place(lanes,i,(x+u)/2,(y+v)/2,deckHeight+.006,Math.atan2(v-y,u-x),Math.hypot(u-x,v-y)+.09,.01,.12);
 }

 const warehouses=batch('sceneryWarehouses',buildingGeos.obWarehouse,harbor.warehouses.length,0xcac0ab);
 const warehouse=buildingGeos.obWarehouse.boundingBox;
 for(const [i,[x,y,length,width]] of harbor.warehouses.entries()){
  const floor=inside(x,y,harbor.quay)?deckHeight:renderElevation(x,y);
  place(warehouses,i,x,y,floor,angle,length/(warehouse.max.x-warehouse.min.x),.25,width/(warehouse.max.z-warehouse.min.z));
 }
 const cranePlan=[...harbor.cranes,...craneRows];
 const cranes=batch('sceneryCranes',groundShapeGeo('obCrane'),cranePlan.length,0xe3bd73);
 for(const [i,{at,rotation,scale=[.21,.20,.28]}] of cranePlan.entries())place(cranes,i,...at,deckHeight,rotation,...scale);
 const yards=batch('sceneryYards',box,harbor.yards.length,0xb2a591);
 const containerCapacity=detail?harbor.yards.reduce((n,yard)=>n+yard[2]*yard[3]*3,0):harbor.yards.length*25;
 const containers=batch('sceneryContainers',detail?groundShapeGeo('obPortContainer'):box,containerCapacity,0xffffff);
 const paint=[0x9b5845,0x638292,0xb69259,0x5c776f,0xc3b9a2].map(c=>new THREE.Color(c));
 let count=0;
 for(const [i,[x,y,rows=4,slots=5,rotation=angle]] of harbor.yards.entries()){
  const stepX=detail?.075:.16,stepZ=detail?.058:.115,halfRows=(rows-1)/2,halfSlots=(slots-1)/2;
  const uy=Math.sin(rotation),ux=Math.cos(rotation),height=detail?.026:.038;
  place(yards,i,x,y,deckHeight+.005,rotation,detail?slots*stepX+.04:.91,.01,detail?rows*stepZ+.02:.65);
  for(let row=0;row<rows;row++)for(let slot=0;slot<slots;slot++){
   const u=(slot-halfSlots)*stepX,v=(row-halfRows)*stepZ+(detail?0:row>=2?.028:-.028);
   const cx=x+u*ux-v*uy,cy=y+u*uy+v*ux;
   const pattern=(row*slots+slot+i*3)%8;
   const tiers=detail?(pattern<2?3:pattern<5?2:1):pattern%4===0?2:1;
   for(let tier=0;tier<tiers;tier++){
    place(containers,count,cx,cy,deckHeight+.01+(tier+.5)*height,rotation,detail?.062:.13,height,detail?.045:.07);
    containers.setColorAt(count++,paint[(row*3+slot+i+tier)%paint.length]);
   }
  }
 }
 containers.count=count;
}
if(scenery?.oilPads?.length){
 const pads=scenery.oilPads,parts={
  pump:[['obPumpjack',0,0,.13,.14,.13]],
  station:[['obTanks',-.09,.045,.145,.13,.145],['obPipeRack',0,-.025,.12,.15,.12],['obWarehouse',.10,-.068,.12,.125,.12]]
 };
 const slab=batch('sceneryOilPads',new THREE.BoxGeometry(1,1,1),pads.length,0x9a8c70),poses=new Map();
 for(const [i,{x,y,angle,kind}] of pads.entries()){
  const large=kind==='station',u=Math.cos(angle),v=Math.sin(angle);
  place(slab,i,x,y,renderElevation(x,y)+.006,angle,large?.38:.23,.012,large?.30:.17);
  for(const [key,along,across,sx,sy,sz] of parts[kind]){
   const px=x+u*along-v*across,py=y+v*along+u*across;
   if(!poses.has(key))poses.set(key,[]);
   poses.get(key).push([px,py,renderElevation(px,py)+.012,angle,sx,sy,sz]);
  }
 }
 for(const [key,instances] of poses){
  const model=batch('sceneryOilEquipment',groundShapeGeo(key),instances.length,key==='obPumpjack'?0x735d46:0xbab09e);
  for(const [i,pose] of instances.entries())place(model,i,...pose);
 }
}
// 全盤共通: 発展市街の歩道帯（3系統の道路形状に追従）と各建物足元の敷石パッド、建物直下の柔らかい影を道路より先に焼く。
{
 ctx.save();
 for(const [spec,t] of townLayouts){
  if(!isPavedTown(spec,t))continue;
  ctx.setTransform(1,0,0,1,0,0);
  for(const r of t.roads.filter(r=>!r.map)){
   const pts=r.drawPoints??r.pts,sw=roadWidth(t,r,false)+.044;
   drawLine(ctx,pts,sw+.012,'rgba(72,76,78,.22)',scale);
   drawLine(ctx,pts,sw,'#b3b4ac',scale);
  }
  for(const {b} of [...t.buildings,...(t.facilities||[])]){
   const [u,v]=b.u,pw=(b.hw+.018)*scale,ph=(b.hd+.018)*scale;
   ctx.setTransform(u,-v,v,u,px(b.x,scale),py(b.y,scale));
   ctx.fillStyle='rgba(150,152,147,.72)';ctx.fillRect(-pw,-ph,2*pw,2*ph);
   ctx.strokeStyle='rgba(76,80,82,.26)';ctx.lineWidth=Math.max(.7,.004*scale);ctx.strokeRect(-pw,-ph,2*pw,2*ph);
  }
 }
 ctx.restore();
 const stamp=document.createElement('canvas');stamp.width=stamp.height=32;
 const ink=stamp.getContext('2d');
 ink.filter='blur(4px)';ink.fillStyle='rgba(45,34,24,.40)';ink.fillRect(6,6,20,20);
 ctx.save();
 for(const t of townList)for(const {b} of [...t.buildings,...(t.facilities||[])]){
  const [u,v]=b.u,w=(b.hw+.018)*scale*1.55,h=(b.hd+.018)*scale*1.55;
  ctx.setTransform(u,-v,v,u,px(b.x,scale),py(b.y,scale));
  ctx.drawImage(stamp,-w,-h,2*w,2*h);
 }
 ctx.restore();
}
// 全盤共通: 発展した市街地（tier>=2・工業・高層あり）の街中道路舗装色（バッチ1の風化アスファルトと統一）。
const PAVED_SURF={art:'#85837c',col:'#888780',loc:'#919089'}, PAVED_EDGE={art:'#b2b3ab',col:'#b4b5ad',loc:'#b6b7af'};
function pavedRoadColors(t,r,paved){
 if(!paved)return roadColors(t,r);
 const pal=PAVED_SURF,own=new THREE.Color(pal[r.cls]),j0=r.arterialEnds?.[0]?'art':joinAt(t,r,r.pts[0]),j1=r.arterialEnds?.[1]?'art':joinAt(t,r,r.pts[r.pts.length-1]),c0=j0&&new THREE.Color(pal[j0]),c1=j1&&new THREE.Color(pal[j1]);
 return (s,L,c=new THREE.Color())=>{c.copy(own);if(c0&&s<FADE)c.lerp(c0,1-s/FADE);if(c1&&L-s<FADE)c.lerp(c1,1-(L-s)/FADE);return c;};
}
// 地図の幹線は路肩のにじみだけを残す。舗装は地面の三角網に沿った帯で描く。
ctx.save();ctx.globalAlpha=shoulderAlpha;
for(const [spec,t] of townLayouts){const pe=isPavedTown(spec,t)?PAVED_EDGE:EDGE;for(const r of t.roads.filter(r=>!r.map))drawLine(ctx,r.drawPoints??r.pts,roadWidth(t,r,false),pe[r.cls],scale);}
for(const road of groundRoads)drawLine(ctx,road.points,roadEdgeWidth(road),EDGE.art,scale);
for(const road of scenery?.roads??[])drawLine(ctx,road,.19,EDGE.art,scale);
ctx.restore();
for(const [spec,t] of townLayouts){const paved=isPavedTown(spec,t),ps=paved?PAVED_SURF:SURF;for(const r of t.roads.filter(r=>!r.map)){const pts=r.drawPoints??r.pts,{points,L}=denseRoad(pts),colorAt=pavedRoadColors(t,r,paved);
 // 同色の路面は折れ線を一度だけ描く。色が変わる接続端だけ細分する。
 drawLine(ctx,pts,roadWidth(t,r,true),ps[r.cls],scale);
 for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i];if(a.s>=FADE&&L-b.s>=FADE)continue;const ca=colorAt(a.s,L).getHexString(),cb=colorAt(b.s,L).getHexString();if(ca===cb&&ca===ps[r.cls].slice(1))continue;
  const gradient=ctx.createLinearGradient(px(a.p[0],scale),py(a.p[1],scale),px(b.p[0],scale),py(b.p[1],scale));gradient.addColorStop(0,'#'+ca);gradient.addColorStop(1,'#'+cb);drawLine(ctx,[a.p,b.p],roadWidth(t,r,true),gradient,scale);}}}
for(const road of scenery?.roads??[])drawLine(ctx,road,TOWN_ART_PAVEMENT,SURF.art,scale);
// 仮の舗装色。白線はミップマップで縮小し、破断した桁にも同じ舗装を使う。
const deck=document.createElement('canvas');deck.width=256;deck.height=64;
const ink=deck.getContext('2d');
const pavement=new THREE.Color('#85837c');
ink.fillStyle='#'+pavement.getHexString();ink.fillRect(0,0,256,64);
ink.fillStyle='rgba(236,231,212,.76)';
for(const y of [7,55])ink.fillRect(0,y,256,1.6);
for(let x=0;x<256;x+=64)ink.fillRect(x,31.2,32,1.6);
const deckPixels=ink.getImageData?.(0,0,256,64),dust=townRng(d.meta.seed||1);
if(deckPixels?.data){
 for(let i=0;i<deckPixels.data.length;i+=4){
  const shade=(dust()-.5)*(deckPixels.data[i]>160?42:14);
  for(let c=0;c<3;c++)deckPixels.data[i+c]+=shade;
 }
 ink.putImageData(deckPixels,0,0);
}
const deckMap=new THREE.CanvasTexture(deck);
deckMap.wrapS=THREE.RepeatWrapping;
world.userData.deckMap=deckMap;
ctx.save();
if(scenery){
 // 見た目の境界を、移動判定が使う多角形と同じ座標で描く。
 polyPath(ctx,d.display.board,scale);ctx.lineCap='round';ctx.lineJoin='round';
 ctx.setLineDash([.20*scale,.66*scale]);
 ctx.strokeStyle='#183b61';ctx.lineWidth=.39*scale;ctx.stroke();
 ctx.strokeStyle='#69c9ff';ctx.lineWidth=.24*scale;ctx.stroke();
}else{
 ctx.globalCompositeOperation='destination-in';polyPath(ctx,boardOutline,scale);ctx.fillStyle='#fff';ctx.fill();
}
ctx.restore();
const texture=new THREE.CanvasTexture(canvas);texture.anisotropy=renderer.capabilities.getMaxAnisotropy();
// 戦闘範囲の頂点は当たり判定と共通。周囲だけ粗い格子で描く。
const coreX=light?Math.max(1,Math.ceil(dimensions.mesh.segmentsX/2)):dimensions.mesh.segmentsX,coreZ=light?Math.max(1,Math.ceil(dimensions.mesh.segmentsZ/2)):dimensions.mesh.segmentsZ;
const geometry=scenery?new THREE.BufferGeometry():new THREE.PlaneGeometry(W,H,coreX,coreZ);
if(scenery){
 const outerSteps=Math.ceil(margin/scenery.meshStepKm),positions=[],uvs=[],indices=[];
 const tiles=[
  [0,0,W,H,coreX,coreZ],
  [-margin,0,0,H,outerSteps,coreZ],
  [W,0,W+margin,H,outerSteps,coreZ],
  [-margin,-margin,0,0,outerSteps,outerSteps],
  [0,-margin,W,0,coreX,outerSteps],
  [W,-margin,W+margin,0,outerSteps,outerSteps],
  [-margin,H,0,H+margin,outerSteps,outerSteps],
  [0,H,W,H+margin,coreX,outerSteps],
  [W,H,W+margin,H+margin,outerSteps,outerSteps]
 ];
 for(const [minX,minZ,maxX,maxZ,cols,rows] of tiles){
  const offset=positions.length/3,stride=cols+1;
  for(let row=0;row<=rows;row++)for(let col=0;col<=cols;col++){
   const x=minX+(maxX-minX)*col/cols,z=minZ+(maxZ-minZ)*row/rows;
   // 遠景の外周は海面高度へ近づけ、霧の中へつなげる。
   const falloff=1-THREE.MathUtils.smoothstep(Math.max(-x,x-W,-z,z-H),0,18);
   const y=H-z;
   positions.push(x-W/2,renderElevation(x,y)*(inFarLand(x,y)?1:falloff),z-H/2);
   uvs.push((x+margin)*scale/canvas.width,1-(z+margin)*scale/canvas.height);
   if(col<cols&&row<rows){const i=offset+row*stride+col;indices.push(i,i+stride,i+1,i+stride,i+stride+1,i+1);}
  }
 }
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
 geometry.setIndex(indices);
}else{
 geometry.rotateX(-Math.PI/2);
 const pos=geometry.attributes.position;
 for(let i=0;i<pos.count;i++)pos.setY(i,elevation(pos.getX(i)+W/2,H/2-pos.getZ(i)));
}
geometry.computeVertexNormals();const groundMesh=new THREE.Mesh(geometry,new THREE.MeshLambertMaterial({map:texture,transparent:true,alphaTest:.1,side:THREE.DoubleSide}));groundMesh.receiveShadow=true;groundMesh.renderOrder=-3;world.add(groundMesh);   // 半透明の組でいちばん先（町の道の帯 -2・-1 がその上）
if(airfields.length){
 const atlases=groundAirfieldAtlases(groundAirfieldTiles(airfields,d.display.aeroway),groundRoads,roadEdgeWidth,scenery?.vegetation?.loopLawn);
 groundMesh.userData.airfieldTextures=atlases.map(a=>a.texture);
 groundMesh.material.onBeforeCompile=shader=>{
  let declarations='',paint='',i=0;
  for(const [atlas,{texture,tiles,width,height}] of atlases.entries()){
   shader.uniforms['airfieldMap'+atlas]={value:texture};
   declarations+=`uniform sampler2D airfieldMap${atlas};\n`;
   for(const tile of tiles){
    const spanX=tile.width/tile.scale,spanY=tile.height/tile.scale,bottom=tile.top-spanY;
    shader.uniforms['airfieldUV'+i]={value:new THREE.Vector4(canvas.width/scale/spanX,canvas.height/scale/spanY,
     (-margin-tile.left)/spanX,(H+margin-canvas.height/scale-bottom)/spanY)};
    shader.uniforms['airfieldRect'+i]={value:new THREE.Vector4(tile.width/width,tile.height/height,
     tile.x/width,1-(tile.y+tile.height)/height)};
    declarations+=`uniform vec4 airfieldUV${i};\nuniform vec4 airfieldRect${i};\n`;
    paint+=`{
     vec2 uv=vUv*airfieldUV${i}.xy+airfieldUV${i}.zw;
     if(all(greaterThan(uv,vec2(0.0)))&&all(lessThan(uv,vec2(1.0)))){
      vec4 paving=texture2D(airfieldMap${atlas},uv*airfieldRect${i}.xy+airfieldRect${i}.zw);
      diffuseColor.rgb=mix(diffuseColor.rgb,paving.rgb,paving.a);
     }
    }`;
    i++;
   }
  }
  shader.fragmentShader=declarations+shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\n'+paint);
 };
 groundMesh.material.customProgramCacheKey=()=>atlases.map(a=>a.tiles.length).join(',');
}

// 近景の作物列。盤内の座標で方向を読み、遠くでは縞を消す。
if(rowsCtx){
 const rows=groundMesh.userData.fieldRows=new THREE.CanvasTexture(rowsCtx.canvas);
 rows.generateMipmaps=false;rows.minFilter=rows.magFilter=d.surface.some(rice)?THREE.LinearFilter:THREE.NearestFilter;
 const mat=groundMesh.material,compile=mat.onBeforeCompile,key=mat.customProgramCacheKey();
 mat.customProgramCacheKey=()=>key+'-fieldRows';
 mat.onBeforeCompile=shader=>{
  compile(shader);
  shader.uniforms.fieldRows={value:rows};
  shader.uniforms.fieldSize={value:new THREE.Vector2(W,H)};
  const decl='varying vec3 fieldView;\n';
  shader.vertexShader=decl+shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>\nfieldView=vec3(position.xz,-mvPosition.z/${GROUND_SCALE.toFixed(1)});`);
  shader.fragmentShader=decl+'uniform sampler2D fieldRows; uniform vec2 fieldSize;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   vec2 fieldUV=fieldView.xy/fieldSize;
   vec4 plot=texture2D(fieldRows,vec2(.5)+fieldUV*vec2(1.,-1.));
   if(fieldView.z<12. && plot.a>.01 && max(abs(fieldUV.x),abs(fieldUV.y))<.5){
    vec2 axis=(plot.rg*255.-128.)/127.;
    float across=dot(fieldView.xy,axis);
    // 細い列から先に消し、遠景のモアレを抑える。水際では地表色に合わせて弱める。
    float crop=smoothstep(.015,.12,diffuseColor.g-diffuseColor.b);
    float fine=(1.-smoothstep(2.,6.5,fieldView.z))*.081*sin(across*490.);
    float broad=(1.-smoothstep(3.,12.,fieldView.z))*.045*sin(across*131.);
    if(plot.b<.5){
     float glint=pow(1.-clamp(cameraPosition.y/(fieldView.z*${GROUND_SCALE.toFixed(1)}),0.,1.),3.);
     // 山間の細長い田。列ごとに端をずらし、畦の内側だけに空を映す。
     vec2 along=vec2(-axis.y,axis.x);
     // 区画群の中心を原点にして、マスクの補間で遠い畦が曲がるのを防ぐ。
     vec2 local=mod(fieldView.xy+fieldSize*.5,${FIELD_PLOT_BLOCK_KM.toFixed(1)})-${(FIELD_PLOT_BLOCK_KM*.5).toFixed(1)};
     vec2 parcel=vec2(dot(local,axis),dot(local,along))/vec2(.24,.48);
     parcel.x+=fract(floor(parcel.y)*.38197);
     vec2 edge=abs(fract(parcel)-.5)*vec2(.24,.48);
     float bank=1.-smoothstep(.002,.009,min(.12-edge.x,.24-edge.y));
     float planting=fract(dot(floor(parcel),vec2(.373,.619)));
     float sheen=.024+.095*planting+.20*glint;
     float coverage=smoothstep(.65,.99,plot.a)*(1.-smoothstep(6.,12.,fieldView.z));
     vec3 rice=diffuseColor.rgb*(1.+(.25+.45*planting)*(fine+broad));
     rice=mix(rice,vec3(.65,.78,.81),sheen);
     diffuseColor.rgb=mix(diffuseColor.rgb,mix(rice,vec3(.51,.49,.30),bank*.65),coverage);
    }else diffuseColor.rgb*=1.+crop*plot.a*plot.b*(fine+broad);
   }`);
 };
}

// 近景の砂粒と色むら。地面と道路で同じ座標・同じ小タイルを使い、遠景はミップマップで平均化。
const grain=!light?groundGrain():null;
function groundGrain(){
 const tile=document.createElement('canvas');tile.width=tile.height=256;
 const c=tile.getContext('2d'),next=townRng(d.meta.seed||1);
 for(const size of [16,64,256]){
  const layer=document.createElement('canvas');layer.width=layer.height=size;
  const g=layer.getContext('2d'),pixels=g.createImageData(size,size);
  for(let i=0;i<pixels.data.length;i+=4){
   pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=next()*255;pixels.data[i+3]=255;
  }
  g.putImageData(pixels,0,0);
  c.globalAlpha=size===16?1:.55;c.drawImage(layer,0,0,256,256);
 }
 // 道路にも使う R はそのまま。GB に継ぎ目のない粗密2段の乱数を詰める。
 const pixels=c.getImageData(0,0,256,256);
 for(const [channel,n] of [[1,16],[2,64]]){
  const values=Float32Array.from({length:n*n},()=>next()*255);
  for(let y=0;y<256;y++)for(let x=0;x<256;x++){
   const u=x*n/256,v=y*n/256,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j;
   const l=j*n,h=((j+1)%n)*n,r=(i+1)%n;
   pixels.data[(y*256+x)*4+channel]=(values[l+i]*(1-a)+values[l+r]*a)*(1-b)+(values[h+i]*(1-a)+values[h+r]*a)*b;
  }
 }
 c.putImageData(pixels,0,0);
 const map=new THREE.CanvasTexture(tile);
 map.wrapS=map.wrapT=THREE.RepeatWrapping;
 return map;
}
function applyGrain(material){
 const compile=material.onBeforeCompile,key=material.customProgramCacheKey();
 material.customProgramCacheKey=()=>key+'-grain';
 material.onBeforeCompile=shader=>{
  compile(shader);
  shader.uniforms.groundGrain={value:grain};
  const uv='varying vec2 grainUV;\n';
  shader.vertexShader=uv+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ngrainUV=position.xz*1.5;');
  shader.fragmentShader=uv+'uniform sampler2D groundGrain;\n'+shader.fragmentShader.replace('#include <color_fragment>',
   '#include <color_fragment>\ndiffuseColor.rgb*=0.84+0.32*texture2D(groundGrain,grainUV).r;');
 };
}
// 地面だけに混合率を適用。位置・法線は拡大前の km 座標、道路用の粒は共通。
function applySoil(mesh){
 const maps=mesh.userData.soilMaps=soilCells.map(soilMap);
 const mat=mesh.material,compile=mat.onBeforeCompile,key=mat.customProgramCacheKey();
 mat.customProgramCacheKey=()=>key+'-soil';
 mat.onBeforeCompile=shader=>{
  compile(shader);
  shader.uniforms.soilDry={value:maps[0]};
  shader.uniforms.soilGreen={value:maps[1]};
  shader.uniforms.soilSize={value:new THREE.Vector2(W,H)};
  const decl='varying vec3 soilPos,soilNormal;varying float soilDepth;\n';
  shader.vertexShader=decl+shader.vertexShader.replace('#include <begin_vertex>',
   '#include <begin_vertex>\nsoilPos=position;soilNormal=normal;')
   .replace('#include <project_vertex>',`#include <project_vertex>\nsoilDepth=-mvPosition.z/${GROUND_SCALE.toFixed(1)};`);
  shader.fragmentShader=decl+'uniform sampler2D soilDry,soilGreen; uniform vec2 soilSize;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   vec2 p=soilPos.xz;
   vec2 st=p/soilSize;
   vec2 uvSoil=.5+st*vec2(1.,-1.);
   vec3 dry=texture2D(soilDry,uvSoil).rgb;
   vec3 green=texture2D(soilGreen,uvSoil).rgb;
   // 回転・縮尺の異なる層でタイルの反復を崩す。細粒は mip で先に消える。
   vec3 broad=texture2D(groundGrain,mat2(.157,.106,-.106,.157)*p).rgb-.5;
   vec2 q=p+vec2(broad.g,broad.b)*.052;
   vec3 grit=texture2D(groundGrain,q*.89).rgb-.5;
   vec3 chip=texture2D(groundGrain,mat2(2.7,-1.4,1.4,2.7)*q).rgb-.5;
   float patchiness=broad.g*.54+broad.b*.39+grit.g*.33+grit.b*.19;
   float slope=length(normalize(soilNormal).xz);
   float high=smoothstep(.12,.85,soilPos.y);
   float steep=smoothstep(.08,.46,slope+patchiness*.27+high*.065);
   float stone=smoothstep(.36,.97,dry.b+steep*.52+patchiness*.38);
   float land=clamp(dot(dry+green,vec3(1.))*2.,0.,1.)*(1.-smoothstep(.49,.5,max(abs(st.x),abs(st.y))));
   land*=smoothstep(-.015,.065,max(diffuseColor.r,diffuseColor.g)-diffuseColor.b);
   // 岩の縦の割れと、標高に沿って蛇行する層。赤土の色味は元の地表から残す。
   vec2 cliff=texture2D(groundGrain,vec2(q.x+q.y*.47+grit.g*.034+soilPos.y*.27,soilPos.y*.38+q.y*.24)*1.73).gb-.5;
   float crack=abs(cliff.g+chip.b*.36+grit.b*.52);
   float beds=texture2D(groundGrain,vec2(q.x-q.y*.45,soilPos.y*2.8+patchiness*.095+q.y*.13)).g-.5;
   float ledge=smoothstep(.0,.14,crack)*.18-.14;
   float rock=stone*(ledge+cliff.r*.22+beds*.39+chip.b*.31+grit.r*.32);
   float soil=green.g*steep*smoothstep(-.22,.25,patchiness+grit.b*.35);
   vec3 tint=soil*vec3(.37,.085,.21)+green.g*patchiness*vec3(.21,.055,-.09);
   // 風紋と塩の析出。距離が離れると細い周期模様を消す。
   float nearSoil=1.-smoothstep(4.,13.,soilDepth);
   float ripple=sin(dot(q,vec2(57.,184.))+grit.g*2.6+broad.b*4.)*(.053+.068*broad.g);
   float saltLine=1.-smoothstep(.012,.085,abs(broad.g+.49*broad.b+.17*grit.g+.08*grit.b));
   float damp=smoothstep(-.29,.24,patchiness+grit.b*.21);
   // 林床の陰と丸い樹冠の明暗。既存の粒子テクスチャを異なる縮尺で重ねる。
   float crown=smoothstep(-.22,.26,grit.g+chip.g*.48+grit.b*.25);
   float canopy=green.b*(.37*crown-.26+.23*chip.b+.15*grit.b);
   float detail=rock+patchiness*(.21+.17*dry.b+.16*green.g)+grit.b*.085+chip.r*(.08+.43*dry.b);
   detail+=dry.r*nearSoil*ripple+dry.g*(saltLine*.19+.075*grit.g);
   detail+=green.r*(.036-.24*damp)+canopy;
   diffuseColor.rgb*=1.+land*(tint+detail);
  `);
 };
}
if(grain){
 groundMesh.userData.grain=grain;
 applyGrain(groundMesh.material);
 applySoil(groundMesh);
}

// Animated water ripples & soft specular sheen across sea, rivers, ponds, and canals.
const waterMask=document.createElement('canvas'),waterMaskScale=light?scale*.5:scale;waterMask.width=light?Math.ceil(canvas.width/2):canvas.width;waterMask.height=light?Math.ceil(canvas.height/2):canvas.height;const wm=waterMask.getContext('2d');
seaPath(wm,renderSea,waterMaskScale);wm.fillStyle='#ff0000';wm.fill('evenodd');
wm.fillStyle='#00ff00';
for(const pond of d.water.ponds){polyPath(wm,pond,waterMaskScale);wm.fill();}
for(const s of d.surface){if(s.type==='canal'||s.type==='stream'){polyPath(wm,s.polygon,waterMaskScale);wm.fill();}}
for(const river of d.water.rivers){const path=new THREE.CatmullRomCurve3(river.points.map(p=>new THREE.Vector3(p[0],p[1],0)),false,'centripetal'),points=path.getPoints((river.points.length-1)*6);for(let i=0;i<points.length-1;i++){let t=i/(points.length-1)*(river.widths.length-1),k=Math.floor(t),width=river.widths[k]*(1-(t-k))+river.widths[Math.min(k+1,river.widths.length-1)]*(t-k);drawLine(wm,[[points[i].x,points[i].y],[points[i+1].x,points[i+1].y]],width*.92,'#00ff00',waterMaskScale);}}
if(!scenery){wm.globalCompositeOperation='destination-in';polyPath(wm,boardOutline,waterMaskScale);wm.fill();}
const waterMaskTexture=new THREE.CanvasTexture(waterMask);if(light){waterMaskTexture.generateMipmaps=false;waterMaskTexture.minFilter=THREE.LinearFilter;}
const waterMaterial=groundWaterMaterial=new THREE.ShaderMaterial({uniforms:{mask:{value:waterMaskTexture},grain:{value:grain||waterMaskTexture},useGrain:{value:grain?1:0},time:{value:0},haze:{value:scenery?.00145:0},natural:{value:scenery?.harbor?1:0}},vertexShader:'varying vec2 vUv; varying vec2 vWorld; varying float depth; void main(){vUv=uv;vWorld=position.xz;vec4 p=modelViewMatrix*vec4(position+vec3(0.0,0.008,0.0),1.0);depth=-p.z;gl_Position=projectionMatrix*p;}',fragmentShader:'uniform sampler2D mask; uniform sampler2D grain; uniform float useGrain; uniform float time; uniform float haze; uniform float natural; varying vec2 vUv; varying vec2 vWorld; varying float depth; void main(){vec4 m=texture2D(mask,vUv);if(m.a<0.02)discard; float nearW=1.0-smoothstep(14.0,140.0,depth); float ripple=0.5,glint=0.0; if(useGrain>0.5){vec2 p1=vWorld*1.35+vec2(time*.018,-time*.011); vec2 p2=mat2(.798,-.602,.602,.798)*vWorld*2.45+vec2(-time*.014,time*.021); float n1=texture2D(grain,p1).r; float n2=texture2D(grain,p2).g; float n3=texture2D(grain,p2*2.1+vec2(n1*.25)).b; ripple=clamp((n1*.45+n2*.35+n3*.20),0.0,1.0); glint=smoothstep(.64,.92,n1*n2*1.45+n3*.28);} float inland=m.g; float sea=m.r; vec3 col=mix(vec3(.62,.80,.82),vec3(.48,.70,.74),inland); float alpha=m.a*(sea*(glint*.16+(ripple-.42)*.09*nearW)+inland*(glint*.14+(ripple-.42)*.12*nearW))*exp(-haze*haze*depth*depth); if(alpha<0.004)discard; gl_FragColor=vec4(col,clamp(alpha,0.0,.28));}',transparent:true,depthWrite:false});const waterGeometry=light?(()=>{const g=new THREE.PlaneBufferGeometry(renderW,renderH,1,1);g.rotateX(-Math.PI/2);const u=g.attributes.uv,ux=renderW*scale/canvas.width,vy=renderH*scale/canvas.height;u.setXY(0,0,1);u.setXY(1,ux,1);u.setXY(2,0,1-vy);u.setXY(3,ux,1-vy);return g;})():geometry;const waterLayer=new THREE.Mesh(waterGeometry,waterMaterial);waterLayer.renderOrder=-2;waterLayer.visible=seaMode==='real';world.add(waterLayer);

// 景観だけの集落。建物とヤシを各1描画にまとめ、索敵・遮蔽に登録しない。
if(scenery?.settlements?.length){
 const sites=scenery.settlements,houseCount=32,palmCount=18;
 const houses=new THREE.InstancedMesh(groundUnitGeo('obHouseFlat'),new THREE.MeshLambertMaterial({color:0xd9c5a5,vertexColors:true}),sites.length*houseCount);
 const palms=new THREE.InstancedMesh(groundShapeGeo('detailPalm'),new THREE.MeshLambertMaterial({color:0x60815b,vertexColors:true}),sites.length*palmCount);
 const dummy=new THREE.Object3D();
 let houseIndex=0,palmIndex=0;
 for(const site of sites){
  const random=townRng(site.seed),cos=Math.cos(site.angle),sin=Math.sin(site.angle);
  for(let i=0;i<houseCount+palmCount;i++){
   const house=i<houseCount,u=(random()-.5)*1.8,v=(random()-.5)*1.4;
   const x=site.x+cos*u-sin*v,y=site.y+sin*u+cos*v;
   if(renderWet(x,y))continue;
   const height=.035+random()*.04;
   const rot=house?-site.angle:random()*Math.PI;
   const sx=house?.07+random()*.11:.07+random()*.03,sz=house?.07+random()*.11:sx;
   if(light&&i%2)continue;
   dummy.position.set(toX(x),renderElevation(x,y),toZ(y));
   dummy.rotation.y=rot;
   if(house)dummy.scale.set(sx,height,sz);
   else dummy.scale.setScalar(sx*.44);
   dummy.updateMatrix();
   if(house)houses.setMatrixAt(houseIndex++,dummy.matrix);
   else palms.setMatrixAt(palmIndex++,dummy.matrix);
  }
 }
 houses.count=houseIndex;palms.count=palmIndex;
 houses.userData.groundObject='sceneryHouses';palms.userData.groundObject='sceneryPalms';
 world.add(houses,palms);
}

function rng(seed){return function(){seed=seed*16807%2147483647;return (seed-1)/2147483646}}
// 描画している地面メッシュ（groundMesh。川の水面もこの網の上）の戦闘範囲タイル（先頭 (coreX+1)*(coreZ+1) 頂点）を直接 O(1) で三角形補間する（勢力圏の膜に当てず、レイキャストの開始遅延も防ぐ）
const gPos=groundMesh.geometry.attributes.position,gStride=coreX+1;
const surfY=(x,y)=>{
 if(x<0||x>W||y<0||y>H){
  const falloff=scenery&&!inFarLand(x,y)?1-THREE.MathUtils.smoothstep(Math.max(-x,x-W,-y,y-H),0,18):1;
  return renderElevation(x,y)*falloff;
 }
 const fx=Math.max(0,Math.min(coreX-1e-6,x/W*coreX)),fz=Math.max(0,Math.min(coreZ-1e-6,(H-y)/H*coreZ));
 const c=Math.floor(fx),r=Math.floor(fz),u=fx-c,v=fz-r,i=r*gStride+c;
 const y00=gPos.getY(i),y10=gPos.getY(i+1),y01=gPos.getY(i+gStride),y11=gPos.getY(i+gStride+1);
 return u+v<=1?y00+u*(y10-y00)+v*(y01-y00):y11+(1-u)*(y01-y11)+(1-v)*(y10-y11);
};
// Reeds are a surface detail and appear only on wet cells.
function populateReeds(){
 const spec=d.objects.reeds,random=rng(spec.seed),spread=rng(spec.seed+317);
 const polys=d.surface.filter(s=>spec.coverIds.includes(s.id)).map(s=>s.polygon);
 // 仮: 元の抽選点を残し、各点の周囲に3株を足す。子株も1株ずつ水際・道路を確認。
 const target=spec.count*4,dummy=new THREE.Object3D();
 const mesh=new THREE.InstancedMesh(groundShapeGeo('detailReeds'),new THREE.MeshLambertMaterial({vertexColors:true}),light?Math.ceil(target/2):target);
 let count=0,kept=0,centers=0;
 function wet(x,y){
  if(x<0||x>=W||y<0||y>=H||d.terrain.cells[Math.floor(y/cell)*d.terrain.cols+Math.floor(x/cell)]!=='沼地')return false;
  if(!polys.some(p=>inside(x,y,p))||inside(x,y,d.water.sea)||!inside(x,y,d.display.board))return false;
  if(!spec.roadClearanceKm)return true;
  const road=nearestRoadPoint(x,y);
  return Math.hypot(x-road.x,y-road.y)>=spec.roadClearanceKm;
 }
 function plant(x,y,rand){
  const size=.65+rand()*.5,rot=rand()*Math.PI;
  count++;if(light&&count%2===0)return;
  dummy.position.set(toX(x),surfY(x,y),toZ(y));dummy.scale.setScalar(size);
  dummy.rotation.y=rot;dummy.updateMatrix();mesh.setMatrixAt(kept++,dummy.matrix);
 }
 for(let i=0;i<spec.count*120&&centers<spec.count;i++){
  const x=random()*W,y=random()*H;
  if(!wet(x,y))continue;
  plant(x,y,random);centers++;
  const angle=spread()*Math.PI*2;
  for(let j=0,n=0;j<9&&n<3;j++){
   const a=angle+j*2.4+spread()*.6,r=.076+spread()*.105;
   const tx=x+r*Math.cos(a),ty=y+r*Math.sin(a);
   if(wet(tx,ty)){plant(tx,ty,spread);n++;}
  }
 }
 mesh.count=kept;mesh.userData.groundObject='reeds';mesh.castShadow=true;world.add(mesh);
}
// Place trees from each actual channel outwards, in reproducible interrupted banks.
function populateForest(){
 const spec=d.objects.forest,random=rng(spec.seed),treeCount=Math.round(spec.count*(spec.renderFactor??.55)),key=spec.kind==='palm'?'detailPalm':spec.kind==='conifer'?'forestConifer':'forestBroad';
 const mesh=new THREE.InstancedMesh(groundShapeGeo(key),new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true}),light?Math.ceil(treeCount/2):treeCount),dummy=new THREE.Object3D();
 // 遮蔽の配置抽選は従来の樹冠外接半径（旧模型の XZ 境界）に固定する。
 const forestCanopyRadius=spec.kind==='palm'?Math.hypot(.7180219292640686,.5313438177108765):Math.hypot(.49220824241638184,.4253253936767578);
 const candidate=groundForestSampler(d,random),planted=[];
 const slideRuins=(d.objects.ruins||[]).filter(r=>r.kind==='landslide');
 const inSlideRuin=(x,y)=>slideRuins.some(r=>{const a=(x-r.top[0])*r.dir[0]+(y-r.top[1])*r.dir[1],c=-(x-r.top[0])*r.dir[1]+(y-r.top[1])*r.dir[0];return a>-.06&&a<r.lengthKm+.06&&Math.abs(c)<(r.widthKm||.5)*.5+.06;});
 let count=0,kept=0;
 for(let attempt=0;attempt<treeCount*80&&count<treeCount;attempt++){
  const p=candidate(count,treeCount);if(!p)continue;const {x,y,zone}=p;
  if(!inside(x,y,d.display.board)||inside(x,y,d.water.sea)||(spec.avoidWater&&y>spec.terraceMaxYKm))continue;
  if(spec.avoidWater&&(!groundPass(x,y,'vehicle')||groundNearbyRivers(x,y,d.water.rivers).some(group=>{const at=groundNearestRiverSegment(x,y,group);return at.dist<at.width/2;})))continue;
  if(slideRuins.length&&inSlideRuin(x,y))continue;
  const road=nearestRoadPoint(x,y);if(Math.hypot(x-road.x,y-road.y)<spec.roadClearanceKm)continue;
  const height=.38+random()*.3;
  if(townList.some(t=>Math.hypot(x-t.c[0],y-t.c[1])<t.R)){random();random();random();random();continue;} // 町の円では必ず4回引いて飛ばす。
  const sx=.85+random()*.5,sz=.85+random()*.5,angle=random()*Math.PI,shade=random()<.5?1:.86;
  if(nearTownBuilding(x,y,forestCanopyRadius*.308/.9*Math.max(sx,sz)))continue;
  if(spec.minSpacingKm){
   if(planted.some(([a,b])=>Math.hypot(x-a,y-b)<spec.minSpacingKm))continue;
   planted.push([x,y]);
  }
  groundForests.push({x:toX(x)*GROUND_SCALE,z:toZ(y)*GROUND_SCALE,r:.154*Math.max(sx,sz)*GROUND_SCALE,...(spec.windbreaks||spec.islands?{zone}:{})});
  if(!light||count%2===0){
   const width=key==='detailPalm'?.14:.308/.9;
   // 遮蔽位置は固定。道路に重なる木立だけ、描画中心を路肩の外へ寄せる。
   const dx=x-road.x,dy=y-road.y,dist=Math.hypot(dx,dy);
   const move=dist>0?Math.max(0,.09+width*.52*Math.max(sx,sz)-dist)/dist:0;
   let tx=x+move*dx,ty=y+move*dy;
   if(move&&(!inside(tx,ty,d.display.board)||renderWet(tx,ty)||nearTownBuilding(tx,ty,.2)||!groundPass(tx,ty,'vehicle'))){
    tx=x;ty=y;
   }
   dummy.position.set(toX(tx),surfY(tx,ty),toZ(ty));
   dummy.scale.set(width*sx,height*(key==='detailPalm'?.27:.66),width*sz);
   dummy.rotation.y=angle;dummy.updateMatrix();mesh.setMatrixAt(kept,dummy.matrix);
   mesh.setColorAt(kept,new THREE.Color().setRGB(shade,shade,shade));kept++;
  }
  count++;
 }
 mesh.count=kept;mesh.userData.groundObject='forest';if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;mesh.castShadow=true;mesh.receiveShadow=true;world.add(mesh);
}
// Bushes form little clusters on steppe, river margins, and salt margins only.
function populateShrubs(){
 const spec={...d.objects.shrubs,count:d.objects.shrubs.renderCount??(d.meta.id==='exercise2'?650:d.objects.shrubs.count)},random=rng(spec.seed),geo=new THREE.IcosahedronBufferGeometry(1,spec.geometryDetail??1),positions=geo.attributes.position;
 // One fixed irregular low-poly shape is varied in scale, rotation and colour per lobe.
 const jitter=rng(spec.seed+313);for(let i=0;i<positions.count;i++){
  const x=positions.getX(i),y=positions.getY(i),z=positions.getZ(i);
  // 同じ位置の頂点には同じ変形を与え、稜線で面が離れないようにする。
  const f=spec.varied?1+.2*Math.sin(x*8+y*5+z*9+spec.seed):.78+jitter()*.44;
  positions.setXYZ(i,x*f,y*f,z*f);
 }geo.computeVertexNormals();
 geo.computeBoundingBox();const shrubBox=geo.boundingBox,shrubRadius=.12+Math.hypot(.16*Math.max(Math.abs(shrubBox.min.x),Math.abs(shrubBox.max.x)),.08*Math.max(Math.abs(shrubBox.min.y),Math.abs(shrubBox.max.y)),.2*Math.max(Math.abs(shrubBox.min.z),Math.abs(shrubBox.max.z)));
 const plantCap=light?Math.ceil(spec.count/2):spec.count;
 const mesh=new THREE.InstancedMesh(geo,new THREE.MeshLambertMaterial({color:0xffffff}),plantCap*7),shadow=new THREE.InstancedMesh(new THREE.CircleBufferGeometry(.17,8),new THREE.MeshBasicMaterial({color:0x122017,transparent:true,opacity:.22,depthWrite:false,side:THREE.DoubleSide}),plantCap),dummy=new THREE.Object3D();let plants=0,keptPlants=0,keptLobes=0;
 function cluster(x,y){let gx=Math.floor(x/spec.clusterKm),gy=Math.floor(y/spec.clusterKm),n=Math.sin(gx*127.1+gy*311.7+spec.seed)*43758.5453;return n-Math.floor(n)}
 function eligible(x,y){if(nearTownBuilding(x,y,shrubRadius))return false;if(y>spec.terraceMaxYKm||!inside(x,y,d.display.board)||inside(x,y,d.water.sea))return false;let valid=false;for(const zone of spec.zones){if(zone.kind==='bank'){const dist=Math.min(...zone.riverIds.map(id=>segmentDistance(x,y,d.water.rivers.find(r=>r.id===id).points)));if(dist>=zone.minKm&&dist<=zone.maxKm&&random()<zone.density)valid=true}else if(inside(x,y,zone.polygon)&&cluster(x,y)>.58&&random()<zone.density)valid=true}if(!valid)return false;const road=nearestRoadPoint(x,y);return Math.hypot(x-road.x,y-road.y)>=spec.roadClearanceKm}
 const colors=spec.varied?[0x737e58,0x9da26f,0xaea581,0x8e805f,0x778c78]:[0x8b9a7a,0x929a67,0xaca378,0x8d7e67,0x78947c];
 const forms=[[1.10,.65,1],[.71,1.55,.52],[.91,.62,1.12],[.76,1.18,.62],[.78,1.42,.68]];
 for(let attempt=0;attempt<spec.count*100&&plants<spec.count;attempt++){
  const cx=random()*W,cy=random()*H;if(!eligible(cx,cy))continue;
  const groupSize=2+Math.floor(random()*4);
  for(let n=0;n<groupSize&&plants<spec.count;n++){
   const angle=random()*Math.PI*2,r=n?(.12+random()*.38):0,x=cx+Math.cos(angle)*r,y=cy+Math.sin(angle)*r;
   if(n&&!eligible(x,y))continue;
   const keep=!light||plants%2===0;
   const base=elevation(x,y),variant=Math.floor(random()*colors.length),color=new THREE.Color(colors[variant]);
   const [spread,vertical,splay]=spec.varied?forms[variant]:[1,1,1];
   const lobeCount=(spec.lobeMin??3)+Math.floor(random()*((spec.lobeMax??7)-(spec.lobeMin??3)+1));
   const sRot=random()*Math.PI;
   if(keep){dummy.position.set(toX(x),base+.012,toZ(y));dummy.rotation.set(-Math.PI/2,0,sRot);dummy.scale.set(1.05*spread,.75*spread,1);dummy.updateMatrix();shadow.setMatrixAt(keptPlants++,dummy.matrix);}
   for(let j=0;j<lobeCount;j++){
    const a=random()*Math.PI*2,dist=j===0?0:random()*.12*splay;
    const wide=(.07+random()*.09)*spread,high=(.035+random()*.045)*vertical*(spec.varied&&j>0?.75:1);
    const rx=random()*.25,ry=random()*Math.PI,rz=random()*.25,zs=.75+random()*.5,cs=.88+random()*.24;
    if(keep){dummy.position.set(toX(x)+Math.cos(a)*dist,base+high*.75,toZ(y)+Math.sin(a)*dist);dummy.rotation.set(rx,ry,rz);dummy.scale.set(wide,high,wide*zs*Math.min(1,splay));dummy.updateMatrix();mesh.setMatrixAt(keptLobes,dummy.matrix);mesh.setColorAt(keptLobes,color.clone().multiplyScalar(cs));keptLobes++;}
   }
   plants++;
  }
 }
 mesh.count=keptLobes;shadow.count=keptPlants;mesh.userData.groundObject='shrubLobes';shadow.userData.groundObject='shrubs';if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;mesh.castShadow=true;mesh.receiveShadow=true;world.add(shadow);world.add(mesh)
}

if(scenery?.vegetation){
 populateForest();
 groundDetailVegetation(scenery.vegetation,world,surfY,toX,toZ);
}else{
 populateReeds();populateForest();populateShrubs();
}
// 町ごとに路面1枚・ふち1枚。幹線の腕も重ね、路面を全てのふちより上へ置く。
// 帯は奥行きを書かない（ユーザー 2026-11-16「傾けると幹線道路の陣営の色が消える」: 帯の奥行きが、上に重ねる陣営の色と視界の霧を隠していた）。
// 半透明の組で、地面（renderOrder -3）のすぐあと、ほかの全て（攻撃の円など 0、霧 3、陣営の色 4）の前に描く。
// 重なりは描く順で決める: ふち（-2）→ 路面（-1）、同じ層では生活道路 → 集散路 → 幹線（前の高さの順と同じ）。
// 幹線の腕（町の外れ + 1.2 km まで伸びる）の外の端は、最後の 0.8 km で透けていき、地面の絵の同じ幹線へつながる
// （ユーザー 2026-11-16「ここのようなつなぎ目はなくして」）。透ける所でふちと路面が重なると色が濁るので、
// 幹線のふちは路面の両わきの2本の帯にする（重ならなければ、同じ色の絵の上で透けても色は変わらない）。
const ART_FADE=.8;
const markedRoads=d.objects.roads.filter(r=>r.detail),continuations=new Set(markedRoads.map(r=>r.detailContinuation));
const detailRoads=markedRoads.filter(r=>!continuations.has(r.id)).map(r=>{
 const continuation=markedRoads.find(other=>other.id===r.detailContinuation);
 const pts=continuation?[...r.points,...continuation.points.slice(1)]:r.detailPoints??r.points;
 const marked=continuation??r;
 const loop=continuation&&{start:townLen(r.points),width:continuation.widthKm};
 return {...r,cls:'art',pts,map:true,loop,markingPoints:marked.oneway?marked.points:[]};
});
detailRoads.push(...(scenery?.detailRoads??[]).map(pts=>({cls:'art',pts,map:true})));
const streetLayouts=[...townLayouts];
if(detailRoads.length)streetLayouts.push([{id:'mapRoads'},{roads:detailRoads,blocks:[],Redge:Infinity}]);
// 敷地の四辺だけを地面に溶かす。回転した区画も同じマスクを共有する。
let blockMap;
function blockMask(){
 if(blockMap)return blockMap;
 const tile=document.createElement('canvas');tile.width=tile.height=64;
 const c=tile.getContext('2d');
 c.fillStyle='white';c.filter='blur(3px)';c.fillRect(3,3,58,58);
 return blockMap=new THREE.CanvasTexture(tile);
}
for(const [spec,t] of streetLayouts){
 const sampled=t.roads.map(r=>{
  const pts=r.drawPoints??r.pts,d=denseRoad(pts);
  for(const p of d.points)p.h=elevation(...p.p);
  const join=r.detailJoin&&d.points.find(p=>Math.hypot(p.p[0]-r.detailJoin[0],p.p[1]-r.detailJoin[1])<1e-7);
  let offsets,approachEnd;
  if(r.loop){
   const points=d.points,last=points.length-1;
   const start=points.findIndex(p=>Math.abs(p.s-r.loop.start)<1e-7);
   const normals=points.slice(1).map(({p:[x,y]},i)=>{
    const [a,b]=points[i].p,dx=x-a,dy=y-b,length=Math.hypot(dx,dy);
    return [-dy/length,dx/length];
   });
   // 進入路はループを横切る向きで合流するため、最後の断面は進入路の向きで切る。
   approachEnd={index:start,normal:normals[start-1]};
   // 空港道路の折れ目は隣の帯と同じ断面を共有する。ループの終点も始点の断面にそろえる。
   offsets=points.map((_,i)=>{
    const seam=i===start||i===last;
    const [ax,ay]=normals[seam?last-1:Math.max(0,i-1)];
    const [bx,by]=normals[seam?start:i];
    const scale=1/(1+ax*bx+ay*by);
    return [(ax+bx)*scale,(ay+by)*scale];
   });
  }
  return {r,pts,...d,join,offsets,approachEnd,corners:pts.map(p=>elevation(...p))};
 }).sort((a,b)=>RANK[a.r.cls]-RANK[b.r.cls]);
 const paved=spec.id!=='mapRoads'&&isPavedTown(spec,t);
 const reach=t.Redge+1.2,verts=sampled.reduce((n,d)=>n+(d.points.length-1)*18+d.pts.length*24+(d.r.markingPoints?.length??0)*9,0);
 for(const layer of ['edge','surf']){const P=new Float32Array(verts*3),C=new Float32Array(verts*4),surface=layer==='surf';let pi=0,ci=0;
  for(const {r,pts,points,L,join,offsets,approachEnd,corners} of sampled){const usePaved=paved&&!r.map,w=roadWidth(t,r,surface),inner=r.map&&!surface?roadWidth(t,r,true):0,height=(surface?.009:.004)+RANK[r.cls]*.0012,edgeColor=new THREE.Color((usePaved?PAVED_EDGE:EDGE)[r.cls]),colorAt=surface?pavedRoadColors(t,r,usePaved):()=>edgeColor,ca=new THREE.Color(),cb=new THREE.Color();
   const fade=r.map&&L>=reach-1e-3?ART_FADE:0,alpha=s=>fade?Math.max(0,Math.min(1,(L-s)/fade)):1;
   const joinWeight=s=>join?1-THREE.MathUtils.smoothstep(Math.abs(s-join.s),0,.25):0;
   const halfWidth=(width,s,shoulder)=>{
    if(r.loop)return (width+(r.loop.width-r.widthKm)*THREE.MathUtils.smoothstep(s,r.loop.start-r.taperKm,r.loop.start))/2;
    return width/2+(join?(r.joinWidthKm+shoulder-width)*joinWeight(s)/2:0);
   };
   const out=s=>halfWidth(w,s,surface?0:r.joinEdgeKm),ins=s=>halfWidth(inner,s,0);
   const put=(x,y,h,c,a)=>{P[pi++]=toX(x);P[pi++]=h+height;P[pi++]=toZ(y);C[ci++]=c.r;C[ci++]=c.g;C[ci++]=c.b;C[ci++]=a;};
   // 道の中心から横へ o0〜o1 の帯（前と同じ巻き方）。
   const strip=(o0,o1)=>{for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],[ax,ay]=a.p,[bx,by]=b.p,len=Math.hypot(bx-ax,by-ay)||1,ux=-(by-ay)/len,uy=(bx-ax)/len,aa=alpha(a.s),ba=alpha(b.s);if(!aa&&!ba)continue;const ac=colorAt(a.s,L,ca),bc=colorAt(b.s,L,cb);
    const an=offsets?.[i-1],bn=i===approachEnd?.index?approachEnd.normal:offsets?.[i];
    const anx=an?.[0]??ux,any=an?.[1]??uy,bnx=bn?.[0]??ux,bny=bn?.[1]??uy;
    const a0=o0(a.s),a1=o1(a.s),b0=o0(b.s),b1=o1(b.s);
    put(ax+anx*a1,ay+any*a1,a.h,ac,aa);put(bx+bnx*b0,by+bny*b0,b.h,bc,ba);put(ax+anx*a0,ay+any*a0,a.h,ac,aa);put(ax+anx*a1,ay+any*a1,a.h,ac,aa);put(bx+bnx*b1,by+bny*b1,b.h,bc,ba);put(bx+bnx*b0,by+bny*b0,b.h,bc,ba);}};
   if(inner){strip(ins,out);strip(s=>-out(s),s=>-ins(s));}else strip(s=>-out(s),out);
   // 折れ目の丸。幹線のふちは透けない所だけ（透ける所では路面に重なって濁る）。
   let s=0;pts.forEach((p,i)=>{if(offsets&&i>0)return;if(i)s+=Math.hypot(p[0]-pts[i-1][0],p[1]-pts[i-1][1]);const a0=alpha(s);if(a0<=0||(inner&&a0<1)||i===0&&r.arterialEnds?.[0]||i===pts.length-1&&r.arterialEnds?.[1])return;const c=colorAt(s,L,ca),h=corners[i],radius=out(s);for(let k=0;k<8;k++){const a=k/8*Math.PI*2,b=(k+1)/8*Math.PI*2;put(...p,h,c,a0);put(p[0]+Math.cos(b)*radius,p[1]+Math.sin(b)*radius,h,c,a0);put(p[0]+Math.cos(a)*radius,p[1]+Math.sin(a)*radius,h,c,a0);}});
   // 発展市街の大通り・集散路にバッチ1共通の控えめな中央破線（交差点・端は空ける）。
   if(surface&&usePaved&&r.cls!=='loc'&&L>.24){
    const dash=new THREE.Color('#e2ded2'),dw=.0028;
    for(let i=1;i<points.length;i++){
     const a=points[i-1],b=points[i],mid=(a.s+b.s)/2;
     if(mid<.09||L-mid<.09||mid%.15>.065)continue;
     const [ax,ay]=a.p,[bx,by]=b.p,len=Math.hypot(bx-ax,by-ay)||1,ux=-(by-ay)/len,uy=(bx-ax)/len,ah=a.h+.0008,bh=b.h+.0008;
     put(ax+ux*dw,ay+uy*dw,ah,dash,.78);put(bx-ux*dw,by-uy*dw,bh,dash,.78);put(ax-ux*dw,ay-uy*dw,ah,dash,.78);
     put(ax+ux*dw,ay+uy*dw,ah,dash,.78);put(bx+ux*dw,by+uy*dw,bh,dash,.78);put(bx-ux*dw,by-uy*dw,bh,dash,.78);
    }
   }
   if(surface&&r.markingPoints?.length){
    const white=new THREE.Color('#e6e2d6'),pts=r.markingPoints;
    for(let i=1;i<pts.length;i++){
     const [x,y]=pts[i-1],[u,v]=pts[i],length=Math.hypot(u-x,v-y);
     if(length<.2)continue;
     const dx=(u-x)/length,dy=(v-y)/length,h=elevation((x+u)/2,(y+v)/2)+.0015;
     for(const [along,across] of [[.016,0],[0,.007],[0,-.007],[0,.003],[-.018,.003],[-.018,-.003],[0,.003],[-.018,-.003],[0,-.003]])
      put((x+u)/2+along*dx-across*dy,(y+v)/2+along*dy+across*dx,h,white,1);
    }
   }
  }
  if(!pi)continue;const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(P.slice(0,pi),3));g.setAttribute('color',new THREE.BufferAttribute(C.slice(0,ci),4));g.computeVertexNormals();
  const m=new THREE.Mesh(g,new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide,transparent:true,opacity:surface?1:shoulderAlpha,depthWrite:false,polygonOffset:true,polygonOffsetFactor:surface?-2:-1,polygonOffsetUnits:surface?-2:-1}));m.renderOrder=surface?-1:-2;m.receiveShadow=true;m.userData={groundObject:surface?'streets':'streetEdges',settlement:spec.site||spec.id};world.add(m);
  if(grain)applyGrain(m.material);
 }
 // 広場、本営の敷地と三方の低い塀、公園（公園の木は遮蔽に含めない）。
 for(const b of t.blocks){const u=b.u,v=[-u[1],u[0]],corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>[b.x+u[0]*b.hu*i+v[0]*b.hv*j,b.y+u[1]*b.hu*i+v[1]*b.hv*j]);
  const sh=new THREE.Shape(corners.map(([x,y])=>new THREE.Vector2(toX(x),-toZ(y)))),g=new THREE.ShapeGeometry(sh);g.rotateX(-Math.PI/2);const positions=g.attributes.position;
  for(let i=0;i<positions.count;i++)positions.setY(i,elevation(positions.getX(i)+W/2,H/2-positions.getZ(i))+(b.kind==='plaza'?.0135:.0045));g.computeVertexNormals();
  for(let i=0;i<positions.count;i++){
   const dx=positions.getX(i)-toX(b.x),dy=toZ(b.y)-positions.getZ(i);
   g.attributes.uv.setXY(i,.5+(dx*u[0]+dy*u[1])/(2*b.hu),.5+(dx*v[0]+dy*v[1])/(2*b.hv));
  }
  const material=new THREE.MeshLambertMaterial({color:blockColors[b.kind],map:blockMask(),transparent:true,opacity:.88,side:THREE.DoubleSide});
  if(grain)applyGrain(material);
  const m=new THREE.Mesh(g,material);m.renderOrder=-2.5;m.receiveShadow=true;m.userData={groundObject:'townBlocks',settlement:spec.site||spec.id};world.add(m);
  if(b.kind==='hq'){const material=new THREE.MeshLambertMaterial({color:0x8d8a7c}),mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(1,.025,.012),material,3),dummy=new THREE.Object3D();
   for(let k=0;k<3;k++){const a=corners[k],q=corners[(k+1)%4],x=(a[0]+q[0])/2,y=(a[1]+q[1])/2;dummy.position.set(toX(x),elevation(x,y)+.0125,toZ(y));dummy.scale.set(Math.hypot(q[0]-a[0],q[1]-a[1]),1,1);dummy.rotation.y=Math.atan2(q[1]-a[1],q[0]-a[0]);dummy.updateMatrix();mesh.setMatrixAt(k,dummy.matrix);}mesh.castShadow=true;mesh.userData.groundObject='hqWalls';world.add(mesh);
  }
  if(b.kind==='park'&&!(t.trees?.length)){const trees=[],random=townRng(7);for(let i=0;i<40&&trees.length<7;i++){const x=(random()*2-1)*(b.hu-.04),y=(random()*2-1)*(b.hv-.04);if(trees.every(([a,c])=>Math.hypot(a-x,c-y)>.07))trees.push([x,y]);}
   const mesh=new THREE.InstancedMesh(groundShapeGeo('detailBroad'),new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true}),light?Math.ceil(trees.length/2):trees.length),dummy=new THREE.Object3D();let kept=0;trees.forEach(([a,c],i)=>{const s=.075+random()*.02,rot=random()*6;if(light&&i%2)return;const x=b.x+u[0]*a+v[0]*c,y=b.y+u[1]*a+v[1]*c;dummy.position.set(toX(x),surfY(x,y),toZ(y));dummy.scale.setScalar(s*.44);dummy.rotation.y=rot;dummy.updateMatrix();mesh.setMatrixAt(kept++,dummy.matrix);});mesh.count=kept;mesh.castShadow=true;mesh.userData.groundObject='parkTrees';world.add(mesh);
  }
 }
}
// 工業地区の外周柵（見た目のみ）
const indFences=[...townLayouts.values()].flatMap(t=>t.fences||[]);
if(indFences.length){
 const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(1,.022,.01),new THREE.MeshLambertMaterial({color:0x7a786e}),indFences.length),dummy=new THREE.Object3D();
 indFences.forEach(([a,b],i)=>{const x=(a[0]+b[0])/2,y=(a[1]+b[1])/2;dummy.position.set(toX(x),renderElevation(x,y)+.011,toZ(y));dummy.scale.set(Math.hypot(b[0]-a[0],b[1]-a[1]),1,1);dummy.rotation.y=Math.atan2(b[1]-a[1],b[0]-a[0]);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);});
 mesh.userData.groundObject='industrialFences';world.add(mesh);
}
// 住宅地区の街路樹・中庭の木・小公園の木・水際ヤシ並木（見た目のみ。groundForests に入れない）
const townPalms=[],townShrubs=[];
for(const t of townLayouts.values())for(const tr of t.trees||[])(tr.kind==='palm'?townPalms:townShrubs).push(tr);
if(townPalms.length){
 const keptPalms=light?townPalms.filter((_,i)=>i%2===0):townPalms;
 const mesh=new THREE.InstancedMesh(groundShapeGeo('detailPalm'),new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true}),keptPalms.length),dummy=new THREE.Object3D();
 keptPalms.forEach((tr,i)=>{dummy.position.set(toX(tr.x),surfY(tr.x,tr.y),toZ(tr.y));dummy.rotation.set(0,tr.rot,0);dummy.scale.setScalar(tr.s*.44);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);const shade=i%2?1:.88;mesh.setColorAt(i,new THREE.Color().setRGB(shade,shade,shade));});
 if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;mesh.castShadow=true;mesh.receiveShadow=true;mesh.userData.groundObject='townPalms';world.add(mesh);
}
if(townShrubs.length){
 const keptShrubs=light?townShrubs.filter((_,i)=>i%2===0):townShrubs;
 const geo=groundShapeGeo('baghdadShrub');
 const mesh=new THREE.InstancedMesh(geo,new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true}),keptShrubs.length),dummy=new THREE.Object3D();
 const cols=[0x5f7a49,0x6e8550,0x76895a,0x5a734c];
 keptShrubs.forEach((tr,i)=>{const h=tr.s*.85;dummy.position.set(toX(tr.x),renderElevation(tr.x,tr.y),toZ(tr.y));dummy.rotation.set(0,tr.rot,0);dummy.scale.set(tr.s,h,tr.s*(.85+(i%3)*.12));dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);mesh.setColorAt(i,new THREE.Color(cols[i%cols.length]));});
 if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;mesh.castShadow=false;mesh.receiveShadow=true;mesh.userData.groundObject='townShrubs';world.add(mesh);
}
// 全盤共通の3D川帯（1結合メッシュ・+1コールのみ。岸のギザギザを消し、浅瀬〜深みの色幅を滑らかに描く）
if(!light&&d.water.rivers.length){
 const rPos=[],rCol=[],rIdx=[];
 const profile=[
  [-1.06, .34,.42,.38, 0.0],
  [-0.82, .25,.42,.44, 0.82],
  [-0.34, .15,.30,.35, 0.96],
  [ 0.34, .15,.30,.35, 0.96],
  [ 0.82, .25,.42,.44, 0.82],
  [ 1.06, .34,.42,.38, 0.0]
 ];
 for(const river of d.water.rivers){
  const path=new THREE.CatmullRomCurve3(river.points.map(p=>new THREE.Vector3(p[0],p[1],0)),false,'centripetal');
  const pts=path.getPoints((river.points.length-1)*10);
  if(pts.length<2)continue;
  const baseV=rPos.length/3,cols=profile.length;
  for(let i=0;i<pts.length;i++){
   const prev=pts[Math.max(0,i-1)],next=pts[Math.min(pts.length-1,i+1)];
   const dx=next.x-prev.x,dy=next.y-prev.y,len=Math.hypot(dx,dy)||1;
   const nx=-dy/len,ny=dx/len;
   const t=i/(pts.length-1)*(river.widths.length-1),k=Math.floor(t);
   const halfW=(river.widths[k]*(1-(t-k))+river.widths[Math.min(k+1,river.widths.length-1)]*(t-k))/2;
   const cx=pts[i].x,cy=pts[i].y;
   for(const [off,cr,cg,cb,ca] of profile){
    const wx=cx+nx*halfW*off,wy=cy+ny*halfW*off;
    rPos.push(toX(wx),surfY(wx,wy)+.0022,toZ(wy));
    rCol.push(cr,cg,cb,ca);
   }
   if(i>0){
    const r0=baseV+(i-1)*cols,r1=baseV+i*cols;
    for(let j=0;j<cols-1;j++){rIdx.push(r0+j,r0+j+1,r1+j, r0+j+1,r1+j+1,r1+j);}
   }
  }
 }
 if(rIdx.length){
  const rg=new THREE.BufferGeometry();
  rg.setAttribute('position',new THREE.Float32BufferAttribute(rPos,3));
  rg.setAttribute('color',new THREE.Float32BufferAttribute(rCol,4));
  rg.setIndex(rIdx);rg.computeVertexNormals();
  const rm=new THREE.Mesh(rg,new THREE.MeshLambertMaterial({vertexColors:true,transparent:true,depthWrite:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
  rm.renderOrder=-2.5;rm.receiveShadow=true;rm.userData.groundObject='riverSurface';world.add(rm);
 }
}
// 仮の描画寸法は km。幹線と固定橋は断面を共有し、作戦の橋も同じ帯を単独で取り外せるようにする。
// 道幅に埋もれる小ループと折り返しを描画用の線から除く。経路の座標は変えない。
const lanes=groundRoads.map((road,order)=>{
 const width=roadPavementWidth(road),pts=[],src=road.points;
 for(const p of src){
  const q=pts[pts.length-1];
  if(q&&src.length>2&&Math.hypot(p[0]-q[0],p[1]-q[1])<width*1.8){
   // 短い道でも始点・終点は消さない。
   if(p!==src[src.length-1])continue;
   if(pts.length>1)pts.pop();
  }
  pts.push(p);
 }
 return {pts,width,road,order};
});
const approaches=[];
for(const spec of op?.groundBridges??[]){
 const plan=groundOpBridgePlan(spec.at);
 if(plan)approaches.push({id:spec.id,pts:bridgeEnds({...plan,opBridge:true}),width:TOWN_ART_PAVEMENT});
}
// 端点と合流部を固定し、単独の折れ目だけを短い二次ベジェで置き換える。
const originalLane=townStreetIndex(lanes.concat(approaches),.24);
for(const lane of lanes){
 const {pts,width}=lane,curve=[pts[0]];
 for(let i=1;i<pts.length-1;i++){
  const [x,y]=pts[i],ax=pts[i-1][0]-x,ay=pts[i-1][1]-y,bx=pts[i+1][0]-x,by=pts[i+1][1]-y;
  const a=Math.hypot(ax,ay),b=Math.hypot(bx,by),cos=-(ax*bx+ay*by)/(a*b);
  if(cos>.965||cos<-.15||originalLane(x,y).some(r=>r.road!==lane&&townSegDist(x,y,r.A,r.B)<width)){
   curve.push(pts[i]);continue;
  }
  const cut=Math.min(width*1.6,a*.42,b*.42),steps=light||cos>.8?2:3;
  for(let j=0;j<=steps;j++){
   const t=j/steps,u=(1-t)**2*cut/a,v=t*t*cut/b;
   curve.push([x+ax*u+bx*v,y+ay*u+by*v]);
  }
 }
 if(pts.length>1)curve.push(pts[pts.length-1]);
 lane.pts=curve;
}
const nearbyLane=townStreetIndex(lanes.concat(approaches),.24);
// 街路自体は変えず、幹線の縁まで届く街路の入口だけを実線の切れ目に使う。
const mouths=[];
for(const [,town] of streetLayouts)for(const road of town.roads){
 const pts=road.drawPoints??road.pts;
 if(pts.length<2)continue;
 for(const i of [0,pts.length-1]){
  const p=pts[i];
  if(nearbyLane(...p).some(s=>townSegDist(...p,s.A,s.B)<s.road.width/2+.025)){
   mouths.push({pts:[p,pts[i?i-1:1]],width:roadWidth(town,road,true)});
  }
 }
}
const nearbyMouth=townStreetIndex(mouths,.2);
function roadBatch(){
 const positions=[],uv=[],indices=[],paint=[];
 function strip(lane,spans=[]){
  const {pts:points,width}=lane,half=width/2;
  let last=-1,s=0,prev,skirt=false,clear;
  // ほぼ並行な重複区間では外側の実線と最後に描く中央線を残す。
  function markings(x,y,nx,ny){
   let left=1,right=1,center=1;
   for(const other of nearbyLane(x,y)){
    if(other.road===lane)continue;
    const {A,B,road,dx,dy,len}=other,radius=road.width/2;
    const gap=townSegDist(x,y,A,B)-radius;
    if(gap>half+.05)continue;
    const parallel=Math.abs(nx*dx+ny*dy)<.3*len;
    // 直進する橋の継ぎ目では実線をつなぐ。丁字の奥側は端点の先まで切らない。
    if(parallel&&(A===road.pts[0]||B===road.pts[road.pts.length-1])&&
       [points[0],points[points.length-1]].some(p=>[A,B].some(q=>Math.hypot(p[0]-q[0],p[1]-q[1])<1e-5)))continue;
    if(!parallel||road.order>lane.order)center=Math.min(center,gap-.034);
    const edgeGap=(a,b)=>{
     const along=((a-A[0])*dx+(b-A[1])*dy)/len;
     if((A===road.pts[0]&&along<-.012)||(B===road.pts[road.pts.length-1]&&along>len+.012))return 1;
     return townSegDist(a,b,A,B)-radius;
    };
    left=Math.min(left,edgeGap(x-nx*half,y-ny*half));
    right=Math.min(right,edgeGap(x+nx*half,y+ny*half));
   }
   for(const {A,B,road} of nearbyMouth(x,y)){
    left=Math.min(left,townSegDist(x-nx*half,y-ny*half,A,B)-road.width/2);
    right=Math.min(right,townSegDist(x+nx*half,y+ny*half,A,B)-road.width/2);
   }
   return [left,right,center];
  }
  function section(x,y,nx,ny,gaps=markings(x,y,nx,ny)){
   if(prev)s+=Math.hypot(x-prev[0],y-prev[1]);
   prev=[x,y];
   const base=positions.length/3;
   let lift=0;
   for(const span of spans){
    const dist=Math.hypot(x-span.x,y-span.y);
    lift=Math.max(lift,1-THREE.MathUtils.smoothstep(dist,span.half,span.half+.12));
   }
   // 合流の手前で白線と欄干を止める。側面は高くなる橋だけに付ける。
   const raised=lift>0,mask=gaps.map(g=>THREE.MathUtils.smoothstep(g,.016,.05));
   clear=mask.every(v=>v===1);
   for(const side of [-1,1]){
    const a=x+nx*half*side,b=y+ny*half*side,h=surfY(a,b)+.003+lift*.013;
    positions.push(toX(a),h,toZ(b));
    uv.push(s/.48,.5+side*.5);
    paint.push(...mask,lift);
   }
   if(last>=0)indices.push(last,base,last+1,last+1,base,base+1);
   if(raised||skirt){
    for(let i=0;i<2;i++){
     const k=(base+i)*3;
     // 上面と側壁は法線を分け、欄干に側壁の影を引き込まない。
     positions.push(positions[k],positions[k+1],positions[k+2],positions[k],positions[k+1]-.004-lift*.014,positions[k+2]);
     uv.push(s/.48,i,s/.48,i);
     paint.push(...mask,-1,...mask,-1);
     if(skirt){
      const u=last+2+i*2,v=base+2+i*2;
      if(i)indices.push(u,v,u+1,v,v+1,u+1);
      else indices.push(u,u+1,v,v,u+1,v+1);
     }
    }
   }
   last=base;skirt=raised;
  }
  // 道路と橋の端点が一致する場合は同じ断面にそろえ、曲がった継ぎ目も閉じる。
  function joint(p,nx,ny){
   for(const other of nearbyLane(...p)){
    if(other.road===lane)continue;
    for(const q of [other.A,other.B]){
     if(Math.hypot(q[0]-p[0],q[1]-p[1])>1e-5)continue;
     const dot=(ny*other.dx-nx*other.dy)/other.len;
     if(Math.abs(dot)>.8)return [-other.dy/other.len*Math.sign(dot),other.dx/other.len*Math.sign(dot)];
    }
   }
   return [nx,ny];
  }
  function miter([px,py],nx,ny){
   const x=px+nx,y=py+ny,len=Math.hypot(x,y);
   if(len<1e-6)return [nx,ny];
   const k=Math.min(1.18,2/len)/len;
   return [x*k,y*k];
  }
  let normal;
  for(let i=1;i<points.length;i++){
   const [x,y]=points[i-1],[a,b]=points[i],dx=a-x,dy=b-y,len=Math.hypot(dx,dy);
   if(len<1e-6)continue;
   const nx=-dy/len,ny=dx/len;
   // 折れ目の二等分線で隣の区間と頂点を共有。鋭角では張り出しを制限する。
   section(x,y,...miter(normal||joint(points[0],nx,ny),nx,ny));
   normal=[nx,ny];
   const crossing=spans.some(q=>townSegDist(q.x,q.y,points[i-1],points[i])<q.half+.12);
   // 橋の前後は短く刻む。直線部は左右の縁が地表に沿う限り中間断面を省く。
   const count=Math.ceil(len/(crossing?.085:.115));
   // 区画線を切る断面の前後も残し、長い直線へ空白が伸びないようにする。
   let start=0;
   for(let j=1;j<count;j++){
    const cx=x+dx*j/count,cy=y+dy*j/count;
    const gaps=markings(cx,cy,nx,ny);
    const open=Math.min(...gaps)>.05;
    if(!open&&j-start>1)section(x+dx*(j-1)/count,y+dy*(j-1)/count,nx,ny);
    const nearEnd=j===count-1&&Math.min(...markings(a,b,nx,ny))<.05;
    if(!crossing&&!nearEnd&&clear&&open&&j-start<(light?24:12)){
     const error=o=>{
      const at=t=>surfY(x+dx*t/count+nx*o,y+dy*t/count+ny*o);
      return Math.abs(at(j)-(at(start)+(at(j+1)-at(start))*(j-start)/(j+1-start)));
     };
     if(error(-half)<.001&&error(half)<.001)continue;
    }
    section(cx,cy,nx,ny,gaps);start=j;
   }
  }
  if(normal){
   const end=points[points.length-1];
   section(...end,...miter(joint(end,...normal),...normal));
  }
 }
 function mesh(){
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setAttribute('paint',new THREE.Float32BufferAttribute(paint,4));
  g.setIndex(indices);g.computeVertexNormals();
  const mat=new THREE.MeshLambertMaterial({map:deckMap,side:THREE.DoubleSide,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
  mat.onBeforeCompile=shader=>{
   const varying='varying vec4 roadPaint;\n';
   shader.vertexShader=varying+'attribute vec4 paint;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nroadPaint=paint;');
   shader.fragmentShader=varying+shader.fragmentShader.replace('#include <map_fragment>',`
    vec3 road=texture2D(map,vUv).rgb;
    float edge=min(vUv.y,1.-vUv.y);
    float rail=smoothstep(.55,.95,roadPaint.w)*(1.-smoothstep(.032,.045,edge));
    road=mix(road,vec3(.74,.72,.66),rail);
    float mask=edge>.3?roadPaint.z:(vUv.y<.5?roadPaint.x:roadPaint.y);
    float detail=smoothstep(.42,.58,mask)*(1.-smoothstep(16.,55.,1./gl_FragCoord.w));
    vec3 base=vec3(${pavement.toArray().join(',')});
    float shoulder=1.-smoothstep(.0,.105,edge);
    diffuseColor.rgb*=mix(base,road,detail)+vec3(.09,.067,.035)*shoulder;
    diffuseColor.a*=1.-shoulder*(1.-smoothstep(.0,.35,abs(roadPaint.w)));
   `);
  };
  const m=new THREE.Mesh(g,mat);
  m.receiveShadow=true;m.renderOrder=-.9;m.userData.groundObject='highways';
  return m;
 }
 return {strip,mesh};
}
const highways=roadBatch(),fixed=new Map();
for(const bridge of d.objects.bridges){
 const {x,y}=bridge,river=d.water.rivers.find(r=>r.id===bridge.river),r=river&&groundRiverAt(x,y,river);
 const q=nearestRoadPoint(x,y),sin=r?Math.abs(q.dx*r.ty-q.dy*r.tx):1;
 const half=r?r.width/2/Math.max(.4,sin)+.06:.33;
 let road,dist=.08;
 for(const candidate of d.objects.roads){
  const near=townNear(x,y,candidate.points,dist);
  if(near.d<dist){road=candidate;dist=near.d;}
 }
 if(road&&!road.detail){
  if(!fixed.has(road))fixed.set(road,[]);
  fixed.get(road).push({x,y,half});
 }else{
  // 詳細道路または独立した橋。道路がない場所だけ川の法線を使う。
  const dx=road?q.dx:r?-r.ty:1,dy=road?q.dy:r?r.tx:0;
  highways.strip({pts:[-1,1].map(i=>[x+i*dx*(half+.12),y+i*dy*(half+.12)]),width:road?.widthKm??TOWN_ART_PAVEMENT},[{x,y,half}]);
 }
}
for(const lane of lanes)highways.strip(lane,fixed.get(lane.road));
if(groundRoads.length||d.objects.bridges.length)world.add(highways.mesh());

// 切断済みの道は岸ごとに探す。対岸が丁字路なら道路の途中への射影も接続先になる。
function bridgeEnds(b){
 const {x,y,tx,ty,width}=b,reach=width/2+groundEngineeringRules().bankMarginKm;
 return [-1,1].map(side=>{
  const ax=x-side*ty*reach,ay=y+side*tx*reach;
  if(!b.opBridge)return [ax,ay];
  const q=nearestRoadPoint(ax,ay);
  return Math.hypot(q.x-ax,q.y-ay)<.32&&side*((q.y-y)*tx-(q.x-x)*ty)>width*.4?[q.x,q.y]:[ax,ay];
 });
}
world.userData.makeBridge=b=>{
 const ends=bridgeEnds(b),{x,y,width}=b,batch=roadBatch();
 batch.strip(approaches.find(a=>b.opBridge&&a.id===b.id)??{pts:ends,width:TOWN_ART_PAVEMENT},[{x,y,half:width/2}]);
 const deck=batch.mesh();
 world.add(deck);
 return deck;
};
const buildingBase=(x,y,hw,hd,ang)=>{
 const cs=Math.cos(ang),sn=Math.sin(ang);
 let base=surfY(x,y);
 for(const [sx,sz] of [[-hw,-hd],[hw,-hd],[hw,hd],[-hw,hd],[0,-hd],[0,hd],[-hw,0],[hw,0]]){
  const h=surfY(x+cs*sx+sn*sz,y+sn*sx-cs*sz);
  if(h<base)base=h;
 }
 return base-.0002;
};
const buildingMaterial=new THREE.MeshLambertMaterial({color:0xb6bab4,vertexColors:true});
if(airfields.length)
 groundPlaceAirfieldBuildings(airfields.flatMap(field=>field.buildings),buildingMaterial,world,surfY,toX,toZ);
for(const [spec,t] of townLayouts){const id=spec.site||spec.id;
 for(const [kind,items] of [['buildings',t.buildings],['hqFacilities',t.facilities]]){
  const groups={};for(const p of items)(groups[p.key]||(groups[p.key]=[])).push(p);
  for(const [key,list] of Object.entries(groups)){const thin=light&&spec.sceneryOnly,drawn=thin?list.filter((_,i)=>i%2===0):list;const mesh=new THREE.InstancedMesh(buildingGeos[key],buildingMaterial,drawn.length),dummy=new THREE.Object3D(),tint=new THREE.Color();
   let di=0;
   list.forEach((p,i)=>{const {x,y,ang,hw,hd}=p.b,base=buildingBase(x,y,hw,hd,ang),h=buildingHeights[key]*p.s*p.vertical,c=Math.abs(Math.cos(ang)),s=Math.abs(Math.sin(ang)),ex=c*hw+s*hd,ez=s*hw+c*hd;
    if(!thin||i%2===0){
     dummy.position.set(toX(x),base,toZ(y));dummy.rotation.set(0,ang,0);dummy.scale.set(p.s*(p.stretch??1),p.s*p.vertical,p.s);dummy.updateMatrix();mesh.setMatrixAt(di,dummy.matrix);
     // 材質を全部の建物で共有するので、色味のない建物も白（色を変えない）で色を持たせる。混ざると r128 は描画で落ちる（2026-12-07、baghdad で発覚）
     mesh.setColorAt(di,tint.setHex(p.tint??0xffffff));
     di++;
    }
    if(!spec.sceneryOnly)groundBuildings.push({minX:(toX(x)-ex)*GROUND_SCALE,maxX:(toX(x)+ex)*GROUND_SCALE,minZ:(toZ(y)-ez)*GROUND_SCALE,maxZ:(toZ(y)+ez)*GROUND_SCALE,bottom:base*GROUND_SCALE,top:(base+h)*GROUND_SCALE,x:toX(x)*GROUND_SCALE,z:toZ(y)*GROUND_SCALE,ang,w:hw*2*GROUND_SCALE,d:hd*2*GROUND_SCALE,key,settlement:p.zone??id,damage:0});
   });mesh.count=di;mesh.userData={groundObject:kind,settlement:id};mesh.castShadow=mesh.receiveShadow=true;world.add(mesh);
  }
 }
}
// 単独ランドマーク（山頂楼閣など地区外の象徴建築。d.objects.landmarks）
if(Array.isArray(d.objects.landmarks)&&d.objects.landmarks.length){
 for(const lm of d.objects.landmarks){
  const geo=buildingGeos[lm.key]; if(!geo)continue;
  const sc=lm.scale??.16, vert=lm.vertical??1, ang=lm.angle??0;
  const hw=(buildingFoot[lm.key]?.[0]??1)*sc/2, hd=(buildingFoot[lm.key]?.[1]??1)*sc/2;
  const base=buildingBase(lm.x,lm.y,hw,hd,ang);
  const mesh=new THREE.InstancedMesh(geo,buildingMaterial,1), dummy=new THREE.Object3D();
  dummy.position.set(toX(lm.x),base,toZ(lm.y)); dummy.rotation.set(0,ang,0); dummy.scale.set(sc,sc*vert,sc); dummy.updateMatrix();
  mesh.setMatrixAt(0,dummy.matrix); mesh.setColorAt(0,new THREE.Color(lm.tint??0xffffff));
  mesh.userData={groundObject:'buildings',settlement:lm.id||'landmark'}; mesh.castShadow=mesh.receiveShadow=true; world.add(mesh);
 }
}
// 廃墟（objects.ruins: 落ちた橋=案 A の V 字折れ、山崩れ=案 B2 の岩多め）。objects.ruins がない盤では何もしない。
let fallenDecks;
function populateRuins(list=d.objects.ruins){
 if(!list||!list.length)return;
 const col=(hex,k=1)=>{const c=new THREE.Color(hex);return [c.r*k,c.g*k,c.b*k];};
 const seedOf=s=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return (h>>>0)%2147483646+1;};
 const mkTris=()=>({p:[],c:[],
  tri(a,b,c,rgb){this.p.push(...a,...b,...c);for(let i=0;i<3;i++)this.c.push(...rgb);},
  quad(a,b,c,e,rgb,rgb2){this.tri(a,b,c,rgb);this.tri(a,c,e,rgb2||rgb);},
  quadUp(a,b,c,e,rgb,rgb2){const ny=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);if(ny>=0)this.quad(a,b,c,e,rgb,rgb2);else this.quad(a,e,c,b,rgb,rgb2);},
  mesh(cast,meta){
   const g=new THREE.BufferGeometry();
   g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3));
   g.setAttribute('color',new THREE.Float32BufferAttribute(this.c,3));
   g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();
   const m=new THREE.Mesh(g,new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true,side:THREE.DoubleSide}));
   m.castShadow=cast;m.receiveShadow=true;m.frustumCulled=true;m.matrixAutoUpdate=false;m.userData=meta;return m;
  }
 });
 const frame=(o,u)=>({o,u,v:[-u[1],u[0]]});
 const P=(f,a,c,h)=>[toX(f.o[0]+f.u[0]*a+f.v[0]*c),h,toZ(f.o[1]+f.u[1]*a+f.v[1]*c)];
 const extrude=(T,f,sec,a0,a1,h0,h1,rgbSide,rgbTop,rgbEnd,opt={})=>{
  const n=sec.length,shift=opt.shift||(()=>0),sideColor=opt.sideColor||((i)=>sec[i][1]>=0&&sec[(i+1)%n][1]>=0&&Math.abs(sec[i][1]-sec[(i+1)%n][1])<1e-6?rgbTop:rgbSide);
  const at=(i,end)=>{const [c,h]=sec[i%n];const a=end?a1:a0;return P(f,a+shift(c,h,end),c,(end?h1:h0)+h);};
  for(let i=0;i<n;i++)T.quad(at(i,0),at(i+1,0),at(i+1,1),at(i,1),sideColor(i));
  for(let i=1;i<n-1;i++){T.tri(at(0,0),at(i+1,0),at(i,0),rgbEnd);T.tri(at(0,1),at(i,1),at(i+1,1),rgbEnd);}
 };
 const rock=(T,x,y,r,random,rgb)=>{
  const g=new THREE.IcosahedronGeometry(r,0),p=g.attributes.position,base=surfY(x,y),squash=.50+random()*.24,v=[],seen=new Map();
  for(let i=0;i<p.count;i++){
   const k=[p.getX(i),p.getY(i),p.getZ(i)].map(n=>n.toFixed(4)).join();
   if(seen.has(k))v.push(seen.get(k));
   else{const pt=[p.getX(i)*(.74+random()*.52),p.getY(i)*squash*(.78+random()*.42),p.getZ(i)*(.74+random()*.52)];seen.set(k,pt);v.push(pt);}
  }
  const yOff=r*squash*.08;
  for(let i=0;i<p.count;i+=3){
   const k=.82+random()*.3,c=rgb.map(n=>n*k);
   T.tri(...[0,1,2].map(j=>[toX(x)+v[i+j][0],base+v[i+j][1]+yOff,toZ(y)+v[i+j][2]]),c);
  }
  g.dispose();
 };
 const mound=(T,x,y,rx,ry,h,ang,random,rgb)=>{
  const NR=10,ca=Math.cos(ang),sa=Math.sin(ang);
  const pt=(rr,a,dh)=>{const dx=(rr*rx*Math.cos(a))*ca-(rr*ry*Math.sin(a))*sa,dy=(rr*rx*Math.cos(a))*sa+(rr*ry*Math.sin(a))*ca;return [toX(x+dx),surfY(x+dx,y+dy)+dh,toZ(y+dy)];};
  const top=pt(0,0,h),mid=[],out=[];
  for(let i=0;i<NR;i++){const a=i/NR*Math.PI*2+(random()-.5)*.16;mid.push(pt(.52+random()*.10,a,h*(.42+random()*.16)));out.push(pt(1.06+random()*.12,a,-.0025));}
  for(let i=0;i<NR;i++){const j=(i+1)%NR;T.tri(top,mid[i],mid[j],rgb.map(n=>n*(.86+random()*.24)));T.quadUp(mid[i],out[i],out[j],mid[j],rgb.map(n=>n*(.82+random()*.22)),rgb.map(n=>n*(.80+random()*.22)));}
 };
 const addFallenTree=(T,x,y,dir,scale,random)=>{
  const dl=Math.hypot(dir[0],dir[1])||1,ux=dir[0]/dl,uy=dir[1]/dl,L=.25*scale,r0=.016*scale,r1=.008*scale;
  const tipX=x+ux*L,tipY=y+uy*L,yRoot=surfY(x,y)-.002,yTip=surfY(tipX,tipY)+.003;
  const vx=toX(tipX)-toX(x),vy=yTip-yRoot,vz=toZ(tipY)-toZ(y),vl=Math.hypot(vx,vy,vz)||1;
  const ax=vx/vl,ay=vy/vl,az=vz/vl,hl=Math.hypot(ax,az)||1,px=-az/hl,pz=ax/hl,qx=-ay*pz,qy=ax*pz-az*px,qz=ay*px;
  const ox=toX(x),oy=yRoot,oz=toZ(y),pt=(s,u,v)=>[ox+ax*s+px*u+qx*v,oy+ay*s+qy*v,oz+az*s+pz*u+qz*v];
  const trunkRgb=col('#6b4c30'),rootRgb=col('#583c24'),leaf1=col('#3d6336'),leaf2=col('#4c7540');
  const N=5,bRing=[],tRing=[];
  for(let i=0;i<N;i++){const a=i/N*Math.PI*2;bRing.push(pt(-.018*scale,Math.cos(a)*r0,Math.sin(a)*r0));tRing.push(pt(vl*.88,Math.cos(a)*r1,Math.sin(a)*r1));}
  for(let i=0;i<N;i++){const j=(i+1)%N,k=.84+random()*.28;T.quad(bRing[i],bRing[j],tRing[j],tRing[i],trunkRgb.map(n=>n*k));}
  const br0=pt(vl*.52,0,0),br1=pt(vl*.74,.050*scale,.006*scale);
  for(let i=0;i<4;i++){const a=i/4*Math.PI*2,b=(i+1)/4*Math.PI*2,rb=.005*scale;T.tri([br0[0]+px*Math.cos(a)*rb,br0[1]+Math.sin(a)*rb,br0[2]+pz*Math.cos(a)*rb],[br0[0]+px*Math.cos(b)*rb,br0[1]+Math.sin(b)*rb,br0[2]+pz*Math.cos(b)*rb],br1,trunkRgb.map(n=>n*.9));}
  const rootC=pt(-.012*scale,0,0),gR=new THREE.IcosahedronGeometry(.022*scale,0),pR=gR.attributes.position;
  for(let i=0;i<pR.count;i+=3){const k=.82+random()*.28;T.tri(...[0,1,2].map(j=>[rootC[0]+pR.getX(i+j)*.8,rootC[1]+pR.getY(i+j)*.65,rootC[2]+pR.getZ(i+j)*.8]),rootRgb.map(n=>n*k));}
  gR.dispose();
  const addBlob=(sOff,uOff,vOff,rx,ry,rz,rgb)=>{
   const g=new THREE.IcosahedronGeometry(1,0),p=g.attributes.position,c=pt(sOff,uOff,vOff);
   for(let i=0;i<p.count;i+=3){const k=.82+random()*.26;T.tri(...[0,1,2].map(j=>{const bx=p.getX(i+j)*rx,by=p.getY(i+j)*ry,bz=p.getZ(i+j)*rz;return [c[0]+ax*by+px*bx+qx*bz,c[1]+ay*by+qy*bz,c[2]+az*by+pz*bx+qz*bz];}),rgb.map(n=>n*k));}
   g.dispose();
  };
  addBlob(vl*.88,0,.005*scale,.048*scale,.056*scale,.038*scale,leaf1);
  addBlob(vl*.74,.036*scale,.006*scale,.034*scale,.038*scale,.028*scale,leaf2);
 };
 // 描画の川中心線（CatmullRomCurve3）と道路線の交点を求める
 const riverCurves=new Map();
 const riverRoadCross=(riverId,e0,e1)=>{
  const river=d.water.rivers.find(r=>r.id===riverId);if(!river)return null;
  let pts=riverCurves.get(riverId);
  if(!pts){pts=new THREE.CatmullRomCurve3(river.points.map(p=>new THREE.Vector3(p[0],p[1],0)),false,'centripetal').getPoints((river.points.length-1)*8);riverCurves.set(riverId,pts);}
  const rx=e1[0]-e0[0],ry=e1[1]-e0[1],rLen=Math.hypot(rx,ry)||1,ru=[rx/rLen,ry/rLen];
  let best=null;
  for(let i=0;i<pts.length-1;i++){
   const ax=pts[i].x,ay=pts[i].y,bx=pts[i+1].x,by=pts[i+1].y,sx=bx-ax,sy=by-ay,det=rx*sy-ry*sx;
   if(Math.abs(det)<1e-9)continue;
   const t=((ax-e0[0])*sy-(ay-e0[1])*sx)/det,s=((ax-e0[0])*ry-(ay-e0[1])*rx)/det;
   if(s>=0&&s<=1&&t>=-.5&&t<=1.5){
    const cx=ax+sx*s,cy=ay+sy*s,distMid=Math.hypot(cx-(e0[0]+e1[0])/2,cy-(e0[1]+e1[1])/2);
    const idx=(i+s)/(pts.length-1)*(river.widths.length-1),k=Math.floor(idx),w=river.widths[k]*(1-(idx-k))+river.widths[Math.min(k+1,river.widths.length-1)]*(idx-k);
    const sinTh=Math.max(.45,Math.abs(ru[0]*sy-ru[1]*sx)/(Math.hypot(sx,sy)||1));
    if(!best||distMid<best.distMid)best={x:cx,y:cy,width:w,sinTh,distMid,u:ru};
   }
  }
  return best;
 };
 const segDist=(x,y,p0,p1)=>{const vx=p1[0]-p0[0],vy=p1[1]-p0[1],l2=vx*vx+vy*vy||1e-9,t=Math.max(0,Math.min(1,((x-p0[0])*vx+(y-p0[1])*vy)/l2));return Math.hypot(x-(p0[0]+vx*t),y-(p0[1]+vy*t));};

 for(const spec of list){
  const random=rng(seedOf(spec.id??spec.river));
  if(spec.kind==='brokenBridge'){
   // 落ちた橋（案 A: 両岸に小さな橋台と短い桁の残り、中央の径間が V 字に折れて水面下へ深く刺さる）
   const wide=spec.style==='highway';
   const cross=(spec.ends&&spec.ends.length===2&&Math.hypot(spec.ends[1][0]-spec.ends[0][0],spec.ends[1][1]-spec.ends[0][1])>.05)?riverRoadCross(spec.river,spec.ends[0],spec.ends[1]):null;
   const [left,right]=spec.ends?.length===2?spec.ends:[];
   const mx=left?(left[0]+right[0])/2:spec.x,my=left?(left[1]+right[1])/2:spec.y;
   const length=left?Math.hypot(right[0]-left[0],right[1]-left[1]):0;
   const u=length?[(right[0]-left[0])/length,(right[1]-left[1])/length]:(spec.dir||[1,0]);
   const waterSpan=cross?(cross.width/cross.sinTh):(spec.waterSpanKm||.25);
   const halfWater=waterSpan/2,bankPad=wide?.09:.065,half=length?length/2-.018:halfWater+bankPad;
   const f=frame([mx,my],u),g=a=>surfY(mx+u[0]*a,my+u[1]*a),water=g(0);
   const gL=g(-half),gR=g(half),deckEndL=gL+.002,deckEndR=gR+.002;
   const deckMid=Math.max((gL+gR)/2+.001,water+(wide?.011:.0085));
   const deckAt=a=>{const t=Math.min(1,Math.abs(a)/half),endH=a<0?deckEndL:deckEndR,bl=t<=.7?0:(t-.7)/.3;return deckMid*(1-bl)+endH*bl;};
   const w=TOWN_ART_PAVEMENT,th=wide?.007:.005;
   const concTop=col('#b2ab98'),concSide=col(EDGE.art),concDark=col('#655f53'),broken=col('#53504a'),pier=col('#a49e90'),asphalt=col(SURF.art);
   // 桁上面を幅方向にも分け、折れ口だけを不規則に欠く。
   const sec=[[-w/2,-th],[w/2,-th],[w/2,.003],[w*.46,.003],[w*.46,.001],[w*.21,.001],[0,.001],[-w*.27,.001],[-w*.46,.001],[-w*.46,.003],[-w/2,.003]];
   const fracture=c=>c===0?.8:c===w*.21?-1:c===-w*.27?-.6:c>0?.28:.42;
   const sideColorFor=i=>i>=4&&i<=7?asphalt:(i===2||i===9)?concTop:i===0?concDark:concSide;
   const tris=mkTris();
   const girder=(a0,a1,jag0,jag1)=>extrude(tris,f,sec,a0,a1,deckAt(a0),deckAt(a1),concSide,concTop,broken,{sideColor:sideColorFor,shift:(c,h,end)=>{const j=end?jag1:jag0;return j?j*fracture(c)*(h<0?.35:1):0;}});
   const fallen=(a,h,l,pitch,yaw,cShift,jagEnd)=>{
    const n=sec.length,ca=Math.cos(pitch),sa=Math.sin(pitch),cy=Math.cos(yaw),sy=Math.sin(yaw);
    const pt=(i,s)=>{const [c,hh]=sec[i%n];const along=s*ca*cy-c*sy,acr=s*ca*sy+c*cy+cShift,hgt=h+s*sa+hh*ca,j=jagEnd*fracture(c)*(s===0?1:-1);return P(f,a+along+j*ca*Math.sign(l),acr,hgt);};
    for(let i=0;i<n;i++){if(l>=0)tris.quad(pt(i,0),pt(i+1,0),pt(i+1,l),pt(i,l),sideColorFor(i));else tris.quad(pt(i,l),pt(i+1,l),pt(i+1,0),pt(i,0),sideColorFor(i));}
    for(let i=1;i<n-1;i++){if(l>=0){tris.tri(pt(0,0),pt(i+1,0),pt(i,0),broken);tris.tri(pt(0,l),pt(i,l),pt(i+1,l),broken);}else{tris.tri(pt(0,0),pt(i,0),pt(i+1,0),broken);tris.tri(pt(0,l),pt(i+1,l),pt(i,l),broken);}}
   };
   const pierAt=(a,stumpH)=>{
    const wa=g(a),hb=wa-.010,ht=stumpH?(wa+stumpH):(deckAt(a)-th*1.4);
    const col6=(c,rx,rz,hExtra=0)=>{const n=6,topH=ht+hExtra;for(let i=0;i<n;i++){const a0=i/n*Math.PI*2,a1=(i+1)/n*Math.PI*2,k=.86+.14*Math.cos(a0-1),p=(an,hh)=>P(f,a+Math.cos(an)*rx,c+Math.sin(an)*rz,hh);tris.quad(p(a0,hb),p(a1,hb),p(a1,topH),p(a0,topH),pier.map(v=>v*k));tris.tri(p(a0,topH),p(a1,topH),P(f,a,c,topH+(stumpH?.0025*(random()-.3):0)),stumpH?broken:pier);}};
    if(wide){col6(-w*.28,.016,.016,stumpH?(random()-.4)*.002:0);col6(w*.28,.016,.016,stumpH?(random()-.4)*.002:0);if(!stumpH)extrude(tris,f,[[-w*.42,0],[-w*.42,-.006],[w*.42,-.006],[w*.42,0]],a-.016,a+.016,ht+.005,ht+.005,pier,pier,pier.map(v=>v*.9));}
    else col6(0,.009,w*.32);
   };
   const abut=sgn=>{
    const a=sgn*half,ga=g(a),hTop=deckAt(a),hBot=ga-.010,bw=w/2,aOut=a+sgn*.020;
    extrude(tris,f,[[-bw,0],[-bw,-(hTop-hBot)],[bw,-(hTop-hBot)],[bw,0]],Math.min(a,aOut),Math.max(a,aOut),hTop,hTop,pier.map(v=>v*.92),asphalt,pier.map(v=>v*.84));
    const a2=aOut+sgn*.035,h2=g(a2)-.002;
    tris.quadUp(P(f,aOut,-bw,hTop),P(f,aOut,bw,hTop),P(f,a2,bw,h2),P(f,a2,-bw,h2),asphalt);
   };
   abut(-1);abut(1);
   const ap=Math.min(halfWater*.8,half*.8);
   pierAt(-ap);pierAt(ap);
   girder(-half,-ap+.012,0,.010);girder(ap-.012,half,-.010,0);
   const spanHalf=ap*1.06,startH=deckAt(ap)-.001,endH=water-.011,pitch=-Math.asin(Math.min(.75,(startH-endH)/spanHalf));
   fallen(-ap+.017,startH,spanHalf,pitch,.035,0,.009);
   fallen(ap-.019,startH,-spanHalf,-pitch,-.04,.003,.009);
   if(wide){pierAt(0,.0065);pierAt(-ap*.48,.0055);pierAt(ap*.48,.0060);}else{pierAt(-ap*.38,.0055);pierAt(ap*.38,.0050);}
   // 水面を割る桁片。岩塊の一部と置き換え、同じメッシュに収める。
   for(const side of [-1,1]){
    const c=side*w*.29;
    extrude(tris,f,[[c-.009,0],[c,-.009],[c+.012,-.002]],-.021,.017,water+.006*side,water-.005*side,concSide,concTop,broken);
   }
   const debN=light?1:3;
   for(let k=0;k<debN;k++)rock(tris,mx+u[0]*(random()-.5)*waterSpan*.6+f.v[0]*(random()-.5)*w*1.4,my+u[1]*(random()-.5)*waterSpan*.6+f.v[1]*(random()-.5)*w*1.4,.006+random()*.005,random,col('#9c978c'));
   const ruin=tris.mesh(true,{groundObject:'ruins',ruinKind:'brokenBridge',ruinId:spec.id});
   // 桁の上面だけに同じ縮尺で舗装を張る。橋脚・破断面・瓦礫は頂点色を残す。
   const uv=[],colors=ruin.geometry.attributes.color;
   for(let i=0;i<colors.count;i++){
    const k=i*3,dx=tris.p[k]-toX(mx),dy=toZ(my)-tris.p[k+2];
    if(tris.c[k]===asphalt[0]&&tris.c[k+1]===asphalt[1]){
     colors.setXYZ(i,1,1,1);
     uv.push((dx*u[0]+dy*u[1]+length/2)/.48,THREE.MathUtils.clamp(.5+(dx*f.v[0]+dy*f.v[1])/w,.12,.88));
    }else uv.push(0,-1);
   }
   ruin.geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
   ruin.material.map=deckMap;
   ruin.material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>','if(vUv.y>=0.)diffuseColor*=texture2D(map,vUv);');
   };
   if(grain)applyGrain(ruin.material);
   // 作戦中の落橋が増えても、全体表示で追加する描画は1回に収める。
   if(spec.opBridge&&fallenDecks){
    const merged=new THREE.BufferGeometry();
    for(const [name,attr] of Object.entries(ruin.geometry.attributes)){
     const old=fallenDecks.geometry.attributes[name].array,data=new Float32Array(old.length+attr.array.length);
     data.set(old);data.set(attr.array,old.length);
     merged.setAttribute(name,new THREE.BufferAttribute(data,attr.itemSize));
    }
    fallenDecks.geometry.dispose();fallenDecks.geometry=merged;
    ruin.geometry.dispose();ruin.material.dispose();
   }else{
    if(spec.opBridge)fallenDecks=ruin;
    world.add(ruin);
   }
  }else if(spec.kind==='landslide'){
   // 山崩れ（案 B2: 赤土の斜面＋深めの滑落崖＋道の上の土砂の山＋岩塊多め＋長い幹の倒木）
   const topPt=spec.top,u=spec.dir,L=spec.lengthKm||.66,f=frame(topPt,u);
   const ends=spec.roadEnds||[],hasRoad=ends.length>=2;
   const halfAt=t=>.12+.13*Math.sin(Math.min(1,t*1.12)*Math.PI*.52)*(t>.85?1-(t-.85)*1.8:1);
   const red=col('#a0583a'),upperRed=col('#89472c'),scarpRgb=col('#562818');
   const baseT=mkTris(),NA=18,NC=12,grid=[];
   const thick=(t,s,x,y)=>{
    const lobe=Math.exp(-(((t-.78)/.22)**2))*.0028+.0010;
    const roadBump=hasRoad?Math.exp(-((segDist(x,y,ends[0],ends[1])/.12)**2))*.0022:0;
    return (lobe+roadBump)*Math.pow(Math.max(0,1-s*s),1.3)*Math.pow(Math.sin(Math.min(1,Math.max(0,t))*Math.PI),.85);
   };
   for(let i=0;i<=NA;i++){
    const t=i/NA,a=L*t,row=[];
    for(let j=0;j<=NC;j++){
     const s=-1+2*j/NC,rim=(i===0||i===NA||j===0||j===NC);
     const aa=a+(rim?0:(random()-.5)*.014),cc=s*halfAt(t)+(rim?0:(random()-.5)*.014);
     const x=topPt[0]+u[0]*aa+f.v[0]*cc,y=topPt[1]+u[1]*aa+f.v[1]*cc;
     row.push([toX(x),surfY(x,y)+(rim?-.0025:(.0006+thick(t,s,x,y)*(.85+random()*.3))),toZ(y)]);
    }
    grid.push(row);
   }
   for(let i=0;i<NA;i++)for(let j=0;j<NC;j++){
    const k1=.84+random()*.24,k2=.84+random()*.24,base=(i+.5)/NA<.24?upperRed:red;
    baseT.tri(grid[i][j],grid[i+1][j],grid[i+1][j+1],base.map(n=>n*k1));
    baseT.tri(grid[i][j],grid[i+1][j+1],grid[i][j+1],base.map(n=>n*k2));
   }
   const arc=[],NS=12,scarpH=.011,rc=halfAt(.06)*1.02,ra=.085;
   for(let k=0;k<=NS;k++){
    const ang=-Math.PI*.48+Math.PI*.96*k/NS,aBase=.075-Math.cos(ang)*ra,cBase=Math.sin(ang)*rc,nx=-Math.cos(ang),nc=Math.sin(ang);
    const ptAC=(da,dc)=>[topPt[0]+u[0]*(aBase+da)+f.v[0]*(cBase+dc),topPt[1]+u[1]*(aBase+da)+f.v[1]*(cBase+dc)];
    const [xo,yo]=ptAC(nx*.075,nc*.075),[xc,yc]=ptAC(nx*.015,nc*.015),[xi,yi]=ptAC(-nx*.045,-nc*.045);
    const taper=Math.sin(k/NS*Math.PI),hk=Math.pow(taper,.75)*(.85+random()*.25);
    arc.push({out:[toX(xo),surfY(xo,yo)-.0025,toZ(yo)],top:[toX(xc),surfY(xc,yc)+scarpH*hk-.002*(1-taper),toZ(yc)],bot:[toX(xi),surfY(xi,yi)-.0025,toZ(yi)]});
   }
   for(let k=0;k<NS;k++){const s=.82+random()*.28;baseT.quad(arc[k].bot,arc[k+1].bot,arc[k+1].top,arc[k].top,scarpRgb.map(n=>n*s),scarpRgb.map(n=>n*s*.92));baseT.quadUp(arc[k].top,arc[k+1].top,arc[k+1].out,arc[k].out,upperRed.map(n=>n*(.84+random()*.2)));}
   world.add(baseT.mesh(false,{groundObject:'ruins',ruinKind:'landslide',ruinId:spec.id}));
   const detailT=mkTris();
   if(hasRoad){
    const [p0,p1]=ends,rdx=p1[0]-p0[0],rdy=p1[1]-p0[1],rAng=Math.atan2(rdy,rdx);
    for(let k=0;k<3;k++){const tt=.28+k*.22+(random()-.5)*.04;mound(detailT,p0[0]+rdx*tt+(random()-.5)*.03,p0[1]+rdy*tt+(random()-.5)*.03,.11+random()*.03,.085+random()*.025,.005+random()*.0025,rAng+(random()-.5)*.4,random,col('#a85e3e'));}
    const roadRockN=light?5:10;
    for(let k=0;k<roadRockN;k++){const tt=.18+k*(.64/roadRockN)+(random()-.5)*.05;rock(detailT,p0[0]+rdx*tt+(random()-.5)*.07,p0[1]+rdy*tt+(random()-.5)*.07,.024+random()*.022,random,col(random()<.5?'#856e5f':'#965a3e',.95));}
    for(let k=0;k<3;k++){const tt=.26+k*.24+(random()-.5)*.05,ang=Math.atan2(u[1],u[0])+(random()-.5)*.38;addFallenTree(detailT,p0[0]+rdx*tt-u[0]*(.11+random()*.04),p0[1]+rdy*tt-u[1]*(.11+random()*.04),[Math.cos(ang),Math.sin(ang)],.85+random()*.2,random);}
   }
   for(let k=0;k<3;k++){const t=.22+k*.18+(random()-.5)*.05,a=L*t,c=(k%2===0?-1:1)*(.18+random()*.32)*halfAt(t),ang=Math.atan2(u[1],u[0])+(random()-.5)*.45;addFallenTree(detailT,topPt[0]+u[0]*a+f.v[0]*c,topPt[1]+u[1]*a+f.v[1]*c,[Math.cos(ang),Math.sin(ang)],.80+random()*.2,random);}
   const slopeRockN=light?11:22;
   for(let k=0;k<slopeRockN;k++){const t=.08+random()*.74,a=L*t,c=(random()-.5)*1.4*halfAt(t);rock(detailT,topPt[0]+u[0]*a+f.v[0]*c,topPt[1]+u[1]*a+f.v[1]*c,.018+(1-t)*.022+random()*.016,random,col(random()<.55?'#857265':random()<.5?'#6f5d52':'#92593e'));}
   world.add(detailT.mesh(true,{groundObject:'ruins',ruinKind:'landslideDetail',ruinId:spec.id}));
  }
 }
}
// 地表の森だけを抽出し、描画用の道・川・既存の木立が確定してから隙間を埋める。
// 遮蔽森の座標や乱数には触れず、LOD 分割の前に同じ描画バッチにまとめる。
function populateWoodland(){
 const forest=world.children.find(m=>m.userData.groundObject==='forest');
 const broad=d.objects.forest.kind==='broad';
 const mask=document.createElement('canvas'),step=Math.max(1,Math.ceil(cell*(broad?24:12))),res=step/cell;
 mask.width=Math.ceil(W*res);mask.height=Math.ceil(H*res);
 const g=mask.getContext('2d',{willReadFrequently:true});
 g.translate(-margin*res,-margin*res);
 polyPath(g,d.display.board,res);g.clip();
 g.fillStyle='white';
 for(let i=0;i<forestCells.length;i++)if(forestCells[i]===1){
  g.fillRect(px(i%d.terrain.cols*cell,res),py((Math.floor(i/d.terrain.cols)+1)*cell,res),step,step);
 }
 function area(poly){
  if(poly?.length){polyPath(g,poly,res);g.fill();}
 }
 function disk(x,y,r){
  g.beginPath();g.arc(px(x,res),py(y,res),r*res,0,Math.PI*2);g.fill();
 }
 const line=(pts,width)=>drawLine(g,pts,width,'black',res);
 for(const s of d.surface)if(!s.cellPalette&&wooded(s.type))area(s.polygon);
 g.fillStyle='black';
 for(let i=0;i<forestCells.length;i++)if(forestCells[i]===2){
  g.fillRect(px(i%d.terrain.cols*cell,res),py((Math.floor(i/d.terrain.cols)+1)*cell,res),step,step);
 }
 for(const s of d.surface)if(!s.cellPalette&&!wooded(s.type))area(s.polygon);
 for(const s of d.objects.landslides??[])area(s.polygon);
 for(const r of d.objects.ruins??[])if(r.kind==='landslide')line([r.top,r.bot],r.widthKm||.5);
 for(const field of airfields)area(field.boundary);
 for(const site of scenery?.settlements??[])disk(site.x,site.y,1.3);
 for(const t of townLayouts.values()){
  disk(...t.c,t.R??t.Redge);
  for(const {b} of [...t.buildings,...t.facilities])disk(b.x,b.y,Math.hypot(b.hw,b.hd));
  for(const r of t.roads)line(r.drawPoints??r.pts,roadWidth(t,r,false));
 }
 for(const r of d.objects.roads)line(r.points,roadEdgeWidth(r));
 for(const pts of scenery?.roads??[])line(pts,.19);
 for(const r of detailRoads)line(r.pts,roadEdgeWidth(r));
 for(const r of [...lanes,...approaches])line(r.pts,r.width+.04);
 area(d.water.sea);area(renderSea);
 for(const p of d.water.ponds)area(p);
 for(const river of d.water.rivers){
  const path=new THREE.CatmullRomCurve3(river.points.map(([x,y])=>new THREE.Vector3(x,y,0)),false,'centripetal');
  const width=Math.max(...river.widths)*1.1;
  line(river.points,width);
  line(path.getPoints((river.points.length-1)*10).map(p=>[p.x,p.y]),width);
 }
 // 広葉樹は既存の木立と樹冠を重ねても、中心は重ねない。
 const land=broad?g.getImageData(0,0,mask.width,mask.height).data:null;
 for(const tree of groundForests)disk(groundMapX(tree.x),groundMapY(tree.z),tree.r/GROUND_SCALE);
 const pose=new THREE.Matrix4(),color=new THREE.Color();
 for(let i=0;i<forest.count;i++){
  forest.getMatrixAt(i,pose);
  disk(groundMapX(pose.elements[12]*GROUND_SCALE),groundMapY(pose.elements[14]*GROUND_SCALE),.29);
 }
 const pixels=g.getImageData(0,0,mask.width,mask.height).data,terrain=land??pixels;
 // 広葉樹の近景・遠景を包む円と交わる画素を調べる。針葉樹は従来の矩形。
 function clear(x,y,size){
  const radius=.60*size*res,pad=Math.ceil(broad?radius:.21*res);
  const u=Math.floor(x*res),v=Math.floor((H-y)*res);
  if(u<pad||v<pad||u+pad>=mask.width||v+pad>=mask.height)return false;
  if(pixels[(v*mask.width+u)*4]!==255)return false;
  for(let j=v-pad;j<=v+pad;j++)for(let i=u-pad;i<=u+pad;i++){
   const k=(j*mask.width+i)*4;
   if(broad){
    const dx=Math.max(0,Math.abs(i+.5-x*res)-.5),dy=Math.max(0,Math.abs(j+.5-(H-y)*res)-.5);
    if(dx*dx+dy*dy>radius*radius)continue;
   }
   if(terrain[k]!==255||terrain[k+3]!==255)return false;
  }
  return true;
 }
 // 仮: 広葉樹は .72 km 四方に千鳥状の4木立。広い盤では候補数を制限。
 const random=rng(d.objects.forest.seed+541),pitch=broad?Math.max(.72,Math.sqrt(W*H/13000)):Math.max(1.4,Math.sqrt(W*H/3600));
 const cols=Math.ceil(W/pitch),clusters=cols*Math.ceil(H/pitch),dummy=new THREE.Object3D();
 const group=broad?4:3;
 const mesh=new THREE.InstancedMesh(forest.geometry,forest.material,forest.count+clusters*(light?2:group));
 mesh.instanceMatrix.array.set(forest.instanceMatrix.array.subarray(0,forest.count*16));
 for(let i=0;i<forest.count;i++){forest.getColorAt(i,color);mesh.setColorAt(i,color);}
 let count=forest.count;
 for(let i=0;i<clusters;i++){
  const x=(i%cols+(broad?.25:random()))*pitch,y=(Math.floor(i/cols)+(broad?.25:random()))*pitch;
  const angle=random()*Math.PI*2;
  for(let j=0;j<group;j++){
   const a=angle+j*2.4,r=broad?pitch*(.04+random()*.09):j?(.22+.09*j)*(.8+random()*.4):0;
   let tx=x+r*Math.cos(a)+(broad?(j%2*.5+Math.floor(j/2)*.25)*pitch:0);
   let ty=y+r*Math.sin(a)+(broad?Math.floor(j/2)*.5*pitch:0);
   let size=broad?.40+random()*.12:.25+random()*.09;
   const height=broad?.26+random()*.16:.22+random()*.17,shade=.82+random()*.18;
   if(light&&(i+j)%2)continue;
   if(!clear(tx,ty,size)){
    if(!broad)continue;
    // 林縁では小さい樹冠にして、元の候補から最大 .12 km だけ森側へ寄せる。
    size=.36;
    const ox=tx,oy=ty;
    let k=0;
    while(k<4&&!clear(tx,ty,size)){
     const dir=a+k++*Math.PI/2;
     tx=ox+.12*Math.cos(dir);ty=oy+.12*Math.sin(dir);
    }
    if(k===4&&!clear(tx,ty,size))continue;
   }
   dummy.position.set(toX(tx),surfY(tx,ty),toZ(ty));dummy.scale.set(size,height,size);
   dummy.rotation.y=a;dummy.updateMatrix();mesh.setMatrixAt(count,dummy.matrix);
   mesh.setColorAt(count++,color.setScalar(shade));
  }
 }
 mesh.count=count;mesh.userData=forest.userData;mesh.castShadow=true;mesh.receiveShadow=true;
 world.remove(forest);forest.dispose();
 // 広葉樹は既存LOD区画を縦横に二分し、画面外の木立をまとめて省く。
 if(!broad||typeof GROUND_LOD_CELL==='undefined'||(typeof GFX!=='undefined'&&GFX.lod===false)){
  world.add(mesh);return;
 }
 const bins=[[],[],[],[]],half=GROUND_LOD_CELL/2;
 for(let i=0;i<count;i++){
  mesh.getMatrixAt(i,pose);
  const col=Math.floor(pose.elements[12]/half),row=Math.floor(pose.elements[14]/half);
  bins[(col&1)+2*(row&1)].push(i);
 }
 for(const list of bins)if(list.length){
  const batch=new THREE.InstancedMesh(mesh.geometry,mesh.material,list.length);
  batch.userData=mesh.userData;batch.castShadow=true;batch.receiveShadow=true;
  for(let i=0;i<list.length;i++){
   mesh.getMatrixAt(list[i],pose);batch.setMatrixAt(i,pose);
   mesh.getColorAt(list[i],color);batch.setColorAt(i,color);
  }
  world.add(batch);
 }
 mesh.dispose();
}
if(forestCells)populateWoodland();
populateRuins();
world.userData.breakBridge=b=>populateRuins([{kind:'brokenBridge',opBridge:true,id:b.id,river:b.river,x:b.x,y:b.y,ends:bridgeEnds(b),waterSpanKm:b.width}]);
// r128 disables frustum culling on InstancedMesh by default. Give each opaque batch
// bounds for all of its instances. Town vegetation is split into local cells to cull off-screen trees.
const bounds=()=>groundBoundScenery(world,d.meta.id==='kuwaitSouth');
if(typeof groundWithVisualRandom==='function'&&typeof GFX!=='undefined')groundWithVisualRandom(bounds);else bounds();
// Far scenery is drawn with simple shapes (battle/ground-lod.js).
if(typeof groundLodScenery==='function')groundLodScenery(world);
// Shape geometries not used by this map have no mesh to dispose them on the next setup.
for(const [key,g] of Object.entries(buildingGeos))if(![...townLayouts.values()].some(t=>t.buildings.some(b=>b.key===key)||t.facilities.some(b=>b.key===key))&&!(d.objects.landmarks||[]).some(lm=>lm.key===key))g.dispose();

}
function groundBoundScenery(world,splitTownTrees){
  const pose=new THREE.Matrix4(),local=new THREE.Box3(),bounds=new THREE.Box3(),color=new THREE.Color();
  const source=world.children.slice();
  for(const mesh of source){
    mesh.updateMatrix();mesh.matrixAutoUpdate=false;
    if(!mesh.isInstancedMesh||mesh.material.transparent||!mesh.count)continue;
    const geometry=mesh.geometry;
    geometry.computeBoundingBox();
    if(splitTownTrees&&['townPalms','townShrubs'].includes(mesh.userData.groundObject)){
      const bins=new Map();
      for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,pose);
        const key=Math.floor(pose.elements[12]/12)*65536+Math.floor(pose.elements[14]/12);
        let list=bins.get(key);if(!list)bins.set(key,list=[]);
        list.push(i);
      }
      for(const list of bins.values()){
        // Only the bounds and instance buffers differ. The vertex data is shared.
        const g=new THREE.BufferGeometry();
        g.index=geometry.index;g.attributes=geometry.attributes;
        g.groups=geometry.groups;g.drawRange=geometry.drawRange;g.boundingBox=geometry.boundingBox;
        const batch=new THREE.InstancedMesh(g,mesh.material,list.length);
        batch.userData=mesh.userData;batch.castShadow=mesh.castShadow;batch.receiveShadow=mesh.receiveShadow;
        batch.matrixAutoUpdate=false;
        bounds.makeEmpty();
        for(let i=0;i<list.length;i++){
          mesh.getMatrixAt(list[i],pose);batch.setMatrixAt(i,pose);
          if(mesh.instanceColor){mesh.getColorAt(list[i],color);batch.setColorAt(i,color);}
          bounds.union(local.copy(geometry.boundingBox).applyMatrix4(pose));
        }
        g.boundingSphere=bounds.getBoundingSphere(new THREE.Sphere());
        batch.frustumCulled=true;world.add(batch);
      }
      world.remove(mesh);geometry.dispose();mesh.dispose();
    }else{
      bounds.makeEmpty();
      for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,pose);bounds.union(local.copy(geometry.boundingBox).applyMatrix4(pose));
      }
      // Some scenery batches share a base geometry but have different bounds.
      const g=new THREE.BufferGeometry();
      g.index=geometry.index;g.attributes=geometry.attributes;
      g.groups=geometry.groups;g.drawRange=geometry.drawRange;g.boundingBox=geometry.boundingBox;g.userData=geometry.userData;
      g.boundingSphere=bounds.getBoundingSphere(new THREE.Sphere());
      mesh.geometry=g;mesh.userData.geometries=[geometry];mesh.frustumCulled=true;
    }
  }
}

// 8方向のマス経路。辺と近道を検査し、細い川や海岸を飛び越えない。
// セルの中心と実際の出発・到着点を結ぶ線も、海岸や盤の切れ込みを横切らせない。
function groundSeaLeg(a,b){
  const d=groundData(),x=groundMapX(a.x),y=groundMapY(a.z),dx=(b.x-a.x)/GROUND_SCALE,dy=-(b.z-a.z)/GROUND_SCALE,cuts=[0,1];
  for(const poly of [d.water.sea,d.display.board])for(let i=0;i<poly.length;i++){
    const p=poly[i],q=poly[(i+1)%poly.length],ex=q[0]-p[0],ey=q[1]-p[1],den=dx*ey-dy*ex;
    if(Math.abs(den)<1e-10)continue;
    const t=((p[0]-x)*ey-(p[1]-y)*ex)/den,u=((p[0]-x)*dy-(p[1]-y)*dx)/den;
    if(t>0&&t<1&&u>=0&&u<=1)cuts.push(t);
  }
  cuts.sort((a,b)=>a-b);
  if(!groundPass(x,y,'sea')||!groundPass(x+dx,y+dy,'sea'))return false;
  return cuts.slice(1).every((t,i)=>groundPass(x+dx*(t+cuts[i])/2,y+dy*(t+cuts[i])/2,'sea'));
}
// 水際の細い入り江は経路探索の等間隔サンプルの間にも入る。
function groundDryLeg(ax,az,bx,bz){
  const d=groundData(),x=groundMapX(ax),y=groundMapY(az),ex=groundMapX(bx),ey=groundMapY(bz);
  const dx=ex-x,dy=ey-y,minX=x<ex?x:ex,maxX=x>ex?x:ex,minY=y<ey?y:ey,maxY=y>ey?y:ey;
  const checkPoly=poly=>{
    if(!poly.length)return true;
    const box=groundInsideGrid(poly);
    if(maxX<box.minX||minX>box.maxX||maxY<box.minY||minY>box.maxY)return true;
    if(groundInside(x,y,poly)||groundInside(ex,ey,poly))return false;
    const cuts=[0,1];
    for(let i=0,j=poly.length-1;i<poly.length;j=i++){
      const a=poly[j],b=poly[i],sx=b[0]-a[0],sy=b[1]-a[1],den=dx*sy-dy*sx;
      if(Math.abs(den)<1e-10)continue;
      const t=((a[0]-x)*sy-(a[1]-y)*sx)/den,u=((a[0]-x)*dy-(a[1]-y)*dx)/den;
      if(t>0&&t<1&&u>=0&&u<=1)cuts.push(t);
    }
    cuts.sort((a,b)=>a-b);
    for(let i=1;i<cuts.length;i++)if(groundInside(x+dx*(cuts[i]+cuts[i-1])*.5,y+dy*(cuts[i]+cuts[i-1])*.5,poly))return false;
    return true;
  };
  if(d.water.sea.length&&!checkPoly(d.water.sea))return false;
  const ponds=d.water.ponds;
  if(ponds.length){
    const bins=groundPondIndex(ponds).bins;
    const c0=Math.floor(minX/GROUND_POND_CELL),c1=Math.floor(maxX/GROUND_POND_CELL);
    const r0=Math.floor(minY/GROUND_POND_CELL),r1=Math.floor(maxY/GROUND_POND_CELL);
    let seen=null;
    for(let r=r0;r<=r1;r++){
      const rowKey=r*100000;
      for(let c=c0;c<=c1;c++){
        const list=bins.get(rowKey+c);
        if(!list)continue;
        for(let k=0;k<list.length;k++){
          const p=list[k];
          if(r0!==r1||c0!==c1){if(!seen)seen=new Set();if(seen.has(p))continue;seen.add(p);}
          if(!checkPoly(p))return false;
        }
      }
    }
  }
  return true;
}
const groundPathGrids=new WeakMap();
// 橋と浅瀬を川ごとに分けて覚える（2026-12-10。前は点ごとに盤の全部の橋・浅瀬を見ていた）。配列の差し替えと長さの変化で作り直す
const groundCrossingsByRiver=new WeakMap();
function groundCrossingsOf(list,river){
  let c=groundCrossingsByRiver.get(list);
  if(!c||c.n!==list.length){c={n:list.length,map:new Map()};for(const b of list){let a=c.map.get(b.river);if(!a)c.map.set(b.river,a=[]);a.push(b);}groundCrossingsByRiver.set(list,c);}
  return c.map.get(river)||[];
}
function groundPathRiverBlocked(x,y,river,d,cell,bridgesOnly){
  // 川の升の索引で、この川の近い線分だけを調べる（2026-12-10。前は点ごとに川の全線分を見ていた）。
  // 升には最大幅まで届きうる線分が全部入るので、升にこの川がなければ届かない。あれば一番近い線分は升の中にある（groundRiverFactor と同じ）
  const group=groundNearbyRivers(x,y,d.water.rivers).find(g=>g.river===river);
  if(!group)return false;
  const r=groundNearestRiverSegment(x,y,group);
  if(r.dist>=r.width/2+.12)return false;
  const bridge=groundCrossingsOf(d.objects.bridges,river.id).some(b=>Math.hypot(x-b.x,y-b.y)<.9)||groundBuiltBridgeAt(x,y,river.id);
  const ford=!bridgesOnly&&groundCrossingsOf(d.objects.fords,river.id).some(f=>Math.abs((x-f.x)*r.tx+(y-f.y)*r.ty)<=(f.widthKm+cell)/2&&Math.hypot(x-f.x,y-f.y)<r.width/2+cell);
  return !bridge&&!ford;
}
// 中心は従来と同じ座標で渡河判定を済ませる。中心以外は、川が届き得るセルだけ実座標を検査する。
function groundPathRiverTable(d,rivers,bridgesOnly){
  const {cols,rows}=d.terrain,cell=d.meta.cellKm,table=new Uint8Array(cols*rows);
  // 升の中のどこかが川の線分から pad 以内に入りうる升だけに印（升の中心からの距離 ≤ pad＋升の半対角。2026-12-10: 前は線分の外枠で、斜めの川では升が多すぎた）
  // 升ごとに届きうる川を覚え、中心以外の点はその川だけを調べる（結果は前と同じ）
  const near=new Map(),half=cell*Math.SQRT1_2+1e-9;
  for(const box of rivers){
    const {points}=box.river,pad=box.pad;
    for(let i=1;i<points.length;i++){
      const [ax,ay]=points[i-1],[bx,by]=points[i],dx=bx-ax,dy=by-ay,L2=dx*dx+dy*dy,reach=pad+half;
      const left=Math.max(0,Math.floor((Math.min(ax,bx)-pad)/cell)),right=Math.min(cols-1,Math.floor((Math.max(ax,bx)+pad)/cell));
      for(let y=Math.max(0,Math.floor((Math.min(ay,by)-pad)/cell));y<=Math.min(rows-1,Math.floor((Math.max(ay,by)+pad)/cell));y++)for(let x=left;x<=right;x++){
        const cx=(x+.5)*cell,cy=(y+.5)*cell,t=L2?Math.max(0,Math.min(1,((cx-ax)*dx+(cy-ay)*dy)/L2)):0;
        if(Math.hypot(cx-ax-dx*t,cy-ay-dy*t)>reach)continue;
        const k=y*cols+x;table[k]=1;let list=near.get(k);if(!list)near.set(k,list=[]);if(!list.includes(box))list.push(box);
      }
    }
  }
  table.near=near;
  for(let i=0;i<table.length;i++)if(table[i]){
    const x=(i%cols+.5)*cell,y=(Math.floor(i/cols)+.5)*cell;
    if(rivers.some(box=>groundPathWithin(x,y,box,box.pad)&&groundPathRiverBlocked(x,y,box.river,d,cell,bridgesOnly)))table[i]=2;
  }
  return table;
}
// 地形の配列の中身（数・文字・入れ子）を1つの数にまとめる。位置と順番も混ぜるので、点の移動・入れ替え・足し引きで変わる
function groundPathChecksum(v){
  let h=0,n=0;
  const walk=x=>{
    n++;
    if(typeof x==='number'){h=(h*1.000003+x*(1+n%97*.013))%1e12;return;}
    if(typeof x==='string'){for(let i=0;i<x.length;i++)h=(h*1.000003+x.charCodeAt(i)*(1+n%89*.011))%1e12;return;}
    if(typeof x==='boolean'){h=(h*1.000003+(x?7:3))%1e12;return;}
    if(Array.isArray(x)){h=(h+x.length*131)%1e12;for(const y of x)walk(y);return;}
    if(x&&typeof x==='object'){for(const k in x){walk(k);walk(x[k]);}}
  };
  walk(v);return '#'+h.toFixed(6)+'/'+n;
}
function groundPathWithin(x,y,b,pad=0){return x>=b.minX-pad&&x<=b.maxX+pad&&y>=b.minY-pad&&y<=b.maxY+pad;}
let groundPathInStep=0,groundPathStepSeq=0;
/* straight: 道路を速い道として選ばない（進撃の道。ユーザーの指示 2026-11-21「できるだけ最短ルート（直線ルート）」）。
   道路は沼地の遅さを打ち消すだけ（倍率1）。海・池・川・沼地の扱いは同じ。実際に動く速さは、足元の道路で今までどおり上がる */
function groundPath(from,to,kind='vehicle',dryOnly=false,straight=false,{bridgesOnly=false,shortest=false,maxKm=Infinity}={}){
  const roadFactor=straight||shortest?1:groundRoadFactor(kind);
  const d=groundData(),rules=groundRuleSet(),cell=d.meta.cellKm,cols=d.terrain.cols,rows=d.terrain.rows,xy=p=>[groundMapX(p.x),groundMapY(p.z)],a=xy(from),b=xy(to),index=(x,y)=>Math.floor(y/cell)*cols+Math.floor(x/cell),start=index(...a),end=index(...b);
  if(kind==='air'){
    const length=Math.hypot(to.x-from.x,to.z-from.z),steps=Math.max(1,Math.ceil(length/(cell*GROUND_SCALE/2)));
    for(let i=0;i<=steps;i++)if(!groundPass(a[0]+(b[0]-a[0])*i/steps,a[1]+(b[1]-a[1])*i/steps,'air'))return null;
    const dest=to.clone();dest.y=from.y;const curve=new THREE.LineCurve3(from.clone(),dest),L=curve.getLength();
    return {curve,points:[from.clone(),dest],atIndex:1,L,s:0,pts:[dest],at:[L]};
  }
  // 所有・部隊位置はコストに関係しない。地形・道路・橋・規則の変更だけで格子を破棄する。
  // セル配列の内容も比較し、同じ配列への地形編集を次の探索で反映する。
  // 戦闘の1ステップ中（groundPathInStep>0）は配列内の地形・道路・規則の書き換えは起きないため、同じ盤・同じ参照・同じ橋の版なら指紋計算を使い回す。
  const refs=[d.display.board,d.water.sea,d.water.ponds,d.water.rivers,d.objects.roads,d.objects.bridges,d.objects.fords];
  let gridCache=groundPathGrids.get(d);
  const sameRefs=!!gridCache&&gridCache.revision===groundBridgeRevision&&!gridCache.refs.some((r,i)=>r!==refs[i]);
  if(!sameRefs||!groundPathInStep){
    const fingerprint=d.terrain.cells.join('|')+groundPathChecksum(refs)+JSON.stringify([d.meta.widthKm,d.meta.heightKm,cell,cols,rows,rules.movement.marsh,rules.movement.river,rules.movement.roadFactor,rules.movement.road,rules.capture.roadWidthKm]);
    if(!sameRefs||gridCache.fingerprint!==fingerprint){
      gridCache={fingerprint,refs,revision:groundBridgeRevision,profiles:new Map(),geometry:null};groundPathGrids.set(d,gridCache);groundRoadGeometry.delete(d);
    }
  }
  const bounds=poly=>{let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;for(const [x,y] of poly){minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);}return {poly,minX,minY,maxX,maxY};};
  if(!gridCache.geometry){
    const board=bounds(d.display.board),sea=bounds(d.water.sea),ponds=d.water.ponds.map(bounds);
    const rivers=d.water.rivers.map(river=>({...bounds(river.points),river,pad:Math.max(...river.widths)/2+.12+1e-10}));
    // 多角形の辺がないセル内では内外は一定。細い水際・盤の縁だけは従来どおり正確に検査。
    // inside: 0 未調査, 1 内, -1 外, 2 境界（辺が通る）
    for(const box of [board,sea,...ponds]){
      box.inside=new Int8Array(cols*rows);
      for(let i=0;i<box.poly.length;i++){
        const a=box.poly[i],b=box.poly[(i+1)%box.poly.length];
        for(let y=Math.max(0,Math.floor(Math.min(a[1],b[1])/cell));y<=Math.min(rows-1,Math.floor(Math.max(a[1],b[1])/cell));y++)
          for(let x=Math.max(0,Math.floor(Math.min(a[0],b[0])/cell));x<=Math.min(cols-1,Math.floor(Math.max(a[0],b[0])/cell));x++)
            box.inside[y*cols+x]=2;
      }
    }
    const pondCells=new Array(cols*rows);
    for(const box of ponds){
      const x0=Math.max(0,Math.floor(box.minX/cell)),x1=Math.min(cols-1,Math.floor(box.maxX/cell));
      const y0=Math.max(0,Math.floor(box.minY/cell)),y1=Math.min(rows-1,Math.floor(box.maxY/cell));
      for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
        const k=y*cols+x;(pondCells[k]??=[]).push(box);
      }
    }
    gridCache.geometry={board,sea,ponds,pondCells,rivers,riverTables:[]};
  }
  const {board,sea,ponds,pondCells,rivers,riverTables}=gridCache.geometry;
  const tableIndex=Number(bridgesOnly),riverTable=kind!=='sea'||dryOnly?(riverTables[tableIndex]??=groundPathRiverTable(d,rivers,bridgesOnly)):null;
  const invCell=1/cell,hasSea=sea.poly.length>0;
  const inside=(x,y,box,idx)=>{
    if(x<box.minX||x>box.maxX||y<box.minY||y>box.maxY)return false;
    const i=idx!==undefined?idx:Math.floor(y*invCell)*cols+Math.floor(x*invCell);
    if(i<0||i>=cols*rows)return groundInside(x,y,box.poly);
    const v=box.inside[i];
    if(v===2)return groundInside(x,y,box.poly);
    if(v)return v===1;
    const hit=groundInside(x,y,box.poly);box.inside[i]=hit?1:-1;return hit;
  };
  const crossingFactor=bridgesOnly?0:Math.min(1,rules.movement.river[kind]??0);
  function riverFactor(x,y,centerIndex){
    if(centerIndex!==undefined)return riverTable[centerIndex]===2?crossingFactor:1;
    const col=Math.floor(x*invCell),row=Math.floor(y*invCell);
    if(col>=0&&col<cols&&row>=0&&row<rows){
      const k=row*cols+col;
      if(!riverTable[k])return 1;
      const list=riverTable.near.get(k);
      for(let i=0;i<list.length;i++){const box=list[i];if(groundPathWithin(x,y,box,box.pad)&&groundPathRiverBlocked(x,y,box.river,d,cell,bridgesOnly))return crossingFactor;}
      return 1;
    }
    for(let i=0;i<rivers.length;i++){const box=rivers[i];if(groundPathWithin(x,y,box,box.pad)&&groundPathRiverBlocked(x,y,box.river,d,cell,bridgesOnly))return crossingFactor;}
    return 1;
  }
  // A leg needs both passability and speed at the exact same sample. Evaluate
  // water once, retaining the original fine sampling and endpoint checks.
  function waterFactor(x,y,centerIndex){
    let idx=centerIndex;
    if(idx===undefined){
      const col=Math.floor(x*invCell),row=Math.floor(y*invCell);
      idx=col>=0&&col<cols&&row>=0&&row<rows?row*cols+col:-1;
    }
    if(!inside(x,y,board,idx))return 0;
    const wet=hasSea&&inside(x,y,sea,idx);
    if(kind==='sea')return wet&&(!dryOnly||riverFactor(x,y,centerIndex)===1)?1:0;
    if(wet)return 0;
    if(idx>=0){
      const pList=pondCells[idx];
      if(pList)for(let i=0;i<pList.length;i++)if(inside(x,y,pList[i],idx))return 0;
    }else{
      for(let i=0;i<ponds.length;i++)if(inside(x,y,ponds[i],idx))return 0;
    }
    const factor=riverFactor(x,y,centerIndex);
    return dryOnly&&factor!==1?0:factor;
  }
  const pass=(x,y)=>waterFactor(x,y)>0,onRoad=kind==='sea'?null:groundRoadQuery(d),maxFactor=kind==='sea'||shortest?1:Math.max(1,roadFactor,...Object.values(rules.movement.marsh),...Object.values(rules.movement.river));
  if(a.some((v,i)=>v<0||v>=[d.meta.widthKm,d.meta.heightKm][i])||b.some((v,i)=>v<0||v>=[d.meta.widthKm,d.meta.heightKm][i])||!pass(...a)||!pass(...b)||start<0||end<0||start>=cols*rows||end>=cols*rows)return null;
  const centers=i=>new THREE.Vector3(groundWorldX((i%cols+.5)*cell),0,groundWorldZ((Math.floor(i/cols)+.5)*cell));
  // コストはセル1辺ぶんの移動時間。端点も検査し、表示と実移動に同じ線を使う。
  const halfWidth=d.meta.widthKm/2,halfHeight=d.meta.heightKm/2,terrainCells=d.terrain.cells,marshSpeed=rules.movement.marsh[kind]??1;
  // 水域・川・盤の縁に触れない道路内の線は等速。サンプルを省ける条件を幾何で証明する。
  function dryRoadLeg(ax,ay,bx,by){
    const minX=Math.min(ax,bx),maxX=Math.max(ax,bx),minY=Math.min(ay,by),maxY=Math.max(ay,by);
    const overlaps=(box,pad=0)=>minX<=box.maxX+pad&&maxX>=box.minX-pad&&minY<=box.maxY+pad&&maxY>=box.minY-pad;
    if(hasSea&&overlaps(sea)||rivers.some(r=>overlaps(r,r.pad)))return false;
    const x0=Math.max(0,Math.floor(minX*invCell)),x1=Math.min(cols-1,Math.floor(maxX*invCell));
    const y0=Math.max(0,Math.floor(minY*invCell)),y1=Math.min(rows-1,Math.floor(maxY*invCell));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const k=y*cols+x;
      if(board.inside[k]===2)return false;
      const pList=pondCells[k];
      if(pList)for(let i=0;i<pList.length;i++)if(overlaps(pList[i]))return false;
    }
    return inside(ax,ay,board)&&inside(bx,by,board);
  }
  function leg(p,q){
    if(kind==='sea'&&!groundSeaLeg(p,q))return Infinity;
    const length=Math.hypot(q.x-p.x,q.z-p.z),n=Math.max(1,Math.ceil(length/(cell*GROUND_SCALE/8)));
    let sum=0;const ax=p.x/GROUND_SCALE+halfWidth,ay=halfHeight-p.z/GROUND_SCALE,dx=(q.x-p.x)/GROUND_SCALE,dy=-(q.z-p.z)/GROUND_SCALE;
    if(kind!=='sea'&&onRoad.coversLeg(ax,ay,ax+dx,ay+dy)&&dryRoadLeg(ax,ay,ax+dx,ay+dy))return length/(cell*GROUND_SCALE*roadFactor);
    for(let k=0;k<=n;k++){
      const t=k/n,gx=ax+dx*t,gy=ay+dy*t,water=waterFactor(gx,gy);
      if(water<=0)return Infinity;
      const marsh=kind!=='sea'&&terrainCells[Math.floor(gy/cell)*cols+Math.floor(gx/cell)]==='沼地'?marshSpeed:1;
      const factor=shortest?1:(kind!=='sea'&&onRoad(gx,gy)?roadFactor:marsh)*water;if(factor<=0)return Infinity;
      sum+=(k===0||k===n?.5:1)/factor;
    }
    if(kind!=='sea'&&!groundDryLeg(p.x,p.z,q.x,q.z))return Infinity;
    return length/(cell*GROUND_SCALE)*sum/n;
  }
  // 全区間が最大速度なら直線はコスト下限そのもの。巨大な盤でもA*を起動しない。
  // legは細い川・浅瀬・橋・沼地も従来と同じ間隔で検査し、減速や遮断があれば通常探索へ戻る。
  const direct=leg(from,to),lower=Math.hypot(to.x-from.x,to.z-from.z)/(cell*GROUND_SCALE*maxFactor);
  if(Number.isFinite(direct)&&Math.abs(direct-lower)<=1e-9*Math.max(1,lower)){
    const endPoint=to.clone();endPoint.y=groundHeight(endPoint.x,endPoint.z);const points=[from.clone(),endPoint],curve=new THREE.LineCurve3(points[0],points[1]),L=curve.getLength();
    return {bridgeRevision:groundBridgeRevision,cost:direct,curve,points,atIndex:1,L,s:0,pts:[endPoint.clone()],at:[L]};
  }
  const dist=new Float64Array(cols*rows).fill(Infinity),prev=new Int32Array(cols*rows).fill(-1),heap=[];
  const profileKey=JSON.stringify([kind==='sea',dryOnly,marshSpeed,rules.movement.river[kind]??0,roadFactor,straight,bridgesOnly,shortest]);
  let profile=gridCache.profiles.get(profileKey);
  if(!profile){profile={edgeCosts:new Float64Array(cols*rows*4).fill(NaN),centerWater:new Float64Array(cols*rows).fill(NaN),centers:new Map()};gridCache.profiles.set(profileKey,profile);}
  const {edgeCosts,centerWater}=profile;
  const centerPass=(x,y)=>{const i=y*cols+x;let value=centerWater[i];if(Number.isNaN(value))centerWater[i]=value=waterFactor((x+.5)*cell,(y+.5)*cell,i);return value>0;};
  const centerCache=profile.centers,center=i=>{if(!centerCache.has(i))centerCache.set(i,centers(i));return centerCache.get(i);};
  // 最大速度で割った距離を下限にし、道路のある盤でも過大評価しない。
  // 短距離の分配では、端のセル中心による回り込み一つ分だけ余裕を取る。
  const searchLimit=maxKm/cell+2;
  function push(i,v){const priority=v+Math.hypot(i%cols-end%cols,Math.floor(i/cols)-Math.floor(end/cols))/maxFactor;if(priority>searchLimit)return;let k=heap.length;heap.push([i,v,priority]);while(k){let p=(k-1)>>1;if(heap[p][2]<=priority)break;heap[k]=heap[p];k=p;}heap[k]=[i,v,priority];}
  function pop(){const out=heap[0],last=heap.pop();if(heap.length){let k=0;while(k*2+1<heap.length){let c=k*2+1;if(c+1<heap.length&&heap[c+1][2]<heap[c][2])c++;if(heap[c][2]>=last[2])break;heap[k]=heap[c];k=c;}heap[k]=last;}return out;}
  // セル内の端点を中心へ結ぶ部分も、通れない川岸をまたがない。
  const first=leg(from,center(start));if(!Number.isFinite(first)||!Number.isFinite(leg(center(end),to)))return null;
  dist[start]=first;push(start,first);let reached=false;
  while(heap.length){
    const [i,cost]=pop();if(cost!==dist[i])continue;if(i===end){reached=true;break;}
    const x=i%cols,y=Math.floor(i/cols),p=center(i);
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
      const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=cols||yy>=rows)continue;
      // 斜めでも通行不可セルの角をすり抜けない。
      if(dx&&dy&&(!centerPass(x+dx,y)||!centerPass(x,y+dy)))continue;
      const j=yy*cols+xx,key=Math.min(i,j)*4+(dy===0?0:dx===0?1:dx*dy>0?2:3);
      let edge=edgeCosts[key];if(Number.isNaN(edge))edgeCosts[key]=edge=leg(p,center(j));
      const n=cost+edge;
      if(n<dist[j]){dist[j]=n;prev[j]=i;push(j,n);}
    }
  }
  if(!reached)return null;
  const ids=[];for(let i=end;i!==start;i=prev[i])ids.push(i);ids.reverse();
  const raw=[from.clone(),center(start),...ids.map(center),groundPoint(...b)];
  const costs=[0];for(let i=1;i<raw.length;i++)costs.push(costs[i-1]+leg(raw[i-1],raw[i]));
  // 沼地・渡河の時間を増やさない見通しのよい近道だけを採る。
  const simple=[raw[0]];
  for(let i=0;i<raw.length-1;){
    let j=raw.length-1;while(j>i+1&&leg(raw[i],raw[j])>costs[j]-costs[i]+1e-6)j--;
    if(raw[i].distanceToSquared(raw[j])>1e-10)simple.push(raw[j]);i=j;
  }
  // 曲がり角を短い二次曲線で丸める。通行不能なら元の角を残す。
  const rounded=[simple[0]];
  for(let i=1;i<simple.length-1;i++){
    const p=simple[i],before=simple[i-1],after=simple[i+1];
    const radius=Math.min(cell*GROUND_SCALE/2,p.distanceTo(before)/4,p.distanceTo(after)/4);
    const a=p.clone().lerp(before,radius/p.distanceTo(before)),b=p.clone().lerp(after,radius/p.distanceTo(after));
    const arc=new THREE.QuadraticBezierCurve3(a,p,b).getPoints(8);
    if(arc.slice(1).every((q,k)=>Number.isFinite(leg(arc[k],q))))rounded.push(...arc);
    else rounded.push(p);
  }
  if(simple.length>1)rounded.push(simple[simple.length-1]);
  // 地形の起伏も拾い、経路の線が地面へ潜らないようにする。
  function polyline(list){
    const points=[list[0]];
    for(let i=1;i<list.length;i++){
      const p=list[i-1],q=list[i],n=Math.max(1,Math.ceil(p.distanceTo(q)/(cell*GROUND_SCALE/2)));
      for(let k=1;k<=n;k++){const v=p.clone().lerp(q,k/n);v.y=kind==='sea'?0:groundHeight(v.x,v.z);points.push(v);}
    }
    if(points.length===1)points.push(points[0].clone());
    let cost=0;for(let i=1;i<points.length;i++)cost+=leg(points[i-1],points[i]);
    return {points,cost};
  }
  /* 検査点の位置は区切り方で変わる。角丸・近道のあとに区切り直すと、橋の端の角などで水へかかる区間が出ることがある。
     その線は渡さず、角丸なし → 格子のままの順に戻す（2026-11-14、戦車が工兵の橋の脇で止まる不具合） */
  let line=polyline(rounded);
  for(const list of [simple,raw]){if(Number.isFinite(line.cost))break;const other=polyline(list);if(Number.isFinite(other.cost))line=other;}
  const {points,cost}=line,curve=new THREE.CurvePath();
  for(let i=1;i<points.length;i++)curve.add(new THREE.LineCurve3(points[i-1],points[i]));
  const L=curve.getLength();
  // 近道・角丸で橋への迂回時間も縮む。格子上では渡河が速かった場合も、
  // 同じ兵科で橋・浅瀬だけを使う候補を整形し、最終的な移動時間で比べる。
  if(!Number.isFinite(cost))return null;
  if(!shortest&&!dryOnly&&kind!=='sea'&&rules.movement.river[kind]>0&&points.some(p=>riverFactor(groundMapX(p.x),groundMapY(p.z))<1)){
    const detour=groundPath(from,to,kind,true,straight);
    if(detour&&detour.cost<cost)return detour;
  }
  return {bridgeRevision:groundBridgeRevision,cost,curve,points,atIndex:1,L,s:0,pts:[points[points.length-1]],at:[L]};
}
// 地形の迂回点とユーザーの経由地を分け、矢印と実移動には同じ経路を使う。straight は groundPath と同じ（橋が変わって引き直すときも保つ）
function groundMovePath(from,waypoints,kind,straight=false){
  const points=[from.clone()],pts=[],at=[],curve=new THREE.CurvePath();let cost=0,length=0;
  for(let dest of waypoints){
    const x=groundMapX(dest.x),y=groundMapY(dest.z);
    if(kind!=='air'&&kind!=='sea'&&groundInside(x,y,groundData().display.board)&&groundStandingWater(x,y)){
      dest=groundNearestLand(dest,kind);
      if(!dest)return null;
    }
    const leg=groundPath(points[points.length-1],dest,kind,false,straight);if(!leg)return null;
    for(const p of leg.points.slice(1)){
      const prev=points[points.length-1];length+=Math.hypot(p.x-prev.x,p.z-prev.z);
      curve.add(new THREE.LineCurve3(prev,p));points.push(p);
    }
    pts.push(points[points.length-1].clone());at.push(length);cost+=leg.cost||0;
  }
  return {bridgeRevision:groundBridgeRevision,cost,curve,points,atIndex:1,L:curve.getLength(),s:0,pts,at,...(straight?{straight}:{})};
}
/* 進撃（共有命令の実行）の組は、まだ進撃中の生きている地上の隊のうち、いちばん遅い隊の今の速さで進む（ユーザー決定 2026-11-14）。
   航空は数えない。地形・道路の速さの倍率は各隊の足元で今までどおり掛かる */
function groundAdvanceSpeed(f){
  const g=f.order?.groundAdvance,own=speedOf(f);if(!g?.units)return own;
  let slowest=own;for(const u of g.units)if(u!==f&&u.alive&&u.order?.groundAdvance===g&&groundMoveKind(u)!=='air')slowest=Math.min(slowest,speedOf(u));
  return slowest*(f.order.groundAdvancePace??1); // 前線が向きを変える進撃は、内側の隊ほど遅い（ground-plan.js groundFrontRoutes）
}
function groundRebuildMovePath(f,p,kind){
  const remaining=p.pts?.filter((_,i)=>p.at[i]>p.s+1e-8);
  const updated=groundMovePath(f.pos,remaining?.length?remaining:[p.points.at(-1)],kind,p.straight);
  if(updated){
    f.order.path=updated;
    if(f.order.type==='move')f.order.dest=updated.points.at(-1).clone();
  }
  return updated;
}
function groundFollow(f,dt,front){
  if(f.groundYielding&&groundSupplyActive())return false;
  let p=f.order.path;
  if(p&&p.bridgeRevision!==undefined&&groundMoveKind(f)!=='air'&&p.bridgeRevision!==groundBridgeRevision){
    if(p.blockedRevision===groundBridgeRevision)return false;
    const updated=groundRebuildMovePath(f,p,groundMoveKind(f));
    if(!updated){p.blockedRevision=groundBridgeRevision;return false;}
    f.order.path=p=updated;
  }
  if(!p)return true;
  let remaining=groundAdvanceSpeed(f)*dt;
  const kind=groundMoveKind(f),gap=groundData().meta.cellKm*GROUND_SCALE/4;
  const rearGap=front?.length?groundSupplyRules().rearGapKm*GROUND_SCALE:0;
  while(remaining>0&&p.atIndex<p.points.length){
    const target=p.points[p.atIndex],dx=target.x-f.pos.x,dz=target.z-f.pos.z,dist=Math.hypot(dx,dz);
    let limit=dist;
    if(rearGap&&dist>1e-8){
      let ahead=-Infinity;
      for(const t of front)ahead=Math.max(ahead,((t.pos.x-f.pos.x)*dx+(t.pos.z-f.pos.z)*dz)/dist);
      limit=Math.max(0,Math.min(dist,ahead-rearGap));
      if(limit===0)return false;
    }
    let factor=groundFactor(f.pos.x,f.pos.z,kind);
    // 検査点の間の細い水際は、次の通れる点まで進む。前列との間隔を越える場合は手前で止まる。
    if(factor<=0&&kind!=='sea')factor=groundFactor(target.x,target.z,kind);
    if(factor<=0)return false;
    let amount=Math.min(limit,remaining*factor);
    if(kind!=='air'&&kind!=='sea'&&dist>1e-8&&
       !groundDryLeg(f.pos.x,f.pos.z,f.pos.x+dx/dist*amount,f.pos.z+dz/dist*amount)){
      // 後退などで経路の線から外れた場合は、現在地から陸の経路を引き直す。
      if(p.waterBlockedX!==f.pos.x||p.waterBlockedZ!==f.pos.z){
        if(!groundRebuildMovePath(f,p,kind)){p.waterBlockedX=f.pos.x;p.waterBlockedZ=f.pos.z;}
      }
      return false;
    }
    if(kind!=='sea'&&dist>1e-8&&amount<dist){
      const wet=a=>groundFactor(f.pos.x+dx/dist*a,f.pos.z+dz/dist*a,kind)<=0;
      if(wet(amount)){
        let through=amount;
        while(through<limit&&through<amount+gap&&wet(through))through=Math.min(limit,through+gap/8);
        if(!wet(through)&&groundDryLeg(f.pos.x,f.pos.z,f.pos.x+dx/dist*through,f.pos.z+dz/dist*through))amount=through;
        else{
          let back=amount;
          while(back>0&&wet(back))back=Math.max(0,back-gap/8);
          amount=back;
          if(amount<=1e-8)return false;
        }
      }
    }
    if(kind==='sea'&&dist>1e-8&&!groundSeaLeg(f.pos,new THREE.Vector3(f.pos.x+dx/dist*amount,0,f.pos.z+dz/dist*amount)))return false;
    if(dist>1e-8){
      const before=f.pos.clone();
      f.pos.x+=dx/dist*amount;f.pos.z+=dz/dist*amount;
      f.heading.set(dx/dist,0,dz/dist);f.march.copy(f.heading);
      groundSupplyMoved(f,before,f.pos);
    }
    f.pos.y=groundUnitHeight(f);remaining-=amount/factor;p.s+=amount;
    if(dist-amount<1e-6)p.atIndex++;else break;
  }
  return p.atIndex>=p.points.length;
}
