/* War of Space battle: detection, combat, carriers, enemy AI, step.
   Classic script: top-level names are shared with the other battle/*.js files (loaded in order by index.html). */
/* ---------- simulation ---------- */
let wings=[];
function units(){ return fortress.alive?[...fleets,...wings,fortress]:[...fleets,...wings]; }
function gap(a,b){ return b.troop?troopGap(a.pos||a,b):a.pos.distanceTo(b.pos)-(b.radius||0); }
/* the enemy's infantry (第5節): measured to the nearest man of the group or its centre, the nearer (2026-10-20: a man plainly in reach was not fired on
   while the group's centre was just out of it) */
function troopGap(p,g){ let d=1e9; const k=Math.min(g.n,g.dots.length); for(let i=0;i<k;i++){ const x=p.distanceTo(g.dots[i]); if(x<d) d=x; } return Math.min(d,p.distanceTo(g.pos)); }
/* detection: a team sees an enemy unit while any of its own units has it within sight.
   sight grows with the observer's 視界, shrinks with the target's 隠蔽性; vision is shared across the team,
   and a unit that opens fire gives itself away for a few seconds. */
const sightOf=u=>60+(u.vis??6)*8, concealOf=u=>1-Math.min(10,u.stl??4)*.04, FIRE_REVEAL=3, LOST_MEMORY=30;
/* plasma clouds: a unit inside one sees half as far, and is seen from half as far (both inside: a quarter).
   D-RAMS ram assist in the dense plasma: a fleet inside moves a little faster (仮) */
const CLOUD_SIGHT=.5, CLOUD_SPEED=1.1;
/* an observer outside the clouds cannot keep its eyes on a unit inside one for long: after CLOUD_HOLD seconds it loses it,
   and for CLOUD_BLIND seconds it cannot pick out anything inside a cloud (仮). So hiding in a cloud shakes off a scout */
const CLOUD_HOLD=6, CLOUD_BLIND=15;
/* whether o can see t now: within its sight (clouds halve it), and not lost in a cloud it has watched too long */
function canSee(o,t){ if(t.inCloud&&!o.inCloud&&o.blindT>gameSec) return false;
  const d=o.pos.distanceTo(t.pos); if(debris.length&&d>DEBRIS_NEAR&&debrisBlocks(o.pos,t.pos)) return false;
  if(bodyBlocks(o.pos,t.pos)) return false;
  return d<=sightOf(o)*concealOf(t)*(o.inCloud?CLOUD_SIGHT:1)*(t.inCloud?CLOUD_SIGHT:1); }
/* mining debris (op.debris, 第4節; user decision 2026-10-09): no line of sight passes through a debris cloud, however close the two
   are, unless they are within DEBRIS_NEAR of each other. A fleet inside moves at DEBRIS_SPEED (仮). The test is in space:
   the sight line between the two against each cloud's sphere */
const DEBRIS_NEAR=20, DEBRIS_SPEED=.75;
const _sg=new THREE.Line3(), _sp=new THREE.Vector3();
function debrisBlocks(p,q){ _sg.set(p,q); for(const c of debris){ _sg.closestPointToPoint(c.c,true,_sp); if(_sp.distanceTo(c.c)<c.r) return true; } return false; }
/* the body in the middle (op.body, 第4節 Denali) stops sight and fire (user decision 2026-10-10): the line between the two passes inside
   its surface. An end on the surface (a battery, a habitat block) does not count, only a pass through the rock. The surface is taken
   a little inside (BODY_LOS) so a shot grazing the rough rock is not stopped */
const BODY_LOS=.92, BODY_OUT=1.35;
function bodyBlocks(p,q){ if(!op.body) return false; _sg.set(p,q); const t=_sg.closestPointToPointParameter(bodyC,true);
  if(t<=.02||t>=.98) return false; _sg.at(t,_sp); const d=_sp.distanceTo(bodyC); return d<op.body.r*BODY_OUT&&d<bodySurface(_sp,op.body.r)*BODY_LOS; }
function losBlocked(p,q){ return debris.length&&debrisBlocks(p,q)||bodyBlocks(p,q); }
/* a way round the body (2026-10-10, user decision: for every move, ours included): when the straight way from p to q runs into the rock,
   the nearest of three turning points clear of it — out past the side it passes, over the top, under the bottom — with a little chance
   in it so the AI does not always pick the same (key: a fleet's own fixed lean, for a way worked out again every step). Up to two in a row (detours) */
const BODY_CLEAR=7, _up0=new THREE.Vector3(0,1,0);
function detour(p,q,key){ if(!op.body) return null; _sg.set(p,q); const t=_sg.closestPointToPointParameter(bodyC,true); _sg.at(t,_sp);
  const d=_sp.distanceTo(bodyC); if(d>=op.body.r*BODY_OUT||d>=bodySurface(_sp,op.body.r)+BODY_CLEAR*.4) return null;
  const a=new THREE.Vector3().subVectors(q,p); if(a.lengthSq()<1e-6) return null; a.normalize();
  const up=_up0.clone().addScaledVector(a,-a.y); if(up.lengthSq()<1e-4) up.set(1,0,0); up.normalize();
  const cand=[up,up.clone().negate()]; if(d>1) cand.push(_sp.clone().sub(bodyC).normalize());
  let best=null,bc=1e9; for(const n of cand){ const w=n.clone().multiplyScalar(bodySurface(n.clone().add(bodyC),op.body.r)+BODY_CLEAR).add(bodyC);
    w.y=Math.max(2-ALT_MAX,Math.min(ALT_MAX-2,w.y)); if(w.distanceTo(bodyC)<bodySurface(w,op.body.r)+BODY_CLEAR*.5) continue;   // under a body far larger than the field: no way
    const r=key==null?Math.random():(x=>x-Math.floor(x))(Math.sin((key+1)*12.9898+cand.indexOf(n)*78.233)*43758.5453);
    const c=(p.distanceTo(w)+w.distanceTo(q))*(.95+r*.1); if(c<bc){ bc=c; best=w; } }
  return best; }
function detours(p,q,depth=2){ const w=depth>0&&detour(p,q); return w?[...detours(p,w,depth-1),w,...detours(w,q,depth-1)]:[]; }
function inDebris(u){ for(const c of debris) if(u.pos.distanceTo(c.c)<c.r) return true; return false; }
function inCloud(u){ for(const c of clouds) if(u.pos.distanceTo(c.c)<c.r) return true; return false; }
function spotted(u){ if(op.ground)return !groundAbsent(u)&&(u.team===0||groundSeenBy(0,u)); return u.team===0||u.seen; }
/* デバッグ「敵も常に表示」（prep.js の dbg.reveal、body.dbg-reveal。ユーザー決定 2026-11-20）: 見つけていない敵も味方と同じに描く。
   描くだけで、見つけたかの規則（seen・射撃・AI・クリックで狙えるか＝spotted）は変えない */
let revealMode=false;
function shown(u){ return !!(op.ground&&u.groundApproach)||spotted(u)||revealMode&&!(op.ground&&groundAbsent(u)); }
let fogTimer=0; const FOG_DT=.25;
function updateFog(){
  if(op.ground){ groundUpdateSight(); return; }
  const all=units();
  if(clouds.length) for(const u of all) u.inCloud=u.alive&&u.kind!=='fortress'&&inCloud(u);
  if(debris.length) for(const u of all) u.inDebris=u.alive&&u.kind==='fleet'&&inDebris(u);
  let spotted=null;
  for(const t of all){ if(!t.alive) continue;
    let by=null;
    /* a unit that opens fire gives itself away, but not through the mining debris or the rock */
    if(t.kind==='fortress'||t.known||t.revealT>0&&(!debris.length&&!op.body||all.some(o=>o.alive&&o.team!==t.team&&!losBlocked(o.pos,t.pos)))) by=t;
    else for(const o of all){ if(!o.alive||o.team===t.team||!canSee(o,t)) continue;
      /* every observer watching a unit inside a cloud tires of it (CLOUD_HOLD); one in the open is simply seen */
      if(t.inCloud&&!o.inCloud){ if(gameSec-(o.holdT??-1e9)>1) o.cloudHold=0; o.holdT=gameSec;
        if((o.cloudHold+=FOG_DT)>CLOUD_HOLD){ o.cloudHold=0; o.blindT=gameSec+CLOUD_BLIND; continue; }
        by=by||o; continue; }
      by=o; break; }
    const was=t.seen; t.seen=!!by;
    if(was&&!t.seen){ t.lastPos=t.pos.clone(); t.lostAt=gameSec; }
    if(t.seen&&!t.everSeen){ t.everSeen=true;
      if(t.team===1&&gameSec>0&&by!==t&&!thrOff(t)) logEvent(`${t.name} 発見`,`${by.name}が${t.name}（${t.ships.length}隻）を捕捉。`); }
    if(t.team===0&&t.seen&&t.kind==='fleet'&&!t.rescue&&!spotted) spotted=t;
  }
  npcSpaceObserve();
  /* the enemy has eyes on one of ours: its main force heads there (enemyAI). Losing every contact shakes them off */
  if(spotted){ lastSpot={pos:spotted.pos.clone(),t:gameSec,unit:spotted}; spotEarly(); }
  if(!!spotted!==spotNow&&gameSec>0){ spotNow=!!spotted;
    const L=spotNow?op.spotLog:lastSpot&&op.shakeLog; if(L&&gameSec-spotLogT>12){ spotLogT=gameSec; logEvent(...L); } }
}
/* an event with onSpot {min, delay} (minutes) comes early once the enemy has seen one of ours: delay after that, but not before min */
function spotEarly(){
  let moved=false; const now=opClock();
  for(let i=nextEvent;i<opEvents.length;i++){ const E=opEvents[i]; if(!E.onSpot||E.early) continue;
    E.early=true; const at=Math.max(E.onSpot.min||0,now+(E.onSpot.delay||0)); if(at<E.after){ E.after=at; moved=true; } }
  if(moved){ const rest=opEvents.splice(nextEvent).sort((a,b)=>a.after-b.after); opEvents.push(...rest); }
}
function nearestFoe(f,maxD,ok){ let best=null,bd=maxD; for(const u of units()){ if(!u.alive||u.team===f.team||!u.seen||u.ghost||spares(f,u)||ok&&!ok(u)) continue; const d=gap(f,u); if(d<bd&&!(f.kind!=='wing'&&bodyBlocks(f.pos,u.pos))){bd=d;best=u;} } return best; }
/* a fleet with spare:['carrier'] (and its craft) leaves the carrier of the operation alone (第4節 Alvarez's unit, user decision 2026-10-09) */
function spares(f,t){ const c=f.carrier||f;
  if(patrolHunting(c)) return !opCarrier.cs.patrolEngaged||t!==opCarrier.cs.patrolTarget;
  return !!(c.spare&&t.isCarrier&&c.spare.includes('carrier'))||!!(c.letGone&&t.mode==='leave'); }
/* 第4節だけ: the marked hunters wait in the cloud, then fire only on the patrol, including their W.A.S. */
function patrolHunting(u){ const c=u.carrier||u; return !!(c.patrolHunter&&op.carrier&&op.carrier.patrol&&opCarrier&&opCarrier.cs.landed&&!opCarrier.cs.patrolReleased); }
/* the civilian zones (op.civil): within r of a habitat block. Our guns hitting an enemy ship in one cost lives, an enemy ship sunk in one
   costs more, and the raiders' fire on a block costs lives too (sim.js damage). Over op.civil.cap the operation is lost */
function inZone(u){ const C=op.civil; if(!C) return false; for(const b of blocks) if(u.pos.distanceTo(b.pos)<C.r) return true; return false; }
function civHit(n,ours){ const C=op.civil; if(!C||over||!(n>0)) return; casualties+=n;
  if(ours&&!civFirst){ civFirst=true; if(C.firstLog) logEvent(...C.firstLog); }
  for(const L of C.logs||[]) if(casualties>=L[0]*C.cap&&!civMarks.has(L[0])){ civMarks.add(L[0]); logEvent(L[1],L[2]); }
  if(casualties>C.cap){ loseWhy='civil'; end(false); } }
function randShip(u){ if(u.troop) return u.dots.length?u.dots[(Math.random()*Math.min(u.n,u.dots.length))|0]||u.pos:u.pos;
  if(u.kind==='fortress'){ const a=Math.random()*Math.PI*2; return new THREE.Vector3(Math.cos(a)*10,3+Math.random()*4,Math.sin(a)*9); } return u.ships.length?u.ships[(Math.random()*u.ships.length)|0].pos:u.pos; }

function damage(t,amt,src,groundImpact=null,groundBody=null,groundHit=null){
  if(op.ground&&src){
    if(groundAbsent(t))return;
    const allowed=groundImpact?groundStrikeHits(groundImpact,t,src):src.groundDrone?.impact===t||
      (typeof groundInfraredHit==='function'&&groundInfraredHit(src,t,groundBody,groundHit))||
      (typeof groundAutoAAHit==='function'&&groundAutoAAHit(src,t))||groundCanFire(src,t)&&groundFireMode(src,t)==='direct';
    if(!allowed)return;
  }
  if(tutorialProtected()&&src&&src.team===1&&t.team===0) return;
  tutorialDamage(t,amt,src);
  if(!t.alive) return;
  if(op.ground&&t.groundDrone){if(amt>0)groundDroneReceiveShot(t,src,groundBody,groundHit);return;}
  if(amt>0&&t.feint&&t.mode==='feint'&&!t.feintOut&&src&&src.team!==t.team&&src.seen&&src.type!=='thr'){
    const s=feintTransitState(t); s.hits.set(src,gameSec);
  }
  if(patrolHunting(src)&&spares(src,t)) return;   // also reject a cached target when the ambush has not begun
  if(amt>0&&t.feint&&t.mode==='feint'&&umbrellaPack(src)) src.feintDrawn=true;
  /* a habitat block under a raider's guns: the people in it (op.civil.perRaid a point of damage) */
  /* a gate's shield (第5節): no evasion, no lives */
  if(t.kind==='gate'){ gateHit(t,amt); return; }
  /* ship fire on the enemy's infantry on the rock (第5節, 2026-10-19): op.base.troops.hp a dot (times the hit points multiplier) */
  if(t.troop){ const T=op.base.troops||{}; t.lost+=amt/((T.hp??40)*HP_K); t.n=Math.max(0,t.n0-infQ(t.lost)-t.went); if(t.n<=0) t.alive=false; return; }
  if(t.kind==='block'){ civHit(amt*(op.civil.perRaid||2),false); if(Math.random()<amt*.08) burst(t.pos.clone().add(new THREE.Vector3((Math.random()-.5)*8,(Math.random()-.5)*5,(Math.random()-.5)*8)),HOT,10,6,1); return; }
  const body=op.ground&&t.bodies?(groundBody||t.bodies.find(b=>b.alive)):null;
  if(op.ground) amt=groundDamageAmount(t,amt,src,groundImpact,groundHit,body);
  else if(t.eva) amt*=1-t.eva;
  /* ship and fortress guns against small craft: their anti-air aim (data/ships.js WOS_DATA.aa) */
  if(t.kind==='wing'&&src.kind!=='wing') amt*=AA.per*(src.aa??AA.std);
  /* a gun battery on the rock is no one's home: hitting it costs no lives (user decision 2026-10-10) */
  if(op.civil&&src.team===0&&t.team===1&&t.kind==='fleet'&&!t.fixed&&inZone(t)) civHit(amt*(src.kind==='wing'?op.civil.perCraft:op.civil.perDmg)/HP_K,true);   // twice the hit points take twice the fire: the same lives (2026-10-13)
  if(op.ground&&groundImpact&&amt>0&&groundStrikeEffect(t,body,groundImpact,groundHit?.falloff))amt=body.hp;
  if(op.ground&&t.bodies)groundBodyHit(t,body,amt,!groundImpact);
  else t.hpPool-=amt;
  const key=Math.min(src.id,t.id)+'-'+Math.max(src.id,t.id), last=engaged.get(key), wingy=t.kind==='wing'||src.kind==='wing';
  if(last===undefined||gameSec-last>40){
    if(last===undefined){
      const a=src.team===0?src:t, b=src.team===0?t:src;
      if(fortress.defend&&(t===fortress||src===fortress)){
        if(t===fortress&&gameSec-(t.hitLogT??-1e9)>20){ t.hitLogT=gameSec; logEvent(`${t.name} 被弾`,`${src.name}が${t.name}を攻撃している。耐久が減るほど避難が遅れる。`); }
      } else if(t.kind==='fortress'||src.kind==='fortress'){
        if(phaseName!=='要塞攻略'){ setPhase('要塞攻略'); logEvent('要塞攻略開始',`${a.name}が要塞の防空砲火圏に突入。要塞の主砲は射程${fortress.range}、近づくほど危険。`); }
      } else { if(phaseName==='布陣') setPhase('交戦'); if(!wingy) logEvent(`${a.name} 対 ${b.name}`,`${a.name}（${a.ships.length}隻）と${b.name}（${b.ships.length}隻）が交戦を開始。`); }
    }
    engaged.set(key,gameSec);
  } else engaged.set(key,gameSec);
  if(t.kind==='wing'){
    const want=Math.max(0,Math.ceil(t.hpPool/t.hp));
    while(t.ships.length>want){ const s=t.ships.pop(); burst(s.pos,TEAM_COL[t.team],5,5,.6); }
    t.n=want; if(want===0){ t.alive=false; t.squad.n=0; t.squad.state='lost'; }
  } else if(t.kind==='fleet'){
    const want=op.ground&&t.bodies?(groundAliveBodies(t)?1:0):Math.max(0,Math.ceil(t.hpPool/t.hp)), had=t.ships.length;
    while(t.ships.length>want){ const s=t.ships.pop(); if(!op.ground)burst(s.pos,TEAM_COL[t.team],16,7,.9); }
    if(t.convoy&&want<had&&want>0) logEvent('輸送船 撃沈',`${src.name}の攻撃で輸送船を失った。残り${want}隻。`);
    if(want===0) destroyFleet(t,src,!groundImpact); else if(t.rot) rotHurt(t);   // 第5節 (2026-10-23): a unit that comes and goes starts to go at once
  } else if(t.defend){
    /* the station we defend: its armour slows the evacuation (stepDefend); at 0 it falls and the operation is lost */
    const pct=t.hpPool/t.max;
    for(const m of [.75,.5,.3]) if(pct<m&&!fortressMarks.has(m)){ fortressMarks.add(m); logEvent(`${t.name} 耐久 ${m*100}%`,m===.3?'砲台の半分が沈黙した。これ以上撃たれれば、ステーションが落ちる。':'区画で火災が広がっている。避難が遅れ始めた。'); }
    if(Math.random()<amt*.06) burst(randShip(t),HOT,10,6,1);
    if(t.hpPool<=0){ t.alive=false; t.el.remove(); for(let i=0;i<14;i++) burst(randShip(t),HOT,40,14,1.6); end(false); }
  } else {
    const pct=t.hpPool/t.max;
    for(const m of [.75,.5,.25]) if(pct<m&&!fortressMarks.has(m)){ fortressMarks.add(m); logEvent(`要塞装甲 ${m*100}%`,m===.25?'要塞の外殻が崩れ始めた。もう一押しで陥落する。':'要塞表面で誘爆が続いている。砲火はまだ衰えていない。'); }
    if(Math.random()<amt*.06) burst(randShip(t),TEAM_COL[1],10,6,1);
    if(t.hpPool<=0){ t.alive=false; for(let i=0;i<14;i++) burst(randShip(t),HOT,40,14,1.6); if(tutorialActive()) end(true); else startChase(); }   // the guided exercise is won on the spot, at whatever step (docs/tutorial.md 8)
  }
}
function destroyFleet(f,src,showGroundLoss=true){
  if(op.ground)groundTransportDestroyed(f,src);
  f.alive=false; f.el.remove(); dropArrow(f.arrow); f.arrow=null;
  if(op.ground&&typeof groundForceOnDestroyed==='function')groundForceOnDestroyed(f);
  if(!op.ground)burst(f.pos,TEAM_COL[colOf(f)],40,10,1.3);
  else if(showGroundLoss&&!f.bodies)groundVisualLoss(f,f.pos);
  unselect(f);
  if(f.team===1&&op.civil&&inZone(f)) civHit(op.civil.perSink,true);   // the wreck falls on the blocks
  if(f===portCarrier && op.body.port.destroyLog) logEvent(...op.body.port.destroyLog);
  else logEvent(`${f.name} 全滅`, f.convoy?'輸送船団が全滅した。':f.rescue?`${src.name}の攻撃で${f.name}が沈んだ。`:f.team===0?`${src.name}の攻撃で${f.name}が失われた。残る艦隊で戦線を立て直せ。`:`${src.name}が${f.name}を撃破。${TEAM_NAME[1]}の防空網に穴が開いた。`);
  if(f.rescue&&rescue){ rescue.lost=true; if(op.rescue.lostLog) logEvent(...op.rescue.lostLog); }
  /* 第5節: the first gun on the base lost to the enemy (the escorts go for them, prey:'battery'): say what it means */
  if(f.fixed&&f.team===0&&op.base&&op.base.gunLostLog&&!gunLostSaid){ gunLostSaid=true; logEvent(...op.base.gunLostLog); }
  if(f===opCarrier&&!over){ loseWhy='carrier'; end(false); }
  /* every fleet of ours lost (the carrier of 第4節 counts as ours: while it lives the operation goes on). op.wipeLose:false (第5節, user decision
     2026-10-21): losing them is no defeat; the battle goes on until the garrison is gone or the Republic falls back */
  if(!op.ground&&op.wipeLose!==false&&!fleets.some(x=>x.team===0&&x.alive&&!x.ward)) end(!!chase);   // once the fortress has fallen, the operation is won whatever follows
  updateRoster();
}
let outcome=null;
/* the end of the battle. quit: the player gave up from the in-battle menu; a defeat with no closing scene.
   full: a complete victory (op.chase: the fortress's guard was sunk too) */
function end(win,quit=false,full=false){
  /* 第5節: no defeat while the enemy is already falling back (stepRepel) */
  if(over||!win&&!quit&&repelT!=null) return; over=true; outcome=win; perfect=win&&full; setPhase('戦闘終結');
  const left=fleets.filter(f=>f.team===0&&f.alive&&!f.groundDrone).reduce((s,f)=>s+f.ships.length,0);
  document.getElementById('rh').textContent=win?(perfect?'完全勝利':'勝利'):'敗北';
  /* a lost carrier or too many civilian dead (第4節) have their own words */
  const why=!win&&loseWhy==='time'&&op.timeUp?{lose:op.timeUp.lose,loseLog:op.timeUp.loseLog}:!win&&loseWhy==='carrier'&&op.result.loseCarrier?{lose:op.result.loseCarrier,loseLog:op.result.loseCarrierLog}:!win&&loseWhy==='civil'&&op.result.loseCivil?{lose:op.result.loseCivil,loseLog:op.result.loseCivilLog}
    :!win&&loseWhy==='garrison'&&op.result.loseGarrison?{lose:op.result.loseGarrison,loseLog:op.result.loseGarrisonLog}
    :!win&&loseWhy&&op.result.loseBy&&op.result.loseBy[loseWhy]?{lose:op.result.loseBy[loseWhy][0],loseLog:op.result.loseBy[loseWhy].slice(1)}:win&&repelBy==='time'&&op.result.winTime?{win:op.result.winTime,winLog:op.result.winTimeLog||op.result.winLog}:win&&repelBy==='was'&&op.result.winWas?{win:op.result.winWas,winLog:op.result.winWasLog||op.result.winLog}:{};
  const R={...op.result,...why,...groundScriptResult(win),...(perfect?{win:op.result.perfect,winLog:op.result.perfectLog}:chase&&chase.escaped?{win:op.result.escape}:{})}, tail=op.groundDrill&&!tutorial?.skipped?`手順 ${tutorial.complete?op.tutorial.length:tutorial.step}/${op.tutorial.length}。残存部隊 ${left}隊。`:op.ground?`占拠 ${groundSites.filter(s=>s.owner===0).length}/${groundSites.length}拠点。残存部隊 ${left}隊。`:fortress.defend?`${fortress.name}の耐久 ${Math.max(0,Math.ceil(100*fortress.hpPool/fortress.max))}%。`:convoy?`輸送船 ${convoy.escaped?convoy.ships.length:0}/${convoy.n}隻が離脱。`:
    op.win&&op.win.type==='repel'?`共和国の主力の${Math.round(mainSunk()*100)}%を沈めた。${gates.length?`塞いだゲート ${gates.filter(g=>g.sealed).length}/${gates.length}。基地守備隊 ${garrison?Math.ceil(100*garrison.hp/garrison.max):0}%。`:''}残存艦 ${left}隻。`:
    op.win&&op.win.type==='shatter'&&nuke?`残存艦 ${left}隻。`:
    op.win&&op.win.type==='deflect'&&nuke?(nuke.fireAt!=null?`着弾予想点 ${nuke.km.toFixed(1)} km（23:00 の見込み ${Math.max(0,nukeEst()).toFixed(1)} km）。`:'')+`残存艦 ${left}隻。`:
    opCarrier?`${opCarrier.name}に乗せた住民 ${(opCarrier.cs.boarded||0).toLocaleString()}人。民間の被害 ${Math.round(casualties).toLocaleString()}人。残存艦 ${left-(opCarrier.alive?opCarrier.ships.length:0)}隻。`:`残存艦 ${left}隻。`;
  document.getElementById('rp').textContent=win?`${clockStr()}、${R.win}${tail}`:quit?`${clockStr()}、作戦を中止した。`:`${clockStr()}、${R.lose}`;
  /* the menu records the progress and the reward (prep.js) and tells what was gained */
  if(window.WOS_MENU&&WOS_MENU.onEnd) document.getElementById('rp').textContent+=WOS_MENU.onEnd(op.id,win,{rescued});
  if(quit){ logEvent('作戦中止','指揮官の判断で作戦を中止した。'); document.getElementById('result').hidden=false; return; }
  if(!win&&R.loseBlast) blast(R.loseBlast);
  logEvent(...(win?R.winLog:R.loseLog));
  /* the operation's closing conversation, then the result */
  setTimeout(()=>startTalk(talkFor(op.talk&&(win?op.talk.win:op.talk.lose)),()=>{document.getElementById('result').hidden=false;}),1600);
}

/* small craft (both sides) and a hostile fortress: they never pick the fortress itself on their own, and they keep to the side
   of its guns (its range plus FORT_MARGIN) their carrier is on: a carrier outside sends them only at foes outside, a carrier
   inside only at foes inside. The target their carrier was last ordered to attack overrides this and comes first; it holds
   through later move orders (a carrier shifting its position in range) until it falls or another attack is ordered. */
const FORT_MARGIN=6;
function underGuns(t,team){ return fortress.alive&&!fortress.defend&&fortress.team!==team&&(t===fortress||t.pos.distanceTo(fortress.pos)<=fortress.range+FORT_MARGIN); }
function orderedTarget(u){ const c=u.carrier||u; if(!c.alive) return null; if(c.order&&c.order.type==='attack') return c.order.target; return c.strike&&c.strike.alive?c.strike:null; }
/* 第6節: the feints' craft never on a thruster (nor on the guns on the rock in their all-out attack) */
function craftMayHit(u,t){ const P=umbrellaPack(u.carrier||u); if(P&&!umbrellaContains(P,t.pos)&&gap(u,t)>u.range) return false; if(spares(u,t)) return false; const c0=u.carrier||u; if(c0.feint&&t.type==='thr'&&!(c0.mode==='assault'&&t.restore)) return false; if(feintCover(c0)&&(t.kind!=='fleet'||t.fixed||t.type==='thr')) return false; if(t===orderedTarget(u)) return true; if(t===fortress) return !!t.defend&&u.team!==t.team&&u.type==='was';   // enemy W.A.S. may go for the station we defend
  const c=u.carrier&&u.carrier.alive?u.carrier:u; return underGuns(t,u.team)===underGuns(c,u.team); }
/* craft against craft: the enemy craft within reach that is closest to their own carrier. So the craft meet the enemy's
   in between and fight there (the front line), and when enemy craft press in toward the carrier the line falls back with them */
function enemyCraft(u,maxD){
  const c=u.carrier&&u.carrier.alive?u.carrier:u; let best=null,bd=1e9;
  for(const x of wings){ if(!x.alive||x.team===u.team||!x.seen||gap(u,x)>=maxD||!craftMayHit(u,x)) continue;
    const d=x.pos.distanceTo(c.pos); if(d<bd){bd=d;best=x;} }
  return best;
}
/* the ordered target comes first; a carrier set to 命令優先 sends its craft at nothing else. Then enemy craft; then enemy W.A.S.
   go for the transports when they are within reach; otherwise the nearest foe */
function craftTarget(u,type,maxD,h=u.hangar){ const prey=h&&h.prey||(u.carrier||u).prey;   // the hangar's own prey first (makeHangars)
  if(patrolHunting(u)){ const t=opCarrier.cs.patrolTarget; return t&&t.alive&&t.seen&&!spares(u,t)&&gap(u,t)<maxD?t:null; }
  const o=orderedTarget(u); if(o&&o.alive&&o.seen&&gap(u,o)<maxD&&(!(feintCover(u.carrier||u)||umbrellaPack(u.carrier||u))||craftMayHit(u,o))) return o;
  if((u.carrier||u).stance==='evade') return null;
  /* 第5節 (2026-10-17, the enemy's priorities; 数値は仮): Alvarez's W.A.S. (prey:'mine') go for our own army's ships first, the rival;
     every other W.A.S. first for what is firing on its own ship (the assault ships come in with their W.A.S. as their guard) */
  if(u.team===1&&type==='was'&&gates.length){ const c=u.carrier;
    if(c&&c.prey==='mine'){ const m=preyNearest(u,maxD,t=>t.kind==='fleet'&&!t.ally&&!t.fixed&&craftMayHit(u,t)); if(m) return m; }
    if(c&&c.alive){ const a=nearestFoe(u,maxD,t=>t.kind==='fleet'&&t.fireTarget===c&&craftMayHit(u,t)); if(a) return a; } }
  /* prey:'nuke' (第6節 the spaceport, user decision 2026-11-05): the units and battleships carrying the warheads first, before the enemy's craft */
  if(prey==='nuke'){ const a=preyNearest(u,maxD,t=>t.kind==='fleet'&&nukeCarrier(t)&&craftMayHit(u,t)); if(a) return a; }
  /* prey:'near' (第6節 the spaceport's other 40, user decision 2026-11-05): the nearest of the units round it, not those carrying the warheads */
  if(prey==='near'){ const a=preyNearest(u,maxD,t=>t.kind==='fleet'&&!t.fixed&&!nukeCarrier(t)&&craftMayHit(u,t)); if(a) return a; }
  const ec=enemyCraft(u,maxD); if(ec) return ec;
  /* 艦種別の動き (roleAI operations): the W.A.S. of the Republic then go for what fires on their carrier (guard) */
  const CR=craftRole(u.team,type), cc=u.kind==='wing'?u.carrier:u;
  if(CR&&CR.guard&&cc&&cc.alive){ const a=nearestFoe(u,maxD,t=>t.kind==='fleet'&&t.fireTarget===cc&&craftMayHit(u,t)); if(a) return a; }
  if(u.team===1&&type==='was'&&convoy&&convoy.alive&&convoy.seen&&gap(u,convoy)<maxD&&craftMayHit(u,convoy)) return convoy;
  /* enemy W.A.S. go for the station we defend when it is within reach (as for the transports) */
  if(u.team===1&&type==='was'&&fortress.alive&&fortress.defend&&gap(u,fortress)<maxD) return fortress;
  /* prey:'ally' (第4節 Alvarez): the allied main fleet's warships first */
  if(prey==='ally'){ const a=preyNearest(u,maxD,t=>t.ally&&craftMayHit(u,t)); if(a) return a; }
  /* 艦種別の動き: then by the table (prefer / avoid), the rest as before */
  if(CR){ const t=roleCraftFoe(u,CR,maxD); if(t) return t; }
  /* our craft left to themselves do not go for a ship in a civilian zone (第4節); an attack order still sends them */
  /* 第5節: the enemy's W.A.S. with nothing else in reach go for the nearest gate's shield */
  return preyNearest(u,maxD,t=>craftMayHit(u,t)&&!(u.team===0&&op.civil&&t.kind==='fleet'&&inZone(t)))||(u.team===1&&type==='was'&&gates.length?gateInReach(u,maxD):null);
}
/* the nearest foe for craft, leaving a fleet marked preyLast for when there is nothing else in reach (2026-10-13: as the ships do in pickFoe;
   第5節 the Amazon remnant went down first under the W.A.S.) */
function preyNearest(u,maxD,ok){ return nearestFoe(u,maxD,t=>!t.preyLast&&ok(t))||nearestFoe(u,maxD,ok); }
let enemyWASSeen=false;
/* launch: when a spotted enemy comes within reach, docked squadrons sortie one at a time (cooldown cd), up to maxOut (h.out) at once */
function launchCheck(f){
  if(tutorialProtected()&&f.team===1) return;
  if(f.callT!=null&&gameSec-f.callT<TETHER_QUIET&&(f.withdrawing||f.order&&f.order.type==='move')) return;   // it has just called its craft home to move
  for(const h of f.hangars){ const W=WING[h.type], C=f.craft&&f.craft[h.type]||{};   /* C: research of the player's own fleets (prep.js) */
    if(gameSec<h.next) continue;
    const sq=h.squads.find(q=>q.state==='docked'&&q.n>0&&gameSec>=q.ready); if(!sq) continue;
    const tgt=craftTarget(f,h.type,h.launchR,h); if(!tgt) continue;
    h.next=gameSec+W.cd*h.slow*(f.team===1?.85+Math.random()*.3:1); sq.state='out';   // the enemy's launches drift a little (2026-10-10, 仮)
    const w={kind:'wing',team:f.team,id:fid++,type:h.type,W,launchR:h.launchR,carrier:f,hangar:h,squad:sq,name:`${f.name}${W.name}隊`,
      pos:f.pos.clone(),heading:f.heading.clone(),n:sq.n,launched:sq.n,hp:W.hp*(C.hp??1)*HP_K,hpPool:sq.n*W.hp*(C.hp??1)*HP_K,eva:W.eva*(C.eva??1),dmg:W.dmg*(C.dmg??1),speed:W.speed*(C.speed??1),range:W.range*(C.range??1),
      vis:W.vis,stl:W.stl,fuel:W.fuel,target:tgt,state:'attack',alive:true,seen:f.seen,everSeen:true,revealT:0,retarget:0,fireTarget:null,radius:0,ships:[]};
    const R=Math.sqrt(sq.n)*.55;
    for(let i=0;i<sq.n;i++){ const a=Math.random()*Math.PI*2,r=R*Math.sqrt(Math.random());
      const off=new THREE.Vector3(Math.cos(a)*r,(Math.random()-.5)*1.6,Math.sin(a)*r); w.ships.push({off,pos:f.pos.clone(),wob:Math.random()*6}); }
    sq.wing=w; wings.push(w); tutorialLaunch(f);
    if(f.team===1&&h.type==='was'&&!enemyWASSeen&&op.onEnemyWAS){ enemyWASSeen=true; const L=op.onEnemyWAS; (Array.isArray(L[0])?L:[L]).forEach(l=>logEvent(...l)); }   // one line, or several [[who, text], …]
    if(f.team===0&&!h.announced){ h.announced=true;
      logEvent(`${f.name} ${W.name}発進`,`${tgt.name}を捉え、${W.name}${sq.n}機が発進。最大${h.out}隊まで順に出撃し、燃料が尽きると母艦へ戻る。`); }
  }
}
/* back aboard: half of this sortie's losses are made up from the reserve, then the squadron rearms */
function dock(w){
  const h=w.hangar, q=w.squad, rec=Math.min(Math.ceil((w.launched-w.n)/2),h.reserve);
  h.reserve-=rec; q.n=w.n+rec; q.state='docked'; q.ready=gameSec+w.W.rearm*h.slow; q.wing=null; w.alive=false;
}
/* craft pin what they attack: a fleet under fighter or W.A.S. fire moves at 40% speed (SLOW_BY) for a moment (user decision 2026-10-04) */
const SLOW_BY=.4;
/* the carrier slows with the people aboard (op.carrier.slowFull, 第4節; user decision 2026-10-10: down by 70% when full), in proportion */
function loadSlow(f){ const C=op.carrier; return f.isCarrier&&C&&C.slowFull&&f.cs?1-C.slowFull*Math.min(1,(f.cs.boarded||0)/C.people):1; }
function speedOf(f){ if(op.ground)return (f.syncSpeed||f.speed)*groundSupplySpeedFactor(f); return (f.syncSpeed||f.speed)*(f.slowT>0?SLOW_BY:1)*(f.inCloud?CLOUD_SPEED:1)*(f.inDebris?DEBRIS_SPEED:1)*loadSlow(f); }
/* 小型機と母艦をつなぐ (user decision 2026-10-22, every operation): a squadron out stays within its carrier's launch distance (launchR):
   it does not go for a target farther than that from the carrier, nor fly out past it. The carrier (an assault ship too, AI or the
   player's on 自動交戦) does not move so that a squadron out is left beyond it: it stops short (a step of a move order is undone), or
   slides round. Held so for TETHER_CALL seconds on a move (or withdrawing), it calls the squadrons holding it home and launches no more
   for TETHER_QUIET seconds while it moves. Only the player's carrier on 命令優先 (evade) may leave: a squadron left more than
   TETHER_SLACK beyond the distance cannot come back and is lost (as with a sunk carrier). 数値は仮 */
