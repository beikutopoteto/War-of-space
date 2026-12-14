/* 地上の台本。判定は plain data だけを読む。適用・描画はこのファイルの後半。 */
function groundScriptCondition(c,s){
  if(!c)return false;
  if(c.all)return c.all.every(x=>groundScriptCondition(x,s));
  if(c.any)return c.any.some(x=>groundScriptCondition(x,s));
  if(c.not)return !groundScriptCondition(c.not,s);
  if(c.at!==undefined)return s.time+1e-8>=c.at;
  if(Object.prototype.hasOwnProperty.call(c,'site'))return s.sites.some(x=>x.id===c.site&&x.owner===c.owner);
  if(c.lost!==undefined)return s.sites.some(x=>x.id===c.lost&&x.heldBy.includes(c.team)&&x.owner!==c.team);
  if(c.power){const t=s.teams[c.power.team];return t.initial>0&&t.power/t.initial<c.power.below;}
  if(c.inside){const q=c.inside;return s.units.filter(u=>u.team===q.team&&(!q.player||!u.ally)&&u.alive&&!u.exited&&!u.embarked&&!u.approaching&&(!q.land||u.land)&&Math.hypot(u.at[0]-q.at[0],u.at[1]-q.at[1])<=q.radiusKm).length>=(q.count??1);}
  if(c.flag!==undefined)return !!s.flags[c.flag];
  if(c.after){const at=s.done[c.after.event];return at!==undefined&&s.time-at+1e-8>=c.after.sec;}
  if(c.hold)return s.time+1e-8>=c.hold.until&&s.sites.some(x=>x.id===c.hold.site&&x.owner===c.hold.team);
  if(c.exited)return s.teams[c.exited.team].exited>=c.exited.count;
  if(c.wiped!==undefined){const t=s.teams[c.wiped];return t.alive===0&&t.exited===0;}
  if(c.playerWiped)return s.playerAlive===0;
  return false;
}
function groundScriptMatch(rule,state){
  if(Array.isArray(rule))return rule.find(r=>groundScriptCondition(r.when,state))||null;
  return groundScriptCondition(rule,state)?{}:null;
}
function groundScriptEval(script,state){
  const result={actions:[],end:null,why:null,fired:[]};
  // 勝敗は毎ステップ、負け優先。出来事だけ0.5ゲーム秒ごと。
  for(const side of ['lose','win']){
    const why=groundScriptMatch(script[side],state);
    if(why){result.end=side;result.why=why;return result;}
  }
  if(state.eventsDue===false)return result;
  for(const e of script.events||[]){
    if(e.once!==false&&Object.prototype.hasOwnProperty.call(state.done,e.id))continue;
    if(!groundScriptCondition(e.when,state))continue;
    result.fired.push(e.id);result.actions.push(...(e.do||[]));
  }
  return result;
}

