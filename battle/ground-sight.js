/* 地上専用の視線と共有視界。宇宙の canSee は変えない。 */
let groundTerritorySight=null;
let groundSightHeightSource=null;
let groundSightHeights=null, groundFog=null, groundSightBuildingSource=null, groundSightBuildingBins=new Map();
let groundSightRayCache=null, groundNonAirSightSamples=null, groundNonAirSightCache=null;
function groundSightRules(){ return groundRuleSet().sight; }
function groundHeightCacheReset(){ groundSightHeights=null;groundSightHeightSource=null;groundTerritorySight=null;groundSightRayCache=null;groundNonAirSightSamples=null;groundNonAirSightCache=null; }
function groundSightReset(){ groundHeightCacheReset(); groundFog=null; groundSightBuildingSource=null; }
// 描画と同じ格子原点・間隔・対角線（三角形 a,b,d / b,c,d）。
function groundSightGrid(){
  const dimensions=groundDimensions(),d=dimensions.data,source=groundSightHeightSource;
  if(!source||source.dimensions!==dimensions||source.height!==d.height||source.terrain!==d.terrain||source.cells!==d.terrain.cells||source.analytic!==groundHeight){
    groundHeightCacheReset();
    groundSightHeightSource={dimensions,height:d.height,terrain:d.terrain,cells:d.terrain.cells,analytic:groundHeight};
    groundSightHeights=new Float64Array(dimensions.mesh.verticesX*dimensions.mesh.verticesZ);groundSightHeights.fill(NaN);
  }
  return dimensions.mesh;
}
function groundSightVertex(index,x,z){
  let h=groundSightHeights[index];
  if(Number.isNaN(h)){h=groundHeight(x,z);groundSightHeights[index]=h;}
  return h;
}
function groundSightHeight(x,z,g=groundSightGrid()){
  const gx=(x-g.originX)/g.stepX,gz=(z-g.originZ)/g.stepZ;
  if(gx<0||gx>g.segmentsX||gz<0||gz>g.segmentsZ)return groundHeight(x,z);
  const ix=Math.min(g.segmentsX-1,Math.floor(gx)),iz=Math.min(g.segmentsZ-1,Math.floor(gz)),tx=gx-ix,tz=gz-iz;
  const x0=g.originX+ix*g.stepX,z0=g.originZ+iz*g.stepZ,i=iz*g.verticesX+ix;
  if(tx+tz<=1)return groundSightVertex(i,x0,z0)*(1-tx-tz)+groundSightVertex(i+1,x0+g.stepX,z0)*tx+groundSightVertex(i+g.verticesX,x0,z0+g.stepZ)*tz;
  return groundSightVertex(i+g.verticesX+1,x0+g.stepX,z0+g.stepZ)*(tx+tz-1)+groundSightVertex(i+g.verticesX,x0,z0+g.stepZ)*(1-tx)+groundSightVertex(i+1,x0+g.stepX,z0)*(1-tz);
}
/* 射線の早道（2026-12-04。結果は1点ずつ調べるのと同じ）: 格子を8×8升の区画に分け、区画の頂点の最高の高さを覚える。
   射線のひと続きの検査点が、通る区画の最高点より上にあれば、その検査点は地面に遮られない（面の高さは三角形の頂点の高さを超えない）。 */
