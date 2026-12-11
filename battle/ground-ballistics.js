/* 地上専用の弾道。通常scriptとして読み込み、依存するglobalsは呼出し時だけ読む。
   全て仮設定。敵・視界・命令・散布・groundStrikeInRangeは読まない（再帰を避ける）。 */
const GROUND_BALLISTIC_PROFILE=Object.freeze({gravity:9.81,physicalSecondsPerGameSecond:10,
  muzzleHeightM:2,preferredAngle:Math.PI/4,maxMuzzle:900,rocketMaxMuzzle:1000,directSpeed:1500});
// 仮: 同じ発射元と目標の隊の射線判定（通る・通らない）を使い回す時間（ゲーム秒）と移動上限（m）。完全静止の組だけ長く使う。
const GROUND_BALLISTIC_PAIR_TTL_SEC=.25,GROUND_BALLISTIC_PAIR_STATIC_TTL_SEC=1.0,GROUND_BALLISTIC_PAIR_MOVE_M=10;
let groundBallisticCache=new WeakMap(),groundBallisticPairCache=new WeakMap(),groundBallisticBuildingIndex=null;
function groundBallisticReset(){groundBallisticCache=new WeakMap();groundBallisticPairCache=new WeakMap();groundBallisticBuildingIndex=null;}
function groundBallisticSameScene(a,b){
  return !!a&&!!b&&a.data===b.data&&a.terrain===b.terrain&&a.heightSpec===b.heightSpec&&a.cells===b.cells&&
    a.height===b.height&&a.heights===b.heights&&a.buildings===b.buildings&&a.board===b.board&&
    a.analyticHeight===b.analyticHeight&&a.grid===b.grid&&a.e===b.e&&a.scale===b.scale;
}
function groundBallisticFinite(p){return !!p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z);}
function groundBallisticFail(reason){return {clear:false,reason,origin:null,target:null,impact:null,duration:0,physicalDuration:0,velocityMeters:null,collision:null};}
// 非誘導の落下予測。入力・出力はm、時間は物理秒。段階7の投下位置ソルバーは別。
function groundFreeFall(originMeters,velocityMeters,physicalSeconds){
  if(!groundBallisticFinite(originMeters)||!groundBallisticFinite(velocityMeters)||!Number.isFinite(physicalSeconds)||physicalSeconds<0)return null;
  return new THREE.Vector3(originMeters.x+velocityMeters.x*physicalSeconds,
    originMeters.y+velocityMeters.y*physicalSeconds-GROUND_BALLISTIC_PROFILE.gravity*physicalSeconds*physicalSeconds/2,
    originMeters.z+velocityMeters.z*physicalSeconds);
}
function groundBallisticScene(){
  if(typeof op==='undefined'||!op.ground||typeof WOS_TERRAIN==='undefined'||typeof groundSightHeight!=='function')return null;
  const data=groundData(),grid=groundSightGrid(),scale=typeof GROUND_SCALE==='number'?GROUND_SCALE:NaN,e=data?.meta?.elevationExaggeration;
  if(!data||!(scale>0)||!Number.isFinite(scale)||!(e>0)||!Number.isFinite(e))return null;
  return {data,grid,scale,e,m:1000/scale,height:groundSightHeight,buildings:typeof groundBuildings==='undefined'?[]:groundBuildings,
    terrain:data.terrain,heightSpec:data.height,cells:data.terrain?.cells,heights:typeof groundSightHeights==='undefined'?null:groundSightHeights,
    board:typeof groundBoard==='undefined'?null:groundBoard,
    analyticHeight:typeof groundHeight==='function'?groundHeight:null};
}
function groundBallisticTerrain(scene,x,z){return scene.height(x,z)*scene.m/scene.e;}
// 仮の描画規約: 地表だけ既存の誇張。地表からのクリアランス・航空高度は誇張しない。
// worldY = terrainDisplay + (physicalY - terrainMeters) * GROUND_SCALE / 1000。
function groundBallisticWorld(scene,p){
  const x=p.x/scene.m,z=p.z/scene.m,h=scene.height(x,z);
  return new THREE.Vector3(x,h+(p.y-h*scene.m/scene.e)/scene.m,z);
}
function groundBallisticAt(solution,elapsedGameSec){
  if(!solution?.originMeters||!Number.isFinite(elapsedGameSec))return null;
  const end=solution.hitTime??solution.duration,t=Math.max(0,Math.min(end,elapsedGameSec));
  if(t===0)return solution.origin.clone();
  if(t>=end)return solution.impact.clone();
  const u=solution.duration>0?t/solution.duration:1;
  if(solution.mode!=='indirect')return solution.origin.clone().lerp(solution.target,u);
  const tau=t*solution.timeScale,p=groundFreeFall(solution.originMeters,solution.velocityMeters,tau);
  return groundBallisticWorld(solution.scene,p);
}
// 安定な二次方程式。正規化した飛翔時間uで使用する。
function groundBallisticRoots(a,b,c){
  if(Math.abs(a)<1e-12)return Math.abs(b)<1e-12?[]:[-c/b];
  let d=b*b-4*a*c;if(d< -1e-9)return [];d=Math.sqrt(Math.max(0,d));
  const q=-.5*(b+(b<0?-d:d));
  return q===0?[-b/(2*a)]:[q/a,c/q];
}
// 二次の高さが[min,max]へ入る最初のu。境界を全て分割するため薄い箱も抜けない。
function groundBallisticBand(a,b,c,lo,hi,min,max){
  const cuts=[lo,hi,...groundBallisticRoots(a,b,c-min),...(Number.isFinite(max)?groundBallisticRoots(a,b,c-max):[])];
  const sorted=cuts.filter(u=>Number.isFinite(u)&&u>=lo&&u<=hi).sort((x,y)=>x-y);
  const inside=u=>{const h=(a*u+b)*u+c;return h>=min-1e-7&&h<=max+1e-7;};
  for(let i=0;i<sorted.length;i++){
    const u=sorted[i];if(inside(u))return u;
    if(i+1<sorted.length&&inside((u+sorted[i+1])/2))return u;
  }
  return null;
}
// 水平slab。接線方向や幅の非常に小さい建物も連続時間で扱う。
function groundBallisticSlab(start,delta,min,max,interval){
  if(Math.abs(delta)<1e-12)return start>=min&&start<=max;
  let a=(min-start)/delta,b=(max-start)/delta;if(a>b)[a,b]=[b,a];
  interval[0]=Math.max(interval[0],a);interval[1]=Math.min(interval[1],b);return interval[0]<=interval[1];
}
// 格子線を横切る全てのu。地表は描画格子、建物indexは従来4 world区画。
function groundBallisticGridCuts(x,z,dx,dz,size=1,originX=0,originZ=0,stepZ=size){
  const cuts=[0,1];
  if(Math.abs(dx)>=1e-12){
    const low=dx>0?x:x+dx,high=dx>0?x+dx:x,inv=1/dx;
    for(let k=Math.floor((low-originX)/size)+1,v=originX+k*size;v<high;k++,v=originX+k*size){
      const u=(v-x)*inv;if(u>0&&u<1)cuts.push(u);
    }
  }
  if(Math.abs(dz)>=1e-12){
    const low=dz>0?z:z+dz,high=dz>0?z+dz:z,inv=1/dz;
    for(let k=Math.floor((low-originZ)/stepZ)+1,v=originZ+k*stepZ;v<high;k++,v=originZ+k*stepZ){
      const u=(v-z)*inv;if(u>0&&u<1)cuts.push(u);
    }
  }
  cuts.sort((a,b)=>a-b);
  let w=1;
  for(let i=1;i<cuts.length;i++)if(cuts[i]-cuts[w-1]>1e-12)cuts[w++]=cuts[i];
  cuts.length=w;
  return cuts;
}
function groundBallisticBuildings(scene){
  let index=groundBallisticBuildingIndex;
  if(index&&index.source===scene.buildings&&index.height===scene.height&&index.heights===scene.heights&&index.terrain===scene.terrain&&index.data===scene.data&&index.e===scene.e&&index.scale===scene.scale)return index;
  index={source:scene.buildings,height:scene.height,heights:scene.heights,terrain:scene.terrain,data:scene.data,e:scene.e,scale:scene.scale,bins:new Map(),nonTownBins:new Map(),maxTopM:-Infinity};
  for(const box of scene.buildings){
    if(!Number.isFinite(box.minX)||!Number.isFinite(box.maxX)||!Number.isFinite(box.minZ)||!Number.isFinite(box.maxZ)||!Number.isFinite(box.bottom)||!Number.isFinite(box.top)||box.minX>box.maxX||box.minZ>box.maxZ||box.bottom>box.top)continue;
    const x=(box.minX+box.maxX)/2,z=(box.minZ+box.maxZ)/2,h=scene.height(x,z);
    // 仮: 描画の箱を中心地点の地表へ固定し、地表から上下端までの差は誇張しない。
    // 物理の建物寸法は未定。こうして得た定数bottomM/topMのAABBとの交差は厳密。
    const topM=h*scene.m/scene.e+(box.top-h)*scene.m;
    if(topM>index.maxTopM)index.maxTopM=topM;
    const physical={box,bottomM:h*scene.m/scene.e+(box.bottom-h)*scene.m,topM};
    const nonTown=box.settlement==null;
    const z0=Math.floor(box.minZ/4),z1=Math.floor(box.maxZ/4),x0=Math.floor(box.minX/4),x1=Math.floor(box.maxX/4);
    for(let iz=z0;iz<=z1;iz++)for(let ix=x0;ix<=x1;ix++){
      const key=(ix+32768)*65536+(iz+32768);
      let list=index.bins.get(key);if(!list){list=[];index.bins.set(key,list);}list.push(physical);
      if(nonTown){let nlist=index.nonTownBins.get(key);if(!nlist){nlist=[];index.nonTownBins.set(key,nlist);}nlist.push(physical);}
    }
  }
  groundBallisticBuildingIndex=index;return index;
}
function groundBallisticTrace(s){
  const scene=s.scene,x=s.origin.x,z=s.origin.z,dx=s.target.x-x,dz=s.target.z-z,T=s.physicalDuration;
  const physical=s.mode==='indirect',a=physical?-GROUND_BALLISTIC_PROFILE.gravity*T*T/2:0,
    b=physical?s.velocityMeters.y*T:s.target.y-s.origin.y,c=physical?s.originMeters.y:s.origin.y;
  const endpointEpsilon=1e-9,lo=endpointEpsilon,hi=1-endpointEpsilon;
  let first=null,reason=null;
  const accept=(u,why)=>{if(u!==null&&u>=lo&&u<=hi&&(first===null||u<first)){first=u;reason=why;}};
  const hScale=physical?scene.m/scene.e:1,sceneHeight=scene.height;
  const g=scene.grid,invStepX=1/g.stepX,invStepZ=1/g.stepZ;
  const canBlockSkip=typeof groundSightBlockMax==='function'&&typeof groundSightHeightBase==='function'&&sceneHeight===groundSightHeightBase;
  // 曲射(a<0)で高さ上限 ceiling を超える中間の安全区間 (u1, u2) を返す。null なら省略なし。
  const highSkipSpan=ceiling=>{
    if(!(a<-1e-12)||!Number.isFinite(ceiling))return null;
    const cap=ceiling+1e-5*(1+Math.abs(ceiling)),disc=b*b-4*a*(c-cap);
    if(disc<=0)return null;
    const sq=Math.sqrt(disc),u1=(-b+sq)/(2*a),u2=(-b-sq)/(2*a);
    return u2>u1+1e-6&&u1<hi&&u2>lo?[Math.max(0,u1),Math.min(1,u2)]:null;
  };
  let skipTerrain=false,terrainSkip=null;
  if(canBlockSkip){
    const minWX=dx>=0?x:x+dx,maxWX=dx>=0?x+dx:x,minWZ=dz>=0?z:z+dz,maxWZ=dz>=0?z+dz:z;
    const gx0=(minWX-g.originX)*invStepX,gx1=(maxWX-g.originX)*invStepX;
    const gz0=(minWZ-g.originZ)*invStepZ,gz1=(maxWZ-g.originZ)*invStepZ;
    if(gx0>=0&&gx1<=g.segmentsX&&gz0>=0&&gz1<=g.segmentsZ){
      const top=groundSightBlockMax(g,Math.floor(gx0)-1,Math.floor(gx1)+1,Math.floor(gz0)-1,Math.floor(gz1)+1)*hScale;
      const yLo=(a*lo+b)*lo+c,yHi=(a*hi+b)*hi+c,minY=yLo<yHi?yLo:yHi;
      if(minY>top+1e-6*(1+Math.abs(top)))skipTerrain=true;
      else if(physical)terrainSkip=highSkipSpan(top);
    }
  }
  if(!skipTerrain){
    const den=dx*invStepX+dz*invStepZ,hasDiag=Math.abs(den)>1e-12;
    const baseCell=(x-g.originX)*invStepX+(z-g.originZ)*invStepZ;
    const traceTerrainRange=(uStart,uEnd)=>{
      if(uEnd<=uStart+1e-12||(first!==null&&uStart>first))return true;
      const sx=x+dx*uStart,sz=z+dz*uStart,sdx=dx*(uEnd-uStart),sdz=dz*(uEnd-uStart);
      const localCuts=groundBallisticGridCuts(sx,sz,sdx,sdz,g.stepX,g.originX,g.originZ,g.stepZ);
      const scale=uEnd-uStart,triangles=[];
      for(let i=1;i<localCuts.length;i++){
        const from=uStart+localCuts[i-1]*scale,to=uStart+localCuts[i]*scale;
        triangles.push(from);
        if(hasDiag){
          const mid=(from+to)*.5,ix=Math.floor((x+dx*mid-g.originX)*invStepX),iz=Math.floor((z+dz*mid-g.originZ)*invStepZ);
          const cross=(ix+iz+1-baseCell)/den;
          if(cross>from+1e-12&&cross<to-1e-12)triangles.push(cross);
        }
      }
      triangles.push(uEnd);
      const CHUNK=16;
      let prevH=NaN;
      for(let i=1;i<triangles.length;i++){
        if(first!==null&&triangles[i-1]>first)break;
        if(canBlockSkip&&(i-1)%CHUNK===0){
          const iEnd=i-1+CHUNK<triangles.length?i-1+CHUNK:triangles.length-1;
          const u0=triangles[i-1],u1=triangles[iEnd];
          const wx0=x+dx*u0,wx1=x+dx*u1,wz0=z+dz*u0,wz1=z+dz*u1;
          const gx0=((wx0<wx1?wx0:wx1)-g.originX)*invStepX,gx1=((wx0>wx1?wx0:wx1)-g.originX)*invStepX;
          const gz0=((wz0<wz1?wz0:wz1)-g.originZ)*invStepZ,gz1=((wz0>wz1?wz0:wz1)-g.originZ)*invStepZ;
          if(gx0>=0&&gx1<=g.segmentsX&&gz0>=0&&gz1<=g.segmentsZ){
            const y0=(a*u0+b)*u0+c,y1=(a*u1+b)*u1+c,minY=y0<y1?y0:y1;
            const top=groundSightBlockMax(g,Math.floor(gx0)-1,Math.floor(gx1)+1,Math.floor(gz0)-1,Math.floor(gz1)+1)*hScale;
            if(minY>top+1e-6*(1+Math.abs(top))){i=iEnd;prevH=NaN;continue;}
          }
        }
        const from=triangles[i-1],to=triangles[i];
        const h0=Number.isNaN(prevH)?sceneHeight(x+dx*from,z+dz*from)*hScale:prevH;
        if(!Number.isFinite(h0))return false;
        const h1=sceneHeight(x+dx*to,z+dz*to)*hScale;
        if(!Number.isFinite(h1))return false;
        prevH=h1;
        const left=from>lo?from:lo,right=to<hi?to:hi;
        // 放物線と各三角形平面の差。qa <= 0 で凹関数なので両端とも正なら区間内に根はない。
        if(left<=right){
          const slope=(h1-h0)/(to-from),qa=a,qb=b-slope,qc=c-h0+slope*from;
          const vLeft=(qa*left+qb)*left+qc,vRight=(qa*right+qb)*right+qc;
          if(vLeft<=1e-12||vRight<=1e-12){
            if(vLeft<-1e-7)accept(left,'terrain');
            const roots=groundBallisticRoots(qa,qb,qc);
            for(let r=0;r<roots.length;r++){const root=roots[r];if(root>=left&&root<=right)accept(root,'terrain');}
            if(vRight<-1e-7){const hit=groundBallisticBand(qa,qb,qc,left,right,-Infinity,0);accept(hit??right,'terrain');}
          }
        }
      }
      return true;
    };
    if(terrainSkip){
      if(!traceTerrainRange(0,terrainSkip[0])||!traceTerrainRange(terrainSkip[1],1))return {fraction:0,reason:'invalid-terrain'};
    }else{
      if(!traceTerrainRange(0,1))return {fraction:0,reason:'invalid-terrain'};
    }
  }
  const towns=groundTownZones();
  let sourceTowns=null;
  if(physical&&s.sourceGround){
    for(let i=0;i<towns.length;i++){
      if(groundInsideTown(s.origin,towns[i])){if(!sourceTowns)sourceTowns=new Set();sourceTowns.add(towns[i].settlement);}
    }
  }else if(!physical){
    let originH=NaN;
    for(let i=0;i<towns.length;i++){
      const town=towns[i];
      if(groundInsideTown(s.target,town))continue;
      if(groundInsideTown(s.origin,town)){
        if(Number.isNaN(originH))originH=sceneHeight(x,z);
        if(s.origin.y<originH+town.roof)continue;
      }
      accept(groundTownHit(s.origin,s.target,town),'building');
    }
  }
  const index=groundBallisticBuildings(scene),binsMap=physical?index.bins:index.nonTownBins;
  if(binsMap.size){
    const candidates=new Set();
    const collectBins=(uStart,uEnd)=>{
      if(uEnd<=uStart+1e-12||(first!==null&&uStart>first))return;
      const sx=x+dx*uStart,sz=z+dz*uStart,sdx=dx*(uEnd-uStart),sdz=dz*(uEnd-uStart);
      const bins=groundBallisticGridCuts(sx,sz,sdx,sdz,4);
      // DDAの区画と境界の両隣を調べる。箱全体・射線の矩形全体を毎回走査しない。
      for(let i=0;i<bins.length;i++){
        const u=i?(bins[i-1]+bins[i])*.5:0,ix=Math.floor((sx+sdx*u)*.25),iz=Math.floor((sz+sdz*u)*.25);
        for(let zz=iz-1;zz<=iz+1;zz++){
          const zPart=zz+32768;
          for(let xx=ix-1;xx<=ix+1;xx++){
            const list=binsMap.get((xx+32768)*65536+zPart);
            if(list)for(let k=0;k<list.length;k++)candidates.add(list[k]);
          }
        }
      }
    };
    const bSkip=physical?highSkipSpan(index.maxTopM):null;
    if(bSkip){collectBins(0,bSkip[0]);collectBins(bSkip[1],1);}
    else collectBins(0,1);
    if(candidates.size){
      const interval=[0,0],tx=s.target.x,tz=s.target.z,apex=physical?-b/(2*a):0;
      for(const item of candidates){
        const box=item.box;
        interval[0]=lo;interval[1]=first===null?hi:(hi<first?hi:first);
        if(physical&&sourceTowns&&sourceTowns.has(box.settlement)){
          // 地上からの曲射の上昇中だけ同じ町の建物を通す。
          if(apex>interval[0])interval[0]=apex;
          if(interval[0]>interval[1])continue;
        }
        // 立てこもる（ユーザー決定 2026-11-14）: 撃つ隊が中にいる建物（屋根より低い）と、直射で狙う点が中にある建物は遮らない。
        // 曲射・爆弾は今どおり狙う点の屋根に当たる。上空の機体は自分の真下の建物を無視しない。
        if(x>=box.minX&&x<=box.maxX&&z>=box.minZ&&z<=box.maxZ&&c<(physical?item.topM:box.top))continue;
        if(!physical&&tx>=box.minX&&tx<=box.maxX&&tz>=box.minZ&&tz<=box.maxZ)continue;
        if(!groundBallisticSlab(x,dx,box.minX,box.maxX,interval)||!groundBallisticSlab(z,dz,box.minZ,box.maxZ,interval))continue;
        accept(groundBallisticBand(a,b,c,interval[0],interval[1],physical?item.bottomM:box.bottom,physical?item.topM:box.top),'building');
      }
    }
  }
  return first===null?null:{fraction:first,reason};
}
// ignoreRange は有効な狙点を確認した後の散布先専用。武器の有無・初速上限・遮蔽は省略しない。
function groundBallisticSolution(f,p,options={ignoreRange:false}){
  if(!f||!groundBallisticFinite(f.pos)||!groundBallisticFinite(p))return groundBallisticFail('invalid');
  if(f.alive===false||f.embarked||f.groundAirState==='base')return groundBallisticFail('absent');
  const scene=groundBallisticScene();if(!scene)return groundBallisticFail('invalid-scene');
  const range=groundStrikeRange(f),dx=p.x-f.pos.x,dz=p.z-f.pos.z,d=Math.hypot(dx,dz),profile=GROUND_BALLISTIC_PROFILE;
  if(!range||!(range.max>0)||!Number.isFinite(range.max)||options?.ignoreRange!==true&&(d<(range.min||0)-1e-9||d>range.max+1e-9))return groundBallisticFail('range');
  const originH=scene.height(f.pos.x,f.pos.z),targetH=scene.height(p.x,p.z);
  if(!Number.isFinite(originH)||!Number.isFinite(targetH))return groundBallisticFail('invalid-terrain');
  // 航空高度は描画地表からの実オフセット。地表の18倍で割らない。
  const sourceGround=scene.analyticHeight?scene.analyticHeight(f.pos.x,f.pos.z):originH;
  if(!Number.isFinite(sourceGround))return groundBallisticFail('invalid-terrain');
  const airborne=groundAATargetable(f),altitude=airborne?Math.max(0,f.pos.y-sourceGround)*scene.m:0;
  let originMeters=new THREE.Vector3(f.pos.x*scene.m,originH*scene.m/scene.e+altitude+profile.muzzleHeightM,f.pos.z*scene.m);
  let targetMeters=new THREE.Vector3(p.x*scene.m,targetH*scene.m/scene.e,p.z*scene.m);
  let origin=groundBallisticWorld(scene,originMeters),target=new THREE.Vector3(p.x,targetH,p.z);
  if(range.direct){
    // 直射だけ既存の視点を砲口の表示proxyとする（仮）。新しい2m砲口でLOSを狭めない。
    const eye=groundEye(f);if(!groundBallisticFinite(eye))return groundBallisticFail('invalid');
    origin=new THREE.Vector3(eye.x,eye.y,eye.z);target.y+=groundSightRules().eyeHeight;
    originMeters=new THREE.Vector3(origin.x*scene.m,originH*scene.m/scene.e+(origin.y-originH)*scene.m,origin.z*scene.m);
    targetMeters.y+=(target.y-targetH)*scene.m;
  }
  const delta=targetMeters.clone().sub(originMeters),distance=Math.hypot(delta.x,delta.z);
  let mode='indirect',T,velocity;
  if(f.groundKind==='supportAircraft'){
    // 段階7までの互換表示だけ。爆弾を誘導する解として使わない。
    mode='legacy-support';const delay=typeof groundStrikeRules==='function'?groundStrikeRules().supportAircraft?.delay:null;
    if(!(delay>0)||!Number.isFinite(delay))return groundBallisticFail('invalid-profile');
    T=delay*profile.physicalSecondsPerGameSecond;velocity=delta.clone().multiplyScalar(1/T);
  }else if(range.direct){mode='direct';T=distance/profile.directSpeed;velocity=T?delta.clone().multiplyScalar(1/T):new THREE.Vector3();}
  else if(distance<1e-7){
    if(delta.y>=0)return groundBallisticFail('unreachable');
    T=Math.sqrt(-2*delta.y/profile.gravity);velocity=new THREE.Vector3();
  }else{
    const angle=profile.preferredAngle,cos=Math.cos(angle),den=2*cos*cos*(distance*Math.tan(angle)-delta.y);
    if(!(den>0))return groundBallisticFail('unreachable');
    const speed=Math.sqrt(profile.gravity*distance*distance/den),cap=f.groundKind==='guidedRocket'?profile.rocketMaxMuzzle:profile.maxMuzzle;
    if(!Number.isFinite(speed)||speed>cap+1e-9)return groundBallisticFail('unreachable');
    T=distance/(speed*cos);velocity=new THREE.Vector3(delta.x/T,speed*Math.sin(angle),delta.z/T);
  }
  if(!Number.isFinite(T)||!(T>0)||!groundBallisticFinite(velocity))return groundBallisticFail('unreachable');
  const solution={clear:true,reason:'clear',mode,origin,target,originMeters,targetMeters,velocityMeters:velocity,
    duration:T/profile.physicalSecondsPerGameSecond,physicalDuration:T,timeScale:profile.physicalSecondsPerGameSecond,
    gravity:mode==='indirect'?profile.gravity:0,sourceGround:!airborne&&(f.band||'ground')==='ground',scene,impact:target.clone(),collision:null};
  if(mode==='legacy-support')return solution;
  // 直射も描画三角形との厳密交差を通す。LOSのサンプル間の細い隆起を抜けない。
  const directClear=mode==='direct'?groundClearLine(origin,target):null;
  const hit=groundBallisticTrace(solution);
  if(hit){
    const time=hit.fraction*solution.duration,point=groundBallisticAt(solution,time);
    solution.clear=false;solution.reason=hit.reason;solution.hitTime=time;solution.impact=point;solution.collision={point:point.clone(),time};
  }
  // 直射は既存の射線規則も満たす。通常は上の厳密traceで同じ障害物を特定済み。
  if(mode==='direct'&&!directClear&&solution.clear){solution.clear=false;solution.reason='direct-blocked';solution.hitTime=0;solution.impact=origin.clone();solution.collision={point:origin.clone(),time:0};}
  return solution;
}
function groundBallisticPoint(f,p,options={ignoreRange:false}){
  if(!f||typeof f!=='object'||!groundBallisticFinite(f.pos)||!groundBallisticFinite(p))return groundBallisticFail('invalid');
  const scene=groundBallisticScene();if(!scene)return groundBallisticFail('invalid-scene');
  const range=groundStrikeRange(f),sourceKey=[f.pos.x,f.pos.y,f.pos.z,f.band,f.groundKind,f.type,f.alive,!!f.embarked,f.groundAirState,range?.direct,range?.min,range?.max].join('/');
  let entry=groundBallisticCache.get(f);
  if(!entry||entry.key!==sourceKey||!groundBallisticSameScene(entry.scene,scene)){
    entry={key:sourceKey,scene,points:new Map()};groundBallisticCache.set(f,entry);
  }
  const key=[p.x,p.y,p.z,options?.ignoreRange===true].join('/');if(entry.points.has(key))return entry.points.get(key);
  const solution=groundBallisticSolution(f,p,options);
  // 高度キャッシュは初回trace中に確保される。確保後の参照を保存する。
  entry.scene=groundBallisticScene();entry.points.set(key,solution);
  if(entry.points.size>64)entry.points.delete(entry.points.keys().next().value);
  return solution;
}
// 射線の通り判定だけを隊の組で短時間・小移動のあいだ使い回す。弾の飛び方・命中計算は groundBallisticPoint を使う。
function groundBallisticClear(f,p,targetUnit=null){
  if(!targetUnit||typeof targetUnit!=='object')return groundBallisticPoint(f,p).clear;
  if(!f||typeof f!=='object'||!groundBallisticFinite(f.pos)||!groundBallisticFinite(p))return false;
  const scene=groundBallisticScene();if(!scene)return false;
  const range=groundStrikeRange(f),rDir=range?.direct,rMin=range?.min,rMax=range?.max,emb=!!f.embarked;
  const nowSec=typeof gameSec==='number'?gameSec:0;
  let bySource=groundBallisticPairCache.get(f);
  const entry=bySource?.get(targetUnit);
  if(entry&&entry.band===f.band&&entry.kind===f.groundKind&&entry.type===f.type&&entry.alive===f.alive&&entry.emb===emb&&
    entry.airState===f.groundAirState&&entry.rDir===rDir&&entry.rMin===rMin&&entry.rMax===rMax&&
    groundBallisticSameScene(entry.scene,scene)&&nowSec>=entry.at){
    const age=nowSec-entry.at,py=p.y||0;
    const dfx=f.pos.x-entry.fx,dfy=f.pos.y-entry.fy,dfz=f.pos.z-entry.fz;
    const dtx=p.x-entry.tx,dty=py-entry.ty,dtz=p.z-entry.tz;
    if(dfx===0&&dfy===0&&dfz===0&&dtx===0&&dty===0&&dtz===0){
      if(age<=GROUND_BALLISTIC_PAIR_STATIC_TTL_SEC)return entry.clear;
    }else if(age<=GROUND_BALLISTIC_PAIR_TTL_SEC){
      const lim=GROUND_BALLISTIC_PAIR_MOVE_M/scene.m,lim2=lim*lim;
      if(dfx*dfx+dfy*dfy+dfz*dfz<lim2&&dtx*dtx+dty*dty+dtz*dtz<lim2)return entry.clear;
    }
  }
  const solution=groundBallisticPoint(f,p);
  if(!bySource){bySource=new WeakMap();groundBallisticPairCache.set(f,bySource);}
  bySource.set(targetUnit,{band:f.band,kind:f.groundKind,type:f.type,alive:f.alive,emb,airState:f.groundAirState,rDir,rMin,rMax,
    scene:groundBallisticScene()||scene,fx:f.pos.x,fy:f.pos.y,fz:f.pos.z,tx:p.x,ty:p.y||0,tz:p.z,at:nowSec,clear:solution.clear,reason:solution.reason});
  return solution.clear;
}