let groundScriptState=null;
function groundScriptReset(){
  groundScriptClearMarks();
  groundScriptState=null;
  groundForceReset();
  if(!op.ground)return;
  groundScriptState={op,initial:[0,0],registered:new Set(),held:new Map(),done:Object.create(null),flags:Object.create(null),
    intents:{},forceIntents:{},marks:[],exits:[],pending:[],spawned:[],objective:op.groundScript?.objective??op.win?.text??'',
    deadline:op.groundScript?.deadline??null,overrides:{},result:null,nextEvent:0};
  groundScriptSnapshot();
}
function groundScriptLegacy(){
  let win;
  if(!op.groundDrill&&op.win?.type==='groundHQ')win={any:[{site:op.groundHQ?.[1],owner:0},{wiped:1}]};
  else if((!op.groundDrill||typeof tutorial!=='undefined'&&tutorial?.skipped)&&groundSites.length){
    win={all:(op.groundDrill?groundSites.filter(s=>s.id==='A'):groundSites.filter(s=>!(op.groundSupportSites||[]).includes(s.id))).map(s=>({site:s.id??groundSites.indexOf(s),owner:0}))};
  }
  return {win,lose:{wiped:0}};
}
function groundScriptCurrent(){
  const r=groundScriptState,base=groundScriptLegacy();
  return {...base,...op.groundScript,...r.overrides};
}
function groundScriptSnapshot(){
  const r=groundScriptState,teams=[0,1].map(()=>({initial:0,power:0,alive:0,exited:0}));
  let playerAlive=0;
  const units=fleets.filter(f=>!f.groundDrone&&!f.groundConvoy).map(f=>{
    if(!r.registered.has(f)){r.registered.add(f);r.initial[f.team]+=Math.max(0,f.hpPool);}
    const t=teams[f.team];
    if(f.groundExited){t.exited++;t.power+=f.groundExitHp;}
    else if(f.alive&&f.hpPool>0){
      t.alive++;t.power+=f.hpPool;
      if(f.team===0&&!f.ally&&!f.ward)playerAlive++;
    }
    return {team:f.team,ally:!!f.ally,alive:f.alive&&f.hpPool>0,exited:!!f.groundExited,embarked:!!f.embarked,
      approaching:!!f.groundApproach,land:groundSupplyLand(f),at:[groundMapX(f.pos.x),groundMapY(f.pos.z)]};
  });
  teams.forEach((t,i)=>t.initial=r.initial[i]);
  const sites=groundSites.map((s,i)=>{
    const id=s.id??i;
    if(!r.held.has(id))r.held.set(id,new Set());
    if(s.owner!=null)r.held.get(id).add(s.owner);
    return {id,owner:s.owner,heldBy:[...r.held.get(id)]};
  });
  return {time:typeof gameSec==='undefined'?0:gameSec,sites,teams,playerAlive,units,flags:r.flags,done:r.done};
}
function groundScriptIntent(team,force){
  if(force!=null){
    const fi=groundScriptState?.forceIntents?.[team]?.[force];
    if(fi)return fi;
  }
  return groundScriptState?.intents[team];
}
function groundScriptForceIntent(team,force){
  return force!=null?(groundScriptState?.forceIntents?.[team]?.[force]??null):null;
}
function groundScriptDescending(f){return (f.groundDescentUntil??-Infinity)>(typeof gameSec==='undefined'?0:gameSec)+1e-8;}
// 既定は兵科の平地速度の3倍。通常の進軍に渡す位置は道筋上の最初の通行可能点。
function groundScriptApproach(f,spec){
  const route=spec.path,kind=groundMoveKind(f);
  const pass=p=>groundPass(...p,kind);
  const points=[groundPoint(...route[0])];
  for(let i=1;i<route.length;i++){
    const [x,y]=route[i-1],[tx,ty]=route[i],dx=tx-x,dy=ty-y;
    const at=t=>[x+dx*t,y+dy*t];
    const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/(groundData().meta.cellKm/2)));
    for(let j=1;j<=steps;j++){
      let hi=j/steps;
      if(!pass(at(hi)))continue;
      let lo=(j-1)/steps;
      for(let n=0;n<16;n++){
        const mid=(lo+hi)/2;
        if(pass(at(mid)))hi=mid;else lo=mid;
      }
      const entry=at(hi);
      points.push(groundPoint(...entry));
      const speed=spec.kmPerSec===undefined?f.speed*3:spec.kmPerSec*GROUND_SCALE;
      return {speed,points,entry,atIndex:1,via:route.slice(i).map(p=>groundPoint(...p))};
    }
    points.push(groundPoint(tx,ty));
  }
  throw new Error('盤外進入路が盤内の通行可能な地点につながっていません: '+f.name);
}
function groundScriptApproachStep(f,dt){
  const path=f.groundApproach;
  let remaining=path.speed*dt;
  while(remaining>0&&path.atIndex<path.points.length){
    const target=path.points[path.atIndex],dx=target.x-f.pos.x,dz=target.z-f.pos.z,dist=Math.hypot(dx,dz);
    const amount=Math.min(remaining,dist);
    if(dist>1e-8){
      f.heading.set(dx/dist,0,dz/dist);f.march.copy(f.heading);
      f.pos.addScaledVector(f.heading,amount);
    }
    if(amount>=dist){f.pos.copy(target);path.atIndex++;}
    remaining-=amount;
  }
  f.pos.y=groundUnitHeight(f);
  if(path.atIndex===path.points.length){
    f.groundApproach=null;f.order=null;
    f.home.copy(f.pos);f.post.copy(f.pos);
    // 境界から先の経由地は通常の移動命令。通過後は指揮官の任務に合流する。
    const dest=path.via.pop();
    order(f,{type:'move',dest,via:path.via,groundEntry:true});
  }
}
function groundScriptSpawn(spec){
  const r=groundScriptState,approach=spec.approach;
  for(const unit of spec.units){
    const opts=spec.ally?{ally:true,ward:true,stance:'engage'}:{};
    // at を指定した中隊だけ、進入路の先頭から出現位置をずらす。
    const at=approach?(unit.at??approach.path[0]):unit.at;
    const f=makeFleet(spec.team,groundUnitSpec({...unit,...opts,at}));
    fleets.push(f);groundInitUnit(f,!!approach);
    if(approach){
      f.groundForceApproach=approach;
      const path=f.groundApproach=groundScriptApproach(f,{...approach,path:[at,...approach.path.slice(1)]});
      f.groundApproachEntry=path.entry;
      // 既存の移動列が使う経路も同じにして、体ごとに前の体の道をたどらせる。
      f.order={type:'move',dest:path.points.at(-1),path};
      f.heading.copy(path.points[1]).sub(path.points[0]).setY(0).normalize();f.march.copy(f.heading);
      f.groundMovedAt=gameSec;
      groundTrailMark(f);
    }
    if(spec.team===1&&op.npc?.[1])f.stance='engage';
    if(spec.via==='air'){f.groundDescentUntil=gameSec+(spec.descentSec??0);groundClearOrders(f);}
    r.spawned.push(f.id);
    groundForceOnSpawned(f);
    if(spec.team===0&&!spec.ally){f.companyId='unit'+f.id;groundOrg.companies.push({id:f.companyId,name:f.name,kind:f.groundKind});}
  }
  groundScriptSnapshot();groundUpdateSight();buildRoster();updateRoster();
}
function groundScriptAddMark(spec){
  const m={...spec,at:[...spec.at],expires:spec.sec===undefined?null:gameSec+spec.sec,visual:null};
  groundScriptState.marks.push(m);return m;
}
function groundScriptApply(a){
  const r=groundScriptState;
  if(a.spawn){
    if(a.spawn.via==='air'){
      const spec=a.spawn,due=gameSec+(spec.warnSec??0);
      const marks=spec.units.map(u=>groundScriptAddMark({label:'降下予告',at:u.at,sec:spec.warnSec??0,radiusKm:groundRuleSet().capture.radiusKm,warning:true}));
      r.pending.push({spec,due,marks});
    }else groundScriptSpawn(a.spawn);
  }
  // 指定した兵科だけに移動命令を出し、持ち場を守る間は指揮官の再配分を待たせる。
  if(a.march){
    const {force,kinds,at,via=[],until}=a.march;
    for(const f of fleets){
      if(!groundForceCountsUnit(f,force)||f.groundApproach||f.band!=='ground'||kinds&&!kinds.includes(f.groundKind))continue;
      f.groundMarchUntil=until;
      if(at)order(f,{type:'move',dest:groundPoint(...at),via:via.map(p=>groundPoint(...p)),groundEntry:true});
    }
  }
  if(a.stopReinforcements!=null)r.stopReinforcements=a.stopReinforcements;
  if(a.forceSurge)groundForceSurge(a.forceSurge);
  if(a.say){logEvent(...a.say);}
  if(a.flash&&typeof groundFlashStart==='function')groundFlashStart(a.flash);
  if(a.goalShort!==undefined)r.goalShort=a.goalShort;   // 任務欄の短い目標（battle/ground-mission.js）
  if(a.deadline!==undefined)r.deadline=a.deadline?{...a.deadline}:null; // 段階任務の期限（until, label）
  if(a.frontLine&&typeof groundFrontLineAdd==='function')groundFrontLineAdd(a.frontLine);   // 新しい前線などの線
  if(a.objective!==undefined)r.objective=a.objective;
  if(a.setWin!==undefined)r.overrides.win=a.setWin;
  if(a.setLose!==undefined)r.overrides.lose=a.setLose;
  if(a.intent){
    const copyVia=v=>Array.isArray(v)?v.map(p=>[...p]):undefined;
    const spec={...a.intent,zones:a.intent.zones&&[...a.intent.zones],...(a.intent.via?{via:copyVia(a.intent.via)}:{})};
    if(a.intent.force!=null){
      const forces=Array.isArray(a.intent.force)?a.intent.force:[a.intent.force];
      const map=r.forceIntents[a.intent.team]||(r.forceIntents[a.intent.team]=Object.create(null));
      for(const fid of forces)map[fid]={...spec,force:fid,zones:spec.zones&&[...spec.zones],...(spec.via?{via:copyVia(spec.via)}:{})};
    }else{
      r.intents[a.intent.team]=spec;
    }
  }
  if(a.bridge&&typeof groundScriptBridge==='function')groundScriptBridge(a.bridge);      // 台本で架ける仮橋（battle/ground-transport.js）
  if(a.bridgeDown!=null&&typeof groundBridgeDown==='function')groundBridgeDown(a.bridgeDown); // 橋を落とす
  if(a.owner){const s=groundSites.find(s=>s.id===a.owner.site);if(s){groundSetSiteOwner(s,a.owner.team);s.contested=false;s.supplyContested=false;s.capturingTeam=null;s.leading=null;groundScriptSnapshot();}}
  if(a.flag!==undefined)r.flags[a.flag]=true;
  if(a.mark)groundScriptAddMark(a.mark);
  if(a.exit){const ex={...a.exit,at:[...a.exit.at]};r.exits.push(ex);groundScriptAddMark({...ex,label:'出口 '+ex.id});}
  if(a.end)return a.end;
  return null;
}
function groundScriptRetreatStep(){
  const r=groundScriptState;
  if(!r)return;
  for(const f of fleets){
    if(!f.retreat||!f.alive||f.hpPool<=0||f.groundExited||f.groundApproach)continue;
    const exitAt=f.groundApproachEntry||f.retreat.at;
    if(!exitAt)continue;
    if(!f.groundRetreating){
      const maxHp=f.groundMaxHp||f.n*f.hp;
      if(!(maxHp>0&&f.hpPool/maxHp<f.retreat.hpRatio))continue;
      f.groundRetreating=true;
      f.groundWasStayGround=true;
      if(f.retreat.say&&!f.groundRetreatSaid){
        f.groundRetreatSaid=true;
        if(typeof logEvent==='function')logEvent(...f.retreat.say);
      }
      const exId='retreat:'+f.id;
      if(!r.exits.some(ex=>ex.id===exId)){
        r.exits.push({id:exId,team:f.team,unitId:f.id,at:[...exitAt],radiusKm:f.retreat.radiusKm??2.5,hidden:true});
      }
      if(typeof groundClearOrders==='function')groundClearOrders(f);
      f.stance='engage';
      if(typeof groundPoint==='function'&&typeof order==='function'){
        const dest=groundPoint(...exitAt);dest.y=f.pos.y;
        order(f,{type:'move',dest});
      }
    }else if((!f.order||f.order.type!=='move')&&(typeof groundCommandAllowed!=='function'||groundCommandAllowed(f,'move'))){
      if(typeof groundPoint==='function'&&typeof order==='function'){
        const dest=groundPoint(...exitAt);dest.y=f.pos.y;
        order(f,{type:'move',dest});
      }
    }
  }
}
function groundScriptExitStep(){
  const r=groundScriptState;
  let changed=false;
  for(const ex of r.exits)for(const f of fleets){
    if(ex.unitId!=null&&f.id!==ex.unitId)continue;
    if(f.team!==ex.team||!f.alive||f.hpPool<=0||f.embarked||groundAbsent(f)||(!ex.unitId&&f.band!=='ground')||groundScriptDescending(f))continue;
    if(Math.hypot(groundMapX(f.pos.x)-ex.at[0],groundMapY(f.pos.z)-ex.at[1])>ex.radiusKm)continue;
    changed=true;f.groundExited=ex.id;f.groundExitHp=f.hpPool;groundForceOnExited(f);groundCancelWork(f);groundClearOrders(f);unselect(f);
    f.groundVisible=[false,false];f.groundContacts=[null,null];f.el.style.visibility='hidden';
    if(f.groundModel)f.groundModel.visible=false;groundSelectionDraw(f,false);
  }
  if(changed){buildRoster();updateRoster();}
}
function groundScriptFinish(side,why){
  groundScriptState.result=why?{side,text:why.text,log:why.log,label:why.label}:null;
  end(side==='win');
}
function groundScriptResult(win){
  const r=groundScriptState?.result,side=win?'win':'lose';
  if(!r||r.side!==side)return {};
  return {...(r.text!==undefined?{[side]:r.text}:{}),...(r.log?{[side+'Log']:r.log}:{})};
}
function groundScriptStep(dt){
  if(over)return;
  if(!groundScriptState||groundScriptState.op!==op)groundScriptReset();
  const r=groundScriptState;
  for(const p of [...r.pending])if(gameSec+1e-8>=p.due){groundScriptSpawn(p.spec);r.pending.splice(r.pending.indexOf(p),1);}
  groundScriptRetreatStep();
  groundScriptExitStep();
  const state=groundScriptSnapshot();state.eventsDue=state.time+1e-8>=r.nextEvent;
  const script=groundScriptCurrent(),answer=groundScriptEval(script,state);
  if(answer.end){groundScriptFinish(answer.end,answer.why);return;}
  groundForceStep();
  if(state.eventsDue)r.nextEvent=(Math.floor((state.time+1e-8)/.5)+1)*.5;
  for(const id of answer.fired)r.done[id]=state.time;
  for(const a of answer.actions){const side=groundScriptApply(a);if(side){groundScriptFinish(side,null);return;}}
  // owner / setWin / setLose / flag / exit は同じステップの勝敗に反映する。
  groundScriptExitStep();
  if(answer.actions.length){const next=groundScriptEval(groundScriptCurrent(),{...groundScriptSnapshot(),eventsDue:false});if(next.end)groundScriptFinish(next.end,next.why);}
  for(const m of [...r.marks])if(m.expires!==null&&gameSec+1e-8>=m.expires){groundScriptDropMark(m);r.marks.splice(r.marks.indexOf(m),1);}
}
function groundMissionHud(){
  const n=groundSites.filter(s=>s.owner===0).length,p=groundSites.length?n/groundSites.length:0;
  if(!op.groundScript)return {text:op.groundDrill?'西方集落を占拠せよ':op.win.text,p,label:`拠点 ${n}/${groundSites.length}　自軍全滅で敗北`};
  const rule=groundScriptCurrent().win,holds=[];
  const visit=c=>{if(!c)return;if(Array.isArray(c)){c.forEach(r=>visit(r.when));return;}if(c.hold)holds.push(c.hold);(c.all||c.any||[]).forEach(visit);};visit(rule);
  const d=groundScriptState.deadline;
  const timers=d?[d]:holds;
  return {text:groundScriptState.objective,p,label:[...timers.map(h=>h.label??`あと ${Math.max(0,Math.ceil(h.until-gameSec-1e-8))} 秒`),op.groundScript.loseText||''].filter(Boolean).join('　')};
}
function groundScriptDropMark(m){
  if(!m.visual)return;
  const {ring,el}=m.visual;ring.parent?.remove(ring);ring.geometry.dispose();ring.material.dispose();el.remove();m.visual=null;
}
function groundScriptClearMarks(){if(groundScriptState)groundScriptState.marks.forEach(groundScriptDropMark);}
function groundScriptDraw(){
  if(!groundScriptState||!groundVisuals)return;
  if(typeof groundFrontLabelsDraw==='function')groundFrontLabelsDraw();
  for(const m of groundScriptState.marks){
    if(!m.visual){
      const points=[],p=groundPoint(...m.at),radius=(m.radiusKm??groundRuleSet().capture.radiusKm)*GROUND_SCALE;
      for(let i=0;i<96;i++){const a=i/96*Math.PI*2,x=p.x+Math.cos(a)*radius,z=p.z+Math.sin(a)*radius;points.push(new THREE.Vector3(x,groundSurfaceHeight(x,z)+.3,z));}
      const ring=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color:m.warning?0xff554b:TEAM_COL[m.team??0],transparent:true,opacity:.9,depthWrite:false}));
      groundVisuals.add(ring);const el=document.createElement('div');el.className='ground-strike-label ground-script-mark';el.style.color=m.warning?'#ff554b':'#d5f8ff';labelsEl.appendChild(el);m.visual={ring,el};
    }
    const p=proj(groundPoint(...m.at)),el=m.visual.el;el.hidden=p.z>1;
    el.textContent=m.label+(m.warning?` あと ${Math.max(0,Math.ceil(m.expires-gameSec-1e-8))} 秒`:'');
    el.style.transform=`translate(${p.x}px,${p.y-18}px) translate(-50%,-100%)`;
  }
}

