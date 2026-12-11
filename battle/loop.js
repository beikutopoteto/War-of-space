/* War of Space battle: render loop and start-up.
   Classic script: top-level names are shared with the other battle/*.js files (loaded in order by index.html). */
/* ---------- render loop ---------- */
let W=1,H=1;
/* --uis: the HUD's scale against the 1600×900 it was laid out for (battle.css), 0.8–1.6; phones and narrow windows keep 1 (their own media rules) */
function resize(){ W=innerWidth; H=innerHeight; document.documentElement.style.setProperty('--uis',window.WOS_UIS||(W<900?1:Math.max(.8,Math.min(1.6,Math.min(W/1600,H/900))).toFixed(3)));   /* WOS_UIS: fixed by the test tools */ renderer.setSize(W,H); camera.aspect=W/H; camera.fov=W<H?Math.min(78,50*Math.min(1.6,H/W)):50; camera.updateProjectionMatrix(); if(composer) composer.setSize(W,H); }
addEventListener('resize',resize); resize();

/* small craft in combat circle their target like electrons around a nucleus (drawing only; the battle still uses the wing's position).
   W.A.S. fly round orbits in tilted planes that slowly turn, so they swarm in three dimensions.
   Fighters only thrust forward: straight passes across the target, from one side of it to the other, turning sharply at each end. */
const _oq=new THREE.Quaternion(), _ou=new THREE.Vector3(), _ov=new THREE.Vector3(), _on=new THREE.Vector3(), _oa=new THREE.Vector3(), _ob=new THREE.Vector3();
const hash=(a,b,c)=>{ const x=Math.sin(a*12.9898+b*78.233+c*37.719)*43758.5453; return (x-Math.floor(x))*2-1; };
function craftOrbit(w,s,t,out){
  if(!s.orb){ const r=()=>Math.random(); s.orb={seed:r()*1000, ax:new THREE.Vector3(r()-.5,r()-.5,r()-.5).normalize(), tilt:new THREE.Vector3(r()-.5,r()-.5,r()-.5).normalize(),
    rad:(t.radius||3)+w.range*(w.type==='was'?.7+r()*.6:.9+r()*.5), ph:r()*Math.PI*2, dir:r()<.5?-1:1}; }
  const o=s.orb, R=o.rad, T=gameSec;
  _on.copy(o.ax).applyQuaternion(_oq.setFromAxisAngle(o.tilt,T*.25+o.ph));   // the orbit's axis turns slowly
  if(t.kind==='gate') _on.copy(t.up);   // a gate on the rock (第5節): they circle over it, not through the rock
  if(w.type==='was'){
    _ou.set(0,1,0).cross(_on); if(_ou.lengthSq()<1e-4) _ou.set(1,0,0); _ou.normalize(); _ov.crossVectors(_on,_ou);
    const th=o.ph+o.dir*T*w.speed*.6/R;
    out.copy(t.pos).addScaledVector(_ou,Math.cos(th)*R).addScaledVector(_ov,Math.sin(th)*R).addScaledVector(_on,Math.sin(th*2+o.ph)*R*.3);
    if(t.kind==='gate') out.addScaledVector(t.up,4+R*.3);
  } else {
    const D=2*R/(w.speed*.8), x=T/D+o.ph, i=Math.floor(x), f=x-i;
    const end=(j,v)=>v.set(hash(o.seed,j,1),hash(o.seed,j,2),hash(o.seed,j,3)).multiplyScalar(.7).addScaledVector(_on,j%2?-1:1).normalize().multiplyScalar(R);
    end(i,_oa); end(i+1,_ob); out.copy(t.pos).add(_oa.lerp(_ob,f));
  }
  return out;
}
const o3=new THREE.Object3D(), up=new THREE.Vector3(0,1,0);
/* a gun standing on a body (s.base, s.up: battle/state.js): its base flat on the rock, turned toward where the battery aims */
const _gm=new THREE.Matrix4(), _gx=new THREE.Vector3(), _gz=new THREE.Vector3();
function groundGun(s,f){ _gz.copy(f.heading).addScaledVector(s.up,-f.heading.dot(s.up)); if(_gz.lengthSq()<1e-4) _gz.set(1,0,0).addScaledVector(s.up,-s.up.x); _gz.normalize();
  _gx.crossVectors(s.up,_gz).normalize(); _gm.makeBasis(_gx,s.up,_gz); o3.position.copy(s.base); o3.quaternion.setFromRotationMatrix(_gm); o3.scale.setScalar(f.scale); o3.updateMatrix(); }
