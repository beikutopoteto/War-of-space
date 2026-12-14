/* War of Space battle: HUD text, selection and orders, altitude bar, camera, input.
   Classic script: top-level names are shared with the other battle/*.js files (loaded in order by index.html). */
/* ---------- HUD ---------- */
/* the operation clock starts at op.start and runs CLOCK_RATE minutes per game second; an operation fits it to its scale (op.span) or slows it (op.clockScale) */
const CLOCK_BASE=15;   // 戦闘の1秒で作戦の時計が15分進む（ユーザー決定: 2026-10-02 に前の10倍、2026-10-03 にさらに3倍）
let CLOCK_RATE=CLOCK_BASE;
/* minutes since midnight of the operation's first day, at `min` minutes after the start */
function clockMin(min){ const [h0,m0]=(op.start||'08:00').split(':').map(Number); return h0*60+m0+Math.floor(min); }
/* the operation clock at `min` minutes after the start (now, by default) */
function clockStr(min=opClock()){ const m=clockMin(min); return String(Math.floor(m/60)%24).padStart(2,'0')+':'+String(m%60).padStart(2,'0'); }
/* the date moves on when the clock passes midnight: the last number of op.date is the day */
function dateStr(){ const d=Math.floor(clockMin(opClock())/1440); return d?op.date.replace(/(\d+)$/,x=>String(+x+d).padStart(x.length,'0')):op.date; }
function setPhase(p){ phaseName=p; document.getElementById('phase').textContent=p; }
function showBrief(t,h,p){ document.getElementById('bt').textContent=t; document.getElementById('bh').textContent=h; document.getElementById('bp').textContent=p; }
/* numbers filled into a line when it is shown (第4節): {boarded} the people aboard the carrier, {remain} those left behind,
   {lost} the share of the main fleet's battle line that did not come back, in tenths (「7割」; all of it 「すべて」) */
function lostText(){ const k=Math.round(lineLost()*10); return k>=10?'すべて':`${Math.max(1,k)}割`; }
/* {player}: the player's name for the hero (options, default ミナセ. User decision 2026-11-29: the hero is called by rank, the name shows only in set places) */
function playerName(){ const n=String(window.WOS_OPT&&WOS_OPT.playerName||'').trim(); return n||'ミナセ'; }
function fillText(s){ if(!s||s.indexOf('{')<0) return s; s=s.replace(/\{player\}/g,playerName()); if(!opCarrier||!opCarrier.cs||s.indexOf('{')<0) return s; const b=opCarrier.cs.boarded||0;
  return s.replace(/\{boarded\}/g,b.toLocaleString()).replace(/\{remain\}/g,Math.max(0,(op.civil&&op.civil.pop||0)-b).toLocaleString()).replace(/\{lost\}/g,lostText); }
function logEvent(title,desc){
  desc=fillText(desc); const t=clockStr();
  const prev=document.getElementById('bh').textContent, prevT=document.getElementById('bt').textContent;
  if(prevT!=='作戦概要'){ const li=document.createElement('li'); li.innerHTML=`<b>${prevT}</b>`; li.append(prev); const log=document.getElementById('log'); log.prepend(li); while(log.children.length>3) log.lastChild.remove(); }
  showBrief(t,title,desc); flashBrief();
}

/* ---------- selection & orders ---------- */
/* the selection: one fleet, several picked with Shift, or a whole army group (g). `selected` is the one the altitude bar and rings follow */
function setSel(list,g=null){
  if(op.ground)groundClearAiming();
  list=list.filter(f=>f&&f.alive&&!(op.ground&&groundNotMine(f))); selGroup=g&&list.length?g:null; selMulti=list;
  selected=(selGroup?groupFlag(selGroup):null)||(list.includes(selected)?selected:list[0])||null;
  if(!selected) hideGhost(); if(typeof closePick==='function') closePick(); fleets.forEach(x=>x.el.classList.toggle('sel',list.includes(x)));
  if(selected){ setAlt(selected.order&&selected.order.type==='move'?selected.order.dest.y:selected.pos.y,false); }
  document.getElementById('alt').hidden=!op.ground&&!selected; if(op.ground) groundHud(); openSelectedRoster(list); updateRoster(); }
/* 地上戦の友軍（ally・ward）は選べず、命令もできない（ユーザー 2026-12-09「デバッグの仕様でなければ直す」）。クリックはその地点への命令になる */
function groundNotMine(f){ return !!f&&f.team===0&&(f.ally||f.ward); }
function select(f){ setSel(f?[f]:[]); }
/* a fleet that is lost leaves the selection */
function unselect(f){ if(selected===f||selMulti.includes(f)) setSel(selGroup?groupAlive(selGroup):selMulti,selGroup); }
/* altitude control: sets the height of the selected fleet's destination */
/* the ▲▼ buttons move to the next step of ALT_STEP from 0 (ユーザー決定 2026-10-03: 上下に15ずつ); the bar and Q/E stay free */
/* ALT_MAX: how far up or down an order may go, ±60, or op.altMax (第5節 ±90, user decision 2026-10-18); setAltMax redraws the ticks */
let selAlt=0, ALT_MAX=60; const ALT_STEP=15;
const altTrack=document.getElementById('altTrack'), altKnob=document.getElementById('altKnob'), altVal=document.getElementById('altVal');
function setAltMax(m){ ALT_MAX=m; altTrack.querySelectorAll('.tick').forEach(t=>t.remove());
  for(let v=-ALT_MAX;v<=ALT_MAX;v+=ALT_STEP){ if(!v) continue; const t=document.createElement('span'); t.className='tick'; t.style.top=(50-50*v/ALT_MAX)+'%'; altTrack.appendChild(t); }
  altTrack.setAttribute('aria-valuemin',-ALT_MAX); altTrack.setAttribute('aria-valuemax',ALT_MAX); }
setAltMax(ALT_MAX);
function setAlt(v,apply=true){
  if(op.ground) return;
  selAlt=Math.max(-ALT_MAX,Math.min(ALT_MAX,Math.round(v)))||0;
  altKnob.style.top=(50-50*selAlt/ALT_MAX)+'%'; altVal.textContent=altStr(selAlt); altTrack.setAttribute('aria-valuenow',selAlt);
  if(!apply||!selected||!selected.alive) return;
  const t=orderTargets(); if(!t.length) return;
  npcAutoPlayer(t);
  const cy=t.reduce((s,f)=>s+(f.order&&f.order.type==='move'?f.order.dest.y:f.pos.y),0)/t.length;
  t.forEach(f=>{
    if(f.order&&f.order.type==='move'){ const via=pathLeft(f.order), d=via.pop().clone(); d.y+=selAlt-cy; order(f,{type:'move',via,dest:d}); }
    else if(!f.order){ order(f,{type:'move',dest:new THREE.Vector3(f.pos.x,f.pos.y+selAlt-cy,f.pos.z)}); }
  });
}
function altFromPointer(e){ const r=altTrack.getBoundingClientRect(); setAlt(ALT_MAX*(1-2*(e.clientY-r.top)/r.height)); }
altTrack.addEventListener('pointerdown',e=>{ altTrack.setPointerCapture(e.pointerId); altFromPointer(e); });
altTrack.addEventListener('pointermove',e=>{ if(altTrack.hasPointerCapture(e.pointerId)) altFromPointer(e); });
altTrack.addEventListener('keydown',e=>{ if(e.key==='ArrowUp'){setAlt(selAlt+5);e.preventDefault();} if(e.key==='ArrowDown'){setAlt(selAlt-5);e.preventDefault();} });
/* the next step above or below: from +7, ▲ goes to +15 and ▼ to ±0 */
function stepAlt(dir){ setAlt(dir>0?(Math.floor(selAlt/ALT_STEP)+1)*ALT_STEP:(Math.ceil(selAlt/ALT_STEP)-1)*ALT_STEP); }
document.getElementById('altUp').addEventListener('click',()=>stepAlt(1));
document.getElementById('altDn').addEventListener('click',()=>stepAlt(-1));
/* WASD pans the camera across the battle plane, relative to where it is looking; Shift doubles the speed */
const panKeys=new Set();
addEventListener('keydown',e=>{ if(['KeyW','KeyA','KeyS','KeyD','ShiftLeft','ShiftRight'].includes(e.code)) panKeys.add(e.code); });
addEventListener('keyup',e=>panKeys.delete(e.code));
addEventListener('blur',()=>panKeys.clear());
const _fw=new THREE.Vector3(), _rt=new THREE.Vector3(), _mv=new THREE.Vector3();
function panCamera(dt){
  if(!panKeys.size) return;
  camera.updateMatrixWorld();
  _rt.setFromMatrixColumn(camera.matrixWorld,0); _rt.y=0;
  if(_rt.lengthSq()<1e-6){
    camera.getWorldDirection(_fw); _fw.y=0; if(_fw.lengthSq()<1e-6) _fw.set(0,0,-1); _fw.normalize();
    _rt.crossVectors(_fw,camera.up).normalize();
  }else{
    _rt.normalize();
    _fw.crossVectors(camera.up,_rt).normalize();
  }
  _mv.set(0,0,0);
  if(panKeys.has('KeyW')) _mv.add(_fw); if(panKeys.has('KeyS')) _mv.sub(_fw);
  if(panKeys.has('KeyD')) _mv.add(_rt); if(panKeys.has('KeyA')) _mv.sub(_rt);
  if(_mv.lengthSq()===0) return;
  const fast=panKeys.has('ShiftLeft')||panKeys.has('ShiftRight')?2:1;
  _mv.normalize().multiplyScalar(camera.position.distanceTo(controls.target)*.45*fast*dt);
  if(Math.hypot(controls.target.x+_mv.x-fieldC.x,controls.target.z+_mv.z-fieldC.z)>220) return;
  controls.target.add(_mv); camera.position.add(_mv);
}
addEventListener('keydown',e=>{ if(!selected||e.target===altTrack) return; if(e.key==='q'||e.key==='Q') setAlt(selAlt+5); if(e.key==='e'||e.key==='E') setAlt(selAlt-5); });
function order(f,o){
  if(op.ground&&o.type==='attack'&&!groundManualTargetAllowed(f,o.target))return;
  if(op.ground){
    if(f.embarked||!groundCommandAllowed(f,o.type))return;
    if(f.groundDrone){if(o.type==='move')groundDroneMoveOrder(f,o);return;}
    if(f.groundFrontOf&&o.groundFrontId!==f.groundFrontOf.id)groundFrontRememberVia(f);
    groundFormationOrder(f,o);groundCancelWork(f);f.groundAreaSalvo=null;
    if(!f.groundSupplyTrip?.front||f.groundSupplyTrip.front.id!==o.groundFrontId){f.groundSupplyTrip=null;f.groundGiving=null;}
    f.groundSupplyServing=null;
    if(f.groundKind==='supply'){
      if(npcIssuing&&o.type==='move')o.groundSupplyNpcMove=true;
      if(!npcIssuing)f.groundSupplyRetreat=null;
    }
    // NPC が同じ相手への攻撃を出し直したときは、引いた道と引き直しの待ちを引き継ぐ（2026-12-10。毎回0に戻して経路探索が重かった）
    if(o.type==='attack'){const prev=f.order;if(npcIssuing&&prev?.type==='attack'&&prev.target===o.target&&prev.path)o.path=prev.path;else f.groundChaseT=0;}
  }
  dropArrow(f.arrow); f.arrow=null; f.order=o; if(o.type==='attack') f.strike=o.target; /* a carrier's craft keep this target until it falls or another attack is ordered (sim.js) */
  if(o.type==='move') o.path=op.ground?(o.groundPreparedPath?.bridgeRevision===groundBridgeRevision&&o.groundPreparedPath.s===0&&Math.hypot(o.groundPreparedPath.points[0].x-f.pos.x,o.groundPreparedPath.points[0].z-f.pos.z)<1e-6?o.groundPreparedPath:groundMovePath(f.pos,[...(o.via||[]),o.dest],groundMoveKind(f),!!o.groundAdvance)):makePath(f.pos,[...(o.via||[]),o.dest]);
  if(op.ground)delete o.groundPreparedPath;
  if(o.type==='move'&&!o.path){ f.order=null; return; }
  if(op.ground&&o.type==='move') o.dest=o.path.points[o.path.points.length-1].clone();
  if(op.groundDrill)groundDrillEvent(o.type,f,o.type==='move'?o.dest:o.target);
  if(f.team===1&&!f.seen&&!(typeof revealMode!=='undefined'&&revealMode)) return;
  if(o.type==='move'&&!(op.ground&&(f.ally||o.groundAdvance&&f.team===0))) f.arrow=makeArrow(f.pos,o.dest,TEAM_COL[f.team],{curve:o.path.curve});   // 自軍の進撃は ground-plan.js の点滅する矢印
  else if(f.team===1) makeArrow(f.pos,o.target.pos,TEAM_COL[1],{life:3.5}); /* own fleets: a chase arrow that follows the target (loop.js) */
}

