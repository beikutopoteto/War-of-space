/* 地上と指揮官の橋渡し。km座標で状況を作り、通常の命令だけを発行する。 */
let npcGroundState=null;
function npcGroundActive(team){return !!(op.ground&&!op.groundDrill&&(op.npc?.[team]||team===0&&op.npc&&autoMode));}
function npcGroundControlled(f){
  if(!npcGroundActive(f.team)||f.groundConvoy||f.groundRetreating)return false;
  if(f.team===0&&op.npc?.[0]?.side==='ally'&&!(typeof autoMode!=='undefined'&&autoMode))return !!f.ally;
  return !npcAutoPlayerUnit(f);
}
function npcGroundReset(){
  for(const f of npcGroundState?.synced||[])f.syncSpeed=null;
  npcGroundState=null;
}
// 以下の所有切替は演習のデバッグ用。本番の友軍の所属や保存形式には使わない。
let npcAutoReturn=true;
function npcAutoConfig(){return {doctrine:'earth',level:'standard',...op.npcAuto};}
function npcAutoState(){return op.ground?npcGroundState:(typeof npcSpaceState==='undefined'?null:npcSpaceState);}
function npcAutoPlayerUnit(f){return !!(typeof autoMode!=='undefined'&&autoMode&&f.team===0&&npcAutoState()?.auto?.players.has(f.id));}
let npcIssuing=false; // 指揮官が命令を出しているあいだ。画面の入口を通っても、プレイヤーの隊にしない
function npcAutoPlayer(list){
  if(npcIssuing||typeof autoMode==='undefined'||!autoMode||!op.npc||op.groundDrill)return;
  npcAutoToggle();const state=npcAutoState();if(!state?.commanders.get(0)?.debugAuto)return;
  for(const f of list)if(f?.team===0&&f.alive){
    state.auto.players.set(f.id,{idle:null});
    f.syncSpeed=null;state.synced?.delete(f);state.holds?.delete(f.id);state.last?.delete(f.id);state.modes?.delete(f.id);
    // 宇宙の持ち場維持・地上の守備追撃を即時解除。いまの命令そのものは残す。
    delete f.npcTask;
  }
}
function npcAutoBusy(f){
  return !!(f.order||f.queue?.length||f.groundAirPatrol&&!f.groundAirPatrol.npc||f.groundPlan||f.groundAreaSalvo||f.groundVolley||f.groundBombRun||
    f.groundBuilding||f.groundUnloading||f.groundGiving||f.groundSupplyTrip||f.bandTo||f.pending||f.groundAirTask);
}
function npcAutoSync(state,create,fullPower){
  const enabled=typeof autoMode!=='undefined'&&autoMode&&!op.groundDrill&&(op.ground||!tutorialActive())&&!window.WOS_NO_NPC;
  const old=state.commanders.get(0);
  if(enabled&&!old){const c=create(npcAutoConfig());c.debugAuto=true;state.commanders.set(0,c);}
  if(!enabled&&old?.debugAuto){
    state.commanders.delete(0);state.auto=null;
    for(const f of fleets.filter(f=>f.team===0)){
      f.syncSpeed=null;state.synced?.delete(f);state.holds?.delete(f.id);state.last?.delete(f.id);state.modes?.delete(f.id);delete f.npcTask;
    }
  }
  if(!state.commanders.get(0)?.debugAuto)return;
  if(!state.auto)state.auto={players:new Map(),full:new Map()};
  for(const f of fleets.filter(f=>f.team===0&&f.alive))if(!state.auto.full.has(f.id))state.auto.full.set(f.id,fullPower(f));
  for(const [id,p] of state.auto.players){
    const f=fleets.find(f=>f.id===id);if(!f?.alive)continue; // 損失した先導の初期の力は、帰属が終わるまで保持する。
    if(npcAutoBusy(f)){p.idle=null;continue;}
    if(p.idle===null)p.idle=gameSec;
    if(npcAutoReturn&&gameSec-p.idle>=(window.WOS_DATA.npc.auto.returnSec)-1e-8){
      state.auto.players.delete(id);state.last?.delete(id);state.modes?.delete(id);
    }
  }
}
function npcAutoSituation(state,c,sit,point){
  if(!c.debugAuto)return sit;
  const players=state.auto.players,lead=sit.units.filter(u=>players.has(u.id));
  c.side=players.size?'ally':'foe';
  sit.units=sit.units.filter(u=>!players.has(u.id));
  if(players.size){
    sit.lead={full:[...players.keys()].reduce((v,id)=>v+(state.auto.full.get(id)||0),0),units:lead.map(u=>{
      const f=fleets.find(f=>f.id===u.id),o=f.order||f.queue?.[0];
      const dest=o?.dest||o?.target?.pos||o?.bridge?.pos||f.groundPlan?.dest||f.groundGiving?.pos||f.groundBombRun?.ledger?.shot?.aim||f.groundVolley?.ledger?.point;
      const points=dest?[dest]:(f.groundAreaSalvo?.area?.points||[]);
      const distance=z=>Math.min(...points.map(p=>{const v=point(p);return Math.hypot(v.x-z.x,v.z-z.z);}));
      const to=sit.zones.filter(z=>distance(z)<=z.r*1.5).sort((a,b)=>distance(a)-distance(b))[0]?.id;
      return {id:u.id,x:u.x,z:u.z,power:u.power,to:to??null};
    })};
  }else delete sit.lead;
  return sit;
}
// 任務の開始・段取り／理由の変更だけ通知。同じ文の30秒抑制は指揮官の作り直しでも維持。
function npcAllyCommunicate(state,c,sit,plan){
  if(c.side!=='ally'){c.radioTasks=new Map();c.radioMode=null;return;}
  if(!state.radio)state.radio=new Map();
  const say=text=>{
    if(gameSec-(state.radio.get(text)??-Infinity)<30)return;
    state.radio.set(text,gameSec);
    logEvent(text,'');
  };
  if(plan.lead?.mode!==c.radioMode){
    if(plan.lead?.mode==='rescue')say('友軍: 支援に入る');
    if(plan.lead?.mode==='quiet')say('友軍: 残敵は任せる');
    c.radioMode=plan.lead?.mode;
  }
  const next=new Map();
  for(const k of plan.tasks){
    if(!k.units.length||!['hold','fix','seize'].includes(k.type))continue;
    const signature=[k.stage,k.why].join(':');next.set(k.key,signature);
    if(c.radioTasks?.get(k.key)===signature)continue;
    const name=sit.zones.find(z=>z.id===k.zone)?.name||k.zone;
    say('友軍: '+name+(k.type==='hold'?(k.why==='引き継いで守る'?'を引き継ぐ':'を保持する'):k.type==='fix'?'への攻撃を支援する':'を確保する'));
  }
  c.radioTasks=next;
}
function npcAutoToggle(){
  if(!op.npc||op.groundDrill)return;
  if(op.ground){if(!npcGroundState||npcGroundState.sites!==groundSites)npcGroundInit();else npcGroundAutoSync();}
  else if(typeof npcSpaceAutoSync==='function'&&!tutorialActive()){
    if(!npcSpaceState||npcSpaceState.op!==op||npcSpaceState.fleets!==fleets)npcSpaceInit();else npcSpaceAutoSync();
  }
}
function npcGroundAutoSync(){
  const N=window.WOS_DATA.npc;
  npcAutoSync(npcGroundState,cfg=>{
    const c=npcCommander({team:0,doctrine:N.doctrines[cfg.doctrine],level:N.levels[cfg.level],styles:N.styles,seed:op.npcSeed??1});c.nextThink=gameSec;return c;
  },f=>N.power.ground[f.groundKind]??1);
}
function npcGroundPower(f){
  const hp=Math.max(0,Math.min(1,f.hpPool/Math.max(1,f.groundMaxHp||f.n*f.hp)));
  return (window.WOS_DATA.npc.power.ground[f.groundKind]??1)*hp;
}
function npcGroundFree(f){
  return !(f.groundMarchUntil>gameSec)&&!f.groundDrone&&f.alive&&f.hpPool>0&&!f.locked&&!f.embarked&&!f.groundRout&&!f.groundRecover&&!f.groundRetreating&&!f.groundAirState&&!f.groundBuilding&&!f.groundUnloading&&
    !f.groundSupplyTrip&&!f.groundSupplyRetreat&&!f.order?.groundEntry&&!(f.groundKind==='supply'&&groundSupplyActive()&&f.groundSupply===0)&&
    !['board','bridge','land'].includes(f.order?.type)&&groundCommandAllowed(f,'move');
}
function npcGroundInCommand(c,f){
  return !c.unitIds||c.unitIds.has(f.id);
}
function npcGroundInit(){
  npcGroundReset();
  if(!op.ground||op.groundDrill||!op.npc)return;
  const N=window.WOS_DATA.npc,commanders=new Map();
  for(const [key,cfg] of Object.entries(op.npc)){
    const team=Number(key),D=N.doctrines[cfg.doctrine],L=N.levels[cfg.level];
    if(![0,1].includes(team)||!D||!L)continue;
    const allyOnly=team===0&&cfg.side==='ally';
    const c=npcCommander({team,side:cfg.side,doctrine:D,level:L,styles:N.styles,seed:(op.npcSeed??1)+team*7});
    c.cfg=cfg;
    c.nextThink=gameSec+team*L.think/2;
    if(allyOnly){
      c.key='0:ally';c.allyOnly=true;
      c.leadFull=fleets.filter(f=>f.team===0&&!f.ally&&!f.ward&&!f.groundConvoy&&!f.groundDrone&&f.alive).reduce((v,f)=>v+(N.power.ground[f.groundKind]??1),0);
      commanders.set('0:ally',c);
      for(const f of fleets)if(f.team===0&&f.ally&&!f.groundConvoy)f.stance='engage';
    }else{
      commanders.set(team,c);
      for(const f of fleets)if(f.team===team&&!f.groundConvoy)f.stance='engage';
    }
  }
  npcGroundState={sites:groundSites,commanders,initial:new Map(groundSites.map(s=>[s.id,s.owner])),last:new Map(),links:null,linkKey:null,
    holds:new Map(),modes:new Map(),synced:new Set(),attacks:new WeakMap(),mobile:new WeakMap(),timings:{count:0,total:0,max:0}};
  npcGroundAutoSync();
}
// 道具専用の分割。軍番号は保ち、キャッシュの鍵と指揮する隊だけを分ける。
function npcGroundSplit(ratio){
  if(!npcGroundState)npcGroundInit();
  const leader=npcGroundState.commanders.get(0);if(!leader)return;
  const all=fleets.filter(f=>f.team===0&&f.alive),allyIds=new Set(all.filter((f,i)=>Math.floor((i+1)*ratio)>Math.floor(i*ratio)).map(f=>f.id));
  leader.unitIds=new Set(all.filter(f=>!allyIds.has(f.id)).map(f=>f.id));leader.key=0;
  const N=window.WOS_DATA.npc,cfg=op.npc[0];
  const ally=npcCommander({team:0,side:'ally',doctrine:leader.D,level:leader.L,styles:N.styles,seed:(op.npcSeed??1)+97});
  ally.key='0:ally';ally.cfg=cfg;ally.unitIds=allyIds;ally.leadIds=leader.unitIds;
  ally.leadFull=all.filter(f=>ally.leadIds.has(f.id)).reduce((v,f)=>v+(N.power.ground[f.groundKind]??1),0);
  ally.nextThink=gameSec;npcGroundState.commanders.set(ally.key,ally);
}
// 道路の結節から探索し、別の拠点に到着したらそこで止める。開通路を優先し、閉鎖路も記録する。
function npcGroundLinks(){
  const state=npcGroundState,net=groundSupplyNet;if(!net)return [];
  const key=net.edges.map(e=>e.open===false?'x':'o').join('');
  if(state.links&&state.linkNet===net&&state.linkKey===key)return state.links;
  const at=new Map();for(const [s,i] of net.sites){if(!at.has(i))at.set(i,[]);at.get(i).push(s);}
  const result=new Map();
  for(const [source,start] of net.sites)for(const onlyOpen of [false,true]){
    const dist=new Map([[start,0]]),done=new Set();
    for(;;){
      let i=null,best=Infinity;for(const [j,d] of dist)if(!done.has(j)&&d<best){i=j;best=d;}
      if(i===null)break;done.add(i);
      const targets=(at.get(i)||[]).filter(s=>s!==source);
      if(targets.length){for(const target of targets){const k=[source.id,target.id].sort().join(':');
        if(!result.has(k)||onlyOpen)result.set(k,{a:source.id,b:target.id,len:best,open:onlyOpen});}continue;}
      for(const ei of net.nodes[i].edges){const e=net.edges[ei];if(onlyOpen&&e.open===false)continue;
        const j=e.a===i?e.b:e.a,d=best+groundSupplyEdgeLength(e);
        if(d<(dist.get(j)??Infinity))dist.set(j,d);
      }
    }
  }
  state.linkNet=net;state.linkKey=key;return state.links=[...result.values()];
}
function npcGroundSituation(c){
  const team=c.team,N=window.WOS_DATA.npc,max=groundSupplyRules().max;
  const counters=N.counters.ground,armorKinds=new Set(Object.values(counters).flat());
  const relative=owner=>owner===team?'own':owner==null?'none':'foe';
  const zones=groundSites.map(s=>{
    const seen=s.owner===team||groundPointSeenBy(team,s.pos),base=s.id===op.groundHQ?.[team]?'own':s.id===op.groundHQ?.[1-team]?'foe':null;
    return {id:s.id,name:s.name||s.id,x:s.x,z:s.y,r:s.radiusKm,owner:seen?relative(s.owner):null,seen,known:relative(npcGroundState.initial.get(s.id)),
      base,goal:base==='foe',final:base==='foe',supply:s.owner===team?groundSupplyAt({pos:s.pos,team}).rate:0};
  });
  const blocking=new Set();
  for(const a of npcGroundState.attacks.get(c)?.values()||[])if(!a.ending){
    for(const id of npcGroundBlockIds(a.block))blocking.add(id);
    for(const id of a.raid?.keys()||[])blocking.add(id);
    for(const id of a.was?.keys()||[])blocking.add(id);
  }
  const units=fleets.filter(f=>f.team===team&&f.alive&&f.hpPool>0&&!f.groundExited&&!f.groundApproach&&!f.groundRetreating&&!f.groundDrone&&!f.groundConvoy&&(!c.allyOnly||f.ally)&&(!c.debugAuto||!f.ally)).map(f=>({id:f.id,role:N.roles.ground[f.groundKind]||'line',power:npcGroundPower(f),antiArmor:!!counters[f.groundKind]?.length,
    x:groundMapX(f.pos.x),z:groundMapY(f.pos.z),speed:speedOf(f)/GROUND_SCALE,health:Math.max(0,f.hpPool/(f.groundMaxHp||f.n*f.hp)),
    canHold:groundCanCapture(f),canPair:groundCaptureCounts(f),morale:(f.groundMorale??max)/max,supply:(f.groundSupply??max)/max,free:npcGroundFree(f)&&(f.groundKind!=='sea'||npcGroundLiftActive()&&groundLandingShip(f)),
    ...(npcGroundLiftActive()?npcGroundLiftUnit(f):{}),
    ...(blocking.has(f.id)&&!npcAutoPlayerUnit(f)&&!f.groundRout?{busy:true,free:false,
      ...(f.embarked?{canHold:groundCanCapture({...f,embarked:null}),canPair:groundCaptureCounts({...f,embarked:null})}:{})}:{}),
    engaged:!!(f.fireTarget||f.order?.type==='attack'||f.groundHitLeft>0)}));
  // 死亡・現在の耐久・現在位置を視界外から読まない。最後に見たときの記録だけ。
  const contacts=[];
  for(const f of fleets){if(f.team===team||!f.alive||f.groundExited||f.groundDrone||f.groundConvoy)continue;const k=f.groundContacts?.[team];if(!k||k.power===undefined)continue;
    contacts.push({id:f.id,x:groundMapX(k.pos.x),z:groundMapY(k.pos.z),power:k.power,role:k.role,armor:armorKinds.has(k.kind),age:f.groundVisible?.[team]?0:Math.max(0,gameSec-k.at)});
  }
  const forceId=c.force??(c.groups?.length===1?c.groups[0].force:null);
  const rawForce=forceId!=null&&typeof groundScriptForceIntent==='function'?groundScriptForceIntent(team,forceId):null;
  const intent=c.groupGoal||(rawForce?{...rawForce,forceOrdered:true,ordered:rawForce.type==='seize'}:null)||groundScriptIntent(team)||(c.cfg||op.npc[team])?.intent;
  const sit={time:gameSec,captureGroup:groundRuleSet().capture.group,zones,links:[...npcGroundLinks(),...(npcGroundLiftActive()?npcGroundLiftLinks():[])],units,contacts,goal:{type:'seize',...intent}};
  sit.canAssault=(k,since)=>npcGroundCanAssault(c,sit,k,since);
  if(c.allyOnly){
    const home=zones.find(z=>z.base==='own'),own=zones.filter(z=>z.owner==='own');
    const front=op.npc[team]?.lead?.front??own.sort((a,b)=>Math.hypot(b.x-(home?.x||0),b.z-(home?.z||0))-Math.hypot(a.x-(home?.x||0),a.z-(home?.z||0)))[0]?.id;
    const lead=fleets.filter(f=>f.team===0&&!f.ally&&!f.ward&&!f.groundConvoy&&!f.groundDrone&&!f.groundExited&&f.alive&&f.hpPool>0);
    const nearestZone=pos=>zones.reduce((best,z)=>{const d=Math.hypot(groundMapX(pos.x)-z.x,groundMapY(pos.z)-z.z);return d<best.d?{id:z.id,d}:best;},{id:null,d:Infinity}).id;
    sit.lead={front,full:c.leadFull||lead.reduce((v,f)=>v+npcGroundPower(f),0),
      units:lead.map(f=>({id:f.id,x:groundMapX(f.pos.x),z:groundMapY(f.pos.z),power:npcGroundPower(f),to:f.order?.dest?nearestZone(f.order.dest):null}))};
  }else if(c.side==='ally'&&!c.debugAuto){
    // 明示の先頭拠点を優先。未指定なら既知の自軍拠点まで（最終目標は頭でも除外する）。
    const home=zones.find(z=>z.base==='own'),own=zones.filter(z=>z.owner==='own');
    sit.lead={front:op.npc[team]?.lead?.front??own.sort((a,b)=>Math.hypot(b.x-(home?.x||0),b.z-(home?.z||0))-Math.hypot(a.x-(home?.x||0),a.z-(home?.z||0)))[0]?.id};
  }
  if(c.unitIds){
    // 同じ軍を分けて動かすとき（戦闘団・npcGroundSplit）、自指揮官にない味方の力も力の比に数える。
    if(c.side!=='ally')sit.friendPower=sit.units.filter(u=>!c.unitIds.has(u.id)).reduce((s,u)=>s+u.power,0);
    sit.units=sit.units.filter(u=>c.unitIds.has(u.id));
    // 経由点付きの迂回進軍中は、別正面の本営へ直線で再編に戻らない（敵市街を突っ切るのを防ぐ）。
    if(c.groupGoal?.axisVia?.length&&c.groupGoal?.from){
      for(const z of sit.zones)if(z.base==='own'&&z.id!==c.groupGoal.from)z.supply=0;
    }
  }
  if(c.leadIds){
    const lead=fleets.filter(f=>c.leadIds.has(f.id)&&f.alive&&f.hpPool>0);
    sit.lead={full:c.leadFull,units:lead.map(f=>{
      const task=[...npcGroundState.commanders.values()].filter(a=>a!==c).flatMap(a=>a.plan?.tasks||[]).find(k=>k.units.some(u=>u.id===f.id));
      return {id:f.id,x:groundMapX(f.pos.x),z:groundMapY(f.pos.z),power:npcGroundPower(f),to:task?.goalZone??task?.zone??null};
    })};
  }
  return npcAutoSituation(npcGroundState,c,sit,p=>({x:groundMapX(p.x),z:groundMapY(p.z)}));
}
// 隊形の位置が川・海・盤外なら、最も近い通行可能セルへ移す。高度段はそのまま。
function npcGroundPassPoint(f,x,y,region=()=>true){
  const kind=f.groundKind==='was'?'was':groundMoveKind(f),d=groundDimensions(),cell=d.data.meta.cellKm;
  const valid=(a,b)=>a>=0&&b>=0&&a<=d.widthKm&&b<=d.heightKm&&region(a,b)&&groundPass(a,b,kind);
  if(valid(x,y)){const p=groundPoint(x,y);p.y=f.pos.y;return p;}
  const cx=Math.floor(Math.max(0,Math.min(d.widthKm-cell,x))/cell),cy=Math.floor(Math.max(0,Math.min(d.heightKm-cell,y))/cell);
  let best=null,dist=Infinity;
  for(let r=0;r<=Math.ceil(Math.max(d.widthKm,d.heightKm)/cell);r++){
    for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){
      if(Math.max(Math.abs(dx),Math.abs(dy))!==r)continue;
      const a=(cx+dx+.5)*cell,b=(cy+dy+.5)*cell,v=Math.hypot(a-x,b-y);
      if(v<dist&&valid(a,b)){best=[a,b];dist=v;}
    }
    if(best&&r*cell>dist+cell*2)break;
  }
  if(!best)return null;const p=groundPoint(...best);p.y=f.pos.y;return p;
}
function npcGroundEscortPoint(f,sit,k,z,from){
  const x=groundMapX(f.pos.x),y=groundMapY(f.pos.z);
  let main=null,nearest=Infinity;
  for(const a of k.units){
    if(a.as!=='main')continue;
    const m=sit.units.find(u=>u.id===a.id);
    if(!m?.canPair||!['line','shock'].includes(m.role))continue;
    const km=Math.hypot(x-m.x,y-m.z);
    if(km<nearest){main=m;nearest=km;}
  }
  if(!main)return null;
  let enemy=null,enemyKm=Infinity;
  for(const e of sit.contacts){
    if(e.age!==0)continue;
    const km=Math.hypot(main.x-e.x,main.z-e.z);
    if(km>0&&km<enemyKm){enemy=e;enemyKm=km;}
  }
  const front=from.id===z.id?(sit.zones.find(s=>s.base==='foe')||z):z;
  const dx=enemy?enemy.x-main.x:front.x-from.x,dy=enemy?enemy.z-main.z:front.z-from.z;
  const rear=Math.atan2(-dy,-dx),kind=groundMoveKind(f);
  for(const turn of [0,-Math.PI/4,Math.PI/4]){
    const a=main.x+Math.cos(rear+turn)*.4,b=main.z+Math.sin(rear+turn)*.4; // 随伴距離は仮0.4km
    if(groundPass(a,b,kind)){const point=groundPoint(a,b);point.y=f.pos.y;return point;}
  }
  return npcGroundPassPoint(f,main.x,main.z); // 背後が通れなければ主力のそばの通行可能点へ
}
function npcGroundScoutAim(f,k,z,contacts){
  const near=t=>groundDistanceTo(f,t)<=2*groundDroneRules().rangeKm*GROUND_SCALE; // 仮: 発進半径の2倍までの接触を優先
  const target=contacts.targets.find(near)||contacts.visible.find(near);
  if(target)return target.pos;
  if(z&&(k.type==='recon'||k.type==='fix'||k.type==='cut'||k.type==='seize'&&k.stage!=='assemble'))return groundPoint(z.x,z.z);
  return null;
}
function npcGroundScoutPost(f,aim,from){
  const r=groundDroneRules(),range=r.rangeKm*GROUND_SCALE,kind=groundMoveKind(f);
  const reaches=pos=>groundDistanceTo({pos},{pos:aim})<=range;
  const point=(x,z)=>new THREE.Vector3(x,f.pos.y,z);
  const route=pos=>{
    if(!pos||!reaches(pos)||!groundPass(groundMapX(pos.x),groundMapY(pos.z),kind))return null;
    if(groundDistanceTo(f,{pos})<.001)return {pos,path:null};
    const path=groundMovePath(f.pos,[pos],kind);
    return path?{pos,path}:null;
  };
  const nearest=positions=>{
    positions.sort((a,b)=>groundDistanceTo(f,{pos:a})-groundDistanceTo(f,{pos:b}));
    for(const pos of positions){const post=route(pos);if(post)return post;}
    return null;
  };
  if(reaches(f.pos)&&groundInForest(f.pos.x,f.pos.z))return {pos:f.pos.clone(),path:null};
  const forest=nearest(groundForests.filter(tree=>Math.hypot(tree.x-aim.x,tree.z-aim.z)<=range).map(tree=>point(tree.x,tree.z)));
  if(forest)return forest;

  const towns=groundTownZones();
  if(reaches(f.pos)&&towns.some(t=>groundInsideTown(f.pos,t))&&!groundBuildings.some(b=>groundInsideBuilding(f.pos,b)))return {pos:f.pos.clone(),path:null};
  const positions=[],gap=.05*GROUND_SCALE; // 仮: 建物の外壁から50m
  for(const b of groundBuildings){
    if(b.settlement==null)continue;
    for(const pos of [point(b.minX-gap,b.z),point(b.maxX+gap,b.z),point(b.x,b.minZ-gap),point(b.x,b.maxZ+gap)]){
      if(reaches(pos)&&towns.some(t=>t.settlement===b.settlement&&groundInsideTown(pos,t))&&
        !groundBuildings.some(box=>groundInsideBuilding(pos,box)))positions.push(pos);
    }
  }
  const town=nearest(positions);
  if(town)return town;

  const rear=from||f.pos,distance=groundDistanceTo({pos:rear},{pos:aim});
  const back=Math.min(groundSightRange(f)*.8,range-r.orbitKm*GROUND_SCALE);
  const p=distance?point(aim.x,aim.z).lerp(rear,Math.min(1,back/distance)):point(aim.x,aim.z);
  return route(npcGroundPassPoint(f,groundMapX(p.x),groundMapY(p.z),(x,y)=>reaches(groundPoint(x,y))));
}
function npcGroundDestination(c,sit,k,x,index,count,leader=null,asMain=false){
  const z=sit.zones.find(z=>z.id===k.zone),from=sit.zones.find(z=>z.id===k.from)||sit.zones.find(z=>z.base==='own')||z;
  const f=fleets.find(f=>f.id===x.id),u=sit.units.find(u=>u.id===x.id);if(!z||!f||!u)return null;
  if(asMain&&x.as==='escort'){
    x={...x,as:'main'};k={...k,units:k.units.map(a=>a.id===x.id?x:a)};
  }
  if(x.as==='escort')return npcGroundEscortPoint(f,sit,k,z,from);
  const formation=k.units.filter(a=>a.as!=='escort');
  if(formation.length!==k.units.length){index=formation.indexOf(x);count=formation.length;}
  const len=Math.hypot(z.x-from.x,z.z-from.z),dx=len?(z.x-from.x)/len:1,dy=len?(z.z-from.z)/len:0;
  if(leader){
    const leadX=groundMapX(leader.pos.x),leadY=groundMapY(leader.pos.z),trail=c.D.layers.trailKm;
    const point=npcGroundPassPoint(f,leadX-dx*trail,leadY-dy*trail,(a,b)=>(a-leadX)*dx+(b-leadY)*dy<0);
    if(point)return point;
  }
  // 直接射撃を主とする兵科（W.A.S.）は、助攻でも直接射撃の距離で構える（ユーザー決定 2026-11-19）
  const ranges=groundFireRanges(f),direct=!groundAutoIndirect(f)&&ranges.direct,range=(direct||ranges.indirect?.max||ranges.direct||ranges.ground||ranges.air||f.range||0)/GROUND_SCALE;
  // 後方距離の固定値は仮（docs/menu.md）。
  let region=null,px=z.x,py=z.z,back=0,offset=(index-(count-1)/2)*1.5;
  const site=groundSites.find(s=>s.id===z.id),capture=site.captureRadius/GROUND_SCALE;
  const canOccupy=(a,b)=>groundCaptureIncludes(site,a,b);
  if(k.type==='seize'&&k.stage==='assemble'){px=from.x;py=from.z;back=-Math.min(1,from.r*.25);}
  else if(k.type==='fix')back=Math.max(capture+1,range*.8);
  else if(k.type==='recon')back=groundSightRange(f)/GROUND_SCALE*.8;
  else if(k.type==='hold'){
    region=u.canHold||k.fixed?canOccupy:(a,b)=>Math.hypot(a-z.x,b-z.z)<=1;
    if(u.canHold){
      const holders=k.units.filter(x=>sit.units.find(u=>u.id===x.id)?.canHold),at=holders.findIndex(h=>h.id===x.id);
      offset=(at-(holders.length-1)/2)*Math.min(1.5,capture*1.6/Math.max(1,holders.length-1));
    }else {back=.6;offset=(index-(count-1)/2)*Math.min(1.5,1.6/Math.max(1,count-1));}
  }
  else if((k.type==='seize'||k.type==='cut')&&k.stage==='assault'&&x.as==='main'&&u.canPair&&!k.units.some(x=>x.as==='main'&&sit.units.find(u=>u.id===x.id)?.canHold)){
    region=canOccupy;
    offset=(index-(count-1)/2)*Math.min(1.5,capture*1.6/Math.max(1,count-1));
  }
  else if(k.type==='seize'&&(k.stage==='advance'&&x.as==='main'||k.stage==='assault'&&!npcGroundArmed(f))){back=z.r+1;region=(a,b)=>groundSiteRatio(site,a,b)>1;}
  else if(k.type==='seize'&&k.stage==='assault'&&!(x.as==='support'&&u.role==='fires')){
    region=(a,b)=>u.canHold?canOccupy(a,b):Math.hypot(a-z.x,b-z.z)<=1;
    const limit=u.canHold?capture*.8:.8;
    offset=(index-(count-1)/2)*Math.min(1.5,2*limit/Math.max(1,count-1));
  }
  else if(x.as==='support')back=u.role==='fires'?range*.7:u.role==='support'?4:u.role==='screen'?2:1;
  else if((k.type==='seize'||k.type==='cut')&&u.canHold){
    offset=(index-(count-1)/2)*Math.min(1.5,capture*1.6/Math.max(1,count-1));
  }
  // 占拠担当を除き横一列。占拠担当は必ず小さな占拠円内に置く。
  return npcGroundPassPoint(f,px-dx*back-dy*offset,py-dy*back+dx*offset,region||undefined);
}
// 開いている道路の最短木。辺の所有変更では作り直さず、閉鎖・開通と始点を鍵にする。
function npcGroundRoadTree(site){
  const state=npcGroundState,net=groundSupplyNet,start=net?.sites.get(site);if(start===undefined)return null;
  const key=net.edges.map(e=>e.open===false?'x':'o').join('');
  if(state.roadNet!==net||state.roadKey!==key){state.roadNet=net;state.roadKey=key;state.roadTrees=new Map();}
  if(state.roadTrees.has(start))return state.roadTrees.get(start);
  const dist=new Map([[start,0]]),prev=new Map(),queue=[[start,0]];
  while(queue.length){
    queue.sort((a,b)=>b[1]-a[1]);const [i,d]=queue.pop();if(d!==dist.get(i))continue;
    for(const ei of net.nodes[i].edges){const e=net.edges[ei];if(e.open===false)continue;
      const j=e.a===i?e.b:e.a,v=d+groundSupplyEdgeLength(e);
      if(v<(dist.get(j)??Infinity)){dist.set(j,v);prev.set(j,{i,ei});queue.push([j,v]);}
    }
  }
  const path=target=>{let j=net.sites.get(target);if(!dist.has(j))return [];const out=[];
    while(j!==start){const p=prev.get(j);out.unshift(net.edges[p.ei]);j=p.i;}return out;};
  const tree={dist,path};state.roadTrees.set(start,tree);return tree;
}
function npcGroundRoadUnit(f){return npcGroundFree(f)&&groundCanCaptureRoad(f)&&!['air','sea'].includes(groundMoveKind(f));}
function npcGroundRoadPoint(f,e){
  // 中点が通れない兵科には任せない。近傍補正で道路帯から外れるのを防ぐ。
  if(!groundPass(e.x,e.y,groundMoveKind(f)))return null;
  const p=groundPoint(e.x,e.y);p.y=f.pos.y;return p;
}
function npcGroundRoadOrders(c,sit,plan,blocking=new Set()){
  const state=npcGroundState,overrides=new Map(),net=groundSupplyNet;if(!net)return overrides;
  if(!state.roadWork)state.roadWork=new Map();
  let work=state.roadWork.get(c.key??c.team);
  const visible=sit.contacts.some(e=>e.age===0),byId=new Map(fleets.map(f=>[f.id,f]));
  const eligible=plan.tasks.filter(k=>k.type==='reserve'||k.type==='hold'&&k.stage==='wait');
  const candidates=eligible.flatMap(k=>k.units.filter(x=>x.as!=='escort'&&!blocking.has(x.id)).map(x=>({k,f:byId.get(x.id)}))).filter(({f})=>f&&npcGroundRoadUnit(f));
  if(work&&(visible||!candidates.some(({f})=>f.id===work.id))){state.last.delete(work.id);state.roadWork.delete(c.key??c.team);work=null;}
  if(!visible){
    const home=groundSites.find(s=>s.id===op.groundHQ?.[c.team]&&s.owner===c.team),tree=home&&npcGroundRoadTree(home),edges=new Set();
    if(tree)for(const s of groundSites.filter(s=>s.owner===c.team)){
      const path=tree.path(s);
      // 所有を知っている敵拠点を越して補給路を作らない。
      if(path.some(e=>e.circle&&e.circle.owner!==c.team))continue;
      for(const e of path)if(!e.circle&&e.open!==false&&e.owner!==c.team)edges.add(e);
    }
    const ordered=[...edges].sort((a,b)=>Math.min(tree.dist.get(a.a),tree.dist.get(a.b))-Math.min(tree.dist.get(b.a),tree.dist.get(b.b)));
    if(!work&&ordered.length){const candidate=candidates.find(({f})=>npcGroundRoadPoint(f,ordered[0]));
      if(candidate){work={id:candidate.f.id,origin:candidate.f.pos.clone()};state.roadWork.set(c.key??c.team,work);}}
    if(work){const f=byId.get(work.id),edge=ordered[0],dest=edge?npcGroundRoadPoint(f,edge):work.origin;
      if(dest){overrides.set(f.id,dest);work.edge=edge||null;
        if(!edge&&f.pos.distanceTo(dest)<.01*GROUND_SCALE){state.roadWork.delete(c.key??c.team);state.last.delete(f.id);}}
      else {state.roadWork.delete(c.key??c.team);state.last.delete(f.id);}
    }
  }
  // 前進する主攻の最後尾だけを道路で止める。先頭は通常の目的地を維持。
  if(!state.roadRear)state.roadRear=new Map();
  const active=new Set();
  for(const k of plan.tasks.filter(k=>k.type==='seize'&&k.stage==='advance'&&k.from)){
    const key=(c.key??c.team)+'|'+k.key;active.add(key);
    if(visible){const id=state.roadRear.get(key);state.last.delete(id);state.roadRear.delete(key);continue;}
    const from=groundSites.find(s=>s.id===k.from),to=groundSites.find(s=>s.id===k.zone),tree=from&&npcGroundRoadTree(from);
    const edge=tree&&tree.path(to).find(e=>!e.circle&&e.owner!==c.team&&e.open!==false);
    if(!edge){const id=state.roadRear.get(key);state.last.delete(id);state.roadRear.delete(key);continue;}
    const pool=k.units.filter(x=>x.as!=='escort'&&!blocking.has(x.id)).map(x=>byId.get(x.id)).filter(f=>f&&npcGroundRoadUnit(f)&&!overrides.has(f.id)&&npcGroundRoadPoint(f,edge));
    if(pool.length<2){state.roadRear.delete(key);continue;} // 地上の先頭が1隊だけなら止めない。
    let f=pool.find(f=>f.id===state.roadRear.get(key));
    if(!f)f=pool.sort((a,b)=>groundDistanceTo(b,to)-groundDistanceTo(a,to))[0];
    if(f){state.roadRear.set(key,f.id);overrides.set(f.id,npcGroundRoadPoint(f,edge));}
  }
  for(const [key,id] of state.roadRear)if(key.startsWith((c.key??c.team)+'|')&&!active.has(key)){state.roadRear.delete(key);state.last.delete(id);}
  if(!state.roadOverrides)state.roadOverrides=new Map();
  for(const id of state.roadOverrides.get(c.key??c.team)||[])if(!overrides.has(id))state.last.delete(id);
  state.roadOverrides.set(c.key??c.team,new Set(overrides.keys()));
  return overrides;
}
// 経路の各線分と補給円・道路帯の境界を交差させ、最初に補給率>0となる地点を取る。
function npcGroundRefitEntry(f,points){
  const net=groundSupplyNet,team=f.team,r=groundRuleSet().capture.roadWidthKm/2;
  const circles=groundSites.filter(s=>s.owner===team&&groundSupplyAt({team,pos:s.pos}).rate>0);
  const roads=(net?.edges||[]).filter(e=>e.owner===team&&e.open!==false&&e.rates[team]>0&&!e.circle);
  if(groundSupplyAt(f).rate>0)return f.pos.clone();
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],ax=groundMapX(a.x),ay=groundMapY(a.z),dx=groundMapX(b.x)-ax,dy=groundMapY(b.z)-ay,cuts=[0,1];
    const add=t=>{if(t>0&&t<1)cuts.push(t);};
    const circle=(x,y,radius)=>{const x0=ax-x,y0=ay-y,A=dx*dx+dy*dy,B=2*(x0*dx+y0*dy),C=x0*x0+y0*y0-radius*radius,D=B*B-4*A*C;
      if(A>0&&D>=0){add((-B-Math.sqrt(D))/(2*A));add((-B+Math.sqrt(D))/(2*A));}};
    for(const s of circles){
      if(s.area)groundSiteAreaCuts(s.area,[ax,ay],[ax+dx,ay+dy],add);
      else circle(s.x,s.y,s.radiusKm);
    }
    for(const e of roads)for(let j=1;j<e.path.length;j++){const p=e.path[j-1],q=e.path[j],ex=q[0]-p[0],ey=q[1]-p[1],len=Math.hypot(ex,ey);if(!len)continue;
      circle(...p,r);circle(...q,r);
      const cross=(ax-p[0])*ey-(ay-p[1])*ex,delta=dx*ey-dy*ex;
      if(Math.abs(delta)>1e-12)for(const sign of [-1,1]){const t=(sign*r*len-cross)/delta,u=((ax+t*dx-p[0])*ex+(ay+t*dy-p[1])*ey)/(len*len);if(u>=0&&u<=1)add(t);}
    }
    cuts.sort((a,b)=>a-b);
    for(let j=1;j<cuts.length;j++){
      const lo=cuts[j-1],hi=cuts[j];if(hi-lo<1e-12)continue;
      const middle=a.clone().lerp(b,(lo+hi)/2);if(groundSupplyAt({team,pos:middle}).rate<=0)continue;
      const p=a.clone().lerp(b,Math.min((lo+hi)/2,lo+1e-5/Math.max(1e-9,Math.hypot(dx,dy))));
      if(groundSupplyAt({team,pos:p}).rate>0)return p;
    }
  }
  return null;
}
function npcGroundRefitPoint(f,z){
  const state=npcGroundState;if(!state.refit)state.refit=new Map();
  if(groundSupplyAt(f).rate>0)return f.pos.clone();
  const key=z.id+':'+groundSupplyNet?.key+':'+groundBridgeRevision,old=state.refit.get(f.id);
  if(old?.key===key&&groundSupplyAt({team:f.team,pos:old.dest}).rate>0)return old.dest;
  const path=groundPath(f.pos,groundPoint(z.x,z.z),groundMoveKind(f));
  const dest=path&&npcGroundRefitEntry(f,path.points);if(dest)state.refit.set(f.id,{key,dest});return dest;
}

