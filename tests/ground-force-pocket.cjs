/* 作業票7c: 包囲の中の出直し・脱出攻撃・降伏・帳簿不変条件の単体テスト（Node のみ、早送りなし）。 */
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('node:assert/strict');
const SRC=fs.readFileSync(path.join(__dirname,'../battle/ground-script.js'),'utf8');

function vec(x,z){
  return {
    x,y:0,z,
    clone(){return vec(this.x,this.z);},
    distanceToSquared(o){return (this.x-o.x)**2+(this.z-o.z)**2;}
  };
}

function makeHarness({forces,sites,edges,units=[],hq={0:'A',1:'B'},widthKm=80,heightKm=80,hasGroundForces=true,confirmSec=0}){
  let nextFleetId=1;
  const logs=[],orders=[];
  const siteObjs=sites.map(s=>({
    id:s.id,x:s.x,y:s.y,pos:vec(s.x,s.y),
    owner:s.owner,captureRadius:s.captureRadius??3,
    contested:!!s.contested,capturingTeam:s.capturingTeam??null,
    progress:s.progress?[...s.progress]:[0,0]
  }));
  const nodeList=[];
  const nodeIndex=new Map();
  const addNode=(id,x,y)=>{
    if(nodeIndex.has(id))return nodeIndex.get(id);
    const idx=nodeList.length;
    nodeIndex.set(id,idx);
    nodeList.push({id,x,y,edges:[],rates:[0,0]});
    return idx;
  };
  const siteNodeMap=new Map();
  for(const s of siteObjs){
    const ni=addNode('site:'+s.id,s.x,s.y);
    siteNodeMap.set(s,ni);
  }
  const edgeObjs=edges.map((e,idx)=>{
    const a=e.aNode?addNode(e.aNode.id,e.aNode.x,e.aNode.y):siteNodeMap.get(siteObjs.find(s=>s.id===e.a));
    const b=e.bNode?addNode(e.bNode.id,e.bNode.x,e.bNode.y):siteNodeMap.get(siteObjs.find(s=>s.id===e.b));
    const obj={a,b,owner:e.owner,open:e.open!==false,contested:!!e.contested};
    nodeList[a].edges.push(idx);
    nodeList[b].edges.push(idx);
    return obj;
  });
  const makeUnit=(team,u)=>{
    const at=u.at||[0,0];
    return {
      id:nextFleetId++,
      team,
      name:u.name||`u${nextFleetId}`,
      groundKind:u.kind||'infantry',
      band:u.band||'ground',
      groundSpawnBand:u.band||'ground',
      groundPlatoons:u.platoons||3,
      force:u.force||null,
      stance:u.stance||'engage',
      ally:!!u.ally,
      ward:!!u.ward,
      alive:true,
      hpPool:100,
      pos:vec(at[0],at[1]),
      groundExited:false,
      groundDrone:false,
      groundConvoy:false,
      embarked:false
    };
  };
  const fleets=units.map(u=>makeUnit(u.team,u));
  const net={nodes:nodeList,edges:edgeObjs,sites:siteNodeMap,key:'k0',revision:0};
  const ctx=vm.createContext({
    op:{ground:'test',groundHQ:hq,groundPocketConfirmSec:confirmSec,...(hasGroundForces?{groundForces:forces}:{})},
    gameSec:0,
    over:false,
    GROUND_SCALE:1,
    fleets,
    groundSites:siteObjs,
    groundSupplyNet:net,
    groundData:()=>({meta:{widthKm,heightKm,cellKm:1}}),
    groundMapX:x=>x,
    groundMapY:z=>z,
    groundDistanceTo:(f,s)=>Math.hypot(f.pos.x-s.pos.x,f.pos.z-s.pos.z),
    groundSupplyLand:f=>!['fighter','attack','supportAircraft'].includes(f.groundKind),
    groundAbsent:()=>false,
    groundCircleAt:(x,y)=>siteObjs.find(s=>Math.hypot(x-s.x,y-s.y)<=s.captureRadius)||null,
    groundRoadAt:()=>null,
    groundSupplyAt:()=>({rate:0}),
    groundUnitSpec:u=>u,
    makeFleet:(team,spec)=>makeUnit(team,spec),
    logEvent:(speaker,text)=>logs.push({speaker,text}),
    npcGroundForceOrder:(forceId,spec)=>{orders.push({t:ctx.gameSec,forceId,spec});return 1;},
    npcGroundGroupOf:()=>null,
    Math,Map,Set,Array,Object,Int32Array,Uint8Array,Number,Error,JSON
  });
  vm.runInContext(SRC,ctx);
  ctx.groundForceReset();
  const bumpKey=(tag)=>{net.revision++;net.key=tag||`k${net.revision}`;};
  const setSite=(id,patch)=>{
    const s=siteObjs.find(x=>x.id===id);
    Object.assign(s,patch);
    bumpKey();
  };
  const setEdge=(idx,patch)=>{
    Object.assign(edgeObjs[idx],patch);
    bumpKey();
  };
  const killUnit=(u)=>{
    u.alive=false;u.hpPool=0;
    ctx.groundForceOnDestroyed(u);
  };
  return {ctx,siteObjs,edgeObjs,fleets,logs,orders,setSite,setEdge,bumpKey,killUnit};
}

const results=[];
function test(name,fn){
  try{fn();results.push({name,ok:true});}
  catch(e){results.push({name,ok:false,error:e.stack||e.message});}
}