/* 大部隊の控え（残機）と出直し。op.groundForces がある作戦でのみ動く（1中隊＝200人）。 */
const GROUND_COMPANY_TROOPS=200;
const GROUND_RESPAWN_DELAY_SEC=30;
const GROUND_RESPAWN_REAR_KM=6; // 仮: 前線の一つ後ろとみなす敵地上中隊からの最小距離
const GROUND_ENTRY_BLOCK_KM=4;  // 仮: 盤外進入路の端が敵に押さえられているとみなす距離
const GROUND_POCKET_CHECK_SEC=2; // 仮: 輪（包囲）の判定間隔（ゲーム秒）
const GROUND_BREAKOUT_MAX=12;   // 仮: 脱出攻撃で一度に出す最大中隊数
const GROUND_POCKET_CONFIRM_SEC=30; // 作戦データ groundPocketConfirmSec で上書き可（試し用）。 仮: 脱出攻撃・降伏は、その状態がこのゲーム秒（作戦の約30分）続いてから起こす（道が一瞬切れただけでは起こさない）
const GROUND_EDGE_MARGIN_KM=.5; // 盤の端とみなす道路端からの距離
let groundForceState=null;

function groundForceNow(){return typeof gameSec==='undefined'?0:gameSec;}
function groundForceCountsUnit(f,forceId){
  return !!f&&f.force===forceId&&f.alive&&f.hpPool>0&&!f.groundExited&&!f.groundDrone&&!f.groundConvoy&&!(f.team===0&&!f.ally&&!f.ward);
}
function groundForceActiveCount(forceId){
  let n=0;
  for(const f of fleets)if(groundForceCountsUnit(f,forceId))n++;
  return n;
}
/* 兵力の帳簿はここ1か所。left と控えは常にこの2式だけから求める。 */
function groundForceLeft(entry){
  return entry.troops-GROUND_COMPANY_TROOPS*entry.lost-entry.surrendered;
}
function groundForceReserve(entry){
  return Math.floor(groundForceLeft(entry)/GROUND_COMPANY_TROOPS)-entry.onBoard-entry.queued;
}
function groundForceReserveCount(entry){return groundForceReserve(entry);}
function groundForceMaxOnBoard(entry,now=groundForceNow()){
  const def=entry?.def;
  if(!def)return Infinity;
  if(Array.isArray(def.maxOnBoardAt)&&def.maxOnBoardAt.length){
    let cap=def.maxOnBoard??0,bestSec=-Infinity;
    for(const [sec,n] of def.maxOnBoardAt){
      if(now+1e-8>=sec&&sec>=bestSec){bestSec=sec;cap=n;}
    }
    return cap;
  }
  return def.maxOnBoard??Infinity;
}
function groundForceLedgerSpawn(entry,fromQueue=false){
  if(fromQueue)entry.queued--;
  entry.onBoard++;
}
function groundForceLedgerEnqueue(entry,item){
  groundForceState.queue.push(item);
  entry.queued++;
}
function groundForceLedgerDestroy(entry){
  entry.onBoard--;
  entry.lost++;
}
function groundForceLedgerExit(entry){
  entry.onBoard--;
}
function groundForceLedgerSurrender(entry){
  const st=groundForceState;
  st.queue=st.queue.filter(q=>q.force!==entry.def.id);
  entry.queued=0;
  const troops=Math.max(0,groundForceLeft(entry)-GROUND_COMPANY_TROOPS*entry.onBoard);
  entry.surrendered+=troops;
  entry.hasSurrendered=true;
  return troops;
}
function groundForceCheck(){
  const st=groundForceState;
  if(!st)return {ok:true};
  const t=+groundForceNow().toFixed(2);
  for(const entry of st.list){
    const id=entry.def.id;
    const left=groundForceLeft(entry);
    const maxCompanies=Math.floor(left/GROUND_COMPANY_TROOPS);
    const maxOnBoard=groundForceMaxOnBoard(entry);
    const actualOnBoard=groundForceActiveCount(id);
    let actualQueued=0;
    for(const q of st.queue)if(q.force===id)actualQueued++;
    const fail=why=>{
      const vals=JSON.stringify({
        troops:entry.troops,lost:entry.lost,surrendered:entry.surrendered,left,
        onBoard:entry.onBoard,actualOnBoard,maxOnBoard:Number.isFinite(maxOnBoard)?maxOnBoard:null,
        queued:entry.queued,actualQueued,
        hasSurrendered:entry.hasSurrendered,breakoutCount:entry.breakoutCount
      });
      throw new Error(`groundForceCheck failed at t=${t}s force=${id}: ${why} ${vals}`);
    };
    if(entry.troops<0||entry.lost<0||entry.surrendered<0||entry.onBoard<0||entry.queued<0||left<0)fail('negative value');
    if(entry.onBoard+entry.queued>maxCompanies)fail('onBoard+queued exceeds floor(left/200)');
    if(entry.onBoard>maxOnBoard)fail('onBoard exceeds maxOnBoard');
    if(actualOnBoard!==entry.onBoard)fail('onBoard mismatch with fleets');
    if(actualQueued!==entry.queued)fail('queued mismatch with queue');
    if(entry.hasSurrendered&&entry.queued!==0)fail('surrendered force has queued items');
    if(entry.breakoutCount<0||entry.breakoutCount>1)fail('breakoutCount out of range');
  }
  return {ok:true};
}

