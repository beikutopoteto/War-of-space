/* 地上専用。道路の所有と本営からの流量、補給、士気、航空の基地帰投。 */
let groundSupplyNet=null, groundSupplyAiming=false, groundSupplyMessage='', groundSupplyPenalty=0;
function groundSupplyRules(){return groundRuleSet().supply;}
function groundHQIds(team){
  const list=op.groundHQs?.[team],ids=Array.isArray(list)?list.filter(Boolean):[];
  const main=op.groundHQ?.[team];
  if(main&&!ids.includes(main))ids.unshift(main);
  return [...new Set(ids)];
}
function groundSupplyActive(){return !!(op.ground&&(op.groundHQ||op.groundHQs)&&(!op.groundDrill||typeof tutorial!=='undefined'&&(tutorial?.skipped||groundDrillRow()?.section>=10)));}
function groundSupplyLand(f){return !!f&&!['sea','drone','fighter','attack','supportAircraft'].includes(f.groundKind);}
function groundSupplyAir(f){return !!f&&['fighter','attack','supportAircraft'].includes(f.groundKind);}
function groundAbsent(f){return !!f.groundApproach||!!f.groundExited||f.groundAirState==='base'||!!f.groundAirTransit&&!groundAirInside(f.pos);}
function groundCommandAllowed(f,type){return (!groundSupplyActive()||f.groundMorale!==0||f.groundRout==='regroup')&&!groundAbsent(f)&&!f.groundAirState&&!(typeof groundScriptDescending==='function'&&groundScriptDescending(f))&&f.groundRout!=='routing'&&(!f.groundRout||['move','board'].includes(type));}
function groundSupplyInitUnit(f){
  if(groundSupplyLand(f)||groundSupplyAir(f))f.groundSupply=groundSupplyUnitMax(f);
  if(groundSupplyLand(f))f.groundMorale=groundMoraleUnitMax(f);
  f.groundSupplyGiving=false;f.groundMoraleGiving=false;f.groundStockGiving=false;f.groundSupplySource=null;f.groundSupplyWait=0;f.groundRest=0;f.groundHitLeft=0;f.groundRout=null;f.groundAirState=null;f.groundSupplyGiven=0;f.groundSupplyReceived=0;
  f.groundSupplyDemand=false;f.groundSupplyTrip=null;f.groundSupplyTargets=null;f.groundSupplyCheckLeft=0;f.groundSupplyServing=null;
  f.groundSupplyRetreat=null;f.groundSupplyCombatAt=-Infinity;f.groundYielding=false;
}
function groundSupplyReset(){groundRoadLabelsClear();groundSupplyLinksClear();groundSupplyMapClear();groundSupplyNet=null;groundSupplyAiming=false;groundSupplyMessage='';}
function groundCircleAt(x,y){
  let best=null,weight=Infinity;
  for(const s of groundSites){const k=groundSiteRatio(s,x,y);if(k<=1&&k<weight){best=s;weight=k;}}
  return best;
}
// 道の折れ曲がりは同じ区切りのpathに保持。セル境界では切らない。
function groundSupplyBuild(){
  const d=WOS_TERRAIN[op.ground],roads=[],segments=[],nodes=[],edges=[],byPoint=new Map();
  const node=(x,y)=>{const key=x.toFixed(6)+','+y.toFixed(6);if(!byPoint.has(key)){byPoint.set(key,nodes.length);nodes.push({x,y,edges:[],rates:[0,0]});}return byPoint.get(key);};
  // 作戦橋の取り付け区間と拠点への補給路。橋が落ちれば通常の開通判定で遮断される。
  for(const data of [...d.objects.roads,...(op.groundSupplyLinks||[])]){
    const road={points:data.points,lengths:[0],cuts:[0]};roads.push(road);
    for(let i=1;i<road.points.length;i++){
      const a=road.points[i-1],b=road.points[i],length=Math.hypot(b[0]-a[0],b[1]-a[1]),along=road.lengths[i-1];
      road.lengths.push(along+length);if(length>0)segments.push({a,b,length,along,road});
    }
    road.total=road.lengths.at(-1);road.cuts.push(road.total);
  }
  const add=(s,t)=>{if(t>=0&&t<=1)s.road.cuts.push(s.along+t*s.length);};
  const cut=(s,x,y)=>{const dx=s.b[0]-s.a[0],dy=s.b[1]-s.a[1],t=((x-s.a[0])*dx+(y-s.a[1])*dy)/(s.length*s.length);if(Math.hypot(x-s.a[0]-t*dx,y-s.a[1]-t*dy)<1e-6)add(s,t);};
  const projections=new Map();
  for(const site of groundSites){let best=null;
    for(const s of segments){const dx=s.b[0]-s.a[0],dy=s.b[1]-s.a[1],t=Math.max(0,Math.min(1,((site.x-s.a[0])*dx+(site.y-s.a[1])*dy)/(s.length*s.length))),x=s.a[0]+dx*t,y=s.a[1]+dy*t,dist=Math.hypot(x-site.x,y-site.y);if(!best||dist<best.dist)best={x,y,dist};}
    if(best&&best.dist<.8)projections.set(site,best);
  }
  for(let i=0;i<segments.length;i++){
    const s=segments[i],dx=s.b[0]-s.a[0],dy=s.b[1]-s.a[1];
    for(let j=i+1;j<segments.length;j++){
      const q=segments[j];
      // 隣り合う折れ点は接続済み。交差だけが必須の切れ目。
      if(q.road===s.road&&(s.b===q.a||q.b===s.a))continue;
      const ex=q.b[0]-q.a[0],ey=q.b[1]-q.a[1],den=dx*ey-dy*ex;
      if(Math.abs(den)<1e-10){cut(s,...q.a);cut(s,...q.b);cut(q,...s.a);cut(q,...s.b);continue;}
      const t=((q.a[0]-s.a[0])*ey-(q.a[1]-s.a[1])*ex)/den,u=((q.a[0]-s.a[0])*dy-(q.a[1]-s.a[1])*dx)/den;
      if(t>=0&&t<=1&&u>=0&&u<=1){add(s,t);add(q,u);}
    }
    for(const section of groundTerritory?.sections||[])for(const p of [section.path[0],section.path.at(-1)])cut(s,...p);
    // 拠点の境界と、恒久橋の通行範囲の両端。
    for(const circle of [...groundSites,...d.objects.bridges.map(b=>({...b,radiusKm:.9}))]){
      if(circle.area){groundSiteAreaCuts(circle.area,s.a,s.b,t=>add(s,t));continue;}
      const x=s.a[0]-circle.x,y=s.a[1]-circle.y,A=s.length*s.length,B=2*(x*dx+y*dy),C=x*x+y*y-circle.radiusKm**2,D=B*B-4*A*C;
      if(D>=0)for(const t of [(-B-Math.sqrt(D))/(2*A),(-B+Math.sqrt(D))/(2*A)])add(s,t);
    }
  }
  // 座標の丸めで接続点が数 m ずれた支線を、最寄りの道路の途中へつなぐ。
  // 道路の全区間を近接だけでつなぐと、並行する道路や川の両岸まで合流してしまう。
  const joins=[];
  const junctionToleranceKm=.005;
  for(const road of roads)for(const end of [road.points[0],road.points.at(-1)]){
    let best=null, distance=junctionToleranceKm;
    for(const s of segments){
      if(s.road===road)continue;
      const dx=s.b[0]-s.a[0],dy=s.b[1]-s.a[1];
      const t=Math.max(0,Math.min(1,((end[0]-s.a[0])*dx+(end[1]-s.a[1])*dy)/s.length**2));
      const x=s.a[0]+dx*t,y=s.a[1]+dy*t,dist=Math.hypot(x-end[0],y-end[1]);
      if(dist<distance){distance=dist;best={s,t,x,y};}
    }
    if(best&&distance>1e-6){add(best.s,best.t);joins.push({path:[end,[best.x,best.y]],length:distance});}
  }
  const addEdge=(path,lengthKm,x,y)=>{
    const a=node(...path[0]),b=node(...path.at(-1));
    if(a===b)return;
    const circle=groundCircleAt(x,y),section=(groundTerritory?.sections||[]).find(v=>groundDistance(x,y,v.path)<1e-6);
    const e={a,b,path,lengthKm,x,y,circle,owner:circle?circle.owner:section?.site.owner??null,contested:false,progress:[0,0],rates:[0,0]};
    nodes[a].edges.push(edges.length);nodes[b].edges.push(edges.length);edges.push(e);
  };
  for(const road of roads){
    const at=t=>{for(let i=1;i<road.points.length;i++)if(t<=road.lengths[i]+1e-8){const k=(t-road.lengths[i-1])/(road.lengths[i]-road.lengths[i-1]);return [road.points[i-1][0]+(road.points[i][0]-road.points[i-1][0])*k,road.points[i-1][1]+(road.points[i][1]-road.points[i-1][1])*k];}return road.points.at(-1);};
    const mandatory=road.cuts.sort((a,b)=>a-b).filter((v,i,all)=>!i||v-all[i-1]>1e-7),cuts=[mandatory[0]];
    for(let i=1;i<mandatory.length;i++){
      const from=mandatory[i-1],to=mandatory[i];
      for(let t=from+groundRuleSet().capture.roadSegmentKm;t<to-1e-7;t+=groundRuleSet().capture.roadSegmentKm)cuts.push(t);
      cuts.push(to);
    }
    for(let i=1;i<cuts.length;i++){
      const from=cuts[i-1],to=cuts[i],path=[at(from),...road.points.filter((p,j)=>road.lengths[j]>from+1e-7&&road.lengths[j]<to-1e-7),at(to)];
      addEdge(path,to-from,...at((from+to)/2));
    }
  }
  for(const {path,length} of joins){
    const [a,b]=path;
    addEdge(path,length,(a[0]+b[0])/2,(a[1]+b[1])/2);
  }
  // 円の境界のノードへ載せる。拠点中心だけの追加の切れ目は作らない。
  const sites=new Map();for(const [site,p] of projections){let best=null;nodes.forEach((n,i)=>{if(!n.edges.some(e=>edges[e].circle===site))return;const dist=Math.hypot(n.x-p.x,n.y-p.y);if(!best||dist<best.dist)best={i,dist};});if(best)sites.set(site,best.i);}
  groundSupplyNet={nodes,edges,sites,key:null,revision:0};groundSupplyRefresh(true);
}
// 開戦時に各陣営が持つ全拠点（本営含む）を道路の最小全域木でつなぎ、支配に加える。
function groundSupplySeedRoads(net){
  const claims=new Map();
  // 道の上の「勢力圏」: 開いた道で、どちらの陣営の拠点に近いか。補給線は自軍の側の道だけを通す（敵の拠点の近くを抜ける道は使わない）。
  const reachFrom=team=>{
    const starts=[];for(const [site,node] of net.sites)if(site.owner===team)starts.push(node);
    const distance=new Map(),queue=[];for(const s of starts){distance.set(s,0);queue.push([s,0]);}
    while(queue.length){
      queue.sort((a,b)=>b[1]-a[1]);
      const [i,d]=queue.pop();if(d!==distance.get(i))continue;
      for(const ei of net.nodes[i].edges){const e=net.edges[ei];if(!e.open)continue;const j=e.a===i?e.b:e.a,next=d+groundSupplyEdgeLength(e);if(next<(distance.get(j)??Infinity)){distance.set(j,next);queue.push([j,next]);}}
    }
    return distance;
  };
  const near=[reachFrom(0),reachFrom(1)],edgeDist=(team,e)=>Math.min(near[team].get(e.a)??Infinity,near[team].get(e.b)??Infinity);
  for(const team of [0,1]){
    const owned=[];
    for(const [site,node] of net.sites)if(site.owner===team)owned.push({site,node});
    if(owned.length<2)continue;
    const enemy=groundSites.filter(s=>s.owner===1-team);
    const blocked=new Set(net.edges.filter(e=>!e.open||enemy.some(s=>groundSiteRatio(s,e.x,e.y)<=1)||edgeDist(1-team,e)<edgeDist(team,e)));
    const dijkstra=starts=>{
      const distance=new Map(),previous=new Map(),queue=[];
      for(const s of starts){
        if(distance.has(s))continue;
        distance.set(s,0);queue.push([s,0]);
      }
      while(queue.length){
        queue.sort((a,b)=>b[1]-a[1]);
        const [i,d]=queue.pop();
        if(d!==distance.get(i))continue;
        for(const ei of net.nodes[i].edges){
          const e=net.edges[ei];
          if(blocked.has(e))continue;
          const j=e.a===i?e.b:e.a,next=d+groundSupplyEdgeLength(e);
          if(next>=(distance.get(j)??Infinity))continue;
          distance.set(j,next);previous.set(j,{i,e});queue.push([j,next]);
        }
      }
      return {distance,previous};
    };
    const trees=[],pairs=[];
    for(let u=0;u<owned.length-1;u++){
      const tree=dijkstra([owned[u].node]);
      trees[u]=tree;
      for(let v=u+1;v<owned.length;v++){
        const dist=tree.distance.get(owned[v].node);
        if(dist!==undefined)pairs.push({u,v,dist});
      }
    }
    if(!pairs.length)continue;
    pairs.sort((a,b)=>a.dist-b.dist||a.u-b.u||a.v-b.v);
    const parent=owned.map((_,i)=>i);
    const find=i=>parent[i]===i?i:(parent[i]=find(parent[i]));
    // 取り合いの区間は、道で近い自軍の拠点（本営に限らない）を持つ側へ。同じなら本営に近い側（ユーザーの決まり 2026-12-13）。
    const siteDist=dijkstra(owned.map(o=>o.node)).distance;
    const hqNodes=groundHQIds(team).map(id=>groundSites.find(s=>s.id===id&&s.owner===team)).map(s=>s&&net.sites.get(s)).filter(n=>n!==undefined);
    const hqDist=hqNodes.length?dijkstra(hqNodes).distance:new Map();
    for(const {u,v} of pairs){
      const ru=find(u),rv=find(v);
      if(ru===rv)continue;
      parent[ru]=rv;
      const {previous}=trees[u];
      for(let j=owned[v].node;previous.has(j);){
        const {i,e}=previous.get(j);
        const at=m=>Math.min(m.get(e.a)??Infinity,m.get(e.b)??Infinity),d=at(siteDist),h=at(hqDist),claim=claims.get(e);
        // 自軍の拠点から近い側、同じなら本営から近い側、それも同じなら既存の支配を優先する。
        if(e.circle?.owner==null&&(!claim||d<claim.distance||d===claim.distance&&(h<claim.hq||h===claim.hq&&e.owner===team))){
          claims.set(e,{team,distance:d,hq:h});
        }
        j=i;
      }
    }
  }
  for(const [e,{team}] of claims){
    e.owner=team;
    if(e.circle)e.initialTransit=true;
  }
}
function groundSupplyEdgeLength(e){
  if(Number.isFinite(e.lengthKm))return e.lengthKm;
  if(e.path)return e.path.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p[0]-e.path[i][0],p[1]-e.path[i][1]),0);
  const a=groundSupplyNet.nodes[e.a],b=groundSupplyNet.nodes[e.b];return Math.hypot(a.x-b.x,a.y-b.y);
}
const groundRoadBounds=new WeakMap();
function groundRoadBoundsOf(path){
  let bounds=groundRoadBounds.get(path);
  if(!bounds){
    bounds={minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity};
    for(const [x,y] of path){
      bounds.minX=Math.min(bounds.minX,x);bounds.maxX=Math.max(bounds.maxX,x);
      bounds.minY=Math.min(bounds.minY,y);bounds.maxY=Math.max(bounds.maxY,y);
    }
    groundRoadBounds.set(path,bounds);
  }
  return bounds;
}
const GROUND_SUPPLY_ROAD_CELL=2,GROUND_SUPPLY_ROAD_INV=1/GROUND_SUPPLY_ROAD_CELL;
function groundSupplyEdgeBins(net,width){
  if(net._edgeBins&&net._edgeBinsWidth===width&&net._edgeBinsLen===net.edges.length)return net._edgeBins;
  const bins=new Map(),edges=net.edges;
  for(let ei=0;ei<edges.length;ei++){
    const e=edges[ei],path=e.path;
    if(!path||path.length<2)continue;
    const added=new Set();
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i];
      const x0=Math.floor(((a[0]<b[0]?a[0]:b[0])-width)*GROUND_SUPPLY_ROAD_INV);
      const x1=Math.floor(((a[0]>b[0]?a[0]:b[0])+width)*GROUND_SUPPLY_ROAD_INV);
      const y0=Math.floor(((a[1]<b[1]?a[1]:b[1])-width)*GROUND_SUPPLY_ROAD_INV);
      const y1=Math.floor(((a[1]>b[1]?a[1]:b[1])+width)*GROUND_SUPPLY_ROAD_INV);
      for(let cy=y0;cy<=y1;cy++){
        const yPart=(cy+32768)*65536;
        for(let cx=x0;cx<=x1;cx++){
          const key=yPart+(cx+32768);
          if(added.has(key))continue;
          added.add(key);
          let list=bins.get(key);if(!list){list=[];bins.set(key,list);}
          list.push(ei);
        }
      }
    }
  }
  net._edgeBins=bins;net._edgeBinsWidth=width;net._edgeBinsLen=edges.length;
  return bins;
}
function groundRoadAt(x,y){
  if(!groundSupplyNet)return null;
  const width=groundRuleSet().capture.roadWidthKm/2+1e-8;
  const bins=groundSupplyEdgeBins(groundSupplyNet,width);
  const key=(Math.floor(y*GROUND_SUPPLY_ROAD_INV)+32768)*65536+(Math.floor(x*GROUND_SUPPLY_ROAD_INV)+32768);
  const list=bins.get(key);
  if(!list)return null;
  const edges=groundSupplyNet.edges;
  let found=null,best=width;
  for(let i=0;i<list.length;i++){
    const e=edges[list[i]],{minX,minY,maxX,maxY}=groundRoadBoundsOf(e.path);
    if(minX-x>best||x-maxX>best||minY-y>best||y-maxY>best)continue;
    const dist=groundDistance(x,y,e.path);if(dist<best){best=dist;found=e;}
  }
  return found;
}
function groundCanCaptureRoad(f){return !f.groundExited&&f.alive&&f.hpPool>0&&f.band==='ground'&&!groundWasFlying(f)&&groundBands(f).includes('ground')&&!f.embarked&&!f.groundRout&&(!groundSupplyActive()||f.groundMorale!==0);}
function groundRoadCaptureSeconds(e,owner=e?.owner){const r=groundRuleSet().capture;return owner===null?r.neutralSeconds:r.roadSeconds;}
function groundSupplyRoadCapture(dt){
  if(!groundSupplyNet)return;
  const edges=groundSupplyNet.edges,edgeCount=edges.length;
  const width=groundRuleSet().capture.roadWidthKm/2+1e-8;
  const bins=groundSupplyEdgeBins(groundSupplyNet,width);
  let mask=groundSupplyNet._edgePresent;
  if(!mask||mask.length!==edgeCount)mask=groundSupplyNet._edgePresent=new Uint8Array(edgeCount);
  else mask.fill(0);
  for(let i=0;i<fleets.length;i++){
    const f=fleets[i];
    if(!groundCanCaptureRoad(f))continue;
    const x=groundMapX(f.pos.x),y=groundMapY(f.pos.z),bit=1<<f.team;
    const key=(Math.floor(y*GROUND_SUPPLY_ROAD_INV)+32768)*65536+(Math.floor(x*GROUND_SUPPLY_ROAD_INV)+32768);
    const list=bins.get(key);
    if(!list)continue;
    for(let j=0;j<list.length;j++){
      const ei=list[j];
      if(mask[ei]&bit)continue;
      const e=edges[ei];
      if(e.circle&&(!e.initialTransit||e.circle.owner!==null))continue;
      const {minX,minY,maxX,maxY}=groundRoadBoundsOf(e.path);
      if(minX-x>width||x-maxX>width||minY-y>width||y-maxY>width)continue;
      if(groundDistance(x,y,e.path)<=width)mask[ei]|=bit;
    }
  }
  for(let ei=0;ei<edgeCount;ei++){
    const e=edges[ei];
    // 中立拠点を経由する初期道路は、拠点が占領されるまでは道路として扱う。
    if(e.circle&&(!e.initialTransit||e.circle.owner!==null)){e.owner=e.circle.owner;e.contested=!!e.circle.supplyContested;continue;}
    const m=mask[ei],p0=(m&1)!==0,p1=(m&2)!==0;
    e.contested=p0&&p1;e.capturingTeam=e.contested?null:p0?0:p1?1:null;if(e.contested)continue;
    const team=p0?0:p1?1:null;if(groundCaptureDecay(e,team,dt))continue;
    const seconds=groundRoadCaptureSeconds(e);
    e.progress[team]=Math.min(seconds,e.progress[team]+dt);
    if(e.progress[team]>=seconds-1e-8){e.owner=team;e.progress=[0,0];groundSupplyNet.revision++;}
  }
}
function groundSupplyRoadOpen(e){
  const d=WOS_TERRAIN[op.ground];
  // 細い川も飛び越さない。浅瀬は物流を通さない。
  for(let leg=1;leg<e.path.length;leg++){
    const a=e.path[leg-1],b=e.path[leg],n=Math.max(2,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/(d.meta.cellKm/8)));
    for(let i=0;i<=n;i++){const x=a[0]+(b[0]-a[0])*i/n,y=a[1]+(b[1]-a[1])*i/n;
      if(!groundPass(x,y,'air')||groundInside(x,y,d.water.sea)||d.water.ponds.some(p=>groundInside(x,y,p)))return false;
      for(const group of groundNearbyRivers(x,y,d.water.rivers)){
        const river=group.river,r=groundNearestRiverSegment(x,y,group);
        if(r.dist<r.width/2+.12&&!groundCrossingsOf(d.objects.bridges,river.id).some(p=>Math.hypot(p.x-x,p.y-y)<.9)&&!groundBuiltBridgeAt(x,y,river.id))return false;
      }
    }
  }return true;
}
function groundSupplyRefresh(seed=false){
  const net=groundSupplyNet;if(!net)return;
  if(seed){
    for(const e of net.edges)e.open=groundSupplyRoadOpen(e);
    net.openRev=groundBridgeRevision;
    groundSupplySeedRoads(net);
  }
  const key=groundSites.map(s=>s.owner+':'+!!s.supplyContested).join('|')+'/'+net.edges.map(e=>e.owner+':'+e.contested).join('|')+'/'+groundBridgeRevision;
  if(net.key===key)return;const forced=net.key==null;net.key=key;
  // key を捨てたとき（地形の橋を差し替えた・作戦の開始など）は開通も引き直す
  const reopen=!seed&&(forced||net.openRev!==groundBridgeRevision);
  if(reopen)net.openRev=groundBridgeRevision;
  net.nodes.forEach(n=>n.rates=[0,0]);net.edges.forEach(e=>{e.rates=[0,0];if(reopen)e.open=groundSupplyRoadOpen(e);});
  for(const team of [0,1]){
    const queue=[];
    for(const id of groundHQIds(team)){
      const hq=groundSites.find(s=>s.id===id&&s.owner===team);if(!hq)continue;
      const start=net.sites.get(hq);if(start===undefined)continue;
      const rate=hq.supplyContested?.5:1;
      if(rate>net.nodes[start].rates[team]){net.nodes[start].rates[team]=rate;queue.push(start);}
    }
    for(let at=0;at<queue.length;at++){
      const i=queue[at],n=net.nodes[i];
      for(const ei of n.edges){const e=net.edges[ei];if(!e.open||!e.contested&&e.owner!==team)continue;
        const rate=Math.min(n.rates[team],e.contested?.5:1),j=e.a===i?e.b:e.a;
        e.rates[team]=Math.max(e.rates[team],rate);if(rate>net.nodes[j].rates[team]){net.nodes[j].rates[team]=rate;queue.push(j);}
      }
    }
  }
}
function groundSupplyAt(f){
  const x=groundMapX(f.pos.x),y=groundMapY(f.pos.z),s=groundCircleAt(x,y),net=groundSupplyNet;
  if(s){const hq=groundHQIds(f.team).includes(s.id)&&s.owner===f.team,rate=hq?(s.supplyContested?.5:1):net?.nodes[net.sites.get(s)]?.rates[f.team]||0;return {owner:s.owner,contested:!!s.supplyContested,rate:(s.owner===f.team||s.supplyContested)?rate:0,site:s};}
  const e=groundRoadAt(x,y);return {owner:e?.owner??null,contested:e?.contested||false,rate:e?.rates[f.team]||0,edge:e};
}
function groundSupplyInit(){
  for(const f of fleets)groundSupplyInitUnit(f);
  if(!op.groundDrill&&groundSupplyActive())groundSupplyBuild();
}
function groundSupplyAttackFactor(f){
  if(!groundSupplyActive())return 1;const max=groundSupplyRules().max;
  return (Number.isFinite(f.groundSupply)&&f.groundKind!=='supply'?.5+.5*f.groundSupply/max:1)*(Number.isFinite(f.groundMorale)?.5+.5*f.groundMorale/groundMoraleMax(f):1);
}
function groundSupplySpeedFactor(f){
  const blast=f.groundBlastUntil>gameSec||f.groundMobilityUntil>gameSec?groundStrikeSpeedFactor(f):1;
  if(!groundSupplyActive())return blast;
  const r=groundSupplyRules(),supply=Number.isFinite(f.groundSupply)&&f.groundKind!=='supply'?.7+.3*f.groundSupply/r.max:1;
  return supply*Math.max(r.directSlow?.floor??0,groundDirectSlowFactor(f,r)*blast);
}
// 直射で足が止まる（2026-12-04）。敗走中・飛んでいる隊・航空機は止まらない。
function groundDirectSlowFactor(f,r=groundSupplyRules()){
  const spec=r.directSlow;
  if(!spec)return f.groundRout!=='routing'&&f.groundHitLeft>0?r.hitSlow:1;
  if(f.groundRout==='routing'||groundWasFlying(f)||groundFlyingAircraft(f)||!(f.groundDirectDose>0))return 1;
  return 1/(1+f.groundDirectDose/spec.window/spec.rateRef);
}
// 直射の記録を薄める（毎ステップ）。dose: 最大耐久に対する損害の割合、loss: 士気の減り、hx/hz/hw: 撃ってきた向き（損害の重み）
function groundDirectDecay(f,dt,r=groundSupplyRules()){
  if(!r.directSlow||!(f.groundDirectDose>0||f.groundDirectLoss>0))return;
  const k=Math.exp(-dt/r.directSlow.window);
  f.groundDirectDose*=k;f.groundDirectLoss=(f.groundDirectLoss||0)*k;f.groundHitX=(f.groundHitX||0)*k;f.groundHitZ=(f.groundHitZ||0)*k;f.groundHitW=(f.groundHitW||0)*k;f.groundFoeLoss=(f.groundFoeLoss||0)*k;
  if(f.groundDirectDose<1e-6){f.groundDirectDose=0;f.groundDirectLoss=0;f.groundHitX=f.groundHitZ=f.groundHitW=f.groundFoeLoss=0;}
}
// 自動交戦の隊は、直射で士気が減っているあいだ撃ってくる向きの反対へ少しずつ下がる（士気が高いほど遅い）。命令優先は下がらない（死守）
function groundYieldStep(f,dt,r=groundSupplyRules()){
  f.groundYielding=false;
  const y=r.yield;if(!y||!r.directSlow)return;
  if(f.stance==='evade'||f.groundRout||f.groundRetreating||f.embarked||!f.alive||groundStaticTarget(f)||groundWasFlying(f)||groundFlyingAircraft(f)||!Number.isFinite(f.groundMorale)||f.groundKind==='sea'){f.groundYieldFrom=null;return;}
  // 自分の側の拠点の円の中では下がらない（持ち場を明け渡さない）
  const mx0=groundMapX(f.pos.x),my0=groundMapY(f.pos.z);
  if(typeof groundSites!=='undefined'&&groundSites.some(s=>s.owner===f.team&&groundSiteRatio(s,mx0,my0)<=1))return;
  // どちらが下がるかは士気の削られ方で決める: 自分の毎秒の士気の減りが、撃ってきた相手の減りより minLoss 以上大きいときだけ下がる（ユーザー決定 2026-12-04）
  const loss=(f.groundDirectLoss||0)/r.directSlow.window,foe=f.groundHitW>0?(f.groundFoeLoss||0)/f.groundHitW/r.directSlow.window:0;
  if(!(loss-foe>=y.minLoss)||!(f.groundHitW>0)){if(!(f.groundDirectDose>0))f.groundYieldFrom=null;return;}
  const mx=f.groundHitX/f.groundHitW,mz=f.groundHitZ/f.groundHitW,mean=Math.hypot(mx,mz);
  if(mean<y.surrounded)return;
  const from=f.groundYieldFrom??=f.pos.clone();
  const speed=(f.speed||0)*y.max*(1-y.moraleWeight*Math.min(1,f.groundMorale/groundMoraleMax(f))); // 下がる速さは士気だけで決める（ユーザー決定 2026-12-04）
  const step=speed*dt;if(!(step>0))return;
  const nx=f.pos.x+mx/mean*step,nz=f.pos.z+mz/mean*step;
  if(Math.hypot(nx-from.x,nz-from.z)>y.km*GROUND_SCALE)return;
  if(!groundPass(groundMapX(nx),groundMapY(nz),groundMoveKind(f)))return;
  if(!groundDryLeg(f.pos.x,f.pos.z,nx,nz))return;
  f.groundYielding=true;
  f.pos.x=nx;f.pos.z=nz;f.pos.y=groundUnitHeight(f);
}
function groundAirSupplyActive(){return !!op.ground&&(!op.groundDrill||groundSupplyActive());}
function groundSupplySpend(f,amount){if((groundSupplyAir(f)?groundAirSupplyActive():groundSupplyActive())&&Number.isFinite(f.groundSupply))f.groundSupply=Math.max(0,f.groundSupply-amount*(typeof groundWeatherNow==='function'?groundWeatherNow().supply:1)/(f.elite?.supply||1));}
function groundSupplyShot(f,strike=false,share=1){
  f.groundSupplyCombatAt=gameSec;
  const r=groundSupplyRules(),base=groundSupplyAir(f)?(strike?r.airStrike:r.airShot):(strike?r.strike:r.shot);
  const factor=f.groundKind==='was'?groundRuleSet().wasCombat.shotSupplyFactor??1:1;
  groundSupplySpend(f,base*factor*Math.max(0,Number.isFinite(share)?share:1));
}
// 道の外接の箱から幅より離れた道は、距離を測らずに飛ばす（結果は全部の道を測るのと同じ）
function groundNearAnyRoad(d,x,y,width){
  for(const p of d.objects.roads){
    const {minX,minY,maxX,maxY}=groundRoadBoundsOf(p.points);
    if(minX-x>width||x-maxX>width||minY-y>width||y-maxY>width)continue;
    if(groundDistance(x,y,p.points)<=width)return true;
  }
  return false;
}
function groundSupplyMoved(f,a,b){
  if(!groundSupplyActive()||f.embarked||!Number.isFinite(f.groundSupply))return;
  if(!groundSupplyLand(f))return;f.groundMoved=true;
  const flying=groundWasFlying(f),km=Math.hypot(b.x-a.x,b.z-a.z)/GROUND_SCALE;
  const r=groundSupplyRules();
  const factor=f.groundKind==='was'?groundRuleSet().wasFlight.moveSupplyFactor[groundWasCruising(f)?'cruise':flying?'low':'ground']:1;
  groundSupplySpend(f,km*r.move*factor);
  if(!Number.isFinite(f.groundMorale)||f.groundRout)return;
  if(flying){f.groundMorale=Math.max(0,f.groundMorale-km*r.terrainMove['平地']);return;}
  const d=WOS_TERRAIN[op.ground],n=Math.max(1,Math.ceil(km/(d.meta.cellKm/4)));let spent=0;
  for(let i=0;i<n;i++){const t=(i+.5)/n,x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t,gx=groundMapX(x),gy=groundMapY(z),type=d.terrain.cells[Math.floor(gy/d.meta.cellKm)*d.terrain.cols+Math.floor(gx/d.meta.cellKm)]||'平地',road=groundRoadAt(gx,gy)||groundNearAnyRoad(d,gx,gy,groundRuleSet().capture.roadWidthKm/2),cover=!road&&(groundInForest(x,z)||d.objects.settlements.some(s=>{const poly=s.polygon||s.clip;return poly&&groundInside(gx,gy,poly);}));spent+=km/n*(r.terrainMove[type]||1)*(road?.5:cover?.75:1);}
  f.groundMorale=Math.max(0,f.groundMorale-spent);
}
function groundMoraleHit(f,amount,cover,morale,blast,src=null){
  const damage=amount*cover.h;
  if(!(amount>0))return damage;
  if(!groundSupplyActive())return damage;
  const r=groundSupplyRules();
  const maxHp=f.groundMaxHp??f.n*f.hp;
  if(!blast){
    f.groundHitLeft=r.hitSeconds;
    // 直射の損害（士気の軽減の前）と、撃ってきた向き（損害で重みをつけた単位ベクトル）を記録する
    if(r.directSlow&&maxHp>0){
      const share=damage/maxHp;f.groundDirectDose=(f.groundDirectDose||0)+share;
      if(src?.pos){const dx=f.pos.x-src.pos.x,dz=f.pos.z-src.pos.z,l=Math.hypot(dx,dz);
        if(l>1e-6){f.groundHitX=(f.groundHitX||0)+dx/l*share;f.groundHitZ=(f.groundHitZ||0)+dz/l*share;f.groundHitW=(f.groundHitW||0)+share;
          f.groundFoeLoss=(f.groundFoeLoss||0)+share*(src.groundDirectLoss||0);}} // 撃ってきた相手の、その時の士気の減り（損害で重み）
    }
  }
  f.groundSupplyCombatAt=gameSec;
  f.groundRest=0;
  if(!Number.isFinite(f.groundMorale))return damage;
  // 小隊数を含む隊の最大耐久で割る。カット率には打撃を受ける直前の士気を使う。
  // 命令優先は士気による軽減を受けない（強行突破・死守。2026-12-04）
  const cut=f.stance==='evade'&&r.orderFirstMoraleCut===false?0:r.moraleCut*Math.min(1,f.groundMorale/groundMoraleMax(f));
  if(maxHp>0){const lose=amount*cover.m*morale*r.moraleLoss*100/maxHp;if(!blast&&r.directSlow)f.groundDirectLoss=(f.groundDirectLoss||0)+Math.min(lose,f.groundMorale);groundMoraleLose(f,lose);}
  return damage*(1-cut);
}
function groundMoraleBodyLoss(f){
  if(groundSupplyActive()&&Number.isFinite(f.groundMorale)){
    groundMoraleLose(f,groundMoraleMax(f)*groundSupplyRules().moraleBodyLoss/f.bodies0);
  }
}
function groundMoraleLose(f,amount){
  f.groundMorale=Math.max(0,f.groundMorale-amount);
  if(f.groundMorale===0&&f.hpPool>0&&!f.embarked&&!f.groundRout)groundRoutStart(f);
}
function groundForceRout(f){
  if(Number.isFinite(f.groundMorale))groundMoraleLose(f,f.groundMorale);
}
function groundRoutStart(f){
  if(groundStaticTarget(f))return;
  groundCancelWork(f);groundClearOrders(f);f.groundGiving=null;
  if(f.groundKind!=='was'){f.bandTo=null;f.bandLeft=0;}
  f.groundRout='routing';f.groundRoutRepath=0;f.groundRest=0;
}
function groundSupplyInternalMove(f,p,path){groundClearOrders(f);f.order={type:'move',dest:p.clone(),path:path||groundPath(f.pos,p,groundMoveKind(f))};if(!f.order.path)f.order=null;}
function groundNearestRoute(f,candidates){
  if(!candidates.length)return null;
  const kind=groundMoveKind(f),fx=f.pos.x,fz=f.pos.z;
  const ordered=candidates.map(target=>({target,d:Math.hypot(target.pos.x-fx,target.pos.z-fz)})).sort((a,b)=>a.d-b.d);
  let best=null;
  for(let k=0;k<ordered.length;k++){
    const {target,d}=ordered[k];
    // 直線距離は経路長の下界なので、現在の最短経路長以上なら以降は必ず長い。
    if(best&&d>=best.length)break;
    const path=groundPath(f.pos,target.pos,kind);
    if(!path)continue;
    let length=0;const pts=path.points;
    for(let i=1;i<pts.length;i++)length+=Math.hypot(pts[i].x-pts[i-1].x,pts[i].z-pts[i-1].z);
    if(!best||length<best.length)best={target,path,length};
  }
  return best;
}
function groundRoutStep(f,dt){
  if(f.groundRout!=='routing')return;
  const r=groundSupplyRules();f.groundRoutRepath-=dt;
  const target=f.groundRoutTarget,valid=target&&target.alive!==false&&(target.team===f.team&&!target.embarked&&!target.groundRout||target.owner===f.team);
  if(valid&&groundDistanceTo(f,target)<=r.routArrivalKm*GROUND_SCALE){groundClearOrders(f);f.groundRout='regroup';return;}
  if(f.groundRoutRepath>0&&f.order?.path&&f.order.path.blockedRevision!==groundBridgeRevision&&valid)return;
  let best=groundNearestRoute(f,fleets.filter(t=>t!==f&&t.team===f.team&&t.alive&&!t.groundExited&&!t.embarked&&groundSupplyLand(t)&&!t.groundRout));
  if(!best)best=groundNearestRoute(f,groundSites.filter(s=>s.owner===f.team));
  if(!best){groundClearOrders(f);f.groundRout='regroup';f.groundRoutTarget=null;return;}
  f.groundRoutTarget=best.target;f.groundRoutRepath=r.routRepath;groundSupplyInternalMove(f,best.target.pos,best.path);
}
function groundSupplyCanGive(f,t){
  if(!groundSupplyActive()||!f||!t||f===t||f.groundExited||t.groundExited||f.groundApproach||t.groundApproach||f.groundKind!=='supply'||!f.alive||f.locked||f.embarked||f.groundRout||!t.alive||t.embarked||t.team!==f.team||!groundSupplyLand(t)||t.groundKind==='supply'||groundStaticTarget(t))return false;
  return true;
}
function groundSupplyStopMove(f){
  if(!f.order?.groundSupplyMove)return;
  f.order=null;dropArrow(f.arrow);f.arrow=null;
}
function groundSupplyCancelFocus(f){
  if(!f.groundGiving)return false;
  f.groundGiving=null;
  if(f.order?.groundSupplyMove==='focus')groundSupplyStopMove(f);
  f.groundSupplyCheckLeft=0;
  return true;
}
function groundSupplyCommand(list,t){
  const f=list.length===1?list[0]:null;if(!groundSupplyCanGive(f,t))return false;
  if(!npcIssuing&&typeof saveUndo==='function')saveUndo([f]);
  npcAutoPlayer([f]);groundCancelWork(f);groundClearOrders(f);f.groundGiving=t;f.groundSupplyCheckLeft=0;
  f.groundSupplyRetreat=null;
  groundClearAiming();groundSupplyMessage='補給先：'+t.name;
  if(op.groundDrill)groundDrillEvent('supplyFocus',f,t);
  return true;
}
function groundSupplyDemand(t,r){
  const max=groundSupplyUnitMax(t);
  if(t.groundSupply>=max)t.groundSupplyDemand=false;
  else if(t.groundSupply<max*r.giveStart)t.groundSupplyDemand=true;
  return t.groundSupplyDemand;
}
function groundSupplyNeeds(t,r,focus){
  return (focus?t.groundSupply<groundSupplyUnitMax(t):groundSupplyDemand(t,r))||t.groundMorale<groundMoraleUnitMax(t)*r.moraleGiveMax||
    groundMissilesShort(t)||
    (t.groundKind==='was'&&t.bodies?.some(b=>b.alive&&b.groundWasArmorSpent));
}
// ミサイルは減った分だけ足す（ユーザー決定 2026-12-07。前は弾庫が0発の車両だけに満タン）。
function groundMissilesShort(t){
  if(groundFlyingAircraft(t)||!t.bodies)return false;
  const rounds=groundMissileCapacity(t);
  return rounds>0&&t.bodies.some(b=>b.alive&&Number.isFinite(b.missilesLeft)&&b.missilesLeft<rounds);
}
function groundSupplyGiveMissiles(f,t,r){
  if(!groundMissilesShort(t))return false;
  const rounds=groundMissileCapacity(t),each=r.missileRefillCost;
  let supplied=false;
  for(const body of t.bodies){
    if(!body.alive||!Number.isFinite(body.missilesLeft)||body.missilesLeft>=rounds)continue;
    const n=Math.min(rounds-body.missilesLeft,each>0?Math.floor((f.groundSupply+1e-9)/each):Infinity);
    if(n<=0)break;
    const cost=n*each;
    body.missilesLeft+=n;
    f.groundSupply-=cost;f.groundSupplyGiven+=cost;t.groundSupplyReceived+=cost;
    supplied=true;
  }
  return supplied;
}
// 補給網で本営とつながった自軍の拠点では、補給車の物資を使わずにミサイルを足す（ユーザー決定 2026-12-07。条件は仮）。
function groundSiteRestockMissiles(f,at,r){
  if(!at.site||at.rate<=0||at.owner!==f.team||at.contested||f.groundSupplyWait<=r.refillWait||!groundMissilesShort(f))return false;
  const rounds=groundMissileCapacity(f);
  for(const body of f.bodies)if(body.alive&&Number.isFinite(body.missilesLeft)&&body.missilesLeft<rounds)body.missilesLeft=rounds;
  return true;
}
function groundWasRestockArmor(f){
  if(f.groundKind!=='was'||!f.bodies)return false;
  const cost=groundRuleSet().wasCombat.reactiveArmor.refillCost;
  let restored=false;
  for(const body of f.bodies){
    if(f.groundSupply<cost)break;
    if(!body.alive||!body.groundWasArmorSpent)continue;
    groundSupplySpend(f,cost);
    body.groundWasArmorSpent=false;
    restored=true;
  }
  // フレアは歩いている時に補給で戻す（ユーザー決定 2026-11-29）
  const flares=groundUnitRules(f).countermeasures?.flaresPerAircraft;
  if(flares!=null&&!groundWasFlying(f))for(const body of f.bodies)if(body.alive&&(body.flaresLeft??flares)<flares){body.flaresLeft=flares;restored=true;}
  return restored;
}
function groundSupplyBattalion(f){
  return f.team===0&&f.companyId&&groundOrg?.battalions.find(b=>b.companies.includes(f.companyId));
}
function groundSupplyPeers(f,battalion=groundSupplyBattalion(f)){
  return fleets.filter(t=>groundSupplyCanGive(f,t)&&(!battalion||battalion.companies.includes(t.companyId)));
}
function groundSupplyInReach(f,pos,r){
  const range=r.giveKm*GROUND_SCALE;
  if(groundDistanceTo(f,{pos})>range)return false;
  const path=groundPath(f.pos,pos,groundMoveKind(f),true,true,{bridgesOnly:true,shortest:true,maxKm:r.giveKm});
  return !!path&&groundPolyLength(path.points,range)<=range+1e-8;
}
function groundSupplyIdle(f,allowFront=false,allowNpc=false){
  const frontOrder=allowFront&&f.groundFrontOf&&f.order?.groundFrontId===f.groundFrontOf.id;
  return !f.locked&&!f.embarked&&!f.groundRout&&!f.groundBuilding&&!f.groundUnloading&&!f.pending&&!f.bandTo&&
    !f.queue?.length&&!f.groundPlan&&!f.groundAreaSalvo&&!f.groundVolley&&!f.groundBombRun&&
    (!f.order||f.order.groundSupplyMove||frontOrder||allowNpc&&f.order.groundSupplyNpcMove);
}
function groundSupplyStartTrip(f){
  if(f.groundKind!=='supply'||!f.alive||f.groundExited||f.groundSupply!==0||f.team===1&&groundTrainingEnemy(f)||
    f.groundSupplyTrip?.phase==='out'||f.groundSupplyTrip?.phase==='base'||!groundSupplyIdle(f,true))return;
  if(f.groundFrontOf)groundFrontRememberVia(f);
  if(f.order){f.order=null;dropArrow(f.arrow);f.arrow=null;}
  const range=groundSupplyRules().giveKm*GROUND_SCALE;
  const peers=groundSupplyBattalion(f)?[]:groundSupplyPeers(f).filter(t=>groundDistanceTo(f,t)<=range);
  f.groundSupplyTrip={phase:'out',site:null,peers};
  f.groundSupplyCheckLeft=0;
}
function groundSupplyMove(f,path,purpose,target=null){
  f.order={type:'move',dest:path.points.at(-1).clone(),path,groundSupplyMove:purpose,groundSupplyMoveTarget:target};
}
function groundSupplyNearSide(f,pos,km){
  const distance=groundDistanceTo(f,{pos});
  return distance?pos.clone().lerp(f.pos,Math.min(1,km*GROUND_SCALE/distance)):f.pos.clone();
}
function groundSupplyCenter(peers){
  if(!peers.length)return null;
  return peers.reduce((p,t)=>p.add(t.pos),new THREE.Vector3()).multiplyScalar(1/peers.length);
}
function groundSupplyApproach(f,dest,r,target=null){
  const kind=groundMoveKind(f),d=groundData(),cell=d.meta.cellKm,x=groundMapX(dest.x),y=groundMapY(dest.z);
  const points=[dest],cx=Math.floor(x/cell),cy=Math.floor(y/cell),nearby=[];
  for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)nearby.push(groundPoint((cx+i+.5)*cell,(cy+j+.5)*cell));
  points.push(...nearby.sort((a,b)=>groundDistanceTo({pos:a},{pos:dest})-groundDistanceTo({pos:b},{pos:dest})));
  for(const pos of points){
    if(!groundPass(groundMapX(pos.x),groundMapY(pos.z),kind))continue;
    if(groundDistanceTo(f,{pos})<1e-6)return null;
    if(target&&!groundSupplyInReach({...f,pos},target.pos,r))continue;
    const path=groundPath(f.pos,pos,kind);
    if(path)return path;
  }
  return null;
}
function groundSupplyFrontCombatAt(f){
  const battalion=groundSupplyBattalion(f);let last=-Infinity;
  for(const t of fleets){
    if(t.team!==f.team||!groundFrontlineUnit(t)||battalion&&!battalion.companies.includes(t.companyId))continue;
    const target=t.order?.type==='attack'?t.order.target:null;
    if(t.fireTarget?.alive||t.groundVolley||t.groundAreaSalvo||target?.alive&&groundSeenBy(t.team,target))return gameSec;
    last=Math.max(last,t.groundSupplyCombatAt??-Infinity);
  }
  return last;
}
function groundSupplyRetreatPath(f,r){
  const d=groundData(),cell=d.meta.cellKm*GROUND_SCALE,kind=groundMoveKind(f),at=f.pos;
  const dist2=(a,b)=>(a.x-b.x)**2+(a.z-b.z)**2;
  const current=[],remembered=[];
  for(const t of fleets){
    const contact=t.groundContacts?.[f.team];
    if(t.team===f.team||!contact)continue;
    if(groundSeenBy(f.team,t))current.push(contact.pos);
    else remembered.push(contact);
  }
  current.sort((a,b)=>dist2(a,at)-dist2(b,at));
  remembered.sort((a,b)=>b.at-a.at||dist2(a.pos,at)-dist2(b.pos,at));
  const enemy=current[0]||remembered[0]?.pos,home=groundSites.find(s=>s.id===op.groundHQ?.[f.team]&&s.owner===f.team)?.pos;
  let dx=enemy?at.x-enemy.x:0,dz=enemy?at.z-enemy.z:0;
  if(!dx&&!dz){const rear=home||f.home;dx=rear.x-at.x;dz=rear.z-at.z;}
  if(!dx&&!dz)return null;
  const length=Math.hypot(dx,dz);dx/=length;dz/=length;
  const search=r.retreatSearchKm*GROUND_SCALE,safe=r.retreatSafeKm*GROUND_SCALE,points=[];
  const eligible=(x,z)=>{
    const p={x,z};return (x-at.x)*dx+(z-at.z)*dz>=0&&dist2(p,at)<=search**2&&current.every(t=>dist2(p,t)>=safe**2);
  };
  const add=(x,z)=>{if(eligible(x,z))points.push({x,z,distance:dist2({x,z},at)});};
  if(groundTerrainCover(f))add(at.x,at.z);
  // 森の小さな遮蔽も拾うため、セルの中心に加えて木の遮蔽円の手前と中心を調べる。
  for(const tree of groundForests){
    const distance=Math.sqrt(dist2(tree,at));
    if(distance>search+tree.r)continue;
    const edge=distance>tree.r?(tree.r-1e-8)/distance:1;
    add(tree.x+(at.x-tree.x)*edge,tree.z+(at.z-tree.z)*edge);
    add(tree.x,tree.z);
  }
  const x0=groundMapX(at.x),y0=groundMapY(at.z),km=d.meta.cellKm;
  for(let row=Math.floor((y0-r.retreatSearchKm)/km);row<=Math.floor((y0+r.retreatSearchKm)/km);row++){
    const z=groundWorldZ((row+.5)*km);
    for(let col=Math.floor((x0-r.retreatSearchKm)/km);col<=Math.floor((x0+r.retreatSearchKm)/km);col++){
      const x=groundWorldX((col+.5)*km);
      if(eligible(x,z)&&groundTerrainCover({pos:{x,z}}))points.push({x,z,distance:dist2({x,z},at)});
    }
  }
  const pathTo=(x,z)=>{
    const gx=groundMapX(x),gy=groundMapY(z);
    if(groundPass(gx,gy,kind))return groundPath(at,groundPoint(gx,gy),kind);
    return null;
  };
  points.sort((a,b)=>a.distance-b.distance);
  for(const p of points){
    if(p.distance===0)return null; // すでに安全な遮蔽にいる。
    const path=pathTo(p.x,p.z);if(path)return path;
  }
  // 盤の端や水際では、同じ向きで通れる手前の地点を選ぶ。
  for(let distance=r.retreatFallbackKm*GROUND_SCALE;distance>0;distance-=cell){
    const path=pathTo(at.x+dx*distance,at.z+dz*distance);if(path)return path;
  }
  return null;
}
function groundSupplyRetreatStep(f,r){
  const old=f.groundSupplyRetreat,eligible=groundSupplyIdle(f,false,true)&&f.groundSupply>0&&!f.groundGiving&&!groundTrainingEnemy(f);
  const last=eligible?Math.max(old?.lastCombat??-Infinity,groundSupplyFrontCombatAt(f)):-Infinity;
  if(gameSec-last>=r.retreatQuietSec-1e-8){
    if(old){if(f.order?.groundSupplyMove==='retreat')groundSupplyStopMove(f);f.groundSupplyRetreat=null;f.groundSupplyCheckLeft=0;}
    return false;
  }
  const revision=groundBridgeRevision;
  f.groundSupplyRetreat=old||{lastCombat:last,revision,nextCheck:gameSec};
  f.groundSupplyRetreat.lastCombat=last;
  const retreat=f.groundSupplyRetreat,check=gameSec>=retreat.nextCheck-1e-8;
  const unsafe=check&&fleets.some(t=>t.team!==f.team&&groundSeenBy(f.team,t)&&t.groundContacts?.[f.team]&&
    groundDistanceTo(f,{pos:t.groundContacts[f.team].pos})<r.retreatSafeKm*GROUND_SCALE);
  if(check)retreat.nextCheck=gameSec+r.retreatCheckSec;
  if(!old||check&&(unsafe||f.order?.groundSupplyMove==='retreat'&&old.revision!==revision)){
    if(f.order){f.order=null;dropArrow(f.arrow);f.arrow=null;}
    const path=groundSupplyRetreatPath(f,r);
    if(path)groundSupplyMove(f,path,'retreat');
    f.groundSupplyRetreat.revision=revision;f.groundSupplyCheckLeft=0;
  }
  return true;
}
function groundSupplyTripStep(f,r,refresh){
  const trip=f.groundSupplyTrip;
  if(trip.front&&trip.front===f.groundFrontOf){
    if(!f.order&&!f.groundFrontAway&&trip.front.slots.some(s=>s.f===f))f.groundSupplyTrip=null;
    return;
  }
  if(!groundSupplyIdle(f))return;
  if(trip.phase==='return'){
    if(f.groundFrontOf){trip.front=f.groundFrontOf;return;}
    if(trip.started&&!f.order){f.groundSupplyTrip=null;return;}
    if(!refresh)return;
    const battalion=groundSupplyBattalion(f);
    const peers=battalion?groundSupplyPeers(f,battalion):trip.peers.filter(t=>groundSupplyCanGive(f,t));
    const center=groundSupplyCenter(peers),cell=groundData().meta.cellKm*GROUND_SCALE;
    if(center&&f.order?.groundSupplyMove==='return'&&f.order.path.bridgeRevision===groundBridgeRevision&&groundDistanceTo({pos:center},{pos:f.order.groundSupplyMoveTarget})<cell)return;
    const path=center&&groundSupplyApproach(f,groundSupplyNearSide(f,center,r.followKm),r);
    if(path){groundSupplyMove(f,path,'return',center);trip.started=true;}
    else {groundSupplyStopMove(f);f.groundSupplyTrip=null;}
    return;
  }
  const connected=s=>s?.owner===f.team&&!s.supplyContested&&groundSupplyAt({team:f.team,pos:s.pos}).rate>0;
  const at=groundSupplyAt(f);
  if(at.rate>0&&connected(at.site)){
    groundSupplyStopMove(f);trip.phase='base';trip.site=at.site;
    if(f.groundSupply>=groundSupplyUnitMax(f)){
      trip.phase='return';
      f.groundSupplyCheckLeft=0;
      trip.front=f.groundFrontOf; // 前線の空いていた持ち場へ既存の命令で復帰する。
    }
    return;
  }
  trip.phase='out';
  if(connected(trip.site)&&f.order?.groundSupplyMove==='out'&&f.order.path.bridgeRevision===groundBridgeRevision)return;
  groundSupplyStopMove(f);
  if(!refresh)return;
  let best=null;
  for(const s of groundSites){
    if(!connected(s))continue;
    const path=groundPath(f.pos,s.pos,groundMoveKind(f),false,true,{shortest:true});
    if(!path)continue;
    const length=groundPolyLength(path.points);
    if(!best||length<best.length)best={site:s,path,length};
  }
  trip.site=best?.site||null;
  if(best)groundSupplyMove(f,best.path,'out');
}
function groundSupplyPlan(f,dt,r){
  if(f.groundGiving&&(!groundSupplyCanGive(f,f.groundGiving)||!groundSupplyNeeds(f.groundGiving,r,true)))groundSupplyCancelFocus(f);
  if(f.groundSupplyTrip)f.groundSupplyRetreat=null;
  const retreat=!f.groundSupplyTrip&&groundSupplyRetreatStep(f,r);
  const focus=f.groundGiving||null;
  f.groundSupplyCheckLeft=(f.groundSupplyCheckLeft||0)-dt;
  const revision=groundBridgeRevision,old=f.groundSupplyTargets;
  const refresh=f.groundSupplyCheckLeft<=1e-8||old?.focus!==focus||old?.revision!==revision;
  if(refresh){
    f.groundSupplyCheckLeft=r.giveRepath;
    f.groundSupplyTargets={focus,revision,targets:[]};
  }
  if(f.groundSupplyTrip){groundSupplyTripStep(f,r,refresh);return;}
  const moving=f.order?.groundSupplyMove;
  // 前線の移動はそのまま。集中の接近だけは通常の自動追従と区別する。
  if(!groundSupplyIdle(f)||f.groundSupply<=0||f.team===1&&groundTrainingEnemy(f))return;
  if(!refresh)return;
  const battalion=groundSupplyBattalion(f);
  const peers=focus?[focus]:groundSupplyPeers(f,battalion);
  const range=r.giveKm*GROUND_SCALE,targets=peers.filter(t=>groundSupplyNeeds(t,r,!!focus)&&groundSupplyInReach(f,t.pos,r));
  f.groundSupplyTargets.targets=targets;
  if(retreat)return;
  if(!focus&&(f.groundFrontOf||!battalion)){groundSupplyStopMove(f);return;}
  if(moving){
    const t=f.order.groundSupplyMoveTarget;
    if(f.order.path.bridgeRevision===revision){
      if(moving==='rear'){
        const center=groundSupplyCenter(peers);
        if(center&&groundDistanceTo({pos:center},{pos:t})<groundData().meta.cellKm*GROUND_SCALE)return;
      }else if(t&&peers.includes(t)&&groundSupplyNeeds(t,r,!!focus)&&groundSupplyInReach({...f,pos:f.order.dest},t.pos,r))return;
    }
    groundSupplyStopMove(f);
  }
  // 接近した相手には停車して配り、遠い部隊の間を往復するだけになるのを防ぐ。
  if(targets.includes(f.groundSupplyServing))return;
  f.groundSupplyServing=null;
  const far=focus?[focus]:peers.filter(t=>groundSupplyDemand(t,r)&&groundDistanceTo(f,t)>range);
  far.sort((a,b)=>groundDistanceTo(f,a)-groundDistanceTo(f,b));
  if(far.length&&!targets.includes(far[0])){
    const t=far[0];
    const path=groundSupplyApproach(f,groundSupplyNearSide(f,t.pos,r.approachKm),r,t);
    if(path)groundSupplyMove(f,path,focus?'focus':'follow',t);
    return;
  }
  if(!focus&&peers.length&&peers.every(t=>groundDistanceTo(f,t)>range)){
    const center=groundSupplyCenter(peers);
    const path=groundSupplyApproach(f,groundSupplyNearSide(f,center,r.followKm),r);
    if(path)groundSupplyMove(f,path,'rear',center);
  }
}
function groundSupplyGive(dt,netGains){
  const r=groundSupplyRules(),used=new Set(),trucks=fleets.filter(f=>f.alive&&!f.groundExited&&!f.groundApproach&&f.groundKind==='supply');
  for(const f of trucks){
    f.groundSupplyGiving=false;f.groundMoraleGiving=false;f.groundStockGiving=false;f.groundSupplyCount=0;
    groundSupplyPlan(f,dt,r);
  }
  // 手動・NPCの集中は自動分配より先に処理する。
  trucks.sort((a,b)=>Number(!!b.groundGiving)-Number(!!a.groundGiving));
  for(const f of trucks){
    if(f.order||f.groundMoved||f.groundSupplyTrip||f.groundSupply<=0||!groundSupplyIdle(f))continue;
    const focus=f.groundGiving;
    const targets=f.groundSupplyTargets.targets.filter(t=>!used.has(t)&&groundSupplyCanGive(f,t)&&groundSupplyNeeds(t,r,!!focus)&&groundDistanceTo(f,t)<=r.giveKm*GROUND_SCALE);
    if(!targets.length)continue;
    const share=r.give*dt/targets.length,received=new Set();
    // 先に全隊の物資を配り、その残りで士気を回復する。
    for(const t of targets){
      if(!focus&&!t.groundSupplyDemand)continue;
      const max=groundSupplyUnitMax(t);
      const extra=Math.min(share-(netGains.get(t)||0),max-t.groundSupply,f.groundSupply);
      if(extra<=0)continue;
      t.groundSupply+=extra;f.groundSupply-=extra;f.groundSupplyGiven+=extra;t.groundSupplyReceived+=extra;
      if(t.groundSupply>=max)t.groundSupplyDemand=false;
      f.groundStockGiving=true;received.add(t);
      if(op.groundDrill&&focus)groundDrillEvent('supplyFocusGain',f,{target:t,amount:extra});
    }
    for(const t of targets){
      if(groundSupplyGiveMissiles(f,t,r)){received.add(t);f.groundStockGiving=true;}
      if((received.has(t)||f.groundSupply>0)&&groundWasRestockArmor(t))received.add(t);
    }
    for(const t of targets){
      const morale=Math.min(share,groundMoraleUnitMax(t)*r.moraleGiveMax-t.groundMorale,f.groundSupply/r.moraleGiveCost);
      if(morale<=0)continue;
      t.groundMorale+=morale;f.groundSupply-=morale*r.moraleGiveCost;f.groundMoraleGiving=true;received.add(t);
    }
    // 割り算の誤差で0にならず、拠点へ戻り始めないのを防ぐ。
    if(f.groundSupply<1e-6)f.groundSupply=0;
    for(const t of received){used.add(t);t.groundSupplySource={unit:f};}
    f.groundSupplyCount=received.size;f.groundSupplyGiving=!!received.size;
    if(focus&&!groundSupplyNeeds(focus,r,true))groundSupplyCancelFocus(f);
  }
}
function groundAirStartInitial(){
  for(const f of fleets){
    if(!f.alive||f.embarked||!groundSupplyAir(f))continue;
    // 案内つきの演習の敵は置いた場所で待つ（手順のあいだ敵を動かさない）。tutorialInit は groundInit の後なので、reset の cfg で見る。
    if(f.team!==0&&op.tutorial&&typeof lastCfg!=='undefined'&&lastCfg?.tutorial)continue;
    f.groundAirExit=groundAirExitPoint(f);
    if(f.groundAirborneAtStart)continue;
    const task=groundCopyAirTask(f);
    groundClearOrders(f);
    f.groundAirTask=task;
    groundAirStartTransit(f,'return',f.pos.clone(),f.groundAirExit);
  }
}
function groundAirFinishTransit(f){
  f.groundAirTransit=null;
  if(f.groundAirState==='out'){
    f.groundAirState='base';f.groundAirLeft=groundSupplyRules().airBase;f.fireTarget=null;
    return;
  }
  const task=f.groundAirTask;f.groundAirState=null;f.groundAirTask=null;
  groundRestoreAirTask(f,task);
}
function groundAirStep(f,dt){
  const r=groundSupplyRules();
  if(f.groundAirState==='base'){
    const remaining=f.groundAirLeft-dt;
    f.groundAirLeft=Math.max(0,remaining);
    if(f.groundAirLeft<=1e-8){
      f.groundSupply=groundSupplyUnitMax(f);
      const rules=groundRuleSet();
      const unit=groundUnitRules(f,rules),flares=unit?.countermeasures?.flaresPerAircraft;
      for(const body of f.bodies||[]){
        if(!body.alive)continue;
        // 基地で修理も受ける: 落とされずに戻った機体は、受けた打撃の半分だけ耐久が戻る（ユーザー決定 2026-11-29）。落とされた機体は戻らない
        body.hp+=(body.max-body.hp)*(rules.supply.airRepairShare??.5);
        if(f.groundKind==='attack')body.bombsLeft=unit.bombs.perAircraft;
        if(f.groundKind==='fighter'){body.missilesLeft=rules.infrared.perBody;body.missileReadyAt=0;}
        if(flares!=null)body.flaresLeft=flares;
      }
      if(f.bodies)groundBodySync(f);
      groundAirStartTransit(f,'return',f.groundAirResume,f.groundAirExit);
      f.groundAirTransit.stepLeft=Math.max(0,-remaining);
    }
    return;
  }
  if(f.groundAirState)return;
  groundSupplySpend(f,r.airIdle*dt);
  // 爆弾を撃ち切ったら、機銃だけで少し（airGunAfterBombsSec）撃ってから帰る（ユーザー決定 2026-11-29「残りは機銃で少ししたら帰る」）。
  // 戦闘機もミサイルを撃ち切ったら同じく帰る。フレアの残りは見ない（ユーザー決定 2026-12-09）
  const bombsSpent=f.bodies?.length&&(f.groundKind==='attack'&&f.bodies.every(body=>!body.alive||body.bombsLeft===0)||
    f.groundKind==='fighter'&&f.bodies.every(body=>!body.alive||body.missilesLeft===0));
  if(bombsSpent)f.groundBombsSpentAt??=gameSec;else f.groundBombsSpentAt=null;
  const gunDone=bombsSpent&&gameSec-f.groundBombsSpentAt>=(r.airGunAfterBombsSec??0)-1e-8;
  if(f.groundSupply<=r.airReturn||gunDone){
    f.groundBombsSpentAt=null;
    const task=groundCopyAirTask(f);f.groundAirResume=f.pos.clone();
    f.groundAirExit??=groundAirExitPoint(f);
    groundClearOrders(f);
    f.groundAirTask=task;
    groundAirStartTransit(f,'out',f.groundAirExit);
  }
}
function groundSupplyAI(f){
  if(f.team!==1||!groundSupplyLand(f)||f.groundKind==='supply'||f.groundRout||f.groundSupplyAITimer>0)return;
  f.groundSupplyAITimer=groundSupplyRules().routRepath;
  const r=groundSupplyRules();
  if(f.groundRecover){if(f.groundSupply>=r.aiResume&&f.groundMorale>=r.aiResume){f.groundRecover=false;groundSupplyInternalMove(f,f.groundRecoverPost);return;}if(f.order)return;}
  else if(f.groundSupply>r.aiSupply&&f.groundMorale>r.aiMorale)return;
  const places=groundSites.filter(s=>s.owner===f.team&&!s.supplyContested&&(f.groundMorale<=r.aiMorale||groundSupplyAt({...f,pos:s.pos}).rate>0));
  const best=groundNearestRoute(f,places);if(!best)return;
  if(!f.groundRecover)f.groundRecoverPost=f.post.clone();f.groundRecover=true;
  if(groundDistanceTo(f,best.target)>GROUND_SCALE)groundSupplyInternalMove(f,best.target.pos,best.path);
}
function groundSupplyBefore(dt){
  if(groundAirSupplyActive())for(const f of fleets){
    if(groundSupplyAir(f)&&f.alive&&!f.groundExited&&!f.groundApproach&&!f.embarked&&!f.locked&&!groundStaticTarget(f)&&!groundTrainingEnemy(f)&&!groundScriptDescending(f)&&Number.isFinite(f.groundSupply))groundAirStep(f,dt);
  }
  if(!groundSupplyActive())return;
  if(op.groundDrill&&!groundSites.some(s=>s.id==='B'))groundSupplyDrillSetup(!!tutorial?.skipped);
  if(!groundSupplyNet)groundSupplyBuild();
  const r0=groundSupplyRules();
  for(const f of fleets){f.groundYielding=false;if(!f.alive||f.groundExited||f.groundApproach||f.embarked||groundStaticTarget(f)||(typeof groundScriptDescending==='function'&&groundScriptDescending(f)))continue;
    if((groundSupplyLand(f)||groundSupplyAir(f))&&!Number.isFinite(f.groundSupply))groundSupplyInitUnit(f);
    f.groundHitLeft=Math.max(0,(f.groundHitLeft||0)-dt);groundDirectDecay(f,dt,r0);if(groundSupplyLand(f))groundYieldStep(f,dt,r0);f.groundMoved=false;f.groundSupplyAITimer=Math.max(0,(f.groundSupplyAITimer||0)-dt);
    if(groundSupplyLand(f)){if(f.groundMorale<=0&&!f.groundRout)groundRoutStart(f);groundRoutStep(f,dt);groundSupplyStartTrip(f);if(!op.npc?.[f.team]||op.groundDrill)groundSupplyAI(f);}
  }
}
// 攻撃・速度の倍率と棒は、補給限界の超過を掛ける前の最大に対して測る。敗走・再集結も従来の数で判定する。
function groundMoraleMax(f){const r=groundSupplyRules();return r.max*(r.moraleMax?.[f?.groundKind]??1);}
function groundSupplyCapFactor(f){return f.team===0?1-groundSupplyPenalty/100:1;}
function groundSupplyUnitMax(f){return groundSupplyRules().max*groundSupplyCapFactor(f);}
function groundMoraleUnitMax(f){return groundMoraleMax(f)*groundSupplyCapFactor(f);}
// 味方の占領色は上限まで、それ以外は上限の80%。現在値を切り下げずに回復を止める。
function groundMoraleCap(f,at){return groundMoraleUnitMax(f)*(at.owner===f.team&&!at.contested?1:.8);}
function groundSupplyAfter(dt){
  for(const f of fleets)f.groundSupplySource=null;
  if(!groundSupplyActive())return;
  groundSupplyRoadCapture(dt);groundSupplyRefresh();const r=groundSupplyRules(),netGains=new Map(),d=WOS_TERRAIN[op.ground];
  for(const f of fleets){if(!f.alive||f.groundExited||f.groundApproach||f.embarked||!groundSupplyLand(f))continue;
    const flying=groundWasFlying(f);
    if(flying){
      if(!f.groundMoved)groundSupplySpend(f,groundRuleSet().wasFlight.idleSupplyPerSec[groundWasCruising(f)?'cruise':'low']*dt);
      // 同じステップで補給を受けても、移動や停止で使い切った時点の着陸を続ける。
      if(!groundScriptDescending(f))groundWasAutoLand(f);
    }
    groundSupplyDemand(f,r);
    groundSupplyStartTrip(f);
    const at=groundSupplyAt(f);f.groundSupplyRate=at.rate;
    const before=f.groundSupplyWait;f.groundSupplyWait=at.rate?before+dt:0;
    if(at.site&&at.rate>0&&f.groundSupplyWait>r.refillWait&&groundWasRestockArmor(f))f.groundSupplySource={site:at.site};
    if(groundSiteRestockMissiles(f,at,r))f.groundSupplySource={site:at.site};
    const gain=Math.min(groundSupplyUnitMax(f)-f.groundSupply,r.refill*(at.site?r.siteRefill??1:1)*at.rate*Math.min(dt,Math.max(0,f.groundSupplyWait-r.refillWait)));
    f.groundSupply+=gain;netGains.set(f,gain);
    if(f.groundSupply>=groundSupplyUnitMax(f))f.groundSupplyDemand=false;
    if(gain>0)f.groundSupplySource=at.site?{site:at.site}:{edge:at.edge};
    if(f.groundBuilding)groundSupplySpend(f,r.build*dt);
    const own=at.owner===f.team&&!at.contested;
    const gx=groundMapX(f.pos.x),gy=groundMapY(f.pos.z),type=d.terrain.cells[Math.floor(gy/d.meta.cellKm)*d.terrain.cols+Math.floor(gx/d.meta.cellKm)];
    if(!flying&&!own&&!f.groundRout&&r.terrainIdle.includes(type))f.groundMorale=Math.max(0,f.groundMorale-r.idleMorale*dt);
    const restBefore=f.groundRest;f.groundRest=!at.contested&&!f.groundMoved&&f.groundRout!=='routing'?restBefore+dt:0;
    const moraleCap=groundMoraleCap(f,at);
    if(f.groundRest>r.restWait&&f.groundMorale<moraleCap)f.groundMorale=Math.min(moraleCap,f.groundMorale+r.moraleRefill*(at.site&&own?r.siteMoraleRefill??1:1)*Math.min(dt,f.groundRest-r.restWait));
    if(f.groundRout==='regroup'&&f.groundMorale>=r.rally)f.groundRout=null;
    if(f.groundMorale<=0&&!f.groundRout)groundRoutStart(f);
  }
  groundSupplyGive(dt,netGains);
  for(const f of fleets)groundSupplyStartTrip(f);
}
function groundSupplyStatus(f){
  if(f.groundAirState)return f.groundAirState==='base'? `補給中（残り ${Math.ceil(f.groundAirLeft)}秒）`:f.groundAirState==='out'?'帰投中':'進入中';
  if(groundSupplyAir(f))return '飛行中';
  if(!groundSupplyActive())return '訓練前';
  if(f.groundRout)return f.groundRout==='routing'?'敗走中・操作不可':'再集結・移動と搭乗のみ';
  if(f.groundSupplyTrip)return {out:'補給に戻る途中',base:'拠点で補給中',return:'大隊へ戻る途中'}[f.groundSupplyTrip.phase];
  if(f.groundGiving)return '集中補給：'+f.groundGiving.name;
  if(f.groundSupplyGiving)return f.groundStockGiving?`大隊へ補給中（${f.groundSupplyCount}隊）`:'士気を回復中';
  if(!groundSupplyLand(f))return groundSupplyAir(f)?'飛行中':'対象外';
  const at=groundSupplyAt(f),capture=at.edge?.progress[f.team]||0;return (capture&&at.owner!==f.team?`道路占領 ${Math.floor(capture/groundRoadCaptureSeconds(at.edge)*100)}% / `:'')+(at.rate===1?'本営接続':at.rate===.5?'競合・半速補給':'接続なし');
}
function groundSupplyReadings(list){
  return [['groundMorale','士気'],['groundSupply','補給']].flatMap(([key,label])=>{
    const values=list.filter(f=>Number.isFinite(f[key])).map(f=>Math.max(0,Math.min(100,100*f[key]/(key==='groundMorale'?groundMoraleMax(f):groundSupplyRules().max))));
    return values.length?[{key,label,value:Math.round(values.reduce((a,b)=>a+b,0)/values.length),min:Math.floor(Math.min(...values)),low:values.some(v=>v<=30)}]:[];
  });
}
function groundSupplyOrdnanceRows(f){
  const {bodies,groundKind}=f;
  if(!bodies)return [];
  const unit=groundUnitRules(f),missiles=groundMissileCapacity(f);
  const flares=unit?.countermeasures;
  const ammo=groundKind==='attack'?['爆弾','bombsLeft',unit.bombs.perAircraft]:
    missiles?['ミサイル','missilesLeft',missiles]:null;
  return [ammo,flares&&['フレア','flaresLeft',flares.flaresPerAircraft]].filter(Boolean).map(([label,key,rounds])=>{
    const left=bodies.reduce((sum,body)=>sum+(body.alive?(body[key]??rounds):0),0);
    return `${label} ${left}/${rounds*bodies.length}`;
  });
}
function groundSupplyRosterText(list,aggregate=true){
  const rows=groundSupplyReadings(list).map(r=>`${r.label} ${r.value}%${aggregate?`（最低${r.min}%）`:''}`);
  if(list.length===1)rows.push(...groundSupplyOrdnanceRows(list[0]));
  if(aggregate&&list.some(f=>f.groundRout))rows.push(`敗走・再集結 ${list.filter(f=>f.groundRout).length}`);
  return rows.join('　');
}
// 名札・中隊タイル・旅団/大隊で同じ細い棒を使う。対象外には文字も棒も置かない。
function groundSupplyMeters(list){
  const rows=groundSupplyReadings(list);
  return rows.length?'<span class="ground-meters">'+rows.map(r=>`<span class="ground-track" data-meter="${r.key}" data-low="${r.low}" role="meter" aria-label="${r.label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${r.value}"><i style="width:${r.value}%"></i></span>`).join('')+'</span>':'';
}
function groundSupplyUpdateMeters(el,list){
  const html=groundSupplyMeters(list);if(el._groundMeters!==html){el._groundMeters=html;el.innerHTML=html;}
}
function groundSupplyHud(list){
  const button=document.getElementById('groundSupply'),status=document.getElementById('groundSupplyStatus');if(!button||!status)return;
  button.disabled=!groundSupplyActive()||list.length!==1||list[0].groundKind!=='supply'||!groundCommandAllowed(list[0],'give');
  if(button.disabled)groundSupplyAiming=false;
  button.setAttribute('aria-pressed',String(groundSupplyAiming));
  const net=groundSupplyNet,counts=[0,0,0],hqs=groundHQIds(0).map(id=>groundSites.find(s=>s.id===id)).filter(Boolean);
  if(net)for(const e of net.edges)if(e.owner===0){
    const rate=e.rates[0];if(rate===1)counts[0]++;else if(rate===.5)counts[1]++;else if(rate===0)counts[2]++;
  }
  const penalty=groundSupplyPenalty?`補給限界 超過 −${groundSupplyPenalty}% / `:'';
  const hqLabel=hqs.length?'本営：'+hqs.map(s=>s.name).join('・'):'本営なし';
  const detail=groundSupplyAiming?'集中補給する味方中隊をクリック（Escで取消）':`${hqLabel} / 接続${counts[0]} 半速${counts[1]} 切断${counts[2]}${list.length===1?' / '+groundSupplyStatus(list[0]):''}`;
  if(status.textContent!==penalty+detail)status.textContent=penalty+detail;
}
document.querySelectorAll('#groundSupply').forEach(b=>b.addEventListener('click',()=>{
  const list=orderTargets();if(list.length!==1||list[0].groundKind!=='supply'||!groundCommandAllowed(list[0],'give'))return;
  const aiming=!groundSupplyAiming;groundClearAiming();groundSupplyAiming=aiming;groundHud();
}));
// 既存の配置画面から利用。地上の配置では円外へ押し出さない。
function groundSupplyPlace(list,p){
  const hq=groundSites.find(s=>s.id===op.groundHQ?.[0]&&s.owner===0);if(!hq||!list.length||list.some(f=>f.embarked||groundMoveKind(f)==='air'||f.groundKind==='sea'))return false;
  const lead=list[0],mv=p.clone().sub(lead.pos),positions=list.map(f=>f.pos.clone().add(mv));
  if(positions.some((p,i)=>groundSiteRatio(hq,groundMapX(p.x),groundMapY(p.z))>1||!groundPass(groundMapX(p.x),groundMapY(p.z),groundMoveKind(list[i]))))return false;
  list.forEach((f,i)=>{f.pos.copy(positions[i]);f.pos.y=groundUnitHeight(f);f.home.copy(f.pos);f.post.copy(f.pos);groundClearOrders(f);for(const s of f.ships)s.pos.copy(f.pos);if(op.groundDrill)groundDrillEvent('supplyPlace',f,p);});return true;
}
function groundSupplyTile(f){
  return '<span class="ground-tile-meters">'+groundSupplyMeters([f])+'</span>'+
    (f.groundKind==='scout'?'<small class="ground-drone-stock"></small>':'')+
    (groundSupplyAir(f)?'<small class="ground-air-status" hidden></small>':'');
}
function groundSupplyUpdateTile(f){
  groundSupplyUpdateMeters(f.btn.querySelector('.ground-tile-meters'),[f]);
  const meters=groundSupplyRosterText([f],false);
  const status=groundSupplyStatus(f),air=f.btn.querySelector('.ground-air-status');
  if(air){air.hidden=!f.alive||!f.groundAirState;if(!air.hidden&&air.textContent!==status)air.textContent=status;}
  f.btn.setAttribute('aria-label',f.name+' / '+(meters?meters+' / ':'')+status);
}
function groundSupplyStartDeploy(only=null){
  if(!groundSupplyActive()||over)return;
  const hq=groundSites.find(s=>s.id===op.groundHQ[0]&&s.owner===0);if(!hq){groundSupplyMessage='本営がないため配置できません';return;}
  const list=(only||fleets).filter(f=>f.team===0&&!f.embarked&&groundMoveKind(f)!=='air'&&f.groundKind!=='sea'),d=WOS_TERRAIN[op.ground],slots=[];
  const xs=hq.area?.map(p=>p[0])??[hq.x-hq.radiusKm,hq.x+hq.radiusKm],ys=hq.area?.map(p=>p[1])??[hq.y-hq.radiusKm,hq.y+hq.radiusKm];
  for(let y=Math.min(...ys);y<=Math.max(...ys);y+=d.meta.cellKm)for(let x=Math.min(...xs);x<=Math.max(...xs);x+=d.meta.cellKm)
    if(groundSiteRatio(hq,x,y)<=1)slots.push(groundPoint(x,y));
  slots.sort((a,b)=>groundDistanceTo({pos:a},hq)-groundDistanceTo({pos:b},hq));
  const plan=[],used=new Set();
  for(const f of list){const p=slots.find(p=>!used.has(p)&&groundPass(groundMapX(p.x),groundMapY(p.z),groundMoveKind(f)));if(!p){groundSupplyMessage='本営内に配置できる場所が足りません';deploying=true;deployEl.hidden=false;deployEl.querySelector('p').textContent=groundSupplyMessage;document.getElementById('deployGo').disabled=true;return;}used.add(p);plan.push([f,p]);}
  for(const [f,p] of plan)groundSupplyPlace([f],p);
  deploying=true;deployZone.visible=false;deployEl.hidden=false;document.getElementById('deployGo').disabled=false;
  deployEl.querySelector('p').textContent='地上中隊を選び、本営の味方色の'+(hq.area?'範囲内':'円内')+'をクリックして配置します。航空・海上・搭載中隊は固定位置です。配置後に「作戦開始」を押してください。';
  if(list.length)select(list[0]);
  flyTo(hq.pos,new THREE.Vector3(0,1,.65),100);
  if(autoMode)endDeploy();
}
let groundSupplyMap=null;
function groundSupplyMapClear(){
  if(!groundSupplyMap)return;
  for(const line of groundSupplyMap.lines){line.parent?.remove(line);line.geometry.dispose();line.material.dispose();}
  for(const el of groundSupplyMap.labels)el.remove();groundSupplyMap=null;
}
// 受給の実増加があった自軍部隊だけ。網の表示欄を閉じても線は残す。
let groundSupplyLinks=new Map();
function groundSupplyLinksClear(){
  for(const line of groundSupplyLinks.values()){line.parent?.remove(line);line.geometry.dispose();line.material.dispose();}
  groundSupplyLinks.clear();
}
function groundSupplyLinkSource(f){
  const s=f.groundSupplySource;
  if(!groundSupplyActive()||!f.alive||f.embarked||f.team!==0||!s)return null;
  if(s.unit)return groundSupplyCanGive(s.unit,f)&&s.unit.groundSupplyGiving?s.unit.pos:null;
  const at=groundSupplyAt(f);
  if(!at.rate||s.site!==at.site||s.edge!==at.edge)return null;
  return s.site?s.site.pos:s.edge?groundPoint(s.edge.x,s.edge.y):null;
}
function groundSupplyLinksDraw(){
  const live=new Set();
  for(const f of fleets){
    const source=groundSupplyLinkSource(f);if(!source)continue;live.add(f);
    let line=groundSupplyLinks.get(f);
    if(!line){
      line=new THREE.Line(new THREE.BufferGeometry(),new THREE.LineDashedMaterial({color:0x8bdfff,transparent:true,opacity:.35,dashSize:.25,gapSize:.65,depthWrite:false}));
      line.renderOrder=5;groundVisuals.add(line);groundSupplyLinks.set(f,line);
    }
    const key=`${source.x},${source.z}/${f.pos.x},${f.pos.z}`;
    if(line.userData.key===key)continue;line.userData.key=key;
    const n=Math.max(1,Math.ceil(Math.hypot(source.x-f.pos.x,source.z-f.pos.z)/.5)),points=[];
    for(let i=0;i<=n;i++){const p=source.clone().lerp(f.pos,i/n);p.y=groundSurfaceHeight(p.x,p.z)+.24;points.push(p);}
    line.geometry.dispose();line.geometry=new THREE.BufferGeometry().setFromPoints(points);line.computeLineDistances();
  }
  for(const [f,line] of groundSupplyLinks)if(!live.has(f)){line.parent?.remove(line);line.geometry.dispose();line.material.dispose();groundSupplyLinks.delete(f);}
}
function groundSupplyDraw(){
  groundSupplyLinksDraw();
  const net=groundSupplyNet;
  if(!net||!(typeof groundLayerOn==='function'&&groundLayerOn('supply'))){groundSupplyMapClear();return;}   // 左下のマップの「補給網」（battle/ground-mission.js）
  if(groundSupplyMap?.key!==net.key){
    groundSupplyMapClear();groundSupplyMap={key:net.key,lines:[],labels:[]};
    for(const rate of [1,.5,0]){
      const edges=net.edges.filter(e=>!e.circle&&e.owner===0&&e.rates[0]===rate),points=[];
      for(const e of edges)for(let i=1;i<e.path.length;i++)for(const [x,y] of [e.path[i-1],e.path[i]]){const p=groundPoint(x,y);p.y+=.25;points.push(p);}
      const material=rate===1?new THREE.LineBasicMaterial({color:0x8bdfff,transparent:true,opacity:.9,depthWrite:false}):new THREE.LineDashedMaterial({color:0x8bdfff,transparent:true,opacity:rate===.5?.8:.35,dashSize:rate===.5?1:.3,gapSize:rate===.5?1:1.5,depthWrite:false});
      const line=new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points),material);line.computeLineDistances();groundVisuals.add(line);groundSupplyMap.lines.push(line);
      // 最大各2枚の小さな文字札。敵の位置や名前は載せない。
      for(let i=0;i<Math.min(2,edges.length);i++){
        const e=edges[Math.floor((i+.5)*edges.length/Math.min(2,edges.length))],el=document.createElement('small');el.className='ground-supply-point';el.textContent=rate===1?'補給 接続':rate===.5?'補給 半速':'補給 切断';el.supplyPos=groundPoint(e.x,e.y);labelsEl.appendChild(el);groundSupplyMap.labels.push(el);
      }
    }
  }
  for(const el of groundSupplyMap.labels){const p=proj(el.supplyPos);el.hidden=p.z>1;el.style.transform=`translate(${p.x}px,${p.y}px) translate(-50%,-100%)`;}
}

