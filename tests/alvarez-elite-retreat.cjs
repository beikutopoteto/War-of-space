/* 作業票 M1: アルバレス隊の elite 倍率（出た隊のみ）・70%撤退・非リスポーン・作戦データの単体点検（Node のみ）。 */
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('node:assert/strict');

const read=rel=>fs.readFileSync(path.join(__dirname,'..',rel),'utf8');

function vec(x=0,y=0,z=0){
  return {
    x,y,z,
    set(nx,ny,nz){this.x=nx;this.y=ny;this.z=nz;return this;},
    copy(o){this.x=o.x;this.y=o.y;this.z=o.z;return this;},
    clone(){return vec(this.x,this.y,this.z);},
    add(o){this.x+=o.x;this.y+=o.y;this.z+=o.z;return this;},
    sub(o){this.x-=o.x;this.y-=o.y;this.z-=o.z;return this;},
    setY(ny){this.y=ny;return this;},
    normalize(){const l=Math.hypot(this.x,this.y,this.z)||1;this.x/=l;this.y/=l;this.z/=l;return this;},
    addScaledVector(v,s){this.x+=v.x*s;this.y+=v.y*s;this.z+=v.z*s;return this;},
    distanceToSquared(o){return (this.x-o.x)**2+(this.z-o.z)**2;}
  };
}

let passed=0;
function test(name,fn){
  fn();
  passed++;
  console.log('PASS:',name);
}

// 1. data/operations.js のメソポタミア作戦データの確認
const dataCtx=vm.createContext({window:{},Math,Object,Array,Number,String,Set,Map});
dataCtx.window=dataCtx;
for(const f of ['data/ships.js','data/ground-rules.js','data/operations.js']){
  vm.runInContext(read(f),dataCtx,{filename:f});
}
const meso=dataCtx.WOS_DATA.operations.find(o=>o.id==='mesopotamia');
assert(meso,'mesopotamia operation exists');

test('11:00 enemyReserve has no W.A.S. and uses 第5 戦車中隊',()=>{
  const ev=meso.groundScript.events.find(e=>e.id==='enemyReserve');
  assert.equal(ev.when.at,360);
  const spawnUnits=ev.do.find(a=>a.spawn).spawn.units;
  assert.equal(spawnUnits.some(u=>u.kind==='was'),false);
  assert.equal(spawnUnits.some(u=>u.name==='機甲予備 第5 戦車中隊'&&u.kind==='vehicle'),true);
  const rikoSay=ev.do.find(a=>a.say&&a.say[0]==='リコ軍曹').say[1];
  assert.equal(rikoSay.includes('W.A.S.'),false);
  assert.equal(rikoSay.endsWith('市街西方の敵機甲予備です。'),true);
});

test('04:00 reliefMain spawns 2 W.A.S. companies including Alvarez with elite & retreat',()=>{
  const force=meso.groundForces.find(f=>f.id==='alvarez');
  assert(force,'alvarez groundForce exists');
  assert.equal(force.team,1);
  assert.equal(force.troops,200);
  assert.equal(force.respawn,false);

  const ev=meso.groundScript.events.find(e=>e.id==='reliefMain');
  assert.equal(ev.when.at,1380);
  const allUnits=ev.do.flatMap(a=>a.forceSurge?.units||a.spawn?.units||[]);
  const wasUnits=allUnits.filter(u=>u.kind==='was');
  assert.equal(wasUnits.length,2);
  const normalWas=wasUnits.find(u=>u.name==='解囲主攻 陸戦W.A.S.中隊');
  const alvarez=wasUnits.find(u=>u.name==='先進開発局 アルバレス隊');
  assert(normalWas&&!normalWas.elite,'normal W.A.S. has no elite');
  assert(alvarez&&alvarez.force==='alvarez','alvarez belongs to force alvarez');
  assert.deepEqual({...alvarez.elite},{attack:1.25,hp:1.25,evade:.10,speed:1.2,supply:1.5});
  assert.equal(alvarez.retreat.hpRatio,.7);
});