// 1. groundForces のない作戦では新しい処理が一切走らない
test('groundForces なしでは早期 return',()=>{
  const h=makeHarness({
    hasGroundForces:false,
    forces:[],
    sites:[{id:'A',x:10,y:40,owner:0},{id:'B',x:50,y:40,owner:1}],
    edges:[{a:'A',b:'B',owner:1}]
  });
  assert.equal(vm.runInContext('groundForceState',h.ctx),null);
  assert.equal(h.ctx.groundForceCheck().ok,true);
  h.ctx.groundForceStep(true);
  assert.equal(h.ctx.groundForceStatus().length,0);
  assert.equal(h.ctx.groundForceLog().length,0);
});

// 2. 輪が閉じる(2拠点)→輪の中で出直し(6km緩和・contested緩和・敵から最遠選択)→輪の外からは出ない
test('輪が閉じる・輪の中の出直し緩和・輪の外からは出さない',()=>{
  const h=makeHarness({
    forces:[
      {id:'enemyMain',team:1,name:'敵主力',echelon:'corps',troops:10000,respawnDelaySec:10},
      {id:'enemyOut',team:1,name:'外周部隊',echelon:'brigade',troops:4000,respawnDelaySec:10}
    ],
    sites:[
      {id:'A',x:70,y:40,owner:0},
      {id:'B',x:45,y:40,owner:1},
      {id:'F',x:35,y:32,owner:1},
      {id:'D',x:20,y:40,owner:1}
    ],
    edges:[
      {a:'B',b:'F',owner:1},
      {a:'B',b:'D',owner:1},
      {a:'D',bNode:{id:'edgeW',x:0,y:40},owner:1},
      {a:'A',bNode:{id:'edgeE',x:80,y:40},owner:0}
    ],
    units:[
      {team:1,force:'enemyMain',kind:'infantry',at:[45,40],name:'主力1'},
      {team:1,force:'enemyMain',kind:'vehicle',at:[45,41],name:'主力2'},
      {team:1,force:'enemyOut',kind:'infantry',at:[20,40],name:'外周1'},
      // 地球部隊を B から 2km、F から 5km の位置に置く（どちらも 6km 未満）
      {team:0,ally:true,ward:true,kind:'infantry',at:[43,40],name:'地球1'}
    ]
  });
  h.ctx.groundForceStep(true);
  h.ctx.groundForceCheck();
  // 開戦時は D 経由で西端につながっているので輪ではない
  assert.equal(h.ctx.groundForceStatus().find(x=>x.id==='enemyMain').inPocket,false);

  // D-B 間の道路を地球所有にして {B, F} を2拠点の輪にする（D は西端につながる外周）
  h.setEdge(1,{owner:0});
  h.ctx.gameSec=3;
  h.ctx.groundForceStep(false);
  h.ctx.groundForceCheck();
  const stMain=h.ctx.groundForceStatus().find(x=>x.id==='enemyMain');
  const stOut=h.ctx.groundForceStatus().find(x=>x.id==='enemyOut');
  assert.equal(stMain.inPocket,true);
  assert.equal(stOut.inPocket,false);

  // F は contested だが占領進行なし（輪の中では出直し可）、B より敵から遠い
  h.setSite('F',{contested:true,capturingTeam:null,progress:[0,0]});
  h.killUnit(h.fleets[0]); // enemyMain の1中隊撃破
  h.ctx.groundForceCheck();
  h.ctx.gameSec=14;
  h.ctx.groundForceStep(false);
  h.ctx.groundForceCheck();
  const resp=h.ctx.groundForceLog().filter(x=>x.reason==='respawn'&&x.force==='enemyMain');
  assert.equal(resp.length,1);
  assert.equal(resp[0].site,'F','輪の中では contested でも占領未進行なら敵から最遠の F を選ぶ');
  assert.equal(resp[0].inPocket,true);

  // 外周部隊は D が塞がっていても輪の中(B/F)には出さない
  h.setSite('D',{contested:true});
  h.killUnit(h.fleets[2]); // enemyOut の1中隊撃破
  h.ctx.gameSec=25;
  h.ctx.groundForceStep(false);
  h.ctx.groundForceCheck();
  const outResp=h.ctx.groundForceLog().filter(x=>x.reason==='respawn'&&x.force==='enemyOut');
  assert.equal(outResp.length,0,'輪の外の控えは輪の中に出さない');
});