const ray=new THREE.Raycaster(), plane=new THREE.Plane(new THREE.Vector3(0,1,0),0);
const projectVector=new THREE.Vector3();
function proj(v){ const p=projectVector.copy(v).project(camera); return {x:(p.x+1)/2*W,y:(1-p.y)/2*H,z:p.z}; }
/* hover preview (mouse only): shows where a click would send the selected fleet, at the chosen altitude */
const ghost=new THREE.Group(); ghost.visible=false; scene.add(ghost);
const ghostRing=new THREE.Mesh(new THREE.RingGeometry(2.2,2.7,40),new THREE.MeshBasicMaterial({color:0xbfe4ff,transparent:true,opacity:.9,depthWrite:false,side:THREE.DoubleSide}));
ghostRing.rotation.x=-Math.PI/2; ghost.add(ghostRing);
const ghostFoot=new THREE.Mesh(new THREE.RingGeometry(1.2,1.5,32),new THREE.MeshBasicMaterial({color:0x7fc8ff,transparent:true,opacity:.6,depthWrite:false,side:THREE.DoubleSide}));
ghostFoot.rotation.x=-Math.PI/2; scene.add(ghostFoot); ghostFoot.visible=false;
const ghostStalkGeo=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3()]);
const ghostStalk=new THREE.Line(ghostStalkGeo,new THREE.LineDashedMaterial({color:0xbfe4ff,dashSize:1.2,gapSize:.8,transparent:true,opacity:.8})); ghostStalk.frustumCulled=false; scene.add(ghostStalk); ghostStalk.visible=false;
const cursorAlt=document.getElementById('cursorAlt');
function hideGhost(){ ghost.visible=ghostFoot.visible=ghostStalk.visible=false; cursorAlt.hidden=true; }
renderer.domElement.addEventListener('pointermove',e=>{
  if(e.pointerType==='mouse'&&!e.buttons) renderer.domElement.style.cursor=clickable(e.clientX,e.clientY)?'pointer':'';
  if(e.pointerType!=='mouse'||!selected||!selected.alive||over||e.buttons){ hideGhost(); return; }
  if(op.ground){ hideGhost();if(typeof groundPlanHover==='function'&&['deploy','plan'].includes(groundWorkAiming))groundPlanHover(groundAt(e.clientX,e.clientY));if(groundStrikeAiming&&typeof groundAreaHover==='function')groundAreaHover(groundAt(e.clientX,e.clientY));return; }
  ray.setFromCamera({x:e.clientX/W*2-1,y:-(e.clientY/H)*2+1},camera); plane.constant=-selAlt;
  const hit=new THREE.Vector3();
  if(!ray.ray.intersectPlane(plane,hit)||Math.hypot(hit.x-fieldC.x,hit.z-fieldC.z)>REACH){ hideGhost(); return; }
  ghost.position.copy(hit); ghostFoot.position.set(hit.x,.05,hit.z);
  ghostStalkGeo.setFromPoints([hit,new THREE.Vector3(hit.x,0,hit.z)]); ghostStalk.computeLineDistances();
  ghost.visible=true; ghostFoot.visible=ghostStalk.visible=Math.abs(selAlt)>.5;
  cursorAlt.hidden=false; cursorAlt.textContent='高度'+altStr(selAlt); cursorAlt.style.transform=`translate(${e.clientX+14}px,${e.clientY+10}px)`;
});
renderer.domElement.addEventListener('pointerleave',hideGhost);

/* camera views: oblique / top-down / side-on, plus F to center on the selected fleet.
   A view only sets the vertical angle (degrees above the plane); the horizontal angle stays where the player turned it */
const VIEWS=[{name:'斜め',el:24},{name:'真上',el:88},{name:'真横',el:3}];
let viewIdx=0, camAnim=null;
function flyTo(target,dir,dist){
  dist=dist??camera.position.distanceTo(controls.target);
  camAnim={t:0,fT:controls.target.clone(),tT:target.clone(),fP:camera.position.clone(),tP:target.clone().add(dir.clone().normalize().multiplyScalar(dist))};
  camAnim.fD=camAnim.fP.distanceTo(camAnim.fT); camAnim.tD=dist;
}
// 視点ボタンの自動切替（仮の角度 2026-12-06: 70°以上で真上、60°以下で斜めへ。幅を持たせて行ったり来たりを防ぐ）
const VIEW_TOPDOWN_ENTER=70, VIEW_TOPDOWN_EXIT=60;
function updateViewButtons(){
  document.querySelectorAll('#camView button').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.v===viewIdx)));
}
function syncViewFromAngle(){
  if(camAnim) return;
  const el=getAngles().el;
  let next=viewIdx;
  if(viewIdx!==1&&el>=VIEW_TOPDOWN_ENTER) next=1;
  else if(viewIdx===1&&el<=VIEW_TOPDOWN_EXIT) next=0;
  if(next!==viewIdx){ viewIdx=next; updateViewButtons(); }
}
function setView(i){ viewIdx=i; const a=getAngles();
  flyTo(controls.target,new THREE.Vector3().setFromSphericalCoords(1,THREE.MathUtils.degToRad(90-VIEWS[i].el),THREE.MathUtils.degToRad(a.az)));
  updateViewButtons(); }
function cycleView(){ tutorialEvent('view'); setView((viewIdx+1)%VIEWS.length); }
function focusSelected(){ if(!selected||!selected.alive) return; const d=camera.position.clone().sub(controls.target); flyTo(selected.pos,d,Math.min(d.length(),120)); }
/* view angle: one spring stick turns and tilts the camera; arrow keys do the same. */
const EL_MIN=-80, EL_MAX=88, _sph=new THREE.Spherical(), _off=new THREE.Vector3();
function getAngles(){ _off.subVectors(camera.position,controls.target); _sph.setFromVector3(_off); return {az:THREE.MathUtils.radToDeg(_sph.theta), el:90-THREE.MathUtils.radToDeg(_sph.phi)}; }
function setAngles(az,el){
  camAnim=null; _off.subVectors(camera.position,controls.target); _sph.setFromVector3(_off);
  if(az!=null) _sph.theta=THREE.MathUtils.degToRad(((az+540)%360)-180);
  if(el!=null) _sph.phi=THREE.MathUtils.degToRad(90-Math.max(EL_MIN,Math.min(EL_MAX,el)));
  _off.setFromSpherical(_sph); camera.position.copy(controls.target).add(_off);
}
const stick={az:0,el:0};
function bindStick(tr){
  const kn=tr.querySelector('.kn');
  const put=(x,y)=>{ const length=Math.hypot(x,y); if(length>1){ x/=length; y/=length; }
    stick.az=x; stick.el=y; kn.style.left=(50+42*x)+'%'; kn.style.top=(50+42*y)+'%'; };
  const from=e=>{ const r=tr.getBoundingClientRect(); put((e.clientX-r.left)/r.width*2-1,(e.clientY-r.top)/r.height*2-1); };
  const free=()=>{ tr.classList.remove('held'); put(0,0); };
  tr.addEventListener('pointerdown',e=>{ tr.setPointerCapture(e.pointerId); tr.classList.add('held'); from(e); });
  tr.addEventListener('pointermove',e=>{ if(tr.hasPointerCapture(e.pointerId)) from(e); });
  tr.addEventListener('pointerup',free); tr.addEventListener('pointercancel',free); tr.addEventListener('lostpointercapture',free);
}
bindStick(document.getElementById('camPad'));
const rotKeys=new Set();
addEventListener('keydown',e=>{ if(e.target===altTrack) return; if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){ rotKeys.add(e.key); e.preventDefault(); } });
addEventListener('keyup',e=>rotKeys.delete(e.key));
addEventListener('blur',()=>rotKeys.clear());
/* turns per second: arrow keys 90° around / 60° up-down; a stick pushed all the way 130° / 75° (pushing it up looks from higher) */
const dz=v=>Math.abs(v)<.08?0:v;   // a small dead zone around the middle of a stick
function rotateByKeys(dt){
  const daz=(rotKeys.has('ArrowLeft')?-90:0)+(rotKeys.has('ArrowRight')?90:0)+130*dz(stick.az),
    del=(rotKeys.has('ArrowUp')?60:0)+(rotKeys.has('ArrowDown')?-60:0)-75*dz(stick.el);
  if(!daz&&!del) return; const a=getAngles();
  setAngles(a.az+daz*dt, a.el+del*dt);
}
function stepCam(dt){
  if(!camAnim) return; camAnim.t=Math.min(1,camAnim.t+dt/.6); const k=camAnim.t*camAnim.t*(3-2*camAnim.t);
  controls.target.lerpVectors(camAnim.fT,camAnim.tT,k); camera.position.lerpVectors(camAnim.fP,camAnim.tP,k);
  _off.subVectors(camera.position,controls.target); if(_off.lengthSq()>1e-6) camera.position.copy(controls.target).add(_off.setLength(camAnim.fD+(camAnim.tD-camAnim.fD)*k));
  if(camAnim.t>=1) camAnim=null;
}
/* the view moves along with a field that follows the convoy (sim.js stepField) */
function shiftView(d){ controls.target.add(d); camera.position.add(d);
  if(camAnim){ camAnim.fT.add(d); camAnim.tT.add(d); camAnim.fP.add(d); camAnim.tP.add(d); } }
document.querySelectorAll('#camView button').forEach(b=>b.addEventListener('click',()=>{ tutorialEvent('view'); setView(+b.dataset.v); }));
addEventListener('keydown',e=>{ if(e.code==='KeyV') cycleView(); if(e.code==='KeyF') focusSelected(); });

/* what is under the pointer: the nearest visible fleet, and whether the fortress is there */
function pick(x,y){
  let best=null,bd=34;
  for(const f of fleets){ if(!f.alive||op.ground&&(f.embarked||groundAbsent(f))||!spotted(f)||f.ward||thrOff(f)) continue; const s=proj(op.ground?groundDisplayPosition(f):f.pos); const d=Math.hypot(s.x-x,s.y-y); if(d<bd){bd=d;best=f;} }
  const fs=proj(fortress.pos.clone().setY(7));
  return {best, fort:fortress.alive&&fortress.team===1&&Math.hypot(fs.x-x,fs.y-y)<46};   // our own station is not a target
}
function clickable(x,y){ if(over) return false; const {best,fort}=pick(x,y);
  return !!best&&best.team===0||!!(selected&&selected.alive&&(best||fort)); }
/* left click (or tap) selects an own fleet or gives the selected fleet an order; right click only gives orders.
   With Shift, a click on open space queues a waypoint after the ones already set */
let labelDown=null, labelEnemy=null;
function tap(x,y,cmdOnly=false,queue=false,labelTarget=null){
  if(over) return;
  if(op.ground&&!deploying&&groundWorkAiming==='patrol'){
    if(!cmdOnly){const point=groundAt(x,y,Infinity);if(point)groundAirPatrolTap(point);}
    return;
  }
  if(op.ground&&!deploying&&['dive','orbit'].includes(groundWorkAiming)){
    if(groundWorkAiming==='dive')groundDroneTap(null,labelTarget||pick(x,y).best);
    else groundDroneTap(groundAt(x,y),null);
    return;
  }
  // 味方クリックは通常の選択。搭乗・補給を明示したときだけ相手指定。
  if(op.ground&&!deploying&&!cmdOnly){
    const target=labelTarget||pick(x,y).best;
    if(target&&target.team===0&&!groundNotMine(target)){
      const list=orderTargets();
      if(!queue&&groundSupplyAiming&&groundSupplyCanGive(list.length===1?list[0]:null,target)){groundSupplyCommand(list,target);groundHud();return;}
      if(!queue&&groundWorkAiming==='board'&&(target.groundKind==='apc'||groundLandingShip(target))){groundBoardCommand(list,target);return;}
      if(queue)toggleMulti(target);else select(list.length===1&&list[0]===target?null:target);return;
    }
  }
  if(op.ground&&!deploying&&['deploy','plan'].includes(groundWorkAiming)){const p=groundAt(x,y);if(p)groundPlanTap(p);return;}
  if(op.ground&&groundSupplyAiming){const {best}=pick(x,y),target=labelTarget||best;if(target)groundSupplyCommand(orderTargets(),target);groundHud();return;}
  if(op.ground&&groundWorkAiming==='bridge'){
    const hit=groundAt(x,y);if(hit)groundBridgeCommand(orderTargets(),hit);return;
  }
  if(op.ground&&groundStrikeAiming){
    const hit=groundAt(x,y); if(hit){if(typeof groundAreaTap!=='function'||!groundAreaTap(hit,queue))groundStrikeCommand(orderTargets(),hit);} return;
  }
  const found=pick(x,y), best=labelTarget&&spotted(labelTarget)&&!labelTarget.ward?labelTarget:found.best, fort=labelTarget?false:found.fort;
  if(labelEnemy) labelEnemy.el.classList.remove('label-picked');
  labelEnemy=best&&best.team===1?best:null; if(labelEnemy) labelEnemy.el.classList.add('label-picked');
  /* the deploy step: a click on one of ours picks its army group; a click on the plane puts the selection there */
  if(deploying){ if(best&&best.team===0&&!(op.ground&&groundNotMine(best))){ if(!cmdOnly){ const g=groupOf(best); if(g) selectGroup(g); else select(best); } return; }
    const hit=groundAt(x,y); if(hit) placeAt(hit); return; }
  /* an own fleet: select it (again to let go); with Shift, add it to the selection or take it out */
  if(op.ground&&cmdOnly&&best&&best.team===0&&(best.groundKind==='apc'||groundLandingShip(best))&&orderTargets().length===1&&(groundLandingShip(best)?groundShipBoardable(orderTargets()[0]):groundBoardable(orderTargets()[0]))){groundBoardCommand(orderTargets(),best);return;}
  if(op.ground&&groundWorkAiming==='board')return;
  if(best&&best.team===0&&!(op.ground&&groundNotMine(best))){ if(cmdOnly) return; if(queue){ toggleMulti(best); return; } const t=orderTargets(); select(t.length===1&&t[0]===best?null:best); return; }
  if(selected&&selected.alive){
    const hit=groundAt(x,y);
    /* on an enemy or the fortress, a small choice: attack it, or move to this point */
    if(best&&best.team===1||fort){ openPick(x,y,best&&best.team===1?best:fortress,hit,queue); return; }
    if(hit){ groupOrder({type:'move',dest:hit,queue}); hideHint(); }
  }
}
/* the deploy step (user decision 2026-10-04): an operation fought with the player's army groups starts paused after its opening
   talk. The deploy zone (op.deployZone {pos:[x,z], r}, or a circle of DEPLOY_R around op.deploy) glows on the plane; pick an army
   group (or a fleet outside any group) and click inside the zone to put it there. 作戦開始 lets the clock run */
