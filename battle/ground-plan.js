/* 地上作戦の共有命令。線はクリック2回の直線か、ドラッグで引く曲線（ユーザーの指示 2026-11-20・11-21）。保存形式は変えず作戦中だけ保持。
   線は点の並び（pts）で持つ。直線は [始点, 終点] の2点。side は前の側（線の向きの左の法線 (-tz,tx) の側なら +1、反対なら -1） */
let groundLineStart=null,groundLinePts=null,groundLinePointer=null,groundLineStroke=null,groundPlanMessage='',groundPlanVisual=null;
let groundFronts=[],groundFrontNextId=1,groundFrontCheckAt=0,groundFrontEditing=null;
let groundPlanEditing=null;
let groundEditHover=null,groundEditChoice=null,groundEditDrag=null,groundEditReturn=false,groundEditPress=null;
let groundEditSelected=[],groundEditMode='edit',groundEditMergeFrom=null;
function groundFrontAvailable(f){
  return f.alive&&!f.groundDrone&&f.team===0&&!f.locked&&!f.embarked&&!f.groundRout&&groundCommandAllowed(f,'move');
}
function groundPlanUnits(list=orderTargets()){return list.filter(groundFrontAvailable);}
function groundPlanPartial(list){
  const selected=new Set(list);
  return list.some(f=>{
    const front=f.groundFrontOf;
    return front?.plan&&front.members.some(u=>u.alive&&u.team===0&&!u.groundExited&&!selected.has(u));
  });
}
const GROUND_PLAN_PARTIAL='計画のある前線の全隊を選択してください';
function groundPlanCancelInput(){
  groundLineStart=groundLinePts=groundLinePointer=groundLineStroke=groundFrontEditing=null;
  groundPlanEditing=null;
  if(groundEditPress?.timer)clearTimeout(groundEditPress.timer);
  groundEditHover=groundEditDrag=groundEditPress=null;groundEditReturn=false;groundEditSelected=[];
  groundEditMode='edit';groundEditMergeFrom=null;
  groundEditCloseChoice();
  groundPlanClosePalette();
  groundPlanMessage='';
}
function groundPlanReset(){
  groundPlanCancelInput();
  for(const front of groundFronts)for(const f of front.members)groundFrontClearMember(f);
  groundFronts=[];groundFrontNextId=1;groundFrontCheckAt=0;
  if(groundPlanVisual){
    for(const m of Object.values(groundPlanVisual.meshes)){m.parent?.remove(m);m.geometry.dispose();m.material.dispose();}
    groundPlanVisual=null;
  }
}
function groundPlanEditable(list=orderTargets()){
  return groundFronts.length>0||typeof groundAirPatrolEditing==='function'&&groundAirPatrolEditing(list);
}
function groundPlanToggle(mode){
  const active=groundWorkAiming===mode||mode==='edit'&&groundEditReturn;
  const list=groundPlanUnits();
  if(!op.ground||over||deploying||(mode==='edit'?!active&&!groundPlanEditable():!list.length||groundPlanPartial(orderTargets())))return;
  const next=active?null:mode;
  groundClearAiming();groundWorkAiming=next;groundHud();
}
/* 線の形: 点の並びと、始点からの長さの累計。重なった点は除く */
function groundPlanLine(pts){
  const P=[],cum=[];
  for(const p of pts){if(P.length&&Math.hypot(p.x-P[P.length-1].x,p.z-P[P.length-1].z)<1e-6)continue;cum.push(P.length?cum[cum.length-1]+Math.hypot(p.x-P[P.length-1].x,p.z-P[P.length-1].z):0);P.push(p);}
  return {pts:P,cum,len:cum[cum.length-1]||0};
}
// 始点から s の長さの点
function groundPlanAt(L,s){
  if(L.pts.length<2)return {x:L.pts[0]?.x||0,y:L.pts[0]?.y||0,z:L.pts[0]?.z||0};
  s=Math.max(0,Math.min(L.len,s));let i=1;while(i<L.pts.length-1&&L.cum[i]<s)i++;
  const a=L.pts[i-1],b=L.pts[i],t=(s-L.cum[i-1])/(L.cum[i]-L.cum[i-1]);
  return {x:a.x+(b.x-a.x)*t,y:(a.y||0)+((b.y||0)-(a.y||0))*t,z:a.z+(b.z-a.z)*t};
}
// s での線の向き（前後 w の幅でならす。直線なら線の向きそのもの）
function groundPlanDir(L,s,w){
  const a=groundPlanAt(L,Math.max(0,s-w)),b=groundPlanAt(L,Math.min(L.len,s+w)),d=Math.hypot(b.x-a.x,b.z-a.z);
  if(d>1e-9)return {x:(b.x-a.x)/d,z:(b.z-a.z)/d};
  const p=L.pts[0],q=L.pts[L.pts.length-1],e=Math.hypot(q.x-p.x,q.z-p.z)||1;return {x:(q.x-p.x)/e,z:(q.z-p.z)/e};
}
// p にいちばん近い線の上の点: 始点からの長さ s と、p のある側（+1/-1。線の上なら 0）
function groundPlanNearest(L,p){
  let best={d:Infinity,s:0,side:0};
  for(let i=1;i<L.pts.length;i++){
    const a=L.pts[i-1],b=L.pts[i],dx=b.x-a.x,dz=b.z-a.z,l2=dx*dx+dz*dz,t=l2?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/l2)):0;
    const d=Math.hypot(p.x-a.x-dx*t,p.z-a.z-dz*t);
    if(d<best.d-1e-9){const c=-dz*(p.x-a.x)+dx*(p.z-a.z);best={d,i,t,s:L.cum[i-1]+Math.sqrt(l2)*t,side:Math.abs(c)<1e-9?0:Math.sign(c)};}
  }
  return best;
}
// 前の側: 線のどちら側に p があるか。線の上なら null（自軍の隊の反対側に任せる）
function groundPlanSide(pts,p,margin=0){
  const L=groundPlanLine(pts);if(L.len<1e-6||!p)return null;
  const {d,side}=groundPlanNearest(L,p);return d<=margin?null:side||null;
}
const GROUND_PLAN_FRONT=new Set(['infantry','heavyInfantry','commando','vehicle','was','mechanicalAssault','scout']);
// 後ろの列（自走砲・補給など）の深さ（ユーザーの指示 2026-11-22「もう少し下げてください」で1kmから2km。仮）
const GROUND_PLAN_ROW_KM=2,GROUND_FRONT_SINGLE_KM=1,GROUND_FRONT_BREACH_KM=3,GROUND_FRONT_LOST_SEC=30;
const GROUND_FRONT_CHASE_AHEAD_KM=7,GROUND_FRONT_CHASE_BEHIND_KM=35;
const GROUND_FRONT_CHECK_SEC=.5,GROUND_FRONT_SAMPLES=64;
const groundPlanDistance=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z);
function groundFrontPresent(front){return front.members.filter(f=>!f.groundFrontAway&&!groundFrontBusy(f,front));}
function groundFrontSort(list,L){
  const a=L.pts[0],b=L.pts[L.pts.length-1];
  return list.map(f=>({f,s:groundPlanNearest(L,f.pos).s,along:(f.pos.x-a.x)*(b.x-a.x)+(f.pos.z-a.z)*(b.z-a.z)}))
    .sort((a,b)=>a.s-b.s||a.along-b.along||a.f.id-b.f.id).map(({f})=>f);
}
function groundPlanFace(L,s,side){
  const d=groundPlanDir(L,s,.5*GROUND_SCALE);
  return {x:-d.z*side,z:d.x*side};
}
function groundPlanSlots(list,pts,side){
  const L=groundPlanLine(pts),slots=[];
  const front=list.filter(f=>GROUND_PLAN_FRONT.has(f.groundKind)),back=list.filter(f=>!GROUND_PLAN_FRONT.has(f.groundKind));
  for(const [row,offset] of [[front,0],[back,GROUND_PLAN_ROW_KM*GROUND_SCALE]]){
    for(const [i,f] of row.entries()){
      const fraction=(i+.5)/row.length,s=L.len*fraction,q=groundPlanAt(L,s),face=groundPlanFace(L,s,side);
      const dest=new THREE.Vector3(q.x-face.x*offset,q.y,q.z-face.z*offset);
      slots.push({f,dest,fraction,offset,line:{width:L.len/row.length,face}});
    }
  }
  return slots;
}
function groundFrontDefaultSide(L,list){
  const c=list.reduce((v,f)=>v.add(f.pos),new THREE.Vector3()).divideScalar(list.length||1);
  return groundPlanNearest(L,c).side>=0?-1:1;
}
function groundFrontFromUnits(list,planLine){
  const row=list.filter(f=>GROUND_PLAN_FRONT.has(f.groundKind));
  const members=groundFrontSort(row.length?row:list,planLine),L=groundPlanLine(members.map(f=>f.pos));
  let pts;
  if(L.len<1e-6){
    const p=members[0].pos,d=groundPlanDir(planLine,groundPlanNearest(planLine,p).s,.5*GROUND_SCALE);
    const v=new THREE.Vector3(d.x,0,d.z).multiplyScalar(GROUND_FRONT_SINGLE_KM*GROUND_SCALE/2);
    pts=[p.clone().sub(v),p.clone().add(v)];
  }else{
    pts=L.pts.map(p=>p.clone());
    const last=pts.length-1;
    pts[0].lerp(pts[1],-.5);pts[last].lerp(L.pts[last-1],-.5);
  }
  const line=groundPlanLine(pts),mid=groundPlanAt(planLine,planLine.len/2);
  return {pts,side:groundPlanNearest(line,mid).side||-groundFrontDefaultSide(line,list)};
}
/* ref は元の線の点の並び（両端の近さの合計で合わせる。前線に直角な計画でも隊が入れ違わない）か、始点1つ */
function groundFrontAlign(pts,side,ref){
  const a=Array.isArray(ref)?ref[0]:ref,b=Array.isArray(ref)?ref[ref.length-1]:null,first=pts[0],last=pts[pts.length-1];
  const reverse=b?groundPlanDistance(a,last)+groundPlanDistance(b,first)<groundPlanDistance(a,first)+groundPlanDistance(b,last):
    groundPlanDistance(a,last)<groundPlanDistance(a,first);
  return {pts:reverse?[...pts].reverse():pts,side:reverse?-side:side};
}
function groundFrontCreate(line,list){
  const front={id:groundFrontNextId++,pts:line.pts,side:line.side,members:groundFrontSort(list,groundPlanLine(line.pts)),
    plan:null,nextPlans:[],advance:null,custom:new Map(),passed:new Map(),slots:[],retryRevision:null,mergedColor:null};
  groundFronts.push(front);
  for(const f of front.members){groundFrontClearMember(f);f.groundFrontOf=front;}
  return front;
}
function groundFrontClearMember(f){
  f.groundFrontOf=null;f.groundFrontAway=false;f.groundFrontEngagement=null;f.groundFrontRecallTarget=null;
}
function groundFrontOwnOrder(f,front){return f.order?.groundFrontId===front.id;}
function groundFrontStopOrder(f){
  f.order=null;dropArrow(f.arrow);f.arrow=null;f.strike=null;
}
function groundFrontRemoveMembers(list){
  const affected=new Set();
  for(const f of list){
    const front=f.groundFrontOf;if(!front)continue;
    affected.add(front);groundFrontClearMember(f);
    front.members=front.members.filter(u=>u!==f);front.custom.delete(f);front.passed.delete(f);
    front.advance?.origins.delete(f);front.advance?.detouring.delete(f);
    if(groundFrontOwnOrder(f,front))groundFrontStopOrder(f);
  }
  for(const front of affected){
    if(front.members.length)groundFrontRefresh(front);
    else{
      front.plan=front.advance=null;front.nextPlans=[];front.slots=[];
      groundFronts=groundFronts.filter(other=>other!==front);
    }
  }
}
function groundFrontBusy(f,front){
  return !groundFrontAvailable(f)||f.order&&!groundFrontOwnOrder(f,front)||f.queue?.length||f.pending||
    f.groundAirTask||f.groundBuilding||f.groundUnloading||f.bandTo||
    (f.groundSupplyTrip?f.groundSupplyTrip.front!==front:!!(f.groundGiving||f.groundSupplyRetreat))||
    f.groundAreaSalvo||f.groundBombRun||(f.groundVolley&&!f.groundVolley.ledger?.target);
}
// 航空機は旋回中にも距離を積算するので、通過した経由地は飛行側の到達位置で数える。
function groundFrontAirWaypoints(o){return o.path.pts.slice(o.path.atIndex-1);}
function groundFrontViaIndex(front,f){
  const passed=front.passed.get(f)||0,o=f.order;
  if(!front.advance||o?.groundAdvance!==front.advance.group||!o.path)return passed;
  const remaining=groundFlyingAircraft(f)?groundFrontAirWaypoints(o).length:
    o.path.at.filter(s=>s>o.path.s+1e-8).length;
  return Math.max(passed,(front.custom.get(f)?.points.length||0)-Math.max(0,remaining-1));
}
function groundFrontRememberVia(f){
  const front=f.groundFrontOf;
  if(front?.advance&&f.order?.groundAdvance===front.advance.group&&front.custom.has(f))
    front.passed.set(f,groundFrontViaIndex(front,f));
}
const GROUND_FRONT_CORRIDOR_MARGIN_KM=.3,GROUND_FRONT_CROSS_NEAR_KM=.9;
const groundFrontTurn=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
function groundFrontEdgesCross(a,b,c,d){
  return groundFrontTurn(a,b,c)*groundFrontTurn(a,b,d)<0&&groundFrontTurn(c,d,a)*groundFrontTurn(c,d,b)<0;
}
function groundFrontCorridor(from,to){
  const a=from[0],b=from[from.length-1],c=to[0],d=to[to.length-1];
  // 近い端を先に試す。つなぎが互いに、または曲線の途中で交差するときはもう一方を試す。
  const crosses=(start,end)=>{
    if(groundFrontEdgesCross(b,start,end,a))return true;
    return [from,to].some(line=>line.some((p,i)=>i&&(
      groundFrontEdgesCross(b,start,line[i-1],p)||groundFrontEdgesCross(end,a,line[i-1],p)
    )));
  };
  let reverse=groundPlanDistance(b,d)<=groundPlanDistance(b,c);
  const [start,end]=reverse?[d,c]:[c,d];
  if(crosses(start,end)&&!crosses(end,start))reverse=!reverse;
  return [...from,...(reverse?[...to].reverse():to)];
}
function groundFrontHull(points){
  const sorted=[...points].sort((a,b)=>a.x-b.x||a.z-b.z);
  const chain=list=>{
    const edge=[];
    for(const p of list){
      while(edge.length>=2&&groundFrontTurn(edge[edge.length-2],edge[edge.length-1],p)<=0)edge.pop();
      edge.push(p);
    }
    return edge.slice(0,-1);
  };
  return sorted.length<2?sorted:[...chain(sorted),...chain(sorted.reverse())];
}
function groundFrontInCorridor(p,polygon){
  const margin=(GROUND_FRONT_CORRIDOR_MARGIN_KM*GROUND_SCALE)**2;
  let inside=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const a=polygon[j],b=polygon[i],dx=b.x-a.x,dz=b.z-a.z,x=p.x-a.x,z=p.z-a.z;
    const l2=dx*dx+dz*dz,t=l2?Math.max(0,Math.min(1,(x*dx+z*dz)/l2)):0;
    if((x-t*dx)**2+(z-t*dz)**2<=margin)return true;
    if((a.z>p.z)!==(b.z>p.z)&&x<dx*z/dz)inside=!inside;
  }
  return inside;
}
function groundFrontCrossings(data){
  const {bridges,fords}=data.objects;
  return [...bridges,...fords,...groundBridges.filter(b=>b.complete&&b.hp>0)]
    .map(b=>({river:b.river,pos:b.pos||groundPoint(b.x,b.y)}));
}
// 最初に横切った川を調べる。橋や浅瀬以外から渡れる隊にも回廊の候補を出す。
function groundFrontFirstCrossing(path,rivers){
  for(let i=1;i<path.points.length;i++){
    const a=path.points[i-1],b=path.points[i],dx=b.x-a.x,dz=b.z-a.z;
    let first=null;
    for(const {id,points} of rivers)for(let j=1;j<points.length;j++){
      const p=points[j-1],q=points[j],ex=q.x-p.x,ez=q.z-p.z,den=dx*ez-dz*ex;
      if(Math.abs(den)<1e-9)continue;
      const x=p.x-a.x,z=p.z-a.z,t=(x*ez-z*ex)/den,u=(x*dz-z*dx)/den;
      if(t>=0&&t<=1&&u>=0&&u<=1&&(!first||t<first.t))first={id,t};
    }
    if(first)return {river:first.id,x:a.x+dx*first.t,z:a.z+dz*first.t};
  }
  return null;
}
function groundFrontCrossed(path,rivers,crossings){
  const at=groundFrontFirstCrossing(path,rivers);
  if(!at)return null;
  let nearest=null,distance=GROUND_FRONT_CROSS_NEAR_KM*GROUND_SCALE;
  for(const c of crossings){
    if(c.river!==at.river)continue;
    const d=groundPlanDistance(at,c.pos);
    if(d<=distance){nearest=c;distance=d;}
  }
  return nearest;
}
// 単位容量の最小費用流。渡河点の使用数の二乗和を先に最小にし、同じ均等さなら道の見積もりの合計を最小にする。
// すでに中継地点で指定された隊も、各渡河点の初期の使用数に含める。
function groundFrontAssignCrossings(candidates,crossings,loads){
  const n=candidates.length,m=crossings.length,sink=n+m+1;
  const graph=Array.from({length:sink+1},()=>[]);
  const add=(from,to,cost)=>{
    const edge={to,cost,cap:1,reverse:graph[to].length};
    graph[to].push({to:from,cost:-cost,cap:0,reverse:graph[from].length});
    graph[from].push(edge);
    return edge;
  };
  const priority=1+candidates.reduce((sum,choices)=>sum+Math.max(...choices.map(c=>c.cost)),0);
  const edges=candidates.map((choices,i)=>{
    add(0,i+1,0);
    return choices.map(({crossing,cost})=>({crossing,edge:add(i+1,n+1+crossings.indexOf(crossing),cost)}));
  });
  crossings.forEach((c,j)=>{
    const initial=loads.get(c)||0;
    for(let i=0;i<n;i++)add(n+1+j,sink,priority*(2*(initial+i)+1));
  });
  for(let flow=0;flow<n;flow++){
    const dist=Array(graph.length).fill(Infinity),prev=[];dist[0]=0;
    for(let pass=1;pass<graph.length;pass++){
      let changed=false;
      graph.forEach((list,from)=>list.forEach(edge=>{
        if(edge.cap&&dist[from]+edge.cost<dist[edge.to]-1e-8){
          dist[edge.to]=dist[from]+edge.cost;prev[edge.to]={from,edge};changed=true;
        }
      }));
      if(!changed)break;
    }
    for(let to=sink;to!==0;){
      const {from,edge}=prev[to];edge.cap=0;graph[to][edge.reverse].cap=1;to=from;
    }
  }
  return edges.map(list=>list.find(({edge})=>!edge.cap).crossing);
}
const GROUND_FRONT_DETOUR_KM=1.5; // 仮: 計画線の端の外側と後ろにそれぞれ離す
function groundPlanAdvanceSlots(front,plan=front.plan,members=groundFrontPresent(front)){
  return groundPlanDetourSlots(front,plan,groundPlanSlots(members,plan.pts,plan.side));
}
function groundPlanDetourSlots(front,plan,slots){
  const L=groundPlanLine(plan.pts);
  const out=slots.map(s=>{
    const {f,fraction}=s,origin=front.advance?.origins.get(f)||f.pos;
    if(front.custom.has(f)||groundPlanNearest(L,origin).side!==plan.side)return s;
    return {...s,detourFirst:fraction<.5};
  });
  // 中継点は1か所に重ねず、少しずつ並べる（ユーザーの指示 2026-11-22「ただ一点で重なるのではなく、少しそこは少し並べてください矢印を」）。
  // 端に近い持ち場の隊ほど外側（並びの順を保ち、矢印が交差しない）
  for(const first of [true,false]){
    const group=out.filter(s=>s.detourFirst===first).sort((a,b)=>(first?1:-1)*(b.fraction-a.fraction));
    group.forEach((s,i)=>{s.detourSpread=i*GROUND_FRONT_DETOUR_SPREAD_KM*GROUND_SCALE;});
  }
  return out;
}
const GROUND_FRONT_DETOUR_SPREAD_KM=.3; // 仮: 同じ端の中継点どうしの間隔
const GROUND_FRONT_DETOUR_FRONT_KM=.5; // 仮: 中継点の手前の外側の点を、線の前へ出す距離
function groundFrontDetourPoint(L,side,first,depth,spread=0){
  const s=first?0:L.len,end=groundPlanAt(L,s),d=groundPlanDir(L,s,.5*GROUND_SCALE);
  const out=(first?-1:1)*(GROUND_FRONT_DETOUR_KM*GROUND_SCALE+spread);
  return new THREE.Vector3(end.x+d.x*out+d.z*side*depth,0,end.z+d.z*out-d.x*side*depth);
}
function groundFrontDetourPath(L,side,from,via,dest,kind,shallow=false){
  const path=groundMovePath(from,[...via,dest],kind,true);
  if(!path||groundPlanNearest(L,path.points.at(-2)).side!==-side)return null;
  // 浅い中継点を使うときは、最終区間だけでなく手前の区間も計画線を横切らないことを確かめる。
  if(shallow&&path.points.some((p,i)=>i&&L.pts.some((q,j)=>j&&
    groundFrontEdgesCross(path.points[i-1],p,L.pts[j-1],q))))return null;
  return path;
}
function groundFrontDetourRoute(L,side,{f,dest,detourFirst:first,detourSpread=0},kind,front){
  const onFront=groundPlanNearest(L,f.pos).side===side;
  const previous=front.advance&&front.slots.find(s=>s.f===f);
  const order=f.order?.groundAdvance===f.groundFrontOf?.advance?.group?f.order:null;
  const remaining=order?.path?(groundFlyingAircraft(f)?groundFrontAirWaypoints(order):pathLeft(order)):[];
  const hasRemaining=p=>p&&remaining.some(q=>groundPlanDistance(q,p)<1e-6);
  // 中継点を過ぎた隊は、離脱などで持ち場が変わっても引き返さない。
  if(!onFront&&!hasRemaining(previous?.detourVia))return null;
  const distance=GROUND_FRONT_DETOUR_KM*GROUND_SCALE;
  const rear=depth=>groundFrontDetourPoint(L,side,first,depth,detourSpread);
  const target=rear(distance),cell=groundData().meta.cellKm;
  const x=Math.floor(groundMapX(target.x)/cell),y=Math.floor(groundMapY(target.z)/cell),nearby=[];
  for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)nearby.push(groundPoint((x+i+.5)*cell,(y+j+.5)*cell));
  nearby.sort((a,b)=>groundPlanDistance(a,target)-groundPlanDistance(b,target));
  // 中継点の手前に、線の端の外側（線の前の側）の点を通り、外周に沿って回る
  // （ユーザーの指示 2026-11-22「そこの点以外ももっと外周によらせて」）。通れなければ省く
  const corner=rear(-GROUND_FRONT_DETOUR_FRONT_KM*GROUND_SCALE);
  // 同じ端を回る道の引き直しでは、通過済みの外側の点に戻らない。
  const pastCorner=previous?.detourFirst===first&&hasRemaining(previous.detourVia)&&
    (previous.pastDetourCorner||previous.detourCorner&&!hasRemaining(previous.detourCorner));
  const useCorner=onFront&&!pastCorner&&groundPass(groundMapX(corner.x),groundMapY(corner.z),kind);
  const tryPoint=(detourVia,shallow=false)=>{
    if(groundPlanNearest(L,detourVia).side!==-side||!groundPass(groundMapX(detourVia.x),groundMapY(detourVia.z),kind))return null;
    const around=useCorner&&groundFrontDetourPath(L,side,f.pos,[corner,detourVia],dest,kind,shallow);
    if(around)return {detourCorner:corner,detourVia,path:around,shallow};
    const path=groundFrontDetourPath(L,side,f.pos,[detourVia],dest,kind,shallow);
    return path?{detourVia,path,shallow,...(pastCorner?{pastDetourCorner:true}:{})}:null;
  };
  for(const p of [target,...nearby]){
    const route=tryPoint(p);if(route)return route;
  }
  // 地図の端や水で通れない場合も、端の外側への距離は保ち、後ろへの距離だけを線の0.5km後ろまで浅くする。
  for(const depth of [distance*.75,distance*.5,.5*GROUND_SCALE]){
    const route=tryPoint(rear(depth),true);if(route)return route;
  }
  return null;
}
function groundFrontRoutes(front,slots,advance,fixed=[],affected=null){
  const wheel=advance&&front.plan?groundFrontWheel(front.advance?.from||front.pts,front.plan.pts):null;
  const planLine=advance&&front.plan?groundPlanLine(front.plan.pts):null;
  const selected=affected?slots.filter(s=>affected.has(s.f)):slots;
  const routes=selected.map(s=>{
    const {f,dest}=s,kind=groundMoveKind(f);
    const custom=advance&&front.custom.get(f);
    if(custom){
      const via=custom.points.slice(groundFrontViaIndex(front,f));
      return {...s,path:groundMovePath(f.pos,[...via,dest],kind,true)};
    }
    const detour=planLine&&s.detourFirst!==undefined&&groundFrontDetourRoute(planLine,front.plan.side,s,kind,front);
    if(detour)return {...s,...detour};
    // 進撃は道路に寄らない短い道（ユーザーの指示 2026-11-21「できるだけ最短ルート（直線ルート）」）。前線への整列は今までどおり早く着く道
    const keepsPace=!front.advance?.detouring?.has(f);
    const arc=wheel&&keepsPace&&kind!=='air'?groundFrontWheelVia(wheel,f,dest):[];
    const path=arc.length&&groundMovePath(f.pos,[...arc,dest],kind,advance)||groundMovePath(f.pos,[dest],kind,advance);
    return {...s,path,keepsPace};
  });
  if(wheel){
    const turning=routes.filter(r=>r.keepsPace);
    const length=r=>r.path?groundPolyLength(r.path.points):0,longest=Math.max(0,...turning.map(length));
    const longestFixed=Math.max(0,...fixed.filter(r=>r.pace>0).map(r=>length(r)/r.pace));
    const lengthForPace=Math.max(longest,longestFixed);
    for(const r of turning)r.pace=lengthForPace>1e-6?Math.max(GROUND_FRONT_WHEEL_MIN_PACE,length(r)/lengthForPace):1;
  }
  if(!routes.length)return routes;
  const data=groundData(),crossings=groundFrontCrossings(data);
  if(!crossings.length)return routes;
  const from=front.advance?.from||front.pts;
  const corridor=advance?groundFrontCorridor(from,front.plan.pts):groundFrontHull([
    ...from,...(front.members?groundFrontPresent(front):slots.map(({f})=>f)).map(f=>f.pos)
  ]);
  const eligible=crossings.filter(({pos})=>groundFrontInCorridor(pos,corridor));
  if(!eligible.length)return routes;
  const rivers=data.water.rivers.map(r=>({id:r.id,points:r.points.map(([x,y])=>({x:groundWorldX(x),z:groundWorldZ(y)}))}));
  const loads=new Map(),pending=new Map(),count=c=>loads.set(c,(loads.get(c)||0)+1);
  for(const {f,path} of fixed){
    if(!path||['air','sea'].includes(groundMoveKind(f)))continue;
    const crossed=groundFrontCrossed({points:[f.pos,...path.points.slice(path.atIndex)]},rivers,crossings);
    if(crossed)count(crossed);
  }
  for(const route of routes){
    const {f,dest,path,detourVia}=route;
    if(!path||['air','sea'].includes(groundMoveKind(f)))continue;
    if(advance&&front.custom.has(f)){
      const crossed=groundFrontCrossed(path,rivers,crossings);
      if(crossed)count(crossed);
      continue;
    }
    const crossed=groundFrontFirstCrossing(path,rivers);
    if(!crossed)continue;
    // 回り込んだあと、計画線の前の側へ戻る渡河点は割り当てない。
    const choices=eligible.filter(c=>c.river===crossed.river&&
        (!detourVia||groundPlanNearest(planLine,c.pos).side!==front.plan.side))
      .map(crossing=>({crossing,cost:groundPlanDistance(detourVia||f.pos,crossing.pos)+groundPlanDistance(crossing.pos,dest)}));
    if(!choices.length)continue;
    if(!pending.has(crossed.river))pending.set(crossed.river,[]);
    pending.get(crossed.river).push({route,choices});
  }
  for(const [river,list] of pending){
    const candidates=eligible.filter(c=>c.river===river);
    const assigned=candidates.length===1?list.map(()=>candidates[0]):
      groundFrontAssignCrossings(list.map(r=>r.choices),candidates,loads);
    list.forEach(({route},i)=>{
      const {f,dest,detourCorner,detourVia,shallow}=route,kind=groundMoveKind(f),crossing=assigned[i].pos;
      const via=detourCorner?[detourCorner,detourVia,crossing]:[detourVia,crossing];
      const path=detourVia?groundFrontDetourPath(planLine,front.plan.side,f.pos,via,dest,kind,shallow):
        groundMovePath(f.pos,[crossing,dest],kind,advance);
      if(path)route.path=path;
    });
  }
  return routes;
}
function groundFrontIssue(front,{f,dest,path,line,pace,detourVia}){
  if(front.advance&&detourVia){front.advance.detour=true;front.advance.detouring.add(f);}
  f.queue=[];
  order(f,{type:'move',dest,groundPreparedPath:path,groundFrontId:front.id,groundLine:line,
    ...(front.advance?{groundAdvance:front.advance.group,...(pace<1?{groundAdvancePace:pace}:{})}:{groundDeploy:true})});
}
function groundPlanSlotChanged(s,old){
  if(!old||old.dest.distanceToSquared(s.dest)>1e-12||old.line.width!==s.line.width||
    old.line.face.x!==s.line.face.x||old.line.face.z!==s.line.face.z)return true;
  return s.detourFirst!==old.detourFirst;
}
function groundFrontRefresh(front,force=false){
  const slots=front.advance?groundPlanAdvanceSlots(front):
    groundPlanSlots(groundFrontPresent(front),front.pts,front.side);
  const previous=new Map(front.slots.map(s=>[s.f,s]));
  const changed=slots.filter(s=>force||groundPlanSlotChanged(s,previous.get(s.f)));
  for(const {f} of changed)groundFrontRememberVia(f);
  const affected=new Set(changed.map(s=>s.f));
  const fixed=slots.filter(s=>!affected.has(s.f)&&groundFrontOwnOrder(s.f,front))
    .map(({f})=>({f,path:f.order.path}));
  const routes=groundFrontRoutes(front,slots,!!front.advance,fixed,affected);
  const updated=new Map(routes.map(({path,...s})=>[s.f,path?s:null]));
  front.slots=slots.map(s=>updated.has(s.f)?updated.get(s.f):previous.get(s.f)).filter(Boolean);
  front.retryRevision=front.slots.length===slots.length?null:groundBridgeRevision;
  for(const r of routes){
    if(r.path)groundFrontIssue(front,r);
    else if(groundFrontOwnOrder(r.f,front))groundFrontStopOrder(r.f);
  }
}
/* 向きを変える進撃（ユーザーの指示 2026-11-22「侵攻ラインが前線に対して直角やった場合、ちゃんと弧を描いて曲がるか」）:
   元の線の両端を計画の線の両端へ移す回転（伸び縮みを含む）の中心 O・角度 phi・倍率 k。
   向きの変わりが GROUND_FRONT_WHEEL_DEG より小さいか、ほぼ裏返し（150°より大きい）なら null で、今までどおり平行に進む */