// 3. 輪が縮む(残り1拠点)→脱出攻撃(上限12・兵科比・一度だけ)→輪が開いて再閉鎖しても二度目なし→最後の拠点陥落で降伏
test('輪が縮む→脱出攻撃(一度だけ)→降伏(盤上は残る・以後出直さない)',()=>{
  const h=makeHarness({
    forces:[{id:'enemyMain',team:1,name:'敵主力',echelon:'corps',troops:20000,respawnDelaySec:10}],
    sites:[
      {id:'A',x:70,y:40,owner:0},
      {id:'B',x:45,y:40,owner:1},
      {id:'F',x:35,y:32,owner:1},
      {id:'D',x:20,y:40,owner:0}
    ],
    edges:[
      {a:'B',b:'F',owner:1},
      {a:'B',b:'D',owner:0},
      {a:'D',bNode:{id:'edgeW',x:0,y:40},owner:0},
      {a:'A',bNode:{id:'edgeE',x:80,y:40},owner:0}
    ],
    units:[
      // 盤上 3中隊: infantry 2, vehicle 1 -> 脱出 12中隊は infantry 8, vehicle 4 になるはず
      {team:1,force:'enemyMain',kind:'infantry',at:[45,40],name:'主力1'},
      {team:1,force:'enemyMain',kind:'infantry',at:[45,41],name:'主力2'},
      {team:1,force:'enemyMain',kind:'vehicle',at:[46,40],name:'主力3'}
    ]
  });
  h.ctx.groundForceStep(true);
  assert.equal(h.ctx.groundForceStatus()[0].inPocket,true);
  assert.equal(h.ctx.groundForceStatus()[0].breakoutCount,0);

  // F を地球に渡す -> 輪の拠点が B の1つだけになり脱出攻撃発火
  h.setSite('F',{owner:0});
  h.setEdge(0,{owner:0});
  h.ctx.gameSec=3;
  h.ctx.groundForceStep(false);
  h.ctx.groundForceCheck();
  const afterBreakout=h.ctx.groundForceStatus()[0];
  assert.equal(afterBreakout.breakoutCount,1);
  assert.equal(afterBreakout.onBoard,15,'元の3＋脱出12＝15中隊');
  const breakoutSpawns=h.ctx.groundForceLog().filter(x=>x.reason==='breakout'&&x.kind);
  assert.equal(breakoutSpawns.filter(x=>x.kind==='infantry').length,8);
  assert.equal(breakoutSpawns.filter(x=>x.kind==='vehicle').length,4);
  assert.equal(h.orders.length,1);
  assert.equal(h.orders[0].forceId,'enemyMain');
  assert.equal(h.orders[0].spec.zone,'F','一番近い輪の外の非敵本営拠点 F へ突き抜ける');

  // 輪を一度開いてから再度閉じても2度目の脱出攻撃は出ない
  h.setSite('D',{owner:1});h.setEdge(1,{owner:1});h.setEdge(2,{owner:1});
  h.ctx.gameSec=6;h.ctx.groundForceStep(false);h.ctx.groundForceCheck();
  assert.equal(h.ctx.groundForceStatus()[0].inPocket,false);
  h.setSite('D',{owner:0});h.setEdge(1,{owner:0});h.setEdge(2,{owner:0});
  h.ctx.gameSec=9;h.ctx.groundForceStep(false);h.ctx.groundForceCheck();
  assert.equal(h.ctx.groundForceStatus()[0].breakoutCount,1);
  assert.equal(h.ctx.groundForceStatus()[0].onBoard,15,'二度目は出さない');

  // 1中隊撃破して待機列を1つ積んだ状態で B を落とす -> 降伏
  h.killUnit(h.fleets[0]);
  assert.equal(h.ctx.groundForceStatus()[0].queued,1);
  h.ctx.groundForceCheck();
  h.setSite('B',{owner:0});
  h.ctx.gameSec=12;
  h.ctx.groundForceStep(false);
  h.ctx.groundForceCheck();
  const afterSurrender=h.ctx.groundForceStatus()[0];
  assert.equal(afterSurrender.hasSurrendered,true);
  assert.equal(afterSurrender.queued,0,'降伏で待機列は0');
  assert.equal(afterSurrender.onBoard,14,'盤上の14中隊は消されない');
  assert.equal(afterSurrender.surrendered,20000-200*1-200*14,'控え分(17000)だけ降伏');
  assert.equal(afterSurrender.left,200*14);
  assert.equal(afterSurrender.reserve,0);
  assert.equal(h.logs.length,1);
  assert.equal(h.logs[0].text,'市街の敵主力、約1.7万が降伏');

  // 降伏後に盤上の中隊が撃破されても出直さない
  h.killUnit(h.fleets[1]);
  h.ctx.groundForceCheck();
  assert.equal(h.ctx.groundForceStatus()[0].queued,0);
  assert.equal(h.ctx.groundForceStatus()[0].onBoard,13);
});

// 4. 控え 0 のときの脱出攻撃と降伏
test('控え 0 のときの脱出攻撃と降伏',()=>{
  const h=makeHarness({
    forces:[{id:'small',team:0,name:'第1打撃群',echelon:'corps',troops:400,respawnDelaySec:10}],
    sites:[
      {id:'A',x:70,y:40,owner:0},
      {id:'N',x:35,y:70,owner:0},
      {id:'C',x:35,y:55,owner:1}
    ],
    edges:[
      {a:'A',bNode:{id:'edgeE',x:80,y:40},owner:0},
      {a:'N',b:'C',owner:1},
      {a:'C',b:'A',owner:1}
    ],
    units:[
      {team:0,ally:true,ward:true,force:'small',kind:'infantry',at:[35,70],name:'第1'},
      {team:0,ally:true,ward:true,force:'small',kind:'vehicle',at:[35,71],name:'第2'}
    ]
  });
  h.ctx.groundForceStep(true);
  h.ctx.groundForceCheck();
  const s1=h.ctx.groundForceStatus()[0];
  assert.equal(s1.inPocket,true);
  assert.equal(s1.breakoutCount,1,'控え0でも脱出命令は1回出る');
  assert.equal(s1.onBoard,2,'追加出撃は0');
  assert.equal(h.orders.length,1);
  assert.equal(h.orders[0].spec.zone,'A','輪の外の自陣拠点 A へ向かう');

  h.setSite('N',{owner:1});
  h.ctx.gameSec=3;
  h.ctx.groundForceStep(false);
  h.ctx.groundForceCheck();
  const s2=h.ctx.groundForceStatus()[0];
  assert.equal(s2.hasSurrendered,true);
  assert.equal(s2.surrendered,0);
  assert.equal(h.logs.length,0,'控え0の降伏は通信を出さない');
});