// 輸送・工作・補給は武装隊として突入させない。
function npcGroundArmed(f){return !['engineer','supply'].includes(f.groundKind)&&Object.values(groundFireRanges(f)).some(r=>typeof r==='number'?r>0:r?.max>0);}
function npcGroundFires(f){return npcGroundControlled(f)&&['artillery','guidedRocket'].includes(f.groundKind);}
function npcGroundVisibleEnemy(team,t){return t.team!==team&&t.alive&&t.hpPool>0&&!t.embarked&&!groundAbsent(t)&&!t.groundConvoy&&groundSeenBy(team,t);}
function npcGroundInZone(t,z,scale=1){return Math.hypot(groundMapX(t.pos.x)-z.x,groundMapY(t.pos.z)-z.z)<=z.r*scale;}
function npcGroundLayers(c,k){
  const layers=new Map(),tanks=[];
  for(const x of k.units){
    const f=fleets.find(f=>f.id===x.id);
    if(!f||!npcGroundControlled(f)||!npcGroundFree(f))continue;
    const layer=c.D.layers.kinds[f.groundKind];
    if(layer)layers.set(f.id,layer);
    if(f.groundKind==='vehicle'&&layer===2)tanks.push(f);
  }
  tanks.sort((a,b)=>a.id-b.id);
  for(const f of tanks.slice(0,Math.round(tanks.length*c.D.layers.tankFront)))layers.set(f.id,1);
  return layers;
}
function npcGroundLayerContact(f,enemies,since){
  if(f.fireTarget?.alive||f.groundHitLeft>0||f.groundSupplyCombatAt>=since)return true;
  const ranges=groundFireRanges(f);
  return enemies.some(t=>npcGroundFighting(f,t,ranges));
}
function npcGroundFighting(f,t,ranges){
  if(f.fireTarget===t)return true;
  const range=groundTargetRange(f,t,ranges);
  return range>0&&groundDistanceTo(f,t)<=range&&groundFireFactor(f,t)>0;
}
function npcGroundSupplyValue(f){
  const weight=window.WOS_GROUND_RULES.supplyWeight[f.groundKind]??0;
  if(!weight||!f.alive||f.hpPool<=0)return 0;
  const platoons=groundPlatoonCount(f);
  if(!f.bodies)return weight*platoons;
  if(f.bodies.length<platoons)return f.bodies.some(b=>b.alive)?weight*platoons:0;
  const size=groundBodiesPerPlatoon(f),alive=new Set();
  f.bodies.forEach((b,i)=>{if(b.alive)alive.add(Math.floor(i/size));});
  return weight*alive.size;
}
function npcGroundAttackGroup(c,z,layers,front,attack){
  if(!front.length)return attack.contacted?{enemies:[],nearSite:false}:null;
  const rules=c.D.layers.form,seen=fleets.filter(t=>npcGroundVisibleEnemy(c.team,t));
  attack.contactIds??=new Set();
  for(const f of front)if(!attack.contactIds.has(f.id)&&npcGroundLayerContact(f,seen,attack.started))attack.contactIds.add(f.id);
  if(!attack.contactIds.size)return null;
  const engaged=front.filter(f=>attack.contactIds.has(f.id));
  const ground=seen.filter(t=>t.band==='ground'&&!groundWasFlying(t));
  const enemies=ground.filter(t=>engaged.some(f=>groundDistanceTo(f,t)<=rules.groupKm*GROUND_SCALE));
  if(!attack.contacted){
    const allies=fleets.filter(f=>layers.get(f.id)<=2);
    const sum=group=>group.reduce((value,f)=>value+npcGroundSupplyValue(f),0);
    attack.form=sum(allies)>=sum(enemies)*rules.envelopRatio?'envelop':'breakthrough';
    attack.contacted=true;
    attack.breakthrough=new Map();
  }
  const nearSite=z&&ground.some(t=>npcGroundInZone(t,z,rules.nearSite)&&engaged.some(f=>npcGroundFighting(f,t)||t.fireTarget===f));
  return {enemies,nearSite};
}
function npcGroundClusters(enemies,km){
  const remaining=new Set(enemies),clusters=[];
  for(const first of remaining){
    remaining.delete(first);
    const units=[first];
    for(const f of units)for(const t of remaining){
      if(groundDistanceTo(f,t)>km*GROUND_SCALE)continue;
      remaining.delete(t);units.push(t);
    }
    clusters.push({units,supply:units.reduce((sum,f)=>sum+npcGroundSupplyValue(f),0)});
  }
  return clusters.sort((a,b)=>b.units.length-a.units.length||b.supply-a.supply).map(cluster=>cluster.units);
}
function npcGroundCenter(enemies){
  const x=enemies.reduce((sum,t)=>sum+groundMapX(t.pos.x),0)/enemies.length;
  const y=enemies.reduce((sum,t)=>sum+groundMapY(t.pos.z),0)/enemies.length;
  return {x,z:y};
}
function npcGroundClusterPoint(f,enemies){
  const p=npcGroundCenter(enemies);
  return npcGroundPassPoint(f,p.x,p.z);
}
function npcGroundAttackAxis(sit,k,z){
  if(!z)return null;
  const from=sit.zones.find(v=>v.id===k.from)||sit.zones.find(v=>v.base==='own')||z;
  const dx=z.x-from.x,dz=z.z-from.z,len=Math.hypot(dx,dz);
  return {dx:len?dx/len:1,dz:len?dz/len:0};
}
function npcGroundBlockSelect(c,k,layers,raids){
  const assigned=k.units.map(x=>fleets.find(f=>f.id===x.id)).filter(f=>f&&!raids?.has(f.id)&&npcGroundControlled(f)&&npcGroundFree(f));
  const count=Math.round(k.units.length*c.D.layers.block.share);
  const apcs=assigned.filter(f=>f.groundKind==='apc'&&!npcGroundState.lift?.trucks.has(f.id)).sort((a,b)=>a.id-b.id).slice(0,count);
  const front=assigned.filter(f=>layers.get(f.id)===1).sort((a,b)=>b.speed-a.speed||a.id-b.id);
  // 歩兵の代わりは第一層の半分（切り捨て）まで。第一層を空にすると接敵が起きず、攻め全体が止まる（2026-12-04）
  const feet=front.slice(0,Math.min(count-apcs.length,Math.floor(front.length/2)));
  return new Map([...apcs,...feet].map(f=>[f.id,{foot:f.groundKind!=='apc',phase:'ready',passenger:null}]));
}
function npcGroundBlockIds(block){
  const ids=new Set();
  for(const [id,m] of block?.teams||[]){ids.add(id);if(m.passenger!=null)ids.add(m.passenger);}
  return ids;
}
function npcGroundBlockBoard(block,layers,raids){
  const front=fleets.filter(f=>layers.get(f.id)===1&&!block.teams.has(f.id)&&!raids?.has(f.id));
  const riders=front.filter(groundBoardable);
  let seats=Math.max(0,front.length-1);
  for(const [id,m] of block.teams){
    if(m.foot||!seats)continue;
    const apc=fleets.find(f=>f.id===id);
    riders.sort((a,b)=>groundDistanceTo(a,apc)-groundDistanceTo(b,apc)||a.id-b.id);
    const i=riders.findIndex(f=>groundBoardTargets(f).includes(apc)&&groundBoardCommand([f],apc));
    if(i>=0){m.passenger=riders.splice(i,1)[0].id;seats--;}
  }
}
function npcGroundBlockMove(f,m,phase,point,via=[]){
  if(!point||!npcGroundFree(f))return;
  const near=p=>groundDistanceTo({pos:point},{pos:p});
  const precision=phase==='stage' ? .1 : NPC_GROUND_MOVE_PRECISION_KM;
  if(m.phase!==phase||!m.point||near(m.point)>=precision*GROUND_SCALE||
      f.order&&f.order.type!=='move'||!f.order&&near(f.pos)>.1*GROUND_SCALE){
    order(f,{type:'move',dest:point,via});
    m.point=point.clone();
  }
  m.phase=phase;
}
function npcGroundBlockStage(block,leader,axis,reach){
  if(!leader||!axis)return true;
  let ready=true;
  for(const [id,m] of block.teams){
    const f=fleets.find(f=>f.id===id);
    if(!m.foot||!['ready','stage'].includes(m.phase)||!f||!npcGroundControlled(f)||!npcGroundFree(f))continue;
    const p=npcGroundPassPoint(f,groundMapX(leader.pos.x)-axis.dx,groundMapY(leader.pos.z)-axis.dz);
    if(!p)continue;
    if(groundDistanceTo(f,{pos:p})>reach*GROUND_SCALE){npcGroundBlockMove(f,m,'stage',p);ready=false;}
    else if(m.phase==='ready'&&f.order)npcGroundBlockMove(f,m,'stage',p);
  }
  return ready;
}
function npcGroundBlockSide(c,z,axis,km=c.D.layers.block.flankKm){
  const enemies=fleets.filter(t=>npcGroundStrikeEnemy(c.team,t));
  const {dx,dz}=axis;
  const count=sign=>enemies.filter(t=>Math.hypot(groundMapX(t.pos.x)-z.x+dz*km*sign,groundMapY(t.pos.z)-z.z-dx*km*sign)<=km).length;
  return count(1)<=count(-1)?1:-1;
}
function npcGroundPrepareBlocks(c,plan,attacks,raids){
  const tasks=new Map(plan.tasks.filter(k=>k.type==='seize').map(k=>[k.key,k]));
  const reserved=new Set();
  for(const [key,attack] of attacks){
    if(tasks.has(key)&&!attack.ending)continue;
    attack.ending=true;
    let pending=false;
    for(const [id,m] of attack.block?.teams||[]){
      const f=fleets.find(a=>a.id===id),rider=fleets.find(a=>a.id===m.passenger);
      if(!f?.alive||!npcGroundControlled(f)||!rider||!npcGroundControlled(rider))continue;
      if(rider.order?.type==='board'&&rider.order.target===f){groundCancelWork(rider);groundClearOrders(rider);}
      if(rider.embarked===f&&!groundUnloadCommand([f])){pending=true;reserved.add(id);reserved.add(rider.id);}
    }
    if(!pending)attacks.delete(key);
  }
  for(const [key,k] of tasks){
    if(!npcGroundAttackStage(k))continue;
    if(!attacks.has(key))attacks.set(key,{contacted:false});
    const attack=attacks.get(key);
    if(!attack.block&&k.stage==='advance'){
      const layers=npcGroundLayers(c,k);
      attack.block={teams:npcGroundBlockSelect(c,k,layers,raids),side:null};
      npcGroundBlockBoard(attack.block,layers,raids);
    }
    for(const id of npcGroundBlockIds(attack.block))reserved.add(id);
  }
  return reserved;
}
function npcGroundBlockWatch(f,m,post,km){
  npcGroundBlockMove(f,m,'watch',post);
  npcGroundState.holds.set(f.id,{z:{x:groundMapX(post.x),z:groundMapY(post.z),r:km},dest:post,fixed:true,watch:true});
}
function npcGroundRaidSelect(c,sit,plan,excluded=new Set()){
  const home=sit.zones.find(z=>z.base==='own');
  const protectedIds=new Set(plan.tasks.filter(k=>k.type==='hold'&&k.zone===home?.id||k.type==='cut').flatMap(k=>k.units.map(x=>x.id)));
  return sit.units.filter(u=>u.role==='recon'&&u.free!==false&&!protectedIds.has(u.id)&&!excluded.has(u.id))
    .map(u=>fleets.find(f=>f.id===u.id)).filter(f=>f?.team===c.team&&npcGroundControlled(f)&&npcGroundFree(f))
    .sort((a,b)=>a.id-b.id).slice(0,c.D.layers.raid.count);
}
function npcGroundPrepareRaids(c,sit,plan,attacks,was=new Set()){
  const tasks=plan.tasks.filter(k=>k.type==='seize'),active=new Set(tasks.map(k=>k.key)),raids=new Set(),blocking=new Set();
  for(const [key,attack] of attacks){
    if(active.has(key)&&!attack.ending){
      for(const id of npcGroundBlockIds(attack.block))blocking.add(id);
      for(const id of attack.raid?.keys()||[]){
        const f=fleets.find(a=>a.id===id);
        if(f?.alive&&f.hpPool>0&&npcGroundControlled(f))raids.add(id);else attack.raid.delete(id);
      }
    }else if(attack.raid){
      for(const id of attack.raid.keys()){
        const f=fleets.find(a=>a.id===id);
        if(f&&npcGroundControlled(f)&&npcGroundFree(f)){
          order(f,{type:'move',dest:f.pos.clone()});npcGroundState.modes.delete(id);npcGroundState.last.delete(id);
        }
      }
      attack.raid=null;
    }
  }
  // 同じ前進で選ぶ先回りと、すでに別任務で動いている隊を先に除く。
  for(const k of tasks)if(k.stage==='advance'&&!attacks.get(k.key)?.block){
    const attack=attacks.get(k.key);
    if(attack?.ending)continue;
    const selected=npcGroundBlockSelect(c,k,npcGroundLayers(c,k),new Set([...was,...raids]));
    for(const id of selected.keys())blocking.add(id);
  }
  for(const k of tasks){
    if(k.stage!=='advance')continue;
    if(!attacks.has(k.key))attacks.set(k.key,{contacted:false});
    const attack=attacks.get(k.key);
    if(attack.ending||attack.raid)continue;
    const selected=npcGroundRaidSelect(c,sit,plan,new Set([...blocking,...raids,...was]));
    attack.raid=new Map(selected.map(f=>[f.id,{phase:'flank'}]));
    for(const f of selected)raids.add(f.id);
  }
  return raids;
}
function npcGroundRaidTarget(c,f,z,axis){
  const {dx,dz}=axis,km=c.D.layers.raid.deepKm;
  const x=z.x+dx*km,y=z.z+dz*km,past=(x,y)=>(x-z.x)*dx+(y-z.z)*dz>0;
  let edge=null,best=Infinity;
  for(const e of groundSupplyNet?.edges||[]){
    if(e.circle||e.owner!==1-c.team||!past(e.x,e.y)||!groundPass(e.x,e.y,f.groundKind==='was'?'was':groundMoveKind(f)))continue;
    const distance=groundDistance(x,y,e.path);
    if(distance>=best||!groundSupplyRoadOpen(e))continue;
    edge=e;best=distance;
  }
  return {edge,post:edge?groundPoint(edge.x,edge.y):npcGroundPassPoint(f,x,y,past)};
}
function npcGroundSeizeSupportPoint(c,sit,k,id){
  const x=k.units.find(u=>u.id===id)||{id,as:'main'};
  const units=k.units.includes(x)?k.units:[...k.units,x];
  return npcGroundDestination(c,sit,{...k,stage:k.stage==='assemble'?'advance':k.stage,units},x,units.indexOf(x),units.length);
}
function npcGroundRaidOnRoad(f,edge){
  return !edge||groundDistance(groundMapX(f.pos.x),groundMapY(f.pos.z),edge.path)<=groundRuleSet().capture.roadWidthKm/2;
}
function npcGroundRaidStep(c,sit,k,z,attack){
  const axis=npcGroundAttackAxis(sit,k,z);
  if(!attack.raid?.size||!axis)return;
  const {dx,dz}=axis,{flankKm,raidKm,maxSec}=c.D.layers.raid,reach=c.D.layers.form.reachKm*GROUND_SCALE;
  const side=attack.block?.side??(attack.raidSide??=npcGroundBlockSide(c,z,axis,flankKm));
  if(attack.block)attack.block.side??=side;
  const at=(f,p)=>p&&groundDistanceTo(f,{pos:p})<=reach;
  for(const [id,m] of attack.raid){
    const f=fleets.find(a=>a.id===id);
    if(!f||!npcGroundControlled(f)||!npcGroundFree(f))continue;
    const drones=(f.groundDroneSlots||[]).map(s=>s.drone).filter(d=>d?.groundDrone.npc);
    if(m.phase!=='support'&&drones.length){
      for(const drone of drones)if(drone.groundDrone.mission?.type!=='recall')groundDroneRecall(drone);
      if(f.order)npcGroundBlockMove(f,m,m.phase,f.pos.clone());
      continue;
    }
    m.target??=npcGroundRaidTarget(c,f,z,axis);
    const {edge,post}=m.target;
    if(m.phase!=='support'&&(!post||edge?.owner===c.team||m.arrived!=null&&gameSec-m.arrived>=maxSec)){
      m.phase='support';m.point=null;
    }
    if(m.phase==='flank'){
      m.flank??=npcGroundPassPoint(f,z.x-dz*flankKm*side,z.z+dx*flankKm*side,
        (x,y)=>((y-z.z)*dx-(x-z.x)*dz)*side>0);
      if(m.flank&&!at(f,m.flank)){
        npcGroundBlockMove(f,m,'flank',m.flank);
        if(f.order)continue;
      }
      m.phase=at(f,m.flank)?'road':'support';m.point=null;
    }
    if(m.phase==='road'){
      // 到着しても道路幅の外なら、実際に占領が進む中点まで寄せる。
      if(!at(f,post)||!npcGroundRaidOnRoad(f,edge)){
        npcGroundBlockMove(f,m,'road',post);
        if(f.order)continue;
        m.phase='support';
      }else{
        m.arrived=gameSec;
        m.phase='watch';
      }
    }
    if(m.phase==='watch'){
      npcGroundBlockWatch(f,m,post,raidKm);
      continue;
    }
    const dest=npcGroundSeizeSupportPoint(c,sit,k,id);
    if(!drones.length)npcGroundBlockMove(f,m,'support',dest);
    if(f.groundKind==='scout'&&at(f,dest)&&typeof groundDroneNpc==='function'){
      const contacts=groundDroneNpcContacts(f);
      groundDroneNpc(f,contacts,npcGroundScoutAim(f,k,z,contacts));
    }
  }
}
function npcGroundWasSelect(c,sit,plan,excluded=new Set()){
  const home=op.groundHQ?.[c.team]??sit.zones.find(z=>z.base==='own')?.id;
  const guards=new Set(plan.tasks.filter(k=>k.type==='hold'&&k.zone===home).flatMap(k=>k.units.map(u=>u.id)));
  return sit.units.filter(u=>u.free!==false&&!guards.has(u.id)&&!excluded.has(u.id))
    .map(u=>fleets.find(f=>f.id===u.id)).filter(f=>f?.team===c.team&&f.groundKind==='was'&&npcGroundControlled(f)&&npcGroundFree(f));
}
function npcGroundPrepareWas(c,sit,plan,attacks){
  const posture=plan.posture??c.posture,offensive=posture==='attack'||posture==='probe';
  const tasks=plan.tasks.filter(k=>k.type==='seize'),active=new Set(tasks.map(k=>k.key)),reserved=new Set(),was=new Set();
  for(const [key,attack] of attacks){
    if(!offensive||!active.has(key)||attack.ending){
      for(const id of attack.was?.keys()||[]){
        const f=fleets.find(u=>u.id===id);
        if(f&&npcGroundControlled(f)&&npcGroundFree(f)){
          order(f,{type:'move',dest:f.pos.clone()});npcGroundState.modes.delete(id);npcGroundState.last.delete(id);
        }
      }
      attack.was?.clear();
      continue;
    }
    for(const id of npcGroundBlockIds(attack.block))reserved.add(id);
    for(const id of attack.raid?.keys()||[])reserved.add(id);
    for(const id of attack.was?.keys()||[]){
      const f=fleets.find(u=>u.id===id);
      if(f?.alive&&f.hpPool>0&&npcGroundControlled(f))was.add(id);else attack.was.delete(id);
    }
  }
  if(!offensive)return was;
  for(const k of tasks){
    if(k.stage!=='advance')continue;
    if(!attacks.has(k.key))attacks.set(k.key,{contacted:false});
    const attack=attacks.get(k.key);
    if(attack.ending||attack.was)continue;
    const selected=npcGroundWasSelect(c,sit,plan,new Set([...reserved,...was]));
    attack.was=new Map(selected.map(f=>[f.id,{phase:'deep'}]));
    for(const f of selected)was.add(f.id);
  }
  return was;
}
function npcGroundWasMove(f,m,phase,dest){
  if(!dest)return false;
  const at=groundDistanceTo(f,{pos:dest})<=.01*GROUND_SCALE;
  if(m.moving!==phase||!m.point||groundDistanceTo({pos:m.point},{pos:dest})>.01*GROUND_SCALE||
      f.order?.type==='attack'||!f.order&&!at){
    if(phase==='return'&&m.grounded)order(f,{type:'move',dest});
    else npcGroundMove(f,dest);
    m.moving=phase;m.point=dest.clone();
  }
  return at||f.order?.type==='move';
}
function npcGroundWasStop(f,land){
  if(f.order?.type==='attack'||f.order?.dest&&groundDistanceTo(f,{pos:f.order.dest})>.01*GROUND_SCALE)
    order(f,{type:'move',dest:f.pos.clone()});
  if(land&&groundWasFlying(f)&&!f.groundWasLanding)groundWasToggle(f);
}
function npcGroundWasReinforcements(f,z,axis,enemies,rules){
  return enemies.filter(t=>(groundMapX(t.pos.x)-z.x)*axis.dx+(groundMapY(t.pos.z)-z.z)*axis.dz>=rules.reinforceKm&&
    groundDistanceTo(f,t)<=rules.searchKm*GROUND_SCALE);
}
function npcGroundWasRefillPoint(f,from,home){
  return npcGroundRefitPoint(f,from)||(home&&home!==from?npcGroundRefitPoint(f,home):null);
}
function npcGroundWasStep(c,sit,k,z,attack){
  const axis=npcGroundAttackAxis(sit,k,z);
  if(!attack.was?.size||!axis)return;
  const rules=c.D.layers.was,{dx,dz}=axis,reach=c.D.layers.form.reachKm*GROUND_SCALE;
  const home=sit.zones.find(u=>u.base==='own'),from=sit.zones.find(u=>u.id===k.from)||home||z;
  const enemies=fleets.filter(t=>npcGroundStrikeEnemy(c.team,t));
  const at=(f,p)=>p&&groundDistanceTo(f,{pos:p})<=reach;
  for(const [id,m] of attack.was){
    const f=fleets.find(u=>u.id===id);
    if(!f||!npcGroundControlled(f)||!npcGroundFree(f))continue;
    const supply=f.groundSupply??groundSupplyUnitMax(f);
    if(m.phase!=='return'&&(supply<=0||f.groundWasForcedLanding)){m.phase='return';m.grounded=true;m.returnReached=false;} // 支援中に尽きたらまた戻る（敵の近くで補給0のまま止まらない。2026-12-04）
    if(['deep','scan','hunt'].includes(m.phase)){
      const seen=npcGroundWasReinforcements(f,z,axis,enemies,rules);
      const target=npcGroundMobileTarget(f,seen);
      if(m.phase!=='hunt'&&target){
        m.phase='hunt';m.supplyStart=supply;m.seenAt=gameSec;
      }
      if(m.phase==='hunt'){
        if(supply<=m.supplyStart*rules.huntLeave)m.phase='return';
        else if(target){
          m.seenAt=gameSec;
          if(f.order?.type!=='attack'||f.order.target!==target)order(f,{type:'attack',target});
          continue;
        }else if(gameSec-m.seenAt<c.L.memory){npcGroundWasStop(f,false);continue;}
        else {m.phase='scan';m.scanAt=null;}
      }
    }
    if(m.phase==='deep'||m.phase==='scan'){
      m.deep??=npcGroundPassPoint(f,z.x+dx*rules.deepKm,z.z+dz*rules.deepKm,(x,y)=>(x-z.x)*dx+(y-z.z)*dz>0);
      if(!m.deep)m.phase='return';
      else if(!at(f,m.deep)){
        if(npcGroundWasMove(f,m,'deep',m.deep))continue;
        m.phase='return';
      }else{
        m.phase='scan';m.scanAt??=gameSec;
        if(gameSec-m.scanAt<rules.scanSec){npcGroundWasStop(f,true);continue;}
        m.road=npcGroundRaidTarget(c,f,z,axis);
        m.phase=m.road.edge?'road':'return';
      }
    }
    if(m.phase==='road'){
      const {edge,post}=m.road;
      if(edge.owner===c.team||m.roadAt!=null&&gameSec-m.roadAt>=c.D.layers.raid.maxSec)m.phase='return';
      else if(at(f,post)&&npcGroundRaidOnRoad(f,edge)&&groundLandable(f)){
        npcGroundWasStop(f,true);
        if(!groundWasFlying(f))m.roadAt??=gameSec;
        continue;
      }else if(npcGroundWasMove(f,m,'road',post))continue;
      else m.phase='return';
    }
    if(m.phase==='return'){
      m.back??=npcGroundPassPoint(f,from.x-dx*rules.returnKm,from.z-dz*rules.returnKm);
      if(!m.returnReached){
        if(at(f,m.back))m.returnReached=true;
        else if(m.back&&npcGroundWasMove(f,m,'return',m.back))continue;
        else{
          const rest=npcGroundWasRefillPoint(f,from,home);
          if(!at(f,rest)){if(rest)npcGroundWasMove(f,m,'return',rest);continue;}
          m.returnReached=true;
        }
      }
      if(supply<groundSupplyUnitMax(f)*rules.refill||groundWasFlying(f)){
        if(groundSupplyActive()&&!groundWasFlying(f)&&groundSupplyAt(f).rate<=0){
          const rest=npcGroundWasRefillPoint(f,from,home);
          if(rest&&npcGroundWasMove(f,m,'return',rest))continue;
        }
        npcGroundWasStop(f,true);continue;
      }
      m.phase='support';
    }
    const target=npcGroundMobileTarget(f,enemies.filter(t=>npcGroundInZone(t,z,c.D.layers.form.nearSite)));
    if(target){
      if(f.order?.type!=='attack'||f.order.target!==target)order(f,{type:'attack',target});
    }else npcGroundWasMove(f,m,'support',npcGroundSeizeSupportPoint(c,sit,k,id));
  }
}
function npcGroundBlockStep(c,sit,k,z,attack,group,lift){
  const block=attack.block,axis=npcGroundAttackAxis(sit,k,z);
  if(!block?.teams.size||!axis)return;
  const {dx,dz}=axis,{flankKm,rearKm,watchKm}=c.D.layers.block,reach=c.D.layers.form.reachKm*GROUND_SCALE;
  const past=(x,y)=>(x-z.x)*dx+(y-z.z)*dz>0;
  const at=(f,p)=>p&&groundDistanceTo(f,{pos:p})<=reach;
  for(const [id,m] of block.teams){
    const f=fleets.find(f=>f.id===id);
    if(!f||!npcGroundControlled(f)||!npcGroundFree(f)||lift.has(id))continue;
    const rider=fleets.find(t=>t.id===m.passenger);
    if(m.watch&&rider?.alive&&!rider.embarked&&npcGroundControlled(rider)&&npcGroundFree(rider))npcGroundBlockWatch(rider,m.watch,m.watch.post,watchKm);
    const starting=['ready','stage'].includes(m.phase);
    if(starting&&m.foot&&(!attack.released||!attack.contacted))continue;
    if(starting&&!m.foot){
      if(rider&&f.groundBoarder===rider&&gameSec-attack.since>=c.D.layers.goWait){groundCancelWork(rider);groundClearOrders(rider);m.passenger=null;}
      if(!attack.released||f.groundBoarder){
        if(f.order)npcGroundBlockMove(f,m,'ready',f.pos.clone());
        continue;
      }
    }
    block.side??=npcGroundBlockSide(c,z,axis);
    if(!m.post)m.post=npcGroundPassPoint(f,z.x+dx*rearKm,z.z+dz*rearKm,past);
    if(!m.post)continue;
    if(starting||m.phase==='rear'){
      if(!at(f,m.post)){
        if(starting)m.flank=npcGroundPassPoint(f,z.x-dz*flankKm*block.side,z.z+dx*flankKm*block.side,
          (x,y)=>((y-z.z)*dx-(x-z.x)*dz)*block.side>0);
        npcGroundBlockMove(f,m,'rear',m.post,m.flank&&!past(groundMapX(f.pos.x),groundMapY(f.pos.z))?[m.flank]:[]);
        continue;
      }
      if(!m.foot&&f.groundPassenger){
        const passenger=f.groundPassenger;
        if(!groundUnloadCommand([f]))continue;
        m.passenger=passenger.id;m.watch={post:passenger.pos.clone()};
        npcGroundBlockWatch(passenger,m.watch,m.watch.post,watchKm);
      }
      npcGroundBlockWatch(f,m,m.post,watchKm);
      continue;
    }
    if(m.foot){npcGroundBlockWatch(f,m,m.post,watchKm);continue;}
    if(attack.form==='breakthrough'&&[...attack.breakthrough.values()].some(v=>v.phase==='site')){
      const i=k.units.findIndex(x=>x.id===id);
      if(i>=0)npcGroundBlockMove(f,m,'site',npcGroundDestination(c,sit,{...k,stage:'assault'},k.units[i],i,k.units.length,null,true));
    }else if(attack.form==='envelop'&&group?.enemies.length){
      const center=npcGroundCenter(group.enemies);
      const behind=npcGroundPassPoint(f,center.x+dx,center.z+dz);
      if(m.phase!=='press'&&behind&&!at(f,behind))npcGroundBlockMove(f,m,'join',behind);
      else npcGroundBlockMove(f,m,'press',npcGroundPassPoint(f,center.x,center.z));
    }else npcGroundBlockWatch(f,m,m.post,watchKm);
  }
}
const NPC_GROUND_MOVE_PRECISION_KM=1;
function npcGroundBreakthrough(f,attack,rules,group){
  let move=attack.breakthrough.get(f.id);
  if(!move){move={phase:attack.form==='envelop'?'flank':'split',point:null,visited:new Set()};attack.breakthrough.set(f.id,move);}
  if(move.phase==='site')return move;
  const reached=point=>{
    const distance=p=>groundDistanceTo(f,{pos:p})/GROUND_SCALE;
    if(distance(point)<=rules.reachKm)return true;
    // 1 km 未満のずれで再発令しなかった場合は、発令済みの地点への到着を使う。
    const last=move.point&&npcGroundState.last.get(f.id);
    return last&&groundDistanceTo({pos:last},{pos:point})<NPC_GROUND_MOVE_PRECISION_KM*GROUND_SCALE&&distance(last)<=rules.reachKm;
  };
  const {enemies,nearSite}=group;
  if(move.phase==='flank'){
    if(enemies.length&&group.axis){
      const {dx,dz}=group.axis,center=npcGroundCenter(enemies),offset=group.side*group.flankKm;
      const point=npcGroundPassPoint(f,center.x-dz*offset,center.z+dx*offset,
        (x,y)=>((y-center.z)*dx-(x-center.x)*dz)*group.side>0);
      if(point&&!reached(point)){move.point=point;return move;}
    }
    move.phase='split';move.point=null;
  }
  if(move.phase==='split'&&enemies.length){
    const point=npcGroundClusterPoint(f,enemies);
    if(point&&!reached(point)){move.point=point;return move;}
    move.phase=nearSite?'clusters':'site';
    move.point=null;
  }
  if(move.phase==='clusters'&&enemies.length){
    const clusters=npcGroundClusters(enemies,rules.clusterKm);
    const unvisited=cluster=>cluster.some(t=>!move.visited.has(t.id));
    if(!clusters.some(unvisited))move.visited.clear();
    for(const cluster of clusters.filter(unvisited)){
      const point=npcGroundClusterPoint(f,cluster);
      if(!point)continue;
      if(!reached(point)){move.point=point;return move;}
      for(const t of cluster)move.visited.add(t.id);
      move.point=null;
    }
    // 生きている敵が残る間は、次の判断で残った塊を選び直す。
    move.point=f.pos.clone();
    return move;
  }
  move.phase='site';move.point=null;
  return move;
}
function npcGroundAttackStage(k){return k.type==='seize'&&['advance','assault'].includes(k.stage);}
function npcGroundStrikeEnemy(team,t){return npcGroundVisibleEnemy(team,t)&&t.band==='ground'&&!groundWasFlying(t);}
function npcGroundGunReady(f){
  return npcGroundFires(f)&&npcGroundFree(f)&&!groundStaticTarget(f)&&groundVolleyEligible(f)&&f.ships.length>0;
}
function npcGroundSafeStrike(f,p){
  const radius=groundStrikeWeapon(f).radius+groundScatterRadius(f,p);
  return !fleets.some(a=>a.team===f.team&&a.alive&&!a.embarked&&!groundAbsent(a)&&a.band==='ground'&&groundDistanceTo(a,{pos:p})<=radius);
}
function npcGroundSupportAims(c,k,z){
  const aims=new Map();
  if(!z)return aims;
  const mains=k.units.filter(x=>x.as==='main').map(x=>fleets.find(f=>f.id===x.id)).filter(f=>f?.alive&&!f.embarked);
  const seen=fleets.filter(t=>npcGroundStrikeEnemy(c.team,t));
  const enemies=seen.filter(t=>npcGroundInZone(t,z)||mains.some(m=>groundDistanceTo(m,t)<=3*GROUND_SCALE));
  const attack=npcGroundState?.attacks.get(c)?.get(k.key),blocking=[];
  for(const [id,m] of attack?.block?.teams||[]){
    for(const unit of m.watch?[id,m.passenger]:[id]){
      const f=fleets.find(a=>a.id===unit);
      if(f&&f.alive&&!f.embarked&&npcGroundControlled(f)&&npcGroundLayerContact(f,seen,attack.started))blocking.push(f);
    }
  }
  const priority=seen.filter(t=>blocking.some(f=>groundDistanceTo(f,t)<=3*GROUND_SCALE));
  const center=groundPoint(z.x,z.z);
  for(const x of k.units){
    if(x.as!=='support')continue;
    const f=fleets.find(f=>f.id===x.id);
    if(!f||f.team!==c.team||!npcGroundGunReady(f)||f.groundAreaSalvo)continue;
    const valid=(p,unit=null)=>npcGroundSafeStrike(f,p)&&groundStrikeInRange(f,p,unit);
    const nearest=group=>group.filter(t=>valid(t.pos,t)).sort((a,b)=>groundDistanceTo(f,a)-groundDistanceTo(f,b))[0];
    const target=nearest(priority)||nearest(attack?.pinned||[])||nearest(enemies); // 先回り、膠着の相手、その他の順
    if(target)aims.set(f,{point:target.pos,target});
    else if(!enemies.length&&valid(center))aims.set(f,{point:center});
  }
  return aims;
}
function npcGroundSupportFire(c,k,z,aims=npcGroundSupportAims(c,k,z)){
  let shots=0;
  for(const [f,aim] of aims)if(!f.groundVolley&&groundStrikeCanLaunch(f,aim.point)&&groundVolleyStart(f,aim))shots++;
  return shots;
}
function npcGroundCanAssault(c,sit,k,since){
  if(gameSec-since>=c.D.layers.goWait)return true;
  const attack=npcGroundState.attacks.get(c)?.get(k.key);
  if(attack?.since===since&&attack.stage==='advance')return attack.released;
  const layers=npcGroundLayers(c,k);
  if(!attack?.block&&npcGroundBlockSelect(c,k,layers).size)return false;
  if(!attack?.raid&&npcGroundRaidSelect(c,sit,c.plan??{tasks:[]}).length)return false;
  if(!attack?.was&&(c.posture==='attack'||c.posture==='probe')&&npcGroundWasSelect(c,sit,c.plan??{tasks:[]}).length)return false;
  if(![...layers.values()].some(layer=>layer<=2))return true;
  return !npcGroundSupportAims(c,k,sit.zones.find(z=>z.id===k.zone)).size;
}
// 膠着の判定: 第一層を撃って押し下げている敵（見えている隊）。撃つ相手が第一層の隊か、押し下げられた隊を射程に収めている隊（2026-12-05）
function npcGroundPinShooters(c,front){
  const yielding=front.filter(f=>f.groundYielding),ids=new Set(front.map(f=>f.id));
  return fleets.filter(t=>npcGroundStrikeEnemy(c.team,t)&&t.band==='ground'&&!groundWasFlying(t)&&
    (ids.has(t.fireTarget?.id)||yielding.some(f=>groundDistanceTo(f,t)<=groundTargetRange(t,f)*1.2)));
}
function npcGroundPinStep(c,attack,front){
  const rules=c.D.layers.pin;
  if(!rules||!attack.contacted||!front.length){attack.pinFrom=null;attack.pinned=null;return;}
  const yielding=front.filter(f=>f.groundYielding).length;
  if(yielding>=Math.max(1,Math.ceil(front.length*rules.share))){attack.pinFrom??=gameSec;attack.pinLast=gameSec;}
  else if(attack.pinLast==null||gameSec-attack.pinLast>rules.sec/2)attack.pinFrom=null;
  const shooters=attack.pinFrom!=null&&gameSec-attack.pinFrom>=rules.sec?npcGroundPinShooters(c,front):[];
  attack.pinned=shooters.length?shooters:null;
}
function npcGroundAttack(c,sit,k,z,attack){
  const layers=npcGroundLayers(c,k);
  for(const id of attack.raid?.keys()||[])layers.delete(id);
  for(const id of attack.was?.keys()||[])layers.delete(id);
  const blocking=npcGroundBlockIds(attack.block),axis=npcGroundAttackAxis(sit,k,z);
  for(const m of attack.block?.teams.values()||[]){
    const rider=fleets.find(f=>f.id===m.passenger);
    if(rider?.alive&&npcGroundControlled(rider))layers.set(rider.id,1);
  }
  const front=fleets.filter(f=>layers.get(f.id)===1&&!blocking.has(f.id));
  attack.started??=k.since??gameSec;
  const group=npcGroundAttackGroup(c,z,layers,front,attack);
  npcGroundPinStep(c,attack,front);
  if(group&&axis&&attack.form==='envelop'){
    const side=attack.block?(attack.block.side??=npcGroundBlockSide(c,z,axis)):(attack.side??=npcGroundBlockSide(c,z,axis));
    Object.assign(group,{axis,side,flankKm:c.D.layers.block.flankKm});
  }
  const aims=npcGroundSupportAims(c,k,z),shots=npcGroundSupportFire(c,k,z,aims);
  if(k.stage!=='advance'){attack.stage=k.stage;attack.released=true;return {layers,group};}
  if(attack.stage!=='advance'||(k.since!=null&&k.since!==attack.since)){
    // 同じ攻撃の主力が替わっても、済んだ砲撃・先回り待ちをやり直さない。
    const released=!!sit.goal?.ordered&&!!attack.released;
    Object.assign(attack,{stage:'advance',since:k.since??gameSec,shots:released?attack.shots??0:0,released});
  }
  attack.shots+=shots;
  const goal=z&&{pos:groundPoint(z.x,z.z)};
  const leader=goal&&front.sort((a,b)=>groundDistanceTo(a,goal)-groundDistanceTo(b,goal)||a.id-b.id)[0];
  // 先回りでない第一層がいなくなったら（やられた・ほかへ移った）、接敵を待たずに先回りを出し、第二層はついて行くのをやめる（2026-12-04）
  if(!front.length&&attack.block?.teams.size&&!attack.contacted&&(attack.released||gameSec-attack.since>=c.D.layers.goWait)){
    attack.contacted=true;attack.form??='breakthrough';attack.breakthrough??=new Map();
  }
  const ready=!attack.block||attack.released&&attack.contacted||npcGroundBlockStage(attack.block,leader,axis,c.D.layers.form.reachKm);
  attack.released ||= ready&&(attack.shots>=c.D.layers.shotsToGo||!aims.size)||gameSec-attack.since>=c.D.layers.goWait;
  return {layers,waiting:!attack.released,leader:!attack.contacted&&leader,group};
}
function npcGroundBurst(f,burst,enemies){
  if(!npcGroundGunReady(f)||f.groundVolley||f.groundAreaSalvo||(f.groundStrikeCooldown||0)>0)return;
  const valid=p=>npcGroundSafeStrike(f,p)&&groundStrikeCanLaunch(f,p);
  const current=f.npcGroundBurst;
  const point=current?.point??groundStrikeClusterPoint(f,enemies,1,valid);
  if(!point||(current&&!valid(point))||!groundVolleyStart(f,{point}))return;
  const left=(current?.left??burst)-1;
  f.npcGroundBurst=left>0?{point:point.clone(),left}:null;
}
// 通常の追撃経路が守備円の外へ出るなら進まない。見失い・交戦範囲からの離脱は思考間隔を待たず帰す。
function npcGroundHoldChase(f,t){
  const h=npcGroundState?.holds.get(f.id);if(!h)return true;
  if(h.fixed)return false; // 持ち場指定の守備隊は陣地から応射する。
  return npcGroundInZone(t,h.z)&&npcGroundInZone(f,h.z)&&
    (!f.order?.path||f.order.path.points.every(pos=>npcGroundInZone({pos},h.z)));
}
function npcGroundHoldStep(){
  for(const [id,h] of npcGroundState.holds){
    const f=fleets.find(f=>f.id===id);if(!f||!npcGroundFree(f)||f.order?.type!=='attack')continue;
    const t=f.order.target;
    if(h.fixed?(!groundFireSolution(f,t)||h.watch&&!npcGroundInZone(t,h.z)):!npcGroundVisibleEnemy(f.team,t)||groundDistanceTo(f,t)>groundTargetRange(f,t)*1.5){
      npcGroundMove(f,h.dest.clone());npcGroundState.last.set(f.id,h.dest.clone());
    }
  }
}
function npcGroundMove(f,dest,groundPreparedPath,via){
  if(f.groundKind==='was'&&f.band==='ground'&&!f.bandTo&&groundDistanceTo(f,{pos:dest})>=groundRuleSet().wasFlight.npcMinKm*GROUND_SCALE&&groundLandable(f,dest)){
    f.groundWasNpcCruise=groundWasToggle(f);
  }
  order(f,{type:'move',dest,groundPreparedPath,...(via?.length?{via}:{})});
}
function npcGroundAxes(c,sit){
  const G=sit?.goal||groundScriptIntent(c.team)||c.cfg?.intent;
  const list=G?.axes||c.cfg?.axes;
  return Array.isArray(list)&&list.length?list:null;
}
function npcGroundAxisVia(f,dest,axisVia){
  if(!axisVia?.length)return null;
  const fx=groundMapX(f.pos.x),fy=groundMapY(f.pos.z),dx=groundMapX(dest.x),dy=groundMapY(dest.z);
  let nearIdx=0,nearDist=Infinity;
  for(let i=0;i<axisVia.length;i++){
    const d=Math.hypot(fx-axisVia[i][0],fy-axisVia[i][1]);
    if(d<nearDist){nearDist=d;nearIdx=i;}
  }
  const [vx,vy]=axisVia[nearIdx];
  const [nx,ny]=nearIdx+1<axisVia.length?axisVia[nearIdx+1]:[dx,dy];
  const passed=nearDist<2.5||((fx-vx)*(nx-vx)+(fy-vy)*(ny-vy)>0&&Math.hypot(fx-nx,fy-ny)<Math.hypot(vx-nx,vy-ny));
  const startIdx=passed?nearIdx+1:nearIdx;
  if(startIdx>=axisVia.length)return null;
  const out=[];
  for(let i=startIdx;i<axisVia.length;i++){
    const p=groundPoint(axisVia[i][0],axisVia[i][1]);p.y=f.pos.y;out.push(p);
  }
  return out.length?out:null;
}
function npcGroundSync(c,plan,blocking=new Set()){
  for(const f of npcGroundState.synced)if(f.team===c.team&&npcGroundInCommand(c,f)){f.syncSpeed=null;npcGroundState.synced.delete(f);}
  for(const k of plan.tasks.filter(k=>k.type==='seize'&&k.stage==='advance')){
    // 随伴は後ろから追いつけるよう、主力の足並み同期から外す。
    const group=k.units.filter(x=>x.as!=='escort'&&!blocking.has(x.id)).map(x=>fleets.find(f=>f.id===x.id)).filter(f=>f&&!npcAutoPlayerUnit(f)&&npcGroundFree(f)&&!['air','sea'].includes(groundMoveKind(f))&&!(npcGroundLiftActive()&&['apc','supply','engineer'].includes(f.groundKind)));
    if(!group.length)continue;
    // syncSpeed は補給による速度倍率の前の値。前回の同期値を使って減速を累積させない。
    const slow=Math.min(...group.map(f=>f.speed*groundSupplySpeedFactor(f)));
    for(const f of group){f.syncSpeed=slow/groundSupplySpeedFactor(f);npcGroundState.synced.add(f);}
  }
}
// 固定守備は持ち場、小規模軍は親指揮官、それ以外は作戦の脳の戦術組に航空隊を付ける。
function npcGroundPatrolGroups(c,sit,plans){
  if(typeof groundAirPatrolAvailable!=='function')return;
  const pool=npcGroundGroupPool(c),byId=new Map(pool.map(f=>[f.id,f]));
  const home=sit.zones.find(z=>z.base==='own')||sit.zones.find(z=>z.owner==='own');
  const land=f=>f&&groundSupplyLand(f)&&!f.embarked;
  const groups=plans.map(({id,unitIds,target,plan})=>{
    const units=[...unitIds].map(id=>byId.get(id)).filter(land);
    const onGround=units.filter(f=>!groundWasFlying(f));
    const groundUnits=onGround.length?onGround:units;
    const center=npcGroundGroupCenter(groundUnits);
    const front=plan.tasks.find(k=>['seize','fix','cut','hold'].includes(k.type)&&k.units.some(u=>land(byId.get(u.id))));
    const zone=sit.zones.find(z=>z.id===(target??front?.zone));
    const objective=zone?groundPoint(zone.x,zone.z):null;
    const frontUnit=objective&&groundUnits.length
      ?groundUnits.reduce((best,u)=>!best||groundDistanceTo(u,{pos:objective})<groundDistanceTo(best,{pos:objective})?u:best,null)
      :null;
    return {id,unitIds,land:units.length>0,center:units.length?groundPoint(center.x,center.z):null,
      front:frontUnit?frontUnit.pos.clone():(units.length?groundPoint(center.x,center.z):null),objective};
  });
  const groundGroups=groups.filter(g=>g.land);
  const previous=c.airGroups;
  c.airGroups=new Map();
  const coverage=new Map(),usedFighterSectors=new Set();
  for(const f of pool){
    const aircraft=groundAirPatrolAvailable(f);
    if(!aircraft&&f.groundKind!=='scout')continue; // ドローンは母隊と同じ組に付く。
    const member=groundGroups.find(g=>g.unitIds.has(f.id));
    const prior=groundGroups.find(g=>g.id===previous?.get(f.id)?.id);
    const origin=f.home||f.pos;
    let group=member||prior;
    if(!group){
      const sameKind=coverage.get(f.groundKind);
      const uncovered=groundGroups.filter(g=>!sameKind?.has(g.id));
      const candidates=uncovered.length?uncovered:groundGroups;
      group=candidates.reduce((best,g)=>!best||groundDistanceTo({pos:origin},{pos:g.center})<
        groundDistanceTo({pos:origin},{pos:best.center})?g:best,null)||groups[0];
    }
    if(group){
      c.airGroups.set(f.id,group);
      if(!coverage.has(f.groundKind))coverage.set(f.groundKind,new Set());
      coverage.get(f.groundKind).add(group.id);
    }
    if(!aircraft||!npcGroundFree(f)||f.groundAirPatrol&&!f.groundAirPatrol.npc)continue;
    const center=group?.center||(home?groundPoint(home.x,home.z):origin);
    const defend=c.allyOnly&&c.cfg?.fixedHold&&f.groundKind==='fighter';
    if(f.groundKind==='fighter')npcGroundFighterPatrol(c,f,group,center,group?.objective,!!defend,usedFighterSectors);
    else npcGroundPatrol(f,center,group?.objective,false);
  }
  npcGroundAttackerStep(c,pool,byId);
}
// NPC 戦闘機は航空機以外の味方視界の縁を含む2〜4区画を、担当組の前線近くで巡回する（ユーザー決定 2026-12-08）。
function npcGroundFighterPatrol(c,f,group,center,objective,defend=false,usedSectors=null){
  const patrolRules=groundRuleSet().airCombat.patrol,reselectSec=patrolRules.npcReselectSec??30;
  const previous=f.groundAirPatrol,grid=groundAirSectorGrid();
  const anchor=group?.front||center,anchorCell=groundAirSectorAt(anchor),centerCell=groundAirSectorAt(center);
  if(previous?.npc&&previous.defend===defend&&previous.npcSightPatrol){
    const elapsed=gameSec-(previous.npcUpdatedAt??-Infinity);
    const centerMovedOut=centerCell&&previous.npcCenterKey&&previous.npcCenterKey!==centerCell.key&&!previous.keys.has(centerCell.key);
    if(elapsed>=0&&elapsed<reselectSec&&!centerMovedOut){
      if(usedSectors)for(const k of previous.keys)usedSectors.add(k);
      return;
    }
  }
  const edgeInfo=typeof groundNonAirSightEdges==='function'?groundNonAirSightEdges(f.team):{sectors:new Map()};
  const edgeMap=edgeInfo.sectors;
  const [minCfg,maxCfg]=patrolRules.npcFighterSectors||[2,4];
  const maxSectors=Math.min(maxCfg,groundAirPatrolLimit([f])),minSectors=Math.min(minCfg,maxSectors);
  const edgePoint=cell=>{
    const e=edgeMap.get(cell.key);
    return e?{x:e.sumX/e.count,z:e.sumZ/e.count}:cell.center;
  };
  const distFront=cell=>{const p=edgePoint(cell);return Math.hypot(p.x-anchor.x,p.z-anchor.z);};
  const distObj=cell=>objective?Math.hypot(cell.center.x-objective.x,cell.center.z-objective.z):distFront(cell);
  const sectorSpan=grid.km*GROUND_SCALE;
  let seed=null;
  if(edgeMap.size>0){
    const edgeCells=[...edgeMap.keys()].map(k=>grid.cells.get(k)).filter(Boolean);
    edgeCells.sort((a,b)=>{
      const sa=distFront(a)+(usedSectors?.has(a.key)?sectorSpan*.5:0);
      const sb=distFront(b)+(usedSectors?.has(b.key)?sectorSpan*.5:0);
      return sa-sb||distObj(a)-distObj(b)||(a.key<b.key?-1:1);
    });
    seed=edgeCells[0]||null;
  }
  if(!seed){
    seed=anchorCell||centerCell||[...grid.cells.values()].sort((a,b)=>distFront(a)-distFront(b))[0];
  }
  if(!seed)return;
  const picked=[seed],pickedSet=new Set([seed.key]),maxSpan=sectorSpan*2.1;
  const adjacentCandidates=(onlyEdge)=>{
    const found=new Map();
    for(const cell of picked)for(const nk of cell.neighbors){
      if(pickedSet.has(nk)||found.has(nk))continue;
      const n=grid.cells.get(nk);
      if(!n)continue;
      if(onlyEdge&&(!edgeMap.has(nk)||distFront(n)>maxSpan))continue;
      found.set(nk,n);
    }
    return [...found.values()].sort((a,b)=>{
      const ea=edgeMap.has(a.key)?0:1,eb=edgeMap.has(b.key)?0:1;
      if(ea!==eb)return ea-eb;
      const ua=usedSectors?.has(a.key)?1:0,ub=usedSectors?.has(b.key)?1:0;
      if(ua!==ub)return ua-ub;
      return (distFront(a)+distObj(a)*.25)-(distFront(b)+distObj(b)*.25)||(a.key<b.key?-1:1);
    });
  };
  while(picked.length<maxSectors){
    const cand=adjacentCandidates(true);
    if(!cand.length)break;
    picked.push(cand[0]);pickedSet.add(cand[0].key);
  }
  while(picked.length<minSectors){
    const cand=adjacentCandidates(false);
    if(!cand.length)break;
    picked.push(cand[0]);pickedSet.add(cand[0].key);
  }
  const choices=[];
  for(let n=picked.length;n>=minSectors;n--)choices.push(picked.slice(0,n));
  const seedNeighbors=seed.neighbors.map(k=>grid.cells.get(k)).filter(Boolean)
    .sort((a,b)=>(edgeMap.has(a.key)?0:1)-(edgeMap.has(b.key)?0:1)||distFront(a)-distFront(b));
  for(const n of seedNeighbors)choices.push([seed,n]);
  choices.push([seed]);
  for(const choice of choices){
    const keys=new Set(choice.map(s=>s.key));
    if(previous?.npc&&previous.defend===defend&&previous.keys.size===keys.size&&[...keys].every(k=>previous.keys.has(k))){
      previous.npcSightPatrol=true;
      previous.npcUpdatedAt=gameSec;
      previous.npcCenterKey=centerCell?.key||null;
      previous.npcHasSightEdge=[...keys].some(k=>edgeMap.has(k));
      if(usedSectors)for(const k of keys)usedSectors.add(k);
      return;
    }
    const mission=groundAirPatrolCreate(keys,[f],previous);
    if(!mission)continue;
    if(!previous)groundClearOrders(f);
    mission.npc=true;
    mission.defend=defend;
    mission.npcSightPatrol=true;
    mission.npcUpdatedAt=gameSec;
    mission.npcCenterKey=centerCell?.key||null;
    mission.npcHasSightEdge=[...keys].some(k=>edgeMap.has(k));
    groundAirPatrolAttach(mission);
    if(usedSectors)for(const k of keys)usedSectors.add(k);
    return;
  }
}
// NPC 攻撃機は待機位置で待ち、担当組の味方が撃った・撃たれた敵（見えている地上の敵）を攻撃して戻る（ユーザー決定 2026-12-08）。
function npcGroundAttackerStep(c,pool,byId){
  const triggerSec=groundRuleSet().airCombat.patrol.npcAttackTriggerSec??10;
  const attackers=pool.filter(f=>f.groundKind==='attack'&&groundAirPatrolAvailable(f)&&npcGroundFree(f)&&
    !(f.groundAirPatrol&&!f.groundAirPatrol.npc)&&!npcAutoPlayerUnit(f));
  if(!attackers.length)return;
  const validTarget=(f,t)=>!!(t&&npcGroundStrikeEnemy(f.team,t)&&groundManualTargetAllowed(f.band!=='low'?{...f,band:'low'}:f,t));
  const claimed=new Set();
  for(const f of attackers){
    if(f.order?.type==='attack'){
      if(validTarget(f,f.order.target)){claimed.add(f.order.target.id);continue;}
      groundClearOrders(f);
      f.npcAirAttack=null;
    }else if(f.npcAirAttack){
      f.npcAirAttack=null;
    }
  }
  let visibleEnemies=null;
  for(const f of attackers){
    if(f.order?.type==='attack')continue;
    const group=c.airGroups?.get(f.id);
    if(!group)continue;
    const allies=[...group.unitIds].map(id=>byId.get(id))
      .filter(u=>u&&u.alive&&u.hpPool>0&&!u.embarked&&!groundAbsent(u)&&!groundFlyingAircraft(u));
    if(!allies.length)continue;
    const allySet=new Set(allies),candidates=[];
    const push=(target,reason,at,ally)=>{
      if(!validTarget(f,target)||claimed.has(target.id))return;
      candidates.push({target,reason,at,ally,dist:groundDistanceTo(f,target)});
    };
    for(const ally of allies){
      if(ally.fireTarget)push(ally.fireTarget,'fired',gameSec,ally);
      if(ally.groundLastAttacked&&gameSec-ally.groundLastAttacked.at<=triggerSec)
        push(ally.groundLastAttacked.target,'fired',ally.groundLastAttacked.at,ally);
      if(ally.groundLastAttackedBy&&gameSec-ally.groundLastAttackedBy.at<=triggerSec)
        push(ally.groundLastAttackedBy.source,'hit',ally.groundLastAttackedBy.at,ally);
    }
    visibleEnemies??=fleets.filter(t=>npcGroundStrikeEnemy(c.team,t));
    for(const e of visibleEnemies){
      if(e.fireTarget&&allySet.has(e.fireTarget))push(e,'hit',gameSec,e.fireTarget);
    }
    if(!candidates.length)continue;
    candidates.sort((a,b)=>b.at-a.at||a.dist-b.dist||a.target.id-b.target.id);
    const best=candidates[0];
    if(f.band!=='low'){f.band='low';f.bandTo=null;}
    order(f,{type:'attack',target:best.target});
    f.npcAirAttack={targetId:best.target.id,targetName:best.target.name,reason:best.reason,allyId:best.ally.id,allyName:best.ally.name,at:gameSec};
    claimed.add(best.target.id);
  }
}
function npcGroundPatrol(f,center,objective,defend=false){
  const previous=f.groundAirPatrol,grid=groundAirSectorGrid();
  const point=f.groundKind==='attack'&&objective?objective:center;
  const primary=groundAirSectorAt(point),target=objective&&groundAirSectorAt(objective);
  // 固定守備の戦闘機は、担当する地上部隊の上空1区画で迎撃する。
  const limit=defend?1:Math.min(groundRuleSet().airCombat.patrol.npcSectors,groundAirPatrolLimit([f]));
  const distance=cell=>(cell.center.x-point.x)**2+(cell.center.z-point.z)**2;
  const cells=[...grid.cells.values()].sort((a,b)=>distance(a)-distance(b));
  if(primary)cells.unshift(...cells.splice(cells.indexOf(primary),1));
  for(const cell of cells){
    const neighbors=cell.neighbors.map(k=>grid.cells.get(k)).filter(Boolean).sort((a,b)=>distance(a)-distance(b));
    const adjacent=limit>1&&target&&cell.neighbors.includes(target.key)?target:null;
    // 目標が隣の区画なら同じ周回に含める。盤端で周回が入らない場合も隣の区画を試す。
    const choices=adjacent?[[cell,adjacent],[cell]]:[[cell]];
    if(limit>1)for(const neighbor of neighbors)if(neighbor!==adjacent)choices.push([cell,neighbor]);
    for(const choice of choices){
      const keys=new Set(choice.map(s=>s.key));
      if(previous?.defend===defend&&previous.keys.size===keys.size&&[...keys].every(k=>previous.keys.has(k)))return;
      const mission=groundAirPatrolCreate(keys,[f],previous);
      if(!mission)continue;
      if(!previous)groundClearOrders(f);
      mission.npc=true;
      mission.defend=defend;
      groundAirPatrolAttach(mission);
      return;
    }
  }
}
function npcGroundMobileFront(sit){
  const home=sit.zones.find(z=>z.base==='own');
  if(!home)return null;
  const zones=new Map(sit.zones.map(z=>[z.id,z])),front=new Map(),neighbors=new Set();
  const own=z=>z.owner==='own';
  for(const link of sit.links){
    const a=zones.get(link.a),b=zones.get(link.b);
    if(!a||!b||own(a)===own(b))continue;
    const [friendly,enemy]=own(a)?[a,b]:[b,a];
    front.set(friendly.id,friendly);neighbors.add(enemy);
  }
  if(!front.size)return null;
  const x=[...front.values()].reduce((n,z)=>n+z.x,0)/front.size;
  const z=[...front.values()].reduce((n,z)=>n+z.z,0)/front.size;
  let dx=x-home.x,dz=z-home.z,len=Math.hypot(dx,dz);
  // 本営だけが前線になった場合は、隣の敵側の拠点から軸を取る。
  if(!len){
    const next=[...neighbors].find(a=>a.x!==x||a.z!==z);
    if(!next)return null;
    dx=next.x-x;dz=next.z-z;len=Math.hypot(dx,dz);
  }
  dx/=len;dz/=len;
  return {home,front,x,z,dx,dz,depth:p=>(groundMapX(p.x)-x)*dx+(groundMapY(p.z)-z)*dz};
}
function npcGroundMobileChasers(front,foes,max){
  if(!foes.length)return [];
  const limit=Math.max(1,Math.floor(front.length*max)),selected=[];
  let needed=foes.reduce((v,f)=>v+npcGroundSupplyValue(f),0);
  for(const f of front.slice().sort((a,b)=>b.speed-a.speed||a.id-b.id).slice(0,limit)){
    selected.push(f);
    needed-=npcGroundSupplyValue(f);
    if(needed<=0)break;
  }
  return selected;
}
function npcGroundMobileLure(c,sit,front,vanguard,armor,rules,state,orders){
  const {dx,dz}=front;
  const bait=new Set(),present=new Set();
  for(const {f,k,x,i} of vanguard){
    present.add(f.id);
    if(f.groundDirectDose>0){
      for(const t of armor){
        const range=groundTargetRange(t,f);
        if(range>0&&groundDistanceTo(t,f)<=range&&groundFireFactor(t,f)>0){
          bait.add(t);state.lure.set(f.id,gameSec);
        }
      }
    }
    if(gameSec-(state.lure.get(f.id)??-Infinity)>=rules.lureSec){state.lure.delete(f.id);continue;}
    const baseline=npcGroundDestination(c,sit,k,x,i,k.units.length);
    if(!baseline)continue;
    const dest=npcGroundPassPoint(f,groundMapX(baseline.x)-dx*rules.lureKm,groundMapY(baseline.z)-dz*rules.lureKm);
    if(dest)orders.set(f.id,{mode:'lure',dest});
  }
  for(const id of state.lure.keys())if(!present.has(id))state.lure.delete(id);
  return bait;
}
function npcGroundMobileSortie(c,front,enemies,bait,rules,state){
  const {home,depth}=front;
  const prior=state.sortie;
  for(const f of enemies)if(depth(f.pos)<=rules.stopKm)state.returned.delete(f.id);
  if(!enemies.length)return prior&&gameSec-prior.seenAt<c.L.memory?{...prior,enemies:[]}:null;
  const clusters=npcGroundClusters(enemies,c.D.layers.form.clusterKm).map(group=>({group,center:npcGroundCenter(group)}))
    .sort((a,b)=>Math.hypot(a.center.x-home.x,a.center.z-home.z)-Math.hypot(b.center.x-home.x,b.center.z-home.z));
  const tracked=prior&&clusters.find(o=>o.group.some(t=>prior.ids.has(t.id)));
  if(prior&&!tracked)return gameSec-prior.seenAt<c.L.memory?{...prior,enemies:[]}:null;
  const projection=o=>(o.x-front.x)*front.dx+(o.z-front.z)*front.dz;
  if(tracked&&projection(tracked.center)>rules.stopKm&&projection(tracked.center)>projection(prior.center)){
    for(const t of tracked.group)state.returned.add(t.id);
    return null;
  }
  const next=tracked||clusters.find(o=>o.group.some(t=>depth(t.pos)<=-rules.middleKm*2/3||
    bait.has(t)&&!state.returned.has(t.id)&&depth(t.pos)<=rules.middleKm));
  if(!next)return null;
  const active=tracked?prior:{side:npcGroundBlockSide(c,next.center,front,rules.flankKm),arrived:new Set()};
  return Object.assign(active,{center:next.center,enemies:next.group,ids:new Set(next.group.map(t=>t.id)),seenAt:gameSec});
}
function npcGroundMobileTarget(f,enemies){
  return enemies.filter(t=>groundManualTargetAllowed(f,t)).sort((a,b)=>groundDistanceTo(f,a)-groundDistanceTo(f,b)||a.id-b.id)[0];
}
function npcGroundKeepMiddle(plan,home,limit,eligible){
  if(!(limit>0))return [];
  const candidates=[];
  for(const k of plan.tasks){
    if(k.type!=='seize')continue;
    const choices=k.units.map(x=>eligible.get(x.id)).filter(Boolean);
    if(choices.length<2)continue;
    const pool={task:k,left:choices.length-1};
    for(const f of choices)candidates.push({f,pool});
  }
  const base={pos:groundPoint(home.x,home.z)},kept=[];
  candidates.sort((a,b)=>groundDistanceTo(a.f,base)-groundDistanceTo(b.f,base)||a.f.id-b.f.id);
  for(const {f,pool} of candidates){
    if(!pool.left)continue;
    pool.task.units=pool.task.units.filter(x=>x.id!==f.id);
    pool.left--;
    kept.push(f);
    if(kept.length>=limit)break;
  }
  return kept;
}
function npcGroundMobileDefense(c,sit,plan,excluded=new Set()){
  const orders=new Map(),memory=npcGroundState.mobile;
  if(sit.goal?.reserveOnly){memory.delete(c);return orders;}
  const posture=plan.posture??c.posture,offensive=posture==='attack'||posture==='probe';
  // 頭は攻勢中に守り方の型を外すので、予備の配置には作戦・陣営の型を使う。
  const style=offensive?(c.style??sit.goal?.style??c.D.defense):c.style;
  const rules=style==='mobile'&&(offensive||posture==='defend'||posture==='delay')&&c.styles?.mobile?.defense;
  const front=rules&&npcGroundMobileFront(sit);
  if(!front){memory.delete(c);return orders;}
  const {dx,dz,depth,home}=front,key=[...front.front.keys()].sort().join('|');
  let state=memory.get(c);
  if(state?.key!==key){state={key,lure:new Map(),rear:new Map(),sortie:null,returned:new Set()};memory.set(c,state);}
  const units=new Map(sit.units.map(u=>[u.id,u])),protectedIds=new Set(),assigned=new Map();
  for(const k of plan.tasks)for(const x of k.units){
    assigned.set(x.id,k.type);
    if(['seize','fix','cut'].includes(k.type)||k.type==='hold'&&k.zone===home.id)protectedIds.add(x.id);
  }
  const available=f=>f.team===c.team&&units.has(f.id)&&!excluded.has(f.id)&&
    (!offensive||units.get(f.id).free!==false)&&npcGroundControlled(f)&&npcGroundFree(f);
  const kind=f=>rules.kinds[f.groundKind]??c.D.layers.kinds[f.groundKind];
  const free=fleets.filter(available).sort((a,b)=>a.id-b.id),group=free.filter(f=>!protectedIds.has(f.id));
  let middle=group.filter(f=>offensive?assigned.get(f.id)==='reserve'||!assigned.has(f.id)&&kind(f)===2:kind(f)===2);
  if(offensive){ // 攻めの間の中衛は予備の割合（D.reserve）まで。第二層を先に、本営に近い順。残りの予備は今の動き（2026-12-04）
    const cap=Math.max(1,Math.round((c.D.reserve||0)*free.length)),base={pos:groundPoint(home.x,home.z)};
    middle=middle.sort((a,b)=>(kind(a)!==2)-(kind(b)!==2)||groundDistanceTo(a,base)-groundDistanceTo(b,base)||a.id-b.id).slice(0,cap);
  }
  if(offensive&&!middle.length&&!sit.goal?.local){
    const candidates=free.filter(f=>kind(f)===2&&assigned.get(f.id)==='seize');
    middle=npcGroundKeepMiddle(plan,home,rules.keepMiddle,new Map(candidates.map(f=>[f.id,f])));
  }
  const rear=group.filter(f=>kind(f)===3&&(!offensive||!assigned.has(f.id)));
  const eligible=new Map(group.map(f=>[f.id,f])),vanguard=[];
  for(const k of plan.tasks)if(k.type==='hold'&&front.front.has(k.zone)){
    k.units.forEach((x,i)=>{const f=eligible.get(x.id);if(f&&kind(f)===1)vanguard.push({f,k,x,i});});
  }
  const enemies=fleets.filter(t=>npcGroundStrikeEnemy(c.team,t));
  const armor=enemies.filter(t=>t.groundKind==='vehicle'||t.groundKind==='mechanicalAssault');
  const bait=npcGroundMobileLure(c,sit,front,vanguard,armor,rules,state,orders);
  const penetrated=enemies.filter(t=>depth(t.pos)<0);
  if(penetrated.length){
    const center=npcGroundCenter(penetrated),chasers=npcGroundMobileChasers(vanguard.map(o=>o.f),penetrated,rules.chaseMax);
    for(const f of chasers){
      const dest=npcGroundPassPoint(f,center.x,center.z);
      if(dest)orders.set(f.id,{mode:'pursue',dest,target:npcGroundMobileTarget(f,penetrated)});
    }
  }
  state.sortie=middle.length?npcGroundMobileSortie(c,front,enemies,bait,rules,state):null;
  const sortie=state.sortie,forward=sortie&&middle.some(f=>depth(f.pos)>-rules.middleKm);
  const post=(f,i,count,back)=>{
    const side=(i-(count-1)/2)*Math.min(1.5,1.6/Math.max(1,count-1));
    return npcGroundPassPoint(f,front.x-dx*back-dz*side,front.z-dz*back+dx*side);
  };
  middle.forEach((f,i)=>{
    let command;
    if(sortie){
      const {center,side,arrived}=sortie,offset=side*rules.flankKm;
      const flank=npcGroundPassPoint(f,center.x-dz*offset,center.z+dx*offset,
        (x,z)=>((z-center.z)*dx-(x-center.x)*dz)*side>0);
      if(!flank||groundDistanceTo(f,{pos:flank})<=c.D.layers.form.reachKm*GROUND_SCALE)arrived.add(f.id);
      command=arrived.has(f.id)?{mode:'counter',dest:npcGroundPassPoint(f,center.x,center.z),target:npcGroundMobileTarget(f,sortie.enemies)}:{mode:'flank',dest:flank};
    }else command={mode:'middle',dest:post(f,i,middle.length,rules.middleKm)};
    if(command.dest)orders.set(f.id,command);
  });
  const rearIds=new Set(rear.map(f=>f.id));
  for(const id of state.rear.keys())if(!rearIds.has(id))state.rear.delete(id);
  rear.forEach((f,i)=>{
    const close=enemies.some(t=>groundDistanceTo(f,t)<=rules.withdrawKm*GROUND_SCALE);
    let retreat=state.rear.get(f.id);
    if(retreat&&!close&&groundDistanceTo(f,{pos:retreat})<=c.D.layers.form.reachKm*GROUND_SCALE){state.rear.delete(f.id);retreat=null;}
    if(close&&!retreat){
      retreat=npcGroundPassPoint(f,groundMapX(f.pos.x)-dx*rules.withdrawKm,groundMapY(f.pos.z)-dz*rules.withdrawKm);
      if(retreat)state.rear.set(f.id,retreat);
    }
    const dest=retreat||(forward?f.pos.clone():post(f,i,rear.length,rules.rearKm));
    if(dest)orders.set(f.id,{mode:retreat?'withdraw':forward?'wait':'rear',dest});
  });
  return orders;
}
function npcGroundMobileOrder(f,command){
  const {dest,target}=command,mode='mobile:'+command.mode;
  const {modes,last}=npcGroundState,previous=last.get(f.id);
  const distance=p=>groundDistanceTo({pos:p},{pos:dest})/GROUND_SCALE;
  if(target){
    if(modes.get(f.id)!==mode||f.order?.type!=='attack'||f.order.target!==target)order(f,{type:'attack',target});
  }else if(modes.get(f.id)!==mode||!previous||distance(previous)>=NPC_GROUND_MOVE_PRECISION_KM||
      f.order?.type==='attack'||!f.order&&distance(f.pos)>.001)order(f,{type:'move',dest});
  else return;
  modes.set(f.id,mode);last.set(f.id,dest.clone());
}
function npcGroundApply(c,sit,plan){
  for(const [id] of npcGroundState.holds){
    const f=fleets.find(f=>f.id===id);
    if(f?.team===c.team&&npcGroundInCommand(c,f))npcGroundState.holds.delete(id);
  }
  let attacks=npcGroundState.attacks.get(c);
  if(!attacks){attacks=new Map();npcGroundState.attacks.set(c,attacks);}
  const was=npcGroundPrepareWas(c,sit,plan,attacks),raids=npcGroundPrepareRaids(c,sit,plan,attacks,was);
  const specialUnits=new Set([...was,...raids]);
  const posture=plan.posture??c.posture,offensive=posture==='attack'||posture==='probe';
  // 主攻から外す場合は、持ち場・搭乗・速度同期を決める前に反映する。
  const mobileOnAttack=offensive?npcGroundMobileDefense(c,sit,plan,
    new Set([...specialUnits,...[...attacks.values()].flatMap(a=>[...npcGroundBlockIds(a.block)])])):null;
  const blocking=npcGroundPrepareBlocks(c,plan,attacks,specialUnits),detached=new Set([...blocking,...specialUnits]);
  npcGroundSync(c,plan,detached);
  const lift=npcGroundLiftActive()?npcGroundLiftOrders(c,sit,plan,detached):new Set();
  const excluded=new Set([...detached,...lift]),mobile=mobileOnAttack??npcGroundMobileDefense(c,sit,plan,excluded);
  for(const id of excluded)mobile.delete(id);
  const road=npcGroundRoadOrders(c,sit,plan,new Set([...detached,...mobile.keys()]));
  const assigned=new Set(plan.tasks.flatMap(k=>k.units.map(x=>x.id)));
  for(const {id} of sit.units){
    const command=mobile.get(id),stale=!assigned.has(id)&&npcGroundState.modes.get(id)?.startsWith('mobile:');
    if(excluded.has(id)||!command&&!stale)continue;
    const f=fleets.find(f=>f.id===id);
    if(!f||f.team!==c.team||!npcGroundControlled(f)||!npcGroundFree(f)||f.groundVolley&&npcGroundFires(f))continue;
    if(command)npcGroundMobileOrder(f,command);
    else{
      order(f,{type:'move',dest:f.pos.clone()});npcGroundState.modes.delete(f.id);npcGroundState.last.delete(f.id);
    }
  }
  const scouts=new Map(),attackUnits=new Set();
  for(const k of plan.tasks){
    const z=sit.zones.find(z=>z.id===k.zone);
    let attack=null;
    const record=k.type==='seize'?attacks.get(k.key):null;
    if(npcGroundAttackStage(k)&&!record.ending){
      for(const x of k.units)attackUnits.add(x.id);
      attack=npcGroundAttack(c,sit,k,z,record);
    }else if(record)record.stage=k.stage;
    for(let i=0;i<k.units.length;i++){
      const x=k.units[i],f=fleets.find(f=>f.id===x.id);if(!f||mobile.has(f.id)||excluded.has(f.id)||!sit.units.some(u=>u.id===f.id)||npcAutoPlayerUnit(f)||f.groundKind==='sea'||!npcGroundFree(f))continue;
      if(f.groundAirPatrol||f.npcAirAttack)continue;
      if(f.groundVolley&&npcGroundFires(f))continue; // 移動命令で発射中の斉射を取り消さない。
      const layer=attack?.layers.get(f.id);
      const assembling=attack?.waiting&&(layer===1||layer===2);
      // 主力交代で前進段へ戻っても、すでに前線にいる突入隊は交代隊を待ちながら攻め続ける。
      const stayingInAssault=sit.goal?.ordered&&k.type==='seize'&&k.stage==='advance'&&
        c.tasks.get(k.key)?.assaultIds?.includes(f.id)&&npcGroundInZone(f,z,1.5);
      if(!assembling&&layer===2&&record?.pinned&&['vehicle','mechanicalAssault'].includes(f.groundKind)){ // 膠着: 第二層の戦車が、第一層を押し下げている敵を撃ちに出る
        const t=npcGroundMobileTarget(f,record.pinned);
        if(t){
          if(f.order?.type!=='attack'||f.order.target!==t)order(f,{type:'attack',target:t});
          npcGroundState.modes.set(f.id,k.key+':pinbreak');npcGroundState.last.delete(f.id);continue;
        }
      }
      const following=!stayingInAssault&&!assembling&&layer===2&&attack.leader;
      const pendingVia=k.type==='seize'&&k.stage!=='assemble'&&sit.goal?.axisVia?.length&&!['air','sea'].includes(groundMoveKind(f))&&(!z||!npcGroundInZone(f,z,2))&&!!npcGroundAxisVia(f,z?groundPoint(z.x,z.z):f.pos,sit.goal.axisVia);
      const maneuver=!pendingVia&&!stayingInAssault&&!assembling&&layer===2&&['vehicle','mechanicalAssault'].includes(f.groundKind)&&attack.group
        ?npcGroundBreakthrough(f,record,c.D.layers.form,attack.group):null;
      const roadPoint=stayingInAssault||assembling||following||maneuver?null:road.get(f.id),special=!!roadPoint||k.type==='refit';
      if(k.type!=='refit')npcGroundState.refit?.delete(f.id);
      if(f.groundKind==='scout'&&typeof groundDroneNpc==='function'&&!['refit','retire'].includes(k.type)){
        const contacts=groundDroneNpcContacts(f),aim=npcGroundScoutAim(f,k,z,contacts);
        const group=(c.parent||c).airGroups?.get(f.id);
        scouts.set(f,{contacts,aim:aim||group?.center});
        if(f.groundDroneSlots?.some(s=>s.drone?.groundDrone.npc))continue; // 回収まで母隊は停止
        if(aim&&!special){
          const post=f.npcGroundScoutPost;
          const current=f.order?.dest??(!f.order?f.pos:null);
          if(post&&current&&groundDistanceTo({pos:post},{pos:aim})<=groundDroneRules().rangeKm*GROUND_SCALE&&
            groundDistanceTo({pos:current},{pos:post})<.001)continue;
          const from=sit.zones.find(z=>z.id===k.from)||sit.zones.find(z=>z.base==='own');
          const next=npcGroundScoutPost(f,aim,from&&groundPoint(from.x,from.z));
          if(next){
            if(next.path)npcGroundMove(f,next.pos,next.path);
            else if(f.order)groundClearOrders(f);
            f.npcGroundScoutPost=next.pos;
            npcGroundState.last.delete(f.id);
            continue;
          }
        }
        f.npcGroundScoutPost=null;
      }
      const moveTask=stayingInAssault||maneuver?.phase==='site'?{...k,stage:'assault'}:assembling?{...k,stage:'assemble'}:k;
      const focus=maneuver?.phase==='site'?null:maneuver?.point;
      const mode=k.key+':'+(maneuver?.phase??moveTask.stage)+(following?':follow':'')+(x.as==='escort'?':escort':'');
      const changed=npcGroundState.modes.get(f.id)!==mode;
      const last=npcGroundState.last.get(f.id);
      const reservePost=sit.goal?.ordered&&k.type==='reserve'&&!changed?last:null;
      const dest=focus||roadPoint||reservePost||(k.type==='refit'?(z&&npcGroundRefitPoint(f,z)):npcGroundDestination(c,sit,moveTask,x,i,k.units.length,following));if(!dest)continue;
      if(maneuver)maneuver.point=dest;
      const fine=!maneuver&&(special||x.as==='escort'||k.type==='hold'||k.type==='seize'&&moveTask.stage==='assault');
      const precision=fine ? .001 : NPC_GROUND_MOVE_PRECISION_KM;
      const distance=p=>Math.hypot(p.x-dest.x,p.z-dest.z)/GROUND_SCALE;
      let target=null;
      if(!special&&!maneuver&&z){
        const assault=(k.type==='seize'||k.type==='cut'&&x.as==='escort')&&moveTask.stage==='assault'&&npcGroundArmed(f)&&!(x.as==='support'&&npcGroundFires(f));
        const defend=k.type==='hold'&&k.stage==='defend'&&npcGroundArmed(f);
        if(k.type==='hold')npcGroundState.holds.set(f.id,{z,dest:dest.clone(),fixed:k.fixed});
        const inPosition=k.fixed?groundCaptureIncludes(groundSites.find(s=>s.id===z.id),groundMapX(f.pos.x),groundMapY(f.pos.z)):npcGroundInZone(f,z);
        const eligible=t=>npcGroundVisibleEnemy(c.team,t)&&groundManualTargetAllowed(f,t)&&
          (assault?npcGroundInZone(t,z,1.5):defend&&inPosition&&
            (k.fixed?groundFireSolution(f,t):groundDistanceTo(f,t)<=groundTargetRange(f,t)*1.5));
        // 突入では生きて見えている既存目標を維持し、近い敵が現れても出し直さない。
        const old=f.order?.type==='attack'?f.order.target:null;
        if((assault&&!changed&&old&&npcGroundVisibleEnemy(c.team,old)&&groundManualTargetAllowed(f,old))||(defend&&old&&eligible(old)))target=old;
        else if(assault||defend)target=groundSelectEnemy(f,eligible,groundFireSolution);
      }
      if(target){
        if(f.order?.type!=='attack'||f.order.target!==target)order(f,{type:'attack',target,groundHoldPosition:k.fixed});
        npcGroundState.last.set(f.id,dest.clone());
      }else if(changed||!last||distance(last)>=precision||f.order?.type==='attack'||!f.order&&distance(f.pos)>=precision){
        const axisVia=!special&&!maneuver&&k.type==='seize'&&k.stage!=='assemble'&&sit.goal?.axisVia?.length&&!['air','sea'].includes(groundMoveKind(f))&&(!z||!npcGroundInZone(f,z,2))
          ?npcGroundAxisVia(f,dest,sit.goal.axisVia):null;
        npcGroundMove(f,dest,null,axisVia);npcGroundState.last.set(f.id,dest.clone());
      }
      npcGroundState.modes.set(f.id,mode);
    }
    if(record?.block&&!record.ending)npcGroundBlockStep(c,sit,k,z,record,attack?.group,lift);
    if(record?.raid&&!record.ending)npcGroundRaidStep(c,sit,k,z,record);
    if(record?.was&&!record.ending)npcGroundWasStep(c,sit,k,z,record);
  }
  for(const [f,{contacts,aim}] of scouts)groundDroneNpc(f,contacts,aim);
  let enemies;
  for(const f of fleets){
    if(f.team!==c.team||!npcGroundFires(f)||!sit.units.some(u=>u.id===f.id))continue;
    if(attackUnits.has(f.id)){f.npcGroundBurst=null;continue;}
    enemies??=fleets.filter(t=>npcGroundStrikeEnemy(c.team,t));
    npcGroundBurst(f,c.D.layers.burst,enemies);
  }
}
// 持ち場を指定された友軍には、道路確保や戦力による守備隊の再配分を行わない。
function npcGroundFixedHold(c,sit){
  const tasks=new Map();
  for(const u of sit.units){
    const home=fleets.find(f=>f.id===u.id)?.groundHoldSite;
    const zone=sit.goal.posts?.[home]??home;
    if(!sit.goal.zones.includes(zone))continue;
    if(!tasks.has(zone))tasks.set(zone,{key:'hold:'+zone,type:'hold',stage:'defend',zone,fixed:true,units:[]});
    tasks.get(zone).units.push({id:u.id,as:u.role==='fires'?'support':'main'});
  }
  c.posture='defend';
  return c.plan={tasks:[...tasks.values()]};
}
function npcGroundBrainConfig(c){
  return {minSize:4,maxSize:8,targetSize:6,thinkSec:20,attackShare:.65,reserveShare:.25,subAttack:true,
    waveCutPower:.5,waveCutSupply:.5,waveResume:.7,reinforceSplitKm:12,...(c.D.brain||{})};
}
function npcGroundGroupLayer(c,f){
  const k=c.D.layers?.kinds?.[f.groundKind];
  if(k===1)return 1;
  if(k===2||f.groundKind==='was')return 2;
  return 3;
}
function npcGroundGroupCommander(c,id){
  const g=npcCommander({team:c.team,side:c.side,doctrine:c.D,level:c.L,styles:c.styles,seed:c.seed+id*13});
  g.key=(c.key??c.team)+':bg'+id;
  g.cfg=c.cfg;g.allyOnly=c.allyOnly;g.debugAuto=c.debugAuto;g.leadIds=c.leadIds;g.leadFull=c.leadFull;
  g.groupId=id;g.parent=c;g.unitIds=new Set();
  return g;
}
function npcGroundGroupPool(c){
  return fleets.filter(f=>f.team===c.team&&f.alive&&f.hpPool>0&&!f.groundExited&&!f.groundApproach&&!f.groundRetreating&&
    !f.groundDrone&&!f.groundConvoy&&(!c.allyOnly||f.ally)&&(!c.debugAuto||!f.ally)&&
    (!c.unitIds||c.unitIds.has(f.id))&&!npcAutoPlayerUnit(f));
}
function npcGroundGroupCenter(units){
  if(!units.length)return {x:0,z:0};
  let x=0,z=0;
  for(const f of units){x+=groundMapX(f.pos.x);z+=groundMapY(f.pos.z);}
  return {x:x/units.length,z:z/units.length};
}
function npcGroundGroupMetrics(c,g){
  const units=fleets.filter(f=>g.unitIds.has(f.id)&&f.alive&&f.hpPool>0&&!f.groundExited&&!f.groundApproach&&!f.groundRetreating);
  const max=groundSupplyRules().max;
  const land=units.filter(f=>f.band==='ground'||f.groundKind==='was');
  const power=units.reduce((s,f)=>s+npcGroundPower(f),0);
  const supply=land.length?land.reduce((s,f)=>s+Math.max(0,Math.min(1,(f.groundSupply??max)/max)),0)/land.length:1;
  const morale=land.length?land.reduce((s,f)=>s+Math.max(0,Math.min(1,(f.groundMorale??max)/max)),0)/land.length:1;
  const canHold=units.some(groundCanCapture);
  const canPair=units.filter(groundCaptureCounts).length>=(groundRuleSet().capture?.group||2);
  return {units,land,power,supply,morale,center:npcGroundGroupCenter(land.length?land:units),canCapture:canHold||canPair};
}
function npcGroundFormGroups(c,units){
  const B=npcGroundBrainConfig(c),sorted=units.slice().sort((a,b)=>a.id-b.id);
  const make=(id,commander,list,force=null)=>({id,commander,force,unitIds:new Set(list.map(f=>f.id)),role:'reserve',target:null,from:null,power0:0,startedAt:-1e9,restAt:null,wave:1});
  const splitBuckets=list=>{
    if(list.length<=B.maxSize)return [list];
    const n=list.length;
    const lo=Math.ceil(n/B.maxSize),hi=Math.max(lo,Math.floor(n/B.minSize));
    const K=Math.max(lo,Math.min(hi,Math.max(2,Math.round(n/B.targetSize))));
    if(K<=1)return [list];
    // 決定論的な最遠点選択で地理的な種位置をK個取る
    const seeds=[list[0]];
    while(seeds.length<K){
      let best=null,bd=-1;
      for(const f of list){
        if(seeds.includes(f))continue;
        const d=Math.min(...seeds.map(s=>Math.hypot(groundMapX(f.pos.x)-groundMapX(s.pos.x),groundMapY(f.pos.z)-groundMapY(s.pos.z))));
        if(d>bd){bd=d;best=f;}
      }
      if(!best)break;
      seeds.push(best);
    }
    const centers=seeds.map(f=>({x:groundMapX(f.pos.x),z:groundMapY(f.pos.z)}));
    const buckets=centers.map(()=>[]),cap=Math.ceil(n/K);
    // 層ごとに均等枠を保ちながら、種位置が近い戦闘団へ配る
    for(const layer of [1,2,3]){
      const group=list.filter(f=>npcGroundGroupLayer(c,f)===layer);
      const layerCap=Math.ceil(group.length/K),counts=buckets.map(()=>0);
      for(const f of group){
        const fx=groundMapX(f.pos.x),fz=groundMapY(f.pos.z);
        let pick=-1,best=Infinity;
        for(let i=0;i<K;i++){
          if(buckets[i].length>=cap||counts[i]>=layerCap)continue;
          const d=Math.hypot(fx-centers[i].x,fz-centers[i].z);
          if(d<best){best=d;pick=i;}
        }
        if(pick<0)for(let i=0;i<K;i++){
          if(buckets[i].length>=B.maxSize)continue;
          const d=Math.hypot(fx-centers[i].x,fz-centers[i].z)+buckets[i].length*5;
          if(d<best){best=d;pick=i;}
        }
        if(pick<0)pick=buckets.reduce((a,b,i)=>b.length<buckets[a].length?i:a,0);
        buckets[pick].push(f);counts[pick]++;
      }
    }
    return buckets.filter(b=>b.length);
  };
  const hasForce=sorted.some(f=>f.force!=null);
  let pairs;
  if(hasForce){
    const byForce=new Map();
    for(const f of sorted){
      const key=f.force??null;
      if(!byForce.has(key))byForce.set(key,[]);
      byForce.get(key).push(f);
    }
    pairs=[];
    for(const [force,list] of byForce)for(const b of splitBuckets(list))pairs.push({force,list:b});
  }else{
    pairs=splitBuckets(sorted).map(list=>({force:null,list}));
  }
  if(pairs.length<=1){
    c.brain.nextId=2;
    return pairs.length?[make(1,c,pairs[0].list,pairs[0].force)]:[];
  }
  c.brain.nextId=1;
  return pairs.map(({force,list})=>{
    const id=c.brain.nextId++,cmd=npcGroundGroupCommander(c,id);
    cmd.force=force;
    for(const f of list)cmd.unitIds.add(f.id);
    return make(id,cmd,list,force);
  });
}
function npcGroundGroupOf(f){
  if(!npcGroundState)return null;
  for(const c of npcGroundState.commanders.values()){
    if(c.team!==f.team||!c.groups)continue;
    const g=c.groups.find(g=>g.unitIds.has(f.id));
    if(g)return {key:c.key,groupId:g.id};
  }
  return null;
}
function npcGroundForceOrder(forceId,spec){
  if(!npcGroundState||!forceId||!spec?.zone)return 0;
  const ids=new Set();
  let team=null;
  for(const f of fleets){
    if(f.force===forceId&&f.alive&&f.hpPool>0&&!f.groundExited&&!f.groundApproach&&!f.groundRetreating&&!f.groundDrone&&!f.groundConvoy){
      ids.add(f.id);team=f.team;
    }
  }
  if(!ids.size||team==null)return 0;
  let updated=0;
  for(const c of npcGroundState.commanders.values()){
    if(c.team!==team)continue;
    npcGroundSyncGroups(c);
    if(!c.groups?.length)continue;
    const axes=npcGroundAxes(c);
    let first=true;
    for(const bg of c.groups){
      let has=false;
      for(const id of bg.unitIds)if(ids.has(id)){has=true;break;}
      if(!has)continue;
      bg.role=first?'main':'sub';first=false;
      bg.target=spec.zone;
      bg.from=op.groundHQ?.[team]??null;
      bg.restAt=null;
      bg.startedAt=gameSec;
      bg.power0=Math.max(npcGroundGroupMetrics(c,bg).power,.1);
      let ax=null;
      if(axes){
        const load=new Map(axes.map(a=>[a.id,0]));
        for(const g of c.groups)if(g!==bg&&g.axis&&load.has(g.axis))load.set(g.axis,load.get(g.axis)+g.unitIds.size);
        ax=axes.slice().sort((a,b)=>load.get(a.id)-load.get(b.id))[0];
        if(ax)bg.axis=ax.id;
      }
      if(bg.commander&&bg.commander!==c){
        bg.commander.groupGoal={type:spec.type||'seize',ordered:true,local:true,zones:[spec.zone],from:bg.from,
          ...(axes?{noBaseGuard:true,axisId:ax?.id,axisVia:ax?.via?.length&&spec.zone!==ax.stage?ax.via:null}:{})};
      }
      updated++;
    }
    if(updated&&c.brain)c.brain.nextThink=gameSec+npcGroundBrainConfig(c).thinkSec;
  }
  return updated;
}
function npcGroundSyncGroups(c){
  const B=npcGroundBrainConfig(c);
  if(!c.brain)c.brain={nextThink:-Infinity,waves:1,dirty:true,nextId:1,lastIntent:null};
  const pool=npcGroundGroupPool(c),poolIds=new Set(pool.map(f=>f.id));
  if(!c.groups){c.groups=npcGroundFormGroups(c,pool);c.brain.dirty=true;return;}
  for(const g of c.groups){
    for(const id of [...g.unitIds])if(!poolIds.has(id))g.unitIds.delete(id);
    if(g.commander!==c)g.commander.unitIds=new Set(g.unitIds);
  }
  const beforeCount=c.groups.length;
  c.groups=c.groups.filter(g=>g.unitIds.size>0);
  if(c.groups.length!==beforeCount)c.brain.dirty=true;
  const axes=npcGroundAxes(c);
  const assigned=new Set(c.groups.flatMap(g=>[...g.unitIds]));
  const freshAll=pool.filter(f=>!assigned.has(f.id)).sort((a,b)=>a.id-b.id);
  const fresh=[];
  for(const f of freshAll){
    const inh=f.groundInheritGroup;
    if(inh&&inh.key===c.key){
      const target=c.groups.find(g=>g.id===inh.groupId);
      delete f.groundInheritGroup;
      if(target&&(!target.force||!f.force||target.force===f.force)&&(!axes||target.unitIds.size<B.maxSize)){
        target.unitIds.add(f.id);
        if(target.commander!==c)target.commander.unitIds.add(f.id);
        continue;
      }
    }
    fresh.push(f);
  }
  if(fresh.length){
    // 未所属（増援など）を近接塊に分ける（別の force は混ぜない）
    const chunks=[],left=new Set(fresh);
    for(const first of left){
      left.delete(first);const chunk=[first];
      for(const u of chunk)for(const v of left){
        if((u.force??null)===(v.force??null)&&Math.hypot(groundMapX(u.pos.x)-groundMapX(v.pos.x),groundMapY(u.pos.z)-groundMapY(v.pos.z))<=B.reinforceSplitKm){
          left.delete(v);chunk.push(v);
        }
      }
      chunks.push(chunk);
    }
    const addGroup=list=>{
      const id=c.brain.nextId++,cmd=npcGroundGroupCommander(c,id),force=list[0]?.force??null;
      cmd.force=force;
      for(const f of list)cmd.unitIds.add(f.id);
      c.groups.push({id,commander:cmd,force,unitIds:new Set(cmd.unitIds),role:'reserve',target:null,from:null,power0:0,startedAt:-1e9,restAt:null,wave:c.brain.waves});
      c.brain.dirty=true;
    };
    for(const chunk of chunks){
      const chunkForce=chunk[0]?.force??null;
      const sameForceGroups=c.groups.filter(g=>(g.force??null)===chunkForce);
      const cc=npcGroundGroupCenter(chunk);
      const nearest=sameForceGroups.map(g=>({g,d:Math.hypot(cc.x-npcGroundGroupMetrics(c,g).center.x,cc.z-npcGroundGroupMetrics(c,g).center.z)}))
        .sort((a,b)=>a.d-b.d);
      const makeNew=!sameForceGroups.length||(chunk.length>=B.minSize&&(sameForceGroups.length>=2||sameForceGroups[0].unitIds.size+chunk.length>B.maxSize||(nearest[0]?.d??Infinity)>B.reinforceSplitKm));
      if(makeNew){
        for(let i=0;i<chunk.length;i+=B.maxSize)addGroup(chunk.slice(i,i+B.maxSize));
      }else{
        for(const f of chunk){
          const fx=groundMapX(f.pos.x),fz=groundMapY(f.pos.z);
          const axisLoad=axes?new Map(axes.map(a=>[a.id,c.groups.filter(g=>g.axis===a.id).reduce((s,g)=>s+g.unitIds.size,0)])):null;
          const candidate=c.groups.filter(g=>(g.force??null)===chunkForce&&g.unitIds.size<B.maxSize)
            .map(g=>{
              const dist=Math.hypot(fx-npcGroundGroupMetrics(c,g).center.x,fz-npcGroundGroupMetrics(c,g).center.z);
              const score=axes?(axisLoad.get(g.axis)??0)*12+g.unitIds.size*4+dist*.2:dist+(g.role==='reserve'?0:6);
              return {g,score};
            })
            .sort((a,b)=>a.score-b.score)[0]?.g;
          if(candidate){
            candidate.unitIds.add(f.id);
            if(candidate.commander!==c)candidate.commander.unitIds.add(f.id);
          }else addGroup([f]);
        }
        c.brain.dirty=true;
      }
    }
  }
  // 2戦闘団以上になったら、親指揮官cから独立した戦闘団指揮官へ切り離す
  if(c.groups.length>=2){
    for(const g of c.groups)if(g.commander===c){
      const cmd=npcGroundGroupCommander(c,g.id);
      cmd.force=g.force??null;
      cmd.unitIds=new Set(g.unitIds);
      g.commander=cmd;
      npcGroundState.attacks.delete(c);npcGroundState.mobile.delete(c);
      c.brain.dirty=true;
    }
  }
}
function npcGroundBrainThink(c,sit){
  const B=npcGroundBrainConfig(c),brain=c.brain,t=sit.time,g=npcGraph(c,sit),zones=sit.zones,zById=new Map(zones.map(z=>[z.id,z]));
  for(const z of zones){
    let m=c.zone.get(z.id);if(!m)c.zone.set(z.id,m={owner:z.owner||z.known||'unknown',seenAt:z.owner?t:-1e9,lostAt:-1e9,failAt:-1e9});
    if(z.owner==='own'){m.owner='own';m.seenAt=t;}
    else{if(m.owner==='own'){m.lostAt=t;m.owner=z.owner||'foe';}if(z.seen&&z.owner){m.owner=z.owner;m.seenAt=t;}}
  }
  const isOwn=id=>c.zone.get(id)?.owner==='own',ownZ=zones.filter(z=>isOwn(z.id)),others=zones.filter(z=>!isOwn(z.id));
  const base=zones.find(z=>z.base==='own'&&isOwn(z.id)),home=base?.id??ownZ[0]?.id??zones[0]?.id;
  const frontOwn=ownZ.filter(z=>g.next(z.id).some(j=>!isOwn(j)));
  const safeOwn=ownZ.filter(z=>(z.supply??1)>0);
  const metrics=new Map(c.groups.map(bg=>[bg,npcGroundGroupMetrics(c,bg)]));
  if(c.side==='ally'){
    for(const bg of c.groups){
      if(bg.post!==undefined)continue;
      if(!ownZ.length){bg.post=null;continue;}
      const m=metrics.get(bg);
      bg.post=ownZ.slice().sort((a,b)=>Math.hypot(a.x-m.center.x,a.z-m.center.z)-Math.hypot(b.x-m.center.x,b.z-m.center.z))[0].id;
    }
  }
  const G=sit.goal||{},axes=npcGroundAxes(c,sit),axisById=axes?new Map(axes.map(a=>[a.id,a])):null;
  const forceIntents=typeof groundScriptState!=='undefined'?groundScriptState?.forceIntents?.[c.team]||null:null;
  const rawForceIntent=bg=>(bg.force&&forceIntents?.[bg.force])||null;
  const hasForceIntents=c.groups.some(bg=>!!rawForceIntent(bg));
  const goalOf=bg=>{const fi=rawForceIntent(bg);return fi?{type:'seize',...fi,forceOrdered:true}:G;};
  const intentKey=JSON.stringify({type:G.type,zones:G.zones,until:G.until,notBefore:G.notBefore,style:G.style,axes:axes?.map(a=>a.id),forces:forceIntents});
  const intentChanged=brain.lastIntent!==intentKey;
  brain.lastIntent=intentKey;
  // 消耗・目標確保による波の切り替え判定（毎思考で即座に検出し、dirtyにする）
  let waveChanged=false;
  const readyReserves=c.groups.filter(bg=>(bg.role==='reserve'||bg.role==='guard')&&bg.restAt==null&&metrics.get(bg).canCapture);
  const remainTargets=others.filter(z=>!G.zones?.length||G.zones.includes(z.id));
  // 拠点の円の中に、まだ見えている（または少し前に見た）敵の地上部隊が残っているか。占領の前後とも、残りを倒すか追い出すまで離れない（ユーザー決定 2026-12-09）
  const enemyInside=z=>!!z&&sit.contacts.some(e=>e.age<=30&&Math.hypot(e.x-z.x,e.z-z.z)<=z.r*1.2&&
    (()=>{const f=fleets.find(f=>f.id===e.id);return !f||f.band!=='air'&&!f.embarked;})());
  for(const bg of c.groups){
    const m=metrics.get(bg);
    if(bg.restAt!=null){
      if((t-bg.restAt>=B.thinkSec&&m.supply>=B.waveResume&&m.morale>=B.waveResume)||t-bg.restAt>=c.D.refitMax){
        bg.restAt=null;waveChanged=true;
      }
      continue;
    }
    if(bg.role!=='main'&&bg.role!=='sub')continue;
    const tz=bg.target!=null?zById.get(bg.target):null,inside=enemyInside(tz);
    // 占領しても円の中に敵が残っていれば、次へ進まずに掃討を続ける
    const captured=bg.target!=null&&isOwn(bg.target)&&!inside;
    bg.mopUp=(bg.role==='main'||bg.role==='sub')&&bg.target!=null&&isOwn(bg.target)&&inside;
    // 拠点の円で優勢（占領を進めている、または守りがいない）なら、占領と掃討を終えるまで補給低下で下げない（士気・補給が尽きた場合は除く）。
    const site=tz&&groundSites.find(s=>s.id===tz.id);
    const finishingCapture=!!tz&&(bg.mopUp||!isOwn(bg.target))&&m.canCapture&&m.supply>.02&&m.morale>.15&&
      m.units.some(f=>(groundCanCapture(f)||groundCaptureCounts(f))&&npcGroundInZone(f,tz,3.5))&&
      (!inside||site?.leading===c.team);
    bg.capturing=finishingCapture;
    const bgG=hasForceIntents?goalOf(bg):G;
    const supCut=bgG.via?.length?.05:(axes?Math.min(B.waveCutSupply,.2):B.waveCutSupply);
    const hasLocalSupply=!bgG.via?.length||safeOwn.some(z=>z.id!==base?.id&&Math.hypot(z.x-m.center.x,z.z-m.center.z)<25);
    const depleted=!finishingCapture&&t-(bg.startedAt??-1e9)>=c.D.commit&&(m.power<bg.power0*B.waveCutPower||(hasLocalSupply&&m.supply<supCut)||!m.canCapture);
    if(captured){
      const prev=bg.target;
      if(!axes&&(readyReserves.length||m.power<bg.power0*.75||m.supply<.75)){
        // 目標を取った戦闘団はその拠点の守備に留まって立て直し、予備を次の波に出す
        bg.role='guard';bg.restAt=t;bg.target=prev;bg.from=null;bg.power0=0;
        brain.waves++;waveChanged=true;
        npcLog(c,t,'brain:wave',prev,'目標確保で交代');
      }else{
        // 軸作戦では取った拠点に大部隊を残さず、次の目標または軸の待機点へ進める
        bg.target=null;waveChanged=true;
        if(axes&&remainTargets.length)npcLog(c,t,'brain:wave',prev,'目標確保・軸に沿って前進');
      }
    }else if(depleted){
      const prev=bg.target;
      bg.role='reserve';bg.restAt=t;bg.target=null;bg.from=null;bg.power0=0;
      brain.waves++;waveChanged=true;
      npcLog(c,t,'brain:wave',prev,'消耗で交代');
    }
  }
  if(!brain.dirty&&!intentChanged&&!waveChanged&&t+1e-8<brain.nextThink)return;
  brain.dirty=false;brain.nextThink=t+B.thinkSec;

  // 脅威の見積もり（見えている・記憶内の敵接触）
  const threatAt=new Map(ownZ.map(z=>[z.id,0])),horizon=c.L.horizon*g.span;
  for(const e of sit.contacts){
    const conf=e.age<=0?1:Math.max(0,1-e.age/c.L.memory);if(conf<=0)continue;
    const ez=zones.reduce((a,b)=>Math.hypot(e.x-a.x,e.z-a.z)<Math.hypot(e.x-b.x,e.z-b.z)?a:b).id;
    for(const z of ownZ)threatAt.set(z.id,threatAt.get(z.id)+e.power*conf*Math.max(0,1-g.dist(ez,z.id)/horizon)**2);
  }
  const ally=c.side==='ally',lead=sit.lead;
  let leadReach=Infinity,leadMain=null;
  if(ally&&home!=null){
    const leadU=lead?.units||[],leadP=leadU.reduce((s,u)=>s+u.power,0),A={rescue:.5,main:.3,...(c.D.ally||{})};
    const rescue=lead?.full>0&&(leadP<=A.rescue*lead.full||!base);
    if(!rescue){
      if(lead?.front!=null)leadReach=g.dist(home,lead.front);
      else leadReach=Math.max(0,...ownZ.map(z=>g.dist(home,z.id)));
    }
    if(leadU.length){
      const toMap=new Map();
      for(const u of leadU)if(u.to!=null&&!isOwn(u.to))toMap.set(u.to,(toMap.get(u.to)||0)+u.power);
      let best=A.main*leadP;for(const [id,v] of toMap)if(v>0&&v>=best){best=v;leadMain=id;}
    }
  }
  const allowed=z=>!ally||(!z.final&&g.dist(home,z.id)<=leadReach+1e-6);
  const noAttack=G.type==='hold'||G.type==='withdraw'||G.type==='delay'&&(G.until==null||t<G.until)||
    G.notBefore!=null&&t<G.notBefore||(ally&&lead?.units?.length>0&&leadMain==null);

  const pickSafe=bg=>{
    const m=metrics.get(bg),bgG=hasForceIntents?goalOf(bg):G;
    const useLocal=!!bgG.via?.length&&bg.post!=null&&bg.post!==base?.id;
    const pool=useLocal?ownZ.filter(z=>z.id!==base?.id):(safeOwn.length?safeOwn:ownZ);
    if(!pool.length)return home;
    // 最寄りの補給のある自軍拠点で立て直す（遠方の本営まで無駄に戻らない）
    return pool.slice().sort((a,b)=>Math.hypot(a.x-m.center.x,a.z-m.center.z)-Math.hypot(b.x-m.center.x,b.z-m.center.z))[0].id;
  };
  const pickGuard=bg=>{
    if(ally&&bg.post!=null&&isOwn(bg.post))return bg.post;
    const m=metrics.get(bg),pool=ownZ;
    if(!pool.length)return home;
    return pool.slice().sort((a,b)=>(threatAt.get(b.id)-threatAt.get(a.id))||Math.hypot(a.x-m.center.x,a.z-m.center.z)-Math.hypot(b.x-m.center.x,b.z-m.center.z))[0].id;
  };
  const assigned=new Set();
  // 本営への切迫した脅威があれば、最も近い1戦闘団を守備に確保
  if(base&&threatAt.get(base.id)>0&&G.type!=='withdraw'){
    const ownAtBase=sit.units.filter(u=>Math.hypot(u.x-base.x,u.z-base.z)<=base.r*2.5).reduce((s,u)=>s+u.power,0);
    if(threatAt.get(base.id)>=Math.max(1,ownAtBase)*c.D.alarm){
      const guardPool=hasForceIntents
        ?c.groups.filter(bg=>{const fi=rawForceIntent(bg);return !fi||!fi.zones?.length||fi.zones.includes(base.id);})
        :c.groups;
      const closest=guardPool.slice().sort((a,b)=>{
        const ma=metrics.get(a),mb=metrics.get(b);
        return Math.hypot(ma.center.x-base.x,ma.center.z-base.z)-Math.hypot(mb.center.x-base.x,mb.center.z-base.z);
      })[0];
      if(closest){closest.role='guard';closest.target=base.id;closest.from=null;assigned.add(closest);}
    }
  }

  const axisAnchor=ax=>{
    if(ax.stage&&zById.has(ax.stage))return zById.get(ax.stage);
    const p=ax.via?.[0];return p?{x:p[0],z:p[1]}:zones[0];
  };
  const axisTarget=(ax,cand)=>{
    if(!cand.length)return null;
    const list=ax.targets|| (ax.target?[ax.target]:[]);
    for(const id of list){const z=cand.find(c=>c.id===id);if(z)return z;}
    const end=ax.via?.length?ax.via[ax.via.length-1]:null;
    const ref=end?{x:end[0],z:end[1]}:axisAnchor(ax);
    return cand.slice().sort((a,b)=>Math.hypot(a.x-ref.x,a.z-ref.z)-Math.hypot(b.x-ref.x,b.z-ref.z))[0];
  };
  const pickAxis=(bg,load,exclude=null)=>{
    const m=metrics.get(bg);
    return axes.filter(a=>a.id!==exclude).slice().sort((a,b)=>{
      const la=load.get(a.id)||0,lb=load.get(b.id)||0;
      if(la!==lb)return la-lb;
      const za=axisAnchor(a),zb=axisAnchor(b);
      return Math.hypot(za.x-m.center.x,za.z-m.center.z)-Math.hypot(zb.x-m.center.x,zb.z-m.center.z);
    })[0];
  };

  if(hasForceIntents){
    if(others.length){
      const attackers=[];
      for(const bg of c.groups){
        if(assigned.has(bg)||bg.restAt!=null)continue;
        const bgG=goalOf(bg);
        const bgNoAttack=bgG.type==='hold'||bgG.type==='withdraw'||bgG.type==='delay'&&(bgG.until==null||t<bgG.until)||
          bgG.notBefore!=null&&t<bgG.notBefore||(!bgG.forceOrdered&&ally&&lead?.units?.length>0&&leadMain==null);
        if(bgNoAttack)continue;
        const bgAllowed=z=>bgG.forceOrdered?true:allowed(z);
        const bgAllowedOthers=others.filter(bgAllowed);
        const bgPrio=(bgG.zones||[]).map(id=>bgAllowedOthers.find(z=>z.id===id)).filter(Boolean);
        const bgCand=bgG.zones?.length?bgPrio:bgAllowedOthers;
        if(!bgCand.length)continue;
        if((bg.role==='main'||bg.role==='sub')&&bg.target&&(bgCand.some(z=>z.id===bg.target)||bg.mopUp)){
          attackers.push(bg);assigned.add(bg);
          continue;
        }
        const m=metrics.get(bg);
        if(!m.canCapture)continue;
        const target=bgPrio.length?bgPrio[0]:(()=>{
          const adj=bgCand.filter(z=>g.next(z.id).some(isOwn));
          const choices=adj.length?adj:bgCand;
          return choices.slice().sort((a,b)=>Math.hypot(a.x-m.center.x,a.z-m.center.z)-Math.hypot(b.x-m.center.x,b.z-m.center.z))[0];
        })();
        if(!target)continue;
        const fromPool=g.next(target.id).filter(isOwn);
        const from=(fromPool.length?fromPool:ownZ.map(z=>z.id)).sort((a,b)=>{
          const za=zById.get(a),zb=zById.get(b);
          return Math.hypot(za.x-m.center.x,za.z-m.center.z)-Math.hypot(zb.x-m.center.x,zb.z-m.center.z);
        })[0]??home;
        bg.role=attackers.length===0?'main':'sub';
        bg.target=target.id;bg.from=from;bg.power0=Math.max(m.power,.1);bg.startedAt=t;bg.wave=brain.waves;
        attackers.push(bg);assigned.add(bg);
        npcLog(c,t,'brain:role',target.id,`BG${bg.id} ${bg.role}/${bg.force||'all'}（波${bg.wave}）`);
      }
      if(attackers.length&&!attackers.some(bg=>bg.role==='main'))attackers[0].role='main';
    }
  }else if(!noAttack&&others.length){
    const allowedOthers=others.filter(allowed);
    const prio=(G.zones||[]).map(id=>allowedOthers.find(z=>z.id===id)).filter(Boolean);
    const cand=G.zones?.length?prio:allowedOthers;
    if(cand.length){
      const n=c.groups.length;
      const wantReserve=axes?0:(n>=3?Math.max(1,Math.round(n*B.reserveShare)):(B.reserveShare>=.3&&!B.subAttack?1:0));
      let attackCap=axes?n:Math.max(1,Math.min(n-wantReserve,Math.round(n*B.attackShare)));
      if(!axes&&B.subAttack&&cand.length>=2&&n>=2&&B.reserveShare<.3)attackCap=Math.max(attackCap,2);
      const attackers=[],usedTargets=new Set();
      if(axes){
        const axisLoad=new Map(axes.map(a=>[a.id,0])),axisGroups=new Map(axes.map(a=>[a.id,[]]));
        // 継続中の攻め戦闘団を維持（軸も極端な偏りがなければ維持）
        for(const bg of c.groups){
          if(assigned.has(bg)||bg.restAt!=null)continue;
          const ax=bg.axis&&axisById.get(bg.axis);
          if((bg.role==='main'||bg.role==='sub')&&ax&&bg.target&&(cand.some(z=>z.id===bg.target)||bg.mopUp)&&attackers.length<attackCap){
            const expected=axisTarget(ax,cand);
            // 占領・掃討の途中は、軸の次の目標が変わっても今の拠点を続ける
            if(!expected||expected.id===bg.target||bg.capturing||bg.mopUp){
              attackers.push(bg);usedTargets.add(bg.target);assigned.add(bg);
              axisLoad.set(ax.id,axisLoad.get(ax.id)+bg.unitIds.size);
              axisGroups.get(ax.id).push(bg);
            }
          }
        }
        // 空いた軸に、出撃可能な戦闘団を中隊数が少ない軸へ優先割り当て
        const pool=c.groups.filter(bg=>!assigned.has(bg)&&bg.restAt==null&&metrics.get(bg).canCapture)
          .sort((a,b)=>metrics.get(b).power*metrics.get(b).supply-metrics.get(a).power*metrics.get(a).supply);
        for(const bg of pool){
          if(attackers.length>=attackCap)break;
          // 既に軸を持っていて、その軸が空（0中隊）または他より多くなければ維持
          const curAx=bg.axis&&axisById.get(bg.axis);
          const minLoad=Math.min(...axisLoad.values());
          const ax=(curAx&&axisLoad.get(curAx.id)<=minLoad)?curAx:pickAxis(bg,axisLoad);
          if(!ax)break;
          const target=axisTarget(ax,cand);if(!target)break;
          const m=metrics.get(bg);
          const from=(ax.stage&&isOwn(ax.stage)&&target.id!==ax.stage)?ax.stage:
            (g.next(target.id).filter(isOwn).sort((a,b)=>{
              const za=zById.get(a),zb=zById.get(b);
              return Math.hypot(za.x-m.center.x,za.z-m.center.z)-Math.hypot(zb.x-m.center.x,zb.z-m.center.z);
            })[0]??home);
          bg.axis=ax.id;
          bg.role=attackers.length===0?'main':'sub';
          bg.target=target.id;bg.from=from;bg.power0=Math.max(m.power,.1);bg.startedAt=t;bg.wave=brain.waves;
          attackers.push(bg);usedTargets.add(target.id);assigned.add(bg);
          axisLoad.set(ax.id,axisLoad.get(ax.id)+bg.unitIds.size);
          axisGroups.get(ax.id).push(bg);
          npcLog(c,t,'brain:role',target.id,`BG${bg.id} ${bg.role}/${ax.id}（波${bg.wave}）`);
        }
        // 0中隊の軸があり、2戦闘団以上抱える軸があれば、最も後方の1戦闘団を空軸へ振り替える
        for(const emptyAx of axes){
          if(axisLoad.get(emptyAx.id)>0)continue;
          const donorAx=axes.filter(a=>axisGroups.get(a.id).length>=2).sort((a,b)=>axisLoad.get(b.id)-axisLoad.get(a.id))[0];
          if(!donorAx)break;
          const donorList=axisGroups.get(donorAx.id);
          const bg=donorList.pop();
          const target=axisTarget(emptyAx,cand);if(!target)continue;
          const m=metrics.get(bg);
          bg.axis=emptyAx.id;bg.target=target.id;
          bg.from=(emptyAx.stage&&isOwn(emptyAx.stage)&&target.id!==emptyAx.stage)?emptyAx.stage:(g.next(target.id).filter(isOwn)[0]??home);
          bg.power0=Math.max(m.power,.1);bg.startedAt=t;
          axisLoad.set(donorAx.id,axisLoad.get(donorAx.id)-bg.unitIds.size);
          axisLoad.set(emptyAx.id,axisLoad.get(emptyAx.id)+bg.unitIds.size);
          axisGroups.get(emptyAx.id).push(bg);
          npcLog(c,t,'brain:role',target.id,`BG${bg.id} ${bg.role}/${emptyAx.id}（空軸へ振替）`);
        }
      }else{
        // 継続中の攻め戦闘団を維持（コロコロ目標を変えない）
        for(const bg of c.groups){
          if(assigned.has(bg)||bg.restAt!=null)continue;
          if((bg.role==='main'||bg.role==='sub')&&bg.target&&(cand.some(z=>z.id===bg.target)||bg.mopUp)&&attackers.length<attackCap){
            attackers.push(bg);usedTargets.add(bg.target);assigned.add(bg);
          }
        }
        // 空いた攻め枠に、出撃可能な戦闘団を兵力・補給が高い順に割り当て
        const pool=c.groups.filter(bg=>!assigned.has(bg)&&bg.restAt==null&&metrics.get(bg).canCapture)
          .sort((a,b)=>metrics.get(b).power*metrics.get(b).supply-metrics.get(a).power*metrics.get(a).supply);
        const pickTarget=bg=>{
          const m=metrics.get(bg),unused=cand.filter(z=>!usedTargets.has(z.id));
          const list=unused.length?unused:cand;
          const adj=list.filter(z=>g.next(z.id).some(isOwn));
          const choices=adj.length?adj:list;
          return choices.slice().sort((a,b)=>{
            const ia=prio.indexOf(a),ib=prio.indexOf(b);
            const da=Math.hypot(a.x-m.center.x,a.z-m.center.z)+(ia>=0?ia*4:0);
            const db=Math.hypot(b.x-m.center.x,b.z-m.center.z)+(ib>=0?ib*4:0);
            return da-db;
          })[0];
        };
        for(const bg of pool){
          if(attackers.length>=attackCap)break;
          const target=pickTarget(bg);if(!target)break;
          const m=metrics.get(bg);
          const from=g.next(target.id).filter(isOwn).sort((a,b)=>{
            const za=zById.get(a),zb=zById.get(b);
            return Math.hypot(za.x-m.center.x,za.z-m.center.z)-Math.hypot(zb.x-m.center.x,zb.z-m.center.z);
          })[0]??home;
          bg.role=attackers.length===0?'main':'sub';
          bg.target=target.id;bg.from=from;bg.power0=Math.max(m.power,.1);bg.startedAt=t;bg.wave=brain.waves;
          attackers.push(bg);usedTargets.add(target.id);assigned.add(bg);
          npcLog(c,t,'brain:role',target.id,`BG${bg.id} ${bg.role}（波${bg.wave}）`);
        }
      }
      // 主攻が交代したとき、残った助攻の1つを主攻へ昇格
      if(attackers.length&&!attackers.some(bg=>bg.role==='main'))attackers[0].role='main';
    }
  }
  // 残りは予備または守備へ（軸作戦で攻撃目標が空の待機時は、各軸の起点へ分散展開）
  const stageLoad=axes?new Map(axes.map(a=>[a.id,0])):null;
  if(axes){
    for(const bg of c.groups)if(assigned.has(bg)&&bg.axis&&stageLoad.has(bg.axis))stageLoad.set(bg.axis,stageLoad.get(bg.axis)+bg.unitIds.size);
  }
  for(const bg of c.groups){
    if(assigned.has(bg))continue;
    const bgG=hasForceIntents?goalOf(bg):G;
    if(bgG.type==='withdraw'){
      bg.role='guard';bg.target=(bgG.zones||[]).find(id=>zById.has(id))??home;bg.from=null;
    }else if(hasForceIntents&&bg.restAt==null&&bgG.zones?.length){
      const ownGoal=bgG.zones.filter(isOwn);
      if(ownGoal.length){
        const m=metrics.get(bg);
        bg.target=ownGoal.slice().sort((a,b)=>{
          const za=zById.get(a),zb=zById.get(b);
          return Math.hypot(za.x-m.center.x,za.z-m.center.z)-Math.hypot(zb.x-m.center.x,zb.z-m.center.z);
        })[0];
      }else bg.target=pickGuard(bg);
      bg.role='guard';bg.from=null;
    }else if(axes&&bg.restAt==null){
      const curAx=bg.axis&&axisById.get(bg.axis);
      const minLoad=Math.min(...stageLoad.values());
      const ax=(curAx&&stageLoad.get(curAx.id)<=minLoad)?curAx:pickAxis(bg,stageLoad);
      if(ax){bg.axis=ax.id;stageLoad.set(ax.id,stageLoad.get(ax.id)+bg.unitIds.size);}
      bg.role='guard';
      bg.target=(ax?.stage&&isOwn(ax.stage))?ax.stage:pickGuard(bg);
      bg.from=null;
    }else if(bg.restAt!=null&&bg.role==='guard'&&bg.target&&isOwn(bg.target)){
      // 目標確保後の立て直し中は、取ったその拠点を守備したまま休む
      bg.from=null;
    }else if(bg.restAt!=null||(!hasForceIntents&&!noAttack&&c.groups.some(x=>x.role==='main'))){
      bg.role='reserve';bg.target=pickSafe(bg);bg.from=null;
    }else{
      bg.role='guard';bg.target=pickGuard(bg);bg.from=null;
    }
  }
  // 各戦闘団指揮官へ目標を渡す
  for(const bg of c.groups){
    const cmd=bg.commander;if(cmd===c)continue;
    const bgG=hasForceIntents?goalOf(bg):G;
    const fo=bgG.forceOrdered?{forceOrdered:true}:{};
    const ax=axes&&bg.axis?axisById.get(bg.axis):null;
    const noBase=(!!axes||(ally&&bg.role==='guard'&&bg.post!=null&&bg.target===bg.post)||!!bgG.forceOrdered)&&bg.target!==base?.id;
    const intentVia=bgG.via?.length&&(!bgG.zones?.length||bg.target===bgG.zones.at(-1))?bgG.via:null;
    const axisVia=intentVia||(ax?.via?.length&&bg.target!==ax.stage?ax.via:null);
    if(bgG.type==='withdraw')cmd.groupGoal={type:'withdraw',zones:bgG.zones||[bg.target],...fo};
    // 占領したが中に敵が残る拠点は、その拠点に留まって守りの形で掃討する
    else if(bg.mopUp)cmd.groupGoal={type:'hold',local:true,zones:[bg.target],style:'firm',...(noBase?{noBaseGuard:true}:{}),...fo};
    else if(bg.role==='main'||bg.role==='sub')cmd.groupGoal={type:'seize',ordered:true,local:true,zones:[bg.target],from:bg.from,...(noBase?{noBaseGuard:true}:{}),...(axisVia?{...(ax?{axisId:ax.id}:{}),axisVia}:{}),...fo};
    else if(bg.role==='reserve')cmd.groupGoal={type:'hold',local:true,reserveOnly:true,zones:[bg.target],style:'firm',...(noBase?{noBaseGuard:true}:{}),...fo};
    else cmd.groupGoal={type:'hold',local:true,zones:[bg.target],style:bg.restAt!=null?'firm':(bgG.style||c.D.defense),...(noBase?{noBaseGuard:true}:{}),...fo};
  }
}
function npcGroundMergePlans(c,plans){
  const tasks=plans.flatMap(p=>p.plan.tasks);
  c.unit.clear();
  for(const p of plans)for(const [id,m] of p.cmd.unit)c.unit.set(id,m);
  const main=plans.find(p=>p.bg.role==='main')?.plan.main??plans.find(p=>p.plan.main)?.plan.main??null;
  const posture=plans.some(p=>p.plan.posture==='attack')?'attack':plans[0]?.plan.posture??'defend';
  c.posture=posture;
  const own=plans.reduce((s,p)=>s+(p.plan.own||0),0),foe=plans[0]?.plan.foe??0,ratio=plans[0]?.plan.ratio??1,info=plans[0]?.plan.info??1;
  return c.plan={time:gameSec,posture,ratio,info,own,foe,main,lead:plans[0]?.plan.lead??null,tasks,
    groups:c.groups.map(bg=>({id:bg.id,role:bg.role,target:bg.target,wave:bg.wave,units:[...bg.unitIds]}))};
}
function npcGroundGroupStep(c){
  const fixed=c.allyOnly&&c.cfg.fixedHold&&(groundScriptIntent(c.team)||c.cfg?.intent)?.type==='hold';
  if(fixed){
    const sit=npcGroundSituation(c),plan=npcGroundFixedHold(c,sit);
    const groups=plan.tasks.map(k=>({id:k.key,unitIds:new Set(k.units.map(u=>u.id)),target:k.zone,plan:{tasks:[k]}}));
    npcIssuing=true;try{npcGroundPatrolGroups(c,sit,groups);npcGroundApply(c,sit,plan);}finally{npcIssuing=false;}
    return;
  }
  npcGroundSyncGroups(c);
  if(c.groups.length<=1&&(!c.groups[0]||c.groups[0].commander===c)){
    const sit=npcGroundSituation(c),start=performance.now(),plan=npcThink(c,sit),ms=performance.now()-start,m=npcGroundState.timings;
    m.count++;m.total+=ms;m.max=Math.max(m.max,ms);npcAllyCommunicate(npcGroundState,c,sit,plan);
    npcIssuing=true;
    try{
      npcGroundPatrolGroups(c,sit,c.groups.map(bg=>({...bg,plan})));
      npcGroundApply(c,sit,plan);
    }finally{npcIssuing=false;}
    return;
  }
  const fullSit=npcGroundSituation(c),start=performance.now();
  npcGroundBrainThink(c,fullSit);
  const plans=[];
  for(const bg of c.groups){
    const cmd=bg.commander,sit=npcGroundSituation(cmd),plan=npcThink(cmd,sit);
    plans.push({bg,cmd,sit,plan});
  }
  const ms=performance.now()-start,m=npcGroundState.timings;
  m.count++;m.total+=ms;m.max=Math.max(m.max,ms);
  const merged=npcGroundMergePlans(c,plans);
  npcAllyCommunicate(npcGroundState,c,fullSit,merged);
  npcIssuing=true;
  try{
    npcGroundPatrolGroups(c,fullSit,plans.map(({bg,plan})=>({...bg,plan})));
    for(const {cmd,sit,plan} of plans)npcGroundApply(cmd,sit,plan);
  }
  finally{npcIssuing=false;}
}
function npcGroundStep(){
  if(!op.ground||op.groundDrill||!op.npc)return;
  if(!npcGroundState||npcGroundState.sites!==groundSites)npcGroundInit();
  npcGroundAutoSync();
  for(const f of fleets){
    if(!f.groundWasNpcCruise||!npcGroundControlled(f))continue;
    if(!groundWasFlying(f))f.groundWasNpcCruise=false;
    // 交戦中の巡航は射撃側が引き継ぎ、交戦が終わってから着陸する。
    else if(f.order?.type!=='move'&&!(f.stance==='engage'&&f.fireTarget?.alive))groundWasToggle(f);
  }
  if(npcGroundLiftActive()){npcIssuing=true;try{npcGroundLiftWatch();}finally{npcIssuing=false;}}
  npcGroundHoldStep();
  for(const f of npcGroundState.synced)if(!npcGroundFree(f)||!npcGroundActive(f.team)){f.syncSpeed=null;npcGroundState.synced.delete(f);}
  for(const c of npcGroundState.commanders.values()){
    if(gameSec+1e-8<c.nextThink)continue;c.nextThink=gameSec+c.L.think;
    for(const f of fleets)if(f.team===c.team&&!f.groundConvoy&&(!c.allyOnly||f.ally)&&(!c.debugAuto||!f.ally)&&!npcAutoPlayerUnit(f)&&npcGroundInCommand(c,f))f.stance='engage';
    npcGroundGroupStep(c);
  }
}
function npcDebug(){
  if(!op.ground||op.groundDrill||!op.npc||!npcGroundState||npcGroundState.sites!==groundSites)return {};
  return Object.fromEntries([...npcGroundState.commanders].map(([team,c])=>[team,{posture:c.posture,ratio:c.plan?.ratio??null,plan:c.plan,log:c.log.slice(),
    ...(c.groups?{groups:c.groups.map(bg=>({id:bg.id,role:bg.role,target:bg.target,wave:bg.wave,units:[...bg.unitIds]}))}:{})}]));
}

