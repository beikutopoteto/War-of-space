/* 航空巡回（#521）。区画と周回経路は任務で共有し、合流・操舵は機体ごとに行う。 */
const GROUND_AIR_SECTOR_NEIGHBORS=[[0,1],[1,0],[0,-1],[-1,0]];
const groundAirPatrolGrids=new WeakMap();
let groundAirPatrolDraft=null;
const groundAirSectorKey=(col,row)=>col+','+row;
function groundAirSectorName(col,row){
 let name='';
 for(let n=col+1;n>0;n=Math.floor((n-1)/26))name=String.fromCharCode(65+(n-1)%26)+name;
 return name+(row+1);
}
function groundAirSectorGrid(){
 const {widthKm,heightKm,data}=groundDimensions(),km=groundRuleSet().airCombat.sectorKm;
 const old=groundAirPatrolGrids.get(data);
 if(old?.km===km)return old;
 const cells=new Map();
 const cols=Math.ceil(widthKm/km),rows=Math.ceil(heightKm/km);
 for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
  const key=groundAirSectorKey(col,row),minX=groundWorldX(col*km),maxX=groundWorldX(Math.min(widthKm,(col+1)*km));
  const minZ=groundWorldZ(Math.min(heightKm,(row+1)*km)),maxZ=groundWorldZ(row*km);
  const corners=[[minX,minZ],[maxX,minZ],[maxX,maxZ],[minX,maxZ]].map(([x,z])=>new THREE.Vector3(x,0,z));
  const center=new THREE.Vector3((minX+maxX)/2,0,(minZ+maxZ)/2);
  const neighbors=GROUND_AIR_SECTOR_NEIGHBORS.map(([dx,dz])=>groundAirSectorKey(col+dx,row+dz));
  cells.set(key,{key,col,row,name:groundAirSectorName(col,row),corners,center,neighbors});
 }
 const grid={km,cols,rows,cells};
 groundAirPatrolGrids.set(data,grid);
 return grid;
}
function groundAirSectorAt(p){
 const grid=groundAirSectorGrid(),x=groundMapX(p.x),y=groundMapY(p.z);
 const col=Math.min(grid.cols-1,Math.floor(x/grid.km)),row=Math.min(grid.rows-1,Math.floor(y/grid.km));
 return x>=0&&y>=0&&x<=groundDimensions().widthKm&&y<=groundDimensions().heightKm?
  grid.cells.get(groundAirSectorKey(col,row)):null;
}
function groundAirPatrolConnected(keys,limit=Infinity){
 const cells=groundAirSectorGrid().cells,seen=new Set(),queue=[[...keys][0]];
 for(let i=0;i<queue.length&&seen.size<limit;i++){
  const key=queue[i],cell=cells.get(key);
  if(!cell||seen.has(key))continue;
  seen.add(key);
  queue.push(...cell.neighbors.filter(k=>keys.has(k)&&!seen.has(k)));
 }
 return seen;
}
function groundAirPatrolLimit(units){return units.length*groundRuleSet().airCombat.patrol.sectorsPerSquad;}
function groundAirPatrolValid(keys,units){
 return keys.size>0&&keys.size<=groundAirPatrolLimit(units)&&groundAirPatrolConnected(keys).size===keys.size;
}
function groundAirPatrolBoundary(keys){
 const cells=groundAirSectorGrid().cells,edges=new Map();
 const vertex=p=>p.x+','+p.z;
 // x,z の正の巡回方向に沿って、隣の選択区画と共有する辺を抜く。
 for(const key of keys){
  const {corners,neighbors}=cells.get(key);
  for(const [i,a] of corners.entries()){
   if(keys.has(neighbors[i]))continue;
   const edge={a,b:corners[(i+1)%4],i};
   const k=vertex(a),list=edges.get(k)||[];
   list.push(edge);edges.set(k,list);
  }
 }
 const edgeTurn=[1,0,3,2];
 let outer=[],area=0;
 for(const list of edges.values())for(const first of list){
  if(first.used)continue;
  const polygon=[];
  let edge=first,twice=0;
  do{
   edge.used=true;polygon.push(edge);
   twice+=edge.a.x*edge.b.z-edge.b.x*edge.a.z;
   const next=edges.get(vertex(edge.b))?.filter(e=>!e.used||e===first);
   const from=edge.i;
   edge=next?.sort((a,b)=>edgeTurn.indexOf((a.i-from+4)%4)-edgeTurn.indexOf((b.i-from+4)%4))[0];
  }while(edge&&edge!==first);
  if(edge===first&&twice>area){outer=polygon;area=twice;}
 }
 // 飛行経路の折れ点だけを残す。穴の縁は描画側で区画ごとに扱う。
 return outer.filter((edge,i)=>edge.i!==outer[(i+outer.length-1)%outer.length].i)
  .map(e=>e.a);
}
function groundAirPatrolRoute(keys){
 const rules=groundRuleSet().airCombat,{patrol,boundaryMarginKm}=rules,outline=groundAirPatrolBoundary(keys);
 if(outline.length<4)return null;
 const legs=outline.map((p,i)=>outline[(i+1)%outline.length].clone().sub(p).normalize());
 const {widthWorld,heightWorld}=groundDimensions();
 const outside=outline.map((p,i)=>legs[i].x!==0?Math.abs(p.z)===heightWorld/2:Math.abs(p.x)===widthWorld/2);
 // 盤端と接する辺の余白を先に広げる。ほかの辺は区画の広さを使う。
 const minRadius=Math.max(patrol.minCornerKm*GROUND_SCALE,...Object.entries(rules.cruiseKmSec).map(([kind,cruise])=>
  groundAirRouteRadius({turnLoadG:rules.turnLoadG[kind][0],minTurnRadius:kind==='supportAircraft'?rules.support.turnRadiusKm*GROUND_SCALE:0},
   cruise*GROUND_SCALE,rules)));
 const base=patrol.insetKm[0];
 const insets=[...patrol.insetKm.map(k=>outside.map(isEdge=>isEdge?k:base)),
  ...patrol.insetKm.slice(1).map(k=>outline.map(()=>k))];
 let best=null;
 for(const offsets of insets){
  const corners=outline.map((p,i)=>{
   const prev=(i+legs.length-1)%legs.length,before=legs[prev],after=legs[i];
   return p.clone()
    .addScaledVector(new THREE.Vector3(-before.z,0,before.x),offsets[prev]*GROUND_SCALE)
    .addScaledVector(new THREE.Vector3(-after.z,0,after.x),offsets[i]*GROUND_SCALE);
  });
  const maxRadius=Math.min(...corners.map((p,i)=>corners[(i+1)%corners.length].clone().sub(p).dot(legs[i])/2));
  const radius=Math.min(patrol.cornerKm*GROUND_SCALE,maxRadius);
  if(radius<minRadius||best&&radius<=best.radius)continue;
  const segments=[],start=corners[0].clone().addScaledVector(legs.at(-1),-radius);
  const yaw=groundAirBearing(outline.at(-1),outline[0]);
  for(const [i,p] of corners.entries()){
   const before=legs[(i+legs.length-1)%legs.length],after=legs[i];
   // yaw は +z を起点にするので、x,z の外積と符号が逆になる。
   segments.push({left:Math.PI*radius/2,curve:(before.z*after.x-before.x*after.z)/radius});
   const straight=corners[(i+1)%corners.length].clone().sub(p).dot(after)-2*radius;
   if(straight>1e-8)segments.push({left:straight,curve:0});
  }
  const pose={pos:start.clone(),yaw},ends=[],starts=[];
  let length=0,safe=true;
  for(const segment of segments){
   ends.push(length+=segment.left);
   const pos=pose.pos.clone(),heading=pose.yaw,curve=segment.curve;
   const center=curve?pos.clone().addScaledVector(groundAirDirection(heading+Math.PI/2),1/curve):null;
   const count=Math.ceil(segment.left/(patrol.sampleKm*GROUND_SCALE)),step=segment.left/count;
   for(let i=0;i<count;i++){
    if(!keys.has(groundAirSectorAt(pose.pos)?.key)||groundAirEdgeClearance(pose.pos)<boundaryMarginKm*GROUND_SCALE){safe=false;break;}
    groundAirAdvance(pose,step,step*curve);
   }
   if(!safe)break;
   starts.push({pos,yaw:heading,center,end:pose.pos.clone()});
  }
  if(safe){
   best={segments,starts,ends,length,radius};
   if(radius===patrol.cornerKm*GROUND_SCALE)break;
  }
 }
 return best;
}
function groundAirPatrolPose(route,distance){
 const s=((distance%route.length)+route.length)%route.length;
 const i=route.ends.findIndex(end=>s<end),start=route.starts[i],segment=route.segments[i];
 const pose={pos:start.pos.clone(),yaw:start.yaw};
 const part=s-(route.ends[i-1]||0);
 groundAirAdvance(pose,part,part*segment.curve);
 return {...pose,i,left:segment.left-part};
}
function groundAirPatrolDistance(route,p){
 let best=Infinity;
 for(const [i,{pos,yaw,center,end}] of route.starts.entries()){
  const {left,curve}=route.segments[i];
  let distance;
  if(center){
   const angle=groundAirAngleDelta(yaw,groundAirBearing(center,p)+Math.sign(curve)*Math.PI/2);
   distance=angle*curve>=0&&Math.abs(angle)<=Math.abs(left*curve)?
    Math.abs(Math.hypot(p.x-center.x,p.z-center.z)-1/Math.abs(curve)):
    Math.min(Math.hypot(p.x-pos.x,p.z-pos.z),Math.hypot(p.x-end.x,p.z-end.z));
  }else{
   const x=end.x-pos.x,z=end.z-pos.z,u=THREE.MathUtils.clamp(((p.x-pos.x)*x+(p.z-pos.z)*z)/left**2,0,1);
   distance=Math.hypot(p.x-pos.x-x*u,p.z-pos.z-z*u);
  }
  best=Math.min(best,distance);
 }
 return best;
}
function groundAirPatrolAvailable(f){
 return groundAirSquad(f)&&f.alive&&!f.groundExited&&!f.locked&&!f.embarked&&!f.groundRout&&
  !groundTrainingEnemy(f)&&!groundStaticTarget(f);
}
function groundAirPatrolUnits(list){return list.filter(f=>f.team===0&&groundAirPatrolAvailable(f)&&groundCommandAllowed(f,'move'));}
function groundAirPatrolMembers(mission){
 return mission.members.filter(f=>f.groundAirPatrol===mission&&f.alive&&!f.groundExited);
}
function groundAirPatrolMissions(team){
 return [...new Set(fleets.filter(f=>f.alive&&!f.groundExited&&(team===undefined||f.team===team)).map(f=>f.groundAirPatrol).filter(Boolean))];
}
function groundAirPatrolCreate(keys,members,previous=null){
 if(!groundAirPatrolValid(keys,members))return null;
 const route=previous&&keys===previous.keys?previous.route:groundAirPatrolRoute(keys);
 if(!route)return null;
 const mission={keys:new Set(keys),members:[...members],route,slots:new Map(),elapsed:previous?.elapsed||0,
  color:previous?.color||null,npc:previous?.npc||false,defend:previous?.defend||false};
 // 機種ごとの最低速〜最高速に共通部分がある隊は、同じ基準速度で周回する。
 const rules=groundRuleSet().airCombat,groups=[];
 const cruiseOf=f=>groundRulesFor(f).airCombat.cruiseKmSec[f.groundKind]*GROUND_SCALE;
 for(const f of [...members].sort((a,b)=>cruiseOf(a)-cruiseOf(b))){
  const cruise=cruiseOf(f);
  const min=cruise*rules.minSpeedFactor,max=cruise*rules.maxSpeedFactor;
  let group=groups.at(-1);
  if(!group||min>=group.max){group={min,max,cruise,members:[]};groups.push(group);}
  group.min=Math.max(min,group.min);group.max=Math.min(max,group.max);group.members.push(f);
 }
 for(const {min,max,cruise,members:group} of groups){
  const speed=group.length>1?(min+max)/2:cruise;
  for(const [i,f] of group.entries()){
   const offset=groups.length===1?i/group.length:(i/group.length+members.indexOf(group[0])/members.length)%1;
   mission.slots.set(f,{speed,offset:route.length*offset});
  }
 }
 return mission;
}
function groundAirPatrolAttach(mission){
 for(const f of mission.members){
  f.groundAirPatrol=mission;f.groundAirPatrolRecallTarget=null;f.groundAirPatrolReturning=false;
 }
}
function groundAirPatrolRemove(list){
 const removed=new Set(list);
 for(const mission of new Set(list.map(f=>f?.groundAirPatrol).filter(Boolean))){
  const rest=groundAirPatrolMembers(mission).filter(f=>!removed.has(f));
  // 定員が減ったときは最初の区画から辺続きの範囲を残す。
  const trimmed=mission.keys.size>groundAirPatrolLimit(rest);
  const keys=trimmed?groundAirPatrolConnected(mission.keys,groundAirPatrolLimit(rest)):mission.keys;
  let next=rest.length?groundAirPatrolCreate(keys,rest,mission):null;
  if(!next&&rest.length){
   // 盤端の区画だけ残って周回を作れない場合は、任務内の飛べる区画を探す。
   for(const key of mission.keys){next=groundAirPatrolCreate(new Set([key]),rest,mission);if(next)break;}
  }
  for(const f of mission.members)if(f.groundAirPatrol===mission){
   f.groundAirPatrol=null;f.groundAirPatrolRecallTarget=null;f.groundAirPatrolReturning=false;
  }
  if(next)groundAirPatrolAttach(next);
 }
}
function groundAirPatrolTick(dt){
 for(const mission of groundAirPatrolMissions()){
  const lost=mission.members.filter(f=>f.groundAirPatrol===mission&&(!f.alive||f.groundExited));
  if(lost.length){groundAirPatrolRemove(lost);continue;}
  mission.elapsed+=dt;
  for(const f of mission.members){
   if(f.groundAirPatrolReturning&&f.groundAirSquad?.bodies.every((b,i)=>!f.bodies[i].alive||
     b.patrolMission===mission&&b.patrolS!==null))f.groundAirPatrolReturning=false;
  }
 }
}
function groundAirPatrolReady(f){
 return f.groundAirPatrol&&!f.groundAirState&&!f.order&&!f.groundBombRun&&!f.groundAreaSalvo&&!f.groundVolley;
}
function groundAirPatrolInside(mission,p){return mission.keys.has(groundAirSectorAt(p)?.key);}
function groundAirPatrolStrict(f){return f.groundAirPatrol?.defend||f.stance!=='engage';}
function groundAirPatrolTarget(f,t,previous){
 const mission=f.groundAirPatrol,rules=groundRuleSet().airCombat;
 if(!mission||f.groundKind==='supportAircraft'||!groundSeenBy(f.team,t))return false;
 const inside=groundAirPatrolInside(mission,t.pos),air=groundUsesAirRange(f,t);
 if(!air)return f.groundKind==='attack'&&inside;
 const max=rules.patrol.chaseKm*GROUND_SCALE;
 if(!groundAirPatrolStrict(f)){
  if(groundAirPatrolDistance(mission.route,t.pos)>max)return false;
 }else if(!inside)return false;
 if(t===previous)return true;
 if(!inside&&t.groundAirPatrol&&![...mission.keys].some(k=>t.groundAirPatrol.keys.has(k)))return false;
 return groundDistanceTo(f,t)<=rules.sectorKm*GROUND_SCALE;
}
function groundAirPatrolFightSpace(f,t,space){
 const mission=f.groundAirPatrol,rules=groundRuleSet().airCombat;
 const strict=groundAirPatrolStrict(f),max=rules.patrol.chaseKm*GROUND_SCALE;
 // 区画内部では外周からの距離、外部では負の距離を採る。穴のある範囲にも対応する。
 const strictEdges=strict?[...mission.keys].flatMap(key=>{
  const {corners,neighbors}=groundAirSectorGrid().cells.get(key);
  return corners.flatMap((p,i)=>mission.keys.has(neighbors[i])?[]:[[p,corners[(i+1)%4]]]);
 }):null;
 const clearance=p=>{
  if(!strict)return max-groundAirPatrolDistance(mission.route,p);
  let distance=Infinity;
  for(const [a,b] of strictEdges){
   const x=THREE.MathUtils.clamp(p.x,Math.min(a.x,b.x),Math.max(a.x,b.x));
   const z=THREE.MathUtils.clamp(p.z,Math.min(a.z,b.z),Math.max(a.z,b.z));
   distance=Math.min(distance,Math.hypot(p.x-x,p.z-z));
  }
  return groundAirPatrolInside(mission,p)?distance:-distance;
 };
 const center=groundAirSectorAt(t.pos)?.center||space.center;
 return {...space,center,clearance};
}
function groundAirPatrolEntry(b,mission,goal,cruise,rules){
 const loop=mission.route,radius=groundAirRouteRadius(b,cruise,rules);
 const margin=Math.min(rules.boundaryMarginKm*GROUND_SCALE,Math.max(1e-6,groundAirEdgeClearance(b.pos)*.5));
 const {entrySamples,entryDistanceWeight}=rules.patrol;
 let best=null;
 for(let i=0;i<entrySamples;i++){
  const advance=loop.length*i/entrySamples,s=goal+advance,pose=groundAirPatrolPose(loop,s);
  const entry=groundAirRoute(b,pose.pos,pose.yaw,radius,margin);
  if(!entry)continue;
  const error=((entry.length-advance+loop.length/2)%loop.length+loop.length)%loop.length-loop.length/2;
  const score=Math.abs(error)+entry.length*entryDistanceWeight;
  if(!best||score<best.score)best={entry,s,score};
 }
 return best;
}
function groundAirPatrolFly(f,b,i,dt,cruise,rules,heights){
 const mission=f.groundAirPatrol,loop=mission.route,slot=mission.slots.get(f);
 const {phaseResponse,variationMix,wingKm,pairKm}=rules.patrol,span=loop.length;
 const offset=slot.offset-((i>>1)*pairKm+(i%2)*wingKm)*GROUND_SCALE;
 const goal=mission.elapsed*slot.speed+offset;
 if(b.patrolMission!==mission){
  b.patrolMission=mission;b.patrolS=null;b.patrolEntry=null;b.patrolRetry=0;
 }
 b.engagementSpace=null;
 const pitch=groundAirPitchTo(b,heights?.max??groundAirLevelHeight(f,b));
 if(b.patrolS===null&&!b.patrolEntry&&mission.elapsed>=b.patrolRetry){
  b.patrolEntry=groundAirPatrolEntry(b,mission,goal,cruise,rules);
  b.patrolRetry=mission.elapsed+rules.patrol.retrySec;
 }
 const entry=b.patrolEntry;
 if(b.patrolS===null&&!entry){
  groundAirFly(b,dt,cruise,rules,groundAirInwardYaw(b),pitch,null,heights);return;
 }
 const s=b.patrolS??entry.s,pose=groundAirPatrolPose(loop,s);
 const error=((goal-s+span/2)%span+span)%span-span/2;
 const targetSpeed=b.patrolS===null?slot.speed:slot.speed+error*phaseResponse+cruise*b.variation*variationMix;
 // 旋回半径を守って合流し、余った移動距離も周回の円弧・直線に沿わせる。
 const route=entry?.entry||{segments:[]};
 const entryLeft=route.segments.reduce((n,segment)=>n+segment.left,0);
 const next={left:pose.left,curve:loop.segments[pose.i].curve};
 route.segments.push(next);
 for(let j=1;j<=loop.segments.length;j++)route.segments.push({...loop.segments[(pose.i+j)%loop.segments.length]});
 groundAirFly(b,dt,cruise,rules,b.yaw,pitch,route,heights,rules,rules.ground.lowKm,targetSpeed);
 const flown=b.speed*Math.cos(b.pitch)*dt;
 if(flown>=entryLeft-1e-8){b.patrolS=(s+Math.max(0,flown-entryLeft))%span;b.patrolEntry=null;}
 else route.segments.splice(route.segments.indexOf(next));
}
function groundAirPatrolLeave(b){b.patrolMission=null;b.patrolS=null;b.patrolEntry=null;}