const TETHER_SLACK=1, TETHER_CALL=2, TETHER_QUIET=6, _tw0=new THREE.Vector3(), _tq0=new THREE.Vector3();
let tetherLost=0;
function leashed(w,t){ const c=w.carrier; return !!t&&(!c||!c.alive||gap(c,t)<w.launchR); }
/* p moved from `from`: if that took it farther than R from c (and farther than it was), it goes back onto that sphere. The correction */
function keepWithin(p,from,c,R){ const d=p.distanceTo(c); if(d<=R) return 0; const b=Math.max(R,from.distanceTo(c)); if(d<=b+1e-6) return 0;
  _tq0.subVectors(p,c).multiplyScalar(b/d).add(c); const m=_tq0.distanceTo(p); p.copy(_tq0); return m; }
function leavesCraft(f){ return f.team===0&&!f.ally&&f.stance==='evade'; }
function loseWing(w){ w.alive=false; w.squad.n=0; w.squad.state='lost'; w.squad.wing=null; tetherLost++;
  if(w.team===0) logEvent(`${w.name} 喪失`,`母艦が発艦の距離の外へ離れ、${w.n}機は帰れずに失われた。`); }
/* after the fleets have moved: each carrier against its squadrons out (f.tp: where it was, f.tOrd / f.tS: its move order and path then) */
function tetherCarriers(dt){
  for(const f of fleets){ const out=f.alive&&f.hangars.length?wings.filter(w=>w.alive&&w.carrier===f):null;
    if(!out||!out.length||!f.tp){ f.heldT=0; continue; }
    if(leavesCraft(f)){ for(const w of out) if(w.pos.distanceTo(f.pos)>w.launchR+TETHER_SLACK) loseWing(w); continue; }
    let m=0; for(let k=0;k<2;k++) for(const w of out) m+=keepWithin(f.pos,f.tp,w.pos,w.launchR);
    if(m<1e-4){ f.heldT=0; continue; }
    const o=f.tOrd, mv=o&&o===f.order&&o.type==='move'&&o.path;
    if(mv||out.some(w=>f.pos.distanceTo(w.pos)>Math.max(w.launchR,f.tp.distanceTo(w.pos))+.01)){ f.pos.copy(f.tp); if(mv) o.path.s=f.tS; }   // a move order (or squadrons on both sides): this step is undone (it stops short)
    f.heldT=(f.heldT||0)+dt;
    if(f.heldT>TETHER_CALL&&(f.withdrawing||f.order&&f.order.type==='move')){ f.heldT=0; f.callT=gameSec;
      for(const w of out) if(w.state==='attack'&&w.pos.distanceTo(f.pos)>w.launchR*.85){ w.state='return'; w.target=null; } } }
}
function stepWings(dt){
  for(const w of wings){ if(!w.alive) continue;
    const c=w.carrier, cover=feintCover(c);
    if(w.state==='attack'){
      w.fuel-=dt;
      const o=orderedTarget(w); if(o&&o!==w.target&&o.alive&&o.seen&&gap(w,o)<w.launchR&&leashed(w,o)) w.target=o;   // a new attack order turns them at once
      else if(!(o&&w.target===o)&&c.stance!=='evade'&&w.target){ const ec=enemyCraft(w,w.launchR);   // enemy craft come first; the one pressing nearest the carrier
        if(ec&&ec!==w.target&&leashed(w,ec)&&(w.target.kind!=='wing'||ec.pos.distanceTo(c.pos)<w.target.pos.distanceTo(c.pos)-10)) w.target=ec; }
      if(!w.target||!w.target.alive||!w.target.seen||!craftMayHit(w,w.target)||!leashed(w,w.target)){ const t=craftTarget(w,w.type,w.launchR*.6);
        w.target=leashed(w,t)?t:c.alive?craftTarget(c,w.type,w.launchR,w.hangar):null; }
      if(w.fuel<=0||!w.target){ w.state='return'; w.target=null; }
    }
    if(w.state==='return'&&!c.alive){ w.fuel-=dt; if(w.fuel<=-w.W.fuel*.5){ w.alive=false; w.squad.n=0; w.squad.state='lost'; continue; } }
    const goal=w.state==='attack'?w.target.pos:(c.alive?c.pos:null);
    if(goal){
      const stop=w.state==='attack'?w.range*.6+(w.target.radius||0):1;
      _v.subVectors(goal,w.pos); const d=_v.length();
      if(w.state==='return'&&d<=stop+.5){ dock(w); continue; }
      if(d>stop){ _v.normalize(); _tw0.copy(w.pos); w.pos.addScaledVector(_v,Math.min(w.speed*dt,d-stop)); w.heading.lerp(_v,Math.min(1,dt*4)).normalize();
        if(c.alive) keepWithin(w.pos,_tw0,c.pos,w.launchR); }   // the squadron does not go out of its carrier's launch distance
    }
    if(w.state!=='attack') continue;
    /* 第6節 cover: both the nearby fallback and a cached firing target must obey the carrier's restriction. */
    w.retarget-=dt; if(w.retarget<=0){ w.retarget=.4; const t=w.target; w.fireTarget=t&&t.alive&&t.seen&&gap(w,t)<=w.range&&(!(cover||umbrellaPack(c))||craftMayHit(w,t))?t:nearestFoe(w,w.range,cover||umbrellaPack(c)?t=>craftMayHit(w,t):null); }
    const ft=w.fireTarget;
    if(ft&&ft.alive&&ft.seen&&gap(w,ft)<=w.range*1.08&&(!(cover||umbrellaPack(c))||craftMayHit(w,ft))){
      damage(ft,w.n*w.dmg*dt,w); w.revealT=FIRE_REVEAL; if(ft.kind==='fleet') ft.slowT=.5;
      if(Math.random()<Math.min(w.n,10)*1.4*dt) shoot(randomShipMuzzle(w),randShip(ft),TEAM_COL[colOf(w)],.18);
    }
  }
  wings=wings.filter(w=>w.alive);
}

/* move orders follow a path: a straight line to one point, or a smooth curve through the waypoints queued with Shift+click.
   The arrow is drawn from the same curve, so the fleet goes exactly where the arrow shows. */
const MAX_WAYPOINTS=8, PATH_DIV=40;
function makePath(from,pts){
  /* the turning points round the body (detours) shape the curve but are not waypoints: pts / at hold only the ones given */
  const all=[from.clone()], ix=[]; for(const p of pts){ all.push(...detours(all[all.length-1],p),p.clone()); ix.push(all.length-1); }
  const curve=all.length>2?new THREE.CatmullRomCurve3(all,false,'centripetal'):new THREE.LineCurve3(all[0],all[1]);
  curve.arcLengthDivisions=(all.length-1)*PATH_DIV;
  const lens=curve.getLengths();
  return {curve, L:Math.max(lens[lens.length-1],1e-3), s:0, pts:ix.map(i=>all[i]), at:ix.map(i=>lens[i*PATH_DIV])};
}
/* when an order is done, the next queued one starts (an attack on a target already gone is skipped) */
function nextOrder(f){ while(f.queue&&f.queue.length){ const o=f.queue.shift(); if(o.type==='attack'&&!o.target.alive) continue; order(f,o); return; } }
/* the waypoints (and destination) still ahead of a move order */
function pathLeft(o){ const p=o.path; return p?p.pts.filter((_,i)=>p.at[i]>p.s+(op.ground?1e-8:.5)):[...(o.via||[]),o.dest]; }
/* advance along the path; true when the end is reached */
function followPath(f,dt){
  if(op.ground) return groundFollow(f,dt);
  const o=f.order; if(!o.path) o.path=makePath(f.pos,[...(o.via||[]),o.dest]);
  const p=o.path; p.s=Math.min(p.L,p.s+speedOf(f)*dt);
  const u=p.s/p.L; f.pos.copy(p.curve.getPointAt(u));
  _v.copy(p.curve.getTangentAt(Math.min(u,.999))); if(_v.lengthSq()>1e-6){ f.heading.lerp(_v.normalize(),Math.min(1,dt*3)).normalize(); turnMarch(f,_v,dt); }
  return p.s>=p.L;
}
/* the march turns smoothly toward the way the fleet moves (level only, so a formation does not tilt) */
const _mv2=new THREE.Vector3();
function turnMarch(f,dir,dt){ _mv2.set(dir.x,0,dir.z); if(_mv2.lengthSq()<1e-4) return; f.march.lerp(_mv2.normalize(),Math.min(1,dt*1.5)); f.march.y=0; if(f.march.lengthSq()<1e-6) f.march.copy(_mv2); f.march.normalize(); }
/* engagement: the foe a fleet was ordered to attack comes first while it is in range, then the nearest foe.
   A fleet set to 命令優先 (evade) holds fire and keeps its craft aboard; it only fires on the target of its current attack order */
function fireTargetOf(f){
  const fireRange=f.byType?Math.max(f.range,...Object.values(f.byType).map(x=>x.range)):f.range;
  const inRange=t=>t&&t.alive&&t.seen&&gap(f,t)<=fireRange&&!bodyBlocks(f.pos,t.pos)&&(!feintCover(f)||t.kind==='fleet'&&!t.fixed&&t.type!=='thr')?t:null;
  if(patrolHunting(f)) return opCarrier.cs.patrolEngaged?inRange(opCarrier.cs.patrolTarget):null;
  /* a raider (第4節) shoots the habitat block it came for, unless a ship stands nearer in its way: then that ship (the shield) */
  if(f.ai==='raid'&&f.team===1&&f.raidBlock){ const b=f.raidBlock, db=gap(f,b); return nearestFoe(f,Math.min(fireRange,db))||(db<=fireRange?b:null); }
  /* one going for the carrier (prey:'carrier') puts about a quarter of its fire on it (one second in four) and the rest on a ship
     standing nearer in its way (the main fleet as the shield) */
  if(f.prey==='carrier'&&f.team===1&&opCarrier&&opCarrier.alive&&opCarrier.seen){ const db=gap(f,opCarrier), at=db<=fireRange?opCarrier:null;
    return at&&gameSec%4<1?at:nearestFoe(f,Math.min(fireRange,db))||at; }
  /* the batteries on the base (第5節) put their fire on an assault ship in reach before anything else; the guns in their shafts reach
     nothing lower than PIT_EL[0] (pitCan) */
  if(f.fixed&&f.team===0&&op.base){ let b=null,bd=fireRange; for(const e of fleets) if(e.alive&&e.team===1&&(e.ai==='land'||e.ai==='drop')&&e.seen&&pitCan(f,e)){ const d=gap(f,e); if(d<=bd&&!bodyBlocks(f.pos,e.pos)){bd=d;b=e;} } if(b) return b; }
  /* allied fleets never fire on a ship inside a civilian zone (ウォン中将's order) */
  const ok=f.pit?(t=>pitCan(f,t)):f.ally&&op.civil?(t=>t.kind==='wing'||t.fixed||!inZone(t)):f.feint?(t=>feintCover(f)?t.kind==='fleet'&&!t.fixed&&t.type!=='thr':t.type!=='thr'||f.mode==='assault'&&t.restore):autoMode&&op.auto&&f.team===0&&!f.ally?(t=>!(t.type==='thr'&&!t.restore)):null;   // the batteries on the rock are fair game; 第6節 in the auto mode: not the thrusters that must fire (autoDenali)
  /* 第5節: an enemy with nothing else in reach fires on the nearest gate's shield */
  /* 艦種別の動き (roleAI operations): with no order of its own, the foe in reach by its role (roleFoe); an AI battleship (anchor) always the
     heaviest in reach, whatever it was sent at; the landing craft (ferry) do not fire */
  if(f.stance!=='evade'){ const R=roleOf(f), o=inRange(orderedTarget(f)); if(R&&R.role==='ferry') return null;
    return o&&(!ok||ok(o))&&!(R&&R.role==='anchor'&&roleMove(f))?o:(R?roleFoe(f,R,fireRange,ok):nearestFoe(f,fireRange,ok))||(f.team===1&&gates.length?gateInReach(f):null)||(f.team===0&&!f.fixed?troopNear(f,fireRange):null); }
  return inRange(f.order&&f.order.type==='attack'?f.order.target:null);
}

/* a gun in its shaft (第5節, base.js) reaches only what is at least PIT_EL[0] over the rock's face */
function pitCan(f,t){ const P=f.pit; if(!P||P===true) return true; _gs.subVectors(t.pos,f.pos); const d=_gs.length(); return d<1e-6||_gs.dot(P.up)/d>=Math.sin(PIT_EL[0]); }
/* one heavy shot of a battery (f.every): each gun throws a short, bright, thick bolt (three tracers side by side), a flash at the muzzle and one on the target */
const _gs=new THREE.Vector3();
function gunShot(f,t){ const c=TEAM_COL[0];   // a beam from each barrel that lingers (effects.js beam; user decision 2026-10-18: 見本 B)
  for(const s of f.ships){ const a=s.turRig?shipMuzzle(f,s):s.muzzle?s.muzzle.clone():(s.base||s.pos).clone().addScaledVector(s.up||_up,1.2*(f.scale||1)), b=randShip(t).clone();
    beam(a,b,c); burst(a,c,5,3,.3); burst(b,HOT,6,4,.4); } }
/* a large explosion at [x, z, alt] (operation data) */
function blast(at){ const p=new THREE.Vector3(at[0],at[2]||0,at[1]); for(let i=0;i<6;i++) burst(p.clone().add(new THREE.Vector3((Math.random()-.5)*8,(Math.random()-.5)*6,(Math.random()-.5)*8)),HOT,30,10,1.4); }
/* escort operations: the convoy boards until `depart` (operation minutes), then follows its route to the departure point.
   It wins when the convoy gets through with fewer than `lose` transports lost, and loses when that many are gone */
function stepConvoy(){
  if(!convoy||over) return;
  const C=op.convoy;
  if(convoy.alive&&!convoy.departed&&opClock()>=C.depart) departConvoy();
  if(convoy.alive&&convoy.departed&&!convoy.order){ convoy.escaped=true; convoy.alive=false; convoy.el.remove(); dropArrow(convoy.arrow); convoy.arrow=null;
    logEvent('輸送船団 離脱',`輸送船${convoy.ships.length}隻が離脱点を越えた。`); }
  const lost=convoy.n-(convoy.alive||convoy.escaped?convoy.ships.length:0);
  if(lost>=(op.win&&op.win.lose||convoy.n)) end(false);
  else if(convoy.escaped) end(true);
}

function departConvoy(){
  const C=op.convoy; convoy.departed=true; convoy.sub=C.sailSub||'離脱点へ航行中';
  const pts=C.route.map(r=>new THREE.Vector3(r.pos[0],r.alt||0,r.pos[1]));
  order(convoy,{type:'move',via:pts.slice(0,-1),dest:pts[pts.length-1]});
}
/* the field moves with the convoy (op.field:'convoy'): its centre follows the transports, the camera goes along,
   and our fleets cannot leave it (one caught by the rear edge is pushed along) */
function keepInField(f){
  const dx=f.pos.x-fieldC.x, dz=f.pos.z-fieldC.z, r=Math.hypot(dx,dz);
  if(r>FIELD_R){ f.pos.x=fieldC.x+dx*FIELD_R/r; f.pos.z=fieldC.z+dz*FIELD_R/r; }
}
const _fd=new THREE.Vector3();
function stepField(){
  if(op.fieldR&&!fieldMoves&&!op.phases){ for(const f of fleets) if(f.alive&&f.team===0&&!f.ward) keepInField(f); return; }   // a larger field that stays put (第5節)
  if(!fieldMoves||!convoy.alive) return;
  _fd.set(convoy.pos.x-fieldC.x,0,convoy.pos.z-fieldC.z); if(_fd.lengthSq()<1e-8) return;
  fieldC.add(_fd); shiftView(_fd);
  for(const f of fleets) if(f.alive&&f.team===0&&!f.ward) keepInField(f);
}
/* the optional distress call (op.rescue): a disabled ship appears beside the route at `after` minutes. It cannot move;
   one of our fleets staying within `reach` of it for `need` seconds takes its people aboard. It is lost if it is sunk
   or falls behind out of the field */
function stepRescue(dt){
  const R=op.rescue; if(!R||over) return;
  if(!rescue){ if(opClock()<R.after) return;
    const [x,z]=relPos(R.pos), ship=makeFleet(0,{dmg:0,range:0,eva:0,speed:0,...R.fleet,pos:[x,z]});
    ship.ward=ship.rescue=true; fleets.push(ship); rescue={ship,prog:0,done:false,lost:false};
    if(R.lure){ const s=fleets.find(f=>f.team===1&&f.alive&&f.name===R.lure); if(s) s.lurePos=ship.pos.clone(); }
    if(R.log) logEvent(...R.log); return; }
  const s=rescue.ship; if(rescue.done||rescue.lost||!s.alive) return;
  if(fleets.some(f=>f.alive&&f.team===0&&!f.ward&&gap(f,s)<=R.reach)) rescue.prog+=dt;
  s.sub=`${R.sub||'救難信号'}　救助 ${Math.floor(100*Math.min(1,rescue.prog/R.need))}%`;
  if(rescue.prog>=R.need){ rescue.done=rescued=true; s.alive=false; s.el.remove(); burst(s.pos,TEAM_COL[0],12,5,.8); if(R.doneLog) logEvent(...R.doneLog); }
  else if(Math.hypot(s.pos.x-fieldC.x,s.pos.z-fieldC.z)>FIELD_R+10){ rescue.lost=true; s.alive=false; s.el.remove(); if(R.lostLog) logEvent(...R.lostLog); }
}

/* after the fortress falls (op.chase): its guard fleet runs for the exit, and the other enemy fleets come at us to cover it.
   Sinking the guard is a complete victory; if it gets away the operation is still won (user decision 2026-10-04).
   An operation without op.chase, or a guard already sunk, ends at once */
function startChase(){
  const C=op.chase, g=C&&fleets.find(f=>f.team===1&&f.alive&&f.name===C.fleet);
  if(!g){ end(true,false,!!C); return; }
  chase={fleet:g,exit:new THREE.Vector3(C.exit.pos[0],C.exit.alt||0,C.exit.pos[1]),escaped:false};
  chase.from=g.pos.distanceTo(chase.exit);
  g.ai='escape'; g.order=null; g.queue=[];
  for(const f of fleets) if(f.team===1&&f.alive&&f!==g){ f.ai='hunt'; f.leash=1e9; f.cover=true; }
  if(fortress.el) fortress.el.remove(); zoneLines.visible=false; gridMat.uniforms.uZone.value=0;
  exitObj.visible=true; exitObj.position.set(chase.exit.x,chase.exit.y+.2,chase.exit.z);
  makeArrow(g.pos,chase.exit,TEAM_COL[1],{life:6});
  if(C.phase) setPhase(C.phase);
  if(C.log) logEvent(...C.log);
}
function stepChase(){
  if(!chase||over) return; const g=chase.fleet;
  if(!g.alive){ end(true,false,true); return; }
  if(g.pos.distanceTo(chase.exit)<=(op.chase.reach||10)){ chase.escaped=true; g.alive=false; g.el.remove(); unselect(g);
    if(op.chase.escapeLog) logEvent(...op.chase.escapeLog); updateRoster(); end(true); }
}
/* the fortress sends out its defenders as its armour falls (op.fortress.sortie): those fleets leave their posts and hunt.
   With every, one fleet goes every `every` seconds, the one nearest our fleets first */
function stepSorties(){
  if(npcSpaceEnabled(0)||npcSpaceEnabled(1)||!fortress.alive||!fortress.sortie) return;
  const pct=fortress.hpPool/fortress.max;
  for(const s of fortress.sortie){
    if(!s.started){ if(pct>=s.below) continue; s.started=true; s.left=fleets.filter(f=>f.team===1&&f.alive&&s.fleets.includes(f.name)); s.next=gameSec; if(s.log) logEvent(...s.log); }
    while(s.left.length&&gameSec>=s.next){
      const ours=fleets.filter(f=>f.team===0&&f.alive&&!f.convoy), near=f=>Math.min(1e9,...ours.map(o=>o.pos.distanceTo(f.pos)));
      s.left=s.left.filter(f=>f.alive).sort((a,b)=>near(a)-near(b)); const f=s.left.shift(); if(!f) break;
      f.ai='hunt'; f.leash=1e9; f.watchPos=fortress.pos.clone();
      if(s.every){ s.next=gameSec+s.every; logEvent(`${f.name} 迎撃`,`${f.name}が持ち場を離れ、こちらへ向かってくる。`); }
    }
  }
}
let aiTimer=0;
/* pincer (user decision 2026-10-10): a fleet fired on from directions at least 90 degrees apart (up and down count too) fires back
   weaker: two such directions ×0.8, three or more ×0.7 (仮). Only fleets that are firing on it count (guns on the rock too); small
   craft do not, as they always swarm round their target. Counted every half second (f.pinch, f.pinchN, f.pinchBy: one fleet for each
   direction, for the marks round the emblem in loop.js) */
const PINCH=[1,1,.8,.7];
function pincers(){
  for(const f of fleets){ if(!f.alive) continue; const dirs=[], by=[];
    for(const x of fleets){ if(!x.alive||x.team===f.team||x.fireTarget!==f||gap(x,f)>x.range*1.08||bodyBlocks(x.pos,f.pos)) continue;
      const v=new THREE.Vector3().subVectors(x.pos,f.pos); if(v.lengthSq()<1e-6) continue; v.normalize();
      if(dirs.every(d=>d.dot(v)<=0)){ dirs.push(v); by.push(x); } }
    f.pinchN=dirs.length; f.pinch=PINCH[Math.min(dirs.length,3)]; f.pinchBy=by; }
}
/* how far off an attacker stands: an enemy (2026-10-17 夜: or allied) fleet that outranges its target keeps near the edge of its own
   guns (92%), out of the target's reach, instead of closing to 75% (2026-10-10, 仮) */
function outranges(f,t){ return t.kind==='fleet'&&!!t.range&&!t.fixed&&(f.carrierOnly?f.launchMin*.8>t.range:f.range>t.range*1.05); }
function standOff(f,t){ const R=roleMove(f), r=R?roleStand(f,R,t):null; if(r!=null) return r;
  if(f.carrierOnly) return f.launchMin*.8+(t.radius||0);
  return f.range*((f.team===1||f.ally)&&outranges(f,t)?.92:.75)+(t.radius||0); }
/* falling back (user decision 2026-10-17 夜): a fleet fighting with no order of its own (the player's; for the AI's units, a move of their
   own) that outranges its foe keeps its distance by backing off: it keeps its bow on the foe (it does not turn) and goes back at half
   speed (BACK_SPEED), firing at full strength. One that does not outrange its foe stands its ground (only the sideways part of its move).
   Carriers the same (their launch distance). Fire over the stern (the target more than 90 degrees off the bow) is REAR_FIRE of the fire
   ahead, so a fleet running off at full speed fights at a quarter. 数値は仮 */
const BACK_SPEED=.5, REAR_FIRE=.25, _bk=new THREE.Vector3(), _bt=new THREE.Vector3();
function faceTo(f,t,dt){ _bt.subVectors(t.pos,f.pos); if(_bt.lengthSq()>1e-6) swingTo(f.heading,_bt.normalize(),dt*2); }
/* turn a heading toward dir (unit): from dead astern it swings round sideways, as a lerp alone would never turn it */
function swingTo(h,dir,k){ if(h.dot(dir)<-.98) h.set(h.x-dir.z*.3,h.y,h.z+dir.x*.3); h.lerp(dir,Math.min(1,k)).normalize(); }
/* one step of a fight toward its spot `to` round its foe t: true if it moved */
function stepFight(f,to,t,dt,back){
  _bk.subVectors(to,f.pos); _bt.subVectors(t.pos,f.pos); const n=_bk.length(); if(n<=1.2) return false;
  const tl=_bt.length(); if(tl<1e-6||_bk.dot(_bt)>=0){ stepToward(f,to,0,dt); return true; }   // ahead or sideways: as before
  _bt.multiplyScalar(1/tl);
  if(back||backsOff(f,t)) _bk.multiplyScalar(Math.min(speedOf(f)*BACK_SPEED*dt,n)/n);
  else { _bk.addScaledVector(_bt,-_bk.dot(_bt)); const m=_bk.length(); if(m<.05) return false; _bk.multiplyScalar(Math.min(speedOf(f)*dt,m)/m); }
  f.pos.add(_bk); faceTo(f,t,dt); return true; }
/* with no order, a fleet in a fight that outranges its foe backs off from inside its stand-off, bow on the foe, at half speed */
function fallBack(f,t,dt){
  if(!t||!t.alive||!backsOff(f,t)) return false; const RS=roleMove(f), rs=RS?roleStand(f,RS,t):null, R=rs!=null?rs:(f.carrierOnly?f.launchMin*.8:f.range*.92)+(t.radius||0);
  _bk.subVectors(f.pos,t.pos); const d=_bk.length(); if(d>=R-.3||d<1e-6) return false;
  f.pos.addScaledVector(_bk,Math.min(speedOf(f)*BACK_SPEED*dt,R-d)/d); faceTo(f,t,dt); return true; }
/* the fire on t: a quarter over the stern */
function bowK(f,t){ if(f.fixed||f.pit) return 1; _bt.subVectors(t.pos,f.pos); return f.heading.dot(_bt)<0?REAR_FIRE:1; }
/* the side of its target an enemy fleet takes: the way it came in, turned by 0 / ±105 / 180 degrees for the 1st / 2nd, 3rd / 4th
   unit on the same target, give or take 15, and for the 2nd and 3rd 30 degrees above or below it (one over, one under: a pincer
   from above and below, user decision 2026-10-10). The 2nd and 3rd stand more than 90 degrees off the 1st, so they pin it (pincers).
   Every 25–45 s it shifts 10–25 degrees around and up to 10 up or down, so it does not sit still. A spot the rock hides from the target swings round (approach in step). 数値は仮 */
const SLOT_TURN=[0,105,-105,180,50], SLOT_TILT=[0,30,-30,0,0], SLOT_ALT=()=>ALT_MAX-5;   // within the orders' height limit
function slotOf(f,t,dt){
  if(f.slotOn!==t){ f.slotOn=t; f.slotT=25+Math.random()*20;
    const v=new THREE.Vector3().subVectors(f.pos,t.pos); if(v.lengthSq()<1e-6) v.set(0,0,1);
    f.slotH=v.clone().setY(0); if(f.slotH.lengthSq()<1e-6) f.slotH.set(0,0,1); f.slotH.normalize();
    const RP=roleMove(f), k=Math.min(Math.max(claimsOn(t,f),RP&&RP.role==='pincer'?1:0),SLOT_TURN.length-1), flip=Math.random()<.3?-1:1;   // 艦種別の動き: a destroyer goes round (the 2nd place on)
    f.slotH.applyAxisAngle(_up,(SLOT_TURN[k]+(Math.random()-.5)*30)*Math.PI/180);
    f.slotP=SLOT_TILT[k]?flip*SLOT_TILT[k]*Math.PI/180:Math.max(-.5,Math.min(.5,Math.asin(v.normalize().y))); }
  else if((f.slotT-=dt)<=0){ f.slotT=25+Math.random()*20; f.slotH.applyAxisAngle(_up,(Math.random()<.5?-1:1)*(10+Math.random()*15)*Math.PI/180);
    f.slotP=Math.max(-.8,Math.min(.8,f.slotP+(Math.random()-.5)*.35)); }
  /* not above or below the field's height limit */
  const R=standOff(f,t); if(Math.abs(t.pos.y+Math.sin(f.slotP)*R)>SLOT_ALT()) f.slotP=-f.slotP;
  if(!f.slot) f.slot=new THREE.Vector3();
  return f.slot.copy(f.slotH).multiplyScalar(Math.cos(f.slotP)).setY(Math.sin(f.slotP));
}
/* the side of its target an allied fleet takes (user decision 2026-10-13: allies pincer too, and use up and down). Allies on one foe
   share one base side (the side facing the post of the first to come; before, each closed straight in from its own post and they
   stood in one heap, then all on their own side of it, under 90 degrees apart). The k-th of them (the lowest place not taken) turns
   from it by ALLY_TURN[k] (give or take 10; which way round is the group's: the 2nd takes the side whose spot is in reach of fewer of
   the other enemies (ALLY_EXPOSED each) and nearer its post (ALLY_POST_W a unit), so it does not go round into the next enemy unit)
   and tilts ALLY_TILT[k] up or down (one over, one under; the first a little either way): the 2nd and
   3rd stand over 105 degrees off the 1st and off each other, so two pin the foe and three pin it from three sides (pincers),
   like the enemy's slotOf. Within ±SLOT_ALT of the field's plane. A spot the rock hides swings round (approach in step). 数値は仮 */
const ALLY_TURN=[0,115,-115,180,55,-55], ALLY_TILT=[0,25,-25,0,-30,30], ALLY_EXPOSED=40, ALLY_POST_W=.3;
function allyBase(f,t,v){ v.subVectors(f.post,t.pos).setY(0); if(v.lengthSq()<1){ v.subVectors(f.pos,t.pos).setY(0); if(v.lengthSq()<1e-6) v.set(0,0,1); } return v.normalize(); }
function allySlot(f,t){
  if(!f.slot) f.slot=new THREE.Vector3();
  if(f.slotOn!==t){ f.slotOn=t;
    const mates=fleets.filter(x=>x!==f&&x.ally&&x.alive&&x.slotOn===t&&x.order&&x.order.target===t), lead=mates.find(x=>x.slotBase);
    f.slotBase=lead?lead.slotBase.clone():allyBase(f,t,new THREE.Vector3());
    f.slotFlip=lead?lead.slotFlip:Math.random()<.5?-1:1;
    const RP=roleMove(f), taken=new Set(mates.map(x=>x.slotK)); let k=RP&&RP.role==='pincer'?1:0; while(taken.has(k)&&k<ALLY_TURN.length-1) k++; f.slotK=k;   // 艦種別の動き: a destroyer goes round (the 2nd place on)
    /* which way round: the group's side, chosen by the first to go round (the side less in reach of the other enemies, and nearer its post) */
    let side=(mates.find(x=>x.slotSide)||{}).slotSide;
    if(!side&&ALLY_TURN[k]%180){ const R=standOff(f,t), cost=g=>{ const q=f.slotBase.clone().applyAxisAngle(_up,g*ALLY_TURN[k]*Math.PI/180).multiplyScalar(R).add(t.pos);
        let c=q.distanceTo(f.post)*ALLY_POST_W; for(const e of fleets) if(e.team===1&&e.alive&&e.seen&&e!==t&&q.distanceTo(e.pos)<(e.range||0)+4) c+=ALLY_EXPOSED; return c; };
      side=cost(1)<=cost(-1)?1:-1; mates.forEach(x=>{ x.slotSide=side; }); }
    f.slotSide=side||0;
    f.slotA=((side||1)*ALLY_TURN[k]+(Math.random()-.5)*20)*Math.PI/180;
    f.slotP=(k?f.slotFlip*ALLY_TILT[k]:(Math.random()-.5)*16)*Math.PI/180; }
  const R=standOff(f,t); if(Math.abs(t.pos.y+Math.sin(f.slotP)*R)>SLOT_ALT()) f.slotP=-f.slotP;
  return f.slot.copy(f.slotBase).applyAxisAngle(_up,f.slotA).multiplyScalar(Math.cos(f.slotP)).setY(Math.sin(f.slotP));
}
/* 第4節 hold (user decision 2026-10-13, in place of "stop where it is"): with every enemy down, ships and batteries alike, the allies
   spread out and wait near the habitat blocks, just outside the civilian zone (never inside). Each unit takes the spot that is
   nearest to it, counting each unit already waiting at that block as WAIT_SHARE further, and passing over a block that already has
   its even share of the waiting units (six to three blocks: two each), so they go to different blocks first; the block it is to guard
   later (protect:'block:N') counts WAIT_OWN nearer,
   on the block's outer side (away from the rock, between the people and where an enemy would come from), turned by WAIT_TURN,
   WAIT_GAP outside the zone's edge, raised or lowered by WAIT_ALT, and at least WAIT_SEP from every other unit's spot. 数値は仮 */
const WAIT_GAP=5, WAIT_SHARE=60, WAIT_OWN=30, WAIT_SEP=14, WAIT_TURN=[0,45,-45,90,-90,135,-135], WAIT_ALT=[0,8,-8,6,-6,4,-4];
function waitSpot(f){
  if(f.waitAt) return f.waitAt;
  const others=fleets.filter(x=>x!==f&&x.ally&&x.alive&&x.waitAt), R=op.civil.r; let best=null,bb=null,bs=1e9;
  const cap=Math.ceil(fleets.filter(x=>x.ally&&x.alive&&x.hold&&x.mode==='guard').length/blocks.length);
  for(const b of blocks){ const out=new THREE.Vector3().subVectors(b.pos,bodyC).setY(0); if(out.lengthSq()<1e-6) out.set(0,0,1); out.normalize();
    const on=others.filter(x=>x.waitBlock===b).length, full=on>=cap?1e4:0, own=f.protect==='block:'+b.i?WAIT_OWN:0;
    WAIT_TURN.forEach((a,i)=>{ const p=out.clone().applyAxisAngle(_up,a*Math.PI/180).multiplyScalar(R+WAIT_GAP).add(b.pos); p.y+=WAIT_ALT[i]*(f.id%2?1:-1);
      if(blocks.some(c=>p.distanceTo(c.pos)<R+1)||op.body&&p.distanceTo(bodyC)<bodySurface(p,op.body.r)+4) return;
      if(others.some(x=>x.waitAt.distanceTo(p)<WAIT_SEP)) return;
      const s=p.distanceTo(f.pos)+on*WAIT_SHARE+full-own; if(s<bs){ bs=s; best=p; bb=b; } }); }
  f.waitAt=best; f.waitBlock=bb; return best;
}
/* a help to the above, not the main rule (user decision 2026-10-13: spread the targets first; spacing only helps where all must go
   for one foe, e.g. 第4節 when one garrison unit is all there is). Allied fleets in a fight keep a little room between them: two attacking allies closer than their ship discs plus
   ALLY_GAP push apart (at up to half their speed), and one pressed against another fleet of ours steps aside (ours are not moved).
   Only while attacking: not on the way to a point or waiting at the post, nor for the batteries, the escorts on the way out (leave)
   or the guards beside what they protect (protect: their own spacing). 数値は仮 */
const ALLY_GAP=2, ALLY_PUSH=.5;
const discR=f=>Math.sqrt(f.n)*1.35*(f.scale||1);
function spreadAllies(dt){
  const al=fleets.filter(f=>f.ally&&f.alive&&!f.fixed&&f.mode==='guard'&&f.order&&f.order.type==='attack');
  al.forEach((f,i)=>{ for(const g of fleets){ const j=al.indexOf(g), both=j>=0; if(g===f||both&&j<i||!g.alive||g.team!==0||g.fixed||g.ghost) continue;   // each pair of allies once
    _v.subVectors(f.pos,g.pos); const d=_v.length(), want=discR(f)+discR(g)+ALLY_GAP; if(d>=want) continue;
    if(d<1e-6) _v.set(f.id%2?1:-1,0,0); else _v.multiplyScalar(1/d); _v.y*=.5;
    const m=Math.min((want-d)/(both?2:1),speedOf(f)*ALLY_PUSH*dt);
    f.pos.addScaledVector(_v,m); if(both) g.pos.addScaledVector(_v,-m); } });
}
/* one step toward a point, round the body if it is in the way; it stops `stop` short of the point (detour: a fleet's own fixed lean) */
function stepToward(f,to,stop,dt){
  const d=f.pos.distanceTo(to); if(d<=(stop||1.2)) return;
  const w=detour(f.pos,to,f.id); _v.subVectors(w||to,f.pos); const n=_v.length(); if(n<1e-6) return; _v.multiplyScalar(1/n);
  f.pos.addScaledVector(_v,Math.min(speedOf(f)*dt,w?n:d-stop)); f.heading.lerp(_v,Math.min(1,dt*3)).normalize(); turnMarch(f,_v,dt);
}
/* guard fleets answer only foes near their post; hunt fleets chase any foe in sight and otherwise wait at their watch point */
const SCOUT_KEEP=.7;
function nearestOf(f,list){ let b=null,bd=1e9; for(const p of list){ const d=p.pos.distanceTo(f.pos); if(d<bd){bd=d;b=p;} } return b; }
function moveTo(f,x,y,z){ if(f.order&&f.order.type==='move'&&f.order.dest.distanceTo(_w.set(x,y,z))<4) return; f.order={type:'move',dest:new THREE.Vector3(x,y,z)}; }
/* scout: never fights. It keeps watch on what it has found from a distance, and otherwise patrols points
   around the moving field (patrol: [[x,z],…] relative to the field centre, at its watch alt), or makes for a lure */