const GROUND_FRONT_WHEEL_DEG=20,GROUND_FRONT_WHEEL_STEP_DEG=15,GROUND_FRONT_WHEEL_MIN_PACE=.15; // 仮
function groundFrontWheel(fromPts,toPts){
  const A=fromPts[0],B=fromPts[fromPts.length-1],C=toPts[0],D=toPts[toPts.length-1];
  const ux=B.x-A.x,uz=B.z-A.z,vx=D.x-C.x,vz=D.z-C.z,lu=Math.hypot(ux,uz),lv=Math.hypot(vx,vz);
  if(lu<1e-6||lv<1e-6)return null;
  let phi=Math.atan2(vz,vx)-Math.atan2(uz,ux);phi=Math.atan2(Math.sin(phi),Math.cos(phi));
  if(Math.abs(phi)<GROUND_FRONT_WHEEL_DEG*Math.PI/180||Math.abs(phi)>150*Math.PI/180)return null;
  const k=lv/lu,zr=k*Math.cos(phi),zi=k*Math.sin(phi);
  // C = O + z(A-O) から O = (C - zA)/(1 - z)（複素数で x が実部、z が虚部）
  const nx=C.x-(zr*A.x-zi*A.z),nz=C.z-(zr*A.z+zi*A.x),dr=1-zr,di=-zi,d2=dr*dr+di*di;
  return {O:{x:(nx*dr+nz*di)/d2,z:(nz*dr-nx*di)/d2},phi,k};
}
// p を回転の s（0〜1）だけ回した点
function groundFrontWheelAt(w,p,s){
  const a=w.phi*s,m=Math.pow(w.k,s),c=Math.cos(a)*m,n=Math.sin(a)*m,dx=p.x-w.O.x,dz=p.z-w.O.z;
  return {x:w.O.x+c*dx-n*dz,z:w.O.z+n*dx+c*dz};
}
// p から dest への弧: 回した点に、終わりのずれ（dest と回し切った点の差）を進み具合で足す
function groundFrontWheelPoint(w,p,dest,s){
  const q=groundFrontWheelAt(w,p,s),e=groundFrontWheelAt(w,p,1);
  return {x:q.x+(dest.x-e.x)*s,z:q.z+(dest.z-e.z)*s};
}
// 弧の上の中継点: 今いる所から行き先まで、回転の中心のまわりを回る（15°ごと。通れない点は飛ばす）。
// 途中で道を引き直すときも、今いる所から残りの角度だけ回る
function groundFrontWheelVia(w,f,dest){
  const O=w.O,a0=Math.atan2(f.pos.z-O.z,f.pos.x-O.x),r0=Math.hypot(f.pos.x-O.x,f.pos.z-O.z),r1=Math.hypot(dest.x-O.x,dest.z-O.z);
  let d=Math.atan2(dest.z-O.z,dest.x-O.x)-a0;d=Math.atan2(Math.sin(d),Math.cos(d));
  if(r0<1e-6||Math.sign(d)!==Math.sign(w.phi))return [];
  const n=Math.ceil(Math.abs(d)/(GROUND_FRONT_WHEEL_STEP_DEG*Math.PI/180)),kind=groundMoveKind(f),out=[];
  for(let i=1;i<n;i++){
    const a=a0+d*i/n,r=r0+(r1-r0)*i/n,q=new THREE.Vector3(O.x+Math.cos(a)*r,0,O.z+Math.sin(a)*r);
    if(groundPass(groundMapX(q.x),groundMapY(q.z),kind))out.push(q);
  }
  return out;
}
function groundFrontSample(pts){
  const L=groundPlanLine(pts);
  return Array.from({length:GROUND_FRONT_SAMPLES},(_,i)=>groundPlanAt(L,L.len*i/(GROUND_FRONT_SAMPLES-1)));
}
function groundFrontStart(front,routes,from=front.pts){
  front.advance={from:groundFrontSample(from),to:groundFrontSample(front.plan.pts),
    lengthFrom:groundPlanLine(from),group:{units:front.members},t:0,wheel:groundFrontWheel(from,front.plan.pts),
    detour:false,detouring:new Set(),origins:new Map(front.members.map(f=>[f,f.pos.clone()]))};
  front.slots=routes.map(({path,...slot})=>slot);
  front.retryRevision=null;
  for(const route of routes)groundFrontIssue(front,route);
}
function groundFrontProgress(front){
  const a=front.advance,slots=front.slots.filter(({f})=>!f.groundFrontAway&&!groundFrontBusy(f,front));
  const row=slots.filter(s=>!s.offset),sample=row.length?row:slots;
  if(!sample.length)return a.t;
  return sample.reduce((sum,{f,fraction,offset,dest})=>{
    const s=a.lengthFrom.len*fraction,p=groundPlanAt(a.lengthFrom,s),face=groundPlanFace(a.lengthFrom,s,front.side);
    const from={x:p.x-face.x*offset,z:p.z-face.z*offset},length=groundPlanDistance(from,dest);
    return sum+(length<1e-6?1:Math.max(0,Math.min(1,1-groundPlanDistance(f.pos,dest)/length)));
  },0)/sample.length;
}
/* 進撃中の前線の形（ユーザーの指示 2026-11-21「速度の違いでどれかの部隊が突出しても変わらなくないですか形」）:
   隊ごとに、出発の線の受け持ちの点から行き先へ、どこまで進んだか（進む向きへの深さ。0〜1）を測る。
   線の上の受け持ちの位置どうしを直線でつなぎ、ならして丸い張り出しにする。両端は端の隊と同じ。
   交戦などで列を離れた隊は数えない（隣の隊のあいだでつなぐ）。前の列がいなければ後ろの列で測る */
