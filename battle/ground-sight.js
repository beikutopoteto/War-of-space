/* 地上専用の視線と共有視界。宇宙の canSee は変えない。 */
let groundTerritorySight=null;
let groundSightHeightSource=null;
let groundSightHeights=null, groundFog=null, groundSightBuildingSource=null, groundSightBuildingBins=new Map();
let groundSightRayCache=null, groundNonAirSightSamples=null, groundNonAirSightCache=null;
function groundSightRules(){ return groundRuleSet().sight; }
function groundHeightCacheReset(){ groundSightHeights=null;groundSightHeightSource=null;groundTerritorySight=null;groundSightRayCache=null;groundSightLastSnap=null;groundNonAirSightSamples=null;groundNonAirSightCache=null; }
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
  const hSrc=groundSightHeightSource;
  let hc=f._sightHCache;
  if(!hc||hc.src!==hSrc||hc.x!==f.pos.x||hc.z!==f.pos.z){
    hc=f._sightHCache={src:hSrc,x:f.pos.x,z:f.pos.z,h:groundHeight(f.pos.x,f.pos.z)};
  }
  return {x:f.pos.x,z:f.pos.z,y:hc.h+groundBandHeight(f.band)+groundSightRules().eyeHeight};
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
function groundLineOfSight(f,t){
  const a=groundEye(f),b=groundEye(t);
  const c=groundSightRayCache,cloud=typeof groundCloudKey==='function'?groundCloudKey():'';
  if(c&&c.buildings===groundBuildings&&c.rules===groundSightRules()&&c.clear===groundClearLine&&c.height===groundSightHeight&&c.cloud===cloud){
    let rays=c.units.get(f);
    if(rays){
      const prev=rays.get(t);
      if(prev&&prev.ax===a.x&&prev.ay===a.y&&prev.az===a.z&&prev.bx===b.x&&prev.by===b.y&&prev.bz===b.z)return prev.clear;
    }else{
      rays=new WeakMap();c.units.set(f,rays);
    }
    const clear=groundClearLine(a,b);
    rays.set(t,{ax:a.x,ay:a.y,az:a.z,bx:b.x,by:b.y,bz:b.z,clear});
    return clear;
  }
  return groundClearLine(a,b);
}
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
  const r=groundSightRules(),range=r.site*groundSightWeather(null),sites=typeof groundSites==='undefined'?[]:groundSites,out=[];
  for(let i=0;i<sites.length;i++){
    const s=sites[i];
    if(s.owner!==team)continue;
    let eye=s._sightEye;
    if(!eye||eye.src!==groundSightHeightSource||eye.b!==groundBuildings||eye.eh!==r.eyeHeight||eye.x!==s.pos.x||eye.z!==s.pos.z){
      eye={src:groundSightHeightSource,b:groundBuildings,eh:r.eyeHeight,x:s.pos.x,z:s.pos.z,y:Math.max(groundSightHeight(s.pos.x,s.pos.z),groundSiteRoof(s))+r.eyeHeight};
      s._sightEye=eye;
    }
    out.push({source:s,eye,range});
  }
  return out;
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
const GROUND_SIGHT_OBS_CELL=16,GROUND_SIGHT_OBS_INV=1/GROUND_SIGHT_OBS_CELL;
let groundSightLastSnap=null;
function groundUpdateSight(watchContact=false){
  if(!op.ground)return;
  const rules=groundSightRules();
  if(watchContact){
    // 地形・遮蔽・視界規則や判定関数を差し替えた場合は、前ステップの射線を捨てる。
    groundSightGrid();
    const cloud=typeof groundCloudKey==='function'?groundCloudKey():'';
    const c=groundSightRayCache;
    if(!c||c.buildings!==groundBuildings||c.rules!==rules||c.clear!==groundClearLine||c.height!==groundSightHeight||c.cloud!==cloud){
      groundSightRayCache={buildings:groundBuildings,rules,clear:groundClearLine,height:groundSightHeight,cloud,units:new WeakMap()};
      groundSightLastSnap=null;
    }
    // 前回の watchContact 更新から全隊の位置・状態・拠点所有・天候・地形が変わっていなければ視界判定を再利用する。
    const snap=groundSightLastSnap;
    const siteList=typeof groundSites==='undefined'?[]:groundSites;
    const wSight=typeof groundWeatherNow==='function'?groundWeatherNow().sight:null;
    const w0=wSight?wSight[0]:groundSightWeather(null),w1=wSight?wSight[1]:w0;
    const npc=!!(op.npc&&!op.groundDrill);
    let unchanged=!!snap&&snap.buildings===groundBuildings&&snap.hSrc===groundSightHeightSource&&snap.rules===rules&&
      snap.clear===groundClearLine&&snap.height===groundSightHeight&&snap.w0===w0&&snap.w1===w1&&snap.cloud===cloud&&snap.npc===npc&&
      snap.fleetsLen===fleets.length&&snap.sitesLen===siteList.length;
    if(unchanged){
      for(let i=0;i<siteList.length;i++){
        const s=siteList[i],so=snap.sites[i];
        if(so.s!==s||so.owner!==s.owner||so.x!==s.pos.x||so.z!==s.pos.z){unchanged=false;break;}
      }
    }
    if(unchanged){
      for(let i=0;i<fleets.length;i++){
        const f=fleets[i],u=snap.units[i];
        const active=f.alive&&!f.embarked&&!groundAbsent(f);
        if(u.f!==f||u.active!==active){unchanged=false;break;}
        if(active){
          const air=groundAirSquad(f);
          if(u.x!==f.pos.x||u.y!==f.pos.y||u.z!==f.pos.z||u.band!==f.band||u.team!==f.team||u.air!==air){unchanged=false;break;}
          if(air){
            const ab=f.groundAirSquad?.bodies,ub=u.airPos;
            if(!ab||!ub||ab.length*4!==ub.length){unchanged=false;break;}
            for(let j=0;j<ab.length;j++){
              const b=ab[j],o=j*4;
              if(ub[o]!==b.pos.x||ub[o+1]!==b.pos.y||ub[o+2]!==b.pos.z||ub[o+3]!==(b.alive?1:0)){unchanged=false;break;}
            }
            if(!unchanged)break;
          }
        }
      }
    }
    if(unchanged){
      const hasForceMarkSeen=typeof groundForceMarkSeen==='function';
      for(let i=0;i<fleets.length;i++){
        const t=fleets[i],enemy=1-t.team,gv=t.groundVisible,gc=t.groundContacts;
        if(snap.units[i].active){
          const yaw=groundAirTarget(t)&&t.heading?Math.atan2(t.heading.x,t.heading.z):undefined;
          if(gc[t.team]){gc[t.team].at=gameSec;gc[t.team].yaw=yaw;if(npc)gc[t.team].power=npcGroundPower(t);}
          if(gv[enemy]&&gc[enemy]){gc[enemy].at=gameSec;gc[enemy].yaw=yaw;if(npc)gc[enemy].power=gc[t.team].power;}
        }
        t.seen=gv[enemy];
        if(t.seen){
          t.everSeen=true;
          if(t.team===1){
            if(t.lastSeenPos)t.lastSeenPos.copy(t.pos);else t.lastSeenPos=t.pos.clone();
            t.lastSeenAt=gameSec;
            if(t.force&&hasForceMarkSeen)groundForceMarkSeen(t.force);
          }
        }
        if(!groundFirstContact&&t.team===1&&t.seen)groundFirstContact=true;
        const contact=gc[enemy];
        if(contact){
          if(t.lastPos)t.lastPos.copy(contact.pos);else t.lastPos=contact.pos.clone();
          t.lostAt=contact.at;
        }else{t.lastPos=null;t.lostAt=-1e9;}
      }
      return;
    }
  }else{
    groundSightLastSnap=null;
  }
  const observers=[[],[]],groundObs=[[],[]],airObservers=[[],[]];
  const sight=new Map(),sites=[groundSiteObservers(0),groundSiteObservers(1)];
  const rayUnits=watchContact?groundSightRayCache.units:null;
  const hSrc=groundSightHeightSource,eyeH=rules.eyeHeight;
  for(let i=0;i<fleets.length;i++){
    const f=fleets[i];
    if(!f.alive||f.embarked||groundAbsent(f))continue;
    const air=groundAirSquad(f);
    let rays=null;
    if(watchContact&&!air){
      rays=rayUnits.get(f);
      if(!rays){rays=new WeakMap();rayUnits.set(f,rays);}
    }
    const state={unit:f,air,rays,x:f.pos.x,z:f.pos.z};
    // 同じ位置・同じ地形なら groundHeight の再計算を省く
    if(f.groundKind!=='drone'){
      let hc=f._sightHCache;
      if(!hc||hc.src!==hSrc||hc.x!==f.pos.x||hc.z!==f.pos.z){
        const gh=groundHeight(f.pos.x,f.pos.z);
        hc=f._sightHCache={src:hSrc,x:f.pos.x,z:f.pos.z,h:gh};
      }
      state.gh=hc.h;
      state.eye={x:f.pos.x,z:f.pos.z,y:hc.h+groundBandHeight(f.band)+eyeH};
    }
    sight.set(f,state);
    if(!f.groundConvoy){
      const tm=f.team;
      observers[tm].push(state);
      if(air){
        airObservers[tm].push(state);
      }else{
        const w=groundSightWeather(f);
        state.range=f.groundKind==='drone'?groundRuleSet().combat.drone.sightKm*GROUND_SCALE*w
          :(rules[f.groundKind]??rules.basic)*(1+rules.heightGain*Math.min(1,Math.max(0,state.gh)/rules.heightForMax))*w;
        groundObs[tm].push(state);
      }
    }
  }
  const npc=op.npc&&!op.groundDrill;
  const npcRoles=npc?window.WOS_DATA.npc.roles.ground:null;
  const hasForceMarkSeen=typeof groundForceMarkSeen==='function';
  for(let i=0;i<fleets.length;i++){
    const t=fleets[i];
    let gv=t.groundVisible;if(!gv){gv=t.groundVisible=[false,false];}
    const enemy=1-t.team,wasVisible=gv[enemy];
    gv[0]=gv[1]=false;
    let gc=t.groundContacts;if(!gc){gc=t.groundContacts=[null,null];}
    const state=sight.get(t);
    if(state){
      gv[t.team]=true;
      let visible=false;
      if(!state.air&&t.groundKind!=='supportAircraft'){
        const conceal=state.concealment??=groundConcealment(t);
        const tx=state.x,tz=state.z,gObs=groundObs[enemy];
        for(let k=0;k<gObs.length;k++){
          const source=gObs[k],limit=source.range*conceal;
          const dx=source.x-tx;if(dx>limit||dx<-limit)continue;
          const dz=source.z-tz;if(dz>limit||dz<-limit)continue;
          if(dx*dx+dz*dz<=limit*limit&&groundSightPairLine(source.unit,t,source,state)){visible=true;break;}
        }
        if(!visible){
          const aObs=airObservers[enemy];
          for(let k=0;k<aObs.length;k++){
            if(groundCanSee(aObs[k].unit,t,aObs[k],state)){visible=true;break;}
          }
        }
      }else{
        const obs=observers[enemy];
        for(let k=0;k<obs.length;k++){
          if(groundCanSee(obs[k].unit,t,obs[k],state)){visible=true;break;}
        }
      }
      if(!visible)visible=groundSiteSees(sites[enemy],t,state);
      gv[enemy]=visible;
      let ownC=t._sightOwnContact;
      if(!ownC){ownC=t._sightOwnContact={pos:t.pos.clone(),at:gameSec,yaw:undefined};}
      else ownC.pos.copy(t.pos);
      ownC.at=gameSec;
      ownC.yaw=groundAirTarget(t)&&t.heading?Math.atan2(t.heading.x,t.heading.z):undefined;
      if(npc){ownC.power=npcGroundPower(t);ownC.role=npcRoles[t.groundKind]||'line';ownC.kind=t.groundKind;}
      gc[t.team]=ownC;
      if(visible){
        let enemyC=wasVisible&&gc[enemy]===t._sightEnemyContact?t._sightEnemyContact:null;
        if(!enemyC){enemyC=t._sightEnemyContact={pos:t.pos.clone(),at:gameSec,yaw:ownC.yaw};}
        else enemyC.pos.copy(t.pos);
        enemyC.at=gameSec;enemyC.yaw=ownC.yaw;
        if(npc){enemyC.power=ownC.power;enemyC.role=ownC.role;enemyC.kind=ownC.kind;}
        gc[enemy]=enemyC;
      }
    }
    // seen は宇宙と同じ「相手に発見されている」。表示は青から見た赤だけを隠す。
    t.seen=gv[enemy];
    if(t.seen){
      t.everSeen=true;
      if(t.team===1){
        if(t.lastSeenPos)t.lastSeenPos.copy(t.pos);else t.lastSeenPos=t.pos.clone();
        t.lastSeenAt=gameSec;
        if(t.force&&hasForceMarkSeen)groundForceMarkSeen(t.force);
      }
    }
    if(watchContact&&!groundFirstContact&&t.team===1&&t.seen){groundFirstContact=true;}
    const contact=gc[enemy];
    if(contact){
      if(t.lastPos)t.lastPos.copy(contact.pos);else t.lastPos=contact.pos.clone();
      t.lostAt=contact.at;
    }else{
      t.lastPos=null;t.lostAt=-1e9;
    }
  }
  if(!watchContact)groundRememberTerritory();
  else{
    const siteList=typeof groundSites==='undefined'?[]:groundSites;
    let snap=groundSightLastSnap;
    if(!snap)snap=groundSightLastSnap={units:[],sites:[]};
    snap.buildings=groundBuildings;snap.hSrc=groundSightHeightSource;snap.rules=rules;
    snap.clear=groundClearLine;snap.height=groundSightHeight;
    const wSight=typeof groundWeatherNow==='function'?groundWeatherNow().sight:null;
    snap.w0=wSight?wSight[0]:groundSightWeather(null);snap.w1=wSight?wSight[1]:snap.w0;snap.cloud=typeof groundCloudKey==='function'?groundCloudKey():'';
    snap.npc=!!npc;snap.fleetsLen=fleets.length;snap.sitesLen=siteList.length;
    snap.sites.length=siteList.length;
    for(let i=0;i<siteList.length;i++){
      const s=siteList[i];let so=snap.sites[i];
      if(!so)so=snap.sites[i]={};
      so.s=s;so.owner=s.owner;so.x=s.pos.x;so.z=s.pos.z;
    }
    snap.units.length=fleets.length;
    for(let i=0;i<fleets.length;i++){
      const f=fleets[i],st=sight.get(f);let u=snap.units[i];
      if(!u)u=snap.units[i]={};
      u.f=f;u.active=!!st;
      if(st){
        u.x=f.pos.x;u.y=f.pos.y;u.z=f.pos.z;u.band=f.band;u.team=f.team;u.air=st.air;
        if(st.air){
          const ab=f.groundAirSquad?.bodies;
          if(ab){
            let ub=u.airPos;if(!ub||ub.length!==ab.length*4)ub=u.airPos=new Float64Array(ab.length*4);
            for(let j=0;j<ab.length;j++){const b=ab[j],o=j*4;ub[o]=b.pos.x;ub[o+1]=b.pos.y;ub[o+2]=b.pos.z;ub[o+3]=b.alive?1:0;}
          }else u.airPos=null;
        }
      }
    }
  }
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