function scoutAI(f,foes){
  const t=nearestOf(f,foes.filter(x=>canSee(f,x)));   // only what it sees itself
  if(t){ const keep=sightOf(f)*concealOf(t)*SCOUT_KEEP*(f.inCloud?CLOUD_SIGHT:1)*(t.inCloud?CLOUD_SIGHT:1);
    _v.subVectors(f.pos,t.pos); if(_v.lengthSq()<1e-6) _v.set(0,0,-1); _v.setLength(keep).add(t.pos);
    moveTo(f,_v.x,_v.y,_v.z); return; }
  if(f.lurePos){ if(f.pos.distanceTo(f.lurePos)>6) moveTo(f,f.lurePos.x,f.lurePos.y,f.lurePos.z); return; }
  const P=f.patrol||[[0,-100]]; f.pi=(f.pi||0)%P.length;
  const [x,z]=relPos(P[f.pi]), y=f.watch&&f.watch.alt||0;
  if(Math.hypot(f.pos.x-x,f.pos.z-z)<8) f.pi++; else moveTo(f,x,y,z);
}
/* pursuer: attacks what the enemy can see; otherwise goes to where one of ours was last seen, then searches the clouds
   ahead along the lane, nearest first */
function pursueAI(f,foes){
  const t=nearestOf(f,foes);
  if(t){ if(!(f.order&&f.order.target===t)) order(f,{type:'attack',target:t}); return; }
  if(lastSpot&&f.spotDone!==lastSpot.t){ const p=lastSpot.pos;
    if(f.pos.distanceTo(p)<8) f.spotDone=lastSpot.t; else { moveTo(f,p.x,p.y,p.z); return; } }
  if(!f.searched) f.searched=new Set();
  let c=null,bd=1e9; for(const k of clouds){ if(f.searched.has(k)||k.c.z<f.pos.z-k.r) continue; const d=k.c.distanceTo(f.pos); if(d<bd){bd=d;c=k;} }
  if(!c){ moveTo(f,fieldC.x,f.pos.y,fieldC.z); return; }
  if(bd<c.r*.5) f.searched.add(c); else moveTo(f,c.c.x,c.c.y,c.c.z);
}
/* withdraw (第2節: the main force, out of deuterium, turns back; user decision 2026-10-12): it stops fighting (holds its fire, launches
   nothing, calls its craft home), makes north out of the field and leaves the battle once WITHDRAW_OUT beyond the edge. Set by events の ai */
const WITHDRAW_OUT=20;
function withdrawAI(f){
  if(!f.withdrawing){ f.withdrawing=true; f.stance='evade'; f.order=null; f.queue=[]; f.strike=null;
    for(const w of wings) if(w.alive&&w.carrier===f&&w.state==='attack'){ w.state='return'; w.target=null; }
    f.outPos=new THREE.Vector3(f.pos.x,f.pos.y,fieldC.z-FIELD_R-WITHDRAW_OUT*3); }
  if(Math.hypot(f.pos.x-fieldC.x,f.pos.z-fieldC.z)>FIELD_R+WITHDRAW_OUT){ f.alive=false; f.left=true; f.el.remove(); dropArrow(f.arrow); f.arrow=null; unselect(f); updateRoster(); return; }
  if(!f.order){ if(f.pos.distanceTo(f.outPos)<4) f.outPos.z-=FIELD_R; f.order={type:'move',dest:f.outPos.clone()}; }   // still inside (the field came along): further north
}
/* 第4節: shield fleets fall back beside their habitat block once hurt (the people there are their cover); raiders go for a block and
   shoot it (sim.js fireTargetOf: a ship in the way first) */
function shieldAI(f){
  if(f.sheltered||!f.blockAt||f.ships.length>=f.n*(f.below??.5)) return;
  f.sheltered=true; const b=f.blockAt.pos; f.post.copy(b).addScaledVector(_w.copy(b).setY(0).normalize(),5); f.leash=f.range+6; f.order=null;
  if(!shieldSaid&&op.shieldLog){ shieldSaid=true; logEvent(...op.shieldLog); }
}
function raidAI(f){
  const b=f.raidBlock&&f.raidBlock.alive?f.raidBlock:nearestOf(f,blocks); f.raidBlock=b; if(!b) return;
  if(gap(f,b)>f.range*.65){ _w.subVectors(f.pos,b.pos).setY(0); if(_w.lengthSq()<1e-6) _w.set(0,0,1); _w.setLength(b.radius+f.range*.5).add(b.pos); moveTo(f,_w.x,b.pos.y,_w.z); }
  else if(f.order&&f.order.type==='move') f.order=null;
}
/* 第4節: the unit going for the carrier (prey:'carrier') stands off outside the civilian zones within reach of it, so it can be fired on.
   It puts only a third of its fire on the carrier (fireTargetOf; user decision 2026-10-10: Yukon is targeted a little) */
function carrierRaidAI(f){
  /* the nearest of 16 spots around the carrier at 0.8 of its reach that is outside every zone and clear of the rock */
  const c=opCarrier, R=f.range*.8, Z=op.civil.r+2; let best=null,bd=1e9;
  for(let i=0;i<16;i++){ const a=i/16*Math.PI*2; _v.set(c.pos.x+Math.cos(a)*R,c.pos.y+4,c.pos.z+Math.sin(a)*R);
    if(blocks.some(b=>Math.hypot(_v.x-b.pos.x,_v.z-b.pos.z)<Z)||_v.distanceTo(bodyC)<bodySurface(_v,op.body.r)+4) continue;
    const d=_v.distanceTo(f.pos); if(d<bd){bd=d;best=_v.clone();} }
  if(!best) return;
  if(f.pos.distanceTo(best)>2) moveTo(f,best.x,best.y,best.z); else if(f.order&&f.order.type==='move') f.order=null;
}
/* which foe to go for (2026-10-10, so that not every unit goes for the same one): near the fleet itself, weakened, and not already
   taken by two others of its side (a second is welcome: two from both sides pin it, pincers). Each fleet weighs each foe a little differently (jit, 0.85–1.15), and it keeps its target
   unless another is clearly better (PICK_KEEP). A fleet marked preyLast is gone for last (第4節: ウォン中将's own, who lives on in the
   story). Guard fleets still answer only foes within their leash of their post.
   Allied fleets (allyAI) choose the same way, measured from their post (each keeps to its own part of the field), with one rule
   of their own (user decision 2026-10-13, after they all went for the same nearest foe and bunched up: spread the targets): a foe
   that more than ALLY_SHARE_MAX of the allied force is already going for is passed over for another in reach; with no other, that one
   (with several, all over it: the one fewest go for). The enemy's batteries on the rock are foes like the ships and count the same
   (user decision 2026-10-13); what an ally is on its way to (f.aim) counts as well as its attack order.
   The force is counted in units, not ships (2026-10-13: in the runs both gave the same; units is what the player sees).
   op.allySplit (第4節, user decision 2026-10-14: not all of them on one foe; split those who hold their posts from those who attack,
   the same way as the targets are shared out): no fallback, even with one foe; a foe over ALLY_SHARE_MAX is left to those on it, and
   an ally with nothing left to go for holds its post (allyAI). 数値は仮 */
const PICK_MAX=2, PICK_KEEP=.75, ALLY_SHARE_MAX=.3;
function claimsOn(t,f){ let n=0; for(const x of fleets) if(x!==f&&x.team===f.team&&!x.ally===!f.ally&&x.alive&&x.order&&x.order.target===t) n++; return n; }
/* the share of the allied force (alive, able to move, not on its way out) other than f that is going for t */
function allyForce(){ return fleets.filter(x=>x.ally&&x.alive&&!x.fixed&&x.mode!=='leave'); }
function shareOn(t,f,force){ let on=0; for(const x of force) if(x!==f&&(x.aim===t||x.order&&x.order.target===t)) on++; return force.length?on/force.length:0; }
function jitOf(f,t){ if(!f.jit) f.jit=new Map(); let j=f.jit.get(t.id); if(j==null){ j=.85+Math.random()*.3; f.jit.set(t.id,j); } return j; }
function pickFoe(f,foes,hunt){
  const cur=f.ally&&f.aim&&f.aim.alive?f.aim:f.order&&f.order.type==='attack'?f.order.target:null, from=f.ally?f.post:f.pos, R=roleMove(f); let best=null,bs=1e9,cs=1e9;
  if(!hunt) foes=foes.filter(p=>p.pos.distanceTo(f.post)<f.leash);
  /* allies: only foes not over ALLY_SHARE_MAX; if every one is, those with the smallest share (so six on two foes go three and three) */
  if(f.ally&&op.allySplit){ const force=allyForce(); foes=foes.filter(p=>p===cur&&shareOn(p,f,force)<=ALLY_SHARE_MAX+1e-9||shareOn(p,f,force)<ALLY_SHARE_MAX-1e-9); }
  else if(f.ally&&foes.length>1){ const force=allyForce(), sh=new Map(foes.map(p=>[p,shareOn(p,f,force)])), lo=Math.min(...sh.values());
    foes=foes.filter(p=>sh.get(p)<=Math.max(ALLY_SHARE_MAX,lo+1e-9)); }
  for(const p of foes){
    const c=f.ally?0:claimsOn(p,f), hp=p.n?p.ships.length/p.n:1, s=p.pos.distanceTo(from)*(c>=PICK_MAX?3:1+c*.1)*(.7+.3*hp)*(p.preyLast?4:1)*(f.gateFirst&&gateBound(p)?GATE_FIRST:1)*jitOf(f,p)*(R?aimK(f,R,p):1);
    if(p===cur) cs=s; if(s<bs){ bs=s; best=p; } }
  return cur&&cs*PICK_KEEP<=bs?cur:best;
}
/* 艦種別の動き (user decision 2026-10-22, docs/spec.md「CPU の行動規範」; the table and its numbers, all 仮, are WOS_DATA.roles in
   data/ships.js). Only in an operation marked roleAI (第6節 on): elsewhere roleOf is null and nothing below runs, so 第1〜5節 and the
   exercise play exactly as before. The operation comes first: what it gives a unit (ai, leash, fallBack, retreat, drops…) stands, and
   the role fills in only what it leaves open. The enemy's and the allies' units (roleMove) take from it which foe, where to stand and
   when to fall back; the player's own (team 0, not allied) only which foe their guns pick with no order of theirs (fireTargetOf), and
   the craft of every carrier which target (craftTarget). A unit's class is its highest (ROLES.rank, as for the names of mixed units) */
const ROLES=WOS_DATA.roles;
function topClass(f){ if(f.roleCls!==undefined) return f.roleCls; const by=f.comp||(f.type?{[f.type]:1}:{}); let b=null,bi=-1;
  for(const [t,c] of Object.entries(by)){ const i=ROLES.rank.indexOf(t); if(c>0&&i>bi){ bi=i; b=t; } } return f.roleCls=b; }
const sideOf=f=>f.team===1?'mars':'earth';
function roleOf(f){ if(!op.roleAI||!f) return null; const T=ROLES[sideOf(f)];
  if(f.kind==='wing') return T.crafts&&T.crafts[f.type]||null;
  if(f.kind!=='fleet'||f.fixed||f.convoy||f.rescue||f.ghost) return null; const c=topClass(f); return c&&(T[c]||ROLES.earth[c])||null; }
/* the AI's own units: the enemy's and the allies' (the player's only aim) */
function roleMove(f){ return f&&(f.team===1||f.ally)?roleOf(f):null; }
const craftRole=(team,type)=>op.roleAI?(ROLES[team===1?'mars':'earth'].crafts||{})[type]||null:null;
function classOf(t){ return t.kind==='wing'?t.type:t.kind==='fleet'?topClass(t)||'gen':t.kind; }
const heavyOf=t=>ROLES.heavy[classOf(t)]||(t.kind==='fleet'?1:0);
/* a friend of f (same side, alive, under way) of one of these classes, nearest to p within r */
function friendOf(f,p,cls,r=1e9,ok){ let b=null,bd=r; for(const x of fleets){ if(x===f||!x.alive||x.team!==f.team||x.fixed||x.convoy||x.ghost||x.left||!cls.includes(topClass(x))||ok&&!ok(x)) continue;
  const d=x.pos.distanceTo(p); if(d<bd){ bd=d; b=x; } } return b; }
/* the factor on how far a foe t seems to f (smaller: sooner): prefer / avoid by class; craft near the friends it guards (傘, 盾);
   the heavy ship a battleship or cruiser of ours fires on, or that our W.A.S. are on (mark, the destroyers); a unit with no friend near (stray) */
function aimK(f,R,t){ const K=ROLES.k, c=classOf(t); let k=1;
  if(t.kind==='wing'&&R.guard){ if(friendOf(f,t.pos,R.guard,R.near)) k*=K.prefer; }
  else if(R.prefer&&R.prefer.includes(c)) k*=K.prefer; else if(R.avoid&&R.avoid.includes(c)) k*=K.avoid;
  if(R.mark&&t.kind==='fleet'&&(R.mark==='was'?wings.some(w=>w.alive&&w.team===f.team&&w.type==='was'&&w.state==='attack'&&w.target===t)
    :heavyOf(t)>=ROLES.heavy.cl&&fleets.some(x=>x!==f&&x.alive&&x.team===f.team&&(x.fireTarget===t||x.order&&x.order.target===t)&&['bb','cl'].includes(topClass(x))))) k*=K.mark;
  if(R.stray&&t.kind==='fleet'&&!fleets.some(x=>x!==t&&x.alive&&x.team===t.team&&!x.fixed&&x.pos.distanceTo(t.pos)<R.stray)) k*=K.prefer;
  return k; }
/* like nearestFoe, by a score of its own (u, its gap) */
function bestFoe(f,maxD,ok,score){ let best=null,bs=1e9;
  for(const u of units()){ if(!u.alive||u.team===f.team||!u.seen||u.ghost||spares(f,u)||ok&&!ok(u)) continue; const d=gap(f,u);
    if(d>=maxD||f.kind!=='wing'&&bodyBlocks(f.pos,u.pos)) continue; const s=score(u,d); if(s<bs){ bs=s; best=u; } }
  return best; }
/* the guns' foe within reach: the anchor (battleship) the heaviest, the others by aimK */
function roleFoe(f,R,maxD,ok){ return bestFoe(f,maxD,ok,R.role==='anchor'?(u,d)=>d-1e3*heavyOf(u):(u,d)=>d*aimK(f,R,u)); }
/* the craft's target after the order, the enemy craft and (the W.A.S.) what fires on their carrier: by aimK, preyLast last */
function roleCraftFoe(u,R,maxD){ const ok=t=>t.kind==='fleet'&&craftMayHit(u,t)&&!(u.team===0&&op.civil&&inZone(t)), sc=(t,d)=>d*aimK(u,R,t);
  return bestFoe(u,maxD,t=>!t.preyLast&&ok(t),sc)||bestFoe(u,maxD,ok,sc); }
/* how far it stands off (null: as before): carriers at their launch distance, the eye outside the foe's reach, else stand × range */
function roleStand(f,R,t){ const r=t.radius||0;
  if((R.role==='base'||R.role==='mother')&&f.hangars.length) return f.launchMin*.8+r;
  if(R.role==='eye') return Math.max(f.range*.92,(t.range||0)*1.05+3)+r;
  return R.stand?f.range*R.stand+r:null; }
/* backing off from a foe inside its stand-off: never the anchor, always the edge (寄られたら下がる), else as before (it outranges it) */
function backsOff(f,t){ const R=roleMove(f); if(R&&R.role==='anchor') return false; if(R&&R.role==='edge') return t.kind==='fleet'&&!t.fixed; return outranges(f,t); }
const _rv=new THREE.Vector3();
/* the spot behind `of` as seen from `from` (a unit or a point), `gap` beyond both units' discs */
function behindOf(of,from,f,gap){ _rv.subVectors(of.pos,from.pos||from).setY(0); if(_rv.lengthSq()<1e-6) _rv.set(0,0,f.team===1?-1:1); return _rv.setLength(discR(of)+discR(f)+gap).add(of.pos).clone(); }
/* where the foe is, seen from f: the middle of the foes within ROLES.foeSide of it (steadier than the nearest in a melee), else the nearest */
function foeSide(f,foes){ let n=0; const c=new THREE.Vector3(); for(const e of foes) if(e.alive&&!e.fixed&&e.pos.distanceTo(f.pos)<ROLES.foeSide){ c.add(e.pos); n++; }
  if(n) return c.multiplyScalar(1/n); const e=nearFoe(f,foes); return e&&e.pos.clone(); }
function nearFoe(f,foes,ok){ let b=null,bd=1e9; for(const e of foes){ if(!e.alive||e.fixed||ok&&!ok(e)) continue; const d=e.pos.distanceTo(f.pos); if(d<bd){ bd=d; b=e; } } return b; }
/* the craft a carrier has left, of what it had (aboard, out and in reserve) */
function craftN(f){ let n=0; for(const h of f.hangars){ n+=h.reserve; for(const q of h.squads) n+=q.state==='out'&&q.wing?q.wing.n:q.n; } return n; }
function craftLeft(f){ const n=craftN(f); if(f.roleCraft0==null) f.roleCraft0=n; return f.roleCraft0?n/f.roleCraft0:1; }
/* before the foe is picked: falling back (back; never when the operation gives the unit a way back of its own), the eye that a longer
   gun comes for (behind a battleship), the carrier closed on (behind a frigate). True when it has its orders for this round */
function roleFirst(f,R,foes){ f.roleSpot=null;
  if(R.back&&f.fallBack==null&&!f.retreat&&!f.roleFell&&(R.role==='base'?f.hangars.length&&craftLeft(f)<R.back:f.ships.length<f.n*R.back)) f.roleFell=true;
  let s=null;
  if(f.roleFell){ const H=friendOf(f,f.pos,ROLES.rank.filter(c=>ROLES.heavy[c]>=ROLES.heavy.cl),1e9,x=>!x.roleFell), e=H&&foeSide(H,foes);
    s=H&&e?behindOf(H,e,f,ROLES.behind):H?H.pos.clone():f.home; }
  else if(R.shy){ const e=nearFoe(f,foes,e=>e.range>f.range&&gap(e,f)<e.range+R.shy);
    if(e){ const B=friendOf(f,f.pos,['bb']); s=B?behindOf(B,e,f,ROLES.behind):_rv.subVectors(f.pos,e.pos).setLength(e.range+R.shy+2).add(e.pos).clone(); } }
  else if(R.close){ const e=nearFoe(f,foes,e=>gap(e,f)<R.close);   // behind a frigate, but never toward the foe: else straight away from it
    if(e){ const F=friendOf(f,f.pos,['ff']), d=f.pos.distanceTo(e.pos); s=F&&behindOf(F,e,f,3); if(!s||s.distanceTo(e.pos)<d) s=_rv.subVectors(f.pos,e.pos).setLength(Math.max(d+5,R.close+5)).add(e.pos).clone(); } }
  if(!s) return false;
  if(f.order&&f.order.type==='attack') f.order=null;
  if(f.pos.distanceTo(s)>2) moveTo(f,s.x,s.y,s.z); else if(f.order&&f.order.type==='move') f.order=null;
  return true; }
/* with the foe picked (or none): where it stands. f.roleSpot (the spot it fights from instead of its side of the foe, step) or, with no
   foe, a move of its own; true when it has its orders. The shield (bait) in front of the assault ship it goes with; the assault ship with
   its W.A.S. out keeps behind its shield; the eye of the Republic ahead of the assault ships; the umbrella and the core near their battleship */
function rolePlace(f,R,threat,foes){ f.roleWard=null;
  if(R.role==='bait'){ const M=friendOf(f,f.pos,['mas','masc'],R.reach); if(!M) return false; f.roleWard=M;
    const t=M.order&&M.order.type==='attack'&&M.order.target.alive?M.order.target:threat||nearFoe(M,foes);
    if(t) _rv.subVectors(t.pos,M.pos).setY(0); else _rv.copy(M.heading).setY(0); if(_rv.lengthSq()<1e-6) _rv.set(0,0,1);
    const s=_rv.setLength(discR(M)+discR(f)+R.front).add(M.pos).clone(); if(threat){ f.roleSpot=s; return false; }
    if(f.pos.distanceTo(s)>2) moveTo(f,s.x,s.y,s.z); else if(f.order&&f.order.type==='move') f.order=null; return true; }
  if(R.role==='mother'&&threat&&wings.some(w=>w.alive&&w.carrier===f)){ const F=friendOf(f,f.pos,['ff'],f.launchR,x=>x.roleWard===f);
    if(F){ _rv.subVectors(F.pos,threat.pos); if(_rv.lengthSq()>1e-6) f.roleSpot=_rv.setLength(roleStand(f,R,threat)??standOff(f,threat)).add(threat.pos).clone(); } return false; }
  if(threat) { if(R.stay&&!f.ownPost) f.roleWard=friendOf(f,f.pos,R.stay.of); return false; }
  if(R.ahead){ const M=friendOf(f,f.pos,['mas','masc']); if(!M) return false; const e=nearFoe(M,foes);
    if(e) _rv.subVectors(e.pos,M.pos).setY(0); else _rv.copy(M.heading).setY(0); if(_rv.lengthSq()<1e-6) _rv.set(0,0,1);
    const s=_rv.setLength(R.ahead).add(M.pos).clone(); if(e&&s.distanceTo(e.pos)<(e.range||0)+4) s.sub(e.pos).setLength((e.range||0)+4).add(e.pos);
    if(f.pos.distanceTo(s)>2) moveTo(f,s.x,s.y,s.z); else if(f.order&&f.order.type==='move') f.order=null; return true; }
  /* ownPost (第6節, 2026-10-24): a unit the operation gives a post of its own (a flank) does not keep by a battleship */
  if(R.stay&&!f.ownPost){ const W=f.roleWard=friendOf(f,f.pos,R.stay.of); if(!W) return false; if(f.order&&f.order.type==='attack') f.order=null;
    if(f.pos.distanceTo(W.pos)>R.stay.r){ _rv.subVectors(f.pos,W.pos); if(_rv.lengthSq()<1e-6) _rv.set(1,0,0); const s=_rv.setLength(R.stay.r*.6).add(W.pos); moveTo(f,s.x,s.y,s.z); }
    else if(f.order&&f.order.type==='move'&&f.order.dest.distanceTo(W.pos)>R.stay.r) f.order=null;
    return true; }
  return false; }
/* the spot it fights from, held in: the anchor within leash × hold of its post (a hunting one goes as the operation says), the umbrella and
   the core within stay.r of their battleship (or carrier). True when it was held in: it may then back toward it (bow on the foe, stepFight) */
function roleClamp(f,R,p){ let held=false;
  if(R.role==='anchor'&&R.hold&&f.ai!=='hunt'&&f.leash){ const L=f.leash*R.hold; if(p.distanceTo(f.post)>L){ p.sub(f.post).setLength(L).add(f.post); held=true; } }
  const W=f.roleWard; if(R.stay&&W&&W.alive&&p.distanceTo(W.pos)>R.stay.r){ p.sub(W.pos).setLength(R.stay.r).add(W.pos); held=true; }
  return held; }
/* ドクトリンの型 (user decision 2026-10-22, docs/spec.md「CPU の行動規範」; the doctrines and their numbers, all 仮, are WOS_DATA.doctrines in
   data/ships.js). Only the Republic's units (team 1), and only in an operation with packs: elsewhere `packs` is empty and nothing below runs.
   A pack puts its units (op.packs[].fleets, by name) into its doctrine's slots by class and runs them through the steps: each step gives
   each slot a move, and a signal (next, or `after` minutes) moves the pack on. The operation comes first (enemyAI deals with its own ai,
   fallBack and events before this, and a guard goes nowhere past its leash); the doctrine's goal and spots come before the role's
   (roleFirst / rolePlace are skipped); which foe the guns fire on is left to the role (fireTargetOf). No signal is told by talk or marks */
const DOCTRINES=WOS_DATA.doctrines&&WOS_DATA.doctrines.mars||{}, _pk=new THREE.Vector3();
let packs=[], packCue={};
/* start may be a cue's name instead of minutes (第6節, 2026-10-24: 'ignite', 'descend', 'land'): the pack waits until packCue[name] is set
   (stepNukes sets them) */
function initPacks(){ packCue={}; packs=(op.packs||[]).filter(P=>DOCTRINES[P.doctrine]).map(P=>({...P,D:P.holdR!=null?{...DOCTRINES[P.doctrine],holdR:P.holdR}:DOCTRINES[P.doctrine],step:0,t0:null,mem:[],G:null,back:false,turned:{},postV:P.post?packVec(P.post):null})); }
const opMin=()=>opClock();
function packVec(a){ return new THREE.Vector3(a[0],a[2]||0,a[1]); }
const packMove=f=>{ const P=f.pack, S=P.D.steps[P.step]; return P.back?'back':S[f.packSlot]||S.all||'hold'; };
const packMates=(f,ok)=>f.pack.mem.filter(x=>x!==f&&x.alive&&ok(x));
/* spare:[艦種…] (第6節, 2026-10-24: the line does not go for the battleships): the pack's hold (wall and rim) never picks these classes
   (its guns still fire on them in reach, by the role; the reserve goes for what hit the ward, a battleship too: 予備の W.A.S. に削られる) */
const packSpares=(P,e)=>!!(P.spare&&e.kind==='fleet'&&P.spare.includes(topClass(e)));
/* the goal: the first of op.packs[].goal (a unit's name or a class) that is there, the one it had while that still holds.
   'nuke' (第6節, 2026-10-27): the battleships with the warheads once they have left their units (on their way down to the mine, or settled) */
const isNukeBB=x=>!!x.nukeSt&&x.nukeSt!=='gone';
function packGoal(P,c){ for(const g of [].concat(P.goal||[])){ const L=fleets.filter(x=>x.team===0&&x.alive&&!x.convoy&&!x.ghost&&(g==='nuke'?isNukeBB(x):x.name===g||!x.fixed&&topClass(x)===g));
  if(L.length) return L.includes(P.G)?P.G:L.reduce((a,b)=>a.pos.distanceTo(c)<=b.pos.distanceTo(c)?a:b); } return null; }
function approachSpot(f){ const P=f.pack, F=P.from&&P.from[f.packK%P.from.length]; if(F) _pk.set(F[0],F[2]||0,F[1]); else _pk.subVectors(f.pos,P.G.pos);
  if(_pk.lengthSq()<1e-6) _pk.set(0,0,-1); return _pk.setLength(P.D.gather||55).add(P.G.pos).clone(); }
/* hold / hide: the doctrine's spot round the ward (front, rim, shadow), else where it was when the step began.
   The shadow is behind the body when there is one, else behind the ward; shade:'ward' (第6節, 2026-10-24: the line out in empty space,
   far from Denali) puts it behind the ward even with a body, and the reserve goes over or under the ward, not the rock (packOverC) */
const packShade=P=>op.body&&P.shade!=='ward';
function packAt(f){ const P=f.pack, D=P.D, A=D.at&&D.at[f.packSlot], W=P.wardPos, d=P.face;
  if(!A||!W) return f.packAt||(f.packAt=f.pos.clone());
  if(A==='front') return d.clone().setLength(D.front||10).add(W);
  if(A==='rim') return d.clone().applyAxisAngle(_up,(f.packK%2?-70:70)*Math.PI/180).setLength(D.rim||28).add(W);
  const C=packShade(P)?bodyC:W; return d.clone().setLength(-((packShade(P)?op.body.r*BODY_OUT:0)+(D.shadow||30))).add(C); }
function callHome(f){ f.strike=null; if(f.order&&f.order.type==='attack') f.order=null; let out=false;
  for(const w of wings) if(w.alive&&w.carrier===f){ out=true; if(w.state==='attack'){ w.state='return'; w.target=null; } } return out; }
const packStay=(f,p)=>{ if(f.pos.distanceTo(p)>2) moveTo(f,p.x,p.y,p.z); else if(f.order&&f.order.type==='move') f.order=null; };
/* 第6節の方角守備隊は生きた砲台の傘の中だけで戦う。近くの砲台が全滅した場合は持ち場を中心とする。 */
function umbrellaPack(f){ if(op.id!=='denaliBreak'||!f||f.team!==1||f.fixed) return null;
  if(f.pack?.guardUmbrella) return f.guardUmbrella||null;
  if(f.pack&&f.pack.umbrella) return f.pack;
  return packs.find(P=>P.umbrella&&P.fleets.includes(f.name))||null; }
function umbrellaCircles(P){ const guns=fleets.filter(g=>g.team===1&&g.fixed&&g.type==='aa'&&g.alive&&g.pos.distanceTo(P.postV)<=130);
  return guns.some(g=>g.pos.distanceTo(P.postV)<=g.range)?guns.map(g=>({pos:g.pos,r:g.range})):[{pos:P.postV,r:100}]; }
function umbrellaContains(P,p){ return umbrellaCircles(P).some(c=>c.pos.distanceTo(p)<=c.r+1e-7); }
function umbrellaClamp(P,p){ const circles=umbrellaCircles(P); if(circles.some(c=>c.pos.distanceTo(p)<=c.r)) return p;
  let best=null, bd=Infinity; for(const c of circles){ const d=c.pos.distanceTo(p)-c.r; if(d<bd){bd=d;best=c;} }
  return p.sub(best.pos).setLength(best.r-.001).add(best.pos); }
function assignGuardUmbrella(f){ const sides=packs.filter(q=>q.umbrella&&['東下守備隊','北守備隊'].includes(q.name));
  f.guardUmbrella=nearestOf(f,sides.map(q=>({pos:q.postV,pack:q})))?.pack;
  f.northTransit=!!f.guardUmbrella&&!umbrellaContains(f.guardUmbrella,f.pos); }
function umbrellaAI(f,P,foes){ if(f.northTransit){ if(!umbrellaContains(P,f.pos)){ packStay(f,P.postV); return true; } f.northTransit=false; }
  const near=foes.filter(e=>!e.fixed&&umbrellaContains(P,e.pos));
  const wards=[].concat(f.pack?.guardUmbrella?f.pack.ward:P.ward||[],fleets.filter(g=>g.team===1&&g.fixed&&g.type==='aa'&&g.pos.distanceTo(P.postV)<=130).map(g=>g.name));
  const attacking=near.filter(e=>[].concat(wards||[]).includes(e.fireTarget?.name)||wings.some(w=>w.alive&&w.carrier===e&&[].concat(wards||[]).includes(w.fireTarget?.name)));
  const t=nearestOf(f,attacking.length?attacking:near);
  if(t){ if(t.feint&&t.mode==='feint') f.feintDrawn=true; if(!f.order||f.order.target!==t) order(f,{type:'attack',target:t});
    const d=f.pos.clone().sub(t.pos); if(d.lengthSq()<1e-6) d.subVectors(P.postV,t.pos); if(d.lengthSq()<1e-6) d.set(1,0,0);
    f.packSpot=umbrellaClamp(P,attacking.includes(t)?t.pos.clone():d.setLength(f.range*.8).add(t.pos)); }
  else { const bait=nearestOf(f,fleets.filter(x=>x.alive&&x.ally&&x.feint&&x.mode==='feint'&&op.feints[x.feint].screen===P.name));
    if(bait&&bait.seen&&!f.feintDrawn&&bait.pos.distanceTo(umbrellaClamp(P,bait.pos.clone()))<=5) f.feintDrawn=true;
    if(f.order&&f.order.type==='attack') f.order=null;
    if(f.feintDrawn&&bait){ const p=umbrellaClamp(P,bait.pos.clone()); packStay(f,p); } else { f.feintDrawn=false; packStay(f,f.home); } }
  return true; }
/* 持ち場から外向きの半直線と砲台の傘の最外縁。 */
function umbrellaEdge(P,dir){ let end=0; for(const c of umbrellaCircles(P)){ const q=P.postV.clone().sub(c.pos), b=q.dot(dir), disc=b*b-q.lengthSq()+c.r*c.r;
    if(disc>=0) end=Math.max(end,-b+Math.sqrt(disc)); } return end; }
/* a pack takes another doctrine or ward (第6節, 2026-10-27, docs/campaign.md「両軍の動き」: the front's packs turn to guard the thrusters
   left once the warheads go off). op.packs[].turns:[{on, doctrine, ward, backTo?}]:
   on a cue (a packCue name), in order; one that would change nothing (the same doctrine and ward) is passed over. The pack starts at
   once with its first step; its units take the new doctrine's slots by class (a class it has no slot for, as the spear's destroyers in a
   rockShield: T.rest, else its first slot), off any leash, with the first of the ward still there as their post */
