/* 確定SVGをそのまま使用し、命令・アクセシビリティ・展開状態を保つ。 */
function commandIconCases(){

   reset({op:'baikonur',fleets:OPS.find(o=>o.id==='baikonur').quick});setSpeed(0);if(talking)endTalk();endDeploy();
   const buttons=[...document.querySelectorAll('[data-command-icon]')];
   const identical=buttons.every(b=>{const doc=new DOMParser().parseFromString(WOS_COMMAND_ICONS[b.dataset.commandIcon].svg,'text/html');return b.firstElementChild.isEqualNode(doc.body.firstElementChild);});
   const b=document.getElementById('groundBoard');
   const title=b.title;
   const troop=fleets.find(f=>f.team===0&&f.groundKind==='infantry');select(troop);
   b.click();const board=groundWorkAiming==='board';b.click();
   const noMoveHold=!document.getElementById('groundMove')&&!document.getElementById('groundHold');
   const dest=troop.pos.clone().add(new THREE.Vector3(1,0,0));groupOrder({type:'move',dest});
   const moveOrdered=troop.order?.type==='move';
   groundHoldCommand();const hold=!troop.order&&troop.queue.length===0;
   const modes=[()=>{groundWorkAiming='board';},()=>{groundWorkAiming='bridge';},()=>{groundStrikeAiming=true;},()=>{groundSupplyAiming=true;}];
   const cleared=modes.every(arm=>{arm();select(troop);return !groundWorkAiming&&!groundStrikeAiming&&!groundSupplyAiming;});
   const carrier=fleets.find(f=>f.team===0&&f.groundKind==='apc');
   select(troop);tap(0,0,false,false,carrier);
   const friendSelect=selected===carrier&&!troop.order;
   select(troop);tap(0,0,true,false,carrier);
   const directBoard=troop.order?.type==='board'&&troop.order.target===carrier;
   groundCancelWork(troop);groundClearOrders(troop);
   select(troop);document.getElementById('groundBoard').click();
   dispatchEvent(new KeyboardEvent('keydown',{code:'Escape',bubbles:true}));
   const cancelled=!groundWorkAiming&&!groundStrikeAiming&&!groundSupplyAiming&&!paused;
   // 搭乗ボタンは今乗れる相手がいる中隊だけ（戦車は岸の揚陸艦がいないので出ない）。押すと乗れる輸送車を緑に光らせる（2026-11-14）
   const tank=fleets.find(f=>f.team===0&&f.groundKind==='vehicle'),shipAtCoast=fleets.some(c=>groundLandingShip(c)&&groundCoastCells(c,'vehicle').length);
   select(tank);groundHud();const tankHidden=!shipAtCoast&&document.getElementById('groundBoard').hidden;
   select(troop);groundHud();const troopShown=!document.getElementById('groundBoard').hidden;
   document.getElementById('groundBoard').click();groundDraw();
   const lit=groundBoardTargets(troop).includes(carrier)&&carrier.el.classList.contains('board-target')&&carrier.groundSelection.visible&&!tank.el.classList.contains('board-target');
   dispatchEvent(new KeyboardEvent('keydown',{code:'Escape',bubbles:true}));groundDraw();
   const unlit=!carrier.el.classList.contains('board-target')&&!carrier.groundSelection.visible;
   const base=groundUnitSpec(op.quick[0]);
   const extras=['artillery','engineer','supply','apc'].map((kind,i)=>makeFleet(0,{...base,name:'確認用'+kind,groundKind:kind,pos:[-60+i*3,0,30]}));
   fleets.push(...extras);extras.forEach(f=>f.band='ground');setSel([troop,...extras]);
   const expand=document.getElementById('groundCommandExpand');expand.click();
   const expanded=expand.getAttribute('aria-expanded')==='true'&&getComputedStyle(expand.firstElementChild).transform==='matrix(-1, 0, 0, -1, 0, 0)';
   expand.click();const collapsed=expand.getAttribute('aria-expanded')==='false'&&getComputedStyle(expand.firstElementChild).transform==='none';
   select(extras[0]);camAnim=null;controls.target.copy(extras[0].pos);camera.position.copy(extras[0].pos).add(new THREE.Vector3(0,65,80));camera.lookAt(controls.target);controls.update();groundDraw();renderer.render(scene,camera);
   const svg=document.querySelector('#groundStrike svg'),r=svg.getBoundingClientRect();
   const shared=['deploy','plan'].every(id=>!document.querySelector(`[data-command-icon="${id}"]`).disabled)&&document.getElementById('groundExecute').disabled;
   const left=!!document.querySelector('#groundView button')&&!document.getElementById('groundAlt').hidden;
   // 視点ボタンの角度自動切替と真上付近のWASD（地上戦）
   setAngles(45,24);controls.update();syncViewFromAngle();
   const vOblique=document.getElementById('cv0').getAttribute('aria-pressed')==='true';
   setAngles(45,75);controls.update();syncViewFromAngle();
   const vTop=document.getElementById('cv1').getAttribute('aria-pressed')==='true';
   setAngles(45,65);controls.update();syncViewFromAngle();
   const vHold=document.getElementById('cv1').getAttribute('aria-pressed')==='true';
   setAngles(45,88);controls.update();
   const t0=controls.target.clone(), upScreen=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,1).setY(0).normalize();
   const rightScreen=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,0).setY(0).normalize();
   panKeys.clear();panKeys.add('KeyW');panCamera(.2);const dw=controls.target.clone().sub(t0).normalize();
   const t1=controls.target.clone();panKeys.clear();panKeys.add('KeyD');panCamera(.2);const dd=controls.target.clone().sub(t1).normalize();
   panKeys.clear();
   const vWasd=dw.dot(upScreen)>.99&&dd.dot(rightScreen)>.99;
   setAngles(45,55);controls.update();syncViewFromAngle();
   const vBack=document.getElementById('cv0').getAttribute('aria-pressed')==='true';
   const viewAuto=vOblique&&vTop&&vHold&&vWasd&&vBack;
   return {directBoard,cleared,friendSelect,cancelled,tankHidden,troopShown,lit,unlit,buttonSize:[document.getElementById('groundDeploy').getBoundingClientRect().width,document.getElementById('groundDeploy').getBoundingClientRect().height],identical,board,noMoveHold,moveOrdered,hold,expanded,collapsed,shared,left,viewAuto,ratio:r.width/r.height,size:[r.width,r.height],title,bar:!document.getElementById('groundCommandBar').hidden};

}
async function checkCommandIcons(page,check){
 const r=await page.evaluate(commandIconCases);
 for(const k of ['directBoard','cleared','friendSelect','cancelled','tankHidden','troopShown','lit','unlit','identical','board','noMoveHold','moveOrdered','hold','expanded','collapsed','shared','left','viewAuto','bar'])check(r[k],'命令アイコン: '+k);
 check(r.ratio===1.6&&r.size.join(',')==='36,22.5','命令アイコン: 実寸36×22.5・縦横比維持');
 check(r.title==='輸送車に乗車・岸の揚陸艦に乗艦','命令アイコン: 既存titleを保持');
}
module.exports={commandIconCases,checkCommandIcons};
