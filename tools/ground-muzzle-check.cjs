/* Fire the game's visual entry points in a deterministic set of turns, banks and
   in-between frames. Measure flash & projectile exit angles against the drawn barrel
   axis before and after the fix, and capture close-up screenshots per unit kind. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {openGame}=require('./browser.cjs');
const ORIGINAL_OUT='.shots/ground-speed-round3';
const OUT=process.env.GROUND_MUZZLE_OUT||ORIGINAL_OUT;
const BASE=process.argv[2]||path.join(ORIGINAL_OUT,'muzzle-before');
const CASES=[
  {key:'tank',kind:'vehicle',photo:true},
  {key:'aa',kind:'mobileAA',airTarget:true,photo:true},
  {key:'rocket',kind:'guidedRocket',indirect:true,moving:true,photo:true},
  {key:'infantry',kind:'infantry',moving:true,airTarget:true,photo:true},
  {key:'heavy-rifle',kind:'heavyInfantry',moving:true,photo:true},
  {key:'heavy-launcher',kind:'heavyInfantry',fx:'missile',airTarget:true,photo:true},
  {key:'was-walk',kind:'was',fx:'gatling',moving:true,photo:true},
  {key:'was-fly',kind:'was',fx:'gatling',band:'cruise',photo:true},
  {key:'was-pass',kind:'was',band:'cruise',pass:true,photo:true},
  {key:'was-rocket',kind:'was',fx:'rocket',band:'cruise',photo:true},
  {key:'attack',kind:'attack',band:'low',photo:true},
  {key:'fighter',kind:'fighter',band:'high',airTarget:true,photo:true}
];

function setupMuzzleCheck(before){
  if((typeof groundResolveMuzzle==='function')===before)throw new Error('比較する JavaScript が読み込まれていません');
  const request=requestAnimationFrame.bind(window);
  window.requestAnimationFrame=callback=>callback===frame?0:request(callback);
  return new Promise(request);
}

function muzzleCase(c){
  WOS.start({op:'groundExercise2'});
  reset({op:'groundExercise2',fleets:[{name:'照合用',side:'earth',kind:c.kind,at:[9,27],band:c.band??'ground',platoons:1}]});
  if(talking)endTalk();if(deploying)endDeploy();
  setSpeed(0);hideHint();camAnim=null;
  const source=fleets.find(f=>f.name==='照合用');
  for(const unit of fleets)if(unit!==source){unit.alive=false;unit.el.style.visibility='hidden';}
  const target=makeFleet(1,groundUnitSpec({name:'照合の標的',kind:c.airTarget?'fighter':c.key==='heavy-rifle'?'infantry':'vehicle',at:[12,27],band:c.airTarget?'low':'ground',platoons:1}));
  fleets.push(target);groundInitUnit(target);
  source.groundExited=false;source.groundAirTransit=null;source.groundAirBoundary=null;
  source.band=c.band??'ground';source.pos.y=groundUnitHeight(source);
  source.heading.set(0,0,1);source.groundVisible=target.groundVisible=[true,true];
  source.groundMovedAt=gameSec;
  target.seen=true;
  const model=source.groundModel,body=model.userData.formation.bodies[0];
  for(const b of source.bodies.slice(1))b.alive=false;
  for(const b of target.bodies.slice(1))b.alive=false;
  if(source.groundKind==='fighter')source.bodies[0].missilesLeft=0;
  const fwd=new THREE.Vector3(0,0,1),marker=new THREE.Vector3(),rows=[];
  const mount=c.pass||c.fx==='gatling'?'guns':c.fx==='rocket'?'rockets':c.fx==='missile'?'launcher':'barrel';
  const was=source.groundKind==='was'&&source.band==='cruise';
  if(was){groundWasFlightStep(source,.06);source.groundWasFlight.aimedPass=true;}
  const air=groundAirSquad(source)?groundAirSquadTrack(source):null;
  function aimAt(yaw){
    target.pos.copy(source.pos).add(new THREE.Vector3(6*Math.sin(yaw),c.airTarget?3:-.2,6*Math.cos(yaw)));
    if(c.airTarget){target.groundAirSquad=null;target.groundBodyGeometry=null;}
    target.groundTrack=null;target.groundBodyGeometry=null;
  }
  function getBarrel(){
    const mesh=body.visible?body:model.userData.pose.move[0].find(mesh=>mesh.visible);
    const rig=mesh.userData.aimParts,geo=mesh.geometry.userData;
    const point=new THREE.Vector3(),axis=fwd.clone();
    let origin=mesh;
    if(rig){
      const xy=c.key==='aa'?[.29,.03]:c.key==='rocket'?[0,.17]:[0,0];
      point.set(...xy,rig.rig.muzzle);
      if(rig.parts?.parent===mesh)origin=rig.gun;
      else {
        const right=new THREE.Vector3(1,0,0);
        point.applyAxisAngle(right,-rig.rig.built).add(new THREE.Vector3(...rig.rig.gunAt)).add(new THREE.Vector3(...rig.rig.turretAt));
        axis.applyAxisAngle(right,-rig.rig.built);
      }
    }else{
      const local=mount==='guns'?geo.guns[0]:mount==='rockets'?(geo.rockets??geo.guns)[0]:
        mount==='launcher'?geo.launcherMuzzle:geo.barrelMuzzle??geo.muzzle;
      const direction=mount==='guns'?geo.gunAxis:mount==='rockets'?(geo.rocketAxis??geo.gunAxis):
        mount==='launcher'?geo.launcherAxis:geo.barrelAxis;
      point.fromArray(local);
      if(direction)axis.fromArray(direction);
    }
    origin.updateWorldMatrix(true,false);
    const tip=groundVisuals.worldToLocal(origin.localToWorld(point.clone()));
    return {tip,axis:groundVisuals.worldToLocal(origin.localToWorld(point.add(axis))).sub(tip).normalize()};
  }
  function degBetween(a,b){
    return Math.acos(THREE.MathUtils.clamp(a.dot(b),-1,1))*180/Math.PI;
  }
  function showCase(yaw,phase,photo=false){
    groundFxReset();
    delete body.userData.fireAim;
    gameSec+=.2;
    aimAt(yaw);
    if(c.moving){const track=groundBodyTrack(source);if(track)track.moving[0]=true;}
    const b=source.bodies[0];
    b.look=model.userData.rig?{yaw:-.55,el:.12,until:gameSec+1}:null;
    const aircraft=air?.bodies[0]??(was?source.groundWasFlight.bodies[0]:null);
    if(aircraft){aircraft.yaw=.12+phase*.42;aircraft.pitch=.3-phase*.1;aircraft.bank=-.4+phase*.2;}
    groundDraw(); // Turn slowly from an already visible pose.
    gameSec+=.06;
    const fireAt=gameSec;
    aimAt(yaw);
    const make=GFX.muzzle,makeShot=GFX.shot;
    let firstFlash=null,firstShot=null;
    GFX.muzzle=(...args)=>{
      const fx=make(...args);
      if(!firstFlash){
        const {tip,axis}=getBarrel();
        firstFlash={fx,tip:tip.clone(),axis:axis.clone(),at:gameSec};
      }
      return fx;
    };
    GFX.shot=(...args)=>{
      const fx=makeShot(...args);
      if(!firstShot){
        const {tip,axis}=getBarrel();
        const p0=args[0](0),p1=args[0](.01);
        const dir=p1.clone().sub(p0).normalize();
        firstShot={p0:p0.clone(),dir,tip:tip.clone(),axis:axis.clone(),at:gameSec};
      }
      return fx;
    };
    try{
      const from=groundBodyPosition(source,0),to=groundBodyPosition(target,0);
      let launchShot=null;
      if(c.indirect){
        launchShot={source,origin:from,impact:to,duration:.6,left:.6,kind:c.kind};
        groundVisualLaunch(launchShot,0);
      }else if(c.pass){
        body.geometry=model.userData.special.get('wasFlyFire');
        groundWasPassFlash.length===5?groundWasPassFlash(body,source,target,model.rotation.y,gameSec):
          groundWasPassFlash(body,source,target,gameSec);
        groundFxDraw(gameSec);
      }else groundVisualDirect(source,0,target,0,from,to,!!c.airTarget,{fx:c.fx});
      if(!c.pass){
        const dt=photo?.015:.04,maxSteps=photo?24:8;
        for(let step=0;step<maxSteps&&(!firstFlash||!firstShot);step++){
          groundSaveDrawStep();
          if(step===0&&!photo){
            source.pos.x+=.4;
            if(aircraft){aircraft.pos.x+=.4;aircraft.yaw+=.15;}
          }
          gameSec+=dt;groundDrawStepEnd=gameSec;
          if(launchShot)launchShot.left=Math.max(0,launchShot.left-dt);
          groundDraw(0,!photo&&step===0?.2+phase*.3:1);
        }
      }
      if(!photo&&firstFlash&&firstShot){
        const flashDir=fwd.clone().applyQuaternion(firstFlash.fx.group.quaternion);
        rows.push({
          flashAngle:degBetween(firstFlash.axis,flashDir),
          shotAngle:degBetween(firstShot.axis,firstShot.dir),
          flashOffset:firstFlash.tip.distanceTo(firstFlash.fx.group.position),
          shotOffset:firstShot.tip.distanceTo(firstShot.p0),
          delay:Math.max(0,firstFlash.at-fireAt)
        });
      }
      if(photo){
        // 光と弾の両方が銃口付近でハッキリ見える瞬間（発砲から約 0.012 秒後）を撮影する
        const {tip,axis}=getBarrel();
        const dist=c.kind==='infantry'||c.kind==='heavyInfantry'?1.4:2.6;
        const side=new THREE.Vector3(-axis.z,0,axis.x);
        if(side.lengthSq()<1e-6)side.set(1,0,0);else side.normalize();
        marker.copy(tip).addScaledVector(axis,dist*.15);
        controls.target.copy(marker);
        camera.position.copy(tip).addScaledVector(side,dist*.95).addScaledVector(axis,dist*.3).add(new THREE.Vector3(0,dist*.55,0));
        camera.lookAt(controls.target);camera.updateMatrixWorld();
        const nudge=.012;
        if(!c.pass){
          gameSec+=nudge;
          if(launchShot)launchShot.left=Math.max(0,launchShot.left-nudge);
          groundDraw(0,1);
        }else{
          groundFxDraw(gameSec+nudge);
        }
        document.body.classList.add('nolabels');
        groundWithVisualRandom(()=>renderer.render(scene,camera));
      }
    }finally{GFX.muzzle=make;GFX.shot=makeShot;}
  }
  for(const phase of [0,.5,1])for(const degrees of [-105,-75,-45,0,32,57,83,120])showCase(degrees*Math.PI/180,phase);
  if(c.photo)showCase(Math.PI*.46,.45,true);
  return rows;
}

function summarize(rows){
  const stat=vals=>{
    const s=vals.slice().sort((a,b)=>a-b);
    return {max:+s.at(-1).toFixed(4),p95:+s[Math.ceil(.95*s.length)-1].toFixed(4)};
  };
  return {
    count:rows.length,
    flash:stat(rows.map(r=>r.flashAngle)),
    shot:stat(rows.map(r=>r.shotAngle)),
    maxFlashOffset:+Math.max(...rows.map(r=>r.flashOffset)).toFixed(6),
    maxShotOffset:+Math.max(...rows.map(r=>r.shotOffset)).toFixed(6),
    maxDelay:+Math.max(...rows.map(r=>r.delay)).toFixed(3)
  };
}

async function measure(before){
  const {browser,page,errors}=await openGame({width:1600,height:900},{gpu:true,scale:1,sourceDir:before?BASE:undefined});
  try{
    await page.evaluate(setupMuzzleCheck,before);
    const result={};
    for(const c of CASES){
      const rows=await page.evaluate(muzzleCase,{...c,photo:!before&&c.photo});
      assert.equal(rows.length,24,c.key+' の計測数');
      result[c.key]=summarize(rows);
      if(!before){
        assert.ok(result[c.key].flash.max<1e-3,c.key+' の光の向き '+JSON.stringify(result[c.key]));
        assert.ok(result[c.key].shot.max<1e-3,c.key+' の弾の向き '+JSON.stringify(result[c.key]));
        assert.ok(result[c.key].maxFlashOffset<1e-5,c.key+' の光の位置 '+JSON.stringify(result[c.key]));
        assert.ok(result[c.key].maxShotOffset<1e-5,c.key+' の弾の開始位置 '+JSON.stringify(result[c.key]));
        if(c.photo){
          await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>{groundWithVisualRandom(()=>renderer.render(scene,camera));r();})));
          await page.screenshot({path:path.join(OUT,'muzzle2-'+c.key+'.png')});
        }
      }
    }
    assert.deepEqual(errors,[]);
    return result;
  }finally{await browser.close();}
}
(async()=>{
  fs.mkdirSync(OUT,{recursive:true});
  const before=await measure(true),after=await measure(false);
  const out={before,after};
  fs.writeFileSync(path.join(OUT,'muzzle-angles.json'),JSON.stringify(out,null,2)+'\n');
  console.log(JSON.stringify(out,null,2));
})().catch(error=>{console.error(error);process.exitCode=1;});
