/* War of Space: preparation screens (main menu, sortie, organization, tech tree, ship data, debug).
   Data lives in localStorage; the battle is started through window.WOS (defined in index.html). */
(() => {
'use strict';

/* ---------- master data (data/*.js, values are provisional) ---------- */
const STATS = [
  {k:'atk', n:'攻撃'}, {k:'def', n:'防御'}, {k:'eva', n:'回避'},
  {k:'rng', n:'射程'}, {k:'vis', n:'視界'}, {k:'stl', n:'隠蔽性'}, {k:'aa', n:'対空照準'}
];
const D=window.WOS_DATA;
const SHIPS=D.ships, BONUSES=D.bonuses, OPS=D.operations, BRANCHES=D.branches, TREE=D.techTree;
const GROUND_BRANCHES=D.groundBranches, GROUND_TREE=D.groundTechTree;
/* the campaign: the operations with a chapter, in order. Each opens when the one before it is cleared */
const CAMP=OPS.filter(o=>o.chapter&&!o.hidden);   // hidden: still being made; not in the menus, opened only by WOS.start({op})
/* the tutorial (docs/tutorial.md): 要塞カリュブディス攻略戦 with the guide. It heads the campaign until it is cleared, then sits with
   the exercises; nothing else opens before it (user decision 2026-11-05). Only the menu knows it: the battle starts charybdis with tutorial:true */
const TUT={...OPS.find(o=>o.id==='charybdis'), id:'tutorial', tag:'チュートリアル', name:'士官学校の卒業演習', card:'チュートリアル', reward:0, quick:null,   // card: its name in the list
  summary:'艦隊指揮の卒業演習。リコ軍曹の案内に従って操作を11段で覚え、最後に演習用の要塞カリュブディスを落とす。'};
const TUT2_BASE=OPS.find(o=>o.id==='baikonur');
const TUT2={...TUT2_BASE,...TUT2_BASE.groundTutorial,id:'tutorial2'};
const SHIP=Object.fromEntries(SHIPS.map(s=>[s.id,s]));
const hangarStr=h=>h?Object.entries(h).map(([k,v])=>`${D.crafts[k].name}${Math.round(v)}`).join('・'):'';
/* a bonus applies when every condition in its `when` holds (format: data/bonuses.js) */
function bonusOn(bn,types,bgs){ const c=bn.when||{};
  if(c.need&&!c.need.every(any=>any.some(t=>types.has(t)))) return false;
  if(c.count&&bgs.filter(b=>c.count.types.includes(b.type)).length<c.count.min) return false;
  if(c.minStat&&!(bgs.length&&bgs.every(b=>SHIP[b.type][c.minStat.stat]>=c.minStat.min))) return false;
  if(c.minBgs&&bgs.length<c.minBgs) return false;
  if(c.sameType&&types.size!==1) return false;
  if(c.minTypes&&types.size<c.minTypes) return false;
  if(c.maxBgs&&!(bgs.length&&bgs.length<=c.maxBgs)) return false;
  return true; }
/* the rates a bonus puts on an army: modBy picks them by the army's ship class */
const modOf=(bn,types)=>bn.modBy?bn.modBy[[...types][0]]||{}:bn.mod;
const MAX_BG=5, MAX_ARMY=5, CUBE=5;
const GROUP_COLORS=['#7fc8ff','#8fe8c0','#f0d27a','#c9a7ff','#ff9fc2'];

/* ---------- save data ---------- */
const KEY='wos.save.v1';
const GROUND=window.WOS_GROUND_ORG;
function defaults(){
  return {
    seq: 100,
    /* the starting fleet: the four squadrons of 第2節 (same counts) and the cruiser squadron that joins at Nile (user decision 2026-10-03) */
    bgs: [
      {id:'bg1', name:'第9 前衛巡洋 支隊', type:'cl', count:6},
      {id:'bg2', name:'第12 沿岸哨戒 支隊', type:'cv', count:9},
      {id:'bg3', name:'第18 護送護衛 支隊', type:'ff', count:8},
      {id:'bg4', name:'第24 駆逐突撃 支隊', type:'dd', count:6},
      {id:'bg5', name:'第19 護送護衛 支隊', type:'ff', count:6},
    ],
    /* each army holds one battle group and so goes by its name, as in the story (第一章第1・2節) */
    armies: [
      {id:'a2', name:'第12 沿岸哨戒 支隊', bgs:['bg2'], auto:'bg:bg2'},
      {id:'a3', name:'第18 護送護衛 支隊', bgs:['bg3'], auto:'bg:bg3'},
      {id:'a4', name:'第24 駆逐突撃 支隊', bgs:['bg4'], auto:'bg:bg4'},
      {id:'a5', name:'第19 護送護衛 支隊', bgs:['bg5'], auto:'bg:bg5'},
      {id:'a1', name:'第9 前衛巡洋 支隊', bgs:['bg1'], auto:'bg:bg1'},
    ],
    groups: [
      {id:'g1', name:'第2 ネオ信濃駐屯 戦区軍', sync:true, members:[
        {army:'a2', x:1, y:3, z:2}, {army:'a3', x:3, y:1, z:2}, {army:'a4', x:2, y:2, z:1}, {army:'a5', x:2, y:3, z:3}]},
    ],
    groundOrg: GROUND.defaults(),
    prog: newProg(),
    sortieMenu: {closed:{},seen:[]},
  };
}
/* campaign progress: cleared operations, funds, research per branch ([node ids], data/tech.js techTree), story flags */
function newProg(){ return {cleared:[], funds:0, tech:{}, groundTech:{}, flags:{}, tutorialCleared:false, prepStep:0, prepDone:false}; }
let save;
function load(){ try{ const s=JSON.parse(localStorage.getItem(KEY)||'null'); if(s&&s.bgs&&s.armies&&s.groups){ migrate(s); return s; } }catch(e){} return defaults(); }
const OLD_BGS=JSON.stringify([['bg1','第1戦闘団','bb',3],['bg2','第2戦闘団','cl',6],['bg3','第3戦闘団','dd',8],['bg4','第4戦闘団','ff',10],['bg5','第5戦闘団','cvb',2],
  ['bg6','第6戦闘団','cv',12],['bg7','第7戦闘団','mas',6],['bg8','第8戦闘団','masc',2],['bg9','第9戦闘団','dd',8]]);
const OLD_NAMES={'第41巡洋戦隊':'第9 前衛巡洋 支隊','第11哨戒戦隊':'第12 沿岸哨戒 支隊','第21護衛戦隊':'第18 護送護衛 支隊',
  '第31駆逐戦隊':'第24 駆逐突撃 支隊','第22護衛戦隊':'第19 護送護衛 支隊','ネオ信濃駐屯隊':'第2 ネオ信濃駐屯 戦区軍'};
/* M.A.S. was renamed: W.A.S., 突撃揚陸艦 and 強襲母艦 */
function migrate(s){
  if(Array.isArray(s.groundOrg?.companies))s.groundOrg.companies=s.groundOrg.companies.map(c=>c?.kind==='droneHive'
    ?{...c,kind:'scout',name:c.auto&&typeof c.name==='string'?c.name.replace('ドローンハイブ','斥候'):c.name}:c);
  s.groundOrg=GROUND.normalize(s.groundOrg); s.bgs.forEach(b=>{ b.name=String(b.name).replace(/M\.A\.S\.母艦/g,'強襲母艦').replace(/M\.A\.S\./g,'W.A.S.'); });
  s.sortieMenu={closed:s.sortieMenu?.closed||{},seen:Array.isArray(s.sortieMenu?.seen)?s.sortieMenu.seen:[]};
  s.sortieMenu.seen=[...new Set(s.sortieMenu.seen.map(id=>id==='ch2drill'?'tutorial2':id))];
  /* the first starting fleet (battleships, carriers, W.A.S.) is replaced by the new one while the player has not changed it */
  if(JSON.stringify(s.bgs.map(b=>[b.id,b.name,b.type,b.count]))===OLD_BGS&&s.armies.length===3&&s.groups.length===1){
    const d=defaults(); s.bgs=d.bgs; s.armies=d.armies; s.groups=d.groups; }
  /* the starting fleet's names before the naming rule of 2026-10-04 */
  const rn=x=>{ if(OLD_NAMES[x.name]) x.name=OLD_NAMES[x.name]; }; s.bgs.forEach(rn); s.armies.forEach(rn); s.groups.forEach(rn);
  /* an army of one battle group named after it follows the battle group's name (user decision 2026-10-04) */
  s.armies.forEach(a=>{ const b=a.bgs.length===1&&s.bgs.find(x=>x.id===a.bgs[0]); if(a.auto===undefined&&b&&b.name===a.name) a.auto='bg:'+b.id; });
  s.bgs.forEach(b=>{ if(b.auto&&/戦隊$/.test(b.name)) b.name=unitName('bg',b.type,new Set(s.bgs.filter(y=>y!==b).map(y=>unitNo(y.name)))); });
  /* a battle group lives only in its army (user decision 2026-11-06): ones left over from disbanded armies are removed */
  s.bgs=s.bgs.filter(b=>s.armies.some(a=>a.bgs.includes(b.id)));
  /* saves from before the campaign progress start at the beginning */
  const tutKnown=!!(s.prog&&'tutorialCleared' in s.prog);
  const prepKnown=!!(s.prog&&'prepDone' in s.prog);
  s.prog=Object.assign(newProg(),s.prog||{});
  const groundTech={};
  for(const b of GROUND_BRANCHES){
    const ids=s.prog.groundTech?.[b.id];
    if(Array.isArray(ids))groundTech[b.id]=GROUND_TREE.filter(n=>(!n.only||n.only.includes(b.id))&&ids.includes(n.id)).map(n=>n.id);
  }
  s.prog.groundTech=groundTech;
  // 旧 ch2drill は案内付き演習。通常演習の初回報酬・クリアは引き継がない。
  s.prog.cleared=[...new Set(s.prog.cleared.map(id=>id==='ch2drill'?'tutorial2':id))];
  if(!prepKnown&&s.prog.cleared.includes('retreat')) s.prog.prepDone=true;
  /* saves from before the tutorial (2026-11-05) that have cleared an operation do not have to go back to it */
  if(!tutKnown&&s.prog.cleared.length) s.prog.tutorialCleared=true;
  /* saves that cleared an operation before its grant existed get the grant now */
  OPS.forEach(o=>{ const k='aid:'+o.id; if(o.aid&&(o.aid.by!=='prep'||s.prog.prepDone)&&s.prog.cleared.includes(o.id)&&!s.prog.flags[k]){ s.prog.flags[k]=true; s.prog.funds+=o.aid.funds; } });
  /* earlier tech trees kept a number per branch, then {line: steps}: only the sortie-limit steps carry over */
  Object.keys(s.prog.tech).forEach(k=>{ const v=s.prog.tech[k]; if(Array.isArray(v)) return;
    const n=typeof v==='number'?v:(v&&v.cap)||0; s.prog.tech[k]=['cap1','cap2','cap3'].slice(0,n); }); }
function persist(){ try{ localStorage.setItem(KEY,JSON.stringify(save)); }catch(e){} }
save=load();
const newId=p=>p+(++save.seq);
const bgById=id=>save.bgs.find(b=>b.id===id);
const armyById=id=>save.armies.find(a=>a.id===id);
const armyOfBg=id=>save.armies.find(a=>a.bgs.includes(id));
const prog=()=>save.prog;

/* ---------- debug switches (kept apart from the save, so resetting the progress keeps them) ---------- */
const DKEY='wos.debug';
let dbg={free:false, battle:false, auto:false, autoReturn:true, reveal:false};
try{ Object.assign(dbg,JSON.parse(localStorage.getItem(DKEY)||'{}')); }catch(e){}
function dbgClasses(){ document.body.classList.toggle('dbg-battle',!!dbg.battle); document.body.classList.toggle('dbg-auto',!!dbg.auto); document.body.classList.toggle('dbg-reveal',!!dbg.reveal); }
function persistDbg(){ try{ localStorage.setItem(DKEY,JSON.stringify(dbg)); }catch(e){} dbgClasses(); }
dbgClasses();

/* ---------- options (the settings screen; kept apart from the save like the debug switches) ----------
   story: the conversations before and after an operation (off by default, user decision 2026-10-08). battle/hud.js reads window.WOS_OPT
   playerName: the hero's name for {player} in the lines (empty = ミナセ, user decision 2026-11-29)
   playerNameSet: the name was entered once on the boot screen before the first exercise (simBoot below) */
const OKEY='wos.opt';
const opt=window.WOS_OPT={graphics:'',clouds:'off',shadows:'on',aa:'on',story:false,playerName:'',playerNameSet:false,markSet:'A',groundMarks:'A',unitFmt:'both',grid:'sq'};
try{ Object.assign(opt,JSON.parse(localStorage.getItem(OKEY)||'{}')); }catch(e){}
function persistOpt(){ try{ localStorage.setItem(OKEY,JSON.stringify(opt)); }catch(e){} }

/* ---------- progress ---------- */
const cleared=id=>prog().cleared.includes(id);
const tutDone=()=>!!prog().tutorialCleared;
const opDone=o=>o===TUT?tutDone():cleared(o.id);
/* a menu screen opens when its operation is cleared (data/tech.js unlocks) */
const unlocked=key=>cleared(D.unlocks[key]);
/* the exercise with the player's own army groups opens once something has been researched (user decision 2026-10-13) */
const researched=()=>Object.values(prog().tech).some(t=>t&&t.length);
const ownExercise=()=>unlocked('fleet')&&researched();
/* Both ground exercises require the end of chapter one, including older saves that already cleared the guide. */
/* デバッグの「チュートリアルスキップ」「全作戦クリア」は、チュートリアル2とバイコヌール演習も開ける（ユーザー決定 2026-11-11） */
const groundOpen=()=>!!prog().flags?.groundOpen;
const opRequirement=o=>(o===TUT2||o===TUT2_BASE)&&groundOpen()?null:(o===TUT2||o===TUT2_BASE)&&!cleared(TUT2.requires)?TUT2.requires:o.requires;
function opOpen(o){ if(dbg.free||o===TUT) return true;
  if(!tutDone()) return false;   // nothing opens before the tutorial
  const need=opRequirement(o); if(need) return cleared(need);
  const i=CAMP.indexOf(o); if(i<0) return !!o.quick||ownExercise();   // 演習: クイック出撃 (o.quick) from the start, own army groups once 部隊編成 opens and a research is done
  return i===0||cleared(CAMP[i-1].id); }
/* a thin line lock in the text colour (no emoji) */
const LOCK='<svg class="lock" viewBox="0 0 12 14" aria-hidden="true"><rect x="1.5" y="6" width="9" height="7" rx="1"/><path d="M3.5 6V4a2.5 2.5 0 0 1 5 0v2"/></svg>';
const opLabel=o=>`${o.chapter||o.tag?(o.chapter||o.tag)+'「':'「'}${o.name}」`;
const unlockText=key=>{ const o=OPS.find(x=>x.id===D.unlocks[key]); return o?`${opLabel(o)}をクリアで解放`:'未解放'; };
/* the tech tree (data/tech.js techTree): every branch has the same nodes; a node opens when all its req are researched */
const techOf=b=>{
  const research=GROUND_BRANCHES.includes(b)?prog().groundTech:prog().tech;
  return research[b.id]||(research[b.id]=[]);
};
function groundResearchStage(b, extraNode=null, excludeNode=null){
  const nodes=nodesOf(b), done=new Set(techOf(b));
  if(extraNode)done.add(extraNode.id);
  if(excludeNode)done.delete(excludeNode.id);
  const stage={default:0};
  for(const k of GROUND_TECH_KEYS) stage[k]=0;
  for(const n of nodes) if(done.has(n.id)&&n.add)
    for(const [k,v] of Object.entries(n.add)) stage[k]=Math.min(1,(stage[k]||0)+v);
  return stage;
}
const groundResearchStages=()=>Object.fromEntries(GROUND_BRANCHES.flatMap(b=>{
  const stage=groundResearchStage(b);
  return b.types.map(kind=>[kind,stage]);
}));
const nodeById=id=>TREE.find(n=>n.id===id);
const nodeDone=(b,n)=>techOf(b).includes(n.id);
const nodeOpen=(b,n)=>branchOpen(b)&&!nodeDone(b,n)&&n.req.every(r=>techOf(b).includes(r));
const nodeCost=(b,n)=>n.cap?b.steps[n.cap].cost:Math.round(n.cost*(b.costMul||1)/10)*10;   // in steps of 10 (2026-11-06)
const nodeName=(b,n)=>n.name.replace('{gun}',b.gun||'主砲');
const techLv=b=>Math.min(b.steps.length-1,TREE.reduce((m,n)=>n.cap&&nodeDone(b,n)?Math.max(m,n.cap):m,0));
const branchOpen=b=>!b.need||!!prog().flags[b.need];
const branchCap=b=>branchOpen(b)?b.steps[techLv(b)].cap:0;
const wasBranch=()=>BRANCHES.find(b=>b.id==='was');
const mascCap=()=>{ const b=wasBranch(); return branchOpen(b)&&nodeDone(b,nodeById('mascDeploy'))?techLv(b):0; };
/* the ship values in data/ships.js are the final form. A fleet built by the player has, per stat,
   techStat.base of it plus the add of every researched node */
const branchOfType=t=>BRANCHES.find(b=>b.types.includes(t));
function statRate(b,k){ if(!b) return 1;
  return Math.min(1,D.techStat.base+TREE.reduce((s,n)=>s+(n.add&&!n.craft&&nodeDone(b,n)?n.add[k]||0:0),0)); }
/* the same for the small craft of a branch's ships (data/ships.js crafts are their final form) */
function craftRate(b,c,k){ if(!b) return 1;
  return Math.min(1,D.techStat.base+TREE.reduce((s,n)=>s+(n.craft===c&&nodeDone(b,n)?n.add[k]||0:0),0)); }
const CRAFT_STATS=['dmg','hp','eva'];
/* the branch that researches a craft's airframe (艦載機 → 母艦, W.A.S. → W.A.S. 部隊), whichever ship carries it */
const craftOwner=c=>BRANCHES.find(x=>x.id===D.crafts[c].branch);
/* carrier operations (craft:'all' nodes): squadrons out at once, and the speed of rearming (time = data ÷ speed) */
const OUT_NODES=TREE.filter(n=>n.add&&n.add.out);
const craftOut=(b,c)=>Math.max(1,D.crafts[c].maxOut-OUT_NODES.filter(n=>(!n.only||n.only.includes(b.id))&&!nodeDone(b,n)).length);
const craftTurn=b=>Math.min(1,D.techStat.base+TREE.reduce((s,n)=>s+(n.add&&n.add.turn&&nodeDone(b,n)?n.add.turn:0),0));
/* the nodes a branch shows: the craft / ground-branch lines only for matching branches */
const nodesOf=b=>(GROUND_BRANCHES.includes(b)?GROUND_TREE:TREE).filter(n=>!n.only||n.only.includes(b.id));
const RATED=['atk','def','eva','rng','aa','vis','stl','spd'];
/* a ship class can be put in a new battle group once its branch is open (or with the debug switch) */
const typeOpen=t=>dbg.free||(t==='masc'?mascCap()>0:!branchOfType(t)||branchOpen(branchOfType(t)));
/* Separate sortie limits; masc still uses the W.A.S. branch for its research and craft. */
function loadRows(n,showOpen){
  const rows=BRANCHES.map(b=>({b,used:b.types.filter(t=>t!=='masc').reduce((s,t)=>s+(n[t]||0),0),cap:branchCap(b)}))
    .filter(r=>r.used||showOpen&&branchOpen(r.b));
  const b=wasBranch(); if(branchOpen(b)||save.bgs.some(x=>x.type==='masc'&&x.count>0)) rows.push({b,name:'強襲母艦',used:n.masc||0,cap:mascCap()});
  return rows;
}
function shipNow(t){ const s={...SHIP[t]}, b=branchOfType(t); RATED.forEach(k=>s[k]=SHIP[t][k]*statRate(b,k)); return s; }
/* ships per branch in the army groups going out together, against the limits */
function groupLoad(gs){
  const n={}; gs.forEach(g=>g.members.map(m=>armyById(m.army)).filter(Boolean).forEach(a=>a.bgs.map(bgById).filter(Boolean).forEach(b=>n[b.type]=(n[b.type]||0)+b.count)));
  return loadRows(n,false);
}
/* the share of the reward a replay brings: the exercises keep more of it (user decision 2026-11-06) */
const replayRate=o=>o.chapter?D.reward.replay:D.reward.exercise;
/* a one-time grant on the first clear of an operation (o.aid), remembered in the story flags */
function grantAid(o){ const k='aid:'+o.id; if(!o.aid||prog().flags[k]) return 0; prog().flags[k]=true; prog().funds+=o.aid.funds; return o.aid.funds; }
/* story flags the battle's conversations may use (a line's third element, battle/hud.js talkFor) */
function storyFlags(){ return {kawasemi:!!prog().flags['rescued:retreat']}; }
/* the battle the menu started: the result is recorded when it ends (クイック出撃 is not counted) */
let running=null;
function onEnd(opId,win,res={}){
  /* the tutorial counts as cleared on any win: at whatever step, and after とばす too (2026-11-06: a win before the last step did not open 第1節) */
  if(running&&running.tutorial){ if(!win) return ''; const first=!tutDone(); prog().tutorialCleared=true; sortieOp=CAMP[0].id; persist(); return first?`　${opLabel(CAMP[0])}が出撃できるようになった。`:''; }
  if(!running||running.quick||running.op!==opId||!win) return '';
  const progressId=running.progress||opId;
  const o=progressId===TUT2.id?TUT2:OPS.find(x=>x.id===opId), first=!cleared(progressId), before={fleet:unlocked('fleet'),tech:unlocked('tech')};
  /* the story remembers whether the distress call was answered (the latest win counts); later conversations use it */
  if(o.rescue) prog().flags['rescued:'+opId]=!!res.rescued;
  const gain=Math.round((o.reward||0)*(first?1:replayRate(o)));
  prog().funds+=gain; if(first) prog().cleared.push(progressId);
  /* branches the story opens on a clear (o.opens: flag names, data/tech.js branches need; 第5節 opens the battleship) */
  const newBr=[...BRANCHES,...GROUND_BRANCHES].filter(b=>b.need&&(o.opens||[]).includes(b.need)&&!prog().flags[b.need]); newBr.forEach(b=>{ prog().flags[b.need]=true; });
  const aid=first&&aidNow(o)?grantAid(o):0; persist();
  const opened=[...[['fleet','部隊編成'],['tech','技術ツリー']].filter(([k])=>!before[k]&&unlocked(k)).map(([,n])=>`「${n}」`),...newBr.map(b=>`「${b.name}」`)];
  return `${gain?`　報酬：資金 +${gain}${first?'':'（再戦）'}。`:''}${aid?`　${o.aid.name}：資金 +${aid}。`:''}${opened.length?`　${opened.join('と')}が使えるようになった。`:''}`;
}

/* the boot screen before the first exercise (user decision 2026-11-29, sample OK'd the same day):
   「戦闘シミュレーション開始」, rows load one by one with ✔, it stops at 名前 for the player's name
   (empty = ミナセ), then the rest load and the exercise starts. Only until the name has been entered once;
   later it can be changed in the options. */
function simBoot(done){
  if(opt.playerNameSet){ done(); return; }
  const before=[['演習名','要塞カリュブディス攻略戦'],['課程','士官学校 卒業演習'],['所属','第一艦隊 演習部隊'],['階級','少尉']];
  const after=[['副官','リコ軍曹'],['編成','打撃群 5'],['想定','要塞の攻略']];
  const el=document.createElement('div'); el.id='simBoot';
  el.innerHTML='<div class="sb-box"><div class="sb-head">BATTLE SIMULATION <span>A.E. 44</span></div><div class="sb-title">戦闘シミュレーション開始</div><div class="sb-sub">演習の詳細を、以下の形式で読み込みます。</div><div class="sb-rows"></div><div class="sb-start">── 演習を開始します ──</div></div>';
  document.body.appendChild(el);
  const rows=el.querySelector('.sb-rows'), wait=ms=>new Promise(r=>setTimeout(r,ms));
  const row=(k,html)=>{ const r=document.createElement('div'); r.className='sb-row'; r.innerHTML='<span class="k">'+esc(k)+'</span><span class="v">'+html+'</span><span class="c">✔</span>'; rows.appendChild(r); return r; };
  const load=async([k,v])=>{ const r=row(k,'<span class="dots"></span>'); await wait(20); r.classList.add('on'); const d=r.querySelector('.dots'); for(let i=1;i<=6;i++){ d.textContent='.'.repeat(i); await wait(70); } r.querySelector('.v').textContent='……'+v; await wait(140); r.classList.add('done'); await wait(160); };
  (async()=>{
    await wait(300);
    for(const x of before) await load(x);
    const r=row('名前','<span class="sb-name"><input id="simBootName" type="text" maxlength="12" placeholder="ミナセ" aria-label="名前"><button type="button">入力</button></span>'); r.classList.add('on','wait');
    const hint=document.createElement('div'); hint.className='sb-hint'; hint.textContent='名前を入れて「入力」。空のままならミナセ。あとでオプションから変えられます。'; rows.appendChild(hint);
    const inp=r.querySelector('input'); inp.value=opt.playerName||''; inp.focus();
    await new Promise(res=>{ const ok=()=>{ const n=inp.value.trim().slice(0,12); opt.playerName=n; opt.playerNameSet=true; persistOpt(); r.querySelector('.v').textContent='……'+(n||'ミナセ'); r.classList.remove('wait'); r.classList.add('done'); hint.remove(); res(); };
      r.querySelector('button').onclick=ok; inp.onkeydown=e=>{ e.stopPropagation(); if(e.key==='Enter') ok(); }; });
    await wait(260);
    for(const x of after) await load(x);
    await wait(200); el.querySelector('.sb-start').classList.add('on'); await wait(700);
    el.remove(); done();
  })();
}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* ---------- army math ---------- */
/* flag: the army is its army group's flagship, and takes D.flagBonus on top of its formation bonuses */
function armyStats(a,flag){
  const bgs=a.bgs.map(bgById).filter(Boolean);
  const types=new Set(bgs.map(b=>b.type));
  const ships=bgs.reduce((s,b)=>s+b.count,0);
  const st={atk:0,def:0,eva:0,rng:0,aa:0,vis:0,stl:10,spd:bgs.length?99:0};
  bgs.forEach(b=>{ const s=shipNow(b.type), w=b.count/ships;
    st.atk+=s.atk*w; st.def+=s.def*w; st.eva+=s.eva*w; st.rng+=s.rng*w; st.aa+=s.aa*w;
    st.vis=Math.max(st.vis,s.vis); st.stl=Math.min(st.stl,s.stl); st.spd=Math.min(st.spd,s.spd); });
  if(!bgs.length) st.stl=0;
  const hangar={}; bgs.forEach(b=>Object.entries(SHIP[b.type].hangar||{}).forEach(([k,v])=>hangar[k]=(hangar[k]||0)+v*b.count));
  const active=BONUSES.filter(b=>bonusOn(b,types,bgs));
  if(flag&&D.flagBonus) active.push(D.flagBonus);
  active.forEach(b=>Object.entries(modOf(b,types)).forEach(([k,m])=>st[k]*=m));
  return {st,ships,bgs,active,hangar};
}
/* convert an army into the battle fleet spec used by battle/ */
function armyToFleet(a,flag){
  const {st,ships,bgs,hangar,active}=armyStats(a,flag);
  const types=new Set(bgs.map(b=>b.type)), mods=k=>active.reduce((v,b)=>v*(modOf(b,types)[k]||1),1);
  const byType=Object.fromEntries([...new Set(bgs.map(b=>b.type))].map(t=>{ const s=shipNow(t); return [t,{dps:.4+s.atk*mods('atk')*.45,range:10+s.rng*mods('rng')*1.6}]; }));
  /* the small craft's rates, weighted by how many each ship class brings */
  const craft={}; Object.keys(hangar).forEach(c=>{ let w=0, out=1, turn=0; const r={dmg:0,hp:0,eva:0};
    bgs.forEach(b=>{ const v=(SHIP[b.type].hangar||{})[c]; if(!v) return; const n=v*b.count, br=branchOfType(b.type); w+=n;
      CRAFT_STATS.forEach(k=>r[k]+=craftRate(craftOwner(c)||br,c,k)*n); out=Math.max(out,craftOut(br,c)); turn+=craftTurn(br)*n; });
    if(w) craft[c]={...Object.fromEntries(CRAFT_STATS.map(k=>[k,r[k]/w])), out, turn:turn/w}; });
  const big=bgs.reduce((m,b)=>Math.max(m,SHIP[b.type].scale),.6);
  const by={}; bgs.forEach(b=>by[b.type]=(by[b.type]||0)+b.count);
  const sub=Object.entries(by).sort((x,y)=>SHIP[y[0]].scale-SHIP[x[0]].scale).slice(0,3).map(([t,c])=>SHIP[t].name+c).join('・');
  return {name:a.name, sub, comp:by, byType, n:Math.max(1,ships), hp:6+st.def*5, dmg:.4+st.atk*.45, eva:Math.min(.4,st.eva*.04),
    range:10+st.rng*1.6, speed:2+st.spd, vis:st.vis, stl:st.stl, aa:st.aa, hangar, craft, scale:Math.min(1.5,.4+big*.6), stats:st, bonus:active.map(b=>b.id)};
}

/* ---------- screens ---------- */
const menu=document.getElementById('menu');
/* the menu is laid out for a 1600×900 window and scaled to the real one (a little smaller than 1:1, user 2026-11-04) */
const MENU_SCALE=.93;
function fitMenu(){ menu.style.setProperty('--k',(MENU_SCALE*Math.min(innerWidth/1600,innerHeight/900)).toFixed(4)); }
addEventListener('resize',fitMenu); fitMenu();
let orgPop=null, orgFromForces=false, sortieInitialized=false;
let orgForce='space', groundTab='battalions', selGround=null;
let screen='title', tab='army', selBg=null, selArmy=null, selGroup=null, layer=2, placing=null, sortieGroups=[], sortieOp=CAMP[0].id, confirmDel=null;
let briefingSlide=0, briefingOpId=null, briefingSection=null, briefingStage=0, briefingTimer=null, briefingPinned=false;
const groundSortieExcluded=new Set();
/* 試遊用の編成（docs/menu.md「試遊用の編成」、ユーザー決定 2026-12-12）: 作戦の testForces から作る決まった編成。タブで選ぶだけで保存は変えない */
let groundTestPick=false;
function groundTestOrg(op){
  const t=op.testForces, org={companies:[],battalions:[],brigades:[{id:'tr1',name:t.name,battalions:[]}]};
  t.battalions.forEach((rows,i)=>{ const id='tb'+(i+1);
    org.battalions.push({id,name:`第${i+1} 大隊`,companies:[]}); org.brigades[0].battalions.push(id);
    rows.forEach(([kind,platoons])=>GROUND.addCompany(org,id,kind,platoons)); });
  return GROUND.normalize(org);
}
const usesGroundForces=op=>!!op?.ground&&op.forces!=='fixed'&&!op.groundDrill;
const groundForcesOpen=()=>screen==='forces'&&usesGroundForces(OPS.find(o=>o.id===sortieOp));

function show(s){
  if(screen==='forces'&&s!=='forces') WOS_DOCK.close();
  if(screen==='briefing'&&s!=='briefing') brStopPlayback();
  if(screen!=='briefing'&&s==='briefing'){ briefingStage=0; briefingPinned=false; }
  screen=s; confirmDel=null; render(); menu.scrollTop=0;
}
function render(){
  WOS_BG.screen(groundForcesOpen()?'ground-forces':screen);
  menu.querySelectorAll('.scr').forEach(el=>el.hidden=el.dataset.s!==screen);
  if(screen==='sortie') renderSortie();
  if(screen==='briefing') renderBriefing();
  if(screen==='forces') renderForces();
  if(screen==='mode') renderMode();
  if(screen==='org') renderOrg();
  if(screen==='data') renderData(); else dataModel.clear();
  if(screen==='title') renderTitle();
  if(screen==='tech') renderTech();
  if(screen==='opt') renderOpt();
  preview.active=(screen==='org'&&orgForce==='space'&&tab==='group');
}

menu.innerHTML=`
<section class="scr" data-s="title">
  <div class="ttl">
    <p class="eyebrow">A.E. 45 — INTERPLANETARY WAR</p>
    <h1><span class="t-the">THE </span>WAR OF <em>SOL</em></h1>
    <p class="title-sub">太陽系戦争　試作版</p>
  </div>
  <p class="tstat" id="tStat"></p>
  <nav class="mainnav" id="mainNav" aria-label="メインメニュー"></nav>
  <aside class="dbgp" id="dbgP">
    <button class="dbgt" id="dbgT" aria-expanded="false">DEBUG</button>
    <div class="dbgb" id="dbgB" hidden></div>
  </aside>
</section>
<section class="scr" data-s="tech" hidden>
  <header class="scrhead"><button class="back" data-go="title">← メニュー</button><h2 class="scrh"><b>RESEARCH</b><span>技術ツリー</span></h2>
    <div class="tabs stabs" role="tablist" id="forceTabs"></div><p class="funds" id="techFunds"></p></header>
  <p class="tabnote" id="techNote"></p>
  <div class="techwrap" id="techWrap">
    <nav class="brbar" id="brBar" aria-label="兵科"></nav>
    <div class="treebox">
      <div class="trsum" id="trSum"></div>
      <div class="trscroll" id="trScroll"><div class="trcv" id="trCv"></div></div>
      <div class="tzoom" role="group" aria-label="樹形図の拡大・縮小"><button data-tz="in" title="拡大（ホイールでも）">＋</button><button data-tz="out" title="縮小（ホイールでも）">−</button><button data-tz="fit" title="全体を枠に収める">全体</button></div>
      <div class="tinfo" id="tInfo" role="dialog" aria-label="研究" hidden></div>
    </div>
  </div>
</section>
<section class="scr sortie-screen" data-s="mode" hidden><button class="back plate" data-go="title">← メニュー</button><h2 class="sortie-heading"><b>SORTIE</b><span>出撃</span></h2><div class="modes"><button class="plate off" data-go="sortie"><i>OFFLINE</i><b>オフライン</b></button><button class="plate on" data-go="online"><i>ONLINE</i><b>オンライン</b><span>ほかのプレイヤーと遊ぶ。</span><i class="tag">準備中</i></button></div></section>
<section class="scr sortie-screen" data-s="online" hidden><button class="back plate" data-go="mode">← 出撃</button><h2 class="sortie-heading"><b>ONLINE</b><span>オンライン</span></h2><div class="plate onpanel"><b>準備中</b><p>オンラインで遊べる内容はまだ決まっていません。</p></div></section>
<section class="scr sortie-screen" data-s="sortie" hidden>
  <button class="back plate" data-go="mode">← 出撃</button><h2 class="sortie-heading"><b>OFFLINE</b><span>作戦を選ぶ</span></h2>
  <div id="opList" class="ops"></div><p id="where" class="where"></p>
  <div class="plate det"><div id="opDetail"></div><div id="fixedNote"></div><div class="det-row"><span id="opReward"></span><span class="det-buttons"><button id="goBrief" class="brief-btn" hidden>作戦説明</button><button id="goQuick" class="quick" hidden>クイック出撃</button><button id="goBattle" class="primary">出撃する</button></span></div></div>
</section>
<section class="scr" data-s="briefing" hidden>
  <header class="br-top"><button class="back" data-go="sortie">← 作戦を選ぶ</button><button id="briefResume" class="back br-resume" hidden>戦闘に戻る ▶</button><h2 class="br-head"><b>BRIEFING</b><span id="briefTitle"></span></h2></header>
  <div id="briefingView" class="br-body"></div>
</section>
<section class="scr sortie-screen forces-screen" data-s="forces" hidden>
  <canvas id="dockCanvas"></canvas><canvas id="groundForcesMap" aria-hidden="true" hidden></canvas><button class="back plate" data-go="sortie">← 作戦を選ぶ</button>
  <h2 class="sortie-heading"><b>FORCES</b><span>出撃する戦区軍</span><small id="forcesName"></small></h2>
  <div class="forces-left"><div id="forcesPick" hidden></div><div id="sgList" class="cards"></div><button id="forcesCreate" class="plate" data-go="org">＋ 部隊編成で戦区軍を作る</button></div>
  <div class="forces-right"><div class="plate" id="forcesDetail"></div><div class="plate" id="sgLoad"></div><div class="forces-buttons"><button id="forcesOrg" data-go="org">部隊編成へ</button><button id="forcesBattle" class="primary">出撃する</button></div></div>
</section>
<section class="scr" data-s="org" hidden>
  <header class="scrhead"><button class="back" data-go="title">← メニュー</button><h2 class="scrh"><b>FORCES</b><span>部隊編成</span></h2>
    <div class="tabs stabs" role="tablist" aria-label="軍種" id="orgForceTabs"><button role="tab" data-org-force="space">宇宙軍</button><button role="tab" data-org-force="ground">地上軍</button></div>
    <div class="tabs stabs" role="tablist" id="orgUnitTabs">
      <button role="tab" data-tab="group">戦区軍</button><button role="tab" data-tab="army">打撃群</button>
    </div>
  </header>
  <p class="tabnote" id="tabNote" hidden></p>
  <p class="orgcap" id="orgCap"></p>
  <div class="org">
    <aside class="list" id="orgList"></aside>
    <div class="detail" id="orgDetail"></div>
  </div>
</section>
<section class="scr" data-s="data" hidden>
  <header class="scrhead"><button class="back" data-go="title">← メニュー</button><h2 class="scrh"><b>DATA</b><span>兵種別データ</span></h2></header>
  <div id="unitData"></div>
</section>
<section class="scr" data-s="opt" hidden>
  <header class="scrhead"><button class="back" data-go="title">← メニュー</button><h2 class="scrh"><b>OPTIONS</b><span>オプション</span></h2></header>
  <div class="optlist plate" id="optList"></div>
</section>`;

menu.addEventListener('click',e=>{
  const go=e.target.closest('[data-go]'); if(go){
    if(go.dataset.go==='org'){
      orgFromForces=screen==='forces';
      if(screen==='forces'){
        orgForce=groundForcesOpen()?'ground':'space';
        if(orgForce==='ground'){ groundTab='brigades'; selGround=null; }
      }
    }
    if(screen==='org'&&go.classList.contains('back')&&orgFromForces){ orgFromForces=false; show('forces'); } else show(go.dataset.go);
    return;
  }
  const force=e.target.closest('[data-org-force]'); if(force){ orgForce=force.dataset.orgForce; confirmDel=null; render(); return; }
  const gt=e.target.closest('[data-ground-tab]'); if(gt){ groundTab=gt.dataset.groundTab; selGround=null; confirmDel=null; render(); return; }
  const t=e.target.closest('[data-tab]'); if(t){ tab=t.dataset.tab; confirmDel=null; render(); }
});

/* ---------- the preparation guide (docs/tutorial.md 6): after 第2節, before 第3節. Steps and text: data/tech.js prepTutorial ----------
   A step passes when its condition holds (also when it already held as the step began). Shown while the menu is open */
const PREP=D.prepTutorial, CRUISER=()=>BRANCHES.find(b=>b.id==='cruiser');
const prepG=()=>save.groups.find(x=>x.id==='g1');
const PREP_DONE={
  org:()=>screen==='org'&&orgForce==='space',
  army:()=>screen==='org'&&orgForce==='space'&&tab==='army'&&selArmy==='a1',
  group:()=>screen==='org'&&orgForce==='space'&&tab==='group',
  placed:()=>prepG().members.some(m=>m.army==='a1'),
  flag:()=>prepG().members[flagIndex(prepG())]?.army==='a1',
  tech:()=>screen==='tech',
  cruiser:()=>screen==='tech'&&techBr?.id==='cruiser',
  research:()=>techOf(CRUISER()).length>0,
  sortie:()=>false,   // passed by 出撃する on the forces screen (renderForces)
};
/* the fleet steps are passed over once the cruisers' army (or the army group they go in) is gone */
const prepGone=c=>(['army','group','placed','flag'].includes(c)&&!armyById('a1'))||(['placed','flag'].includes(c)&&!prepG());
const prepOn=()=>cleared('retreat')&&!prog().prepDone;
const prepTalk=document.createElement('div'); prepTalk.id='prepTalk'; prepTalk.hidden=true;
prepTalk.innerHTML='<div class="eye">COMMS 通信</div><b>リコ軍曹</b><p></p><div class="ctl"><span></span><button>とばす</button></div>';
menu.appendChild(prepTalk);
const prepFrames=[0,1].map(()=>{const el=document.createElement('div'); el.className='prep-frame'; el.hidden=true; menu.appendChild(el); return el;});
/* the guide's own aid (o.aid.by 'prep') comes with its step, or when the guide ends; before 第2節 is cleared it waits for the clear */
const prepAid=()=>{ const o=OPS.find(x=>x.id==='retreat'); return cleared(o.id)?grantAid(o):0; };
const aidNow=o=>!o.aid||o.aid.by!=='prep'||prog().prepDone;
/* skipped or ended: the cruisers' army goes into the army group (the front cell) as the guide would have put it */
function finishPrep(place){
  const g=prepG();
  if(place&&g&&armyById('a1')&&!g.members.some(m=>m.army==='a1')&&g.members.length<MAX_ARMY){
    const cell={x:2,y:2,z:0}; g.members.push({army:'a1',...(g.members.some(m=>m.x===2&&m.y===2&&m.z===0)?freeCell(g):cell)});
  }
  prog().prepDone=true; prepAid(); persist();
}
prepTalk.querySelector('button').onclick=()=>{finishPrep(true); render();};
let prepShown='', prepWas=false;
function prepTick(){
  const active=!menu.hidden&&prepOn();
  if(active){
    const p=prog();
    for(;p.prepStep<PREP.length-1;p.prepStep++,persist()){
      const row=PREP[p.prepStep];
      if(row.aid&&grantAid(OPS.find(o=>o.id===row.aid))) persist();
      if(!prepGone(row.condition)&&!PREP_DONE[row.condition]()&&!(row.until&&PREP_DONE[row.until]())) break;
    }
    const step=PREP[p.prepStep];
    prepTalk.querySelector('p').textContent=step.text; prepTalk.querySelector('.ctl span').textContent=`準備 ${p.prepStep+1}/${PREP.length}　${step.name}`;
    /* a target counts while it is drawn; one out of sight is scrolled to once, as its step begins or the screen or tab changes */
    const drawn=sel=>{const el=menu.querySelector(sel); if(!el||!el.getClientRects().length||getComputedStyle(el).visibility==='hidden') return null; const r=el.getBoundingClientRect(); return r.width&&r.height?el:null;};
    let target=step.targets.map(drawn).find(Boolean);
    /* not on the step's screen: the way there (the menu item on the title, else ← back) */
    if(!target) target=drawn(screen==='title'?`#mainNav [data-go="${step.screen==='forces'?'mode':step.screen}"]`:'.scr:not([hidden]) .back');
    const key=p.prepStep+'|'+screen+'|'+tab; if(target&&prepShown!==key){ prepShown=key; const r=target.getBoundingClientRect(); if(r.top<0||r.bottom>innerHeight) target.scrollIntoView({block:'center'}); }
    const targets=[target,...(step.also||[]).map(drawn)].filter(Boolean).slice(0,2);
    prepFrames.forEach((f,i)=>{const el=targets[i]; f.hidden=!el; if(el){const r=el.getBoundingClientRect(); Object.assign(f.style,{left:(r.left-4)+'px',top:(r.top-4)+'px',width:(r.width+8)+'px',height:(r.height+8)+'px'});}});
  }
  /* the DOM is touched only when the guide comes or goes (the loop also runs under the battle) */
  if(active!==prepWas){ prepWas=active; if(!active) prepFrames.forEach(f=>f.hidden=true); prepTalk.hidden=!active; menu.classList.toggle('prep-active',active); }
  requestAnimationFrame(prepTick);
}
requestAnimationFrame(prepTick);

/* ---------- title (main menu) ---------- */
function renderTitle(){
  const P=prog(), next=tutDone()?CAMP.find(o=>!cleared(o.id)):TUT, last=[...CAMP].reverse().find(o=>cleared(o.id));
  document.getElementById('tStat').innerHTML=`<span>資金 <b>${P.funds.toLocaleString()}</b></span><span>進行 <b>${last?esc(opLabel(last))+'まで完了':'開始前'}</b></span>${dbg.free||dbg.battle?'<span class="dbgon">デバッグ中</span>':''}`;
  const item=(key,go,name,desc)=>{ const ok=!key||unlocked(key)||dbg.free;
    return `<button data-go="${go}" ${ok?'':'disabled'}><b>${ok?'':LOCK}${name}</b><span>${ok?desc:unlockText(key)}</span></button>`; };
  document.getElementById('mainNav').innerHTML=
    `<button data-go="mode" class="lead"><b>出撃</b></button>`+  /* 出撃の下の薄い字は出さない（ユーザー指示 2026-12-13） */
    item('fleet','org','部隊編成','宇宙軍の打撃群・戦区軍と、地上軍の大隊・旅団を組む')+
    item('tech','tech','技術ツリー','資金を使い、兵科ごとの出撃上限を上げる')+
    item(null,'data','兵種別データ','8艦種の能力と編成ボーナス')+
    item(null,'opt','オプション','ストーリーの表示などの設定');
  renderDebug();
}
/* ---------- options ---------- */
const mark=t=>`<span class="mk">${WOS_MARKS.svg(t,opt.markSet)}</span>`;
function renderOpt(){
  const box=document.getElementById('optList');
  const choices=(key,label,items,cur=opt[key])=>`<div class="optrow sepr"><b>${label}</b><span class="segc" role="radiogroup" aria-label="${label}">${items.map(([v,n])=>`<button role="radio" data-setting="${key}" data-value="${v}" aria-checked="${cur===v}">${n}</button>`).join('')}</span></div>`;
  box.innerHTML=`<div class="optrow"><b>ストーリー</b><label class="toggle sw"><input type="checkbox" data-opt="story" ${opt.story?'checked':''}> ${opt.story?'オン':'オフ'}</label></div>
    <p>作戦の前後の会話を出します。オフにすると会話をとばして、すぐ配置や結果へ進みます。</p>
    <div class="optrow sepr"><b>主人公の名前</b><input id="optName" type="text" maxlength="12" placeholder="ミナセ" value="${esc(opt.playerName||'')}" aria-label="主人公の名前"></div>
    <p>会話の中で、決まった場面（辞令など）に出る名前。ふだんは階級で呼ばれます。空のときはミナセ。</p>
    ${choices('unitFmt','部隊の表示',[['both','番号＋名前'],['no','番号だけ'],['name','名前だけ']])}
    <p>編成画面と戦闘画面の名札で、部隊をどう呼ぶか。物語の隊はいつも名前で出します。</p>
    <div class="plates"><span class="np">${mark('cl')} ${opt.unitFmt==='no'?'第1打撃群':opt.unitFmt==='name'?'第1 前衛巡洋 打撃群':'第1打撃群　前衛巡洋'}</span><span class="np ace">${mark('mas')} アルバレス隊</span></div>
    ${choices('markSet','艦種マーク',[['A','艦影'],['B','部隊符号']])}
    <p>編成画面・技術ツリー・戦闘画面の名札に出す艦種の印。</p><div class="plates">${SHIPS.map(s=>`<span class="np">${mark(s.id)} ${s.name}</span>`).join('')}</div>
    ${choices('groundMarks','地上の兵科記号',[['A','シルエット'],['B','NATO 兵科記号']])}
    <p>編成画面と戦闘画面の一覧・名札に出す地上の兵科の印。NATO 兵科記号では敵をひし形で出します。</p><div class="plates">${['infantry','heavyInfantry','commando','vehicle','artillery','guidedRocket','mobileAA','apc','engineer','supply','was','fighter'].map(k=>`<span class="np">${WOS_MARKS.ground(k,opt.groundMarks,false)} ${esc(GROUND.types()[k].name)}</span>`).join('')}</div>
    ${choices('graphics','画質',[['std','標準'],['low','低']],opt.graphics||(typeof WOS_LIGHT!=='undefined'&&WOS_LIGHT?'low':'std'))}
    <p>低: 解像度・影・木や雨の数・霧などを下げて軽くします（試験用）。変えると画面を読み直します。はじめはスマホなら低、パソコンなら標準。</p>
    ${choices('clouds','雲',[['on','オン'],['off','オフ']])}
    ${choices('shadows','影',[['on','オン'],['off','オフ']])}
    ${choices('aa','アンチエイリアス',[['on','オン'],['off','オフ']])}
    <p>雲・影・アンチエイリアス（ふちを滑らかにする）を切ると軽くなります。雲を切っても、雲で見えなくなる決まりは変わりません。アンチエイリアスを変えると画面を読み直します。</p>
    ${choices('grid','戦闘のグリッド',[['sq','四角'],['polar','円']])}
    <p>四角: 宙域いっぱいに四角の目盛り、選んだ艦隊のまわりに円の目盛り。円: その逆（宙域の中心から円の目盛り、選んだ艦隊のまわりに四角）。</p>`;
  box.querySelector('#optName').onchange=e=>{ opt.playerName=e.target.value.trim().slice(0,12); persistOpt(); };
  box.querySelector('[data-opt]').onchange=e=>{ opt.story=e.target.checked; persistOpt(); renderOpt(); };
  box.querySelectorAll('[data-setting]').forEach(x=>x.onclick=()=>{
    const before=opt[x.dataset.setting]; opt[x.dataset.setting]=x.dataset.value; persistOpt();
    // 画質は起動のときに描き方を決めるので、変えたら読み直す（URL の ?light= があればそちらが先）
    if(x.dataset.setting==='graphics'&&before!==x.dataset.value&&typeof WOS_LIGHT!=='undefined'&&WOS_LIGHT!==(x.dataset.value==='low')){ location.reload(); return; }
    if(x.dataset.setting==='aa'&&before!==x.dataset.value){ location.reload(); return; }
    renderOpt();});
}
/* the debug panel (bottom right of the title, folded at first) */
let dbgOpen=false, dbgConfirm=false;
function renderDebug(){
  const t=document.getElementById('dbgT'), b=document.getElementById('dbgB');
  t.setAttribute('aria-expanded',String(dbgOpen)); b.hidden=!dbgOpen; if(!dbgOpen) return;
  b.innerHTML=`
    <label class="toggle"><input type="checkbox" data-dbg="free" ${dbg.free?'checked':''}> 作戦と画面を自由に選ぶ（鍵と出撃上限を無視）</label>
    <label class="toggle"><input type="checkbox" data-dbg="battle" ${dbg.battle?'checked':''}> 戦闘中のメニューに即勝利・即敗北・オート切替</label>
    <label class="toggle"><input type="checkbox" data-dbg="auto" ${dbg.auto?'checked':''}> オートモード（会話と配置を自動で進める。NPC演習では指揮官が自軍を動かす。ほかの宇宙戦は従来の自動操縦）</label>
    <label class="toggle"><input type="checkbox" data-dbg="autoReturn" ${dbg.autoReturn?'checked':''}> 自動で指揮官に戻す（オートモードの試験用）</label>
    <label class="toggle"><input type="checkbox" data-dbg="reveal" ${dbg.reveal?'checked':''}> 敵も味方と同じく常に表示（見た目だけ。射撃・AI・クリックで狙えるかは、見つけた敵だけのまま）</label>
    <div class="dbgr"><button data-dbga="one" title="まだクリアしていない最初の節を、勝ったときと同じに扱う（報酬も入り、緊急援助は準備の案内で届く）。チュートリアルを終えていなければ、先にチュートリアルを飛ばす">一節だけクリア</button><button data-dbga="skip" title="演習のチュートリアル、チュートリアル2（バイコヌール演習も開く）と準備画面の案内（第2節のあと）を済みにする。準備画面の案内は「とばす」と同じで、巡洋艦の打撃群を戦区軍に置き、緊急援助を渡す（第2節の前なら、援助は第2節のクリアで入る）">チュートリアルスキップ</button><button data-dbga="all">全作戦クリア</button><button data-dbga="funds">資金 +1000</button><button data-dbga="branches" title="物語でまだ開いていない兵科（戦艦・母艦・W.A.S. 部隊）を、研究はせずに開く">全兵科解放</button><button data-dbga="tech">全研究（全兵科を解放）</button><button data-dbga="reset" class="danger" title="進行（クリア・資金・研究）と、艦隊（支隊・打撃群・戦区軍）を最初の状態に戻す">${dbgConfirm?'もう一度押すと戻します':'進行を最初に戻す'}</button></div>
    <p class="dim small">進行を戻しても、編成はそのまま残ります。</p>`;
  b.querySelectorAll('[data-dbg]').forEach(x=>x.onchange=()=>{ dbg[x.dataset.dbg]=x.checked; persistDbg(); renderTitle(); });
  b.querySelectorAll('[data-dbga]').forEach(x=>x.onclick=()=>{ const a=x.dataset.dbga, P=prog();
    if(a!=='reset') dbgConfirm=false;
    /* 一節だけ: the first section not cleared yet counts as won (its reward and aid too). At the start it skips the tutorial (user decision 2026-11-05) */
    /* チュートリアル2 は CAMP に入っていないので、その順番（第一章の終わりのあと、第二章の前）が来たら先にクリアにする（ユーザー指示 2026-12-13） */
    if(a==='one'){ const o=CAMP.find(x=>!cleared(x.id)); if(!tutDone()) P.tutorialCleared=true;
      else if(!cleared(TUT2.id)&&cleared(TUT2.requires)&&(!o||o.requires===TUT2.id)){ P.funds+=TUT2.reward||0; P.cleared.push(TUT2.id); P.flags.groundOpen=true; }
      else if(o){ P.funds+=o.reward||0; P.cleared.push(o.id); if(aidNow(o)) grantAid(o); } }
    /* チュートリアルスキップ: both tutorials count as done; the preparation guide as with its とばす (user decision 2026-11-06) */
    if(a==='skip'){ P.tutorialCleared=true; if(!P.prepDone) finishPrep(true); P.flags.groundOpen=true; if(!cleared(TUT2.id)) P.cleared.push(TUT2.id); }
    /* 全作戦クリア: the preparation guide too, as its とばす (the cruisers go into the army group; 2026-11-06: they were left out, so the
       fast-forward tools fought without them) */
    if(a==='all'){ P.tutorialCleared=true; if(!P.prepDone) finishPrep(true); P.flags.groundOpen=true; if(!cleared(TUT2.id)) P.cleared.push(TUT2.id); }
    if(a==='all') OPS.forEach(o=>{ if(!cleared(o.id)) P.cleared.push(o.id); if(o.aid) P.flags['aid:'+o.id]=true; });
    if(a==='funds') P.funds+=1000;
    /* 全兵科解放: opens every branch the story has not opened yet, without researching anything (user decision 2026-10-04) */
    if(a==='branches') [...BRANCHES,...GROUND_BRANCHES].forEach(br=>{ if(br.need) P.flags[br.need]=true; });
    /* 全研究 also opens the branches the story has not opened yet (戦艦・母艦・W.A.S. 部隊) */
    if(a==='tech'){
      BRANCHES.forEach(br=>{ if(br.need) P.flags[br.need]=true; P.tech[br.id]=TREE.map(n=>n.id); });
      GROUND_BRANCHES.forEach(br=>{ if(br.need) P.flags[br.need]=true; P.groundTech[br.id]=nodesOf(br).map(n=>n.id); });
    }
    /* back to the start: the progress and the fleets (battle groups, armies, army groups) as a new save has them (user decision 2026-10-04) */
    if(a==='reset'){ if(!dbgConfirm){ dbgConfirm=true; renderDebug(); return; } dbgConfirm=false;
      const d=defaults(); Object.assign(save,{seq:d.seq,bgs:d.bgs,armies:d.armies,groups:d.groups,groundOrg:d.groundOrg,prog:newProg(),sortieMenu:d.sortieMenu}); selBg=selArmy=selGroup=selGround=null; sortieGroups=[]; sortieInitialized=false; }
    persist(); renderTitle(); });
}
document.addEventListener('click',e=>{ if(e.target.closest('#dbgT')){ dbgOpen=!dbgOpen; dbgConfirm=false; renderDebug(); } });

/* ---------- tech tree ----------
   tabs: 宇宙軍 / 地上軍 (地上軍 comes later). left: a thin bar of the branches the story has opened.
   right: the tree of the chosen branch, a web of ○ nodes linked by their requirements, scrolled sideways.
   Click a node to open a small window beside it with the details, 研究する and × (user decision 2026-11-05) */
const STAT_NAME={atk:'攻撃',def:'防御',eva:'回避',rng:'射程',aa:'対空照準',vis:'視界',stl:'隠蔽性',spd:'速度'};
const CRAFT_NAME={dmg:'火力',hp:'耐久',eva:'回避'};
const crafts=b=>[...new Set(b.types.flatMap(t=>Object.keys(SHIP[t].hangar||{})))];
const num2=v=>v<1?v.toFixed(2):num(v);
/* node icons: thin line drawings in a 24×24 box, drawn in the node's colour */
const ICONS={
  cap:'<path d="M6 21V4M6 4h11l-2.5 3.5L17 11H6"/>',
  gun:'<path d="M3 15h9l2-2h7v-3h-7l-2-2H3z"/><path d="M6 15v4h4v-4"/>',
  aim:'<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
  armor:'<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="M8.5 11.5l2.5 2.5 4.5-5"/>',
  engine:'<path d="M4 8l6 4-6 4M11 8l6 4-6 4"/><path d="M19 7v10"/>',
  sensor:'<path d="M5 19a10 10 0 0 1 0-14M8.5 15.5a5 5 0 0 1 0-7"/><circle cx="12" cy="12" r="1.6"/><path d="M12 12l8-6"/>',
  fighter:'<path d="M12 3l2 7 7 4v2l-7-2-1 5 2 2v1l-3-1-3 1v-1l2-2-1-5-7 2v-2l7-4z"/>',
  /* W.A.S. (user decision 2026-10-14, design B-1, matching the 3D model; C and D are kept in docs/icons/): a little larger than a
     person. Arms tapering to a point above the shoulders and spread like ハ, joined to the body by thin lines; a cannon over the left
     shoulder (screen right), its box running down behind the body to the waist (drawn behind: nothing hides it but the thin joints),
     a long barrel and a muzzle brake; a rifle in the right hand on the arm's axis, its thick part starting behind the arm's end and
     narrowing as a long slim cone that curves into the barrel (T5); a small head; a chest with a step to the narrow belly; short slim legs with a ^ knee and a
     thruster alongside, joined to the waist by thin lines. Angular armor, lightly filled */
  was:'<g stroke-width="1.2" transform="translate(0 2.48)"><path fill="currentColor" fill-opacity=".3" d="M13.90 4.60 L15.00 4.60 L15.00 11.20 L13.90 11.20 Z"/><path d="M14.45 4.6V-0.6"/><path stroke-width=".6" d="M13.95 -0.6H14.95"/><circle cx="12" cy="7.05" r=".85"/><path stroke-width=".6" d="M10.5 8.7L8.4 7.6M10.75 9.4L8.1 9.3M13.5 8.7l2.1-1.1M13.25 9.4l2.65-.1"/><path stroke-width=".6" d="M11.30 10.60L10.92 11.30M12.70 10.60L13.08 11.30M11.50 11.05L11.26 11.35M12.50 11.05L12.74 11.35"/><g fill="currentColor" fill-opacity=".3"><path d="M10.3 8.0 L13.7 8.0 L13.35 9.5 L12.95 9.75 L12.55 11.2 L12.0 11.7 L11.45 11.2 L11.05 9.75 L10.65 9.5 Z"/><path fill="none" stroke-width=".6" d="M10.6 9.0 L12.0 9.4 L13.4 9.0"/><g transform="rotate(14 7.55 5.8)"><path d="M8.2 2.8 L7.0 5.8 L6.25 9.8 L6.25 12.2 L7.32 15.0 L8.85 12.4 L8.85 9.6 L8.5 5.2 Z"/><path fill="none" stroke-width=".6" d="M6.7 8.0 L8.75 7.2"/><path fill="currentColor" fill-opacity=".3" d="M6.74 15.36 L6.86 13.79 L7.32 15.00 L7.95 13.93 L7.84 15.44 L7.79 15.56 L7.73 15.68 L7.67 15.80 L7.61 15.93 L7.54 16.08 L7.47 16.24 L7.41 16.43 L7.35 16.65 L7.29 16.90 L7.24 17.19 L7.20 17.52 L7.16 17.90 L7.08 17.51 L7.09 17.17 L7.08 16.88 L7.06 16.63 L7.03 16.40 L6.99 16.21 L6.95 16.04 L6.90 15.88 L6.86 15.74 L6.81 15.61 L6.78 15.49 Z"/><path fill="none" d="M7.11 17.89L7.02 19.19"/></g><g transform="rotate(-14 16.45 5.8)"><path d="M15.8 2.8 L17.0 5.8 L17.75 9.8 L17.75 12.2 L16.68 15.0 L15.15 12.4 L15.15 9.6 L15.5 5.2 Z"/><path fill="none" stroke-width=".6" d="M17.3 8.0 L15.25 7.2"/></g><path d="M10.82 11.3 L11.24 11.3 L11.54 11.93 L11.54 13.91 L11.66 16.25 L10.1 16.25 L10.28 13.91 L10.4 12.29 Z"/><path d="M13.18 11.3 L12.76 11.3 L12.46 11.93 L12.46 13.91 L12.34 16.25 L13.9 16.25 L13.72 13.91 L13.6 12.29 Z"/><path d="M10.1 11.8 L10.15 12.9 L10.05 13.9 L9.95 15.1 L9.1 15.1 L9.25 13.9 L9.4 12.9 Z"/><path d="M13.9 11.8 L13.85 12.9 L13.95 13.9 L14.05 15.1 L14.9 15.1 L14.75 13.9 L14.6 12.9 Z"/><path fill="none" stroke-width=".6" d="M10.33 14.18 L10.91 13.55 L11.49 14.18 M13.67 14.18 L13.09 13.55 L12.51 14.18 M9.18 14.5 L10.0 14.5 M14.82 14.5 L14.0 14.5"/></g></g>',
  deck:'<path d="M3 15h18l-2 4H5zM6 15V9h12v6M9 9V6h6v3"/>',
  supply:'<path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5"/><path d="M9 12h6M12 9v6"/>',
  flak:'<path d="M12 21v-6M8 21h8"/><path d="M12 15l-5-9M12 15l5-9"/><circle cx="6" cy="4" r="1.2"/><circle cx="18" cy="4" r="1.2"/>',
  stealth:'<path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.5"/><path d="M4 20L20 4"/>',
  // 地上軍の技術ツリー専用アイコン（24×24、線画）
  g_power:'<path d="M12 3c2.3 2.4 3.5 5.4 3.5 8.5V19h-7v-7.5C8.5 8.4 9.7 5.4 12 3z"/><path d="M8.5 15.5h7M7 19h10"/>',
  g_pen:'<path d="M14 4v5M14 15v5M3.5 12h16M15.5 8.5L20.5 12l-5 3.5"/><path d="M14 9l2.5-2M14 15l2.5 2"/>',
  g_rof:'<path d="M7 6.5h4.5v3H7zM10.5 10.5H15v3h-4.5zM14 14.5h4.5v3H14z"/><path d="M3.5 8h2M3.5 12h5M3.5 16h8.5"/>',
  g_hp:'<path d="M4.5 7h15v10h-15zM4.5 7l7.5 10 7.5-10M4.5 17L12 7l7.5 10"/>',
  g_armor:'<path d="M4 18l3.8-12h4.2L8.2 18zM11 18l3.8-12H19l-3.8 12z"/><path d="M17.8 18l2.5-8"/>',
  g_mob:'<path d="M6.5 9h11a3.5 3.5 0 0 1 0 7h-11a3.5 3.5 0 0 1 0-7z"/><circle cx="7.5" cy="12.5" r="1.4"/><circle cx="12" cy="12.5" r="1.4"/><circle cx="16.5" cy="12.5" r="1.4"/><path d="M3.5 6h5M5.5 19h6"/>',
  g_blast:'<path d="M12 6.5l1.3 3.2 3.3-.9-2.2 2.8 2.6 2.1-3.4-.2L12 17.5l-1.6-4-3.4.2 2.6-2.1-2.2-2.8 3.3.9z"/><path d="M4.5 12a7.5 7.5 0 0 1 2.2-5.3M17.3 6.7a7.5 7.5 0 0 1 2.2 5.3M19.5 12a7.5 7.5 0 0 1-2.2 5.3M6.7 17.3A7.5 7.5 0 0 1 4.5 12"/>',
  g_volley:'<path d="M4.5 16.5l6-6M7.5 9.5l3 1-1 3M8.5 19.5l6-6M11.5 12.5l3 1-1 3M12.5 13.5l6-6M15.5 6.5l3 1-1 3"/>',
  g_drone:'<path d="M8 8l8 8M16 8l-8 8"/><circle cx="6.8" cy="6.8" r="2.2"/><circle cx="17.2" cy="6.8" r="2.2"/><circle cx="6.8" cy="17.2" r="2.2"/><circle cx="17.2" cy="17.2" r="2.2"/><path d="M12 13.5c0 3 1.8 4.8 4.5 6"/>',
  g_bridge:'<path d="M3 14.5h18M5 14.5l3.5-6 3.5 6 3.5-6 3.5 6M8.5 8.5h7"/><path d="M4 18.5c2-1 4 1 6 0s4 1 6 0 2.5.5 4 0"/>',
  g_supair:'<path d="M8.5 6h5l1 3v5.5L11 19l-3.5-4.5V9zM8 6l1-2.5h4L14 6"/><path d="M17.5 8.5l2.5-1.5M17.5 12H20.5M17.5 15.5l2.5 1.5"/>',
};
const icon=k=>`<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]||ICONS.cap}</svg>`;
const num=v=>(Math.round(v*10)/10).toFixed(1);
/* one line for the tooltip: what a node raises */
const effShort=(b,n)=>n.deploy==='masc'?'強襲母艦を編成できるようになる':n.add&&n.add.out?'同時に出撃できる隊 +1'
  :n.add&&n.add.turn?'補給が速くなる'
  :n.cap?`出撃上限 +${b.steps[n.cap].cap-b.steps[n.cap-1].cap}隻`
  :n.craft?Object.keys(n.add).map(k=>`${D.crafts[n.craft].name} ${CRAFT_NAME[k]} +${num2(D.crafts[n.craft][k]*n.add[k])}`).join('・')
  :Object.keys(n.add).map(k=>`${STAT_NAME[k]} +${b.types.map(t=>num(SHIP[t][k]*n.add[k])).join('/')}`).join('・');
let techForce='space', techBr=null, techSel=null;
const GROUND_STAT_NAME={power:'火力',pen:'貫通',hp:'耐久',armor:'装甲',rof:'射撃速度・装填',mob:'機動・回避',blast:'爆風半径',volley:'斉射間隔',drone:'ドローン行動半径',bridge:'仮設橋の耐久',supportAir:'爆弾・フレア搭載数'};
function groundTechStats(kind,stage){
  const f={groundKind:kind,team:0,groundTechStage:stage},rules=groundRulesFor(f,DATA_GROUND);
  const unit=groundUnitRules(f,DATA_GROUND),strike=rules.strike[kind];
  const speed=rules.airCombat.cruiseKmSec[kind];
  const stats={'耐久':dataNum(unit.hp)};
  if(unit.armor!=null)stats['装甲']=typeof unit.armor==='number'?dataNum(unit.armor):`${dataNum(unit.armor.front)} / ${dataNum(unit.armor.side)} / ${dataNum(unit.armor.top)}`;
  stats['速さ']=dataGroundSpeedKmh(speed?speed*GROUND_SCALE:unit.speed)+' km/h';
  if(unit.evasion!=null)stats['回避']=Math.round(unit.evasion*100)+'%';
  if(unit.dmg||unit.weapons?.length||unit.bombs||strike?.damagePerBody){
    const powers=unit.weapons?.map(w=>dataNum(w.power))??[];
    if(unit.bombs)powers.push(dataNum(unit.bombs.damagePerBody));
    if(!powers.length)powers.push(dataNum(strike?.damagePerBody??unit.dmg));
    stats['威力']=powers.join(' / ');
  }
  const pens=unit.weapons?.filter(w=>w.pen!=null).map(w=>dataNum(w.pen))??[];
  if(kind==='scout'){const d=groundDroneSpec(f,DATA_GROUND);pens.push(dataNum(d.weapon.pen));}
  if(pens.length)stats['貫通']=pens.join(' / ');
  if(unit.dmg||unit.weapons?.length)stats['射撃間隔']=dataNum(rules.bands.fireEvery)+' 秒';
  if(strike){
    stats['砲爆撃の装填']=dataNum(strike.reload)+' 秒';
    if(strike.initial?.radius!=null)stats['爆風半径']=Math.round(strike.radius*250)+' m';
    if(strike.initial?.burstInterval!=null)stats['斉射間隔']=dataNum(strike.burstInterval)+' 秒';
    if(strike.initial?.bombsPerPass!=null)stats['爆弾数']=strike.bombsPerPass+' 発';
  }
  if(unit.countermeasures?.initial?.flaresPerAircraft!=null)stats['フレア']=unit.countermeasures.flaresPerAircraft+' 発';
  if(kind==='scout')stats['ドローン行動半径']=dataNum(groundDroneRangeKm(f,DATA_GROUND))+' km';
  if(kind==='engineer')stats['仮設橋の耐久']=dataNum(rules.engineering.hp);
  return stats;
}
function groundTechRows(branch,stage,next=stage,onlyChanged=false){
  const rows=branch.types.map(kind=>{
    const from=groundTechStats(kind,stage),to=groundTechStats(kind,next);
    const items=Object.entries(from).filter(([label,value])=>!onlyChanged||value!==to[label]);
    if(onlyChanged&&!items.length)return '';
    return `<div class="trrow"><span class="tname">${esc(DATA_GROUND.unitTypes[kind].name)}</span>`+
      items.map(([label,value])=>`<i>${label} <em>${value}${value===to[label]?'':' → '+to[label]}</em></i>`).join('')+'</div>';
  }).filter(Boolean);
  return rows.join('');
}
/* the tree view (user decision 2026-10-04): drag with the left button to move it up, down and sideways, the wheel to zoom.
   tv = {br, x, y, z}: the branch shown, the offset of the tree in its box and the zoom */
let tv=null, treeDragged=false, treeWired=false, treeSize=null;
const TREE_Z=[.4,1.8];
function fitTree(br,cw,ch){ const box=document.getElementById('trScroll'), W=box.clientWidth||900, H=box.clientHeight||480;
  const z=Math.max(TREE_Z[0],Math.min(1,(H-8)/ch,(W-8)/cw)); tv={br,x:8,y:Math.max(4,(H-ch*z)/2),z}; }
function placeTree(){ document.getElementById('trCv').style.transform=`translate(${tv.x}px,${tv.y}px) scale(${tv.z})`; placeInfo(); }
/* the node window sits right of its node, or left when there is no room, inside the tree box */
function placeInfo(){ const info=document.getElementById('tInfo'), nd=techSel&&document.querySelector(`#trCv [data-node="${techSel}"] .orb`);
  if(info.hidden||!nd) return; const pb=info.parentElement, sc=document.getElementById('trScroll'), w=info.offsetWidth, h=info.offsetHeight;
  /* the menu is scaled with CSS zoom: screen rects are divided by it to get the box's own px */
  const k=pb.getBoundingClientRect().width/pb.offsetWidth||1, box=pb.getBoundingClientRect(), o=nd.getBoundingClientRect();
  const L=(o.left-box.left)/k, R=(o.right-box.left)/k, M=((o.top+o.bottom)/2-box.top)/k, x0=sc.offsetLeft, y0=sc.offsetTop;
  info.style.left=(R+16+w<=x0+sc.offsetWidth-8?R+16:Math.max(x0+8,L-16-w))+'px';
  info.style.top=Math.max(y0+8,Math.min(y0+sc.offsetHeight-h-8,M-h/2))+'px'; }
function wireTree(){
  if(treeWired) return; treeWired=true;
  const box=document.getElementById('trScroll'); let drag=null;
  box.addEventListener('pointerdown',e=>{ if(e.button!==0) return; drag={x:e.clientX,y:e.clientY,tx:tv.x,ty:tv.y}; treeDragged=false; });
  addEventListener('pointermove',e=>{ if(!drag) return; const dx=e.clientX-drag.x, dy=e.clientY-drag.y;
    if(!treeDragged&&Math.hypot(dx,dy)<4) return; treeDragged=true; box.classList.add('drag'); tv.x=drag.tx+dx; tv.y=drag.ty+dy; placeTree(); });
  addEventListener('pointerup',()=>{ if(!drag) return; drag=null; box.classList.remove('drag'); setTimeout(()=>treeDragged=false,0); });
  /* zoom around the pointer */
  box.addEventListener('wheel',e=>{ e.preventDefault(); const r=box.getBoundingClientRect(), mx=e.clientX-r.left, my=e.clientY-r.top;
    const z=Math.max(TREE_Z[0],Math.min(TREE_Z[1],tv.z*Math.exp(-e.deltaY*.0015))), k=z/tv.z;
    tv.x=mx-(mx-tv.x)*k; tv.y=my-(my-tv.y)*k; tv.z=z; placeTree(); },{passive:false});
  /* the ＋ − 全体 buttons at the corner (user 2026-11-06): ＋ − zoom round the middle of the box, 全体 fits the whole tree again */
  document.querySelectorAll('.tzoom [data-tz]').forEach(bt=>bt.onclick=()=>{ const a=bt.dataset.tz;
    if(a==='fit'){ if(treeSize) fitTree(tv.br,treeSize.cw,treeSize.ch); placeTree(); return; }
    const mx=box.clientWidth/2, my=box.clientHeight/2, z=Math.max(TREE_Z[0],Math.min(TREE_Z[1],tv.z*(a==='in'?1.25:.8))), k=z/tv.z;
    tv.x=mx-(mx-tv.x)*k; tv.y=my-(my-tv.y)*k; tv.z=z; placeTree(); });
}
function renderTech(){
  const P=prog(), F=D.techForces, force=F.find(f=>f.id===techForce)||F[0];
  const ground=force.id==='ground', branches=ground?GROUND_BRANCHES:BRANCHES;
  document.getElementById('techNote').textContent=(ground?'兵科ごとに資金で研究し、自編成の部隊の性能を上げます。'
    :'資金で研究し、出撃上限と、自分で編成した艦隊の能力（最初は最大の3割）を上げます。')+
    '線の先は、つながる元をすべて研究すると始められます。数値は仮。';
  document.getElementById('techFunds').innerHTML=`資金 <b>${P.funds.toLocaleString()}</b>`;
  document.getElementById('forceTabs').innerHTML=F.map(f=>`<button role="tab" data-force="${f.id}" aria-selected="${f===force}">${esc(f.name)}</button>`).join('');
  document.querySelectorAll('#forceTabs [data-force]').forEach(x=>x.onclick=()=>{ techForce=x.dataset.force; techSel=null; renderTech(); });
  const open=branches.filter(branchOpen);
  if(!open.includes(techBr)) techBr=open[0];
  const b=techBr;
  document.getElementById('brBar').innerHTML=branches.map(x=>`<button data-br="${x.id}" aria-pressed="${x===b}" ${branchOpen(x)?'':'disabled'}><span class="marks">${x.types.map(ground?groundMark:mark).join('')}</span><b>${esc(x.name)}</b>${ground?(branchOpen(x)?'':`<span>${esc(x.needText||'未解放')}</span>`):`<span>${branchOpen(x)?`上限${branchCap(x)}隻`:esc(x.needText||'未解放')}</span>`}</button>`).join('');
  document.querySelectorAll('#brBar [data-br]').forEach(x=>x.onclick=()=>{ techBr=branches.find(y=>y.id===x.dataset.br); techSel=null; renderTech(); });
  /* the branch now: each ship class's stats as numbers (the final form is not shown) */
  const stage=ground?groundResearchStage(b):null;
  document.getElementById('trSum').innerHTML=ground
    ?`<div class="trhead"><b>${esc(b.name)}</b><button type="button" id="techTerrainBtn" class="tr-terrain-btn" aria-haspopup="dialog">地形と移動の倍率</button></div>`+groundTechRows(b,stage)+
      // 地形と移動の倍率（前は地上戦の左下の地形タブにあった表。ユーザー決定 2026-12-10 で戦闘の画面から外し、ここのボタンで開くポップアップに置く）
      `<div class="tr-terrain" id="techTerrainPop" role="dialog" aria-label="地形と移動の倍率（地上戦）" hidden><div class="trt-head"><b>地形と移動の倍率（地上戦）</b><button type="button" id="techTerrainClose" aria-label="閉じる">×</button></div><div class="gt-legend" id="techTerrain"></div></div>`
    :`<div class="trhead"><b>${esc(b.name)}</b><span>出撃上限 ${branchCap(b)}隻${b.id==='was'?`・強襲母艦 ${mascCap()}隻`:''}</span></div>`+
    b.types.map(t=>`<div class="trrow"><span class="tname">${SHIP[t].name}</span>${RATED.map(k=>`<i>${STAT_NAME[k]} <em>${num(SHIP[t][k]*statRate(b,k))}</em></i>`).join('')}</div>`).join('')+
    crafts(b).map(c=>{ const o=craftOwner(c)||b; return `<div class="trrow"><span class="tname">${D.crafts[c].name}</span>${o===b?CRAFT_STATS.map(k=>`<i>${CRAFT_NAME[k]} <em>${num2(D.crafts[c][k]*craftRate(b,c,k))}</em></i>`).join(''):`<i>機体の研究は${esc(o.name)}</i>`}`+
      `<i>出撃 <em>${craftOut(b,c)}</em>隊</i><i>補給 <em>${num(D.crafts[c].rearm/craftTurn(b))}</em>秒</i></div>`; }).join('');
  if(ground&&typeof groundMapBuildLegend==='function'){ try{ groundMapBuildLegend({terrain:{cells:['山岳']},objects:{fords:[1]}},document.getElementById('techTerrain')); }catch(e){ console.warn('地形の表',e); } }
  if(ground){ const pop=document.getElementById('techTerrainPop'),btn=document.getElementById('techTerrainBtn');
    const show=on=>{ pop.hidden=!on; btn.setAttribute('aria-expanded',on); };
    btn.onclick=e=>{ e.stopPropagation(); show(pop.hidden); };
    document.getElementById('techTerrainClose').onclick=()=>show(false);
    pop.onclick=e=>e.stopPropagation(); }
  /* the web: nodes at (col,row), a curve from each requirement to the node */
  const R=21, PADX=80, PADY=10;
  const NODES=nodesOf(b), ROWS=[...new Set(NODES.map(n=>n.row))].sort((x,y)=>x-y);
  const findNode=id=>NODES.find(n=>n.id===id);
  const cols=Math.max(...NODES.map(n=>n.col))+1, rows=ROWS.length;
  /* the rows spread to fill the box's height (user 2026-11-05: more room between the rows), at least 84 apart */
  const RH=Math.min(130,Math.max(84,((document.getElementById('trScroll').clientHeight||480)-8-PADY*2-R*2-30)/Math.max(1,rows-1)));
  /* the columns spread to fill the box at the zoom its height allows (user 2026-11-04: use the room on the right) */
  const box=document.getElementById('trScroll'), bh=PADY*2+(rows-1)*RH+R*2+30, bz=Math.max(TREE_Z[0],Math.min(1,((box.clientHeight||480)-8)/bh));
  const CW=Math.max(168,(((box.clientWidth||900)-8)/bz-PADX*2)/Math.max(1,cols-1));
  const at=n=>({x:PADX+n.col*CW, y:PADY+R+ROWS.indexOf(n.row)*RH});
  /* the lines (user decision 2026-11-06, 見本の案C「合流」): a smooth S curve from the right of the source to a point JOIN short of the
     node's left, then one straight stub into it, so the lines of a node's requirements meet there (#288 had straight runs and 45° slants) */
  const JOIN=30;
  const edges=NODES.flatMap(n=>n.req.filter(findNode).map(r=>{ const p=at(findNode(r)), q=at(n), x1=p.x+R, j=q.x-R-JOIN, m=(x1+j)/2;
    const st=nodeDone(b,findNode(r))?(nodeDone(b,n)?'on':'ready'):'';
    /* the deployment of the assault carriers sits below the tree: its long line from the first sortie-limit node goes round the left and
       bottom edges of the tree (rounded corners) instead of crossing it, into the node from below */
    const k=10, by=q.y+24;
    const d=n.deploy==='masc'&&r==='cap1'?`M${p.x-R} ${p.y}H${8+k}Q8 ${p.y} 8 ${p.y+k}V${by-k}Q8 ${by} ${8+k} ${by}H${q.x-k}Q${q.x} ${by} ${q.x} ${by-k}V${q.y+R}`
      :`M${x1} ${p.y}C${m} ${p.y} ${m} ${q.y} ${j} ${q.y}H${q.x-R}`;
    return `<path d="${d}" class="${st} ${techSel===n.id?'req':techSel===r?'next':''}"/>`; })).join('');
  const selN=findNode(techSel);
  const gTip=n=>n.unlockUnit?`編成で${DATA_GROUND.unitTypes[n.unlockUnit]?.name||n.unlockUnit}を選べるようになる`:Object.keys(n.add||{}).map(k=>GROUND_STAT_NAME[k]||k).join('・');
  const nodes=NODES.map(n=>{ const p=at(n), done=nodeDone(b,n), can=nodeOpen(b,n), sel=techSel===n.id, pre=selN&&selN.req.includes(n.id);
    return `<button class="tn ${done?'done':can?'can':''} ${sel?'sel':''} ${pre?'pre':''}" data-node="${n.id}" style="left:${p.x}px;top:${p.y}px" aria-pressed="${sel}" title="${esc(nodeName(b,n))}　${done?'研究済み':`資金${nodeCost(b,n)}`}　${esc(ground?gTip(n):effShort(b,n))}"><i class="orb">${icon(n.icon)}</i><b>${esc(nodeName(b,n))}</b></button>`; }).join('');
  const cv=document.getElementById('trCv'), cw=PADX*2+(cols-1)*CW, ch=PADY*2+(rows-1)*RH+R*2+30;
  cv.style.width=cw+'px'; cv.style.height=ch+'px';
  /* a new branch starts fitted to the box (no vertical scroll); then it is dragged and zoomed freely (treeView) */
  treeSize={cw,ch}; if(!tv||tv.br!==b.id) fitTree(b.id,cw,ch); placeTree(); wireTree();
  cv.innerHTML=`<svg class="tedges" width="100%" height="100%" aria-hidden="true">${edges}</svg>${nodes}`;
  cv.querySelectorAll('[data-node]').forEach(x=>x.onclick=()=>{ if(treeDragged) return; techSel=x.dataset.node; renderTech(); });
  /* the chosen node */
  const info=document.getElementById('tInfo'), n=findNode(techSel);
  info.hidden=!n; if(!n) return;
  const done=nodeDone(b,n), can=nodeOpen(b,n), cost=nodeCost(b,n);
  const eff=ground?(n.unlockUnit?`<p>編成で${esc(DATA_GROUND.unitTypes[n.unlockUnit]?.name||n.unlockUnit)}を選べるようになる</p>`:groundTechRows(b,done?groundResearchStage(b,null,n):stage,done?stage:groundResearchStage(b,n),true))
    :n.deploy==='masc'?`強襲母艦を編成できるようになる（出撃上限 0 → 1隻。${esc(nodeName(b,nodeById('cap2')))}で2、${esc(nodeName(b,nodeById('cap3')))}で3）`:n.cap?`${esc(b.name)}の出撃上限 ${b.steps[n.cap-1].cap} → ${b.steps[n.cap].cap}隻`
    :n.add&&n.add.out?crafts(b).map(c=>{ const now=craftOut(b,c), from=done?now-1:now; return `${D.crafts[c].name} 同時に出撃できる隊　${from} → ${from+1}`; }).join('<br>')
    :n.add&&n.add.turn?crafts(b).map(c=>{ const C=D.crafts[c], from=craftTurn(b)-(done?n.add.turn:0), to=Math.min(1,from+n.add.turn);
      return `${C.name} 補給　${num(C.rearm/from)} → ${num(C.rearm/to)}秒、次の隊の発進間隔　${num(C.cd/from)} → ${num(C.cd/to)}秒`; }).join('<br>')
    :n.craft?Object.keys(n.add).map(k=>{ const C=D.crafts[n.craft], from=craftRate(b,n.craft,k)-(done?n.add[k]:0), to=Math.min(1,from+n.add[k]);
      return `${C.name} ${CRAFT_NAME[k]}　${num2(C[k]*from)} → ${num2(C[k]*to)}（+${num2(C[k]*(to-from))}）`; }).join('<br>')
    :Object.keys(n.add).map(k=>{ const from=statRate(b,k)-(done?n.add[k]:0), to=Math.min(1,from+n.add[k]);
      return `${STAT_NAME[k]}　${b.types.map(t=>`${SHIP[t].name} ${num(SHIP[t][k]*from)} → ${num(SHIP[t][k]*to)}（+${num(SHIP[t][k]*(to-from))}）`).join('、')}`; }).join('<br>');
  /* prerequisites (all of them, marked done or not) and what this one leads to */
  const reqs=n.req.length?n.req.map(r=>{ const x=findNode(r), ok=nodeDone(b,x); return `<span class="${ok?'ok':'ng'}">${ok?'✓':'✗'} ${esc(nodeName(b,x))}</span>`; }).join(''):'<span class="ok">なし（最初から研究できる）</span>';
  const leads=NODES.filter(c=>c.req.includes(n.id)).map(c=>esc(nodeName(b,c)));
  info.innerHTML=`<button class="tx" id="tClose" aria-label="閉じる">×</button><div><b>${esc(nodeName(b,n))}</b>${ground?eff:`<p>${eff}</p>`}<p class="treq">前提の研究：${reqs}</p>${leads.length?`<p class="dim">この先：${leads.join('・')}</p>`:''}</div>`+
    `<div class="tact">${done?'<em>研究済み</em>':`<span>資金 ${cost}</span><button id="tRes" ${can&&P.funds>=cost?'':'disabled'}>研究する</button>${can&&P.funds<cost?'<em class="dim">資金が足りません</em>':''}`}</div>`;
  document.getElementById('tClose').onclick=()=>{ techSel=null; renderTech(); };
  placeInfo();
  const r=document.getElementById('tRes'); if(r) r.onclick=()=>{ if(!nodeOpen(b,n)||P.funds<cost) return; P.funds-=cost; techOf(b).push(n.id); persist(); renderTech(); };
}
/* the mouse wheel scrolls the tree sideways */
document.addEventListener('wheel',e=>{ const sc=e.target.closest&&e.target.closest('#trScroll'); if(!sc||Math.abs(e.deltaX)>Math.abs(e.deltaY)) return;
  if(sc.scrollWidth>sc.clientWidth){ e.preventDefault(); sc.scrollLeft+=e.deltaY; } },{passive:false});

/* ---------- sortie ---------- */
function renderMode(){}  /* オフラインの下の薄い字は出さない（ユーザー指示 2026-12-13） */
function groupSummary(g){ return g.members.map(m=>armyById(m.army)).filter(Boolean); }
function sortieSections(){
  const sections=[{id:'第一章',title:'無重力',ops:[]},{id:'第二章',title:'重力',ops:[]},{id:'演習',title:'',ops:[]}];
  const camp=tutDone()?CAMP:[TUT,...CAMP], ex=[TUT2,...OPS.filter(o=>!o.chapter&&(!o.hidden||dbg.free&&o.debug))];
  camp.forEach(o=>{ const id=o.chapter?.split(' ')[0]||'第一章'; let section=sections.find(s=>s.id===id);
    if(!section){ section={id,title:o.chapterTitle||'',ops:[]}; sections.splice(sections.length-1,0,section); }
    if(o.chapterTitle) section.title=o.chapterTitle; section.ops.push(o); });
  sections.find(s=>s.id==='演習').ops=tutDone()?[TUT,...ex]:ex;
  return sections;
}
const sortieUnseen=o=>opOpen(o)&&!opDone(o)&&!save.sortieMenu.seen.includes(o.id);
function seeSortie(ops){
  save.sortieMenu.seen=[...new Set([...save.sortieMenu.seen,...ops.filter(opOpen).map(o=>o.id)])]; persist();
}
function renderSortie(){
  /* the campaign first, then the exercises; a locked operation shows how it opens. At first the next one to play is chosen */
  const sections=sortieSections(), camp=tutDone()?CAMP:[TUT,...CAMP], list=sections.flatMap(s=>s.ops);
  if(!list.some(o=>o.id===sortieOp&&opOpen(o))) sortieOp=(camp.find(o=>!opDone(o)&&opOpen(o))||list.find(opOpen)||list[0]).id;
  const ol=document.getElementById('opList');
  const nextOp=tutDone()?CAMP.find(o=>!cleared(o.id)):TUT;
  const card=o=>{ const ok=opOpen(o), done=opDone(o), i=CAMP.indexOf(o), need=opRequirement(o);
    const why=!tutDone()?'チュートリアルをクリアで解放':need?`${opLabel(need===TUT2.id?TUT2:OPS.find(x=>x.id===need))}をクリアで解放`:i>0?`${opLabel(CAMP[i-1])}をクリアで解放`:unlocked('fleet')?'技術ツリーで研究を1つ終えると解放':unlockText('fleet');
    return `<button class="plate op ${o.id===sortieOp?'sel':''} ${ok?'':'locked'}" data-op="${o.id}" aria-pressed="${o.id===sortieOp}" ${ok?'':'disabled'}><span>${o.chapter?esc(o.chapter.replace(/^第[一二]章 /,'')):'演習'}</span><b>${ok?'':LOCK}${esc(o.card||o.name)}</b><span class="op-status">${done?'クリア済み':!ok?esc(why):o===nextOp?'次の作戦':''}</span></button>`; };
  const scroll=ol.scrollTop;
  ol.innerHTML=sections.map((s,i)=>{ const open=!save.sortieMenu.closed[s.id], fresh=s.ops.some(sortieUnseen);
    return `<section class="op-section" data-section="${esc(s.id)}"><button class="grp op-tab ${fresh?'unseen':''}" data-op-section="${esc(s.id)}" aria-expanded="${open}" aria-controls="opRows${i}"><span class="op-fold" aria-hidden="true">${open?'−':'＋'}</span><span>${esc(s.id+(s.title?'　'+s.title:''))}</span>${fresh?'<span class="op-new">新規</span>':''}</button><div class="op-rows" id="opRows${i}" ${open?'':'hidden'}>${s.ops.length?s.ops.map(card).join(''):'<p class="empty">準備中</p>'}</div></section>`; }).join('');
  const choose=id=>{ const o=list.find(o=>o.id===id); if(!o||!opOpen(o)) return;
    sortieOp=id; save.sortieMenu.closed[sections.find(s=>s.ops.includes(o)).id]=false; seeSortie([o]); renderSortie(); };
  ol.querySelectorAll('[data-op-section]').forEach(b=>b.onclick=()=>{ const s=sections.find(s=>s.id===b.dataset.opSection), open=!!save.sortieMenu.closed[s.id];
    save.sortieMenu.closed[s.id]=!open; if(open) seeSortie(s.ops); else persist(); renderSortie();
    ol.querySelector(`[data-op-section="${s.id}"]`).focus({preventScroll:true}); });
  ol.querySelectorAll('[data-op]').forEach(b=>b.onclick=()=>{ choose(b.dataset.op); ol.querySelector(`[data-op="${b.dataset.op}"]`).focus({preventScroll:true}); });
  ol.scrollTop=scroll;
  const op=list.find(o=>o.id===sortieOp), done=opDone(op);
  document.getElementById('opDetail').innerHTML=`<span class="ch">${esc(op.tag||op.chapter||'演習　架空の宙域')}</span><h3>${esc(op.name)}</h3>${op.chapter||op.tag?`<span class="when">${esc(op.date)}　${esc(op.start)} 開始</span>`:''}<p>${esc(op.summary)}</p><p class="thr">${op.ground?'':scaleText(op)}${esc(op.threat)}</p>`;
  document.getElementById('opReward').innerHTML=op===TUT?'報酬　なし':`報酬　資金 <b>${op.reward||0}</b>${done?`（再戦は${Math.round((op.reward||0)*replayRate(op))}）`:''}`;
  WOS_BG.focus(op,list.filter(o=>o.place&&opOpen(o)),choose);
  const fixedOp=op.forces==='fixed'?op:null;
  const bb=document.getElementById('goBrief');
  if(bb){ bb.hidden=!op.briefing; bb.onclick=bb.hidden?null:()=>{ briefingSlide=0; show('briefing'); }; }
  const qb=document.getElementById('goQuick'); qb.hidden=!!fixedOp||!!op.chapter||!op.quick;
  if(!qb.hidden) qb.onclick=()=>{ if(window.WOS){ running={quick:true}; window.WOS.start(op.ground?{op:op.id,fleets:op.quick,quickOrg:true}:{op:op.id}); } };
  document.getElementById('fixedNote').textContent=fixedOp?`この作戦は決まった${fixedOp.ground?'部隊':'艦隊'}で戦います：`+fixedOp.quick.map(f=>f.name).join('・'):'';
  const btn=document.getElementById('goBattle');
  btn.onclick=()=>{ if(op===TUT2){ running={op:TUT2_BASE.id,progress:TUT2.id};window.WOS.start({op:TUT2_BASE.id,tutorial:true}); }
    else if(usesGroundForces(op)){ groundSortieExcluded.clear(); groundTestPick=false; show('forces'); }
    else if(op.ground){ running={op:op.id};window.WOS.start({op:op.id, flags:storyFlags()}); } else if(op===TUT){ if(window.WOS) simBoot(()=>{ running={op:'charybdis',tutorial:true}; window.WOS.start({op:'charybdis',tutorial:true}); }); } else if(fixedOp){ if(window.WOS){ running={op:fixedOp.id}; window.WOS.start({op:fixedOp.id, flags:storyFlags()}); } } else { if(!sortieInitialized){ sortieGroups=save.groups[0]?[save.groups[0].id]:[]; sortieInitialized=true; } show('forces'); } };
}
function renderForces(){
  const op=OPS.find(o=>o.id===sortieOp), load=document.getElementById('sgLoad'); load.innerHTML='';
  const ground=usesGroundForces(op), map=document.getElementById('groundForcesMap'), dock=document.getElementById('dockCanvas');
  map.hidden=!ground; dock.hidden=ground;
  map.parentElement.classList.toggle('ground-forces',ground);
  map.parentElement.querySelector('.sortie-heading span').textContent=ground?'出撃する旅団':'出撃する戦区軍';
  document.getElementById('forcesCreate').textContent=ground?'＋ 部隊編成で旅団を作る':'＋ 部隊編成で戦区軍を作る';
  document.getElementById('forcesName').textContent=(op.chapter||'演習')+'　'+op.name;
  const pick=document.getElementById('forcesPick'); pick.hidden=true; pick.innerHTML='';
  if(ground){ renderGroundForces(op,load,map); return; }
  document.getElementById('forcesDetail').innerHTML=`<span class="ch">${esc(op.chapter||'演習')}</span><h3>${esc(op.name)}</h3><p>${scaleText(op)}${esc(op.threat)}</p>`;
  document.getElementById('forcesOrg').hidden=document.getElementById('forcesCreate').hidden=!unlocked('fleet');
  /* several army groups may sortie together while the ships of each branch stay within the limit (user decision 2026-10-04).
     Two groups that share an army cannot go out together: once one is chosen, the other is dimmed */
  sortieGroups=sortieGroups.filter(id=>save.groups.some(g=>g.id===id));
  const el=document.getElementById('sgList');
  /* before 部隊編成 opens and something is researched, an exercise is fought only with クイック出撃 (user decision 2026-10-13: own army groups after a research) */
  const exOp=OPS.some(o=>o.id===sortieOp&&!o.chapter);
  if(!(exOp?ownExercise():unlocked('fleet'))&&!dbg.free){ el.innerHTML=`<p class="empty">自分の戦区軍での出撃は、${unlocked('fleet')?'技術ツリーで研究を1つ終えると解放':esc(unlockText('fleet'))}。今はクイック出撃（用意された艦隊）で戦えます。</p>`;
    const btn=document.getElementById('forcesBattle'); btn.disabled=true; btn.onclick=null; WOS_DOCK.draw(document.getElementById('dockCanvas'),[]); return; }
  const chosen=sortieGroups.map(id=>save.groups.find(g=>g.id===id)), clashes=g=>!sortieGroups.includes(g.id)&&chosen.some(h=>shareArmy(g,h));
  el.innerHTML=save.groups.length?save.groups.map(g=>{ const arms=groupSummary(g); const ships=arms.reduce((s,a)=>s+armyStats(a).ships,0), on=sortieGroups.includes(g.id), cl=clashes(g);
    return `<button class="sgcard ${on?'sel':''} ${cl?'clash':''}" data-sg="${g.id}" aria-pressed="${on}" ${cl?'disabled':''}>${cl?'<i class="clashnote">同一支隊を含みます</i>':''}<b>${esc(g.name)}</b><em>${arms.length}個打撃群・${ships}隻・速度同期${g.sync?'あり':'なし'}</em><span class="forces-marks">${arms.map(a=>`<i title="${esc(a.name)}">${armyMain(a)?mark(armyMain(a)):''}<small>${esc(shortName(a.name,'打撃群'))}</small></i>`).join('')||'打撃群が未配置'}</span></button>`;}).join('')
    :'<p class="empty">戦区軍がありません。部隊編成で作成してください。</p>';
  el.querySelectorAll('[data-sg]').forEach(b=>b.onclick=()=>{ const id=b.dataset.sg; sortieGroups=sortieGroups.includes(id)?sortieGroups.filter(x=>x!==id):[...sortieGroups,id]; renderForces(); });
  /* the sortie limit per branch (tech tree), for all the chosen groups together */
  const rows=chosen.length?groupLoad(chosen):[], branchOver=rows.some(r=>r.used>r.cap);
  /* and the battle's scale caps all the ships together (user decision 2026-10-12) */
  const S=scaleOf(OPS.find(o=>o.id===sortieOp)||{}), total=rows.reduce((s,r)=>s+r.used,0), scaleOver=!!S&&total>S.cap, over=branchOver||scaleOver;
  if(chosen.length) load.innerHTML=`<h3><i>LIMIT</i> 出撃上限${chosen.length>1?` <span class="dim">${chosen.length}個戦区軍の合計</span>`:''}</h3><table class="load"><tbody>${rows.map(r=>`<tr class="${r.used>r.cap?'over':''}"><th>${esc(r.name||r.b.name)}</th><td>${r.used} / ${r.cap}隻</td><td class="note">${r.used>r.cap?(branchOpen(r.b)?'上限を超えています':esc(r.b.needText||'未解放')):''}</td></tr>`).join('')}${
    S?`<tr class="scale ${scaleOver?'over':''}"><th>戦闘の規模（${esc(S.name)}）</th><td>${total} / ${S.cap}隻</td><td class="note">${scaleOver?'規模の上限を超えています':'全兵科の合計'}</td></tr>`:''}</tbody></table>${
    over?`<p class="warn">${dbg.free?'デバッグ：出撃上限を無視して出撃できます。':scaleOver&&!branchOver?`この作戦は${esc(S.name)}です。出撃できる艦は合計${S.cap}隻まで。戦区軍を減らすか、部隊編成で艦を減らしてください。`:'上限を超える兵科があります。部隊編成で艦を減らすか、技術ツリーで上限を上げてください。'}</p>`:''}`;
  const btn=document.getElementById('forcesBattle'); btn.disabled=!chosen.length||!chosen.some(g=>groupSummary(g).some(a=>armyStats(a).ships>0))||over&&!dbg.free;
  btn.onclick=()=>{ if(prepOn()&&(PREP[prog().prepStep].condition!=='sortie'||sortieOp==='nile')) finishPrep(false); WOS_DOCK.close(); running={op:sortieOp}; startBattle(chosen); };
  const ships=chosen.flatMap(g=>groupSummary(g).flatMap(a=>armyStats(a).bgs.flatMap(b=>Array(b.count).fill(b.type))));
  WOS_DOCK.draw(document.getElementById('dockCanvas'),ships);
}
function renderGroundForces(op,plate,map){
  const test=groundTestPick&&!!op.testForces;
  const org=test?groundTestOrg(op):GROUND.sortieOrg(save.groundOrg);
  const pick=document.getElementById('forcesPick');
  pick.hidden=!op.testForces;
  if(op.testForces){
    const all=org.companies.filter(c=>!(op.groundSortie?.bannedKinds||[]).includes(c.kind));
    pick.innerHTML=`<div class="tabs stabs" role="tablist" aria-label="出撃する編成"><button role="tab" data-test-forces="0" aria-selected="${!test}">自分の編成</button><button role="tab" data-test-forces="1" aria-selected="${test}">試遊用の編成</button></div>${
      test?`<p class="dim">${esc(op.testForces.note||'')}　${all.length}個中隊・${GROUND.platoonsOf(all)}小隊</p>`:''}`;
    pick.querySelectorAll('[data-test-forces]').forEach(b=>b.onclick=()=>{
      const on=b.dataset.testForces==='1'; if(on===groundTestPick) return;
      groundTestPick=on; groundSortieExcluded.clear(); renderGroundForces(op,plate,map);
      pick.querySelector(`[data-test-forces="${b.dataset.testForces}"]`).focus({preventScroll:true});
    });
  }
  const cards=[
    ...org.brigades.map(g=>({key:'brigade:'+g.id,name:g.name,battalions:g.battalions.map(id=>org.battalions.find(b=>b.id===id)).filter(Boolean)})),
    ...org.battalions.filter(b=>!groundOwner(org,b.id)).map(b=>({key:'battalion:'+b.id,name:b.name,battalions:[b],independent:true}))
  ];
  const chosen=cards.filter(c=>!groundSortieExcluded.has(c.key));
  const battalionIds=chosen.flatMap(c=>c.battalions.map(b=>b.id));
  const {load}=GROUND.sortie(org,op,battalionIds);
  const list=document.getElementById('sgList');
  list.innerHTML=cards.map(c=>{
    const on=!groundSortieExcluded.has(c.key);
    const battalions=c.battalions.map(b=>({name:b.name,...GROUND.sortieLoad(GROUND.companiesOf(org,'battalions',b.id),op)}));
    const totals=GROUND.sortieLoad(battalions.flatMap(b=>b.companies),op);
    const marks=battalions.map(b=>{
      const by={};
      b.companies.forEach(c=>by[c.kind]=(by[c.kind]||0)+c.platoons);
      const main=Object.keys(by).sort((a,b)=>by[b]-by[a])[0];
      return `<i title="${esc(b.name)}">${main?groundMark(main):''}<small>${esc(b.name.replace(/\s*大隊$/,'' )||b.name)}</small></i>`;
    }).join('');
    return `<button class="sgcard ${on?'sel':''}" data-ground-sortie="${esc(c.key)}" aria-pressed="${on}"><b>${esc(c.name)}${test?' <small class="dim">試遊用・保存しない</small>':c.independent?' <small class="dim">旅団に入っていない大隊</small>':''}</b>
      <em>${c.independent?'':battalions.length+'個大隊・'}${totals.companies.length}個中隊・${totals.platoons}小隊・補給値 ${totals.supplyUsed}</em><span class="forces-marks">${marks||'大隊が未配置'}</span></button>`;
  }).join('');
  list.querySelectorAll('[data-ground-sortie]').forEach((b,i)=>b.onclick=()=>{
    const key=b.dataset.groundSortie;
    if(!groundSortieExcluded.delete(key)) groundSortieExcluded.add(key);
    renderGroundForces(op,plate,map);
    list.querySelectorAll('[data-ground-sortie]')[i].focus({preventScroll:true});
  });

  document.getElementById('forcesOrg').hidden=false; document.getElementById('forcesCreate').hidden=test;
  const banned=(op.groundSortie?.bannedKinds||[]).map(k=>(GROUND.types()[k]?.name||k)+' は出撃できません。').join('');
  const fallback=test||save.groundOrg.companies.length?'':'初期部隊を使います。';
  document.getElementById('forcesDetail').innerHTML=`<span class="ch">${esc(op.chapter||op.tag||'演習')}</span><h3>${esc(op.name)}</h3><p>${load.scale?esc(load.scale.name)+'　':''}${esc(op.summary||op.threat)}</p>${fallback||banned?`<p class="dim">${esc(fallback+banned)}</p>`:''}`;
  const independent=chosen.filter(c=>c.independent).length;
  const total=(chosen.length>independent||!independent?`${chosen.length-independent}個旅団`:'')+
    (independent?`${chosen.length>independent?'・':''}${independent}個大隊`:'');
  plate.innerHTML=`<h3><i>LIMIT</i> 出撃の上限 <span class="dim">${total}の合計</span></h3>${load.scale||load.supplyLimit!==null?`<table class="load"><tbody>
    ${load.scale?`<tr class="${load.scaleOver?'over':''}"><th>作戦規模（${esc(load.scale.name)}）</th><td>${load.platoons} / ${load.scale.cap}小隊</td><td class="note">全兵科の小隊の数</td></tr>`:''}
    ${load.supplyLimit!==null?`<tr class="${load.excess?'over':''}"><th>補給限界</th><td>${load.supplyUsed} / ${load.supplyLimit}</td><td class="note">基本${load.supplyBase}＋補給中隊${load.supplyPlatoons}小隊</td></tr>`:''}
    </tbody></table>`:''}
    ${load.excess?`<p class="warn">補給限界を${load.excess}超えています。出撃はできますが、戦闘の補給・士気の上限が −${load.penaltyPercent}% になります。</p>`:''}
    ${load.scaleOver?`<p class="warn">${dbg.free?'デバッグ：出撃上限を無視して出撃できます。':'出撃できません。選ぶ部隊を減らすか、部隊編成で小隊を減らしてください。'}</p>`:''}`;
  const btn=document.getElementById('forcesBattle');
  btn.disabled=!load.companies.length||load.scaleOver&&!dbg.free;
  btn.onclick=()=>{
    running={op:op.id};
    const stage=test?op.testForces.stage:null;
    const groundResearch=stage==null?undefined:Object.fromEntries(GROUND_BRANCHES.flatMap(b=>b.types.map(kind=>[kind,stage])));
    window.WOS.start({op:op.id,groundOrg:org,groundBattalions:battalionIds,groundResearch});
  };
  WOS_BG.ground(map,op.ground);
}
/* the battle's scale (op.scale, user decision 2026-10-12): its name and the expected length at 1×, shortened by op.pace like the
   clock (user decision 2026-10-15: show the real length) */
const scaleOf=o=>{ const S=D.scales&&D.scales[o.scale]; return S&&o.cap?{...S,cap:o.cap}:S; };   // op.cap: this operation's own sortie limit (第5節 150)
/* the scale's name only: the length it aims at is not shown (user decision 2026-10-30) */
function scaleText(o){ const S=scaleOf(o); return S?`${S.name}　`:''; }
/* whether two army groups have an army in common */
function shareArmy(g,h){ return g.members.some(m=>h.members.some(n=>n.army===m.army)); }
/* the flagship of an army group: the army chosen with ☆, or the first one */
function flagIndex(g){ const i=g.members.findIndex(m=>m.army===g.flag); return i<0?0:i; }
/* each cube is laid out around its flagship: the army groups stand side by side across the deploy point (GROUP_SPREAD apart),
   the armies keep their places in the cube relative to the flagship (1 cell = 16 across, 10 up). They can be moved before the
   battle starts (battle/hud.js, the deploy step) */
const GROUP_SPREAD=56;
function startBattle(gs){
  if(!window.WOS) return;
  if(!gs||!gs.length){ window.WOS.start(null); return; }
  const op=OPS.find(o=>o.id===sortieOp)||OPS[0], [cx,cz]=op.deploy||[0,112];
  const fleets=[], groups=[], live=gs.filter(g=>g.members.some(m=>{ const a=armyById(m.army); return a&&armyStats(a).ships; }));
  live.forEach((g,i)=>{ const ok=g.members.filter(m=>{ const a=armyById(m.army); return a&&armyStats(a).ships; });
    const fm=ok.includes(g.members[flagIndex(g)])?g.members[flagIndex(g)]:ok[0], gx=cx+(i-(live.length-1)/2)*GROUP_SPREAD;
    const members=[], offsets=[];
    ok.forEach(m=>{ const a=armyById(m.army), d=[(m.x-fm.x)*16,(m.y-fm.y)*10,(m.z-fm.z)*16];
      const f=armyToFleet(a,m===fm); f.pos=[gx+d[0],cz+d[2]]; f.alt=d[1]; members.push(fleets.length); offsets.push(d); fleets.push(f); });
    groups.push({name:g.name, sync:g.sync, members, flag:members[ok.indexOf(fm)], offsets}); });
  if(!fleets.length) return;
  window.WOS.start({op:op.id, fleets, groups, flags:storyFlags()});
}

/* ---------- organization ---------- */
const NOTES={
  group:'戦区軍は最大5個の打撃群をまとめ、5×5×5の立方体に配置して保存します。戦闘中は戦区軍単位で動かせ、打撃群の出し入れもできます。',
  army:'打撃群は最大5個の支隊で編成します。組み合わせで編成ボーナスが付きます。戦闘で操作する単位です。',
  bg:'支隊は同じ艦種の艦をまとめた単位です。戦闘中は編成を変えられません。'
};
/* per branch: the ships of every battle group the player has, against the branch's sortie limit (tech tree; user decision 2026-10-04).
   Branches not opened yet show only when they hold ships */
function updateOrgCap(){
  const n={}; save.bgs.forEach(b=>n[b.type]=(n[b.type]||0)+b.count);
  const rows=loadRows(n,true);
  document.getElementById('orgCap').innerHTML=`<b>出撃上限（技術ツリー）</b>`+rows.map(r=>`<span class="${r.used>r.cap?'over':''}">${esc(r.name||r.b.name)} <i>${r.used}/${r.cap}隻</i>${branchOpen(r.b)?'':'（未解放）'}</span>`).join('');
}
function renderOrg(){
  document.querySelector('[data-s=org] .back').textContent=orgFromForces?'← 出撃の準備へ':'← メニュー';
  menu.querySelectorAll('[data-org-force]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.orgForce===orgForce)));
  document.getElementById('orgUnitTabs').innerHTML=orgForce==='ground'?
    Object.entries(GROUND_LEVELS).map(([k,v])=>`<button role="tab" data-ground-tab="${k}" aria-selected="${k===groundTab}">${v}</button>`).join(''):
    `<button role="tab" data-tab="group">戦区軍</button><button role="tab" data-tab="army">打撃群</button>`;
  if(orgForce==='ground'){ renderGroundOrg(); return; }
  refreshAutoNames();
  menu.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.tab===tab)));
  document.getElementById('tabNote').textContent=NOTES[tab]; updateOrgCap();
  ({bg:renderBgTab,army:renderArmyTab,group:renderGroupTab})[tab]();
}
/* ground forces (docs/spec.md「地上の部隊編成」): two tabs like space's 戦区軍・打撃群. The 大隊 tab is the 打撃群 tab's shape: a row per
   company (one arm each, up to 4) and cells for its platoons (up to 4). The 旅団 tab takes up to 4 battalions. The arm marks are the
   battle list's (battle/state.js fleetMark) */
