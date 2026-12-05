/* Nodeのみ。頭の規範と段取りを固定状況で確認。既存規範の数値は変更しない。 */
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {npcCommander,npcThink}=require('../battle/npc-core.js');
const box={window:{}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../data/npc-doctrines.js'),'utf8'),box);const N=box.window.WOS_DATA.npc;
function fixture(){
  return {time:0,zones:[['A',0,0,'own','own'],['B',10,0,'own'],['C',20,0,'foe'],['D',20,12,'foe'],['F',30,0,'foe','foe']].map(([id,x,z,owner,base])=>({id,x,z,r:2,owner,known:owner,seen:true,base,goal:id==='F',final:id==='F'})),
    links:[['A','B'],['B','C'],['B','D'],['C','F'],['D','F']].map(([a,b])=>({a,b,len:10})),
    units:Array.from({length:20},(_,i)=>({id:'u'+i,role:i%3===0?'shock':'line',power:1,x:10,z:0,speed:.3,canHold:i%3!==0,health:1,morale:1,supply:1,free:true})),
    contacts:[{id:'e1',x:20,z:0,power:1,age:0},{id:'e2',x:20,z:12,power:1,age:0}],goal:{type:'seize'}};
}
const commander=(doctrine='mars',level='standard',side='foe',seed=1)=>npcCommander({team:0,side,doctrine:N.doctrines[doctrine],level:N.levels[level],seed});
// 既存の確認は styles なしを維持し、型ありの確認だけ明示的に渡す。
const styled=(doctrine='earth')=>npcCommander({team:0,doctrine:N.doctrines[doctrine],level:N.levels.standard,styles:N.styles,seed:1});
function defenseFixture(){
 const s=fixture();
 s.zones=[['A',0,0,'own','own'],['B',10,0,'own'],['E',20,0,'own'],['D',20,12,'own'],['C',30,0,'foe'],['F',30,12,'foe','foe']]
  .map(([id,x,z,owner,base])=>({id,x,z,r:2,owner,known:owner,seen:true,base}));
 s.links=[['A','B'],['B','E'],['B','D'],['E','C'],['D','F'],['C','F']].map(([a,b])=>({a,b,len:10}));
 s.units.forEach((u,i)=>Object.assign(u,{role:'line',canHold:true,x:i<10?20:10,z:i<5?12:0}));
 s.contacts=[];s.goal={type:'hold'};return s;
}
function counterFixture(){
 const p=N.power.ground;
 const unit=(id,kind,x,extra)=>({id,role:N.roles.ground[kind],power:p[kind],x,z:0,speed:.375,canPair:true,...extra});
 return {time:0,captureGroup:2,goal:{type:'hold',zones:['B']},links:[{a:'A',b:'B',len:12}],
   zones:['A','B'].map((id,i)=>({id,x:12*i,z:0,r:2,owner:'own',seen:true,base:i===0?'own':null})),
   units:[unit('heavy','heavyInfantry',0,{antiArmor:true,canHold:false}),unit('inf','infantry',5,{canHold:true})],
   contacts:[{id:'e1',x:0,z:0,power:p.infantry,age:0},{id:'e2',x:12,z:0,power:p.vehicle,age:0,armor:true}]};
}
const main=p=>p.tasks.find(k=>k.type==='seize');
const holds=p=>p.tasks.filter(k=>k.type==='hold');
const count=(p,type)=>p.tasks.filter(k=>k.type===type).reduce((n,k)=>n+k.units.length,0);
function nodeChecks(){
 const rows=[],test=(name,fn)=>{try{fn();rows.push({name,ok:true});}catch(e){rows.push({name,ok:false,detail:e.message});}};
 const guards=p=>Object.fromEntries(holds(p).map(k=>[k.zone,k.units.map(u=>u.id)]));
 const counterOff=c=>{c.D={...c.D,counterBias:0};return c;};
 test('戦車のいるBを重強化歩兵、歩兵だけのAを強化歩兵が守る',()=>{
  assert.deepEqual(guards(npcThink(styled(),counterFixture())),{A:['inf'],B:['heavy']});
 });
 test('後ろの守りにいた重強化歩兵は任務の継続より戦車の守りを優先',()=>{
  const c=styled(),s=counterFixture(),tank=s.contacts[1];
  s.contacts=[{...tank,armor:false}];
  assert.deepEqual(guards(npcThink(c,s)),{A:['heavy'],B:['inf']});
  s.time=3;s.contacts=[tank];
  assert.equal(c.unit.get('heavy').task,'hold:A');
  assert.deepEqual(guards(npcThink(c,s)),{A:['inf'],B:['heavy']});
 });
 test('予備の重強化歩兵も戦車の来る守りへ入る',()=>{
  const c=styled(),s=counterFixture(),tank=s.contacts[1];
  s.contacts=[];s.units[0].x=4;s.units[1].x=0;
  npcThink(c,s);assert.match(c.unit.get('heavy').task,/^reserve:/);
  s.time=3;s.contacts=[tank];assert.deepEqual(guards(npcThink(c,s)),{A:['inf'],B:['heavy']});
 });
 test('歩兵だけ、または戦車の接触記録が期限切れなら従来と同じ割り当て',()=>{
  for(const values of [{armor:false,power:N.power.ground.infantry},{age:N.levels.standard.memory}]){
   const s=counterFixture();Object.assign(s.contacts[1],values);
   assert.deepEqual(npcThink(styled(),structuredClone(s)),npcThink(counterOff(styled()),structuredClone(s)));
  }
 });
 test('力の比で攻撃・防御・遅滞が変わる',()=>{
  const post=power=>{const s=fixture();s.contacts.forEach(e=>e.power=power);return npcThink(commander(),s).posture;};
  assert.equal(post(1),'attack');assert.equal(post(15),'defend');assert.equal(post(50),'delay');
 });
 test('姿勢の境目の幅と反応遅れで往復しない',()=>{
  const c=commander(),s=fixture();assert.equal(npcThink(c,s).posture,'attack');
  for(let t=3;t<=90;t+=3){s.time=t;s.contacts.forEach(e=>e.power=t%2?9:10);assert.equal(npcThink(c,s).posture,'attack');}
  s.contacts.forEach(e=>e.power=15);s.time=100;assert.equal(npcThink(c,s).posture,'attack');s.time=106;assert.equal(npcThink(c,s).posture,'defend');
 });
 test('攻撃中の本営警報は反応時間で守りに切り替え、解除まで攻め任務を作らない',()=>{
  const c=styled('mars'),s=fixture();
  c.L={...c.L,error:0};
  s.units[0].x=0;
  assert.equal(npcThink(c,s).posture,'attack');
  const intruder={id:'home-threat',x:0,z:0,power:c.D.alarm,age:0};
  s.contacts.push(intruder);s.time=1;
  assert.equal(npcThink(c,s).posture,'attack');
  assert.equal(c.alarmAt,1);
  intruder.power=c.D.alarm*.75;
  s.time=1+c.L.react-1;
  assert.equal(npcThink(c,s).posture,'attack');
  s.time++;
  const defending=npcThink(c,s);
  assert(s.time<c.D.commit);
  assert.equal(defending.posture,'defend');
  assert(defending.tasks.some(k=>k.type==='hold'&&k.zone==='A'));
  assert(!defending.tasks.some(k=>['seize','fix','cut'].includes(k.type)));
  assert(c.log.some(l=>l.what==='posture:defend'&&l.why==='本営に脅威'));
  s.time+=c.D.commit;intruder.power=c.D.alarm*.5;
  assert.equal(npcThink(c,s).posture,'defend');
  assert.equal(c.alarmAt,1);
  intruder.power=c.D.alarm*.49;s.time++;
  assert.equal(npcThink(c,s).posture,'defend');
  assert.equal(c.alarmAt,null);
  s.time+=c.L.react;
  assert.equal(npcThink(c,s).posture,'attack');
 });
 test('偵察姿勢も本営の脅威で守りに移る。退避・守備・期限切れの遅滞は作戦の意図を優先する',()=>{
  for(const type of ['seize','withdraw','hold','delay']){
   const c=styled('mars'),s=fixture();
   s.zones.filter(z=>z.owner==='foe').forEach(z=>{z.owner=null;z.seen=false;});
   s.units[0].x=0;
   assert.equal(npcThink(c,s).posture,'probe');
   s.goal={type,until:0};s.contacts.push({id:'alarm',x:0,z:0,power:2,age:0});s.time=1;
   npcThink(c,s);s.time+=c.L.react;
   assert.equal(npcThink(c,s).posture,type==='seize'?'defend':'probe');
   assert.equal(c.alarmAt,type==='seize'?1:null);
   if(type==='withdraw'){s.time=c.D.commit;assert.equal(npcThink(c,s).posture,'delay');}
  }
 });
 test('主攻は集結→前進→突入、集結率未満では待つ',()=>{
  const c=commander(),s=fixture();s.units.forEach(u=>{u.x=-10;});let p=npcThink(c,s);assert.equal(main(p).stage,'assemble');
  const k=main(p),from=s.zones.find(z=>z.id===k.from),target=s.zones.find(z=>z.id===k.zone),ids=k.units.filter(x=>x.as==='main').map(x=>x.id);
  const group=s.units.filter(u=>ids.includes(u.id));const gathered=Math.ceil(group.length*c.D.massing);
  group.slice(0,gathered-1).forEach(u=>{u.x=from.x;u.z=from.z;});s.time=3;p=npcThink(c,s);assert.equal(main(p).stage,'assemble');
  group.forEach(u=>{u.x=from.x;u.z=from.z;});s.time=6;p=npcThink(c,s);assert.equal(main(p).stage,'advance');
  for(const x of main(p).units){const u=s.units.find(u=>u.id===x.id);u.x=target.x;u.z=target.z;}s.time=9;p=npcThink(c,s);assert.equal(main(p).stage,'assault');
  assert.deepEqual(c.log.filter(l=>l.what.startsWith('seize:')).map(l=>l.what),['seize:assemble','seize:advance','seize:assault']);
 });
 test('assembleMaxまでは進まず、超過時に前進する',()=>{
  const c=commander(),s=fixture();s.units.forEach(u=>u.x=-30);assert.equal(main(npcThink(c,s)).stage,'assemble');
  s.time=c.D.assembleMax;assert.equal(main(npcThink(c,s)).stage,'assemble');s.time++;assert.equal(main(npcThink(c,s)).stage,'advance');
 });
 test('前進中は損耗・敵の力・交戦中を理由に中止も突入もしない',()=>{
  const c=commander(),s=fixture();let k=main(npcThink(c,s));const st=c.tasks.get(k.key);st.power0=1000;
  s.units.forEach(u=>u.engaged=true);s.contacts.forEach(e=>e.power=5);s.time=3;
  k=main(npcThink(c,s));assert.equal(k.stage,'advance');assert(!c.log.some(l=>l.what==='seize:abort'));
 });
 test('r×2.5以内の主攻の力がmassing未満なら待ち、そろうと突入する',()=>{
  const c=commander(),s=fixture();s.units.forEach((u,i)=>u.power=i%2?1:2);
  let k=main(npcThink(c,s));assert.equal(k.stage,'advance');const z=s.zones.find(z=>z.id===k.zone);
  const group=k.units.filter(x=>x.as==='main').map(x=>s.units.find(u=>u.id===x.id));
  const total=group.reduce((n,u)=>n+u.power,0);let arrived=0;
  group[0].x=z.x-z.r*1.5;group[0].z=z.z;arrived+=group[0].power;
  s.time=3;assert.equal(main(npcThink(c,s)).stage,'advance');
  // 支援の到着は主攻の集結率に足さない。
  s.units.filter(u=>!group.includes(u)).forEach(u=>{u.x=z.x;u.z=z.z;});
  for(const u of group.slice(1)){
   if((arrived+u.power)/total>=c.D.massing)break;
   u.x=z.x-z.r*2.5;u.z=z.z;arrived+=u.power;
  }
  s.time=6;assert.equal(main(npcThink(c,s)).stage,'advance');
  for(const u of group){u.x=z.x-z.r*2.5-.001;u.z=z.z;}
  s.time=9;assert.equal(main(npcThink(c,s)).stage,'advance');
  arrived=0;for(const u of group){u.x=z.x-z.r*2.5;arrived+=u.power;if(arrived/total>=c.D.massing)break;}
  s.time=12;assert.equal(main(npcThink(c,s)).stage,'assault');
 });
 test('前進の打ち切りは最初の到着からassembleMax/2秒を超えてから',()=>{
  const c=commander(),s=fixture(),k=main(npcThink(c,s)),z=s.zones.find(z=>z.id===k.zone);
  s.time=c.D.assembleMax*2;assert.equal(main(npcThink(c,s)).stage,'advance');
  const u=s.units.find(u=>u.id===k.units.find(x=>x.as==='main').id);u.x=z.x-z.r*2.5;u.z=z.z;
  s.time++;const at=s.time;assert.equal(main(npcThink(c,s)).stage,'advance');
  s.time=at+c.D.assembleMax/2;assert.equal(main(npcThink(c,s)).stage,'advance');
  s.time+=.001;assert.equal(main(npcThink(c,s)).stage,'assault');
 });
 test('memoryを過ぎた敵の数は力の比に残り、拠点の脅威には残らない',()=>{
  const c=commander(),s=fixture();s.contacts=[{id:'old',x:0,z:0,power:24,age:c.L.memory+1}];
  const p=npcThink(c,s),seen=npcThink(commander(),{...structuredClone(s),contacts:[{...s.contacts[0],age:0}]});
  assert.equal(p.foe,seen.foe);assert.equal(p.ratio,seen.ratio);assert.equal(p.posture,'defend');
  const empty=npcThink(commander(),{...structuredClone(s),goal:{type:'hold'},contacts:[]});
  const guard=p.tasks.find(k=>k.type==='hold'&&k.zone==='A');
  assert.equal(guard.stage,'wait');assert.equal(guard.units.length,empty.tasks.find(k=>k.type==='hold'&&k.zone==='A').units.length);
  assert.equal(seen.tasks.find(k=>k.type==='hold'&&k.zone==='A').stage,'defend');
 });
 test('守りの姿勢でも隣の薄い中立拠点を余力で取り、余力なしでは出さない',()=>{
  const s=fixture();s.goal={type:'hold'};s.zones.find(z=>z.id==='C').owner='none';s.zones.find(z=>z.id==='C').known='none';s.contacts=[];s.zones=s.zones.filter(z=>z.id!=='D');s.links=s.links.filter(l=>l.a!=='D'&&l.b!=='D');
  const p=npcThink(commander(),s);assert.equal(p.posture,'defend');assert.equal(main(p).zone,'C');assert.equal(main(p).why,'空いた所を取る');
  const remembered=commander();s.contacts=[{id:'forgotten-position',x:20,z:0,power:24,age:remembered.L.memory+1}];const stale=npcThink(remembered,s);assert.equal(stale.posture,'defend');assert.equal(main(stale).zone,'C');assert.equal(main(stale).units.length,main(p).units.length);
  const poor=fixture();poor.goal={type:'hold'};poor.zones.find(z=>z.id==='C').owner='none';poor.contacts=[];poor.units=poor.units.slice(0,1);
  const q=npcThink(commander(),poor);assert.equal(q.posture,'defend');assert(!main(q));
 });
 test('拠点を取れる唯一の隊は本営守備でなく主攻に入る',()=>{
  const c=commander(),s=fixture();s.units.forEach((u,i)=>u.canHold=i===0);const p=npcThink(c,s);
  assert(main(p).units.some(x=>x.id==='u0'&&x.as==='main'));assert(!p.tasks.filter(k=>k.type==='hold').some(k=>k.units.some(x=>x.id==='u0')));
 });
 function pairFixture(){
  const s=fixture();s.captureGroup=2;s.contacts=[];
  s.units.forEach(u=>Object.assign(u,{role:'strike',canHold:false,canPair:false}));
  return s;
 }
 function replacedAssault(canHold=false){
  const c=commander(),s=pairFixture();s.units.slice(0,2).forEach(u=>Object.assign(u,{role:'shock',canPair:true}));
  let k=main(npcThink(c,s));const z=s.zones.find(z=>z.id===k.zone);
  s.units.slice(0,2).forEach(u=>Object.assign(u,{x:z.x,z:z.z}));
  s.time=3;k=main(npcThink(c,s));assert.equal(k.stage,'assault');
  assert.deepEqual(c.tasks.get(k.key).assaultIds,['u0','u1']);
  c.tasks.get(k.key).power0=7;c.tasks.get(k.key).arriveAt=-100;
  // 元の主力を外し、目標付近と遠方の隊へ入れ替える。ほかの隊は占領資格なし。
  s.units=s.units.filter(u=>!['u0','u1'].includes(u.id));
  const near={...s.units[0],id:'near',role:'shock',canPair:true,canHold,x:z.x-z.r*2.5,z:z.z},
    far={...near,id:'far',canHold:false,x:-20};
  s.units.push(near,far);s.time=6;return {c,s,k,z,near,far};
 }
 test('突入中に主力が替わり近くの1隊で占領できなければ前進へ戻り、到着か待機期限で再突入する',()=>{
  for(const arrival of [true,false]){
   const {c,s,k,z,far}=replacedAssault();
   let p=main(npcThink(c,s)),st=c.tasks.get(k.key);
   assert.equal(p.stage,'advance');assert.equal(st.since,6);assert.equal(st.arriveAt,6);assert.equal(st.power0,7);
   assert.deepEqual(st.assaultIds,['u0','u1']);
   assert(c.log.some(l=>l.what==='seize:regroup'&&l.zone===k.zone&&l.why==='主力が替わったので集まり直す'));
   if(arrival){Object.assign(far,{x:z.x,z:z.z});s.time=9;}
   else {
    s.time=6+c.D.assembleMax/2;assert.equal(main(npcThink(c,s)).stage,'advance');
    s.time+=.001;
   }
   p=main(npcThink(c,s));st=c.tasks.get(k.key);assert.equal(p.stage,'assault');
   assert.equal(st.power0,2);assert.equal(st.since,s.time);assert.deepEqual(st.assaultIds,['near','far']);
   assert.equal(c.log.filter(l=>l.what==='seize:regroup').length,1);
  }
 });
 test('替わった主力の近くにcanHoldの隊がいれば突入を保ち、主力の記録だけ更新する',()=>{
  const {c,s,k}=replacedAssault(true),p=main(npcThink(c,s)),st=c.tasks.get(k.key);
  assert(p.units.some(x=>x.as==='main'&&x.id==='near'));assert.equal(p.stage,'assault');
  assert.deepEqual(st.assaultIds,p.units.filter(x=>x.as==='main').map(x=>x.id));
  assert.equal(st.power0,7);assert.equal(st.since,3);assert(!c.log.some(l=>l.what==='seize:regroup'));
 });
 test('歩兵がなくても戦車2隊を主攻の主力に確保する',()=>{
  const s=pairFixture();s.units.slice(0,2).forEach(u=>Object.assign(u,{role:'shock',canPair:true}));
  const p=npcThink(commander(),s);
  assert.deepEqual(main(p).units.filter(x=>x.as==='main').map(x=>x.id).sort(),['u0','u1']);
 });
 test('戦車1隊だけなら主攻を落とし予備などへ戻す',()=>{
  const s=pairFixture();Object.assign(s.units[0],{role:'shock',canPair:true});
  const p=npcThink(commander(),s);assert(!main(p));assert.equal(p.main,null);
  assert(p.tasks.some(k=>!['seize','cut'].includes(k.type)&&k.units.some(x=>x.id==='u0')));
 });
 test('歩兵がいれば2隊より優先して歩兵1隊を主攻に確保する',()=>{
  const s=pairFixture();Object.assign(s.units[0],{role:'line',canHold:true,canPair:true});
  s.units.slice(1,3).forEach(u=>Object.assign(u,{role:'fires',canPair:true}));
  const k=main(npcThink(commander(),s));assert.deepEqual(k.units.filter(x=>x.as==='main'),[{id:'u0',as:'main'}]);
 });
 test('随伴は攻めの任務の最寄りの主力を選び、担当任務を維持し、攻めがなければ守りの主力に付く',()=>{
  const s=fixture();s.captureGroup=2;
  s.units.forEach((u,i)=>Object.assign(u,{role:'shock',canHold:i===0,canPair:true}));
  Object.assign(s.units[1],{role:'line',x:0});
  const apc={...s.units[0],id:'apc',role:N.roles.ground.apc,power:N.power.ground.apc,canHold:false};
  s.units.push(apc,{...apc,id:'apc2',x:6});
  const c=commander(),attached=(p,id)=>p.tasks.find(k=>k.units.some(x=>x.id===id&&x.as==='escort'));
  const p=npcThink(c,s),attack=attached(p,'apc'),guard=attached(p,'apc2');
  assert.equal(attack?.key,main(p).key,'離れた歩兵より最寄りの戦車に付く');
  // 攻めの任務があれば、守り（本営の守備など）の近い歩兵より攻めに付く（ユーザー 2026-11-19「戦車の随伴や歩兵の随伴」）
  assert(guard&&['seize','fix','cut'].includes(guard.type),'守りの歩兵が近くても攻めの任務に付く');
  apc.x=0;s.time=3;
  assert.equal(attached(npcThink(c,s),'apc')?.key,attack.key,'近い任務ができても現在の随伴を続ける');
  s.units.filter(u=>u.role==='shock').forEach(u=>{u.role='fires';});s.time=6;
  const left=attached(npcThink(c,s),'apc');
  assert(left?.type==='hold'&&left.units.some(x=>x.id==='u1'&&x.as==='main'),'攻めに随伴の相手がいなくなれば、守りの歩兵に付く');
  s.units.filter(u=>u.role==='line').forEach(u=>{u.role='fires';});s.time=9;
  assert(npcThink(c,s).tasks.some(k=>k.type==='reserve'&&k.units.some(x=>x.id==='apc')),'随伴の相手がどこにもいなければ予備へ');
 });
 test('2隊の確保は近い非武装支援より武装のある隊を優先する',()=>{
  const s=pairFixture();s.units.slice(0,2).forEach(u=>Object.assign(u,{role:'support',canPair:true}));
  s.units.slice(2,4).forEach(u=>Object.assign(u,{role:'fires',canPair:true,x:-20}));
  const k=main(npcThink(commander(),s));assert.deepEqual(k.units.filter(x=>x.as==='main').map(x=>x.id).sort(),['u2','u3']);
 });
 test('武装のない2隊でも確保し、captureGroupの指定数を使う',()=>{
  for(const group of [2,3]){
   const s=pairFixture();s.captureGroup=group;s.units.slice(0,group).forEach(u=>Object.assign(u,{role:'support',canPair:true}));
   const k=main(npcThink(commander(),s));assert.equal(k.units.filter(x=>x.as==='main').length,group);
  }
 });
 test('占領資格が足りなくなった継続主攻も解除する',()=>{
  const c=commander(),s=pairFixture();s.units.slice(0,2).forEach(u=>Object.assign(u,{role:'shock',canPair:true}));
  const k=main(npcThink(c,s));assert(k);s.time=3;s.units=s.units.filter(u=>u.id!=='u1');
  const p=npcThink(c,s);assert(!main(p));assert.equal(p.main,null);assert(!c.tasks.has(k.key));
 });
 test('遮断も含めて占領可能な主力が不足する攻め任務は残さない',()=>{
  const s=fixture();s.captureGroup=2;s.units.forEach(u=>Object.assign(u,{canHold:false,canPair:true}));
  s.zones.push({id:'E',x:25,z:0,r:2,owner:'foe',known:'foe',seen:true});
  s.links=s.links.filter(l=>!(l.a==='C'&&l.b==='F'));s.links.push({a:'C',b:'E',len:10},{a:'E',b:'F',len:10});
  const p=npcThink(commander('mars','hard'),s);assert(p.tasks.some(k=>k.type==='cut'));
  for(const k of p.tasks.filter(k=>['seize','cut'].includes(k.type)))assert(k.units.filter(x=>x.as==='main').length>=2);
  s.time=3;s.units.forEach(u=>u.canPair=false);
  assert(!npcThink(commander('mars','hard'),s).tasks.some(k=>['seize','cut'].includes(k.type)));
 });
 test('captureGroupのない宇宙の割り当てはcanPairに影響されない',()=>{
  const s=fixture(),p=npcThink(commander(),structuredClone(s));s.units.forEach(u=>u.canPair=true);
  assert.deepEqual(npcThink(commander(),s),p);
 });
 function assault(){
  const c=commander(),s=fixture();let k=main(npcThink(c,s));const z=s.zones.find(z=>z.id===k.zone);
  for(const x of k.units.filter(x=>x.as==='main')){const u=s.units.find(u=>u.id===x.id);u.x=z.x;u.z=z.z;}
  s.time=3;k=main(npcThink(c,s));assert.equal(k.stage,'assault');return {c,s,k};
 }
 test('突入からcommit秒までは中止せず、その後の損耗で中止する',()=>{
  const {c,s,k}=assault();c.tasks.get(k.key).power0=1000;
  s.time=3+c.D.commit-.01;assert.equal(main(npcThink(c,s)).stage,'assault');assert(!c.log.some(l=>l.what==='seize:abort'));
  s.time=3+c.D.commit;npcThink(c,s);assert(c.log.some(l=>l.what==='seize:abort'&&l.zone===k.zone));assert.equal(c.zone.get(k.zone).failAt,s.time);
 });
 test('中止した拠点にはretry中、主攻・助攻・遮断を出さない',()=>{
  const {c,s,k}=assault();c.tasks.get(k.key).power0=1000;s.time=3+c.D.commit;npcThink(c,s);const failedAt=s.time;
  for(const t of [failedAt+.01,failedAt+c.D.retry/2,failedAt+c.D.retry-.01]){s.time=t;const p=npcThink(c,s);assert(!p.tasks.some(t=>['seize','fix','cut'].includes(t.type)&&t.zone===k.zone));}
 });
 test('失敗拠点を通る道しかない方向にはretry中に攻めない',()=>{
  const c=commander('earth'),s=fixture();s.links=s.links.filter(l=>l.a!=='D'&&l.b!=='D');s.zones=s.zones.filter(z=>z.id!=='D');s.contacts=s.contacts.slice(0,1);
  npcThink(c,s);c.zone.get('C').failAt=0;s.time=3;const p=npcThink(c,s);assert(!p.tasks.some(k=>['seize','fix','cut'].includes(k.type)));
 });
 test('助攻も拘束に入ってからcommit秒までは中止しない',()=>{
  const c=commander(),s=fixture();let k=npcThink(c,s).tasks.find(k=>k.type==='fix');assert(k);const z=s.zones.find(z=>z.id===k.zone);
  for(const x of k.units){const u=s.units.find(u=>u.id===x.id);u.x=z.x;u.z=z.z;}
  s.time=3;k=npcThink(c,s).tasks.find(k=>k.type==='fix');assert.equal(k.stage,'pin');c.tasks.get(k.key).power0=1000;
  s.time=3+c.D.commit-.01;npcThink(c,s);assert(!c.log.some(l=>l.what==='fix:abort'));
  s.time=3+c.D.commit;npcThink(c,s);assert(c.log.some(l=>l.what==='fix:abort'&&l.zone===k.zone));
 });
 test('主攻・助攻・遮断それぞれの候補を失敗記録で除外する',()=>{
  for(const type of ['seize','fix','cut']){
    const c=commander('mars','hard'),s=fixture();s.zones.push({id:'E',x:25,z:0,r:2,owner:'foe',known:'foe',seen:true});
    s.links=s.links.filter(l=>!(l.a==='C'&&l.b==='F'));s.links.push({a:'C',b:'E',len:10},{a:'E',b:'F',len:10});
    const before=npcThink(c,s),k=before.tasks.find(k=>k.type===type);assert(k,'失敗前に'+type+'の候補がある');
    c.zone.get(k.zone).failAt=0;s.time=3;const after=npcThink(c,s);
    assert(!after.tasks.some(t=>['seize','fix','cut'].includes(t.type)&&t.zone===k.zone));
  }
 });
 test('本営の脅威で守備が増え前線の隊が戻る',()=>{
  const c=commander(),s=fixture(),p=npcThink(c,s),before=p.tasks.find(k=>k.type==='hold'&&k.zone==='A').units.length;
  s.time=3;s.contacts=[{id:'raid',x:0,z:0,power:10,age:0}];const hold=npcThink(c,s).tasks.find(k=>k.type==='hold'&&k.zone==='A');
  assert(hold.units.length>before);assert(hold.units.some(x=>!p.tasks.find(k=>k.type==='hold'&&k.zone==='A').units.some(y=>y.id===x.id)));
 });
 test('owner:nullでは既知の所有を使い、隠れた所有変化を使わない',()=>{
  const c=commander(),s=fixture();s.zones.find(z=>z.id==='C').owner=null;s.zones.find(z=>z.id==='C').seen=false;npcThink(c,s);assert.equal(c.zone.get('C').owner,'foe');
  const z=s.zones.find(z=>z.id==='C');z.owner='none';z.seen=true;s.time=3;npcThink(c,s);assert.equal(c.zone.get('C').owner,'none');z.owner=null;z.seen=false;z.known='foe';s.time=6;npcThink(c,s);assert.equal(c.zone.get('C').owner,'none');
 });
 test('友軍はfinalを狙わずlead.frontを越えない',()=>{
  const c=commander('mars','hard','ally'),s=fixture();s.lead={front:'C'};
  for(let t=0;t<120;t+=3){s.time=t;const p=npcThink(c,s);for(const k of p.tasks.filter(k=>['seize','fix','cut'].includes(k.type))){assert.notEqual(k.zone,'F');assert(c.graph.dist('A',k.zone)<=c.graph.dist('A','C'));}}
 });
 // 友軍が先導（プレイヤーの隊）に合わせる動き。lead.units を渡したときだけ働く。
 const off=p=>p.tasks.filter(k=>['seize','fix','cut'].includes(k.type)),leadAtB=(extra={})=>[{id:'p1',x:10,z:0,power:3,...extra},{id:'p2',x:10,z:0,power:3,...extra}];
 test('友軍は自分の力の比では攻めず、先導が攻めた拠点を占領せずに支援する',()=>{
  const c=commander('mars','hard','ally'),s=fixture();s.lead={units:leadAtB()};
  let p=npcThink(c,s);assert.equal(p.posture,'defend');assert.equal(off(p).length,0);assert.equal(p.lead.mode,'follow');
  s.lead={units:leadAtB({to:'C'})};s.time=60;p=npcThink(c,s);assert.equal(p.posture,'defend');s.time=63;p=npcThink(c,s);assert.equal(p.posture,'attack'); // 反応の遅れのあとに出る
  assert.equal(p.lead.main,'C');
  const fix=p.tasks.find(k=>k.type==='fix'&&k.zone==='C');assert(fix&&fix.why==='攻撃を支援する');assert(!p.tasks.some(k=>k.type==='seize'));
  const used=off(p).flatMap(k=>k.units).length;assert(used>0&&used<=10); // 攻めに出すのは半分まで
 });
 test('友軍は先導がいる拠点に守備を重ねず、離れたら引き継ぐ',()=>{
  const c=commander('mars','hard','ally'),s=fixture();s.lead={units:leadAtB()};
  let p=npcThink(c,s);assert(!holds(p).some(k=>k.zone==='B'));
  s.lead={units:leadAtB({x:0})};s.time=3;p=npcThink(c,s);const h=holds(p).find(k=>k.zone==='B');assert(h&&h.why==='引き継いで守る');
 });
 test('友軍は敵のいない横の拠点だけ取り、先導が向かう拠点には手を出さない',()=>{
  const lateral=s=>{s.zones.push({id:'E',x:10,z:12,r:2,owner:'none',known:'none',seen:true});s.links.push({a:'A',b:'E',len:10});return s;};
  let c=commander('mars','hard','ally'),s=lateral(fixture());s.lead={units:leadAtB()};
  let p=npcThink(c,s);assert.deepEqual(p.tasks.filter(k=>k.type==='seize').map(k=>k.zone),['E']);
  c=commander('mars','hard','ally');s=lateral(fixture());s.lead={units:leadAtB({to:'E'})};
  for(let t=0;t<90;t+=3){s.time=t;p=npcThink(c,s);assert(!p.tasks.some(k=>k.type==='seize'));}
 });
 test('敵が残りわずかになると、友軍は攻めをやめてとどめを先導に残す',()=>{
  const c=commander('mars','hard','ally'),s=fixture();s.contacts.forEach(e=>e.power=5);s.lead={units:leadAtB({to:'C'})};
  let p=npcThink(c,s);assert(off(p).length>0);
  s.contacts=[{id:'e1',x:20,z:0,power:1,age:0}];s.time=60;p=npcThink(c,s);assert.equal(p.lead.mode,'quiet');assert.equal(off(p).length,0);
 });
 test('先導が負けそうなら友軍は助けに入るが、最終目標は取らない',()=>{
  const c=commander('mars','hard','ally'),s=fixture();s.lead={full:10,units:[{id:'p1',x:10,z:0,power:4}]};
  for(let t=0;t<120;t+=3){s.time=t;const p=npcThink(c,s);assert.equal(p.lead.mode,'rescue');for(const k of off(p))assert.notEqual(k.zone,'F');if(t===0)assert(p.tasks.some(k=>k.type==='seize'));}
 });
 // 手順のある任務: 架橋・上陸・補給。
 const river=(open=false)=>{const s=fixture();s.zones=s.zones.filter(z=>z.id!=='D');s.contacts=[{id:'e1',x:20,z:0,power:1,age:0}];
  s.links=[{a:'A',b:'B',len:10},{a:'B',b:'C',len:10,way:'gap',open},{a:'C',b:'F',len:10}];
  s.units[1].x=0; // 架橋中も本営に守備を置き、敵との接触だけで警報が出ない場面にする。
  s.units.push({id:'eng',role:'support',power:.2,x:10,z:0,speed:.2,canHold:false,health:1,morale:1,supply:1,free:true,can:'bridge'});return s;};
 const task=(p,type)=>p.tasks.find(k=>k.type===type);
 test('橋のない川は工兵と護衛で架け、主攻は橋ができるまで集結で待つ',()=>{
  const c=commander('earth','hard'),s=river();let p;
  for(let t=0;t<=96;t+=3){s.time=t;p=npcThink(c,s);}
  const b=task(p,'bridge'),m=main(p);assert(b&&b.zone==='B'&&b.to==='C'&&b.stage==='work');assert(b.units.some(x=>x.id==='eng'&&x.as==='work'));assert(b.units.some(x=>x.as==='main'));
  assert(m&&m.zone==='C'&&m.via==='gap'&&m.blocked&&m.stage==='assemble'); // assembleMax（90秒）を過ぎても渡らない
  s.links[1].open=true;s.time=99;p=npcThink(c,s);assert(!task(p,'bridge'));assert.equal(main(p).stage,'advance');assert(!main(p).blocked);
 });
 test('工兵がいなければ架橋を計画せず、架けられなかった川はしばらく使わない',()=>{
  let c=commander('earth','hard'),s=river();s.units=s.units.filter(u=>u.id!=='eng');assert(!task(npcThink(c,s),'bridge'));
  c=commander('earth','hard');s=river();let p,aborted=false;
  for(let t=0;t<=150;t+=3){s.time=t;p=npcThink(c,s);if(c.log.some(l=>l.what==='bridge:abort'))aborted=true;}
  assert(aborted);assert(!task(p,'bridge'));
 });
 test('遠回りが少しなら橋を架けず、大きく遠回りなら架ける',()=>{
  const run=len=>{const c=commander('earth','hard'),s=river();s.links.push({a:'B',b:'C',len});return npcThink(c,s);};
  assert(!task(run(12),'bridge'));assert(task(run(40),'bridge'));
 });
 const coast=()=>{const s=fixture();s.contacts=[{id:'e1',x:20,z:0,power:8,age:0}];s.zones.find(z=>z.id==='D').owner='foe';
  s.links=[{a:'A',b:'B',len:10},{a:'B',b:'C',len:10},{a:'C',b:'F',len:10},{a:'D',b:'F',len:10},{a:'B',b:'D',len:14,way:'sea'}];
  s.units.push({id:'ship',role:'fires',power:2,x:10,z:4,speed:.2,canHold:false,health:1,morale:1,supply:1,free:true,can:'ferry',lift:2});return s;};
 test('海でつながる守りの薄い拠点へは、揚陸艦で運べる数だけ海から出す',()=>{
  const c=commander('mars','hard'),s=coast();s.zones.find(z=>z.id==='D').goal=true;const p=npcThink(c,s),k=p.tasks.find(k=>k.via==='sea');
  assert(k&&k.type==='seize'&&k.zone==='D'&&k.from==='B'&&k.stage==='advance'); // 乗る拠点にそろっているので、すぐ出るassert.deepEqual(k.link,['B','D']);
  assert(k.units.filter(x=>x.as==='main').length<=2);assert(k.units.some(x=>x.id==='ship'&&x.as==='lift'));
 });
 test('守りが固い相手と、揚陸艦がないときは海から行かない',()=>{
  let c=commander('mars','hard'),s=coast();s.contacts.push({id:'e2',x:20,z:12,power:6,age:0});assert(!npcThink(c,s).tasks.some(k=>k.via==='sea'));
  c=commander('mars','hard');s=coast();s.units=s.units.filter(u=>u.id!=='ship');assert(!npcThink(c,s).tasks.some(k=>k.via==='sea'));
 });
 test('手順の途中で命令を受けられない隊は、任務から外さない',()=>{
  const c=commander('mars','hard'),s=coast();s.zones.find(z=>z.id==='D').goal=true;let p=npcThink(c,s);const k=p.tasks.find(k=>k.via==='sea'),ids=k.units.map(x=>x.id);
  for(const u of s.units)if(ids.includes(u.id)){u.free=false;u.busy=true;}
  s.time=3;p=npcThink(c,s);const k2=p.tasks.find(x=>x.key===k.key);assert(k2);for(const id of ids)assert(k2.units.some(x=>x.id===id));
  for(const u of s.units)if(ids.includes(u.id))u.busy=false; // 手順と関係なく動けない隊は外す
  s.time=6;p=npcThink(c,s);for(const id of ids)assert(!p.tasks.some(k=>k.units.some(x=>x.id===id)));
 });
 test('補給の減った主攻は集結で補給を待ち、補給部隊はその任務に付く',()=>{
  const c=commander('mars','hard'),s=fixture();s.units.forEach(u=>{u.supply=.3;});
  s.units.push({id:'sup',role:'support',power:.2,x:0,z:0,speed:.25,canHold:false,health:1,morale:1,supply:1,free:true,can:'supply'});
  let p=npcThink(c,s);assert.equal(main(p).stage,'assemble');assert(main(p).units.some(x=>x.id==='sup'&&x.as==='supply'));
  s.time=30;p=npcThink(c,s);assert.equal(main(p).stage,'assemble');assert(c.log.some(l=>l.what==='seize:resupply'));
  s.time=45;p=npcThink(c,s);assert.equal(main(p).stage,'advance'); // supplyWait（40秒）で出る
 });
 test('低士気・低補給はrefit、低耐久は攻めの最後',()=>{
  const c=commander(),s=fixture();s.units[0].morale=.1;s.units[1].supply=.1;s.units[2].health=.1;const p=npcThink(c,s),refit=p.tasks.filter(k=>k.type==='refit').flatMap(k=>k.units.map(x=>x.id));
  assert(refit.includes('u0')&&refit.includes('u1'));assert(!main(p).units.some(x=>x.id==='u2'));assert(!refit.includes('u2'));
 });
 test('連合は助攻なし・共和国は助攻あり・easyの攻めは主攻だけ',()=>{
  for(const d of ['earth','mars'])for(const l of ['standard','easy']){const p=npcThink(commander(d,l),fixture());assert.equal(p.tasks.some(k=>k.type==='fix'),d==='mars'&&l==='standard');if(l==='easy')assert(p.tasks.filter(k=>['seize','fix','cut'].includes(k.type)).every(k=>k.type==='seize'));}
 });
 test('同じseedと状況で計画・logが一致する',()=>{
  const a=commander(),b=commander();for(let t=0;t<180;t+=3){const s=fixture();s.time=t;assert.deepEqual(npcThink(a,structuredClone(s)),npcThink(b,structuredClone(s)));}assert.deepEqual(a.log,b.log);
 });
 // 同じ地形・戦力で型だけを替え、隊の割当まで比べる。
 test('固守は指定拠点を厚く守り、機動防御は守備を薄く予備を多く持つ',()=>{
  const s=defenseFixture();s.goal.zones=['E'];s.contacts=[{id:'push',x:20,z:0,power:6,age:0}];
  const plans=Object.fromEntries(['firm','mobile'].map(style=>{const t=structuredClone(s);t.goal.style=style;return [style,npcThink(styled(),t)];}));
  assert(holds(plans.firm).find(k=>k.zone==='E').units.length>holds(plans.mobile).find(k=>k.zone==='E').units.length);
  assert(count(plans.mobile,'hold')<count(plans.firm,'hold'));assert(count(plans.mobile,'reserve')>count(plans.firm,'reserve'));
 });
 test('遅滞は前線だけを持ち、縦深は脅威のない後ろの線にも守備を置く',()=>{
  for(const style of ['firm','delay','mobile','depth']){
   const s=defenseFixture();s.goal.style=style;const p=npcThink(styled(),s);
   assert.equal(holds(p).some(k=>k.zone==='B'),style==='depth',style);assert(holds(p).some(k=>k.zone==='A'),style);
   assert(holds(p).some(k=>k.zone==='E'),style);assert(holds(p).some(k=>k.zone==='D'),style);
  }
 });
 test('遅滞は脅威で前線を手放し、失っても取り返さない',()=>{
  const c=styled(),s=defenseFixture();s.goal.style='delay';assert(holds(npcThink(c,s)).some(k=>k.zone==='E'));
  s.time=30;s.contacts=[{id:'push',x:20,z:0,power:20,age:0}];assert(!holds(npcThink(c,s)).some(k=>k.zone==='E'));
  s.time=33;Object.assign(s.zones.find(z=>z.id==='E'),{owner:'foe'});s.contacts=[];
  const p=npcThink(c,s);assert(!main(p));assert.equal(p.posture,'defend');
 });
 test('機動防御は遠い脅威では守備を増やさず、近い脅威に反応する',()=>{
  const run=(style,x)=>{const s=defenseFixture();s.goal.style=style;s.goal.zones=['E'];s.contacts=[{id:'push',x,z:0,power:20,age:0}];return holds(npcThink(styled(),s)).find(k=>k.zone==='E').units.length;};
  assert.equal(run('mobile',30),run('mobile',50));assert(run('mobile',20)>run('mobile',30));assert(run('firm',30)>run('mobile',30));
 });
 test('機動防御は余力があれば失った拠点へ取り返し、余力がなければ出さない',()=>{
  for(const poor of [false,true]){
   const c=styled(),s=defenseFixture();s.goal.style='mobile';s.contacts=[{id:'guardC',x:30,z:0,power:50,age:0},{id:'guardF',x:30,z:12,power:50,age:0}];npcThink(c,s);s.contacts=[];
   s.time=30;s.zones.find(z=>z.id==='E').owner='foe';if(poor){s.units=s.units.slice(0,1);s.contacts=[{id:'guard',x:20,z:0,power:100,age:0}];}
   const k=main(npcThink(c,s));if(poor)assert(!k);else {assert.equal(k.zone,'E');assert.equal(k.why,'取り返す');}
  }
 });
 test('固守は指定拠点だけを取り返し、縦深は二本以上の線が残る間に取り返す',()=>{
  for(const style of ['firm','depth'])for(const must of [false,true]){
   const c=styled(),s=defenseFixture();s.goal={type:'hold',style,zones:must?['E']:[]};npcThink(c,s);
   s.time=30;s.zones.find(z=>z.id==='E').owner='foe';const k=main(npcThink(c,s));assert.equal(!!k,style==='depth'||must);if(k){assert.equal(k.zone,'E');assert.equal(k.why,'取り返す');}
  }
  const c=styled(),s=fixture();s.goal={type:'hold',style:'depth'};s.zones.find(z=>z.id==='A').owner='foe';npcThink(c,s);
  s.time=30;s.zones.find(z=>z.id==='B').owner='foe';assert(!main(npcThink(c,s)));
 });
 test('opportunismなしの三型は空いた拠点を取りに行かない',()=>{
  for(const style of Object.keys(N.styles)){
   const s=defenseFixture();s.goal.style=style;s.zones.find(z=>z.id==='C').owner='none';const k=main(npcThink(styled(),s));
   assert.equal(!!k,style==='mobile',style);if(k)assert.equal(k.why,'空いた所を取る');
  }
 });
 test('全型で指定の前線拠点と本営は大きく不利でも手放さない',()=>{
  for(const style of Object.keys(N.styles))for(const x of [0,20]){
   const s=defenseFixture();s.goal={type:'hold',style,zones:['E']};s.contacts=[{id:'push',x,z:0,power:100,age:0}];
   const p=npcThink(styled(),s);assert.equal(p.posture,'defend');assert(holds(p).some(k=>k.zone=== (x===0?'A':'E')),style+' 脅威を受けた必須拠点');
  }
 });
 test('holdは力の比が高くても低くても守りの姿勢を続ける',()=>{
  for(const power of [0,100]){const c=styled(),s=defenseFixture();s.contacts=[{id:'push',x:30,z:0,power,age:0}];
   for(const time of [0,30,120]){s.time=time;assert.equal(npcThink(c,s).posture,'defend');}}
 });
 test('delayはuntil直前まで守り、期限後は反応遅れを経て力の比で姿勢を決める',()=>{
  for(const [power,expected] of [[1,'attack'],[15,'defend'],[100,'delay']]){
   const c=styled(),s=fixture();s.goal={type:'delay',until:300,style:'delay'};s.contacts.forEach(e=>e.power=power);
   for(const time of [0,299]){s.time=time;assert.equal(npcThink(c,s).posture,'defend');}
   s.time=300;assert.equal(npcThink(c,s).posture,'defend');assert.equal(c.want,expected);
   s.time=306;assert.equal(npcThink(c,s).posture,expected);
  }
 });
 test('delayは残り時間が少ないほど同じ脅威でも前線を手放しにくい',()=>{
  const c=styled(),s=defenseFixture();s.goal={type:'delay',until:300,style:'delay'};s.contacts=[{id:'push',x:20,z:0,power:20,age:0}];
  assert(!holds(npcThink(c,s)).some(k=>k.zone==='E'));s.time=290;assert(holds(npcThink(c,s)).some(k=>k.zone==='E'));
 });
 test('withdrawは前線ごとに殿を一隊残し、ほかを指定退避点へretireにする',()=>{
  const s=defenseFixture();s.goal={type:'withdraw',zones:['B'],style:'firm'};const c=styled(),p=npcThink(c,s);
  assert.equal(p.posture,'delay');assert.equal(c.style,'delay');assert.deepEqual(holds(p).map(k=>[k.zone,k.units.length]).sort(),[['D',1],['E',1]]);
  const k=p.tasks.find(k=>k.type==='retire');assert.equal(k.zone,'B');assert.equal(k.stage,'wait');assert.equal(k.units.length,18);assert(!main(p));
  const ids=p.tasks.flatMap(k=>k.units.map(u=>u.id));assert.equal(new Set(ids).size,s.units.length);assert.equal(ids.length,s.units.length);
 });
 test('withdrawの退避先がなければ本営へ退く',()=>{
  const s=defenseFixture();s.goal={type:'withdraw'};assert.equal(npcThink(styled(),s).tasks.find(k=>k.type==='retire').zone,'A');
 });
 test('型の既定は連合が固守・共和国が機動防御、比による遅滞はdelay',()=>{
  for(const [doctrine,style] of [['earth','firm'],['mars','mobile']]){const c=styled(doctrine);npcThink(c,defenseFixture());assert.equal(c.style,style);}
  const c=styled(),s=fixture();s.contacts.forEach(e=>e.power=100);npcThink(c,s);assert.equal(c.style,'delay');
  const explicit=styled();s.goal.style='depth';npcThink(explicit,s);assert.equal(explicit.style,'depth');
 });
 test('攻めの姿勢では型を適用せず、守り方の切り替えだけをlogへ出す',()=>{
  const c=styled(),s=defenseFixture();s.goal.style='firm';npcThink(c,s);s.time=3;npcThink(c,s);
  s.goal.style='depth';s.time=6;npcThink(c,s);s.time=9;npcThink(c,s);
  assert.deepEqual(c.log.filter(l=>l.what.startsWith('style:')).map(l=>[l.t,l.what]),[[0,'style:firm'],[6,'style:depth']]);
  const attack=fixture(),a=styled();attack.goal.style='firm';const p=npcThink(a,attack);assert.equal(p.posture,'attack');assert.equal(a.style,null);assert(!a.log.some(l=>l.what.startsWith('style:')));
 });
 test('stylesを渡さない指揮官は型指定があっても従来の割当とlogを保つ',()=>{
  for(const type of ['seize','hold','delay']){
   const s=fixture();s.goal={type};const c=commander(),p=npcThink(c,structuredClone(s));
   for(const style of Object.keys(N.styles)){const d=commander(),q=structuredClone(s);q.goal.style=style;assert.deepEqual(npcThink(d,q),p);assert.deepEqual(d.log,c.log);}
  }
 });
 test('withdrawは強い脅威の前線にも殿を一隊ずつ残す',()=>{
  const s=defenseFixture();s.goal={type:'withdraw',zones:['B']};s.contacts=[{id:'push',x:20,z:0,power:100,age:0}];
  const p=npcThink(styled(),s);assert.deepEqual(holds(p).map(k=>[k.zone,k.units.length]).sort(),[['D',1],['E',1]]);
 });
 test('opportunismなしの型へ切り替えたら空いた所を取る任務を続けない',()=>{
  const c=styled(),s=defenseFixture();s.goal.style='mobile';assert.equal(main(npcThink(c,s)).why,'空いた所を取る');
  s.time=3;s.goal.style='delay';assert(!main(npcThink(c,s)));
 });
 test('拠点を取ったら次の攻撃まで、取った隊はその拠点を固め、火力も本営へ下がらない',()=>{
  const c=commander('earth'),s=fixture();
  s.units.push({id:'g1',role:'fires',power:1,x:10,z:0,speed:.3,canHold:false,health:1,morale:1,supply:1,free:true});
  let p=npcThink(c,s);const k=main(p),z=s.zones.find(z=>z.id===k.zone),ids=k.units.filter(x=>x.as==='main').map(x=>x.id);
  s.units.forEach(u=>{if(ids.includes(u.id)){u.x=z.x;u.z=z.z;}delete u.zone;}); // 橋渡しは毎回 zone を付け直す
  z.owner='own';s.contacts=s.contacts.filter(e=>Math.hypot(e.x-z.x,e.z-z.z)>1);s.time=6;p=npcThink(c,s);
  const h=p.tasks.find(t=>t.type==='hold'&&t.zone===z.id);
  assert.equal(h?.why,'取った拠点を固める');
  assert(ids.every(id=>h.units.some(x=>x.id===id&&x.as==='main')),'取った隊は全部その拠点に残る');
  assert(h.units.some(x=>x.id==='g1'&&x.as==='support'),'火力は取った拠点に付く（本営の守りではない）');
  s.time=6+c.D.consolidate+1;p=npcThink(c,s);
  assert(!p.tasks.some(t=>t.why==='取った拠点を固める'),'固めるのは consolidate のあいだだけ');
  assert(main(p),'固め終わったら次の攻撃');
 });
 return rows;
}
module.exports={nodeChecks,fixture,commander};
if(require.main===module){const rows=nodeChecks();for(const r of rows)console.log((r.ok?'✓ ':'✗ ')+r.name+(r.detail?' '+r.detail:''));assert(rows.every(r=>r.ok),'NPC頭の固定状況テスト');}