// 5. 全拠点ふさがり（占領進行中）のとき
test('全拠点ふさがり（占領進行中）では出直し待ち・脱出も0出撃',()=>{
  const h=makeHarness({
    forces:[{id:'blocked',team:1,name:'守備隊',echelon:'brigade',troops:2000,respawnDelaySec:5}],
    sites:[
      {id:'A',x:70,y:40,owner:0},
      {id:'C',x:35,y:55,owner:1,capturingTeam:0,progress:[1,0]}
    ],
    edges:[{a:'A',bNode:{id:'edgeE',x:80,y:40},owner:0},{a:'C',b:'A',owner:0}],
    units:[{team:1,force:'blocked',kind:'infantry',at:[35,55],name:'守1'}]
  });
  h.ctx.groundForceStep(true);
  h.ctx.groundForceCheck();
  assert.equal(h.ctx.groundForceStatus()[0].onBoard,1,'占領進行中なので脱出出撃しない');
  assert.equal(h.ctx.groundForceStatus()[0].breakoutCount,1);
  h.killUnit(h.fleets[0]);
  h.ctx.gameSec=10;
  h.ctx.groundForceStep(false);
  h.ctx.groundForceCheck();
  assert.equal(h.ctx.groundForceStatus()[0].queued,1,'占領進行中は出直し待ちのまま');
});

// 6. 同じ時刻に2つの組が降伏（味方・敵の文言確認含む）
test('同時刻に2つの組が降伏する',()=>{
  const h=makeHarness({
    forces:[
      {id:'ally1',team:0,name:'第1打撃群',echelon:'corps',troops:6000,respawnDelaySec:10},
      {id:'ally2',team:0,name:'第3打撃群',echelon:'division',troops:4000,respawnDelaySec:10}
    ],
    sites:[
      {id:'A',x:70,y:40,owner:0},
      {id:'N',x:35,y:70,owner:0},
      {id:'C',x:35,y:55,owner:1}
    ],
    edges:[
      {a:'A',bNode:{id:'edgeE',x:80,y:40},owner:0},
      {a:'N',b:'C',owner:1},
      {a:'C',b:'A',owner:1}
    ],
    units:[
      {team:0,ally:true,ward:true,force:'ally1',kind:'infantry',at:[35,70],name:'1-1'},
      {team:0,ally:true,ward:true,force:'ally2',kind:'infantry',at:[35,71],name:'3-1'}
    ]
  });
  h.ctx.groundForceStep(true);
  h.ctx.groundForceCheck();
  h.setSite('N',{owner:1});
  h.ctx.gameSec=3;
  h.ctx.groundForceStep(false);
  h.ctx.groundForceCheck();
  const s1=h.ctx.groundForceStatus().find(x=>x.id==='ally1');
  const s2=h.ctx.groundForceStatus().find(x=>x.id==='ally2');
  assert.equal(s1.hasSurrendered,true);
  assert.equal(s2.hasSurrendered,true);
  assert.equal(s1.queued,0);
  assert.equal(s2.queued,0);
  assert.equal(h.logs.length,2);
  // 同じ輪 [N] の脱出攻撃（上限12）を控え 29:19 で割り振り → 8中隊・4中隊出撃、残り控え 4200・3000 が降伏
  assert.equal(h.logs[0].text,'第1打撃群、約0.4万が降伏');
  assert.equal(h.logs[1].text,'第3打撃群、約0.3万が降伏');
});