const GROUND_LEVELS={brigades:'旅団',battalions:'大隊'};
const groundMark=kind=>WOS_MARKS.ground(kind,opt.groundMarks,false);
const groundOwner=(org,id)=>org.brigades.find(p=>p.battalions.includes(id));
// 兵科ごとの小隊の数（多い順）。
function groundArms(list){ const by={}; list.forEach(c=>by[c.kind]=(by[c.kind]||0)+c.platoons);
  return Object.entries(by).sort((a,b)=>b[1]-a[1]).map(([k,n])=>{
    const unit=groundUnitRules({groundKind:k,side:'earth'},DATA_GROUND);
    const was=k==='was'?`<span class="dim small">小隊耐久 ${unit.hp}・装甲 ${dataArmorParts(unit.armor).join('/')}・地上回避 ${unit.evasion*100}%・歩行 ${dataGroundSpeedKmh(unit.speed)} km/h</span>`:'';
    return `<span class="garm">${groundMark(k)}${esc(unit.name)} <b>${n}</b>小隊</span>${was}`;
  }).join('')||'<span class="dim">なし</span>'; }
const groundBranchOf=kind=>GROUND_BRANCHES.find(b=>b.types.includes(kind));
const groundBranchOpen=kind=>{
  if(dbg.free) return true;
  const b=groundBranchOf(kind);
  return !b||branchOpen(b);
};
const groundKindOpen=kind=>{
  if(dbg.free) return true;
  const b=groundBranchOf(kind);
  if(b&&!branchOpen(b)) return false;
  const nodeId=D.groundUnitUnlocks?.[kind];
  return !nodeId||!!(b&&techOf(b).includes(nodeId));
};
function renderGroundOrg(){
  const org=save.groundOrg, level=GROUND_LEVELS[groundTab]?groundTab:'battalions', label=GROUND_LEVELS[level], items=org[level];
  if(!items.some(x=>x.id===selGround)) selGround=items[0]?.id||null;
  const list=document.getElementById('orgList'), det=document.getElementById('orgDetail'), total=GROUND.sortie(org).load;
  document.getElementById('tabNote').textContent=level==='battalions'?'中隊の行を足し、マスを押して小隊の数を変えます。中隊は戦闘で動かす最小の単位です。大隊を解散すると中の中隊も消えます。':'大隊を4つまで入れます。旅団を解散しても大隊は残ります。';
  document.getElementById('orgCap').innerHTML=`<b>地上軍</b><span>大隊は中隊${GROUND.MAX_COMPANIES}つ・中隊は小隊${GROUND.MAX_PLATOONS}つ（戦闘機・攻撃機は1つ）・旅団は大隊${GROUND.MAX_BATTALIONS}つまで</span><span>出撃：全${total.companies.length}個中隊・${total.platoons}小隊・補給値 ${total.supplyUsed}${org.companies.length?'':'（初期部隊）'}</span>`;
  list.innerHTML=listHtml(items.map(x=>{ const cs=GROUND.companiesOf(org,level,x.id);
    return {id:x.id,name:x.name,meta:level==='battalions'?`${x.companies.length}個中隊・${GROUND.platoonsOf(cs)}小隊・${esc(groundOwner(org,x.id)?.name||'未所属')}`:`${x.battalions.length}個大隊・${cs.length}個中隊・${GROUND.platoonsOf(cs)}小隊`}; }),selGround,`＋ ${label}を作る`,'data-ground-unit');
  list.querySelector('[data-new]').onclick=()=>{
    let id; do{id=newId(level==='battalions'?'gb':'gr');}while(items.some(x=>x.id===id));
    let n=1;while(items.some(x=>x.name===`第${n} ${label}`))n++;
    items.push({id,name:`第${n} ${label}`,[level==='brigades'?'battalions':'companies']:[]});selGround=id;persist();renderOrg();
  };
  list.querySelectorAll('[data-ground-unit]').forEach(b=>b.onclick=()=>{selGround=b.dataset.groundUnit;confirmDel=null;renderOrg();});
  const x=items.find(x=>x.id===selGround);if(!x){det.innerHTML=`<p class="empty">${label}を作ってください。</p>`;return;}
  const cs=GROUND.companiesOf(org,level,x.id), load=GROUND.sortieLoad(cs);
  const head=`<div class="dzh"><div class="tg">${esc(x.name)}</div><label class="fld">名前<input id="groundName" maxlength="40" value="${esc(x.name)}"></label>${level==='battalions'?'<button data-ground-copy>複製</button>':''}${delBtn('ground:'+x.id,'解散')}</div>`;
  if(level==='battalions'){
    const options=k=>Object.entries(GROUND.types()).filter(([id])=>groundBranchOpen(id)||id===k).map(([id,u])=>{
      const open=groundKindOpen(id), locked=!open&&id!==k;
      const b=groundBranchOf(id), why=b&&!branchOpen(b)?(b.needText||'未解放'):'研究で解放';
      return `<option value="${id}" ${id===k?'selected':''} ${locked?'disabled':''}>${esc(u.name)}${open?'':`（${esc(why)}）`}</option>`;
    }).join('');
    const rows=Array.from({length:GROUND.MAX_COMPANIES},(_,i)=>{ const c=cs[i];
      if(!c) return `<div class="tr empty"><div class="th">${i===cs.length?`<select id="groundAddCompany" aria-label="中隊を加える"><option value="">＋ 中隊を加える</option>${options(null)}</select>`:'空き'}</div></div>`;
      const max=GROUND.maxPlatoons(c.kind);
      return `<div class="tr"><div class="th"><span class="no">${esc(c.name)}</span><select data-ground-kind="${esc(c.id)}" aria-label="兵科">${options(c.kind)}</select><button class="x" data-ground-rm="${esc(c.id)}" aria-label="この中隊を消す">×</button></div><div class="cells g">${Array.from({length:max},(_,k)=>`<button class="sc ${k<c.platoons?'on':''}" data-ground-platoons="${esc(c.id)}" data-n="${k+1}" aria-label="${k+1}小隊にする">${k<c.platoons?groundMark(c.kind):'＋'}</button>`).join('')}</div><span class="ct">${c.platoons}<small>/${max}</small></span></div>`; }).join('');
    det.innerHTML=head+`<div class="dzb"><div><h4>中隊　<span class="dim">マスを押して小隊の数を変える</span></h4>${rows}</div><div class="dpanel"><h4>大隊の中身</h4><p>中隊 ${cs.length}/${GROUND.MAX_COMPANIES}　小隊 ${load.platoons}/${GROUND.MAX_COMPANIES*GROUND.MAX_PLATOONS}</p><p>補給値 ${load.supplyUsed}</p><p>所属 ${esc(groundOwner(org,x.id)?.name||'未所属')}</p><h4>兵科</h4><div class="garms">${groundArms(cs)}</div><p class="dim small">1小隊は今の地図の駒1つぶん。小隊の数は、まだ戦闘の強さに効きません（編成の作り直しの途中）。</p></div></div>`;
    const add=det.querySelector('#groundAddCompany'); if(add) add.onchange=()=>{ if(add.value&&groundKindOpen(add.value)&&GROUND.addCompany(org,x.id,add.value)){persist();renderOrg();} };
    det.querySelectorAll('[data-ground-kind]').forEach(s=>s.onchange=()=>{ if(!groundKindOpen(s.value)){renderOrg();return;} GROUND.setKind(org,s.dataset.groundKind,s.value);persist();renderOrg();});
    det.querySelectorAll('[data-ground-platoons]').forEach(b=>b.onclick=()=>{GROUND.setPlatoons(org,b.dataset.groundPlatoons,+b.dataset.n);persist();renderOrg();});
    det.querySelectorAll('[data-ground-rm]').forEach(b=>b.onclick=()=>{GROUND.remove(org,'companies',b.dataset.groundRm);persist();renderOrg();});
    det.querySelector('[data-ground-copy]').onclick=()=>{ let id; do{id=newId('gb');}while(org.battalions.some(b=>b.id===id));
      let n=1;while(org.battalions.some(b=>b.name===`第${n} 大隊`))n++;
      org.battalions.push({id,name:`第${n} 大隊`,companies:[]}); cs.forEach(c=>GROUND.addCompany(org,id,c.kind,c.platoons)); selGround=id; persist(); renderOrg(); };
  }else{
    const bs=x.battalions.map(id=>org.battalions.find(b=>b.id===id)).filter(Boolean);
    const rows=Array.from({length:GROUND.MAX_BATTALIONS},(_,i)=>{ const b=bs[i];
      if(!b){ const free=org.battalions.filter(y=>!x.battalions.includes(y.id));
        return `<div class="tr empty"><div class="th">${i===bs.length?`<select id="groundAddBattalion" aria-label="大隊を加える" ${free.length?'':'disabled'}><option value="">${free.length?'＋ 大隊を加える':'＋ 大隊を加える（空いた大隊なし）'}</option>${free.map(y=>`<option value="${esc(y.id)}">${esc(y.name)}（${esc(groundOwner(org,y.id)?.name?groundOwner(org,y.id).name+'から移す':'未所属')}）</option>`).join('')}</select>`:'空き'}</div></div>`; }
      const bc=GROUND.companiesOf(org,'battalions',b.id);
      return `<div class="tr"><div class="th"><button class="no link" data-ground-open="${esc(b.id)}" title="大隊のタブで開く">${esc(b.name)}</button><span class="gsub">${bc.length}個中隊</span><button class="x" data-ground-out="${esc(b.id)}" aria-label="この大隊を旅団から外す">×</button></div><div class="cells gb">${bc.map(c=>`<span class="gco" title="${esc(c.name)}　${c.platoons}小隊">${groundMark(c.kind)}<i>${c.platoons}</i></span>`).join('')||'<span class="dim">中隊なし</span>'}</div><span class="ct">${GROUND.platoonsOf(bc)}</span></div>`; }).join('');
    det.innerHTML=head+`<div class="dzb"><div><h4>大隊　<span class="dim">記号の横と右の数は小隊の数。大隊の名前を押すと大隊のタブで開く</span></h4>${rows}</div><div class="dpanel"><h4>旅団の中身</h4><p>大隊 ${bs.length}/${GROUND.MAX_BATTALIONS}　中隊 ${cs.length}　小隊 ${load.platoons}</p><p>補給値 ${load.supplyUsed}<br>補給中隊 ${load.supplyPlatoons}小隊（限界 +${load.supplyBonus}）</p><h4>兵科</h4><div class="garms">${groundArms(cs)}</div><h4>編成ボーナス</h4><p class="dim small">旅団の編成ボーナスは準備中です。</p></div></div>`;
    const add=det.querySelector('#groundAddBattalion'); if(add) add.onchange=()=>{ if(add.value&&GROUND.assign(org,'battalions',add.value,x.id)){persist();renderOrg();} };
    det.querySelectorAll('[data-ground-out]').forEach(b=>b.onclick=()=>{GROUND.assign(org,'battalions',b.dataset.groundOut,'');persist();renderOrg();});
    det.querySelectorAll('[data-ground-open]').forEach(b=>b.onclick=()=>{groundTab='battalions';selGround=b.dataset.groundOpen;confirmDel=null;renderOrg();});
  }
  det.querySelector('#groundName').onchange=e=>{x.name=e.target.value.trim()||x.name;persist();renderOrg();};
  wireDel(det,'ground:'+x.id,()=>{GROUND.remove(org,level,x.id);selGround=null;});
}
function listHtml(items,selId,newLabel,attr){
  return `<button class="new" data-new>${newLabel}</button>`+items.map(it=>`<button class="li ${it.id===selId?'sel':''}" ${attr}="${it.id}" aria-pressed="${it.id===selId}"><b>${esc(it.name)}</b><span>${it.meta}</span></button>`).join('');
}
function bars(st,max=10){
  return `<dl class="stats">${STATS.map(s=>`<div><dt>${s.n}</dt><dd><i style="width:${Math.min(100,st[s.k]/max*100)}%"></i></dd><span>${st[s.k].toFixed(1)}</span></div>`).join('')}<div><dt>速度</dt><dd><i style="width:${Math.min(100,(st.spd||0)/max*100)}%"></i></dd><span>${(st.spd||0).toFixed(0)}</span></div></dl>`;
}
function delBtn(key,label){ return `<button class="danger" data-del="${key}">${confirmDel===key?'もう一度押すと削除します':label}</button>`; }
function wireDel(detail,key,fn){ const b=detail.querySelector('[data-del]'); if(b) b.onclick=()=>{ if(confirmDel===key){ confirmDel=null; fn(); persist(); renderOrg(); } else { confirmDel=key; renderOrg(); } }; }