/* 第6節: keep yaw on the rock and pitch the upper assembly about its cross tube. */
const RGUN_REST=20*Math.PI/180, RGUN_MAX=85*Math.PI/180, RGUN_TURN=1.2, RGUN_PIVOT=.22;
const _rgDir=new THREE.Vector3(), _rgQ=new THREE.Quaternion(), _rgPitch=new THREE.Matrix4(), _rgA=new THREE.Matrix4(), _rgB=new THREE.Matrix4();
function drawRgun(s,f,dt){
  const target=f.fireTarget&&f.fireTarget.alive?f.fireTarget:null;
  _rgDir.copy(target?target.pos:f.heading); if(target) _rgDir.sub(s.base);
  const height=target?_rgDir.dot(s.up):0;
  _rgDir.addScaledVector(s.up,-_rgDir.dot(s.up));
  const horizontal=_rgDir.length();
  if(horizontal<1e-4) _rgDir.copy(f.heading).addScaledVector(s.up,-f.heading.dot(s.up));
  if(_rgDir.lengthSq()<1e-4) _rgDir.set(1,0,0).addScaledVector(s.up,-s.up.x);
  _rgDir.normalize(); _gx.crossVectors(s.up,_rgDir).normalize(); _gm.makeBasis(_gx,s.up,_rgDir); _rgQ.setFromRotationMatrix(_gm);
  if(!s.gunQ) s.gunQ=_rgQ.clone(); else s.gunQ.rotateTowards(_rgQ,RGUN_TURN*dt);
  const el=target?Math.max(0,Math.min(RGUN_MAX,Math.atan2(height,horizontal))):RGUN_REST;
  if(s.gunEl==null) s.gunEl=RGUN_REST;
  s.gunEl+=(el-s.gunEl)*Math.min(1,dt*RGUN_TURN*2);
  o3.position.copy(s.base); o3.quaternion.copy(s.gunQ); o3.scale.setScalar(f.scale); o3.updateMatrix();
  const meshes=shipMeshes[colOf(f)], base=meshes.rgunBase, top=meshes.rgunTop;
  if(base.count<SHIP_MAX) base.setMatrixAt(base.count++,o3.matrix);
  if(top.count<SHIP_MAX){ _rgA.makeTranslation(0,RGUN_PIVOT,0); _rgPitch.makeRotationX(-s.gunEl); _rgB.makeTranslation(0,-RGUN_PIVOT,0);
    _rgA.multiply(_rgPitch).multiply(_rgB); _rgA.premultiply(o3.matrix); top.setMatrixAt(top.count++,_rgA); }
}
/* a landing craft setting down (第5節, sim.js sitSpots): how far down it is (0 over its spot, 1 sat on its legs), and its frame on the rock */
const _sq=new THREE.Quaternion();
function landK(f){ const D=f.land; return D?Math.max(0,Math.min(1,1-(f.pos.distanceTo(D.p)-DROP_SIT)/(DROP_OVER-DROP_SIT))):0; }
function surfQ(u,h){ _gz.copy(h).addScaledVector(u,-h.dot(u)); if(_gz.lengthSq()<1e-4) _gz.set(1,0,0).addScaledVector(u,-u.x); _gz.normalize();
  _gx.crossVectors(u,_gz).normalize(); _gm.makeBasis(_gx,u,_gz); return _sq.setFromRotationMatrix(_gm); }
