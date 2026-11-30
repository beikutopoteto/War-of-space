/* 同じ陣営・同じ兵科を動かさずに撃ち合わせ、射撃の時計と士気を比較する。 */
const assert=require('node:assert/strict');
const {createControlsContext}=require('../tests/ground-controls.cjs');

const {run}=createControlsContext();
const result=run(`(()=>{
  const round=n=>Number(n.toFixed(3));
  function measure(kind,side,stage,band,km){
    op={ground:'exercise2',groundHQ:{0:'A',1:'F'},stage};
    gameSec=0;fid=1;over=false;fleets=[];engaged.clear();
    groundSites=[];groundForests=[];groundBuildings=[];groundFog=null;groundVisuals=new THREE.Group();
    groundHeight=groundSightHeight=()=>0;groundHeightCacheReset();
    groundSeenBy=()=>true;groundVisualDirect=groundVisualLoss=groundHud=()=>{};
    const spawn=team=>{
      const f=makeFleet(team,groundUnitSpec({name:kind,kind,side,at:[12,18],platoons:1,band}));
      groundInitUnit(f);
      f.pos.set(team*km*GROUND_SCALE,band==='ground'?0:groundBandHeight(band),0);
      f.heading.set(team?-1:1,0,0);
      f.band=band;
      f.groundVisible=[true,true];
      return f;
    };
    const a=spawn(0),b=spawn(1);
    fleets=[a,b];a.fireTarget=b;b.fireTarget=a;
    if(kind==='fighter'){
      for(const [f,target] of [[a,b],[b,a]]){
        const track=groundAirSquadTrack(f);
        track.target=target;
        for(const body of track.bodies)body.phase='tail';
      }
    }
    const first=groundDirectWeapon(a,b);
    const interval=groundWeaponInterval(first,a),max=b.groundMaxHp;
    const hp=[null,null],morale=[null,null];
    const sample=(i)=>{
      hp[i]=round(100*b.hpPool/max);
      morale[i]=b.groundMorale==null?null:round(b.groundMorale);
    };
    const dt=.025;
    for(let tick=1;tick<=900/dt;tick++){
      gameSec=tick*dt;
      if(a.alive&&b.alive){
        // 先に弾を撃ち切るかの比較を除き、全弾を同じ補給状態で撃つ。
        a.groundSupply=groundSupplyUnitMax(a);b.groundSupply=groundSupplyUnitMax(b);
        groundBodyFire(a,b,dt);
        if(b.alive)groundBodyFire(b,a,dt);
      }
      if(tick===5/dt)sample(0);
      if(tick===10/dt)sample(1);
      if((!a.alive||!b.alive)&&tick>=10/dt)break;
    }
    return {kind,side,stage,hpStart:round(max),power:round(first.power),armorFactor:round(first.armorFactor),
      interval:round(interval),hpAt5And10:hp,moraleAt5And10:morale,remainingHp:round(a.hpPool+b.hpPool)};
  }
  // 先に落ちる時刻は damage の撃破処理から測る。物理移動・補給回復・乱数は固定。
  const originalRandom=Math.random,originalDamage=damage;
  let firstLoss,firstHit;
  Math.random=()=>.99;
  damage=(t,...args)=>{
    const morale=t.groundMorale,hp=t.hpPool;
    originalDamage(t,...args);
    if(firstHit==null&&t.hpPool<hp)firstHit={lossPct:round(100*(hp-t.hpPool)/t.groundMaxHp),
      moraleLost:Number.isFinite(morale)?round(morale-t.groundMorale):null};
    if(!t.alive&&firstLoss==null)firstLoss=gameSec;
  };
  const matchups=[];
  try{
    for(const [kind,side,band,km] of [
      ['vehicle','earth','ground',2],['infantry','earth','ground',.5],
      ['heavyInfantry','earth','ground',2],['was','mars','ground',2],['fighter','earth','low',1]
    ]){
      for(const stage of [0,1]){
        firstLoss=firstHit=null;
        const row=measure(kind,side,stage,band,km);
        matchups.push({...row,...firstHit,defeat:firstLoss==null?null:round(firstLoss)});
      }
    }
  }finally{Math.random=originalRandom;damage=originalDamage;}
  const base=window.WOS_GROUND_RULES;
  const faction=[...GROUND_REPUBLIC_LAND].flatMap(kind=>[0,1].map(stage=>{
    const spec=team=>groundUnitRules({groundKind:kind,team,groundTechStage:stage},base);
    const earth=spec(0),mars=spec(1);
    const close=(a,b)=>Math.abs(a-b)<1e-9;
    const weapons=earth.weapons??[];
    return {kind,stage,earthHp:round(earth.hp),marsHp:round(mars.hp),
      valid:close(mars.hp,earth.hp*.8)&&close(mars.dmg,earth.dmg*.8)&&
        mars.armor===earth.armor&&mars.speed===earth.speed&&mars.fireRangesKm===earth.fireRangesKm&&
        weapons.every((w,i)=>close(mars.weapons[i].power,w.power*.8)&&mars.weapons[i].pen===w.pen)};
  }));
  const linked=[0,1].map(stage=>{
    const unit=(groundKind,team=0)=>({groundKind,team,groundTechStage:stage});
    const rules=groundRulesFor(unit('scout'),base);
    const drone=groundDroneSpec(unit('scout'),base),mars=groundDroneSpec(unit('scout',1),base);
    const was=groundUnitRules(unit('was',1),base),rocket=was.weapons.at(-1);
    const plate=was.armor.front,body={alive:true};
    return {stage,bridge:rules.engineering.hp,shipDamage:round(groundSeaStats('bb',false,stage).dmg),
      attackBomb:groundUnitRules(unit('attack'),base).bombs.damagePerBody,
      supportBomb:rules.strike.supportAircraft.damagePerBody,infrared:rules.infrared.damagePerBody,
      flares:groundUnitRules(unit('supportAircraft'),base).countermeasures.flaresPerAircraft,
      droneRange:drone.rangeKm,dronePower:drone.weapon.power,republicDronePower:round(mars.weapon.power),
      dronePen:drone.weapon.pen,republicDronePen:mars.weapon.pen,
      wasArmorBlock:groundWasReactiveArmor(body,{...rocket,plate}),rocketInterval:rules.strike.guidedRocket.burstInterval};
  });
  return {matchups,faction,linked};
})()`);

console.table(result.matchups);
console.table(result.faction.filter(r=>r.stage===1));
console.table(result.linked);
assert(result.faction.every(r=>r.valid));
for(let i=0;i<result.matchups.length;i+=2){
  const [initial,max]=result.matchups.slice(i,i+2);
  assert.equal(initial.armorFactor,max.armorFactor);
  assert(Math.abs(initial.hpStart-max.hpStart*.35)<1e-9);
  assert(Math.abs(initial.interval-max.interval*1.5)<.002);
  assert(initial.defeat!=null&&max.defeat!=null);
  assert.equal(initial.moraleLost,max.moraleLost);
}
assert.equal(result.linked[0].wasArmorBlock,result.linked[1].wasArmorBlock);