let deploying=false; const DEPLOY_R=60;   // 仮
const deployEl=document.getElementById('deploy');
const deployZone=new THREE.Group(); deployZone.visible=false; scene.add(deployZone);
function zoneOf(){ const Z=op.deployZone||{pos:op.deploy||[0,112],r:DEPLOY_R}; return {c:new THREE.Vector3(Z.pos[0],0,Z.pos[1]),r:Z.r}; }
function startOp(){ deploying=false; deployZone.visible=false; deployEl.hidden=true; startTalk(talkFor(op.talk&&op.talk.before),startDeploy); }
/* 2026-12-11（ユーザー決定）: 作戦を始める前の配置の場面はやめた。宇宙も地上も、会話のあとすぐ作戦データ（作戦説明）の位置から始める。
   地上の演習の「補給を置く」手順だけは groundSupplyStartDeploy を直接呼んで配置の場面を使う（battle/ground-drill.js） */
function startDeploy(){
  if(!op.ground||over) return;
  const mine=fleets.filter(f=>f.team===0&&!f.ally&&!f.ward&&f.alive&&groundMoveKind(f)!=='air'&&f.groundKind!=='sea');
  if(!mine.length) return;
  const c=new THREE.Vector3(); mine.forEach(f=>c.add(f.pos)); c.multiplyScalar(1/mine.length);
  if(!(typeof tutorialActive==="function"&&tutorialActive())) flyTo(c,new THREE.Vector3(0,1,.65),100);
}
function endDeploy(){ if(!deploying) return; deploying=false; deployZone.visible=false; deployEl.hidden=true; }
document.getElementById('deployGo').addEventListener('click',endDeploy);
/* put the selected army group (or fleet) with its flagship at p, kept inside the zone; the others keep their places around it */
function placeAt(p){
  const t=orderTargets(); if(!t.length) return false;
  if(op.ground)return groundSupplyPlace(t,p);
  const lead=selGroup?groupFlag(selGroup):t[0], Z=zoneOf(), d=new THREE.Vector3(p.x-Z.c.x,0,p.z-Z.c.z);
  if(d.length()>Z.r-4) d.setLength(Z.r-4);
  const mv=new THREE.Vector3(Z.c.x+d.x-lead.pos.x,0,Z.c.z+d.z-lead.pos.z);
  t.forEach(f=>{ f.pos.add(mv); f.post.copy(f.pos); f.order=null; f.queue=[]; f.ships.forEach(s=>s.pos.add(mv)); });
  return true;
}
/* the point under the screen position, at the altitude set on the altitude bar */
function groundAt(x,y,reach=REACH){
  ray.setFromCamera({x:x/W*2-1,y:-(y/H)*2+1},camera); const hit=new THREE.Vector3(); plane.constant=op.ground?0:-selAlt;
  return ray.ray.intersectPlane(plane,hit)&&Math.hypot(hit.x-fieldC.x,hit.z-fieldC.z)<reach?hit:null;
}
const pickEl=document.getElementById('pick'); let pickCtx=null;
function openPick(x,y,target,dest,queue){
  pickCtx={target,dest,queue};
  const attack=pickEl.querySelector('[data-pk="attack"]'),units=orderTargets(),capable=op.ground?units.filter(f=>groundManualTargetAllowed(f,target)):units;
  const unavailable=!!op.ground&&!capable.length,automatic=unavailable&&groundAirTarget(target)&&units.some(f=>groundAutoAASource(f)&&groundAARange(f)>0);
  attack.disabled=unavailable;attack.textContent=unavailable?(automatic?'対空：装備部隊が自動迎撃':'攻撃不可：対応兵器なし'):(queue?'攻撃を予約':'攻撃')+(op.ground&&capable.length<units.length?'（対応隊のみ）':'')+'：'+target.name;
  pickEl.querySelector('[data-pk="move"]').textContent=queue?'ここを経由地に予約':'ここへ移動';
  pickEl.querySelector('[data-pk="move"]').disabled=!dest;
  pickEl.hidden=false;
  const r=pickEl.getBoundingClientRect();
  pickEl.style.transform=`translate(${Math.min(x+12,W-r.width-8)}px,${Math.min(y+8,H-r.height-8)}px)`;
}
function closePick(){ pickCtx=null; pickEl.hidden=true; }
pickEl.querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{
  const c=pickCtx; closePick(); if(!c||over||!selected||!selected.alive) return;
  if(b.dataset.pk==='attack'){ if(c.target.alive) groupOrder({type:'attack',target:c.target,queue:c.queue}); }
  else if(c.dest){ groupOrder({type:'move',dest:c.dest,queue:c.queue}); hideHint(); }
}));
let down=null;
/* a click that only closes the choice does not also give an order */
renderer.domElement.addEventListener('pointerdown',e=>{ if(pickCtx&&labelEnemy){ labelEnemy.el.classList.remove('label-picked'); labelEnemy=null; } down={x:e.clientX,y:e.clientY,t:performance.now(),b:e.button,closing:!!pickCtx}; closePick();});
renderer.domElement.addEventListener('pointerup',e=>{ if(down&&!down.closing&&down.b===e.button&&(e.button===0||e.button===2)&&Math.hypot(e.clientX-down.x,e.clientY-down.y)<8&&performance.now()-down.t<450) tap(e.clientX,e.clientY,e.button===2,e.shiftKey); down=null; });
renderer.domElement.addEventListener('contextmenu',e=>e.preventDefault());
const hintEl=document.getElementById('hint'), keysEl=document.getElementById('keys');
const spaceHint=hintEl.textContent, spaceKeys=keysEl.innerHTML;
const groundHint='青い部隊をクリックで選び、地表をクリックで移動、敵をクリックして「攻撃」を選びます（右クリックでも命令できます）。Shift+クリックで経由地や攻撃を予約。「地点攻撃 [B]」で円・帯を指定。航空機の高度は左下、W.A.S. の離陸・着陸は固有命令から。R で自動交戦と命令優先を切り替え、航空機以外の対空装備は自動迎撃します。ドラッグで回転、ホイールで拡大、WASD で移動、Space で一時停止、Esc でメニュー。';
const groundKeys='<tbody>'+[
  ['選ぶ','青い部隊をクリック、1〜9、Shift+クリックでまとめて選択。部隊や旅団・大隊の見出しはもう一度クリックで解除。G で編成した部隊群を順に選択'],
  ['移動・攻撃','地表をクリックで移動。敵をクリックして「攻撃」か「ここへ移動」。右クリックでも命令。現在の高度・対応兵器で攻撃可能な隊だけに指示する'],
  ['地点攻撃 [B]','単独の陸上隊・支援機は中心と半径、海の艦・複数隊は始点・終点・幅を指定。Shiftで中間点を追加。1〜30は各隊の斉射回数。未観測地点も指定でき、爆風は味方にも当たる'],
  ['予約','Shift+クリックで経由地や攻撃を予約'],
  ['前線・進撃計画','「前線」か「進撃計画」を押し、線の両端をクリックしてから前の側をクリック。左ドラッグ（スマホは1本指）なら曲線を引ける。引くあいだの視点は右ドラッグ・ホイール・視点のスティック（スマホは2本指）'],
  ['編集・統合・削除','「編集・削除」を開く。「編集」は前線・侵攻線をクリックして引き直す。「統合」は移す隊の前線、統合先の前線の順にクリック。「削除」は線をクリックで削除、所属部隊をクリックで前線から外す'],
  ['進撃経路の編集','「編集」で隊ごとの矢印を左クリックして中間点を追加。○をドラッグで移動、Shift＋クリックかタッチ長押しで複数選択。○のクリックで削除や自動経路へのリセット。矢印の右クリックでその隊、侵攻線の右クリックで全隊をリセット'],
  ['追撃と復帰','前線を越えた敵は前へ7km・後ろへ35kmまで追う。追撃中の隊を選び、固有命令の「持ち場へ戻る」で復帰'],
  ['高度','航空機は下の命令の「高度」を押すたびに 地上→低→高 と切り替わる。飛行中の W.A.S. は「低」と「超低空」を行き来する'],
  ['W.A.S. の飛行・着陸','固有命令の「飛行」で地表すれすれの巡航に入り、「着陸」で歩きに戻る。低高度からは超低空巡航まで降りてから着陸する'],
  ['自動交戦・命令優先','R、下の命令の「自動⇄命令」（宇宙戦は左下の方針ボタン）、右下の部隊一覧（中隊のマスの三角。旅団・大隊の見出しの「全自動／全命令」で配下をまとめて）。命令優先は通常攻撃を命じた敵だけに行う。航空機以外の対空装備は発見・射程・射線を満たすと、どちらの方針でも独立して自動迎撃'],
  ['戦闘中の部隊編成','右下の一覧で Shift＋クリックして中隊を選び、「＋大隊」／「＋旅団」で編成。見出しで解散し、中隊のマスや大隊の名前をドラッグして所属を変更'],
  ['補給','補給部隊は停止中、補給が8割を切った大隊の中隊へ自動で分配。ボタンを押して味方1隊を選ぶと集中補給し、満タンで自動に戻る。補給切れでは拠点で補充して大隊へ戻る'],
  ['停止・帰投','停止で未投下の任務を解除。発射・投下済みの弾は消えない。帰投補給は未発射の命令・予約を保存し、復帰後に再開'],
  ['戻す','Ctrl+Z / Backspace、または「戻す」で一つ前の指示を取り消す。砲撃・爆撃は未発射分だけを復元し、発射済み弾・消費した補給・再装填時間は巻き戻さない'],
  ['視点','ドラッグで回転、ホイールで拡大、WASD で平行移動。十字キーか下の視点のスティックで回転、V で斜め/真上/真横'],
  ['時間','Space で一時停止・再開。停止・1×・2×・4×・6×・8×から選ぶ。[ で下げ、] で上げる。処理が追いつかないときは「実」に実際の倍速を表示'],
  ['表示','H でパネル、L で名札'],
  ['会話','クリックか Enter で次へ、Ctrl 長押しで早送り、「とばす」で最後まで。オプションでストーリーをオフにすると会話を出さない'],
  ['メニュー・取消','Esc で地点指定などの入力待ちや、選択中の補給部隊の集中補給を取消。それ以外は Esc か左上の「メニュー」で開く・閉じる']
].map(([name,text])=>`<tr><th>${name}</th><td>${text}</td></tr>`).join('')+'</tbody>';
let hintGone=false, hintTimer=null, hintFadeTimer=null;
function hideHint(){ if(hintGone) return; hintGone=true; hintEl.classList.add('gone'); hintFadeTimer=setTimeout(()=>hintEl.hidden=true,800); }
/* reset() is also used by retries and capture tools, without WOS.start(). */
function resetControlGuide(cfg){
  clearTimeout(hintTimer); clearTimeout(hintFadeTimer);
  hintEl.textContent=op.ground?groundHint:spaceHint;
  keysEl.innerHTML=op.ground?groundKeys:spaceKeys;
  hintGone=false; hintEl.hidden=!!(cfg&&cfg.tutorial); hintEl.classList.remove('gone');
  if(!hintEl.hidden) hintTimer=setTimeout(hideHint,7000);
}
/* the hint closes on its own after a few seconds, or as soon as the player touches anything */
hintEl.addEventListener('click',hideHint);
addEventListener('pointerdown',hideHint,{capture:true});

