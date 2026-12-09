/* Ground-battle presentation. Positions here are in groundVisuals coordinates.
   A shot records only drawing state. The simulation still owns firing, flight, hits and movement. */
const GROUND_FX_LIMIT={direct:48,flight:48,blast:8,rocket:24,stray:8,plumes:64}; // 同時表示数は仮。噴射口は1個中隊16機×最大4。
const GROUND_BODY_LIFT=.15; // 地上の体と空中の W.A.S. を描くときの持ち上げ幅
const groundFxQueues={direct:[],flight:[],blast:[],rocket:[],stray:[],wreck:[]},groundFxPlumes=[],groundGatlingBursts=[];
const groundFxUp=new THREE.Vector3(0,1,0),groundFxForward=new THREE.Vector3(0,0,1);
const groundWasDrawVelocity=new THREE.Vector3(),groundWasDrawAccel=new THREE.Vector3();
const groundWasPlumePoint=new THREE.Vector3(),groundWasPlumeDirection=new THREE.Vector3();
const groundWreckVehicles=new Set(['vehicle','artillery','guidedRocket','mobileAA','apc','scout','engineer','supply']);
let groundWreckKneel=null,groundWreckEarthKneel=null,groundWreckShard=null;
let groundFxPlumesUsed=0;
let groundRealtimeVisuals=false,groundVisualSec=0,groundFxCredit=0,groundFxUpdatedAt=0;
const GROUND_FX_PER_REAL_SEC=90,GROUND_FX_REAL_BURST=24;

// Paint between the last two fixed ticks. These buffers are owned only by the renderer.
let groundDrawStepEnd=-Infinity,groundDrawStepStart=0,groundDrawStep=0,groundDrawMix=1;
function groundSaveDrawStep(){
  groundDrawStep++;
  groundDrawStepStart=gameSec;
  for(const f of fleets){
    if(!f.alive||!f.groundModel||f.embarked)continue;
    const snapshot=f.groundModel.userData;
    const previous=snapshot.previousDraw??={position:new THREE.Vector3(),display:new THREE.Vector3(),bodies:[]};
    previous.step=groundDrawStep;
    previous.position.copy(f.pos);
    previous.heading=Math.atan2(f.heading.x,f.heading.z);
    previous.path=f.order?.path;
    previous.pathAt=previous.path?.s;
    const air=f.groundAirSquad,was=f.groundWasFlight,track=f.groundTrack,drone=f.groundDrone?.mission;
    const entries=air?.bodies??was?.bodies??track?.off??drone?.frames;
    const mode=air?'air':was?'was':track?'track':drone?'drone':null;
    previous.mode=mode;
    previous.drone=drone;
    const count=entries?.length??0;
    previous.count=count;
    for(let i=0;i<count;i++){
      const b=entries[i],p=b.pos??b,o=i*6,data=previous.bodies;
      data[o]=p.x+(mode==='track'?f.pos.x:mode==='was'?f.pos.x-was.last.x:0);
      data[o+1]=mode==='track'?f.pos.y:p.y+(mode==='was'?f.pos.y-was.last.y:0);
      data[o+2]=p.z+(mode==='track'?f.pos.z:mode==='was'?f.pos.z-was.last.z:0);
      data[o+3]=mode==='track'?track.yaw[i]:b.yaw;
      data[o+4]=b.pitch??0;
      data[o+5]=b.bank??0;
    }
  }
}
function groundPreviousDraw(f){
  const previous=f.groundModel?.userData.previousDraw;
  return groundDrawMix<1&&groundDrawStepEnd===gameSec&&previous?.step===groundDrawStep?previous:null;
}
function groundDisplayPosition(f){
  const previous=groundPreviousDraw(f);
  return previous?previous.display.lerpVectors(previous.position,f.pos,groundDrawMix):f.pos;
}
function groundDisplayHeading(f){
  const now=Math.atan2(f.heading.x,f.heading.z),previous=groundPreviousDraw(f);
  return previous?groundDrawAngle(previous.heading,now):now;
}
function groundDrawAngle(before,now){return before+groundWrap(now-before)*groundDrawMix;}
function groundDisplayPath(f,path){
  const previous=groundPreviousDraw(f);
  return previous?.path===path?previous.pathAt+(path.s-previous.pathAt)*groundDrawMix:path.s;
}
const groundDrawBodyPoint=new THREE.Vector3();
function groundDisplayBody(previous,mode,i,p){
  if(previous?.mode!==mode||i>=previous.count)return p;
  const a=previous.bodies,o=i*6,k=groundDrawMix;
  return groundDrawBodyPoint.set(a[o]+(p.x-a[o])*k,a[o+1]+(p.y-a[o+1])*k,a[o+2]+(p.z-a[o+2])*k);
}
function groundDisplayBodyAngle(previous,mode,i,axis,angle){
  return previous?.mode===mode&&i<previous.count?groundDrawAngle(previous.bodies[i*6+axis],angle):angle;
}

function groundVisualTick(dt){
  groundVisualSec+=Math.max(0,dt);
}
function groundWithVisualRandom(draw){
  const random=Math.random;
  Math.random=GFX.visualRandom;
  try{return draw();}finally{Math.random=random;}
}
function groundFxStart(at){return groundRealtimeVisuals?groundVisualSec+at-gameSec:at;}
function groundFxGameStart(at){return groundRealtimeVisuals?gameSec+at-groundVisualSec:at;}
function groundVisualFlightAge(now,arrival,duration,landed){
  return landed===undefined?now-arrival+duration:duration+Math.max(0,groundVisualSec-landed);
}

function groundFxRelease(fx){
  if(!fx)return;
  fx.group.parent?.remove(fx.group);
  // GFX owns and shares the textures and geometry. Each effect owns its materials.
  const materials=new Set();
  fx.group.traverse(o=>{if(o.material)materials.add(o.material);});
  for(const material of materials)material.dispose();
}
function groundFxReset(){
  groundRealtimeVisuals=!!(op.ground&&groundRuleSet().visual?.realTimeAnimation);
  groundVisualSec=groundFxUpdatedAt=0;
  groundFxCredit=GROUND_FX_REAL_BURST;
  groundInfraredFlights.length=0;
  for(const queue of Object.values(groundFxQueues)){for(const e of queue)groundFxRelease(e.fx);queue.length=0;}
  for(const fx of groundFxPlumes)groundFxRelease(fx);
  groundFxPlumes.length=0;
  groundGatlingBursts.length=0;
  groundFxPlumesUsed=0;
  groundWreckKneel?.dispose();groundWreckKneel=null;
  groundWreckEarthKneel?.dispose();groundWreckEarthKneel=null;
  groundWreckShard?.dispose();groundWreckShard=null;
}
function groundFxLimit(type){
  const base=type==='wreck'?groundRuleSet().wreckVisuals.limit:GROUND_FX_LIMIT[type];
  return (typeof WOS_LIGHT!=='undefined'&&WOS_LIGHT)?Math.max(1,Math.floor(base/2)):base;
}
function groundFxAdd(type,start,life,create,options={}){
  if(!groundVisuals)return;
  const queue=groundFxQueues[type],limit=groundFxLimit(type);
  if(limit<=0)return;
  if(groundRealtimeVisuals&&(type==='direct'||type==='rocket'||type==='stray')){
    const k=(typeof WOS_LIGHT!=='undefined'&&WOS_LIGHT)?.5:1;
    groundFxCredit=Math.min(GROUND_FX_REAL_BURST*k,groundFxCredit+(groundVisualSec-groundFxUpdatedAt)*GROUND_FX_PER_REAL_SEC*k);
    groundFxUpdatedAt=groundVisualSec;
    if(groundFxCredit<1)return;
    groundFxCredit--;
  }
  while(queue.length>=limit)groundFxRelease(queue.shift().fx);
  queue.push({start:groundFxStart(start),life,create,fx:null,...options});
}
function groundFxDraw(now){
  if(groundRealtimeVisuals)now=groundVisualSec;
  groundVisualDrawGatling(now);
  for(const [type,queue] of Object.entries(groundFxQueues)){
    let kept=0;
    for(const e of queue){
      const age=e.elapsed&&(!groundRealtimeVisuals||type!=='wreck')?e.elapsed(now):now-e.start;
      if(age>=e.life){groundFxRelease(e.fx);continue;}
      if(age>=0){
        const visible=!e.visible||e.visible(age);
        if(visible&&!e.fx){e.fx=e.create();groundVisuals.add(e.fx.group);}
        if(e.fx){
          if(age!==e.age&&!e.fx.update(age)){groundFxRelease(e.fx);continue;}
          e.age=age;
          e.fx.group.visible=visible;
        }
      }
      queue[kept++]=e;
    }
    queue.length=kept;
  }
  for(let i=groundFxPlumesUsed;i<groundFxPlumes.length;i++)groundFxPlumes[i].group.parent?.remove(groundFxPlumes[i].group);
}
function groundFxPlace(fx,at,dir){
  fx.group.position.copy(at);
  if(dir&&dir.lengthSq()>0)fx.group.quaternion.setFromUnitVectors(groundFxForward,dir.clone().normalize());
  return fx;
}
function groundFxSeen(f){return f.team===0||groundSeenBy(0,f)||f.seen||typeof revealMode!=='undefined'&&revealMode;}
function groundFxDetail(at,radius,minPixels){
  if(typeof camera==='undefined'||!camera?.isPerspectiveCamera||typeof H==='undefined')return true;
  return radius*H>=2*minPixels*Math.tan(camera.fov*Math.PI/360)*camera.position.distanceTo(at);
}

