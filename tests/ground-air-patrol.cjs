/* 巡回の区画・飛行・命令を、地上戦の実コードで確認する。Chromium は smoke の画面確認だけで使う。 */
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {createControlsContext}=require('./ground-controls.cjs');

function nodeChecks(){
 const {ctx,run}=createControlsContext(),rows=[];
 run(readFileSync(require.resolve('../data/ground-org.js'),'utf8'));
 run(readFileSync(require.resolve('../battle/loop.js'),'utf8').split('\n').find(line=>line.startsWith('const hash=')));
 Object.assign(ctx,{chase:null,groundDrillTick:()=>{}});
 run(`
 function patrolSetup(){
  op={ground:'exercise2'};fleets=[];groundSites=[];groundTerritory=null;over=false;gameSec=0;undoStack=[];
  groundInitOrg(null);
  groundVisuals=new THREE.Group();groundHeight=groundSightHeight=()=>0;groundHeightCacheReset();
  groundForests=[];groundBuildings=[];groundStrikes=[];groundImpacts=[];groundBallisticReset();groundVolleyReset();
  revealMode=true;groundClearAiming();npcGroundReset();
 }
 function patrolUnit(kind,x,y,team=0){
  const band=['fighter','supportAircraft'].includes(kind)?'high':kind==='attack'?'low':'ground';
  const f=makeFleet(team,groundUnitSpec({kind,name:kind,at:[x,y],band,platoons:1,stance:'evade'}));
  f.heading.set(1,0,0);fleets.push(f);groundInitUnit(f);f.groundVisible=[true,true];
  return f;
 }
 function patrolKeys(...names){
  return new Set([...groundAirSectorGrid().cells.values()].filter(c=>names.includes(c.name)).map(c=>c.key));
 }
 function patrolTick(count=1){
  for(let i=0;i<count;i++){gameSec+=.05;groundStep(.05);}
 }
 function patrolAirOnly(...units){
  gameSec+=.05;groundAirPatrolTick(.05);for(const f of units)groundAirMotion(f,.05);
 }
 `);
 const check=(name,body)=>{
  try{run('patrolSetup();');rows.push({name,ok:!!run(`(()=>{${body}})()`)});}
  catch(error){rows.push({name,ok:false,error:error.message});}
 };
 check('48×36km は4×3、左下A1から右にB1、上にA2、96×72kmは8×6',`
  const grid=groundAirSectorGrid(),at=(x,y)=>groundAirSectorAt(groundPoint(x,y))?.name;
  if(grid.cols!==4||grid.rows!==3||at(6,6)!=='A1'||at(18,6)!=='B1'||at(6,18)!=='A2'||at(42,30)!=='D3')return false;
  if(groundAirSectorName(26,0)!=='AA1'||at(-1,6))return false;
  op={ground:'baikonur2'};
  return groundAirSectorGrid().cols===8&&groundAirSectorGrid().rows===6&&at(90,66)==='H6';
 `);
 check('小隊4区画、大隊・旅団は小隊数×4。斜め接続と分断は拒否',`
  const f=patrolUnit('fighter',18,18),g=patrolUnit('attack',20,18),p=patrolUnit('infantry',14,22);
  const four=patrolKeys('A2','B2','C2','D2'),five=patrolKeys('A2','B2','C2','D2','C1');
  const eight=patrolKeys('A1','B1','C1','D1','A2','B2','C2','D2');
  return !!groundAirPatrolCreate(four,[f])&&!groundAirPatrolCreate(five,[f])&&!!groundAirPatrolCreate(eight,[f,g])&&
   !groundAirPatrolCreate(new Set([...eight,...patrolKeys('A3')]),[f,g])&&
   !groundAirPatrolCreate(patrolKeys('A1','B2'),[f])&&!groundAirPatrolCreate(patrolKeys('A2','D2'),[f])&&
   groundAirPatrolLimit(groundAirPatrolUnits([f,p,g]))===8;
 `);
 check('L字の経路は区画内の大回りで一周し、盤端のA1にも経路がある',`
  const keys=patrolKeys('B1','B2','C2'),route=groundAirPatrolRoute(keys);
  const visited=new Set(),step=.05*GROUND_SCALE;
  for(let s=0;s<route.length;s+=step){
   const {pos}=groundAirPatrolPose(route,s),key=groundAirSectorAt(pos)?.key;
   if(!keys.has(key)||!groundAirInside(pos)||groundAirPatrolDistance(route,pos)>1e-7)return false;
   visited.add(key);
  }
  const start=groundAirPatrolPose(route,0),end=groundAirPatrolPose(route,route.length-.00001);
  return visited.size===keys.size&&route.length>45*GROUND_SCALE&&start.pos.distanceTo(end.pos)<.00002&&
   Math.abs(groundAirAngleDelta(start.yaw,end.yaw))<.00002&&groundAirPatrolRoute(patrolKeys('A1')).radius>=2*GROUND_SCALE;
 `);
 check('各機が合流し最低速とGを守りながら、先頭機どうしが周回上の等間隔へ収束',`
  const f=patrolUnit('fighter',10,15),g=patrolUnit('attack',20,24),h=patrolUnit('fighter',23,18);
  const members=[f,g,h],mission=groundAirPatrolCreate(patrolKeys('A2','B2','C2','B1'),members),length=mission.route.length;
  groundAirPatrolAttach(mission);
  const tracks=members.map(groundAirSquadTrack),rules=groundRuleSet().airCombat,joined=new Set();
  for(let tick=0;tick<700;tick++){
   const yaw=tracks.map(track=>track.bodies.map(b=>b.yaw));
   patrolAirOnly(...members);
   for(const [j,track] of tracks.entries())for(const [i,b] of track.bodies.entries()){
    const speed=rules.cruiseKmSec[members[j].groundKind]*GROUND_SCALE;
    if(b.speed+1e-8<speed*rules.minSpeedFactor||Math.abs(groundAirAngleDelta(yaw[j][i],b.yaw))>
      groundAirTurnLimit(b.speed*Math.cos(b.pitch),b.turnLoadG,rules)*.05+1e-7||1/Math.cos(b.bank)>b.turnLoadG+1e-7)return false;
    if(b.patrolS!==null){
     if(!groundAirPatrolInside(mission,b.pos)||!groundAirInside(b.pos))return false;
     joined.add(b);
    }
   }
  }
  const phases=tracks.map(t=>t.bodies[0].patrolS).sort((a,b)=>a-b);
  const gaps=phases.map((s,i)=>(phases[(i+1)%phases.length]-s+length)%length/GROUND_SCALE);
  if(!gaps.every(gap=>Math.abs(gap-length/(3*GROUND_SCALE))<.3))throw Error(JSON.stringify({gaps,length}));
  return joined.size===12&&tracks.every(t=>new Set(t.bodies.map(b=>b.patrolS)).size===4);
 `);
 check('命令優先は区画へ入った航空目標を追い、出た時点で巡回へ戻る',`
  const f=patrolUnit('fighter',19,18),t=patrolUnit('fighter',25,18,1);
  const mission=groundAirPatrolCreate(patrolKeys('B2'),[f]);groundAirPatrolAttach(mission);
  patrolAirOnly(f);if(f.groundAirSquad.target)return false;
  t.pos.copy(groundPoint(21,18));patrolAirOnly(f);
  const space=f.groundAirSquad.engagementSpace;
  if(f.groundAirSquad.target!==t||!space?.clearance||space.clearance(t.pos)<0||space.clearance(groundPoint(25,18))>=0)return false;
  for(let i=0;i<200;i++){
   patrolAirOnly(f);
   if(f.groundAirSquad.bodies.some(b=>!groundAirPatrolInside(mission,b.pos)))return false;
  }
  t.pos.copy(groundPoint(25,18));patrolAirOnly(f);
  return !f.groundAirSquad.target&&f.groundAirSquad.bodies.some(b=>b.patrolMission===mission);
 `);
 check('自動交戦は視界内で追い、巡回経路から12 kmを越えたところでやめる',`
  const f=patrolUnit('fighter',19,18),t=patrolUnit('fighter',22,18,1);
  f.stance='engage';const mission=groundAirPatrolCreate(patrolKeys('B2'),[f]);groundAirPatrolAttach(mission);
  t.groundVisible[0]=false;patrolAirOnly(f);if(f.groundAirSquad.target)return false;
  t.groundVisible[0]=true;patrolAirOnly(f);if(f.groundAirSquad.target!==t)return false;
  const edge=mission.route.starts.flatMap(v=>[v.pos,v.end]).sort((a,b)=>b.x-a.x)[0];
  const position=km=>t.pos.copy(edge).setX(edge.x+km*GROUND_SCALE);
  position(11.99);patrolAirOnly(f);if(f.groundAirSquad.target!==t)return false;
  position(12.01);patrolAirOnly(f);
  return !f.groundAirSquad.target&&Math.abs(groundAirPatrolDistance(mission.route,t.pos)/GROUND_SCALE-12.01)<1e-7;
 `);
 check('別の巡回区画を飛ぶ可視敵は区画が重なるか侵入するまで追わない',`
  const f=patrolUnit('fighter',22,18),t=patrolUnit('fighter',26,18,1);
  f.stance='engage';
  groundAirPatrolAttach(groundAirPatrolCreate(patrolKeys('B2'),[f]));
  groundAirPatrolAttach(groundAirPatrolCreate(patrolKeys('C2'),[t]));
  patrolAirOnly(f);if(f.groundAirSquad.target)return false;
  groundAirPatrolAttach(groundAirPatrolCreate(patrolKeys('B2','C2'),[t]));
  t.pos.copy(groundPoint(36,18));patrolAirOnly(f);if(f.groundAirSquad.target)return false;
  t.pos.copy(groundPoint(26,18));patrolAirOnly(f);
  return f.groundAirSquad.target===t;
 `);
 check('攻撃命令は巡回の外でも優先し、戻るで命令を消して元の巡回へ合流',`
  const f=patrolUnit('fighter',19,18),t=patrolUnit('fighter',33,18,1);
  const mission=groundAirPatrolCreate(patrolKeys('B2'),[f]);groundAirPatrolAttach(mission);
  order(f,{type:'attack',target:t});patrolAirOnly(f);
  if(f.groundAirSquad.target!==t||f.groundAirSquad.patrolFight||!groundAirPatrolRecall([f])||f.order)return false;
  for(let i=0;i<150;i++)patrolAirOnly(f);
  return f.groundAirPatrol===mission&&!f.groundAirSquad.target&&f.groundAirSquad.bodies.every(b=>b.patrolS!==null);
 `);
 check('攻撃機は区画内の地上目標だけを自動選択し、支援機は自動で爆撃しない',`
  const f=patrolUnit('attack',19,18),g=patrolUnit('supportAircraft',21,24);
  const t=patrolUnit('vehicle',25,18,1),u=patrolUnit('infantry',22,18,1);
  groundAirPatrolAttach(groundAirPatrolCreate(patrolKeys('B2'),[f,g]));
  patrolAirOnly(f,g);
  if(f.groundAirSquad.target!==u||g.groundBombRun||g.groundAirSquad.target)return false;
  u.pos.copy(groundPoint(26,18));patrolAirOnly(f,g);
  if(f.groundAirSquad.target||g.groundBombRun)return false;
  order(g,{type:'attack',target:t});patrolAirOnly(g);
  return !!g.groundBombRun;
 `);
 check('命令優先の攻撃機も巡回区画内の地上目標を実際に射撃する',`
  const f=patrolUnit('attack',9,18),t=patrolUnit('vehicle',20,18,1);
  op.groundStaticEnemies=true;
  const mission=groundAirPatrolCreate(patrolKeys('B2'),[f]);
  groundAirPatrolAttach(mission);
  const shots=[],draw=groundVisualDirect;
  groundVisualDirect=(a,i,b)=>{if(a===f)shots.push(b);};
  try{for(let i=0;i<220&&!shots.length;i++)patrolTick();}
  finally{groundVisualDirect=draw;}
  return !f.order&&shots.length>0&&shots.every(b=>b===t);
 `);
 check('補給で基地に帰ったあと元の巡回へ合流する',`
  const f=patrolUnit('supportAircraft',20,18);
  const mission=groundAirPatrolCreate(patrolKeys('B2','C2'),[f]);groundAirPatrolAttach(mission);
  op.groundHQ={0:'A',1:'F'};
  groundSites=[{id:'A',x:4,y:18,radiusKm:1,owner:0,contested:false,pos:groundPoint(4,18),captureRadius:.2,captureSec:30,progress:[0,0]}];
  f.groundSupply=groundSupplyRules().airReturn;
  patrolTick();if(f.groundAirState!=='out')return false;
  const stages=new Set();
  for(let i=0;i<2600;i++){
   patrolTick();stages.add(f.groundAirState);
   if(!f.groundAirState&&f.groundAirSquad.bodies[0].patrolS!==null)break;
  }
  return stages.has('base')&&stages.has('return')&&!f.groundAirState&&f.groundAirPatrol===mission&&
    f.groundAirSquad.bodies[0].patrolS!==null;
 `);
 check('編集で一部を外し統合で迎え、色と対象を保ってUndoできる',`
  const f=patrolUnit('fighter',19,18),g=patrolUnit('fighter',21,18),h=patrolUnit('fighter',30,16);
  const west=groundAirPatrolCommand(patrolKeys('A1','B1','A2','B2','C2'),[f,g]);
  const east=groundAirPatrolCommand(patrolKeys('C2','D2'),[h]);
  if(!west||!east||west.color===east.color||!groundAirPatrolDetach(g)||g.groundAirPatrol||f.groundAirPatrol.keys.size!==4)return false;
  if(!groundAirPatrolMerge({units:[g]},east)||h.groundAirPatrol!==g.groundAirPatrol||h.groundAirPatrol.color!==east.color)return false;
  undo();if(g.groundAirPatrol||h.groundAirPatrol!==east)return false;
  undo();if(f.groundAirPatrol!==west||g.groundAirPatrol!==west)return false;
  return groundAirPatrolMerge(west,east)&&[f,g,h].every(u=>u.groundAirPatrol===h.groundAirPatrol);
 `);
 check('航空機の選択時だけ格子を出し、敵の赤点線は現在見えている間だけ',`
  const own=patrolUnit('fighter',19,18),enemy=patrolUnit('fighter',27,18,1),land=patrolUnit('infantry',15,16);
  groundAirPatrolAttach(groundAirPatrolCreate(patrolKeys('B2'),[own]));
  groundAirPatrolAttach(groundAirPatrolCreate(patrolKeys('C2'),[enemy]));
  if(groundAirPatrolLayers([])!==null||groundAirPatrolLayers([land])!==null||
    groundAirPatrolLayers([land,own]).map(l=>l.style).join()!=='own,enemy')return false;
  enemy.groundVisible[0]=false;enemy.everSeen=true;
  return groundAirPatrolLayers([own]).map(l=>l.style).join()==='own';
 `);
 check('敵の戦闘機と支援機は所属する組の地上部隊の上を巡回し、支援機は自動爆撃しない',`
  const f=patrolUnit('fighter',23,18,1),g=patrolUnit('supportAircraft',25,18,1);
  const land=patrolUnit('infantry',18,18,1);
  op.npc={1:{doctrine:'republic',level:'standard'}};
  const c={team:1},sit={zones:[{id:'H',base:'own',owner:'own',x:42,z:18}]};
  const group={id:1,unitIds:new Set([f.id,g.id,land.id]),target:'H',plan:{tasks:[]}};
  npcGroundPatrolGroups(c,sit,[group]);patrolAirOnly(f,g);
  return [f,g].every(u=>u.groundAirPatrol?.npc&&groundAirPatrolInside(u.groundAirPatrol,land.pos)&&
    !groundAirPatrolInside(u.groundAirPatrol,groundPoint(42,18))&&
    groundAirPatrolValid(u.groundAirPatrol.keys,[u])&&!u.order&&!u.groundBombRun);
 `);
 check('NPC戦闘機は航空機以外の視界の縁を含む2〜4区画を巡回し、再選択間隔を守る',`
  const f=patrolUnit('fighter',23,18,1),land=patrolUnit('infantry',18,18,1);
  op.npc={1:{doctrine:'republic',level:'standard'}};
  const c={team:1},sit={zones:[{id:'H',base:'own',owner:'own',x:42,z:18}]};
  const group={id:1,unitIds:new Set([f.id,land.id]),target:'H',plan:{tasks:[]}};
  npcGroundPatrolGroups(c,sit,[group]);
  const m1=f.groundAirPatrol,edges=groundNonAirSightEdges(1).sectors;
  const hasEdge=m1&&[...m1.keys].some(k=>edges.has(k));
  if(!m1||m1.keys.size<2||m1.keys.size>4||!hasEdge)return false;
  gameSec+=10;
  npcGroundPatrolGroups(c,sit,[group]);
  return f.groundAirPatrol===m1;
 `);
 check('NPC攻撃機は待機中に自動攻撃せず、担当組の射撃・被弾で可視地上敵へ出撃し、霧や重複を避けて戻る',`
  const a1=patrolUnit('attack',18,18,1),a2=patrolUnit('attack',19,18,1),land=patrolUnit('infantry',18,18,1);
  const foe=patrolUnit('infantry',20,18,0),hidden=patrolUnit('infantry',21,18,0);
  foe.groundVisible[1]=true;hidden.groundVisible[1]=false;
  op.npc={1:{doctrine:'republic',level:'standard'}};
  const c={team:1},sit={zones:[{id:'H',base:'own',owner:'own',x:18,z:18}]};
  const group={id:1,unitIds:new Set([a1.id,a2.id,land.id]),target:'H',plan:{tasks:[]}};
  npcGroundPatrolGroups(c,sit,[group]);
  if(a1.order||a2.order||groundAirPatrolTarget(a1,foe,null))return false;
  land.groundLastAttacked={target:hidden,at:gameSec};
  npcGroundPatrolGroups(c,sit,[group]);
  if(a1.order||a2.order)return false;
  land.groundLastAttacked={target:foe,at:gameSec};
  npcGroundPatrolGroups(c,sit,[group]);
  const launched=[a1,a2].filter(u=>u.order?.type==='attack'&&u.order.target===foe);
  if(launched.length!==1)return false;
  foe.groundVisible[1]=false;
  npcGroundPatrolGroups(c,sit,[group]);
  if(launched[0].order||!launched[0].groundAirPatrol)return false;
  foe.groundVisible[1]=true;land.groundLastAttacked=null;land.groundLastAttackedBy={source:foe,at:gameSec};
  npcGroundPatrolGroups(c,sit,[group]);
  return [a1,a2].filter(u=>u.order?.type==='attack'&&u.order.target===foe).length===1;
 `);
 return rows;
}