const GROUND_FRONT_BULGE_SMOOTH=4,GROUND_FRONT_BULGE_PASSES=2; // ならしの幅（64点のうち前後の点の数）と回数（仮）
function groundFrontProfile(front){
  const a=front.advance;if(!a)return null;
  const n=GROUND_FRONT_SAMPLES,slots=front.slots.filter(({f})=>!f.groundFrontAway&&!groundFrontBusy(f,front));
  const row=slots.filter(s=>!s.offset),sample=row.length?row:slots;
  if(!sample.length)return Array(n).fill(a.t);
  const marks=sample.map(({f,fraction,offset,dest})=>{
    const s=a.lengthFrom.len*fraction,p=groundPlanAt(a.lengthFrom,s),face=groundPlanFace(a.lengthFrom,s,front.side);
    const x=p.x-face.x*offset,z=p.z-face.z*offset,dx=dest.x-x,dz=dest.z-z,l2=dx*dx+dz*dz,w=a.wheel;
    if(w){ // 回る進撃は、中心から見た角度の進み
      let d=Math.atan2(f.pos.z-w.O.z,f.pos.x-w.O.x)-Math.atan2(z-w.O.z,x-w.O.x);d=Math.atan2(Math.sin(d),Math.cos(d));
      return {u:fraction,t:Math.max(0,Math.min(1,d/w.phi))};
    }
    return {u:fraction,t:l2<1e-12?1:Math.max(0,Math.min(1,((f.pos.x-x)*dx+(f.pos.z-z)*dz)/l2))};
  }).sort((p,q)=>p.u-q.u);
  let T=Array.from({length:n},(_,i)=>{
    const u=i/(n-1);
    if(u<=marks[0].u)return marks[0].t;
    for(let j=1;j<marks.length;j++)if(u<=marks[j].u){
      const p=marks[j-1],q=marks[j];return p.t+(q.t-p.t)*(q.u-p.u>1e-9?(u-p.u)/(q.u-p.u):1);
    }
    return marks[marks.length-1].t;
  });
  const w=GROUND_FRONT_BULGE_SMOOTH;
  for(let pass=0;pass<GROUND_FRONT_BULGE_PASSES;pass++)T=T.map((_,i)=>{
    let sum=0,count=0;for(let j=Math.max(0,i-w);j<=Math.min(n-1,i+w);j++){sum+=T[j];count++;}return sum/count;
  });
  return T;
}
// t は線全体で1つの割合か、64点ごとの割合の並び
function groundFrontPosition(front,t=front.advance?.t){
  if(!front.advance)return front.pts;
  const {from,to,wheel}=front.advance;
  return from.map((p,i)=>{
    const s=Array.isArray(t)?t[i]:t,v=new THREE.Vector3(p.x,p.y,p.z).lerp(to[i],s);
    if(wheel){const q=groundFrontWheelPoint(wheel,p,to[i],s);v.x=q.x;v.z=q.z;}
    return v;
  });
}
// 進撃中は隊の進み具合で曲がった今の前線。止まっていれば前線そのもの
function groundFrontNow(front){return front.advance?groundFrontPosition(front,groundFrontProfile(front)):front.pts;}
function groundFrontDeparture(front){
  if(front.advance?.detour){
    const present=groundFrontPresent(front);
    if(present.length)return groundFrontFromUnits(present,groundPlanLine(front.plan.pts));
  }
  return {pts:groundFrontNow(front),side:front.side};
}
function groundFrontStop(front){
  if(!front.advance)return;
  for(const f of front.members)groundFrontRememberVia(f);
  Object.assign(front,groundFrontDeparture(front));
  front.advance=null;groundFrontRefresh(front,true);
}
function groundFrontPromotePlan(front){
  front.plan=front.nextPlans.shift()||null;front.custom.clear();front.passed.clear();
}
function groundFrontArrive(front){
  front.pts=front.plan.pts;front.side=front.plan.side;front.advance=null;
  front.members=groundFrontSort(front.members,groundPlanLine(front.pts));
  groundFrontPromotePlan(front);
}
function groundFrontDefend(f){
  groundCancelWork(f);groundClearOrders(f);f.groundDeployed=true;f.post.copy(f.pos);f.stance='engage';
}
function groundFrontEndEngagement(f,front){
  f.groundFrontEngagement=null;
  if(groundFrontOwnOrder(f,front)&&f.order.groundFrontEngage)groundFrontStopOrder(f);
}
function groundFrontCanRecall(f){
  return !!(f.groundFrontEngagement&&f.groundFrontOf&&f.order?.groundFrontEngage&&
    groundFrontOwnOrder(f,f.groundFrontOf)&&groundFrontAvailable(f));
}
function groundFrontRecall(){
  if(!op.ground||over||deploying)return;
  const units=orderTargets().filter(groundFrontCanRecall);
  if(!units.length)return;
  const routes=units.map(f=>{
    const {home}=f.groundFrontEngagement;
    return {f,...home,path:groundMovePath(f.pos,[home.dest],groundMoveKind(f))};
  });
  if(routes.some(r=>!r.path)){groundPlanReport('持ち場まで通れる経路がありません');return;}
  saveUndo(units);
  for(const {f,dest,line,path} of routes){
    const front=f.groundFrontOf;
    f.groundFrontRecallTarget=f.groundFrontEngagement.target;
    groundFrontEndEngagement(f,front);
    order(f,{type:'move',dest,groundPreparedPath:path,groundFrontId:front.id,groundLine:line,groundDeploy:true,groundFrontReturn:true});
  }
  groundClearAiming();groundPlanReport('持ち場へ戻ります');
}
function groundFrontTrack(front,L=groundPlanLine(groundFrontNow(front))){
  let changed=false;
  for(const f of front.members){
    const recalled=f.groundFrontRecallTarget;
    if(recalled){
      const {d,side}=groundPlanNearest(L,recalled.pos);
      if(!recalled.alive||side!==-front.side||d>GROUND_FRONT_BREACH_KM*GROUND_SCALE)f.groundFrontRecallTarget=null;
    }
    const engagement=f.groundFrontEngagement;
    if(engagement){
      const {target}=engagement;
      const ended=!groundFrontOwnOrder(f,front)||!f.order.groundFrontEngage||!target.alive||target.groundRout||groundAbsent(target)||target.embarked;
      const {d,side}=groundPlanNearest(L,target.pos);
      const limit=side===front.side?GROUND_FRONT_CHASE_AHEAD_KM:GROUND_FRONT_CHASE_BEHIND_KM;
      if(!ended&&groundSeenBy(0,target))engagement.lastSeen=gameSec;
      if(ended||d>limit*GROUND_SCALE||gameSec-engagement.lastSeen>=GROUND_FRONT_LOST_SEC)groundFrontEndEngagement(f,front);
    }
    groundFrontRememberVia(f);
    const away=!!(f.groundFrontEngagement||f.order?.groundFrontReturn||groundFrontBusy(f,front));
    if(away!==f.groundFrontAway){f.groundFrontAway=away;changed=true;}
  }
  return changed;
}
function groundFrontBreach(front,enemies,L=groundPlanLine(groundFrontNow(front))){
  if(front.advance?.detour)return false;
  const present=groundFrontPresent(front);
  const responders=present.some(f=>GROUND_PLAN_FRONT.has(f.groundKind))?present.filter(f=>GROUND_PLAN_FRONT.has(f.groundKind)):present;
  if(!responders.length)return false;
  const engaged=new Set(front.members.map(f=>f.order?.type==='attack'?f.order.target:null));let changed=false;
  for(const target of enemies){
    if(engaged.has(target))continue;
    const {d,s,side}=groundPlanNearest(L,target.pos);
    if(side!==-front.side||d>GROUND_FRONT_BREACH_KM*GROUND_SCALE||s<=1e-6||s>=L.len-1e-6)continue;
    let chosen=null,closest=Infinity;
    // 後ろの列は、前線が後ろの列だけのときしか迎え撃ちに出さない（ユーザーの指示 2026-11-22「単独のとき以外は前線の判定に入れないでください」）
    for(const f of responders){
      const distance=groundPlanDistance(f.pos,target.pos);
      if(!f.groundFrontAway&&f.groundFrontRecallTarget!==target&&distance<closest&&groundManualTargetAllowed(f,target)){chosen=f;closest=distance;}
    }
    if(!chosen)continue;
    const home=groundPlanSlots(present,L.pts,front.side).find(s=>s.f===chosen);
    order(chosen,{type:'attack',target,groundFrontId:front.id,groundFrontEngage:true});
    chosen.groundFrontEngagement={target,home,lastSeen:gameSec};chosen.groundFrontAway=true;changed=true;
  }
  return changed;
}
function groundFrontKeepPlayer(){
  if(!groundFronts.length||typeof autoMode==='undefined'||!autoMode||op.groundDrill)return;
  const players=npcAutoState()?.auto?.players;
  const unclaimed=[];
  for(const front of groundFronts)for(const f of front.members){
    const player=players?.get(f.id);
    if(player)player.idle=null;
    else if(f.alive)unclaimed.push(f);
  }
  if(unclaimed.length)npcAutoPlayer(unclaimed);
}
function groundFrontStep(){
  if(!groundFronts.length||gameSec+1e-8<groundFrontCheckAt)return;
  groundFrontCheckAt=gameSec+GROUND_FRONT_CHECK_SEC;
  const lost=groundFronts.flatMap(front=>front.members.filter(f=>!f.alive||f.team!==0||f.groundExited));
  const count=groundFronts.length;
  groundFrontRemoveMembers(lost);
  const enemies=fleets.filter(f=>f.team===1&&f.alive&&!f.embarked&&!groundAbsent(f)&&!f.groundRout&&
    (f.band||'ground')==='ground'&&f.groundKind!=='sea'&&!groundFlyingAircraft(f)&&groundSeenBy(0,f));
  let completed=false,next=false,hudChanged=false;
  for(const front of groundFronts){
    const L=groundPlanLine(groundFrontNow(front));
    const before=front.members.some(groundFrontCanRecall);
    const changed=groundFrontTrack(front,L);
    if(front.advance)front.advance.t=groundFrontProgress(front);
    const breached=groundFrontBreach(front,enemies,L);
    hudChanged=hudChanged||changed||breached||before!==front.members.some(groundFrontCanRecall);
    if(changed||breached||front.slots.some(({f})=>!f.alive||f.team!==0||f.groundExited)||
      front.retryRevision!==null&&front.retryRevision!==groundBridgeRevision)groundFrontRefresh(front);
    if(front.advance&&front.retryRevision===null&&front.slots.length&&front.slots.every(({f})=>!f.order)){
      groundFrontArrive(front);completed=true;next=next||!!front.plan;
    }
  }
  if(completed){
    if(next)groundPlanMessage='計画に到着。実行で次の計画へ';
    else if(['進撃を開始','進撃中の行き先を変更'].includes(groundPlanMessage))groundPlanMessage='';
    groundHud();
  }
  else if(hudChanged||count!==groundFronts.length)groundHud();
}
/* 引いた線をならす: 0.1km ごとに取り直し、前後の点と3回ならし（両端は動かさない）、0.25km ごとの点にする */
function groundPlanSmooth(raw){
  const L0=groundPlanLine(raw),step=.1*GROUND_SCALE,n=Math.max(1,Math.round(L0.len/step));
  let P=[];for(let i=0;i<=n;i++)P.push(groundPlanAt(L0,L0.len*i/n));
  for(let pass=0;pass<3;pass++)P=P.map((p,i)=>i===0||i===P.length-1?p:{x:(P[i-1].x+2*p.x+P[i+1].x)/4,z:(P[i-1].z+2*p.z+P[i+1].z)/4});
  const L=groundPlanLine(P),m=Math.max(1,Math.round(L.len/(.25*GROUND_SCALE))),out=[];
  for(let i=0;i<=m;i++){const q=groundPlanAt(L,L.len*i/m);out.push(new THREE.Vector3(q.x,0,q.z));}
  return out;
}
function groundPlanTap(p){
  if(!op.ground||!['deploy','plan'].includes(groundWorkAiming))return;
  if(groundLinePts){groundPlanFinish(groundLinePts,p);return;}
  if(!groundLineStart){groundLineStart=p.clone();groundLinePointer=p.clone();groundHud();return;}
  if(Math.hypot(p.x-groundLineStart.x,p.z-groundLineStart.z)<1e-6){groundPlanMessage='始点から離れた場所を終点に指定してください';groundHud();return;}
  groundPlanLineDone([groundLineStart.clone(),p.clone()],p);
}
function groundPlanLineDone(pts,pointer){
  groundLineStart=null;groundLinePts=pts;groundLinePointer=pointer?.clone()||null;groundPlanMessage='';groundHud();
}
function groundPlanInputSide(pts,p){
  const {line,planScale}=GROUND_PLAN_LOOK;
  const margin=groundWorkAiming==='plan'?line*groundPlanZoom()*planScale/2:0;
  return groundPlanSide(pts,p,margin);
}
function groundPlanAtIndex(front,i){return i===0?front.plan:front.nextPlans[i-1];}
function groundPlanIndex(front,plan){
  if(!plan)return -1;
  if(front.plan===plan)return 0;
  const index=front.nextPlans.indexOf(plan);
  return index<0?-1:index+1;
}
function groundPlanFinish(pts,frontAt){
  const mode=groundWorkAiming,editing=groundFrontEditing,returnToEdit=groundEditReturn;
  const list=editing?groundFrontPresent(editing):groundPlanUnits();
  if(editing&&!groundFronts.includes(editing)||!editing&&!list.length){groundClearAiming();groundHud();return;}
  if(!editing&&groundPlanPartial(orderTargets())){groundClearAiming();groundPlanReport(GROUND_PLAN_PARTIAL);return;}
  const L=groundPlanLine(pts);
  if(L.len<1e-6){groundPlanReport('始点から離れた場所を終点に指定してください');return;}
  let front=editing,routes,plan,sorted,departure;
  let line={pts,side:groundPlanSide(pts,frontAt)||groundFrontDefaultSide(L,list)};
  if(mode==='deploy'){
    if(front?.plan)line=groundFrontAlign(pts,line.side,front.plan.pts);
    sorted=groundFrontSort(editing?editing.members:list,groundPlanLine(line.pts));
    routes=groundFrontRoutes(line,groundPlanSlots(sorted.filter(f=>list.includes(f)),line.pts,line.side),false);
  }else{
    const current=list[0]?.groundFrontOf;
    front=editing||(current&&list.every(f=>f.groundFrontOf===current)&&
      (current.plan||groundFrontPresent(current).every(f=>list.includes(f)))?current:null);
    if(!front)line=groundFrontFromUnits(list,L);
    const index=editing?groundPlanIndex(editing,groundPlanEditing):front?.plan?front.nextPlans.length+1:0;
    if(index<0){
      groundClearAiming();
      if(returnToEdit)groundWorkAiming='edit';
      groundPlanReport('引き直す進撃計画は到着済みです');return;
    }
    if(!index)departure=front?groundFrontDeparture(front):line;
    const from=groundPlanLine(index?groundPlanAtIndex(front,index-1).pts:departure.pts);
    const side=groundPlanInputSide(pts,frontAt)||-groundPlanNearest(L,groundPlanAt(from,from.len/2)).side||
      groundFrontDefaultSide(L,front?.members||list);
    plan=groundFrontAlign(pts,side,from.pts);
    if(index){
      saveUndo(front.members);
      front.nextPlans[index-1]=plan;
      groundClearAiming();
      if(returnToEdit)groundWorkAiming='edit';
      groundPlanReport(editing?'次の進撃計画を変更':'次の進撃計画を追加');
      return;
    }
    const members=front?groundFrontPresent(front):groundFrontSort(list,groundPlanLine(line.pts));
    // 引き直した計画を実行中なら、現在地から新しい線までの全経路を確かめる。
    const routeFront={...front,...departure,plan,advance:null,custom:new Map(),passed:new Map()};
    routes=groundFrontRoutes(routeFront,groundPlanAdvanceSlots(routeFront,plan,members),true);
  }
  const blocked=routes.find(r=>!r.path);
  if(blocked){groundPlanReport(blocked.f.name+'：指定位置まで通れる経路がありません');return;}
  saveUndo(editing?editing.members:list);
  npcAutoPlayer(editing?editing.members:list);
  if(!front){groundFrontRemoveMembers(list);front=groundFrontCreate(line,list);
    if(mode==='plan')groundFrontTrack(front);}
  front.custom.clear();front.passed.clear();
  if(mode==='deploy'){
    front.pts=line.pts;front.side=line.side;front.members=sorted;front.advance=null;front.retryRevision=null;
    front.slots=routes.map(({path,...slot})=>slot);
    for(const route of routes)groundFrontIssue(front,route);
  }else{
    const advancing=!!front.advance;
    if(front.advance?.detour)Object.assign(front,departure);
    front.plan=plan;
    if(advancing)groundFrontStart(front,routes,departure.pts);
    else groundPlanRememberPreview(front,routes);
  }
  groundClearAiming();
  if(returnToEdit)groundWorkAiming='edit';
  groundPlanReport(mode==='plan'?(front.advance?'進撃中の行き先を変更':list.length+'隊の進撃計画を準備（実行で開始）'):list.length+'隊が前線へ移動を開始');
}
function groundPlanReport(message){groundPlanMessage=message;groundHud();}
/* 曲線（ユーザーの指示 2026-11-20「右クリック長押しで、ひいて行く」、2026-11-21「0.3秒なしで」→ 左ドラッグを選んだ）:
   前線・進撃計画の線が決まるまでは、左ボタンか1本指で押して GROUND_PLAN_DRAG_PX 動かすと、押した所から線を引き始め、離すと決まる。
   そのあいだ左ドラッグ・1本指ではカメラを回さない（右ドラッグ・ホイール・視点のスティック・2本指で動かす）。
   右ボタンは GROUND_PLAN_HOLD_MS 以上押してから動かしたときだけ線を引き、すぐ動かせば今までどおりカメラが動く */