// 6c. 同じ輪に2つの組がいるとき、脱出攻撃の合計は上限以下で割り振りが控えの比になる
test('同じ輪の2組は合計上限12以下で控えの比（端数は控えの多い組から）・輪で一度だけ',()=>{
  // A: 控え 25 と 10（合計35）→ 12*25/35=8.57, 12*10/35=3.43 → 端数1は控えの多い f1 へ → 9 と 3（計12）
  {
    const h=makeHarness({
      confirmSec:30,
      forces:[
        {id:'f1',team:1,name:'主力',echelon:'corps',troops:5200,respawnDelaySec:10},
        {id:'f2',team:1,name:'守備隊',echelon:'brigade',troops:2200,respawnDelaySec:10}
      ],
      sites:[{id:'A',x:70,y:40,owner:0},{id:'B',x:45,y:40,owner:1}],
      edges:[{a:'A',bNode:{id:'edgeE',x:80,y:40},owner:0},{a:'B',b:'A',owner:0}],
      units:[
        {team:1,force:'f1',kind:'infantry',at:[45,40],name:'主1'},
        {team:1,force:'f2',kind:'vehicle',at:[45,41],name:'守1'}
      ]
    });
    h.ctx.groundForceStep(true);
    h.ctx.groundForceCheck();
    // 30秒未満では出ない
    h.ctx.gameSec=20;h.ctx.groundForceStep(false);h.ctx.groundForceCheck();
    assert.equal(h.ctx.groundForceStatus().find(x=>x.id==='f1').breakoutCount,0);
    assert.equal(h.ctx.groundForceStatus().find(x=>x.id==='f2').breakoutCount,0);
    // 30秒到達で2組まとめて発火
    h.ctx.gameSec=31;h.ctx.groundForceStep(false);h.ctx.groundForceCheck();
    const s1=h.ctx.groundForceStatus().find(x=>x.id==='f1');
    const s2=h.ctx.groundForceStatus().find(x=>x.id==='f2');
    assert.equal(s1.breakoutCount,1);
    assert.equal(s2.breakoutCount,1);
    assert.equal(s1.onBoard-1,9,'f1 は 9 中隊出撃');
    assert.equal(s2.onBoard-1,3,'f2 は 3 中隊出撃');
    assert.equal((s1.onBoard-1)+(s2.onBoard-1),12,'輪の合計は上限 12');
    const bLogs=h.ctx.groundForceLog().filter(x=>x.reason==='breakout'&&!x.kind);
    assert.equal(bLogs.reduce((s,x)=>s+x.count,0),12);
    // さらに30秒進めても二度目は出ない
    h.ctx.gameSec=70;h.ctx.groundForceStep(false);h.ctx.groundForceCheck();
    assert.equal(h.ctx.groundForceLog().filter(x=>x.reason==='breakout'&&!x.kind).length,2);
  }
  // B: 端数が控えの多い組に優先される（控え 100 と 5 → 11.43, 0.57 → 端数1は控えの多い f1 へ → 12 と 0）
  {
    const h=makeHarness({
      forces:[
        {id:'f1',team:1,name:'主力',echelon:'corps',troops:20200,respawnDelaySec:10},
        {id:'f2',team:1,name:'小隊群',echelon:'brigade',troops:1200,respawnDelaySec:10}
      ],
      sites:[{id:'A',x:70,y:40,owner:0},{id:'B',x:45,y:40,owner:1}],
      edges:[{a:'A',bNode:{id:'edgeE',x:80,y:40},owner:0},{a:'B',b:'A',owner:0}],
      units:[
        {team:1,force:'f1',kind:'infantry',at:[45,40],name:'主1'},
        {team:1,force:'f2',kind:'infantry',at:[45,41],name:'小1'}
      ]
    });
    h.ctx.groundForceStep(true);
    h.ctx.groundForceCheck();
    const s1=h.ctx.groundForceStatus().find(x=>x.id==='f1');
    const s2=h.ctx.groundForceStatus().find(x=>x.id==='f2');
    assert.equal(s1.onBoard-1,12,'端数は控えの多い f1 へ');
    assert.equal(s2.onBoard-1,0,'f2 は 0 中隊');
    assert.equal(s2.breakoutCount,1,'同じ脱出攻撃に含めたので breakoutCount=1');
  }
  // C: 控えの合計が上限12未満（5 と 3 → 計 8）なら全控えを出す
  {
    const h=makeHarness({
      forces:[
        {id:'f1',team:1,name:'主力',echelon:'corps',troops:1200,respawnDelaySec:10},
        {id:'f2',team:1,name:'守備隊',echelon:'brigade',troops:800,respawnDelaySec:10}
      ],
      sites:[{id:'A',x:70,y:40,owner:0},{id:'B',x:45,y:40,owner:1}],
      edges:[{a:'A',bNode:{id:'edgeE',x:80,y:40},owner:0},{a:'B',b:'A',owner:0}],
      units:[
        {team:1,force:'f1',kind:'infantry',at:[45,40],name:'主1'},
        {team:1,force:'f2',kind:'infantry',at:[45,41],name:'守1'}
      ]
    });
    h.ctx.groundForceStep(true);
    h.ctx.groundForceCheck();
    const s1=h.ctx.groundForceStatus().find(x=>x.id==='f1');
    const s2=h.ctx.groundForceStatus().find(x=>x.id==='f2');
    assert.equal(s1.onBoard-1,5);
    assert.equal(s2.onBoard-1,3);
  }
});

// 6b. 道が一瞬切れただけでは降伏しない（30 ゲーム秒続いてから）
test('一瞬の切断では降伏せず、30秒続けば降伏する',()=>{
  const mk=()=>makeHarness({
    confirmSec:30,
    forces:[{id:'ally1',team:0,name:'第1打撃群',echelon:'corps',troops:6000,respawnDelaySec:10}],
    sites:[{id:'A',x:70,y:40,owner:0},{id:'N',x:35,y:70,owner:0},{id:'C',x:35,y:55,owner:1}],
    edges:[{a:'A',bNode:{id:'edgeE',x:80,y:40},owner:0},{a:'N',b:'C',owner:1},{a:'C',b:'A',owner:1}],
    units:[{team:0,ally:true,ward:true,force:'ally1',kind:'infantry',at:[35,70],name:'1-1'}]
  });
  const st=(h)=>h.ctx.groundForceStatus().find(x=>x.id==='ally1');
  // 一瞬: N を取られて 10 秒後に取り返す
  let h=mk();
  h.ctx.groundForceStep(true);
  h.setSite('N',{owner:1});
  for(const t of [3,6,9]){h.ctx.gameSec=t;h.ctx.groundForceStep(false);h.ctx.groundForceCheck();}
  assert.equal(st(h).hasSurrendered,false);
  h.setSite('N',{owner:0});
  for(const t of [12,20,40,60]){h.ctx.gameSec=t;h.ctx.groundForceStep(false);h.ctx.groundForceCheck();}
  assert.equal(st(h).hasSurrendered,false);
  assert.equal(h.logs.length,0);
  // 続く: 取られたまま 30 秒
  h=mk();
  h.ctx.groundForceStep(true);
  h.setSite('N',{owner:1});
  h.ctx.gameSec=3;h.ctx.groundForceStep(false);
  assert.equal(st(h).hasSurrendered,false);
  for(const t of [10,20,30,34]){h.ctx.gameSec=t;h.ctx.groundForceStep(false);h.ctx.groundForceCheck();}
  assert.equal(st(h).hasSurrendered,true);
  assert.equal(h.logs.length,1);
});