/* battle groups */
/* a new battle group is named 第N 役割 支隊 after its class (data/ships.js unitNames; battle/state.js unitName): N starts at the
   class's number and moves on to the next free one (user decision 2026-10-04). self is left out when renaming an existing one */
function nextBgName(type,self){ return unitName('bg',type,new Set(save.bgs.filter(b=>b!==self).map(b=>unitNo(b.name)))); }
/* armies and army groups whose name was given here (auto: the main class it was named after, '' for none) follow a change of
   their main class: the highest class in them (battle/state.js mainType).
   An army of one battle group goes by that battle group's name (auto 'bg:id'); with two or more it becomes 第N 役割 打撃群
   (user decision 2026-10-04) */
function armyMain(a){ const by={}, bgs=a.bgs.map(bgById).filter(Boolean); bgs.forEach(b=>by[b.type]=(by[b.type]||0)+b.count); return mainType(by)||''; }
function groupMain(g){ const by={}, ar=g.members.map(m=>armyById(m.army)).filter(Boolean);
  ar.forEach(a=>a.bgs.map(bgById).filter(Boolean).forEach(b=>by[b.type]=(by[b.type]||0)+b.count));
  return mainType(by)||''; }
function armyKey(a){ const b=a.bgs.length===1&&bgById(a.bgs[0]); return b?'bg:'+b.id:armyMain(a); }
function refreshAutoNames(){ let ch=false;
  const run=(list,level,main)=>list.forEach(x=>{ if(x.auto===undefined) return; const t=main(x);
    if(t.startsWith('bg:')){ const n=bgById(t.slice(3)).name; if(x.auto!==t||x.name!==n){ x.auto=t; x.name=n; ch=true; } return; }
    if(t===x.auto) return;
    x.auto=t; x.name=unitName(level,t,new Set(list.filter(y=>y!==x).map(y=>unitNo(y.name)))); ch=true; });
  run(save.armies,'army',armyKey); run(save.groups,'group',groupMain); if(ch) persist(); }
