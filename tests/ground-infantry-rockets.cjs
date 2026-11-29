const assert=require('node:assert/strict');
const {createGroundContext}=require('./ground-landing.cjs');

function nodeChecks(){
  const {run}=createGroundContext();
  return run(`(() => {
    const rows=[],check=(name,ok)=>rows.push({name,ok:!!ok});
    const close=(a,b)=>Math.abs(a-b)<1e-7;
    const kinds=[['infantry',12,.01,.5,300],['commando',12,.1,.5,300],['mechanicalAssault',18,.005,.8,500]];
    const shots=[];
    const fresh=(supply=false)=>{
      op={ground:'exercise2',groundHQ:supply?{0:'A',1:'B'}:null,wipeLose:false};
      fleets=[];groundSites=[];groundBuildings=[];groundForests=[];groundVisuals=new THREE.Group();
      groundPass=()=>true;groundSeenBy=()=>true;groundHeight=groundSightHeight=()=>0;
      groundHeightCacheReset();gameSec=0;over=false;engaged.clear();shots.length=0;
    };
    const unit=(kind,team=0,x=0,band='ground')=>{
      const f=makeFleet(team,{groundKind:kind,name:kind,type:'cv',n:1,scale:.3,pos:[x,0],band,stance:'evade'});
      fleets.push(f);groundInitUnit(f);
      f.band=band;f.pos.y=band==='low'?GROUND_SCALE:groundUnitHeight(f);
      f.groundVisible=[true,true];f.heading.set(team?-1:1,0,0);
      return f;
    };
    const withRoll=(value,fire)=>{
      const random=Math.random;Math.random=()=>value;
      try{return fire();}finally{Math.random=random;}
    };
    const oneShooter=f=>{
      for(const body of f.bodies)body.shotT=body.aaT=100;
      const body=f.bodies[0];body.shotT=body.aaT=0;
      return body;
    };
    const tough=t=>{for(const body of t.bodies)body.hp=body.max=1000;groundBodySync(t);};
    groundVisualDirect=(f,i,t,j,from,to,aa,weapon)=>shots.push({f,i,aa,weapon});

    for(const [kind,airPower,chance,range,morale] of kinds){
      fresh(true);
      const f=unit(kind),tank=unit('vehicle',1,1),plane=unit('fighter',1,1,'low');
      const shooter=oneShooter(f),rocket=groundDirectWeapon(f,tank,false,shooter),air=groundDirectWeapon(f,plane,true,shooter);
      f.order={type:'attack',target:tank};
      const initialMorale=f.groundMorale;
      withRoll(.99,()=>groundBodyFire(f,tank,0));
      check(kind+' 対戦車ロケット威力10・射撃間隔6・初期士気',
        rocket.power===10&&rocket.pen===700&&rocket.shaped&&rocket.luckyKill===chance&&rocket.fx==='rocket'&&
        shots.length===1&&shooter.shotT===6&&initialMorale===morale);
      const hp=plane.hpPool,oldDps=f.dmg*groundFireFactor(f,plane,true)*groundSupplyAttackFactor(f)*
        groundRuleSet().combat.damageScale*(1-groundAirEvasion(plane))/groundBodiesPerPlatoon(f);
      withRoll(.99,()=>groundAutoAAStep(0));
      check(kind+' 対空ロケットは6秒間隔・従来の秒間打撃と射程',
        air.power===airPower&&air.airOnly&&air.luckyKill===chance&&air.fx==='rocket'&&
        groundAARange(f)===range*GROUND_SCALE&&shooter.aaT===6&&close((hp-plane.hpPool)/6,oldDps)&&
        shots.length===2&&shots.at(-1).aa);

      for(const [target,band,evasion,aa] of [['vehicle','ground',.25,false],['was','ground',.3,false],
        ['was','cruise',.6,true],['fighter','low',.65,true]]){
        fresh(true);
        const f=unit(kind),t=unit(target,1,1,band),body=t.bodies[1];
        t.eva=.25;
        tough(t);body.hp=50;groundBodySync(t);
        f.order={type:'attack',target:t};
        const weapon=groundDirectWeapon(f,t,aa,f.bodies[0]),fire=()=>groundFireDirect(f,t,1/groundBodiesPerPlatoon(f),aa,body,weapon);
        if(aa)f.groundAAResolving=t;
        const hp=t.hpPool,threshold=chance*(1-evasion);
        withRoll(threshold+1e-8,fire);
        const survived=body.alive,remaining=body.hp,before=t.hpPool;
        withRoll(threshold-1e-8,fire);
        check(kind+' ラッキーパンチは '+target+' '+band+' の回避を反映し、狙った1体だけを撃破',
          survived&&!body.alive&&remaining>0&&close(before-t.hpPool,remaining)&&
          t.bodies.every(b=>b===body||b.hp===1000)&&t.alive&&t.hpPool<hp&&engaged.size===1);
      }
    }

    fresh(true);
    const f=unit('apc'),tank=unit('vehicle',1,1),plane=unit('fighter',1,1,'low'),truck=unit('supply',0,-1);
    tough(tank);tough(plane);
    const shooter=oneShooter(f),initial=f.bodies.every(body=>body.missilesLeft===4);
    const fireGround=dt=>{gameSec+=dt;groundBodyFire(f,tank,dt);};
    const fireAir=dt=>{gameSec+=dt;groundAutoAAStep(dt);};
    fireGround(0);
    const first=shots.at(-1)?.weapon,firstTimer=shooter.shotT;
    fireAir(0);
    const shared=shooter.missilesLeft===3&&shots.at(-1)?.weapon.power===3;
    fireGround(2.3);
    const wait=shooter.missilesLeft===3&&shots.length===2;
    fireGround(.11);fireGround(2.4);fireGround(2.4);
    check('APCは1両4発、対地・対空で弾庫と間隔を共有',initial&&first?.power===10&&first.pen===2000&&
      first.top&&first.shaped&&first.air&&first.fx==='missile'&&firstTimer===2.4&&shared&&wait&&
      shooter.missilesLeft===0&&f.bodies.slice(1).every(body=>body.missilesLeft===4));
    fireGround(2.4);
    const hp=plane.hpPool,cannon=groundDirectWeapon(f,plane,true,shooter);
    const withoutAirFactor=cannon.power*groundFireFactor(f,plane,true)*groundSupplyAttackFactor(f)*
      groundRuleSet().combat.damageScale*(1-groundAirEvasion(plane))*cannon.armorFactor/groundBodiesPerPlatoon(f);
    fireAir(1);
    check('APCの弾切れ後は主砲、対空の打撃は0.3倍',shots.at(-2)?.weapon.power===3&&
      !shots.at(-2)?.aa&&shots.at(-1)?.weapon.power===3&&shots.at(-1)?.aa&&cannon.pen===200&&
      close(hp-plane.hpPool,withoutAirFactor*.3)&&!groundParallelWeapons(f,tank).length);
    f.groundSupply=groundSupplyUnitMax(f);f.groundMorale=groundMoraleUnitMax(f);
    const r=groundSupplyRules(),stock=truck.groundSupply,needed=groundSupplyNeeds(f,r,false);
    groundSupplyStartTrip(f);
    const restored=groundSupplyGiveMissiles(truck,f,r);
    check('補給部隊はAPCの空の弾庫だけを4発に戻す',needed&&restored&&shooter.missilesLeft===4&&
      f.bodies.every(body=>body.missilesLeft===4)&&close(stock-truck.groundSupply,4*r.missileRefillCost)&&
      !groundSupplyNeeds(f,r,false)&&!f.groundSupplyTrip&&groundDirectWeapon(f,plane,true,shooter).power===10);
    fireAir(1.01);
    check('補給後のAPCは対空でも主砲よりミサイルを優先',shots.at(-1)?.aa&&shots.at(-1)?.weapon.power===10&&
      shooter.aaT===2.4&&shooter.missilesLeft===3);
    return rows;
  })()`);
}

module.exports={nodeChecks};
if(require.main===module){
  const rows=nodeChecks(),bad=rows.filter(r=>!r.ok);
  console.log(`歩兵ロケット・APC ${rows.length-bad.length}/${rows.length}`);
  assert.equal(bad.length,0,JSON.stringify(bad,null,2));
  require('../tools/ground-ordnance-shots.cjs').checkSelectedOrdnance().catch(error=>{
    console.error(error);process.exitCode=1;
  });
}