const GROUND_SIGHT_BLOCK=8,GROUND_SIGHT_CHUNK=12;
let groundSightBlocks=null;
const groundSightHeightBase=groundSightHeight;
function groundSightBlockMax(g,c0,c1,r0,r1){
  // c,r: 升の番号。範囲は呼ぶ側で1升広げてある
  const B=GROUND_SIGHT_BLOCK,bx=Math.ceil(g.segmentsX/B),bz=Math.ceil(g.segmentsZ/B);
  if(!groundSightBlocks||groundSightBlocks.heights!==groundSightHeights){groundSightBlocks={heights:groundSightHeights,max:new Float64Array(bx*bz).fill(NaN)};}
  const M=groundSightBlocks.max;let top=-Infinity;
  for(let z=Math.max(0,Math.floor(r0/B));z<=Math.min(bz-1,Math.floor(r1/B));z++)for(let x=Math.max(0,Math.floor(c0/B));x<=Math.min(bx-1,Math.floor(c1/B));x++){
    const k=z*bx+x;let v=M[k];
    if(Number.isNaN(v)){
      v=-Infinity;
      for(let iz=z*B;iz<=Math.min(g.segmentsZ,z*B+B);iz++)for(let ix=x*B;ix<=Math.min(g.segmentsX,x*B+B);ix++)
        v=Math.max(v,groundSightVertex(iz*g.verticesX+ix,g.originX+ix*g.stepX,g.originZ+iz*g.stepZ));
      M[k]=v;
    }
    if(v>top)top=v;
  }
  return top;
}
// 検査点 i0..i1（t=i/n）のどれかが地面（＋lift）より低い可能性があれば true。false なら1点ずつ調べなくてよい。
function groundSightChunkMayHit(g,ax,az,ay,dx,dz,dy,i0,i1,n,lift){
  // 高さの関数が差し替えられている（テストの丘など）ときは、区画の最高点が当てにならないので1点ずつ
  if(groundSightHeight!==groundSightHeightBase)return true;
  const t0=i0/n,t1=i1/n,x0=ax+dx*t0,x1=ax+dx*t1,z0=az+dz*t0,z1=az+dz*t1;
  const gx0=(Math.min(x0,x1)-g.originX)/g.stepX,gx1=(Math.max(x0,x1)-g.originX)/g.stepX,gz0=(Math.min(z0,z1)-g.originZ)/g.stepZ,gz1=(Math.max(z0,z1)-g.originZ)/g.stepZ;
  // 格子の外を通るときは、1点ずつ（格子の外は解析の高さを使う）
  if(!(gx0>=0&&gx1<=g.segmentsX&&gz0>=0&&gz1<=g.segmentsZ))return true;
  const low=Math.min(ay+dy*t0,ay+dy*t1),top=groundSightBlockMax(g,Math.floor(gx0)-1,Math.floor(gx1)+1,Math.floor(gz0)-1,Math.floor(gz1)+1);
  return !(low>top+lift+1e-9*(1+Math.abs(top)+Math.abs(lift)));
}
// 高度切り替え中の索敵も、射撃と同じく到着までは元の段を使う。
function groundEye(f){
  if(f.groundKind==='drone')return {x:f.pos.x,z:f.pos.z,y:f.pos.y};
  return {x:f.pos.x,z:f.pos.z,y:groundHeight(f.pos.x,f.pos.z)+groundBandHeight(f.band)+groundSightRules().eyeHeight};
}
// 夜と天候で視界が縮む（battle/ground-weather.js、ユーザー決定 2026-12-09）
const groundSightWeather=f=>typeof groundWeatherSight==='function'?groundWeatherSight(f):1;
function groundSightRange(f){
  if(f.groundConvoy)return 0;
  if(f.groundKind==='drone')return groundRuleSet().combat.drone.sightKm*GROUND_SCALE*groundSightWeather(f);
  const r=groundSightRules(), base=r[f.groundKind]??r.basic;
  return base*(1+r.heightGain*Math.min(1,Math.max(0,groundHeight(f.pos.x,f.pos.z))/r.heightForMax))*groundSightWeather(f);
}
// 木を4戦闘単位の区画に分けて、その点の近くの木だけを調べる（広い演習場で木が数千本あるため）
let groundForestSource=null,groundForestBins=null;
function groundInForest(x,z){
  if(groundForestSource!==groundForests||groundForestBins.n!==groundForests.length){
    groundForestSource=groundForests;groundForestBins=new Map();groundForestBins.n=groundForests.length;
    for(const p of groundForests)for(let gz=Math.floor((p.z-p.r)/4);gz<=Math.floor((p.z+p.r)/4);gz++)for(let gx=Math.floor((p.x-p.r)/4);gx<=Math.floor((p.x+p.r)/4);gx++){
      const key=gx*65536+gz;if(!groundForestBins.has(key))groundForestBins.set(key,[]);groundForestBins.get(key).push(p);
    }
  }
  const list=groundForestBins.get(Math.floor(x/4)*65536+Math.floor(z/4));
  if(list)for(const p of list)if(Math.hypot(x-p.x,z-p.z)<=p.r)return true;
  return false;
}
function groundConcealment(f){
  const r=groundSightRules(),base=r.concealment?.[f.groundKind]??1;
  return base*((f.band||'ground')==='ground'&&!groundWasFlying(f)&&groundInForest(f.pos.x,f.pos.z)?r.forest:1);
}
// 線分と建物の箱の交差。薄い建物もサンプリングの間から透視しない。
function groundBuildingBlocks(a,b,box){
  let lo=0,hi=1;
  for(let axis=0;axis<3;axis++){
    const start=axis===0?a.x:axis===1?a.y:a.z,end=axis===0?b.x:axis===1?b.y:b.z;
    const min=axis===0?box.minX:axis===1?box.bottom:box.minZ,max=axis===0?box.maxX:axis===1?box.top:box.maxZ,delta=end-start;
    if(Math.abs(delta)<1e-9){if(start<min||start>max)return false;continue;}
    let enter=(min-start)/delta,leave=(max-start)/delta;
    if(enter>leave){const swap=enter;enter=leave;leave=swap;}
    lo=Math.max(lo,enter);hi=Math.min(hi,leave);if(lo>hi)return false;
  }
  return hi>0&&lo<1;
}
// 立っている建物の中（平面で箱の内側）。中の隊は外が見え、外からも見える（立てこもる。ユーザー決定 2026-11-14）。
function groundInsideBuilding(p,box){ return p.x>=box.minX&&p.x<=box.maxX&&p.z>=box.minZ&&p.z<=box.maxZ; }
// 建物配列の参照が変わったときだけ町の凸包を作り直す。
let groundTownSource=null,groundTownCache=[];
function groundTownZones(){
  if(groundTownSource===groundBuildings)return groundTownCache;
  groundTownSource=groundBuildings;const groups=new Map(),margin=groundRuleSet().combat.townMargin;
  for(const b of groundBuildings)if(b.settlement!=null){if(!groups.has(b.settlement))groups.set(b.settlement,[]);groups.get(b.settlement).push(b);}
  groundTownCache=[];
  for(const [settlement,boxes] of groups){
    const points=[],heights=[];
    for(const b of boxes){const c=Math.cos(b.ang),s=Math.sin(b.ang);heights.push(b.top-b.bottom);
      for(const i of [-1,1])for(const j of [-1,1]){const x=b.x+i*b.w/2*c+j*b.d/2*s,z=b.z-i*b.w/2*s+j*b.d/2*c;
        for(let k=0;k<8;k++)points.push([x+margin*Math.cos(k*Math.PI/4),z+margin*Math.sin(k*Math.PI/4)]);}}
    points.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    const cross=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
    const half=ps=>{const h=[];for(const p of ps){while(h.length>1&&cross(h[h.length-2],h[h.length-1],p)<=0)h.pop();h.push(p);}return h;};
    const lower=half(points),upper=half([...points].reverse());lower.pop();upper.pop();const hull=lower.concat(upper);
    const edges=hull.map((p,i)=>{
      const q=hull[(i+1)%hull.length];
      return {x:p[0],z:p[1],dx:q[0]-p[0],dz:q[1]-p[1]};
    });
    heights.sort((a,b)=>a-b);const roof=(heights[(heights.length-1)>>1]+heights[heights.length>>1])/2;
    groundTownCache.push({settlement,hull,edges,roof,minX:Math.min(...hull.map(p=>p[0])),maxX:Math.max(...hull.map(p=>p[0])),minZ:Math.min(...hull.map(p=>p[1])),maxZ:Math.max(...hull.map(p=>p[1]))});
  }
  return groundTownCache;
}
function groundInsideTown(p,t){
  if(p.x<t.minX||p.x>t.maxX||p.z<t.minZ||p.z>t.maxZ)return false;
  for(const e of t.edges)if(!(e.dx*(p.z-e.z)-e.dz*(p.x-e.x)>=-1e-9))return false;
  return true;
}
// Cyrus–Beck: 凸包の内側へ入る・出る線分の位置。
function groundTownInterval(a,b,t){
  if(Math.max(a.x,b.x)<t.minX||Math.min(a.x,b.x)>t.maxX||Math.max(a.z,b.z)<t.minZ||Math.min(a.z,b.z)>t.maxZ)return null;
  let lo=0,hi=1;const dx=b.x-a.x,dz=b.z-a.z;
  for(const e of t.edges){const v=e.dx*(a.z-e.z)-e.dz*(a.x-e.x),d=e.dx*dz-e.dz*dx;
    if(Math.abs(d)<1e-12){if(v<0)return null;}else if(d>0)lo=Math.max(lo,-v/d);else hi=Math.min(hi,-v/d);if(lo>hi)return null;}
  return [lo,hi];
}
function groundTownHit(a,b,t,firstBlockedOnly=false){
  const range=groundTownInterval(a,b,t);if(!range)return null;
  const [lo,hi]=range,dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,grid=groundSightGrid();
  const n=Math.max(1,Math.ceil(Math.hypot(dx,dz)*(hi-lo)/.1));
  const {x,y,z}=a,roof=t.roof;
  for(let i=0;i<=n;i++){
    // 区画の最高点＋屋根より上を通るひと続きは飛ばす（u は lo..hi を n 等分）
    if(i%GROUND_SIGHT_CHUNK===0){const i1=Math.min(n,i+GROUND_SIGHT_CHUNK-1);
      if(!groundSightChunkMayHit(grid,x+dx*lo,z+dz*lo,y+dy*lo,dx*(hi-lo),dz*(hi-lo),dy*(hi-lo),i,i1,n,roof)){i=i1;continue;}}
    const u=lo+(hi-lo)*i/n;
    if(y+dy*u<groundSightHeight(x+dx*u,z+dz*u,grid)+roof){
      if(!i||firstBlockedOnly)return u;
      // 屋根より低くなった位置を、最初の検出区間内で詰める。
      let left=lo+(hi-lo)*(i-1)/n,right=u;
      for(let j=0;j<24;j++){const mid=(left+right)/2;if(y+dy*mid<groundSightHeight(x+dx*mid,z+dz*mid,grid)+roof)right=mid;else left=mid;}
      return right;
    }}
  return null;
}
function groundBuildingsBlock(a,b){
  for(const town of groundTownZones())if(!groundInsideTown(a,town)&&!groundInsideTown(b,town)&&groundTownHit(a,b,town,true)!==null)return true;
  // 建物を4戦闘単位の区画に分け、線分の範囲外の町を調べない。
  if(groundSightBuildingSource!==groundBuildings){
    groundSightBuildingSource=groundBuildings;groundSightBuildingBins=new Map();
    for(const box of groundBuildings)if(box.settlement==null)for(let z=Math.floor(box.minZ/4);z<=Math.floor(box.maxZ/4);z++)for(let x=Math.floor(box.minX/4);x<=Math.floor(box.maxX/4);x++){
      const key=x+','+z;if(!groundSightBuildingBins.has(key))groundSightBuildingBins.set(key,[]);groundSightBuildingBins.get(key).push(box);
    }
  }
  if(!groundSightBuildingBins.size)return false;
  const minX=Math.floor(Math.min(a.x,b.x)/4),maxX=Math.floor(Math.max(a.x,b.x)/4),minZ=Math.floor(Math.min(a.z,b.z)/4),maxZ=Math.floor(Math.max(a.z,b.z)/4);
  for(let z=minZ;z<=maxZ;z++)for(let x=minX;x<=maxX;x++){
    const boxes=groundSightBuildingBins.get(x+','+z);
    if(boxes)for(const box of boxes)if(!groundInsideBuilding(a,box)&&!groundInsideBuilding(b,box)&&groundBuildingBlocks(a,b,box))return true;
  }
  return false;
}
function groundClearLine(a,b){
  if(groundBuildingsBlock(a,b))return false;
  if(typeof groundCloudBlocksLine==='function'&&groundCloudBlocksLine(a,b))return false; // 雲の層をまたぐ視線（battle/ground-weather.js）
  const dx=b.x-a.x,dz=b.z-a.z,dy=b.y-a.y,n=Math.ceil(Math.hypot(dx,dz)/groundSightRules().rayStep);
  if(n<=1)return true;
  const grid=groundSightGrid();
  for(let i0=1;i0<n;i0+=GROUND_SIGHT_CHUNK){
    const i1=Math.min(n-1,i0+GROUND_SIGHT_CHUNK-1);
    if(!groundSightChunkMayHit(grid,a.x,a.z,a.y,dx,dz,dy,i0,i1,n,0))continue;
    for(let i=i0;i<=i1;i++){
      const t=i/n;
      if(groundSightHeight(a.x+dx*t,a.z+dz*t,grid)>a.y+dy*t)return false;
    }
  }
  return true;
}
function groundLineOfSight(f,t){ return groundClearLine(groundEye(f),groundEye(t)); }
// 同じ地形で端点が同じ視線だけを再利用する。観測記録と発見時刻は毎回更新する。
function groundSightPairLine(f,t,source,target){
  const a=source.eye??=groundEye(f),b=target.eye??=groundEye(t);
  if(!source.rays)return groundClearLine(a,b);
  const previous=source.rays.get(t);
  if(previous&&previous.ax===a.x&&previous.ay===a.y&&previous.az===a.z&&previous.bx===b.x&&previous.by===b.y&&previous.bz===b.z)return previous.clear;
  const clear=groundClearLine(a,b);
  source.rays.set(t,{ax:a.x,ay:a.y,az:a.z,bx:b.x,by:b.y,bz:b.z,clear});
  return clear;
}
function groundAirSightPoints(f){
  if(!groundAirSquad(f))return [groundEye(f)];
  return groundBodyPositions(f).positions.filter((p,i)=>f.bodies[i].alive);
}
function groundCanSee(f,t,source={},target={}){
  if(groundAbsent(f)||groundAbsent(t))return false;
  if(!f.alive||!t.alive||f.embarked||t.embarked||f.team===t.team)return false;
  const support=t.groundKind==='supportAircraft';
  const airborne=support&&(source.airObserver??=groundFlyingAircraft(f)||groundWasFlying(f)||f.groundKind==='drone');
  if(support&&!airborne&&f.groundKind!=='mobileAA')return false;
  const range=(airborne?groundSightRules().highSupportTarget:(source.range??=groundSightRange(f)))*(target.concealment??=groundConcealment(t));
  if(!(source.air??=groundAirSquad(f))&&!(target.air??=groundAirSquad(t))){
    return groundDistanceTo(f,t)<=range&&groundSightPairLine(f,t,source,target);
  }
  const limit=range+(source.reach??=groundBodyReach(groundBodyPositions(f)))+(target.reach??=groundBodyReach(groundBodyPositions(t)));
  if(groundDistanceTo(f,t)>limit)return false;
  const targets=target.points??=groundAirSightPoints(t);
  return (source.points??=groundAirSightPoints(f)).some(a=>targets.some(b=>Math.hypot(a.x-b.x,a.z-b.z)<=range&&groundClearLine(a,b)));
}
// 占領した拠点も、その周り（site、仮に5km）を見る（ユーザー決定 2026-11-15）。中立の拠点は誰の目にもならない。
// 拠点の目は町の屋上（いちばん高い建物の上）に置く。地面の高さだと、まわりの建物にすべての向きを遮られる（2026-11-16）
let groundSiteRoofSource=null,groundSiteRoofs=new Map();
function groundSiteRoof(s){
  const list=typeof groundBuildings==='undefined'?[]:groundBuildings;
  if(groundSiteRoofSource!==list){groundSiteRoofSource=list;groundSiteRoofs=new Map();}
  if(!groundSiteRoofs.has(s)){const R=2*GROUND_SCALE;let top=-Infinity;for(const b of list)if(Math.hypot((b.minX+b.maxX)/2-s.pos.x,(b.minZ+b.maxZ)/2-s.pos.z)<=R)top=Math.max(top,b.top);groundSiteRoofs.set(s,top);}
  return groundSiteRoofs.get(s);
}
function groundSiteObservers(team){
  const r=groundSightRules();
  return (typeof groundSites==='undefined'?[]:groundSites).filter(s=>s.owner===team).map(s=>({source:s,eye:{x:s.pos.x,z:s.pos.z,y:Math.max(groundSightHeight(s.pos.x,s.pos.z),groundSiteRoof(s))+r.eyeHeight},range:r.site*groundSightWeather(null)}));
}
function groundSiteSees(observers,t,target={}){
  if(!observers.length||t.groundKind==='supportAircraft'||groundAbsent(t)||!t.alive||t.embarked)return false;
  const eyes=target.points??=groundAirSightPoints(t),range=target.concealment??=groundConcealment(t);
  return observers.some(o=>eyes.some(eye=>Math.hypot(eye.x-o.eye.x,eye.z-o.eye.z)<=o.range*range&&groundClearLine(o.eye,eye)));
}
function groundSeenBy(team,t){ return !!(t.groundVisible&&t.groundVisible[team]); }
// 地点の観測も⑤の距離・地形遮蔽を共有する。敵部隊の有無や射手の直線遮蔽とは独立。
function groundPointSeenBy(team,p){
  const target={x:p.x,z:p.z,y:groundSightHeight(p.x,p.z)+groundSightRules().eyeHeight};
  return fleets.some(f=>f.team===team&&f.alive&&!f.embarked&&!groundAbsent(f)&&Math.hypot(p.x-f.pos.x,p.z-f.pos.z)<=groundSightRange(f)&&groundClearLine(groundEye(f),target))
    ||groundSiteObservers(team).some(o=>Math.hypot(p.x-o.eye.x,p.z-o.eye.z)<=o.range&&groundClearLine(o.eye,target));
}
// 道路の所有者は現在見える地点でだけ更新する。自軍の占領は命令の結果として既知。
// 拠点の持ち主は、中立でなければ視界の外でも分かる（ユーザー決定 2026-11-15）。進みと競合は見えるときだけ。
const GROUND_TERRITORY_SAMPLE_SEC=.24;
function groundRememberTerritory(throttle=false){
  const net=groundSupplyActive()?groundSupplyNet:null;
  const previous=groundTerritorySight,same=previous?.sites===groundSites&&previous.net===net;
  if(throttle&&same&&gameSec>=previous.at&&gameSec+1e-8<previous.at+GROUND_TERRITORY_SAMPLE_SEC)return;
  const observers=fleets.filter(f=>f.team===0&&f.alive&&!f.embarked&&!groundAbsent(f)).map(f=>({eye:groundEye(f),range:groundSightRange(f)})).concat(groundSiteObservers(0));
  const key=(typeof groundCloudKey==='function'?groundCloudKey():'')+observers.map(o=>`${o.eye.x},${o.eye.y},${o.eye.z},${o.range}`).join('|')+'/'+groundSites.map(s=>`${s.owner}:${s.contested}:${s.progress}:${s.capturingTeam}:${s.leading}`).join('|')+'/'+(net?.edges.map(e=>`${e.owner}:${e.contested}:${e.progress}:${e.capturingTeam}`).join('|')||'');
  // 同じ観測位置と所有状態で、移動前後・描画ごとに視線を引き直さない。
  if(same&&previous.key===key){previous.at=gameSec;return;}
  groundTerritorySight={sites:groundSites,net,key,at:gameSec};
  const remember=(s,p)=>{
    let eye;
    s.observed=s.owner===0||observers.some(o=>Math.hypot(p.x-o.eye.x,p.z-o.eye.z)<=o.range&&groundClearLine(o.eye,eye??={x:p.x,z:p.z,y:groundSightHeight(p.x,p.z)+groundSightRules().eyeHeight}));
    if(s.observed){s.knownOwner=s.owner;s.knownContested=s.contested;s.knownProgress=s.progress?.slice();s.knownCapturingTeam=s.capturingTeam??null;s.knownLeading=s.leading??null;}
    else if(s.knownOwner===undefined){s.knownOwner=null;s.knownContested=false;}
  };
  for(const s of groundSites){remember(s,s.pos);s.knownOwner=s.owner;}
  if(net)for(const e of net.edges){
    if(e.circle)continue;
    remember(e,groundPoint(e.x,e.y));
  }
}
function groundUpdateSight(watchContact=false){
  if(!op.ground)return;
  const observers=[[],[]],sight=new Map(),sites=[groundSiteObservers(0),groundSiteObservers(1)];
  // 位置が動かない1回の更新の中だけ、索敵距離・目の高さ・隠蔽を共有する。
  if(watchContact){
    // 地形・遮蔽・視界規則や判定関数を差し替えた場合は、前ステップの射線を捨てる。
    groundSightGrid();
    const c=groundSightRayCache,rules=groundSightRules();
    if(!c||c.buildings!==groundBuildings||c.rules!==rules||c.clear!==groundClearLine||c.height!==groundSightHeight){
      groundSightRayCache={buildings:groundBuildings,rules,clear:groundClearLine,height:groundSightHeight,units:new WeakMap()};
    }
  }
  for(const f of fleets)if(f.alive&&!f.embarked&&!groundAbsent(f)){
    const state={unit:f,air:groundAirSquad(f)};
    if(watchContact&&!state.air){
      const rays=groundSightRayCache.units;
      if(!rays.has(f))rays.set(f,new WeakMap());
      state.rays=rays.get(f);
    }
    sight.set(f,state);
    if(!f.groundConvoy)observers[f.team].push(state);
  }
  const npc=op.npc&&!op.groundDrill;
  for(const t of fleets){
    t.groundVisible??=[false,false];t.groundVisible[0]=t.groundVisible[1]=false;
    t.groundContacts??=[null,null];
    const state=sight.get(t),enemy=1-t.team;
    if(state){
      t.groundVisible[t.team]=true;
      t.groundVisible[enemy]=observers[enemy].some(source=>{
        const f=source.unit;
        if(!source.air&&!state.air&&t.groundKind!=='supportAircraft'){
          const limit=(source.range??=groundSightRange(f))*(state.concealment??=groundConcealment(t));
          if(Math.abs(f.pos.x-t.pos.x)>limit||Math.abs(f.pos.z-t.pos.z)>limit)return false;
        }
        return groundCanSee(f,t,source,state);
      })||groundSiteSees(sites[enemy],t,state);
      const contact={pos:t.pos.clone(),at:gameSec,yaw:groundAirTarget(t)&&t.heading?Math.atan2(t.heading.x,t.heading.z):undefined,
        ...(npc?{power:npcGroundPower(t),role:window.WOS_DATA.npc.roles.ground[t.groundKind]||'line',kind:t.groundKind}:{})};
      t.groundContacts[t.team]=contact;
      if(t.groundVisible[enemy])t.groundContacts[enemy]=contact;
    }
    // seen は宇宙と同じ「相手に発見されている」。表示は青から見た赤だけを隠す。
    t.seen=t.groundVisible[enemy];
    if(t.seen){
      t.everSeen=true;
      if(t.team===1){
        t.lastSeenPos=t.pos.clone();
        t.lastSeenAt=gameSec;
        if(t.force&&typeof groundForceMarkSeen==='function')groundForceMarkSeen(t.force);
      }
    }
    if(watchContact&&!groundFirstContact&&t.team===1&&t.seen){groundFirstContact=true;}
    const contact=t.groundContacts[enemy];
    t.lastPos=contact?contact.pos.clone():null;t.lostAt=contact?contact.at:-1e9;
  }
  if(!watchContact)groundRememberTerritory();
}
const GROUND_FOG_VIEW_SCALE=4;
const groundFogViewScale=()=>(typeof WOS_LIGHT!=='undefined'&&WOS_LIGHT)?2:GROUND_FOG_VIEW_SCALE;
function groundSightInit(){
  const d=groundData(),r=groundRuleSet().sight,canvas=document.createElement('canvas');
  canvas.width=Math.ceil(d.meta.widthKm*GROUND_SCALE/r.fogStep);canvas.height=Math.ceil(d.meta.heightKm*GROUND_SCALE/r.fogStep);
  // 見える・見えないは 0.5 km の升で決まり、そのまま貼ると境目が階段になる。4倍に引き伸ばし、升1つ分ほどぼかして貼る（ユーザー決定 2026-12-03）。
  const view=document.createElement('canvas'),viewScale=groundFogViewScale();view.width=canvas.width*viewScale;view.height=canvas.height*viewScale;
  const lightFog=typeof WOS_LIGHT!=='undefined'&&WOS_LIGHT,meshGrid=groundDimensions().mesh;
  const fogSegX=lightFog?Math.max(1,Math.ceil(meshGrid.segmentsX/4)):meshGrid.segmentsX,fogSegZ=lightFog?Math.max(1,Math.ceil(meshGrid.segmentsZ/4)):meshGrid.segmentsZ;
  const texture=new THREE.CanvasTexture(view),geo=new THREE.PlaneGeometry(d.meta.widthKm,d.meta.heightKm,fogSegX,fogSegZ);
  geo.rotateX(-Math.PI/2);const p=geo.attributes.position;
  for(let i=0;i<p.count;i++)p.setY(i,groundElevation(groundMapX(p.getX(i)*GROUND_SCALE),groundMapY(p.getZ(i)*GROUND_SCALE))/GROUND_SCALE+.04);
  const mesh=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,side:THREE.DoubleSide}));
  mesh.renderOrder=3;groundBoard.add(mesh);
  const ctx=canvas.getContext('2d');
  groundFog={canvas,view,viewCtx:view.getContext('2d'),texture,ctx,pixels:ctx.createImageData(canvas.width,canvas.height),next:-Infinity};
}
function groundFogSamples(d,width,height){
  const mapX=Array.from({length:width},(_,px)=>(px+.5)/width*d.meta.widthKm);
  const mapY=Array.from({length:height},(_,py)=>(1-(py+.5)/height)*d.meta.heightKm);
  const x=mapX.map(groundWorldX),z=mapY.map(groundWorldZ),board=new Uint8Array(width*height);
  for(let py=0;py<height;py++)for(let px=0;px<width;px++)board[py*width+px]=+groundInside(mapX[px],mapY[py],d.display.board);
  const eyeHeights=new Float64Array(board.length);eyeHeights.fill(NaN);
  return {x,z,board,eyeHeights,rays:new WeakMap()};
}
function groundFogDraw(force=false){
  const fog=groundFog;if(!fog||!force&&gameSec<fog.next)return;
  const d=groundData(),r=groundRuleSet().sight,{width,height}=fog.canvas,raw=fog.pixels.data;
  // Union of visibility. Reuse the stationary site rays first so moving observers
  // need fewer rays into areas already revealed.
  const observers=groundSiteObservers(0);
  for(const f of fleets)if(f.alive&&f.team===0&&!f.embarked&&!f.groundConvoy&&!groundAbsent(f))
    observers.push({source:f,eye:groundEye(f),range:groundSightRange(f)});
  groundSightGrid();
  const last=fog.last;
  fog.next=gameSec+r.fogEvery;
  // 停止した観測点・地形が同じなら、前の霧の画像をそのまま使う。
  // 効き目のある雲が動いたら、雲より上の目（高高度の機体）の霧は描き直す
  const cloud=typeof groundCloudKey==='function'?groundCloudKey():'',above=o=>!!cloud&&groundCloudAbove(o.eye);
  const sameTerrain=!force&&last?.height===groundSightHeightSource&&last.buildings===groundBuildings&&last.rules===r&&
    last.sampleHeight===groundSightHeight&&last.line===groundClearLine&&last.board===d.display.board&&(last.cloud===cloud||!observers.some(above));
  if(sameTerrain&&last.observers.length===observers.length&&observers.every(({eye,range},i)=>{
      const old=last.observers[i];
      return range===old.range&&eye.x===old.eye.x&&eye.y===old.eye.y&&eye.z===old.eye.z;
    }))return;
  fog.last={height:groundSightHeightSource,buildings:groundBuildings,rules:r,observers,sampleHeight:groundSightHeight,line:groundClearLine,board:d.display.board,cloud};
  if(!sameTerrain||!fog.samples)fog.samples=groundFogSamples(d,width,height);
  const {x,z,board,eyeHeights,rays}=fog.samples;
  for(let i=0;i<board.length;i++)raw[i*4+3]=board[i]*r.fogAlpha;
  const pixelX=worldX=>groundMapX(worldX)*width/d.meta.widthKm-.5;
  const pixelY=worldZ=>(1-groundMapY(worldZ)/d.meta.heightKm)*height-.5;
  // 観測点ごとに届く矩形だけを走査する。円の境界・遮蔽の判定は従来と同じ。
  for(const {source,eye,range} of observers){
    if(range<0||!Number.isFinite(range))continue;
    let view=source&&rays.get(source),memo;const ck=above({eye})?cloud:'';
    if(view&&view.x===eye.x&&view.y===eye.y&&view.z===eye.z&&view.range===range&&view.cloud===ck)memo=view.memo??=new Uint8Array(board.length);
    else if(source)rays.set(source,{...eye,range,cloud:ck});
    const left=Math.max(0,Math.floor(pixelX(eye.x-range))),right=Math.min(width-1,Math.ceil(pixelX(eye.x+range)));
    const top=Math.max(0,Math.floor(pixelY(eye.z-range))),bottom=Math.min(height-1,Math.ceil(pixelY(eye.z+range)));
    const range2=range*range;
    for(let py=top;py<=bottom;py++){
      const dz=z[py]-eye.z,dz2=dz*dz;
      for(let px=left;px<=right;px++){
        const i=py*width+px,k=i*4+3;
        if(!raw[k])continue;
        const dx=x[px]-eye.x;
        if(dx*dx+dz2>range2)continue;
        let sight=memo?.[i];
        if(!sight){
          const y=Number.isNaN(eyeHeights[i])?(eyeHeights[i]=groundSightHeight(x[px],z[py])+r.eyeHeight):eyeHeights[i];
          sight=groundClearLine(eye,{x:x[px],z:z[py],y})?2:1;
          if(memo)memo[i]=sight;
        }
        if(sight===2)raw[k]=0;
      }
    }
  }
  fog.ctx.putImageData(fog.pixels,0,0);
  const v=fog.viewCtx;v.clearRect(0,0,fog.view.width,fog.view.height);v.filter=`blur(${groundFogViewScale()*.6}px)`;v.imageSmoothingEnabled=true;
  v.drawImage(fog.canvas,0,0,fog.view.width,fog.view.height);v.filter='none';fog.texture.needsUpdate=true;
}
// 航空機以外の味方（地上・海上部隊と占領拠点）の視界の縁（見えている升と見えていない升の境）が通る航空区画を返す。
function groundNonAirSightEdges(team){
  if(typeof groundAirSectorGrid!=='function')return {sectors:new Map(),hasVisible:false,hasHidden:false};
  const d=groundData(),r=groundSightRules(),grid=groundAirSectorGrid();
  const width=Math.ceil(d.meta.widthKm*GROUND_SCALE/r.fogStep),height=Math.ceil(d.meta.heightKm*GROUND_SCALE/r.fogStep);
  groundSightGrid();
  const cached=groundNonAirSightCache?.[team];
  if(cached&&cached.at===gameSec&&cached.height===groundSightHeightSource&&cached.buildings===groundBuildings&&
     cached.rules===r&&cached.sampleHeight===groundSightHeight&&cached.line===groundClearLine&&
     cached.board===d.display?.board&&cached.sectorKm===grid.km)return cached.result;
  let s=groundNonAirSightSamples;
  if(!s||s.height!==groundSightHeightSource||s.boardData!==d.display?.board||s.width!==width||s.heightPx!==height||s.sectorKm!==grid.km){
    const mapX=Array.from({length:width},(_,px)=>(px+.5)/width*d.meta.widthKm);
    const mapY=Array.from({length:height},(_,py)=>(1-(py+.5)/height)*d.meta.heightKm);
    const x=mapX.map(groundWorldX),z=mapY.map(groundWorldZ),board=new Uint8Array(width*height),sectorKeys=new Array(width*height);
    const poly=d.display?.board;
    for(let py=0;py<height;py++){
      const row=Math.min(grid.rows-1,Math.floor(mapY[py]/grid.km));
      for(let px=0;px<width;px++){
        const i=py*width+px;
        board[i]=poly?+groundInside(mapX[px],mapY[py],poly):1;
        const col=Math.min(grid.cols-1,Math.floor(mapX[px]/grid.km));
        sectorKeys[i]=groundAirSectorKey(col,row);
      }
    }
    const eyeHeights=new Float64Array(board.length);eyeHeights.fill(NaN);
    s=groundNonAirSightSamples={height:groundSightHeightSource,boardData:poly,width,heightPx:height,sectorKm:grid.km,
      x,z,board,sectorKeys,eyeHeights,vis:new Uint8Array(board.length)};
  }
  const {x,z,board,sectorKeys,eyeHeights,vis}=s;
  vis.fill(0);
  const observers=groundSiteObservers(team);
  for(const f of fleets){
    if(f.alive&&f.team===team&&!f.embarked&&!f.groundConvoy&&!groundAbsent(f)&&!groundFlyingAircraft(f))
      observers.push({eye:groundEye(f),range:groundSightRange(f)});
  }
  const pixelX=worldX=>groundMapX(worldX)*width/d.meta.widthKm-.5;
  const pixelY=worldZ=>(1-groundMapY(worldZ)/d.meta.heightKm)*height-.5;
  for(const {eye,range} of observers){
    if(!(range>0)||!Number.isFinite(range))continue;
    const left=Math.max(0,Math.floor(pixelX(eye.x-range))),right=Math.min(width-1,Math.ceil(pixelX(eye.x+range)));
    const top=Math.max(0,Math.floor(pixelY(eye.z-range))),bottom=Math.min(height-1,Math.ceil(pixelY(eye.z+range)));
    const range2=range*range;
    for(let py=top;py<=bottom;py++){
      const dz=z[py]-eye.z,dz2=dz*dz;
      for(let px=left;px<=right;px++){
        const i=py*width+px;
        if(!board[i]||vis[i])continue;
        const dx=x[px]-eye.x;
        if(dx*dx+dz2>range2)continue;
        const y=Number.isNaN(eyeHeights[i])?(eyeHeights[i]=groundSightHeight(x[px],z[py])+r.eyeHeight):eyeHeights[i];
        if(groundClearLine(eye,{x:x[px],z:z[py],y}))vis[i]=1;
      }
    }
  }
  const sectors=new Map();
  let hasVisible=false,hasHidden=false;
  for(let py=0;py<height;py++)for(let px=0;px<width;px++){
    const i=py*width+px;
    if(!board[i])continue;
    if(!vis[i]){hasHidden=true;continue;}
    hasVisible=true;
    const edge=(px>0&&board[i-1]&&!vis[i-1])||(px+1<width&&board[i+1]&&!vis[i+1])||
      (py>0&&board[i-width]&&!vis[i-width])||(py+1<height&&board[i+width]&&!vis[i+width]);
    if(!edge)continue;
    const key=sectorKeys[i];
    let entry=sectors.get(key);
    if(!entry){entry={count:0,sumX:0,sumZ:0};sectors.set(key,entry);}
    entry.count++;entry.sumX+=x[px];entry.sumZ+=z[py];
  }
  const result={sectors,hasVisible,hasHidden};
  groundNonAirSightCache??=[null,null];
  groundNonAirSightCache[team]={at:gameSec,height:groundSightHeightSource,buildings:groundBuildings,rules:r,
    sampleHeight:groundSightHeight,line:groundClearLine,board:d.display?.board,sectorKm:grid.km,result};
  return result;
}