function renderBgTab(){
  if(!bgById(selBg)) selBg=save.bgs[0]?.id||null;
  const list=document.getElementById('orgList'), det=document.getElementById('orgDetail');
  list.innerHTML=listHtml(save.bgs.map(b=>({id:b.id,name:b.name,meta:`${SHIP[b.type].name}×${b.count}・${armyOfBg(b.id)?esc(armyOfBg(b.id).name):'未所属'}`})),selBg,'＋ 支隊を作る','data-bg');
  /* auto: the name was given here and not edited since, so it follows a change of class */
  list.querySelector('[data-new]').onclick=()=>{ const type=SHIPS.find(t=>t.id==='dd'&&typeOpen('dd'))?'dd':SHIPS.find(t=>typeOpen(t.id)).id;
    const b={id:newId('bg'),name:nextBgName(type),type,count:4,auto:true}; save.bgs.push(b); selBg=b.id; persist(); renderOrg(); };
  list.querySelectorAll('[data-bg]').forEach(x=>x.onclick=()=>{ selBg=x.dataset.bg; confirmDel=null; renderOrg(); });
  const b=bgById(selBg);
  if(!b){ det.innerHTML='<p class="empty">支隊がありません。左の「支隊を作る」から追加してください。</p>'; return; }
  const s=SHIP[b.type], a=armyOfBg(b.id);
  /* the class buttons: only classes whose branch is open (or the one this battle group already has); locked ones are not shown (user decision 2026-10-04) */
  det.innerHTML=`
    <label class="fld">名前<input id="bgName" maxlength="20" value="${esc(b.name)}"></label>
    <div class="fld">艦種<div class="types">${SHIPS.filter(t=>typeOpen(t.id)||t.id===b.type).map(t=>`<button data-type="${t.id}" aria-pressed="${t.id===b.type}">${t.name}</button>`).join('')}</div></div>
    <label class="fld"><span>隻数 <b id="bgCountV">${b.count}</b> / 最大${s.max}</span><input id="bgCount" type="range" min="1" max="${s.max}" value="${Math.min(b.count,s.max)}"></label>
    <p class="note">${esc(s.note)}。${s.hangar?`搭載（1隻あたり）：${hangarStr(s.hangar)}。`:''}所属：${a?esc(a.name):'未所属（打撃群の画面で編入できます）'}</p>
    <h4>1隻あたりの能力（仮）　<span class="dim">技術ツリーの研究で上がります。最大は兵種別データの値</span></h4>${bars(shipNow(b.type))}
    <div class="row">${delBtn('bg:'+b.id,'この支隊を解散する')}</div>`;
  det.querySelector('#bgName').oninput=e=>{ b.name=e.target.value||'無名の支隊'; delete b.auto; persist(); list.querySelector(`[data-bg="${b.id}"] b`).textContent=b.name; };
  det.querySelectorAll('[data-type]').forEach(x=>x.onclick=()=>{ b.type=x.dataset.type; b.count=Math.min(b.count,SHIP[b.type].max); if(b.auto) b.name=nextBgName(b.type,b); persist(); renderOrg(); });
  det.querySelector('#bgCount').oninput=e=>{ b.count=+e.target.value; det.querySelector('#bgCountV').textContent=b.count; persist(); updateOrgCap(); list.querySelector(`[data-bg="${b.id}"] span`).textContent=`${SHIP[b.type].name}×${b.count}・${a?a.name:'未所属'}`; };
  wireDel(det,'bg:'+b.id,()=>{ save.armies.forEach(x=>x.bgs=x.bgs.filter(id=>id!==b.id)); save.bgs=save.bgs.filter(x=>x!==b); selBg=null; });
}