const GROUND_PLAN_HOLD_MS=300,GROUND_PLAN_STROKE_MIN_KM=.3,GROUND_PLAN_DRAG_PX=8;
function groundPlanStrokeStart(p){
  if(!op.ground||!['deploy','plan'].includes(groundWorkAiming)||groundLinePts||!p)return false;
  groundLineStroke=[p.clone()];groundLinePointer=p.clone();groundHud();return true;
}
function groundPlanStrokeMove(p){
  if(!groundLineStroke||!p)return;groundLinePointer=p.clone();
  const q=groundLineStroke[groundLineStroke.length-1];if(Math.hypot(p.x-q.x,p.z-q.z)>=.04*GROUND_SCALE)groundLineStroke.push(p.clone());
}
// 短すぎる線は引かなかったことにする（そのまま離したときのクリックは、ふつうのクリックとして効く）
function groundPlanStrokeEnd(){
  const raw=groundLineStroke;groundLineStroke=null;if(!raw)return;
  if(groundPlanLine(raw).len<GROUND_PLAN_STROKE_MIN_KM*GROUND_SCALE){groundHud();return;}
  groundPlanLineDone(groundPlanSmooth(raw),raw[raw.length-1]);
}
let groundPlanPress=null;
if(typeof renderer!=='undefined'&&renderer?.domElement){
  renderer.domElement.addEventListener('pointerdown',e=>{
    if(groundPlanPress){if(groundPlanPress.drawing)groundLineStroke=null;groundPlanPress=null;groundHud();return;}   // 2本目の指: つまむ・回すに任せる
    if(!op.ground||deploying||!['deploy','plan'].includes(groundWorkAiming))return;
    // 左ボタン・1本指・ペンは、線が決まるまでドラッグですぐ引く。前の側を待つあいだの左はカメラ。右は長押ししてから動かすと引く
    const drag=e.button===0&&!groundLinePts;
    if(drag||e.button===2)groundPlanPress={id:e.pointerId,x:e.clientX,y:e.clientY,t:e.timeStamp,drawing:false,drag};
  });
  // 引いているあいだ（左ドラッグは押した時から）は、カメラ（OrbitControls）へ動きを渡さない
  addEventListener('pointermove',e=>{
    const press=groundPlanPress;if(!press||e.pointerId!==press.id)return;
    if(!press.drawing){
      if(press.drag)e.stopPropagation();
      if(Math.hypot(e.clientX-press.x,e.clientY-press.y)<GROUND_PLAN_DRAG_PX)return;
      // 長押しは、押した時刻と動いた時刻の差で見る（重いフレームでタイマーが遅れても、すぐのドラッグを取り違えない）
      if(press.drag||e.timeStamp-press.t>=GROUND_PLAN_HOLD_MS)press.drawing=groundPlanStrokeStart(groundAt(press.x,press.y));
      if(!press.drawing){groundPlanPress=null;return;}   // 右のすぐのドラッグ、地図の外から押したときはカメラへ
    }
    e.stopPropagation();groundPlanStrokeMove(groundAt(e.clientX,e.clientY));
  },{capture:true});
  addEventListener('touchmove',e=>{const press=groundPlanPress;if(press&&(press.drawing||press.drag)){e.stopPropagation();e.preventDefault();}},{capture:true,passive:false});
  const release=e=>{const press=groundPlanPress;if(!press||e.pointerId!==press.id)return;groundPlanPress=null;if(press.drawing)groundPlanStrokeEnd();};
  addEventListener('pointerup',release,{capture:true});addEventListener('pointercancel',release,{capture:true});
}
function groundPlanSelected(list){
  return [...new Set(groundPlanUnits(list).map(f=>f.groundFrontOf).filter(front=>front?.plan))];
}
function groundPlanExecute(){
  if(!op.ground||over||deploying)return;
  const fronts=groundPlanSelected(orderTargets()),moving=fronts.filter(front=>front.advance);
  if(!fronts.length)return;
  if(moving.length){
    saveUndo(moving.flatMap(front=>front.members));
    for(const front of moving)groundFrontStop(front);
    groundClearAiming();groundPlanReport('進撃を停止');return;
  }
  const prepared=fronts.map(front=>[front,groundFrontRoutes(front,groundPlanAdvanceSlots(front),true)]);
  const blocked=prepared.flatMap(([,routes])=>routes).find(r=>!r.path);
  if(blocked){groundPlanReport(blocked.f.name+'：経路が変わったため実行できません');return;}
  const active=prepared.filter(([,routes])=>routes.length);
  if(!active.length)return;
  const members=active.flatMap(([front])=>front.members);
  saveUndo(members);npcAutoPlayer(members);
  for(const [front,routes] of active)groundFrontStart(front,routes);
  groundClearAiming();groundPlanReport('進撃を開始');
}
const GROUND_PLAN_TITLES={deploy:'線の両端をクリックするかドラッグで曲線を引き、前の側を指定',
  plan:'線を引き前の側を指定。実行で開始。前線の全隊を選ぶと次の計画を追加'};