function groundForceReset(){
  groundForceState=null;
  if(!op?.ground||!op.groundForces?.length)return;
  const list=[],byId=new Map();
  for(const def of op.groundForces){
    let onBoard=0;
    for(const f of fleets){
      if(groundForceCountsUnit(f,def.id)){f.groundForceTracked=true;onBoard++;}
    }
    const entry={
      def,
      troops:def.troops,
      lost:0,
      surrendered:0,
      onBoard,
      queued:0,
      seen:def.team===0,
      homeSiteId:null,
      forwardHqSiteId:null,
      forwardHqKnownSiteId:null,
      forwardHqKnownAt:null,
      initialMix:[],
      inPocket:false,
      pocketComp:null,
      pocketSites:[],
      breakoutCount:0,
      breakoutSeq:0,
      hasSurrendered:false
    };
    list.push(entry);byId.set(def.id,entry);
  }
  groundForceState={
    op,list,byId,queue:[],log:[],
    nextCheck:-Infinity,nextPocketCheck:-Infinity,
    homesReady:false,supplyCache:null,pocketCache:null,
    lastPocketSig:['',''],brokenPockets:new Set()
  };
}
function groundForceRecordMix(entry){
  const mix=[];
  for(const f of fleets){
    if(!groundForceCountsUnit(f,entry.def.id))continue;
    mix.push({
      kind:f.groundKind,
      band:f.groundSpawnBand||f.band||'ground',
      platoons:f.groundPlatoons,
      stance:f.stance||'engage',
      ally:!!f.ally
    });
  }
  if(mix.length)entry.initialMix=mix;
}
/* 地上部隊のみを前線指揮所・包囲計算の対象にする（航空機を除外）。 */
function groundForceIsLand(f){
  return typeof groundSupplyLand==='function'?groundSupplyLand(f):!['fighter','attack','supportAircraft','heli','recon','uav'].includes(f?.groundKind);
}
/* 指定の候補拠点群の中から、その組の地上部隊が最も集中している拠点を選ぶ（重心ではなく各中隊の距離和最小）。 */
function groundForcePickForwardHQ(entry,candidates){
  if(!candidates.length)return null;
  const units=[];
  for(const f of fleets){
    if(groundForceCountsUnit(f,entry.def.id)&&!f.embarked&&!(typeof groundAbsent==='function'&&groundAbsent(f))&&groundForceIsLand(f)){
      units.push(f);
    }
  }
  if(!units.length){
    const hqId=op.groundHQ?.[entry.def.team];
    return candidates.find(s=>s.id===hqId)||candidates[0];
  }
  let best=candidates[0],bestScore=Infinity;
  for(const s of candidates){
    let score=0;
    for(const u of units)score+=Math.hypot(s.pos.x-u.pos.x,s.pos.z-u.pos.z);
    if(score<bestScore){bestScore=score;best=s;}
  }
  return best;
}
function groundForceEnsureHomes(){
  const st=groundForceState;
  if(!st||st.homesReady||!groundSites?.length)return;
  st.homesReady=true;
  for(const entry of st.list){
    groundForceRecordMix(entry);
    if(entry.def.approach)continue;
    const own=groundSites.filter(s=>s.owner===entry.def.team);
    const picked=groundForcePickForwardHQ(entry,own);
    const id=picked?.id??op.groundHQ?.[entry.def.team]??null;
    entry.homeSiteId=id;
    entry.forwardHqSiteId=id;
    if(entry.def.team===0)entry.forwardHqKnownSiteId=id;
  }
}
/* 前線指揮所の動的移転。包囲下に入ったら外へワープできない（同じ連結成分内の占領下拠点のみ移転可）。 */
function groundForceUpdateForwardHQs(graph,pockets){
  const st=groundForceState;
  if(!st||!graph||!pockets||!groundSites?.length)return;
  for(const entry of st.list){
    if(entry.def.approach||entry.hasSurrendered)continue;
    const team=entry.def.team,tg=graph.teams[team],tp=pockets.teams[team];
    const curId=entry.forwardHqSiteId||entry.homeSiteId;
    let compId=curId&&tg.siteComp.has(curId)?tg.siteComp.get(curId):null;
    // 現在の前線指揮所が奪われた場合は、ポケット内の残り拠点→地上部隊の所在連結成分の順に引き継ぐ。
    if(compId===null&&entry.pocketSites?.length){
      for(const sid of entry.pocketSites){
        if(tg.siteComp.has(sid)){compId=tg.siteComp.get(sid);break;}
      }
    }
    if(compId===null){
      const compsWithSites=new Set(tg.siteComp.values());
      for(const f of fleets){
        if(!groundForceCountsUnit(f,entry.def.id)||f.embarked||(typeof groundAbsent==='function'&&groundAbsent(f))||!groundForceIsLand(f))continue;
        const x=groundMapX(f.pos.x),y=groundMapY(f.pos.z);
        const s=typeof groundCircleAt==='function'?groundCircleAt(x,y):null;
        if(s&&s.owner===team&&tg.siteComp.has(s.id)){compId=tg.siteComp.get(s.id);break;}
        if(typeof groundRoadAt==='function'){
          const e=groundRoadAt(x,y);
          if(e&&e.open&&(e.owner===team||e.contested)){
            const c=tg.comp[e.a];
            if(compsWithSites.has(c)){compId=c;break;}
          }
        }
      }
    }
    if(compId===null){
      entry.forwardHqSiteId=null;
      entry.homeSiteId=null;
      continue;
    }
    const inComp=groundSites.filter(s=>s.owner===team&&tg.siteComp.get(s.id)===compId);
    const curValid=curId&&inComp.some(s=>s.id===curId);
    const isPocket=tp.pockets.has(compId);
    // 非包囲なら同じ補給網内の最寄り拠点へ移転可。包囲下では現在拠点が残る限り固定（奪われた時のみ同ポケット内へ退避）。
    if(!isPocket||!curValid){
      const next=groundForcePickForwardHQ(entry,inComp);
      entry.forwardHqSiteId=next?.id??null;
      entry.homeSiteId=entry.forwardHqSiteId;
    }else{
      entry.forwardHqSiteId=curId;
      entry.homeSiteId=curId;
    }
    if(team===0){
      entry.forwardHqKnownSiteId=entry.forwardHqSiteId;
      entry.forwardHqKnownAt=groundForceNow();
    }
  }
}