/* armies */
function unitDisplay(name, level){
  const m=/^第(\d+)(?:\s+(.+?))?\s+(支隊|打撃群|戦区軍)$/.exec(name);
  if(!m) return `<b>${esc(name)}</b>`;
  const no=`第${m[1]}${level}`, role=m[2]||'';
  if(opt.unitFmt==='name') return `<b>${esc(name)}</b>`;
  return `<b>${esc(no)}</b>${opt.unitFmt==='both'&&role?`<small>${esc(role)}</small>`:''}`;
}
/* the name field shows the short form 第N打撃群 (user decision 2026-11-04): a 第N entry keeps the role in the stored name
   第N 役割 打撃群, anything else is kept as a name of its own (named units such as アルバレス隊) */
function shortName(name,level){ const m=/^第(\d+)(?:\s+(.+?))?\s+(支隊|打撃群|戦区軍)$/.exec(name); return m?`第${m[1]}${level}`:name; }
function unitRole(name){ const m=/^第\d+\s+(.+?)\s+(支隊|打撃群|戦区軍)$/.exec(name||''); return m?m[1]:''; }
function longName(v,level,role){ const m=new RegExp(`^第\\s*(\\d+)\\s*(?:${level})?$`).exec(v.trim()); return m?`第${m[1]} ${role?role+' ':''}${level}`:v.trim(); }
/* the role shown under a strike group's mark on the theater army grid: from its name, or for a named one from its main class */
function armyRole(a){ return unitRole(a.name)||(UNAMES.earth[armyMain(a)]||[])[1]?.[1]||''; }
function relabel(li,name,level){ li.querySelectorAll(':scope>b,:scope>small').forEach(e=>e.remove()); li.insertAdjacentHTML('afterbegin',unitDisplay(name,level)); }
function orgBars(st){ return `<dl class="orgstats">${[...STATS,{k:'spd',n:'速度'}].map(x=>`<div><dt>${x.n}</dt><dd><span class="seg" style="--v:${Math.min(100,Math.max(0,st[x.k]*10))}%"></span></dd><span>${st[x.k].toFixed(1)}</span></div>`).join('')}</dl>`; }
function armyMarks(a){ return a.bgs.map(bgById).filter(Boolean).map(b=>mark(b.type)).join(''); }
function renderArmyTab(){
  if(!armyById(selArmy)) selArmy=save.armies[0]?.id||null;
  const list=document.getElementById('orgList'), det=document.getElementById('orgDetail');
  list.innerHTML='<button class="new" data-new>＋ 打撃群を作る</button>'+save.armies.map(a=>`<button class="li ${a.id===selArmy?'sel':''}" data-army="${a.id}">${unitDisplay(a.name,'打撃群')}<span>${armyMarks(a)} ${armyStats(a).ships}隻</span></button>`).join('');
  list.querySelector('[data-new]').onclick=()=>{ const a={id:newId('a'),name:unitName('army',null,new Set(save.armies.map(x=>unitNo(x.name)))),bgs:[],auto:''}; save.armies.push(a); selArmy=a.id; persist(); renderOrg(); };
  list.querySelectorAll('[data-army]').forEach(x=>x.onclick=()=>{ selArmy=x.dataset.army; confirmDel=null; renderOrg(); });
  const a=armyById(selArmy); if(!a){ det.innerHTML='<p class="empty">打撃群を作ってください。</p>'; return; }
  const {st,ships,active,hangar}=armyStats(a);
  const options=t=>SHIPS.filter(s=>typeOpen(s.id)||s.id===t).map(s=>`<option value="${s.id}" ${s.id===t?'selected':''}>${s.name}</option>`).join('');
  const rows=Array.from({length:MAX_BG},(_,i)=>{ const b=bgById(a.bgs[i]);
    if(!b) return `<div class="tr empty"><div class="th">${i===a.bgs.length?`<select id="addBg" aria-label="支隊を加える"><option value="">＋ 支隊を加える</option>${SHIPS.filter(s=>typeOpen(s.id)).map(s=>`<option value="new:${s.id}">${s.name}</option>`).join('')}</select>`:'空き'}</div></div>`;
    return `<div class="tr"><div class="th"><span class="no">${unitDisplay(b.name,'支隊')}</span><select data-type="${b.id}" aria-label="艦種">${options(b.type)}</select><button class="x" data-rm="${b.id}" aria-label="この支隊を消す">×</button></div><div class="cells">${Array.from({length:12},(_,k)=>k>=SHIP[b.type].max?'<span class="sc nx"></span>':`<button class="sc ${k<b.count?'on':''}" data-count="${b.id}" data-n="${k+1}" aria-label="${k+1}隻にする">${k<b.count?mark(b.type):'＋'}</button>`).join('')}</div><span class="ct">${b.count}<small>/${SHIP[b.type].max}</small></span></div>`; }).join('');
  det.innerHTML=`<div class="dzh"><div class="tg">${unitDisplay(a.name,'打撃群')}</div><label class="fld">名前<input id="armyName" maxlength="20" value="${esc(shortName(a.name,'打撃群'))}"></label><button data-copy>複製</button>${delBtn('army:'+a.id,'解散')}</div><div class="dzb"><div><h4>支隊　<span class="dim">マスを押して隻数を変える</span></h4>${rows}</div><div class="dpanel"><h4>打撃群の能力</h4><p>総数 ${ships}隻　搭載 ${hangarStr(hangar)||'なし'}</p>${orgBars(st)}<h4>編成ボーナス</h4><div class="bl">${BONUSES.map(bn=>`<div class="bon ${active.includes(bn)?'on':''}" title="${esc(bn.cond)}"><b>${bn.name}</b><em>${bn.eff}</em></div>`).join('')}</div></div></div>`;
  const role=armyRole(a);
  det.querySelector('#armyName').oninput=e=>{ a.name=longName(e.target.value,'打撃群',role)||'無名の打撃群'; delete a.auto; persist();
    det.querySelector('.tg').innerHTML=unitDisplay(a.name,'打撃群'); relabel(list.querySelector(`[data-army="${a.id}"]`),a.name,'打撃群'); };
  const add=det.querySelector('#addBg'); if(add) add.onchange=()=>{ if(!add.value)return; let id=add.value; if(id.startsWith('new:')){const type=id.slice(4), b={id:newId('bg'),name:nextBgName(type),type,count:Math.min(4,SHIP[type].max),auto:true}; save.bgs.push(b); id=b.id;} a.bgs.push(id); persist(); renderOrg(); };
  det.querySelectorAll('[data-type]').forEach(x=>x.onchange=()=>{const b=bgById(x.dataset.type); b.type=x.value; b.count=Math.min(b.count,SHIP[b.type].max); if(b.auto)b.name=nextBgName(b.type,b); persist(); renderOrg();});
  det.querySelectorAll('[data-count]').forEach(x=>x.onclick=()=>{bgById(x.dataset.count).count=+x.dataset.n; persist(); renderOrg();});
  det.querySelectorAll('[data-rm]').forEach(x=>x.onclick=()=>{a.bgs=a.bgs.filter(id=>id!==x.dataset.rm); save.bgs=save.bgs.filter(b=>b.id!==x.dataset.rm); persist(); renderOrg();});
  det.querySelector('[data-copy]').onclick=()=>{const bs=a.bgs.map(bgById).filter(Boolean).map(b=>{const c={...b,id:newId('bg'),name:nextBgName(b.type),auto:true};save.bgs.push(c);return c.id;}); const copy={id:newId('a'),name:unitName('army',null,new Set(save.armies.map(x=>unitNo(x.name)))),bgs:bs,auto:''};save.armies.push(copy);selArmy=copy.id;persist();renderOrg();};
  wireDel(det,'army:'+a.id,()=>{ save.groups.forEach(g=>g.members=g.members.filter(m=>m.army!==a.id)); save.bgs=save.bgs.filter(b=>!a.bgs.includes(b.id)); save.armies=save.armies.filter(x=>x!==a); selArmy=null; });
}

/* army groups */
function renderGroupTab(){
  if(!save.groups.find(g=>g.id===selGroup)) selGroup=save.groups[0]?.id||null;
  const list=document.getElementById('orgList'), det=document.getElementById('orgDetail');
  list.innerHTML='<button class="new" data-new>＋ 戦区軍を作る</button>'+save.groups.map(g=>`<button class="li ${g.id===selGroup?'sel':''}" data-grp="${g.id}">${unitDisplay(g.name,'戦区軍')}<span>打撃群${g.members.length}/${MAX_ARMY}・速度同期${g.sync?'あり':'なし'}</span></button>`).join('');
  list.querySelector('[data-new]').onclick=()=>{ const g={id:newId('g'),name:unitName('group',null,new Set(save.groups.map(x=>unitNo(x.name)))),sync:true,members:[],auto:''}; save.groups.push(g); selGroup=g.id; persist(); renderOrg(); };
  list.querySelectorAll('[data-grp]').forEach(x=>x.onclick=()=>{ selGroup=x.dataset.grp; placing=null; orgPop=null; confirmDel=null; renderOrg(); });
  const g=save.groups.find(x=>x.id===selGroup);
  if(!g){ det.innerHTML='<p class="empty">戦区軍がありません。左の「戦区軍を作る」から追加してください。</p>'; preview.set(null); return; }
  if(placing!=null&&!g.members[placing]) placing=null;
  const avail=save.armies.filter(a=>!g.members.some(m=>m.army===a.id));
  const fi=flagIndex(g);
  const chips=g.members.map((m,i)=>{ const a=armyById(m.army), st=a?armyStats(a):null;
    return `<div data-chip-army="${esc(m.army)}" class="chip ${placing===i?'sel':''}" style="--c:${GROUP_COLORS[i]}"><button class="pick" data-pick="${i}" aria-pressed="${placing===i}">${a?unitDisplay(a.name,'打撃群'):'?'}</button><span class="cm">${a?armyMarks(a):''}</span><span class="rs">${st?`${st.ships}隻・速度${st.st.spd.toFixed(0)}`:''}</span><span class="rp">${'ABCDE'[m.x]}${m.z+1}・高さ${m.y+1}</span><button class="flg" data-flag="${i}" aria-pressed="${i===fi}" title="${D.flagBonus?`旗艦の打撃群は${esc(D.flagBonus.eff)}（攻撃・防御・回避・射程・視界・隠蔽性）`:''}">${i===fi?'★ 旗艦':'☆ 旗艦にする'}</button><button class="x" data-out="${i}" aria-label="外す">外す</button></div>`; }).join('');
  const cells=[];
  for(let z=0;z<CUBE;z++) for(let x=0;x<CUBE;x++){
    const here=g.members.findIndex(m=>m.x===x&&m.z===z&&m.y===layer);
    const other=g.members.findIndex(m=>m.x===x&&m.z===z&&m.y!==layer), ha=here>=0&&armyById(g.members[here].army);
    cells.push(`<button class="cell ${here>=0&&placing===here?'sel':''}" data-cx="${x}" data-cz="${z}" style="${here>=0?`--c:${GROUP_COLORS[here]}`:other>=0?`--o:${GROUP_COLORS[other]}`:''}" ${here>=0?'data-on':''} ${other>=0&&here<0?'data-other':''} aria-label="${'ABCDE'[x]}${z+1}" ${ha?`title="${esc(shortName(ha.name,'打撃群'))}"`:''}>${ha?`${armyMain(ha)?mark(armyMain(ha)):''}<span class="rl">${esc(armyRole(ha))}</span>`:''}</button>`);
  }
  const slowest=g.members.map(m=>armyById(m.army)).filter(Boolean).map(a=>armyStats(a).st.spd).filter(v=>v>0);
  det.innerHTML=`
    <div class="arow"><label class="fld">名前<input id="grpName" maxlength="20" value="${esc(shortName(g.name,'戦区軍'))}"></label>
    <label class="sw"><input type="checkbox" id="grpSync" ${g.sync?'checked':''}> 移動時は最も遅い艦に速度を合わせる <span class="dim">${slowest.length?`（この戦区軍では速度${Math.min(...slowest).toFixed(0)}）`:''}</span></label></div>
    <div class="cubeed">
      <div class="layer">
        <div class="lyr" role="group" aria-label="高さの段">${[4,3,2,1,0].map(y=>`<button data-ly="${y}" aria-pressed="${y===layer}">${y+1}${y===4?' 上':y===0?' 下':''}</button>`).join('')}</div>
        <div class="gridwrap"><p class="front">▲ 前方（敵側）</p><div class="grid">${cells.join('')}</div>${orgPop?`<div class="orgpop"><b>${'ABCDE'[orgPop.x]}${orgPop.z+1}・高さ${layer+1}</b>${avail.map(a=>`<button data-addarmy="${a.id}" ${g.members.length>=MAX_ARMY?'disabled':''}>${unitDisplay(a.name,'打撃群')} ${armyMarks(a)}</button>`).join('')||'<span>追加できる打撃群がありません</span>'}${g.members.length>=MAX_ARMY?'<span>所属は5つまで</span>':''}${placing!=null?'<button data-move>選択中の打撃群をここへ移す</button>':''}<button data-close>やめる</button></div>`:''}<p class="dim small">点線の枠は別の高さにいる打撃群です</p></div>
      </div>
      <div class="pv"><canvas id="cubeCv" aria-label="配置の立体表示（ドラッグで回転）"></canvas><p class="dim small">ドラッグで回転</p></div>
    </div>
    <h4>所属する打撃群（${g.members.length}/${MAX_ARMY}）</h4><div class="chips">${chips}</div>
    <div class="row">${delBtn('grp:'+g.id,'この戦区軍を削除する')}</div>`;
  const grole=unitRole(g.name)||(UNAMES.earth[groupMain(g)]||[])[0]?.[1]||'';
  det.querySelector('#grpName').oninput=e=>{ g.name=longName(e.target.value,'戦区軍',grole)||'無名の戦区軍'; delete g.auto; persist(); relabel(list.querySelector(`[data-grp="${g.id}"]`),g.name,'戦区軍'); };
  det.querySelector('#grpSync').onchange=e=>{ g.sync=e.target.checked; persist(); renderOrg(); };
  det.querySelectorAll('[data-pick]').forEach(x=>x.onclick=()=>{ placing=+x.dataset.pick; layer=g.members[placing].y; orgPop=null; renderOrg(); });
  det.querySelectorAll('[data-out]').forEach(x=>x.onclick=()=>{ const [m]=g.members.splice(+x.dataset.out,1); if(m&&m.army===g.flag) delete g.flag; placing=null; orgPop=null; persist(); renderOrg(); });
  det.querySelectorAll('[data-flag]').forEach(x=>x.onclick=()=>{ g.flag=g.members[+x.dataset.flag].army; persist(); renderOrg(); });
  det.querySelectorAll('[data-ly]').forEach(x=>x.onclick=()=>{ layer=+x.dataset.ly; orgPop=null; renderOrg(); });
  det.querySelectorAll('[data-cx]').forEach(c=>c.onclick=()=>{ const x=+c.dataset.cx,z=+c.dataset.cz,occ=g.members.findIndex(m=>m.x===x&&m.z===z&&m.y===layer); if(occ>=0){placing=occ;orgPop=null;}else orgPop={x,z}; renderOrg(); });
  det.querySelectorAll('[data-addarmy]').forEach(x=>x.onclick=()=>{if(g.members.length>=MAX_ARMY||!orgPop)return;g.members.push({army:x.dataset.addarmy,x:orgPop.x,y:layer,z:orgPop.z});placing=g.members.length-1;orgPop=null;persist();renderOrg();});
  const move=det.querySelector('[data-move]'); if(move) move.onclick=()=>{Object.assign(g.members[placing],{x:orgPop.x,y:layer,z:orgPop.z});orgPop=null;persist();renderOrg();};
  const close=det.querySelector('[data-close]'); if(close) close.onclick=()=>{orgPop=null;renderOrg();};
  wireDel(det,'grp:'+g.id,()=>{ save.groups=save.groups.filter(x=>x!==g); selGroup=null; });
  preview.set(g, det.querySelector('#cubeCv'));
}
function freeCell(g){ for(const y of [2,1,3,0,4]) for(const z of [2,1,3,0,4]) for(const x of [2,1,3,0,4]) if(!g.members.some(m=>m.x===x&&m.y===y&&m.z===z)) return {x,y,z}; return {x:0,y:0,z:0}; }

/* small 3D preview of the 5×5×5 cube */
const preview=(()=>{
  let r=null,sc,cam,ctl,boxes=null,cv=null,group=null,active=false;
  function init(){
    r=new THREE.WebGLRenderer({antialias:true,alpha:true}); r.setPixelRatio(Math.min(devicePixelRatio,2));
    sc=new THREE.Scene(); cam=new THREE.PerspectiveCamera(40,1,.1,100); cam.position.set(7,6,9);
    sc.add(new THREE.AmbientLight(0xffffff,.7)); const d=new THREE.DirectionalLight(0xffffff,.6); d.position.set(3,5,4); sc.add(d);
    const edges=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(5,5,5)),new THREE.LineBasicMaterial({color:0x7fc8ff,transparent:true,opacity:.6})); sc.add(edges);
    const g=new THREE.GridHelper(5,5,0x7fc8ff,0x34506e); g.position.y=-2.5; sc.add(g);
    const arrow=new THREE.Mesh(new THREE.ConeGeometry(.3,.7,3),new THREE.MeshBasicMaterial({color:0xff6a45})); arrow.rotation.x=-Math.PI/2; arrow.position.set(0,-2.5,-3.2); sc.add(arrow);
    boxes=new THREE.Group(); sc.add(boxes);
  }
  function set(g,canvas){
    group=g; if(!g||!canvas){ cv=null; return; }
    if(!r) init();
    canvas.replaceWith(r.domElement); r.domElement.id='cubeCv'; cv=r.domElement;
    if(!ctl){ ctl=new THREE.OrbitControls(cam,r.domElement); ctl.enableZoom=false; ctl.enablePan=false; ctl.autoRotate=true; ctl.autoRotateSpeed=.8; }
    while(boxes.children.length) boxes.remove(boxes.children[0]);
    const fi=flagIndex(g);
    g.members.forEach((m,i)=>{ const s=i===fi?1:.86; /* the flagship's box is a little larger and brighter */
      const b=new THREE.Mesh(new THREE.BoxGeometry(s,s,s),new THREE.MeshStandardMaterial({color:GROUP_COLORS[i],emissive:GROUP_COLORS[i],emissiveIntensity:i===fi?.6:.25,transparent:true,opacity:.9}));
      b.position.set(m.x-2,m.y-2,m.z-2); boxes.add(b);
      const st=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(m.x-2,m.y-2,m.z-2),new THREE.Vector3(m.x-2,-2.5,m.z-2)]),new THREE.LineBasicMaterial({color:GROUP_COLORS[i],transparent:true,opacity:.6})); boxes.add(st); });
  }
  function loop(){ requestAnimationFrame(loop); if(!active||!cv||!r) return;
    const w=cv.parentElement.clientWidth, h=Math.min(w,280); if(cv.width!==Math.round(w*r.getPixelRatio())||cv.height!==Math.round(h*r.getPixelRatio())){ r.setSize(w,h); cam.aspect=w/h; cam.updateProjectionMatrix(); }
    ctl.update(); r.render(sc,cam); }
  requestAnimationFrame(loop);
  return {set, get active(){return active;}, set active(v){active=v;}};
})();

/* ---------- unit database ---------- */
const DATA_TEAMS=[
  {id:'earth',name:'地球連合',en:'EARTH FED.',color:'var(--blue)'},
  {id:'mars',name:'惑星共和国',en:'PLANETARY REP.',color:'#ff6a45'}
];
const DATA_GROUND=WOS_GROUND_RULES;
const DATA_GROUPS=[
  ['I','INFANTRY','歩兵',['infantry','heavyInfantry','commando']],
  ['A','ARMOR','機甲・砲兵',['vehicle','apc','artillery','guidedRocket','mobileAA']],
  ['W','W.A.S.','W.A.S.',['was']],
  ['S','SUPPORT','支援',['scout','engineer','supply']],
  ['U','UNMANNED','無人',['mechanicalAssault']],
  ['F','AIR','航空',['fighter','attack','supportAircraft']]
];
const DATA_EN={
  cv:'CORVETTE',ff:'FRIGATE',dd:'DESTROYER',cl:'CRUISER',bb:'BATTLESHIP',cvb:'FLEET CARRIER',mas:'ASSAULT LANDING SHIP',masc:'ASSAULT CARRIER',
  infantry:'ENHANCED INFANTRY',heavyInfantry:'HEAVY ENHANCED INFANTRY',commando:'ENHANCED COMMANDO',vehicle:'MAIN BATTLE TANK',
  apc:'ARMORED PERSONNEL CARRIER',artillery:'SELF-PROPELLED ARTILLERY',guidedRocket:'UNGUIDED ROCKETS',mobileAA:'SELF-PROPELLED ANTI-AIRCRAFT GUN',
  was:'GROUND W.A.S.',scout:'SCOUT',engineer:'ENGINEERS',supply:'SUPPLY',mechanicalAssault:'MECHANIZED ASSAULT',
  fighter:'FIGHTER',attack:'ATTACK AIRCRAFT',supportAircraft:'STRATEGIC SUPPORT AIRCRAFT'
};
const DATA_DESCRIPTIONS={
  infantry:'小銃を持つ歩兵。地上の拠点を占拠し、森や町で戦う。',
  heavyInfantry:'重装備の歩兵。発射機を備え、装甲のある相手や空の敵も狙える。',
  commando:'機動力の高い歩兵。森や町、陣地の遮蔽を生かして戦う。',
  vehicle:'突破の槍。厚い正面装甲と長い砲で、敵の線を破って奥へ進む。横と上は薄いので、回り込みと上からの攻撃に弱い。',
  apc:'歩兵を運ぶ装輪車両。道路で機動力を発揮する。',
  artillery:'離れた場所から間接射撃で味方を支援する。',
  guidedRocket:'一斉射で広い範囲を砲撃する。',
  mobileAA:'移動しながら味方に随伴し、空からの攻撃に備える。',
  was:'突破力と殲滅力。歩き・地表すれすれの巡航・低高度を切り替え、地形を飛び越えて回り込む。',
  scout:'味方に先んじて進み、敵を見つける。ドローンを打ち上げて先の様子を探れる。',
  engineer:'橋を架け、味方の渡河を助ける。',
  supply:'前線の味方に弾薬と燃料を届ける。',
  mechanicalAssault:'小銃を備えた無人の突撃部隊。',
  fighter:'空の敵を迎撃する戦闘機。',
  attack:'低高度から地上の目標を攻撃し、空の敵とも戦う。',
  supportAircraft:'広い範囲を索敵し、投下進入から爆撃する。'
};
const dataEntries=groups=>groups.map(([prefix,en,name,ids])=>({en,name,units:ids.map((id,i)=>({
  id,group:name,code:`${prefix}-${String(i+1).padStart(2,'0')}`,name:(SHIP[id]||DATA_GROUND.unitTypes[id]).name
}))}));
const DATA_LISTS={
  space:dataEntries([['N','FLEET','艦艇',SHIPS.map(s=>s.id)]]),
  ground:dataEntries(DATA_GROUPS)
};
const dataState={force:'space',space:{unit:'cv',team:0,motion:'stop',height:'low',research:'now'},
  ground:{unit:'infantry',team:0,motion:'stop',height:'walk',research:'max'}};
const dataNum=n=>n.toLocaleString('ja-JP',{maximumFractionDigits:2});
const dataStat=(code,label,value,max,unit='',shown=dataNum(value))=>({code,label,value,max,unit,shown});
const dataValue=s=>s.unit?`${s.shown} ${s.unit}`:s.shown;
const dataDistanceMax={}; // 元データの同じ種類の射程の最大をゲージに使う。
const dataRanges=r=>[['RNG-D',r.ground!==undefined?'対地':'直接',r.ground??r.direct],
  ['RNG-I','間接',r.indirect?.max,r.indirect?.min],['RNG-AA','対空',r.air??r.aa]];
const groundTypes=[...Object.values(DATA_GROUND.unitTypes),groundUnitRules({groundKind:'was',side:'earth'},DATA_GROUND)];
for(const t of groundTypes){
  for(const r of [t.fireRangesKm,t.fireRangesKm.airborne].filter(Boolean)){
    for(const [code,,value=0] of dataRanges(r)) dataDistanceMax[code]=Math.max(value,dataDistanceMax[code]||0);
  }
}
const dataGroundSpeedMax=Math.max(...groundTypes.map(t=>t.speed),...Object.values(DATA_GROUND.wasFlight.speed),
  ...Object.values(DATA_GROUND.airCombat.cruiseKmSec).map(v=>v*GROUND_SCALE));
const dataGroundHpMax=Math.max(...groundTypes.map(t=>t.hp));
const dataGroundSight=k=>(DATA_GROUND.sight[k]??DATA_GROUND.sight.basic)/GROUND_SCALE;
const dataGroundSightMax=Math.max(...Object.keys(DATA_GROUND.unitTypes).map(dataGroundSight));
const dataArmorParts=a=>typeof a==='number'?[a,a,a]:[a?.front,a?.side,a?.top];
const dataGroundArmorMax=Math.max(...groundTypes.flatMap(t=>dataArmorParts(t.armor).map(v=>v??0)));
// docs/ground-tempo.md。地形・補給・道路の補正が入る前の速さ。
const dataGroundSpeedKmh=speed=>String(Math.round(speed*15));

function groundDataInfo(id,state,side){
  const unit={groundKind:id,team:state.team,groundTechStage:state.research==='initial'?0:1};
  const rules=groundRulesFor(unit,DATA_GROUND),t=groundUnitRules(unit,DATA_GROUND);
  const wasAir=id==='was'&&state.height!=='walk', lowWas=wasAir&&state.height==='low';
  const aircraft=DATA_GROUPS.at(-1)[3].includes(id);
  const cruise=rules.airCombat.cruiseKmSec[id];
  const flight=wasAir?groundWasFlightRules(unit,DATA_GROUND):null;
  const speed=flight?flight.speed[state.height]:cruise?cruise*GROUND_SCALE:t.speed;
  const ratedSpeed=dataStat('SPD','速さ',speed,dataGroundSpeedMax,'km/h',dataGroundSpeedKmh(speed));
  const move=[ratedSpeed,dataStat('HP','耐久',t.hp,dataGroundHpMax)];
  const armor=dataArmorParts(t.armor).map((v,i)=>dataStat(['ARM-F','ARM-S','ARM-T'][i],
    '装甲 '+['前','横','上'][i],v??0,dataGroundArmorMax,'',v===undefined?'—':dataNum(v)));
  if(t.armor!==undefined) move.push(...armor);
  if(t.armor?.shapedFront!=null)move.push(dataStat('ARM-SH','装甲 前（成形炸薬）',t.armor.shapedFront,
    DATA_GROUND.unitTypes[id].armor.shapedFront));
  if(t.evasion!=null){
    const evasion=flight?.evasion??t.evasion;
    move.push(dataStat('EVA','回避',evasion,1,'%',dataNum(evasion*100)));
  }
  const sight=dataGroundSight(id);
  const see=[dataStat('VIS','視界',sight,dataGroundSightMax,'km')];
  const ranges=dataRanges(lowWas?t.fireRangesKm.airborne:t.fireRangesKm);
  // 飛行する攻撃機は低高度からのみ対地射撃できる（groundFireFactor）。
  for(const [code,label,distance,min] of ranges){
    if(!distance||(aircraft&&state.height==='high'&&label==='対地')) continue;
    const shown=min===undefined?dataNum(distance):`${dataNum(min)}〜${dataNum(distance)}`;
    see.push(dataStat(code,label,distance,dataDistanceMax[code],'km',shown));
  }
  const rings=[...see];
  if(id==='scout'){
    const hide=rules.sight.concealment.scout;
    see.push(dataStat('STL','隠蔽性',1-hide,1,'',`×${hide.toFixed(2)}`));
  }
  const spec=groundModelFor(id,side);
  const count=spec.offsets.length, people=DATA_GROUPS[0][3].includes(id)||id==='mechanicalAssault';
  const org=[['1小隊',count+(aircraft||id==='was'?'機':people?'人':'両')],['補給の重さ',rules.supplyWeight[id]],
    ['士気の最大',Math.round(rules.supply.max*(rules.supply.moraleMax[id]??1))]];
  if(t.countermeasures)org.push(['フレア',t.countermeasures.flaresPerAircraft+' 発 / 機']);
  const weapons=t.weapons?.map(w=>[w.power,w.pen,`${w.airOnly?'対空':w.air||w.wasCannon?'地上・空':'地上'}${w.top?'・上から':''}`])||[];
  const strikeOnly=id==='guidedRocket'||id==='supportAircraft';
  if(strikeOnly) weapons.push([rules.strike[id].damagePerBody??t.dmg*(rules.strike[id].dmgScale??1),'—','地点攻撃']);
  if(id==='fighter') weapons.push([t.dmg,'—','対空']);
  if(t.infraredRangeKm)weapons.push([rules.infrared.damagePerBody,'—','赤外線ミサイル']);
  if(t.bombs)weapons.push([t.bombs.damagePerBody,'—','誘導爆弾']);
  const drone=id==='scout'?groundDroneSpec(unit,DATA_GROUND):null;
  if(drone)weapons.push([drone.weapon.power,drone.weapon.pen,'ドローン自爆']);
  const pose=id==='was'&&wasAir?(state.motion==='fire'?'wasFlyFire':state.motion==='move'?'wasFlyMarch':'wasFly')
    :state.motion==='move'?spec.move[id==='was'?spec.cycle:0]||spec.key
    :state.motion==='fire'&&id==='was'?'wasFire':spec.key;
  const model=spec.key==='wasE'?(WAS_EARTH_KEYS[pose]??pose):pose;
  let motionNote=state.motion==='move'?`移動中の基準速度 ${dataValue(ratedSpeed)}`:'';
  if(state.motion==='fire'&&t.dmg){
    const cost=aircraft?(strikeOnly?rules.supply.airStrike:rules.supply.airShot):(strikeOnly?rules.supply.strike:rules.supply.shot);
    motionNote=`${strikeOnly?'地点攻撃':'射撃'}の補給消費 ${dataNum(cost)}（1回あたりの基準値）`;
  }
  let desc=DATA_DESCRIPTIONS[id];
  if(id==='was'&&side==='earth'){
    const [chainGun,cannon,missiles]=t.weapons;
    desc+=`${chainGun.name}・${cannon.name}・${missiles.name}を装備。ミサイルは${missiles.rounds}発を${missiles.roundInterval}秒間隔で発射し、${missiles.reloadSec}秒で再装填する。`;
  }
  return {desc,move,see,rings,armor,org,weapons,model,motionNote,drone};
}