function packTurn(P,T){ const D=DOCTRINES[T.doctrine||P.doctrine]; if(!D) return;
  const ward=T.ward??P.ward; if((T.doctrine||P.doctrine)===P.doctrine&&JSON.stringify(ward)===JSON.stringify(P.ward)) return;
  Object.assign(P,{doctrine:T.doctrine||P.doctrine,D,ward,goal:T.goal||null,from:T.from||null,backTo:T.backTo||null,shade:T.shade||null,start:0,
    step:0,t0:opMin(),G:null,hitAt:null,hitBy:null,lostAt:null,wardHp:null,gone:null,back:false,guardUmbrella:!!T.guardUmbrella});
  const W=[].concat(ward||[]).map(n=>fleets.find(x=>x.alive&&x.name===n)).find(Boolean), k={};
  P.mem=P.mem.filter(f=>f.alive);
  for(const f of P.mem){ const s=Object.keys(D.slots).find(q=>D.slots[q].includes(topClass(f)))||T.rest||Object.keys(D.slots)[0];
    Object.assign(f,{packSlot:s,packK:k[s]=(k[s]??-1)+1,packAt:null,packOver:false,packWp:null,packArr:null,syncSpeed:null,order:null});
    if(P.guardUmbrella) assignGuardUmbrella(f);
    if(f.ai==='guard') f.ai=null; if(W){ f.post.copy(W.pos); f.home.copy(W.pos); } }
}
/* once a round (enemyAI): members, goal, ward, the signals, the break-off, and the speeds of those coming in together (sync) */
function stepPacks(all){
  for(const P of packs){
    (P.turns||[]).forEach((T,i)=>{ if(!P.turned[i]&&packCue[T.on]){ P.turned[i]=true; packTurn(P,T); } });
    const D=P.D; if(typeof P.start==='string'?!packCue[P.start]:opMin()<(P.start||0)) continue; if(P.t0==null) P.t0=opMin();
    for(const f of fleets) if(f.team===1&&f.alive&&!f.pack&&!f.fixed&&P.fleets.includes(f.name)){ const s=Object.keys(D.slots).find(k=>D.slots[k].includes(topClass(f)))||(P.guardUmbrella?'rim':null); if(!s) continue;
      Object.assign(f,{pack:P,packSlot:s,packK:P.mem.filter(x=>x.packSlot===s).length,packN0:f.n,packW0:craftN(f)}); P.mem.push(f); if(P.guardUmbrella) assignGuardUmbrella(f); }
    const live=P.mem.filter(f=>f.alive); if(!live.length) continue;
    const c=live.reduce((s,f)=>s.add(f.pos),new THREE.Vector3()).multiplyScalar(1/live.length); P.G=packGoal(P,c);
    /* the ward (a unit, gate or block by name, or a point [x,z,alt]): hit when it loses hit points, lost when it falls.
       A list of names (第6節, 2026-10-24: three thrusters): the first of them still there; hit when any of them loses hit points, lost
       when all have fallen. A point: hit when a unit of the pack within holdR of it loses hit points (it is never lost) */
    const pt=Array.isArray(P.ward)&&typeof P.ward[0]==='number', names=pt||!P.ward?[]:[].concat(P.ward);
    const Ws=names.map(n=>[...fleets,...gates,...blocks].find(x=>x.name===n)).filter(Boolean), W=Ws.find(x=>x.alive)||null;
    if(W) P.wardPos=W.pos; else if(pt) P.wardPos=packVec(P.ward); else if(!Ws.length) P.wardPos=null;
    const by=Ws.length?Ws:pt?P.mem.filter(f=>f.alive&&f.pos.distanceTo(P.wardPos)<(D.holdR||30)):null;
    /* each one's hit points, so a unit of the pack coming into or leaving holdR of a point is not taken for a hit (2026-10-28) */
    if(by){ const hp=new Map(by.map(x=>[x,Math.max(0,x.hpPool??x.hp)])), lost=by.filter(x=>!x.alive);
      if(P.wardHp&&([...hp].some(([x,v])=>P.wardHp.has(x)&&v<P.wardHp.get(x)-1e-9)||lost.some(x=>!P.gone||!P.gone.has(x)))){ P.hitAt=opMin(); P.hitBy=all.find(e=>by.includes(e.fireTarget))||nearestOf(W||{pos:P.wardPos},all)||P.hitBy; }
      P.wardHp=hp; P.gone=new Set(lost); if(Ws.length&&!W&&P.lostAt==null) P.lostAt=opMin(); }
    /* the foes' side: the middle of our units in sight (within faceR of the ward, 第6節 2026-10-28: the feints far round the rock do not turn the front's strongholds about) */
    if(P.wardPos){ const fc=all.filter(e=>!e.fixed&&(!D.faceR||e.pos.distanceTo(P.wardPos)<D.faceR)); if(fc.length){ const m=fc.reduce((s,e)=>s.add(e.pos),new THREE.Vector3()).multiplyScalar(1/fc.length).sub(P.wardPos).setY(0); if(m.lengthSq()>1) P.face=m.normalize(); } if(!P.face) P.face=new THREE.Vector3(0,0,1); }
    if(D.reach){ P.scr=screenSpot(P,all); if(P.scr&&P.say&&!P.said&&P.scr.near.some(e=>e.feint)){ P.said=true; logEvent(...P.say); } }   // 方角守備隊 (第6節)
    const B=D.breakOff, sum=(L,g)=>L.reduce((s,f)=>s+g(f),0);
    if(B&&!P.back){ const sh=P.mem.filter(f=>f.packSlot===B.slot), n0=sum(sh,f=>f.packN0), w0=sum(P.mem,f=>f.packW0);
      if(n0&&sum(sh,f=>f.alive?f.ships.length:0)<n0*B.below||w0&&sum(P.mem,f=>f.alive?craftN(f):0)<w0*B.was){ P.back=true; P.backAt=opMin(); } }
    /* sync: all there, or `sync` minutes gone by (第6節, 2026-10-27: a spear whose goal keeps moving does not wait for ever) */
    const S=D.steps[P.step], sig=S.next==='sync'?live.every(f=>packMove(f)!=='approach'||f.packArr!=null)||D.sync!=null&&opMin()-P.t0>=D.sync
      :S.next==='wasOn'?wings.some(w=>w.alive&&w.carrier.pack===P&&w.fireTarget&&w.carrier.order&&w.fireTarget===w.carrier.order.target)
      :S.next==='hit'?P.hitAt!=null&&P.hitAt>=P.t0:S.next==='lost'?P.lostAt!=null:false;
    if(!P.back&&P.step<D.steps.length-1&&(sig||S.after!=null&&opMin()-P.t0>=S.after)){ P.step++; P.t0=opMin(); for(const f of live) f.packAt=null; }
    /* coming in together: the slower set the time, the others slow to arrive with them (and wait if they are there first) */
    const go=P.G&&!P.back?live.filter(f=>packMove(f)==='approach'&&f.packArr==null):[], eta=f=>f.pos.distanceTo(approachSpot(f))/f.speed, T=Math.max(1e-6,...go.map(eta));
    for(const f of live) f.syncSpeed=go.includes(f)?f.speed*Math.max(D.slowest||.2,eta(f)/T):null; }
  stepRelief(); stepNorthRelief();
}
/* 第6節だけ: 引き出された側へ正面から指定された隊を回す。数と条件は作戦データの仮の値。増援は生成しない。 */
function stepRelief(){ for(const P of packs){ const R=P.relief; if(!R||P.reliefAt!=null) continue;
  const Q=packs.find(q=>q.name===R.to); if(!Q||!Q.postV) continue;
  const units=lureUnits(Q), n=units.reduce((s,f)=>s+f.n,0), away=units.reduce((s,f)=>s+f.n-(f.alive&&f.pos.distanceTo(Q.postV)<=op.lure.out?f.ships.length:0),0);
  if(!n||away<n*R.share) continue;
  const moved=P.mem.filter(f=>f.alive&&R.slots.includes(f.packSlot)); if(!moved.length) continue;
  P.reliefAt=opMin(); P.reliefUnits=moved.map(f=>f.name);
  P.mem=P.mem.filter(f=>!moved.includes(f)); P.fleets=P.fleets.filter(n=>!P.reliefUnits.includes(n));
  for(const f of moved){ const slot=Object.keys(Q.D.slots).find(s=>Q.D.slots[s].includes(topClass(f)));
    Object.assign(f,{pack:Q,packSlot:slot,packK:Q.mem.filter(x=>x.packSlot===slot).length,packN0:f.n,packW0:craftN(f),ai:null,leash:0,order:null,packSpot:null,packAt:null,syncSpeed:null});
    f.post.copy(Q.postV); f.home.copy(Q.postV); Q.mem.push(f); }
} }
/* 元の守備隊の損耗で北の各半分を一度ずつ回す。合図の計数には加えない。 */
function stepNorthRelief(){ const N=packs.find(p=>p.reinforcement); if(!N) return;
  const R=N.reinforcement;
  for(let i=0;i<op.lure.packs.length;i++){ const Q=packs.find(p=>p.name===op.lure.packs[i]); if(!Q||Q.northReliefAt!=null) continue;
    const original=lureUnits(Q), total=original.reduce((n,f)=>n+f.n,0), live=original.reduce((n,f)=>n+(f.alive?f.ships.length:0),0);
    if(!total||live>total*R.share) continue;
    const moved=fleets.filter(f=>f.alive&&R.groups[i].includes(f.name)); Q.northReliefAt=opMin(); Q.northReliefUnits=moved.map(f=>f.name);
    N.mem=N.mem.filter(f=>!moved.includes(f)); N.fleets=N.fleets.filter(name=>!R.groups[i].includes(name));
    for(const f of moved){ const slot=Object.keys(Q.D.slots).find(s=>Q.D.slots[s].includes(topClass(f)));
      Object.assign(f,{pack:Q,packSlot:slot,packK:Q.mem.filter(x=>x.packSlot===slot).length,packN0:f.n,packW0:craftN(f),ai:null,leash:0,order:null,packSpot:null,packAt:null,syncSpeed:null,feintDrawn:false,northTransit:true});
      f.post.copy(Q.postV); f.home.copy(Q.postV); Q.mem.push(f); }
  }
}
/* 合図を待つ間も持ち場の中を見回る。第6節の watch フラグだけ。中心・leash・合図は変えない。 */
function packWatch(f,P,c){ const W=P.watch; if(!W||op.win&&op.win.type==='shatter') return packStay(f,c);
  const a=(f.id%3+(f.watchLeg||0))*Math.PI*2/3, p=c.clone().add(new THREE.Vector3(Math.cos(a)*W.r,0,Math.sin(a)*W.r));
  if(f.ai==='guard'&&p.distanceTo(f.post)>f.leash) p.sub(f.post).setLength(f.leash).add(f.post);
  if(f.pos.distanceTo(p)<3) f.watchLeg=(f.watchLeg||0)+1;
  packStay(f,p); }
/* a member's move for this round; false leaves it to what comes after (the role, the operation's ai) */
function packAI(f,foes){ const P=f.pack; if(!P||P.t0==null||!P.mem.length) return false;
  const D=P.D, mv=packMove(f), how=D.how&&D.how[f.packSlot], G=P.G, home=P.backTo?packVec(P.backTo):f.home, mom=f.hangars.length>0;
  const quiet=mv==='hide'||mv==='back'&&mom; if(!quiet&&f.packSt0!=null){ f.stance=f.packSt0; f.packSt0=null; }
  const free=p=>f.ai!=='guard'||p.distanceTo(f.post)<f.leash, hush=()=>{ if(f.packSt0==null) f.packSt0=f.stance; f.stance='evade'; };
  if(mv==='screen') return screenAI(f,foes,hush);
  if(mv==='approach'){ if(!G) return false; const s=approachSpot(f); if(!free(s)) return false;
    if(f.packArr==null&&f.pos.distanceTo(s)<6) f.packArr=opMin(); packStay(f,s); return true; }
  if(mv==='hold'||mv==='hide'){ const s=packAt(f); if(!free(s)) return false; f.packOver=false; f.packWp=null;
    if(op.id==='denaliBreak'&&mv==='hide'&&f.leash){ const t=nearestOf(f,foes.filter(e=>e.pos.distanceTo(f.post)<f.leash&&!packSpares(P,e)));
      if(t){ if(f.packSt0!=null){ f.stance=f.packSt0; f.packSt0=null; } if(!f.order||f.order.target!==t) order(f,{type:'attack',target:t}); return true; } }
    if(mv==='hide'){ hush(); if(callHome(f)) f.order=null; else packWatch(f,P,s); return true; }
    const near=foes.filter(e=>op.id==='denaliBreak'?e.pos.distanceTo(f.post)<(f.leash??D.holdR??30)&&!packSpares(P,e):e.pos.distanceTo(s)<(D.holdR||30)&&!packSpares(P,e)), t=near.length?pickFoe(f,near,true):null;
    if(t){ if(!(f.order&&f.order.target===t)) order(f,{type:'attack',target:t}); } else packWatch(f,P,s); return true; }
  if(mv==='back'){ if(mom){ hush(); if(callHome(f)) f.order=null; else { if(P.goneAt==null) P.goneAt=opMin(); packStay(f,home); } return true; }
    const M=nearestOf(f,packMates(f,x=>x.hangars.length&&x.pos.distanceTo(P.backTo?home:x.home)>8)); if(!M){ packStay(f,home); return true; }   // the mothers still on their way
    const e=foeSide(M,foes)||G&&G.pos.clone(); if(!e){ packStay(f,M.pos); return true; }
    const s=e.sub(M.pos).setLength(discR(M)+discR(f)+(D.front||8)).add(M.pos), t=nearFoe(f,foes,x=>gap(f,x)<(D.holdR||30));
    if(t){ if(!(f.order&&f.order.target===t)) order(f,{type:'attack',target:t}); f.packSpot=s; } else packStay(f,s); return true; }
  /* charge */
  let t=G;
  if(how==='antiAir'){ t=f.packPrey&&f.packPrey.alive&&f.packPrey.seen?f.packPrey:null;
    for(const c of D.prey||[]){ if(t) break; t=nearFoe(f,foes,e=>classOf(e)===c); } t=f.packPrey=t||G; }
  if(how==='over'){ t=P.hitBy&&P.hitBy.alive?P.hitBy:P.wardPos&&nearFoe({pos:P.wardPos},foes); }
  /* 第6節 (2026-10-24): a reserve held on a leash (ai:'guard') with what it would go for out of it waits in its shadow, not at its post */
  if(how==='over'&&t&&!free(t.pos)&&P.wardPos){ f.packOver=false; f.packWp=null; packStay(f,packAt(f)); return true; }
  if(!t||!free(t.pos)) return false;
  const edge=ROLES.mars.cl.stand||.92;
  if(how==='edge'&&nearFoe(f,foes,e=>e!==t&&gap(f,e)<f.range*edge)) return false;   // closed on: the role's way (it backs off)
  /* the reserve goes over (or under) the ward or the rock first, then for what hit the ward */
  if(how==='over'&&!f.packOver){ const C=packShade(P)?bodyC:P.wardPos||t.pos, R=packShade(P)?op.body.r*BODY_OUT:12;
    if(!f.packWp){ f.packWp=C.clone().setY(C.y+(f.packK%2?-1:1)*(R+(D.over||15)));
      f.order={type:'move',dest:_pk.subVectors(f.packWp,t.pos).setLength(standOff(f,t)).add(t.pos).clone(),via:[f.packWp]}; return true; }
    if(f.order&&f.order.type==='move'&&f.pos.distanceTo(f.packWp)>=10) return true; f.packOver=true; }
  let s=null; const M=nearestOf(f,packMates(f,x=>x.hangars.length&&x.packK===f.packK))||nearestOf(f,packMates(f,x=>x.hangars.length));   // its assault ship
  if(how==='screen'){ if(M) s=_pk.subVectors(t.pos,M.pos).setLength(discR(M)+discR(f)+(D.front||8)).add(M.pos).clone(); }
  else if(how==='flank'){ const b=_pk.subVectors(M?M.pos:f.pos,t.pos); if(b.lengthSq()<1e-6) b.set(0,0,-1); b.normalize();
    const d=f.packK%2?b.clone().multiplyScalar(.35).add(_w.set(0,f.pos.y>=t.pos.y?1:-1,0))   // the 2nd knife over or under, the 1st to the side
      :new THREE.Vector3().crossVectors(b,_up).multiplyScalar(Math.sign(_w.subVectors(f.pos,t.pos).dot(_rv.crossVectors(b,_up)))||1).addScaledVector(b,.35);
    s=d.setLength(standOff(f,t)).add(t.pos); s.y=Math.max(-SLOT_ALT(),Math.min(SLOT_ALT(),s.y)); }
  else { _pk.subVectors(f.pos,t.pos); if(_pk.lengthSq()<1e-6) _pk.set(0,0,-1); s=_pk.setLength(how==='edge'?f.range*edge+(t.radius||0):standOff(f,t)).add(t.pos).clone(); }
  /* the assault ship keeps behind its shield: slower while the shield is not ahead of it */
  const SH=mom&&packMates(f,x=>D.how&&D.how[x.packSlot]==='screen'&&x.packK===f.packK)[0]; f.syncSpeed=SH&&SH.pos.distanceTo(t.pos)>f.pos.distanceTo(t.pos)-1?f.speed*.6:null;
  if(!t.seen){ packStay(f,s); return true; }
  if(!(f.order&&f.order.type==='attack'&&f.order.target===t)) order(f,{type:'attack',target:t}); f.packSpot=s; f.packBk=how==='edge'; return true; }
/* 方角守備隊の通常の迎撃。 */
function screenSpot(P,all){ const D=P.D, Ws=[].concat(P.ward||[]).map(w=>typeof w==='string'?fleets.find(x=>x.alive&&x.name===w):Array.isArray(w)?{pos:packVec(w)}:null).filter(Boolean);
  if(!P.postV){ const L=P.mem.filter(f=>f.alive); if(!L.length) return null; P.postV=L.reduce((v,f)=>v.add(f.home),new THREE.Vector3()).multiplyScalar(1/L.length); }
  const near=Ws.length?all.filter(e=>!e.fixed&&Ws.some(w=>w.pos.distanceTo(e.pos)<D.reach)):[]; if(!near.length) return null;
  const n=near.reduce((s,e)=>s+e.ships.length,0), C=near.reduce((v,e)=>v.addScaledVector(e.pos,e.ships.length),new THREE.Vector3()).multiplyScalar(1/Math.max(1,n));
  const W=Ws.reduce((a,b)=>a.pos.distanceTo(C)<=b.pos.distanceTo(C)?a:b), d=W.pos.distanceTo(C);
  const s=C.clone().sub(W.pos).setLength(Math.max(0,d-D.gap)).add(W.pos); if(s.distanceTo(P.postV)>D.out) s.sub(P.postV).setLength(D.out).add(P.postV);
  return {C, s, W:W.pos.clone(), near}; }
function screenAI(f,foes,hush){ const P=f.pack, D=P.D, S=P.scr;
  if(f.packSlot==='reserve'){ const t=nearFoe(f,foes,e=>gap(f,e)<D.wasR);
    if(t){ if(!(f.order&&f.order.type==='attack'&&f.order.target===t)) order(f,{type:'attack',target:t}); f.packSpot=f.home.clone(); return true; }
    hush(); if(callHome(f)) f.order=null; else packStay(f,f.home); return true; }
  if(!S){ if(f.packSlot==='reserve'){ hush(); if(callHome(f)){ f.order=null; return true; } } packStay(f,f.home); return true; }
  const k=P.mem.filter(x=>x.alive&&x.packSlot!=='reserve').indexOf(f), a=_rv.subVectors(S.C,S.W).setY(0);
  if(a.lengthSq()<1e-6) a.set(0,0,1); a.normalize(); const w=(k<=0?0:(k%2?1:-1)*Math.ceil(k/2))*D.spread;
  const s=S.s.clone().add(_pk.set(-a.z*w,0,a.x*w));
  let t=null, bd=f.packSlot==='reserve'?D.wasR:f.range; for(const e of foes){ if(!e.alive||e.fixed) continue; const d=e.pos.distanceTo(s)-(e.radius||0); if(d<bd){ bd=d; t=e; } }
  if(t){ if(!(f.order&&f.order.type==='attack'&&f.order.target===t)) order(f,{type:'attack',target:t}); f.packSpot=s; } else packStay(f,s);
  return true; }
/* press (第5節, user decision 2026-10-16: the lines push in on the base): a line unit (ai:'guard' with press {goal:[x,z,alt], slow, fast, hold})
   holds its post at the edge and moves it on toward its goal by the gates, `slow` a clock hour (operation minutes) while a gun on the base
   covers the post (within its range + PRESS_COVER), `fast` where none does any more, and not at all while our ships round the post
   (PRESS_R; a gun counts PRESS_GUN) are `hold` times its side's. How far it has come (0 at the edge, 1 at the goal) tells which side of
   the base is pressed (stepFronts). An event's ai (the all-out attack's 'hunt') ends it. 数値は仮 */
const PRESS_R=40, PRESS_COVER=8, PRESS_GUN=2;
function pressPost(f){
  const P=f.press; if(!f.pressGoal){ f.pressGoal=new THREE.Vector3(P.goal[0],P.goal[2]||0,P.goal[1]); f.pressFrom=f.post.clone(); }
  const d=f.post.distanceTo(f.pressGoal); if(d<1) return;
  let ours=0, theirs=f.ships.length;   // itself, even before it is there
  for(const g of fleets){ if(g===f||!g.alive||g.ghost||g.kind!=='fleet'||g.pos.distanceTo(f.post)>PRESS_R) continue;
    if(g.team===1) theirs+=g.ships.length; else ours+=g.fixed?PRESS_GUN:g.ships.length; }
  f.pressHeld=ours>=(P.hold||1.5)*theirs; if(f.pressHeld) return;
  const covered=fleets.some(b=>b.fixed&&b.alive&&b.team===0&&b.pos.distanceTo(f.post)<b.range+PRESS_COVER);
  f.post.lerp(f.pressGoal,Math.min(1,(covered?P.slow??20:P.fast??80)/60*CLOCK_RATE*.5/d));   // enemyAI runs every half second
}
function pressShare(f){ return f.pressGoal?1-f.post.distanceTo(f.pressGoal)/Math.max(1,f.pressFrom.distanceTo(f.pressGoal)):0; }
/* chase (第4節の撤退; user decision 2026-10-17): go after the fleeing carrier, but beat what of ours is within CHASE_NEAR first. 数値は仮 */
const CHASE_NEAR=45;
/* the front line of 第5節: the ships north of this z (the gates are at about 160, our line at about −25 to 60) are on it (仮) */
const FRONT_LINE=100;
function chaseAI(f,foes){
  const C=opCarrier&&opCarrier.alive?opCarrier:null, near=foes.filter(x=>x!==C&&x.pos.distanceTo(f.pos)<CHASE_NEAR);
  const t=near.length?pickFoe(f,near,true):C&&C.seen?C:null;
  if(t){ if(!(f.order&&f.order.target===t)) order(f,{type:'attack',target:t}); }
  else if(C) moveTo(f,C.pos.x,C.pos.y,C.pos.z);
}
function enemyAI(){
  const all=fleets.filter(f=>f.team===0&&f.alive&&f.seen&&!f.ghost);
  let dplan;   // the plan of those breaking us one by one (ai:'detail'), made once a round when one of them asks
  if(packs.length) stepPacks(all);   // ドクトリンの型 (operations with packs only)
  for(const f of fleets){
    if(f.team!==1&&!npcSpaceControls(f)||!f.alive||f.fixed) continue;
    if(patrolHunting(f)){ const t=opCarrier.cs.patrolTarget;
      if(opCarrier.cs.patrolEngaged&&t&&t.alive){ if(t.seen){ if(!f.order||f.order.target!==t) order(f,{type:'attack',target:t}); }
        else moveTo(f,t.pos.x,t.pos.y,t.pos.z); }
      else { f.order=null; f.fireTarget=null; if(f.pos.distanceTo(f.home)>2) moveTo(f,f.home.x,f.home.y,f.home.z); }
      continue; }
    if(f.roleSpot) f.roleSpot=null;
    if(f.packSpot) f.packSpot=null;
    const UP=umbrellaPack(f); if(UP){ umbrellaAI(f,UP,all); continue; }
    if(f.rot&&rotStep(f)) continue;   // 第5節 (2026-10-23): a unit that comes and goes, on its way out (stepRotate brings it again)
    /* 第5節: a unit hurt below fallBack of its ships pulls back into the clouds (withdraw; user decision 2026-10-14. 数値は仮).
       Ships that leave are not counted as sunk (mainSunk counts only the ships lost) */
    if(f.fallBack&&f.ai!=='withdraw'&&f.ships.length<f.n*f.fallBack){ f.ai='withdraw'; f.fellBack=true; }
    const visible=npcSpaceActive(f.team)?fleets.filter(x=>x.team!==f.team&&x.alive&&x.seen&&!x.ghost):all;
    let foes=f.spare?visible.filter(x=>!spares(f,x)):visible;
    if(f.prey==='ally'){ const al=fleets.filter(x=>x.ally&&x.alive&&x.seen&&!spares(f,x)); if(al.length) foes=al; }   // the allied main fleet first (第4節 Alvarez)
    /* 第5節 (2026-10-18, user decision): one of Alvarez's units (prey:'front') hunts on the front line, the nearest of our ships, allies
       and ours alike, out in front of the gates (north of FRONT_LINE); with none there, the shield of the gate by its watch point */
    if(f.prey==='front'){ foes=foes.filter(x=>!x.fixed&&x.pos.z<FRONT_LINE); if(!foes.length&&gates.length&&gateWatch(f)) continue; }
    /* 第5節: the escorts go for the guns on the base first (2026-10-13). The guns stand where the enemy knows them (not only the ones
       in sight, or they came for the ships in sight first and the guns were never touched): one not in sight yet, it closes on.
       A reserve still held back (ai:'guard') waits in the clouds until it is let go (2026-10-14) */
    if(f.prey==='battery'&&f.ai!=='guard'){ const gs=fleets.filter(x=>x.team===0&&x.alive&&x.fixed&&!x.silent);
      if(gs.length){ const g=pickFoe(f,gs,true); if(g&&!g.seen){ moveTo(f,g.pos.x,g.pos.y,g.pos.z); continue; } foes=gs; } }
    if(f.prey==='carrier'&&opCarrier&&opCarrier.alive&&opCarrier.seen&&op.civil){ carrierRaidAI(f); continue; }   // 第4節: one cruiser unit goes for Yukon
    if(f.ai==='detail'){ if(dplan===undefined) dplan=detailPlan(all); const t=dplan&&dplan.get(f);   // 第4節の後半: 各個撃破
      if(t){ if(!(f.order&&f.order.target===t)) order(f,{type:'attack',target:t}); }
      else { const w=f.watchPos||f.post; if(f.pos.distanceTo(w)>2&&(!f.order||f.order.type!=='move')) f.order={type:'move',dest:w.clone()}; }
      continue; }
    if(f.ai==='land'){ landAI(f); continue; }   // 第5節: the assault ships make for the drop points
    if(f.ai==='drop'){ dropAI(f); continue; }   // 第5節: the landing craft set their infantry down on the rock
    if(f.ai==='chase'){ chaseAI(f,foes); continue; }   // 第4節の撤退
    if(f.ai==='scout'){ scoutAI(f,foes); continue; }
    if(f.ai==='raid'){ raidAI(f); continue; }
    if(f.ai==='shield') shieldAI(f);
    /* siege: makes for the station we defend and shoots it, answering only what blocks the way (fireTargetOf) */
    if(f.ai==='siege'&&fortress.alive&&fortress.defend){ if(!(f.order&&f.order.target===fortress)) order(f,{type:'attack',target:fortress}); continue; }
    if(f.ai==='pursue'){ pursueAI(f,foes); continue; }
    if(f.ai==='withdraw'){ withdrawAI(f); continue; }
    if(f.ai==='escape'){ if(chase) moveTo(f,chase.exit.x,chase.exit.y,chase.exit.z); continue; }
    if(f.press&&f.ai==='guard') pressPost(f);   // 第5節: a line creeping toward the gates
    if(f.pack&&packAI(f,foes)) continue;   // ドクトリンの型: before the role
    const waiting=packs.find(P=>P.watch&&P.t0==null&&P.fleets.includes(f.name));
    if(waiting){ const t=op.id==='denaliBreak'?nearestOf(f,foes.filter(e=>e.pos.distanceTo(f.post)<(f.leash||0))):null;
      if(t){ if(!f.order||f.order.target!==t) order(f,{type:'attack',target:t}); const p=t.pos.clone().sub(f.post); if(p.length()>f.leash) p.setLength(f.leash); f.packSpot=p.add(f.post); }
      else { if(f.order?.type==='attack') f.order=null; packWatch(f,waiting,f.home); } continue; }
    const RL=roleMove(f); if(RL&&roleFirst(f,RL,foes)) continue;   // 艦種別の動き (roleAI operations only)
    const threat=pickFoe(f,foes,f.ai==='hunt');
    if(RL&&rolePlace(f,RL,threat,foes)) continue;
    if(threat){ if(!(f.order&&f.order.target===threat)) order(f,{type:'attack',target:threat}); }
    else if(f.cover&&chase&&chase.fleet.alive){ const p=chase.fleet.pos; if(f.pos.distanceTo(p)>12) moveTo(f,p.x,p.y,p.z); }   // nothing in sight: stay by the guard
    else if(f.ai==='hunt'){ if(gates.length&&gateWatch(f)) continue;   // 第5節: nothing in sight, the shield of the gate by its watch point
      const w=f.watchPos||f.post; if(f.pos.distanceTo(w)>2&&(!f.order||f.order.type!=='move')) f.order={type:'move',dest:w.clone()}; }
    else if(!f.order||f.order.type!=='move'){ if(f.pos.distanceTo(f.post)>2){ f.order={type:'move',dest:f.post.clone()}; } else f.order=null; }
  }
}

/* allied fleets (op.allies): guard their post like an enemy guard fleet does. With retreat {below, to}, a fleet whose ships fall
   under `below` of its strength starts to give ground: the fewer it has left, the closer its post moves to `to`
   (all the way there at half of `below`). It never fights to the last ship there; it falls back instead (user decision 2026-10-03).
   heldLog: said once if the fleet named in heldIf is destroyed while this one still holds its post */
/* 第4節: protect — when the enemy comes back, each allied fleet takes the nearest of the carrier and the habitat blocks and stands
   between it and the nearest enemy, just outside the block's civilian zone (beside the carrier), firing on what comes
   (user decision 2026-10-10: the main fleet guards what is near it; the enemy goes for our ships, not the blocks).
   leave — escort the carrier to the exit (2026-10-10, now that the laden carrier is slow) and leave the field there */
const PROTECT_GAP=6, PROTECT_SIDE=7;
function protectAI(f){
  /* a fixed point to hold (protect:[x,z]), e.g. the way out */
  if(Array.isArray(f.protect)){ moveTo(f,f.protect[0],f.protect[2]||0,f.protect[1]); return true; }
  /* what it guards: given (protect:'carrier' / 'block:N'), or else the nearest of the carrier and the blocks */
  if(!(f.protects&&f.protects.alive)){ const c=[...(opCarrier&&opCarrier.alive?[opCarrier]:[]),...blocks.filter(b=>b.alive)];
    const k=f.protect==='carrier'?opCarrier:/^block:\d+$/.test(f.protect||'')?blocks[+f.protect.slice(6)]:null;
    f.protects=k&&k.alive?k:nearestOf(f,c); }
  const P=f.protects; if(!P) return false;
  /* it faces an enemy going for what it guards (prey:'carrier' / a raid on the block), or else the centre of the enemy within 90 of it
     (or the nearest enemy), turning slowly so it does not swing about */
  const foe=x=>x.team===1&&x.alive&&x.seen&&!x.fixed, after=fleets.filter(x=>foe(x)&&(P===opCarrier?x.prey==='carrier':x.raidBlock===P&&x.ai==='raid'));
  const near=after.length?after:fleets.filter(x=>foe(x)&&x.pos.distanceTo(P.pos)<90);
  if(near.length){ _w.set(0,0,0); near.forEach(x=>_w.add(x.pos)); _w.multiplyScalar(1/near.length).sub(P.pos).setY(0); }
  else { let e=null,bd=1e9; for(const x of fleets) if(x.team===1&&x.alive&&x.seen&&!x.fixed){ const d=x.pos.distanceTo(P.pos); if(d<bd){bd=d;e=x;} }
    if(e) _w.subVectors(e.pos,P.pos).setY(0); else _w.copy(P.pos).setY(0); }
  if(_w.lengthSq()<1e-6) _w.set(0,0,1); _w.normalize();
  if(!f.protectDir) f.protectDir=_w.clone(); else f.protectDir.lerp(_w,.08).normalize(); _w.copy(f.protectDir);
  const mates=fleets.filter(x=>x.ally&&x.alive&&x.mode==='protect'&&x.protects===P), k=mates.indexOf(f);
  const side=_v.set(-_w.z,0,_w.x).multiplyScalar((k%2?-1:1)*Math.ceil(k/2)*PROTECT_SIDE);
  _w.multiplyScalar(P.kind==='block'?op.civil.r+PROTECT_GAP:(P.radius||0)+PROTECT_GAP+4).add(P.pos).add(side);
  /* the spot stays outside every civilian zone, so the enemy that comes for it is outside too and can be fired on */
  for(const b of blocks){ _v.subVectors(_w,b.pos).setY(0); const d=_v.length(), R=op.civil.r+PROTECT_GAP;
    if(d<R){ if(d<1e-6) _v.set(0,0,1); _v.setLength(R); _w.x=b.pos.x+_v.x; _w.z=b.pos.z+_v.z; } }
  /* and clear of the rock, so it does not stand pressed against it */
  _w.y=P.pos.y; if(op.body){ const R=bodySurface(_w,op.body.r)+4; if(_w.distanceTo(bodyC)<R) _w.sub(bodyC).setLength(R).add(bodyC); }
  moveTo(f,_w.x,_w.y,_w.z); return true;
}
/* 陽動（第6節）。press のある側は全隊が表面から一定の帯で動き、届く敵を撃つ。
   via で正面を避け、lane は連続補間。推進器は砲も艦載機も狙わない。
   press のないデータは従来の本隊待機・touch 射撃を保つ。
   戦艦を allOut 隻失うと艦だけへの総攻撃（assault.min 分か assault.lost 損失まで）。end 分には全隊離脱。 */
const FEINT_IN=.6, FEINT_BACK=20, FEINT_EDGE=.95, FEINT_GONE=20;
let feintAll=null;
/* All members share threats and retain their own remaining route while intercepting. */
function feintTransitState(f){
  if(f.feintTransit) return f.feintTransit;
  const s={hits:new Map(),target:null};
  for(const x of fleets) if(x.ally&&x.alive&&x.feint===f.feint&&x.mode==='feint'&&!x.feintOut) x.feintTransit=s;
  return s;
}
function feintTransitAI(f,foes){
  const s=feintTransitState(f), mates=fleets.filter(x=>x.ally&&x.alive&&x.feint===f.feint&&x.mode==='feint'&&!x.feintOut);
  f.syncSpeed=null;
  const near=e=>mates.some(x=>gap(x,e)<=x.range+10);
  for(const [e,at] of s.hits) if(!e.alive||!e.seen||(!near(e)&&gameSec-at>10)) s.hits.delete(e);
  const threats=[...new Set([...s.hits.keys(),...foes,...wings.filter(w=>w.alive&&w.team!==f.team)])].filter(e=>e.alive&&e.seen&&e.type!=='thr'&&(s.hits.has(e)||near(e)));
  if(!s.target||!threats.includes(s.target)) s.target=nearestOf(f,threats);
  if(s.target){
    if(!f.feintRoute&&f.order&&f.order.type==='move') f.feintRoute=pathLeft(f.order).map(p=>p.clone());
    f.stance='evade';
    if(!f.order||f.order.type!=='attack'||f.order.target!==s.target){
      f.fireTarget=null; f.retarget=0;
      for(const w of wings) if(w.carrier===f) w.target=w.fireTarget=null;
      order(f,{type:'attack',target:s.target});
    }
    return true;
  }
  if(f.feintRoute){ const path=f.feintRoute; f.feintRoute=null; f.strike=null; f.fireTarget=null; f.retarget=0;
    for(const w of wings) if(w.carrier===f) w.target=w.fireTarget=null;
    /* Do not return to waypoints passed while pursuing; makePath still adds body detours. */
    while(path.length>1&&f.pos.clone().sub(path[0]).dot(path[1].clone().sub(path[0]))>0) path.shift();
    if(path.length) f.order={type:'move',dest:path[path.length-1],via:path.slice(0,-1)}; else f.order=null;
  }
  /* Compare the remaining route, not straight-line distance across the body. */
  if(f.order?.type==='move'){
    const left=x=>{ const p=pathLeft(x.order); let at=x.pos, d=0; for(const q of p){ d+=at.distanceTo(q); at=q; } return d; };
    const moving=mates.filter(x=>x.order?.type==='move'), back=Math.max(...moving.map(left));
    if(back-left(f)>30) f.syncSpeed=f.speed*.2;
  }
  return false;
}
function feintLane(F,now){ const n=F.lane.length, per=Math.max(1,2*(n-1)), at=Math.max(0,now-(F.from||0))/(F.dwell||10), i=Math.floor(at)%per;
  const p=k=>packVec(F.lane[k<n?k:per-k]); return F.press?p(i).lerp(p((i+1)%per),at%1):p(i); }
/* 作業票 #254: the feint side told off (assault.role 'cover') to keep the other side's way to the thrusters clear fires on ships only */
const feintCover=f=>f.feint&&f.mode==='assault'&&op.win.type==='shatter'&&op.feints[f.feint].assault?.role==='cover'&&fleets.some(x=>x.alive&&x.ally&&x.feint===op.feints[f.feint].assault.support&&x.mode==='assault'&&!x.feintRetreat);
function feintAssault(now){ const sides={};
  if(op.win.type==='shatter') packCue.allOut=true;
  for(const f of fleets) if(f.ally&&f.alive&&f.feint&&f.mode!=='gone'){ f.mode='assault'; f.stance='engage'; f.syncSpeed=null; f.order=null; sides[f.feint]=(sides[f.feint]||0)+f.ships.length; }
  if(op.win.type==='shatter') for(const w of wings) if(w.alive&&w.carrier.feint&&op.feints[w.carrier.feint].assault?.role==='cover'){ w.state='return'; w.target=w.fireTarget=null; }
  feintAll={at:now, n0:sides}; if(op.win.type==='shatter'){ nuke.text='誘導の推進器（東と北）を壊せ'; if(typeof goalFlash==='function') goalFlash(); } nukeSay(op.nukes.logs&&op.nukes.logs.allOut); }