/* attack policy of the selected fleets (internally stance): 自動交戦 (engage) fires at anything in range and carriers send craft at the
   nearest foe; 命令優先 (evade) fires only on the target of an attack order, and carriers send craft only there. R toggles */
const stanceEl=document.getElementById('stance');
function setStance(v){ const t=orderTargets(); if(t.length) applyStance(t,v,selGroup?`${selGroup.name} 全軍`:null); }
/* set 自動交戦/命令優先 on a list of fleets (from the altitude panel, R, or the switches in the fleet list) */
function applyStance(t,v,label){ if(op.ground)t=t.filter(f=>!groundPermissionOnly(f)&&groundCommandAllowed(f,'stance'));if(!t.length)return; npcAutoPlayer(t);if(v==='evade') tutorialEvent('stance'); t.forEach(f=>f.stance=v); updateRoster();
  const n=label||t.map(f=>f.name).join('・');
  logEvent(v==='evade'?`${n} 命令優先`:`${n} 自動交戦`, op.ground?(v==='evade'?'通常攻撃は命じた敵だけ。航空機以外の対空装備は、発見・射程・射線を満たすと独立して自動迎撃する。':'攻撃可能な観測済みの敵と自動交戦する。航空機以外の対空装備は、通常命令を続けながら独立して自動迎撃する。'):v==='evade'?'攻撃を命じた敵だけを撃ち、母艦も命じた敵にだけ小型機を出す。':'射程内に入った敵を撃ち、母艦は近い敵に小型機を出す。'); }
/* speed sync of the army group: on, every army moving under a group order keeps to the slowest one */
function toggleSync(g){ if(!g) return; g.sync=!g.sync;
  const m=groupAlive(g);npcAutoPlayer(m);const slow=m.length?Math.min(...m.map(f=>f.speed)):null;
  m.forEach(f=>{ if(g.sync){ if(f.order&&f.order.type==='move') f.syncSpeed=slow; } else f.syncSpeed=null; });
  updateRoster();
  logEvent(g.sync?`${g.name} 速度同期`:`${g.name} 個別の速度`, g.sync?'全軍で移動するとき、最も遅い艦に速度を合わせる。':'全軍で移動するときも、各打撃群がそれぞれの速度で進む。'); }
function syncStance(){ const t=orderTargets(), v=t.length&&t.every(f=>f.stance==='evade')?'evade':'engage';
  stanceEl.querySelectorAll('button[data-st]').forEach(b=>{b.disabled=!!op.ground&&!!t.length&&t.every(f=>groundPermissionOnly(f)||!groundCommandAllowed(f,'stance'));b.setAttribute('aria-pressed',String(!b.disabled&&b.dataset.st===v));}); }
stanceEl.querySelectorAll('button[data-st]').forEach(b=>b.addEventListener('click',()=>setStance(b.dataset.st)));
stanceEl.querySelector('.undo').addEventListener('click',()=>undo());
addEventListener('keydown',e=>{ if(e.code!=='KeyR'||e.repeat||e.target.tagName==='INPUT') return; const t=orderTargets(); if(t.length) setStance(t.every(f=>f.stance==='evade')?'engage':'evade'); });
let runSpeed=1;
const speedGroup=document.getElementById('speed'),speedButtons=[...speedGroup.querySelectorAll('button')];
const groundSpeeds=speedButtons.map(b=>+b.dataset.s);
function setSpeed(s){
  if(!op.ground&&s>4)s=1;
  if(s!==speed){ tutorialEvent('speed'); resetGroundSpeed(); }
  speed=s;
  if(s>0)runSpeed=s;
  speedButtons.forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.s===s)));
}
function resetSpeedControls(){
  const ground=!!op.ground;
  resetGroundSpeed();
  speedGroup.toggleAttribute('data-ground',ground);
  for(const b of speedButtons)if(b.hasAttribute('data-ground-speed'))b.hidden=!ground;
  if(!ground&&runSpeed>4)runSpeed=1;
  setSpeed(speed);
}
speedButtons.forEach(b=>b.addEventListener('click',()=>setSpeed(+b.dataset.s)));
/* in-battle menu (Esc or the メニュー button): the battle stands still while it is open.
   続ける closes it, やり直す starts the operation again, やめる gives up (a defeat), 操作の一覧 shows the controls.
   With the debug switch on (prep.js, body.dbg-battle) it also offers an instant win or defeat */
const pauseEl=document.getElementById('pause'); let paused=false, pausedSpeed=1;
function pauseAutoDraw(){
  for(const [key,label,value] of [['auto','オートモード',autoMode],['autoReturn','自動で指揮官に戻す',npcAutoReturn],['reveal','敵を常に表示',revealMode]]){
    const b=pauseEl.querySelector('[data-pm="'+key+'"]');b.textContent=label+'：'+(value?'オン':'オフ');b.setAttribute('aria-pressed',String(value));
  }
}
function openPause(){ if(paused||over||menuOpen) return; paused=true; pausedSpeed=speed; setSpeed(0); closePick(); pauseAutoDraw(); pauseEl.hidden=false; pauseEl.querySelector('[data-pm="resume"]').focus(); }
function closePause(){ if(!paused) return; paused=false; pauseEl.hidden=true; setSpeed(pausedSpeed); }
pauseEl.querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{
  const a=b.dataset.pm;
  if(a==='auto'){autoMode=!autoMode;npcAutoToggle();window.WOS_MENU.setAuto(autoMode);pauseAutoDraw();updateRoster();}
  if(a==='autoReturn'){npcAutoReturn=!npcAutoReturn;window.WOS_MENU.setAutoReturn(npcAutoReturn);pauseAutoDraw();}
  if(a==='reveal'){revealMode=!revealMode;window.WOS_MENU.setReveal(revealMode);pauseAutoDraw();}
  if(a==='resume') closePause();
  if(a==='retry'){ closePause(); talkDone=null; endTalk(); reset(); setSpeed(1); startOp(); }
  if(a==='quit'){ closePause(); talkDone=null; endTalk(); end(false,true); }
  if(a==='dwin'||a==='dlose'){ closePause(); talkDone=null; endTalk(); end(a==='dwin'); }
  if(a==='keys'){ const k=document.getElementById('keys'); k.hidden=!k.hidden; b.setAttribute('aria-pressed',String(!k.hidden)); }
}));
pauseEl.addEventListener('pointerdown',e=>{ if(e.target===pauseEl) closePause(); });
document.getElementById('pmBtn').addEventListener('click',()=>paused?closePause():openPause());
document.getElementById('undoBtn').addEventListener('click',()=>undo());
/* while the menu is open, only Esc (to close it) reaches the battle */
addEventListener('keydown',e=>{ if(!paused) return; if(e.code==='Escape'){ e.preventDefault(); closePause(); } if(e.code!=='Tab') e.stopImmediatePropagation(); },true);
/* PC keys: Space pauses, 1–9 pick a fleet in roster order, G picks an army group (again for the next one), Esc opens the menu, Ctrl+Z or Backspace undoes the last order */
addEventListener('keydown',e=>{ if(e.target.tagName==='INPUT'||e.repeat) return;
  if(e.code==='Space'){ e.preventDefault(); if(!over) setSpeed(speed>0?0:runSpeed); return; }
  if((e.key==='['||e.key===']')&&op.ground&&!menuOpen&&!over&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
    e.preventDefault();
    const i=groundSpeeds.indexOf(speed)+(e.key===']'?1:-1);
    setSpeed(groundSpeeds[Math.max(0,Math.min(groundSpeeds.length-1,i))]);
    return;
  }
  if(e.code==='Escape'){
    if(typeof groundForceSelectedId!=='undefined'&&groundForceSelectedId){groundForceSelect(null);return;}   // 試しは hud.js の一部だけを読むので typeof で確かめる
    if(op.ground&&(groundSupplyAiming||groundWorkAiming||groundStrikeAiming)){groundClearAiming();groundHud();return;}
    if(op.ground&&orderTargets().filter(f=>f.team===0).map(groundSupplyCancelFocus).some(Boolean)){groundHud();return;}
    openPause();return;
  }
  if(e.code==='KeyB'&&op.ground&&!e.ctrlKey&&!e.metaKey&&!e.altKey){ e.preventDefault(); groundStrikeToggle(); return; }
  if(e.code==='Backspace'||e.code==='KeyZ'&&(e.ctrlKey||e.metaKey)){ e.preventDefault(); if(!over) undo(); return; }
  if(e.code==='Enter'&&talking){ e.preventDefault(); nextTalk(); return; }
  if(e.code==='KeyG'){ cycleGroup(); return; }
  const m=/^Digit([1-9])$/.exec(e.code); if(m){ const f=fleets.filter(x=>x.team===0&&!x.ward)[+m[1]-1]; if(f&&f.alive) select(f); }
});
document.getElementById('again').addEventListener('click',()=>{ reset(); startOp(); });
document.getElementById('toMenu').addEventListener('click',()=>{ document.getElementById('result').hidden=true; openMenu(); });
function openMenu(){ talkDone=null; endTalk(); menuOpen=true; document.body.classList.add('inmenu'); select(null); if(window.WOS_MENU) window.WOS_MENU.open(); }
/* entry point used by the preparation screens (prep.js) */
window.WOS={ start(cfg){
  if(cfg&&!cfg.fleets&&OPS.some(o=>o.id===cfg.op&&o.ground)&&window.WOS_MENU) cfg=window.WOS_MENU.groundConfig(cfg);
  autoMode=document.body.classList.contains('dbg-auto');   // the debug auto mode (prep.js; sim.js autoAI)
  npcAutoReturn=window.WOS_MENU?.autoReturn()!==false;
  revealMode=document.body.classList.contains('dbg-reveal');   // デバッグ「敵も常に表示」（prep.js）
  menuOpen=false; document.body.classList.remove('inmenu'); document.getElementById('menu').hidden=true;
  reset(cfg||null); setSpeed(1); startOp();
  /* the opening view: op.view {target:[x,z], dist, dir?:[x,y,z]} or the whole field (the tutorial: op.tutorialView) */
  const V=(cfg&&cfg.tutorial&&op.tutorialView)||op.view||{target:[0,24],dist:190}, D=V.dir||[.3,.4,.87];
  setView(0); flyTo(new THREE.Vector3(V.target[0],0,V.target[1]),new THREE.Vector3(...D),V.dist);
  resetControlGuide(cfg);
}, openMenu };

/* mission panel (top right, under the legend): what to do now, with a gauge.
   Escort: boarding % until the convoy sails, then how far along its route it is. Fortress: the armor left. Click to fold it */
const goalEl=document.getElementById('goal'), goalText=document.getElementById('goalText'), goalBar=document.getElementById('goalBar'),
  goalLabel=document.getElementById('goalLabel'), goalSub=document.getElementById('goalSub'), goalGates=document.getElementById('goalGates');