/* 輪の判定（連結成分）。net.key 変化時のみグラフを組み、輪の判定は数秒に1回だけ更新する。 */
function groundForceSupplyGraph(){
  const st=groundForceState;
  if(!st||typeof groundSupplyNet==='undefined'||!groundSupplyNet)return null;
  const net=groundSupplyNet;
  if(st.supplyCache&&st.supplyCache.key===net.key)return st.supplyCache;
  const d=typeof groundData==='function'?groundData():null;
  const w=d?.meta?.widthKm??null,h=d?.meta?.heightKm??null;
  const isEdgeNode=new Uint8Array(net.nodes.length);
  let hasEdgeNodes=false;
  if(w!=null&&h!=null){
    for(let i=0;i<net.nodes.length;i++){
      const n=net.nodes[i];
      if(n.x<=GROUND_EDGE_MARGIN_KM||n.x>=w-GROUND_EDGE_MARGIN_KM||n.y<=GROUND_EDGE_MARGIN_KM||n.y>=h-GROUND_EDGE_MARGIN_KM){
        isEdgeNode[i]=1;hasEdgeNodes=true;
        // x=w・y=h の境界端点は半開区間 [0,w)×[0,h) の外扱いになり最後の1辺だけ open=false となるため、隣節点も盤端に含める。
        if(n.x>=w-1e-6||n.y>=h-1e-6){
          for(const ei of n.edges){
            const e=net.edges[ei];
            if(!e.open)isEdgeNode[e.a===i?e.b:e.a]=1;
          }
        }
      }
    }
  }
  const teams=[0,1].map(team=>{
    const enemy=1-team;
    const comp=new Int32Array(net.nodes.length);
    comp.fill(-1);
    let nextId=0;
    const queue=[];
    for(let start=0;start<net.nodes.length;start++){
      if(comp[start]!==-1)continue;
      const id=nextId++;
      comp[start]=id;
      queue.length=0;queue.push(start);
      for(let qi=0;qi<queue.length;qi++){
        const u=queue[qi];
        for(const ei of net.nodes[u].edges){
          const e=net.edges[ei];
          if(!e.open||(!e.contested&&e.owner!==team))continue;
          const v=e.a===u?e.b:e.a;
          if(comp[v]!==-1)continue;
          comp[v]=id;
          queue.push(v);
        }
      }
    }
    // 盤の端から敵に塞がれていない通行可能な道路（中立・自陣・交戦中）で届く節点は「盤の外につながる」。
    const edgeReachable=new Uint8Array(net.nodes.length);
    queue.length=0;
    for(let i=0;i<net.nodes.length;i++){
      if(!isEdgeNode[i])continue;
      edgeReachable[i]=1;
      queue.push(i);
    }
    for(let qi=0;qi<queue.length;qi++){
      const u=queue[qi];
      for(const ei of net.nodes[u].edges){
        const e=net.edges[ei];
        if(!e.open)continue;
        if(!e.contested&&e.owner===enemy)continue;
        if(e.circle&&e.circle.owner===enemy&&!e.circle.supplyContested)continue;
        const v=e.a===u?e.b:e.a;
        if(edgeReachable[v])continue;
        edgeReachable[v]=1;
        queue.push(v);
      }
    }
    const compReachesEdge=new Set();
    for(let i=0;i<net.nodes.length;i++){
      if(edgeReachable[i]&&comp[i]!==-1)compReachesEdge.add(comp[i]);
    }
    const siteComp=new Map();
    for(const s of groundSites){
      if(s.owner!==team)continue;
      const ni=net.sites.get(s);
      if(ni!==undefined)siteComp.set(s.id,comp[ni]);
    }
    const hq=groundSites.find(s=>s.id===op.groundHQ?.[team]&&s.owner===team);
    const hqComp=hq&&siteComp.has(hq.id)?siteComp.get(hq.id):null;
    return {comp,siteComp,hqComp,compReachesEdge};
  });
  st.supplyCache={key:net.key,hasEdgeNodes,teams};
  return st.supplyCache;
}
function groundForceComputePockets(graph){
  if(!graph)return null;
  const teams=[0,1].map(team=>{
    const tg=graph.teams[team];
    const byComp=new Map();
    for(const [siteId,compId] of tg.siteComp){
      if(!byComp.has(compId))byComp.set(compId,[]);
      byComp.get(compId).push(siteId);
    }
    const pockets=new Map();
    const siteToPocket=new Map();
    const nonPocketComps=new Set();
    for(const [compId,sites] of byComp){
      sites.sort();
      const hasHQ=compId===tg.hqComp;
      const reachesEdge=tg.compReachesEdge.has(compId);
      const isPocket=!reachesEdge&&(!hasHQ||graph.hasEdgeNodes);
      if(isPocket){
        const pocket={compId,sites,hasHQ};
        pockets.set(compId,pocket);
        for(const id of sites)siteToPocket.set(id,pocket);
      }else{
        nonPocketComps.add(compId);
      }
    }
    const sig=[...pockets.values()].map(p=>p.sites.join(',')).sort().join('|');
    return {pockets,siteToPocket,nonPocketComps,signature:sig};
  });
  return {key:graph.key,teams};
}
function groundForceUpdatePockets(forceNow=false){
  const st=groundForceState;
  if(!st)return null;
  const now=groundForceNow();
  if(!forceNow&&st.pocketCache&&now+1e-8<st.nextPocketCheck)return st.pocketCache;
  st.nextPocketCheck=now+GROUND_POCKET_CHECK_SEC;
  const graph=groundForceSupplyGraph();
  if(!graph)return null;
  const pockets=groundForceComputePockets(graph);
  st.pocketCache=pockets;
  for(const team of [0,1]){
    const tp=pockets.teams[team];
    if(tp.signature!==st.lastPocketSig[team]){
      st.lastPocketSig[team]=tp.signature;
      st.log.push({
        t:+now.toFixed(1),
        reason:'pocket',
        team,
        pockets:[...tp.pockets.values()].map(p=>p.sites.slice())
      });
    }
  }
  return pockets;
}
function groundForceLocate(entry,graph,pockets){
  if(!entry||entry.def.approach||!graph||!pockets)return null;
  const team=entry.def.team;
  const tg=graph.teams[team],tp=pockets.teams[team];
  // ハイブリッド一本化: 前線指揮所（forwardHqSiteId）の拠点が属する補給連結成分で包囲を判定する。
  const hqId=entry.forwardHqSiteId||entry.homeSiteId;
  const compId=hqId&&tg.siteComp.has(hqId)?tg.siteComp.get(hqId):null;
  if(compId===null)return {compId:null,pocket:null};
  return {compId,pocket:tp.pockets.get(compId)||null};
}

function groundForceMarkSeen(forceId){
  const entry=groundForceState?.byId.get(forceId);
  if(entry)entry.seen=true;
}
function groundForceOnSpawned(f){
  if(!groundForceState||!f||!f.force||f.groundForceTracked)return;
  if(!groundForceCountsUnit(f,f.force))return;
  const entry=groundForceState.byId.get(f.force);
  if(!entry||entry.def.team!==f.team)return;
  f.groundForceTracked=true;
  groundForceLedgerSpawn(entry,false);
  if(!entry.initialMix.length)groundForceRecordMix(entry);
}
function groundForceOnExited(f){
  if(!groundForceState||!f||!f.force||!f.groundForceTracked)return;
  const entry=groundForceState.byId.get(f.force);
  if(!entry||entry.def.team!==f.team)return;
  f.groundForceTracked=false;
  groundForceLedgerExit(entry);
}
function groundForceOnDestroyed(f){
  if(!groundForceState||!f||!f.force||f.groundForceCounted)return;
  if(f.groundDrone||f.groundConvoy)return;
  if(f.team===0&&!f.ally&&!f.ward)return;
  groundForceEnsureHomes();
  const entry=groundForceState.byId.get(f.force);
  if(!entry||entry.def.team!==f.team)return;
  f.groundForceCounted=true;
  if(f.groundForceTracked){
    f.groundForceTracked=false;
    groundForceLedgerDestroy(entry);
  }else{
    entry.lost++;
  }
  const cap=groundForceMaxOnBoard(entry);
  if(groundScriptState?.stopReinforcements===f.team||entry.def.respawn===false||entry.hasSurrendered||groundForceReserve(entry)<1||entry.onBoard+entry.queued>=cap)return;
  const delay=entry.def.respawnDelaySec??GROUND_RESPAWN_DELAY_SEC;
  groundForceLedgerEnqueue(entry,{
    force:entry.def.id,
    team:f.team,
    due:groundForceNow()+delay,
    lostPos:f.pos?.clone?f.pos.clone():null,
    approach:f.groundForceApproach||entry.def.approach||null,
    inheritGroup:typeof npcGroundGroupOf==='function'?npcGroundGroupOf(f):null,
    spec:{
      name:f.name,
      kind:f.groundKind,
      band:f.groundSpawnBand||f.band||'ground',
      platoons:f.groundPlatoons,
      force:f.force,
      stance:f.stance||'engage',
      ...(f.ally?{ally:true,ward:true}:{}),
      ...(f.groundHoldSite?{groundHoldSite:f.groundHoldSite}:{})
    }
  });
}