function groundAirPatrolColor(previous,units){
 if(previous?.color)return previous.color;
 const used=new Set(groundAirPatrolMissions(0).map(m=>m.color));
 const battalion=groundOrg?.battalions.find(b=>b.companies.includes(units[0].companyId));
 const configured=battalion?.planColor||groundOrg?.brigades.find(g=>g.battalions.includes(battalion?.id))?.planColor;
 const colors=GROUND_PLAN_COLORS.slice(7).concat(GROUND_PLAN_COLORS.slice(0,7));
 return [configured,...colors].find(c=>c&&!used.has(c))||configured||colors[0];
}
function groundAirPatrolCommand(keys,units,previous=null){
 const mission=groundAirPatrolCreate(keys,units,previous);
 if(!mission)return null;
 mission.color=groundAirPatrolColor(previous,units);
 saveUndo(units);npcAutoPlayer(units);
 groundFrontRemoveMembers(units);
 groundAirPatrolRemove(units);
 for(const f of units){
  if(f.order?.type!=='attack'&&!f.groundBombRun&&!f.groundAreaSalvo&&!f.groundVolley)groundClearOrders(f);
 }
 groundAirPatrolAttach(mission);
 return mission;
}
function groundAirPatrolCanRecall(f){
 return f.groundAirPatrol&&groundAirPatrolAvailable(f)&&groundCommandAllowed(f,'move')&&
  (f.order||f.groundAirSquad?.target||f.groundBombRun||f.groundVolley||f.groundAreaSalvo||f.groundAirSquad?.supportThreat);
}
function groundAirPatrolRecall(units=orderTargets()){
 const list=groundAirPatrolUnits(units).filter(groundAirPatrolCanRecall);
 if(!list.length||over||deploying)return false;
 saveUndo(list);npcAutoPlayer(list);
 for(const f of list){
  f.groundAirPatrolRecallTarget=f.order?.target||f.groundAirSquad?.target||f.groundAirSquad?.supportThreat||null;
  f.groundAirPatrolReturning=true;
  groundClearOrders(f);
 }
 groundClearAiming();groundPlanReport('巡回へ戻ります');
 return true;
}
function groundAirPatrolCancelInput(){groundAirPatrolDraft=null;}
function groundAirPatrolBegin(units,mission=null){
 groundClearAiming();
 groundWorkAiming='patrol';
 groundAirPatrolDraft={units,mission,keys:new Set(mission?.keys),message:''};
 groundHud();
}
function groundAirPatrolToggle(){
 const units=groundAirPatrolUnits(orderTargets());
 if(over||deploying||!units.length)return;
 if(groundAirPatrolDraft){groundClearAiming();groundHud();return;}
 const mission=units[0].groundAirPatrol;
 const members=mission?groundAirPatrolMembers(mission):[];
 groundAirPatrolBegin(units,members.length===units.length&&units.every(f=>f.groundAirPatrol===mission)?mission:null);
}
function groundAirPatrolTap(p){
 const draft=groundAirPatrolDraft,sector=groundAirSectorAt(p);
 if(!draft||!sector)return;
 const keys=new Set(draft.keys),limit=groundAirPatrolLimit(draft.units);
 if(keys.has(sector.key))keys.delete(sector.key);
 else keys.add(sector.key);
 if(keys.size>limit)draft.message=limit+'区画まで選べます';
 else if(keys.size&&groundAirPatrolConnected(keys).size!==keys.size)draft.message='辺でつながる区画を選んでください';
 else {draft.keys=keys;draft.message='';}
 groundHud();
}
function groundAirPatrolApply(){
 const draft=groundAirPatrolDraft;
 if(!draft||over||deploying||!draft.keys.size)return;
 const units=groundAirPatrolUnits(draft.units);
 if(groundAirPatrolCommand(draft.keys,units,draft.mission)){
  const editing=groundEditReturn;
  groundClearAiming();
  if(editing)groundWorkAiming='edit';
  groundPlanReport('巡回を開始します');
 }else{draft.message='この範囲には巡回経路を作れません';groundHud();}
}
function groundAirPatrolDetach(f){
 if(!f?.groundAirPatrol||f.team!==0||!f.alive)return false;
 saveUndo([f]);npcAutoPlayer([f]);
 groundAirPatrolRemove([f]);
 groundPlanReport(f.name+'を巡回から外しました');
 return true;
}
function groundAirPatrolMerge(source,target){
 const joining=source.units||groundAirPatrolMembers(source);
 const members=[...new Set([...groundAirPatrolMembers(target),...joining])];
 if(source===target||!joining.length||!joining.every(f=>f.team===0&&f.alive))return false;
 const mission=groundAirPatrolCreate(target.keys,members,target);
 if(!mission)return false;
 saveUndo(members);npcAutoPlayer(joining);groundFrontRemoveMembers(joining);
 groundAirPatrolRemove(joining);groundAirPatrolAttach(mission);
 groundPlanReport('巡回を統合しました');
 return true;
}
function groundAirPatrolEditing(list=orderTargets()){
 return list.some(groundFlyingAircraft)&&groundAirPatrolMissions(0).length>0;
}
function groundAirPatrolEditPick(p){
 const key=p&&groundAirSectorAt(p)?.key;
 const missions=groundAirPatrolMissions(0).filter(m=>m.keys.has(key)&&m!==groundEditMergeFrom);
 return missions.find(m=>orderTargets().some(f=>f.groundAirPatrol===m))||missions[0];
}
function groundAirPatrolEditTap(x,y,mark){
 if(!groundAirPatrolEditing())return false;
 const f=mark&&fleets.find(f=>f.el===mark.closest('.fleet-label'));
 if(groundEditMode==='delete'&&groundAirPatrolDetach(f))return true;
 if(groundEditMode==='merge'&&groundEditMergeFrom&&!groundEditMergeFrom.keys&&!groundEditMergeFrom.units)return false;
 const target=groundAirPatrolEditPick(groundAt(x,y,Infinity));
 if(!target)return false;
 const members=groundAirPatrolMembers(target);
 if(groundEditMode==='merge'){
  if(!groundEditMergeFrom){
   const selected=groundAirPatrolUnits(orderTargets()).filter(f=>!f.groundAirPatrol);
   if(!selected.length){groundEditMergeFrom=target;groundHud();return true;}
   groundEditMergeFrom={units:selected};
  }
  if(groundAirPatrolMerge(groundEditMergeFrom,target)){groundEditMergeFrom=null;groundHud();}
 }else if(groundEditMode==='delete'){
  saveUndo(members);npcAutoPlayer(members);groundAirPatrolRemove(members);groundPlanReport('巡回を削除しました');
 }else{
  groundAirPatrolBegin(members,target);groundEditReturn=true;groundHud();
 }
 return true;
}
function groundAirPatrolHud(list){
 const button=document.getElementById('groundAirPatrol');
 if(!button)return 0;
 const back=document.getElementById('groundAirPatrolReturn'),panel=document.getElementById('groundAirPatrolControls');
 const draft=groundAirPatrolDraft,units=groundAirPatrolUnits(list);
 button.hidden=!list.some(groundFlyingAircraft);
 button.disabled=over||deploying||!units.length;
 button.setAttribute('aria-pressed',String(!!draft));
 back.hidden=over||deploying||!units.some(groundAirPatrolCanRecall);
 panel.hidden=!draft;
 if(draft){
  const status=document.getElementById('groundAirPatrolStatus');
  const value='区画 '+draft.keys.size+'/'+groundAirPatrolLimit(draft.units)+'（Escで取消）'+(draft.message?'　'+draft.message:'');
  if(status.textContent!==value)status.textContent=value;
  document.getElementById('groundAirPatrolApply').disabled=!draft.keys.size;
 }
 return (button.hidden?0:51)+(back.hidden?0:51);
}
function groundAirPatrolLayers(list){
 if(!op.ground||!list.some(groundFlyingAircraft))return null;
 const layers=groundAirPatrolMissions().flatMap(m=>{
  const members=groundAirPatrolMembers(m),own=members[0]?.team===0;
  if(!own&&!members.some(f=>!groundAbsent(f)&&groundSeenBy(0,f)))return [];
  return [{keys:m.keys,style:own?'own':'enemy',color:m.color}];
 });
 if(groundAirPatrolDraft)layers.push({keys:groundAirPatrolDraft.keys,style:'draft'});
 return layers;
}
let groundAirPatrolMapView=null;
function groundAirPatrolSVG(tag){
 return document.createElementNS('http://www.w3.org/2000/svg',tag);
}
function groundAirPatrolDraw(){
 const map=document.getElementById('groundAirPatrolMap');
 const layers=groundAirPatrolLayers(orderTargets());
 map.toggleAttribute('hidden',!layers);
 if(!layers)return;
 const grid=groundAirSectorGrid();
 if(groundAirPatrolMapView?.grid!==grid){
  const cells=new Map(),marks=groundAirPatrolSVG('g'),labels=groundAirPatrolSVG('g');
  for(const cell of grid.cells.values()){
   const outline=groundAirPatrolSVG('polygon'),label=groundAirPatrolSVG('text');
   outline.setAttribute('class','patrol-grid-cell');outline.dataset.sector=cell.name;
   label.textContent=cell.name;
   cells.set(cell.key,{outline,label});labels.append(label);
  }
  const outlines=[...cells.values()].map(v=>v.outline);
  map.replaceChildren(...outlines,marks,labels);
  groundAirPatrolMapView={grid,cells,marks,key:null};
 }
 const {cells,marks}=groundAirPatrolMapView;
 const key=JSON.stringify(layers.map(l=>[l.style,l.color,[...l.keys]]));
 if(key!==groundAirPatrolMapView.key){
  marks.replaceChildren(...layers.flatMap(layer=>[...layer.keys].map(key=>{
   const mark=groundAirPatrolSVG('polygon');
   mark.setAttribute('class','patrol-map-'+layer.style);
   mark.dataset.cell=key;mark.dataset.sector=grid.cells.get(key).name;
   if(layer.color)mark.style.color=layer.color;
   return mark;
  })));
  groundAirPatrolMapView.key=key;
 }
 const polygons=new Map();
 for(const [key,{outline,label}] of cells){
  const cell=grid.cells.get(key);
  const corners=cell.corners.map(proj),center=proj(cell.center);
  const hidden=corners.some(p=>p.z>1);
  const points=hidden?'':corners.map(p=>p.x.toFixed(1)+','+p.y.toFixed(1)).join(' ');
  polygons.set(key,points);
  if(outline.getAttribute('points')!==points)outline.setAttribute('points',points);
  label.style.display=points?'':'none';
  label.setAttribute('x',center.x.toFixed(1));label.setAttribute('y',center.y.toFixed(1));
 }
 for(const mark of marks.children){
  const points=polygons.get(mark.dataset.cell);
  if(mark.getAttribute('points')!==points)mark.setAttribute('points',points);
 }
}
function groundAirPatrolReset(){
 groundAirPatrolCancelInput();groundAirPatrolMapView=null;
 const map=document.getElementById('groundAirPatrolMap');
 if(map?.replaceChildren){map.replaceChildren();map.setAttribute('hidden','');}
 for(const f of fleets||[])if(f.groundAirPatrol){f.groundAirPatrol=null;f.groundAirPatrolRecallTarget=null;f.groundAirPatrolReturning=false;}
}
document.getElementById('groundAirPatrol')?.addEventListener('click',groundAirPatrolToggle);
document.getElementById('groundAirPatrolApply')?.addEventListener('click',groundAirPatrolApply);
document.getElementById('groundAirPatrolReturn')?.addEventListener('click',()=>groundAirPatrolRecall());