function feintLeave(f){ f.mode='gone'; f.stance='evade'; f.syncSpeed=null; f.order=null; f.strike=null; }
function feintAI(f,foes){ const F=op.feints&&op.feints[f.feint]; if(!F) return false; const now=opMin();
  if(f.mode==='feintCharge'&&nuke.state==='fired'){ f.mode='feint'; f.order=null; }
  if(f.mode!=='gone'&&f.mode!=='assault'&&F.end!=null&&now>=F.end) feintLeave(f);
  if(f.mode==='assault'&&feintAll&&op.win.type!=='shatter'){ const A=F.assault||{}, n=fleets.reduce((s,x)=>s+(x.ally&&x.feint===f.feint&&x.alive&&x.mode==='assault'?x.ships.length:0),0), n0=feintAll.n0[f.feint]||1;
    if(now-feintAll.at>=(A.min??60)||n<n0*(1-(A.lost??.3))) for(const x of fleets) if(x.ally&&x.feint===f.feint&&x.alive&&x.mode==='assault') feintLeave(x); }
  if(f.mode==='gone'){ const d=Math.hypot(f.pos.x-fieldC.x,f.pos.z-fieldC.z);
    if(d>FIELD_R+FEINT_GONE){ f.alive=false; f.left=true; f.el.remove(); dropArrow(f.arrow); f.arrow=null; return true; }
    moveTo(f,f.pos.x,f.pos.y,fieldC.z+FIELD_R+FEINT_GONE*2); return true; }
  if(f.mode==='assault'){ const A=F.assault||{};
    if(op.win.type==='shatter'){
      const objectives=fleets.filter(x=>x.alive&&x.restore), hazards=fleets.filter(x=>x.alive&&(x.restore||x.fixed&&x.type==='aa'));
      if(!f.feintRetreated&&f.ships.length<=f.n*.5){ f.feintRetreat=true; f.feintRetreated=true; }
      if(f.feintRetreat){
        const safe=p=>hazards.every(x=>x.pos.distanceTo(p)>60), mates=fleets.filter(x=>x!==f&&x.ally&&x.alive&&!x.fixed&&safe(x.pos));
        if(safe(f.pos)&&!foes.some(e=>e.seen&&!e.fixed&&e.pos.distanceTo(f.pos)<60)) f.feintRetreat=false;
        else { const m=nearestOf(f,mates); let p=m&&m.pos;
          if(!p){ const h=nearestOf(f,hazards); p=h?f.pos.clone().sub(h.pos).normalize().multiplyScalar(65).add(h.pos):f.pos; }
          f.stance='evade'; f.strike=null; moveTo(f,p.x,p.y,p.z); return true; }
      }
      const covering=feintCover(f), mates=covering?[f,...fleets.filter(x=>x.ally&&x.alive&&x.feint===A.support&&x.mode==='assault'&&!x.feintRetreat)]:fleets.filter(x=>x.ally&&x.alive&&x.feint===f.feint);
      const threatened=e=>mates.some(m=>e.fireTarget===m||e.order?.target===m||wings.some(w=>w.alive&&w.carrier===e&&w.target===m));
      const threats=foes.filter(e=>e.seen&&!e.fixed&&mates.some(m=>e.pos.distanceTo(m.pos)<=60)&&threatened(e));
      const threat=nearestOf(f,threats);
      if(covering&&!threat){ const m=nearestOf(f,mates.filter(x=>x!==f)); f.aim=null; f.stance='evade'; f.strike=null; if(m) moveTo(f,m.pos.x,m.pos.y,m.pos.z); return true; }
      let objective=f.feintObjective;
      if(!objective||!objective.alive||!objective.restore) objective=nearestOf(f,objectives);
      f.feintObjective=objective;
      const guns=objective?foes.filter(e=>e.seen&&e.fixed&&e.type==='aa'&&e.pos.distanceTo(objective.pos)<=35):[];
      const t=threat||nearestOf(f,guns)||(objective&&objective.seen?objective:null); f.aim=t; f.stance='engage';
      if(t){ if(!(f.order&&f.order.type==='attack'&&f.order.target===t)) order(f,{type:'attack',target:t}); }
      else if(objective) moveTo(f,objective.pos.x,objective.pos.y,objective.pos.z);
      return true;
    }
    const ships=foes.filter(e=>e.seen&&(op.win.type==='shatter'?(e.restore||e.fixed&&e.type==='aa'&&fleets.some(t=>t.restore&&t.alive&&t.pos.distanceTo(e.pos)<35)):!e.fixed)), t=nearestOf(f,ships); f.aim=t;
    if(t){ if(!(f.order&&f.order.type==='attack'&&f.order.target===t)) order(f,{type:'attack',target:t}); }
    else { const objective=op.win.type==='shatter'&&nearestOf(f,fleets.filter(e=>e.restore&&e.alive)); const P=packs.find(P=>P.name===F.screen), p=objective?objective.pos:P&&(P.scr?P.scr.s:P.postV); if(p) moveTo(f,p.x,p.y,p.z); }
    return true; }
  if(f.mode==='feintCharge'){
    const P=packs.find(p=>p.name===F.screen); if(!P||!P.postV) return true;
    const targets=foes.filter(e=>e.seen&&e.type!=='thr'&&umbrellaContains(P,e.pos)&&(!e.fixed||e.type==='aa'));
    const t=nearestOf(f,targets); f.stance='engage'; f.aim=t;
    if(t){ if(!f.order||f.order.target!==t) order(f,{type:'attack',target:t}); }
    else { if(f.order&&f.order.type==='attack') f.order=null; moveTo(f,P.postV.x,P.postV.y,P.postV.z); }
    return true;
  }
  if(f.mode!=='feint') return false;
  let L=feintLane(F,now);
  if(F.press){ const dir=L.clone().sub(bodyC); if(dir.lengthSq()<1e-6) dir.set(0,0,1); L=dir.normalize().multiplyScalar(bodySurface(L,op.body.r)+F.surfaceAt).add(bodyC); }
  if(F.press) f.stance='engage'; else if(!f.touch) f.stance='evade';
  /* out to the lane first, round the front */
  if(!f.feintOut){ if(!f.feintGo){ f.feintGo=true; f.order={type:'move',dest:L.clone(),via:(F.via||[]).map(packVec)}; }
    if(feintTransitAI(f,foes)) return true;
    if(f.order&&f.order.type==='move') return true; f.syncSpeed=null; f.feintOut=true; }
  if(F.press) return feintPress(f,F,L,foes);
  const mates=fleets.filter(x=>x.ally&&x.alive&&x.feint===f.feint&&!x.touch&&x.mode==='feint'), back=()=>{ if(f.order&&f.order.type==='attack') f.order=null; moveTo(f,L.x,L.y,L.z); };
  if(!f.touch){ if(f.order&&f.order.type==='attack') f.order=null; const k=mates.indexOf(f), a=k*Math.PI*2/Math.max(1,mates.length), r=k?(F.ring||12):0;
    moveTo(f,L.x+Math.cos(a)*r,L.y+(k%2?3:-3),L.z+Math.sin(a)*r); return true; }
  f.stance='engage';
  if(f.feintBack>gameSec){ back(); return true; }
  /* closed on (a ship inside, or W.A.S. coming in): back to the lane for a while */
  if(nearFoe(f,foes,e=>!e.fixed&&e.seen&&gap(e,f)<f.range*FEINT_IN)||wings.some(w=>w.alive&&w.team===1&&w.type==='was'&&w.pos.distanceTo(f.pos)<f.range)){ f.feintBack=gameSec+FEINT_BACK; back(); return true; }
  const P=packs.find(P=>P.name===F.screen), mem=P?P.mem.filter(x=>x.alive&&x.seen&&x.packSlot!=='reserve'):[], t=mem.length?nearestOf(f,mem):null;   // not the reserve (its W.A.S.)
  if(t){ if(!(f.order&&f.order.type==='attack'&&f.order.target===t)) order(f,{type:'attack',target:t});
    _w.subVectors(f.pos,t.pos); if(_w.lengthSq()<1e-6) _w.subVectors(L,t.pos); f.packSpot=_w.setLength(f.range*FEINT_EDGE+(t.radius||0)).add(t.pos).clone(); return true; }
  const p=P&&(P.scr?P.scr.s:P.postV); if(!p){ back(); return true; }
  _w.subVectors(L,p); const q=_w.setLength(Math.min(_w.length(),25)).add(p); moveTo(f,q.x,q.y,q.z); return true; }
/* 第6節の陽動: 傘の外で戦い、半数を失った隊は帯へ退く。 */
function feintPress(f,F,L,foes){ let P=packs.find(P=>P.name===F.screen); if(!P||!P.postV) return true;
  const original=lureUnits(P), n0=original.reduce((n,x)=>n+x.n,0), live=original.reduce((n,x)=>n+(x.alive?x.ships.length:0),0);
  const cleared=n0&&live<=n0/3;

  const M=fleets.filter(x=>x.ally&&x.alive&&x.feint===f.feint&&x.mode==='feint'), k=M.indexOf(f), a=k*Math.PI*2/Math.max(1,M.length);
  const dir=L.clone().sub(bodyC), side=new THREE.Vector3(-dir.z,0,dir.x).normalize();
  dir.addScaledVector(side,Math.sin(a)*F.ring); dir.y+=Math.cos(a)*F.ring; dir.normalize();
  let p=dir.clone().multiplyScalar(bodySurface(dir.clone().add(bodyC),op.body.r)+F.surfaceAt).add(bodyC);
  const retreat=!cleared&&f.ships.length<=f.n*.5;
  f.feintPhase=retreat?'withdraw':'hold';
  if(!retreat){ const outward=P.postV.clone().sub(bodyC).normalize();
    if(cleared) outward.addScaledVector(side,(k-(M.length-1)/2)*F.ring/300).normalize();
    p=outward.multiplyScalar(umbrellaEdge(P,outward)+(cleared?10:3)).add(P.postV); }
  const targets=foes.filter(e=>e.seen&&e.type!=='thr'&&(P.mem.includes(e)||e.fixed&&e.type==='aa'&&e.pos.distanceTo(P.postV)<F.guns));
  const t=nearestOf(f,targets);
  if(!t){ if(f.order&&f.order.type==='attack') f.order=null; moveTo(f,p.x,p.y,p.z); return true; }
  if(!f.order||f.order.target!==t) order(f,{type:'attack',target:t}); f.packSpot=p; return true; }
/* 戦艦の護衛 (escort; 第6節, user decision 2026-10-29: 第29・第30 支隊, cut from the feints. 数値は仮). An allied unit with ai:'escort' keeps by the
   battleships with the warheads (op.nukes): while they wait, by their units (nuke.G); from the crossing over, by the battleships on their own
   (nuke.bbs: crossing over, on the way down along the route, settled); after the blast, by the units with the crews. It goes first for what is on
   them, never further than ESC_R from them: the W.A.S. on one of them and the assault ship (or carrier) whose W.A.S. they are (a frigate or corvette
   unit the W.A.S. first, the others their mother first), then a foe ship within ESC_R of one (the assault ships first), then on the way down a gun
   on the rock within ESC_GUN of one. With nothing, it stands ESC_GAP out from their middle toward the foe (or the way ahead), ESC_SIDE aside of the
   other escorts */
const ESC_R=35, ESC_GUN=24, ESC_GAP=8, ESC_SIDE=7;
function escortAI(f,foes){ const S=nuke; if(!S) return false;
  const W=S.state==='wait'||S.state==='fired'?S.G.filter(G=>G.alive&&(S.state==='fired'||S.strike||bbIn(G))):S.bbs.map(b=>b.f).filter(x=>x&&x.alive);
  if(!W.length) return false;
  const by=(p,R)=>W.some(w=>w.pos.distanceTo(p)<R+(w.radius||0)), cen=W.reduce((v,w)=>v.add(w.pos),new THREE.Vector3()).multiplyScalar(1/W.length);
  const near=list=>list.reduce((b,e)=>!b||e.pos.distanceTo(f.pos)<b.pos.distanceTo(f.pos)?e:b,null);
  const raid=S.state==='fired'?[]:wings.filter(w=>w.alive&&w.team===1&&w.seen&&w.state==='attack'&&W.includes(w.target)&&by(w.pos,ESC_R));
  const moms=[...new Set(raid.map(w=>w.carrier).filter(c=>c&&c.alive&&c.seen&&c!==portCarrier&&by(c.pos,ESC_R*1.5)))];
  const close=foes.filter(e=>!e.fixed&&e.seen&&by(e.pos,ESC_R)), mas=close.filter(e=>e.hangars&&e.hangars.length);
  const guns=S.state==='descend'||S.state==='armed'?foes.filter(e=>e.fixed&&e.type==='aa'&&e.seen&&by(e.pos,ESC_GUN)):[];
  const aa=['ff','cv'].includes(topClass(f)), t=(aa?near(raid)||near(moms):near(moms)||near(raid))||near(mas)||near(close)||near(guns);
  f.aim=t;
  if(t){ if(!(f.order&&f.order.type==='attack'&&f.order.target===t)) order(f,{type:'attack',target:t}); return true; }
  if(f.order&&f.order.type==='attack') f.order=null;
  /* where to stand: toward the foe round them (or the way ahead of them, or their heading), turning slowly */
  const seen=foes.filter(e=>!e.fixed&&e.seen&&e.pos.distanceTo(cen)<90), lead=W.find(w=>w.order&&w.order.type==='move');
  if(seen.length){ _w.set(0,0,0); seen.forEach(e=>_w.add(e.pos)); _w.multiplyScalar(1/seen.length).sub(cen); }
  else if(lead) _w.copy(lead.heading);
  else _w.copy(W[0].heading);
  if(_w.lengthSq()<1e-6) _w.set(0,0,-1); _w.normalize();
  if(!f.escDir) f.escDir=_w.clone(); else f.escDir.lerp(_w,.08).normalize(); _w.copy(f.escDir);
  const mates=fleets.filter(x=>x.ally&&x.alive&&x.mode==='escort'), k=mates.indexOf(f);
  _v.set(-_w.z,0,_w.x); if(_v.lengthSq()<1e-6) _v.set(1,0,0); _v.normalize().multiplyScalar((k%2?-1:1)*Math.ceil((k+1)/2)*ESC_SIDE);
  const R=Math.max(...W.map(discR))+discR(f)+ESC_GAP; _w.multiplyScalar(R).add(cen).add(_v);
  if(op.body){ const B=bodySurface(_w,op.body.r)+4; if(_w.distanceTo(bodyC)<B) _w.sub(bodyC).setLength(B).add(bodyC); }
  moveTo(f,_w.x,_w.y,_w.z); return true; }
function allyAI(){
  /* the foes: enemy ships in sight and outside the civilian zones, and the enemy's guns on the rock (第4節), whose places are known
     (user decision 2026-10-13: the batteries are foes too, and count in the share-out) */
  const foes=fleets.filter(f=>f.team===1&&f.alive&&(f.fixed||f.seen&&!(op.civil&&inZone(f))));
  for(const f of fleets){
    if(!f.ally||!f.alive||f.fixed||npcSpaceActive(f.team)) continue;   // a battery on the rock (第5節) only shoots
    if(opCarrier&&op.carrier.patrol&&opCarrier.cs.patrolStarted&&!opCarrier.cs.patrolReleased&&opCarrier.cs.patrolTarget===f){
      const P=op.carrier.patrol; f.mode='patrol'; moveTo(f,P.pos[0],P.alt||0,P.pos[1]); continue; }
    if(f.mode!=='guard') f.aim=f.waitAt=null;
    if(f.packSpot) f.packSpot=null;
    if(nuke&&nukeAI(f,foes)) continue;   // 第6節: the battleships with the warheads, and the units with their crews after the blast (stepNukes)
    if(f.feint&&feintAI(f,foes)) continue;   // 第6節: the feints on the screens (and their all-out attack)
    if(f.mode==='escort'&&escortAI(f,foes)) continue;   // 第6節: the escort of the battleships with the warheads
    if(f.mode==='leave'&&opCarrier){ const x=opCarrier.cs.exit; if(f.pos.distanceTo(x)<(op.carrier.exit.r||12)){ f.alive=false; f.left=true; f.el.remove(); continue; }
      /* the retreat: it escorts the (slow, laden) carrier, a little ahead of it toward the exit and to one side, until the carrier is out */
      if(opCarrier.alive){ const mates=fleets.filter(a=>a.ally&&a.alive&&a.mode==='leave'), k=mates.indexOf(f);
        _w.subVectors(x,opCarrier.pos).setY(0); if(_w.lengthSq()<1e-6) _w.set(0,0,1); _w.normalize(); _v.set(-_w.z,0,_w.x).multiplyScalar((k%2?-1:1)*(6+Math.floor(k/2)*7));
        _w.multiplyScalar(6).add(opCarrier.pos).add(_v); moveTo(f,_w.x,opCarrier.pos.y,_w.z); continue; }
      moveTo(f,x.x,x.y,x.z); continue; }
    /* rear (第4節の撤退; user decision 2026-10-17): it stays and holds the enemy off, going for what is nearest the carrier first
       (shared out like the others: its post is where the carrier is) */
    if(f.mode==='rear'){ if(opCarrier&&opCarrier.alive) f.post.copy(opCarrier.pos);
      const ships=foes.filter(e=>!e.fixed), t=pickFoe(f,ships,true)||ships.slice().sort((a,b)=>a.pos.distanceTo(f.post)-b.pos.distanceTo(f.post))[0]; f.aim=t;   // every foe has its share: the nearest the carrier anyway
      if(t){ if(!(f.order&&f.order.target===t)) order(f,{type:'attack',target:t}); } else if(f.order&&f.order.type==='attack') f.order=null;
      continue; }
    if(f.mode==='protect'&&protectAI(f)) continue;
    if(f.roleSpot) f.roleSpot=null;
    const RL=f.mode==='guard'?roleMove(f):null; if(RL&&roleFirst(f,RL,foes)) continue;   // 艦種別の動き (roleAI operations only)
    const R=f.retreat;
    if(R){ const k=f.ships.length/f.n;
      if(k<R.below){ if(!f.falling){ f.falling=true; if(R.log) logEvent(...R.log); }
        f.post.copy(f.home).lerp(f.fallTo,Math.min(1,(R.below-k)/(R.below/2))); }
      else if(R.heldLog&&!f.heldSaid&&R.heldIf&&fleets.some(e=>e.team===1&&e.name===R.heldIf&&!e.alive)){ f.heldSaid=true; logEvent(...R.heldLog); } }
    /* which foe: shared out among the allies like the enemy does it (pickFoe), within its leash of its post (f.aim: what it goes for,
       counted in the share-out even before it can see it). A battery it cannot see yet: it closes on its known place, and attacks it once seen */
    /* stack (第5節の総攻撃の戦艦, 2026-10-20): not a foe that `stack` other allies already go for */
    const free=f.stack?foes.filter(p=>{ let n=0; for(const x of fleets) if(x!==f&&x.ally&&x.alive&&!x.fixed&&(x.aim===p||x.order&&x.order.target===p)) n++; return n<f.stack; }):foes;
    let threat=pickFoe(f,free,false);
    /* the battleships' line with op.allyFall (2026-10-20: "meet what makes for the shields"; they stood idle out in front while the enemy that had
       come round worked on the gate behind them): nothing in its leash, it goes back for the nearest ship by the gate in front of it (within
       GATE_HELP, or an assault ship making for it), then returns to its post */
    if(!threat&&f.stack&&op.allyFall&&gates.length){ const g=gateNear(f.post,openGates());
      if(g) threat=nearestOf(f,free.filter(p=>!p.fixed&&p.seen&&(Math.hypot(p.pos.x-g.pos.x,p.pos.z-g.pos.z)<GATE_HELP||p.dropAt===g&&gateBound(p)))); }
    f.aim=threat;
    if(threat) f.waitAt=null;
    if(RL&&(threat||!f.hold&&!troops.length)&&rolePlace(f,RL,threat,foes)) continue;
    if(threat&&!threat.seen){ moveTo(f,threat.pos.x,threat.pos.y,threat.pos.z); continue; }
    if(threat){ if(!(f.order&&f.order.target===threat)) order(f,{type:'attack',target:threat}); }
    /* 第5節 (2026-10-19, user decision): no enemy ship to go for, it closes on the enemy's infantry within its leash of its post */
    else if(troops.length&&(f.aimInf=troopNear(f.post,f.leash??60))){ if(!(f.order&&f.order.target===f.aimInf)) order(f,{type:'attack',target:f.aimInf}); }
    /* hold:true (第4節): with every foe down (ships and batteries), it does not go back to its post (user decision 2026-10-10) but waits
       near a habitat block, outside the civilian zone, spread from the others (waitSpot; user decision 2026-10-13). That spot is its post
       till it fights again. With no blocks, it stops where it is */
    /* op.allySplit (第4節, 2026-10-14): foes in reach but each already has its share of allies: this one holds its post */
    else if(op.allySplit&&foes.some(p=>p.pos.distanceTo(f.post)<f.leash)){ if(f.order&&f.order.type==='attack') f.order=null;
      if(f.pos.distanceTo(f.post)>2){ if(!f.order||f.order.type!=='move'||f.order.dest.distanceTo(f.post)>3) f.order={type:'move',dest:f.post.clone()}; } else f.order=null; }
    else if(f.hold){ if(f.order&&f.order.type==='attack') f.order=null;
      const w=op.civil&&blocks.length?waitSpot(f):null;
      if(w){ f.post.copy(w); if(f.pos.distanceTo(w)>2) moveTo(f,w.x,w.y,w.z); else if(f.order&&f.order.type==='move') f.order=null; }
      else if(!f.order) f.post.copy(f.pos); }
    else if(f.pos.distanceTo(f.post)>2){ if(!f.order||f.order.type!=='move'||f.order.dest.distanceTo(f.post)>3) f.order={type:'move',dest:f.post.clone()}; }
    else f.order=null;
  }
}
/* a defence operation (op.win {type:'defend', need, speed}): the evacuation runs with the clock until `need` minutes have gone by,
   slowed by the station's damage: rate = speed × (1 − (share of armour lost) ÷ 2) (user decision 2026-10-03; speed defaults to 1).
   Done: the operation is won.
   Every tenth of the way a background ship (op.evacShip) leaves southward; it is no one's target. The last one is op.evacLast */
function stepDefend(dt){
  const W=op.win; if(!W||W.type!=='defend'||over) return;
  evacRate=fortress.alive?(W.speed||1)*(1-(1-Math.max(0,fortress.hpPool/fortress.max))/2):0;
  const was=evac; evac=Math.min(W.need,evac+dt*CLOCK_RATE*evacRate);
  for(const L of op.evacLogs||[]) if(was<L[0]*W.need&&evac>=L[0]*W.need) logEvent(L[1],L[2]);
  /* evacEvents [{at, ...an event}]: what happens once the evacuation passes `at` (2026-10-13, 第3節: one more small wave at 90%) */
  const add=(op.evacEvents||[]).filter(E=>was<E.at*W.need&&evac>=E.at*W.need).map(E=>({...E,after:opClock()}));
  if(add.length){ const rest=opEvents.splice(nextEvent); opEvents.push(...[...rest,...add].sort((a,b)=>a.after-b.after)); }
  const k=Math.floor(10*evac/W.need+1e-9);
  while(evacShips<k){ evacShips++; const last=evacShips>=10, S=last&&op.evacLast||op.evacShip;
    if(S){ const g=makeFleet(0,{dmg:0,range:0,eva:0,hp:1,n:1,speed:6,scale:1.3,alt:-4,vis:2,stl:2,type:'tr',...S,name:last?S.name:`${S.name} 第${evacShips}便`,pos:[(Math.random()-.5)*10,8]});
      g.ward=g.ghost=true; g.el.classList.add('ghost'); g.sub=S.sub||'地球へ'; g.order={type:'move',dest:new THREE.Vector3(g.pos.x,g.pos.y,FIELD_R+20)}; fleets.push(g); } }
  for(const g of fleets) if(g.ghost&&g.alive&&!g.order){ g.alive=false; g.el.remove(); }
  if(evac>=W.need) end(true);
}

/* the body in the middle (op.body) is solid: a fleet that runs into it is put back just outside its surface */
function keepOffBody(f){ const d=f.pos.distanceTo(bodyC); if(d>op.body.r*1.35||d<1e-6) return; const R=bodySurface(f.pos,op.body.r)+2.5; if(d<R) f.pos.sub(bodyC).multiplyScalar(R/d).add(bodyC); }
/* the carrier of the operation (op.carrier, 第4節; user decision 2026-10-09): stopped inside the spaceport ring it lands; the enemy's
   W.A.S. come back (carrier.landEvents, timed from the landing) and the boarding runs `board` minutes, during which it cannot move.
   Then it lifts off and must reach the exit: that wins; losing it loses (destroyFleet) */
function stepCarrier(dt){
  const C=op.carrier; if(!C||!opCarrier||over) return; const S=opCarrier.cs, P=op.body&&op.body.port;
  if(!S.landed){ if(!opCarrier.alive||!P||!portOpen()) return;
    if(opCarrier.pos.distanceTo(_w.set(P.pos[0],P.alt||0,P.pos[1]))<=P.r&&(!opCarrier.order||opCarrier.order.type!=='move')) landCarrier(); return; }
  stepPatrol(C,S);
  /* landed: the port is being taken (占領) until the main fleet is pushed back; then the plan changes to taking the people off */
  if(!S.evac){ if(evacDue(C,S)) startEvac(C,S); return; }
  if(!S.done){ S.board+=dt*CLOCK_RATE; S.boarded=Math.min(C.people,Math.floor(boardingTotal(C,S.board)/100)*100);
    stepLastWave(C,S);
    for(const L of C.boardLogs||[]) if(S.boarded>=L[0]&&!S.logs.has(L[0])){ S.logs.add(L[0]); logEvent(L[1],L[2]); }
    const full=S.boarded>=C.people;
    if(full||cutBoarding(C,S)){ S.done=true; opCarrier.locked=false; opCarrier.sub=C.fleet.sub; setPhase('撤退');
      /* the last wave not come yet comes now, and goes after us with the rest (lastWave.atRetreat; 2026-10-17: the enemy was too weak
         when the main fleet's half went first and the biggest wave never came) */
      if(C.lastWave&&C.lastWave.atRetreat&&!S.lastCame) comeLastWave(C.lastWave,S);
      exitObj.visible=true; exitObj.position.set(S.exit.x,S.exit.y+.2,S.exit.z); makeArrow(opCarrier.pos,S.exit,TEAM_COL[0],{life:8});
      /* the allied unit nearest the carrier escorts it; the rest stay and hold the enemy off (rear; user decision 2026-10-17) */
      const al=fleets.filter(f=>f.ally&&f.alive&&!f.fixed), esc=al.length?nearestOf(opCarrier,al):null;
      for(const f of al){ f.mode=f===esc?'leave':'rear'; f.order=null; }
      playScene((full&&C.fullLogs||C.doneLogs).map(l=>[l[0],l[1].replace(/\{escort\}/g,esc?esc.name:'')]));
      /* the waves of the boarding not yet come (wave:true) are dropped; the retreat's own events (doneEvents) follow, timed from now */
      const now=opClock(), add=(C.doneEvents||[]).map(e=>({...e,after:now+e.after})), rest=opEvents.splice(nextEvent).filter(e=>!e.wave);
      opEvents.push(...[...rest,...add].sort((a,b)=>a.after-b.after));
      /* the ace unit and the units under him (letGo) let us go (第4節: Alvarez does not pursue); they draw back to where they came from
         (the cloud for the returning units, 2026-10-10) and only answer what comes near. Every other unit comes after the carrier,
         beating what of ours is near it first (chase; user decision 2026-10-17), and may fire on the carrier now */
      for(const f of fleets) if(f.team===1&&f.alive&&!f.fixed){
        if(f.ace||f.letGo) letGoOf(f);
        else { f.ai='chase'; f.spare=null; f.order=null; f.strike=null; } }
      callCraftHome(); }
    return; }
  if(opCarrier.alive&&opCarrier.pos.distanceTo(S.exit)<=(C.exit.r||12)){ opCarrier.escaped=true; opCarrier.alive=false; opCarrier.el.remove(); unselect(opCarrier);
    logEvent(`${opCarrier.name} 離脱`,`${opCarrier.name}が離脱点を抜けた。`); updateRoster(); end(true); }
}
/* rateDecay is minutes: r(t)=rate*exp(-t/rateDecay) people/hour. Integrate analytically, so the result does not depend on step size.
   A carrier without rateDecay keeps the existing constant rate. */
function boardingTotal(C,t){ t=Math.max(0,t); return C.rate*(C.rateDecay>0?C.rateDecay*-Math.expm1(-t/C.rateDecay):t)/60; }
/* 第4節 #241: the isolated patrol can be saved by the player. Loss, or the rescue deadline, releases the hunters and resets the loss baseline. */
function stepPatrol(C,S){ const P=C.patrol; if(!P||S.patrolReleased||S.done) return;
  const now=opClock(), elapsed=now-S.landMin;
  const f=S.patrolTarget||(S.patrolTarget=fleets.find(f=>f.ally&&f.name===P.fleet));
  if(!f||!f.alive){ finishPatrol(C,S,true); return; }
  if(elapsed>=P.after&&!S.patrolStarted){ S.patrolStarted=true; S.patrolMin=now; f.order=null; f.queue=[]; dropArrow(f.arrow); f.arrow=null; f.mode='patrol'; playPatrolLogs(P.outLogs); }
  if(S.patrolStarted&&!S.patrolEngaged){ const port=op.body.port;
    const supported=fleets.some(a=>a!==f&&a.ally&&a.alive&&!a.fixed&&a.pos.distanceTo(f.pos)<P.isolateR);
    if(!supported&&f.pos.distanceTo(_w.set(port.pos[0],port.alt||0,port.pos[1]))>=P.outR){ S.patrolEngaged=true; S.patrolAttackMin=now; playPatrolLogs(P.attackLogs); } }
  if(elapsed>=P.release) finishPatrol(C,S,false);
}
function playPatrolLogs(lines){ for(const l of lines||[]) logEvent(...l); }
function finishPatrol(C,S,lost){ S.patrolReleased=true; S.patrolLost=lost; S.patrolBaseMin=opClock();
  S.alliesAtLand=fleets.reduce((s,f)=>s+(f.ally&&!f.fixed&&(f.alive||f.left)?f.ships.length:0),0);
  if(S.patrolTarget&&S.patrolTarget.alive){ S.patrolTarget.mode='protect'; S.patrolTarget.order=null; }
  for(const f of fleets) if(f.patrolHunter){ f.order=f.strike=f.fireTarget=null; f.retarget=0; }
  for(const w of wings) if(w.alive&&w.carrier.patrolHunter){ w.target=w.fireTarget=null; w.state='return'; }
  playPatrolLogs(lost?C.patrol.lostLogs:C.patrol.safeLogs);
}
/* the share of the main fleet's battle line (op.carrier.line, fleet names) that is sunk (a unit that left at the exit is not) */
function lineLost(){ const L=op.carrier.line||[], line=fleets.filter(f=>f.ally&&L.includes(f.name)), n=line.reduce((s,f)=>s+f.n,0);
  return n?1-line.reduce((s,f)=>s+(f.alive||f.left?f.ships.length:0),0)/n:0; }
/* 第4節: the spaceport takes the carrier only from body.port.openAt (minutes; the port's control is opened by the people inside, 2026-10-12) */
function portOpen(){ const P=op.body&&op.body.port; return !(P&&P.openAt)||opClock()>=P.openAt; }
/* 第4節: the plan changes from taking the port to taking the people off (op.carrier.evac; user decision 2026-10-10: when the main fleet
   is pushed back): when an allied unit is wiped out, or the battle line has lost `lost` of its ships, or `max` minutes after the landing.
   Never before `min` minutes after the landing (2026-10-12: the port is held a while first) */
function evacDue(C,S){ const E=C.evac; if(!E) return true;
  if(opClock()-S.landMin<(E.min||0)) return false;
  return fleets.some(f=>f.ally&&!f.alive&&!f.left)||lineLost()>=E.lost||opClock()-S.landMin>=E.max; }
function startEvac(C,S){
  S.evac=true; S.evacMin=opClock(); S.board=0; S.boarded=0; setPhase('収容'); opCarrier.sub='戦闘母艦　住民を収容中';
  playScene(C.evacLogs);
  /* the evacuation's own events, timed from now */
  const add=(C.evacEvents||[]).map(e=>({...e,after:S.evacMin+e.after})), rest=opEvents.splice(nextEvent);
  opEvents.push(...[...rest,...add].sort((a,b)=>a.after-b.after));
}
/* the boarding is cut short (op.carrier.cut, 第4節; user decision 2026-10-10): after `min` minutes of it, when the battle line has lost
   `sunk` of its ships or the carrier is down to `carrier` of its armour, and always after `max` minutes of it (2026-10-12).
   The more the main fleet holds, the more people get aboard */
/* allies (2026-10-17, user decision): when the allied units (the main fleet's six) have lost that share of their ships present at landing (2026-10-30), it is cut short
   (in place of sunk and carrier). 第4節 now has the last wave come then instead (lastWave.allies), and the retreat follows it */
function cutBoarding(C,S){
  const K=C.cut; if(!K||S.board<(K.min||0)) return false;
  if(K.max&&S.board>=K.max) return true;
  if(S.lastCame) return opClock()-S.lastMin>=(C.lastWave.after||0);   // the last wave came `after` minutes ago (carrier.lastWave)
  if(K.allies!=null) return alliesLost()>=K.allies;
  return lineLost()>=K.sunk||opCarrier.hpPool<=K.carrier*opCarrier.n*opCarrier.hp;
}
/* the last wave (op.carrier.lastWave {of, lost, gap, allies, after, mass, log}; user decision 2026-10-17): while the people board, once the units
   of the wave tagged `of` (mass.tag) have lost `lost` of their ships, and not before `gap` minutes after that wave came, or once the allied
   units have lost `allies` of their ships, the last wave comes (mass, like an event's), and `after` minutes later the retreat begins.
   log: a line, or a list of lines ({units}: the units that came) */
let massAt={};
function stepLastWave(C,S){
  const L=C.lastWave; if(!L||S.lastCame) return;
  if(C.patrol&&(!S.patrolReleased||massAt[L.of]==null)) return;   // 第4節: patrol resolved, and the first wave must have arrived
  if(L.allies!=null&&alliesLost()>=L.allies){ comeLastWave(L,S); return; }
  if(L.gap&&(massAt[L.of]==null||opClock()-massAt[L.of]<L.gap)) return;
  const U=fleets.filter(f=>f.team===1&&f.tag===L.of), n=U.reduce((s,f)=>s+f.n,0); if(!n) return;
  if(1-U.reduce((s,f)=>s+(f.alive?f.ships.length:0),0)/n<L.lost) return;
  comeLastWave(L,S);
}
function comeLastWave(L,S){ S.lastCame=true; S.lastMin=opClock(); const k=spawnMass(L.mass);
  for(const l of L.log?Array.isArray(L.log[0])?L.log:[L.log]:[]) logEvent(l[0],l[1].replace('{units}',k));
  /* pullBack (2026-10-17): the ace's units leave the rest to the main force now, as they do at the retreat */
  if(L.pullBack){ for(const f of fleets) if(f.team===1&&f.alive&&!f.fixed&&(f.ace||f.letGo)) letGoOf(f); callCraftHome(); } }
/* the ace unit and the units under him (letGo) draw back to where they came from and only answer what comes near; their craft come home */
function letGoOf(f){ f.ai='guard'; f.post.copy(f.home); f.leash=35; f.order=null; f.strike=null; f.letGone=true; }
function callCraftHome(){ for(const w of wings) if(w.alive&&w.carrier.letGone&&w.state==='attack'){ w.state='return'; w.target=null; } }
/* the share of the allied units' ships (not the guns on a rock) that is sunk (a unit that left at the exit is not).
   第4節 (user decision 2026-10-30): count only losses since landing, from the ships still present then */
function alliesLost(){ const A=fleets.filter(f=>f.ally&&!f.fixed), S=opCarrier&&opCarrier.cs,
    n=S&&S.alliesAtLand!=null?S.alliesAtLand:A.reduce((s,f)=>s+f.n,0);
  return n?1-A.reduce((s,f)=>s+(f.alive||f.left?f.ships.length:0),0)/n:0; }
/* a scene of lines: a conversation that pauses the battle (story on), always kept in the log too */
function playScene(lines){ if(!lines||!lines.length) return; lines.forEach(l=>logEvent(...l)); if(storyOn()) startTalk(lines); }
/* keepOut (第4節): the enemy does not hide among the people once the main fleet is here; pushed out to the edge of every civilian zone,
   so the allies, who never fire into a zone, can answer it */
function keepOutOfZones(f){ const R=op.civil.r+.5;
  for(const b of blocks){ _w.subVectors(f.pos,b.pos); const d=_w.length(); if(d>=R) continue; if(d<1e-6) _w.set(0,0,1); f.pos.copy(b.pos).addScaledVector(_w.normalize(),R); } }
function landCarrier(){
  const C=op.carrier, S=opCarrier.cs; S.landed=true; S.landMin=opClock(); opCarrier.locked=true; opCarrier.order=null; opCarrier.queue=[]; dropArrow(opCarrier.arrow); opCarrier.arrow=null;
  if(C.lastWave||C.cut&&C.cut.allies!=null) S.alliesAtLand=fleets.reduce((s,f)=>s+(f.ally&&!f.fixed&&(f.alive||f.left)?f.ships.length:0),0);
  opCarrier.sub=C.landSub||'戦闘母艦　宇宙港を確保中'; if(C.landLog) logEvent(...C.landLog); if(C.landPhase) setPhase(C.landPhase);
  /* the landing's own events, timed from now */
  const add=(C.landEvents||[]).map(e=>({...e,after:S.landMin+e.after})), rest=opEvents.splice(nextEvent);
  opEvents.push(...[...rest,...add].sort((a,b)=>a.after-b.after));
}

/* 第5節: the base's three gates (op.base, the body's blocks with gate:true; user decision 2026-10-16, in place of the drop points of 2026-10-12).
   Each gate is shut under its armour (the shield, op.base.shield). Every enemy can wear it down: each unit goes for what it goes for first
   (our ships, the batteries: prey:'battery', the gate's ring: ai:'land') and, with nothing of that in reach, fires on the nearest gate's
   shield (fireTargetOf, craftTarget); a hunting unit with nothing in sight closes on the gate nearest its watch point (enemyAI).
   A shield worn to nothing: if it is not the last gate, the section behind it is blown and the gate sealed (no more use to either side),
   and both sides draw off from it to the gates left (our allies' posts, the enemy's watch points, the stage's place). The last gate stays
   open: while assault ships (ai:'land') stay by it (within r of its ring), they put their W.A.S. in one by one and each wears the garrison
   inside (op.base.garrison) down; at 0 the operation is lost. The infantry round each gate (op.base.infantry) fire on the W.A.S. and the assault ships
   near it, weakly; fewer of them as the shield goes down, none once it is sealed. 数値は仮 */
let gates=[], garrison=null;
/* GATE_AREA: a post or a watch point within this of a sealed gate moves to the gate left (farther off, like the reserve in the clouds, stays) */
const GATE_AREA=90;
function openGates(){ return gates.filter(g=>!g.sealed); }
function gateNear(p,list=gates){ let b=null,bd=1e9; for(const g of list){ const d=Math.hypot(p.x-g.pos.x,p.z-g.pos.z); if(d<bd){bd=d;b=g;} } return b; }
/* the gate an assault ship makes for: the one named (drop) while it is open, else the nearest open one */
function dropFor(f){ const open=openGates(); if(!open.length) return null;
  if(f.dropAt&&!f.dropAt.sealed) return f.dropAt;
  return f.dropAt=f.drop&&open.find(g=>g.name===f.drop)||nearestOf(f,open); }
const DROP_WEAK_R=60;   // 仮
function weakDrop(names){ const c=names.map(n=>gates.find(g=>g.name===n&&!g.sealed)).filter(Boolean); if(!c.length) return null;
  const held=g=>fleets.reduce((s,f)=>s+(f.alive&&f.team===0&&!f.fixed&&Math.hypot(f.pos.x-g.pos.x,f.pos.z-g.pos.z)<DROP_WEAK_R?f.ships.length:0),0);
  return c.reduce((a,g)=>held(g)<held(a)?g:a); }
function landAI(f){
  const g=dropFor(f);
  if(!g){ moveTo(f,f.pos.x,f.pos.y,-FIELD_R-30); return; }
  const p=landSpot(f,g);
  if(f.pos.distanceTo(p)>2) moveTo(f,p.x,p.y,p.z); else if(f.order&&f.order.type==='move') f.order=null;
}
/* the assault ships by a gate do not all stop on one point (2026-10-18, user decision: spread out a little): the k-th to come to a gate takes
   its own spot in the ring, at the golden angle from the one before, LAND_SPREAD of the ring's radius out and a little over or under it
   (LAND_ALT). Still inside the ring, so each can put its W.A.S. in at the last gate. 数値は仮 */