/* 第5節: the gates as small long octagons like the gates themselves (north up), filled from below to the shield left; the garrison's gauge */
const GOAL_OCT='9.9,2.4 14.1,2.4 18,7.2 18,16.8 14.1,21.6 9.9,21.6 6,16.8 6,7.2';
function gatesHtml(){
  const icon=(g,i)=>{ const k=Math.max(0,g.hp/g.max), c=g.sealed?'#93a3b8':k<=GATE_AMBER?'#ffb347':'#7fc8ff', top=(21.6-19.2*k).toFixed(2);
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><defs><clipPath id="gk${i}"><rect x="0" y="${top}" width="24" height="24"/></clipPath></defs>`+
      (g.sealed?`<polygon points="${GOAL_OCT}" fill="none" stroke="${c}" stroke-width="1" stroke-dasharray="2 1.6"/><path d="M8.5 7.5L15.5 16.5M15.5 7.5L8.5 16.5" stroke="${c}" stroke-width="1"/>`:
      `<polygon points="${GOAL_OCT}" fill="${c}" fill-opacity=".38" clip-path="url(#gk${i})"/><polygon points="${GOAL_OCT}" fill="none" stroke="${c}" stroke-width="1"/>`)+'</svg>'; };
  const cls=g=>g.sealed?'shut':g.hp/g.max<=GATE_AMBER?'warn':'ok', pct=g=>g.sealed?'閉鎖':Math.ceil(100*Math.max(0,g.hp/g.max))+'%';
  /* the front before each gate (stepFronts), if pressed: an amber frame and a chevron, two when falling (案 A, user decision 2026-10-21) */
  const front=g=>!over&&repelT==null&&fronts.find(F=>F.gate===g.name&&!F.closed&&F.level>0)||null,
    tip=(g,L)=>L?`${L.name}が${L.level>1?'崩れかけている':'押されている'}`:`${g.name}のシールド`,
    chev=L=>L?`<i class="pm"><svg viewBox="0 0 14 15" aria-hidden="true"><path d="M2 2L7 7L12 2"/>${L.level>1?'<path d="M2 8L7 13L12 8"/>':''}</svg></i>`:'';
  const gar=garrison?Math.max(0,garrison.hp/garrison.max):0;
  return `<div class="gr">${gates.map((g,i)=>{ const L=front(g); return `<div class="gc ${cls(g)}${L?' p'+Math.min(2,L.level):''}" title="${tip(g,L)}">${icon(g,i)}<span>${g.name.replace(/ゲート$/,'')}</span><span class="v">${pct(g)}</span>${chev(L)}</div>`; }).join('')}</div>`+
    (garrison?`<div class="gar" title="基地の中の守備隊。最後のゲートのシールドが尽きると、そばの揚陸艦が降ろす W.A.S. に削られる。0で失敗"><span>基地守備隊</span><span class="g"><i style="width:${(gar*100).toFixed(1)}%"></i></span><span class="v">${Math.ceil(gar*100)}%</span></div>`:''); }
/* 第6節 (見本の案B, user decision 2026-10-24; docs/menu.md「任務欄」. Sizes and colours 仮). The first stage (before the lure, 見本の案B of
   2026-10-28): for each screen the lure counts (op.lure.packs), a hexagon for each of its ships, filled for those still in place (within out of
   its post), N in place / all; the battleships; and a word on when the second stage comes. From the second stage on: a scale of 0–30 km under the order, red inside 15 km with
   an amber dotted line at 15: the aim now ◆ (blue) joined by a dotted line to the strike at 23:00 ○ (blue at 15 km or more, red under it); before
   the blast, a dashed ◆ where the battleships settled now would send it. A line of numbers, the restoring thrusters (east and north, three each;
   a broken one grey and dashed), the five battleships (waiting: an outline; going down: amber; settled: filled blue; sunk: grey, dashed, crossed)
   and a word on what is left to do */
const NK_BLUE='#7fc8ff', NK_AMBER='#ffb347', NK_RED='#ff6a45', NK_GREY='#7d8a9c', NK_HEX='12,2.4 20.3,7.2 20.3,16.8 12,21.6 3.7,16.8 3.7,7.2';
const nkX=km=>(8+Math.max(0,Math.min(30,km))/30*196).toFixed(1);
const nkDia=(x,c,dash)=>`<polygon points="${x},9 ${(+x+4.2).toFixed(1)},13.5 ${x},18 ${(+x-4.2).toFixed(1)},13.5" fill="${dash?'none':c}" stroke="${c}" stroke-width="1.1"${dash?' stroke-dasharray="1.6 1.2"':''}/>`;
function nukeMarks(){ const S=nuke;
  if(S.state==='wait') return S.G.flatMap((G,i)=>{ const n=bbIn(G); return [...Array(n).fill('wait'),...Array(S.nb0[i]-n).fill('sunk')]; });
  return S.bbs.map(b=>!b.f||!b.f.alive&&b.f.nukeSt!=='gone'?'sunk':b.f.nukeSt==='gone'?'landed':b.f.nukeSt==='board'?'wait':b.f.nukeSt); }
/* the fleet each mark stands for (見本の案D, user decision 2026-10-28): its unit before the crews cross over, then the battleship itself */
function nukeMarkFleet(i){ const S=nuke; if(!S) return null;
  if(S.state==='wait'){ for(const G of S.G){ const n=bbIn(G); if(i<n) return G.alive?G:null; i-=n; } return null; }
  const f=S.bbs[i]&&S.bbs[i].f; return f&&f.alive?f:null; }
/* a unit or a battleship that still carries warheads gets the mark and the amber edge on its label (見本の案A, user decision 2026-10-28; loop.js) */
const nukeCarrier=f=>!!(nuke&&f.nuke&&f.alive&&(f.nukeSt?f.nukeSt!=='gone':nuke.state==='wait'&&bbIn(f)>0));
const NK_HX='6,1 10.3,3.5 10.3,8.5 6,11 1.7,8.5 1.7,3.5';
/* the screens the lure counts: name, ships in place, ships they had */
function lureRows(){ const L=op.lure; return L.packs.map(n=>packs.find(P=>P.name===n)).filter(Boolean).map(P=>{
  let n0=0, home=0; for(const f of lureUnits(P)){ n0+=f.n; if(f.alive&&(!P.postV||f.pos.distanceTo(P.postV)<=L.out)) home+=f.ships.length; }
  return {name:P.name.replace(/守備隊$/,''), n0, home}; }); }
function nukeHtml(){
  const S=nuke, N=op.nukes, W=op.win, now=opClock(), fired=S.fireAt!=null;
  let h='';
  /* the five battleships */
  const M=nukeMarks(), bb=(m,i)=>{ const c=m==='sunk'?NK_GREY:m==='descend'?NK_AMBER:NK_BLUE, fill=m==='descend'?NK_AMBER:m==='landed'?NK_BLUE:'none';
    return `<svg class="nb${m==='sunk'||m==='landed'&&fired?'':' go'}" data-nb="${i}" viewBox="0 0 20 10" aria-hidden="true"><polygon points="1,5 5,1.5 17,1.5 19,5 17,8.5 5,8.5" fill="${fill}" fill-opacity="${m==='landed'?.75:.45}" stroke="${c}" stroke-width="1"${m==='sunk'?' stroke-dasharray="1.6 1.2"':''}/>${m==='sunk'?`<path d="M7 2.5L13 7.5M13 2.5L7 7.5" stroke="${NK_GREY}" stroke-width="1"/>`:''}</svg>`; };
  const bbRow=`<div class="nkr" title="核を積んだ戦艦（線: 待機、琥珀: 降下中、青: 着底、灰のばつ: 沈没）。押すとその戦艦へ視点が飛ぶ"><span class="nw">戦艦</span>${M.map(bb).join('')}<span class="v">${M.filter(m=>m!=='sunk').length}/${M.length}</span></div>`;
  /* the first stage: the screens drawn out, the battleships, when the second stage comes */
  if(op.lure&&!lured&&!feintAll){ const L=op.lure, hx=(on)=>`<svg class="hx" viewBox="0 0 12 12" aria-hidden="true"><polygon points="${NK_HX}" fill="${on?NK_RED:'none'}" fill-opacity=".55" stroke="${on?NK_RED:NK_GREY}" stroke-width="1.1"${on?'':' stroke-dasharray="1.6 1.2"'}/></svg>`;
    h+=lureRows().map(r=>`<div class="nkr" title="${r.name}守備隊: 持ち場（中心から${L.out}）にいる艦。陽動が引き出すと減る"><span class="nw">${r.name}</span>${Array.from({length:r.n0},(_,i)=>hx(i<r.home)).join('')}<span class="v">${r.home}/${r.n0}</span></div>`).join('');
    const rs=lureRows(), n0=rs.reduce((s,r)=>s+r.n0,0), need=Math.ceil(n0*L.share-1e-9);
    h+=bbRow+`<div class="nkw">${need}隻を剥がせば第二段階（遅くとも ${clockStr(L.at)}）</div>`;
    return h; }
  if(W.type==='shatter'){
    const live=S.state==='wait'?S.G.reduce((s,g)=>s+bbIn(g),0):S.bbs.filter(b=>b.f&&b.f.alive).length;
    if(feintAll){ const n=S.thr0-restoreLeft(); return `<div class="nkw">推進器 ${n}/${S.thr0}・${clockStr(W.due)}まで</div>`; }
    const landed=S.bbs.filter(b=>b.f&&b.f.alive&&b.f.nukeSt==='landed').length;
    return bbRow+`<div class="nkw">3隻で破砕　着底 ${landed}/${W.breakN}</div>`;
  }
  /* the scale */
  const est=fired?nukeEst(now):null, pv=fired?null:nukePreview(now), x0=nkX(0), x15=nkX(W.need), x30=nkX(30);
  let sc=`<rect x="${x0}" y="8" width="${(x15-x0).toFixed(1)}" height="11" fill="${NK_RED}" fill-opacity=".13"/><line x1="${x0}" y1="13.5" x2="${x30}" y2="13.5" stroke="#9fb3c8" stroke-opacity=".55" stroke-width="1"/>`;
  for(let k=0;k<=30;k+=5) sc+=`<line x1="${nkX(k)}" y1="${k%15?12:11}" x2="${nkX(k)}" y2="${k%15?15:16}" stroke="#9fb3c8" stroke-opacity=".7" stroke-width="1"/>`;
  sc+=`<line x1="${x15}" y1="4" x2="${x15}" y2="23" stroke="#ffd27a" stroke-width="1" stroke-dasharray="1.5 1.5"/>`;
  sc+=[0,15,30].map(k=>`<text x="${nkX(k)}" y="30" text-anchor="middle">${k}</text>`).join('');
  if(fired){ const ec=est>=W.need?NK_BLUE:NK_RED, xe=nkX(est), xp=nkX(S.km);
    sc+=`<line x1="${xe}" y1="13.5" x2="${xp}" y2="13.5" stroke="#cfe3f5" stroke-width="1" stroke-dasharray="1 2"/><circle cx="${xe}" cy="13.5" r="3.3" fill="none" stroke="${ec}" stroke-width="1.4"/>`+nkDia(xp,NK_BLUE); }
  else { if(pv.n) sc+=`<line x1="${x0}" y1="13.5" x2="${nkX(pv.km)}" y2="13.5" stroke="#cfe3f5" stroke-width="1" stroke-dasharray="1 2"/>`+nkDia(nkX(pv.km),NK_BLUE,true); sc+=nkDia(x0,NK_BLUE); }
  h+=`<svg class="nks" viewBox="0 0 212 32" aria-hidden="true">${sc}</svg>`;
  h+=`<div class="nkn">${nukeLabel()}</div>`;
  /* the restoring thrusters, east and north (the same mark as on the map, 見本の案C) */
  const T=fleets.filter(f=>f.team===1&&f.restore), live=T.filter(f=>f.alive).length;
  const thr=f=>`<svg viewBox="0 0 12 12" aria-hidden="true"><polygon points="${NK_HX}" fill="${f.alive?NK_RED:'none'}" fill-opacity=".3" stroke="${f.alive?NK_RED:NK_GREY}" stroke-width="1"${f.alive?'':' stroke-dasharray="1.6 1.2"'}/></svg>`;
  const side=w=>`<span class="nw">${w}</span>${T.filter(f=>f.name.includes(` ${w}`)).map(thr).join('')}`;
  h+=`<div class="nkr" title="戻せる推進器（東と北）。起爆のあと、1基で1時間に${N.pull} km 予想点を戻す">${side('東')}${side('北')}<span class="v">${live}/${T.length}</span></div>`;
  h+=bbRow;
  /* a word on what is left */
  let say='';
  if(fired){ if(est>=W.need) say='勝ちが決まった';
    else { let k=0; const R=restoreLeft(); while(k<R&&S.km-N.pull*(R-k-1)*Math.max(0,N.stop-now)/60<W.need) k++; say=`あと${k+1}基で勝ちが決まる`; } }
  else if(S.state==='wait') say=`移乗は ${clockStr(N.at)}`;
  else if(S.state==='board') say=`乗員が移乗中　${clockStr(S.at+N.board)} に降下`;
  else if(S.state==='descend') say=`戦艦が鉱山へ降下中（起爆の期限 ${clockStr(W.due)}）`;
  else if(S.state==='armed') say=`${clockStr(S.fuseAt)} に起爆（期限 ${clockStr(W.due)}）`;
  h+=`<div class="nkw">${say}</div>`;
  return h; }
/* the numbers under the scale (the folded panel keeps them) */
function nukeLabel(){ const S=nuke, now=opClock();
  if(op.win.type==='shatter'&&feintAll) return `推進器 ${nuke.thr0-restoreLeft()}/${nuke.thr0}・${clockStr(op.win.due)}まで`;
  if(op.lure&&!lured) return '持ち場 '+lureRows().map(r=>`${r.name} ${r.home}/${r.n0}`).join('・');
  if(op.win.type==='shatter') return `着底 ${S.landN||S.bbs.filter(b=>b.f&&b.f.alive&&b.f.nukeSt==='landed').length}/${op.win.breakN}`;
  if(S.fireAt!=null) return `予想点 ${S.km.toFixed(1)} → 23:00 に ${Math.max(0,nukeEst(now)).toFixed(1)} km`;
  const pv=nukePreview(now); return `起爆で ${pv.km.toFixed(1)} km（着底 ${pv.n}隻）`; }
/* on press, not click: the panel's html is rebuilt as the numbers change, so a click may lose its mark; the click after it does not fold the panel */
let nbPress=0;
goalEl.addEventListener('pointerdown',e=>{ const nb=e.target.closest&&e.target.closest('svg.nb.go'); if(!nb) return; nbPress=performance.now();
  const f=nukeMarkFleet(+nb.dataset.nb); if(f){ const d=camera.position.clone().sub(controls.target); flyTo(f.pos,d,Math.min(d.length(),120)); } });
goalEl.addEventListener('click',()=>{ if(performance.now()-nbPress<800) return; goalEl.classList.toggle('fold'); });
/* 目標更新中 (第6節, user decision 2026-10-28): for a moment (GOAL_FLASH ms, 仮) as the second stage begins, the panel says only that.
   Also when the goal turns to the thrusters (user decision 2026-11-04). Held while a talk is on, so it is not over before the battle goes on */
const GOAL_FLASH=1500; let goalFlashT=0, goalFlashWait=false;
function goalFlash(){ goalFlashWait=true; updateGoal(); }
/* the battleships' way down to the mine (第6節, 見本の案A, user decision 2026-10-28): a thin amber dotted line with › along it and ◎ at the mine,
   from the crossing over until the blast (sim.js nukeBoard: nuke.route). Drawn over the battle every frame (loop.js) */
const routeEl=document.createElementNS('http://www.w3.org/2000/svg','svg'); routeEl.id='nkRoute'; routeEl.setAttribute('aria-hidden','true'); labelsEl.prepend(routeEl);
const ROUTE_N=64, ROUTE_CHEV=46;
function drawRoute(){
  const S=nuke, on=!!(S&&S.route&&!over&&['board','descend','armed'].includes(S.state));
  if(!on){ if(routeEl._on){ routeEl._on=false; routeEl.innerHTML=''; } return; } routeEl._on=true;
  let d='', ch='', prev=null, acc=ROUTE_CHEV*.5;
  for(let i=0;i<=ROUTE_N;i++){ const p=proj(S.route.getPointAt(i/ROUTE_N)); if(p.z>1){ prev=null; continue; }
    if(!prev) d+=`M${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
    else { d+=`L${p.x.toFixed(1)} ${p.y.toFixed(1)}`; const dx=p.x-prev.x, dy=p.y-prev.y, L=Math.hypot(dx,dy), a=Math.atan2(dy,dx)*180/Math.PI;
      for(acc+=L;acc>=ROUTE_CHEV;acc-=ROUTE_CHEV){ const k=1-(acc-ROUTE_CHEV)/Math.max(L,1e-6), x=prev.x+dx*Math.min(1,Math.max(0,k)), y=prev.y+dy*Math.min(1,Math.max(0,k));
        if(x<-20||y<-20||x>W+20||y>H+20) continue;   // only those on the screen
        ch+=`<path d="M-2.2 -3.2L1.8 0L-2.2 3.2" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${a.toFixed(0)})"/>`; } }
    prev=p; }
  const m=proj(S.mine), ring=m.z>1?'':`<circle cx="${m.x.toFixed(1)}" cy="${m.y.toFixed(1)}" r="9" fill="none"/><circle class="dot" cx="${m.x.toFixed(1)}" cy="${m.y.toFixed(1)}" r="2.5"/><text x="${(m.x+11).toFixed(1)}" y="${(m.y+15).toFixed(1)}">鉱山</text>`;
  routeEl.innerHTML=`<path class="ln" d="${d}"/><g class="ch">${ch}</g>${ring}`; }
function updateGoal(){
  let text='', p=0, label='', subT='', mode='';
  if(op.groundDrill&&!tutorial?.skipped){const row=groundDrillRow();text=row?row.name:op.win.text;p=tutorial?.complete?1:(tutorial?.step||0)/op.tutorial.length;label=`手順 ${tutorial?.complete?op.tutorial.length:(tutorial?.step||0)+1}/${op.tutorial.length}　自軍全滅で敗北`;}
  else if(op.ground){ ({text,p,label}=groundMissionHud()); }
  else if(convoy){ const C=op.convoy, lose=op.win&&op.win.lose||convoy.n, left=convoy.alive||convoy.escaped?convoy.ships.length:0;
    if(convoy.escaped){ text='輸送船団は離脱点を越えた'; p=1; label='離脱完了'; mode='done'; }
    else if(!convoy.alive){ text='輸送船団は全滅した'; p=0; label=''; mode='fail'; }
    else if(!convoy.departed){ p=Math.min(1,opClock()/C.depart); text=C.boardText||'乗船が終わるまで、敵を輸送船団に近づけるな'; label=`乗船 ${Math.floor(p*100)}%　${clockStr(C.depart)} 出港`; mode='board'; }
    else { const pa=convoy.order&&convoy.order.path; p=pa?pa.s/pa.L:1; text=C.escortText||'輸送船団を離脱点まで守れ'; label=`${C.pointName||'離脱点'}まで ${Math.floor(p*100)}%`; mode='escort'; }
    subT=`輸送船 ${left}/${convoy.n}隻　${lose}隻失うと失敗`;
    /* a field with clouds: whether the enemy has eyes on us; the distress call */
    if(clouds.length&&!over){ const seen=fleets.filter(f=>f.team===0&&f.alive&&f.seen&&!f.rescue);
      subT+=seen.length?`\n発見されている：${seen.map(f=>f.name).join('・')}`:'\n敵に見つかっていない'; }
    if(rescue&&!over) subT+=`\n${op.rescue.fleet.name}：${rescue.done?'救助した':rescue.lost?'失われた':`救助 ${Math.floor(100*Math.min(1,rescue.prog/op.rescue.need))}%`}`; }
  else if(op.win&&op.win.type==='defend'){ const W=op.win, hp=fortress.alive?Math.max(0,fortress.hpPool/fortress.max):0;
    p=Math.min(1,evac/W.need); text=W.text||`避難が終わるまで${fortress.name}を守れ`; mode='defend';
    label=`避難 ${Math.floor(p*100)}%　完了 ${evacRate>0?clockStr(opClock()+(W.need-evac)/evacRate):'--:--'} 予定`;
    subT=`${fortress.name} 耐久 ${Math.ceil(hp*100)}%${evacRate<(W.speed||1)-.001?`　避難の速さ ${Math.round(evacRate/(W.speed||1)*100)}%`:''}`;
    /* the allied fleets: ships left, and whether one is giving ground */
    const al=fleets.filter(f=>f.ally); if(al.length) subT+='\n友軍：'+al.map(f=>`${f.name.replace(/^第\d+ | 支隊$/g,'').replace(/(残存|警備)$/,'')} ${f.alive?f.ships.length:0}/${f.n}${f.alive&&f.falling?'（後退中）':''}`).join('・'); }
  else if(op.win&&op.win.type==='repel'){ const W=op.win, k=mainSunk(), now=opClock();
    /* 第5節: sink half the enemy's main force or hold until the time; the gates and the garrison (goalGates), the batteries on the base */
    p=Math.max(W.share?Math.min(1,k/W.share):0,Math.min(1,now/W.until)); text=stageText||W.text; mode='defend';   // no share (2026-10-18): only the time
    label=W.share?`主力の撃沈 ${Math.round(k*100)}%（${Math.round(W.share*100)}%で勝利）　${clockStr(W.until)}まで`:`${clockStr(W.until)}まで`;
    const bt=fleets.filter(f=>f.ally&&f.fixed); if(bt.length) subT=`地表の砲台 ${bt.filter(f=>f.alive&&!f.silent).length}/${bt.length}`;
    const al=fleets.filter(f=>f.ally&&!f.fixed); if(al.length) subT+='\n友軍：'+al.map(f=>`${f.name.replace(/^第\d+ | (支隊|打撃群)$/g,'')} ${f.alive?f.ships.length:0}/${f.n}`).join('・'); }
  else if(op.win&&(op.win.type==='deflect'||op.win.type==='shatter')&&nuke){ text=nuke.text||stageText||op.win.text; mode='deflect'; label=nukeLabel(); }   // 第6節: the scale and the marks are in goalGates (nukeHtml)
  else if(opCarrier){ const C=op.carrier, S=opCarrier.cs, hp=opCarrier.alive?Math.max(0,opCarrier.hpPool/(opCarrier.n*opCarrier.hp)):0;
    if(!S.landed){ text=C.landText; const P=op.body.port; p=0; label=`${op.body.port.name}まで ${Math.round(Math.max(0,opCarrier.pos.distanceTo(_w.set(P.pos[0],P.alt||0,P.pos[1]))-P.r))}${portOpen()?'':'　管制 閉鎖中'}`; mode='board'; }
    else if(!S.evac){ p=0; text=C.occupyText||C.boardText; label=C.occupyLabel||'宇宙港を確保中'; mode='board'; }
    else if(!S.done){ p=(S.boarded||0)/C.people; text=C.boardText; label=`収容 ${(S.boarded||0).toLocaleString()}人（上限 ${C.people.toLocaleString()}人）`; mode='board'; }
    else { p=Math.max(0,Math.min(1,1-(opCarrier.pos.distanceTo(S.exit)-(C.exit.r||12))/Math.max(1,S.from||(S.from=opCarrier.pos.distanceTo(S.exit))))); text=C.exitText; label=`離脱点まで ${Math.floor(p*100)}%`; mode='escort'; }
    subT=`${opCarrier.name} 耐久 ${Math.ceil(hp*100)}%`;
    /* the battle line still afloat: the longer it holds, the more people get aboard (第4節) */
    if(C.line){ const line=fleets.filter(f=>f.ally&&C.line.includes(f.name)), n=line.reduce((s,f)=>s+f.n,0); subT+=`　本軍の戦艦 残り ${line.reduce((s,f)=>s+(f.alive||f.left?f.ships.length:0),0)}/${n}`; }
    if(op.civil) subT+=`　民間の被害 ${Math.round(casualties).toLocaleString()} / ${op.civil.cap.toLocaleString()}人`;
    const al=fleets.filter(f=>f.ally); if(al.length) subT+='\n本軍：'+al.map(f=>`${f.name.replace(/^第\d+ | (支隊|打撃群)$/g,'')} ${f.alive?f.ships.length:f.left?'離脱':0}${f.left?'':'/'+f.n}`).join('・'); }
  else if(chase&&!over){ const C=op.chase, g=chase.fleet;
    p=Math.max(0,Math.min(1,1-(g.pos.distanceTo(chase.exit)-(C.reach||10))/Math.max(1,chase.from-(C.reach||10))));
    text=C.text||`${g.name}の撤退を阻止せよ`; label=`近衛の離脱 ${Math.floor(p*100)}%`; mode='chase';
    subT=`${g.name} ${g.alive?g.ships.length:0}/${g.n}隻　撃破で完全勝利`; }
  else if(op.fortress){ p=fortress.alive?Math.max(0,fortress.hpPool/fortress.max):0; text=`${op.fortress.name}の装甲を0にせよ`; label=`装甲 ${Math.ceil(p*100)}%`; mode='fort'; }
  if(over) text=outcome?(perfect?'完全勝利':'任務達成'):'任務失敗';
  goalEl.hidden=!text; goalText.textContent=text; goalBar.style.width=(p*100).toFixed(1)+'%'; goalLabel.textContent=label; goalSub.textContent=subT; goalEl.dataset.mode=mode;
  if(goalFlashWait&&!talking){ goalFlashWait=false; goalFlashT=performance.now()+GOAL_FLASH; }
  const flash=!over&&performance.now()<goalFlashT; goalEl.classList.toggle('upd',flash);
  const gh=flash?'<div class="upd">目標更新中</div>':gates.length?gatesHtml():mode==='deflect'?nukeHtml():''; goalGates.hidden=!gh; if(goalGates._h!==gh){ goalGates._h=gh; goalGates.innerHTML=gh; }
  goalEl.classList.toggle('gonly',!!(gh&&op.goalGatesOnly));   // 第5節: the panel shows the gates and the garrison only (op.goalGatesOnly)
  hudTab.goal.hidden=goalEl.hidden;   // no goal, no 任務 tab
  if(typeof groundMissionUpdate==='function')groundMissionUpdate();   // 地上戦の任務欄（地形マップつき。battle/ground-mission.js）
}

/* short conversations before and after an operation: one line at a time in a small strip at the bottom; the battle waits while it shows.
   Click or Enter for the next line, hold Ctrl to fast-forward, とばす to skip */
const talkEl=document.getElementById('talk'), talkWho=document.getElementById('talkWho'), talkText=document.getElementById('talkText');
let talkQ=[], talkDone=null, talking=false;
/* a line may carry a condition as its third element: 'rescued' / '!rescued' (the distress call was answered or not in this battle),
   a flag the menu passes in (cfg.flags, e.g. 'kawasemi': the Kawasemi was rescued in 第2節), or 'ally:<name>' */
function talkFor(lines){ const flags={...(lastCfg&&lastCfg.flags||{}),rescued};
  if(over&&!outcome) flags['lost:'+(loseWhy||'army')]=true;   // 'lost:carrier' / 'lost:civil' / 'lost:army': why the battle was lost (第4節)
  for(const f of fleets||[]) if(f.ally) flags['ally:'+f.name]=f.alive;   // 'ally:<name>': that allied fleet is still afloat
  return (lines||[]).filter(l=>!l[2]||(l[2][0]==='!'?!flags[l[2].slice(1)]:flags[l[2]])); }
/* the story option (prep.js WOS_OPT, off by default) turns the conversations off; without the menu they show */
const storyOn=()=>!window.WOS_OPT||!!window.WOS_OPT.story;
/* force: 物語の設定がオフでも出す（作戦中の緊急通信の前後の一言。battle/ground-flash.js） */
function startTalk(lines,done,force){ talkQ=((force||storyOn())&&lines||[]).slice(); talkDone=done||null; if(!talkQ.length){ endTalk(); return; } talking=true; talkText.hidden=false;document.getElementById('talkSkip').textContent='とばす'; talkEl.classList.remove('tutorial-talk'); talkEl.querySelector('.ctl span').textContent='クリック・Enter で次へ／Ctrl 長押しで早送り'; talkEl.hidden=false; nextTalk(); }
/* a line with no speaker is narration; a fourth element is the still scene to show behind it (cut.js showCut) */
function nextTalk(){ const l=talkQ.shift(); if(!l){ endTalk(); return; } talkWho.textContent=l[0]; talkWho.hidden=!l[0]; talkEl.classList.toggle('narr',!l[0]); talkText.textContent=fillText(l[1]); showCut(l[3]); }
function endTalk(){ showCut(null); talkEl.hidden=true; talking=false; talkQ=[]; const d=talkDone; talkDone=null; if(d) d(); tutorialTalk(); }
talkEl.addEventListener('click',e=>{ if(talking){ if(e.target.id==='talkSkip') endTalk(); else nextTalk(); } else if(e.target.id==='talkSkip'&&tutorialActive()){ tutorial.skipped=true; tutorialRender(); } });
/* holding Ctrl fast-forwards: one line every 0.1 s until it is let go */
let talkFast=false;
addEventListener('keydown',e=>{ if(e.key==='Control') talkFast=true; });
addEventListener('keyup',e=>{ if(e.key==='Control') talkFast=false; });
addEventListener('blur',()=>{ talkFast=false; });
setInterval(()=>{ if(talking&&talkFast&&!paused) nextTalk(); },100);

/* the briefing shows its text briefly on each new event, then folds back to one line; click to pin it open.
   A 作戦概要 the player folded stays folded: a new event only lights its tab (user 2026-11-15) */
const briefEl=document.getElementById('brief'); let briefTimer=0;
function flashBrief(ms=5000){ briefEl.classList.add('fresh'); clearTimeout(briefTimer); briefTimer=setTimeout(()=>briefEl.classList.remove('fresh'),ms);
  if(briefEl.classList.contains('shut')) hudTab.brief?.classList.add('new'); }
briefEl.tabIndex=0;
function toggleBrief(){ briefEl.classList.toggle('open'); briefEl.classList.remove('fresh'); }
briefEl.addEventListener('click',toggleBrief);
briefEl.addEventListener('keydown',e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); toggleBrief(); } });
/* 任務 and 作戦概要 as two small tabs side by side at the top left (見本F2, user decision 2026-11-05): each tab folds its own
   panel under the row, so both, one or neither can be open. A folded 作戦概要 does not open on a new event; its tab lights (.new) */