// 7. 輪の判定キャッシュ（2秒間は再計算しない）と変化時のみログ
test('輪の判定は数秒に1回だけ計算し変化時のみログ',()=>{
  const h=makeHarness({
    forces:[{id:'enemyMain',team:1,name:'敵主力',echelon:'corps',troops:4000}],
    sites:[{id:'B',x:45,y:40,owner:1},{id:'D',x:20,y:40,owner:1}],
    edges:[{a:'B',b:'D',owner:1},{a:'D',bNode:{id:'edgeW',x:0,y:40},owner:1}],
    units:[{team:1,force:'enemyMain',kind:'infantry',at:[45,40],name:'主1'}]
  });
  h.ctx.groundForceStep(false);
  const logCount0=h.ctx.groundForceLog().filter(x=>x.reason==='pocket').length;
  // 0.5秒後に道路を切ってもキャッシュ期間内なのでまだ変わらない
  h.setEdge(0,{owner:0});
  h.ctx.gameSec=0.5;
  h.ctx.groundForceStep(false);
  assert.equal(h.ctx.groundForceLog().filter(x=>x.reason==='pocket').length,logCount0);
  // 2秒後に初めて更新されログが1件増える
  h.ctx.gameSec=2.1;
  h.ctx.groundForceStep(false);
  const pLogs=h.ctx.groundForceLog().filter(x=>x.reason==='pocket');
  assert.equal(pLogs.length,logCount0+1);
  assert.deepEqual(JSON.parse(JSON.stringify(pLogs.at(-1).pockets)),[['B']]);
  // 変化がないままさらに2秒進めてもログは増えない
  h.ctx.gameSec=4.5;
  h.ctx.groundForceStep(false);
  assert.equal(h.ctx.groundForceLog().filter(x=>x.reason==='pocket').length,logCount0+1);
});

// 8. groundForceCheck() が不変条件違反を検出して止める
test('groundForceCheck は不変条件違反で例外を出す',()=>{
  const h=makeHarness({
    forces:[{id:'enemyMain',team:1,name:'敵主力',echelon:'corps',troops:2000}],
    sites:[{id:'B',x:45,y:40,owner:1}],
    edges:[{a:'B',bNode:{id:'edgeW',x:0,y:40},owner:1}],
    units:[{team:1,force:'enemyMain',kind:'infantry',at:[45,40],name:'主1'}]
  });
  h.ctx.groundForceCheck();
  vm.runInContext("groundForceState.byId.get('enemyMain').onBoard=99",h.ctx);
  assert.throws(()=>h.ctx.groundForceCheck(),/groundForceCheck failed.*force=enemyMain/);
});

// 9. respawn:false は出直さない・脱出攻撃しない・降伏しない（表示だけの組）
test('respawn:false は撃破で減るだけで出直し・脱出・降伏を起こさない',()=>{
  const h=makeHarness({
    forces:[{id:'disp',team:1,name:'第1梯団',echelon:'battalion',troops:600,respawn:false}],
    sites:[{id:'A',x:70,y:40,owner:0},{id:'B',x:45,y:40,owner:1}],
    edges:[{a:'A',bNode:{id:'edgeE',x:80,y:40},owner:0},{a:'B',b:'A',owner:0}],
    units:[
      {team:1,force:'disp',kind:'infantry',at:[45,40],name:'梯1'},
      {team:1,force:'disp',kind:'vehicle',at:[45,41],name:'梯2'}
    ]
  });
  h.ctx.groundForceStep(true);
  h.ctx.groundForceCheck();
  let st=h.ctx.groundForceStatus()[0];
  assert.equal(st.respawn,false);
  assert.equal(st.inPocket,false,'respawn:false は包囲判定の対象外');
  assert.equal(st.breakoutCount,0,'respawn:false は脱出攻撃しない');
  assert.equal(st.onBoard,2);
  h.killUnit(h.fleets[0]);
  h.ctx.gameSec=60;
  h.ctx.groundForceStep(false);
  h.ctx.groundForceCheck();
  st=h.ctx.groundForceStatus()[0];
  assert.equal(st.queued,0,'撃破しても出直し待ちに積まない');
  assert.equal(st.left,400,'帳簿は200減るだけ');
  h.setSite('B',{owner:0});
  h.ctx.gameSec=120;
  h.ctx.groundForceStep(false);
  h.ctx.groundForceCheck();
  st=h.ctx.groundForceStatus()[0];
  assert.equal(st.hasSurrendered,false,'respawn:false は降伏を起こさない');
  assert.equal(h.logs.length,0);
});