/* 仮: 見本の速さを3倍、砲塔を分ける大きさは半径40px以上（docs/menu.md）。 */
const SHIP_TURRET_RATE_K=3, SHIP_TURRET_PX=40;
const _stA=new THREE.Matrix4(), _stB=new THREE.Matrix4(), _stC=new THREE.Matrix4(), _stV=new THREE.Vector3(), _stTarget=new THREE.Vector3();
const _shipFrustum=new THREE.Frustum(), _shipProjection=new THREE.Matrix4(), _shipSphere=new THREE.Sphere();
let shipTurretPixelScale=1;
function shipTurretTarget(f,s,i){
  const ft=f.fireTarget, range=f.byType&&f.byType[s.type]?f.byType[s.type].range:f.range;
  if(!ft||!ft.alive||!ft.seen||gap(f,ft)>range*1.08||bodyBlocks(f.pos,ft.pos)) return null;
  return ft.kind==='fleet'&&ft.ships&&ft.ships.length?ft.ships[i%ft.ships.length].pos:ft.pos;
}
function shipTurretMatrix(s,t,state,out){
  return out.copy(s.turMatrix).multiply(t.L0).multiply(_stB.makeRotationY(state.yaw));
}
function shipGunMatrix(t,state,out){
  _stC.makeRotationX(-(state.el-t.built));
  _stV.copy(t.pivot).applyMatrix4(_stC).negate().add(t.pivot); _stC.setPosition(_stV);
  return out.multiply(_stC);
}
/* Advance all aiming states, including ships drawn as one mesh or outside the view. */
function drawShip(f,s,key,dt,i,visible=true,drawOffset=null){
  const rig=shipRigs[key],team=colOf(f),whole=shipMeshes[team][key]; let split=false;
  if(rig&&s.turMatrix) s.turMatrix.copy(o3.matrix);
  if(rig&&(f.fireTarget||s.turMoving)){
    const target=shipTurretTarget(f,s,i);
    if(target||s.tur){
      if(!s.tur){ s.tur=rig.turrets.map(t=>({yaw:0,el:t.built,aimed:false})); s.turMatrix=new THREE.Matrix4(); }
      if(!s.turRig) s.turMatrix.copy(o3.matrix); s.turRig=rig;
      if(dt>0){
        if(target){ _stA.copy(o3.matrix).invert(); _stTarget.copy(target).applyMatrix4(_stA); _stTarget.y-=rig.y; }
        let moving=false;
        for(let j=0;j<rig.turrets.length;j++){
          const t=rig.turrets[j],state=s.tur[j]; let yaw=0,el=t.built,reachable=false;
          if(target){
            _stV.copy(_stTarget).applyMatrix4(t.Mi);
            const wantedYaw=Math.atan2(_stV.x,_stV.z),wantedEl=Math.atan2(_stV.y,Math.hypot(_stV.x,_stV.z));
            reachable=Math.abs(wantedYaw)<=t.arc+.15&&wantedEl>=t.el[0]-.15&&wantedEl<=t.el[1]+.15;
            yaw=Math.max(-t.arc,Math.min(t.arc,wantedYaw)); el=Math.max(t.el[0],Math.min(t.el[1],wantedEl));
          }
          let dy=yaw-state.yaw; if(t.arc>=Math.PI) dy=Math.atan2(Math.sin(dy),Math.cos(dy));
          const step=t.rate*SHIP_TURRET_RATE_K*dt;
          state.yaw+=Math.max(-step,Math.min(step,dy));
          if(t.arc>=Math.PI) state.yaw=Math.atan2(Math.sin(state.yaw),Math.cos(state.yaw));
          state.el+=Math.max(-step,Math.min(step,el-state.el));
          const error=Math.atan2(Math.sin(yaw-state.yaw),Math.cos(yaw-state.yaw));
          state.aimed=!!target&&reachable&&Math.abs(error)<.15&&Math.abs(el-state.el)<.15;
          moving=moving||Math.abs(state.yaw)>1e-3||Math.abs(state.el-t.built)>1e-3;
        }
        s.turMoving=moving;
      }
      if(visible&&(target||s.turMoving)){
        _shipSphere.copy(whole.geometry.boundingSphere).applyMatrix4(o3.matrix);
        split=_shipFrustum.intersectsSphere(_shipSphere)&&_shipSphere.radius/Math.max(1e-6,camera.position.distanceTo(_shipSphere.center))*shipTurretPixelScale>=SHIP_TURRET_PX;
      }
    }
  }
  if(!visible) return;
  // Move the instances only. The turret and muzzle state also feeds the battle effects.
  if(drawOffset) shipDrawTranslate(o3.matrix,drawOffset);
  if(!split){ if(whole.count<SHIP_MAX) whole.setMatrixAt(whole.count++,o3.matrix); return; }
  shipPartInstance(shipHullMeshes[team],key,rig.hull,whole.material,o3.matrix);
  for(let j=0;j<rig.turrets.length;j++){
    const t=rig.turrets[j],state=s.tur[j]; shipTurretMatrix(s,t,state,_stA);
    if(drawOffset) shipDrawTranslate(_stA,drawOffset);
    turretInstance(team,t.houseId,_stA);
    shipGunMatrix(t,state,_stA); turretInstance(team,t.gunId,_stA);
  }
}
function shipDrawTranslate(matrix,offset){
  const m=matrix.elements;
  m[12]+=offset.x; m[13]+=offset.y; m[14]+=offset.z;
}
/* The muzzle is evaluated only when firing, even for ships drawn as one mesh. */
function shipMuzzle(f,s){
  if(!s||!s.turRig||!s.turMatrix||!s.tur) return s?s.pos:f.pos;
  const target=shipTurretTarget(f,s,f.ships.indexOf(s)); if(!target) return s.pos;
  _stA.copy(s.turMatrix).invert(); _stTarget.copy(target).applyMatrix4(_stA); _stTarget.y-=s.turRig.y;
  for(let i=0;i<s.tur.length;i++){
    const state=s.tur[i],t=s.turRig.turrets[i]; if(!t.muzzle) continue;
    _stV.copy(_stTarget).applyMatrix4(t.Mi);
    const yaw=Math.atan2(_stV.x,_stV.z),el=Math.atan2(_stV.y,Math.hypot(_stV.x,_stV.z));
    const error=Math.atan2(Math.sin(yaw-state.yaw),Math.cos(yaw-state.yaw));
    if(Math.abs(error)>.15||Math.abs(el-state.el)>.15) continue;
    shipTurretMatrix(s,t,state,_stA); shipGunMatrix(t,state,_stA); return t.muzzle.clone().applyMatrix4(_stA);
  }
  return s.pos;
}
/* the start of a shot from fleet f: a ship's muzzle when its class has turrets, otherwise the point randShip gave before */
function randomShipMuzzle(f){ if(f.troop||f.kind==='fortress'||!f.ships||!f.ships.length) return randShip(f);
  const s=f.ships[Math.random()*f.ships.length|0]; return s.turRig?shipMuzzle(f,s):s.pos; }