function spaceDataInfo(id,state,side){
  const ship=SHIP[id], mars=side==='mars'&&D.sides.mars.ships[id];
  const current=state.research==='now';
  const s=current&&side==='earth'?shipNow(id):{...ship};
  if(mars){
    // 共和国の艦種表は固定艦隊と同じ。最初の段階は0で、速度は研究段階によらず最大値。
    const rate=techRate('mars',current?0:1);
    for(const k of ['atk','def','eva','rng']) s[k]=mars[k]*rate;
    s.spd=mars.spd;
  } else if(side==='mars'&&current){
    // 鹵獲艦は地球の初期値（固定艦隊の techFleet）。地球のプレイヤーの研究は適用しない。
    for(const k of ['atk','def','eva','rng']) s[k]*=techRate('earth',0);
  }
  // 距離1 = 100 km。時計はゲームの1秒で CLOCK_BASE 分。射程は armyToFleet / techFleet と同じ。
  const kmPerUnit=100;
  const speed=dataStat('SPD','速度',s.spd,10,'km/s',((2+s.spd)*SPEED_K*kmPerUnit/(CLOCK_BASE*60)).toFixed(2));
  const move=[speed,dataStat('DEF','防御',s.def,10),dataStat('EVA','回避',s.eva,10)];
  const sightKm=sightOf(s)*kmPerUnit,rangeKm=(10+s.rng*1.6)*kmPerUnit;
  const sight=dataStat('VIS','視界',s.vis,10,'km',dataNum(sightKm));
  const range=dataStat('RNG','射程',s.rng,10,'km',dataNum(rangeKm));
  const hide=dataStat('STL','隠蔽性',s.stl,10,'',`×${concealOf(s).toFixed(2)}`);
  const arms=[dataStat('ATK','攻撃',s.atk,10),dataStat('AA','対空照準',s.aa,10)];
  const hangar=mars?.was?{...ship.hangar,was:mars.was}:ship.hangar;
  const notes=['※ 視界は、プラズマの雲の中で光学で敵を見分けられる距離'];
  if(state.motion==='fire') notes.push(`射撃後 ${FIRE_REVEAL} 秒は射線が通る敵に位置が分かる`);
  if(state.motion==='move') notes.push(`移動中の基準速度 ${dataValue(speed)}`);
  return {desc:ship.note,move,see:[sight,hide,range],rings:[{...sight,distance:sightKm},{...range,distance:rangeKm}],defense:move.slice(1),arms,
    org:[['最大隻数',`${ship.max}隻（1支隊）`],['搭載',hangarStr(hangar)||'—']],
    weapon:ship.weapon,model:SPACE_MODELS[id][side],notes};
}

const DATA_BLUE='#7fc8ff',DATA_BRASS='#e2c58a',DATA_DIM='rgba(127,200,255,.22)';
const dataPoint=(radius,degrees)=>[150+radius*Math.cos(degrees*Math.PI/180),82+radius*Math.sin(degrees*Math.PI/180)];
function dataArc(radius,start,end){
  const [x,y]=dataPoint(radius,start),[toX,toY]=dataPoint(radius,end);
  return `M${x} ${y} A${radius} ${radius} 0 ${end-start>180?1:0} 1 ${toX} ${toY}`;
}
function dataTag(radius,angle,dir,label,color){
  const [x,y]=dataPoint(radius,angle), elbow=x+dir*9, end=elbow+dir*12;
  return `<g stroke="${color}" fill="none"><circle cx="${x}" cy="${y}" r="3.6"/>
    <path d="M${x-3.6} ${y}h7.2 M${x} ${y-3.6}v7.2"/><path d="M${x+dir*4} ${y-4}L${elbow} ${y-9}H${end}" opacity=".8"/></g>
    <text x="${end+dir*4}" y="${y-5.5}" fill="${color}" text-anchor="${dir>0?'start':'end'}">${esc(label)}</text>`;
}
const dataCircle=(r,style)=>`<circle cx="150" cy="82" r="${r}" ${style}/>`;
const dataCenter=dataCircle(3.5,`fill="${DATA_BLUE}"`);
const dataSvg=body=>`<svg viewBox="0 0 300 160" aria-hidden="true">${body}</svg>`;
function dataRangePlot(rings){
  const distances=rings.map(s=>s.distance??s.value);
  const max=Math.max(...distances);
  const r=distances.map(d=>Math.max(7,66*d/max));
  // v5 の引き出し線。間接もあるときは左下を使い、左側に並ぶ射程の文字を離す。
  const angles=[-38,24,-146,120];
  return dataSvg(r.map((radius,i)=>dataCircle(radius,`fill="none" stroke="${i?DATA_BRASS:DATA_BLUE}" stroke-opacity="${i?.6:.55}" ${i?'stroke-dasharray="2 4"':''}`)).join('')+
    dataCircle(9,'fill="rgba(127,200,255,.12)"')+dataCenter+
    rings.map((s,i)=>dataTag(r[i],angles[i],i<2?1:-1,`${s.label} ${dataValue(s)}`,i?DATA_BRASS:DATA_BLUE)).join(''));
}
function dataArmorPlot(info,id){
  if(info.armor){
    const [front,side,top]=info.armor;
    // 弧の太さは承認済み v5 の表示尺度。
    const width=s=>1.2+s.value/2500*8;
    const arc=(start,end,color,w,opacity=1)=>`<path d="${dataArc(48,start,end)}" fill="none" stroke="${color}" stroke-width="${w}" opacity="${opacity}"/>`;
    return dataSvg(dataCircle(68,`fill="none" stroke="${DATA_DIM}" stroke-dasharray="2 4"`)+
      dataCircle(68,`fill="none" stroke="${DATA_BLUE}" stroke-opacity=".5" stroke-width="${width(top)}" stroke-dasharray="1.5 5"`)+
      arc(-38,38,DATA_BLUE,width(front))+arc(52,128,DATA_BLUE,width(side),.75)+arc(232,308,DATA_BLUE,width(side),.75)+
      arc(142,218,DATA_DIM,1.2)+dataTag(48,0,1,'前 '+front.shown,DATA_BLUE)+dataTag(48,90,-1,'横 '+side.shown,DATA_BLUE)+
      dataTag(68,-60,1,'上 '+top.shown,DATA_BRASS))+
      `<div class="ud-armor-mark">${WOS_MARKS.ground(id,'A',false)}</div>`;
  }
  const arcs=info.defense.map((s,i)=>{
    const r=i?46:64,color=i?DATA_BRASS:DATA_BLUE,end=-225+270*Math.min(1,s.value/s.max);
    return `<path d="${dataArc(r,-225,45)}" fill="none" stroke="${DATA_DIM}"/>
      <path d="${dataArc(r,-225,end)}" fill="none" stroke="${color}" stroke-width="5" ${i?'stroke-dasharray="3 3"':''}/>`+
      dataTag(r,end,i?-1:1,`${s.label} ${s.shown}`,color);
  }).join('');
  return dataSvg(arcs+dataCenter);
}

const dataCaption=(en,ja,tail='')=>`<div class="ud-caption"><span>${en}</span> <b>${ja}</b>${tail?`<span class="ud-caption-end">${tail}</span>`:''}</div>`;
const dataDot=team=>`<i class="ud-dot" aria-hidden="true" style="--ud-team:${team.color}"></i>`;
function dataStatRows(stats){
  return stats.map(s=>`<div class="ud-stat" data-unit-stat="${s.code}">
    <span class="ud-stat-label">${s.code}<small>${s.label}</small></span>
    <span class="seg" aria-hidden="true" style="--v:${Math.min(100,s.value/s.max*100)}%"></span>
    <b${s.code==='STL'?' title="敵に見つかる距離の倍率"':''}>${s.shown}${s.unit?` <small>${s.unit}</small>`:''}</b></div>`).join('');
}
function dataSpecs(entry,file,info,ground){
  const plot=(en,ja,svg)=>`<div>${dataCaption(en,ja)}<div class="ud-plot">${svg}</div></div>`;
  const weapons=ground?(info.weapons.length?`<table class="ud-weapons"><thead><tr><th>威力</th><th>貫通</th><th>向き</th></tr></thead>
    <tbody>${info.weapons.map(row=>`<tr>${row.map(v=>`<td>${esc(typeof v==='number'?dataNum(v):v??'—')}</td>`).join('')}</tr>`).join('')}</tbody></table>`:'—')
    :`${dataStatRows(info.arms)}${info.weapon?`<dl class="ud-pairs"><dt>主砲</dt><dd>${info.weapon.effect==='beam'?'ビーム':esc(info.weapon.effect)}・${info.weapon.every}秒ごと</dd></dl>`:''}`;
  const notes=info.notes||[info.motionNote].filter(Boolean);
  const drone=info.drone;
  const scout=drone?`<div class="ud-drone">${dataCaption('DRONE','ドローン')}
    <p>生き残った小隊ごとに、光ファイバードローン ${drone.airframes} 機を1駒として打ち上げる。旋回偵察・帰還・自爆を指示できる。</p>
    <p>行動半径 ${dataNum(drone.rangeKm)} km・電池 ${drone.batterySec*DATA_GROUND.clock.minutesPerSecond} 分（作戦の時計）</p></div>`:'';
  return `<section class="ud-plate ud-sheet">
    ${dataCaption('SPEC','諸元',file)}
    <div class="ud-english">${entry.code} — ${DATA_EN[entry.id]}</div>
    <div class="ud-name"><h3>${esc(entry.name)}</h3><span>${entry.group}</span></div>
    <p class="ud-description">${esc(info.desc)}</p>
    <div class="ud-columns">
      ${plot(ground?'ARMOR':'DEFENSE',ground?'装甲':'守り',dataArmorPlot(info,entry.id))}
      ${plot('RANGE','届く距離',dataRangePlot(info.rings))}
      <div>${dataCaption('MOBILITY','動きと守り')}${dataStatRows(info.move)}</div>
      <div>${dataCaption('SENSORS','見る・届く')}${dataStatRows(info.see)}${scout}</div>
    </div>
    ${notes.map(note=>`<p class="ud-note">${note}</p>`).join('')}
    <div class="ud-columns ud-bottom">
      <div>${dataCaption('ARMAMENT','武器')}${weapons}</div>
      <div>${dataCaption('ORGANIZATION','編成')}<dl class="ud-pairs">${info.org.map(([label,value])=>`<dt>${label}</dt><dd>${esc(value)}</dd>`).join('')}</dl></div>
    </div>
  </section>`;
}
function dataBonus(ground){
  const rows=ground?[{name:'旅団',cond:'大隊の組み合わせ',eff:'種類と効果は未定'}]:BONUSES;
  return `<section class="ud-plate ud-sheet ud-bonus-sheet">
    ${dataCaption('BONUS','編成ボーナス')}
    ${ground?'':'<p class="ud-description">打撃群の中の艦の組み合わせでつく効果（仮）。</p>'}
    <table id="bonusTbl" class="ud-bonus-table"><thead><tr><th>名前</th><th>条件</th><th>効果</th></tr></thead>
    <tbody>${rows.map(b=>`<tr><th scope="row">${esc(b.name)}</th><td>${esc(b.cond)}</td><td>${esc(b.eff)}</td></tr>`).join('')}</tbody></table>
  </section>`;
}
function dataModelPanel(entry,state,team,ground){
  const select=(key,en,ja,choices)=>`<div class="ud-control-label">${en}<small>${ja}</small></div>
    <div class="ud-choices" role="group" aria-label="${ja}">${choices.map(([value,label,dot,disabled])=>
      `<button type="button" class="ud-plate" data-unit-${key}="${value}" aria-pressed="${state[key]===value}" ${disabled?'disabled':''}>${dot||''}${label}${disabled?LOCK:''}</button>`).join('')}</div>`;
  const heights=entry.id==='was'?[['walk','歩き'],['cruise','巡航'],['low','低高度']]
    :DATA_GROUPS.at(-1)[3].includes(entry.id)?[['low','低高度'],['high','高高度']]:null;
  return `<aside class="ud-side">
    <section class="ud-plate ud-model">
      ${dataCaption('MODEL','模型',dataDot(team)+team.en)}
      <div class="ud-stage"></div>
      <div class="ud-telemetry"><span class="ud-angles"></span><span>ドラッグで回す・ホイールで寄る</span></div>
    </section>
    <section class="ud-plate ud-state">${dataCaption('STATE','状態')}<div class="ud-controls">
      ${select('motion','MOTION','動き',[['stop','停止'],['move','移動'],['fire','射撃']])}
      ${heights?select('height','HEIGHT','高さ',heights):''}
      ${select('team','SIDE','陣営',DATA_TEAMS.map((t,i)=>[i,t.name,dataDot(t)]))}
      ${select('research','TECH','研究',[[ground?'initial':'now',ground?'初期':'今'],['max','最大']])}
      ${ground?'':'<p class="ud-note">自分で編成した艦は最大の3割から始まる</p>'}
    </div></section></aside>`;
}

const dataModel=(()=>{
  let renderer,scene,camera,controls,objects,model,stage,readout,frame=null,unit,modelKey;
  let canvas,touchStart,lastTap,interacting=false,idleUntil=0,lastFrame=0;
  // 仮: 操作を離してから自動回転を再開する待ち時間、ダブルタップの時間と指のずれの許容幅。
  const idleDelay=1600,tapGap=320,tapSlop=18;
  // 仮: 見本の初期距離に対するズームの限界。自動回転は編成プレビューと同じ設定値。
  const zoomMin=.55,zoomMax=2.25;
  const reset=()=>{
    controls.autoRotate=false; controls.reset(); idleUntil=performance.now()+idleDelay;
    updateReadout();
  };
  function updateReadout(){
    const heading=(Math.round(THREE.MathUtils.radToDeg(controls.getAzimuthalAngle()))+360)%360;
    const elevation=Math.round(90-THREE.MathUtils.radToDeg(controls.getPolarAngle()));
    const text=`HDG ${String(heading).padStart(3,'0')}°　 ELV ${elevation}°`;
    if(readout&&readout.textContent!==text) readout.textContent=text;
  }
  function init(){
    renderer=new THREE.WebGLRenderer({antialias:true,alpha:true}); renderer.setPixelRatio(1);
    canvas=renderer.domElement;
    canvas.setAttribute('aria-label','模型。ドラッグで回転、ホイールかピンチで拡大・縮小、ダブルクリックかダブルタップで初期位置');
    canvas.title='ドラッグで回転・ホイールかピンチで拡大縮小・ダブルクリックかダブルタップで戻す';
    scene=new THREE.Scene(); camera=new THREE.PerspectiveCamera(28,1,.01,100);
    scene.add(new THREE.HemisphereLight(0xdde8ff,0x223044,.9));
    const light=new THREE.DirectionalLight(0xffffff,.8); light.position.set(3,5,4); scene.add(light);
    objects=new THREE.Group(); scene.add(objects);
    controls=new THREE.OrbitControls(camera,canvas); controls.enablePan=false; controls.autoRotateSpeed=.8;
    controls.addEventListener('start',()=>{ interacting=true; controls.autoRotate=false; });
    controls.addEventListener('end',()=>{ interacting=false; idleUntil=performance.now()+idleDelay; });
    canvas.addEventListener('dblclick',reset);
    canvas.addEventListener('touchstart',e=>{ touchStart=e.touches.length===1?e.touches[0]:null; if(!touchStart) lastTap=null; });
    canvas.addEventListener('touchend',e=>{
      const touch=e.changedTouches[0];
      if(!touchStart||e.touches.length||Math.hypot(touch.clientX-touchStart.clientX,touch.clientY-touchStart.clientY)>tapSlop){
        lastTap=touchStart=null; return;
      }
      const now=performance.now();
      if(lastTap&&now-lastTap.time<=tapGap&&Math.hypot(touch.clientX-lastTap.x,touch.clientY-lastTap.y)<=tapSlop){
        reset(); lastTap=null;
      } else lastTap={x:touch.clientX,y:touch.clientY,time:now};
      touchStart=null;
    });
    canvas.addEventListener('touchcancel',()=>{
      lastTap=touchStart=null;
      interacting=false; idleUntil=performance.now()+idleDelay;
    });
  }
  function disposeObjects(){
    for(const o of [...objects.children]){ objects.remove(o); o.geometry.dispose(); o.material.dispose(); }
    model=null; modelKey=null;
  }
  function build({key,ground,resetView}){
    disposeObjects();
    const geo=groundShapeGeo(key); geo.computeBoundingSphere();
    const {radius,center}=geo.boundingSphere;
    model=new THREE.Mesh(geo,new THREE.MeshLambertMaterial({vertexColors:true,flatShading:true}));
    model.rotation.y=-.6; objects.add(model); modelKey=key;
    const scale=radius*(ground?1:.72),y=ground?-.002:center.y-radius*.3;
    function ring(inner,outer,color,dashed){
      const geometry=new THREE.RingGeometry(scale*inner,scale*outer,dashed?144:128);
      // Keep alternating pairs of sectors in a single mesh for the inner/outer edges of the dashes.
      if(dashed) geometry.setIndex(Array.from(geometry.index.array).filter((_,i)=>Math.floor(i/12)%2===0));
      const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color,transparent:true,opacity:.55,side:THREE.DoubleSide,depthWrite:false}));
      mesh.rotation.x=-Math.PI/2; mesh.position.set(center.x,y,center.z); objects.add(mesh);
    }
    ring(1.1,1.115,DATA_BLUE,false); ring(1.42,1.428,DATA_BRASS,true);
    const d=radius/Math.sin(THREE.MathUtils.degToRad(camera.fov/2))*1.2;
    const target=center.clone().add(new THREE.Vector3(0,-radius*.1,0));
    const initial=center.clone().add(new THREE.Vector3(d*.55,d*.42,d*.72)).sub(target);
    const distance=initial.length();
    const offset=resetView?initial:camera.position.clone().sub(controls.target).multiplyScalar(distance/(controls.minDistance/zoomMin));
    controls.minDistance=distance*zoomMin; controls.maxDistance=distance*zoomMax;
    controls.target.copy(target); controls.target0.copy(target); controls.position0.copy(target).add(initial);
    camera.position.copy(target).add(offset); controls.autoRotate=false; controls.update();
  }
  function draw(now){
    frame=null;
    if(menu.hidden||screen!=='data'||!stage?.isConnected){ clear(); return; }
    // 仮: 模型は毎秒最大30回描画。表示中だけ次のフレームを予約する。
    if(now-lastFrame>=1000/30||!lastFrame){
      lastFrame=now;
      const w=stage.clientWidth,h=stage.clientHeight;
      if(w&&h){
        if(canvas.width!==w||canvas.height!==h){ renderer.setSize(w,h,false); camera.aspect=w/h; camera.updateProjectionMatrix(); }
        controls.autoRotate=!interacting&&now>=idleUntil;
        controls.update();
        renderer.render(scene,camera);
        updateReadout();
      }
    }
    frame=requestAnimationFrame(draw);
  }
  function show(root,id,key,ground,team){
    if(!renderer) init();
    stage=root.querySelector('.ud-stage'); readout=root.querySelector('.ud-angles'); stage.append(canvas);
    if(key!==modelKey) build({key,ground,resetView:id!==unit});
    if(id!==unit) idleUntil=performance.now()+idleDelay;
    unit=id; model.material.color.copy(TEAM_COL[team]);
    if(frame===null){ lastFrame=0; frame=requestAnimationFrame(draw); }
  }
  function clear(){
    if(frame!==null) cancelAnimationFrame(frame);
    if(model) disposeObjects();
    frame=stage=readout=unit=null; interacting=false; touchStart=lastTap=null;
  }
  return {show,clear};
})();

const dataRoot=document.getElementById('unitData');
const dataScreen=dataRoot.closest('.scr');
const narrowData=matchMedia('(max-width:700px)');
const touchData=matchMedia('(pointer:coarse)').matches;
function fitData(){
  const phone=touchData&&Math.min(window.screen.width,window.screen.height)<=700;
  dataScreen.classList.toggle('ud-compact',phone||narrowData.matches);
  // Mobile browsers fit the default layout viewport to the screen. Compensate in the database only.
  const zoom=phone?Math.max(1,document.documentElement.clientWidth/window.screen.width):1;
  dataScreen.style.setProperty('--ud-zoom',zoom);
}
addEventListener('resize',()=>{ if(screen==='data') fitData(); });
function renderData(focus){
  fitData();
  const force=dataState.force,ground=force==='ground',state=dataState[force],team=DATA_TEAMS[state.team];
  const sameForce=dataRoot.querySelector(`[data-unit-force="${force}"][aria-pressed="true"]`);
  const listScroll=sameForce?dataRoot.querySelector('.ud-units').scrollLeft:0;
  const groups=DATA_LISTS[force];
  const bonus=state.unit==='bonus';
  const entry=bonus?{code:'B-00'}:groups.flatMap(g=>g.units).find(u=>u.id===state.unit);
  const file=`${ground?'GF':'SF'}-${entry.code}`;
  const listButton=(unit,code,name)=>`<button class="ud-plate ud-unit" type="button" data-unit-id="${unit}" aria-pressed="${unit===state.unit}"><code>${code}</code>${esc(name)}<i aria-hidden="true"></i></button>`;
  const info=bonus?null:ground?groundDataInfo(entry.id,state,team.id):spaceDataInfo(entry.id,state,team.id);
  dataRoot.innerHTML=`<div class="ud-top">
    <span class="ud-eyebrow">UNIT DATABASE — <b>${ground?'GROUND FORCES':'SPACE FLEET'}</b></span>
    <span class="ud-status"><span>ファイル <b>${file}</b></span><span>回線 <i aria-hidden="true"></i><b>OK</b></span></span>
  </div><nav class="ud-index" aria-label="兵科の一覧">
    <div class="ud-tabs" role="group" aria-label="軍種">${[['space','宇宙軍'],['ground','地上軍']].map(([id,name])=>
      `<button class="ud-plate" type="button" data-unit-force="${id}" aria-pressed="${id===force}">${name}</button>`).join('')}</div>
    <div class="ud-units">
      ${groups.map(g=>`<div class="ud-group">${g.en} <b>${g.name}</b></div>${g.units.map(u=>listButton(u.id,u.code,u.name)).join('')}`).join('')}
      ${listButton('bonus','B-00','編成ボーナス')}
    </div>
  </nav>
  ${bonus?dataBonus(ground):dataSpecs(entry,file,info,ground)+dataModelPanel(entry,state,team,ground)}`;
  if(bonus) dataModel.clear(); else dataModel.show(dataRoot,entry.id,info.model,ground,state.team);
  if(focus) dataRoot.querySelector(focus)?.focus({preventScroll:true});
  if(dataScreen.classList.contains('ud-compact')){
    const list=dataRoot.querySelector('.ud-units');
    if(sameForce) list.scrollLeft=listScroll;
    else list.querySelector('[aria-pressed="true"]').scrollIntoView({block:'nearest',inline:'center'});
  }
}
dataRoot.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(!button||button.disabled) return;
  const state=dataState[dataState.force];
  for(const [attr,key] of [['force','force'],['id','unit'],['motion','motion'],['height','height'],['team','team'],['research','research']]){
    const value=button.getAttribute('data-unit-'+attr);
    if(value===null) continue;
    if(attr==='force'){
      dataState.force=value; menu.scrollTop=0;
    } else {
      if(attr==='id'&&state.unit!==value){
        state.height=DATA_GROUPS.at(-1)[3].includes(value)?'low':'walk';
        state.motion='stop';
      }
      state[key]=attr==='team'?Number(value):value;
    }
    renderData(`[data-unit-${attr}="${value}"]`);
    if(attr==='id'&&dataScreen.classList.contains('ud-compact')) dataRoot.querySelector('.ud-sheet').scrollIntoView({block:'start'});
    break;
  }
});

/* ---------- operation briefing ---------- */
const BR_NS='http://www.w3.org/2000/svg';
const BR_KIND={inf:'歩',hinf:'重',tank:'戦',apc:'装',scout:'斥',art:'砲',air:'攻',gar:'守'};
// 作戦の地図の記号（矢印・▲・前線の歯・名札）の大きさは km で決めてある。盤の大きさが違っても画面の上で同じ大きさに見えるよう、
// 見える範囲（縦 80 km を基準）に比例させる（ユーザー 2026-12-12「サイズが違っても相対は同じに」）。
let brK=1;
const BR_ARROW={plan:['#8bdfff',.42,'','br-ab'],back:['#7fe0c2',.42,'','br-at'],enemy:['#ff8f7e',.42,'1 .6','br-ar'],convoy:['#ffd27a',.3,'.8 .5','br-ag']};
function brEl(tag,attr,parent){
  const e=document.createElementNS(BR_NS,tag);
  for(const k in attr) e.setAttribute(k,attr[k]);
  if(parent) parent.appendChild(e);
  return e;
}
function brPath(pts){ return 'M'+pts.map(([x,y])=>`${x},${-y}`).join('L'); }
function brClockFn(op){
  const [h0,m0]=(op.start||'08:00').split(':').map(Number);
  const startMin=(h0||0)*60+(m0||0);
  const minPerSec=op.ground?(D.groundRules?.clock?.minutesPerSecond||1):15*(op.clockScale||1);
  return {minPerSec,clk:sec=>{ const m=startMin+Math.floor(sec*minPerSec); return String(Math.floor(m/60)%24).padStart(2,'0')+':'+String(m%60).padStart(2,'0'); }};
}
const brGroups=B=>B?.mapStyle==='front'&&B.groups?.length?B.groups:null;
const brOverviewGroups=B=>B?.overview?.groups?.length?B.overview.groups:(B?.overview?.slides?.length?B.overview.slides.map((_,i)=>({subs:[i]})):null);
// 戦闘中に差し込む命令の枚（battle/ground-flash.js が WOS_MENU.showMidBriefing で開く。2026-12-09）。開いている間、作戦説明はこの枚だけを見せる
let briefingMid=null;
function brCur(){
  if(briefingMid) return {op:briefingMid.op,B:briefingMid.B};
  const op=OPS.find(o=>o.id===sortieOp);
  return {op,B:op?.briefing};
}
function showMidBriefing(opId,mid,done){
  const op=OPS.find(o=>o.id===opId), base=op?.briefing;
  if(!op||!base||!mid?.slides?.length) return false;
  briefingMid={op,B:{...base,overview:null,groups:mid.groups,slides:mid.slides,duration:mid.duration||base.duration},done};
  briefingOpId=null; briefingSlide=0;
  menu.hidden=false; show('briefing');
  return true;
}
// 戦闘中に任務欄の「作戦説明」から開く（battle/ground-mission.js）。命令の枚が出たあとなら（mid）、作戦の枚の最後にその段を足す
function showBattleBriefing(opId,mid,done){
  const op=OPS.find(o=>o.id===opId), base=op?.briefing;
  if(!op||!base) return false;
  let B=base;
  if(mid?.slides?.length&&base.groups){
    const n=base.slides.length;
    B={...base,slides:[...base.slides,...mid.slides],groups:[...base.groups,...mid.groups.map(g=>({...g,subs:g.subs.map(i=>i+n)}))],duration:Math.max(base.duration||0,mid.duration||0)||undefined};
  }
  briefingMid={op,B,done,battle:true};
  briefingOpId=null; briefingSlide=0;
  menu.hidden=false; show('briefing');
  return true;
}
function closeMidBriefing(){
  if(!briefingMid) return;
  const done=briefingMid.done;
  brStopPlayback(); briefingMid=null; briefingOpId=null; briefingSlide=0;
  screen='title'; menu.hidden=true; WOS_BG.screen('title');
  if(done) done();
}
function brPhaseInfo(B,phase){
  const ovGroups=brOverviewGroups(B), ovCount=ovGroups?.length||0;
  const opGroups=brGroups(B), opCount=opGroups?.length||B?.slides?.length||0;
  const total=ovCount+opCount;
  const p=Math.max(0,Math.min(Math.max(0,total-1),phase));
  if(p<ovCount) return {section:'overview',phase:p,local:p,group:ovGroups[p],groups:ovGroups,slides:B.overview.slides,ovCount,opCount,total};
  const local=p-ovCount;
  return {section:'operation',phase:p,local,group:opGroups?.[local]||null,groups:opGroups,slides:B.slides,ovCount,opCount,total};
}
function brDuration(op,B){
  if(B.mapStyle==='front') return B.duration??Math.max(1440,...B.slides.map(s=>s.to||0));
  return B.duration||op.groundScript?.win?.hold?.until||Math.max(1,...B.slides.map(s=>s.to||0));
}
function brStopPlayback(){
  clearTimeout(briefingTimer);
  briefingTimer=null;
}
function brPlayStage(){
  brStopPlayback();
  if(screen!=='briefing'||briefingPinned) return;
  const {B}=brCur();
  if(!B) return;
  const info=brPhaseInfo(B,briefingSlide);
  const count=info.group?.subs.length||0;
  if(count<2) return;
  briefingTimer=setTimeout(()=>{
    briefingTimer=null;
    if(screen!=='briefing'||menu.hidden) return;
    briefingStage=(briefingStage+1)%count;
    updateBriefingSlide();
    brPlayStage();
  },briefingStage===count-1?4000:2200);
}
function brSelectPhase(index){
  briefingSlide=index;
  briefingStage=0;
  briefingPinned=false;
  renderBriefing();
}
// 撮影用に、指定した組の段階を表示して自動送りを止める。
function showBriefingStage(gi,k=0){
  const {B}=brCur();
  if(screen!=='briefing'||(!B?.overview&&B?.mapStyle!=='front')||!Number.isInteger(gi)||!Number.isInteger(k)||gi<0||k<0) return false;
  const info=brPhaseInfo(B,gi);
  if(gi>=info.total) return false;
  if(info.group?k>=info.group.subs.length:k!==0) return false;
  brStopPlayback();
  briefingPinned=true;
  briefingSlide=gi;
  briefingStage=k;
  renderBriefing();
  return true;
}
// 作戦説明と見本で共用。陰影は標高格子の北西光、川幅は各断面の実寸。
function brDrawBoard(svg, { board, labels=[], towns=[], id }) {
  const el=brEl, d=brPath;
  const { w, h, grid, water, terrain, cell } = board;
  const group = before => {
    const g = el('g', { 'clip-path': 'url(#br-front-board)' });
    svg.insertBefore(g, svg.querySelector(before));
    return g;
  };
  const base = group('.br-front-fill'), layer = group('.br-front-outside, .br-front-lines');
  if(grid){
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w / grid.stepKm);
    canvas.height = Math.round(h / grid.stepKm);
    const ctx = canvas.getContext('2d');
    for (let j = 0; j < canvas.height; j++) for (let i = 0; i < canvas.width; i++) {
      const x = i * grid.stepKm, y = j * grid.stepKm;
      const k = Math.round((y-grid.y0)/grid.stepKm)*grid.cols + Math.round((x-grid.x0)/grid.stepKm);
      const slope = (grid.m[k+1]-grid.m[k-1]+grid.m[k-grid.cols]-grid.m[k+grid.cols]) / (2000*grid.stepKm);
      const mountain = terrain?.cells?.[Math.floor(y/cell)*terrain.cols+Math.floor(x/cell)] === '山岳';
      ctx.fillStyle = slope > 0 ? '#c8c8c8' : '#07111f';
      ctx.globalAlpha = Math.min(.42, Math.abs(slope)*(mountain ? .85 : .45));
      ctx.fillRect(i, canvas.height-1-j, 1, 1);
    }
    el('image', { href: canvas.toDataURL(), x:0, y:-h, width:w, height:h }, base);
  }
  const exercise=id==='exercise2';
  if(exercise&&water.shallow)el('path',{d:d(water.shallow)+'Z',fill:'rgba(42,102,140,.35)'},layer);
  if(exercise&&water.deepChannel)el('path',{d:d(water.deepChannel.points),fill:'none',stroke:'#2c6f96','stroke-width':water.deepChannel.widthKm,'stroke-linecap':'round'},layer);
  if(!id&&water.sea?.length) el('path',{d:d(water.sea)+'Z',fill:'#0b2a44'},layer);
  for (const town of [...board.districts,...(board.settlements.length?board.settlements:towns)]) {
    if (town.polygon&&id==='kuwaitSouth'){
      el('path',{d:d(town.polygon)+'Z',fill:town.kind==='industrial'?'#4a4a4e':'#55524c'},base);
      el('path',{d:d(town.polygon)+'Z',fill:'none',stroke:'rgba(220,226,232,.55)',
        'stroke-width':.22,'stroke-dasharray':'.7 .5'},layer);
    } else if (town.polygon) el('path', { d:d(town.polygon)+'Z', fill:'rgba(200,200,200,.24)', stroke:'#c8c8c8',
      'stroke-width':.15, 'stroke-dasharray':'.4 .4' }, base);
    else if(Number.isFinite(town.x+town.y)) el('circle', { cx:town.x, cy:-town.y, r:.48, fill:'#e9eef3' }, layer);
  }
  for (const lake of water.ponds) el('path', { d:d(lake)+'Z', fill:exercise?'#0f3858':'#0b2a44', stroke:'#5fa4c4', 'stroke-width':.15 }, layer);
  const stroke = (pts, color, width) => el('path', { d:d(pts), fill:'none', stroke:color,
    'stroke-width':width, 'stroke-linejoin':'round', 'stroke-linecap':'round' }, layer);
  for (const r of water.rivers) {
    if(exercise||id==='kuwaitSouth'){
      const width=exercise?+((r.widths?r.widths.reduce((a,b)=>a+b,0)/r.widths.length:.45)*1.15).toFixed(2):.4;
      stroke(r.points,'#5fa4c4',width);
      continue;
    }
    for (let i=1; i<r.points.length; i++)
      stroke([r.points[i-1],r.points[i]], '#5fa4c4', r.widths?(r.widths[i-1]+r.widths[i])/2:r.widthKm||.1);
  }
  for (const road of board.roads) {
    const main = road.type === 'main';
    if(exercise)stroke(road.points,main?'#b8a98a':'#7d7460',main?.28:.18);
    else stroke(road.points, main ? '#a99d82' : '#6f6858', main ? .32 : id==='kuwaitSouth'?.2:.22);
  }
  // 橋は同じ道路の切れ目を結ぶ。落橋は切れ目を残し、既存の爆破印の×を使う。
  for (const b of [...board.bridges, ...board.opBridgeSites]) {
    const [x,y] = b.at || [b.x,b.y];
    if(exercise){
      el('rect',{x:x-.45,y:-y-.25,width:.9,height:.5,fill:'#d6c7a4',stroke:'#2a2216','stroke-width':.08},layer);
      continue;
    }
    const ends = board.roads.filter(r=>r.id?.replace(/・\d+$/,'')===b.road && b.road)
      .flatMap(r=>[r.points[0],r.points.at(-1)]).filter(([u,v])=>Math.hypot(u-x,v-y)<1);
    if (ends.length) stroke([ends[0],[x,y],ends[1] || [2*x-ends[0][0],2*y-ends[0][1]]], '#c9bc9a', .32).dataset.bridge=b.id;
    else el('circle',{cx:x,cy:-y,r:.2,fill:'#c9bc9a'},layer).dataset.bridge=b.id;
  }
  for (const {x,y} of board.brokenBridges) for (const s of [-1,1])
    stroke([[x-.4,y-s*.4],[x+.4,y+s*.4]], '#ffd066', .18);
  for (const {x,y,widthKm} of board.fords)
    el('circle',{cx:x,cy:-y,r:widthKm/2,fill:'#c9bc9a'},layer);
  const labelLayer = labels.length ? group('.br-front-lines') : null;
  for (const [name,x,y] of labels) {
    const t = el('text',{x,y:-y,fill:'#c9bc9a',class:'br-lbl'},labelLayer);
    t.style.fontSize='1.15px';
    t.textContent=name;
  }
}