const hudTab={}; document.querySelectorAll('#hudTabs [data-tab]').forEach(b=>{ const el=document.getElementById(b.dataset.tab); hudTab[b.dataset.tab]=b;
  b.addEventListener('click',()=>{ const shut=el.classList.toggle('shut'); b.setAttribute('aria-expanded',String(!shut)); if(!shut) b.classList.remove('new'); }); });
/* view toggles: H hides the panels, L hides name flags */
const vUi=document.getElementById('vUi'), vLb=document.getElementById('vLb');
function toggleUi(){ const off=document.body.classList.toggle('noui'); vUi.setAttribute('aria-pressed',String(!off)); }
function toggleLabels(){ const off=document.body.classList.toggle('nolabels'); vLb.setAttribute('aria-pressed',String(!off)); }
vUi.addEventListener('click',toggleUi); vLb.addEventListener('click',toggleLabels);
addEventListener('keydown',e=>{ if(e.target.tagName==='INPUT') return; if(e.key==='h'||e.key==='H') toggleUi(); if(e.key==='l'||e.key==='L') toggleLabels(); });

/* 兵力の欄（ユーザー承認 2026-12-08、見本3・包囲下・地図表示）: groundForces のある作戦だけ、作戦概要を開くと文と実況の代わりに
   左に地球連合・右に惑星共和国（推定）の組ごとの残り兵力を出す。見つけていない敵の組は出さず、見つけたら足す。1秒に1回 */