/* 出直しの場所選び。通常は安全な後方拠点、輪の中だけは占領が進んでいない拠点なら敵が近くてもよい。 */
function groundForceSiteCaptureIdle(s,team){
  if(!s||s.owner!==team)return false;
  const enemy=1-team;
  return s.capturingTeam!==enemy&&(s.progress?.[enemy]||0)<=1e-6;
}
function groundForceSiteSafe(s,team){
  if(!groundForceSiteCaptureIdle(s,team))return false;
  if(s.contested)return false;
  const enemy=1-team;
  for(const f of fleets){
    if(f.team!==enemy||!f.alive||f.hpPool<=0||f.embarked||f.groundDrone||f.groundConvoy||(typeof groundAbsent==='function'&&groundAbsent(f)))continue;
    const inside=s.area?groundCaptureIncludes(s,groundMapX(f.pos.x),groundMapY(f.pos.z)):groundDistanceTo(f,s)<=s.captureRadius;
    if(inside)return false;
  }
  return true;
}
function groundForceAllowedSites(entry,team,lostPos){
  const graph=groundForceSupplyGraph();
  if(!graph){
    return {sites:groundSites.filter(s=>groundForceSiteSafe(s,team)),inPocket:false};
  }
  const pockets=groundForceState?.pocketCache||groundForceComputePockets(graph);
  const tg=graph.teams[team],tp=pockets.teams[team];
  const loc=entry?groundForceLocate(entry,graph,pockets):null;
  if(loc?.pocket){
    const allowedIds=new Set(loc.pocket.sites);
    return {
      sites:groundSites.filter(s=>allowedIds.has(s.id)&&groundForceSiteCaptureIdle(s,team)),
      inPocket:true
    };
  }
  const safe=groundSites.filter(s=>groundForceSiteSafe(s,team));
  if(!safe.length)return {sites:[],inPocket:false};
  if(loc&&loc.compId!==null){
    return {
      sites:safe.filter(s=>tg.siteComp.get(s.id)===loc.compId&&!tp.pockets.has(tg.siteComp.get(s.id))),
      inPocket:false
    };
  }
  const hqComp=tg.hqComp;
  if(hqComp===null||tp.pockets.has(hqComp))return {sites:[],inPocket:false};
  let connected=false;
  if(lostPos&&typeof groundRoadAt==='function'){
    const e=groundRoadAt(groundMapX(lostPos.x),groundMapY(lostPos.z));
    if(e&&e.open&&(e.owner===team||e.contested)&&tg.comp[e.a]===hqComp)connected=true;
  }
  if(!connected&&entry){
    for(const f of fleets){
      if(!groundForceCountsUnit(f,entry.def.id)||f.embarked||(typeof groundAbsent==='function'&&groundAbsent(f)))continue;
      if(typeof groundSupplyLand==='function'&&!groundSupplyLand(f))continue;
      if(typeof groundSupplyAt==='function'&&groundSupplyAt(f).rate>0){connected=true;break;}
    }
  }
  if(!connected)return {sites:[],inPocket:false};
  return {sites:safe.filter(s=>tg.siteComp.get(s.id)===hqComp),inPocket:false};
}
function groundForceMinEnemyDistKm(site,team){
  const enemy=1-team;
  let minSq=Infinity;
  for(const f of fleets){
    if(f.team!==enemy||!f.alive||f.hpPool<=0||f.embarked||f.groundDrone||f.groundConvoy||(typeof groundAbsent==='function'&&groundAbsent(f)))continue;
    if(typeof groundSupplyLand==='function'&&!groundSupplyLand(f))continue;
    const dSq=site.pos.distanceToSquared(f.pos);
    if(dSq<minSq)minSq=dSq;
  }
  const scale=typeof GROUND_SCALE==='undefined'?1:GROUND_SCALE;
  return Number.isFinite(minSq)?Math.sqrt(minSq)/scale:Infinity;
}
function groundForcePickSite(entry,team,lostPos){
  const {sites:candidates,inPocket}=groundForceAllowedSites(entry,team,lostPos);
  if(!candidates.length)return null;
  const scored=candidates.map(site=>({site,minEnemyDistKm:groundForceMinEnemyDistKm(site,team),inPocket}));
  if(!inPocket){
    const rear=scored.filter(x=>x.minEnemyDistKm>=GROUND_RESPAWN_REAR_KM);
    if(rear.length){
      const refPos=lostPos||groundSites.find(s=>s.id===op.groundHQ?.[team])?.pos||null;
      let best=rear[0],bestD=refPos?best.site.pos.distanceToSquared(refPos):0;
      for(let i=1;i<rear.length;i++){
        const d=refPos?rear[i].site.pos.distanceToSquared(refPos):0;
        if(d<bestD){bestD=d;best=rear[i];}
      }
      return best;
    }
  }
  let farthest=scored[0];
  for(let i=1;i<scored.length;i++){
    if(scored[i].minEnemyDistKm>farthest.minEnemyDistKm)farthest=scored[i];
  }
  return farthest;
}
function groundForceApproachOpen(approach,team){
  const d=groundData(),w=d.meta.widthKm,h=d.meta.heightKm;
  const entryPt=approach.path.find(([x,y])=>x>=0&&x<=w&&y>=0&&y<=h)||approach.path.at(-1);
  if(!entryPt)return true;
  const p=groundPoint(entryPt[0],entryPt[1]);
  const blockSq=(GROUND_ENTRY_BLOCK_KM*GROUND_SCALE)**2;
  const enemy=1-team;
  for(const f of fleets){
    if(f.team!==enemy||!f.alive||f.hpPool<=0||f.embarked||f.groundDrone||f.groundConvoy||groundAbsent(f)||!groundSupplyLand(f))continue;
    if(f.pos.distanceToSquared(p)<=blockSq)return false;
  }
  if(typeof groundRoadAt==='function'&&typeof groundSupplyNet!=='undefined'&&groundSupplyNet){
    const e=groundRoadAt(entryPt[0],entryPt[1]);
    if(e&&e.owner===enemy)return false;
  }
  return true;
}
function groundForceSpawnPoint(site,kind){
  if(typeof groundMoveKind!=='function'||typeof groundPass!=='function')return [site.x,site.y];
  const moveKind=groundMoveKind({groundKind:kind});
  if(moveKind==='air')return [site.x,site.y];
  const rMax=Math.min(2.2,(site.captureRadius/GROUND_SCALE)*.65);
  const offsets=[[0,0]];
  for(const r of [rMax*.45,rMax*.85])for(let i=0;i<8;i++){
    const a=i*Math.PI/4;offsets.push([Math.cos(a)*r,Math.sin(a)*r]);
  }
  let fallback=null;
  for(const [dx,dy] of offsets){
    const x=site.x+dx,y=site.y+dy;
    if(!groundPass(x,y,moveKind))continue;
    if(!fallback)fallback=[x,y];
    const p=groundPoint(x,y);
    const crowded=fleets.some(f=>f.alive&&!f.embarked&&!groundAbsent(f)&&f.pos.distanceToSquared(p)<(.6*GROUND_SCALE)**2);
    if(!crowded)return [x,y];
  }
  return fallback||[site.x,site.y];
}
function groundForceSpawnOne(item,reason='respawn',fromQueue=false){
  const entry=groundForceState?.byId.get(item.force)||null;
  if(entry?.def.respawn===false||entry?.hasSurrendered)return false;
  if(entry&&entry.onBoard>=groundForceMaxOnBoard(entry))return false;
  const approach=item.approach;
  let at,picked=null;
  if(approach){
    if(!groundForceApproachOpen(approach,item.team))return false;
    at=item.spec.at??approach.path[0];
  }else if(item.site){
    if(!groundForceSiteCaptureIdle(item.site,item.team))return false;
    picked={site:item.site,minEnemyDistKm:groundForceMinEnemyDistKm(item.site,item.team),inPocket:true};
    at=groundForceSpawnPoint(item.site,item.spec.kind);
  }else{
    picked=groundForcePickSite(entry,item.team,item.lostPos);
    if(!picked)return false;
    at=groundForceSpawnPoint(picked.site,item.spec.kind);
  }
  const f=makeFleet(item.team,groundUnitSpec({...item.spec,at}));
  fleets.push(f);
  if(typeof groundInitUnit==='function')groundInitUnit(f,!!approach);
  if(approach){
    f.groundForceApproach=approach;
    const path=f.groundApproach=groundScriptApproach(f,{...approach,path:[at,...approach.path.slice(1)]});
    f.groundApproachEntry=path.entry;
    f.order={type:'move',dest:path.points.at(-1),path};
    f.heading.copy(path.points[1]).sub(path.points[0]).setY(0).normalize();f.march.copy(f.heading);
    f.groundMovedAt=groundForceNow();
    if(typeof groundTrailMark==='function')groundTrailMark(f);
  }
  if(item.team===1&&op.npc?.[1])f.stance='engage';
  if(item.inheritGroup)f.groundInheritGroup=item.inheritGroup;
  f.groundForceTracked=true;
  if(entry)groundForceLedgerSpawn(entry,fromQueue);
  if(groundScriptState)groundScriptState.spawned.push(f.id);
  if(groundForceState){
    groundForceState.log.push({
      t:+groundForceNow().toFixed(1),
      force:item.force,
      team:item.team,
      site:picked?picked.site.id:null,
      via:approach?'approach':'site',
      inPocket:picked?!!picked.inPocket:false,
      reason,
      name:item.spec.name,
      kind:item.spec.kind,
      minEnemyDistKm:picked?(Number.isFinite(picked.minEnemyDistKm)?+picked.minEnemyDistKm.toFixed(1):null):null
    });
  }
  return true;
}