// 10. 敵の包囲下（推定）は霧を守る（最後に見えた位置が敵の輪の中のときだけ inPocketKnown=true）
test('敵の inPocketKnown は最後に見えた位置が敵の輪の中のときだけ true',()=>{
  const h=makeHarness({
    forces:[{id:'enemyMain',team:1,name:'敵主力',echelon:'corps',troops:4000}],
    sites:[{id:'A',x:70,y:40,owner:0},{id:'B',x:45,y:40,owner:1}],
    edges:[{a:'A',bNode:{id:'edgeE',x:80,y:40},owner:0},{a:'B',b:'A',owner:0}],
    units:[{team:1,force:'enemyMain',kind:'infantry',at:[45,40],name:'主1'}]
  });
  h.ctx.groundForceStep(true);
  assert.equal(h.ctx.groundForceStatus()[0].inPocket,true);
  assert.equal(h.ctx.groundForceStatus()[0].inPocketKnown,false,'一度も見えていない敵は包囲下（推定）にしない');
  // 輪の外(Aの近く)で最後に見たことにしても inPocketKnown は false
  h.fleets[0].everSeen=true;
  h.fleets[0].lastSeenPos=vec(70,40);
  h.fleets[0].lastSeenAt=10;
  assert.equal(h.ctx.groundForceStatus()[0].inPocketKnown,false,'最後に見えた位置が輪の外なら false');
  // 輪の中(B)で最後に見たなら true
  h.fleets[0].lastSeenPos=vec(45,40);
  assert.equal(h.ctx.groundForceStatus()[0].inPocketKnown,true,'最後に見えた位置が輪の中なら true');
});

// 11. maxOnBoard: 上限まで埋まっていれば後ろに溜めず、撃破で空きができたら出直す
test('maxOnBoard は上限超過を防ぎ、後ろに溜めず撃破後にだけ出直す',()=>{
  const h=makeHarness({
    forces:[{id:'main',team:1,name:'主攻',echelon:'brigade',troops:2000,maxOnBoard:2,respawnDelaySec:10}],
    sites:[{id:'A',x:70,y:40,owner:0},{id:'H',x:20,y:40,owner:1}],
    edges:[{a:'H',bNode:{id:'edgeW',x:0,y:40},owner:1},{a:'A',bNode:{id:'edgeE',x:80,y:40},owner:0}],
    units:[
      {team:1,force:'main',kind:'infantry',at:[20,40],name:'主1'},
      {team:1,force:'main',kind:'vehicle',at:[20,41],name:'主2'}
    ]
  });
  h.ctx.groundForceStep(true);
  h.ctx.groundForceCheck();
  // 上限 2 で埋まっている状態で surge しても増えず、キューにも溜めない
  h.ctx.groundForceSurge({force:'main',units:[{name:'主3',kind:'infantry'},{name:'主4',kind:'vehicle'}]});
  h.ctx.groundForceCheck();
  let st=h.ctx.groundForceStatus()[0];
  assert.equal(st.onBoard,2);
  assert.equal(st.maxOnBoard,2);
  assert.equal(st.queued,0,'上限満杯のとき後ろに溜めない');
  assert.equal(st.reserve,8);
  // 1中隊撃破すると空きができ、10秒後に出直す
  h.killUnit(h.fleets[0]);
  h.ctx.groundForceCheck();
  st=h.ctx.groundForceStatus()[0];
  assert.equal(st.onBoard,1);
  assert.equal(st.queued,1);
  h.ctx.gameSec=12;
  h.ctx.groundForceStep(false);
  h.ctx.groundForceCheck();
  st=h.ctx.groundForceStatus()[0];
  assert.equal(st.onBoard,2);
  assert.equal(st.queued,0);
  assert.equal(st.reserve,7);
});

// 12. maxOnBoardAt: 時刻で上限が上がり、groundForceCheck が上限超過で例外を出す
test('maxOnBoardAt は時刻ごとに上限を切り替え、超過は groundForceCheck で検出する',()=>{
  const h=makeHarness({
    hq:{0:'A',1:'H'},
    forces:[{id:'follow',team:1,name:'後続梯団',echelon:'brigade',troops:1600,maxOnBoardAt:[[75,2],[450,4]],respawnDelaySec:10}],
    sites:[{id:'A',x:70,y:40,owner:0},{id:'H',x:20,y:40,owner:1}],
    edges:[{a:'H',bNode:{id:'edgeW',x:0,y:40},owner:1},{a:'A',bNode:{id:'edgeE',x:80,y:40},owner:0}],
    units:[]
  });
  h.ctx.groundForceStep(true);
  h.ctx.groundForceCheck();
  assert.equal(h.ctx.groundForceStatus()[0].maxOnBoard,0,'開始時刻前は上限 0');
  // 75秒前は surge しても出さない・溜めない
  h.ctx.groundForceSurge({force:'follow',units:[{name:'後1',kind:'infantry'}]});
  h.ctx.groundForceCheck();
  assert.equal(h.ctx.groundForceStatus()[0].onBoard,0);
  assert.equal(h.ctx.groundForceStatus()[0].queued,0);
  // 75秒で上限 2 → 3中隊渡しても 2中隊だけ出し、残りは溜めない
  h.ctx.gameSec=75;
  h.ctx.groundForceSurge({force:'follow',units:[{name:'後1',kind:'infantry'},{name:'後2',kind:'vehicle'},{name:'後3',kind:'artillery'}]});
  h.ctx.groundForceCheck();
  assert.equal(h.ctx.groundForceStatus()[0].maxOnBoard,2);
  assert.equal(h.ctx.groundForceStatus()[0].onBoard,2);
  assert.equal(h.ctx.groundForceStatus()[0].queued,0);
  // 450秒で上限 4 → 追加で 2中隊入る
  h.ctx.gameSec=450;
  h.ctx.groundForceSurge({force:'follow',units:[{name:'後3',kind:'artillery'},{name:'後4',kind:'heavyInfantry'}]});
  h.ctx.groundForceCheck();
  assert.equal(h.ctx.groundForceStatus()[0].maxOnBoard,4);
  assert.equal(h.ctx.groundForceStatus()[0].onBoard,4);
  // 時刻を戻して onBoard > maxOnBoard にすると groundForceCheck が例外を出す
  h.ctx.gameSec=75;
  assert.throws(()=>h.ctx.groundForceCheck(),/onBoard exceeds maxOnBoard/);
});