// 2. elite 倍率（hp, speed, attack, evade, supply）が出た隊だけに掛かること
test('elite multipliers apply only to the elite unit (hp, speed, attack, evade, supply)',()=>{
  const stateSrc=read('battle/state.js');
  const groundSrc=read('battle/ground.js');
  const supplySrc=read('battle/ground-supply.js');

  const extractFn=(src,name)=>{
    const re=new RegExp(`function ${name}\\s*\\(`);
    const m=re.exec(src);
    assert(m,`function ${name} not found`);
    let i=src.indexOf('{',m.index),depth=0;
    for(;i<src.length;i++){
      if(src[i]==='{')depth++;
      else if(src[i]==='}'){depth--;if(depth===0)return src.slice(m.index,i+1);}
    }
    throw new Error(`unclosed ${name}`);
  };

  const ev=meso.groundScript.events.find(e=>e.id==='reliefMain');
  const allUnits=ev.do.flatMap(a=>a.forceSurge?.units||a.spawn?.units||[]);
  const normalSpec=allUnits.find(u=>u.name==='解囲主攻 陸戦W.A.S.中隊');
  const alvarezSpec=allUnits.find(u=>u.name==='先進開発局 アルバレス隊');

  const ctx=vm.createContext({
    window:dataCtx.window,
    WOS_DATA:dataCtx.WOS_DATA,
    WOS_GROUND_RULES:dataCtx.WOS_GROUND_RULES,
    THREE:{Vector3:function(x,y,z){return vec(x,y,z);}},
    op:{ground:'baghdad',groundHQ:{0:'A',1:'B'},stage:meso.stage},
    gameSec:1380,
    HP_K:1,
    SPEED_K:1,
    GROUND_SCALE:1,
    fid:1,
    CARRIERS:new Set(),
    SHAPES:{cv:true,gen:true},
    groundStageOf:u=>({earth:1,mars:1}),
    groundUnitRules:u=>({name:'陸戦型 W.A.S.',hp:160,dmg:10,speed:4.2,evasion:.25}),
    groundWasFlying:()=>false,
    groundAirEvasion:()=>null,
    groundRuleSet:()=>({
      combat:{damageScale:1,infantryCover:{},commandoCoverPower:1},
      wasCombat:{dogfight:{damageScale:1,duelEvasionMax:.6,duelEvasionGapFactor:4,cannonEvasionFactor:.5,cannonMaxEvasion:.5},reactiveArmor:{penetrationRatio:.7,fixedDamageFactor:.5}},
      airCombat:{moraleFactor:1},
      supply:{max:100,moraleMax:{}}
    }),
    groundRulesFor:()=>({wasCombat:{dogfight:{damageScale:1,duelEvasionMax:.6,duelEvasionGapFactor:4,cannonEvasionFactor:.5,cannonMaxEvasion:.5}}}),
    groundDamageFactor:()=>({h:1,m:1}),
    groundFlyingAircraft:()=>false,
    groundWasDuelOpponents:()=>false,
    groundWasMixedOpponent:()=>null,
    groundWasReactiveArmor:()=>1,
    groundMoraleHit:(t,hit)=>hit,
    groundSupplyActive:()=>true,
    groundAirSupplyActive:()=>true,
    groundSupplyLand:()=>true,
    groundSupplyAir:()=>false,
    groundSupplyRules:()=>({max:100,moraleMax:{}}),
    groundSupplyCapFactor:()=>1,
    groundMoraleMax:()=>100,
    groundSupplyUnitMax:()=>100,
    groundMoraleUnitMax:()=>100,
    groundSupplyInitUnit:f=>{f.groundSupply=100;f.groundMorale=100;},
    shipClasses:()=>['cv'],
    makeHangars:()=>[],
    mkUnitLabel:()=>({classList:{add(){}},matches:()=>true,querySelector:()=>({}),appendChild(){},insertAdjacentHTML(){}}),
    Math,Object,Array,Number,Set,Map,Infinity,Number_isFinite:Number.isFinite
  });
  vm.runInContext(
    extractFn(stateSrc,'makeFleet')+'\n'+
    extractFn(groundSrc,'groundTargetEvasion')+'\n'+
    extractFn(groundSrc,'groundDamageAmount')+'\n'+
    extractFn(supplySrc,'groundSupplySpend'),
    ctx
  );

  const toFleetSpec=u=>({type:'cv',n:1,scale:.3,alt:0,...u,groundKind:u.kind,pos:[0,0]});
  const normal=ctx.makeFleet(1,toFleetSpec(normalSpec));
  const alvarez=ctx.makeFleet(1,toFleetSpec(alvarezSpec));

  // hp × 1.25, speed × 1.2
  assert.equal(alvarez.hp,normal.hp*1.25);
  assert.equal(alvarez.hpPool,normal.hpPool*1.25);
  assert.equal(alvarez.speed,normal.speed*1.2);
  assert.equal(normal.hp,160);
  assert.equal(normal.speed,4.2);

  // evade + 0.10
  const evNormal=ctx.groundTargetEvasion(normal,ctx.groundRuleSet());
  const evAlvarez=ctx.groundTargetEvasion(alvarez,ctx.groundRuleSet());
  assert(Math.abs(evAlvarez-(evNormal+.10))<1e-9,`evade diff: ${evAlvarez} vs ${evNormal}`);

  // attack × 1.25
  const target={team:0,groundKind:'vehicle',eva:0,band:'ground'};
  const dmgNormal=ctx.groundDamageAmount(target,100,normal,null,{armorFactor:1,morale:1},null);
  const dmgAlvarez=ctx.groundDamageAmount(target,100,alvarez,null,{armorFactor:1,morale:1},null);
  assert(Math.abs(dmgAlvarez-dmgNormal*1.25)<1e-9,`attack diff: ${dmgAlvarez} vs ${dmgNormal}`);

  // supply endurance × 1.5 (consumption divided by 1.5)
  normal.groundSupply=100;
  alvarez.groundSupply=100;
  ctx.groundSupplySpend(normal,30);
  ctx.groundSupplySpend(alvarez,30);
  assert.equal(normal.groundSupply,70);
  assert(Math.abs(alvarez.groundSupply-80)<1e-9,`supply remaining: ${alvarez.groundSupply}`);
});