const LAND_SPREAD=[.4,.85], LAND_ALT=3, _ls1=new THREE.Vector3(), _ls2=new THREE.Vector3();
function landSpot(f,g){
  if(!f.landSpot||f.landSpot.g!==g){ const k=g.landN=(g.landN||0)+1, a=k*2.39996, r=g.r*(LAND_SPREAD[0]+(LAND_SPREAD[1]-LAND_SPREAD[0])*((k*.618034)%1));
    _ls1.set(1,0,0).addScaledVector(g.up,-g.up.x).normalize(); _ls2.crossVectors(g.up,_ls1);
    f.landSpot={g,p:g.ring.clone().addScaledVector(_ls1,Math.cos(a)*r).addScaledVector(_ls2,Math.sin(a)*r).addScaledVector(g.up,((k%3)-1)*LAND_ALT)}; }
  return f.landSpot.p; }
/* the nearest gate whose shield f can fire on now (within R, a clear line) */
/* the group of the enemy's infantry nearest p (a unit, or a point) within R that our guns can see (第5節, 2026-10-19) */
function troopNear(p,R){ const at=p.pos||p; let b=null,bd=R; for(const g of troops){ if(!(g.n>0)) continue; const d=troopGap(at,g); if(d<bd&&!bodyBlocks(at,g.pos)){ bd=d; b=g; } } return b; }
function gateInReach(f,R=f.range){ let b=null,bd=R; for(const g of gates){ if(!g.alive) continue; const d=gap(f,g); if(d<=bd&&!bodyBlocks(f.pos,g.pos)){ bd=d; b=g; } } return b; }
/* a hunting unit with nothing in sight: it stands off over the open gate nearest its watch point, inside its guns' reach of the shield */
function gateWatch(f){ const list=gates.filter(g=>g.alive); if(!list.length) return false;
  const g=gateNear(f.watchPos||f.post,list); _w.subVectors(f.pos,g.pos).setY(0); if(_w.lengthSq()<1e-6) _w.set(0,0,-1); _w.normalize().multiplyScalar(.6).addScaledVector(g.up,.8).normalize();
  _w.multiplyScalar(f.range*.7+g.radius).add(g.pos); moveTo(f,_w.x,_w.y,_w.z); return true; }
function gateHit(g,amt){ if(!g.alive||over) return; g.hp=Math.max(0,g.hp-amt);
  if(Math.random()<amt*.05) burst(g.pos.clone().add(new THREE.Vector3((Math.random()-.5)*10,Math.random()*2,(Math.random()-.5)*14)),HOT,6,5,.6);
  const k=g.hp/g.max; for(const m of [.5]) if(k<=m&&!g.marks.has(m)){ g.marks.add(m); const L=op.base.halfLog; if(L) logEvent(L[0],L[1].replace('{name}',g.name)); }
  if(g.hp<=0) breachGate(g); }
function breachGate(g){ const B=op.base; g.alive=false;
  if(gates.some(x=>x!==g&&!x.sealed)){ sealGate(g); return; }
  g.breached=true; if(B.lastLog) logEvent(B.lastLog[0],B.lastLog[1].replace('{name}',g.name)); }
/* the section behind the gate blown and the gate shut for good; both sides draw off to the gates left */
function sealGate(g){ const B=op.base; g.sealed=true; g.inf=0; g.boomT=2.2; drawGate(g); if(B.sealLog) logEvent(B.sealLog[0],B.sealLog[1].replace('{name}',g.name));
  for(let i=0;i<8;i++) burst(g.pos.clone().add(new THREE.Vector3((Math.random()-.5)*12,Math.random()*4,(Math.random()-.5)*16)),HOT,40,12,1.5);
  const open=openGates(), to=p=>gateNear(p,open), near=p=>p&&Math.hypot(p.x-g.pos.x,p.z-g.pos.z)<GATE_AREA&&gateNear(p)===g;
  const move=(p,t)=>{ p.x+=t.pos.x-g.pos.x; p.z+=t.pos.z-g.pos.z; };
  for(const f of fleets){ if(!f.alive) continue;
    if(f.team===1){ if(f.dropAt===g) f.dropAt=null; if(f.dropTo&&f.dropTo.gate===g){ f.dropTo=null; f.dropState='in'; } if(near(f.watchPos)){ move(f.watchPos,to(f.watchPos)); if(f.order&&f.order.type==='move') f.order=null; }
      /* a line pressing on this gate (press) or a post by it goes on to the gate left, like ours (it sat at the sealed gate before, 2026-10-17 夜) */
      if(near(f.pressGoal)){ const t=to(f.pressGoal); move(f.pressGoal,t); move(f.post,t); if(f.order&&f.order.type==='move') f.order=null; }
      else if(f.post&&near(f.post)){ move(f.post,to(f.post)); if(f.order&&f.order.type==='move') f.order=null; }
      continue; }
    if(f.ally&&!f.fixed&&f.stack){ if(gateNear(f.post)===g){ frontPost(f); f.aim=null; f.order=null; } continue; }   // the battleships' line (2026-10-20)
    if(f.ally&&!f.fixed&&!f.frontL&&near(f.home||f.post)){ const t=to(f.post); move(f.post,t); if(f.home) move(f.home,t); if(f.fallTo) move(f.fallTo,t); f.aim=null; f.order=null; } }
  allyFallSeal(g);   // the line of this gate's front goes to the gate left; one gate left, every ally round it (2026-10-20)
  /* the stage's place on this gate (第5節 in stages): the field slides to the gate left */
  if(stageGate===g){ const t=to(fieldC); slideFrom=fieldC.clone(); slideTo=new THREE.Vector3(fieldC.x+t.pos.x-g.pos.x,0,fieldC.z+t.pos.z-g.pos.z); slideT=0; slideDur=4;
    spotObj.position.set(slideTo.x,.3,slideTo.z); stageText=stageText.split(g.name).join(t.name); stageGate=t;
    const mine=fleets.filter(f=>f.team===0&&f.alive&&!f.ward); if(mine.length){ _w.set(0,0,0); mine.forEach(f=>_w.add(f.pos)); _w.multiplyScalar(1/mine.length).setY(0); makeArrow(_w.clone(),slideTo.clone(),TEAM_COL[0],{life:8}); }
    if(B.moveLog) logEvent(B.moveLog[0],B.moveLog[1].replace('{name}',t.name)); }
}
/* the battleships' line in the all-out attack (第5節, user decision 2026-10-20: Wong's and every unit with battleships on the line go forward,
   push the line up and meet what makes for the shields; no more than two units to one place). An ally with `stack` keeps its post on the
   front of the gate nearest it; that gate sealed, the post goes across to the front of the gate left (same distance north). If `stack` or more
   other allies already have their posts within STACK_R of it, it goes on to the next place, STACK_STEP to one side and then the other.
   It does not go for a foe that `stack` or more other allies already go for (allyAI), and one that makes for a gate (gateFirst) counts as
   GATE_FIRST as far (pickFoe). 数値は仮 */
const STACK_R=15, STACK_STEP=20, GATE_FIRST=.6;
function postsNear(p,f){ let n=0; for(const x of fleets) if(x!==f&&x.ally&&x.alive&&!x.fixed&&Math.hypot(x.post.x-p.x,x.post.z-p.z)<STACK_R) n++; return n; }
function frontPost(f){ const g=gateNear(f.post);
  if(g&&g.sealed){ const t=gateNear(f.post,openGates()); if(t){ f.post.x+=t.pos.x-g.pos.x; f.home.copy(f.post); } }
  spreadPost(f,f.stack||2); }
/* no more than k allies' posts to one place: if k or more others are within STACK_R of f's post, it goes on STACK_STEP to one side, then the other */
function spreadPost(f,k){ if(postsNear(f.post,f)<k) return;
  const p=f.post.clone(), q=p.clone();
  for(let i=1;i<=12;i++) for(const s of [1,-1]){ q.copy(p); q.x+=s*i*STACK_STEP; if(postsNear(q,f)<k){ f.post.copy(q); f.home.copy(q); return; } } }
/* the allies' fall-back (第5節, user decision 2026-10-20, after the east of the line stood idle through the second half: its posts far out in
   front, the enemy that had come round working on the shield of the gate behind it, out of its leash). op.allyFall
   {collapse, back, toGate, rings, gap, arc, lift, log, lastLog}. Each unit of the line (an ally whose post is north of FRONT_LINE at the start:
   not the reserve behind the centre nor Yukon) belongs to the front (op.fronts) its post is in (frontL).
   A front gives way, once and for good, when its level comes to 2 (falling, stepFronts) or its line has fewer than `collapse` of its ships left.
   What is left of its line then splits (doctrine: the escorts sweep the W.A.S. and the landers by the gate, the hurt pull back under the guns to
   regroup, the sound cruisers hold a second line): `toGate` of its units (rounded up; the escorts first, then the most hurt) take posts round the
   front's gate (gateSlot), the rest move their posts `back` of the way toward the gate (the second line), no more than two to a place (spreadPost).
   The battleships put on the front in the all-out attack (stack) keep their posts there (2026-10-20). A front whose gate is sealed: its units go
   on to the nearest gate left and split the same way round it. An ally with guardGate (2026-10-20, user decision: the east and west gates
   guarded from the start) holds a spot round that gate from the start, like the guards of a front that gave way. One gate left: every ally (the battleships, the reserve and Yukon too) takes a
   post round it, no more than two to a place (lastStand). 数値は仮 */
function allyFallInit(){ const A=op.allyFall; if(!A||!fronts.length) return;
  for(const f of fleets){ if(!f.ally||f.fixed||!f.alive) continue;
    /* guardGate (2026-10-20, user decision): a gate's own guard from the start, on the ring round it like the guards of a front that gave way */
    if(f.guardGate){ const g=gates.find(x=>x.name===f.guardGate); if(!g) continue; f.frontL=fronts.find(F=>F.gate===g.name)||null; f.fall='gate';
      const p=gateSlot(f,g,q=>postsNear(q,f)); if(p) setPost(f,p); continue; }
    if(f.post.z>=FRONT_LINE) continue; const L=fronts.find(F=>f.post.x>=F.x[0]&&f.post.x<F.x[1]); if(!L) continue;
    f.frontL=L; f.line=true; L.lineN0=(L.lineN0||0)+f.n; } }
function lineOf(L){ return fleets.filter(f=>f.ally&&f.alive&&!f.fixed&&f.line&&f.frontL===L); }
function stepAllyFall(){ const A=op.allyFall; if(!A||!fronts.length||over||repelT!=null||lastGate) return;
  for(const L of fronts){ if(L.fell) continue; const g=gates.find(x=>x.name===L.gate); if(!g||g.sealed) continue;
    const ships=lineOf(L).reduce((s,f)=>s+f.ships.length,0);
    if(L.level>=2||ships<(A.collapse??.5)*(L.lineN0||0)){ L.fell=true; fallTo(lineOf(L).filter(f=>!f.stack&&!f.fall),g,null);
      if(A.log&&lineOf(L).length) logEvent(A.log[0],A.log[1].replace('{front}',L.name).replace('{gate}',g.name)); } } }
/* the units go back to gate g (coming from sealed gate `from`, their posts moved across first): toGate of them round it, the rest to the second line */
function fallTo(list,g,from){ const A=op.allyFall, L=fronts.find(F=>F.gate===g.name); if(!list.length) return;
  const esc=f=>f.type==='ff'||!!(f.comp&&Object.keys(f.comp).every(t=>t==='ff'));
  const order=list.slice().sort((a,b)=>esc(b)-esc(a)||a.ships.length/a.n-b.ships.length/b.n), nG=Math.ceil(order.length*(A.toGate??.5));
  order.forEach((f,i)=>{ if(L) f.frontL=L; f.aim=null; f.order=null; f.fall=i<nG?'gate':'back';
    if(i<nG){ const p=gateSlot(f,g,q=>postsNear(q,f)); if(p){ setPost(f,p); return; } f.fall='back'; }
    if(from){ f.home.x+=g.pos.x-from.pos.x; f.home.z+=g.pos.z-from.pos.z; }
    _w.set(g.pos.x,f.home.y,g.pos.z); setPost(f,_w.lerp(f.home,1-(A.back??.5))); spreadPost(f,2); }); }
function setPost(f,p){ f.post.copy(p); f.home.copy(p); if(f.fallTo) f.fallTo.copy(p); }
/* a spot round gate g for f: on the arc north of it (±arc degrees), on the ring for its kind (the battleships outside, the cruisers in the
   middle, the escorts and the carrier inside), else the next ring; the free spot (occ(spot) < 2) nearest f. Spots `gap` apart, `lift` over the
   gate and clear of the rock */
function gateSlot(f,g,occ){ const A=op.allyFall, R=A.rings||[35,55,75], gap=A.gap||22, arc=(A.arc??80)*Math.PI/180;
  const kind=f.type==='bb'||f.comp&&f.comp.bb?2:f.type==='ff'||f.isCarrier||f.type==='cvb'||f.comp&&Object.keys(f.comp).every(t=>t==='ff')?0:1;
  const rings=R.map((r,i)=>[r,i]).sort((a,b)=>Math.abs(a[1]-kind)-Math.abs(b[1]-kind)||b[1]-a[1]);
  for(const [r] of rings){ const n=Math.max(2,Math.floor(2*arc*r/gap)+1); let best=null,bd=1e9;
    for(let i=0;i<n;i++){ const a=-arc+2*arc*i/(n-1), p=new THREE.Vector3(g.pos.x+r*Math.sin(a),g.pos.y+(A.lift??8),g.pos.z-r*Math.cos(a));
      if(op.body){ const S=bodySurface(p,op.body.r)+6; if(p.distanceTo(bodyC)<S) p.sub(bodyC).setLength(S).add(bodyC); }
      if(occ(p)>=2) continue; const d=p.distanceTo(f.pos); if(d<bd){ bd=d; best=p; } }
    if(best) return best; }
  return null; }
let lastGate=null;
const GATE_HELP=70;   // 仮: an enemy this near a gate (across) is working on it (the battleships' line comes back for it, allyAI)
function allyFallSeal(g){ const A=op.allyFall; if(!A||!fronts.length) return; const open=openGates(); if(!open.length) return;
  if(open.length===1) return lastStand(open[0]);
  const t=gateNear(g.pos,open), L=fronts.find(F=>F.gate===g.name); if(L) L.fell=true;
  fallTo(fleets.filter(f=>f.ally&&f.alive&&!f.fixed&&!f.stack&&f.frontL&&f.frontL.gate===g.name),t,g); }
/* one gate left: every ally round it. The battleships first (they choose first on the outer ring), then the cruisers, the escorts and the carrier */
function lastStand(g){ const A=op.allyFall; if(lastGate) return; lastGate=g; const used=[];
  const occ=q=>used.filter(p=>Math.hypot(p.x-q.x,p.z-q.z)<1).length, rank=f=>f.type==='bb'||f.comp&&f.comp.bb?0:f.type==='ff'||f.isCarrier||f.type==='cvb'?2:1;
  const all=fleets.filter(f=>f.ally&&f.alive&&!f.fixed&&f.mode!=='leave').sort((a,b)=>rank(a)-rank(b));
  for(const f of all){ const p=gateSlot(f,g,occ); f.fall='last'; f.aim=null; f.order=null; if(!p) continue;
    if(occ(p)) p.y+=8;   // the second unit on a spot a little over the first
    used.push(p); setPost(f,p); }
  if(A.lastLog) logEvent(A.lastLog[0],A.lastLog[1].replace('{gate}',g.name)); }
function gateBound(p){ return p.team===1&&(p.ai==='land'||p.ai==='drop'&&!p.unloaded); }
/* after an ally's post is moved by an event (shift): not onto a sealed gate */
function postOffSealed(f){ const g=gateNear(f.post); if(!g||!g.sealed||Math.hypot(f.post.x-g.pos.x,f.post.z-g.pos.z)>=GATE_AREA) return; const t=gateNear(f.post,openGates()); if(!t) return;
  f.post.x+=t.pos.x-g.pos.x; f.post.z+=t.pos.z-g.pos.z; }
/* an enemy that comes in with its watch point on a sealed gate looks to the gate left */
function watchOffSealed(f){ const p=f.watchPos; if(!p) return; const g=gateNear(p); if(!g||!g.sealed||Math.hypot(p.x-g.pos.x,p.z-g.pos.z)>=GATE_AREA) return; const t=gateNear(p,openGates()); if(!t) return;
  p.x+=t.pos.x-g.pos.x; p.z+=t.pos.z-g.pos.z; }
/* the infantry: the W.A.S. and assault ships within reach of a gate's dots */
const INF_R=28, INF_SHOOTS=e=>e.type==='mas'||e.type==='lc'||!!(e.comp&&e.comp.mas);
function stepBase(dt){
  const B=op.base; if(!B||!gates.length||over) return;
  const I=B.infantry||{}, n0=I.n||18;
  for(const g of gates){
    if(g.boomT>0){ g.boomT-=dt; if(Math.random()<dt*14) burst(g.pos.clone().add(new THREE.Vector3((Math.random()-.5)*10,Math.random()*5,(Math.random()-.5)*14)),HOT,24,9,1.2); }
    if(g.sealed){ g.inf=0; continue; }
    g.inf=Math.max(0,infR(n0*Math.max(0,g.hp/g.max))-infQ(g.infLost||0)); if(!g.inf||repelT!=null) continue;
    let t=null, bd=INF_R;
    for(const w of wings) if(w.alive&&w.team===1&&w.type==='was'&&w.seen){ const d=w.pos.distanceTo(g.pos); if(d<bd){ bd=d; t=w; } }
    for(const e of fleets) if(e.alive&&e.team===1&&INF_SHOOTS(e)&&e.seen){ const d=gap(e,{pos:g.pos,radius:0}); if(d<bd){ bd=d; t=e; } }
    if(!t) continue;
    const at=randShip(t); damage(t,g.inf*(I.dmg||.12)*dt,g.infSrc); infFire(g.look,g.inf,at,dt,{line:I.line||1.4,rocket:I.rocket||.16}); }
  /* the few infantry round each gun on the rock (2026-10-17, data inf): fewer as the gun is worn down, none once it is lost; the same fire */
  for(const f of fleets){ if(!f.pit||f.pit===true) continue;
    f.inf=f.alive?Math.max(0,infR(f.infN*Math.max(0,f.hpPool/(f.n*f.hp)))-infQ(f.infLost||0)):0; if(!f.inf||repelT!=null) continue;
    let t=null, bd=INF_R;
    for(const w of wings) if(w.alive&&w.team===1&&w.type==='was'&&w.seen){ const d=w.pos.distanceTo(f.pos); if(d<bd){ bd=d; t=w; } }
    for(const e of fleets) if(e.alive&&e.team===1&&INF_SHOOTS(e)&&e.seen){ const d=gap(e,{pos:f.pos,radius:0}); if(d<bd){ bd=d; t=e; } }
    if(!t) continue;
    if(!f.infSrc) f.infSrc={kind:'wing',inf:true,team:0,id:-300-f.id,name:`${f.name}の強化歩兵`};
    const at=randShip(t); damage(t,f.inf*(I.dmg||.12)*dt,f.infSrc); infFire(f.pit,f.inf,at,dt,{line:I.line||1.4,rocket:I.rocket||.16}); }
  /* the garrison: once the last gate's shield is gone (not while the enemy falls back), the assault ships by it put their W.A.S. in, one
     from each ship every G.every minutes of the operation clock, out of what they carry (spare craft first, then docked squadrons), and
     only the W.A.S. wear the garrison down, G.was each (user decision 2026-10-17 夜: they storm in and fight it out inside) */
  stepTroops(dt);
  const last=gates.find(g=>g.breached); if(!last||!garrison||repelT!=null) return;
  const G=B.garrison; let put=0;
  for(const f of fleets){ if(!f.alive||f.team!==1||f.ai!=='land'||f.pos.distanceTo(last.ring)>last.r) continue;
    const h=f.hangars.find(x=>x.type==='was'); if(!h) continue;
    f.putAcc=(f.putAcc||0)+f.ships.length*dt*CLOCK_RATE/(G.every||2);
    while(f.putAcc>=1){ const q=h.reserve>0?null:h.squads.find(x=>x.state==='docked'&&x.n>0); if(h.reserve<=0&&!q){ f.putAcc=0; break; }
      if(q) q.n--; else h.reserve--; f.putAcc--; put++; } }
  if(!put) return;
  if(!garrison.said&&G.log){ garrison.said=true; logEvent(G.log[0],G.log[1].replace('{name}',last.name)); }
  garrisonHit(put*(G.was||5));
}
/* the garrison worn down (by the W.A.S. put in, or the enemy's infantry going in): its radio at the marks, lost at 0 */
function garrisonHit(amt){ const B=op.base;
  garrison.hp=Math.max(0,garrison.hp-amt);
  for(const L of B.garrison.logs||[]) if(garrison.hp<=L[0]*garrison.max&&!garrison.marks.has(L[0])){ garrison.marks.add(L[0]); logEvent(L[1],L[2]); }
  if(garrison.hp<=0){ loseWhy='garrison'; end(false); } }

/* 第5節: the landing craft (ai:'drop', type 'lc'; user decision 2026-10-18: a new class that sets the enemy's armoured infantry down).
   Each makes for its side's gate (drop / drops, like the assault ships) and there for a spot on the rock by a gun still standing, the one
   the fewest other craft are bound for, or with none left by the gate itself; it comes in over the spot (DROP_OVER along the rock's
   face), sets down (the ships on their legs on the rock, loop.js) and after troops.unload seconds puts its infantry out (troops a craft),
   then lifts off and leaves north (withdraw). The guns fire on them first, like on the assault ships. 数値は仮 */
const DROP_OVER=14, DROP_GUN=10, DROP_GATE=30, DROP_SIT=2.7, DROP_DOWN=6;
const hxz=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function dropSpot(f){
  const g=dropFor(f); if(!g) return null;
  const D=f.dropTo; if(D&&(D.gun?D.gun.alive:!D.gate.sealed)&&D.gate===g) return D;
  const guns=fleets.filter(x=>x.pit&&x.pit!==true&&x.alive&&hxz(x.pos,g.pos)<GATE_AREA), bound=x=>fleets.filter(y=>y!==f&&y.alive&&y.dropTo&&y.dropTo.gun===x).length;
  const gun=guns.length?guns.reduce((a,b)=>hxz(b.pos,f.pos)*(1+bound(b))<hxz(a.pos,f.pos)*(1+bound(a))?b:a):null, c=gun||g;
  _w.subVectors(f.pos,c.pos).setY(0); if(_w.lengthSq()<1e-6) _w.set(0,0,-1); _w.normalize().multiplyScalar(gun?DROP_GUN:DROP_GATE);
  const F=gateFrame(c.pos.x+_w.x,c.pos.z+_w.z,3);
  f.dropState='in'; f.downAt=null; f.land=null; return f.dropTo={gun, gate:g, p:F.pos.clone(), up:F.up.clone()}; }
function dropAI(f){
  const T=op.base&&op.base.troops||{}, D=dropSpot(f);
  if(!D){ moveTo(f,f.pos.x,f.pos.y,-FIELD_R-30); return; }
  const hi=D.p.clone().addScaledVector(D.up,DROP_OVER), low=D.p.clone().addScaledVector(D.up,DROP_SIT);
  if(f.dropState==='in'){ if(f.pos.distanceTo(hi)>3){ moveTo(f,hi.x,hi.y,hi.z); return; } f.dropState='down'; sitSpots(f,D); }
  /* down: it sets down when it is there, or after DROP_DOWN seconds on the way (the rock it is kept off may stand a little over the spot) */
  if(f.dropState==='down'){ f.downAt??=gameSec; if(f.pos.distanceTo(low)>1.2&&gameSec-f.downAt<DROP_DOWN){ moveTo(f,low.x,low.y,low.z); return; } f.dropState='sit'; f.sitAt=gameSec; f.order=null; }
  if(f.dropState==='sit'&&gameSec-f.sitAt>=(T.unload??4)){ troopsOut(f,D); f.unloaded=true; f.dropState='up'; f.land=null; f.ai='withdraw'; }
}
/* where each craft of the unit sets down: on the rock round the spot, its legs on the rendered surface (loop.js eases it there) */
function sitSpots(f,D){ f.land={up:D.up, p:D.p};
  f.ships.forEach(s=>{ const q=rockAt(D.p.x+s.off.x*1.4,D.p.z+s.off.z*1.4); s.sit=q.addScaledVector(D.up,SHIP_SIZE.lc*.45); }); }

/* the enemy's armoured infantry on the rock (第5節; user decision 2026-10-18): red dots, in fire teams (TROOP_TEAM) round where they stand.
   A dot (2026-10-20, user decision: a quarter of the dots, each four times as strong, both sides, as it was heavy to run): about a company,
   four platoons (a dot was a platoon before). Every count below (n, kill, enter, garrison.troop) is in dots; what one dot does is 4×.
   A group goes for the nearest gun still standing within troops.seek, else the nearest open gate, troops.speed a second over the rock.
   It fights the first of our infantry (round a gun or a gate) it comes within reach of (TROOP_REACH): each side loses troops.kill dots a
   second for each dot of the other, ours (in cover) troops.cover times less (both sides a quarter, so the same kill keeps the fight
   as it was, 2026-10-20). With none of ours left there, at a gun it wears the gun down (troops.gun a dot a second, the hit points' scale on it). A gate still shut it closes on only when they round it outnumber our
   infantry there (else they wait just out of reach); it goes in once the gate is the last and its shield is gone, troops.enter dots an
   hour of the operation clock, each taking garrison.troop off the garrison. 数値は仮 */
let troops=[], troopId=0, troopsSaid=null, troopsWent=0;   // troopsWent: how many went in, in all
const TROOP_REACH={gun:12, gate:30}, TROOP_AT={gun:4, gate:9};
/* a dot's strength in quarters (2026-10-20): a dot is four of the old dots (four platoons), so they are counted one by one as before,
   and the dot stays on the screen (drawn as the count rounded up) until the last of them is gone. Both sides; the fights go as they did */
const INF_Q=4, infQ=x=>Math.floor(x*INF_Q+1e-9)/INF_Q, infR=x=>Math.round(x*INF_Q)/INF_Q;
/* our infantry guard the guns and the gates (2026-10-18, user: whether the enemy is on the move or not, but not going far from where they
   are): ours round a gun or an open gate fire on the nearest group of theirs within DEF_R of it, which fires back (DEF_BACK of its fire,
   the rest on its way); ours go no further than leaning a little toward them (base.js infLean). A gate's waiting place is out of
   that reach (DEF_R.gate + DEF_WAIT). 数値は仮 */
const DEF_R={gun:22, gate:40}, DEF_BACK=.6, DEF_WAIT=4;
function holders(){ const H=[]; for(const f of fleets) if(f.pit&&f.pit!==true&&f.alive&&f.inf>0) H.push(f); for(const x of gates) if(!x.sealed&&x.inf>0) H.push(x); return H; }
/* the dots aboard a landing craft unit (troops a craft may be a fraction, 2026-10-19: 14.4, 2026-10-20: 3.6; rounded to a quarter as they step out) */
const troopsIn=f=>infR(f.ships.length*(f.troops||0));
function troopsOut(f,D){
  const n=troopsIn(f); if(n<=0) return;
  const g={kind:'wing', inf:true, troop:true, team:1, id:-400-troopId++, name:`${f.name}の強化歩兵`, n, n0:n, lost:0, went:0, pos:D.p.clone(), offs:[], dots:[], goal:null, alive:true, seen:true, ships:[]};
  for(let t=0;t<Math.ceil(n/TROOP_TEAM);t++){ const a=Math.random()*Math.PI*2, r=1.5+Math.random()*4.5;
    for(let k=0;k<TROOP_TEAM;k++) g.offs.push([Math.cos(a)*r+(Math.random()-.5)*1.6,Math.sin(a)*r+(Math.random()-.5)*1.6]); }
  g.offs.length=Math.ceil(n); troops.push(g); placeTroop(g);
  const L=op.base.troops&&op.base.troops.log; if(L&&gameSec-(troopsSaid??-1e9)>20){ troopsSaid=gameSec; logEvent(L[0],L[1].replace('{gate}',D.gate.name)); } }
function placeTroop(g){ g.dots=g.offs.map(([x,z])=>{ const p=rockAt(g.pos.x+x,g.pos.z+z); p.y+=.3; return p; }); }
/* our infantry the group meets: the nearest gun with some left within its reach, or the gate it goes for (not while it waits) */
function troopFoe(g){ let b=null,bd=1e9;
  for(const f of fleets) if(f.pit&&f.pit!==true&&f.inf>0){ const d=hxz(f.pos,g.pos); if(d<TROOP_REACH.gun&&d<bd){ bd=d; b=f; } }
  for(const x of gates) if(!x.sealed&&x.inf>0&&x===g.goal&&!g.wait){ const d=hxz(x.pos,g.pos); if(d<TROOP_REACH.gate&&d<bd){ bd=d; b=x; } }   // a gate only when they go for it
  return b; }
function troopGoal(g,T){ let b=null,bd=T.seek??90;
  for(const f of fleets) if(f.pit&&f.pit!==true&&f.alive){ const d=hxz(f.pos,g.pos); if(d<bd){ bd=d; b=f; } }
  if(b) return b; const open=openGates(); return open.length?gateNear(g.pos,open):null; }
function stepTroops(dt){
  if(!troops.length||repelT!=null) return;
  const T=op.base.troops||{}, G=op.base.garrison, k=T.kill??.02, I=op.base.infantry||{}, rate={line:I.line||1.4, rocket:I.rocket||.16};
  for(const g of troops) g.foe=troopFoe(g);
  /* ours fire on theirs within reach of where they stand, on the move or not; a group already fighting them is left to that fight */
  for(const H of holders()){ H.infAim=null;
    const R=H.kind==='gate'?DEF_R.gate:DEF_R.gun; let g=null, bd=R;
    for(const x of troops){ const d=hxz(x.pos,H.pos); if(x.n>0&&d<bd){ bd=d; g=x; } }
    if(!g) continue; H.infAim=g; if(g.foe===H) continue;
    g.lost+=H.inf*k*dt; g.n=Math.max(0,g.n0-infQ(g.lost)-g.went); H.infLost=(H.infLost||0)+g.n*k*dt/(T.cover??1.5)*DEF_BACK;
    const look=H.look||H.pit;
    if(look.inf&&g.dots.length) infFire(look,H.inf,g.dots[(Math.random()*Math.min(g.n,g.dots.length))|0]||g.pos,dt,rate);
    if(g.n>0&&look.inf) infFire({inf:{pts:g.dots}},Math.ceil(g.n*DEF_BACK),look.inf.pts[(Math.random()*H.inf)|0]||H.pos,dt,rate,TROOP_LINE); }
  for(const g of troops){
    const foe=g.n>0?g.foe:null;
    if(foe){   // a fire fight with our infantry there
      const ours=foe.inf; foe.infAim=g;
      g.lost+=ours*k*dt; foe.infLost=(foe.infLost||0)+g.n*k*dt/(T.cover??1.5);
      g.n=Math.max(0,g.n0-infQ(g.lost)-g.went);
      const look=foe.look||foe.pit;
      if(g.dots.length&&look.inf) infFire(look,ours,g.dots[(Math.random()*Math.min(g.n,g.dots.length))|0]||g.pos,dt,rate);
      if(g.n>0&&look.inf) infFire({inf:{pts:g.dots}},g.n,look.inf.pts[(Math.random()*ours)|0]||foe.pos,dt,rate,TROOP_LINE);
      continue; }
    const goal=g.goal=troopGoal(g,T); if(!goal) continue;
    /* a gate still shut and held by more of ours than there are of them round it: they wait just out of its infantry's reach */
    const gun=goal.kind==='fleet', d=hxz(goal.pos,g.pos), wait=g.wait=!gun&&!goal.breached&&goal.inf>troops.reduce((s,x)=>s+(hxz(x.pos,goal.pos)<TROOP_REACH.gate+12?x.n:0),0);
    const at=gun?TROOP_AT.gun:wait?DEF_R.gate+DEF_WAIT:TROOP_AT.gate;
    if(d>at+.5){ const m=Math.min(d-at,(T.speed??2)*dt); g.pos.x+=(goal.pos.x-g.pos.x)/d*m; g.pos.z+=(goal.pos.z-g.pos.z)/d*m; continue; }   // the men follow on their own (base.js stepTroopMen)
    /* waiting, but inside the gate's reach (they came from a gun by it): they draw back out of it */
    if(wait){ if(d<at-.5&&d>1e-3){ const m=Math.min(at-d,(T.speed??2)*dt); g.pos.x-=(goal.pos.x-g.pos.x)/d*m; g.pos.z-=(goal.pos.z-g.pos.z)/d*m; } continue; }
    /* the gun: they fire on it (the infantry's streaks and rockets, 2026-10-18: so it is seen that they are at it) and wear it down */
    if(gun){ damage(goal,g.n*(T.gun??.24)*HP_K*dt,g);
      infFire({inf:{pts:g.dots}},g.n,_w.copy(goal.pos).addScaledVector(goal.pit&&goal.pit.up||_up,.6),dt,{line:I.line||1.4,rocket:(I.rocket||.16)*2},TROOP_LINE); continue; }
    /* the gate still shut, its infantry gone (2026-10-19, user decision): they wear its shield down as they do a gun */
    if(!goal.breached&&goal.alive){ damage(goal,g.n*(T.gun??.24)*HP_K*dt,g);
      infFire({inf:{pts:g.dots}},g.n,goal.ring||goal.pos,dt,{line:I.line||1.4,rocket:(I.rocket||.16)*2},TROOP_LINE); continue; }
    /* the gate: in once it is the last and open */
    if(goal.breached&&garrison){ g.inAcc=(g.inAcc||0)+(T.enter??15)*dt*CLOCK_RATE/60; const k=Math.min(g.n,infQ(g.inAcc)); if(k>0){ g.inAcc-=k; g.went+=k; g.n-=k; troopsWent+=k;
      if(!garrison.saidTroop&&T.inLog){ garrison.saidTroop=true; logEvent(T.inLog[0],T.inLog[1].replace('{name}',goal.name)); }
      garrisonHit(k*(G.troop||16)); if(over) return; } }
  }
  troops=troops.filter(g=>g.n>0||(g.alive=false));
}
/* 第5節: the operation in stages (op.phases; user decision 2026-10-12: move to the place given and fight there, the enemy coming
   from many sides, the centre of the field moving each stage). Each stage {at (minutes), name, centre:[x,z], text, slide?, log?, scene?,
   events?, given?} begins at its time: the field's centre slides to its place over `slide` seconds (the view goes along), a ring marks the place,
   an arrow points our fleets there and its events (after: minutes from the stage's start) follow. Our fleets left outside the moved
   field may stay where they are but cannot go further out (keepInFieldSoft) */
/* gate (2026-10-16): the stage's place is by that gate of the base; if it is sealed by then, by the gate left (sealGate also moves it) */
/* linear (第6節, 2026-10-24): the centre slides at an even speed (the slowest battleships keep up), not easing in and out */
let stageAt=0, stageText='', slideFrom=null, slideTo=null, slideT=0, slideDur=1, stageGate=null, slideLin=false;
function startStage(S){
  let C=S.centre; stageText=S.text||''; stageGate=S.gate&&gates.find(g=>g.name===S.gate)||null;
  if(stageGate&&stageGate.sealed){ const t=gateNear(stageGate.pos,openGates()); C=[C[0]+t.pos.x-stageGate.pos.x,C[1]+t.pos.z-stageGate.pos.z]; stageText=stageText.split(stageGate.name).join(t.name); stageGate=t; }
  setPhase(S.name); slideFrom=fieldC.clone(); slideTo=new THREE.Vector3(C[0],0,C[1]); slideT=0; slideDur=S.slide||4; slideLin=!!S.linear;
  spotObj.visible=true; spotObj.position.set(C[0],.3,C[1]);
  const mine=fleets.filter(f=>f.team===0&&f.alive&&!f.ward); if(mine.length){ _w.set(0,0,0); mine.forEach(f=>_w.add(f.pos)); _w.multiplyScalar(1/mine.length).setY(0); makeArrow(_w.clone(),slideTo.clone(),TEAM_COL[0],{life:8}); }
  const now=opClock(), add=(S.events||[]).map(e=>({...e,after:now+(e.after||0)})), rest=opEvents.splice(nextEvent);
  opEvents.push(...[...rest,...add].sort((a,b)=>a.after-b.after));
  lendShips(S.given);
  if(S.log) logEvent(...S.log); if(S.scene) playScene(S.scene);
}
/* ships lent from a stage or an event on (given, like op.given: ours to command, after our own fleets, outside any army group, no research) */
function lendShips(list){
  if(!list||!list.length) return;
  const mine=fleets.filter(f=>f.team===0&&!f.ward), k=mine.length?fleets.indexOf(mine[mine.length-1])+1:fleets.length;
  fleets.splice(k,0,...list.map(o=>makeFleet(0,o))); buildRoster(); updateRoster();
}
function keepInFieldSoft(f,sliding){
  /* while the field slides away, a fleet left behind is not dragged along: its own edge grows with the distance */
  const r=Math.hypot(f.pos.x-fieldC.x,f.pos.z-fieldC.z); f.outR=sliding?Math.max(f.outR??FIELD_R,r):Math.max(FIELD_R,Math.min(f.outR??r,r));
  if(r>f.outR){ const k=f.outR/r; f.pos.x=fieldC.x+(f.pos.x-fieldC.x)*k; f.pos.z=fieldC.z+(f.pos.z-fieldC.z)*k; }
}
/* the lure (第6節, op.lure {packs, out, share, from, at, phase, text, logs:{share, time}}; user decision 2026-10-28, docs/campaign.md 第6節「作り直しの案」3):
   the second stage begins once `share` of the ships the screens named (op.packs[].name) had are out of place (more than `out` from their pack's post)
   or sunk, not before `from` operation minutes; or at `at` minutes whatever. Then the stage's name and the goal's line, 目標更新中 on the goal panel
   (hud.js goalFlash), the thrusters marked and known from then on (always in sight: their marks show only from now, thrOff), packCue.lure, and the
   crews cross over (stepNukes). logs: said as the stage begins (share: the screens gave way; time: the hour came) */