// 盤外の海岸データを切り、盤の辺との交点を残す。
function brClipSea(sea,w,h){
  for(const [axis,limit,sign] of [[0,0,1],[0,w,-1],[1,0,1],[1,h,-1]]){
    sea=sea.flatMap((p,i)=>{
      const q=sea.at(i-1);
      const inside=(p[axis]-limit)*sign>=0;
      const points=inside?[p]:[];
      if(inside!==((q[axis]-limit)*sign>=0)){
        const t=(limit-q[axis])/(p[axis]-q[axis]);
        const cross=q.map((v,j)=>j===axis?limit:v+t*(p[j]-v));
        points.unshift(cross);
      }
      return points;
    });
  }
  return sea;
}

// 盤の辺に沿う区間だけを表示枠まで移し、両端は辺に直角につなぐ。
function brExtendFill(poly,w,h,{x,y,width,height}){
  const points=poly.filter(([u,v],i)=>u!==poly.at(i-1)[0]||v!==poly.at(i-1)[1]);
  return points.flatMap(([u,v],i)=>{
    const prev=points.at(i-1), next=points[(i+1)%points.length];
    const a=u===0?x:u===w?x+width:u;
    const b=v===0?-y-height:v===h?-y:v;
    const edge=p=>(a!==u&&p[0]===u)||(b!==v&&p[1]===v);
    if(!edge(prev)&&!edge(next)) return [[u,v]];
    return [...(edge(prev)?[]:[[u,v]]),[a,b],...(edge(next)?[]:[[u,v]])];
  });
}
// 盤内の地形はそのままに、外側だけに周辺の地形を重ねる。
function brDrawSurround(svg,defs,data,id,w,h,{x,y,width,height}){
  const frame=`M${x},${y}h${width}v${height}h${-width}Z`;
  const clip=brEl('clipPath',{id:'br-surround'},defs);
  brEl('path',{d:frame+`M0,0h${w}v${-h}h${-w}Z`,'clip-rule':'evenodd'},clip);
  const base=brEl('g',{'clip-path':'url(#br-surround)'},svg);
  const water=brEl('g',{'clip-path':'url(#br-surround)'},svg);
  svg.insertBefore(base,svg.querySelector('.br-front-fill'));
  const polygon=rings=>rings.map(r=>brPath(r)+'Z').join('');
  if(data.shade){
    const m=data.margin;
    brEl('image',{href:data.shade,x:-m,y:-h-m,width:w+2*m,height:h+2*m},base);
    brEl('path',{d:data.lakes.map(polygon).join(''),'fill-rule':'evenodd',fill:'#0b2a44',
      stroke:'#5fa4c4','stroke-width':.15},water);
    const lines=(paths,stroke,width,dash)=>brEl('path',{d:paths.map(p=>brPath(p)).join(''),
      fill:'none',stroke,'stroke-width':width,'stroke-linejoin':'round','stroke-linecap':'round',
      'stroke-dasharray':dash},water);
    lines(data.rivers,'#5fa4c4',.22,'none');
    lines(data.rail,'#c9bc9a',.15,'.45 .35');
    lines(data.secondary,'#6f6858',.22,'none');
    lines(data.main,'#a99d82',.32,'none');
    const placed=[];
    for(const [name,u,v] of data.towns){
      if(u>=0&&u<=w&&v>=0&&v<=h) continue;
      const left=u<0||(u>w/2&&u<=w);
      const end=u+(left?-1:1)*(.8+name.length*1.15);
      const lo=Math.min(u,end),hi=Math.max(u,end);
      if(lo<x||hi>x+width||-v<y+1||-v>y+height-1) continue;
      if(placed.some(([a,b,c])=>Math.abs(v-c)<1.8&&lo<b+.6&&hi>a-.6)) continue;
      placed.push([lo,hi,v]);
      brEl('circle',{cx:u,cy:-v,r:.48,fill:'#e9eef3'},water);
      const t=brEl('text',{x:u+(left?-.8:.8),y:-v+.4,fill:'#c9bc9a',class:'br-lbl br-surround-town',
        'text-anchor':left?'end':'start'},water);
      t.style.fontSize='1.15px';
      t.textContent=name;
    }
    return;
  }
  const land=data.land.map(polygon).join('');
  // 盤内と同様に海は陣営色を覆い、市街の塗りは陣営色の下に置く。
  brEl('path',{d:frame+land,'fill-rule':'evenodd',fill:'#0b2a44'},water);
  brEl('path',{d:land,fill:'none',stroke:'#5fa4c4','stroke-width':.18},water);
  for(const rings of data.urban){
    const d=polygon(rings);
    if(id==='kuwaitSouth'){
      brEl('path',{d,'fill-rule':'evenodd',fill:'#55524c'},base);
      brEl('path',{d,fill:'none',stroke:'rgba(220,226,232,.55)','stroke-width':.22,'stroke-dasharray':'.7 .5'},water);
    }else brEl('path',{d,'fill-rule':'evenodd',fill:'rgba(200,200,200,.24)',stroke:'#c8c8c8',
      'stroke-width':.15,'stroke-dasharray':'.4 .4'},base);
  }
  for(const rings of data.lakes)
    brEl('path',{d:polygon(rings),'fill-rule':'evenodd',fill:'#0b2a44',stroke:'#5fa4c4','stroke-width':.15},water);
  for(const line of data.rivers)
    brEl('path',{d:brPath(line),fill:'none',stroke:'#5fa4c4','stroke-width':.22,
      'stroke-linecap':'round','stroke-linejoin':'round'},water);
}
function brBuildMap(svg,op,B,terrain){
  // 見本と同じ順に地形を重ねる。従来の簡略地図とは二重に描かない。
  const detailed=B.map?.detailed && terrain;
  if(detailed) terrain={meta:detailed.meta,display:detailed.display,sites:detailed.sites,
    water:{sea:detailed.water?.sea,coast:detailed.water?.coast}};
  svg.innerHTML='';
  const vb=B.map?.viewBox||[0,-(terrain?.meta?.heightKm||72),terrain?.meta?.widthKm||96,terrain?.meta?.heightKm||72];
  svg.setAttribute('viewBox',vb.join(' '));
  const [vx,vy,vw,vh]=vb;
  const defs=brEl('defs',{},svg);
  const front=B.mapStyle==='front';
  const w=terrain?.meta?.widthKm||96, h=terrain?.meta?.heightKm||72;
  const box=svg.getBoundingClientRect(), aspect=box.width>0&&box.height>0?box.width/box.height:1.9;
  brK=front?Math.max(vw/aspect,vh)/80:1;
  const surround=front&&terrain&&window.WOS_BOARD_SURROUND?.[op.ground];
  let frame;
  if(front){
    // xMidYMid meet で viewBox の両側に見える余白まで含める。
    const dx=Math.max(0,vh*aspect-vw)/2, dy=Math.max(0,vw/aspect-vh)/2;
    const x=Math.min(0,vx-dx), y=Math.min(-h,vy-dy);
    frame={x,y,width:Math.max(w,vx+vw+dx)-x,height:Math.max(0,vy+vh+dy)-y};
    const clip=brEl('clipPath',{id:'br-front-board'},defs);
    brEl('rect',terrain?{x:0,y:-h,width:w,height:h}:frame,clip);
    if(terrain?.water?.sea?.length){
      const clipped=brClipSea(terrain.water.sea,w,h);
      const sea=surround?clipped:brExtendFill(clipped,w,h,frame);
      terrain={...terrain,water:{...terrain.water,sea}};
      const mask=brEl('mask',{id:'br-front-land-mask',maskUnits:'userSpaceOnUse',...frame},defs);
      brEl('rect',{...frame,fill:'#fff'},mask);
      brEl('path',{d:brPath(sea)+'Z',fill:'#000'},mask);
    }
    const hatch=brEl('pattern',{id:'br-front-hatch',width:1.1,height:1.1,patternUnits:'userSpaceOnUse',patternTransform:'rotate(45)'},defs);
    brEl('line',{x1:0,y1:0,x2:0,y2:1.1,stroke:'rgba(255,143,126,.45)','stroke-width':.22},hatch);
  }
  for(const [id,c] of [['br-ab','#8bdfff'],['br-ar','#ff8f7e'],['br-ag','#ffd27a'],['br-at','#7fe0c2']]){
    const m=brEl('marker',{id,viewBox:'0 0 10 10',refX:6,refY:5,markerWidth:3.2,markerHeight:3.2,orient:'auto-start-reverse'},defs);
    brEl('path',{d:'M0,0L10,5L0,10z',fill:c},m);
  }
  const gx0=Math.floor((vx-10)/10)*10, gx1=Math.ceil((vx+vw+10)/10)*10;
  const gy0=Math.floor((vy-10)/10)*10, gy1=Math.ceil((vy+vh+10)/10)*10;
  if(front) brEl('rect',{class:'br-front-base',...frame,fill:'#2a2f33'},svg);
  else{
    brEl('rect',{x:gx0,y:gy0,width:gx1-gx0,height:gy1-gy0,fill:'#16202c'},svg);
    for(let x=gx0;x<=gx1;x+=10) brEl('line',{x1:x,y1:gy0,x2:x,y2:gy1,stroke:'#1f2d3d','stroke-width':.08},svg);
    for(let y=gy0;y<=gy1;y+=10) brEl('line',{x1:gx0,y1:y,x2:gx1,y2:y,stroke:'#1f2d3d','stroke-width':.08},svg);
  }
  if(terrain){
    const board=terrain.display?.board?.length?terrain.display.board:[[0,0],[w,0],[w,h],[0,h]];
    const outline=brEl('path',{d:brPath(board)+'Z',fill:front?'none':'#2a2f33',stroke:'#4d6a86','stroke-width':.15,'stroke-dasharray':'.6 .4'},svg);
    if(front) outline.setAttribute('class','br-front-area');
    if(!front) brDrawMapWater(svg,terrain);
    for(const d of terrain.objects?.districts||[]){
      if(d.polygon?.length) brEl('path',{d:brPath(d.polygon)+'Z',fill:d.kind==='industrial'?'#4a4a4e':'#55524c',stroke:'none'},svg);
    }
    for(const p of terrain.objects?.forest?.islands||[]){
      if(p.polygon?.length) brEl('path',{d:brPath(p.polygon)+'Z',fill:'#2f5140'},svg);
    }
  }
  if(front){
    const fill=brEl('g',{class:'br-front-fill'},svg);
    if(terrain?.water?.sea?.length) fill.setAttribute('mask','url(#br-front-land-mask)');
  }
  if(terrain){
    if(surround) brDrawSurround(svg,defs,surround,op.ground,w,h,frame);
    if(front) brDrawMapWater(svg,terrain,true);
    const roadAllow=B.map?.roads?new Set(B.map.roads):null;
    for(const r of terrain.objects?.roads||[]){
      if(roadAllow&&!roadAllow.has(r.id)) continue;
      if(!r.points?.length) continue;
      const main=r.type==='main';
      brEl('path',{d:brPath(r.points),fill:'none',stroke:main?'#a99d82':'#6f6858','stroke-width':main?.32:.2,'stroke-linejoin':'round'},svg);
    }
  }
  if(front&&terrain){
    const detail=brEl('g',{class:'br-front-detail'},svg);
    for(const d of terrain.objects?.districts||[]){
      if(d.polygon?.length) brEl('path',{d:brPath(d.polygon)+'Z',fill:'none',stroke:'rgba(220,226,232,.55)','stroke-width':.22,'stroke-dasharray':'.7 .5'},detail);
    }
    for(const rv of terrain.water?.rivers||[]){
      if(rv.points?.length) brEl('path',{d:brPath(rv.points),fill:'none',stroke:'#5fa4c4','stroke-width':.4,'stroke-linejoin':'round'},detail);
    }
    const {x,y,width,height}=frame;
    const area=svg.querySelector('.br-front-area').getAttribute('d');
    brEl('path',{class:'br-front-outside',d:`M${x},${y}h${width}v${height}h${-width}Z`+area,
      'fill-rule':'evenodd',fill:'rgba(20,26,34,.28)'},svg);
  }
  if(front){
    const lines=brEl('g',{class:'br-front-lines','clip-path':'url(#br-front-board)'},svg);
    if(terrain?.water?.sea?.length) lines.setAttribute('mask','url(#br-front-land-mask)');
  }
  if(terrain||front){
    for(const l of B.map?.labels||[]){
      const [x,y]=l.at;
      const e=brEl('text',{x,y:-y,fill:l.color||'#c9bc9a',class:'br-lbl'},svg);
      brLabelSize(e,l.size||1.5);
      e.textContent=l.text;
    }
    for(const s of terrain?.sites||[]){
      if(B.map?.hideSites?.includes(s.id)) continue;
      brEl('circle',{cx:s.x,cy:-s.y,r:.75*brK,fill:'none',stroke:'#e9eef3','stroke-width':.18*brK},svg);
      const t=brEl('text',{x:s.x+1.1*brK,y:-s.y+.5*brK,fill:'#e9eef3',class:'br-lbl'},svg);
      brLabelSize(t,1.5);
      t.textContent=s.id+' '+s.name;
    }
  }
  if(detailed){
    const {objects,water,meta,height,terrain:cells}=detailed;
    const board={w,h,grid:height?.grid,cell:meta.cellKm,terrain:cells,water:{rivers:[],ponds:[],...water}};
    for(const key of ['roads','bridges','opBridgeSites','brokenBridges','fords','settlements','districts'])
      board[key]=objects?.[key]||[];
    brDrawBoard(svg,{board,id:op.ground,labels:B.map.roadLabels});
  }
  return brEl('g',{class:'br-layer'},svg);
}
function brLabelSize(e,size){
  if(brK===1&&size===1.5) return;
  e.style.fontSize=(size*brK)+'px';
  e.style.strokeWidth=(.45*brK)+'px';
}
function brDrawMapWater(svg,terrain,front=false){
  if(terrain.water?.sea?.length) brEl('path',{d:brPath(terrain.water.sea)+'Z',fill:'#0b2a44'},svg);
  if(terrain.water?.coast?.length){
    const coast=brEl('path',{d:brPath(terrain.water.coast),fill:'none',stroke:'#5fa4c4','stroke-width':.18},svg);
    if(front) coast.setAttribute('clip-path','url(#br-front-board)');
  }
}
function brDrawItem(g,item){
  if(item.type==='unit'){
    const [x,y]=item.at, c=item.team==='e'?'#ff8f7e':item.team==='g'?'#9aa8b5':'#8bdfff';
    brEl('rect',{x:x-1,y:-y-.7,width:2,height:1.4,fill:'#07111f',stroke:c,'stroke-width':.18},g);
    const t=brEl('text',{x,y:-y+.45,fill:c,'text-anchor':'middle'},g);
    t.style.fontSize='1.1px'; t.style.fontWeight='700'; t.textContent=BR_KIND[item.kind]||'';
  }else if(item.type==='label'){
    const [x,y]=item.at, c=item.team==='e'?'#ff8f7e':item.team==='g'?'#c4ced8':item.team==='gold'?'#ffd27a':'#8bdfff';
    const t=brEl('text',{x,y:-y,fill:c,class:'br-lbl'},g);
    brLabelSize(t,1.5);
    t.textContent=item.text;
  }else if(item.type==='arrow'){
    const st=BR_ARROW[item.kind]||BR_ARROW.plan;
    brEl('path',{d:brPath(item.pts),fill:'none',stroke:st[0],'stroke-width':st[1]*brK,'stroke-dasharray':st[2],'stroke-linecap':'round','stroke-linejoin':'round','marker-end':`url(#${st[3]})`},g);
  }else if(item.type==='area'){
    const [x,y]=item.at, fire=item.kind==='fire';
    brEl('ellipse',{cx:x,cy:-y,rx:item.rx,ry:item.ry,fill:fire?'rgba(255,210,122,.13)':'rgba(139,223,255,.12)',stroke:fire?'#ffd27a':'#8bdfff','stroke-width':.12,'stroke-dasharray':'.5 .4'},g);
  }
}
const BR_FRONT_TEAM={f:['#8bdfff','rgba(10,60,92,.95)'],g:['#8fe8c0','rgba(18,64,50,.95)'],e:['#ff8f7e','rgba(120,30,24,.92)']};
const brFrontTeam=team=>BR_FRONT_TEAM[team]||BR_FRONT_TEAM.f;
const brFrontArrowKind=item=>item.team==='e'?'enemy':item.kind;
const brEnd=pts=>pts[pts.length-1];

function brDrawTeeth(parent,pts,side,near){
  const g=brEl('g',{},parent), col='#a9e4ff', width=.6*brK, gap=1.7*brK, samples=[];
  for(let i=1;i<pts.length;i++){
    const a=pts[i-1], b=pts[i], dx=b[0]-a[0], dy=b[1]-a[1], len=Math.hypot(dx,dy);
    if(!len) continue;
    const n=Math.ceil(len/.4);
    for(let j=i===1?0:1;j<=n;j++){
      const t=j/n;
      samples.push({p:[a[0]+dx*t,a[1]+dy*t],u:[dx/len,dy/len]});
    }
  }
  brEl('path',{d:brPath(pts),fill:'none',stroke:col,'stroke-width':.2*brK,'stroke-linejoin':'round',opacity:.85},g);
  let run=[], distance=gap/2;
  const flush=()=>{
    if(run.length>1) brEl('path',{d:brPath(run),fill:'none',stroke:col,'stroke-width':width,'stroke-linejoin':'round'},g);
    run=[];
  };
  samples.forEach(({p,u},i)=>{
    const nearby=!near||near.some(q=>Math.hypot(q[0]-p[0],q[1]-p[1])<5*brK);
    if(nearby) run.push(p); else flush();
    if(i) distance+=Math.hypot(p[0]-samples[i-1].p[0],p[1]-samples[i-1].p[1]);
    if(!nearby||distance<gap) return;
    distance=0;
    const [ux,uy]=u, nx=-uy*side, ny=ux*side, [x,y]=p, w=.66/2*brK, h=width*.4, outer=h+.5*brK;
    brEl('path',{d:brPath([
      [x-ux*w+nx*h,y-uy*w+ny*h],[x+ux*w+nx*h,y+uy*w+ny*h],
      [x+ux*w+nx*outer,y+uy*w+ny*outer],[x-ux*w+nx*outer,y-uy*w+ny*outer]
    ])+'Z',fill:col},g);
  });
  flush();
}

function brSegmentDistance(q,a,dx,dy,len2){
  const t=Math.max(0,Math.min(1,((q[0]-a[0])*dx+(q[1]-a[1])*dy)/(len2||1)));
  return Math.hypot(a[0]+dx*t-q[0],a[1]+dy*t-q[1]);
}

// 南西原点。前線の両端から接線を盤の辺まで延ばし、終点から反時計回りに左側を閉じる。
function brFrontBoundary(front,corners,friendlyClose){
  const [[left,bottom],,[right,top]]=corners;
  function extend([x,y],[u,v]){
    const dx=x-u, dy=y-v;
    const tx=dx?((dx>0?right:left)-x)/dx:Infinity;
    const ty=dy?((dy>0?top:bottom)-y)/dy:Infinity;
    if(tx<ty) return {point:[dx>0?right:left,y+dy*tx],side:dx>0?1:3};
    return {point:[x+dx*ty,dy>0?top:bottom],side:dy>0?2:0};
  }
  const start=extend(front[0],front[1]), end=extend(brEnd(front),front.at(-2));
  const close=[];
  // 指定の閉じ方がある場合はその巻き方向を保ち、折り返し点は盤の角に置く。
  const poly=friendlyClose&&[...front,...friendlyClose];
  const clockwise=poly&&poly.reduce((sum,[x,y],i)=>sum+poly.at(i-1)[0]*y-poly.at(i-1)[1]*x,0)<0;
  for(let i=end.side;i!==start.side;i=(i+(clockwise?3:1))%4)
    close.push(corners[clockwise?i:(i+1)%4]);
  return [start.point,...front,end.point,...close];
}

function brDrawFront(root,s,friendlyClose){
  const fill=root.querySelector('.br-front-fill'), lines=root.querySelector('.br-front-lines');
  fill.replaceChildren();
  lines.replaceChildren();
  const front=s.frontLine, pocket=s.pocketLine, inner=s.lines||[];
  // 輪の進む向きから、内側へ向く歯と部隊の向きを決める。
  const ring=brPocketRing(pocket);
  const frame=root.querySelector('.br-front-base').getBBox();
  const {x,y,width,height}=frame;
  const outer=[[x,-y-height],[x+width,-y-height],[x+width,-y],[x,-y]];
  const {width:w,height:h}=root.querySelector('#br-front-board rect').getBBox();
  const board=[[0,0],[w,0],[w,h],[0,h]];
  const boundary=front?.length>1?brFrontBoundary(front,board,friendlyClose):board;
  const friendly=brPath(brExtendFill(boundary,w,h,frame))+'Z';
  const hole=ring?brPath(ring)+'Z':'';
  brEl('path',{d:brPath(outer)+'Z'+friendly+hole,'fill-rule':'evenodd',fill:'rgba(255,100,80,.24)'},fill);
  brEl('path',{d:friendly+hole,'fill-rule':'evenodd',fill:'rgba(80,165,255,.22)'},fill);
  if(ring) brEl('path',{d:hole,fill:'url(#br-front-hatch)'},fill);

  const near=[];
  for(const item of s.items||[]){
    if(item.type==='unit'&&item.team!=='e') near.push(item.at);
    if(item.type==='arrow'&&brFrontArrowKind(item)!=='enemy') near.push(brEnd(item.pts));
  }
  // 自陣内の前線についた部隊の近くでは、外周の線に歯をつけない。
  const external=near.filter(q=>!inner.some(ln=>ln.some((b,i)=>{
    if(!i) return false;
    const a=ln[i-1], dx=b[0]-a[0], dy=b[1]-a[1];
    return brSegmentDistance(q,a,dx,dy,dx*dx+dy*dy)<3;
  })));
  if(front?.length>1){
    brDrawTeeth(lines,front,-1,external);
    // 延長部は細線だけ。元の前線の歯の位置をずらさない。
    for(const [a,b] of [[boundary[0],front[0]],[brEnd(front),boundary[front.length+1]]]){
      if(a[0]!==b[0]||a[1]!==b[1])
        brEl('path',{d:brPath([a,b]),fill:'none',stroke:'#a9e4ff','stroke-width':.2*brK,opacity:.85},lines);
    }
  }
  if(ring) brDrawTeeth(lines,ring,1,external);
  for(const ln of inner) brDrawTeeth(lines,ln,-1,null);
  return ring;
}

function brPocketRing(pocket){
  if(!pocket||pocket.length<3) return null;
  const first=pocket[0], last=brEnd(pocket);
  const ring=first[0]===last[0]&&first[1]===last[1]?pocket:[...pocket,first];
  const area=ring.slice(1).reduce((sum,b,i)=>sum+ring[i][0]*b[1]-b[0]*ring[i][1],0);
  return area<0?[...ring].reverse():ring;
}

function brSnapDirection(dir){
  const angle=Math.round(Math.atan2(dir[1],dir[0])/(Math.PI/4))*(Math.PI/4);
  return [Math.cos(angle),Math.sin(angle)];
}

function brDrawFrontArrow(g,item,current){
  const kind=brFrontArrowKind(item), [color,width,dash]=BR_ARROW[kind]||BR_ARROW.plan;
  const w=width*1.6*(item.w==='main'?1.65:item.w==='sub'?1.2:.9)*brK;
  const c=item.team==='g'?brFrontTeam('g')[0]:color;
  const pts=item.pts, a=pts[pts.length-2], b=brEnd(pts);
  const len=Math.hypot(b[0]-a[0],b[1]-a[1])||1, ux=(b[0]-a[0])/len, uy=(b[1]-a[1])/len;
  const hl=Math.min(1.1*brK+w*1.5,len*.7), hw=.6*brK+w*1.05;
  const unitEnd=current&&kind!=='enemy';
  const path=unitEnd?pts:[...pts.slice(0,-1),[b[0]-ux*hl*.6,b[1]-uy*hl*.6]];
  brEl('path',{d:brPath(path),fill:'none',stroke:c,'stroke-width':w,'stroke-linecap':'butt','stroke-linejoin':'round',
    'stroke-dasharray':current?(item.dash?'1 .6':dash):`${1.2*Math.max(1,w)} ${.8*Math.max(1,w)}`},g);
  if(unitEnd){
    const face=item.face||item.dir;
    return {team:item.team==='g'?'g':'f',at:b,dir:face?brSnapDirection(face):[ux,uy],r:item.r||2.1};
  }
  const base=[b[0]-ux*hl,b[1]-uy*hl];
  brEl('path',{d:brPath([b,[base[0]-uy*hw,base[1]+ux*hw],[base[0]+uy*hw,base[1]-ux*hw]])+'Z',fill:c},g);
  return null;
}

function brDrawTriangle(g,team,x,y,ux,uy,r){
  const nx=-uy, ny=ux, [stroke,fill]=brFrontTeam(team);
  const pts=[[x+ux*r*1.155,y+uy*r*1.155],[x-ux*r*.577+nx*r,y-uy*r*.577+ny*r],[x-ux*r*.577-nx*r,y-uy*r*.577-ny*r]];
  const style={stroke,'stroke-width':.55*brK,'stroke-linejoin':'round'};
  brEl('path',{d:brPath(pts)+'Z',fill,...style},g);
  // 底辺を太くして、▲の向きを示す。
  const [tip,a,b]=pts, t=.275;
  const q1=[a[0]+(tip[0]-a[0])*t,a[1]+(tip[1]-a[1])*t], q2=[b[0]+(tip[0]-b[0])*t,b[1]+(tip[1]-b[1])*t];
  brEl('path',{d:brPath([a,b,q2,q1])+'Z',fill:stroke,...style},g);
}

function brCollectFrontUnits(items,arrows){
  const moving=new Set(arrows.filter(a=>a.name&&brFrontArrowKind(a)!=='enemy').map(a=>a.name));
  const raw=items.filter(item=>item.type==='unit'&&!moving.has(item.name));
  const used=new Set(), units=[];
  raw.forEach((unit,i)=>{
    if(used.has(i)) return;
    const group=[unit];
    used.add(i);
    // 名前のない隊は、同じ陣営で 5 km 以内につながっていれば1つにまとめる。
    for(const member of group) raw.forEach((other,j)=>{
      if(used.has(j)||other.team!==member.team) return;
      const joined=unit.name||other.name?unit.name===other.name:Math.hypot(other.at[0]-member.at[0],other.at[1]-member.at[1])<5;
      if(joined){ used.add(j); group.push(other); }
    });
    units.push({team:unit.team,str:unit.str,co:unit.co,r:Math.max(...group.map(v=>v.r||2.1)),
      dir:group.find(v=>v.face)?.face||group.find(v=>v.dir)?.dir,
      at:[group.reduce((sum,v)=>sum+v.at[0],0)/group.length,group.reduce((sum,v)=>sum+v.at[1],0)/group.length]});
  });
  return units;
}