function groundPlanHud(list){
  const ready=op.ground&&!over&&!deploying&&groundPlanUnits(list).length>0;
  const partial=ready&&groundPlanPartial(list);
  for(const [id,mode] of [['groundDeploy','deploy'],['groundPlan','plan']]){
    const b=document.getElementById(id);b.disabled=!ready||partial;b.setAttribute('aria-pressed',String(groundWorkAiming===mode));
    b.title=partial?GROUND_PLAN_PARTIAL:GROUND_PLAN_TITLES[mode];
  }
  const fronts=ready?groundPlanSelected(list):[],moving=fronts.some(front=>front.advance);
  const button=document.getElementById('groundExecute');
  button.disabled=!fronts.some(front=>front.advance||groundFrontPresent(front).length);
  button.setAttribute('aria-label',moving?'停止':'実行');
  button.title=moving?'選択部隊の前線の進撃を停止':'選択部隊の進撃計画を実行';
  const mode=groundWorkAiming,label=mode==='deploy'?'前線':mode==='plan'?'進撃計画':null;
  const edit=document.getElementById('groundEdit');
  if(edit){
    const active=mode==='edit'||groundEditReturn;
    edit.disabled=!op.ground||over||deploying||!active&&!groundPlanEditable(list);
    edit.setAttribute('aria-pressed',String(active));edit.setAttribute('aria-expanded',String(active));
    const tabs=document.getElementById('groundEditModes');
    tabs.hidden=!active;
    for(const tab of tabs.children)tab.setAttribute('aria-pressed',String(tab.dataset.editMode===groundEditMode));
  }
  const step=groundLineStroke?'線を引いています（離すと決定）':groundLinePts?'前の側をクリック':groundLineStart?'終点をクリック':'始点をクリック、またはドラッグして線を引く';
  document.getElementById('groundPlanStatus').textContent=label?label+'：'+step+'（Escで取消）'+(groundPlanMessage?'　'+groundPlanMessage:''):
    mode==='edit'?groundEditStatus():groundPlanMessage||(moving?'進撃中（停止で現在地を前線にする）':fronts.length?'進撃計画あり（実行で開始）':'');
}
function groundFrontEdit(front,mode,plan=null){
  if(!op.ground||over||deploying||!groundFronts.includes(front))return false;
  groundClearAiming();groundFrontEditing=front;groundPlanEditing=plan;groundWorkAiming=mode;groundHud();return true;
}
function groundFrontRedraw(front){return groundFrontEdit(front,'deploy');}
function groundPlanRedraw(front,index=0){const plan=front&&groundPlanAtIndex(front,index);return !!plan&&groundFrontEdit(front,'plan',plan);}
function groundPlanDelete(front,index=0){
  if(!front||!groundFronts.includes(front)||!groundPlanAtIndex(front,index))return false;
  saveUndo(front.members);
  if(index)front.nextPlans.splice(index-1,1);
  else{groundFrontStop(front);groundFrontPromotePlan(front);}
  groundClearAiming();groundHud();return true;
}
function groundFrontDelete(front){
  if(!groundFronts.includes(front))return false;
  const members=front.members;
  saveUndo(members);groundFrontRemoveMembers(members);
  for(const f of members)if(groundFrontAvailable(f))groundFrontDefend(f);
  groundClearAiming();groundHud();return true;
}
function groundFrontDeleteUnit(f){
  if(!f?.groundFrontOf||!f.alive||f.team!==0)return false;
  saveUndo([f]);npcAutoPlayer([f]);
  groundFrontRemoveMembers([f]);groundFrontDefend(f);
  groundPlanReport(f.name+'を前線から外しました');
  return true;
}
function groundFrontMerge(source,target){
  const joining=source?.units?source.units.filter(f=>groundFrontAvailable(f)&&!f.groundFrontOf):null;
  if(!groundFronts.includes(target))return false;
  if(joining){if(!joining.length)return false;}
  else if(source===target||!groundFronts.includes(source))return false;
  const transferred=joining||source.members;
  const {advance}=target,members=groundFrontSort([...target.members,...transferred],groundPlanLine(groundFrontDisplayLine(target)));
  const present=new Set([...groundFrontPresent(target),...transferred.filter(groundFrontAvailable)]);
  const participants=members.filter(f=>present.has(f));
  const passed=new Map(target.passed);
  if(advance)for(const f of target.members)if(target.custom.has(f))passed.set(f,groundFrontViaIndex(target,f));
  const draft={...target,members,passed,advance:advance&&{...advance,group:{units:members},origins:new Map(advance.origins),detouring:new Set(advance.detouring)}};
  if(advance)for(const f of transferred)draft.advance.origins.set(f,f.pos.clone());
  const slots=advance?groundPlanAdvanceSlots(draft,target.plan,participants):groundPlanSlots(participants,target.pts,target.side);
  const routes=groundFrontRoutes(draft,slots,!!advance);
  const blocked=routes.find(r=>!r.path);
  if(blocked){groundPlanReport(blocked.f.name+'：統合先の持ち場まで通れる経路がありません');return false;}
  const colors=groundPlanSectionColors(target);
  const mergedColor=colors[Math.floor(colors.length/2)];
  saveUndo(members);npcAutoPlayer(transferred);
  groundFrontRemoveMembers(transferred);
  if(typeof groundAirPatrolRemove==='function')groundAirPatrolRemove(transferred);
  for(const f of transferred){
    f.groundFrontOf=target;
    if(present.has(f)){groundCancelWork(f);groundClearOrders(f);}
  }
  Object.assign(target,{members,passed,advance:draft.advance,slots:routes.map(({path,...slot})=>slot),retryRevision:null,mergedColor});
  for(const route of routes)groundFrontIssue(target,route);
  groundPlanReport(joining?'前線に加えました':'前線を統合しました');
  return true;
}
const GROUND_PLAN_ROUTE_KM=.25;
function groundPlanSimplify(points,first,last,keep){
  const a=points[first],b=points[last],dx=b.x-a.x,dz=b.z-a.z,l2=dx*dx+dz*dz;
  let far=-1,distance=GROUND_PLAN_ROUTE_KM*GROUND_SCALE;
  for(let i=first+1;i<last;i++){
    const x=points[i].x-a.x,z=points[i].z-a.z,t=l2?Math.max(0,Math.min(1,(x*dx+z*dz)/l2)):0;
    const d=Math.hypot(x-dx*t,z-dz*t);
    if(d>distance){far=i;distance=d;}
  }
  if(far<0)return;
  groundPlanSimplify(points,first,far,keep);keep.push(points[far]);
  groundPlanSimplify(points,far,last,keep);
}
const groundPlanCurves=new WeakMap();
function groundPlanRouteShape(path,index,exact=false){
  let cached=groundPlanCurves.get(path);
  if(cached?.index===index&&cached.exact===exact)return cached;
  // 橋の中心と中継地点を間引かず、曲線も必ずその点を通す。
  const first=Math.min(index,path.points.length-1),last=path.points.length-1,points=path.points;
  const keep=exact?points.slice(first):[points[first]];
  if(!exact){
    const anchors=[first],waypoints=path.pts.slice(0,-1);
    if(waypoints.length)for(let i=first+1;i<last;i++){
      if(waypoints.some(p=>groundPlanDistance(points[i],p)<1e-6))anchors.push(i);
    }
    if(last>first)anchors.push(last);
    for(let i=1;i<anchors.length;i++){
      groundPlanSimplify(points,anchors[i-1],anchors[i],keep);
      keep.push(points[anchors[i]]);
    }
  }
  const flat=groundPlanLine(keep).pts.map(p=>new THREE.Vector3(p.x,0,p.z));
  // 地図の端で浅く回る矢印は、計画線を横切らないよう実経路を使う。
  const tail=exact||flat.length<3?flat:new THREE.CatmullRomCurve3(flat,false,'centripetal').getPoints((flat.length-1)*14);
  cached={index,exact,tail,key:groundPlanKey(tail)};
  groundPlanCurves.set(path,cached);return cached;
}
const groundPlanPreviews=new WeakMap();
function groundPlanPreviewInputs(front,members){
  return members.map(f=>[f,f.order,front.custom.get(f),front.passed.get(f)]);
}
function groundPlanRememberPreview(front,routes){
  const members=groundFrontPresent(front);
  if(members.length===routes.length&&routes.every(({f})=>members.includes(f)))
    groundPlanPreviews.set(front,{plan:front.plan,revision:groundBridgeRevision,inputs:groundPlanPreviewInputs(front,members),routes});
}
function groundPlanPreview(front){
  const members=groundFrontPresent(front),old=groundPlanPreviews.get(front);
  const inputs=groundPlanPreviewInputs(front,members);
  if(old?.plan===front.plan&&old.revision===groundBridgeRevision&&inputs.length===old.inputs.length&&
    inputs.every((row,i)=>row.every((v,j)=>v===old.inputs[i][j])))return old.routes;
  const routes=groundFrontRoutes(front,groundPlanAdvanceSlots(front,front.plan,members),true);
  groundPlanPreviews.set(front,{plan:front.plan,revision:groundBridgeRevision,inputs,routes});return routes;
}
function groundPlanArrows(front){
  if(!front.plan)return [];
  const slots=front.advance?front.slots:groundPlanPreview(front);
  return slots.filter(s=>groundFrontAvailable(s.f)&&!s.f.groundFrontAway).flatMap(({f,dest,shallow,path:preview})=>{
    if(front.advance&&f.order?.groundAdvance!==front.advance.group)return [];
    const path=front.advance?f.order.path:preview;
    if(!path)return [];
    const passed=groundFrontViaIndex(front,f),custom=front.custom.get(f);
    const via=custom?custom.points.slice(passed):front.advance?
      (groundFlyingAircraft(f)?groundFrontAirWaypoints(f.order):pathLeft(f.order)).slice(0,-1):path.pts.slice(0,-1);
    const curve=groundPlanRouteShape(path,front.advance?path.atIndex:0,!!shallow);
    const shape=[f.pos,...(front.advance?curve.tail:curve.tail.slice(1))];
    const markers=via.map((p,i)=>({p:path.pts[path.pts.length-1-via.length+i]||p,i:passed+i}));
    return [{f,pts:[f.pos,...via,dest],shape,markers,curve,key:curve.key+'|'+groundPlanQ(f.pos.x)+','+groundPlanQ(f.pos.z)}];
  });
}
function groundPlanSummaryArrows(front,pts=groundFrontDisplayLine(front)){
  if(!front.plan)return [];
  let from=groundPlanLine(pts);
  return [front.plan,...front.nextPlans].flatMap((plan,index)=>{
    const to=groundPlanLine(plan.pts),start=groundPlanAt(from,from.len/2);
    let elbows=[];
    if(!index){
      const facing=front.advance?.detour||groundFrontPresent(front).some(f=>
        !front.custom.has(f)&&groundPlanNearest(to,f.pos).side===plan.side);
      const routes=facing?(front.advance?front.slots:groundPlanPreview(front)):[];
      for(const first of [true,false]){
        const route=routes.find(r=>r.detourFirst===first&&r.detourVia);
        if(route)elbows.push({first,via:[route.detourCorner,route.detourVia].filter(Boolean)});
      }
    }else if(groundPlanNearest(to,start).side===plan.side){
      elbows=[true,false].map(first=>({first,via:[-GROUND_FRONT_DETOUR_FRONT_KM,GROUND_FRONT_DETOUR_KM]
        .map(depth=>groundFrontDetourPoint(to,plan.side,first,depth*GROUND_SCALE))}));
    }
    from=to;
    if(!elbows.length)return [{arrow:[start,groundPlanAt(to,to.len/2)],index}];
    return elbows.map(({first,via})=>({arrow:[start,...via,groundPlanAt(to,to.len*(first ? .25 : .75))],index}));
  });
}
// 手直しか持ち場の変更があった隊だけ探索する。残りの道は渡河点の使用数に含める。
function groundPlanPrepareRoutes(front,affected,{plan=front.plan,custom=front.custom,passed=front.passed}={}){
  if(!front.plan||!groundFronts.includes(front))return null;
  const existing=front.advance?front.slots.map(s=>{
    const o=s.f.order;
    return o?.groundAdvance===front.advance.group?{...s,path:o.path,pace:o.groundAdvancePace}:s;
  }):groundPlanPreview(front);
  const previous=new Map(existing.map(s=>[s.f,s]));
  const draft={...front,plan,custom,passed,advance:front.advance&&{...front.advance,group:null}};
  const slots=groundPlanAdvanceSlots(draft,plan);
  for(const s of slots){
    if(groundPlanSlotChanged(s,previous.get(s.f)))affected.add(s.f);
  }
  const fixed=existing.filter(({f})=>!affected.has(f));
  const routes=groundFrontRoutes(draft,slots,true,fixed,affected);
  if(routes.some(r=>!r.path))return null;
  const updated=new Map([...fixed,...routes].map(r=>[r.f,r]));
  const ordered=slots.map(({f})=>updated.get(f)).filter(Boolean);
  return {front,plan,custom,passed,slots,routes,ordered};
}
function groundPlanApplyRoutes({front,plan,custom,passed,slots,routes,ordered}){
  Object.assign(front,{plan,custom,passed});
  if(front.advance){
    front.slots=ordered.map(({path,...slot})=>slot);
    front.retryRevision=front.slots.length===slots.length?null:groundBridgeRevision;
    for(const route of routes)groundFrontIssue(front,route);
  }else groundPlanRememberPreview(front,ordered);
}
function groundPlanUpdateRoutes(front,affected,options){
  const prepared=groundPlanPrepareRoutes(front,affected,options);
  if(!prepared){groundPlanReport('通れない場所です');return false;}
  saveUndo(front.members);
  groundPlanApplyRoutes(prepared);
  return true;
}
function groundPlanSetCustom(front,f,edit,passed){
  const custom=new Map(front.custom),progress=new Map(front.passed);
  custom.set(f,edit);progress.set(f,passed);
  return groundPlanUpdateRoutes(front,new Set([f]),{custom,passed:progress});
}
function groundPlanEditDraft(front,arrow){
  const {f,markers}=arrow,old=front.custom.get(f);
  return {isCustomEdited:true,points:old?[...old.points]:markers.map(m=>m.p)};
}
function groundPlanViaAdd(f,p,screen=null){
  const front=f.groundFrontOf,arrow=front&&groundPlanArrows(front).find(a=>a.f===f);
  if(!arrow)return false;
  const edit=groundPlanEditDraft(front,arrow),passed=groundFrontViaIndex(front,f);
  const project=screen?q=>({...groundEditProject(q),world:q}):q=>q;
  const line=groundPlanLine(arrow.shape.map(project));
  const at=groundPlanNearest(line,screen||p);
  if(!at.i)return false;
  let from=0,before=0;
  for(const {i,p} of arrow.markers){
    // 曲線は制御点を順に通る。折り返して同じ座標を通る道でも、後の点を先の区間に数えない。
    const index=line.pts.findIndex((q,j)=>j>=from&&groundPlanDistance(q.world||q,p)<1e-6);
    const s=index<0?groundPlanNearest(line,project(p)).s:line.cum[index];
    if(index>=0)from=index+1;
    if(s<at.s)before++;
  }
  const point=screen?line.pts[at.i-1].world.clone().lerp(line.pts[at.i].world,at.t):p.clone();
  edit.points.splice(passed+before,0,point);
  return groundPlanSetCustom(front,f,edit,passed);
}
function groundPlanEditHandle(hit,change,p){
  return groundPlanEditHandles([hit],change,()=>p);
}
function groundEditSameHandle(a,b){
  return a.front===b.front&&a.plan===b.plan&&a.f===b.f&&a.i===b.i&&
    (!a.p||!b.p||groundPlanDistance(a.p,b.p)<1e-6);
}
function groundPlanEditHandles(hits,change,pointFor){
  const fronts=new Map();
  const ordered=change==='delete'?[...hits].sort((a,b)=>b.i-a.i):hits;
  if(!ordered.length)return false;
  for(const hit of ordered){
    const {front,f,i,plan}=hit;
    if(f.groundFrontOf!==front||front.plan!==plan)return false;
    if(!fronts.has(front))fronts.set(front,{
      arrows:new Map(groundPlanArrows(front).map(a=>[a.f,a])),
      custom:new Map(front.custom),passed:new Map(front.passed),affected:new Set()
    });
    const {arrows,custom,passed,affected}=fronts.get(front);
    const arrow=arrows.get(f),marker=arrow?.markers.find(m=>m.i===i);
    // 進撃中に通過した点は、同じ番号に繰り上がった別の点と区別する。
    if(!marker||!groundEditSameHandle(hit,{front,plan,f,...marker}))return false;
    const edit=affected.has(f)?custom.get(f):groundPlanEditDraft(front,arrow);
    if(change==='delete')edit.points.splice(i,1);
    else{
      const p=pointFor(marker.p);
      if(!p||!groundPass(groundMapX(p.x),groundMapY(p.z),groundMoveKind(f))){
        groundPlanReport('通れない場所です');return false;
      }
      edit.points[i]=p.clone();
    }
    custom.set(f,edit);passed.set(f,groundFrontViaIndex(front,f));affected.add(f);
  }
  const prepared=[...fronts].map(([front,draft])=>groundPlanPrepareRoutes(front,draft.affected,draft));
  if(prepared.some(r=>!r)){groundPlanReport('通れない場所です');return false;}
  saveUndo([...fronts.keys()].flatMap(front=>front.members));
  for(const routes of prepared)groundPlanApplyRoutes(routes);
  groundEditSelected=groundEditSelected.flatMap(h=>{
    if(change==='move'){
      const moved=hits.some(hit=>groundEditSameHandle(hit,h));
      return [moved?{...h,p:pointFor(h.p)}:h];
    }
    const removed=ordered.filter(hit=>hit.f===h.f&&hit.plan===h.plan);
    if(removed.some(hit=>groundEditSameHandle(hit,h)))return [];
    return [{...h,i:h.i-removed.filter(hit=>hit.i<h.i).length}];
  });
  return true;
}
function groundPlanResetRoutes(front,units){
  const affected=new Set(units.filter(f=>front.custom.has(f)));
  if(!affected.size)return false;
  const custom=new Map(front.custom),passed=new Map(front.passed);
  for(const f of affected){custom.delete(f);passed.delete(f);}
  return groundPlanUpdateRoutes(front,affected,{custom,passed});
}
function groundFrontDisplayLine(front){
  return front.advance?.detour?front.pts:groundFrontNow(front);
}
function groundPlanPickAt(p,radius,project=q=>q,mode=groundEditMode){
  let best=null,distance=radius,nearestArrow=null;
  const arrows=groundFronts.map(front=>[front,mode==='edit'?groundPlanArrows(front):[]]);
  const distanceToArrow=arrow=>groundPlanNearest(groundPlanLine(arrow.shape.map(project)),p).d;
  for(const [front,items] of arrows)for(const arrow of items)for(const {p:q,i} of arrow.markers){
    const d=groundPlanDistance(project(q),p);
    if(d>distance)continue;
    // 中継点が重なる場合も、ポインタに近い矢印の隊を選べる。
    if(best&&Math.abs(d-distance)<1e-6&&groundPlanDistance(q,best.p)<1e-6&&
      distanceToArrow(arrow)>=distanceToArrow(nearestArrow))continue;
    best={kind:'via',front,f:arrow.f,i,p:q,plan:front.plan};distance=d;nearestArrow=arrow;
  }
  if(best)return best;
  const pick=(pts,hit)=>{
    const {d}=groundPlanNearest(groundPlanLine(pts.map(project)),p);
    if(d<=radius&&(!best||d<distance)){best=hit;distance=d;}
  };
  for(const [front,items] of arrows){
    pick(groundFrontDisplayLine(front),{kind:'front',front});
    if(mode!=='merge')for(const [index,plan] of [front.plan,...front.nextPlans].entries())if(plan)pick(plan.pts,{kind:'plan',front,index,plan});
  }
  if(best)return best;
  for(const [front,items] of arrows){
    for(const {f,shape} of items)pick(shape,{kind:'arrow',front,f});
  }
  return best;
}
function groundEditCloseChoice(){
  groundEditChoice=null;
  const menu=document.getElementById('groundEditPick');
  if(menu)menu.hidden=true;
}
function groundEditStatus(){
  if(typeof groundAirPatrolEditing==='function'&&groundAirPatrolEditing()){
    const text=groundEditMode==='merge'?(groundEditMergeFrom?'統合先の巡回区画をクリック':'移す巡回区画をクリック。巡回未指定の選択隊は統合先をクリック'):
      groundEditMode==='delete'?'外す航空小隊か、削除する巡回区画をクリック':'引き直す巡回区画をクリック';
    return text+'（Escで終了）'+(groundPlanMessage?'　'+groundPlanMessage:'');
  }
  const text=groundEditMode==='merge'?(groundEditMergeFrom?'統合先の前線をクリック':groundPlanUnits().some(f=>!f.groundFrontOf)?'選択中の隊を入れる前線をクリック':'移す隊がいる前線をクリック'):
    groundEditMode==='delete'?'消す前線・侵攻線か、前線から外す部隊をクリック':
    groundEditDrag?'○を移動中（離して確定）':'線をクリックで引き直す。経路をクリックで点を追加、○をドラッグで移動';
  return text+'（Escで終了）'+(groundPlanMessage?'　'+groundPlanMessage:'');
}
function groundEditSetMode(mode){
  if(groundWorkAiming!=='edit'&&!groundEditReturn)return;
  groundClearAiming();groundWorkAiming='edit';groundEditMode=mode;groundHud();
}
function groundEditLineAction(hit){
  const {front,kind,index}=hit,isFront=kind==='front';
  if(groundEditMode==='merge'){
    if(!isFront)return;
    if(!groundFronts.includes(groundEditMergeFrom))groundEditMergeFrom=null;
    if(!groundEditMergeFrom){
      const joining=groundPlanUnits().filter(f=>!f.groundFrontOf);
      if(joining.length){
        if(groundFrontMerge({units:joining},front)){groundEditMergeFrom=null;groundHud();}
        return;
      }
      groundEditMergeFrom=front;groundHud();
    }
    else if(groundFrontMerge(groundEditMergeFrom,front)){groundEditMergeFrom=null;groundHud();}
  }else if(groundEditMode==='delete'){
    if(isFront?groundFrontDelete(front):groundPlanDelete(front,index)){
      groundWorkAiming='edit';groundEditMode='delete';groundHud();
    }
  }else if(isFront?groundFrontRedraw(front):groundPlanRedraw(front,index)){
    groundEditReturn=true;groundHud();
  }
}
function groundEditActions(hit){
  const {kind,front,f}=hit;
  if(kind==='plan')return hit.plan===front.plan?[['reset','全隊を自動に戻す',()=>{
    groundPlanResetRoutes(front,front.members);groundHud();
  }]]:[];
  if(kind==='front')return [];
  const actions=[['reset','自動に戻す',()=>{groundPlanResetRoutes(front,[f]);groundHud();}]];
  if(kind==='via')actions.push(['delete','削除',()=>{groundPlanEditHandle(hit,'delete');groundHud();}]);
  if(kind==='via'&&groundEditSelected.length>=2)actions.push(['delete-selected','選んだ点を削除',()=>{
    groundPlanEditHandles(groundEditSelected,'delete');groundHud();
  }]);
  return actions;
}
function groundEditProject(p){
  const q=proj(new THREE.Vector3(p.x,groundSurfaceHeight(p.x,p.z)+GROUND_PLAN_LOOK.lift,p.z));
  return {x:q.x,z:q.y};
}
function groundEditPick(x,y){
  return groundPlanPickAt({x,z:y},14,groundEditProject);
}
function groundEditSelect(hit){
  groundEditCloseChoice();groundPlanMessage='';
  groundEditHover=null;
  const selected=groundEditSelected.findIndex(h=>groundEditSameHandle(h,hit));
  if(selected<0)groundEditSelected.push(hit);
  else groundEditSelected.splice(selected,1);
  groundHud();
}
function groundEditTap(x,y,button=0,mark=null){
  groundEditCloseChoice();groundPlanMessage='';
  if(button===0&&typeof groundAirPatrolEditTap==='function'&&groundAirPatrolEditTap(x,y,mark))return;
  const deleting=button===0&&groundEditMode==='delete';
  if(deleting&&mark){
    const unit=fleets.find(f=>f.el===mark.closest('.fleet-label'));
    if(groundFrontDeleteUnit(unit)){groundEditHover=null;return;}
  }
  const hit=groundEditPick(x,y);
  groundEditHover=hit;
  if(deleting&&!hit&&!mark&&groundFrontDeleteUnit(pick(x,y).best))return;
  if(!hit){groundEditSelected=[];groundHud();return;}
  if(button===0&&(hit.kind==='front'||hit.kind==='plan')){groundEditLineAction(hit);return;}
  if(groundEditMode!=='edit')return;
  if(hit.kind==='arrow'&&button===0){groundPlanViaAdd(hit.f,null,{x,z:y});groundHud();return;}
  const actions=groundEditActions(hit);
  if(!actions.length)return;
  const menu=document.getElementById('groundEditPick');
  groundEditChoice=hit;
  menu.replaceChildren(...actions.map(([id,label,action])=>{
    const b=document.createElement('button');
    b.type='button';b.textContent=label;b.dataset.action=id;b.setAttribute('role','menuitem');
    b.addEventListener('click',()=>{
      groundEditCloseChoice();groundEditHover=null;
      if(groundWorkAiming==='edit'&&groundFronts.includes(hit.front))action();
    });
    return b;
  }));
  menu.hidden=false;
  const r=menu.getBoundingClientRect();
  menu.style.transform=`translate(${Math.max(0,Math.min(x+12,W-r.width-8))}px,${Math.max(0,Math.min(y+8,H-r.height-8))}px)`;
}
const GROUND_EDIT_TOUCH_HOLD_MS=500; // 仮
if(typeof renderer!=='undefined'&&renderer?.domElement){
  // 名札・地図より先に編集操作を受け取る。○の外のドラッグと2本指は視点操作へ渡す。
  const mapTarget=e=>e.target===renderer.domElement||e.target.closest?.('#labels .mk2');
  const active=()=>op.ground&&!over&&!deploying&&!paused&&!talking&&!menuOpen&&(groundWorkAiming==='edit'||groundEditReturn&&groundWorkAiming!=='patrol');
  const cancel=()=>{
    const dragging=!!groundEditDrag;
    clearTimeout(groundEditPress?.timer);groundEditPress=groundEditDrag=null;
    if(dragging)groundHud();
  };
  addEventListener('pointerdown',e=>{
    if(groundEditPress){cancel();return;}
    if(active()&&mapTarget(e)&&(e.button===0||e.button===2)){
      const hit=groundWorkAiming==='edit'&&e.button===0?groundEditPick(e.clientX,e.clientY):null;
      const press={id:e.pointerId,x:e.clientX,y:e.clientY,at:e.timeStamp,mode:groundWorkAiming,
        handle:hit?.kind==='via'?hit:null,touch:e.pointerType==='touch',shift:e.shiftKey};
      groundEditPress=press;
      if(press.touch&&press.handle)press.timer=setTimeout(()=>{
        if(groundEditPress!==press||!active()||groundEditDrag)return;
        press.held=true;groundEditSelect(press.handle);
      },GROUND_EDIT_TOUCH_HOLD_MS);
    }else if(groundEditChoice&&!e.target.closest?.('#groundEditPick')){groundEditCloseChoice();groundEditHover=null;}
  },true);
  addEventListener('pointermove',e=>{
    if(!active())return;
    const press=groundEditPress;
    if(press?.id===e.pointerId){
      const moved=Math.hypot(e.clientX-press.x,e.clientY-press.y)>=GROUND_PLAN_DRAG_PX;
      if(press.handle){
        e.stopPropagation();
        if(!moved&&!groundEditDrag)return;
        if(!groundEditDrag){
          clearTimeout(press.timer);
          const hits=groundEditSelected.some(h=>groundEditSameHandle(h,press.handle))?[...groundEditSelected]:[press.handle];
          groundEditDrag={hits,start:groundAt(press.x,press.y)||press.handle.p,delta:null};
          groundEditCloseChoice();groundEditHover=null;groundPlanMessage='';groundHud();
        }
        const point=groundAt(e.clientX,e.clientY);
        groundEditDrag.delta=point?.sub(groundEditDrag.start);
        return;
      }
      if(moved)groundEditPress=null;
    }
    if(groundWorkAiming!=='edit'||groundEditChoice)return;
    groundEditHover=mapTarget(e)&&!e.buttons?groundEditPick(e.clientX,e.clientY):null;
  },true);
  addEventListener('touchmove',e=>{
    if(groundEditPress?.handle&&e.touches.length===1){e.stopPropagation();e.preventDefault();}
  },{capture:true,passive:false});
  addEventListener('pointercancel',cancel,true);
  addEventListener('pointerup',e=>{
    const press=groundEditPress,drag=groundEditDrag;
    if(press?.id===e.pointerId){clearTimeout(press.timer);groundEditPress=groundEditDrag=null;}
    if(!active()||!mapTarget(e)&&!drag)return;
    // OrbitControls にも pointerup を渡し、通常命令のクリックだけ消費する。
    down=labelDown=null;
    if(press?.id!==e.pointerId||press.mode!==groundWorkAiming)return;
    if(drag){
      const delta=groundAt(e.clientX,e.clientY)?.sub(drag.start);
      groundPlanEditHandles(drag.hits,'move',p=>delta&&p.clone().add(delta));groundHud();return;
    }
    if(press.held||Math.hypot(e.clientX-press.x,e.clientY-press.y)>=GROUND_PLAN_DRAG_PX)return;
    const elapsed=e.timeStamp-press.at;
    if(press.handle&&(press.shift||e.shiftKey||press.touch&&elapsed>=GROUND_EDIT_TOUCH_HOLD_MS)){
      groundEditSelect(press.handle);return;
    }
    if(!press.touch&&elapsed>=450)return;
    if(groundWorkAiming==='edit')groundEditTap(e.clientX,e.clientY,e.button,e.target.closest?.('#labels .mk2'));
    else {const p=groundAt(e.clientX,e.clientY);if(p)groundPlanTap(p);}
  },true);
}
// Undo は、選んだ隊の命令と、並び直しで動く前線の残りの隊を一緒に保存する。
function groundFrontSnapshot(list){
  const fronts=[...new Set(list.map(f=>f.groundFrontOf).filter(Boolean))];
  const patrols=[...new Set(list.map(f=>f.groundAirPatrol).filter(Boolean))];
  const units=[...new Set([...list,...fronts.flatMap(front=>front.members),...patrols.flatMap(m=>m.members)])];
  return {units,fronts:fronts.map(front=>({front,state:{...front,nextPlans:[...front.nextPlans],custom:new Map(front.custom),passed:new Map(front.passed),
    advance:front.advance?{...front.advance,origins:new Map(front.advance.origins),detouring:new Set(front.advance.detouring)}:null}}))};
}
function groundFrontRestore(snapshot,units){
  const affected=new Set(snapshot.units.map(f=>f.groundFrontOf).filter(Boolean));
  for(const {front} of snapshot.fronts)affected.add(front);
  groundFronts=groundFronts.filter(front=>!affected.has(front));
  for(const f of snapshot.units)groundFrontClearMember(f);
  for(const {front,state} of snapshot.fronts){
    Object.assign(front,state);
    front.members=front.members.filter(f=>f.alive&&f.team===0&&!f.groundExited);
    if(front.members.length)groundFronts.push(front);
    for(const f of front.members)f.groundFrontOf=front;
  }
  for(const s of units){
    if(!s.f.groundFrontOf)continue;
    s.f.groundFrontAway=s.groundFrontAway;
    s.f.groundFrontEngagement=s.groundFrontEngagement;
    s.f.groundFrontRecallTarget=s.groundFrontRecallTarget;
  }
}
function groundPlanHover(p){if(['deploy','plan'].includes(groundWorkAiming)&&!groundLineStroke)groundLinePointer=p?.clone()||null;}
const GROUND_PLAN_COLORS=['#f2c46d','#f59e62','#ee7a74','#f08fb6','#d996e8','#b0a3f5','#8eaaf8','#79c2f7',
  '#7dd9ee','#6fe0cf','#72d6a3','#9fdf7e','#cbe772','#f0e27a','#d8c39b','#e6e9ef'];