let lured=null;
const thrOff=u=>u.type==='thr'&&!!op.lure&&!lured;
/* the screens' ships (their units by name, sunk before they joined the pack too) */
const lureUnits=P=>fleets.filter(f=>f.team===1&&P.fleets.includes(f.name));
function lureCount(){ const L=op.lure; let n0=0, out=0, home=0;
  for(const P of packs){ if(!L.packs.includes(P.name)) continue;
    for(const f of lureUnits(P)){ n0+=f.n; const left=f.alive?f.ships.length:0; out+=f.n-left; if(left&&P.postV&&f.pos.distanceTo(P.postV)>L.out) out+=left; else home+=left; } }
  return {n0, out, home}; }
function stepLure(){ const L=op.lure; if(!L||lured||over) return; const now=opMin(), c=lureCount();
  const by=now>=(L.from??0)&&c.n0&&c.out>=c.n0*L.share-1e-9?'share':now>=L.at?'time':null; if(!by) return;
  lured={at:now, by}; packCue.lure=true; if(L.phase) setPhase(L.phase); if(L.text!=null) stageText=L.text;
  for(const f of fleets) if(f.type==='thr'&&f.alive){ f.known=true; f.everSeen=true; }
  if(typeof goalFlash==='function') goalFlash();
  if(L.logs&&L.logs[by]&&!(nuke&&nuke.strike)) nukeSay(L.logs[by]); }   // no crossing over once the units strike (nukeStrike)
function stepPhases(dt){
  const P=op.phases; if(!P||over||repelT!=null) return;
  while(stageAt<P.length&&opClock()>=P[stageAt].at) startStage(P[stageAt++]);
  if(slideTo){ slideT=Math.min(slideDur,slideT+dt); const k=slideT/slideDur, e=slideLin?k:k*k*(3-2*k);
    _fd.copy(slideFrom).lerp(slideTo,e).sub(fieldC); _fd.y=0; fieldC.add(_fd); shiftView(_fd); if(slideT>=slideDur) slideTo=null; }
  for(const f of fleets) if(f.alive&&f.team===0&&!f.ward) keepInFieldSoft(f,!!slideTo);
}
/* 第5節: which side of the base is pressed (op.fronts; user decision 2026-10-16: the allies hold the three sides, we go where it is
   thin, told by the radio and a small mark). Each front {name, gate, x:[from, to], voice:[speaker, fleet], press, fall} covers the field
   between those x (south of FRONT_N). Every half second from `from` minutes on, its level: 1 pressed (the lines there have come
   FRONT_PROG[0] of their way, or the enemy's ships there are FRONT_RATIO[0] times ours with each live gun counting FRONT_GUN (when they
   are FRONT_MIN or more), or its gate's shield lost FRONT_DROP in the last FRONT_WIN minutes), 2 falling (FRONT_PROG[1], FRONT_RATIO[1],
   the shield down to FRONT_LOW, or every gun there gone). It rises at once and drops a level only after FRONT_CALM seconds below.
   When it rises, the front's commander says press / fall (if that fleet is still there) and `who` (say.press / say.fall, {front},
   {gate}, {cause} from causes) sums it up; back to 0, who says say.ok. Not said while most of our own ships are there already,
   at most once in `gap` seconds over all, and a front again only after `again` minutes (unless it gets worse). A sealed gate closes
   its front. 数値は仮 */
const FRONT_N=-60, FRONT_PROG=[.35,.7], FRONT_RATIO=[1.3,2.2], FRONT_GUN=2, FRONT_MIN=8, FRONT_DROP=.06, FRONT_WIN=20, FRONT_LOW=.35, FRONT_CALM=10;
let fronts=[], frontSaidT=-1e9;
function initFronts(){ fronts=op.fronts?op.fronts.list.map(L=>({...L,level:0,calmT:null,pend:0,said:-1e9,saidLv:0,lastLv:0,cause:'',prog:0,hist:[],closed:false})):[]; frontSaidT=-1e9; lastGate=null; allyFallInit(); }
function stepFronts(){
  const F=op.fronts; if(!F||over||repelT!=null||opClock()<(F.from||0)) return;
  const now=opClock(), inZ=(L,p)=>p.z>FRONT_N&&p.x>=L.x[0]&&p.x<L.x[1]&&Math.hypot(p.x-fieldC.x,p.z-fieldC.z)<=FIELD_R;   // in the field only
  const mine=fleets.filter(f=>f.team===0&&f.alive&&!f.ward&&!f.ally&&!f.fixed), mineN=mine.reduce((s,f)=>s+f.ships.length,0);
  for(const L of fronts){ if(L.closed) continue;
    const g=gates.find(x=>x.name===L.gate); if(g&&g.sealed){ L.closed=true; L.level=L.pend=0; continue; }
    let foe=0, ours=0, guns=0, gunsAll=0;
    for(const f of fleets){ if(f.kind!=='fleet'||f.ghost) continue;
      if(f.fixed&&f.team===0){ if(inZ(L,f.home)){ gunsAll++; if(f.alive) guns++; } continue; }
      if(!f.alive||!inZ(L,f.pos)) continue;
      if(f.team===1){ if(f.ai!=='withdraw') foe+=f.ships.length; } else if(!f.convoy) ours+=f.ships.length; }
    const lines=fleets.filter(f=>f.alive&&f.team===1&&f.press&&f.ai==='guard'&&f.pressGoal&&f.pressGoal.x>=L.x[0]&&f.pressGoal.x<L.x[1]);
    const prog=L.prog=lines.length?lines.reduce((s,f)=>s+pressShare(f),0)/lines.length:0;
    const ratio=foe>=FRONT_MIN?foe/Math.max(1,ours+FRONT_GUN*guns):0;
    const sh=g?g.hp/g.max:1; L.hist.push([now,sh]); while(L.hist.length>1&&L.hist[0][0]<now-FRONT_WIN) L.hist.shift();
    const drop=L.hist[0][1]-sh, gunsOut=gunsAll>0&&!guns;
    const lv=prog>=FRONT_PROG[1]||ratio>=FRONT_RATIO[1]||sh<=FRONT_LOW||gunsOut?2:prog>=FRONT_PROG[0]||ratio>=FRONT_RATIO[0]||drop>=FRONT_DROP?1:0;
    if(lv>L.level){ L.level=L.pend=lv; L.calmT=null;
      L.cause=gunsOut?'guns':sh<=FRONT_LOW||drop>=FRONT_DROP?'shield':prog>=FRONT_PROG[0]?'line':'few'; }
    else if(lv<L.level){ if(L.calmT==null) L.calmT=gameSec; else if(gameSec-L.calmT>=FRONT_CALM){ L.level=lv; L.calmT=null; if(L.pend>lv) L.pend=lv; if(!lv&&L.saidLv) L.pend=-1; } }
    else L.calmT=null;
    /* say it, if it is time */
    if(!L.pend||gameSec-frontSaidT<(F.gap||20)) continue;
    const there=mine.reduce((s,f)=>s+(inZ(L,f.pos)?f.ships.length:0),0)>mineN/2;
    const fill=t=>t.replace('{front}',L.name).replace('{gate}',L.gate||'').replace('{cause}',(F.causes&&F.causes[L.cause]||'').replace('{gate}',L.gate||''));
    if(L.pend<0){ logEvent(F.who,fill(F.say.ok)); L.saidLv=0; L.pend=0; frontSaidT=gameSec; continue; }
    if(L.pend<=L.lastLv&&now-L.said<(F.again||40)){ L.pend=0; continue; }   // said not long ago, and no worse
    if(there){ L.pend=0; continue; }   // we are there already
    const V=L.voice, vf=V&&fleets.find(f=>f.name===V[1]&&f.alive), line=L.pend>1?L.fall:L.press;
    if(vf&&line) logEvent(V[0],line);
    logEvent(F.who,fill(L.pend>1?F.say.fall:F.say.press));
    L.said=now; L.saidLv=L.lastLv=L.pend; L.pend=0; frontSaidT=gameSec;
  }
}
/* 第5節: hold the base (op.win {type:'repel', share, until, surge}): won when `share` of the enemy's main force (fleets marked main)
   is sunk, or at `until` minutes. surge {share, at, events}: the all-out attack, when `share` of it is sunk or at `at` minutes,
   whichever comes first; its events (the form of op.events, after: minutes from then) follow, those with by:'share' / 'time' only
   when it came that way (2026-10-21). 数値は仮
   retreat {sec, text, log} (user decision 2026-10-14): once `share` is sunk the enemy falls back first: every enemy fleet withdraws
   (no fire, its craft called back, north; an assault ship in a ring puts nothing down), nothing more comes, and after `sec` seconds
   of the battle the result follows. text goes in the goal panel meanwhile */
let mainTotal=0, surged=false, surgeMin=null, repelBy=null, repelT=null;   // surgeMin: when the all-out attack came (operation minutes)
function mainSunk(){ let s=0; for(const f of fleets) if(f.team===1&&f.main) s+=f.n-f.ships.length; return mainTotal?s/mainTotal:0; }
function stepRepel(){
  const W=op.win; if(!W||W.type!=='repel'||over) return;
  const k=mainSunk(), now=opClock(), S=W.surge;
  if(S&&!surged&&(k>=S.share||now>=S.at)){ surged=true; surgeMin=now;
    const by=k>=S.share?'share':'time', add=(S.events||[]).filter(e=>!e.by||e.by===by).map(e=>({...e,after:now+(e.after||0)})), rest=opEvents.splice(nextEvent);
    opEvents.push(...[...rest,...add].sort((a,b)=>a.after-b.after)); }
  if(repelT!=null){ if(gameSec-repelT>=W.retreat.sec) end(true); return; }
  const short=W.wasShort&&wasShort();
  if((k>=W.share||short)&&W.retreat){ repelBy=k>=W.share?'sunk':'was'; repelT=gameSec; stageText=W.retreat.text||stageText;
    for(const f of fleets) if(f.team===1&&f.alive&&!f.fixed){ f.ai='withdraw'; f.order=null; }
    if(W.retreat.log) logEvent(...W.retreat.log); return; }
  if(k>=W.share||now>=W.until){ repelBy=k>=W.share?'sunk':'time'; end(true); }
}

/* win.wasShort (第5節, user decision 2026-10-18): the enemy's W.A.S. left, aboard its assault ships (out with their squadrons too) and
   on the ones still to come (events not yet run, the all-out attack's if it has not begun), are fewer than it takes to wear the garrison
   down (garrison.hp / garrison.was): the enemy cannot take the base and falls back */
function wasLeft(){ let n=0;
  /* the W.A.S. of the ships that land (ai:'land', or a reserve given its gate: drop / drops), and of Alvarez's hunters (ace; user decision 2026-10-21).
     A fleet still to come with no hangar in the data carries its class's W.A.S. (data/ships.js sides.mars, techFleet) */
  const lands=f=>f.ai==='land'||!!(f.drop||f.drops)||!!f.ace, of=f=>lands(f)&&((f.hangar||(f.hp==null?techFleet(1,f).hangar:null)||{}).was||0)||0;
  /* a unit that comes and goes (rotate, 2026-10-23): one on its way out that will come again counts as still to come, whole (its data's
     W.A.S.); one going for good counts none; one away waiting to come again (rotOut) counts whole too */
  for(const f of fleets) if(f.alive&&f.team===1&&lands(f)){ if(f.rot&&f.rot.leaving){ if(!f.rot.last) n+=of(f.rot.spec); continue; }
    for(const h of f.hangars) if(h.type==='was') n+=h.reserve+h.squads.reduce((s,q)=>s+(q.state==='out'?(q.wing&&q.wing.alive?q.wing.n:0):q.n),0); }
  for(const P of rotOut) n+=of(P.T.spec);
  for(let i=nextEvent;i<opEvents.length;i++){ const E=opEvents[i]; if(E.fleet&&!E.fleet.ally) n+=of(E.fleet); }
  const S=op.win&&op.win.surge; if(S&&!surged) for(const E of S.events||[]) if(E.fleet&&!E.fleet.ally) n+=of(E.fleet);
  return n; }
/* the enemy's armoured infantry left: on the rock, aboard the landing craft that have not set them down, and on the ones still to come */
function troopsLeft(){ let n=0; const of=o=>o.ai==='drop'?infR((o.troops||0)*o.n):0;
  for(const f of fleets) if(f.alive&&f.team===1&&f.ai==='drop'&&!f.unloaded) n+=troopsIn(f);
  for(const g of troops) n+=g.n;
  for(let i=nextEvent;i<opEvents.length;i++){ const E=opEvents[i]; if(E.fleet&&!E.fleet.ally) n+=of(E.fleet); }
  const S=op.win&&op.win.surge; if(S&&!surged) for(const E of S.events||[]) if(E.fleet&&!E.fleet.ally) n+=of(E.fleet);
  return n; }
/* 2026-10-18 (user decision): the W.A.S. and the armoured infantry left together cannot wear the garrison down: the enemy falls back */
function wasShort(){ const G=op.base&&op.base.garrison; return !!(G&&garrison&&wasLeft()*(G.was||5)+troopsLeft()*(G.troop||0)<garrison.hp); }
/* units that come and go (op.rotate; 第5節 Alvarez's two, user decision 2026-10-23). A unit with rotate:'<key>' (its rules op.rotate[key])
   goes once the hit points of its ships (W.A.S. not counted) fall under leave[k-1] of its full at its coming, on its k-th coming: it holds
   its fire, calls its W.A.S. home and waits for them, at most `recall` minutes (those still out then are lost; recall:0, it does not wait: it
   makes for the cloud at once, its W.A.S. follow it home, and those not yet home when it is gone go with it), then makes for the nearest
   cloud to the north and is gone from the battle there (not counted as sunk). Unless that was its last coming (leave.length of them), it
   comes again whole (ships and W.A.S. as in the data: repaired and filled up in the clouds) where it first came, at the next landing wave
   after it went: the earliest of `waves` (operation minutes) and, once the all-out attack has come, of `surgeWaves` (minutes from it), not
   before it went. surgeFirst: its second coming is no earlier than the all-out attack, which then counts as a wave. No wave left: `wait`
   minutes after it went. leaveLog / backLog / lastLog: said as one goes / comes again / goes for good (a line once in ROT_SAY minutes);
   backEvents[k-2]: events (the form of op.events, after: minutes from then) when the first of them comes for the k-th time. 数値は仮 */
const ROT_SAY=20, ROT_CLOUD=.6;
let rotOut=[], rotSaid={}, rotDone={};
function rotJoin(f,o,arrow){ const R=op.rotate&&op.rotate[o.rotate]; if(R) f.rot={key:o.rotate,R,spec:o,arrow,k:1,full:f.hpPool,leaving:false}; }
function rotSay(L){ if(!L) return; const now=opClock(); if(now-(rotSaid[L[1]]??-1e9)<ROT_SAY) return; rotSaid[L[1]]=now; logEvent(...L); }
/* it starts to go once under the mark (checked on each hit, damage(), and in enemyAI) */
function rotHurt(f){ const T=f.rot, R=T.R;
  if(T.leaving||repelT!=null||f.hpPool>=T.full*R.leave[Math.min(T.k,R.leave.length)-1]) return false;
  T.leaving=true; T.last=T.k>=R.leave.length; T.at=opClock(); f.stance='evade'; f.order=null; f.queue=[]; f.strike=null;
  for(const w of wings) if(w.alive&&w.carrier===f&&w.state==='attack'){ w.state='return'; w.target=null; }
  rotSay(T.last?R.lastLog:R.leaveLog); return true; }
/* enemyAI: true while the unit is on its way out (it does nothing else) */
function rotStep(f){
  const T=f.rot, R=T.R, now=opClock();
  if(!T.leaving&&!rotHurt(f)) return false;
  if(R.recall!==0){ const out=wings.filter(w=>w.alive&&w.carrier===f);   // recall:0 (Alvarez's, 2026-10-23): it goes at once, its W.A.S. catch it up
    if(out.length&&now-T.at<(R.recall??6)){ if(f.order) f.order=null; return true; }   // waiting for its W.A.S.
    for(const w of out){ w.alive=false; w.squad.n=0; w.squad.state='lost'; w.squad.wing=null; } }   // cut off: left behind
  if(!T.to){ const k=clouds.filter(c=>c.c.z<fieldC.z).sort((a,b)=>a.c.distanceTo(f.pos)-b.c.distanceTo(f.pos))[0];
    T.to=k?{p:k.c.clone(),r:k.r*ROT_CLOUD}:{p:new THREE.Vector3(f.pos.x,f.pos.y,fieldC.z-FIELD_R-WITHDRAW_OUT*3),r:0}; }
  if(T.to.r?f.pos.distanceTo(T.to.p)<T.to.r:Math.hypot(f.pos.x-fieldC.x,f.pos.z-fieldC.z)>FIELD_R+WITHDRAW_OUT){ rotGone(f); return true; }
  moveTo(f,T.to.p.x,T.to.p.y,T.to.p.z); return true;
}
function rotGone(f){ const T=f.rot;
  for(const w of wings) if(w.alive&&w.carrier===f){ w.alive=false; w.squad.state='docked'; w.squad.wing=null; }   // the W.A.S. not yet home go with it
  f.alive=false; f.left=true; f.el.remove(); dropArrow(f.arrow); f.arrow=null; unselect(f); updateRoster();
  if(!T.last&&repelT==null) rotOut.push({T,k:T.k+1,left:opClock()}); }
/* when one away comes again (operation minutes), or null while it waits for the all-out attack */
function rotDue(P){ const R=P.T.R, c=(R.waves||[]).filter(t=>t>=P.left);
  if(surgeMin!=null) c.push(...(R.surgeWaves||[]).map(t=>surgeMin+t).filter(t=>t>=P.left));
  if(P.k===2&&R.surgeFirst){ if(surgeMin==null) return null; if(surgeMin>=P.left) return surgeMin; }
  if(c.length) return Math.min(...c);
  if(surgeMin==null&&(R.surgeWaves||[]).length&&op.win&&op.win.surge) return null;   // the all-out attack's waves are still to come
  return P.left+(R.wait??20); }
function stepRotate(){
  if(!rotOut.length||repelT!=null||over) return; const now=opClock();
  for(const P of rotOut.slice()){ const t=rotDue(P); if(t==null||now<t) continue; rotOut.splice(rotOut.indexOf(P),1);
    const f=spawnEnemy(P.T.spec,P.T.arrow); f.rot.k=P.k; rotSay(P.T.R.backLog);
    const id=P.T.key+':'+P.k, ev=P.T.R.backEvents&&P.T.R.backEvents[P.k-2];
    if(ev&&!rotDone[id]){ rotDone[id]=true; const add=ev.map(e=>({...e,after:now+(e.after||0)})), rest=opEvents.splice(nextEvent);
      opEvents.push(...[...rest,...add].sort((a,b)=>a.after-b.after)); } }
}
/* timeUp {at, until, warn, lose, loseLog} (user decision 2026-10-13: doing nothing must lose): at `at` minutes, if what it waits for
   has not happened (until 'fortress': the fortress destroyed; 'land': the carrier landed), the operation is lost. warn {at, log}: said once before */
function stepTimeUp(){
  const T=op.timeUp; if(!T||over) return;
  if(T.until==='fortress'?!fortress.alive:T.until==='land'?!!(opCarrier&&opCarrier.cs.landed):false) return;
  const now=opClock();
  if(T.warn&&!timeWarned&&now>=T.warn.at){ timeWarned=true; logEvent(...T.warn.log); }
  if(now>=T.at){ loseWhy='time'; end(false); }
}

/* 第6節「デナリ破砕」: the battleships that carry the warheads and where Denali will strike (op.nukes, allies with nuke:N, op.win type 'deflect';
   user decision 2026-10-23/24, docs/campaign.md 第6節「核を積んだ戦艦」「着弾予想点と推進器」. 数値は仮).
   wait: the battleships stay in their units. Once the second stage begins (op.lure, stepLure; with no lure, at `at` minutes), the crews cross
   over (board): each battleship becomes a unit of its own (an ally the operation moves, not the player), and it and its unit's cruisers and
   frigates stop where they are for `board` minutes. descend: the empty battleships (no crews: they do not fire) make for the floor of the mine
   (body.mine) at the battleship's own speed by way of `route` ([x, z, alt]…: the left upper way, 2026-10-28) and settle once within mineR of it
   (landed; they move no more). The way is drawn from the crossing over until the blast (hud.js drawRoute). armed: when
   every battleship still afloat has settled, `fuse` minutes on, the warheads go off, once (the clock does not wait for hits). The settled
   ones are gone; the aim moves shift km for each of them for every hour left until `end` (at most `max` km); from then on each restoring thruster still there
   pulls it back pull km an hour until `stop`. The units with the crews aboard fall back south (back, from the field's centre).
   Won once the strike at 23:00 (the aim now less what the thrusters left will pull back by `stop`) is need km or more; lost once the aim now
   is under need (nothing can push it out again), when nothing has gone off by `due`, or when every battleship is sunk. Once `allOut` of the
   battleships are lost before the blast, the feints go all out (feintAssault; logs.allOut).
   Cues for the packs (packCue): 'descend', 'land' (the first settles), 'ignite' (the warheads go off: the thrusters fire) */
const NUKE_UP=3, NUKE_SLOT=3.5;   // 仮: how high over the mine's floor a battleship settles, and how far apart (they settle round its middle)
let nuke=null;
const restoreLeft=()=>fleets.reduce((s,f)=>s+(f.team===1&&f.restore&&f.alive?1:0),0);
const bbIn=G=>G.alive?G.ships.reduce((s,x)=>s+(x.type==='bb'?1:0),0):0;
function initNukes(){ nuke=null; const N=op.nukes; if(!N) return;
  const G=fleets.filter(f=>f.ally&&f.nuke), M=bodyShape&&bodyShape.mine;
  const bbN=G.reduce((s,G)=>s+bbIn(G),0);
  nuke={G, nb0:G.map(bbIn), thr0:restoreLeft(), thrN:restoreLeft(), bbN, bbAll:bbN, state:'wait', bbs:[], at:null, fuseAt:null, fireAt:null, km:0, lastMin:0, landN:0, text:'', M, route:null,
    mine:M?M.d.clone().multiplyScalar(bodyShape.R(M.d)+NUKE_UP).add(bodyC):new THREE.Vector3()}; }
/* where the k-th battleship settles: round the middle of the mine's floor, NUKE_SLOT apart, over the rock there */
function mineSlot(k){ const M=nuke.M; if(!M) return nuke.mine.clone();
  const a=new THREE.Vector3().crossVectors(M.d,_up0).normalize(), b=new THREE.Vector3().crossVectors(M.d,a), t=k*Math.PI*2/5, s=NUKE_SLOT/bodyShape.R(M.d);
  const d=M.d.clone().addScaledVector(a,Math.cos(t)*s).addScaledVector(b,Math.sin(t)*s).normalize(); return d.multiplyScalar(bodyShape.R(d)+NUKE_UP).add(bodyC); }
/* the crews cross over: each battleship left becomes a unit of its own (its own share of its unit's hit points), the rest of the unit keeps its name */
function nukeBoard(now){ const S=nuke, N=op.nukes; S.state='board'; S.at=now; S.bbs=[]; S.text=N.text&&N.text.board||'';
  S.G.forEach((G,gi)=>{ const live=bbIn(G), gone=S.nb0[gi]-live;
    /* each battleship takes its class's share of what its unit has left (by the classes' hit points: a battleship more than a frigate. 2026-10-29,
       before the unit's average, which left a battleship as weak as the frigates) */
    if(live){ const bb=G.ships.filter(s=>s.type==='bb'), hpOf=t=>techFleet(0,{type:t,n:1}).hp, w=G.ships.reduce((a,s)=>a+hpOf(s.type),0), avg=G.hpPool*hpOf('bb')/(w||1), spd=techFleet(0,{type:'bb',n:1}).speed*(N.speed||1);   /* N.speed: 第6節 0.85 (2026-11-05) */
      const q=new THREE.Quaternion().setFromAxisAngle(_up0,Math.atan2(G.heading.x,G.heading.z));   // where the ship stands in its unit's disc (as loop.js draws it)
      bb.forEach((s,k)=>{ const p=s.off.clone().applyQuaternion(q).add(G.pos);
        const f=makeFleet(0,{name:`${G.name} ${k+1}番艦`, sub:`戦艦　核弾頭${G.nuke}発　移乗中`, type:'bb', n:1, hp:G.hp/HP_K, dmg:G.dmg, range:G.range, eva:G.eva||0,
          speed:spd, scale:G.scale, pos:[p.x,p.z], alt:p.y, vis:G.vis, stl:G.stl, ally:true, nuke:G.nuke});
        s.off.set(0,0,0); f.ships=[s]; f.hpPool=avg; f.heading.copy(G.heading); f.march.copy(G.march); f.ward=true; f.mode='nuke'; f.nukeSt='board'; f.locked=true; f.home=f.post.clone();
        fleets.push(f); S.bbs.push({f}); });
      G.ships=G.ships.filter(s=>s.type!=='bb'); G.hpPool-=avg*bb.length; G.n-=bb.length; G.comp={...G.comp}; delete G.comp.bb; G.roleCls=undefined; }
    for(let i=0;i<gone;i++) S.bbs.push({f:null});
    if(!G.alive) return;
    if(!G.ships.length){ G.alive=false; G.left=true; G.el.remove(); unselect(G); return; }   // only battleships were left: no one to take the crews
    G.locked=true; G.order=null; G.crew=true; });
  /* the way down (drawn from now on): from where the battleships are, by `route`, to the mine */
  const L=S.bbs.filter(b=>b.f&&b.f.alive).map(b=>b.f.pos); if(L.length){ const c=L.reduce((v,p)=>v.add(p),new THREE.Vector3()).multiplyScalar(1/L.length); S.route=makePath(c,[...(N.route||[]).map(packVec),S.mine]).curve; }
  nukeSay(N.logs&&N.logs.board); }
/* a line of op.nukes.logs, or several [[who, text], …]; rep fills {n}, {km}, {min}. scene: the lines pause the battle (playScene, story on) */
function nukeSay(L,rep={},scene=false){ if(!L) return; const ls=(Array.isArray(L[0])?L:[L]).map(l=>[l[0],l[1].replace(/\{(\w+)\}/g,(m,k)=>rep[k]??m)]);
  if(scene) playScene(ls); else ls.forEach(l=>logEvent(...l)); }
function nukeDescend(){ const S=nuke, N=op.nukes; S.state='descend'; S.text=N.text&&N.text.descend||''; packCue.descend=true; let k=0;
  for(const b of S.bbs){ if(!b.f) continue; b.slot=mineSlot(k++); const f=b.f; if(!f.alive) continue;
    f.nukeSt='descend'; f.locked=false; f.silent=true; f.sub=`戦艦　核弾頭${f.nuke}発　無人　鉱山へ`; f.order={type:'move',dest:b.slot.clone(),via:(N.route||[]).map(packVec)}; }
  for(const G of S.G) if(G.alive&&G.crew){ G.locked=false; G.sub=`${G.sub}　戦艦の乗員を乗せている`; }
  nukeSay(N.logs&&N.logs.descend); }
function nukeFire(now){ const S=nuke, N=op.nukes, L=S.bbs.filter(b=>b.f&&b.f.alive&&b.f.nukeSt==='landed');
  S.state='fired'; S.fireAt=S.lastMin=now; S.landN=L.length; S.km=op.win.type==='shatter'?0:Math.min(N.max??1e9,L.length*N.shift*Math.max(0,N.end-now)/60); S.text=N.text&&N.text.fired||'';
  for(const b of L){ const f=b.f; for(let i=0;i<14;i++) burst(f.pos.clone().add(new THREE.Vector3((Math.random()-.5)*8,(Math.random()-.5)*6,(Math.random()-.5)*8)),HOT,40,14,1.6);
    f.alive=false; f.left=true; f.nukeSt='gone'; f.el.remove(); dropArrow(f.arrow); f.arrow=null; unselect(f); }
  if(L.length) blast([S.mine.x,S.mine.z,S.mine.y]);
  packCue.ignite=true;
  for(const G of S.G) if(G.alive&&G.crew){ G.mode=op.win.type==='shatter'?'strike':'nukeBack'; G.order=null; }
  nukeSay(N.logs&&N.logs.fire,{n:L.length,km:S.km.toFixed(1)},true);
  /* shatter: too few settled to break it, the goal turns to the thrusters (目標更新中; not again if it turned when 3 were lost, feintAssault) */
  if(op.win.type==='shatter'){ if(L.length>=op.win.breakN){ nukeSay(N.logs&&N.logs.shatter); end(true); } else if(!feintAll&&typeof goalFlash==='function') goalFlash(); } else if(restoreLeft()) nukeSay(N.logs&&N.logs.pull,{n:restoreLeft()}); }
/* the aim at 23:00 if the restoring thrusters left now keep on until `stop` (with none left, the aim now) */
function nukeEst(now=opMin()){ const N=op.nukes; return nuke.km-N.pull*restoreLeft()*Math.max(0,N.stop-Math.max(now,nuke.lastMin))/60; }
/* the shift the battleships settled now would give, going off `fuse` minutes after the last settles (or when they are set to) */
function nukePreview(now=opMin()){ const N=op.nukes, n=nuke.bbs.filter(b=>b.f&&b.f.alive&&b.f.nukeSt==='landed').length;
  return {n, at:nuke.fuseAt??now+N.fuse, km:Math.min(N.max??1e9,n*N.shift*Math.max(0,N.end-(nuke.fuseAt??now+N.fuse))/60)}; }
function stepNukes(dt){ const N=op.nukes, S=nuke, W=op.win; if(!N||!S||over) return; const now=opMin();
  /* told on the radio: a restoring thruster destroyed ({n} left), a battleship lost before the blast ({n} left) */
  const R0=restoreLeft(); if(R0<S.thrN){ S.thrN=R0; nukeSay(N.logs&&(S.state==='fired'?N.logs.thrAfter:N.logs.thr),{n:R0}); }
  if(W.type==='shatter'&&R0===0){ nukeSay(N.logs&&N.logs.destroyed); end(true); return; }
  if(W.type==='shatter'&&now>=W.due){ loseWhy='late'; end(false); return; }
  if(S.state!=='fired'){
    const live=S.state==='wait'?S.G.reduce((s,G)=>s+bbIn(G),0):S.bbs.filter(b=>b.f&&b.f.alive).length;
    if(live<S.bbN){ S.bbN=live; if(live) nukeSay(N.logs&&N.logs.lost,{n:live}); if(N.allOut&&!feintAll&&op.feints&&S.bbAll-live>=N.allOut&&(live||W.type==='shatter')) feintAssault(now); }
    if(!live&&W.type!=='shatter'){ loseWhy='sunk'; end(false); return; }
    if(W&&W.due!=null&&now>=W.due){ loseWhy='late'; end(false); return; } }
  if(S.state==='wait'){ if(W.type==='shatter'&&feintAll&&!S.strike) nukeStrike(); if(!S.strike&&(op.lure?lured:now>=N.at)) nukeBoard(now); return; }
  if(S.state==='board'){ if(now>=S.at+N.board) nukeDescend(); return; }
  if(S.state==='descend'||S.state==='armed'){
    if(N.feintHalf&&!S.feintCharge&&!feintAll){
      const live=S.bbs.map(b=>b.f).filter(f=>f&&f.alive);
      if(live.length&&live.some(f=>f.nukeSt==='landed'||f.order?.path&&f.order.path.s>f.order.path.L/2)){
        S.feintCharge=now;
        for(const f of fleets) if(f.alive&&f.ally&&f.feint&&f.mode==='feint'){ f.mode='feintCharge'; f.syncSpeed=null; f.order=null; }
      }
    }
    for(const b of S.bbs){ const f=b.f; if(!f||!f.alive||f.nukeSt!=='descend') continue;
      if(f.pos.distanceTo(S.mine)<=N.mineR){ f.nukeSt='landed'; f.locked=true; f.order=null; dropArrow(f.arrow); f.arrow=null; f.sub=`戦艦　核弾頭${f.nuke}発　着底`; packCue.land=true; }
      else if(!f.order) moveTo(f,b.slot.x,b.slot.y,b.slot.z); }
    if(S.state==='descend'&&!S.bbs.some(b=>b.f&&b.f.alive&&b.f.nukeSt==='descend')){ S.state='armed'; S.fuseAt=now+N.fuse; S.text=N.text&&N.text.armed||'';
      nukeSay(N.logs&&N.logs.armed,{min:N.fuse}); }
    if(S.state==='armed'&&now>=S.fuseAt) nukeFire(now);
    if(S.state!=='fired') return; }
  /* after the blast: the thrusters left pull the aim back (until stop); decided once the strike at 23:00 is need or more, or the aim under need */
  if(W.type==='shatter') return;
  const R=restoreLeft(), t=Math.min(now,N.stop); if(t>S.lastMin){ S.km=Math.max(0,S.km-N.pull*R*(t-S.lastMin)/60); S.lastMin=t; }
  if(nukeEst(now)>=W.need) end(true);
  else if(S.km<W.need){ loseWhy='short'; end(false); }
}
/* shatter: once the feints go all out before the second stage (feintAll), there is no crossing over and no way down (user decision
   2026-10-31): the units with the battleships make for the spaceport, then the restoring thrusters (a gun on the rock by them first), taking on
   on the way only the foe ships within STRIKE_R that are firing on them (or whose W.A.S. are). After a blast that could not break the rock, the units with the crews do the same */
const STRIKE_R=40;
function nukeStrike(){ nuke.strike=true; for(const G of nuke.G) if(G.alive){ G.mode='strike'; G.order=null; G.locked=false; } }
function strikeAI(f,foes){ const mates=nuke.G.filter(G=>G.alive&&G.mode==='strike');
  const on=e=>mates.some(m=>e.fireTarget===m||e.order?.target===m||wings.some(w=>w.alive&&w.carrier===e&&w.target===m));
  const threats=foes.filter(e=>e.seen&&!e.fixed&&on(e)&&mates.some(m=>e.pos.distanceTo(m.pos)<=STRIKE_R));
  const obj=portCarrier&&portCarrier.alive?portCarrier:nearestOf(f,fleets.filter(x=>x.alive&&x.restore));
  const guns=obj?foes.filter(e=>e.fixed&&e.type==='aa'&&e.pos.distanceTo(obj.pos)<=35):[];
  const t=nearestOf(f,threats)||nearestOf(f,guns)||obj; f.aim=t; f.stance='engage';
  if(t){ if(!(f.order&&f.order.type==='attack'&&f.order.target===t)) order(f,{type:'attack',target:t}); }
  return true; }
/* the allies that carry the crews fall back south once the warheads have gone off; the battleships are moved by stepNukes */
function nukeAI(f,foes){ if(f.mode==='nuke') return true; if(f.mode==='strike') return strikeAI(f,foes); if(f.mode!=='nukeBack') return false;
  const B=op.nukes.back||[0,170], i=nuke?nuke.G.indexOf(f):0; moveTo(f,fieldC.x+B[0]+(i%2?14:-14),f.pos.y,fieldC.z+B[1]); return true; }

/* debug auto mode (user decision 2026-10-15: a switch in the title's debug panel). Our own fleets fight and do the operation's goal by
   themselves, built on how the fast-forward tools play (tools/*-sim.cjs); the talk and the deploy step go on by themselves (hud.js, loop.js).
   Each fleet goes for the nearest enemy in sight around what it guards (enemies in a civilian zone are left alone), else waits around it:
   escort: the convoy (an enemy far stronger than all of us is not taken on: we keep out of its way), and one fleet goes for the distress
   call; defend: the station; carrier (第4節): first the enemies nearest the spaceport, the carrier goes in once the port is open and
   clear, then the fleets keep round the carrier, which leaves for the exit when the boarding ends; the base's gates (第5節): the assault ship
   nearest the ring of an open gate first, then what comes near the field's centre; fortress: its guard when it runs, else the nearest fleet,
   then the fortress. Distances are 仮 */