const GROUND_INFANTRY_KINDS=new Set(['infantry','commando','mechanicalAssault','heavyInfantry']);
const GROUND_INFANTRY_UP={infF:'infUp',cmdF:'cmdUp',hinf:'hinfUp',mechA:'mechUp'};
function groundVisualInfantryPose(specKey,aim){
  const prefix=GROUND_INFANTRY_UP[specKey];
  if(!prefix||!aim||aim.missile||!(aim.el>.14))return null;
  return prefix+(aim.el<.52?'1':aim.el<.95?'2':'3');
}
function groundVisualSpecialKeys(key){
  if(key==='was4'||key==='wasE')return ['wasFire',...groundRuleSet().wasCombat.thrust.poses];
  const up=GROUND_INFANTRY_UP[key];
  if(!up)return [];
  return [...(key==='hinf'?['hinfMsl']:[]),up+'1',up+'2',up+'3'];
}
function groundVisualRigParts(body,rig){
  const {material}=body,parts=new THREE.Group(),turret=new THREE.Group();
  const gun=new THREE.Mesh(rig.gun,material);
  parts.add(new THREE.Mesh(rig.hull,material),turret);
  turret.position.fromArray(rig.turretAt);
  if(rig.turret)turret.add(new THREE.Mesh(rig.turret,material));
  gun.position.fromArray(rig.gunAt);
  turret.add(gun);
  return {parts,turret,gun};
}
// 描画用の仮の値。照準は最後の発砲から保持し、切れたら同じ速さで元へ戻す。
const GROUND_RIG_TURN={turret:3,chassis:1.5}; // rad/s
const GROUND_VISUAL_AIM_HOLD=1.05;
const GROUND_FIRE_AIM_TOLERANCE=10*Math.PI/180;
const GROUND_FIRE_AIM_MAX_DELAY=.25; // 発砲表示を遅らせる上限（ゲーム秒）
const GROUND_SHOT_BLEND_WORLD=.36; // 最初の数十 m（約 90 m）で銃身の向きから目標へ寄る
function groundVisualKeepAim(b,now){
  const aim=groundRealtimeVisuals?b?.visualLook:(b?.visualLook??b?.look);
  return aim?.until>now?aim:null;
}
function groundAimTurn(yaw,want,step){
  return yaw+THREE.MathUtils.clamp(groundWrap(want-yaw),-step,step);
}
function groundVisualRigDraw(body,aim,heading,dt){
  const state=body.userData.aimParts,{rig}=state;
  const base=heading+body.rotation.y;
  if(!state.parts){
    if(!aim)return;
    Object.assign(state,groundVisualRigParts(body,rig));
    state.yaw=0;state.el=rig.built;
  }
  const {parts,turret,gun}=state;
  const step=(rig.hasTurret?GROUND_RIG_TURN.turret:GROUND_RIG_TURN.chassis)*dt;
  const previous=state.worldYaw??base,want=aim?.yaw??base;
  state.yaw=groundWrap(groundAimTurn(previous,want,step)-base);
  const elevation=aim?.el??rig.built;
  state.el+=THREE.MathUtils.clamp(elevation-state.el,-step,step);
  if(!aim&&Math.abs(state.yaw)<1e-6&&Math.abs(state.el-rig.built)<1e-6){
    state.worldYaw=undefined;
    if(parts.parent){body.remove(parts);body.layers.enable(0);}
    return;
  }
  state.worldYaw=base+state.yaw;
  if(!parts.parent){body.layers.disable(0);body.add(parts);}
  gun.rotation.x=-state.el;
  turret.rotation.y=rig.hasTurret?state.yaw:0;
  parts.rotation.y=rig.hasTurret?0:state.yaw;
}
function groundVisualBodyAimDraw(body,moves,aim,heading,dt,flying){
  const data=body.userData,base=heading+body.rotation.y;
  // 飛行中は姿勢を飛行側に任せる。銃身と目標の差は描画上の弾道で吸収する。
  data.visualAimYaw=flying?base:groundAimTurn(data.visualAimYaw??base,aim?.yaw??base,GROUND_RIG_TURN.chassis*dt);
  if(flying)return;
  data.baseYaw=body.rotation.y;
  body.rotation.y=groundWrap(data.visualAimYaw-heading);
  for(const mesh of moves)mesh.rotation.y=body.rotation.y;
}
const GROUND_WAS_STRAIGHT_DOT=Math.cos(.35*Math.PI/180);
// 1機ずつ飛ぶ W.A.S. は撃つとき体ごと目標へなめらかに回す（ユーザー決定 2026-12-03 案3。腕だけ回す案1は描画が増えるので採らない）
function groundWasAimPoint(look){
  const {unit,index,point}=look;
  if(!unit?.alive||index!=null&&unit.bodies&&!unit.bodies[index]?.alive)return point;
  if(index==null)return point;
  const at=groundBodyPosition(unit,index);
  return groundWasBodyFlight(unit)?groundDisplayBody(groundPreviousDraw(unit),'was',index,at).clone():groundVisualHitPoint(unit,index,at);
}
function groundWasBarrel(geo,mount,index){
  const rockets=mount==='rockets'&&geo.rockets,guns=mount==='guns'||mount==='rockets'&&!rockets;
  const points=rockets||guns&&geo.guns;
  const tip=points?.[index%points.length]??(mount==='launcher'?geo.launcherMuzzle:geo.barrelMuzzle??geo.muzzle);
  const axis=rockets?geo.rocketAxis:guns?geo.gunAxis:mount==='launcher'?geo.launcherAxis:geo.barrelAxis;
  return {tip,axis:axis??groundBarrelForward};
}
function groundWasGunAngles(direction){
  return [Math.atan2(direction.x,direction.z),Math.atan2(direction.y,Math.hypot(direction.x,direction.z))];
}
function groundWasGunRotation(yaw,pitch){
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(-pitch,yaw,0,'YXZ'));
}
// 銃口は回転軸から離れている。肩（または胴の原点）と目標の距離に届く
// 銃身上の点を求め、その点が目標に重なるヨーとピッチを解く。
function groundWasGunAim(target,offset,axis,neutral){
  const dist=target.length(),along=offset.dot(axis);
  const depth=Math.sqrt(Math.max(0,dist*dist-offset.lengthSq()+along*along))-along;
  if(depth<=0||dist<1e-6)return groundWasGunAngles(target);
  const ray=offset.clone().addScaledVector(axis,depth).normalize().applyQuaternion(neutral.clone().invert());
  const pitch=Math.asin(THREE.MathUtils.clamp(target.y/dist/Math.hypot(ray.y,ray.z),-1,1))-Math.atan2(ray.y,ray.z);
  const z=ray.z*Math.cos(pitch)-ray.y*Math.sin(pitch);
  return [groundWrap(Math.atan2(target.x,target.z)-Math.atan2(ray.x,z)),pitch];
}
function groundWasFlightAimDraw(body,look,pass,now,dt){
  const data=body.userData;
  if(pass)data.wasPassLook={...pass,mount:'guns',until:now+GROUND_VISUAL_AIM_HOLD};
  const passLook=data.wasPassLook;
  const aim=pass||passLook?.until>now&&!(look?.until>passLook.until)?passLook:look?.until>now?look:null;
  if(!aim&&!data.wasBodyAim)return;
  const geo=body.geometry.userData,mount=aim?.mount??'guns';
  const {tip,axis}=groundWasBarrel(geo,mount,0);
  if(!tip)return;
  const direction=new THREE.Vector3(...axis),neutral=groundWasGunRotation(...groundWasGunAngles(direction));
  const model=body.parent,scale=body.scale.x,flight=model.quaternion.clone().multiply(body.quaternion);
  const target=aim&&groundWasAimPoint(aim).clone().sub(model.position)
    .sub(body.position.clone().applyQuaternion(model.quaternion)).divideScalar(scale);
  const offset=new THREE.Vector3(...tip);
  const desired=target?groundWasGunRotation(...groundWasGunAim(target,offset,direction,neutral)).multiply(neutral.invert()):flight;
  const rotation=data.wasBodyAim??=flight.clone();
  rotation.rotateTowards(desired,4*dt);
  if(!aim&&rotation.angleTo(flight)<1e-6){delete data.wasBodyAim;return;}
  data.wasFlightPose=body.quaternion.clone();
  body.quaternion.copy(model.quaternion).invert().multiply(rotation);
}
function groundWasVisualPose(f,shot,moving,guard){
  if(f.bandTo)return groundBandHeight(f.bandTo)>groundBandHeight(f.band)?'wasFlyUp':'wasFlyDown';
  if(f.band==='ground')return shot?'wasFire':null;
  if(shot)return 'wasFlyFire';
  return moving?(guard?'wasFlyMove':'wasFlyMarch'):'wasFly';
}
function groundWasDrawThrust(body,position,yaw,now,config,maneuver=0){
  let state=body.userData.wasThrust;
  const c=Math.cos(yaw),s=Math.sin(yaw);
  const {clamp,degToRad,radToDeg,smoothstep}=THREE.MathUtils;
  if(!state||now<state.at){
    state=body.userData.wasThrust={at:now,position:position.clone(),velocity:new THREE.Vector3(),
      accel:new THREE.Vector3(),yaw,step:0,boost:0,left:0,right:0,burstAt:-Infinity,burstDemand:false,pitch:0,bank:0};
  }else if(now>state.at){
    const dt=now-state.at;
    const velocity=groundWasDrawVelocity.subVectors(position,state.position).divideScalar(dt);
    const {back,calf}=config;
    const yawRate=radToDeg(groundWrap(yaw-state.yaw))/dt;
    let sideAccel=0,brake=0,accelSize=0;
    if(state.step>0){
      // 速度は各区間の中点の値として扱う。描画間隔が変わってもその中点間の時間で割る。
      const accel=groundWasDrawAccel.subVectors(velocity,state.velocity)
        .divideScalar((dt+state.step)/2*GROUND_SCALE);
      accelSize=accel.length();
      sideAccel=accel.x*c-accel.z*s;
      const {x,z}=state.velocity,speed=Math.hypot(x,z);
      if(speed>0)brake=-(accel.x*x+accel.z*z)/speed;
      accel.divideScalar(config.fullAccelKmSec2).clampLength(0,1);
      const rise=-Math.expm1(Math.log(.1)*dt/config.riseSec);
      state.accel.lerp(accel,rise);
    }
    const demand=accelSize>=back.accelKmSec2||Math.abs(yawRate)>=back.yawDegSec||maneuver>=back.maneuver;
    // 強噴射は閾値を超えた出だしだけ。連続した機動や入力の揺れで点き続けないようにする。
    if(demand&&!state.burstDemand&&now-state.burstAt>=back.reburstSec)state.burstAt=now;
    state.burstDemand=demand;
    const rise=-Math.expm1(Math.log(.1)*dt/config.plumeRiseSec),fall=-Math.expm1(Math.log(.1)*dt/config.plumeFallSec);
    const follow=(value,target)=>value+(target-value)*(target>value?rise:fall);
    state.boost=follow(state.boost,Number(now-state.burstAt<back.burstSec));
    const braking=smoothstep(brake,...calf.brakeKmSec2);
    // +X は左。右への転換・横加速には左脚を使い、制動では両脚を使う。
    state.left=follow(state.left,calf.maxPower*Math.max(braking,smoothstep(-yawRate,...calf.yawDegSec),smoothstep(-sideAccel,...calf.sideAccelKmSec2)));
    state.right=follow(state.right,calf.maxPower*Math.max(braking,smoothstep(yawRate,...calf.yawDegSec),smoothstep(sideAccel,...calf.sideAccelKmSec2)));
    state.position.copy(position);state.velocity.copy(velocity);state.yaw=yaw;state.step=dt;state.at=now;
  }
  // 機体のヨーを基準に前後・左右へ分ける。機体の正面は +Z。
  const {x,y,z}=state.accel;
  state.pitch=degToRad(clamp((x*s+z*c)*config.pitchDeg-y*config.verticalPitchDeg,-config.pitchDeg,config.pitchDeg));
  state.bank=degToRad(-(x*c-z*s)*config.rollDeg);
  return state;
}
function groundWasPlume(body,now,config,calves=false,transitionPower=0){
  const {nozzles,wasEarth}=body.geometry.userData;
  if(!nozzles||groundFxPlumesUsed>=groundFxLimit('plumes'))return;
  const {lerp}=THREE.MathUtils;
  const state=body.userData.wasThrust,{back,calf}=config,boost=state?.boost??0;
  if(calves&&!transitionPower&&Math.max(state?.left??0,state?.right??0)<=.02)return;
  const at=body.userData.wasPlumePosition??body.getWorldPosition(groundWasPlumePoint);
  if(calves&&!groundFxDetail(at,body.scale.x,calf.minPixels))return;
  const plumeSize=.52,backPower=lerp(back.idlePower,back.maxPower,boost);
  const radius=plumeSize*body.scale.x/GROUND_SCALE;
  if(!calves&&!groundFxDetail(at,radius,back.minPixels))return;
  const detail=calves||groundFxDetail(at,radius,back.detailPixels);
  const length=calves?1:lerp(1,back.maxLength,boost);
  for(const n of nozzles){
    if(Boolean(n.calfSide)!==calves)continue;
    if(groundFxPlumesUsed>=groundFxLimit('plumes'))break;
    const power=n.k*(calves?Math.max(transitionPower,(n.calfSide>0?state?.left:state?.right)??0):backPower);
    if(power<=.02)continue;
    const i=groundFxPlumesUsed++,fx=groundFxPlumes[i]||(groundFxPlumes[i]=GFX.plume(plumeSize));
    if(fx.group.parent!==body)body.add(fx.group);
    fx.group.position.fromArray(n.p);
    fx.group.quaternion.setFromUnitVectors(groundFxForward,groundWasPlumeDirection.fromArray(n.d));
    const width=Math.sqrt(Math.min(1,power));
    fx.group.scale.set(width,width,1);
    fx.update(now,power,length,detail,wasEarth);
  }
}
// 通過中は銃口の光と曳光を描く。実弾の発射と着弾は通常の射撃処理で起きる。
function groundWasPassLook(body,f,t){
  const index=body.userData.wasPassTarget;
  const track=f.groundWasFlight;
  if(index!=null&&(!track?.dogfight&&track?.swarm!==t||!t.alive||!t.bodies?.[index]?.alive))return;
  const point=index==null?t.pos.clone():groundVisualHitPoint(t,index,groundBodyPosition(t,index));
  if(index==null&&t.band==='ground')point.y+=GROUND_BODY_LIFT;
  return {unit:t,index,point};
}
function groundWasPassFlash(body,f,t,now,look=groundWasPassLook(body,f,t)){
  const from=groundDrawnMuzzle(body,'guns');
  if(!from||!look)return;
  const {muzzle,direction}=from,flying=groundWasBodyFlight(f);
  const at=flying?groundWasAimPoint(look):look.point;
  if(look.index!=null&&!groundClearLine(muzzle,look.point))return;
  const g=GFX.gatling;
  groundFxAdd('direct',now,g.flashLife,()=>groundFxPlace(
    GFX.muzzle(g.flash,{life:g.flashLife,detail:groundFxDetail(muzzle,g.flash*2,5)}),muzzle,direction));
  if(groundFxSeen(t))groundFxAdd('direct',now,g.fly,()=>GFX.shot(groundVisualShotPath(muzzle,direction,at,flying),g.fly,'tracer',g.tracer));
}
// The ground lift is shared with groundDraw. For aircraft with centred hit tests,
// use the displayed body offsets for the picture of the shot.
function groundVisualBodyPoint(f,i,p){
  const at=p.clone();
  if(groundWasBodyFlight(f))return at;
  if(f.band==='ground')at.y+=GROUND_BODY_LIFT;
  const body=f.groundModel?.userData.formation?.bodies[i];
  if(body&&f.bodies0>1&&groundBodyCentered(f))at.add(body.position.clone().applyAxisAngle(groundFxUp,Math.atan2(f.heading.x,f.heading.z)));
  return at;
}
function groundVisualHitPoint(t,j,to){
  const at=groundVisualBodyPoint(t,j,to);
  if(t.band==='ground'&&!groundWasBodyFlight(t))at.y+=(t.groundBodySpec?.body??.4)*.5;
  return at;
}
function groundVisualAim(f,i,from,to,{missile=false,indirect=false,gatling=false,rocket=false,airborne=false}={}){
  const data=f.groundModel?.userData,spec=f.groundBodySpec,rig=data?.rig,form=data?.formation;
  const infantry=GROUND_INFANTRY_KINDS.has(f.groundKind);
  const groundMove=!!f.groundTrack?.moving[i],base=groundVisualBodyPoint(f,i,from),size=spec?.body??spec?.size??1;
  const heading=f.heading?Math.atan2(f.heading.x,f.heading.z):0;
  const body=form?.bodies[i],relativeYaw=body?.userData.baseYaw??body?.rotation.y??0;
  const geometry=groundBodyPositions(f),bodyYaw=geometry.yaws?.[i]??heading+relativeYaw;
  let yaw=Math.atan2(to.x-base.x,to.z-base.z),aimYaw=yaw,el=0,muzzle,direction,guns;
  if(rig){
    // Solve elevation at the trunnion. Axis offsets follow the turret, or the stopped chassis.
    const pivot=new THREE.Vector3().fromArray(rig.turretAt).multiplyScalar(size);
    if(rig.hasTurret){
      pivot.applyAxisAngle(groundFxUp,bodyYaw);
      yaw=aimYaw=Math.atan2(to.x-base.x-pivot.x,to.z-base.z-pivot.z);
    }else{
      if(groundMove)yaw=bodyYaw;
      pivot.applyAxisAngle(groundFxUp,yaw);
    }
    const trunnion=new THREE.Vector3().fromArray(rig.gunAt).multiplyScalar(size).applyAxisAngle(groundFxUp,yaw).add(base).add(pivot);
    const dx=to.x-trunnion.x,dz=to.z-trunnion.z;
    el=THREE.MathUtils.clamp(Math.atan2(to.y-trunnion.y,Math.hypot(dx,dz)),...rig.el);
    direction=new THREE.Vector3(Math.sin(yaw)*Math.cos(el),Math.sin(el),Math.cos(yaw)*Math.cos(el));
    muzzle=trunnion.addScaledVector(direction,rig.muzzle*size);
  }else{
    const rest=data?.pose?.rest||body?.geometry;
    if(infantry){
      const originY=base.y+(rest?.userData.muzzle?rest.userData.muzzle[1]*size:size*.4);
      const refY=airborne?from.y:originY;
      el=THREE.MathUtils.clamp(Math.atan2(to.y-refY,Math.max(1e-6,Math.hypot(to.x-base.x,to.z-base.z))),-.25,1.25);
    }
    const key=missile?'hinfMsl':f.groundKind==='was'?groundWasVisualPose(f,true,false,false):infantry?groundVisualInfantryPose(spec?.key,{el,missile}):null;
    const pose=data?.special?.get(key);
    const move=data?.pose?.move[i]?.find(mesh=>mesh.visible);
    const shape=pose||move?.geometry||rest;
    const rockets=shape?.userData.rockets,local=rocket&&f.groundKind==='was'?(rockets?rockets[i%rockets.length]:shape?.userData.guns?.[0]):shape?.userData.muzzle;
    const muzzleYaw=pose&&(key==='wasFire'||key==='wasFlyFire')?yaw:bodyYaw;
    const flight=geometry.flight?.bodies[i],air=geometry.air?.bodies[i],bodyFlight=air||flight;
    const thrust=body?.userData.wasThrust;
    const attitude=bodyFlight&&new THREE.Quaternion().setFromEuler(new THREE.Euler(
      air?-air.pitch:geometry.flight.aimedPass?flight.pitch:thrust?.pitch??0,bodyFlight.yaw,air?air.bank:thrust?.bank??0,'YXZ'));
    const worldPoint=(point,lift)=>{
      const p=new THREE.Vector3().fromArray(point).multiplyScalar(size);
      if(attitude)p.applyQuaternion(attitude);
      else p.applyAxisAngle(groundFxUp,muzzleYaw);
      // groundDraw lifts the flying W.A.S. model as well as the grounded one.
      if(lift&&!flight&&f.band!=='ground')p.y+=GROUND_BODY_LIFT;
      return p.add(base);
    };
    if(gatling&&pose?.userData.guns)guns=pose.userData.guns.map(point=>worldPoint(point,true));
    muzzle=local?worldPoint(local,rocket):air?worldPoint([0,0,.5],false):
      base.add(new THREE.Vector3(Math.sin(bodyYaw)*size*.5,f.band==='ground'?size*.4:0,Math.cos(bodyYaw)*size*.5));
    direction=to.clone().sub(muzzle).normalize();
  }
  if((rig||data?.special?.size||infantry)&&f.bodies?.[i]){
    const b=f.bodies[i],hold=indirect?.7:1.05;
    b.look={yaw,el,missile,until:gameSec+hold};
    const now=groundRealtimeVisuals?groundVisualSec:gameSec;
    b.visualLook={yaw:aimYaw,el,missile,until:now+GROUND_VISUAL_AIM_HOLD};
  }
  const mount=gatling?'guns':missile&&f.groundKind==='heavyInfantry'?'launcher':rocket&&f.groundKind==='was'?'rockets':'barrel';
  return {muzzle,direction,guns,source:f,index:i,mount,delay:0};
}
function groundFiringMesh(f,i){
  if(!f.groundModel?.visible)return null;
  const {formation,pose}=f.groundModel.userData,body=formation?.bodies[i];
  return body?.visible?body:pose?.move[i]?.find(mesh=>mesh.visible);
}
const groundMuzzleMatrix=new THREE.Matrix4();
const groundBarrelForward=[0,0,1],groundFxRight=new THREE.Vector3(1,0,0);
function groundDrawnMuzzle(mesh,mount,index=0){
  if(!mesh)return null;
  const state=mesh.userData.aimParts,rig=state?.rig,geo=mesh.geometry.userData;
  const muzzle=new THREE.Vector3(),direction=new THREE.Vector3();
  if(rig){
    direction.copy(groundFxForward);
    muzzle.fromArray(rig.muzzlePoint);
    if(state.parts?.parent===mesh)mesh=state.gun;
    else{
      muzzle.applyAxisAngle(groundFxRight,-rig.built).add(new THREE.Vector3(...rig.gunAt)).add(new THREE.Vector3(...rig.turretAt));
      direction.applyAxisAngle(groundFxRight,-rig.built);
    }
  }else{
    const {tip,axis}=groundWasBarrel(geo,mount,index);
    if(!tip)return null;
    muzzle.fromArray(tip);direction.fromArray(axis);
  }
  // Use the matrices written by groundDraw, including pitch, bank and interpolation.
  mesh.updateWorldMatrix(true,false);
  groundMuzzleMatrix.copy(groundVisuals.matrixWorld).invert().multiply(mesh.matrixWorld);
  return {muzzle:muzzle.applyMatrix4(groundMuzzleMatrix),direction:direction.transformDirection(groundMuzzleMatrix)};
}
function groundVisualPrepareShot(f,i,shot,at){
  const body=f.groundModel?.userData.formation?.bodies[i],rig=body?.userData.aimParts?.rig;
  // 固定銃は描画中の銃口からすぐ撃つ。砲塔・車体の旋回を待つのは可動砲だけ。
  if(!rig)return 0;
  const drawn=groundDrawnMuzzle(groundFiringMesh(f,i),shot.mount,i);
  if(!drawn)return 0;
  const want=at.clone().sub(drawn.muzzle);
  if(want.lengthSq()<1e-10)return 0;
  const angle=Math.acos(THREE.MathUtils.clamp(drawn.direction.dot(want.normalize()),-1,1));
  if(angle<=GROUND_FIRE_AIM_TOLERANCE)return 0;
  const rate=rig.hasTurret?GROUND_RIG_TURN.turret:GROUND_RIG_TURN.chassis;
  shot.delay=Math.min(GROUND_FIRE_AIM_MAX_DELAY,angle/rate);
  return shot.delay;
}
function groundWasShotAligned(muzzle,direction,target){
  return direction.dot(target.clone().sub(muzzle).normalize())>=GROUND_WAS_STRAIGHT_DOT;
}
function groundVisualShotPath(muzzle,direction,target,flightAim=false){
  const start=muzzle.clone(),end=target.clone();
  const dir=direction&&direction.lengthSq()>1e-10?direction.clone().normalize():null;
  const toTarget=end.clone().sub(start),dist=toTarget.length();
  if(!dir||dist<1e-6)return u=>start.clone().lerp(end,u);
  const targetDir=toTarget.clone().divideScalar(dist);
  if(dir.dot(targetDir)>(flightAim?GROUND_WAS_STRAIGHT_DOT:1-1e-7))return u=>start.clone().lerp(end,u);
  // u <= 0.015 は銃身の向きのまま（GFX.shot が u+0.01 で向きを取るため）。そこから最初の数十 m で目標へ寄せる。
  const uStart=.015,uBlend=Math.min(.45,Math.max(.08,GROUND_SHOT_BLEND_WORLD/dist));
  return u=>{
    if(u<=uStart)return start.clone().addScaledVector(dir,u*dist);
    if(u>=uBlend)return start.clone().lerp(end,u);
    const s=(u-uStart)/(uBlend-uStart),w=s*s*(3-2*s);
    return start.clone().addScaledVector(dir,u*dist).lerp(start.clone().lerp(end,u),w);
  };
}
function groundVisualArcPath(muzzle,direction,basePath,totalDist){
  const start=muzzle.clone();
  const dir=direction&&direction.lengthSq()>1e-10?direction.clone().normalize():null;
  if(!dir||!(totalDist>1e-6))return basePath;
  const uStart=.015,uBlend=Math.min(.35,Math.max(.08,GROUND_SHOT_BLEND_WORLD/totalDist));
  return u=>{
    const pBase=basePath(u);
    if(u<=uStart)return start.clone().addScaledVector(dir,u*totalDist);
    if(u>=uBlend)return pBase;
    const s=(u-uStart)/(uBlend-uStart),w=s*s*(3-2*s);
    return start.clone().addScaledVector(dir,u*totalDist).lerp(pBase,w);
  };
}
function groundResolveMuzzle(shot){
  if(!shot.source)return shot;
  const f=shot.source,mesh=groundFiringMesh(f,shot.index);
  const drawn=groundDrawnMuzzle(mesh,shot.mount,shot.index);
  if(drawn){shot.muzzle.copy(drawn.muzzle);shot.direction.copy(drawn.direction);}
  shot.source=null;
  return shot;
}
function groundVisualMuzzle(shot,size,options={}){
  groundFxAdd('direct',gameSec+(shot.delay||0),options.smokeK?2.2:.25,()=>{
    const {muzzle,direction}=groundResolveMuzzle(shot);
    return groundFxPlace(GFX.muzzle(size,{...options,detail:groundFxDetail(muzzle,size*2,5)}),muzzle,direction);
  });
}
function groundVisualDust(point,radius,start,smokeK=1){
  const at=point.clone();
  at.y=groundSurfaceHeight(at.x,at.z)+.025;
  groundFxAdd('blast',start,7,()=>groundFxPlace(GFX.blast(radius,{
    smokeK,detail:groundFxDetail(at,radius,24),
    surface:(x,z)=>groundSurfaceHeight(at.x+x,at.z+z)-at.y
  }),at));
}
function groundVisualGatlingGuns(f,i){
  if(!f?.alive||f.embarked||groundAbsent(f)||!groundFxSeen(f))return null;
  if(f.bodies&&!f.bodies[i]?.alive)return null;
  const mesh=groundFiringMesh(f,i),guns=mesh?.geometry.userData.guns;
  return guns?.map((_,index)=>groundDrawnMuzzle(mesh,'guns',index))??null;
}
function groundVisualGatling(f,i,guns,at,seenTarget,stray=null,delay=0){
  // Reserving a whole burst in the direct queue would evict rounds before they even start.
  if(groundGatlingBursts.length>=groundFxLimit('direct'))groundGatlingBursts.shift();
  const rnd=GFX.visualRandom,miss=stray&&rnd()<stray.chance?Math.floor(rnd()*GFX.gatling.rounds):-1;
  const look=f.groundModel?.userData.formation?.bodies[i]?.userData.wasDirectLook;
  groundGatlingBursts.push({start:groundFxStart(gameSec+delay),next:0,source:f,bodyIndex:i,hadSource:!!guns?.length,guns,at,seenTarget,stray,miss,look});
}
function groundVisualDrawGatling(now){
  const g=GFX.gatling,spacing=g.burst/g.rounds;
  let kept=0;
  for(const burst of groundGatlingBursts){
    const f=burst.source,i=burst.bodyIndex;
    if(!f?.alive||f.embarked||groundAbsent(f)||(f.bodies&&!f.bodies[i]?.alive))continue;
    if(burst.start+burst.next*spacing>now){groundGatlingBursts[kept++]=burst;continue;}
    const liveGuns=groundVisualGatlingGuns(f,i);
    if(burst.hadSource&&!liveGuns)continue;
    while(burst.next<g.rounds){
      const start=burst.start+burst.next*spacing;
      if(start>now)break;
      groundVisualGatlingRound(burst,liveGuns,burst.next++,start,now);
    }
    if(burst.next<g.rounds)groundGatlingBursts[kept++]=burst;
  }
  groundGatlingBursts.length=kept;
}
function groundVisualGatlingRound({at,seenTarget,stray,miss,source,look},guns,k,start,now){
  const g=GFX.gatling,rnd=GFX.visualRandom;
  const flash=guns&&now-start<g.flashLife,fly=guns&&seenTarget&&now-start<g.fly;
  const missed=k===miss&&!!guns&&seenTarget;
  const impact=!missed&&seenTarget&&k%g.hitEvery===0&&now-start-g.fly<g.hitLife;
  if(!flash&&!fly&&!impact&&!missed)return;
  const hit=at.clone().add(new THREE.Vector3((rnd()-.5)*2*g.spread,(rnd()-g.spreadHeightBias)*g.spread,(rnd()-.5)*2*g.spread));
  const {muzzle,direction}=guns?.[k%guns.length]??{};
  const target=look&&muzzle&&groundWasBodyFlight(source)?groundWasAimPoint(look):null;
  const straight=target&&groundWasShotAligned(muzzle,direction,target);
  if(straight)hit.copy(target);
  if(flash){
    const size=g.flash*THREE.MathUtils.lerp(g.flashMin,g.flashMax,rnd());
    groundFxAdd('direct',groundFxGameStart(start),g.flashLife,()=>groundFxPlace(
      GFX.muzzle(size,{life:g.flashLife,detail:groundFxDetail(muzzle,g.flash*2,5)}),muzzle,direction));
  }
  if(missed)groundVisualStray(muzzle,direction,at,start,now,stray);
  else if(fly)groundFxAdd('direct',groundFxGameStart(start),g.fly,()=>GFX.shot(groundVisualShotPath(muzzle,direction,hit,straight),g.fly,'tracer',g.tracer));
  if(impact)groundFxAdd('direct',groundFxGameStart(start+g.fly),g.hitLife,()=>groundFxPlace(
    GFX.hit(g.hit,{detail:groundFxDetail(hit,g.hit*1.4,5)}),hit));
}
function groundVisualStray(muzzle,direction,at,start,now,config){
  const rnd=GFX.visualRandom,g=GFX.gatling,duration=g.fly*1.65;
  if(now-start>=duration+g.hitLife)return;
  const dx=at.x-muzzle.x,dz=at.z-muzzle.z,heading=Math.atan2(dx,dz);
  const reach=THREE.MathUtils.lerp(...config.reachKm,rnd())*GROUND_SCALE;
  const side=(rnd()<.5?-1:1)*reach*.55;
  const impact=at.clone().add(new THREE.Vector3(Math.sin(heading)*reach+Math.cos(heading)*side,0,Math.cos(heading)*reach-Math.sin(heading)*side));
  impact.y=groundSurfaceHeight(impact.x,impact.z)+.025;
  const basePath=u=>{
    const p=muzzle.clone().lerp(impact,u);
    const drop=Math.max(0,at.y-THREE.MathUtils.lerp(muzzle.y,impact.y,.72));
    p.y+=drop*4*u*(1-u);
    return p;
  };
  const path=groundVisualArcPath(muzzle,direction,basePath,muzzle.distanceTo(impact));
  groundFxAdd('stray',groundFxGameStart(start),duration+g.hitLife,()=>{
    const tracer=GFX.shot(path,duration,'tracer',g.tracer);
    const hit=groundFxPlace(GFX.hit(config.size),impact);
    const group=new THREE.Group();group.add(tracer.group,hit.group);
    return {group,update(t){
      tracer.group.visible=t<duration;hit.group.visible=t>=duration;
      if(t<duration)tracer.update(t);
      else hit.update(t-duration);
      return true;
    }};
  });
}
const GROUND_INFRARED_FX_SIZE=.07; // ミサイルの筋は細く（ユーザー 2026-11-29「太すぎる」。前は .14）
function groundVisualInfraredLaunch(flight,i,from){
  const {f,at,duration,arrivesAt,defendsAt}=flight;
  const lead=arrivesAt-defendsAt;
  const seen=flight.launchVisible=!!groundVisuals&&groundFxSeen(f);
  const shot=seen?groundVisualAim(f,i,from,at,{airborne:true}):null;
  const muzzle=shot?.muzzle??from.clone(),size=GROUND_INFRARED_FX_SIZE;
  // 発射時の向きを中間点に残し、終点を追尾中の位置へ更新する二次曲線。
  const mid=muzzle.clone().lerp(at,.5);
  const path=flight.path=u=>{
    const point=muzzle.clone().lerp(mid,u).lerp(mid.clone().lerp(at,u),u);
    const left=(1-u)*duration;
    if(!flight.countermeasure||flight.countermeasure.kind==='none'||left>=lead)return point;
    const bend=(1-left/lead)**2;
    if(flight.decoy)return point.addScaledVector(flight.decoy(lead-left).sub(at),bend);
    if(flight.countermeasure.kind==='dircm'){
      // 機体の手前から、被弾の光か横へ抜ける残りの飛翔に接続する。
      point.addScaledVector(mid.clone().sub(at).normalize(),.35*bend);
    }
    return point;
  };
  if(!seen)return;
  const delay=shot?Math.min(groundVisualPrepareShot(f,i,shot,at),Math.max(0,duration-.15)):0;
  if(shot)shot.delay=delay;
  const flyDuration=Math.max(.1,duration-delay);
  groundVisualMuzzle(shot,size);
  groundFxAdd('rocket',gameSec+delay,flyDuration+GFX.rocketSmokeSec,()=>{
    groundResolveMuzzle(shot);mid.copy(muzzle).lerp(at,.5);
    const guided=groundVisualArcPath(shot.muzzle,shot.direction,path,shot.muzzle.distanceTo(at));
    return GFX.shot(guided,flyDuration,'rocket',size);
  },{
    elapsed:groundRealtimeVisuals?()=>groundVisualFlightAge(gameSec,flight.arrivesAt,duration,flight.visualLandedAt)-delay:null,
    visible:()=>flight.atVisible
  });
}
function groundVisualInfraredCountermeasure(flight){
  if(!groundVisuals)return;
  const {t,j,at,defendsAt,arrivesAt,duration,countermeasure}=flight;
  const size=t.groundBodySpec?.body??1,lead=arrivesAt-defendsAt;
  if(!flight.launchVisible){
    const path=u=>flight.path(1-(1-u)*lead/duration);
    groundFxAdd('rocket',defendsAt,lead+GFX.rocketSmokeSec,()=>GFX.shot(path,lead,'rocket',GROUND_INFRARED_FX_SIZE),{
      elapsed:groundRealtimeVisuals?()=>groundVisualFlightAge(gameSec,arrivesAt,lead,flight.visualLandedAt):null,
      visible:()=>flight.atVisible
    });
  }
  if(countermeasure.kind==='dircm'){
    const origin=()=>at.clone().add(new THREE.Vector3(0,-size*.2,0));
    const target=age=>flight.path(1-(lead-age)/duration);
    groundFxAdd('direct',defendsAt,lead,()=>GFX.infraredBeam(origin,target,lead),{
      elapsed:groundRealtimeVisuals?()=>gameSec-defendsAt:null,
      visible:()=>flight.atVisible&&groundInfraredTargetPresent(flight)
    });
    return;
  }
  const yaw=groundBodyPositions(t).yaws?.[j]??Math.atan2(t.heading.x,t.heading.z);
  const forward=new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw));
  const side=new THREE.Vector3(forward.z,0,-forward.x);
  const origin=at.clone().addScaledVector(forward,-size*.45);origin.y-=size*.12;
  for(const [i,spread] of [1,-1,.48].entries()){
    const delay=i*Math.min(.08,lead*.2);
    const path=age=>origin.clone().addScaledVector(forward,-size*(1.1+i*.35)*age)
      .addScaledVector(side,size*spread*(.22+3.4*age)).add(new THREE.Vector3(0,-size*(.5*age+1.8*age*age),0));
    if(i===0&&countermeasure.factor===0)flight.decoy=path;
    if(flight.atVisible)groundFxAdd('direct',defendsAt+delay,1.5,()=>GFX.flare(path,size*.95,1.5));
  }
}
function groundVisualInfraredImpact(flight,missed){
  if(groundRealtimeVisuals)flight.visualLandedAt=groundVisualSec;
  if(!groundVisuals||!flight.atVisible)return;
  const {at,path,decoy,arrivesAt,countermeasure}=flight;
  const size=GROUND_INFRARED_FX_SIZE*4;
  let impact=at.clone(),start=arrivesAt;
  if(decoy)impact=path(1);
  else if(missed&&countermeasure?.kind==='dircm'){
    const from=path(1),direction=from.clone().sub(path(.97)).normalize();
    const side=new THREE.Vector3(direction.z,0,-direction.x).normalize();
    if(side.lengthSq()===0)side.set(1,0,0);
    const mid=from.clone().addScaledVector(direction,.7),duration=.25;
    impact=from.clone().addScaledVector(direction,1.4).addScaledVector(side,1.8);
    const escape=u=>from.clone().lerp(mid,u).lerp(mid.clone().lerp(impact,u),u);
    groundFxAdd('rocket',start,duration+GFX.rocketSmokeSec,()=>GFX.shot(escape,duration,'rocket',GROUND_INFRARED_FX_SIZE));
    start+=duration;
  }else if(missed)impact.y+=size;
  groundFxAdd('direct',start,1.5,()=>groundFxPlace(GFX.airBurst(size),impact));
}
function groundVisualFighterGun(shot,at){
  const duration=.12,size=.018,delay=shot.delay||0;
  for(let i=0;i<3;i++){
    const end=at.clone();end.y+=(i-1)*.08;
    groundFxAdd('direct',gameSec+delay+i*.04,duration,()=>{
      const {muzzle,direction}=groundResolveMuzzle(shot);
      return GFX.shot(groundVisualShotPath(muzzle,direction,end),duration,'tracer',size);
    });
  }
}
function groundVisualDirect(f,i,t,j,from,to,aa=false,weapon=null){
  if(!groundVisuals)return;
  const seen=groundFxSeen(f),seenTarget=groundFxSeen(t);
  if(!seen&&!seenTarget)return;
  const at=groundVisualHitPoint(t,j,to);
  if(weapon?.fx==='guidedBomb'){
    const duration=.25,path=u=>from.clone().lerp(at,u).setY(THREE.MathUtils.lerp(from.y,at.y,u*u));
    if(seen&&seenTarget)groundFxAdd('direct',gameSec,duration,()=>GFX.shot(path,duration,'bomb',.23));
    if(seenTarget)groundFxAdd('direct',gameSec+duration,.9,()=>groundFxPlace(GFX.hit(.28),at));
    return;
  }
  // 対戦車ミサイル（上から当たる・貫通の大きい武器）が選ばれたら、的の種類にかかわらずミサイルの見た目（2026-11-29。前は戦車と空の的だけ）
  const missile=weapon?.fx==='missile'||f.groundKind==='heavyInfantry'&&(aa||t.groundKind==='vehicle'||!!weapon?.top);
  const gatling=weapon?.fx==='gatling';
  const rocket=weapon?.fx==='rocket',smokeTrail=missile||rocket;
  const airborneTarget=groundAATargetable(t);
  const shot=seen?groundVisualAim(f,i,from,at,{missile,gatling,rocket,airborne:airborneTarget}):null;
  const body=shot&&groundWasBodyFlight(f)&&f.groundModel?.userData.formation?.bodies[i];
  if(body)body.userData.wasDirectLook={unit:t,index:j,point:at,mount:shot.mount,
    until:(groundRealtimeVisuals?groundVisualSec:gameSec)+GROUND_VISUAL_AIM_HOLD+(gatling?GFX.gatling.burst:0)};
  const delay=shot?groundVisualPrepareShot(f,i,shot,at):0;
  if(gatling&&(!seen||shot?.guns?.length)){
    const stray=seen&&seenTarget&&f.groundKind==='was'&&groundWasCruising(t)?groundRuleSet().wasCombat.dogfight.stray:null;
    groundVisualGatling(f,i,shot?.guns,at,seenTarget,stray,delay);
    return;
  }
  // ロケットは見えるように、距離から飛ぶ時間を決める（約0.6 km/秒、0.5〜3秒。仮、#525 2026-11-28）。ほかの直射は0.25秒のまま
  const flyKm=shot?shot.muzzle.distanceTo(at)/GROUND_SCALE:0;
  const tank=f.groundKind==='vehicle'?GFX.tank:null,duration=rocket?THREE.MathUtils.clamp(flyKm/.6,.5,3):tank?.duration??.25;
  /* W.A.S. の撃つ絵は機体（大きさ .5、描く体は約0.8）より小さく（ユーザー 2026-11-28「機体よりでかい」）。仮:
     対艦ロケットの弾 .045（弾体と炎で機体の約3分の1）、発射の光 .06、煙は無誘導ロケットの5割。88 mm の光と筋は .09（模型を .75 → .5 にした分も小さく） */
  const wasShot=f.groundKind==='was';
  // 自走対空砲の35 mm と攻撃機のバルカンの筋は細く（ユーザー 2026-11-29「もう少し細く」）。仮 .05
  const thinGun=!missile&&!rocket&&['mobileAA','attack'].includes(f.groundKind);
  const size=missile?.07:rocket?.045:thinGun?.05:wasShot?.09:f.groundModel?.userData.rig?.13:.085;
  // 発射の光とロケットの推進の炎は0.8倍（ユーザー 2026-11-28「0.8倍ぐらいに」）
  const flashSize=(rocket?.06:size)*(wasShot?.8:1),hitSize=rocket?.13:size; // 着弾の光は弾より大きく（形成炸薬の爆発）
  if(seen){
    groundVisualMuzzle(shot,tank?tank.muzzleSize*GROUND_BODY_SCALE:flashSize,tank?.muzzleOptions);
    if(seenTarget){
      const tracerSize=tank?tank.tracerSize*GROUND_BODY_SCALE:size;
      if(f.groundKind==='fighter'&&airborneTarget&&f.bodies?.[i]?.missilesLeft===0)groundVisualFighterGun(shot,at);
      else groundFxAdd(smokeTrail?'rocket':'direct',gameSec+delay,smokeTrail?duration+GFX.rocketSmokeSec:duration,()=>{
        groundResolveMuzzle(shot);
        const flightAim=body&&groundWasBodyFlight(f);
        const path=groundVisualShotPath(shot.muzzle,shot.direction,at,flightAim);
        return GFX.shot(path,duration,smokeTrail?'rocket':'tracer',tracerSize,{smoke:rocket?1.1:1,flame:rocket&&wasShot?.8:1});
      });
    }
  }
  if(seenTarget){
    const start=gameSec+delay+duration,airborne=groundAATargetable(t);
    if(tank&&t.band==='ground'&&!airborne)groundVisualDust(at,tank.impactRadius*GROUND_BODY_SCALE,start,tank.impactSmoke);
    else groundFxAdd('direct',start,airborne?1.5:.9,()=>groundFxPlace(
      airborne?GFX.airBurst(hitSize*4):GFX.hit(hitSize*1.8,{detail:groundFxDetail(at,hitSize*2,5)}),at));
  }
}
function groundVisualLaunch(s,i){
  if(!groundVisuals)return;
  const {source:f,flight,impact,duration,kind}=s,bomb=kind==='supportAircraft';
  const projectile=kind==='guidedRocket'?'rocket':bomb?'bomb':kind==='vehicle'?'tracer':'shell';
  const aim=flight?groundBallisticAt(flight,Math.min(.1,duration*.1)):impact;
  // The first visible point of the path is the muzzle. The correction vanishes at the actual impact.
  const origin=flight?.origin||s.origin;
  const direction=aim.clone().sub(origin);
  if(direction.lengthSq()<1e-10)direction.copy(impact).sub(origin);
  const target=s.origin.clone().addScaledVector(direction.normalize(),32);
  const shot=bomb?{muzzle:origin,direction,delay:0}:groundVisualAim(f,i,s.origin,target,{indirect:kind!=='vehicle'});
  const delay=!bomb&&duration>0?Math.min(groundVisualPrepareShot(f,i,shot,target),Math.max(0,duration-.15)):0;
  if(shot)shot.delay=delay;
  if(groundFxSeen(f)){
    const heavy=!bomb&&projectile!=='rocket';
    if(kind==='vehicle')groundVisualMuzzle(shot,GFX.tank.muzzleSize*GROUND_BODY_SCALE,GFX.tank.muzzleOptions);
    else groundVisualMuzzle(shot,bomb?.09:kind==='guidedRocket'?.16:.22,heavy?{side:true,smokeK:.7}:undefined);
  }
  if(!(duration>0))return;
  const flyDuration=Math.max(.1,duration-delay);
  const offset=shot.muzzle.clone().sub(origin);
  const basePath=u=>{
    if(!flight)return shot.muzzle.clone().lerp(impact,u);
    const t=delay+u*flyDuration;
    return groundBallisticAt(flight,t).addScaledVector(offset,1-u);
  };
  let path=basePath;
  const size=bomb?.23:projectile==='rocket'?.16:projectile==='tracer'?GFX.tank.tracerSize*GROUND_BODY_SCALE:.22;
  const tail=projectile==='rocket'?GFX.rocketSmokeSec:0;
  let checked=-Infinity,seen=false;
  groundFxAdd('flight',gameSec+delay,flyDuration+tail,()=>{
    groundResolveMuzzle(shot);offset.subVectors(shot.muzzle,origin);
    path=bomb?basePath:groundVisualArcPath(shot.muzzle,shot.direction,basePath,shot.muzzle.distanceTo(impact));
    return GFX.shot(path,flyDuration,projectile,size);
  },{
    elapsed:groundRealtimeVisuals?()=>duration-s.left-delay+(s.visualLandedAt===undefined?0:Math.max(0,groundVisualSec-s.visualRealLandedAt)):
      now=>duration-s.left-delay+(now-(s.visualLandedAt??gameSec)),
    visible:f.team===0?null:age=>{
      if(age<checked||age-checked>=.2){checked=age;seen=groundPointSeenBy(0,path(Math.min(1,age/flyDuration)));}
      return seen;
    }
  });
}
function groundVisualBlast(s){
  s.visualLandedAt=gameSec;
  if(groundRealtimeVisuals)s.visualRealLandedAt=groundVisualSec;
  if(!groundVisuals||s.team!==0&&!groundPointSeenBy(0,s.impact))return;
  groundVisualDust(s.impact,s.radius,gameSec,s.kind==='vehicle'?GFX.tank.impactSmoke:1);
}
function groundVisualLoss(f,at,i,showLoss=true){
  if(!groundVisuals||!groundFxSeen(f))return;
  const data=f.groundModel?.userData,body=data?.formation?.bodies[i];
  const was=body&&f.groundKind==='was',aircraft=body&&groundAirSquad(f);
  const vehicle=body&&groundWreckVehicles.has(f.groundKind);
  if(!was&&!aircraft&&!vehicle&&!showLoss)return;
  const positions=i===undefined?null:groundBodyPositions(f);
  at??=groundVisualBodyPoint(f,i,positions.positions[i]||positions.positions[0]);
  const yaw=positions?.yaws?.[i]??Math.atan2(f.heading?.x??0,f.heading?.z??1);
  // 飛んでいる W.A.S. の各機の飛行の記録がないとき（テストの置き方など）は、地上の崩れ落ちる演出にする
  if(was&&positions?.flight?.bodies?.[i]){
    const {wreck,low}=groundRuleSet().wasCombat.dogfight;
    const config=['low','high'].includes(f.band)?{...wreck,...low.wreck}:wreck;
    groundVisualWasWreck(at,body,data.special?.get('wasFly'),positions.flight.bodies[i],config);
    return;
  }
  if(aircraft&&positions?.air?.bodies?.[i]){
    groundVisualAircraftWreck(at,body,positions.air.bodies[i],f.groundKind==='supportAircraft');
    return;
  }
  if(was||vehicle){
    const movingPose=data.pose?.move[i]?.find(pose=>pose.visible);
    groundVisualLandWreck(at,movingPose||body,yaw,!!was);
    return;
  }
  const inAir=['low','high'].includes(f.band);
  groundFxAdd('direct',gameSec,inAir?1.5:.9,()=>groundFxPlace(inAir?GFX.airBurst(.55):GFX.hit(.28),at));
}