let last=performance.now(), time=0, rosterTick=0, autoTalkAt=0;
const AUTO_TALK=1.6;
/* the clock's digits each sit in a box of the same width, so the panel does not twitch as they change (the font has no tabular figures) */
const clockEl=document.getElementById('time'), dateEl=document.getElementById('date'); let clockShown='';
function setClockText(t){ if(t===clockShown) return; clockShown=t; clockEl.innerHTML=[...t].map(c=>/\d/.test(c)?`<span class="dg">${c}</span>`:c).join(''); }
// step() は従来どおり地上の timeScale を適用する。ここでは適用前の秒数を使う。
const GROUND_STEP_SEC=.05, GROUND_FRAME_BUDGET_MS=25, GROUND_SPEED_SAMPLE_SEC=.5;
// 高い倍速で描く回数を減らす（2026-12-04 ユーザー「両方を導入して軽く」、仮）: 4倍以上は描く間隔をあけ、残りの時間を戦闘の計算に回す
// 仮: 4倍以上では計算時間も踏まえて描く間隔を決め、4倍は最低1フレーム・8倍以上は最低2フレームあけて計算に回す
const GROUND_FAST_DRAW_SPEED=4, GROUND_FAST_DRAW_MS=33, GROUND_FAST_DRAW_MAX_MS=200, GROUND_FAST_STEP_BUDGET_MS=45;
const GROUND_FAST_DRAW_MIN_SKIPS_4X=1, GROUND_FAST_DRAW_MIN_SKIPS_8X=2;
const SPACE_HULL_DRAW_DRIFT=1; // 仮: 艦の描画だけに使う補間の残り幅（world）
const spaceHullDrawOffset=new THREE.Vector3();
let groundDrawnAt=-Infinity,groundSkipElapsed=0,groundSkipDt=0,groundDrawCost=0,groundStepCost=0,groundSkipFrames=0;
const speedActualEl=document.getElementById('speedActual');
let groundStepRemainder=0,groundSampleReal=0,groundSampleSim=0,groundSampleLimited=false;
function resetGroundSpeed(){
  groundStepRemainder=groundSampleReal=groundSampleSim=0;
  groundDrawStepEnd=-Infinity;
  groundSampleLimited=false;
  speedActualEl.hidden=true;
}
function advanceGroundFrame(elapsed,deadline=performance.now()+GROUND_FRAME_BUDGET_MS,saveDraw=true){
  // 描く回数を減らす倍速では、描いた長いフレームのぶんも取り戻せるよう1フレームに0.1秒まで進める
  const frameSpeed=speed,allowed=Math.min(speed>=GROUND_FAST_DRAW_SPEED?.1:.05,elapsed);
  groundStepRemainder+=allowed*frameSpeed;
  let advanced=0,limited=allowed<elapsed;
  // 通常は 1 ステップ未満だけ繰り越す。予算内に回せなかった分は全て捨てる。
  while(groundStepRemainder+1e-9>=GROUND_STEP_SEC){
    if(performance.now()>=deadline){ groundStepRemainder=0; groundDrawStepEnd=-Infinity; limited=true; break; }
    groundStepRemainder=Math.max(0,groundStepRemainder-GROUND_STEP_SEC);
    if(saveDraw&&!groundRealtimeVisuals&&groundStepRemainder+1e-9<GROUND_STEP_SEC)groundSaveDrawStep();
    step(GROUND_STEP_SEC);
    if(saveDraw)groundDrawStepEnd=gameSec;
    else{ groundDrawStep++; groundDrawStepEnd=-Infinity; }
    advanced+=GROUND_STEP_SEC;
    if(speed!==frameSpeed||over||talking){ resetGroundSpeed(); return advanced; }
  }
  groundSampleReal+=elapsed;
  groundSampleSim+=advanced;
  groundSampleLimited||=limited;
  if(groundSampleReal>=GROUND_SPEED_SAMPLE_SEC){
    const effective=groundSampleSim/groundSampleReal;
    speedActualEl.hidden=!groundSampleLimited||effective.toFixed(1)===frameSpeed.toFixed(1);
    if(!speedActualEl.hidden)speedActualEl.textContent=`実 ${effective.toFixed(1)}×`;
    groundSampleReal=groundSampleSim=0;
    groundSampleLimited=false;
  }
  return advanced;
}
function frame(now){
  const elapsed=(now-last)/1000,rdt=Math.min(.05,elapsed); last=now; time+=rdt;
  let dt=(over||menuOpen||talking||deploying||typeof groundFlashOn!=="undefined"&&groundFlashOn)?0:rdt*speed; controls.autoRotate=menuOpen;
  // メニューの自動回転の慣性を出撃後へ持ち越さない。戦闘中の手動操作には慣性を残す。
  controls.enableDamping=!menuOpen;
  /* the debug auto mode reads the talk on by itself, a line every AUTO_TALK seconds of real time (仮) */
  if(autoMode&&talking&&!menuOpen){ if(!autoTalkAt) autoTalkAt=now; else if(now-autoTalkAt>=AUTO_TALK*1000){ autoTalkAt=now; nextTalk(); } } else autoTalkAt=0;
  // 描かないフレームは描画の時間がいらないので、計算に GROUND_FAST_STEP_BUDGET_MS まで使う
  const fastDraw=op.ground&&!menuOpen&&speed>=GROUND_FAST_DRAW_SPEED&&!over&&!talking&&!deploying;
  const minSkips=speed>=8?GROUND_FAST_DRAW_MIN_SKIPS_8X:GROUND_FAST_DRAW_MIN_SKIPS_4X;
  const groundGap=Math.min(GROUND_FAST_DRAW_MAX_MS,Math.max(GROUND_FAST_DRAW_MS,(groundDrawCost+groundStepCost)*2));
  const groundSkipping=fastDraw&&groundDrawnAt>-Infinity&&(groundSkipFrames<minSkips||now-groundDrawnAt<groundGap&&now>=groundDrawnAt);
  if(dt>0){
    if(op.ground){
      const ts=performance.now();
      dt=advanceGroundFrame(elapsed,ts+(groundSkipping?GROUND_FAST_STEP_BUDGET_MS:GROUND_FRAME_BUDGET_MS),!groundSkipping);
      groundStepCost=performance.now()-ts;
    }else step(dt);
  }
  // Three.js が描画用 UUID を作るときに戦闘側の乱数列を消費させない。
  if(op.ground&&!menuOpen){
    // 4倍以上では描く間隔をあける（上の groundGap と minSkips）。あいだのフレームは計算だけ進め、描く回に時間をまとめて渡す
    groundSkipElapsed+=elapsed;groundSkipDt+=dt;
    // 計算のあとで倍速・会話・終わりが変わったら、その場で描く
    const skip=groundSkipping&&speed>=GROUND_FAST_DRAW_SPEED&&!over&&!talking&&!deploying;
    if(skip){
      groundSkipFrames++;
    }else{
      const e=groundSkipElapsed,d=groundSkipDt;groundSkipElapsed=groundSkipDt=0;groundSkipFrames=0;
      const t=performance.now();groundWithVisualRandom(()=>drawFrame(now,e,Math.min(.1,e),d));
      const done=performance.now();groundDrawCost=done-t;groundDrawnAt=done;
    }
  }
  else{groundSkipElapsed=groundSkipDt=0;groundSkipFrames=0;groundDrawnAt=-Infinity;drawFrame(now,elapsed,rdt,dt);}
  requestAnimationFrame(frame);
}
function drawFrame(now,elapsed,rdt,dt){
  skyObj.position.copy(camera.position); starField.position.copy(camera.position);   // the far sky does not grow or shrink with the zoom
  if(skyGrow.length) growSky(clockMin(opClock())/60);   // 第6節: Februaria grows as the clock goes on (scene.js)
  // ships: the camera frame is shared by every ship's size/visibility check.
  camera.updateMatrixWorld(); _shipProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse); _shipFrustum.setFromProjectionMatrix(_shipProjection);
  shipTurretPixelScale=(H/2)/Math.tan(camera.fov*Math.PI/360);
  for(const t of [0,1,2,3]){ for(const m of turretMeshes[t].values()) m.count=0; for(const m of Object.values(shipHullMeshes[t])) m.count=0; for(const m of Object.values(shipMeshes[t])) m.count=0; for(const m of Object.values(craftMeshes[t])) m.count=0; }
  for(const f of fleets){ if(op.ground||!f.alive||f.mark==='site') continue; const hide=f.type!=='thr'&&!shown(f), lk=landK(f);
    const k=1-Math.exp(-(dt>0?dt:0)*2.5); _oq.setFromAxisAngle(up,Math.atan2(f.heading.x,f.heading.z));   // the formation turns with the heading
    for(const [si,s] of f.ships.entries()){
      if(s.base){ s.pos.copy(s.base); if(f.pit) continue; if(f.shape==='rgun'){ if(!hide) drawRgun(s,f,dt); continue; }
        groundGun(s,f); drawShip(f,s,shipMeshKey(f,f.shape||s.type),dt,si,!hide); continue; }
      _w.copy(s.off).applyQuaternion(_oq).add(f.pos); if(op.ground) _w.y=groundHeight(_w.x,_w.z)+.15; else _w.y+=Math.sin(time*.8+s.wob)*.35; if(lk>0&&s.sit) _w.lerp(s.sit,lk);
      s.pos.lerp(_w,dt>0?k:0);
      // Smoothing world positions can leave a fast fleet's hulls behind its moving flag.
      // Keep the small formation easing and bound its visible translation.
      const drift=s.pos.distanceTo(_w),offset=drift>SPACE_HULL_DRAW_DRIFT?
        spaceHullDrawOffset.subVectors(_w,s.pos).multiplyScalar(1-SPACE_HULL_DRAW_DRIFT/drift):null;
      o3.position.copy(s.pos); o3.lookAt(_v.copy(s.pos).add(f.heading)); if(lk>0) o3.quaternion.slerp(surfQ(f.land.up,f.heading),lk);
      o3.scale.setScalar(SHIP_SIZE[s.type]||f.scale); o3.updateMatrix(); drawShip(f,s,shipMeshKey(f,s.type),dt,si,!hide,offset);
    }
  }
  if(op.ground){
    const mix=!groundRealtimeVisuals&&groundDrawStepEnd===gameSec&&speed&&!over&&!talking&&!deploying?
      Math.min(1,groundStepRemainder/GROUND_STEP_SEC):1;
    groundDraw(elapsed,mix);
  }
  let trV=0;   // vertices of craft trails written this frame
  for(const w of wings){ if(!w.alive) continue;
    const t=w.state==='attack'?w.target:null, orbit=t&&t.alive&&w.pos.distanceTo(t.pos)<=w.range*.6+(t.radius||0)+3;
    const k=1-Math.exp(-(dt>0?dt:0)*(orbit?4:5)), hide=!shown(w);
    if(!w.spaceDrawPos) w.spaceDrawPos=w.pos.clone();
    if(dt>0){ w.spaceMoving=w.spaceDrawPos.distanceToSquared(w.pos)>1e-8; w.spaceDrawPos.copy(w.pos); }
    for(const s of w.ships){
      if(orbit) craftOrbit(w,s,t,_w); else { _w.copy(w.pos).add(s.off); _w.x+=Math.sin(time*1.7+s.wob)*.6; _w.y+=Math.cos(time*1.3+s.wob)*.4; }
      if(!s.hd) s.hd=w.heading.clone();
      if(dt>0){ _v.copy(s.pos); s.pos.lerp(_w,k); _v.subVectors(s.pos,_v); const d=_v.length();
        if(orbit&&w.type==='was') s.hd.lerp(_v.subVectors(t.pos,s.pos).normalize(),Math.min(1,dt*10)).normalize(); else if(orbit&&d>1e-4) s.hd.lerp(_v.multiplyScalar(1/d),Math.min(1,dt*10)).normalize(); else if(!orbit) s.hd.lerp(w.heading,Math.min(1,dt*4)).normalize(); }
      if(!s.tr){ s.tr=[]; s.trT=0; }
      if(dt>0){ s.trT+=dt; if(s.trT>=TRAIL_DT){ s.trT=0; s.tr.unshift(s.pos.clone()); if(s.tr.length>TRAIL_N) s.tr.pop(); }
        if(w.type==='was'&&!hide&&Math.random()<dt*.5) sparks.burst(_v.copy(s.hd).multiplyScalar(-.3).add(s.pos),TEAM_COL[colOf(w)],3,2,.3); }
      if(hide) continue;
      if(trV+TRAIL_N*2<=trPos.length/3){ const c=trailCol[colOf(w)][w.type]||trailCol[colOf(w)].ftr; let p=s.pos;
        for(let j=0;j<s.tr.length;j++){ const q=s.tr[j], k0=1-j/TRAIL_N, k1=1-(j+1)/TRAIL_N;
          trPos.set([p.x,p.y,p.z,q.x,q.y,q.z],trV*3); trCol.set([c.r*k0,c.g*k0,c.b*k0,c.r*k1,c.g*k1,c.b*k1],trV*3); trV+=2; p=q; } }
      const craftKey=w.type==='was'?(orbit?'wasFlyFire':(w.spaceMoving?'wasFlyMove':'wasFly')):w.type;
      const m=craftMeshes[colOf(w)][craftKey]||craftMeshes[colOf(w)].ftr; if(m.count>=CRAFT_MAX) continue;
      o3.position.copy(s.pos); o3.lookAt(_v.copy(s.pos).add(s.hd)); o3.scale.setScalar(1); o3.updateMatrix(); m.setMatrixAt(m.count++,o3.matrix);
    }
  }
  /* send the GPU only what this frame draws: the used part of the trails and of each instanced mesh; a mesh with none is hidden and
     sends nothing (2026-11-18: every frame sent all 116 space meshes, 5.6 MB, in ground battles too — about 80 ms a frame on the
     Mac's Intel GPU; docs/reports/2026-11-18-ground-weight.md) */
  trGeo.setDrawRange(0,trV); if(trV) for(const a of [trGeo.attributes.position,trGeo.attributes.color]){ a.updateRange.offset=0; a.updateRange.count=trV*3; a.needsUpdate=true; }
  for(const t of [0,1,2,3]){ for(const m of turretMeshes[t].values()) instancedSend(m); for(const m of Object.values(shipHullMeshes[t])) instancedSend(m); for(const m of Object.values(shipMeshes[t])) instancedSend(m); for(const m of Object.values(craftMeshes[t])) instancedSend(m); }
  stepParticles(rdt*(op.ground&&groundRealtimeVisuals?1:speed||1)); stepTracers(dt>0?dt:0); stepBeams(dt>0?dt:0); stepBaseFx(dt>0?dt:0);
  for(const g of gates) drawGate(g,dt>0?dt:0);   // 第5節: the gates' bands, lids and infantry (base.js)
  for(const f of fleets) if(f.pit) pitDraw(f,dt>0?dt:0);   // 第5節: the base's guns turn to their targets (base.js)
  for(const f of fleets) if(f.plume) plumeDraw(f);   // 第6節: the restoring thrusters' exhaust (base.js)
  fortressObj.rotation.y+=rdt*.04;
  if(groundWaterMaterial) groundWaterMaterial.uniforms.time.value=now/1000;
  gridMat.uniforms.uTime.value=time;
  gridMat.uniforms.uSq.value=layerMat.uniforms.uSq.value=window.WOS_OPT&&WOS_OPT.grid==='polar'?0:1;   // the grid option (prep.js)
  /* the grid follows a moving field; its squares stay put in space. A cloud the camera is inside fades so it does not cover the view */
  grid.position.set(fieldC.x,0,fieldC.z); gridMat.uniforms.uC.value.set(fieldC.x,-fieldC.z);
  for(const m of bodyZoneMats) m.uniforms.uTime.value=time;
  for(const m of debrisMats) m.uniforms.uTime.value=time;
  for(const c of clouds){ c.mat.uniforms.uTime.value=time; c.mat.uniforms.uOp.value=camera.position.distanceTo(c.c)<c.r*1.1?.25:1; }
  for(const ar of [...arrows]){
    ar.mat.uniforms.uTime.value=time;
    if(ar.life!==Infinity){ ar.age+=dt>0?dt:0; ar.mat.uniforms.uOp.value=Math.max(0,1-ar.age/ar.life); if(ar.age>=ar.life) dropArrow(ar); }
  }
  for(const f of fleets){ if(f.alive&&f.arrow&&f.order&&f.order.type==='move'&&f.order.path){ const p=f.order.path; f.arrow.mat.uniforms.uCut.value=Math.max(0,Math.min(.9,(op.ground?groundDisplayPath(f,p):p.s)/p.L)); } }
  /* an own fleet chasing its target keeps an arrow that follows the target; it goes away once the target is in range */
  for(const f of fleets){ if(!f.alive||f.team!==0||f.ally||!f.order||f.order.type!=='attack') continue;
    const t=f.order.target, chasing=t.alive&&t.seen&&(op.ground?groundEngagementRange(f,t)>0&&groundDistanceTo(f,t)>groundEngagementRange(f,t):gap(f,t)>f.range);
    if(!chasing){ if(f.arrow){ dropArrow(f.arrow); f.arrow=null; } continue; }
    const from=op.ground?groundDisplayPosition(f):f.pos,to=op.ground?groundDisplayPosition(t):t.pos;
    if(!f.arrow||f.arrow.from.distanceToSquared(from)>1||f.arrow.to.distanceToSquared(to)>1){
      dropArrow(f.arrow); f.arrow=makeArrow(from,to,TEAM_COL[0]); if(f.arrow){ f.arrow.from=from.clone(); f.arrow.to=to.clone(); } } }
  // selection visuals
  if(selected&&selected.alive){ selRing.visible=rangeRing.visible=!op.ground; const R=Math.sqrt(selected.ships.length)*1.35*selected.scale+2.5;
    selRing.position.set(selected.pos.x,selected.pos.y,selected.pos.z); selRing.scale.setScalar(R*(1+.05*Math.sin(time*4)));
    rangeRing.position.set(selected.pos.x,selected.pos.y,selected.pos.z); rangeRing.scale.setScalar(Math.max(selected.range,selected.launchR||0));
    sightRing.visible=!op.ground; sightRing.position.copy(selected.pos); sightRing.scale.setScalar(sightOf(selected)*concealOf({stl:5}));
    layer.visible=!op.ground; rangeRing.visible=!op.ground; layer.position.set(selected.pos.x,selAlt,selected.pos.z); layerMat.uniforms.uTime.value=time; }
  else selRing.visible=rangeRing.visible=sightRing.visible=layer.visible=false;
  updateStalks();

  stepCam(rdt); rotateByKeys(rdt); panCamera(rdt);
  controls.update(); syncViewFromAngle(); tutorialFrame();
  if(!menuOpen){ if(cutOn) cutTick(rdt); else if(composer&&!op.ground) composer.render(); else if(op.ground&&typeof groundLodRender==='function') groundLodRender(scene,camera); else renderer.render(scene,camera); }   // a still scene behind the talk (cut.js)

  drawFleetLabels();
  drawRoute();   // 第6節: the battleships' way down to the mine (hud.js)
  for(const s of sectors){ const p=proj(s.pos); s.el.style.visibility=p.z>1?'hidden':'visible'; s.el.style.transform=`translate(${p.x}px,${p.y}px) translate(0,-100%)`; }
  groundSetText(dateEl,dateStr()); setClockText(clockStr());
  rosterTick-=rdt; if(rosterTick<=0){rosterTick=.25; updateRoster(); updateGoal();}
}
function drawFleetLabels(){
  for(const u of units()){ if(!u.alive||!u.el) continue;
    if(op.ground&&u.embarked){groundSetStyle(u.el,'visibility','hidden');continue;}
    if(thrOff(u)){ groundSetStyle(u.el,'visibility','hidden'); continue; }   // 第6節: the thrusters' marks only from the second stage on
    const lost=!shown(u), at=lost?u.lastPos:op.ground?groundDisplayPosition(u):u.pos;
    if(lost&&(!at||gameSec-u.lostAt>LOST_MEMORY)){ groundSetStyle(u.el,'visibility','hidden'); continue; }
    if(u.el.classList.contains('lost')!==lost){ u.el.classList.toggle('lost',lost); u._sub=null; }
    const s=proj(_v.copy(at).add(_w.set(0,u.kind==='fortress'?7:4,0)));
    if(s.z>1||s.x<-60||s.x>W+60||s.y<-60||s.y>H+60){groundSetStyle(u.el,'visibility','hidden');continue;}
    groundSetStyle(u.el,'visibility','visible');
    if(u._labelX!==s.x||u._labelY!==s.y){
      u._labelX=s.x;u._labelY=s.y;u.el.style.transform=`translate(${s.x}px,${s.y}px)`;
    }
    const sub=lost?`最終確認位置　<span class="num">${Math.round(gameSec-u.lostAt)}秒前</span>`:u.kind==='fortress'?`${u.defend?'耐久':'装甲'} <span class="num">${Math.max(0,Math.ceil(100*u.hpPool/u.max))}%</span>`
      :u.type==='thr'||u.mark==='site'?`${u.restore?'狙いを戻せる　':''}耐久 <span class="num">${Math.max(0,Math.ceil(100*u.hpPool/(u.n*u.hp)))}%</span>`:subText(u);
    if(u._sub!==sub){u._sub=sub; u.el.querySelector('.flag span').innerHTML=sub;}
    if(op.ground&&groundAbsent(u)&&!u.groundApproach){groundSetStyle(u.el,'visibility','hidden');continue;}
    if(u.kind==='fleet'){ updateFleetLabel(u,lost,sub); pinchMarks(u,s,lost); const nk=nukeCarrier(u); if(u._nk!==nk){ u._nk=nk; u.el.classList.toggle('nk',nk); } }
  }
}
/* pincer marks (案 C, user decision 2026-10-10): while a fleet is pinned (sim.js pincers), a thin amber arrowhead on the side of its
   emblem each direction of fire comes from, pointing in, and its guns' multiplier (×0.8 / ×0.7) at the emblem's lower right */