let autoMode=false;
const AUTO_R={escort:45, defend:60, port:45, carrier:50, gate:140, near:70}, AUTO_WAIT=12;
function autoAI(){
  if(!autoMode||over) return;
  const mine=fleets.filter(f=>f.team===0&&f.alive&&!f.ward&&!f.ally&&!f.convoy&&!f.isCarrier&&!f.fixed&&!f.rescue&&!npcSpaceActive(f.team));
  const seen=fleets.filter(e=>e.team===1&&e.alive&&e.seen&&!(op.civil&&inZone(e)));
  const ships=seen.filter(e=>!e.fixed), near=(p,R,list=ships)=>list.filter(e=>e.pos.distanceTo(p)<R);
  const by=(f,list,key)=>list.slice().sort((a,b)=>key(a,f)-key(b,f))[0];
  const dist=(a,f)=>a.pos.distanceTo(f.pos), craftFirst=(a,f)=>(a.hangars&&a.hangars.length?0:100)+a.pos.distanceTo(f.pos);
  const attack=(f,e)=>{ if(!(f.order&&f.order.type==='attack'&&f.order.target===e)) order(f,{type:'attack',target:e}); };
  /* wait round p, each fleet on its own spot of a ring */
  const wait=(f,p,i)=>{ const a=i*2.4, d=new THREE.Vector3(p.x+Math.cos(a)*AUTO_WAIT,p.y||0,p.z+Math.sin(a)*AUTO_WAIT);
    if(f.order&&f.order.type==='attack') f.order=null;
    if(f.pos.distanceTo(d)>6&&!(f.order&&f.order.type==='move'&&f.order.dest.distanceTo(d)<4)) order(f,{type:'move',dest:d}); };
  const guard=(p,R,key=dist,list=ships)=>mine.forEach((f,i)=>{ const e=by(f,near(p,R,list),key); if(e) attack(f,e); else wait(f,p,i); });
  /* escort */
  if(op.convoy&&convoy){ if(!convoy.alive) return; const c=convoy.pos, power=u=>u.hpPool*u.dmg, ours=mine.reduce((s,f)=>s+power(f),0);
    const strong=ships.filter(e=>power(e)>ours), tame=ships.filter(e=>!strong.includes(e));
    mine.forEach(f=>{ f.stance=strong.some(e=>e.pos.distanceTo(c)<AUTO_R.escort+30)?'evade':'engage'; });
    let rest=mine;
    if(rescue&&!rescue.done&&!rescue.lost&&rescue.ship.alive&&mine.length>1){ const r=by(rescue.ship,mine,dist); rest=mine.filter(f=>f!==r);
      if(r.pos.distanceTo(rescue.ship.pos)>8&&!(r.order&&r.order.type==='move'&&r.order.dest.distanceTo(rescue.ship.pos)<4)) order(r,{type:'move',dest:rescue.ship.pos.clone()}); }
    rest.forEach((f,i)=>{ const e=by(f,near(c,AUTO_R.escort,tame),craftFirst); if(e) attack(f,e); else wait(f,c,i); }); return; }
  /* defend the station */
  if(op.win&&op.win.type==='defend'&&fortress&&fortress.alive){ guard(fortress.pos,AUTO_R.defend,craftFirst); return; }
  /* 第4節: the carrier */
  if(op.carrier&&opCarrier&&opCarrier.alive){ const S=opCarrier.cs, P=op.body&&op.body.port, port=P&&new THREE.Vector3(P.pos[0],P.alt||0,P.pos[1]);
    if(!S.landed&&port){ const threats=near(port,AUTO_R.port,seen);
      mine.forEach((f,i)=>{ const e=by(f,threats,(a)=>a.pos.distanceTo(port))||by(f,ships,dist); if(e) attack(f,e); else wait(f,port,i); });
      if(portOpen()&&(!threats.length||opClock()>=(P.openAt||0)+40)&&opCarrier.pos.distanceTo(port)>2&&!(opCarrier.order&&opCarrier.order.type==='move'))
        order(opCarrier,{type:'move',dest:port.clone()});
      return; }
    if(S.done&&!(opCarrier.order&&opCarrier.order.type==='move')) order(opCarrier,{type:'move',dest:S.exit.clone()});
    guard(opCarrier.pos,AUTO_R.carrier,craftFirst); return; }
  /* 第5節: the gates of the base (2026-10-19, user decision: the same moves as the quick response of tools/februaria-sim.cjs, which now runs this):
     the landing ship or craft nearest an open gate's ring (within AUTO_R.gate), then the front the radio calls the hardest pressed,
     then an enemy within AUTO_R.near north of the base; else wait in front of the middle */
  if(op.base&&gates.length){ const open=openGates(), toGate=e=>open.length?Math.min(...open.map(g=>g.ring.distanceTo(e.pos))):1e9, ahead=ships.filter(e=>e.pos.z>-60);
    const landing=ships.filter(e=>(e.ai==='land'||e.ai==='drop'&&!e.unloaded)&&toGate(e)<AUTO_R.gate).sort((a,b)=>toGate(a)-toGate(b));
    const hot=fronts.filter(F=>!F.closed&&F.level>0).sort((a,b)=>b.level-a.level||b.prog-a.prog)[0], inHot=hot?ahead.filter(e=>e.pos.x>=hot.x[0]&&e.pos.x<hot.x[1]):[];
    /* 2026-10-19: the enemy's infantry by an open gate, when there is nothing else. 2026-10-20: also a group going for a gun still standing
       (by a sealed gate too: before, it wrecked the guns there with no one going for it) */
    const inf=troops.filter(g=>g.n>0&&(toGate(g)<AUTO_R.gate||g.goal&&g.goal.kind==='fleet'&&g.goal.alive));
    mine.forEach((f,i)=>{ const e=landing[0]||by(f,inHot,dist)||by(f,near(f.pos,AUTO_R.near,ahead),dist)||by(f,inf,dist); if(e) attack(f,e); else wait(f,fieldC,i); }); return; }
  /* 第6節 */
  if(op.nukes&&nuke&&op.auto){ autoDenali(mine,ships,attack); return; }
  /* the exercise: the fortress */
  if(chase&&chase.fleet.alive&&chase.fleet.seen){ mine.forEach(f=>attack(f,chase.fleet)); return; }
  mine.forEach((f,i)=>{ const e=by(f,ships,dist)||(fortress&&fortress.alive&&fortress.team===1?fortress:null); if(e) attack(f,e); else wait(f,fieldC,i); });
}
/* 第6節「デナリ破砕」 in the auto mode (2026-10-28, the user's requests: the battleships with the warheads kept afloat; never the west thrusters, the jet
   side that must fire; after the blast the restoring east and north thrusters. Remade for the feint's form the same day). op.auto
   {help, helpVia, thr, nukeR, objR, craftR, escort, escortR}, 数値は仮. Every stage moves at once, to what is not in sight too.
   The first stage (before the lure, stepLure): an escort of the fleets best at anti-air, `escort` of our ships, keeps by the battleships (the
   spear comes for them while they wait): the W.A.S. on one, then a foe within nukeR of one (the carriers first), else stands by one. The rest go
   for a foe within nukeR of a battleship (the carriers first) or a carrier whose W.A.S. are on one; with none, they help the feint on the left
   upper side: the nearest unit of the screen `help` (op.packs[].name) not within gunR of a gun on the rock (drawn out by the feint), by way of
   helpVia round the front while still south of it; with none, they wait on that way (north of the front), or keep by the battleships.
   (2026-10-29: helpVia is a way of points round the west of the front, A.frontZ its line; every crossing of the front, there and back and to the
   mine in the second stage, goes by it, not through the strongholds.)
   The second stage (crossing over, the way down, settled): the escort is `escort2` of our ships, with the gun on the rock nearest the battleships
   once it is by them; the rest go ahead to the mine and clear it: the guns on the rock within mineR of it, then the foes there (the nearest the
   mine first); with nothing there they go on to the restoring thrusters as after the blast (2026-10-29: before, they joined the escort, and
   came to the thrusters only after the blast; the restoring thrusters are shown from the second stage).
   After the blast: the carriers whose W.A.S. are on us within craftR of our middle, then one objective for all: the first of `thr` still there
   (a gun on the rock within objR of it first), the foes within objR of it first; one out of sight is gone to from outside the rock. A target
   that takes no harm for AUTO_STUCK seconds while we are on it (out of reach behind the rock, say) is left for AUTO_SKIP seconds; with nothing
   of that left, the nearest foe in sight. Our fleets never fire on the west thrusters (fireTargetOf) */
const AUTO_STUCK=20, AUTO_SKIP=60;   // 仮: seconds of the battle
let autoObj=null, autoThr=null, autoTry=new Map(), autoStage=null;
function autoDenali(mine,ships,attack){
  const A=op.auto, by=(f,list,key=e=>e.pos.distanceTo(f.pos))=>list.reduce((b,e)=>!b||key(e)<key(b)?e:b,null);
  const carrierFirst=f=>e=>(e.hangars&&e.hangars.length?0:100)+e.pos.distanceTo(f.pos);   // by a battleship, the carriers first: before their W.A.S. are out
  /* a target we are on that takes no harm is left for a while */
  const now=gameSec, skip=t=>{ const T=autoTry.get(t); return !!(T&&T.skip>now); };
  for(const [t,T] of autoTry){ if(!t.alive) autoTry.delete(t); else if(!(T.skip>now)&&!mine.some(f=>f.order&&f.order.target===t)) autoTry.delete(t);
    else if(!(T.skip>now)&&now-T.at>AUTO_STUCK){ if(t.hpPool>=T.hp*.98) T.skip=now+AUTO_SKIP; T.at=now; T.hp=t.hpPool; } }
  const hit=(f,e)=>{ if(!autoTry.has(e)) autoTry.set(e,{at:now,hp:e.hpPool}); attack(f,e); };
  const cen=new THREE.Vector3(); mine.forEach(f=>cen.add(f.pos)); if(mine.length) cen.multiplyScalar(1/mine.length);
  const st=nuke.state, first=st==='wait', fired=st==='fired', stage=first?1:fired?3:2;
  if(autoStage!==stage){ autoStage=stage; autoObj=null; }   // a new stage, a new objective
  const bbs=fired?[]:first?nuke.G.filter(G=>G.alive&&bbIn(G)):nuke.bbs.map(b=>b.f).filter(f=>f&&f.alive);
  /* the carriers whose W.A.S. are on what pick takes */
  const craftOn=pick=>[...new Set(wings.filter(w=>w.alive&&w.team===1&&w.state==='attack'&&w.target&&pick(w.target)&&w.carrier&&w.carrier.alive&&w.carrier.seen&&w.carrier!==portCarrier).map(w=>w.carrier))];
  const route=[...(op.nukes.route||[]).map(packVec),nuke.mine];
  const near=ships.filter(e=>!skip(e)&&bbs.some(b=>e.pos.distanceTo(b.pos)<A.nukeR||route.some(p=>p.distanceTo(b.pos)<80&&e.pos.distanceTo(p)<35)));
  const threat=[...new Set([...near,...craftOn(t=>bbs.includes(t)).filter(c=>!skip(c))])];
  const craft=fired?craftOn(t=>mine.includes(t)).filter(c=>!skip(c)&&c.pos.distanceTo(cen)<A.craftR):[];
  const raid=wings.filter(w=>w.alive&&w.team===1&&w.seen&&w.state==='attack'&&bbs.includes(w.target));   // W.A.S. on a battleship (the escort's first)
  const ok=e=>e.alive&&!skip(e), guns=fleets.filter(e=>e.team===1&&e.fixed&&e.type==='aa'&&ok(e));
  let list=[], obj=null, help=[], tObj=null, tList=[];
  /* the restoring thruster to go for: the first of `thr` still there (a gun on the rock by it first). After the blast for all; in the second stage
     for the rest once the mine is clear (2026-10-29: shown from the second stage, one destroyed before the blast pulls nothing back) */
  if(!first||!bbs.length){ if(!(autoThr&&autoThr.alive&&!skip(autoThr))){ const t=A.thr.map(n=>fleets.find(x=>x.name===n&&x.team===1&&ok(x))).find(Boolean)||null;
      autoThr=t&&guns.find(g=>g.pos.distanceTo(t.pos)<A.objR)||t; }
    tObj=autoThr; if(tObj) tList=ships.filter(e=>!skip(e)&&e.pos.distanceTo(tObj.pos)<A.objR); }
  if(fired||!bbs.length){ obj=autoObj=tObj; list=tList; }
  else if(!first){ const ref=bbs.length?bbs.reduce((v,b)=>v.add(b.pos),new THREE.Vector3()).multiplyScalar(1/bbs.length):cen;
    obj=autoObj=guns.sort((a,b)=>a.pos.distanceTo(ref)-b.pos.distanceTo(ref))[0]||null;
    const M=nuke.mine, byM=(a,b)=>a.pos.distanceTo(M)-b.pos.distanceTo(M);
    list=[...guns.filter(g=>g.pos.distanceTo(M)<A.mineR).sort(byM),...ships.filter(e=>!skip(e)&&e.pos.distanceTo(M)<A.mineR).sort(byM)]; }
  else { autoObj=null; const P=packs.find(P=>P.name===A.help); help=P?P.mem.filter(x=>x.alive&&!skip(x)&&!guns.some(g=>g.pos.distanceTo(x.pos)<A.gunR)):[]; }   // not under the guns on the rock
  /* the escort: the best at anti-air first, till it has `escort` of our ships (all of them in the second stage) */
  const esc=new Set(); if(bbs.length){ const all=mine.reduce((s,f)=>s+f.ships.length,0)*(op.win.type==='shatter'?1:first?A.escort:list.length||tObj?A.escort2:1); let n=0;
    for(const f of mine.slice().sort((a,b)=>(b.aa??AA.std)-(a.aa??AA.std)||a.id-b.id)){ if(n>=all) break; esc.add(f); n+=f.ships.length; } }
  /* to a spot (a move, no target); out from the rock over a target out of sight, inside our guns' reach */
  const goTo=(f,p)=>{ if(f.order&&f.order.type==='attack') f.order=null;
    if(f.pos.distanceTo(p)>3&&!(f.order&&f.order.type==='move'&&f.order.dest.distanceTo(p)<3)) order(f,{type:'move',dest:p.clone()}); };
  const over=(f,o)=>_w.subVectors(o.pos,bodyC).setLength(_w.length()+f.range*.6).add(bodyC);
  /* 西の回り道。隊ごと・片道ごとに通過点を覚える。終点は frontZ の反対側へ越えてから完了する。 */
  const vias=(A.helpVia||[]).map(packVec), south=p=>p.z>(A.frontZ??200);
  const cross=(f,p)=>{ if(!vias.length) return null;
    if(!f.autoCross&&south(f.pos)!==south(p)) f.autoCross={fromSouth:south(f.pos),i:0};
    const C=f.autoCross; if(!C) return null; const L=C.fromSouth?vias:vias.slice().reverse();
    while(C.i<L.length&&L[C.i].distanceTo(f.pos)<(C.i===L.length-1?5:15)) C.i++;
    if(C.i<L.length) return L[C.i]; f.autoCross=null; return null; };
  const reach=(f,e)=>{ const v=cross(f,e.pos); if(v) goTo(f,v); else if(e.kind!=='fleet'||e.seen) hit(f,e); else goTo(f,over(f,e)); };
  const near2=(f,p)=>{ const v=cross(f,p); goTo(f,v||p); };
  let k=0;
  for(const f of mine){
    if(esc.has(f)){ const e=by(f,raid)||by(f,near,carrierFirst(f)); if(e){ first?reach(f,e):hit(f,e); continue; }
      if(obj&&obj.seen&&!fired&&bbs.some(b=>b.pos.distanceTo(obj.pos)<A.nukeR+A.escortR*2)){ hit(f,obj); continue; }   // the gun by the battleships: on it too
      const b=bbs[k%bbs.length], a=k++*2.4, p=new THREE.Vector3(b.pos.x+Math.cos(a)*A.escortR,b.pos.y,b.pos.z+Math.sin(a)*A.escortR); first?near2(f,p):goTo(f,p); continue; }
    if(first&&bbs.length){ const e=by(f,threat,carrierFirst(f)); if(e){ reach(f,e); continue; }
      const h=by(f,help); if(h){ reach(f,h); continue; }
      /* 助ける相手がなければ、触れる隊に加わる。回り道の途中で待たない。 */
      const touch=by(f,fleets.filter(x=>x.ally&&x.alive&&x.touch&&x.feint&&op.feints[x.feint].screen===A.help&&x.mode==='feint'));
      if(touch){ near2(f,touch.pos); continue; }
      if(bbs.length){ const b=bbs[k%bbs.length], a=k++*2.4; near2(f,new THREE.Vector3(b.pos.x+Math.cos(a)*A.escortR*2,b.pos.y,b.pos.z+Math.sin(a)*A.escortR*2)); continue; } }
    if(!first&&!fired&&bbs.length){ const e=list[0]; if(e){ reach(f,e); continue; }   // the mine cleared ahead of the battleships
      if(tObj){ const t=by(f,craft)||by(f,tList); if(t){ reach(f,t); continue; } reach(f,tObj); continue; } }   // then a restoring thruster
    const e=by(f,craft)||by(f,list);
    if(e) hit(f,e); else if(obj&&(fired||!bbs.length)) obj.seen?hit(f,obj):goTo(f,over(f,obj)); else { const n=by(f,ships); if(n) attack(f,n); } }
}
/* an enemy fleet that comes in (events' fleet). It appears within ±3 of its spot, so no two games are quite alike (2026-10-10, 仮).
   rel: its pos and its arrow are relative to the field centre (a field that moves with the convoy) */
function spawnEnemy(o,arrow,rel){
  const jp=[o.pos[0]+(Math.random()-.5)*6,o.pos[1]+(Math.random()-.5)*6], r=makeFleet(1,{leash:0,...o,pos:rel?relPos(jp):jp}); fleets.push(r);
  if(gates.length) watchOffSealed(r);   // 第5節: not at a gate already sealed
  if(arrow){ const [ax,az]=rel?relPos(arrow.pos):arrow.pos; makeArrow(r.pos,new THREE.Vector3(ax,arrow.alt||0,az),TEAM_COL[1],{life:6}); }
  if(o.rotate) rotJoin(r,o,arrow);   // a unit that comes and goes (第5節 Alvarez's two, 2026-10-23)
  return r;
}
/* mass (第4節の後半; user decision 2026-10-15): the enemy comes all at once, as many units as ours still in the battle (our own and
   the allies') plus `plus` (1), and they break us one by one (ai:'detail'). own: units that come as they are (they count among them).
   types: [{n, was?, fleet}] the rest by class: n ships (and was W.A.S.) shared out into the units left over, by each class's share of
   the ships, at least one unit a class (so with few of ours left there may be one more). fleet is the template; {n} in its name is
   the unit's number, taken in turn from nums. at: [[x, z, alt], …] where they come in, in turn (a second on the same spot comes
   in 15 aside). The total of ships and W.A.S. stays what the data says. Returns how many units came. 数値は仮 */
function spawnMass(M){
  const ours=fleets.filter(f=>f.team===0&&f.alive&&!f.fixed&&!f.convoy&&!f.ghost&&!f.isCarrier).length;   // our own and the allies' (ward), not the convoy
  const own=M.own||[], types=M.types||[], m=Math.max(types.length,(M.units!=null?M.units:ours+(M.plus==null?1:M.plus))-own.length), tot=types.reduce((s,t)=>s+t.n,0)||1;   // units: a set number of units (2026-10-17)
  /* units a class: largest remainder, at least one each */
  const ideal=types.map(t=>m*t.n/tot), u=ideal.map(x=>Math.max(1,Math.floor(x))), sum=()=>u.reduce((a,b)=>a+b,0);
  while(sum()>m){ const i=u.indexOf(Math.max(...u)); if(u[i]<=1) break; u[i]--; }
  while(sum()<m){ let i=0; ideal.forEach((x,j)=>{ if(x-u[j]>ideal[i]-u[i]) i=j; }); u[i]++; }
  const used=new Map(), spot=k=>{ const a=M.at[k%M.at.length], c=used.get(a)||0; used.set(a,c+1);
    const s=Math.hypot(a[0],a[1])||1, side=c*15*(c%2?1:-1);   // a second and third on one spot stand to either side of it
    return {pos:[a[0]-a[1]/s*side,a[1]+a[0]/s*side],alt:a[2]||0}; };
  const toward=p=>({pos:[p.pos[0]*.4,p.pos[1]*.4],alt:p.alt*.4});   // the arrow points in toward the middle
  let k=0;
  const tag=M.tag?{tag:M.tag}:{};   // tag: the units of this wave, counted by carrier.lastWave (2026-10-17); massAt: when it came (minutes)
  if(M.tag) massAt[M.tag]=opClock();
  for(const o of own){ spawnEnemy({...o,...tag},toward({pos:o.pos,alt:o.alt||0})); k++; }
  types.forEach((t,i)=>{ const nu=u[i], nums=t.nums||[]; let c=0;   // c: ships given out so far (the W.A.S. go with the ships)
    for(let j=0;j<nu;j++){ const n=Math.floor(t.n/nu)+(j<t.n%nu?1:0), w=t.was?Math.round(t.was*(c+n)/t.n)-Math.round(t.was*c/t.n):0; c+=n;
      const p=spot(k++), num=nums[j]!=null?nums[j]:90+i*10+j;
      spawnEnemy({...t.fleet,name:t.fleet.name.replace('{n}',num),n,...(t.was?{hangar:{was:w}}:{}),pos:p.pos,alt:p.alt,...tag},toward(p)); } });
  return k;
}
/* ai:'detail' (各個撃破; user decision 2026-10-15, 第4節の後半): the units on it work as one. They go for the one of ours that stands
   most alone (the fewest of our ships within DETAIL_ISO_R of it; then the smaller and the nearer; a preyLast unit last) and hold each
   of the others with one unit apiece, the ones nearest it first (pin), so none can come to its help; all the rest, two at least, go
   for the lone one. As many of theirs as ours plus one makes two on it. When it is gone (or out of sight) they move to the next.
   Each keeps what it was on while that still holds, so they do not swap about. 数値は仮 */
const DETAIL_ISO_R=45;
let detailFocus=null;
function detailPlan(all){
  const G=fleets.filter(f=>f.team===1&&f.alive&&f.ai==='detail'), T=all.filter(x=>!x.isCarrier&&!x.fixed);
  if(!G.length||!T.length){ detailFocus=null; return null; }
  const cx=new THREE.Vector3(); G.forEach(f=>cx.add(f.pos)); cx.multiplyScalar(1/G.length);
  const sup=t=>T.reduce((s,x)=>s+(x!==t&&x.pos.distanceTo(t.pos)<DETAIL_ISO_R?x.ships.length:0),0);
  if(!(detailFocus&&T.includes(detailFocus))){ let bs=1e9; detailFocus=null;
    for(const t of T){ const s=sup(t)+t.ships.length*.5+t.pos.distanceTo(cx)*.05+(t.preyLast?1e3:0); if(s<bs){ bs=s; detailFocus=t; } } }
  const F=detailFocus, near=p=>(a,b)=>a.pos.distanceTo(p.pos)-b.pos.distanceTo(p.pos);
  const others=T.filter(t=>t!==F).sort(near(F)), nF=Math.min(G.length,Math.max(2,G.length-others.length)), plan=new Map();
  for(const f of [...G.filter(f=>f.detailT===F).sort(near(F)),...G.filter(f=>f.detailT!==F).sort(near(F))].slice(0,nF)) plan.set(f,F);
  const free=G.filter(f=>!plan.has(f));
  for(const t of others){ if(!free.length) break; let i=free.findIndex(f=>f.detailT===t); if(i<0){ free.sort(near(t)); i=0; } plan.set(free[i],t); free.splice(i,1); }
  for(const f of free) plan.set(f,F);
  for(const [f,t] of plan) f.detailT=t;
  return plan;
}

function step(dt){
  if(op.ground){ dt*=groundRuleSet().movement.timeScale; gameSec+=dt; groundStep(dt); return; }
  gameSec+=dt; if(tutorialHolding()) clockHeld+=dt; tutorialTick();
  /* timed events, `after` minutes into the operation clock: an enemy fleet arrives, a message, a change of phase, an explosion */
  /* nothing more comes once the enemy falls back (stepRepel) */
  while(repelT==null&&nextEvent<opEvents.length&&opClock()>=opEvents[nextEvent].after){ const E=opEvents[nextEvent++];
    if(E.unless==='lure'&&lured) continue;   // 第6節: what happens only before the second stage (stepLure)
    if(E.unless==='fired'&&nuke&&nuke.state==='fired') continue;   // 第6節: what happens only before the warheads go off (stepNukes)
    /* rel: the fleet's pos and its arrow are relative to the field centre (a field that moves with the convoy) */
    /* an enemy that comes in appears within ±3 of its spot, so no two games are quite alike (2026-10-10, 仮) */
    /* fleet.drops (第5節, 2026-10-16): an assault ship picks, as it comes in, the open gate among these held thinnest (weakDrop); {drop} in the log */
    const nf=E.fleet?spawnEnemy(E.fleet,E.arrow,E.rel):null, fd=nf&&E.fleet.drops?weakDrop(E.fleet.drops):null;
    if(fd){ if(nf.ai==='land'||nf.ai==='drop'){ nf.drop=fd.name; nf.dropAt=null; } else nf.watchPos=new THREE.Vector3(fd.pos.x,0,fd.pos.z); }
    const massN=E.mass?spawnMass(E.mass):null;
    if(E.blast) blast(E.blast);
    /* ai: change how the named fleets behave (enemies: f.ai; allies: f.mode) */
    /* shift [dx, dz]: an allied fleet's post moves forward (第5節: ウォン中将 brings the battleships up) */
    /* drops:[名前…] (第5節: the reserve goes where the defence is thinnest): the open gate among these with the fewest of our ships
       and the allies' near it. Assault ships make for it (drop), the others wait there (watch). {drop} in the log is its name */
    const dp=E.ai&&E.ai.drops?weakDrop(E.ai.drops):null;
    if(E.ai&&E.ai.log&&fleets.some(f=>f.alive&&E.ai.fleets.includes(f.name))) logEvent(E.ai.log[0],E.ai.log[1].replace('{drop}',dp?dp.name:''));   // said only if one of them is still there
    if(E.ai) for(const f of fleets) if(f.alive&&E.ai.fleets.includes(f.name)&&!(f.fellBack&&E.ai.ai!=='withdraw')){ if(dp){ if(E.ai.ai==='land'||E.ai.ai==='drop'){ f.drop=dp.name; f.dropAt=null; } else f.watchPos=new THREE.Vector3(dp.pos.x,0,dp.pos.z); }
      if(f.ally){ f.mode=E.ai.ai; if(E.ai.shift&&f.fall!=='last'){ f.post.x+=E.ai.shift[0]; f.post.z+=E.ai.shift[1]; if(gates.length) postOffSealed(f); }
        /* post:[x,z,alt] / stack / gateFirst (第5節の総攻撃、2026-10-20): the battleships' posts on the line, no more than `stack` to a place (frontPost) */
        if(E.ai.post&&f.fall!=='last'){ const P=E.ai.post; f.post.set(P[0],P[2]??f.post.y,P[1]); f.home.copy(f.post); if(E.ai.stack) f.stack=E.ai.stack; if(E.ai.gateFirst) f.gateFirst=true; if(gates.length) frontPost(f); } }
      else { f.ai=E.ai.ai; if(E.ai.leash!=null) f.leash=E.ai.leash; if(E.ai.spare) f.spare=E.ai.spare; if(E.ai.keepOut!=null) f.keepOut=E.ai.keepOut; if(gates.length) watchOffSealed(f); } f.order=null; }
    if(E.phase) setPhase(E.phase);
    if(E.text!=null) stageText=E.text;   // the goal panel's line (第5節: an operation without stages)
    lendShips(E.given);
    if(E.log) logEvent(...(massN!=null?[E.log[0],E.log[1].replace('{units}',massN),...E.log.slice(2)]:fd?[E.log[0],E.log[1].replace('{drop}',fd.name),...E.log.slice(2)]:E.log));   // {units}: how many came (mass)
    if(E.scene) playScene(E.scene);   // lines that pause the battle (story on)
  }
  stepConvoy(); stepRescue(dt); stepChase(); stepCarrier(dt);
  for(const u of units()) if(u.revealT>0) u.revealT-=dt;
  fogTimer-=dt; if(fogTimer<=0){fogTimer=FOG_DT; updateFog();}
  npcSpaceStep();
  aiTimer-=dt; if(aiTimer<=0){aiTimer=.5; enemyAI(); allyAI(); pincers(); autoAI(); stepFronts(); stepAllyFall();}
  stepDefend(dt); stepBase(dt); stepRepel(); stepRotate(); stepPhases(dt); stepTimeUp(); stepLure(); stepNukes(dt);
  stepWings(dt);
  if(fortress.alive&&fortress.hangars&&fortress.hangars.length) launchCheck(fortress);
  stepSorties();
  for(const f of fleets){
    if(!f.alive) continue;
    if(f.hangars.length){ (f.tp||(f.tp=new THREE.Vector3())).copy(f.pos); f.tOrd=f.order; f.tS=f.order&&f.order.path?f.order.path.s:0; }   // for tetherCarriers
    if(f.hangars.length&&(f!==portCarrier||lured)&&(f.stance!=='evade'||f.order&&f.order.type==='attack')) launchCheck(f);
    /* 第6節 cover: discard a battery cached before the switch without waiting for the next retarget. */
    f.retarget-=dt; if(f.retarget<=0||feintCover(f)&&f.fireTarget&&(f.fireTarget.kind!=='fleet'||f.fireTarget.fixed||f.fireTarget.type==='thr')){ f.retarget=.4; f.fireTarget=fireTargetOf(f); }
    let goal=null, moving=false;
    if(f.locked&&f.order){ f.order=null; f.queue=[]; dropArrow(f.arrow); f.arrow=null; }   // the carrier on the pad does not move
    if(f.order){
      if(f.order.type==='move'){ moving=true; if(followPath(f,dt)){ f.order=null; if(f.arrow){ dropArrow(f.arrow); f.arrow=null; } nextOrder(f); } }
      else { const t=f.order.target; if(!t.alive){ f.order=null; dropArrow(f.arrow); f.arrow=null; nextOrder(f); }
        else if(!t.seen){ if(f.team===0&&t.lastPos) order(f,{type:'move',dest:t.lastPos.clone()}); else { f.order=null; dropArrow(f.arrow); f.arrow=null; nextOrder(f); } }
        else goal=t; }
    }
    if(f.slowT>0) f.slowT-=dt;
    /* an attack closes until the target is well inside the guns (75% of range); a fleet of carriers only stops sooner,
       once the target is inside 80% (1:4 from the edge) of its shortest launch distance. An enemy fleet going for one of ours
       takes its own side of it (slotOf), so units on the same target close from different sides and do not stack */
    /* the rock in the way of the shot: it keeps closing (round the rock) until it has a clear line */
    f.still=false;
    if(goal){ const stop=standOff(f,goal), RL=roleMove(f);
      /* 艦種別の動き: a spot of its own (the shield before its assault ship, the assault ship behind its shield), or its side of the foe held in (roleClamp) */
      if(f.packSpot) f.still=!stepFight(f,f.packSpot,goal,dt,f.packBk);   // ドクトリンの型: its spot in the pack
      else if(RL&&f.roleSpot) f.still=!stepFight(f,f.roleSpot,goal,dt);
      else if(f.team===1&&goal.kind==='fleet'){ const sl=slotOf(f,goal,dt); _w.copy(sl).multiplyScalar(stop).add(goal.pos);
        if(bodyBlocks(_w,goal.pos)||op.body&&_w.distanceTo(bodyC)<bodySurface(_w,op.body.r)+3) f.slotH.applyAxisAngle(_up,dt*.8);   // its spot is behind or in the rock: swing round
        f.still=!stepFight(f,_w,goal,dt,RL&&roleClamp(f,RL,_w)); }
      else if(f.ally&&goal.kind==='fleet'&&!goal.fixed){ const sl=allySlot(f,goal); _w.copy(sl).multiplyScalar(stop).add(goal.pos);
        if(bodyBlocks(_w,goal.pos)||op.body&&_w.distanceTo(bodyC)<bodySurface(_w,op.body.r)+3) f.slotA+=dt*.8;
        f.still=!stepFight(f,_w,goal,dt,RL&&roleClamp(f,RL,_w)); }
      else stepToward(f,goal.pos,bodyBlocks(f.pos,goal.pos)?0:stop,dt);
    }
    const UP=umbrellaPack(f); if(UP&&!f.northTransit) umbrellaClamp(UP,f.pos);
    const ft=f.fireTarget;
    /* a gun that fires one heavy shot every `every` seconds (第5節 the batteries on the base, user decision 2026-10-16): the fire of those
       seconds times shotK in one go, then it reloads (loaded, it fires as soon as it has a target). With shot (2026-10-17: one shot sinks
       a corvette), each gun's shot is that, in the data's hit points (before HP_K) */
    if(f.byType) f.typeShotT=Math.max(0,(f.typeShotT||0)-dt);
    if(f.every) f.shotT=Math.max(0,(f.shotT??Math.random()*f.every)-dt);
    if(!(tutorialProtected()&&f.team===1)&&ft&&ft.alive&&ft.seen&&!f.silent&&gap(f,ft)<=(f.byType?Math.max(f.range,...Object.values(f.byType).map(x=>x.range)):f.range)*1.08&&!bodyBlocks(f.pos,ft.pos)){
      /* Movement still uses the fleet's average range, even when a longer-ranged class can fire. */
      if(gap(f,ft)<=f.range*1.08){
        if(!goal&&!moving&&!f.fixed&&!f.locked&&!f.convoy&&!f.rescue&&f.stance!=='evade') fallBack(f,ft,dt); if(UP&&!f.northTransit) umbrellaClamp(UP,f.pos);
        if(!moving&&(!goal||f.still)){ _v.subVectors(ft.pos,f.pos).normalize(); swingTo(f.heading,_v,dt*2); }
      }
      if(f.every){ if(f.shotT>0) continue; f.shotT=f.every; damage(ft,f.ships.length*(f.shot!=null?f.shot*HP_K:f.dmg*f.every*(f.shotK||1))*(f.pinch||1),f); f.revealT=FIRE_REVEAL; gunShot(f,ft); continue; }
      if(f.byType){
        const d=gap(f,ft), factor=(f.pinch||1)*bowK(f,ft)/(f.reload||1);
        for(const [type,stats] of Object.entries(f.byType)){
          const ships=f.ships.filter(x=>x.type===type); if(!ships.length||d>stats.range*1.08||!ft.alive) continue;
          const weapon=CLASS_MAX[type]?.weapon;
          if(weapon&&weapon.every){ if(f.typeShotT>0) continue; f.typeShotT=weapon.every;
            damage(ft,ships.length*stats.dps*weapon.every*factor,f); f.revealT=FIRE_REVEAL;
            for(const ship of ships){ const a=shipMuzzle(f,ship), b=randShip(ft); beam(a,b,TEAM_COL[0],.5); burst(a,TEAM_COL[0],5,3,.3); burst(b,HOT,6,4,.4); }
          } else { damage(ft,ships.length*stats.dps*dt*factor,f); f.revealT=FIRE_REVEAL;
            const rate=Math.min(ships.length,12)*1.6/(f.reload||1);
            if(Math.random()<rate*dt){ const a=shipMuzzle(f,ships[Math.random()*ships.length|0]), b=randShip(ft); if(type==='ff') missile(a,b); else shoot(a,b,TEAM_COL[0],.28); }
          }
        }
        continue;
      }
      damage(ft,f.ships.length*f.dmg*dt*(f.pinch||1)*bowK(f,ft)/(f.reload||1),f); f.revealT=FIRE_REVEAL; if(!f.alive) continue;
      const rate=Math.min(f.ships.length,12)*1.6/(f.reload||1);
      if(Math.random()<rate*dt) shoot(randomShipMuzzle(f),randShip(ft).clone().add(new THREE.Vector3((Math.random()-.5)*2,(Math.random()-.5)*2,(Math.random()-.5)*2)),TEAM_COL[f.team],.28);
      if(Math.random()<rate*dt*.5) shoot(randomShipMuzzle(f),randShip(ft),TEAM_COL[f.team],.22);
    }
  }
  spreadAllies(dt);
  if(op.body) for(const f of fleets) if(f.alive&&!f.fixed) keepOffBody(f);
  if(op.civil) for(const f of fleets) if(f.alive&&f.keepOut) keepOutOfZones(f);
  tetherCarriers(dt);   // after the pushes off the rock and out of the zones (a path into the rock pushed a landing ship out past its W.A.S.)
  stepField();   // after the convoy has moved this step
  if(op.win?.type==='shatter'&&feintAll) for(const f of fleets) if(f.alive&&f.feint&&f.mode==='assault'){
    const dx=f.pos.x-fieldC.x, dz=f.pos.z-fieldC.z, r=Math.hypot(dx,dz), limit=FIELD_R-.01;
    if(r>limit){ f.pos.x=fieldC.x+dx*limit/r; f.pos.z=fieldC.z+dz*limit/r; }
  }
  if(fortress.alive){
    fortress.retarget-=dt; if(fortress.retarget<=0){fortress.retarget=.5; fortress.fireTarget=nearestFoe(fortress,fortress.range);}
    const ft=fortress.fireTarget;
    /* the station we defend: its batteries fire at half strength once its armour is under 30% (仮) */
    const dps=fortress.dps*(fortress.defend&&fortress.hpPool/fortress.max<.3?.5:1);
    if(!(tutorialProtected()&&fortress.team===1)&&ft&&ft.alive&&ft.seen){ damage(ft,dps*dt,fortress); if(Math.random()<dt*14) shoot(randShip(fortress),randShip(ft),fortress.defend?TEAM_COL[0]:new THREE.Color(1,.55,.3),.35); }
  }
}
