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
  if(c.inside){const q=c.inside;return s.units.filter(u=>u.team===q.team&&u.alive&&!u.exited&&!u.embarked&&!u.approaching&&(!q.land||u.land)&&Math.hypot(u.at[0]-q.at[0],u.at[1]-q.at[1])<=q.radiusKm).length>=(q.count??1);}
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
    intents:{},marks:[],exits:[],pending:[],spawned:[],objective:op.groundScript?.objective??op.win?.text??'',
    overrides:{},result:null,nextEvent:0};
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
function groundScriptIntent(team){return groundScriptState?.intents[team];}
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
      points.push(groundPoint(...at(hi)));
      const speed=spec.kmPerSec===undefined?f.speed*3:spec.kmPerSec*GROUND_SCALE;
      return {speed,points,atIndex:1,via:route.slice(i).map(p=>groundPoint(...p))};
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
      // 既存の移動列が使う経路も同じにして、体ごとに前の体の道をたどらせる。
      f.order={type:'move',dest:path.points.at(-1),path};
      f.heading.copy(path.points[1]).sub(path.points[0]).setY(0).normalize();f.march.copy(f.heading);
      f.groundMovedAt=gameSec;
      groundTrailMark(f);
    }
    if(spec.team===1&&op.npc?.[1])f.stance='engage';
    if(spec.via==='air'){f.groundDescentUntil=gameSec+(spec.descentSec??0);groundClearOrders(f);}
    r.spawned.push(f.id);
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
  if(a.forceSurge)groundForceSurge(a.forceSurge);
  if(a.say){logEvent(...a.say);}
  if(a.objective!==undefined)r.objective=a.objective;
  if(a.setWin!==undefined)r.overrides.win=a.setWin;
  if(a.setLose!==undefined)r.overrides.lose=a.setLose;
  if(a.intent)r.intents[a.intent.team]={...a.intent,zones:a.intent.zones&&[...a.intent.zones]};
  if(a.owner){const s=groundSites.find(s=>s.id===a.owner.site);if(s){groundSetSiteOwner(s,a.owner.team);s.contested=false;s.supplyContested=false;s.capturingTeam=null;s.leading=null;groundScriptSnapshot();}}
  if(a.flag!==undefined)r.flags[a.flag]=true;
  if(a.mark)groundScriptAddMark(a.mark);
  if(a.exit){const ex={...a.exit,at:[...a.exit.at]};r.exits.push(ex);groundScriptAddMark({...ex,label:'出口 '+ex.id});}
  if(a.end)return a.end;
  return null;
}
function groundScriptExitStep(){
  const r=groundScriptState;
  let changed=false;
  for(const ex of r.exits)for(const f of fleets){
    if(f.team!==ex.team||!f.alive||f.hpPool<=0||f.embarked||groundAbsent(f)||f.band!=='ground'||groundScriptDescending(f))continue;
    if(Math.hypot(groundMapX(f.pos.x)-ex.at[0],groundMapY(f.pos.z)-ex.at[1])>ex.radiusKm)continue;
    changed=true;f.groundExited=ex.id;f.groundExitHp=f.hpPool;groundCancelWork(f);groundClearOrders(f);unselect(f);
    f.groundVisible=[false,false];f.groundContacts=[null,null];f.el.style.visibility='hidden';
    if(f.groundModel)f.groundModel.visible=false;groundSelectionDraw(f,false);
  }
  if(changed){buildRoster();updateRoster();}
}
function groundScriptFinish(side,why){
  groundScriptState.result=why?{side,text:why.text,log:why.log}:null;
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
  groundScriptExitStep();
  groundForceStep();
  const state=groundScriptSnapshot();state.eventsDue=state.time+1e-8>=r.nextEvent;
  const script=groundScriptCurrent(),answer=groundScriptEval(script,state);
  if(answer.end){groundScriptFinish(answer.end,answer.why);return;}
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
  return {text:groundScriptState.objective,p,label:[...holds.map(h=>h.label??`あと ${Math.max(0,Math.ceil(h.until-gameSec-1e-8))} 秒`),op.groundScript.loseText||''].filter(Boolean).join('　')};
}
function groundScriptDropMark(m){
  if(!m.visual)return;
  const {ring,el}=m.visual;ring.parent?.remove(ring);ring.geometry.dispose();ring.material.dispose();el.remove();m.visual=null;
}
function groundScriptClearMarks(){if(groundScriptState)groundScriptState.marks.forEach(groundScriptDropMark);}
function groundScriptDraw(){
  if(!groundScriptState||!groundVisuals)return;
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
let groundForceState=null;

function groundForceReset(){
  groundForceState=null;
  if(!op?.ground||!op.groundForces?.length)return;
  const list=[],byId=new Map();
  for(const def of op.groundForces){
    const entry={def,lost:0,seen:def.team===0};
    list.push(entry);byId.set(def.id,entry);
  }
  groundForceState={op,list,byId,queue:[],nextCheck:-Infinity};
}
function groundForceMarkSeen(forceId){
  const entry=groundForceState?.byId.get(forceId);
  if(entry)entry.seen=true;
}
function groundForceActiveCount(forceId){
  let n=0;
  for(const f of fleets){
    if(f.force===forceId&&f.alive&&f.hpPool>0&&!f.groundExited&&!f.groundDrone&&!f.groundConvoy)n++;
  }
  return n;
}
function groundForceReserveCount(entry){
  const left=Math.max(0,entry.def.troops-entry.lost*GROUND_COMPANY_TROOPS);
  const leftCompanies=Math.floor(left/GROUND_COMPANY_TROOPS);
  const active=groundForceActiveCount(entry.def.id);
  let queued=0;
  for(const q of groundForceState.queue)if(q.force===entry.def.id)queued++;
  return Math.max(0,leftCompanies-active-queued);
}
function groundForceOnDestroyed(f){
  if(!groundForceState||!f||!f.force||f.groundForceCounted)return;
  if(f.groundDrone||f.groundConvoy)return;
  if(f.team===0&&!f.ally&&!f.ward)return;
  const entry=groundForceState.byId.get(f.force);
  if(!entry||entry.def.team!==f.team)return;
  f.groundForceCounted=true;
  entry.lost++;
  if(groundForceReserveCount(entry)<1)return;
  const delay=entry.def.respawnDelaySec??GROUND_RESPAWN_DELAY_SEC;
  groundForceState.queue.push({
    force:entry.def.id,
    team:f.team,
    due:(typeof gameSec==='undefined'?0:gameSec)+delay,
    lostPos:f.pos.clone(),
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
function groundForceSiteSafe(s,team){
  if(!s||s.owner!==team)return false;
  const enemy=1-team;
  if(s.contested||s.capturingTeam===enemy||(s.progress?.[enemy]||0)>1e-6)return false;
  for(const f of fleets){
    if(f.team!==enemy||!f.alive||f.hpPool<=0||f.embarked||f.groundDrone||f.groundConvoy||groundAbsent(f))continue;
    const inside=s.area?groundCaptureIncludes(s,groundMapX(f.pos.x),groundMapY(f.pos.z)):groundDistanceTo(f,s)<=s.captureRadius;
    if(inside)return false;
  }
  return true;
}
function groundForcePickSite(team,lostPos){
  let best=null,bestDist=Infinity;
  for(const s of groundSites){
    if(!groundForceSiteSafe(s,team))continue;
    const d=lostPos?s.pos.distanceToSquared(lostPos):0;
    if(d<bestDist){bestDist=d;best=s;}
  }
  return best;
}
function groundForceSpawnPoint(site,kind){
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
function groundForceSpawnOne(item){
  const approach=item.approach;
  let at;
  if(approach){
    at=item.spec.at??approach.path[0];
  }else{
    const site=groundForcePickSite(item.team,item.lostPos);
    if(!site)return false;
    at=groundForceSpawnPoint(site,item.spec.kind);
  }
  const f=makeFleet(item.team,groundUnitSpec({...item.spec,at}));
  fleets.push(f);groundInitUnit(f,!!approach);
  if(approach){
    f.groundForceApproach=approach;
    const path=f.groundApproach=groundScriptApproach(f,{...approach,path:[at,...approach.path.slice(1)]});
    f.order={type:'move',dest:path.points.at(-1),path};
    f.heading.copy(path.points[1]).sub(path.points[0]).setY(0).normalize();f.march.copy(f.heading);
    f.groundMovedAt=gameSec;
    groundTrailMark(f);
  }
  if(item.team===1&&op.npc?.[1])f.stance='engage';
  if(item.inheritGroup)f.groundInheritGroup=item.inheritGroup;
  if(groundScriptState)groundScriptState.spawned.push(f.id);
  return true;
}
function groundForceStep(forceNow=false){
  const st=groundForceState;
  if(!st||!st.queue.length)return;
  if(!forceNow&&gameSec+1e-8<st.nextCheck)return;
  st.nextCheck=gameSec+1;
  let spawned=false;
  const remain=[];
  for(const item of st.queue){
    if(gameSec+1e-8<item.due){remain.push(item);continue;}
    if(groundForceSpawnOne(item))spawned=true;
    else remain.push(item);
  }
  st.queue=remain;
  if(spawned){
    if(groundScriptState)groundScriptSnapshot();
    groundUpdateSight();buildRoster();updateRoster();
  }
}
function groundForceSurge(spec){
  const st=groundForceState;
  if(!st||!spec?.force)return;
  const entry=st.byId.get(spec.force);
  if(!entry)return;
  for(const item of st.queue){
    if(item.force!==spec.force)continue;
    item.due=gameSec;
    if(spec.approach)item.approach=spec.approach;
  }
  groundForceStep(true);
  if(!spec.units?.length)return;
  let spawned=false;
  for(const u of spec.units){
    if(groundForceReserveCount(entry)<1)break;
    const dup=fleets.some(f=>f.force===spec.force&&f.alive&&f.hpPool>0&&!f.groundExited&&f.name===u.name);
    if(dup)continue;
    const approach=spec.approach||entry.def.approach||null;
    const ok=groundForceSpawnOne({
      force:spec.force,
      team:entry.def.team,
      due:gameSec,
      lostPos:null,
      approach,
      inheritGroup:null,
      spec:{...u,force:spec.force,...(entry.def.team===0?{ally:true,ward:true,stance:'engage'}:{})}
    });
    if(ok)spawned=true;
  }
  if(spawned){
    if(groundScriptState)groundScriptSnapshot();
    groundUpdateSight();buildRoster();updateRoster();
  }
}
function groundForceStatus(){
  if(!groundForceState||groundForceState.op!==op)return [];
  return groundForceState.list.map(entry=>{
    const d=entry.def;
    let onBoard=0,seen=entry.seen;
    for(const f of fleets){
      if(f.force!==d.id)continue;
      if(d.team===1&&f.everSeen)seen=true;
      if(f.alive&&f.hpPool>0&&!f.groundExited&&!f.groundApproach&&!f.groundDrone&&!f.groundConvoy)onBoard++;
    }
    if(seen)entry.seen=true;
    return {
      id:d.id,
      team:d.team,
      name:d.name,
      echelon:d.echelon,
      troops:d.troops,
      left:Math.max(0,d.troops-entry.lost*GROUND_COMPANY_TROOPS),
      onBoard,
      seen
    };
  });
}