// 3. 70% 未満で撤退に入り、出口で退出して出直さないこと
test('Alvarez retreats below 70% HP, says radio once, exits without mark, and never respawns',()=>{
  const scriptSrc=read('battle/ground-script.js');
  const logs=[],orders=[];
  const fleets=[];
  const sites=[
    {id:'A',x:52,y:40,pos:vec(52,0,40),owner:0,captureRadius:3,contested:false,capturingTeam:null,progress:[0,0]},
    {id:'B',x:47,y:38,pos:vec(47,0,38),owner:1,captureRadius:3,contested:false,capturingTeam:null,progress:[0,0]}
  ];
  const ctx=vm.createContext({
    op:{
      ground:'baghdad',
      groundHQ:{0:'A',1:'B'},
      groundForces:[{id:'alvarez',team:1,name:'先進開発局 アルバレス隊',echelon:'company',troops:200,respawn:false}],
      groundScript:{events:[]}
    },
    gameSec:1380,
    over:false,
    GROUND_SCALE:1,
    fleets,
    groundSites:sites,
    groundSupplyNet:null,
    groundData:()=>({meta:{widthKm:80,heightKm:80,cellKm:1}}),
    groundMapX:x=>x,
    groundMapY:z=>z,
    groundPoint:(x,y)=>vec(x,0,y),
    groundDistanceTo:(f,s)=>Math.hypot(f.pos.x-s.pos.x,f.pos.z-s.pos.z),
    groundSupplyLand:()=>true,
    groundAbsent:f=>!!f.groundApproach||!!f.groundExited,
    groundCommandAllowed:()=>true,
    groundClearOrders:f=>{f.order=null;f.queue=[];},
    groundCancelWork:()=>{},
    unselect:()=>{},
    groundSelectionDraw:()=>{},
    buildRoster:()=>{},
    updateRoster:()=>{},
    groundUpdateSight:()=>{},
    order:(f,o)=>{f.order=o;orders.push({id:f.id,order:o});},
    logEvent:(speaker,text)=>logs.push({speaker,text}),
    Math,Map,Set,Array,Object,Int32Array,Uint8Array,Number,Error,JSON
  });
  vm.runInContext(scriptSrc,ctx);
  ctx.groundScriptReset();

  const alvarez={
    id:99,team:1,name:'先進開発局 アルバレス隊',groundKind:'was',band:'ground',
    force:'alvarez',stance:'engage',alive:true,n:1,hp:200,hpPool:800,groundMaxHp:800,
    pos:vec(30,0,28),everSeen:true,groundExited:false,groundApproach:null,groundApproachEntry:[.5,34],
    groundDrone:false,groundConvoy:false,embarked:false,
    el:{style:{visibility:'visible'}},
    retreat:{hpRatio:.7,at:[2,34],radiusKm:2.5,say:['リコ軍曹','少佐、敵の新型 W.A.S. が後退していきます！ ……深追いはしなくていいです。飛行場の南を固めましょう。']}
  };
  fleets.push(alvarez);
  ctx.groundForceOnSpawned(alvarez);
  ctx.groundForceCheck();

  // ちょうど 70%（560/800）ではまだ撤退しない
  alvarez.hpPool=560;
  ctx.groundScriptRetreatStep();
  assert.equal(!!alvarez.groundRetreating,false);
  assert.equal(logs.length,0);
  assert.equal(ctx.groundForceStatus()[0].retreating,false);

  // 70% 未満（559/800）で撤退開始
  alvarez.hpPool=559;
  ctx.groundScriptRetreatStep();
  assert.equal(alvarez.groundRetreating,true);
  assert.equal(logs.length,1);
  assert.equal(logs[0].speaker,'リコ軍曹');
  assert.equal(orders.length,1);
  assert.equal(orders[0].order.type,'move');
  assert.equal(orders[0].order.dest.x,.5);
  assert.equal(orders[0].order.dest.z,34);
  assert.equal(vm.runInContext('groundScriptState.marks.length',ctx),0,'no visible exit mark on map');
  assert.equal(ctx.groundForceStatus()[0].retreating,true);

  // もう一度ステップしても通信は重複しない
  ctx.groundScriptRetreatStep();
  assert.equal(logs.length,1);

  // 出口に到達すると盤から退出、帳簿も整合、出直さない
  alvarez.pos.set(.5,0,34);
  ctx.groundScriptExitStep();
  assert.equal(alvarez.groundExited,'retreat:99');
  ctx.groundForceCheck();
  const stAfterExit=ctx.groundForceStatus()[0];
  assert.equal(stAfterExit.onBoard,0);
  assert.equal(stAfterExit.queued,0);
  assert.equal(stAfterExit.retreating,true);

  // 時間が進んでも出直さない
  ctx.gameSec=1500;
  ctx.groundForceStep(true);
  assert.equal(ctx.groundForceStatus()[0].onBoard,0);
  assert.equal(ctx.groundForceStatus()[0].queued,0);
});