if(require.main===module)for(const {name,ok,error} of nodeChecks()){
 console.log(`${ok?'✓':'✗'} ${name}${error?'　'+error:''}`);
 assert.ok(ok,name);
}
module.exports={nodeChecks};

async function checkGroundAirPatrol(page,check){
 const names=await page.evaluate(()=>{
  const exercise=OPS.find(o=>o.id==='groundExercise2');
  WOS.start({op:exercise.id,fleets:exercise.quick});
  if(talking)endTalk();if(deploying)endDeploy();
  setSpeed(0);hideHint();camAnim=null;
  const friendly=fleets.filter(f=>f.team===0&&groundAirPatrolAvailable(f)&&!f.ward);
  const fighter=friendly.find(f=>f.groundKind==='fighter');
  const second=friendly.find(f=>f!==fighter);
  for(const f of [fighter,second]){
   for(let i=0;i<400&&f.groundAirTransit;i++)groundAirMotion(f,.05);
   if(!groundCommandAllowed(f,'move'))throw new Error(f.name+'の初期進入が終わらず巡回を指示できない');
  }
  const foe=makeFleet(1,groundUnitSpec({name:'巡回確認用の敵航空隊',kind:'fighter',band:'high',at:[32,27]}));
  fleets.push(foe);groundInitUnit(foe);
  const land=fleets.find(f=>f.team===0&&f.groundKind==='infantry');
  const keys=(...names)=>new Set([...groundAirSectorGrid().cells.values()].filter(c=>names.includes(c.name)).map(c=>c.key));
  groundAirPatrolCommand(keys('C2'),[second]);
  groundAirPatrolAttach(groundAirPatrolCreate(keys('C3'),[foe]));
  foe.groundVisible=[true,false];foe.everSeen=true;
  groundOpenSelected([fighter,land]);select(null);
  document.getElementById('groundAlt').open=true;
  controls.target.set(0,0,0);camera.position.set(0,175,.01);controls.update();camera.updateMatrixWorld();
  groundDraw();
  window.__patrolUnits={fighter,second,foe,land};
  return {fighter:fighter.name,land:land.name,second:second.name};
 });
 const button=name=>page.locator('#roster').getByRole('button',{name:new RegExp('^'+name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'))}).first();
 const frame=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const grid=page.locator('#groundAirPatrolMap');
 const enemy=grid.locator('.patrol-map-enemy[data-sector="C3"]');
 await button(names.land).click();
 await frame();
 const hiddenForLand=await grid.isHidden()&&await page.locator('#groundAirPatrol').isHidden();
 await button(names.fighter).click();
 await frame();
 const gridPoints=await page.evaluate(()=>{
  groundAirPatrolDraw();
  const a=document.querySelector('#groundAirPatrolMap text:first-child');
  const labels=Object.fromEntries([...a.parentNode.children].map(text=>[text.textContent,[+text.getAttribute('x'),+text.getAttribute('y')]]));
  return {l:labels.A1[0]<labels.B1[0],b:labels.A1[1]>labels.A2[1],count:Object.keys(labels).length};
 });
 const visibleForAir=await grid.isVisible()&&await enemy.count()===1&&
  await enemy.evaluate(el=>getComputedStyle(el).strokeDasharray!=='none');
 await page.evaluate(()=>{window.__patrolUnits.foe.groundVisible[0]=false;groundAirPatrolDraw();});
 check(hiddenForLand&&visibleForAir&&gridPoints.l&&gridPoints.b&&gridPoints.count===12&&await enemy.count()===0,
  '航空巡回の実画面: 航空選択だけで左下A1の格子と可視敵の赤点線を表示',JSON.stringify(gridPoints));

 const cell=async name=>{
  await frame();
  const point=await page.evaluate(name=>{
   const c=[...groundAirSectorGrid().cells.values()].find(c=>c.name===name);
   for(const dx of [0,-4,4,-9,9])for(const dz of [0,-4,4,-9,9]){
    const p=proj(c.center.clone().add(new THREE.Vector3(dx,0,dz)));
    if(document.elementFromPoint(p.x,p.y)===renderer.domElement)return {x:p.x,y:p.y};
   }
   return null;
  },name);
  if(!point)throw new Error('巡回のクリック先が隠れている '+name);
  await page.mouse.click(point.x,point.y);
 };
 const noApplyBtn=await page.locator('#groundAirPatrolApply').count()===0;
 await page.locator('#groundAirPatrol').click();
 await cell('B2');
 const startedImmediately=await page.evaluate(()=>window.__patrolUnits.fighter.groundAirPatrol?.keys.size===1);
 await cell('A1');
 const rejected=(await page.locator('#groundAirPatrolStatus').textContent()).includes('辺でつながる');
 await cell('B1');
 const addedImmediately=await page.evaluate(()=>window.__patrolUnits.fighter.groundAirPatrol?.keys.size===2);
 await cell('B1');
 const removedImmediately=await page.evaluate(()=>window.__patrolUnits.fighter.groundAirPatrol?.keys.size===1);
 await cell('B1');
 await page.keyboard.press('Escape');
 await frame();
 const marked=await grid.locator('.patrol-map-own[data-sector="B2"]').count()===1&&
  await grid.locator('.patrol-map-own[data-sector="B1"]').count()===1;
 const assigned=await page.evaluate(()=>window.__patrolUnits.fighter.groundAirPatrol?.keys.size===2&&!groundWorkAiming);
 check(noApplyBtn&&startedImmediately&&rejected&&addedImmediately&&removedImmediately&&marked&&assigned,'航空巡回の実画面: 確定ボタンなしでマスを押すだけで即座に巡回を開始・追加・解除');

 await page.locator('#groundEdit').click();
 await page.locator('[data-edit-mode="merge"]').click();
 await cell('C2');
 await cell('B2');
 const merged=await page.evaluate(()=>{
  const {fighter,second}=window.__patrolUnits;
  return fighter.groundAirPatrol===second.groundAirPatrol&&fighter.groundAirPatrol.members.length===2;
 });
 await page.locator('[data-edit-mode="delete"]').click();
 await button(names.second).click();
 const detached=await page.evaluate(()=>!window.__patrolUnits.second.groundAirPatrol&&window.__patrolUnits.fighter.groundAirPatrol?.members.length===1);
 await page.locator('#groundEdit').click();
 await page.evaluate(()=>{
  const {fighter,foe}=window.__patrolUnits;foe.groundVisible[0]=true;
  order(fighter,{type:'attack',target:foe});groundHud();
 });
 await page.locator('#groundAirPatrolReturn').click();
 const returned=await page.evaluate(()=>!window.__patrolUnits.fighter.order&&window.__patrolUnits.fighter.groundAirPatrol?.keys.size===2);
 check(merged&&detached&&returned,'航空巡回の実画面: 編集と統合で小隊を移し、戻るで攻撃命令を解除');
}
module.exports.checkGroundAirPatrol=checkGroundAirPatrol;
