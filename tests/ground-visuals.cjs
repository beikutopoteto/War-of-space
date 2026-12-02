async function checkGroundVisuals(page,check){
  const rows=await page.evaluate(()=>{
    const rows=[],record=(name,ok)=>rows.push({name,ok:!!ok});
    const calls={};
    let sampleGuns=null;
    const names=['muzzle','shot','hit','blast','airBurst','plume'];
    const originals=Object.fromEntries(names.map(name=>[name,GFX[name]]));
    for(const name of names){
      calls[name]=[];
      GFX[name]=(...args)=>{
        const fx=originals[name](...args);
        calls[name].push({args,fx,guns:sampleGuns?.()});
        return fx;
      };
    }
    const addTarget=(kind,band='ground')=>{
      const t=makeFleet(1,groundUnitSpec({name:'射撃の標的',kind,at:[11,27],band,platoons:1}));
      fleets.push(t);groundInitUnit(t);
      t.band=band;
      if(band==='low'&&kind==='fighter'){
        // 低高度の段から地上の対空が届く高さまで降下した機体。
        t.pos.y=groundSurfaceHeight(t.pos.x,t.pos.z)+GROUND_SCALE;
      }
      t.stance='evade';t.groundVisible=[true,true];
      return t;
    };
    const scene=(kind,target,band='ground')=>{
      reset({op:'groundExercise2',fleets:[{name:'見た目の確認',kind,at:[9,27],platoons:1}]});
      if(talking)endTalk();if(deploying)endDeploy();setSpeed(0);
      for(const f of fleets)f.alive=f.team===0;
      const f=fleets.find(f=>f.alive),t=addTarget(target,band);
      f.pos.copy(groundPoint(9,27));f.heading.set(0,0,1);f.groundTrack=null;f.groundDeployed=true;
      f.dmg=.001;f.stance='engage';t.stance='evade';f.groundVisible=t.groundVisible=[true,true];
      for(const b of f.bodies)b.shotT=b.aaT=b.parallelT=100;
      return {f,t};
    };
    const single=(f,t,aa=false,parallel=false)=>{
      f.bodies[0][aa&&f.groundKind!=='was'?'aaT':aa||parallel?'parallelT':'shotT']=0;
      groundBodyFire(f,t,0,aa);groundDraw();
    };
    const currentPose=f=>f.groundModel.userData.pose.stand[0].geometry;
    const pose=(f,key)=>currentPose(f)===f.groundModel.userData.special.get(key);
    const advance=seconds=>{gameSec+=seconds;groundDraw();};
    const drawUntilShot=(before,step)=>{
      for(let i=0;i<6&&calls.shot.length===before;i++){
        step?.(.05);
        advance(.05);
      }
    };
    const gatlingBurst=(f,t,aa=false)=>{
      groundDraw();
      const start=gameSec,before=Object.fromEntries(names.map(name=>[name,calls[name].length]));
      const target=groundBodyTarget(f,0,t,aa?groundAARange(f,t):groundTargetRange(f,t),aa);
      const entries=[],add=groundFxAdd;
      let initial,guns,shoulder,hitPoint;
      sampleGuns=()=>{
        const mesh=groundFiringMesh(f,0);
        const points=mesh?.geometry.userData.guns;
        if(!points)return [];
        mesh.updateWorldMatrix(true,false);
        return points.map(p=>groundVisuals.worldToLocal(mesh.localToWorld(new THREE.Vector3().fromArray(p))));
      };
      groundFxAdd=(type,start,life,create,options)=>{
        entries.push({type,start,life});
        return add(type,start,life,create,options);
      };
      try{
        single(f,t,aa,!aa);
        if(!target)return false;
        const body=f.groundModel.userData.pose.stand[0],geo=body.geometry.userData;
        if(!geo.guns)return false;
        body.updateWorldMatrix(true,false);
        const world=local=>groundVisuals.worldToLocal(body.localToWorld(new THREE.Vector3().fromArray(local)));
        guns=geo.guns.map(world);
        shoulder=world(geo.muzzle);
        hitPoint=groundVisualBodyPoint(t,target.j,target.pos);
        if(t.band==='ground')hitPoint.y+=t.groundBodySpec.body*.5;
        initial=entries.length;
        // 最後の着弾（0.84秒）を描き、射撃姿勢が切れる1.05秒より前に確認する。
        for(let k=1;k<=18;k++){gameSec=start+k*.05+.001;groundDraw();}
      }finally{groundFxAdd=add;sampleGuns=null;}
      const tracers=calls.shot.slice(before.shot),flashes=calls.muzzle.slice(before.muzzle),hits=calls.hit.slice(before.hit);
      return initial===3&&entries.length===40&&entries.every(e=>e.type==='direct')&&guns.length===1&&
        tracers.length===16&&flashes.length===16&&hits.length===8&&
        tracers.every(({args:[path,duration,kind,size],guns})=>{
          const muzzle=path(0),offset=path(1).sub(hitPoint);
          return guns?.length===1&&muzzle.distanceTo(guns[0])<1e-6&&muzzle.distanceTo(shoulder)>.1&&duration===.14&&kind==='tracer'&&size===.03&&
            Math.abs(offset.x)<=.18&&Math.abs(offset.z)<=.18&&offset.y>=-.054&&offset.y<=.126;
        })&&flashes.every(({args:[size,options],fx,guns})=>guns?.length===1&&size>=.09*.8&&size<=.09*1.2&&options.life===.06&&fx.group.position.distanceTo(guns[0])<1e-6)&&
        hits.every(({args:[size],fx},k)=>size===.12&&fx.group.position.distanceTo(tracers[k*2].args[0](1))<1e-6)&&
        entries.filter(e=>e.life===.14).every((e,k)=>Math.abs(e.start-start-k*.05)<1e-6)&&
        entries.filter(e=>e.life===.5).every((e,k)=>Math.abs(e.start-start-.14-k*.1)<1e-6);
    };
    try{
      let {f,t}=scene('vehicle','vehicle');
      const heading=f.heading.clone(),position=groundBodyPosition(f,0);
      camera.position.copy(position).add(new THREE.Vector3(0,2,4));
      const target=groundBodyTarget(f,0,t,groundTargetRange(f,t));
      groundDraw();
      const beforeTank=calls.shot.length;
      single(f,t);
      drawUntilShot(beforeTank);
      const body=f.groundModel.userData.formation.bodies[0],parts=body.userData.aimParts;
      groundVisuals.updateWorldMatrix(true,true);
      const muzzle=parts.gun?.localToWorld(new THREE.Vector3(0,0,parts.rig.muzzle));
      if(muzzle)groundVisuals.worldToLocal(muzzle);
      const tracer=calls.shot.at(-1),flash=calls.muzzle.at(-1);
      record('直射の砲塔と砲口が撃った体・標的に合う',target&&parts.parts?.parent===body&&Math.abs(parts.turret.rotation.y)>.5&&muzzle?.distanceTo(flash?.fx.group.position)<1e-6&&tracer?.args[2]==='tracer'&&tracer.args[0](0).distanceTo(muzzle)<1e-6&&tracer.args[0](1).distanceTo(target.pos)<.6&&f.heading.equals(heading)&&groundBodyPosition(f,0).equals(position));
      advance(.45);
      const tank=GFX.tank,tankImpact=calls.blast.at(-1),smoke=flash?.fx.group.children.find(o=>o.isGroup);
      const end=tracer?.args[0](1),at=tankImpact?.fx.group.position;
      record('戦車は見本の灰色の砲煙と弾の筋を表示する',flash?.args[0]===tank.muzzleSize*GROUND_BODY_SCALE&&smoke?.children.length===3&&smoke.children.every(p=>p.visible&&p.material.color.getHex()===0x8a8a8c)&&tracer.args[1]===tank.duration&&tracer.args[3]===tank.tracerSize*GROUND_BODY_SCALE);
      record('戦車の直射は到達点の地表に見本の土煙を出す',tankImpact?.args[0]===tank.impactRadius*GROUND_BODY_SCALE&&tankImpact.args[1].smokeK===tank.impactSmoke&&at.x===end.x&&at.z===end.z&&at.y===groundSurfaceHeight(end.x,end.z)+.025);

      ({f,t}=scene('artillery','infantry'));
      t.seen=true;
      const markerAtTarget=()=>fPos.some((x,i)=>i%3===0&&fCol[i+1]>0&&Math.abs(x-t.pos.x)<1e-5&&Math.abs(fPos[i+2]-t.pos.z)<1e-5);
      camera.position.copy(t.pos).add(new THREE.Vector3(0,60,60));updateStalks();
      const farMarker=markerAtTarget();
      camera.position.copy(t.pos).add(new THREE.Vector3(2,3,4));updateStalks();
      record('地上部隊の足元の光は遠景で表示し、近景の着弾とは重ならない',farMarker&&!markerAtTarget());
      f.dmg=10000;
      const beforeArtillery=calls.shot.length;
      const aim=groundBodyPosition(t,0),shot=groundStrikeLaunch(f,aim,aim);
      groundDraw();
      drawUntilShot(beforeArtillery,groundStrikeStep);
      const shell=calls.shot.at(-1);
      const heArt=f.groundModel.userData.formation.bodies[0].userData.aimParts;
      heArt.gun?.updateWorldMatrix(true,false);
      const axis=new THREE.Vector3(0,0,1);
      if(heArt.gun)axis.transformDirection(heArt.gun.matrixWorld);
      const path=shell?.args[0],exit=path?.(.01).sub(path(0)).normalize();
      record('自走砲の曲射は発射時の砲身方向から出る',
        shot&&shell?.args[2]==='shell'&&!heArt.rig.hasTurret&&heArt.gun?.rotation.x<0&&exit?.dot(axis)>1-1e-8);
      groundStrikeStep(shot.left);groundDraw();
      const blast=calls.blast.at(-1);
      record('着弾は弾の半径で爆風を描く',blast?.args[0]===shot.radius&&blast.fx.group.parent===groundVisuals&&!groundImpacts[0].visual.ring);
      advance(.75);
      let lit=false;
      blast.fx.group.traverse(o=>{if(o.isLine||o.material?.blending===THREE.AdditiveBlending)lit=true;});
      record('砲撃で体が撃破されても着弾は土煙だけで、発光や外周線を出さない',t.bodies.some(b=>!b.alive)&&!lit&&calls.hit.length===0);
      advance(6.26);
      record('着弾の効果は期限で取り外す',!blast?.fx.group.parent&&!groundFxQueues.blast.length);
      for(const [type,queue] of Object.entries(groundFxQueues)){
        const make=()=>({group:new THREE.Group(),update:()=>true});
        groundFxAdd(type,gameSec,10,make);groundFxDraw(gameSec);
        const oldest=queue.at(-1).fx.group,limit=groundFxLimit(type);
        for(let i=0;i<limit+3;i++)groundFxAdd(type,gameSec,10,make);
        record(type+' の上限で古い効果を取り外す',queue.length===limit&&!oldest.parent);
      }
      groundFxReset();

      ({f,t}=scene('was','infantry'));
      const special=f.groundModel.userData.special;
      record('地球 W.A.S. の地上・飛行射撃の形に右腕の銃口が1つある',
        ['wasFire','wasFlyFire'].every(key=>special.get(key)?.userData.guns?.length===1));
      record('地球 W.A.S. の対歩兵射撃は右腕から16発、着弾は8回',gatlingBurst(f,t));
      record('W.A.S. の地上射撃姿勢',pose(f,'wasFire'));
      advance(1.1);
      const climbs=groundWasToggle(f);groundDraw();
      record('W.A.S. の上昇姿勢と背中の噴射',climbs&&pose(f,'wasFlyUp')&&groundFxPlumesUsed>=2*f.bodies0&&calls.plume.length>0);
      groundStepBand(f,groundRuleSet().wasFlight.transitionSec);f.pos.y=groundUnitHeight(f);advance(.5);
      record('W.A.S. の空中待機姿勢',pose(f,'wasFly'));
      f.order={type:'move'};f.pos.x+=.05;advance(.05);
      record('W.A.S. の通常飛行は盾を下げ、機体の位置が有効',pose(f,'wasFlyMarch')&&f.groundModel.userData.pose.stand.every(b=>b.position.toArray().every(Number.isFinite)));
      f.order={type:'move',groundAdvance:true};f.pos.x+=.05;advance(.05);
      record('W.A.S. の進撃飛行は盾を構える',pose(f,'wasFlyMove'));
      f.order={type:'attack',target:t};f.pos.x+=.05;advance(.05);
      record('W.A.S. の追撃飛行は盾を構える',pose(f,'wasFlyMove'));
      t.alive=false;t=addTarget('fighter','low');f.order=null;
      const incoming=groundBodyTarget(f,0,t,groundAARange(f,t),true),hitsBefore=calls.hit.length;
      single(f,t,true);
      record('W.A.S. の空中射撃姿勢',pose(f,'wasFlyFire'));
      advance(.3);
      const impact=calls.hit.at(-1)?.fx.group.position;
      record('W.A.S. の対空射撃は空中で炸裂する',incoming&&calls.hit.length>hitsBefore&&impact.distanceTo(incoming.pos)<.3&&impact.y>groundSurfaceHeight(impact.x,impact.z));
      const lands=groundWasToggle(f);groundDraw();
      record('W.A.S. の下降姿勢',lands&&pose(f,'wasFlyDown'));

      for(const band of ['cruise','low']){
        ({f,t}=scene('was','infantry'));
        f.band=band;f.pos.y=groundUnitHeight(f);
        record('W.A.S. の飛行中の対地射撃も右腕から16発（'+band+'）',gatlingBurst(f,t)&&pose(f,'wasFlyFire'));
      }
      ({f,t}=scene('was','fighter','low'));
      record('W.A.S. の地上からの対空射撃も右腕から16発',gatlingBurst(f,t,true)&&pose(f,'wasFire'));

      ({f,t}=scene('was','vehicle'));
      f.bodies[0].groundRocket={roundsLeft:0,readyAt:gameSec+5};
      const wasTracers=calls.shot.length;
      single(f,t);drawUntilShot(wasTracers);
      const wasBody=f.groundModel.userData.pose.stand[0];
      wasBody.updateWorldMatrix(true,false);
      const wasMuzzle=groundVisuals.worldToLocal(wasBody.localToWorld(new THREE.Vector3().fromArray(wasBody.geometry.userData.muzzle)));
      const wasShot=calls.shot.at(-1)?.args;
      record('W.A.S. の対戦車射撃は左肩から太さ .09 の1発',
        calls.shot.length===wasTracers+1&&wasShot[3]===.09&&wasShot[0](0).distanceTo(wasMuzzle)<1e-6);

      ({f,t}=scene('heavyInfantry','vehicle'));
      single(f,t);
      record('重強化歩兵は対戦車射撃で発射機を起こす',pose(f,'hinfMsl')&&calls.shot.at(-1)?.args[2]==='rocket');
      ({f,t}=scene('heavyInfantry','infantry'));
      const heavyShots=calls.shot.length;
      f.bodies[0].parallelT=0;single(f,t);
      const rifle=f.groundModel.userData.pose.stand[0];
      rifle.updateWorldMatrix(true,false);
      const rifleMuzzle=groundVisuals.worldToLocal(rifle.localToWorld(new THREE.Vector3().fromArray(rifle.geometry.userData.muzzle)));
      record('重強化歩兵は対歩兵射撃でミサイルとライフルを併射する',
        calls.shot.slice(heavyShots).map(s=>s.args[2]).sort().join()==='rocket,tracer'&&
        currentPose(f)===f.groundModel.userData.pose.rest&&rifleMuzzle.distanceTo(calls.muzzle.at(-1)?.fx.group.position)<1e-6);
      t.alive=false;t=addTarget('fighter','low');single(f,t,true);
      record('重強化歩兵は対空射撃でも発射機を起こす',pose(f,'hinfMsl')&&calls.shot.at(-1)?.args[2]==='rocket');
      ({f,t}=scene('artillery','vehicle'));
      const source=groundBodyPosition(f,0),targetPoint=groundBodyPosition(t,0);
      const gunState=f.groundModel.userData.formation.bodies[0].userData.aimParts;
      const takeAim=()=>groundVisualAim(f,0,source,targetPoint,{indirect:true});
      groundDraw();
      takeAim();
      advance(.05);
      const firstTurn=Math.abs(gunState.yaw);
      for(let i=0;i<14;i++)advance(.05);
      takeAim();
      for(let i=0;i<19;i++)advance(.05);
      const kept=Math.abs(gunState.yaw);
      advance(.15);
      const returning=Math.abs(gunState.yaw);
      groundDraw();
      const frozen=Math.abs(gunState.yaw)===returning;
      record('自走砲の旋回は上限つきで、最後の発砲から保持した後なめらかに戻る',
        firstTurn>0&&firstTurn<=.075+1e-8&&kept>.5&&returning<kept&&returning>kept-.16&&frozen&&!!gunState.parts?.parent);
      reset({op:'charybdis'});setSpeed(0);
      record('作戦切替で効果・噴射を破棄する',Object.values(groundFxQueues).every(q=>!q.length)&&!groundFxPlumes.length&&!groundGatlingBursts.length&&!groundVisuals);
    }finally{Object.assign(GFX,originals);}
    return rows;
  });
  for(const {name,ok} of rows)check(ok,'地上の見た目: '+name);
}
function nodeChecks(){
  const {createGroundContext}=require('./ground-landing.cjs');
  const {ctx,run}=createGroundContext();
  const createElement=ctx.document.createElement;
  const gradient=()=>({addColorStop(){}});
  ctx.document.createElement=tag=>tag==='canvas'?{getContext:()=>({
    translate(){},scale(){},fillRect(){},save(){},restore(){},createRadialGradient:gradient,createLinearGradient:gradient
  })}:createElement(tag);
  return run(`(() => {
    const rows=[],record=(name,ok)=>rows.push({name,ok:!!ok});
    groundVisuals=new THREE.Group();
    const f=makeFleet(0,{groundKind:'was',name:'W.A.S.',type:'cv',n:1,scale:.3,pos:[0,0],groundPlatoons:1});
    groundInitUnit(f);
    f.band='low';f.pos.y=groundUnitHeight(f);f.heading.set(0,0,-1);
    const track=f.groundWasFlight=groundWasFlightTrack(f);
    const model=f.groundModel,body=model.userData.formation.bodies[0],yaw=Math.PI/2;
    const config=groundRuleSet().wasCombat.thrust,point=track.bodies[0].pos.clone(),key='wasFlyMarch';
    model.position.copy(f.pos);model.position.y+=GROUND_BODY_LIFT;
    model.rotation.y=Math.PI;
    body.geometry=model.userData.special.get(key);
    const draws=[],near=(a,b)=>Math.abs(a-b)<1e-7;
    GFX.plume=()=>{
      const group=new THREE.Group();
      return {group,update:(now,power,length)=>draws.push({power,length,at:group.position.clone()})};
    };
    const frame=(time,sideKm,angle=yaw)=>{
      gameSec=time;track.bodies[0].pos.copy(point).addScaledVector(new THREE.Vector3(0,0,-1),sideKm*GROUND_SCALE);
      track.bodies[0].yaw=angle;
      groundFormationDraw(f,time);
      groundFxPlumesUsed=draws.length=0;
      groundWasPlume(body,time,config);
      groundWasPlume(body,time,config,true);
      return draws.slice();
    };
    frame(0,0);frame(.05,.05);
    const cruise=frame(.12,.12);
    const nozzles=body.geometry.userData.nozzles,nozzle=nozzles.find(n=>!n.calfSide),flame=groundFxPlumes[0].group;
    const idlePower=config.back.idlePower*.95;
    const calfAt=(draws,side)=>draws.find(d=>d.at.distanceTo(new THREE.Vector3().fromArray(nozzles.find(n=>n.calfSide===side).p))<1e-7)?.power??0;
    const direction=()=>new THREE.Vector3(0,0,1).applyQuaternion(flame.getWorldQuaternion(new THREE.Quaternion()));
    const straight=direction();
    const boost=frame(.22,.30);
    const bank=body.rotation.z,tilted=direction();
    const localUp=new THREE.Vector3(0,1,0).applyQuaternion(body.getWorldQuaternion(new THREE.Quaternion()));
    const nozzleDirection=new THREE.Vector3().fromArray(nozzle.d)
      .applyQuaternion(body.getWorldQuaternion(new THREE.Quaternion()));
    record('等速巡航では背中2口だけが小さく点く',
      cruise.length===2&&cruise.every(d=>d.power>0&&near(d.power,idlePower)&&near(d.length,1)));
    record('急加速で背中の噴射が強く長くなり、左への横加速では右脚が強い',
      boost[0].power>cruise[0].power&&boost[0].length>cruise[0].length&&calfAt(boost,-1)>calfAt(boost,1));
    record('横加速に向けてロールし、ヨーを保ったまま背中の噴射口も傾く',
      bank<0&&localUp.z<0&&Math.abs(body.rotation.y+Math.PI-yaw)<1e-7&&
      flame.parent===body&&flame.position.distanceTo(new THREE.Vector3().fromArray(nozzle.p))<1e-7&&
      tilted.distanceTo(nozzleDirection)<1e-7&&tilted.distanceTo(straight)>1e-7);
    let sustained;
    for(let i=1;i<=20;i++){
      const dt=i/10;
      sustained=frame(.22+dt,.30+1.8*dt+5*dt*(dt+.1));
    }
    record('強い加速が続いても背中は短い噴射で通常出力へ戻る',near(sustained[0].power,idlePower));
    delete body.userData.wasThrust;
    frame(3,0,-Math.PI+.05);
    const right=frame(3.1,0,Math.PI-.15);
    const left=frame(3.2,0,-Math.PI+.05);
    record('ヨーで反対側の脚が強く噴く。±πをまたぐ旋回でも背中は通常出力',
      calfAt(right,1)>calfAt(right,-1)&&calfAt(left,-1)>calfAt(left,1)&&
      near(right[0].power,idlePower)&&near(left[0].power,idlePower));
    delete body.userData.wasThrust;
    frame(4,0,Math.PI);frame(4.1,.1,Math.PI);
    const braking=frame(4.2,.16,Math.PI);
    record('減速すると左右両方のふくらはぎが噴く',
      calfAt(braking,1)>0&&near(calfAt(braking,1),calfAt(braking,-1)));
    delete body.userData.wasThrust;
    frame(5,0);track.bodies[0].boost=1;
    const leap=frame(5.1,0);
    record('跳躍やブースト横滑りの合図で背中が強く噴く',leap[0].power>idlePower);
    const company=Array.from({length:16},()=>new THREE.Mesh(body.geometry));
    groundFxPlumesUsed=draws.length=0;
    for(const b of company)groundWasPlume(b,6,config);
    for(const b of company)groundWasPlume(b,6,config,true,config.calf.transitionPower);
    groundWasPlume(body,6,config);
    record('16機分の背中と離着陸の両脚が最大64口に収まる',
      draws.length===64&&groundFxPlumesUsed===64&&draws.slice(32).every(d=>calfAt([d],1)>0||calfAt([d],-1)>0));

    groundHeight=groundSightHeight=()=>0;
    const spawn=(kind,band='ground')=>{
      const unit=makeFleet(0,groundUnitSpec({kind,name:kind,at:[14,26],band,platoons:1}));
      groundInitUnit(unit);
      return unit;
    };
    const lose=(unit,showLoss=false)=>groundBodyHit(unit,unit.bodies[0],unit.bodies[0].hp,showLoss);
    const resetWrecks=()=>{groundFxReset();gameSec=0;};
    const drawWrecks=age=>{gameSec=age;groundFxDraw(age);};
    const queue=groundFxQueues.wreck,rules=groundRuleSet().wreckVisuals;
    const kinds=['was','vehicle','artillery','mobileAA','apc','guidedRocket','scout','engineer','supply','fighter','attack','supportAircraft'];
    record('通常の個体撃破で兵科別の残骸が出る。着弾演出のある撃破でも出る',kinds.every(kind=>{
      resetWrecks();
      const unit=spawn(kind,kind==='fighter'||kind==='supportAircraft'?'high':kind==='attack'?'low':'ground');
      const otherHp=unit.bodies.slice(1).map(b=>b.hp);
      lose(unit);drawWrecks(0);
      return queue.length===1&&queue[0].fx.group.parent===groundVisuals&&!unit.bodies[0].alive&&
        unit.bodies.slice(1).every((b,i)=>b.alive&&b.hp===otherHp[i])&&!groundFxQueues.direct.length;
    }));
    record('歩兵系は従来の光だけを出し、着弾済みの場合は光を重ねない',
      ['infantry','heavyInfantry','commando','mechanicalAssault'].every(kind=>{
        resetWrecks();lose(spawn(kind));if(groundFxQueues.direct.length||queue.length)return false;
        lose(spawn(kind),true);return groundFxQueues.direct.length===1&&!queue.length;
      }));
    resetWrecks();
    const walking=spawn('was'),source=walking.groundModel.userData.formation.bodies[0];
    lose(walking);drawWrecks(0);
    const walkingWreck=queue[0],fallen=walkingWreck.fx.group.children[0];
    const startsStanding=fallen.geometry===source.geometry&&fallen.material!==source.material;
    drawWrecks(rules.walkingWas.collapseSec);
    const collapsed=fallen.geometry===groundWreckEarthKneel&&Math.hypot(fallen.rotation.x,fallen.rotation.z)>1;
    drawWrecks(rules.walkingWas.lifeSec-rules.walkingWas.fadeSec/2);
    const faded=near(fallen.material.opacity,.5);
    drawWrecks(rules.walkingWas.lifeSec);
    record('歩行中の W.A.S. は膝をついて倒れ、残骸が薄れて消える',
      startsStanding&&collapsed&&faded&&!walkingWreck.fx.group.parent);
    record('W.A.S. は離陸中も着地前も飛行中と同じ残骸枠で落ちる',
      [['ground','cruise'],['cruise','ground'],['low','ground']].every(([band,to])=>{
        resetWrecks();const unit=spawn('was',band);
        unit.bandTo=to;unit.bandLeft=groundBandSeconds(unit,to)/2;unit.pos.y=groundUnitHeight(unit);
        lose(unit);drawWrecks(0);
        const [,trail]=queue[0]?.fx.group.children??[];
        return trail?.children[0].visible;
      }));
    resetWrecks();
    const random=GFX.visualRandom;
    GFX.visualRandom=()=>.2;
    lose(spawn('vehicle'));drawWrecks(0);
    const tank=queue[0],hull=tank.fx.group.children[0],turret=hull.children[0];
    const resting=turret.position.y;
    drawWrecks(rules.vehicle.turretFlightSec/2);
    const launched=turret.position.y>resting+.5;
    drawWrecks(rules.vehicle.turretFlightSec);
    const landed=new THREE.Box3().setFromObject(hull).min.y;
    const turretFloor=new THREE.Box3().setFromObject(turret).min.y;
    drawWrecks(rules.vehicle.lifeSec-rules.vehicle.fadeSec/2);
    GFX.visualRandom=random;
    record('戦車の砲塔が吹き上がって地面に落ち、黒い車体と一緒に薄れる',
      launched&&near(turretFloor,.03)&&landed<=turretFloor+1e-7&&near(hull.material.opacity,.5)&&hull.material.color.getHex()===0x393534);
    record('戦闘機・攻撃機は撃破時の向きと速度で墜落を始め、地上で爆発する',
      ['fighter','attack'].every(kind=>{
        resetWrecks();
        const unit=spawn(kind,kind==='fighter'?'high':'low'),flight=groundAirSquadTrack(unit).bodies[0];
        const dt=.001;flight.yaw=.8;flight.pitch=-.12;flight.bank=.24;flight.velocity.set(12,-1,10);
        const hit=flight.pos.clone();
        lose(unit,true);drawWrecks(0);
        const entry=queue[0],[wreck,trail,impact,...fragments]=entry.fx.group.children;
        const initial=wreck.position.equals(hit)&&near(wreck.rotation.y,.8)&&near(wreck.rotation.z,.24)&&!impact.visible;
        drawWrecks(dt);
        const inertia=wreck.position.clone().sub(hit).divideScalar(dt).distanceTo(flight.velocity)<.06;
        drawWrecks(entry.life-rules.aircraft.smokeSec+.05);
        return initial&&inertia&&impact.visible&&!wreck.visible&&!trail.children[0].visible&&
          near(impact.position.y,.035)&&fragments.length>=2&&fragments.length<=3;
      }));
    resetWrecks();
    const support=spawn('supportAircraft','high'),supportFlight=groundAirSquadTrack(support).bodies[0];
    supportFlight.velocity.set(4,0,0);supportFlight.yaw=Math.PI/2;
    lose(support);drawWrecks(0);
    const heavy=queue[0],[airframe,trail,impact,...parts]=heavy.fx.group.children;
    const wingFire=trail.children[0].position.distanceTo(airframe.position)>airframe.scale.x*.5;
    const duration=heavy.life-rules.support.smokeSec;
    drawWrecks(duration*.4);
    record('広域戦略支援航空機は片翼が燃え、ゆっくり傾いて空中で破片が離れる',
      duration>=4.9&&wingFire&&Math.abs(airframe.rotation.z)<.6&&
      parts.length>=1&&parts.length<=2&&parts.some(p=>p.visible)&&!impact.visible);
    resetWrecks();
    globalThis.H=900;globalThis.camera=new THREE.PerspectiveCamera(45);
    camera.position.set(1000,1000,1000);
    lose(spawn('supportAircraft','high'));drawWrecks(0);
    record('遠景の墜落は煙を減らし、破片を作らない',
      queue[0].fx.group.children.length===3&&queue[0].fx.group.children[1].children.length===rules.farSmokePuffs+2);
    const oldest=queue[0],next=spawn('vehicle');
    lose(next);drawWrecks(0);const second=queue[1];
    for(let i=0;i<rules.limit-1;i++)lose(spawn('was'));
    record('残骸の上限を超えると兵科に関係なく古いものから取り外す',
      queue.length===rules.limit&&queue[0]===second&&!oldest.fx.group.parent&&second.fx.group.parent===groundVisuals);
    groundFxReset();

    // 歩兵系の各人が撃った相手の体の方へ滑らかに向き直り、空中の相手なら銃を上へ向け、保持切れで戻る
    {
      op={id:'groundExercise2',ground:'exercise2',groundHQ:null,groundStaticEnemies:false,npc:null};
      groundHeight=groundSightHeight=()=>0;groundHeightCacheReset();
      groundForests=[];groundBuildings=[];groundSites=[];groundTerritory=null;groundSupplyNet=null;
      gameSec=0;revealMode=true;over=false;groundVisuals=new THREE.Group();
      const mkUnit=(team,kind,x,z,platoons=1,band='ground')=>{
        const u=makeFleet(team,{groundKind:kind,name:kind+team,type:'cv',n:1,scale:.3,pos:[x,z],groundPlatoons:platoons,stance:'engage',band});
        u.el.classList.toggle=()=>{};
        u.heading.set(0,0,-1);u.march.copy(u.heading);
        fleets.push(u);groundInitUnit(u);
        if(band==='cruise'){u.band='cruise';u.pos.y=groundUnitHeight(u);}
        return u;
      };
      const origHud=groundHud,origPlanDraw=groundPlanDraw,origAreaDraw=groundAreaDraw,origPatrolDraw=groundAirPatrolDraw;
      groundHud=groundPlanDraw=groundAreaDraw=groundAirPatrolDraw=()=>{};
      try{
      fleets=[];
      const inf=mkUnit(0,'infantry',0,0,1,'ground');
      const was=mkUnit(1,'was',0,0,4,'cruise');
      was.hpPool=was.groundMaxHp=1e6;for(const b of was.bodies)b.hp=b.max=1e5;
      was.stance='evade';
      const wf=was.groundWasFlight=groundWasFlightTrack(was);
      wf.bodies.forEach((b,i)=>{
        const a=i/wf.bodies.length*Math.PI*2;
        b.pos.set(Math.sin(a)*1.4,.75,Math.cos(a)*1.4);
      });
      was.groundBodyGeometry=null;
      groundUpdateSight();
      // 小銃と携帯ロケットは次弾までの間隔が異なる。初弾をそろえて保持中に姿勢を見る。
      for(const b of inf.bodies)b.shotT=0;
      const targets=new Set();
      const origFire=groundFireDirect;
      groundFireDirect=(f,t,fraction,aa,body)=>targets.add(body);
      try{
        for(let step=0;step<15;step++){
          gameSec+=.05;
          groundBodyTrack(inf,true);
          groundBodyFire(inf,was,.05);
          groundDraw();
        }
      }finally{groundFireDirect=origFire;}
      const yaws=groundBodyPositions(inf).yaws;
      const allLooked=inf.bodies.every(b=>b.look&&b.look.until>gameSec);
      const aligned=allLooked&&inf.bodies.every((b,i)=>Math.abs(groundWrap(yaws[i]-b.look.yaw))<.35);
      const raised=inf.groundModel.userData.pose.stand.every(mesh=>
        mesh.geometry!==inf.groundModel.userData.pose.rest&&
        mesh.geometry.userData.muzzle[1]>inf.groundModel.userData.pose.rest.userData.muzzle[1]);
      record('歩兵が巡航 W.A.S. を撃つと各人が別々の相手の方を向き銃を上へ向ける',
        !targets.has(null)&&targets.size>=4&&aligned&&raised);

      // 4兵科すべてで滑らかな旋回（1ステップで飛ばない）・上向き姿勢・保持終了後の復帰を確認
      let allKindsOk=true;
      for(const kind of ['infantry','commando','mechanicalAssault','heavyInfantry']){
        fleets=[];gameSec=0;
        const unit=mkUnit(0,kind,0,0,1,'ground');
        const target=mkUnit(1,'was',1.5,0,1,'cruise');
        target.groundWasFlight=groundWasFlightTrack(target);
        target.groundWasFlight.bodies[0].pos.set(1.5,1.2,0);
        target.groundBodyGeometry=null;
        groundBodyTrack(unit,true);
        const startYaw=groundBodyPositions(unit).yaws[0];
        const from=groundBodyPosition(unit,0),to=target.groundWasFlight.bodies[0].pos.clone();
        groundVisualDirect(unit,0,target,0,from,to,false,{});
        const look=unit.bodies[0].look;
        // 1ステップ(.05s)で急に飛ばず、数ステップで向き合う
        gameSec+=.05;groundBodyTrack(unit,true);
        const afterOne=groundBodyPositions(unit).yaws[0];
        const stepTurn=Math.abs(groundWrap(afterOne-startYaw));
        const totalNeed=Math.abs(groundWrap(look.yaw-startYaw));
        for(let k=0;k<12;k++){gameSec+=.05;groundBodyTrack(unit,true);}
        groundDraw();
        const aimedYaw=groundBodyPositions(unit).yaws[0];
        const poseMesh=unit.groundModel.userData.pose.stand[0];
        const upPose=poseMesh.geometry!==unit.groundModel.userData.pose.rest&&
          poseMesh.geometry.userData.muzzle[1]>unit.groundModel.userData.pose.rest.userData.muzzle[1];
        // 1.05秒保持が切れたあと、元の向き・姿勢へ戻る
        for(let k=0;k<30;k++){gameSec+=.05;groundBodyTrack(unit,true);}
        groundDraw();
        const backYaw=groundBodyPositions(unit).yaws[0];
        const backPose=poseMesh.geometry===unit.groundModel.userData.pose.rest;
        if(!(look&&stepTurn>.1&&stepTurn<totalNeed-.05&&Math.abs(groundWrap(aimedYaw-look.yaw))<.05&&upPose&&Math.abs(groundWrap(backYaw-startYaw))<.05&&backPose))
          allKindsOk=false;
      }
      record('歩兵系4種は急に向きが飛ばず上向き姿勢を取り、保持切れで元の向き・姿勢へ戻る',allKindsOk);
      }finally{groundHud=origHud;groundPlanDraw=origPlanDraw;groundAreaDraw=origAreaDraw;groundAirPatrolDraw=origPatrolDraw;}
      groundFxReset();
    }
    {
      const originalOp=op;
      op={...op,groundRuleOverrides:{...op.groundRuleOverrides,visual:{realTimeAnimation:true}}};
      groundFxReset();gameSec=0;
      const mesh=new THREE.Object3D();
      groundPresentBody(mesh,0,0,0,0,0,0,'XYZ',0,0);
      groundPresentBody(mesh,10,0,0,0,Math.PI/2,0,'XYZ',.1,0);
      record('実時間の模型は計算位置の近くに寄り、向きだけ段階的に追う',
        groundRealtimeVisuals&&mesh.position.x>=9.5&&mesh.position.x<10&&mesh.rotation.y>0&&mesh.rotation.y<Math.PI/2);
      const ages=[],make=key=>()=>({group:new THREE.Group(),update:age=>{ages.push([key,age]);return true;}});
      groundFxAdd('direct',0,2,make('flash'));
      groundFxAdd('flight',0,12,make('flight'),{elapsed:()=>gameSec});
      gameSec=9;groundVisualTick(.25);groundFxDraw(gameSec);
      record('発砲光は実時間、飛翔中の弾はゲーム時計で描く',
        ages.some(([k,age])=>k==='flash'&&age===.25)&&ages.some(([k,age])=>k==='flight'&&age===9));
      for(let i=0;i<60;i++)groundFxAdd('direct',gameSec,2,make('flash'));
      const limited=groundFxQueues.direct.length;
      gameSec+=1;groundFxAdd('direct',gameSec,2,make('flash'));
      groundVisualTick(.2);groundFxAdd('direct',gameSec,2,make('flash'));
      record('演出の間引きはゲーム時計の早送りで回復しない',limited===GROUND_FX_REAL_BURST+1&&groundFxQueues.direct.length===limited+1);
      op=originalOp;groundFxReset();
    }
    return rows;
  })()`);
}

module.exports={checkGroundVisuals,nodeChecks};
if(require.main===module)(async()=>{
  const rows=nodeChecks();
  if(process.argv.includes('--browser')){
    const {browser,page,errors}=await require('../tools/browser.cjs').openGame();
    try{
      await checkGroundVisuals(page,(ok,name)=>rows.push({name,ok}));
      require('node:assert/strict').deepEqual(errors,[]);
    }finally{await browser.close();}
  }
  for(const row of rows)console.log((row.ok?'✓ ':'✗ ')+row.name);
  process.exitCode=Number(rows.some(row=>!row.ok));
})().catch(e=>{console.error(e);process.exitCode=1;});