let groundRoadLabels=[];
function groundRoadLabelsClear(){groundRoadLabels.forEach(el=>el.remove());groundRoadLabels=[];}
function groundRoadLabelsDraw(){
  if(!groundSupplyActive()||!groundSupplyNet){groundRoadLabelsClear();return;}
  const focus=orderTargets()[0],placed=[];let count=0;
  const edges=groundSupplyNet.edges.filter(e=>!e.circle&&(e.knownContested||(e.knownProgress||[]).some((p,i)=>p>0&&e.knownOwner!==i)));
  if(focus){const x=groundMapX(focus.pos.x),y=groundMapY(focus.pos.z);edges.sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y));}
  for(const e of edges){
    const p=proj(groundPoint(e.x,e.y).add(new THREE.Vector3(0,1,0)));
    if(p.z>1||p.x<0||p.x>innerWidth||p.y<0||p.y>innerHeight||placed.some(q=>Math.abs(q.x-p.x)<170&&Math.abs(q.y-p.y)<28))continue;
    placed.push(p);let el=groundRoadLabels[count++];
    if(!el){el=document.createElement('div');el.className='ground-road-label';labelsEl.appendChild(el);groundRoadLabels.push(el);}
    el.hidden=false;el.style.transform=`translate(${p.x}px,${p.y}px) translate(-50%,-100%)`;
    el.textContent='道路 · '+groundCaptureReadout(e,groundRoadCaptureSeconds(e,e.knownOwner));
    el.style.color=e.knownContested?'#e2c58a':e.knownOwner===1?'#ff998b':'#8bdfff';
  }
  groundRoadLabels.slice(count).forEach(el=>el.hidden=true);
}