const PZ_R=24, PZ_SVG='<svg viewBox="-7 -7 14 14" aria-hidden="true"><path d="M-5 -5 L5 0 L-5 5 L-2.5 0 Z"/></svg>';
function pinchMarks(u,s,lost){
  const by=!lost&&u.pinchN>=2?u.pinchBy.filter(x=>x.alive):[];
  if(!by.length){ if(u.pzEl) u.pzEl.hidden=true; return; }
  if(!u.pzEl){ u.pzEl=document.createElement('div'); u.pzEl.className='pz'; u.pzEl.innerHTML='<b class="pz-x"></b>'; u.el.appendChild(u.pzEl); }
  const P=u.pzEl; P.hidden=false;
  while(P.children.length-1<by.length){ const c=document.createElement('i'); c.className='pz-v'; c.innerHTML=PZ_SVG; P.appendChild(c); }
  for(let i=1;i<P.children.length;i++){ const c=P.children[i], x=by[i-1]; c.hidden=!x; if(!x) continue;
    const q=proj(_v.copy(x.pos).add(_w.set(0,4,0))), a=Math.atan2(q.y-s.y,q.x-s.x);
    c.style.transform=`translate(${Math.cos(a)*PZ_R}px,${Math.sin(a)*PZ_R}px) rotate(${a+Math.PI}rad)`; }
  const t='×'+u.pinch.toFixed(1); if(P.firstChild.textContent!==t) P.firstChild.textContent=t;
}
reset();
requestAnimationFrame(frame);