function brFrontUnitDirection(unit,units,arrows,fronts){
  if(unit.dir) return unit.dir;
  const enemy=unit.team==='e';
  let dir=null, best=6;
  for(const arrow of arrows){
    const kind=brFrontArrowKind(arrow);
    if(arrow.back||kind==='back'||(kind==='enemy')!==enemy) continue;
    for(let i=1;i<arrow.pts.length;i++){
      const a=arrow.pts[i-1], b=arrow.pts[i], dx=b[0]-a[0], dy=b[1]-a[1];
      const distance=brSegmentDistance(unit.at,a,dx,dy,dx*dx+dy*dy);
      if(distance<best){ best=distance; dir=[dx,dy]; }
    }
  }
  if(dir) return dir;
  best=7;
  for(const [ln,side] of fronts){
    if(!ln) continue;
    for(let i=1;i<ln.length;i++){
      const a=ln[i-1], b=ln[i], dx=b[0]-a[0], dy=b[1]-a[1], len2=dx*dx+dy*dy;
      if(!len2) continue;
      const distance=brSegmentDistance(unit.at,a,dx,dy,len2);
      if(distance<best){
        best=distance;
        const len=Math.sqrt(len2);
        const nx=-dy/len*side, ny=dx/len*side;
        dir=enemy?[-nx,-ny]:[nx,ny];
      }
    }
  }
  if(dir) return dir;
  best=1e9;
  for(const other of units){
    if((other.team==='e')===enemy) continue;
    const dx=other.at[0]-unit.at[0], dy=other.at[1]-unit.at[1], distance=Math.hypot(dx,dy);
    if(distance<best){ best=distance; dir=[dx,dy]; }
  }
  return dir||[0,1];
}

function brDrawUnitStrength(g,u){
  const [c]=brFrontTeam(u.team), co=u.co||[1,1], len=Math.hypot(co[0],co[1])||1;
  const ux=co[0]/len, uy=co[1]/len, sx=ux<0?-1:1;
  const k=brK, r=u.r*k;
  const p0=[u.at[0]+ux*(r+.4*k),u.at[1]+uy*(r+.4*k)];
  const p1=[u.at[0]+ux*(r+3.2*k),u.at[1]+uy*(r+3.2*k)], p2=[p1[0]+sx*2.2*k,p1[1]];
  brEl('path',{d:brPath([p0,p1,p2]),fill:'none',stroke:c,'stroke-width':.32*k},g);
  const text=brEl('text',{x:p2[0]+sx*.5*k,y:-p2[1]+.8*k,'text-anchor':sx<0?'end':'start','font-size':2.3*k,'font-weight':700,
    fill:c,stroke:'rgba(6,12,20,.9)','stroke-width':.55*k,'paint-order':'stroke'},g);
  text.textContent=u.str;
}

function brDrawFrontItems(g,s,current,ring,centered){
  const items=s.items||[], arrows=items.filter(item=>item.type==='arrow'), ends=[];
  for(const item of items){
    if(item.type==='arrow'){
      const end=brDrawFrontArrow(g,item,current);
      if(end) ends.push(end);
    }else if(current&&item.type!=='unit') brDrawItem(g,item);
  }
  if(!current) return;
  for(const {team,at,dir,r:r0} of ends){
    const r=r0*brK;
    // 見本の座標は次のコマの▲の重心。
    const center=centered?at:[at[0]-dir[0]*r*.57,at[1]-dir[1]*r*.57];
    brDrawTriangle(g,team,...center,dir[0],dir[1],r);
  }
  const fronts=[[s.frontLine,-1],[ring,1],...(s.lines||[]).map(ln=>[ln,-1])];
  const units=brCollectFrontUnits(items,arrows);
  for(const unit of units){
    const dir=brSnapDirection(brFrontUnitDirection(unit,units,arrows,fronts));
    const len=Math.hypot(dir[0],dir[1])||1;
    brDrawTriangle(g,unit.team,...unit.at,dir[0]/len,dir[1]/len,unit.r*brK);
    if(unit.str) brDrawUnitStrength(g,unit);
  }
}

function brForceMarkup(force){
  if(!force) return '';
  return `<span class="x-force"><em>地球 <b>${esc(force.f)}</b></em><em>敵（推定） <b>${esc(force.e)}</b></em></span>`;
}

function brBuildOverviewMap(svg,ov){
  svg.innerHTML='';
  brK=1;
  const map=ov.mapId&&window.WOS_BRIEFING_MAPS?window.WOS_BRIEFING_MAPS[ov.mapId]:null;
  const vb=ov.viewBox||[0,-(map?.height||103.2),map?.width||118.9,map?.height||103.2];
  svg.setAttribute('viewBox',vb.join(' '));
  // xMidYMid meet で viewBox の外に見える余白も海にする。
  svg.style.backgroundColor='#0b2a44';
  const defs=brEl('defs',{},svg);
  for(const [id,c] of [['br-ab','#8bdfff'],['br-ar','#ff8f7e'],['br-ag','#ffd27a'],['br-at','#7fe0c2']]){
    const m=brEl('marker',{id,viewBox:'0 0 10 10',refX:6,refY:5,markerWidth:3.2,markerHeight:3.2,orient:'auto-start-reverse'},defs);
    brEl('path',{d:'M0,0L10,5L0,10z',fill:c},m);
  }
  const base=brEl('g',{class:'br-ov-base'},svg);
  if(map){
    const cp=brEl('clipPath',{id:'br-ov-land'},defs);
    for(const r of map.land||[]){
      brEl('path',{d:brPath(r)+'Z'},cp);
      brEl('path',{d:brPath(r)+'Z',fill:'#2a2f33',stroke:'#46525e','stroke-width':.12},base);
    }
    for(const r of map.lakes||[]) brEl('path',{d:brPath(r)+'Z',fill:'#0b2a44'},base);
    brEl('g',{class:'br-ov-occ','clip-path':'url(#br-ov-land)'},base);
    for(const r of map.rivers||[]) brEl('path',{d:brPath(r),fill:'none',stroke:'#5fa4c4','stroke-width':.22},base);
    for(const [n,pts,at] of map.mountains||[]){
      brEl('path',{d:brPath(pts),fill:'none',stroke:'rgba(160,128,86,.38)','stroke-width':2.4,'stroke-linecap':'round','stroke-linejoin':'round'},base);
      const t=brEl('text',{x:at[0],y:-at[1],fill:'#bda57e',class:'br-lbl'},base);
      t.textContent=n;
    }
    brEl('g',{class:'br-ov-line'},base);
    for(const [n,x,y] of map.cities||[]){
      brEl('circle',{cx:x,cy:-y,r:.45,fill:'#e9eef3'},base);
      const t=brEl('text',{x:x+.8,y:-y+.5,fill:'#e9eef3',class:'br-lbl'},base);
      t.style.fontSize='1.3px';
      t.textContent=n;
    }
    for(const [n,x,y] of map.seas||[]){
      const t=brEl('text',{x,y:-y,fill:'#5f8fae',class:'br-lbl'},base);
      t.textContent=n;
    }
  }
  return brEl('g',{class:'br-layer'},svg);
}
function brDrawConvoy(layer,convoy){
  if(!convoy) return;
  const g=brEl('g',{class:'br-convoy'},layer);
  if(convoy.pts&&convoy.pts.length>=2){
    const pts=convoy.pts, a=pts[pts.length-2], b=brEnd(pts);
    const len=Math.hypot(b[0]-a[0],b[1]-a[1])||1, ux=(b[0]-a[0])/len, uy=(b[1]-a[1])/len;
    const w=.72, hl=2.2, hw=1.35;
    const pathPts=[...pts.slice(0,-1),[b[0]-ux*hl*.6,b[1]-uy*hl*.6]];
    brEl('path',{d:brPath(pathPts),fill:'none',stroke:'#ffd27a','stroke-width':w,
      'stroke-dasharray':convoy.dashed?'1.6 1.1':'','stroke-linecap':'round','stroke-linejoin':'round',
      opacity:convoy.dashed?.8:1},g);
    const base=[b[0]-ux*hl,b[1]-uy*hl];
    brEl('path',{d:brPath([b,[base[0]-uy*hw,base[1]+ux*hw],[base[0]+uy*hw,base[1]-ux*hw]])+'Z',
      fill:'#ffd27a',opacity:convoy.dashed?.85:1},g);
    if(convoy.label){
      const t=brEl('text',{x:convoy.label.at[0],y:-convoy.label.at[1],fill:'#ffd27a',class:'br-lbl','text-anchor':'middle'},g);
      t.textContent=convoy.label.text;
    }
  }
  if(convoy.checkpoint){
    const cp=convoy.checkpoint, [cx,cy]=cp.at, col=cp.passed?'#ffe6a3':'#ffd27a';
    brEl('line',{x1:cx-7.5,y1:-cy,x2:cx+7.5,y2:-cy,stroke:col,'stroke-width':.45,
      'stroke-dasharray':cp.passed?'':'1.2 0.8',opacity:cp.passed?.95:.75},g);
    brEl('circle',{cx,cy:-cy,r:1.55,fill:'none',stroke:col,'stroke-width':.45},g);
    brEl('circle',{cx,cy:-cy,r:.65,fill:col},g);
    if(cp.label){
      const t1=brEl('text',{x:cx+2.2,y:-cy-1.2,fill:col,class:'br-lbl'},g);
      t1.textContent=cp.label;
    }
    if(cp.sub){
      const t2=brEl('text',{x:cx+2.2,y:-cy+1.3,fill:col,class:'br-lbl',opacity:.9},g);
      t2.textContent=cp.sub;
    }
  }
}
function brOverviewLegend(){
  return '<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#ff8f7e" stroke-width="2"/></svg>侵攻（この時期）</span>'+
    '<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#ff8f7e" stroke-width="2" stroke-dasharray="4 3" opacity=".5"/></svg>それ以前の侵攻</span>'+
    '<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#7fe0c2" stroke-width="2"/></svg>味方の後退</span>'+
    '<span><svg viewBox="0 0 26 8" aria-hidden="true"><rect x="1" y="1" width="22" height="6" fill="rgba(255,120,100,.3)" stroke="#ff8f7e"/></svg>敵の占領地域</span>'+
    '<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#8bdfff" stroke-width="2"/></svg>防衛線</span>';
}
function brUpdateOverviewSlide(root,ov,info){
  const {group,local,phase,total,slides}=info;
  const idx=group?group.subs[briefingStage]:local;
  const s=slides[idx], sequence=group?.subs.length>1;
  const svg=root.querySelector('.br-svg'), layer=root.querySelector('.br-layer');
  const occ=svg?.querySelector('.br-ov-occ'), line=svg?.querySelector('.br-ov-line');
  if(occ&&line){
    occ.replaceChildren();
    line.replaceChildren();
    for(const r of s.regions||[]) brEl('path',{d:brPath(r)+'Z',fill:'rgba(255,120,100,.2)',stroke:'#ff8f7e','stroke-width':.15,'stroke-dasharray':'.6 .4'},occ);
    if(s.line) brEl('path',{d:brPath(s.line),fill:'none',stroke:'#8bdfff','stroke-width':.55,'stroke-linejoin':'round'},line);
    for(const l of s.elines||[]) brEl('path',{d:brPath(l),fill:'none',stroke:'#ff6a55','stroke-width':.6,'stroke-linejoin':'round','stroke-linecap':'round'},line);
  }
  if(layer){
    layer.innerHTML='';
    const kScale=1.9;
    slides.slice(0,idx+1).forEach((frame,k)=>{
      const current=k===idx;
      const g=brEl('g',{opacity:current?1:.5},layer);
      if(current) g.setAttribute('class','br-new');
      for(const item of frame.items||[]){
        if(!current&&item.type!=='arrow') continue;
        if(item.type==='drop'){
          const [x,y]=item.at;
          brEl('path',{d:`M${x-1.4},${-y-1.4}L${x+1.4},${-y-1.4}L${x},${-y+1}Z`,fill:'#ff8f7e'},g);
        }else if(item.type==='arrow'){
          const st=BR_ARROW[item.kind]||BR_ARROW.plan;
          const col=item.team==='g'?'#8fe8c0':st[0];
          const w=st[1]*kScale;
          let da=item.dash?'1 .6':st[2];
          if(da) da=da.split(/[ ,]+/).map(v=>parseFloat(v)*kScale).join(' ');
          if(current){
            if(col==='#ff8f7e') da='';
          }else{
            da='1.4 1';
          }
          const attr={d:brPath(item.pts),fill:'none',stroke:col,'stroke-width':w,'stroke-linecap':'round','stroke-linejoin':'round','marker-end':`url(#${st[3]})`};
          if(da) attr['stroke-dasharray']=da;
          brEl('path',attr,g);
        }else{
          brDrawItem(g,item);
        }
      }
    });
  }
  root.querySelectorAll('.br-ph').forEach((b,k)=>{ b.setAttribute('aria-pressed',k===local); b.classList.remove('done'); });
  const totalDays=ov.totalDays||5.5;
  const pos=sequence?(group.span||group.seg):(s.span||[0,1]);
  const seg=root.querySelector('.br-seg');
  if(seg){
    seg.style.left=(pos[0]/totalDays*100)+'%';
    seg.style.width=(pos[1]/totalDays*100)+'%';
  }
  const force=brForceMarkup(s.force);
  const code=group?.code||s.code;
  if(sequence){
    root.querySelector('.br-side').innerHTML=
      `<div class="br-sec"><div class="br-cap"><b>OVERVIEW　俯瞰</b><span class="end">${esc(code)}</span></div><div class="br-title"><b>${esc(group.title)}</b><span>${esc(group.date)}</span>${force}</div></div>`+
      `<div class="br-sec"><div class="br-cap"><b>SITUATION　状況</b></div><p>${esc(group.aim)}</p></div>`+
      `<div class="br-sec"><div class="br-cap"><b>SEQUENCE　経過</b><span class="end">${briefingStage+1} / ${group.subs.length}</span></div><ul class="x-steps">${(group.steps||[]).map((x,j)=>`<li class="${j===briefingStage?'on':j<briefingStage?'done':''}">${esc(x)}</li>`).join('')}</ul></div>`+
      `<div class="br-sec br-trg"><div class="br-cap"><b>RESULT　結果</b></div><ul>${(group.trg||[]).map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`;
  }else{
    root.querySelector('.br-side').innerHTML=
      `<div class="br-sec"><div class="br-cap"><b>OVERVIEW　俯瞰</b><span class="end">${esc(code)}</span></div><div class="br-title"><b>${esc(s.title)}</b><span>${esc(s.date)}</span>${force}</div></div>`+
      `<div class="br-sec"><div class="br-cap"><b>SITUATION　状況</b></div><p>${esc(s.aim)}</p></div>`+
      `<div class="br-sec"><div class="br-cap"><b>FORCES　我が部隊</b></div>${(s.units||[]).map(u=>`<div class="br-unitrow ${esc(u.team||'f')}"><span class="br-ic">${esc(BR_KIND[u.k]||'')}</span><div><b>${esc(u.name)}</b><span>${esc(u.task)}</span></div></div>`).join('')}</div>`+
      `<div class="br-sec br-est"><div class="br-cap"><b>ENEMY　敵情</b></div><ul>${(s.est||[]).map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`+
      `<div class="br-sec br-trg"><div class="br-cap"><b>RESULT　結果</b></div><ul>${(s.trg||[]).map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`;
  }
  root.querySelector('.br-say').innerHTML=`<b>${esc(s.say[0])}</b>「${esc(s.say[1])}」`;
  root.querySelector('.br-count').textContent=`${phase+1} / ${total}`;
  root.querySelector('#briefPrev').disabled=phase===0;
  root.querySelector('#briefNext').disabled=phase===total-1;
}
function updateBriefingSlide(){
  const {op,B}=brCur();
  if(!B||!B.slides?.length) return;
  const info=brPhaseInfo(B,briefingSlide);
  briefingSlide=info.phase;
  const root=document.getElementById('briefingView');
  if(info.section==='overview'){
    brUpdateOverviewSlide(root,B.overview,info);
    return;
  }
  const {slides,group,local,phase,total}=info;
  const idx=group?group.subs[briefingStage]:local;
  const s=slides[idx], front=B.mapStyle==='front';
  const {clk}=brClockFn(op);
  const duration=brDuration(op,B);
  const layer=root.querySelector('.br-layer');
  if(layer){
    layer.innerHTML='';
    const ring=front?brDrawFront(root,s,B.map?.friendlyClose):null;
    const frames=group?group.subs.slice(0,briefingStage+1).map(i=>slides[i]):slides.slice(0,idx+1);
    frames.forEach((frame,k)=>{
      const current=k===frames.length-1;
      const g=brEl('g',{opacity:current?1:(front ? .5 : .32)},layer);
      if(current) g.setAttribute('class','br-new');
      if(front) brDrawFrontItems(g,frame,current,ring,B.map?.detailed);
      else for(const item of frame.items||[]) brDrawItem(g,item);
    });
    if(front&&s.convoy) brDrawConvoy(layer,s.convoy);
  }
  root.querySelectorAll('.br-ph').forEach((b,k)=>{ b.setAttribute('aria-pressed',k===local); b.classList.toggle('done',!group&&k<local); });
  const sequence=group?.subs.length>1;
  const from=sequence?slides[group.subs[0]].from:s.from;
  const to=sequence?slides[brEnd(group.subs)].to:s.to;
  const seg=root.querySelector('.br-seg');
  if(seg){
    const width=(to-from)/duration*100;
    seg.style.left=(from/duration*100)+'%';
    seg.style.width=(sequence?width:Math.max(.6,width))+'%';
  }
  const timeText=sequence||to?`${clk(from)}–${clk(to)}`:clk(from);
  const panel=sequence?group:s;
  const force=front?brForceMarkup(s.force):'';
  root.querySelector('.br-side').innerHTML=
    `<div class="br-sec"><div class="br-cap"><b>PHASE　段階</b><span class="end">${esc(panel.code)}</span></div><div class="br-title"><b>${esc(panel.title)}</b><span>${esc(timeText)}</span>${force}</div></div>`+
    `<div class="br-sec"><div class="br-cap"><b>OBJECTIVE　目的</b></div><p>${esc(panel.aim)}</p></div>`+
    (sequence?`<div class="br-sec"><div class="br-cap"><b>SEQUENCE　経過</b><span class="end">${briefingStage+1} / ${group.subs.length}</span></div><ul class="x-steps">${(group.steps||[]).map((x,j)=>`<li class="${j===briefingStage?'on':j<briefingStage?'done':''}">${esc(x)}</li>`).join('')}</ul></div>`:
      `<div class="br-sec"><div class="br-cap"><b>FORCES　運用部隊</b></div>${(s.units||[]).map(u=>`<div class="br-unitrow ${esc(u.team||'f')}"><span class="br-ic">${esc(BR_KIND[u.k]||'')}</span><div><b>${esc(u.name)}</b><span>${esc(u.task)}</span></div></div>`).join('')}</div>`+
      `<div class="br-sec br-est"><div class="br-cap"><b>ENEMY EST.　敵情推定</b></div><ul>${(s.est||[]).map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`)+
    `<div class="br-sec br-trg"><div class="br-cap"><b>TRIGGER　移行条件</b></div><ul>${(panel.trg||[]).map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`;
  root.querySelector('.br-say').innerHTML=`<b>${esc(s.say[0])}</b>「${esc(s.say[1])}」`;
  root.querySelector('.br-count').textContent=`${phase+1} / ${total}`;
  root.querySelector('#briefPrev').disabled=phase===0;
  root.querySelector('#briefNext').disabled=phase===total-1;
}
function stepBriefing(delta){
  const {B}=brCur();
  if(!B) return;
  const {total}=brPhaseInfo(B,briefingSlide);
  if(!total) return;
  const next=Math.max(0,Math.min(total-1,briefingSlide+delta));
  if(next===briefingSlide) return;
  brSelectPhase(next);
}
function brFrontLegend(B){
  return [
    ['<line x1="0" y1="5" x2="16" y2="5" stroke="#8bdfff" stroke-width="2.4"/><path d="M14 1L25 5L14 9Z" fill="rgba(10,60,92,.95)" stroke="#8bdfff"/>',
      '計画進路（先の▲が動く部隊）'],
    ['<line x1="0" y1="5" x2="18" y2="5" stroke="#ff8f7e" stroke-width="2" stroke-dasharray="3 2"/><path d="M18 1L25 5L18 9Z" fill="#ff8f7e"/>',
      '敵の推定進路'],
    ['<path d="M2 9L8 1L14 9Z" fill="rgba(10,60,92,.95)" stroke="#8bdfff"/><line x1="2" y1="9" x2="14" y2="9" stroke="#8bdfff" stroke-width="2"/><path d="M14 9L20 1L26 9Z" fill="rgba(120,30,24,.92)" stroke="#ff8f7e"/><line x1="14" y1="9" x2="26" y2="9" stroke="#ff8f7e" stroke-width="2"/>',
      '部隊（集団。尖った方へ進む）'],
    ['<path d="M1 9L3.5 5L6 9Z" fill="none" stroke="#c9d6e2"/><path d="M8 9L11.5 3L15 9Z" fill="none" stroke="#c9d6e2"/><path d="M17 9L21 1.5L25 9Z" fill="none" stroke="#c9d6e2"/>',
      B?.scaleLabel||'大きさ＝規模（旅団・師団・軍団。一番小さい水色はプレイヤーの大隊）'],
    ['<path d="M1 9L5 1L9 9Z" fill="rgba(10,60,92,.95)" stroke="#8bdfff" stroke-width="1.4"/><path d="M10 9L14 1L18 9Z" fill="rgba(18,64,50,.95)" stroke="#8fe8c0" stroke-width="1.4"/><path d="M19 9L23 1L27 9Z" fill="rgba(120,30,24,.92)" stroke="#ff8f7e" stroke-width="1.4"/>',
      'プレイヤー／友軍／敵'],
    ['<line x1="0" y1="3" x2="26" y2="3" stroke="#a9e4ff" stroke-width="2"/><path d="M4 4h4v4h-4zM12 4h4v4h-4zM20 4h4v4h-4z" fill="#a9e4ff"/>',
      '前線（歯が敵の方）'],
    ['<rect x="1" y="1" width="11" height="8" fill="rgba(255,100,80,.45)"/><rect x="14" y="1" width="11" height="8" fill="rgba(80,165,255,.45)"/>',
      '敵の地域／味方の地域'],
    ['<rect x="1" y="1" width="24" height="8" fill="rgba(255,90,70,.3)"/><path d="M1 9L9 1M7 9L15 1M13 9L21 1M19 9L25 3" stroke="#ff8f7e" stroke-width="1"/>',
      '戦闘が予想される所'],
  ].map(([svg,label])=>`<span><svg viewBox="0 0 26 10" aria-hidden="true">${svg}</svg>${label}</span>`).join('');
}

function renderBriefing(){
  const {op,B}=brCur();
  if(!B||!B.slides?.length){ show('sortie'); return; }
  const info=brPhaseInfo(B,briefingSlide);
  briefingSlide=info.phase;
  const isOverview=info.section==='overview', ov=B.overview;
  const front=!isOverview&&B.mapStyle==='front';
  const phases=info.groups?info.groups.map((group,k)=>{
    const first=info.slides[group.subs[0]];
    return {code:group.code||first.code,num:group.num||first.num,title:group.title||first.title,idx:(isOverview?0:info.ovCount)+k};
  }):info.slides.map((s,k)=>({code:s.code,num:s.num,title:s.title,idx:(isOverview?0:info.ovCount)+k}));
  const terrain=op.ground&&window.WOS_TERRAIN?window.WOS_TERRAIN[op.ground]:null;
  document.getElementById('briefTitle').textContent=(briefingMid&&!briefingMid.battle?'作戦中の命令　':'作戦説明　')+op.name;
  const backBtn=menu.querySelector('.scr[data-s="briefing"] .br-top .back[data-go]'), resume=document.getElementById('briefResume');
  backBtn.hidden=!!briefingMid; resume.hidden=!briefingMid; resume.onclick=closeMidBriefing;
  const root=document.getElementById('briefingView');
  root.classList.toggle('br-contrast',!!B.map?.detailed && op.ground==='baghdad');
  root.classList.toggle('br-compact-phases',front&&!info.groups&&info.slides.length>8);
  if(briefingOpId!==op.id||briefingSection!==info.section||!root.querySelector('.br-svg')){
    briefingOpId=op.id;
    briefingSection=info.section;
    let eyebrowEn, commandText, fileCode, dateStamp, theaterEnd, ticksHtml, legendHtml;
    if(isOverview){
      eyebrowEn=ov.en||'OVERVIEW';
      commandText=ov.command||B.command||'';
      fileCode=ov.file||'OV';
      dateStamp=ov.dateRange||'';
      theaterEnd=ov.theater||'';
      const totalDays=ov.totalDays||5.5;
      ticksHtml=(ov.days||[]).map(([txt,dd])=>`<span class="br-tick" style="left:${dd/totalDays*100}%">${esc(txt)}</span>`).join('');
      legendHtml=brOverviewLegend();
    }else{
      const {minPerSec,clk}=brClockFn(op);
      const duration=brDuration(op,B);
      const stepSec=360/minPerSec, ticks=[];
      for(let t=0;t<=duration;t+=stepSec) ticks.push(t);
      if(ticks[ticks.length-1]!==duration) ticks.push(duration);
      const sizeText=terrain?.meta?`${terrain.meta.widthKm} × ${terrain.meta.heightKm} km`:'';
      eyebrowEn=B.en||op.id.toUpperCase();
      commandText=B.command||'';
      fileCode=B.file||'OP';
      dateStamp=[op.date?op.date.replace(/^A\.E\.\s+/,'A.E.'):'',op.start||''].filter(Boolean).join('　');
      theaterEnd=[B.theater||'',sizeText].filter(Boolean).join('　');
      ticksHtml=ticks.map(t=>`<span class="br-tick" style="left:${t/duration*100}%">${esc(clk(t))}</span>`).join('');
      legendHtml=front?brFrontLegend(B):'<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#8bdfff" stroke-width="2"/></svg>計画進路</span><span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#7fe0c2" stroke-width="2"/></svg>後退経路</span><span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#ff8f7e" stroke-width="2" stroke-dasharray="4 3"/></svg>敵推定進路</span><span><svg viewBox="0 0 26 8" aria-hidden="true"><rect x="1" y="1" width="22" height="6" fill="rgba(255,210,122,.2)" stroke="#ffd27a"/></svg>射界・目標地域</span><span class="br-hint">← → で送る　Esc で戻る</span>';
    }
    root.innerHTML=
      `<div class="br-bar"><span class="br-eyebrow">OPERATION FILE — <b>${esc(eyebrowEn)}</b>${commandText?`　·　${esc(commandText)}`:''}</span>`+
      `<span class="br-status">${dateStamp?`<span>${esc(dateStamp)}</span>`:''}<span>ファイル <b>${esc(fileCode)}</b></span><span>回線<i aria-hidden="true"></i><b>OK</b></span></span></div>`+
      `<div class="br-strip"><div class="br-phases" style="--n:${phases.length}">${phases.map(s=>`<button type="button" class="br-plate br-ph" data-br-idx="${s.idx}"><code>${esc(s.code)}　${esc(s.num)}</code>${esc(s.title)}</button>`).join('')}</div>`+
      `<div class="br-timeline"><div class="br-track"></div><div class="br-seg"></div>${ticksHtml}</div></div>`+
      `<div class="br-main"><div class="br-plate br-mapbox"><div class="br-cap"><b>THEATER　戦域図</b><span class="end">${esc(theaterEnd)}</span></div>`+
      `<div class="br-svgwrap"><svg class="br-svg" preserveAspectRatio="xMidYMid meet"></svg></div>`+
      `<div class="br-legend">${legendHtml}</div></div>`+
      `<div class="br-plate br-side"></div></div>`+
      `<footer class="br-foot"><div class="br-plate br-say"></div><button type="button" class="br-plate br-nav" id="briefPrev">← 前へ</button><span class="br-count"></span><button type="button" class="br-plate br-nav" id="briefNext">次へ →</button></footer>`;
    if(isOverview||B.mapStyle==='overview') brBuildOverviewMap(root.querySelector('.br-svg'),isOverview?ov:B.map);
    else brBuildMap(root.querySelector('.br-svg'),op,B,terrain);
    root.querySelectorAll('[data-br-idx]').forEach(b=>b.onclick=()=>brSelectPhase(Number(b.dataset.brIdx)));
    root.querySelector('#briefPrev').onclick=()=>stepBriefing(-1);
    root.querySelector('#briefNext').onclick=()=>stepBriefing(1);
  }
  updateBriefingSlide();
  brPlayStage();
}

/* back to the menu from the battle */
/* Enter decides: 出撃 on the sortie screen, 研究する on the tech tree (user decision 2026-10-04). Called by battle/scene.js while the menu is open */
function onKey(e){
  if(e.isComposing||menu.hidden||/^(INPUT|TEXTAREA|SELECT)$/.test(e.target&&e.target.tagName||'')) return;
  if(screen==='briefing'){
    if(e.key==='Escape'){ e.preventDefault(); if(briefingMid) closeMidBriefing(); else show('sortie'); return; }
    if(e.key==='ArrowRight'){ e.preventDefault(); if(typeof stepBriefing==='function') stepBriefing(1); return; }
    if(e.key==='ArrowLeft'){ e.preventDefault(); if(typeof stepBriefing==='function') stepBriefing(-1); return; }
    return;
  }
  const section=e.target&&e.target.closest&&e.target.closest('[data-op-section]');
  // scene.js intercepts keydown before it reaches the button. Activate it here, once per press.
  if(section){
    if(e.key==='Enter'||e.key===' '){ e.preventDefault(); if(!e.repeat) section.click(); }
    return;
  }
  if(groundForcesOpen()&&e.target?.closest?.('.forces-screen button')){
    if(e.key==='Enter'||e.key===' '){ e.preventDefault(); if(!e.repeat) e.target.closest('button').click(); }
    return;
  }
  if(e.key!=='Enter') return;
  const b=screen==='sortie'?document.getElementById('goBattle'):screen==='forces'?document.getElementById('forcesBattle'):screen==='tech'?document.getElementById('tRes'):null;
  if(b&&!b.disabled){ e.preventDefault(); b.click(); }
}
window.WOS_MENU={ autoReturn:()=>dbg.autoReturn, setAutoReturn(value){dbg.autoReturn=!!value;persistDbg();renderDebug();}, setAuto(value){dbg.auto=!!value;persistDbg();renderDebug();}, setReveal(value){dbg.reveal=!!value;persistDbg();renderDebug();}, open(){ menu.hidden=false; show('title'); }, onEnd, onKey, showBriefingStage, showMidBriefing, showBattleBriefing, closeMidBriefing, briefingGroupCodes:()=>(brCur().B?.groups||[]).map(g=>g.code||''),
  groundConfig(cfg){
    return {...cfg,groundOrg:cfg.groundOrg===undefined?GROUND.normalize(save.groundOrg):cfg.groundOrg,
      groundResearch:cfg.groundResearch??groundResearchStages()};
  } };
render();
{const groundPreview=new URLSearchParams(location.search).get('ground'),previewOps={exercise2:'groundExercise2',field150:'groundfield150',field300:'groundfield300'};if(previewOps[groundPreview])window.WOS.start({op:previewOps[groundPreview]});}
})();
/* 技術ツリーの「地形と移動の倍率」のポップアップ: 外を押すか Esc で閉じる */
document.addEventListener('click',()=>{ const p=document.getElementById('techTerrainPop'); if(p&&!p.hidden){ p.hidden=true; document.getElementById('techTerrainBtn')?.setAttribute('aria-expanded',false); } });
document.addEventListener('keydown',e=>{ const p=document.getElementById('techTerrainPop'); if(e.key==='Escape'&&p&&!p.hidden&&p.offsetParent){ e.stopImmediatePropagation(); e.preventDefault(); p.hidden=true; document.getElementById('techTerrainBtn')?.setAttribute('aria-expanded',false); } },true);