let groundPlanPalette=null,groundPlanColorRevision=0;
function groundPlanBattalionColor(b){
  return b?.planColor||groundOrg?.brigades.find(g=>g.battalions.includes(b?.id))?.planColor||GROUND_PLAN_COLORS[0];
}
function groundPlanUnitColor(f){return groundPlanBattalionColor(groundOrg?.battalions.find(b=>b.companies.includes(f.companyId)));}
function groundPlanSetColor(level,item,color){
  if(!GROUND_PLAN_COLORS.includes(color))return;
  item.planColor=color;
  if(level==='brigades')for(const b of groundOrg.battalions)if(item.battalions.includes(b.id))delete b.planColor;
  groundPlanColorRevision++;
}
const groundPlanSections=new WeakMap();
function groundPlanSectionColors(front){
  const members=groundFrontPresent(front).filter(f=>GROUND_PLAN_FRONT.has(f.groundKind)),old=groundPlanSections.get(front);
  const {mergedColor}=front;
  if(old?.revision===groundPlanColorRevision&&old.mergedColor===mergedColor&&members.length===old.members.length&&members.every((f,i)=>f===old.members[i]))return old.colors;
  const colors=mergedColor?[mergedColor]:members.length?members.map(groundPlanUnitColor):[GROUND_PLAN_COLORS[0]];
  groundPlanSections.set(front,{members,colors,mergedColor,revision:groundPlanColorRevision});return colors;
}
function groundPlanClosePalette(){
  if(!groundPlanPalette)return;
  groundPlanPalette.anchor.setAttribute('aria-expanded','false');
  groundPlanPalette.menu.remove();groundPlanPalette=null;
}
/* 隊の前線の色（統合した前線はその色、ほかは大隊の色）。前線に入っていない隊は、入ったときの色＝大隊の色 */
function groundPlanFrontColor(f){return f.groundFrontOf?.mergedColor||groundPlanUnitColor(f);}
/* 右の色見本: 選んだ隊がこの旅団・大隊にいればその隊の前線の色、いなければ全隊の前線の色。
   1色ならその色、2色以上なら黒地に赤の対角線（ユーザーの指示 2026-12-07） */