const GROUND_FORCE_ECH={corps:'XXX',division:'XX',brigade:'X',battalion:'II'};
const GROUND_FORCE_CLUSTER_KM=4;
let groundForceSelectedId=null, groundForceUnknownId=null, groundForceUnknownTimer=0;
let groundForceMapState={camKey:'',lastAt:-Infinity,selId:null,sig:''};
let groundForce3DGroup=null;
/* 単位: 作戦の組がどれも1万人未満なら「人」、そうでなければ「万」（ホルムズ撤退の 200〜2,400人が 0.02万 と出ないように） */
function groundForceSmall(){ const g=(typeof op!=='undefined'&&op&&op.groundForces)||[]; return g.length>0&&g.every(d=>(d.troops||0)<1e4); }
function groundForceMan(v){ const n=Math.max(0,v); return groundForceSmall()?n.toLocaleString('ja-JP')+'人':(n/1e4).toFixed(2)+'万'; }
function groundForceEnemyMan(v){
  const n=Math.max(0,v);
  if(groundForceSmall()) return n<=0?'0人':'約'+(Math.max(1,Math.round(n/100))*100).toLocaleString('ja-JP')+'人';
  if(n<=0)return '0万';
  return '約'+(+(Math.max(1,Math.round(n/1000))/10).toFixed(1))+'万';
}
function groundForceCap(v){ const n=Math.max(0,v); return groundForceSmall()?n.toLocaleString('ja-JP')+'人':(+(n/1e4).toFixed(2))+'万'; }
function groundForceKnownUnits(forceId){
  const out=[];
  if(typeof fleets==='undefined')return out;
  for(const f of fleets){
    if(typeof groundForceCountsUnit==='function'&&!groundForceCountsUnit(f,forceId))continue;
    if(f.embarked||(typeof groundAbsent==='function'&&groundAbsent(f)))continue;
    // 航空機を単線囲い・大部隊クラスタから除外し、地上部隊のみ対象にする。
    if(typeof groundForceIsLand==='function'&&!groundForceIsLand(f))continue;
    if(f.team===0){
      out.push({pos:f.pos,current:true,at:gameSec});
    }else if(typeof groundSeenBy==='function'&&groundSeenBy(0,f)){
      out.push({pos:f.pos,current:true,at:gameSec});
    }else if(f.everSeen&&f.lastSeenPos){
      out.push({pos:f.lastSeenPos,current:false,at:f.lastSeenAt});
    }
  }
  return out;
}
function groundForceClusters(units){
  const scale=typeof GROUND_SCALE==='undefined'?1:GROUND_SCALE;
  const maxD2=(GROUND_FORCE_CLUSTER_KM*scale)**2;
  const visited=new Uint8Array(units.length),clusters=[];
  for(let i=0;i<units.length;i++){
    if(visited[i])continue;
    visited[i]=1;
    const q=[i],grp=[];
    for(let qi=0;qi<q.length;qi++){
      const a=units[q[qi]];grp.push(a);
      for(let j=0;j<units.length;j++){
        if(visited[j])continue;
        const dx=a.pos.x-units[j].pos.x,dz=a.pos.z-units[j].pos.z;
        if(dx*dx+dz*dz<=maxD2){visited[j]=1;q.push(j);}
      }
    }
    clusters.push(grp);
  }
  clusters.sort((a,b)=>b.length-a.length);
  return clusters;
}
function groundForceHull2D(pts,pad=38){
  const samples=[];
  const N=12;
  for(const p of pts){
    for(let k=0;k<N;k++){
      const a=k*Math.PI*2/N;
      samples.push([p.x+pad*Math.cos(a),p.y+pad*Math.sin(a)]);
    }
  }
  samples.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const cross=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
  const lower=[];
  for(const p of samples){while(lower.length>1&&cross(lower[lower.length-2],lower[lower.length-1],p)<=0)lower.pop();lower.push(p);}
  const upper=[];
  for(let i=samples.length-1;i>=0;i--){const p=samples[i];while(upper.length>1&&cross(upper[upper.length-2],upper[upper.length-1],p)<=0)upper.pop();upper.push(p);}
  lower.pop();upper.pop();
  return lower.concat(upper);
}
function groundForceSelect(forceId){
  if(!forceId||groundForceSelectedId===forceId){
    groundForceSelectedId=null;
    groundStrengthUpdate();
    groundForceMapDraw(true);
    return;
  }
  const units=groundForceKnownUnits(forceId);
  if(!units.length){
    groundForceUnknownId=forceId;
    clearTimeout(groundForceUnknownTimer);
    groundForceUnknownTimer=setTimeout(()=>{groundForceUnknownId=null;groundStrengthUpdate();},2000);
    groundStrengthUpdate();
    return;
  }
  groundForceUnknownId=null;
  clearTimeout(groundForceUnknownTimer);
  groundForceSelectedId=forceId;
  const clusters=groundForceClusters(units);
  const main=clusters[0];
  let sx=0,sy=0,sz=0;
  for(const u of main){sx+=u.pos.x;sy+=(u.pos.y||0);sz+=u.pos.z;}
  const center=new THREE.Vector3(sx/main.length,sy/main.length,sz/main.length);
  const d=camera.position.clone().sub(controls.target);
  flyTo(center,d);
  groundStrengthUpdate();
  groundForceMapDraw(true);
}
function groundForceClear3D(){
  if(!groundForce3DGroup)return;
  groundForce3DGroup.parent?.remove(groundForce3DGroup);
  groundForce3DGroup.traverse(o=>{o.geometry?.dispose?.();o.material?.dispose?.();});
  groundForce3DGroup=null;
}
/* 3D地表追従の閉ループ（XZ凸包を細分化して groundSurfaceHeight に張り付ける）。 */
function groundForceTerrainLoop(hullXZ,colorHex,dashed,opacity,lift=.32){
  const pts=[],step=(typeof GROUND_SCALE==='undefined'?1:GROUND_SCALE)*.45;
  const surf=(x,z)=>typeof groundSurfaceHeight==='function'?groundSurfaceHeight(x,z):0;
  for(let i=0;i<hullXZ.length;i++){
    const a=hullXZ[i],b=hullXZ[(i+1)%hullXZ.length];
    const len=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.max(1,Math.ceil(len/step));
    for(let k=0;k<n;k++){
      const t=k/n,x=a[0]+(b[0]-a[0])*t,z=a[1]+(b[1]-a[1])*t;
      pts.push(new THREE.Vector3(x,surf(x,z)+lift,z));
    }
  }
  if(pts.length<3)return null;
  const geo=new THREE.BufferGeometry().setFromPoints(pts);
  const mat=dashed
    ?new THREE.LineDashedMaterial({color:colorHex,transparent:true,opacity,dashSize:1.2,gapSize:.8,depthWrite:false})
    :new THREE.LineBasicMaterial({color:colorHex,transparent:true,opacity,depthWrite:false});
  const loop=new THREE.LineLoop(geo,mat);
  if(dashed)loop.computeLineDistances();
  loop.renderOrder=7;
  return loop;
}
function groundForceTerrainRing(cx,cz,radius,colorHex,dashed,opacity,lift=.24){
  const pts=[],N=32,surf=(x,z)=>typeof groundSurfaceHeight==='function'?groundSurfaceHeight(x,z):0;
  for(let i=0;i<N;i++){
    const a=i/N*Math.PI*2,x=cx+Math.cos(a)*radius,z=cz+Math.sin(a)*radius;
    pts.push(new THREE.Vector3(x,surf(x,z)+lift,z));
  }
  const geo=new THREE.BufferGeometry().setFromPoints(pts);
  const mat=dashed
    ?new THREE.LineDashedMaterial({color:colorHex,transparent:true,opacity,dashSize:.55,gapSize:.4,depthWrite:false})
    :new THREE.LineBasicMaterial({color:colorHex,transparent:true,opacity,depthWrite:false});
  const loop=new THREE.LineLoop(geo,mat);
  if(dashed)loop.computeLineDistances();
  loop.renderOrder=7;
  return loop;
}
function groundForceMapReset(){
  groundForceSelectedId=null;groundForceUnknownId=null;clearTimeout(groundForceUnknownTimer);
  groundForceMapState={camKey:'',lastAt:-Infinity,selId:null,sig:''};
  groundForceClear3D();
  const svg=document.getElementById('groundForceMap'),lbl=document.getElementById('groundForceLabel');
  if(svg){svg.innerHTML='';svg.setAttribute('hidden','');}
  if(lbl){lbl.textContent='';lbl.setAttribute('hidden','');}
}
function groundForceMapDraw(force=false){
  const svg=document.getElementById('groundForceMap'),lbl=document.getElementById('groundForceLabel');
  if(!svg||!lbl)return;
  const on=!!(typeof op!=='undefined'&&op&&op.ground&&op.groundForces&&typeof groundForceStatus==='function'&&typeof camera!=='undefined'&&camera&&typeof controls!=='undefined'&&controls);
  if(!on){groundForceClear3D();svg.setAttribute('hidden','');lbl.setAttribute('hidden','');return;}
  const camKey=`${camera.position.x.toFixed(2)},${camera.position.y.toFixed(2)},${camera.position.z.toFixed(2)}|${controls.target.x.toFixed(2)},${controls.target.y.toFixed(2)},${controls.target.z.toFixed(2)}|${W}x${H}`;
  const now=typeof performance!=='undefined'?performance.now():Date.now();
  if(!force&&camKey===groundForceMapState.camKey&&groundForceSelectedId===groundForceMapState.selId&&now-groundForceMapState.lastAt<500)return;
  const list=groundForceStatus();
  const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const scale=typeof GROUND_SCALE==='undefined'?1:GROUND_SCALE;
  const parts=[];
  let labelData=null;
  // 3D地表ラインの更新判定用シグネチャ（位置や選択・包囲状態が変わったときだけ3Dメッシュを再構築）。
  const activeRows=[],sigParts=[groundForceSelectedId||''];
  for(const r of list){
    if(r.team===1&&!r.seen)continue;
    const isSel=r.id===groundForceSelectedId,isPocket=!!r.inPocketKnown;
    if(!isSel&&!isPocket)continue;
    const units=groundForceKnownUnits(r.id);
    const fhqSite=r.forwardHqKnownSiteId&&typeof groundSites!=='undefined'?groundSites.find(s=>s.id===r.forwardHqKnownSiteId):null;
    if(!units.length&&!fhqSite)continue;
    activeRows.push({r,isSel,isPocket,units,fhqSite});
    sigParts.push(`${r.id}:${isPocket?1:0}:${r.forwardHqKnownSiteId||''}:${units.map(u=>Math.round(u.pos.x)+','+Math.round(u.pos.z)).join(';')}`);
  }
  const sig=sigParts.join('|');
  const rebuild3D=force||sig!==groundForceMapState.sig||!groundForce3DGroup;
  groundForceMapState={camKey,lastAt:now,selId:groundForceSelectedId,sig};

  if(rebuild3D){
    groundForceClear3D();
    if(activeRows.length&&typeof groundVisuals!=='undefined'&&groundVisuals&&typeof THREE!=='undefined'){
      groundForce3DGroup=new THREE.Group();
      groundForce3DGroup.userData.groundObject='groundForceOverlay';
      for(const {r,isSel,isPocket,units,fhqSite} of activeRows){
        const colorHex=isPocket?0xf2b84b:(r.team===0?0x8fe8c0:0xff6a45);
        const opacity=isSel?.92:.62;
        const clusters=units.length?groundForceClusters(units):[];
        const pad=scale*.95;
        for(const grp of clusters){
          const ptsXZ=grp.map(u=>({x:u.pos.x,y:u.pos.z}));
          const hullXZ=groundForceHull2D(ptsXZ,pad);
          const loop=groundForceTerrainLoop(hullXZ,colorHex,isPocket,opacity,.32);
          if(loop)groundForce3DGroup.add(loop);
          if(isSel){
            for(const u of grp){
              const ring=groundForceTerrainRing(u.pos.x,u.pos.z,scale*.34,colorHex,!u.current,u.current?.85:.58,.24);
              if(ring)groundForce3DGroup.add(ring);
            }
          }
        }
        // 前線指揮所拠点の地表に二重リングで強調（包囲下は黄色破線、選択時は実線）。
        if(fhqSite?.pos){
          const rSite=(fhqSite.captureRadius||scale*1.1)+scale*.22;
          const hqRing=groundForceTerrainRing(fhqSite.pos.x,fhqSite.pos.z,rSite,colorHex,isPocket,isSel?.95:.75,.36);
          if(hqRing)groundForce3DGroup.add(hqRing);
        }
      }
      groundVisuals.add(groundForce3DGroup);
    }
  }

  // 画面上のテキスト注釈（選択中の軍団名ラベル・最終確認時刻のみをSVG/DOMで表示。2D円は描かない）。
  for(const {r,isSel,isPocket,units,fhqSite} of activeRows){
    if(!isSel)continue;
    const color=isPocket?'#f2b84b':(r.team===0?'#8fe8c0':'#ff6a45');
    const clusters=units.length?groundForceClusters(units):[];
    const anchorPts=[];
    for(const grp of clusters){
      for(const u of grp){
        const p=proj(u.pos);
        if(p.z>=-1&&p.z<=1){
          anchorPts.push(p);
          if(!u.current){
            const atMin=Math.max(0,(u.at??0)-(typeof clockHeld==='number'?clockHeld:0))*CLOCK_RATE;
            parts.push(`<text x="${p.x.toFixed(1)}" y="${(p.y+20).toFixed(1)}" class="gf-seen" fill="${color}">最終確認 ${esc(clockStr(atMin))}</text>`);
          }
        }
      }
    }
    if(!anchorPts.length&&fhqSite?.pos){
      const p=proj(fhqSite.pos);
      if(p.z>=-1&&p.z<=1)anchorPts.push(p);
    }
    if(anchorPts.length){
      let minX=Infinity,maxX=-Infinity,minY=Infinity;
      for(const p of anchorPts){if(p.x<minX)minX=p.x;if(p.x>maxX)maxX=p.x;if(p.y<minY)minY=p.y;}
      const eTxt=GROUND_FORCE_ECH[r.echelon]?GROUND_FORCE_ECH[r.echelon]+' ':'';
      const hqTxt=r.forwardHqKnownSiteId?` [${r.forwardHqKnownSiteId}]`:'';
      const pkTxt=isPocket?(r.team===1?' 包囲下（推定）':' 包囲下'):'';
      const numTxt=r.team===0?groundForceMan(r.left):groundForceEnemyMan(r.left);
      labelData={x:(minX+maxX)/2,y:Math.max(24,minY-26),color,text:`${eTxt}${r.name}${hqTxt}${pkTxt} ${numTxt}`};
    }
  }
  const html=parts.join('');
  if(parts.length){
    svg.removeAttribute('hidden');
    if(svg._html!==html){svg.innerHTML=html;svg._html=html;}
  }else{
    svg.setAttribute('hidden','');
    if(svg._html){svg.innerHTML='';svg._html='';}
  }
  if(labelData){
    lbl.removeAttribute('hidden');
    lbl.textContent=labelData.text;
    lbl.style.left=labelData.x.toFixed(1)+'px';
    lbl.style.top=labelData.y.toFixed(1)+'px';
    lbl.style.color=labelData.color;
    lbl.style.borderColor=labelData.color;
  }else{
    lbl.setAttribute('hidden','');
  }
}
function groundStrengthToggle(team){
  const btn=document.getElementById(team===0?'tbSideEa':'tbSideEn');
  const drop=document.getElementById(team===0?'tbListEa':'tbListEn');
  if(!btn||!drop)return;
  const open=drop.hidden;
  drop.hidden=!open;
  btn.setAttribute('aria-expanded',String(open));
  if(open)groundStrengthUpdate();
}
document.getElementById('tbSideEa')?.addEventListener('click',()=>groundStrengthToggle(0));
document.getElementById('tbSideEn')?.addEventListener('click',()=>groundStrengthToggle(1));
['tbListEa','tbListEn'].forEach(id=>{
  document.getElementById(id)?.addEventListener('click',e=>{
    const row=e.target.closest('.r[data-force]');
    if(!row)return;
    e.stopPropagation();
    groundForceSelect(row.dataset.force);
  });
});
function groundStrengthUpdate(){
  const on=!!(typeof op!=='undefined'&&op&&op.ground&&op.groundForces&&typeof groundForceStatus==='function');
  document.body.classList.toggle('hasStr',on);
  const dropEa=document.getElementById('tbListEa'), dropEn=document.getElementById('tbListEn');
  const sideEa=document.getElementById('tbSideEa'), sideEn=document.getElementById('tbSideEn');
  if(!on){
    if(sideEa){ sideEa.hidden=true; sideEa.setAttribute('aria-expanded','false'); }
    if(sideEn){ sideEn.hidden=true; sideEn.setAttribute('aria-expanded','false'); }
    if(dropEa)dropEa.hidden=true;
    if(dropEn)dropEn.hidden=true;
    return;
  }
  if(sideEa)sideEa.hidden=false;
  if(sideEn)sideEn.hidden=false;
  const list=groundForceStatus();
  const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const buildSide=(team,title)=>{
    const rows=list.filter(r=>r.team===team&&(team===0||r.seen));
    const total=rows.reduce((a,r)=>a+Math.max(0,r.left),0);
    const cap=rows.reduce((a,r)=>a+Math.max(0,r.troops||0),0);
    const pct=cap>0?Math.max(0,Math.min(100,Math.round(total/cap*100))):0;
    const totTxt=team===0?groundForceMan(total):(rows.length?groundForceEnemyMan(total):'不明');
    const renderRow=r=>{
      const left=Math.max(0,r.left), rPct=r.troops>0?Math.round(left/r.troops*100):0;
      const isPk=!!r.inPocketKnown, isRt=!!r.retreating, isSel=r.id===groundForceSelectedId, isUnk=r.id===groundForceUnknownId;
      const pkTag=isPk?'<span class="pk">包囲</span>':'';
      const hqTag=r.forwardHqKnownSiteId?`<span class="e">[${esc(r.forwardHqKnownSiteId)}]</span>`:'';
      const rtTag=isRt?'<span class="rt">撤退</span>':'';
      const valTxt=team===0?groundForceMan(left):groundForceEnemyMan(left);
      return `<div class="r${isSel?' sel':''}${isPk?' pk-on':''}" data-force="${esc(r.id)}" title="${esc(r.name)}"><span class="n"><span class="e">${GROUND_FORCE_ECH[r.echelon]||''}</span>${esc(r.name)}${hqTag}${pkTag}${rtTag}</span><span class="v">${valTxt}<small>/${groundForceCap(r.troops)}</small></span><span class="bar"><i style="width:${rPct}%"></i></span>${isUnk?'<span class="unk">位置不明</span>':''}</div>`;
    };
    let bodyHtml='<div class="tb-empty">未確認</div>';
    if(rows.length){
      const cols=[];
      for(let i=0;i<rows.length;i+=7)cols.push(rows.slice(i,i+7));
      bodyHtml='<div class="tb-cols">'+cols.map(c=>`<div class="tb-col">${c.map(renderRow).join('')}</div>`).join('')+'</div>';
    }
    const html=`<div class="sd ${team===0?'ea':'en'}"><div class="sh"><span>${title}</span><span class="tot">${totTxt}</span></div>${bodyHtml}</div>`;
    return {totTxt,pct,html};
  };
  const ea=buildSide(0,'地球連合'), en=buildSide(1,'惑星共和国');
  const numEa=document.getElementById('tbNumEa'), numEn=document.getElementById('tbNumEn');
  const fillEa=document.getElementById('tbFillEa'), fillEn=document.getElementById('tbFillEn');
  if(numEa&&numEa.textContent!==ea.totTxt)numEa.textContent=ea.totTxt;
  if(numEn&&numEn.textContent!==en.totTxt)numEn.textContent=en.totTxt;
  if(fillEa)fillEa.style.width=ea.pct+'%';
  if(fillEn)fillEn.style.width=en.pct+'%';
  if(dropEa&&dropEa._html!==ea.html){ dropEa.innerHTML=ea.html; dropEa._html=ea.html; }
  if(dropEn&&dropEn._html!==en.html){ dropEn.innerHTML=en.html; dropEn._html=en.html; }
}
setInterval(groundStrengthUpdate,1000);
