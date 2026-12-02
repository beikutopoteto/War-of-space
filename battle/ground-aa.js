/* 地上・海上の自動対空。通常scriptの関数だけを定義し、globalsは実行時に読む。
   航空機の通常対空は対象外。空中W.A.S.もこの独立した迎撃処理を使う。
   silentを尊重。groundHoldFire/groundAAEnabledは設定用フックで、新しい禁止UIではない。 */
function groundAutoAASource(f){return !!f?.groundKind&&!['fighter','attack','supportAircraft'].includes(f.groundKind);}
function groundAARange(f,t){
  if(!groundAutoAASource(f))return 0;
  const r=groundFireRanges(f),range=f.groundKind==='was'&&['low','high'].includes(f.band)?r.air:r.aa;
  if(!Number.isFinite(range)||range<=0)return 0;
  return f.groundKind==='sea'&&t?.groundKind==='drone'?Math.min(range,groundRuleSet().combat.drone.seaAAKm*GROUND_SCALE):range;
}
function groundAAHeightAllows(f,pos,target=null,from=f.pos){
  // 撃ち下ろしてくる相手への応射は、通常の自動対空より上の低高度の段まで届く。
  if(target?.band==='low'&&groundWasMixedOpponent(f)===target)return true;
  const limits=groundRuleSet().combat.aaMaxHeightKm;
  const airborneDuel=f.groundKind==='was'&&f.band==='low'&&['fighter','attack'].includes(target?.groundKind);
  const height=airborneDuel?Math.abs(groundAirPhysicalY(pos)-groundAirPhysicalY(from)):pos.y-groundSightHeight(pos.x,pos.z);
  return height<=(limits[f.groundKind]??limits.default)*GROUND_SCALE+1e-8;
}
function groundAutoAAReady(f){
  return typeof op!=='undefined'&&!!op.ground&&groundAutoAASource(f)&&f.alive&&!f.embarked&&!groundAbsent(f)&&
    !(typeof groundScriptDescending==='function'&&groundScriptDescending(f))&&!f.groundBuilding&&!f.groundRout&&f.groundMorale!==0&&!f.groundAirState&&!f.locked&&
    !f.silent&&!f.groundHoldFire&&f.groundAAEnabled!==false&&!groundTrainingEnemy(f)&&!groundStaticTarget(f);
}
function groundAASolution(f,t){
  if(!groundAutoAAReady(f)||!t?.alive||f.team===t.team||t.embarked||groundAbsent(t)||!groundAATargetable(t))return false;
  if(typeof groundDrillAATargetAvailable==='function'&&!groundDrillAATargetAvailable(t))return false;
  if(!f.pos||!t.pos||![f.pos.x,f.pos.y,f.pos.z,t.pos.x,t.pos.y,t.pos.z].every(Number.isFinite))return false;
  const range=groundAARange(f,t);
  if(!(range>0&&groundFireFactor(f,t,true)>0&&groundSeenBy(f.team,t)))return false;
  if(groundShotInRange(f,t,range,true))return true;
  // 最寄りの飛行機体が遮蔽物の裏でも、別の機体に射線が通ることがある。
  return f.groundKind==='mobileAA'&&!!f.bodies&&groundWasBodyFlight(t)&&groundBodiesWithinReach(f,t,range)&&
    t.bodies.some((b,j)=>b.alive&&f.bodies.some((gun,i)=>gun.alive&&groundBodyShot(f,i,t,j,range,undefined,undefined,true)));
}
// damage側の専用入口。通常射撃の許可や残ったfireTargetからは迎撃を偽装できない。
function groundAutoAAHit(f,t){return !!f&&f.groundAAResolving===t&&groundAASolution(f,t);}
function groundInfraredTarget(f,t){
  return t?.alive&&t.team!==f.team&&!t.embarked&&!groundAbsent(t)&&
    // 自走対空砲のミサイルは地上の的に撃たない（ユーザー決定 2026-11-29）: W.A.S. は巡航・低空・高空にいるときだけ。歩いている・上がり始めの W.A.S. は除く。ドローンは撃つ
    (groundFlyingAircraft(t)&&groundAirTarget(t)||(f.groundKind==='mobileAA'?t.groundKind==='was'&&(t.band==='cruise'||groundAirTarget(t)):groundWasFlying(t))||t.groundKind==='drone')&&
    (typeof groundDrillAATargetAvailable!=='function'||groundDrillAATargetAvailable(t))&&groundSeenBy(f.team,t);
}
function groundInfraredTargetPresent({t,body,j}){
  return t.alive&&!t.embarked&&!groundAbsent(t)&&(!body||body.alive&&t.bodies?.[j]===body);
}
function groundInfraredHit(f,t,body,weapon){
  const launch=f?.groundInfraredResolving;
  return !!launch&&launch.t===t&&launch.body===body&&launch.weapon===weapon&&groundInfraredTargetPresent(launch);
}
function groundInfraredCountermeasure(flight){
  const {body,defense}=flight;
  const left=body.flaresLeft??defense.flaresPerAircraft;
  if(left<=0){
    // レーザーの妨害装置は広域支援機だけ。ほかはフレアを使い切ったらそのまま当たり判定へ
    if(defense.dircmDamageFactor==null){flight.countermeasure={kind:'none',factor:1};return;}
    flight.countermeasure={kind:'dircm',factor:defense.dircmDamageFactor};
  }
  else{
    body.flaresLeft=left-1;
    flight.countermeasure={kind:'flare',factor:Math.random()<defense.flareDecoyChance?0:1};
  }
  groundVisualInfraredCountermeasure(flight);
}
function groundInfraredResolve({f,t,j,body,aa,weapon,countermeasure}){
  const factor=countermeasure?.factor??1;
  if(!(factor>0))return false;
  if(factor!==1)weapon={...weapon,damagePerBody:weapon.damagePerBody*factor};
  const before=body?.hp??t.hpPool;
  f.groundInfraredResolving={t,j,body,weapon};
  try{groundFireDirect(f,t,1,aa,body,weapon);}finally{f.groundInfraredResolving=null;}
  return (body?.hp??t.hpPool)<before;
}
function groundInfraredStep(){
  if(!groundInfraredFlights.length)return;
  const events=[];
  let kept=0;
  // 同じ更新で複数発が届くときも、撃墜前の位置をすべての弾に記録する。
  for(const flight of groundInfraredFlights){
    const {t,j,at,arrivesAt}=flight;
    const present=groundInfraredTargetPresent(flight);
    if(present){
      at.copy(groundVisualHitPoint(t,j,groundBodyPosition(t,j)));
      flight.atVisible=groundFxSeen(t);
    }
    if(present&&flight.defense&&!flight.countermeasure&&gameSec>=flight.defendsAt){
      events.push({time:flight.defendsAt,flight,defend:true});
    }
    if(gameSec>=arrivesAt)events.push({time:arrivesAt,flight,defend:false});
    else groundInfraredFlights[kept++]=flight;
  }
  groundInfraredFlights.length=kept;
  for(const {flight,defend} of events.sort((a,b)=>a.time-b.time)){
    const present=groundInfraredTargetPresent(flight);
    if(defend){if(present)groundInfraredCountermeasure(flight);continue;}
    const missed=present&&!groundInfraredResolve(flight);
    groundVisualInfraredImpact(flight,missed);
  }
}
function groundInfraredFire(f,targets,aa=false){
  const rules=groundRuleSet(),unit=groundUnitRules(f,rules),weapon=groundRulesFor(f,rules).infrared,range=unit.infraredRangeKm*GROUND_SCALE;
  const ready=f.bodies.map((body,i)=>({body,i})).filter(({body})=>groundMissileReady(body));
  if(!ready.length)return;
  const candidates=targets.filter(t=>groundInfraredTarget(f,t)&&groundBodiesWithinReach(f,t,range));
  if(!candidates.length)return;
  const source=groundBodyPositions(f);
  for(const {body,i} of ready){
    const from=source.positions[i];
    const eye=aa?{x:from.x,z:from.z,y:groundEye({...f,pos:from}).y}:from;
    const height=groundAirPhysicalY(eye);
    let aim=null,nearest=range;
    for(const t of candidates){
      if(!t.alive)continue;
      const target=groundBodyPositions(t);
      for(const [j,pos] of target.positions.entries()){
        if(t.bodies&&!t.bodies[j].alive)continue;
        const distance=Math.hypot(eye.x-pos.x,height-groundAirPhysicalY(pos),eye.z-pos.z);
        if(distance>nearest)continue;
        if(aa?!groundClearLine(eye,pos):!groundBodyShot(f,i,t,j,range,source,target))continue;
        aim={t,pos,j,body:t.bodies?.[j]??null};nearest=distance;
      }
    }
    if(!aim)continue;
    body.missilesLeft--;body.missileReadyAt=gameSec+weapon.intervalSec*(unit.infraredIntervalFactor??1);
    if(aa)f.groundAATarget=aim.t;
    const {t,pos,j,body:targetBody}=aim;
    const duration=THREE.MathUtils.clamp(nearest/(GROUND_SCALE*weapon.flightKmPerSec),...weapon.flightSec);
    const at=groundVisualHitPoint(t,j,pos);
    const defense=targetBody&&groundUnitRules(t,rules)?.countermeasures;
    const arrivesAt=gameSec+duration;
    // 仮: 残り0.45秒、短距離では飛翔の最後の4割で妨害を始める。
    const defendsAt=arrivesAt-Math.min(.45,duration*.4);
    const flight={f,t,j,body:targetBody,aa,weapon,at,atVisible:groundFxSeen(t),duration,arrivesAt,defense,defendsAt};
    groundInfraredFlights.push(flight);
    groundVisualInfraredLaunch(flight,i,from);
  }
}
function groundAutoAAReset(){
  if(typeof fleets==='undefined'||!Array.isArray(fleets))return;
  for(const f of fleets)if(f){f.groundAATimer=0;f.groundAATarget=null;f.groundAAResolving=null;}
}
function groundAAPriority(f,a,b){return f.groundKind==='mobileAA'?Number(b.groundKind==='drone')-Number(a.groundKind==='drone'):0;}
function groundAACompanyFire(f,candidates){
  const aims=[];
  for(const {t} of candidates){
    if(!groundAASolution(f,t))continue;
    const range=groundAARange(f,t),positions=groundBodyPositions(t).positions;
    for(const [j,body] of (t.bodies||[null]).entries()){
      if(body&&!body.alive)continue;
      const p=positions[j]||positions[0];
      if(!groundAAHeightAllows(f,p,t))continue;
      const distance=Math.hypot(f.pos.x-p.x,f.pos.z-p.z);
      const damage=body?.max>0?1-body.hp/body.max:0;
      aims.push({t,j,body,range,distance,damage});
    }
  }
  aims.sort((a,b)=>groundAAPriority(f,a.t,b.t)||b.damage-a.damage||a.distance-b.distance);
  // 中隊で1機を共有。射線のない車両は待ち、撃墜すれば同じ更新内でも次の機体へ切り替える。
  let aim=null;
  for(const [i,gun] of f.bodies.entries()){
    if(!gun.alive||gun.aaT>0)continue;
    if(!aim||!aim.t.alive||aim.body&&!aim.body.alive){
      aim=aims.find(candidate=>{
        if(!candidate.t.alive||candidate.body&&!candidate.body.alive)return false;
        candidate.hits??=f.bodies.map((b,k)=>b.alive?groundBodyShot(f,k,candidate.t,candidate.j,candidate.range,undefined,undefined,true):null);
        return candidate.hits.some(Boolean);
      });
      if(!aim)break;
    }
    f.groundAATarget=aim.t;
    const hit=aim.hits[i];if(!hit)continue;
    const weapon=groundDirectWeapon(f,aim.t,true,gun,hit);
    if(!weapon){gun.aaT=groundRules(f).fireEvery;continue;}
    gun.aaT=groundWeaponInterval(weapon,f);
    f.groundAAResolving=aim.t;
    try{groundBodyDirectShot(f,i,aim.t,hit,true,weapon);}finally{f.groundAAResolving=null;}
  }
}
function groundAutoAAStep(dt,wasClocksAdvanced=false){
  if(typeof op==='undefined'||!op.ground||typeof fleets==='undefined'||!Array.isArray(fleets)||!Number.isFinite(dt)||dt<0)return;
  const air=fleets.filter(t=>t?.alive&&groundAATargetable(t));
  for(const f of fleets){
    if(!f)continue;
    f.groundAATimer=Math.max(0,(Number.isFinite(f.groundAATimer)?f.groundAATimer:0)-dt);
    const previous=f.groundAATarget;f.groundAATarget=null;
    const melee=f.groundWasFlight?.dogfight?.group;
    const was=f.groundKind==='was';
    if(f.bodies){
      if(was){if(!wasClocksAdvanced)groundBodyFireClocks(f,dt);}
      else for(const b of f.bodies)b.aaT=Math.max(0,b.aaT-dt);
    }
    if(!groundAutoAAReady(f)||groundAARange(f)<=0){if(f.bodies)groundBodyIdleClock(f,'aaT');continue;}
    if(f.groundKind==='mobileAA'&&f.bodies)groundInfraredFire(f,air,true);
    const reloading=f.bodies?f.bodies.every(b=>!b.alive||(was?b.shotT>0&&b.parallelT>0:b.aaT>1e-8)):f.groundAATimer>1e-8;
    // 装填中は表示の目標を保持し、発射時に射線を確認する。
    if(reloading){
      if(previous?.alive&&previous.team!==f.team&&!previous.embarked&&!groundAbsent(previous)&&groundAATargetable(previous)&&groundSeenBy(f.team,previous)&&
        !(melee?.multi&&previous.groundWasFlight?.dogfight?.group===melee)){
        const range=groundAARange(f,previous);
        if(!f.groundAATarget&&(groundUsesFlightBodies(f,previous)?groundBodiesWithinReach(f,previous,range):
          groundDistanceTo(f,previous)<=range&&groundAAHeightAllows(f,previous.pos,previous)))f.groundAATarget=previous;
      }
      continue;
    }
    const candidates=air.filter(t=>t.team!==f.team&&!t.embarked&&!groundAbsent(t)&&
      !(f.fireTarget===t&&(groundWasCruising(t)||groundWasLowDuel(f,t)))&&
      !(melee?.multi&&t.groundWasFlight?.dogfight?.group===melee)&&groundSeenBy(f.team,t))
      .map(t=>({t,d:groundDistanceTo(f,t)}))
      .filter(({t,d})=>groundUsesFlightBodies(f,t)||d<=groundAARange(f,t));
    if(f.groundKind==='mobileAA'&&f.bodies){
      groundAACompanyFire(f,candidates);
      if(!f.groundAATarget)groundBodyIdleClock(f,'aaT');
      continue;
    }
    const counter=groundWasMixedOpponent(f);
    candidates.sort((a,b)=>Number(b.t===counter)-Number(a.t===counter)||groundAAPriority(f,a.t,b.t)||a.d-b.d);
    const target=candidates.find(({t})=>groundAASolution(f,t))?.t;
    f.groundAATarget=target||null;
    if(!target){if(f.bodies)groundBodyIdleClock(f,'aaT');continue;}
    if(f.bodies){
      f.groundAAResolving=target;
      try{groundBodyFire(f,target,0,true);}finally{f.groundAAResolving=null;}
      continue;
    }
    // 対空の時計を先に進め、同期callbackでも同じ迎撃を重複発射しない。
    const hit=groundUsesFlightBodies(f,target)?groundBodyTarget(f,0,target,groundAARange(f,target),true):null;
    const weapon=groundDirectWeapon(f,target,true,null,hit);
    f.groundAATimer=groundWeaponInterval(weapon,f);
    f.groundAAResolving=target;
    try{
      groundVisualDirect(f,0,target,hit?.j??0,hit?.from??f.pos,hit?.pos??target.pos,true,weapon);
      groundFireDirect(f,target,f.groundPlatoons||1,true,hit?.b??null,weapon);
      groundSupplyShot(f);
    }finally{f.groundAAResolving=null;}
  }
}