test('Alvarez does not respawn if destroyed before retreating',()=>{
  const scriptSrc=read('battle/ground-script.js');
  const fleets=[];
  const ctx=vm.createContext({
    op:{
      ground:'baghdad',
      groundHQ:{0:'A',1:'B'},
      groundForces:[{id:'alvarez',team:1,name:'先進開発局 アルバレス隊',echelon:'company',troops:200,respawn:false}],
      groundScript:{events:[]}
    },
    gameSec:1380,over:false,GROUND_SCALE:1,fleets,
    groundSites:[{id:'B',x:47,y:38,pos:vec(47,0,38),owner:1,captureRadius:3,contested:false,capturingTeam:null,progress:[0,0]}],
    groundSupplyNet:null,groundData:()=>({meta:{widthKm:80,heightKm:80,cellKm:1}}),
    groundMapX:x=>x,groundMapY:z=>z,groundSupplyLand:()=>true,groundAbsent:()=>false,
    Math,Map,Set,Array,Object,Int32Array,Uint8Array,Number,Error,JSON
  });
  vm.runInContext(scriptSrc,ctx);
  ctx.groundScriptReset();
  const alvarez={
    id:101,team:1,name:'先進開発局 アルバレス隊',groundKind:'was',band:'ground',
    force:'alvarez',stance:'engage',alive:true,n:1,hp:200,hpPool:800,groundMaxHp:800,
    pos:vec(30,0,28),groundExited:false,groundApproach:null,groundDrone:false,groundConvoy:false,embarked:false
  };
  fleets.push(alvarez);
  ctx.groundForceOnSpawned(alvarez);
  alvarez.alive=false;alvarez.hpPool=0;
  ctx.groundForceOnDestroyed(alvarez);
  ctx.groundForceCheck();
  assert.equal(ctx.groundForceStatus()[0].queued,0);
  assert.equal(ctx.groundForceStatus()[0].lost,1);
  ctx.gameSec=1500;
  ctx.groundForceStep(true);
  assert.equal(ctx.groundForceStatus()[0].onBoard,0);
});

console.log(`ALL ${passed}/${passed} PASSED`);