function groundPlanPaintSwatch(b,level,item,targets=[]){
  const members=groundMembers(level,item.id),picked=members.filter(f=>targets.includes(f)),units=picked.length?picked:members;
  const colors=new Set(units.map(groundPlanFrontColor));
  const base=level==='brigades'?item.planColor||GROUND_PLAN_COLORS[0]:groundPlanBattalionColor(item);
  const one=colors.size>1?null:colors.size?[...colors][0]:base,key=one||'mixed';
  b.groundPlanUnits=units;
  if(b.dataset.color===key)return;
  b.dataset.color=key;b.classList.toggle('mixed',!one);b.style.backgroundColor=one||'';
}
function groundPlanRosterSwatch(level,item){
  const color=()=>level==='brigades'?item.planColor||GROUND_PLAN_COLORS[0]:groundPlanBattalionColor(item);
  const b=document.createElement('button');
  b.type='button';b.className='ground-plan-swatch';
  groundPlanPaintSwatch(b,level,item,typeof orderTargets==='function'?orderTargets():[]);b.classList.toggle('own',level==='battalions'&&!!item.planColor);
  b.title='侵攻ラインの色';b.setAttribute('aria-label',item.name+'の侵攻ラインの色');
  b.setAttribute('aria-expanded','false');
  b.onclick=()=>{
    if(groundPlanPalette?.anchor===b){groundPlanClosePalette();return;}
    groundPlanClosePalette();hideTip();
    const menu=document.createElement('section'),title=document.createElement('b'),grid=document.createElement('div'),help=document.createElement('small');
    menu.className='ground-plan-palette';menu.setAttribute('aria-label',b.getAttribute('aria-label'));
    title.textContent='侵攻ラインの色：'+item.name;
    help.append('旅団で選ぶと、下の大隊もまとめて変わります。',document.createElement('br'),
      'そのあと大隊で選べば、その大隊だけ別の色になります（●の印）。');
    for(const [i,c] of GROUND_PLAN_COLORS.entries()){
      const choice=document.createElement('button');choice.type='button';choice.style.backgroundColor=c;
      choice.setAttribute('aria-label','色 '+(i+1));choice.setAttribute('aria-pressed',String(c===color()));
      choice.onclick=()=>{
        groundPlanSetColor(level,item,c);
        /* 見本に出ていた隊が統合した前線にいれば、その前線の色も変える（見本の色と前線の色をそろえる） */
        for(const f of b.groundPlanUnits||[])if(f.groundFrontOf?.mergedColor)f.groundFrontOf.mergedColor=c;
        groundPlanClosePalette();buildRoster();updateRoster();
      };
      grid.append(choice);
    }
    menu.append(title,grid,help);document.body.append(menu);
    const r=b.getBoundingClientRect();
    menu.style.left=Math.max(8,r.right-menu.offsetWidth)+'px';
    menu.style.top=Math.max(8,r.top-menu.offsetHeight-8)+'px';
    groundPlanPalette={anchor:b,menu};b.setAttribute('aria-expanded','true');
  };
  return b;
}
if(typeof renderer!=='undefined'&&renderer?.domElement){
  addEventListener('pointerdown',e=>{
    if(groundPlanPalette&&!groundPlanPalette.anchor.contains(e.target)&&!groundPlanPalette.menu.contains(e.target))groundPlanClosePalette();
  },true);
  addEventListener('scroll',groundPlanClosePalette,true);
  addEventListener('resize',groundPlanClosePalette);
  addEventListener('keydown',e=>{
    if(e.code==='Escape'&&groundPlanPalette){
      const {anchor}=groundPlanPalette;groundPlanClosePalette();anchor.focus();e.stopImmediatePropagation();
    }
  },true);
}
/* 前線・進撃計画の絵（ユーザーの指示 2026-11-20。見本の段階）:
   ・陣地の線: 太い線の前の側に四角い歯（凸）を並べる。前線・進撃計画の線と、前線して守っている線（f.groundFront）
   ・進撃の矢印: 前線・計画線の中心から次の計画線への太い矢印。進撃中は点滅し、今の前線から伸びる
   太さはカメラの距離に合わせて段で変える（遠くでも細くなりすぎない）。色・太さ・歯の間は仮 */
const GROUND_PLAN_LOOK={edge:0x1a1407,edgeOpacity:.28,fillOpacity:.92,whiteMix:.42,grow:.07,line:.42,tooth:.55,toothGap:1.45,
  arrow:.48,arrowOpacity:.55,head:1.7,lift:.45,blinkSec:1,planScale:.55,highlight:0xf6f1e4,highlightOpacity:.95,highlightGrow:.2,ringRadius:.95,ringWidth:.17};