/* 脱出攻撃（輪の中の自陣拠点が残り1つになったとき、1つの輪につき一度だけ。上限は輪ごと）。 */
function groundForceAllocateBreakout(entries,maxTotal=GROUND_BREAKOUT_MAX){
  const items=entries.map(entry=>({
    entry,
    reserve:Math.max(0,groundForceReserve(entry)),
    base:0,
    rem:0
  }));
  const totalReserve=items.reduce((s,x)=>s+x.reserve,0);
  const totalWant=Math.min(maxTotal,totalReserve);
  const alloc=new Map();
  if(totalWant<=0){
    for(const x of items)alloc.set(x.entry,0);
    return alloc;
  }
  let assigned=0;
  for(const x of items){
    if(x.reserve<=0)continue;
    const exact=totalWant*x.reserve/totalReserve;
    x.base=Math.floor(exact);
    x.rem=exact-x.base;
    assigned+=x.base;
  }
  const leftover=totalWant-assigned;
  if(leftover>0){
    const eligible=items.filter(x=>x.reserve>x.base);
    eligible.sort((a,b)=>(b.reserve-a.reserve)||(b.rem-a.rem)||a.entry.def.id.localeCompare(b.entry.def.id));
    for(let i=0;i<leftover&&i<eligible.length;i++)eligible[i].base++;
  }
  for(const x of items)alloc.set(x.entry,x.base);
  return alloc;
}
function groundForceBreakoutKinds(entry,count){
  if(count<=0)return [];
  const board=[];
  for(const f of fleets){
    if(!groundForceCountsUnit(f,entry.def.id))continue;
    if(typeof groundSupplyLand==='function'&&!groundSupplyLand(f))continue;
    board.push({kind:f.groundKind,band:f.groundSpawnBand||f.band||'ground',platoons:f.groundPlatoons,stance:f.stance||'engage',ally:!!f.ally});
  }
  const source=board.length?board:(entry.initialMix.length?entry.initialMix:[{kind:'infantry',band:'ground',stance:'engage',ally:entry.def.team===0}]);
  const counts=new Map(),meta=new Map();
  for(const u of source){
    counts.set(u.kind,(counts.get(u.kind)||0)+1);
    if(!meta.has(u.kind))meta.set(u.kind,u);
  }
  const total=source.length;
  const quotas=[...counts.entries()].map(([kind,n])=>{
    const exact=count*n/total;
    return {kind,base:Math.floor(exact),rem:exact-Math.floor(exact)};
  });
  let sum=quotas.reduce((s,q)=>s+q.base,0);
  quotas.sort((a,b)=>(b.rem-a.rem)||a.kind.localeCompare(b.kind));
  for(let i=0;sum<count&&i<quotas.length;i++,sum++)quotas[i].base++;
  quotas.sort((a,b)=>a.kind.localeCompare(b.kind));
  const out=[];
  for(const q of quotas){
    const m=meta.get(q.kind);
    for(let i=0;i<q.base;i++)out.push(m);
  }
  return out;
}
function groundForceBreakoutTarget(entry,team,pocketSite,pockets){
  if(!pocketSite||!groundSites?.length)return null;
  const pocketSet=new Set(entry.pocketSites||[pocketSite.id]);
  const outside=groundSites.filter(s=>!pocketSet.has(s.id));
  if(!outside.length)return null;
  const tp=pockets?.teams?.[team];
  const distSq=s=>s.pos&&pocketSite.pos?s.pos.distanceToSquared(pocketSite.pos):(s.x-pocketSite.x)**2+(s.y-pocketSite.y)**2;
  const nearest=list=>{
    let best=list[0],bestD=distSq(best);
    for(let i=1;i<list.length;i++){
      const d=distSq(list[i]);
      if(d<bestD){bestD=d;best=list[i];}
    }
    return best.id;
  };
  const ownOpen=outside.filter(s=>s.owner===team&&tp&&!tp.siteToPocket.has(s.id));
  if(ownOpen.length)return nearest(ownOpen);
  const ownAny=outside.filter(s=>s.owner===team);
  if(ownAny.length)return nearest(ownAny);
  const enemyHQ=op.groundHQ?.[1-team];
  const nonEnemyHQ=outside.filter(s=>s.id!==enemyHQ);
  if(nonEnemyHQ.length)return nearest(nonEnemyHQ);
  return nearest(outside);
}
function groundForceTriggerBreakout(entry,pocket,pockets,wantOverride=null,deferRefresh=false){
  if(!entry||entry.hasSurrendered||entry.breakoutCount>=1)return 0;
  const siteId=pocket.sites[0];
  const site=groundSites.find(s=>s.id===siteId&&s.owner===entry.def.team);
  if(!site)return 0;
  entry.breakoutCount=1;
  entry.breakoutSince=null;
  const maxWant=wantOverride==null?GROUND_BREAKOUT_MAX:Math.max(0,wantOverride);
  const cap=groundForceMaxOnBoard(entry);
  const capRoom=Number.isFinite(cap)?Math.max(0,cap-entry.onBoard):Infinity;
  const want=Math.min(maxWant,capRoom,Math.max(0,groundForceReserve(entry)));
  let spawnedCount=0;
  if(want>0&&groundForceSiteCaptureIdle(site,entry.def.team)){
    const templates=groundForceBreakoutKinds(entry,want);
    for(const tpl of templates){
      if(groundForceReserve(entry)<1)break;
      entry.breakoutSeq++;
      const item={
        force:entry.def.id,
        team:entry.def.team,
        due:groundForceNow(),
        lostPos:null,
        approach:null,
        site,
        inheritGroup:null,
        spec:{
          name:`${entry.def.name} 脱出第${entry.breakoutSeq}中隊`,
          kind:tpl.kind,
          band:tpl.band||'ground',
          ...(tpl.platoons?{platoons:tpl.platoons}:{}),
          force:entry.def.id,
          stance:tpl.stance||'engage',
          ...(entry.def.team===0?{ally:true,ward:true}:{})
        }
      };
      if(groundForceSpawnOne(item,'breakout',false))spawnedCount++;
    }
  }
  if(!deferRefresh&&spawnedCount>0){
    if(groundScriptState&&typeof groundScriptSnapshot==='function')groundScriptSnapshot();
    if(typeof groundUpdateSight==='function')groundUpdateSight();
    if(typeof buildRoster==='function')buildRoster();
    if(typeof updateRoster==='function')updateRoster();
  }
  const targetZone=groundForceBreakoutTarget(entry,entry.def.team,site,pockets);
  if(targetZone&&typeof npcGroundForceOrder==='function'){
    npcGroundForceOrder(entry.def.id,{type:'seize',zone:targetZone});
  }
  groundForceState.log.push({
    t:+groundForceNow().toFixed(1),
    reason:'breakout',
    force:entry.def.id,
    team:entry.def.team,
    site:site.id,
    target:targetZone,
    count:spawnedCount
  });
  return spawnedCount;
}
function groundForceTriggerPocketBreakout(entries,pocket,pockets){
  const list=entries.filter(e=>e&&!e.hasSurrendered&&e.breakoutCount===0);
  if(!list.length)return 0;
  const alloc=groundForceAllocateBreakout(list,GROUND_BREAKOUT_MAX);
  let totalSpawned=0;
  for(const entry of list){
    totalSpawned+=groundForceTriggerBreakout(entry,pocket,pockets,alloc.get(entry)??0,true);
  }
  if(totalSpawned>0){
    if(groundScriptState&&typeof groundScriptSnapshot==='function')groundScriptSnapshot();
    if(typeof groundUpdateSight==='function')groundUpdateSight();
    if(typeof buildRoster==='function')buildRoster();
    if(typeof updateRoster==='function')updateRoster();
  }
  return totalSpawned;
}

/* 降伏（輪の中の自陣拠点がなくなったとき、控えだけを兵力から引く）。 */
function groundForceSurrenderText(entry,troops){
  const man=Math.max(.1,Math.round(troops/1000)/10).toFixed(1);
  const label=entry.def.surrenderLabel||(entry.def.team===1&&entry.def.id==='enemyMain'?'市街の敵主力':entry.def.name);
  return `${label}、約${man}万が降伏`;
}
function groundForceTriggerSurrender(entry){
  if(!entry||entry.hasSurrendered)return 0;
  const troops=groundForceLedgerSurrender(entry);
  entry.inPocket=false;
  entry.pocketComp=null;
  entry.pocketSites=[];
  const text=troops>0?groundForceSurrenderText(entry,troops):null;
  if(text&&typeof logEvent==='function')logEvent('リコ軍曹',text);
  groundForceState.log.push({
    t:+groundForceNow().toFixed(1),
    reason:'surrender',
    force:entry.def.id,
    team:entry.def.team,
    troops,
    text
  });
  return troops;
}

