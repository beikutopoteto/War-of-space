/* node tests/ground-branches.cjs：ブラウザ不要。本物の命令・射撃・damage・経路で⑧を確認。
   npm test では同じ固定場面と、編成・自動交戦ボタン・標的クリックも確認する。 */
const fs=require('fs'),path=require('path'),vm=require('vm');
const NEW_KINDS=['commando','guidedRocket','mechanicalAssault','mobileAA'];
function branchCases(){
  const saved={op,fleets,groundSites,groundHeight,groundForests,groundBuildings,groundFog,groundStrikes,groundImpacts,over,end,shoot,burst,unselect,logEvent,groundHud,random:Math.random};
  const results=[],check=(name,ok)=>results.push({name,ok});let id=100;
  const unit=(kind,team=0,x=8,y=27)=>{
    const type=groundRuleSet().unitTypes[kind],pos=groundPoint(x,y),n=kind==='guidedRocket'?1:4;
    return {...type,id:id++,name:type.name,kind:'fleet',groundKind:kind,team,band:groundBands({groundKind:kind})[0],alive:true,groundAATimer:0,groundAATarget:null,n,hpPool:type.hp*n,groundMaxHp:type.hp*n,pos,post:pos.clone(),home:pos.clone(),heading:new THREE.Vector3(1,0,0),march:new THREE.Vector3(1,0,0),ships:Array.from({length:n},()=>({pos:pos.clone()})),queue:[],order:null,stance:'evade',el:{remove(){}}};
  };
  const tick=seconds=>{for(let i=0;i<Math.round(seconds/.05);i++)groundStep(.05);};
  const near=(a,b)=>Math.abs(a-b)<1e-7;
  // 許可制と1発の相性を確認する場面。ロケットは1両、最初の発射後に未発射分を取り消す。12連射は専用斉射テストで確認。
  const fireOnce=(f,t)=>{
    const hp=t.hpPool,start=groundStrikes.length;tick(.05);
    if(f.groundKind==='guidedRocket'&&t.band==='ground'){
      const shots=groundStrikes.slice(start).filter(s=>s.source===f);
      check('ロケット：許可した1両の斉射は先頭1発、発射直後の打撃0',f.ships.length===1&&shots.length===1&&t.hpPool===hp);
      groundVolleyCancel(f);
      if(shots.length===1){const s=shots[0];t.pos.copy(s.impact);groundStrikeStep(s.left-.01);check('ロケット：着弾直前も打撃0',t.hpPool===hp);groundStrikeStep(.01);}
    }
  };
  try{
    // 戦闘規則の固定場面では本営とデバッグ専用の固定敵指定を外す。補給はground-supply、固定敵はground-fixesで確認。
    op={...op,groundHQ:null,groundStaticEnemies:false};
    Math.random=()=>0;groundSites=[];groundHeight=()=>0;groundHeightCacheReset();groundForests=[];groundBuildings=[];groundFog=null;groundStrikes=[];groundImpacts=[];over=false;end=shoot=burst=unselect=logEvent=groundHud=()=>{};
    check('16兵科をデータに収録',Object.keys(groundRuleSet().unitTypes).length===16);
    for(const kind of ['guidedRocket','mechanicalAssault']){
      const f=unit(kind),target=unit('vehicle',1,9,27),other=unit('infantry',1,7,27);fleets=[f,target,other];
      f.stance='engage';f.fireTarget=other;f.strike=other;groundUpdateSight();const hp=other.hpPool;
      damage(other,10,f);tick(1.1);
      check(kind+'：自動交戦・残存目標・直接damageでも未許可の打撃0',other.hpPool===hp&&target.hpPool===target.groundMaxHp&&!f.fireTarget);
      order(f,{type:'attack',target});f.groundShotT=0;const before=target.hpPool;fireOnce(f,target);
      check(kind+'：命じた目標へ実際に打撃',target.hpPool<before&&other.hpPool===hp&&f.fireTarget===target);
      // ロケット50kmより遠く、盤内かつ味方斥候の共有視界内に置く。
      f.pos.copy(groundPoint(1,1));other.pos.copy(groundPoint(1,2));target.pos.copy(groundPoint(47,35));
      const observer=unit('scout',0,46,35);fleets.push(observer);groundUpdateSight();
      check(kind+'：許可目標は発見済みで新しい最大射程の外',groundSeenBy(0,target)&&groundDistanceTo(f,target)>groundEngagementRange(f,target)&&groundDistanceTo(f,other)<=groundEngagementRange(f,other));
      f.groundShotT=0;tick(.05);
      check(kind+'：許可目標が射程外でも近い別の敵を撃たない',other.hpPool===hp&&!f.fireTarget);
      fleets=[f,target,other];f.pos.copy(groundPoint(8,27));other.pos.copy(groundPoint(7,27));
      target.pos.copy(f.pos);target.band='sea';f.groundShotT=0;tick(.05);
      check(kind+'：許可目標が撃てない段でも他へ切り替えない',other.hpPool===hp&&!f.fireTarget);
      target.band='ground';target.pos.copy(groundPoint(45,30));f.groundShotT=0;tick(.05);
      check(kind+'：目標を見失うと命令を外し未許可の打撃0',!f.order&&!f.fireTarget&&other.hpPool===hp);
      target.pos.copy(f.pos);target.alive=false;order(f,{type:'attack',target});f.groundShotT=0;tick(.05);
      check(kind+'：許可目標の死亡後も別の敵を撃たない',!f.fireTarget&&other.hpPool===hp);
      target.alive=true;target.hpPool=target.groundMaxHp;order(f,{type:'move',dest:f.pos.clone()});f.groundShotT=0;tick(.05);
      check(kind+'：移動命令で旧許可を使わない',target.hpPool===target.groundMaxHp&&other.hpPool===hp);
      target.alive=false;order(f,{type:'attack',target});f.queue=[{type:'attack',target:other}];f.groundShotT=0;f.groundStrikeCooldown=0;fireOnce(f,other);
      check(kind+'：人が予約した次の目標は許可して撃つ',f.order?.target===other&&other.hpPool<hp);
      check(kind+'：名札に許可制',groundTransportLabel(f).includes('許可制'));
      const red=unit(kind,1),blue=unit('vehicle',0,9,27);fleets=[red,blue];red.stance='engage';fireOnce(red,blue);
      check(kind+'：敵AIも明示した攻撃命令で許可し打撃',red.order?.type==='attack'&&red.order.target===blue&&blue.hpPool<blue.groundMaxHp);
    }
    // 残る4兵科×4段。狙いの値でなく本物の damage による耐久差で表を確認。
    const mobileAAPower=groundRuleSet().unitTypes.mobileAA.weapons.find(w=>w.air).power;
    for(const [kind,hits] of [['commando',[2,6,0,0]],['guidedRocket',[4*groundRuleSet().strike.guidedRocket.dmgScale,0,0,0]],['mechanicalAssault',[3,9,0,0]],['mobileAA',[mobileAAPower*.5,mobileAAPower,0,0]]]){
      for(const [i,band] of ['ground','low','high','sea'].entries()){
        const airborne=band==='low'||band==='high';
        const f=unit(kind),t=unit(airborne?'fighter':'infantry',1,8.4,27);t.band=band;
        if(airborne){t.locked=true;t.pos.y=groundSurfaceHeight(t.pos.x,t.pos.z)+(band==='low'?GROUND_SCALE:groundBandHeight(band));}
        fleets=[f,t];order(f,{type:'attack',target:t});const hp=t.hpPool;fireOnce(f,t);
        const factor=band==='ground'?(kind==='guidedRocket'?2:groundDirectWeapon(f,t).armorFactor):groundDirectWeapon(f,t,true).armorFactor;
        const evasion=airborne?.65*(kind==='mobileAA'?.15:1):0;
        check(kind+'：段別の実打撃と通常／自動対空の対象 '+band,near(hp-t.hpPool,hits[i]*factor*(1-evasion)*groundRuleSet().combat.damageScale)&&(['low','high'].includes(band)?!f.fireTarget&&(hits[i]>0?f.groundAATarget===t:!f.groundAATarget):hits[i]===0||f.fireTarget===t));
      }
    }
    for(const band of ['low','high','ground']){
      const f=unit('mobileAA'),t=unit(band==='ground'?'vehicle':'fighter',1,9,27);t.band=band;t.locked=true;
      t.pos.y=groundSurfaceHeight(t.pos.x,t.pos.z)+groundBandHeight(band);
      fleets=[f,t];order(f,{type:'attack',target:t});const hp=t.hpPool;tick(.05);
      const factor=band==='ground'?.5:band==='low'?1-.65*.15:0;
      const expected=mobileAAPower*factor*groundDirectWeapon(f,t,band!=='ground').armorFactor*groundRuleSet().combat.damageScale;
      check('自走対空砲：'+band+'の打撃と高度上限',near(hp-t.hpPool,expected)&&(band==='ground'?f.fireTarget===t:!f.fireTarget&&(f.groundAATarget===t)===(band==='low')));
    }
    for(const band of ['ground','low','high']){
      const f=unit('guidedRocket'),t=unit(band==='ground'?'vehicle':'fighter',1,9,27);t.band=band;fleets=[f,t];order(f,{type:'attack',target:t});const hp=t.hpPool;fireOnce(f,t);
      check('ロケット：間接の対戦車倍率なし、航空には撃たない '+band,near(hp-t.hpPool,(band==='ground'?4*groundRuleSet().strike.guidedRocket.dmgScale:0)*groundRuleSet().combat.damageScale));
    }
    const command=unit('commando'),normal=unit('infantry'),heavy=unit('heavyInfantry',1,9,27);fleets=[command,normal,heavy];groundUpdateSight();
    const hit=f=>{const hp=f.hpPool;damage(f,10,heavy);return hp-f.hpPool;};
    check('開けた場所はコマンドも歩兵も被弾10×損害倍率',near(hit(command),10*groundRuleSet().combat.damageScale)&&near(hit(normal),10*groundRuleSet().combat.damageScale));
    groundForests=[{x:command.pos.x,z:command.pos.z,r:2}];
    check('森：通常6×損害倍率、コマンドは0.6の1.5乗',near(hit(normal),6*groundRuleSet().combat.damageScale)&&near(hit(command),10*.6**1.5*groundRuleSet().combat.damageScale));
    groundBuildings=[{minX:command.pos.x-.5,maxX:command.pos.x-.2,minZ:command.pos.z-.2,maxZ:command.pos.z+.2,bottom:0,top:2}];
    check('森と市街地が重なっても軽減は重複しない',near(hit(command),10*.5**1.5*groundRuleSet().combat.damageScale));groundForests=[];
    check('市街地：通常5×損害倍率、コマンドは0.5の1.5乗',near(hit(normal),5*groundRuleSet().combat.damageScale)&&near(hit(command),10*.5**1.5*groundRuleSet().combat.damageScale));groundBuildings=[];
    check('コマンドは占拠しない',!groundCanCapture(command));
    const machine=unit('mechanicalAssault');fleets=[machine];const hp=machine.hpPool;tick(10);
    check('機械化突撃兵は10秒で最大耐久の1%を消耗',near(machine.hpPool,hp-machine.groundMaxHp*.01));
    machine.hpPool=.001;tick(.05);check('消耗しきると稼働終了し残存数・命令も消える',!machine.alive&&!machine.ships.length&&!machine.order&&machine.hpPool===0);
    // 橋も浅瀬もない本流。新兵科は実経路も渡河表どおり。
    for(const [kind,factor] of [['commando',.2],['guidedRocket',0],['mechanicalAssault',.2],['mobileAA',0]]){
      const f=unit(kind),move=groundMoveKind(f),p=groundPoint(23.47,26);
      check(kind+'：川の速度倍率 '+factor,groundRiverFactor(23.47,26,move)===factor&&groundPass(23.47,26,move)===(factor>0));
      const route=groundPath(groundPoint(21,26),groundPoint(26,26),move);
      check(kind+'：対岸への経路を作れる',!!route&&route.points.every(p=>groundPass(p.x/4+24,18-p.z/4,move)));
      if(factor>0)check(kind+'：実移動で渡河の減速',(()=>{f.pos.copy(p);f.speed=1;f.order={type:'move',path:{points:[p.clone(),p.clone().add(new THREE.Vector3(.5,0,0))],atIndex:1,s:0}};groundFollow(f,.01);return near(f.pos.x-p.x,.01*factor);})());
    }
  }finally{op=saved.op;({fleets,groundSites,groundHeight,groundForests,groundBuildings,groundFog,groundStrikes,groundImpacts,over,end,shoot,burst,unselect,logEvent,groundHud}=saved);Math.random=saved.random;groundHeightCacheReset();}
  return results;
}
// 実画面と写真cで同じ配置を使う。射程1.2km内の3隊を三角に置き、名札が重ならない距離まで寄る。
function setupPermissionScene(){
  const base=groundUnitSpec(OPS.find(o=>o.id==='groundExercise2').quick[0]);
  WOS.start({op:'groundExercise2',fleets:[{...base,name:'機械化突撃兵',groundKind:'mechanicalAssault'}]});setSpeed(0);endDeploy();
  fleets.forEach((f,i)=>{f.stance='evade';f.order=null;f.queue=[];f.pos.copy(groundPoint(43,29+i));});
  op={...op,groundHQ:null}; // ここは射撃許可だけの実画面場面。
  const f=fleets.find(f=>f.team===0),targets=fleets.filter(f=>f.team===1).slice(0,2);
  f.pos.copy(groundPoint(8,25));f.stance='engage';targets[0].pos.copy(groundPoint(9,25));targets[1].pos.copy(groundPoint(8,26));
  targets[0].name='許可する目標';targets[1].name='命じない目標';
  groundUpdateSight();select(f);camAnim=null;controls.target.copy(groundPoint(9,26));camera.position.copy(controls.target).add(new THREE.Vector3(0,30,.01));camera.lookAt(controls.target);controls.update();camera.updateMatrixWorld(true);groundDraw();updateRoster();fleets.forEach(f=>updateFleetLabel(f,false,''));
}
function setupAntiAirScene(){
  const operation=OPS.find(o=>o.id==='groundExercise2'),base=groundUnitSpec(operation.quick[0]),enemies=operation.enemies;
  // 作戦データは撮影用リセット中だけ差し替え、モデルも通常の groundInit で作る。
  try{
    operation.enemies=[{...base,name:'高高度の航空目標',groundKind:'fighter',band:'high',stance:'evade'}];
    WOS.start({op:operation.id,fleets:[{...base,name:'自走対空砲',groundKind:'mobileAA'}]});setSpeed(0);endDeploy();
  }finally{operation.enemies=enemies;}
  const gun=fleets.find(f=>f.team===0),air=fleets.find(f=>f.team===1);
  // Keep allied naval AA from satisfying the gun's immediate-hit assertion first.
  for(const f of fleets)if(f!==gun&&f!==air)f.alive=false;
  for(let i=0;i<400&&air.groundAirTransit;i++)groundAirMotion(air,.05);
  if(air.groundAirState)throw new Error('対空砲の標的機が進入を終えない');
  op={...op,groundStaticEnemies:false};air.locked=true;
  // 高度を変えた直後の実射撃と模型を同じ標的で確認する。
  for(const b of air.bodies)b.hp=b.max=1000;
  groundBodySync(air);air.groundMaxHp=air.hpPool;
  gun.pos.copy(groundPoint(12,26.4));air.pos.copy(groundPoint(13,26.4));air.pos.y=groundUnitHeight(air);gun.stance='engage';groundUpdateSight();select(gun);
  camAnim=null;controls.target.copy(groundPoint(12.5,26.4));camera.position.copy(controls.target).add(new THREE.Vector3(0,70,25));camera.lookAt(controls.target);controls.update();camera.updateMatrixWorld(true);
  groundDraw();updateRoster();
}
async function checkGroundBranches(page,check){
  await page.evaluate(()=>{reset({op:'groundExercise2'});setSpeed(0);endDeploy();});
  for(const c of await page.evaluate(branchCases))check(c.ok,'残り兵科: '+c.name);
  const original=await page.evaluate(()=>localStorage.getItem('wos.save.v1'));
  try{
    await page.evaluate(()=>{WOS.openMenu();document.getElementById('forcesOrg').click();});await page.click('[data-org-force="ground"]');
    // 大隊のタブの最初の中隊の行（2026-11-18 に中隊のページを消した）。
    await page.waitForSelector('[data-ground-kind]');
    const first=await page.getAttribute('[data-ground-kind]','data-ground-kind'),sel=`[data-ground-kind="${first}"]`;
    // 物語で解放する2兵科（陸戦型 W.A.S.・広域戦略支援航空機）は未解放時は選択肢に出ないため、初期は14兵科
    check(await page.locator(sel+' option').count()===14,'残り兵科: 編成画面に初期14兵科');
    // 研究で解放する3兵科は各系統の専用の解放升を研究すると編成で選べるようになる（2026-12-11）
    const lockedBefore=await page.evaluate(s=>['commando','guidedRocket','mechanicalAssault'].every(k=>document.querySelector(`${s} option[value="${k}"]`)?.disabled),sel);
    check(lockedBefore,'残り兵科: 研究前はコマンド・ロケット・機械化突撃兵を選べない');
    // 先に初期解放の mobileAA を選んで保存データを確定させたうえで3系統の兵科解放升を研究済みにする
    await page.selectOption(sel,'mobileAA');
    await page.evaluate(()=>{
      const s=JSON.parse(localStorage.getItem('wos.save.v1'));
      s.prog=s.prog||{};s.prog.groundTech={...(s.prog.groundTech||{}),'ground-infantry':['hp1','hp2','unlockCommando'],'ground-heavy-infantry':['hp1','arm1','arm2','unlockMechAssault'],'ground-artillery':['pow1','rof1','hp1','mob1','rof2','volley1','volley2','unlockRocket']};
      localStorage.setItem('wos.save.v1',JSON.stringify(s));
    });
    await page.reload();await page.evaluate(()=>{WOS.openMenu();document.getElementById('forcesOrg').click();});await page.click('[data-org-force="ground"]');await page.waitForSelector(sel);
    for(const kind of NEW_KINDS){
      await page.selectOption(sel,kind);
      check(await page.inputValue(sel)===kind&&await page.evaluate(([id,kind])=>JSON.parse(localStorage.getItem('wos.save.v1')).groundOrg.companies.find(c=>c.id===id).kind===kind,[first,kind]),'残り兵科: 編成選択・保存 '+kind);
    }
    await page.reload();await page.evaluate(()=>{WOS.openMenu();document.getElementById('forcesOrg').click();});await page.click('[data-org-force="ground"]');await page.waitForSelector(sel);
    check(await page.inputValue(sel)==='mobileAA','残り兵科: 新兵科の保存を再読込');
    await page.evaluate(setupPermissionScene);
    const policy=await page.evaluate(()=>{const f=selected,s=f.stance;applyStance([f],'evade');return f.stance===s&&f.stBtn.disabled&&f.el.textContent.includes('許可制')&&[...stanceEl.querySelectorAll('[data-st]')].every(b=>b.disabled);});
    check(policy,'残り兵科: 許可制表示・自動交戦の切替無効');
    await page.keyboard.press('r');
    check(await page.evaluate(()=>selected.stance==='engage'),'残り兵科: Rでも許可制の方針を変えない');
    // カメラ更新後、描画を2回待ってからクリック座標を取る。
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const p=await page.evaluate(()=>{const t=fleets.find(f=>f.name==='許可する目標'),p=proj(t.pos),hit=document.elementFromPoint(p.x,p.y);if(pick(p.x,p.y).best!==t||!(hit===renderer.domElement||t.el.contains(hit)))throw new Error('目標のクリック位置に別の名札が重なっている');return p;});
    await page.mouse.click(p.x,p.y);
    await page.click('#pick [data-pk="attack"]');
    check(await page.evaluate(()=>{const t=fleets.find(f=>f.name==='許可する目標'),other=fleets.find(f=>f.name==='命じない目標'),f=selected,hp=t.hpPool,otherHP=other.hpPool;const ordered=f.order?.target===t;for(let i=0;i<22;i++)step(.05);groundDraw();return ordered&&t.hpPool<hp&&other.hpPool===otherHP&&f.fireTarget===t;}),'残り兵科: 実クリックで許可した目標だけを撃つ');
    await page.evaluate(setupAntiAirScene);
    check(await page.evaluate(()=>{
      const gun=selected,air=fleets.find(f=>f.team===1),hp=air.hpPool,real=damage;
      let ownHits=0;
      damage=(t,n,src,...rest)=>{if(src===gun&&t===air&&n>0)ownHits++;return real(t,n,src,...rest);};
      const fire=()=>{for(const b of gun.bodies)b.aaT=0;groundStep(.05);};
      try{
        fire();
        const highBlocked=air.band==='high'&&!ownHits&&air.hpPool===hp&&!gun.groundAATarget;
        air.band='low';air.pos.y=groundUnitHeight(air);fire();groundDraw();
        return highBlocked&&ownHits>0&&air.hpPool<hp&&gun.groundAATarget===air&&!gun.fireTarget&&air.groundModel.visible;
      }finally{damage=real;}
    }),'残り兵科: 実画面の自走対空砲は高高度で撃たず、低高度へ降りてから撃つ');
  }finally{await page.evaluate(s=>{if(s===null)localStorage.removeItem('wos.save.v1');else localStorage.setItem('wos.save.v1',s);},original);await page.reload();}
}
function nodeChecks(){
  const element={style:{},remove(){},classList:{toggle(){}},querySelector:()=>({}),querySelectorAll:()=>[],setAttribute(){},addEventListener(){}};
  const ctx=vm.createContext({THREE:require('three'),window:{},document:{querySelectorAll:()=>[],getElementById:()=>element},fleets:[],op:{ground:'exercise2',wipeLose:false},over:false,gameSec:0,TEAM_COL:['blue','red'].map(c=>new (require('three').Color)(c)),dropArrow:()=>{},makeArrow:()=>null,speedOf:f=>f.speed,shoot:()=>{},burst:()=>{},end:()=>{},tutorialProtected:()=>false,tutorialDamage:()=>{},patrolHunting:()=>false,umbrellaPack:()=>false,engaged:new Map(),fortress:{defend:false},phaseName:'交戦',logEvent:()=>{},unselect:()=>{},groundHud:()=>{}});
  for(const file of ['data/ground-rules.js','data/terrain/exercise2.js','battle/terrain.js','battle/ground-sight.js','battle/ground-ballistics.js','battle/ground-air.js','battle/ground-air-orders.js','battle/ground-air-missions.js','battle/ground-scatter.js','battle/ground-fx.js','battle/ground-visuals.js','battle/ground-aa.js','battle/ground-strike.js','battle/ground-transport.js','battle/ground-supply.js','battle/ground-naval.js','battle/ground.js','battle/ground-script.js','battle/ground-volley.js']){vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),ctx);ctx.WOS_TERRAIN=ctx.window.WOS_TERRAIN;}
  const hud=fs.readFileSync(path.join(__dirname,'../battle/hud.js'),'utf8'),sim=fs.readFileSync(path.join(__dirname,'../battle/sim.js'),'utf8');
  vm.runInContext(hud.slice(hud.indexOf('function order('),hud.indexOf('const ray=')),ctx);
  vm.runInContext(sim.slice(sim.indexOf('function damage('),sim.indexOf('function destroyFleet(')),ctx);
  vm.runInContext(sim.slice(sim.indexOf('function nextOrder('),sim.indexOf('function followPath(')),ctx);
  ctx.followPath=(f,dt)=>vm.runInContext('groundFollow',ctx)(f,dt);
  const results=vm.runInContext(`(${branchCases.toString()})()`,ctx),failed=results.filter(c=>!c.ok);
  console.log(`| 残り兵科・射撃許可（ブラウザ不要・実 damage） | ${results.length-failed.length}/${results.length} 成功 |`);
  if(failed.length){console.error(failed);process.exitCode=1;}
}
module.exports={checkGroundBranches,setupPermissionScene,setupAntiAirScene,NEW_KINDS};
if(require.main===module)nodeChecks();