function groundWreckQueue(life,create){
  const start=gameSec;
  let endedAt,ageAtEnd;
  groundFxAdd('wreck',start,life,create,{elapsed:now=>{
    // 作戦が終わって時計が止まっても、落下と残骸の消失は最後まで描く。
    if(!over)return (groundRealtimeVisuals?gameSec:now)-start;
    if(endedAt===undefined){endedAt=performance.now();ageAtEnd=gameSec-start;}
    return ageAtEnd+(performance.now()-endedAt)/1000;
  }});
}
function groundWreckDetail(at,size){
  return groundFxDetail(at,size,groundRuleSet().wreckVisuals.detailPixels);
}
function groundWreckMaterial(source){
  const material=source.clone();
  material.color.setHex(0x393534);
  material.emissive.setHex(0x000000);
  material.opacity=1;
  material.transparent=true;
  return material;
}
function groundVisualLandWreck(at,body,yaw,was){
  const rules=groundRuleSet().wreckVisuals,config=was?rules.walkingWas:rules.vehicle,rnd=GFX.visualRandom;
  const {geometry,material:source}=body,scale=body.scale.clone(),size=scale.x;
  const aim=body.userData.aimParts,rig=aim?.rig;
  const aimYaw=aim?.parts?.parent?aim.yaw:0,aimEl=aim?.parts?.parent?aim.el:0;
  const heading=yaw+(!rig?.hasTurret?(aim?.parts?.rotation.y??0):0);
  const launch=rig?.hasTurret&&rnd()<config.turretChance;
  const side=rnd()<.5?-1:1,forward=rnd()<.5;
  const floor=groundSurfaceHeight(at.x,at.z)+.025;
  groundWreckQueue(config.lifeSec,()=>{
    const detail=groundWreckDetail(at,size*1.6);
    const detach=launch&&detail;
    const material=groundWreckMaterial(source),group=new THREE.Group();
    const wreck=new THREE.Mesh(geometry,material);
    wreck.position.copy(at);
    wreck.rotation.set(0,heading,0,'YXZ');
    wreck.scale.copy(scale);group.add(wreck);
    let turret,turretAt,turretLand,kneel,kneeBounds;
    if(was){
      kneel=geometry.userData.wasEarth
        ?(groundWreckEarthKneel??=groundShapeGeo(WAS_EARTH_KEYS.wasKneel))
        :(groundWreckKneel??=groundShapeGeo('wasKneel'));
      if(!kneel.boundingBox)kneel.computeBoundingBox();
      kneeBounds=kneel.boundingBox;
    }else if(rig&&(detach||aimYaw||aimEl)){
      // 現在の向き・仰角のまま車体を残し、吹き飛ぶときだけ砲塔を外す。
      const parts=groundVisualRigParts(wreck,rig);
      wreck.geometry=rig.hull;
      turret=parts.turret;turretAt=turret.position.clone();
      turret.rotation.y=rig.hasTurret?aimYaw:0;
      parts.gun.rotation.x=-aimEl;
      wreck.add(turret);
      if(detach){
        turretLand=turretAt.clone().add(new THREE.Vector3(side*1.7,0,-.55));
        turret.position.copy(turretLand);
        turret.rotation.set(0,aimYaw+side*2.2,side*.65);
        wreck.updateWorldMatrix(true,false);
        const foot=new THREE.Box3().setFromObject(turret).min.y;
        const world=wreck.localToWorld(turretLand.clone());
        turretLand.y+=(groundSurfaceHeight(world.x,world.z)+.03-foot)/scale.y;
      }
    }
    const flash=groundFxPlace(was?GFX.hit(size*.72,{detail}):GFX.airBurst(size*1.65,{detail,fireballSec:.24}),at);
    const burn=groundFxPlace(GFX.wreckBurn(size*(was?.8:1.2),detail),at);
    group.add(flash.group,burn.group);
    return {group,update(t){
      const opacity=THREE.MathUtils.clamp((config.lifeSec-t)/config.fadeSec,0,1);
      material.opacity=opacity;
      if(was){
        const u=Math.min(1,t/config.collapseSec);
        const drop=THREE.MathUtils.smoothstep(u,0,.45);
        const tilt=THREE.MathUtils.smoothstep(u,.26,1)*(forward?1.36:1.46);
        wreck.geometry=drop>.56?kneel:geometry;
        if(forward)wreck.rotation.x=tilt;
        else wreck.rotation.z=side*tilt;
        const edge=forward?kneeBounds.max.z:side>0?-kneeBounds.min.x:kneeBounds.max.x;
        const contact=floor+size*(edge*Math.sin(tilt)-kneeBounds.min.y*Math.cos(tilt));
        wreck.position.y=THREE.MathUtils.lerp(at.y,contact,drop);
        burn.group.position.y=wreck.position.y+size*.36*Math.cos(tilt);
      }else if(detach){
        const u=Math.min(1,t/config.turretFlightSec);
        turret.position.copy(turretAt).lerp(turretLand,u);
        turret.position.y+=4.8*u*(1-u);
        turret.rotation.set(Math.sin(Math.PI*u)*1.45,aimYaw+side*u*2.2,side*(.65*u+Math.sin(Math.PI*u)));
      }
      flash.group.visible=t<(was?.9:1.5);
      if(flash.group.visible)flash.update(t);
      burn.update(t,opacity);
      return true;
    }};
  });
}
function groundVisualWasWreck(at,body,geometry,flight,config){
  const rnd=GFX.visualRandom;
  const {lerp,clamp}=THREE.MathUtils,duration=lerp(...config.durationSec,rnd());
  const thrust=body.userData.wasThrust;
  const spin=(rnd()<.5?-1:1),initial={yaw:flight.yaw,pitch:thrust?.pitch??0,bank:thrust?.bank??0};
  const drift=flight.vel.clone().setY(0).multiplyScalar(duration*.55);
  drift.clampLength(.045*GROUND_SCALE,config.driftKm*GROUND_SCALE);
  if(!drift.lengthSq())drift.set(Math.sin(initial.yaw),0,Math.cos(initial.yaw)).multiplyScalar(.045*GROUND_SCALE);
  const height=Math.max(0,at.y-groundSurfaceHeight(at.x,at.z));
  const path=(t,out)=>{
    const u=clamp(t/duration,0,1);
    out.copy(at).addScaledVector(drift,u*(2-u));
    out.y=groundSurfaceHeight(out.x,out.z)+height*(1-u**1.8);
    return out;
  };
  const pose=(t,out)=>{
    const u=t/duration;
    return out.set(initial.pitch+u*1.25,initial.yaw+spin*u*.9,initial.bank+spin*u*2.6,'YXZ');
  };
  groundVisualAirWreck(body,geometry||body.geometry,config,{path,duration,pose});
}
function groundVisualAircraftWreck(at,body,flight,support){
  const rules=groundRuleSet().wreckVisuals,config=support?rules.support:rules.aircraft,rnd=GFX.visualRandom;
  const nominal=THREE.MathUtils.lerp(...config.durationSec,rnd()),spin=rnd()<.5?-1:1;
  const roll=support?1.05:rnd()<.5?4.4:.75;
  const velocity=flight.velocity.clone();
  if(!velocity.lengthSq()){
    const speed=flight.speed*Math.cos(flight.pitch);
    velocity.set(Math.sin(flight.yaw)*speed,flight.speed*Math.sin(flight.pitch),Math.cos(flight.yaw)*speed);
  }
  // Derive a visual fall from the impact-time velocity, then find its first contact with the terrain.
  const height=Math.max(.05,at.y-groundSurfaceHeight(at.x,at.z));
  const gravity=2*(height+Math.max(0,velocity.y)*nominal)/nominal**2;
  const {halfWidthWorld,halfHeightWorld}=groundDimensions();
  const edgeTime=Math.max(.025,Math.min(
    velocity.x?(halfWidthWorld-Math.sign(velocity.x)*at.x)/Math.abs(velocity.x):Infinity,
    velocity.z?(halfHeightWorld-Math.sign(velocity.z)*at.z)/Math.abs(velocity.z):Infinity));
  const path=(t,out)=>{
    // Preserve the initial speed and slow the wreck near a map edge so it can land on the map.
    const driftTime=edgeTime<nominal*2?edgeTime*Math.tanh(t/edgeTime):t;
    out.set(at.x+velocity.x*driftTime,at.y+velocity.y*t-gravity*t*t*.5,at.z+velocity.z*driftTime);
    return out;
  };
  const point=new THREE.Vector3(),clearance=t=>{
    path(t,point);
    return point.y-groundSurfaceHeight(point.x,point.z);
  };
  const max=nominal*1.5,checks=30;
  let before=0,duration=max;
  for(let i=1;i<=checks;i++){
    const t=max*i/checks;
    if(clearance(t)>0){before=t;continue;}
    duration=t;
    for(let j=0;j<6;j++){
      const middle=(before+duration)/2;
      if(clearance(middle)>0)before=middle;
      else duration=middle;
    }
    break;
  }
  const {pitch,yaw,bank}=flight;
  const pose=(t,out)=>{
    const u=t/duration;
    return out.set(-pitch+(support?.48:1.07)*u,yaw,bank+spin*roll*u,'YXZ');
  };
  const geometry=body.geometry;
  let wing;
  if(support){
    if(!geometry.boundingBox)geometry.computeBoundingBox();
    const bounds=geometry.boundingBox;
    wing=new THREE.Vector3(spin*(bounds.max.x-bounds.min.x)*.3,0,0).multiply(body.scale);
  }
  const smokeSize=Math.max(body.scale.x,velocity.length()*config.smokeSec/config.smokePuffs*.5);
  groundVisualAirWreck(body,geometry,{...config,smokeSize},{path,duration,pose,wing});
}
function groundVisualAirWreck(body,geometry,config,{path,duration,pose,wing}){
  const {material:source}=body,scale=body.scale.clone(),point=new THREE.Vector3(),angle=new THREE.Euler();
  const at=path(0,new THREE.Vector3()),landing=path(duration,new THREE.Vector3());
  landing.y=groundSurfaceHeight(landing.x,landing.z)+.035;
  const trailPath=wing?(t,out)=>path(t,out).add(point.copy(wing).applyEuler(pose(t,angle))):path;
  groundWreckQueue(duration+config.smokeSec,()=>{
    const size=Math.max(.36,scale.x*1.15),detail=groundWreckDetail(at,wing?wing.length():size);
    const smokePuffs=detail?config.smokePuffs:groundRuleSet().wreckVisuals.farSmokePuffs;
    const group=new THREE.Group(),wreck=new THREE.Mesh(geometry,source.clone());
    wreck.scale.copy(scale);
    const trail=GFX.wreckTrail(size,trailPath,duration,{...config,smokePuffs});
    const impact=groundFxPlace(config.fragments?GFX.airBurst(config.impactSize,{detail,fireballSec:.22}):
      GFX.hit(config.impactSize,{detail}),landing);
    group.add(wreck,trail.group,impact.group);
    const fragments=detail&&config.fragments?groundWreckFragments(group,config.fragments,scale.x,duration,landing,trailPath,!!wing):null;
    return {group,update(t){
      wreck.visible=t<duration;impact.group.visible=!wreck.visible;
      if(wreck.visible){
        path(t,wreck.position);
        pose(t,wreck.rotation);
      }else impact.group.visible=impact.update(t-duration);
      trail.update(t);
      fragments?.(t);
      return true;
    }};
  });
}
function groundWreckFragments(group,count,size,duration,landing,path,inFlight){
  const rnd=GFX.visualRandom,geometry=groundWreckShard??=new THREE.TetrahedronGeometry(1);
  const n=count[0]+Math.floor(rnd()*(count[1]-count[0]+1)),fragments=[];
  const material=new THREE.MeshStandardMaterial({color:0x393535,roughness:.85});
  for(let i=0;i<n;i++){
    const start=inFlight?duration*(.3+.28*i):duration;
    const origin=inFlight?path(start,new THREE.Vector3()):landing;
    const a=rnd()*Math.PI*2,velocity=new THREE.Vector3(Math.cos(a),0,Math.sin(a)).multiplyScalar(size*3);
    if(inFlight)velocity.add(path(start+.05,new THREE.Vector3()).sub(origin).multiplyScalar(14));
    else velocity.y=size*(1.8+rnd());
    const shard=new THREE.Mesh(geometry,material);
    shard.scale.set(size*.24,size*.08,size*.16);group.add(shard);
    fragments.push({shard,origin,start,velocity});
  }
  return t=>{
    for(const {shard,origin,start,velocity} of fragments){
      const age=t-start;
      shard.visible=age>=0&&age<(inFlight?2.3:1.2);
      if(!shard.visible)continue;
      shard.position.copy(origin).addScaledVector(velocity,age);
      shard.position.y-=size*4*age*age;
      shard.visible=shard.position.y>=groundSurfaceHeight(shard.position.x,shard.position.z);
      shard.rotation.set(age*4,age*3,age*5);
    }
  };
}