// 13. ハイブリッド前線指揮所: 非包囲時は地上部隊の最寄り拠点へ移転、包囲下では外へワープしない
test('前線指揮所は非包囲なら最寄り拠点へ移転し、包囲下では外へワープしない',()=>{
  const h=makeHarness({
    hq:{0:'A',1:'E1'},
    forces:[{id:'corp1',team:1,name:'第1軍団',echelon:'corps',troops:2000,respawnDelaySec:10}],
    sites:[
      {id:'A',x:75,y:40,owner:0},
      {id:'E1',x:15,y:40,owner:1},
      {id:'E2',x:45,y:40,owner:1}
    ],
    edges:[
      {a:'E1',bNode:{id:'edgeW',x:0,y:40},owner:1},
      {a:'E1',b:'E2',owner:1},
      {a:'E2',b:'A',owner:0},
      {a:'A',bNode:{id:'edgeE',x:80,y:40},owner:0}
    ],
    units:[
      {team:1,force:'corp1',kind:'infantry',at:[16,40],name:'歩1'},
      {team:1,force:'corp1',kind:'fighter',at:[46,40],name:'戦1'} // 航空機は指揮所選定から除外される
    ]
  });
  h.ctx.groundForceStep(true);
  // 航空機が E2 にいても地上部隊がいる E1 に置かれる
  assert.equal(h.ctx.groundForceStatus()[0].forwardHqSiteId,'E1');
  // 地上部隊を E2 へ移すと、補給線が繋がっているので E2 へ移転する
  h.ctx.fleets[0].pos=h.ctx.groundSites.find(s=>s.id==='E2').pos.clone();
  h.ctx.gameSec=5;h.ctx.groundForceStep(false);
  assert.equal(h.ctx.groundForceStatus()[0].forwardHqSiteId,'E2');
  // E1-E2 間の道路を切って E2 を包囲下にする → 地上部隊を外側へ逃がしても E1 へワープしない
  h.setEdge(1,{owner:0});
  h.ctx.fleets[0].pos=h.ctx.groundSites.find(s=>s.id==='E1').pos.clone();
  h.ctx.gameSec=10;h.ctx.groundForceStep(false);
  const st=h.ctx.groundForceStatus()[0];
  assert.equal(st.inPocket,true);
  assert.equal(st.forwardHqSiteId,'E2','包囲下では外へワープせず E2 に固定');
});

// 14. 敵前線指揮所の偵察と奪取クリア、および航空機の seenInPocket 除外
test('敵前線指揮所は偵察で判明し、奪取で消え、航空機は包囲視認に含まれない',()=>{
  let visibleAt=null;
  const h=makeHarness({
    hq:{0:'A',1:'E1'},
    forces:[{id:'corp1',team:1,name:'第1軍団',echelon:'corps',troops:2000,respawnDelaySec:10}],
    sites:[
      {id:'A',x:75,y:40,owner:0},
      {id:'E1',x:45,y:40,owner:1}
    ],
    edges:[
      {a:'E1',b:'A',owner:0},
      {a:'A',bNode:{id:'edgeE',x:80,y:40},owner:0}
    ],
    units:[
      {team:1,force:'corp1',kind:'infantry',at:[45,40],name:'歩1'},
      {team:1,force:'corp1',kind:'fighter',at:[45,40],name:'戦1'}
    ]
  });
  h.ctx.groundVisible=(team,wx,wz)=>!!visibleAt&&Math.hypot(wx-visibleAt.x,wz-visibleAt.z)<1;
  // 航空機だけ視認済みでも seenInPocket にならない
  h.ctx.fleets[1].everSeen=true;
  h.ctx.fleets[1].lastSeenPos=h.ctx.fleets[1].pos;
  h.ctx.groundForceStep(true);
  let st=h.ctx.groundForceStatus()[0];
  assert.equal(st.inPocket,true);
  assert.equal(st.inPocketKnown,false,'航空機の視認だけでは包囲判明にならない');
  assert.equal(st.forwardHqKnownSiteId,null,'未偵察では前線指揮所は不明');
  // E1 を偵察すると forwardHqKnownSiteId と inPocketKnown が判明する
  visibleAt=h.ctx.groundSites.find(s=>s.id==='E1').pos;
  st=h.ctx.groundForceStatus()[0];
  assert.equal(st.forwardHqKnownSiteId,'E1');
  assert.equal(st.inPocketKnown,true);
  // 視界が外れても既知は維持されるが、味方が E1 を奪取すると消える
  visibleAt=null;
  assert.equal(h.ctx.groundForceStatus()[0].forwardHqKnownSiteId,'E1');
  h.setSite('E1',{owner:0});
  assert.equal(h.ctx.groundForceStatus()[0].forwardHqKnownSiteId,null);
});

const failed=results.filter(r=>!r.ok);
for(const r of results){
  console.log(`${r.ok?'PASS':'FAIL'} | ${r.name}${r.ok?'':`\n  ${r.error}`}`);
}
console.log(`SUMMARY ${results.length-failed.length}/${results.length} PASS`);
if(failed.length)process.exitCode=1;