// 明示した演習だけで使う。既存作戦の入力・命令・規範には影響させない。
function npcGroundLiftActive(){return op.npcLift===true;}
function npcGroundLiftState(){
  const s=npcGroundState;
  if(!s.lift)s.lift={terrain:null,coasts:[],ports:new Map(),gaps:[],sea:[],boats:new Map(),trucks:new Map(),crossing:new Map(),works:new Map(),cooldown:new Map(),portOrder:new Map(),routes:new Map(),offshore:[]};
  return s.lift;
}
function npcGroundLiftUnit(f){
  const state=npcGroundLiftState(),boats=state.boats,trip=boats.get(f.id);
  const waiting=[...boats.values()].some(t=>t.crew?.includes(f.id)&&['land','done'].includes(t.phase)&&[...npcGroundState.commanders.values()].some(c=>c.plan?.tasks.some(k=>k.key===t.key&&k.stage==='assemble')));
  const trucking=state.trucks.get(f.id),riding=f.embarked&&state.trucks.get(f.embarked.id)?.passenger===f.id;
  const busy=!!(waiting||trip&&['sail','land'].includes(trip.phase)||trucking||f.embarked||f.groundBuilding||f.groundUnloading||['board','bridge'].includes(f.order?.type)||state.crossing.has(f.id));
  // 輸送中の占領担当は、降車後に占領できる隊として任務の計画に残す。
  const onFoot=riding?{...f,embarked:null}:null;
  return {can:f.groundKind==='engineer'?'bridge':groundLandingShip(f)?'ferry':f.groundKind==='supply'?'supply':null,
    ...(groundLandingShip(f)?{lift:groundLandingRules().capacity}:{}),busy,
    ...(onFoot?{canHold:groundCanCapture(onFoot),canPair:groundCaptureCounts(onFoot)}:{}),
    ...(busy?{free:false}:{})};
}
function npcGroundSegmentDistance(x,y,a,b){
  const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1)));
  return Math.hypot(x-a.x-dx*t,y-a.y-dy*t);
}
function npcGroundSegmentsCross(a,b,p,q){
  const cross=(u,v,w)=>(v.x-u.x)*(w.y-u.y)-(v.y-u.y)*(w.x-u.x);
  return cross(a,b,p)*cross(a,b,q)<=0&&cross(p,q,a)*cross(p,q,b)<=0&&
    Math.max(a.x,b.x)>=Math.min(p.x,q.x)&&Math.max(p.x,q.x)>=Math.min(a.x,b.x)&&Math.max(a.y,b.y)>=Math.min(p.y,q.y)&&Math.max(p.y,q.y)>=Math.min(a.y,b.y);
}
function npcGroundLiftLinks(){
  const s=npcGroundLiftState(),d=groundData(),cell=d.meta.cellKm;
  if(s.terrain!==d||s.sites!==groundSites){
    s.terrain=d;s.sites=groundSites;s.coasts=[];s.offshore=[];s.ports=new Map();s.portOrder=new Map();s.gaps=[];s.sea=[];
    for(let row=0;row<d.terrain.rows;row++)for(let col=0;col<d.terrain.cols;col++){
      const x=(col+.5)*cell,y=(row+.5)*cell,water=groundPoint(x,y),land=groundCoastCells({pos:water},'vehicle');
      if(land.length)s.coasts.push({water,land});else if(groundPass(x,y,'sea'))s.offshore.push(water);
    }
    for(const z of groundSites){
      const ports=s.coasts.map(p=>({...p,distance:Math.min(...p.land.map(q=>groundDistanceTo({pos:q},z)/GROUND_SCALE))})).filter(p=>p.distance<=6+1e-8).sort((a,b)=>a.distance-b.distance);
      if(ports.length)s.ports.set(z.id,ports);
    }
    const candidates=new Map();
    for(const r of d.water.rivers){
      const points=[];
      for(let i=1;i<r.points.length;i++){
        const a=r.points[i-1],b=r.points[i],n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/Math.min(cell,.1));
        for(let j=0;j<=n;j++){
          const p=groundBridgeTerrain(a[0]+(b[0]-a[0])*j/n,a[1]+(b[1]-a[1])*j/n);
          if(!p.reason&&p.river===r.id&&![...d.objects.bridges,...d.objects.fords].some(v=>v.river===r.id&&Math.hypot(p.x-v.x,p.y-v.y)<.9))points.push(p);
        }
      }
      candidates.set(r.id,points);
    }
    for(let i=0;i<groundSites.length;i++)for(let j=i+1;j<groundSites.length;j++){
      const a=groundSites[i],b=groundSites[j];
      if(s.ports.has(a.id)&&s.ports.has(b.id)){
        const pa=s.ports.get(a.id)[0],pb=s.ports.get(b.id)[0],path=groundPath(pa.water,pb.water,'sea');
        if(path)s.sea.push({a:a.id,b:b.id,way:'sea',open:true,len:Math.hypot(a.x-b.x,a.y-b.y)});
      }
      let best=null,distance=Infinity;
      for(const r of d.water.rivers){
        if(!r.points.slice(1).some((p,k)=>npcGroundSegmentsCross(a,b,{x:r.points[k][0],y:r.points[k][1]},{x:p[0],y:p[1]})))continue;
        for(const p of candidates.get(r.id)){
          const v=npcGroundSegmentDistance(p.x,p.y,a,b);if(v<distance){distance=v;best=p;}
        }
      }
      if(best){
        // 頭へは拠点間の距離を渡す。既存の浅瀬を通る現在の迂回長を、未開通の橋の長さにしない。
        s.gaps.push({a:a.id,b:b.id,way:'gap',open:false,len:Math.hypot(a.x-b.x,a.y-b.y),bridge:best});
      }
    }
  }
  for(const l of s.gaps){
    l.open=groundBuiltBridgeAt(l.bridge.x,l.bridge.y,l.bridge.river);
    if(l.open&&l.revision!==groundBridgeRevision){const a=groundSites.find(z=>z.id===l.a),b=groundSites.find(z=>z.id===l.b),path=groundPath(a.pos,b.pos,'vehicle');l.openLength=path?path.L/GROUND_SCALE:Infinity;l.revision=groundBridgeRevision;}
    l.len=l.open?l.openLength:Math.hypot(groundSites.find(z=>z.id===l.a).x-groundSites.find(z=>z.id===l.b).x,groundSites.find(z=>z.id===l.a).y-groundSites.find(z=>z.id===l.b).y);
  }
  return [...s.gaps,...s.sea];
}
function npcGroundLiftLink(k){return npcGroundLiftLinks().find(l=>l.way===(k.type==='bridge'?'gap':k.via)&&k.link?.includes(l.a)&&k.link?.includes(l.b));}
function npcGroundLiftMove(f,dest,via){
  if(!dest||!f?.alive||f.embarked||f.groundSupplyRetreat||npcAutoPlayerUnit(f))return false;
  const last=npcGroundState.last.get(f.id),routes=npcGroundLiftState().routes,route=via===undefined?null:via.map(p=>p.x.toFixed(3)+','+p.z.toFixed(3)).join(';');
  if(route!==null&&routes.get(f.id)!==route||!last||last.distanceTo(dest)>.05*GROUND_SCALE||!f.order&&f.pos.distanceTo(dest)>.05*GROUND_SCALE||f.order&&f.order.type!=='move'){
    order(f,{type:'move',dest:dest.clone(),...(via?.length?{via:via.map(p=>p.clone())}:{})});
    npcGroundState.last.set(f.id,dest.clone());if(route!==null)routes.set(f.id,route);
  }
  return !!f.order||f.pos.distanceTo(dest)<=.05*GROUND_SCALE;
}
// 見えている接触だけから危険円を作る。視界外の現在位置・兵科・射程を読まない。
function npcGroundLiftThreats(team){
  return fleets.filter(f=>npcGroundVisibleEnemy(team,f)).map(f=>({f,pos:f.pos.clone(),range:Math.max(groundFireRanges(f).direct||0,groundFireRanges(f).ground||0)}));
}
function npcGroundLiftDanger(pos,threats,beach=false){
  return threats.some(t=>groundDistanceTo({pos},t)<=t.range||(beach&&groundDistanceTo({pos},t)<=groundData().meta.cellKm*GROUND_SCALE));
}
function npcGroundLiftSafePath(ship,dest,threats){
  const safe=p=>threats.every(t=>groundDistanceTo({pos:p},t)>t.range||groundDistanceTo(ship,t)<=t.range&&groundDistanceTo({pos:p},t)>groundDistanceTo(ship,t)+1e-6),path=groundPath(ship.pos,dest,'sea');
  if(!path)return null;
  const line=(a,b)=>{const n=Math.max(1,Math.ceil(a.distanceTo(b)/(groundData().meta.cellKm*GROUND_SCALE/2)));for(let i=1;i<=n;i++)if(!safe(a.clone().lerp(b,i/n)))return false;return true;};
  if(path.points.slice(1).every((p,i)=>line(path.points[i],p)))return path.points.slice(1,-1);
  // 海のセルを安全円の外だけで探索し、全経由点を通常の移動へ渡す。
  const d=groundData(),cell=d.meta.cellKm,cols=d.terrain.cols,rows=d.terrain.rows;
  const index=p=>Math.floor(groundMapY(p.z)/cell)*cols+Math.floor(groundMapX(p.x)/cell),point=i=>groundPoint((i%cols+.5)*cell,(Math.floor(i/cols)+.5)*cell);
  const start=index(ship.pos),end=index(dest),queue=[start],prev=new Map([[start,null]]);
  for(let at=0;at<queue.length&&!prev.has(end);at++){
    const i=queue[at],x=i%cols,y=Math.floor(i/cols);
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
      const xx=x+dx,yy=y+dy,j=yy*cols+xx;if(xx<0||xx>=cols||yy<0||yy>=rows||prev.has(j))continue;
      const p=point(j);if(!groundPass((xx+.5)*cell,(yy+.5)*cell,'sea')||!safe(p)||!line(i===start?ship.pos:point(i),p))continue;
      prev.set(j,i);queue.push(j);
    }
  }
  if(!prev.has(end))return null;
  const via=[];for(let i=end;i!==start;i=prev.get(i))via.unshift(point(i));
  return via;
}
function npcGroundLiftPort(ship,zone,threats){
  const s=npcGroundLiftState(),z=groundSites.find(z=>z.id===zone);if(!z)return null;
  // 遠回りの浜も地上経路で同じ目標へ到達できるものだけを使う。
  if(!s.portOrder.has(zone))s.portOrder.set(zone,s.coasts.map(p=>({...p,distance:Math.min(...p.land.map(q=>groundDistanceTo({pos:q},z)))})).sort((a,b)=>a.distance-b.distance));
  const ports=s.portOrder.get(zone);
  for(const p of ports){
    if(p.land.some(q=>npcGroundLiftDanger(q,threats,true))||npcGroundLiftDanger(p.water,threats))continue;
    if(p.pathRevision!==groundBridgeRevision){p.reachable=p.land.some(q=>groundPath(q,z.pos,'vehicle'));p.pathRevision=groundBridgeRevision;}
    if(!p.reachable)continue;
    const via=npcGroundLiftSafePath(ship,p.water,threats);if(via)return {...p,via};
  }
  return null;
}
function npcGroundLiftOffshore(ship,threats){
  const s=npcGroundLiftState(),points=s.offshore.filter(pos=>!npcGroundLiftDanger(pos,threats));
  if(ship.order?.type==='move'&&!npcGroundLiftDanger(ship.order.dest,threats)&&!groundCoastCells({pos:ship.order.dest}).length)return true;
  points.sort((a,b)=>ship.pos.distanceToSquared(a)-ship.pos.distanceToSquared(b));
  for(const p of points){const via=npcGroundLiftSafePath(ship,p,threats);if(via)return npcGroundLiftMove(ship,p,via);}
  return false;
}
function npcGroundLiftWatch(){
  const s=npcGroundLiftState();npcGroundLiftLinks();
  for(const [id,work] of s.works){
    const f=fleets.find(f=>f.id===id);
    if(work.bridge.complete){
      for(const member of work.members){const u=fleets.find(f=>f.id===member);if(u?.alive&&!u.embarked){s.crossing.set(u.id,work.far.clone());npcGroundLiftMove(u,work.far);}}
      s.works.delete(id);
    }else if(!f?.alive||f.order?.bridge!==work.bridge)s.works.delete(id);
  }
  for(const [id,p] of s.crossing){const f=fleets.find(f=>f.id===id);if(!f?.alive||f.embarked||f.pos.distanceTo(p)<.1*GROUND_SCALE||f.groundRout){s.crossing.delete(id);npcGroundState.last.delete(id);}}
  for(const ship of fleets.filter(f=>f.alive&&groundLandingShip(f)&&npcGroundActive(f.team)&&!npcAutoPlayerUnit(f))){
    const trip=s.boats.get(ship.id),threats=npcGroundLiftThreats(ship.team);
    if(ship.groundUnloading&&groundCoastCells(ship,'vehicle').some(p=>npcGroundLiftDanger(p,threats,true))){order(ship,{type:'move',dest:ship.pos.clone()});npcGroundLiftOffshore(ship,threats);if(trip){trip.phase='sail';trip.port=null;}}
    // 危険な浜からの退避は通常の移動を継続。経由点の全探索は判断時に行う。
  }
}
function npcGroundLiftOrders(c,sit,plan,blocking=new Set()){
  const s=npcGroundLiftState(),handled=new Set(),tasks=new Map();npcGroundLiftLinks();
  for(const k of plan.tasks)for(const x of k.units)tasks.set(x.id,k);
  const ours=f=>f?.team===c.team&&(!c.unitIds||c.unitIds.has(f.id))&&!npcAutoPlayerUnit(f)&&!blocking.has(f.id),threats=npcGroundLiftThreats(c.team);
  for(const [id,p] of s.crossing){const f=fleets.find(f=>f.id===id);if(ours(f)){handled.add(id);npcGroundLiftMove(f,p);}}
  // 任務が消えたら建設を中止する。搭載した隊は安全な味方の浜へ戻して降ろす。
  for(const f of fleets.filter(ours)){
    const k=tasks.get(f.id);
    if(f.order?.type==='bridge'&&k?.type!=='bridge'){order(f,{type:'move',dest:f.pos.clone()});s.works.delete(f.id);}
    if(f.order?.type==='board'&&(!k||tasks.get(f.order.target.id)!==k)){order(f,{type:'move',dest:f.pos.clone()});}
  }
  for(const k of plan.tasks.filter(k=>k.type==='bridge')){
    const link=npcGroundLiftLink(k);if(!link||link.open)continue;
    const units=k.units.map(x=>fleets.find(f=>f.id===x.id)).filter(f=>ours(f)&&f.alive),worker=units.find(f=>f.groundKind==='engineer');if(!worker)continue;
    const banks=link.bridge.banks.map(p=>({p,path:groundPath(worker.pos,p,groundMoveKind(worker))})).filter(b=>b.path).sort((a,b)=>a.path.L-b.path.L),near=banks[0]?.p;if(!near)continue;
    const far=link.bridge.banks.find(p=>p!==near),guard=units.filter(f=>f!==worker);
    for(const f of guard){handled.add(f.id);npcGroundLiftMove(f,near);}
    handled.add(worker.id);
    const enemy=threats.some(t=>groundDistanceTo(t,{pos:link.bridge.pos})<=groundEngineeringRules().workRange);
    const ready=guard.length>0&&guard.some(f=>groundDistanceTo(f,{pos:near})<=groundEngineeringRules().workRange);
    if(!enemy&&ready&&npcGroundFree(worker)){
      const bridge=groundBridgeCommand([worker],link.bridge.pos);
      if(bridge){s.works.set(worker.id,{bridge,far,members:[worker.id,...guard.map(f=>f.id)]});if(groundScriptState?.op===op)groundScriptState.flags.npcBridgeStarted=true;}
    }
  }
  for(const k of plan.tasks.filter(k=>k.via==='gap'&&k.blocked)){
    const link=npcGroundLiftLink(k),work=[...s.works.values()].find(w=>w.bridge.river===link?.bridge.river);
    if(!link)continue;
    for(const x of k.units){const f=fleets.find(f=>f.id===x.id);if(!ours(f)||!npcGroundFree(f))continue;
      const near=work?link.bridge.banks.find(p=>!p.equals(work.far)):link.bridge.banks.slice().sort((a,b)=>f.pos.distanceTo(a)-f.pos.distanceTo(b))[0];
      handled.add(f.id);npcGroundLiftMove(f,near);
    }
  }
  for(const ship of fleets.filter(f=>ours(f)&&f.alive&&groundLandingShip(f))){
    const previous=s.boats.get(ship.id);
    const k=tasks.get(ship.id),loadedSupport=groundPassengers(ship).length&&['seize','cut'].includes(k?.type)&&npcGroundLiftLinks().some(l=>l.way==='sea'&&[l.a,l.b].includes(k.from)&&[l.a,l.b].includes(k.zone)),sea=k?.via==='sea'||!!loadedSupport||previous?.key===k?.key&&['sail','land','done'].includes(previous.phase),mains=sea?k.units.filter(x=>x.as==='main').map(x=>fleets.find(f=>f.id===x.id)).filter(f=>ours(f)&&f.alive):[];
    if(!sea&&!s.boats.has(ship.id))continue;
    // 初期搭載の支援艦も、割り当てられた主攻の同じ目標へ海から運ぶ。
    const existing=s.boats.get(ship.id);if(existing?.key===k?.key&&existing.phase==='done'){handled.add(ship.id);if(k.stage==='assemble')for(const id of existing.delivered||[]){const f=fleets.find(f=>f.id===id);if(f?.alive&&tasks.get(id)===k){handled.add(id);}}continue;}
    handled.add(ship.id);
    const from=sea?k.from:groundSites.filter(z=>z.owner===c.team&&s.ports.has(z.id)).sort((a,b)=>ship.pos.distanceTo(a.pos)-ship.pos.distanceTo(b.pos))[0]?.id;
    if(!from)continue;
    let trip=s.boats.get(ship.id);
    const key=sea?k.key:'return:'+from;
    if(!trip||trip.key!==key){trip={key,phase:'assemble',from,to:sea?k.zone:from,port:null};s.boats.set(ship.id,trip);npcGroundState.last.delete(ship.id);}
    const aboard=groundPassengers(ship);
    // 初期搭載も、この艦の上陸任務に所属させる。free:false / busy:true のまま次の判断に渡す。
    if(sea&&aboard.length){trip.crew=aboard.map(f=>f.id);for(const f of aboard){const m=c.unit.get(f.id);if(m){m.task=k.key;m.as='main';}if(!k.units.some(x=>x.id===f.id))k.units.push({id:f.id,as:'main'});handled.add(f.id);}if(trip.phase==='assemble'&&!(ship.groundBoarders||[]).length)trip.phase='sail';}
    if(trip.phase==='assemble'){
      if(!trip.port)trip.port=npcGroundLiftPort(ship,from,threats);if(!trip.port)continue;
      npcGroundLiftMove(ship,trip.port.water,trip.port.via);
      for(const f of mains)if(!f.embarked&&!s.crossing.has(f.id)){handled.add(f.id);if(npcGroundFree(f))npcGroundLiftMove(f,trip.port.land[0]);}
      if(ship.pos.distanceTo(trip.port.water)>.1*GROUND_SCALE)continue;
      if(!sea){if(aboard.length&&!ship.groundUnloading)groundLandCommand([ship]);if(!aboard.length)s.boats.delete(ship.id);continue;}
      if(k.stage==='assemble')continue;
      for(const f of mains){if(s.crossing.has(f.id))continue;handled.add(f.id);if(!f.embarked&&npcGroundFree(f))groundBoardCommand([f],ship);}
      if(mains.length&&mains.every(f=>f.embarked===ship)){trip.phase='sail';trip.port=null;}
    }
    if(trip.phase==='sail'){
      const threatKey=threats.map(t=>[t.f.id,t.pos.x.toFixed(1),t.pos.z.toFixed(1),t.range].join(':')).join('|');
      if(trip.threatKey!==threatKey){if(trip.port){const via=npcGroundLiftSafePath(ship,trip.port.water,threats);if(via)trip.port.via=via;else trip.port=null;}s.routes.delete(ship.id);trip.threatKey=threatKey;}
      if(trip.port&&trip.port.zone!==trip.to)trip.port=null;
      if(trip.port&&(trip.port.land.some(p=>npcGroundLiftDanger(p,threats,true))||npcGroundLiftDanger(trip.port.water,threats)))trip.port=null;
      if(!trip.port){const port=npcGroundLiftPort(ship,trip.to,threats);if(port)trip.port={...port,zone:trip.to};}
      if(!trip.port){npcGroundLiftOffshore(ship,threats);continue;}
      npcGroundLiftMove(ship,trip.port.water,trip.port.via);
      if(ship.pos.distanceTo(trip.port.water)<=.1*GROUND_SCALE&&groundPassengers(ship).length&&!ship.groundUnloading){if(groundLandCommand([ship]))trip.phase='land';}
    }
    if(trip.phase==='land'){
      for(const f of mains)if(f.embarked)handled.add(f.id);
      if(!groundPassengers(ship).length){trip.phase='done';trip.delivered=trip.crew||[];}
    }
    if(sea&&['land','done'].includes(trip.phase)&&k.stage==='assemble')for(const id of trip.crew||[])handled.add(id);
    // 同じ任務で降りた隊を出発の浜へ呼び戻さない。任務が変わるまで完了を保持。
    if(trip.phase==='done'&&!sea)s.boats.delete(ship.id);
  }
  // 同じ任務の歩兵を空いた輸送車へ。既存の搭乗・降車コマンドで予約と中止も処理する。
  for(const [id,ride] of s.trucks){
    const truck=fleets.find(f=>f.id===id),f=fleets.find(f=>f.id===ride.passenger);if(!ours(truck))continue;
    if(!truck.alive||!f?.alive){s.trucks.delete(id);continue;}
    handled.add(truck.id);handled.add(f.id);
    if(!tasks.has(f.id)||tasks.get(f.id)!==tasks.get(truck.id)){
      if(truck.groundPassenger){if(groundUnloadCommand([truck]))s.cooldown.set(f.id,gameSec+30);}else if(f.order?.type==='board')order(f,{type:'move',dest:f.pos.clone()});
      s.trucks.delete(id);continue;
    }
    if(f.embarked===truck){
      if(npcGroundLiftDanger(truck.pos,threats)||truck.pos.distanceTo(ride.dest)<=.2*GROUND_SCALE){if(groundUnloadCommand([truck])){s.trucks.delete(id);s.cooldown.set(f.id,gameSec+30);}}
      else npcGroundLiftMove(truck,ride.dest);
    }
  }
  for(const k of plan.tasks){
    const group=k.units.map(x=>({x,f:fleets.find(f=>f.id===x.id)})).filter(({f})=>ours(f)&&f.alive);
    if(k.via!=='sea'&&!k.blocked&&k.type!=='bridge')for(const {f,x} of group){
      if(handled.has(f.id)||gameSec<(s.cooldown.get(f.id)||0)||!groundBoardable(f)||!npcGroundFree(f))continue;
      const dest=npcGroundDestination(c,sit,k,x,k.units.indexOf(x),k.units.length);if(!dest||f.pos.distanceTo(dest)<6*GROUND_SCALE)continue;
      const truck=group.map(a=>a.f).filter(t=>t.groundKind==='apc'&&npcGroundFree(t)&&!handled.has(t.id)&&!groundPassengers(t).length&&!t.groundBoarder).sort((a,b)=>f.pos.distanceTo(a.pos)-f.pos.distanceTo(b.pos))[0];
      if(!truck)continue;
      const path=groundPath(truck.pos,dest,groundMoveKind(truck));if(!path||path.L<6*GROUND_SCALE)continue;
      // 危険円に入る直前の経路点で降ろす。全経路が安全なら通常の集結地点まで。
      let stop=truck.pos.clone(),blocked=false;for(let i=1;i<path.points.length&&!blocked;i++){const a=path.points[i-1],b=path.points[i],n=Math.max(1,Math.ceil(a.distanceTo(b)/(groundData().meta.cellKm*GROUND_SCALE/2)));for(let j=1;j<=n;j++){const p=a.clone().lerp(b,j/n);if(npcGroundLiftDanger(p,threats)){blocked=true;break;}stop=p;}}
      const remaining=groundPath(truck.pos,stop,groundMoveKind(truck));if(!remaining||remaining.L<6*GROUND_SCALE)continue;
      if(groundBoardCommand([f],truck)){handled.add(f.id);handled.add(truck.id);s.trucks.set(truck.id,{passenger:f.id,dest:stop.clone()});}
    }
    for(const {f,x} of group)if(f.groundKind==='supply'&&(x.as==='supply'||x.as==='support')&&!handled.has(f.id)&&npcGroundFree(f)){
      const fraction=t=>(t.groundSupply??groundSupplyUnitMax(t))/groundSupplyUnitMax(t);
      const candidates=group.filter(a=>a.x.as==='main'&&groundSupplyCanGive(f,a.f)).map(a=>a.f).sort((a,b)=>fraction(a)-fraction(b));
      if(!candidates.length)continue;
      let main=null,dest=null;
      for(const candidate of candidates){main=candidate;
      const z=sit.zones.find(z=>z.id===k.zone),home=sit.zones.find(z=>z.id===k.from)||sit.zones.find(z=>z.base==='own');
      const dx=(z?.x??groundMapX(main.pos.x))-(home?.x??groundMapX(f.pos.x)),dy=(z?.z??groundMapY(main.pos.z))-(home?.z??groundMapY(f.pos.z)),len=Math.hypot(dx,dy)||1;

      for(const side of [0,1,-1,2,-2]){
        const p=npcGroundPassPoint(f,groundMapX(main.pos.x)-dx/len*.6-dy/len*side*.2,groundMapY(main.pos.z)-dy/len*.6+dx/len*side*.2);
        if(p&&p.distanceTo(main.pos)<=groundSupplyRules().giveKm*GROUND_SCALE&&!npcGroundLiftDanger(p,threats)){dest=p;break;}
      }
      if(dest)break;
      }
      handled.add(f.id);
      if(dest){
        if(f.groundGiving&&candidates.includes(f.groundGiving)&&!npcGroundLiftDanger(f.pos,threats))continue;
        groundSupplyCancelFocus(f);
        if(f.pos.distanceTo(dest)>.1*GROUND_SCALE)npcGroundLiftMove(f,dest);
        else if(fraction(candidates[0])<groundSupplyRules().aiFocusBelow)groundSupplyCommand([f],candidates[0]);
      }else{
        // 危険な接近や集中補給を中止。戦闘からの退避・待機中の分配は共通の補給処理に任せる。
        if(f.order||f.groundGiving)order(f,{type:'move',dest:f.pos.clone()});
      }
    }
  }
  return handled;
}
