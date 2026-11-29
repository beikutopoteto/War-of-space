/* 実演習で砲撃・移動命令と独立した自動対空、手動航空戦を確認し撮影。 */
const {openGame,ROOT}=require('./browser.cjs');
const path=require('path'),fs=require('fs'),assert=require('assert/strict');
(async()=>{
 const {browser,page,errors}=await openGame({width:1600,height:900});
 try{
  await page.goto('file://'+path.join(ROOT,'index.html')+'?ground=exercise2');await page.waitForFunction(()=>window.WOS);
  await page.evaluate(()=>{window.requestAnimationFrame=()=>0;const base=OPS.find(o=>o.id==='baikonur'),spec=(name,kind,x,y,band='ground')=>({name,kind,at:[x,y],band,stance:'evade'}),saved=base.enemies;try{base.enemies=[spec('対空確認機','fighter',40.5,43,'low')];reset({op:'baikonur',fleets:[...base.quick,spec('対空確認WAS','was',38,43),spec('航空戦確認機','fighter',39.5,43,'low')]});}finally{base.enemies=saved;}if(talking)endTalk();endDeploy();setSpeed(0);fleets.forEach(f=>{f.stance='evade';f.groundAAEnabled=false;});const f=fleets.find(f=>f.team===0&&f.groundKind==='was');f.band='ground';f.pos.copy(groundPoint(14,25));f.pos.y=groundUnitHeight(f);f.groundAAEnabled=true;select(f);camAnim=null;controls.target.copy(f.pos);camera.position.copy(f.pos).add(new THREE.Vector3(0,65,45));camera.lookAt(f.pos);controls.update();camera.updateMatrixWorld(true);frame(performance.now());});
  await page.evaluate(()=>{
   op={...op,npc:null,groundStaticEnemies:true,groundRuleOverrides:{bands:{heights:{low:GROUND_SCALE}}}};
   const f=fleets.find(f=>f.team===0&&f.groundKind==='was'),t=fleets.find(f=>f.name==='対空確認機');
   t.pos.copy(f.pos).x+=4;t.pos.y=groundSurfaceHeight(t.pos.x,t.pos.z)+GROUND_SCALE;
   groundAirFinishTransit(t);t.groundAirSquad=null;t.groundBodyGeometry=null;
   for(const body of t.bodies)body.hp=body.max=1000;
   groundBodySync(t);
  });
  const coexist=await page.evaluate(()=>{const f=selected,p=f.pos.clone().add(new THREE.Vector3(16,0,0));p.y=groundHeight(p.x,p.z);groundSalvoCount=3;groundSalvoInput.value=3;groundStrikeToggle();groundAreaTap(p);groundAreaTap(p.clone().add(new THREE.Vector3(.8,0,0)));const area=f.groundAreaSalvo.area,remaining=f.groundAreaSalvo.remaining;
   const t=fleets.find(f=>f.name==='対空確認機');groundUpdateSight();const hp=t.hpPool;groundStep(.05);groundHud();frame(performance.now());return {aa:f.groundAATarget===t,hit:t.hpPool<hp,areaSame:f.groundAreaSalvo?.area===area,remainingSame:f.groundAreaSalvo?.remaining===remaining,normalTarget:f.fireTarget===null};});assert(Object.values(coexist).every(Boolean));
  const moving=await page.evaluate(()=>{const f=fleets.find(f=>f.team===0&&f.groundKind==='heavyInfantry'),t=fleets.find(f=>f.name==='対空確認機');f.pos.copy(groundPoint(14,25));f.pos.y=groundUnitHeight(f);f.groundAAEnabled=true;f.groundAATimer=0;select(f);groupOrder({type:'move',dest:groundPoint(15,25)});groupOrder({type:'move',dest:groundPoint(17,25),queue:true});const order0=f.order,queue=f.queue.slice(),before=t.hpPool;groundStep(.05);const movement=f.order===order0&&f.queue.length===queue.length&&f.queue[0]===queue[0];groupOrder({type:'attack',target:t});const preserved=f.order===order0&&f.queue.length===queue.length;const hp=t.hpPool;damage(t,10,f);const bypass=t.hpPool===hp;openPick(800,450,t,t.pos.clone(),false);const b=document.querySelector('#pick [data-pk="attack"]'),menu=b.disabled&&b.textContent.includes('自動迎撃');closePick();groundHud();frame(performance.now());return {movement,preserved,hit:t.hpPool<before,aa:f.groundAATarget===t,bypass,menu};});assert(Object.values(moving).every(Boolean));
  fs.mkdirSync(path.join(ROOT,'.shots'),{recursive:true});await page.screenshot({path:path.join(ROOT,'.shots','ground-aa-moving.png')});
  const aircraft=await page.evaluate(()=>{
   fleets.forEach(f=>f.groundAAEnabled=false);
   const f=fleets.find(f=>f.team===0&&f.groundKind==='fighter'),t=fleets.find(f=>f.name==='対空確認機');
   groundAirFinishTransit(f);f.band='low';f.pos.copy(t.pos).x-=4;f.pos.y=groundUnitHeight(f);
   f.groundAirSquad=null;f.groundBodyGeometry=null;f.heading.set(1,0,0);f.order=null;
   const hp=t.hpPool;groundAutoAAStep(.01);
   const noAuto=t.hpPool===hp&&!f.groundAATarget&&!groundInfraredFlights.some(shot=>shot.f===f);
   groundUpdateSight();select(f);groupOrder({type:'attack',target:t});
   let flight;
   for(let i=0;i<600&&!flight;i++){
    gameSec+=.05;groundStep(.05);flight=groundInfraredFlights.find(shot=>shot.f===f&&shot.t===t);
   }
   if(!flight)throw Error('手動の航空攻撃でミサイルが発射されない');
   const launchHp=t.hpPool;
   gameSec=flight.arrivesAt-.001;groundInfraredStep();
   const noEarlyDamage=t.hpPool===launchHp;
   gameSec=flight.arrivesAt;groundInfraredStep();
   return {noAuto,noEarlyDamage,manual:t.hpPool<launchHp&&f.order?.target===t};
  });assert(Object.values(aircraft).every(Boolean));
  await page.evaluate(()=>{reset({op:'charybdis'});setSpeed(0);});assert.equal(await page.locator('.ground-range-label').count(),0);assert.deepEqual(errors,[]);
  console.log(JSON.stringify({coexist,moving,aircraft,spaceClean:true,errors}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