const groundPlanPaints=new Map(GROUND_PLAN_COLORS.map(c=>[c,new THREE.Color(c).lerp(new THREE.Color(0xffffff),GROUND_PLAN_LOOK.whiteMix)]));
function groundPlanZoom(){
  const d=typeof controls!=='undefined'&&camera?camera.position.distanceTo(controls.target):60;
  return Math.pow(2,Math.round(Math.log2(Math.max(.35,Math.min(4,d/60)))*4)/4);
}
function groundPlanVertex(P,x,z,lift=0){P.push(x,groundSurfaceHeight(x,z)+GROUND_PLAN_LOOK.lift+lift,z);}
function groundPlanQuad(P,q,lift){ // q: 4 点 [x,z]。2つの三角形
  const start=P.length;
  for(let i=0;i<3;i++)groundPlanVertex(P,q[i][0],q[i][1],lift);
  for(const i of [0,2])P.push(P[start+i*3],P[start+i*3+1],P[start+i*3+2]);
  groundPlanVertex(P,q[3][0],q[3][1],lift);
}
// g: 縁取りのぶん太らせる幅（縁取りは同じ形を少し太く、少し下に暗く描く）。曲線は 0.6 ごとに区切り、区切りごとの向きで帯をつなぐ
function groundPlanFront(P,pts,side,k,g=0,lift=0,scale=1,colors=null,C=null){
  const LOOK=GROUND_PLAN_LOOK,L=groundPlanLine(pts);if(L.len<1e-6)return;
  const w=LOOK.line*k*scale/2,n=Math.max(1,Math.ceil(L.len/.6)),turn=Math.min(.3,L.len/4);
  const frame=s=>{const q=groundPlanAt(L,s),d=groundPlanDir(L,s,turn);return {q,d,nx:-d.z*(side||1),nz:d.x*(side||1)};};
  const at=(F,u,o)=>[F.q.x+F.d.x*u+F.nx*o,F.q.z+F.d.z*u+F.nz*o];
  const cuts=[];
  for(let i=1;colors&&i<colors.length;i++)if(colors[i-1]!==colors[i])cuts.push(L.len*i/colors.length);
  const quad=(q,s)=>{
    groundPlanQuad(P,q,lift);
    if(C)groundPlanVertexColors(C,colors[Math.max(0,Math.min(colors.length-1,Math.floor(s/L.len*colors.length)))],6);
  };
  const ends=[...Array.from({length:n},(_,i)=>L.len*(i+1)/n),...cuts].sort((a,b)=>a-b);
  let start=0,A=frame(0);
  for(const end of ends){
    if(end-start<1e-8)continue;
    const B=frame(end),a=start===0?-g:0,b=end===L.len?g:0;
    quad([at(A,a,-w-g),at(B,b,-w-g),at(B,b,w+g),at(A,a,w+g)],(start+end)/2);
    start=end;A=B;
  }
  if(!side)return;
  const t=LOOK.tooth*k*scale,gap=LOOK.toothGap*k,count=Math.max(1,Math.floor(L.len/gap)),pad=(L.len-(count-1)*gap)/2;
  for(let i=0;i<count;i++){
    const s=pad+i*gap,F=frame(s),left=s-t/2-g,right=s+t/2+g;
    let a=left;
    for(const b of [...cuts.filter(c=>c>left&&c<right),right]){
      quad([at(F,a-s,w*.9),at(F,b-s,w*.9),at(F,b-s,w+t+g),at(F,a-s,w+t+g)],(a+b)/2);a=b;
    }
  }
}
function groundPlanVertexColors(C,color,n){
  const {r,g,b}=groundPlanPaints.get(color);
  for(let i=0;i<n;i++)C.push(r,g,b);
}
function groundPlanArrow(P,from,to,k,g=0,lift=0){
  const L=GROUND_PLAN_LOOK,dx=to.x-from.x,dz=to.z-from.z,len=Math.hypot(dx,dz),head=L.head*k;if(len<head*.6)return;
  const ux=dx/len,uz=dz/len,nx=-uz,nz=ux,w=L.arrow*k/2+g,body=len-head,at=(s,o)=>[from.x+ux*s+nx*o,from.z+uz*s+nz*o];
  const n=Math.max(1,Math.ceil(body/.6));
  for(let i=0;i<n;i++){const s0=body*i/n-(i?0:g),s1=body*(i+1)/n;groundPlanQuad(P,[at(s0,-w),at(s1,-w),at(s1,w),at(s0,w)],lift);}
  const hw=(L.arrow*k/2)*3+g*2.4;for(const q of [at(body-g,-hw),at(body-g,hw),at(len+g*2.4,0)])groundPlanVertex(P,q[0],q[1],lift);
}
const GROUND_PLAN_ARROW_TURN=.15;
function groundPlanBentBody(P,L,part,k,g,lift){
  const w=GROUND_PLAN_LOOK.arrow*k/2+g;
  const edge=(s,along=0)=>{
    const p=groundPlanAt(L,s),d=groundPlanDir(L,s,GROUND_PLAN_ARROW_TURN);
    const x=p.x+d.x*along,z=p.z+d.z*along,points=[];
    groundPlanVertex(points,x+d.z*w,z-d.x*w,lift);
    groundPlanVertex(points,x-d.z*w,z+d.x*w,lift);
    return points;
  };
  let A=edge(part[0],part[0]===0?-g:0);
  for(let j=1;j<part.length;j++){
    const a=part[j-1],b=part[j],n=Math.ceil((b-a)/.6);
    for(let i=0;i<n;i++){
      const B=edge(a+(b-a)*(i+1)/n);
      P.push(A[0],A[1],A[2],...B,A[0],A[1],A[2],B[3],B[4],B[5],A[3],A[4],A[5]);
      A=B;
    }
  }
}
function groundPlanBentHead(P,L,end,k,g,lift){
  const look=GROUND_PLAN_LOOK;
  const a=groundPlanAt(L,end),b=groundPlanAt(L,L.len),length=groundPlanDistance(a,b),hw=look.arrow*k/2*3+g*2.4;
  const d=length>1e-6?{x:(b.x-a.x)/length,z:(b.z-a.z)/length}:groundPlanDir(L,L.len,GROUND_PLAN_ARROW_TURN);
  for(const [p,u,v] of [[a,-g,-hw],[a,-g,hw],[b,g*2.4,0]])groundPlanVertex(P,p.x+u*d.x-v*d.z,p.z+u*d.z+v*d.x,lift);
}
function groundPlanBentArrow(P,pts,k,g,lift){
  const L=groundPlanLine(pts),head=GROUND_PLAN_LOOK.head*k;
  if(L.len<head*.6)return;
  const end=Math.max(0,L.len-head);
  if(end>0)groundPlanBentBody(P,L,[...L.cum.filter(s=>s<end),end],k,g,lift);
  groundPlanBentHead(P,L,end,k,g,lift);
}
function groundPlanBentTail(arrow,k,g,lift){
  const line=groundPlanLine(arrow.slice(1)),end=line.len-GROUND_PLAN_LOOK.head*k;
  const split=line.cum.findIndex(s=>s>=GROUND_PLAN_ARROW_TURN&&s<end);
  if(split<0)return null;
  // この点以降の向きも幅も、動く始点に依存しない。固定部分は地形高度まで一度だけ計算する。
  const P=[];
  groundPlanBentBody(P,line,[...line.cum.slice(split).filter(s=>s<end),end],k,g,lift);
  groundPlanBentHead(P,line,end,k,g,lift);
  return {line,split,P:Float32Array.from(P)};
}
function groundPlanMesh(name,color,opacity,order){
  const m=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshBasicMaterial({color,transparent:true,opacity,depthWrite:false,side:THREE.DoubleSide}));
  m.renderOrder=order;m.name=name;groundVisuals.add(m);return m;
}
// 固定の線は、点を取り替えるまで描画用のキーを使い回す。
const groundPlanKeys=new WeakMap(),groundPlanQ=v=>Math.round(v*8)/8;
function groundPlanKey(pts,fixed=true){
  let k=fixed&&groundPlanKeys.get(pts);if(k)return k;
  k=pts.map(p=>groundPlanQ(p.x)+','+groundPlanQ(p.z)).join(';');if(fixed)groundPlanKeys.set(pts,k);return k;
}
function groundPlanRing(P,p,k,g,lift,disc=false){
  const L=GROUND_PLAN_LOOK,r=L.ringRadius*k,w=(L.ringWidth+g)*k,outer=disc?(L.ringRadius+L.grow+.12)*k:r+w;
  const at=(i,n)=>[p.x+Math.cos(i*Math.PI/10)*n,p.z+Math.sin(i*Math.PI/10)*n];
  for(let i=0;i<20;i++){
    const a=at(i,outer),b=at(i+1,outer);
    if(disc)for(const [x,z] of [[p.x,p.z],a,b])groundPlanVertex(P,x,z,lift);
    else groundPlanQuad(P,[at(i,r-w),a,b,at(i+1,r-w)],lift);
  }
}
const groundPlanLineMeshes=new WeakMap();
function groundPlanLineMesh(item,k,g,lift,fill){
  const {pts,side,scale,colors,fixed}=item,key=[k,g,lift,side,scale,fill&&colors.join(',')].join('|');
  let cache=groundPlanLineMeshes.get(pts);
  if(fixed&&cache?.[lift]?.key===key)return cache[lift];
  const P=[],C=fill?[]:null;
  groundPlanFront(P,pts,side,k,g*k*scale,lift,scale,fill?colors:null,C);
  const mesh={key,P,C};
  if(fixed){if(!cache){cache={};groundPlanLineMeshes.set(pts,cache);}cache[lift]=mesh;}
  return mesh;
}
function groundPlanArrowMesh(V,item,k,g,lift){
  const {f,arrow,curve}=item,{x,z}=arrow[0];
  let styles=V.arrows.get(f);
  if(!styles){styles=new Map();V.arrows.set(f,styles);}
  const old=styles.get(lift);
  const same=old?.curve===curve&&old.k===k&&old.g===g;
  if(same&&old.x===x&&old.z===z)return old.parts;
  const P=[],grow=g*k,tail=same?old.tail:groundPlanBentTail(arrow,k,grow,lift);
  const offset=tail?groundPlanDistance(arrow[0],tail.line.pts[0]):0;
  let suffix=null;
  if(offset>=1e-6){
    const {line,split}=tail,cum=[0,...line.cum.map(s=>s+offset)];
    const L={pts:[arrow[0],...line.pts],cum,len:line.len+offset};
    groundPlanBentBody(P,L,cum.slice(0,split+2),k,grow,lift);
    suffix=tail.P;
  }else{
    if(arrow.length===2)groundPlanArrow(P,...arrow,k,grow,lift);
    else groundPlanBentArrow(P,arrow,k,grow,lift);
  }
  const parts=[Float32Array.from(P)];
  if(suffix)parts.push(suffix);
  styles.set(lift,{curve,k,g,x,z,tail,parts});
  return parts;
}
function groundPlanDraw(){
  if(!groundVisuals)return;
  const L=GROUND_PLAN_LOOK,now=performance.now(),k=groundPlanZoom();
  if(!groundPlanVisual){
    const meshes={};
    for(const [key,name] of [['still','Still'],['arrows','Arrows'],['blink','Blink'],['moving','Moving']]){
      meshes[key+'Edge']=groundPlanMesh('groundPlan'+name+'Edge',L.edge,L.edgeOpacity,5);
      meshes[key]=groundPlanMesh('groundPlan'+name,0xffffff,['arrows','blink'].includes(key)?L.arrowOpacity:L.fillOpacity,6);
      meshes[key].material.vertexColors=true;
    }
    meshes.highlight=groundPlanMesh('groundPlanHighlight',L.highlight,L.highlightOpacity,4);
    meshes.ringEdge=groundPlanMesh('groundPlanRingEdge',L.edge,L.edgeOpacity,7);
    meshes.ring=groundPlanMesh('groundPlanRing',0xffffff,1,8);
    groundPlanVisual={meshes,key:{},movingAt:-Infinity,moving:[],arrows:new WeakMap()};
  }
  const V=groundPlanVisual,still=[],arrows=[],blink=[],rings=[],highlights=[],present=new Set();
  const hover=groundEditChoice||groundEditHover;
  let highlight=null;
  const lineItem=(pts,side,scale=1,fixed=true,colors=[GROUND_PLAN_COLORS[0]])=>(
    {pts,side,scale,fixed,colors,key:[groundPlanKey(pts,fixed),side,scale,colors.join(',')].join('|')});
  const moving=groundFronts.filter(front=>front.advance&&!front.advance.detour)
    .map(front=>({front,advance:front.advance,colors:groundPlanSectionColors(front)}));
  if(now-V.movingAt>=250||moving.length!==V.moving.length||moving.some(({front,advance,colors},i)=>
    front!==V.moving[i].front||advance!==V.moving[i].advance||colors!==V.moving[i].colors)){
    V.moving=moving.map(item=>({...item,pts:groundFrontNow(item.front)}));V.movingAt=now;
  }
  const movingLines=new Map(V.moving.map(({front,pts})=>[front,pts]));
  const editing=groundWorkAiming==='edit'&&groundEditMode==='edit';
  for(const front of groundFronts){
    const colors=groundPlanSectionColors(front),selected=hover?.front===front;
    const current=movingLines.get(front)||front.pts;
    const item=lineItem(current,front.side,1,true,colors);
    if(!movingLines.has(front))still.push(item);
    if(selected&&hover.kind==='front')highlight=item;
    if(groundEditMergeFrom===front)highlights.push(item);
    for(const plan of [front.plan,...front.nextPlans])if(plan){
      const item=lineItem(plan.pts,plan.side,L.planScale,true,colors);still.push(item);
      if(selected&&hover.kind==='plan'&&hover.plan===plan)highlight=item;
    }
    for(const {arrow,index} of groundPlanSummaryArrows(front,current)){
      if(editing&&!index)continue;
      const color=colors[Math.floor(colors.length/2)];
      (front.advance&&!index?blink:arrows).push({arrow,color,key:groundPlanKey(arrow,false)+'>'+color});
    }
    if(!editing)continue;
    for(let {f,shape,markers,key,curve} of groundPlanArrows(front)){
      const drag=groundEditDrag;
      const handles=drag?.delta&&drag.hits.filter(h=>h.f===f&&h.plan===front.plan);
      const moved=m=>handles?.some(h=>groundEditSameHandle(h,{front,plan:front.plan,f,...m}));
      const point=m=>moved(m)?m.p.clone().add(drag.delta):m.p;
      if(handles?.length){
        shape=[f.pos,...markers.map(point),shape.at(-1)];key='drag|'+groundPlanKey(shape,false);curve=shape;
      }
      const color=front.mergedColor||groundPlanUnitColor(f),item={f,arrow:shape,curve,color,key:key+'>'+color};
      arrows.push(item);
      if(selected&&hover.f===f&&hover.kind==='arrow')highlight=item;
      for(const m of markers){
        const p=point(m),{i}=m;
        const ring={ring:p,key:groundPlanQ(p.x)+','+groundPlanQ(p.z)};rings.push(ring);
        const picked=groundEditSelected.find(h=>groundEditSameHandle(h,{front,plan:front.plan,f,...m}));
        if(picked){present.add(picked);highlights.push(ring);}
        else if(selected&&hover.f===f&&hover.kind==='via'&&hover.i===i)highlight=ring;
      }
    }
  }
  const scale=groundWorkAiming==='plan'?L.planScale:1;
  if(groundLineStroke)still.push(lineItem(groundLineStroke,null,scale,false));
  else if(groundLinePts)still.push(lineItem(groundLinePts,groundPlanInputSide(groundLinePts,groundLinePointer),scale,false));
  else if(groundLineStart&&groundLinePointer)still.push(lineItem([groundLineStart,groundLinePointer],null,scale,false));
  const build=(name,items,g,lift,fill=false)=>{
    const key=k+'|'+items.map(x=>x.key).join('|'),mesh=V.meshes[name];
    if(V.key[name]===key)return;
    const parts=[];
    for(const it of items){
      if(it.ring){
        const P=[];groundPlanRing(P,it.ring,k,g,lift,name==='ringEdge');parts.push({P});
      }
      else if(it.arrow){
        const paint=fill?groundPlanPaints.get(it.color):null;
        if(it.f)for(const P of groundPlanArrowMesh(V,it,k,g,lift))parts.push({P,paint});
        else{
          const P=[];groundPlanBentArrow(P,it.arrow,k,g*k,lift);parts.push({P,paint});
        }
      }else parts.push(groundPlanLineMesh(it,k,g,lift,fill));
    }
    const length=parts.reduce((sum,{P})=>sum+P.length,0);
    const positions=new Float32Array(length),colors=fill?new Float32Array(length):null;
    let offset=0;
    for(const {P,C,paint} of parts){
      positions.set(P,offset);
      if(C)colors.set(C,offset);
      else if(paint){
        for(let i=offset;i<offset+P.length;i+=3){
          colors[i]=paint.r;colors[i+1]=paint.g;colors[i+2]=paint.b;
        }
      }
      offset+=P.length;
    }
    mesh.geometry.dispose();mesh.geometry=new THREE.BufferGeometry();
    mesh.geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
    if(fill)mesh.geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
    mesh.visible=length>0;V.key[name]=key;
  };
  const draw=(name,items)=>{build(name,items,0,.02,true);build(name+'Edge',items,L.grow,0);};
  draw('still',still);draw('arrows',arrows);draw('blink',blink);
  if(highlight&&!highlights.some(item=>item.key===highlight.key))highlights.push(highlight);
  build('highlight',highlights,L.highlightGrow,-.01);
  if(present.size!==groundEditSelected.length)groundEditSelected=groundEditSelected.filter(h=>present.has(h));
  build('ringEdge',rings,0,.03);build('ring',rings,0,.04);
  draw('moving',V.moving.map(({front,pts,colors})=>lineItem(pts,front.side,1,true,colors)));
  const on=.5+.5*Math.cos(now/1000/L.blinkSec*Math.PI*2);
  V.meshes.blink.material.opacity=L.arrowOpacity*(.25+.75*on);V.meshes.blinkEdge.material.opacity=L.edgeOpacity*(.25+.75*on);
}
document.getElementById('groundDeploy').addEventListener('click',()=>groundPlanToggle('deploy'));
document.getElementById('groundPlan').addEventListener('click',()=>groundPlanToggle('plan'));
document.getElementById('groundExecute').addEventListener('click',groundPlanExecute);
document.getElementById('groundEdit')?.addEventListener('click',()=>groundPlanToggle('edit'));
document.getElementById('groundFrontRecall').addEventListener('click',groundFrontRecall);
document.querySelectorAll('#groundEditModes button').forEach(button=>
  button.addEventListener('click',()=>groundEditSetMode(button.dataset.editMode)));