function groundForceEncirclementStep(forceNow=false){
  const st=groundForceState;
  if(!st)return;
  const pockets=groundForceUpdatePockets(forceNow);
  if(!pockets)return;
  const graph=st.supplyCache;
  if(!graph)return;
  groundForceUpdateForwardHQs(graph,pockets);
  const now=groundForceNow();
  const confirmSec=op.groundPocketConfirmSec??GROUND_POCKET_CONFIRM_SEC;
  const activeSinglePockets=new Set();
  for(const team of [0,1]){
    for(const p of pockets.teams[team].pockets.values()){
      if(p.sites.length===1)activeSinglePockets.add(`${team}:${p.sites[0]}`);
    }
  }
  for(const k of [...st.brokenPockets]){
    if(!activeSinglePockets.has(k))st.brokenPockets.delete(k);
  }
  const pocketGroups=new Map();
  for(const entry of st.list){
    if(entry.def.approach||entry.hasSurrendered)continue;
    if(entry.def.respawn===false){
      entry.inPocket=false;entry.pocketComp=null;entry.pocketSites=[];
      continue;
    }
    const loc=groundForceLocate(entry,graph,pockets);
    if(!loc)continue;
    if(loc.pocket){
      entry.inPocket=true;
      entry.pocketComp=loc.pocket.compId;
      entry.pocketSites=loc.pocket.sites.slice();
      entry.surrenderSince=null;
      if(loc.pocket.sites.length===1&&entry.breakoutCount===0){
        const pKey=`${entry.def.team}:${loc.pocket.sites[0]}`;
        if(st.brokenPockets.has(pKey)){
          entry.breakoutCount=1;
          entry.breakoutSince=null;
        }else{
          if(entry.breakoutSince==null)entry.breakoutSince=now;
          let grp=pocketGroups.get(pKey);
          if(!grp){grp={key:pKey,pocket:loc.pocket,entries:[]};pocketGroups.set(pKey,grp);}
          grp.entries.push(entry);
        }
      }else entry.breakoutSince=null;
    }else if(loc.compId!==null){
      entry.inPocket=false;
      entry.pocketComp=null;
      entry.pocketSites=[];
      entry.breakoutSince=null;entry.surrenderSince=null;
    }else{
      const tg=graph.teams[entry.def.team];
      const noSitesLeft=tg.hqComp===null&&tg.siteComp.size===0;
      entry.breakoutSince=null;
      if(entry.inPocket||noSitesLeft){
        if(entry.surrenderSince==null)entry.surrenderSince=now;
        if(now-entry.surrenderSince+1e-8>=confirmSec)groundForceTriggerSurrender(entry);
      }else entry.surrenderSince=null;
    }
  }
  for(const grp of pocketGroups.values()){
    const ready=grp.entries.some(e=>e.breakoutSince!=null&&now-e.breakoutSince+1e-8>=confirmSec);
    if(ready){
      groundForceTriggerPocketBreakout(grp.entries,grp.pocket,pockets);
      st.brokenPockets.add(grp.key);
    }
  }
}

function groundForceStep(forceNow=false){
  const st=groundForceState;
  if(!st)return;
  groundForceEnsureHomes();
  groundForceEncirclementStep(forceNow);
  if(!st.queue.length)return;
  const now=groundForceNow();
  if(!forceNow&&now+1e-8<st.nextCheck)return;
  st.nextCheck=now+1;
  let spawned=false;
  const remain=[];
  for(const item of st.queue){
    const entry=st.byId.get(item.force);
    if(entry?.def.respawn===false||entry?.hasSurrendered)continue;
    if(now+1e-8<item.due){remain.push(item);continue;}
    if(groundForceSpawnOne(item,'respawn',true))spawned=true;
    else remain.push(item);
  }
  st.queue=remain;
  if(spawned){
    if(groundScriptState&&typeof groundScriptSnapshot==='function')groundScriptSnapshot();
    if(typeof groundUpdateSight==='function')groundUpdateSight();
    if(typeof buildRoster==='function')buildRoster();
    if(typeof updateRoster==='function')updateRoster();
  }
}
function groundForceSurge(spec){
  const st=groundForceState;
  if(!st||!spec?.force)return;
  groundForceEnsureHomes();
  const entry=st.byId.get(spec.force);
  if(!entry||entry.hasSurrendered)return;
  if(spec.rushQueue||(!spec.units?.length&&!spec.order)){
    for(const item of st.queue){
      if(item.force!==spec.force)continue;
      item.due=groundForceNow();
      if(spec.approach)item.approach=spec.approach;
    }
    groundForceStep(true);
  }
  if(spec.units?.length){
    let spawned=false;
    for(const u of spec.units){
      const cap=groundForceMaxOnBoard(entry);
      if(groundForceReserve(entry)<1||entry.onBoard+entry.queued>=cap)break;
      const dup=fleets.some(f=>f.force===spec.force&&f.alive&&f.hpPool>0&&!f.groundExited&&f.name===u.name);
      if(dup)continue;
      const approach=spec.approach||entry.def.approach||null;
      const item={
        force:spec.force,
        team:entry.def.team,
        due:groundForceNow(),
        lostPos:null,
        approach,
        inheritGroup:null,
        spec:{...u,force:spec.force,...(entry.def.team===0?{ally:true,ward:true,stance:'engage'}:{})}
      };
      if(groundForceSpawnOne(item,'surge',false))spawned=true;
      else if(entry.onBoard+entry.queued<cap)groundForceLedgerEnqueue(entry,item);
    }
    if(spawned){
      if(groundScriptState&&typeof groundScriptSnapshot==='function')groundScriptSnapshot();
      if(typeof groundUpdateSight==='function')groundUpdateSight();
      if(typeof buildRoster==='function')buildRoster();
      if(typeof updateRoster==='function')updateRoster();
    }
  }
  if(spec.order&&typeof npcGroundForceOrder==='function'){
    npcGroundForceOrder(spec.force,spec.order);
  }
}
function groundForcePointInPocket(team,pos,graph,pockets){
  if(!pos||!graph||!pockets)return false;
  const tg=graph.teams[team],tp=pockets.teams[team];
  if(!tp||!tp.pockets.size)return false;
  const mx=groundMapX(pos.x),my=groundMapY(pos.z);
  const s=typeof groundCircleAt==='function'?groundCircleAt(mx,my):null;
  if(s&&s.owner===team&&tp.siteToPocket.has(s.id))return true;
  if(typeof groundRoadAt==='function'){
    const e=groundRoadAt(mx,my);
    if(e&&e.open&&(e.owner===team||e.contested)&&tp.pockets.has(tg.comp[e.a]))return true;
  }
  return false;
}
function groundForceLog(){
  return groundForceState?.log?groundForceState.log.slice():[];
}
function groundForceStatus(){
  if(!groundForceState||groundForceState.op!==op)return [];
  const graph=groundForceState.supplyCache,pockets=groundForceState.pocketCache;
  return groundForceState.list.map(entry=>{
    const d=entry.def;
    let seen=entry.seen,seenInPocket=false,retreating=false;
    for(const f of fleets){
      if(f.force!==d.id)continue;
      if((f.groundRetreating&&f.alive&&f.hpPool>0)||f.groundExited)retreating=true;
      if(d.team===1&&f.everSeen){
        seen=true;
        if(entry.inPocket&&groundForceCountsUnit(f,d.id)&&groundForceIsLand(f)&&f.lastSeenPos&&groundForcePointInPocket(1,f.lastSeenPos,graph,pockets)){
          seenInPocket=true;
        }
      }
    }
    // 敵の前線指揮所拠点が視界内（偵察済み）に入ったら、ミニマップ表示用に記録する。
    const fhqId=entry.forwardHqSiteId||entry.homeSiteId||null;
    if(d.team===1&&fhqId&&typeof groundSites!=='undefined'){
      const fhqSite=groundSites.find(s=>s.id===fhqId);
      const reveal=typeof revealMode!=='undefined'&&revealMode;
      const scouted=fhqSite&&(reveal||(typeof groundVisible==='function'&&groundVisible(0,fhqSite.pos.x,fhqSite.pos.z)));
      if(scouted){
        entry.forwardHqKnownSiteId=fhqId;
        entry.forwardHqKnownAt=groundForceNow();
        seen=true;
        if(entry.inPocket)seenInPocket=true;
      }else if(entry.forwardHqKnownSiteId){
        // 既知の指揮所拠点が味方に奪取されたら古い表示を消す。
        const ks=groundSites.find(s=>s.id===entry.forwardHqKnownSiteId);
        if(!ks||ks.owner!==1)entry.forwardHqKnownSiteId=null;
      }
    }else if(d.team===0){
      entry.forwardHqKnownSiteId=fhqId;
    }
    if(seen)entry.seen=true;
    const inPocketKnown=d.team===0?entry.inPocket:(entry.inPocket&&seenInPocket);
    return {
      id:d.id,
      team:d.team,
      name:d.name,
      echelon:d.echelon,
      respawn:d.respawn!==false,
      troops:entry.troops,
      lost:entry.lost,
      surrendered:entry.surrendered,
      left:groundForceLeft(entry),
      onBoard:entry.onBoard,
      maxOnBoard:Number.isFinite(groundForceMaxOnBoard(entry))?groundForceMaxOnBoard(entry):null,
      queued:entry.queued,
      reserve:groundForceReserve(entry),
      inPocket:entry.inPocket,
      inPocketKnown,
      retreating,
      forwardHqSiteId:fhqId,
      forwardHqKnownSiteId:entry.forwardHqKnownSiteId||null,
      forwardHqKnownAt:entry.forwardHqKnownAt??null,
      pocketSites:inPocketKnown?entry.pocketSites.slice():[],
      breakoutCount:entry.breakoutCount,
      hasSurrendered:entry.hasSurrendered,
      seen
    };
  });
}
