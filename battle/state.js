/* War of Space battle: game state, fleet specs, fleets and hangars, roster, reset.
   Classic script: top-level names are shared with the other battle/*.js files (loaded in order by index.html). */
/* ---------- game state ---------- */
let clockHeld=0;
const opClock=()=>Math.max(0,gameSec-clockHeld)*CLOCK_RATE;
let fleets, fortress, gameSec, speed=1, over, selected, engaged, phaseName, events, fortressMarks, fid;
/* the operation being fought (data/operations.js) */
const OPS=WOS_DATA.operations;
/* opEvents: reinforcements and timed events of the operation, in order; convoy: the transports of an escort operation */
let op=OPS[0], opEvents=[], nextEvent=0, convoy=null;
/* the field: its centre (fieldC) and radius. It stays at the origin, or moves with the convoy (op.field:'convoy').
   op.fieldR (第5節, 2026-10-16: one field over the whole base) makes it larger; REACH is how far from the centre a move order may be clicked (op.reach) */
let FIELD_R=215, REACH=200; const fieldC=new THREE.Vector3();
let fieldMoves=false;
/* clouds: plasma clouds {c, r, mat}; lastSpot: where the enemy last saw one of ours {pos, t};
   rescue: the optional distress call (op.rescue) {ship, prog, done, lost}; rescued: it was answered */
let clouds=[], lastSpot=null, spotNow=false, spotLogT=-1e9, rescue=null, rescued=false;
/* a defence operation (op.win.type 'defend'): evac is how far the evacuation has got (operation minutes, need: op.win.need),
   evacRate how fast it goes now (the station's damage slows it), evacShips how many background ships have left */
let evac=0, evacRate=1, evacShips=0;
/* chase: after the fortress falls, its guard runs for the exit (op.chase) {fleet, exit, from, escaped}; perfect: the battle ended in a complete victory */
let chase=null, perfect=false;
/* 第4節 (op.body / op.civil / op.debris / op.carrier):
   blocks: the habitat blocks of the body {name, pos, radius, alive, seen, ships}; only raiders shoot them (sim.js)
   casualties: civilians lost in the blocks (op.civil.cap loses the operation); civMarks: the warnings already given
   debris: the mining debris clouds {c (centre, Vector3), r}; opCarrier: the carrier given for this operation (op.carrier.fleet), state in opCarrier.cs
   {landed, landMin, board (minutes boarded), done, exit}; loseWhy: why the battle was lost ('carrier', 'civil', 'garrison', 'time', or null) */
/* the hit points multiplier (user decision 2026-10-13: both sides twice as hard): WOS_DATA.balance.hp, set in reset(), the same in every
   operation (user decision 2026-10-20: no multiplier per operation). Every fleet, craft, fortress and station gets it when the battle is built;
   the data and the fleet editor keep the base values */
let HP_K=1;
/* timeWarned: the time-up warning was said (sim.js stepTimeUp); gunLostSaid: the first lost gun on the base was told (第5節) */
let timeWarned=false, gunLostSaid=false;
let portCarrier=null, blocks=[], casualties=0, civMarks=new Set(), civFirst=false, debris=[], opCarrier=null, loseWhy=null, shieldSaid=false;
/* unit names 第N 役割 規模 (data/ships.js unitNames; user decision 2026-10-04). level: 'group' | 'army' | 'bg'.
   N starts at the main class's number and moves on past the numbers in used (a Set); with no class, there is no role */
const UNAMES=WOS_DATA.unitNames, ULEVEL={group:0, army:1, bg:2};
const unitNo=name=>+((/^第(\d+)/.exec(name||'')||[])[1]||0);
function unitName(level,type,used,side='earth'){ const T=UNAMES[side], row=T[type]; let [n,role]=row?row[ULEVEL[level]]:[1,''];
  while(used.has(n)) n++; return `第${n} ${role?role+' ':''}${T.word[level]}`; }
/* the main class of a unit ({class: count}): the highest class in it, whatever the numbers (user decision 2026-10-04:
   one cruiser among four destroyers names the unit after the cruiser). NAME_RANK runs from the lowest up */
const NAME_RANK=['cv','ff','dd','mas','cl','bb','cvb','masc'];
function mainType(by){ let best=null; Object.keys(by).forEach(t=>{ if(by[t]>0&&(!best||NAME_RANK.indexOf(t)>NAME_RANK.indexOf(best))) best=t; }); return best; }

/* a point [x, z] given relative to the field centre */
function relPos(p){ return [fieldC.x+p[0],fieldC.z+p[1]]; }

const AA=window.WOS_DATA.aa;
/* the two sides' tech (user decision 2026-10-20, data/ships.js WOS_DATA.sides): a fighting fleet with no hp in the data takes its values
   from its side's class tables at the operation's stage (op.stage), by the same formulas as the player's own fleets (prep.js armyToFleet).
   A mixed fleet averages its classes by numbers and goes at its slowest class's speed. A class the Republic has no table for (the battleship)
   is a captured Earth ship, at the Earth's rate; side:'earth' puts a whole enemy fleet on the Earth's tables.
   The speed is the table's final form whatever the stage (user decision 2026-10-20: the ships keep about their old speeds) */
const SIDES=WOS_DATA.sides, CLASS_MAX=Object.fromEntries(WOS_DATA.ships.map(s=>[s.id,s]));
const techRate=(side,p)=>SIDES[side].base+(1-SIDES[side].base)*p;
function techFleet(team,o){
  const side=o.side||(team===1?'mars':'earth'), p=op&&op.stage||0, by=o.comp||{[o.type]:1};
  const tot=Object.values(by).reduce((a,b)=>a+b,0)||1, st={atk:0,def:0,eva:0,rng:0,spd:99};
  Object.entries(by).forEach(([t,c])=>{ const M=side==='mars'&&SIDES.mars.ships[t], s=M||CLASS_MAX[t], r=techRate(M?'mars':'earth',p);
    ['atk','def','eva','rng'].forEach(k=>st[k]+=s[k]*r*c/tot); st.spd=Math.min(st.spd,s.spd); });
  /* the Advanced Equipment Development Bureau's fleets (ace): k times the stage's values, their W.A.S. hitting wasDmg times as hard,
     their ships' hit points hp times (2026-10-23, user decision: harder hulls only) */
  const A=o.ace&&SIDES.mars.ace, k=A?A.ship:1, r=techRate(side,p), craft={};
  /* the W.A.S. a Republic assault ship carries are the class's own (2026-10-21, user decision): a fleet with no hangar in the data loads its count of them */
  let hangar=o.hangar;
  if(!hangar&&side==='mars'){ const w=Object.entries(by).reduce((s,[t,c])=>s+(SIDES.mars.ships[t]&&SIDES.mars.ships[t].was||0)*(o.comp?c:o.n),0); if(w) hangar={was:w}; }
  Object.keys(hangar||{}).forEach(c=>{ const W=WING[c], F={...W,...(side==='mars'&&SIDES.mars.crafts[c]||{})};
    craft[c]={hp:F.hp/W.hp*r*k, dmg:F.dmg/W.dmg*r*(A&&c==='was'?A.wasDmg:k), eva:F.eva/W.eva*r*k, ...(A?{speed:k, range:k}:{})}; });
  const byType=team===0?Object.fromEntries(Object.keys(by).map(t=>{ const s=CLASS_MAX[t], r=techRate('earth',p); return [t,{dps:.4+s.atk*r*.45,range:10+s.rng*r*1.6}]; })):undefined;
  return {byType,hp:(6+st.def*5)*(A&&A.hp||k), dmg:(.4+st.atk*.45)*k, eva:Math.min(.4,st.eva*.04)*k, range:(10+st.rng*1.6)*k, speed:(2+st.spd)*k, craft, ...(hangar?{hangar}:{})};
}
/* every warship of both sides goes a little faster (user decision 2026-10-20: WOS_DATA.balance.speed); not the civilian ships nor the guns */
const SPEED_K=WOS_DATA.balance&&WOS_DATA.balance.speed||1;
function makeFleet(team,o){
  if(op.ground&&o.groundKind){
    const unit={...o,team,groundTechStage:Object.freeze(groundStageOf(o))};
    const u=o.groundKind==='sea'?groundSeaStats(o.type,!!o.groundLanding,unit.groundTechStage)
      :o.groundKind==='drone'?groundDroneFleetStats(unit):groundUnitRules(unit);
    o={...unit,...u,name:o.name,sub:o.groundLanding?'海の揚陸艦（仮）':u.name||u.sub};
    if(o.elite?.hp)o={...o,hp:o.hp*o.elite.hp};
    if(o.elite?.speed)o={...o,speed:o.speed*o.elite.speed};
  }
  if(o.hp==null){ const derived=techFleet(team,o); if(o.dmg!=null) delete derived.byType; o={...o,...derived}; }
  if(o.hurt) o={...o,hp:o.hp*o.hurt};   // 第6節 (2026-10-24): an allied unit still hurt from the last battle, every ship at that share of its hit points
  if(!o.groundKind&&o.speed&&o.type!=='tr'&&!o.fixed) o={...o,speed:o.speed*SPEED_K};
  /* march: the way the fleet last moved, level; a formation regrouping around this flagship faces it (reform) */
  const f={...o,team,kind:'fleet',id:fid++,march:new THREE.Vector3(0,0,team?1:-1),pos:new THREE.Vector3(o.pos[0],o.alt||0,o.pos[1]),post:new THREE.Vector3(o.pos[0],o.alt||0,o.pos[1]),home:new THREE.Vector3(o.pos[0],o.alt||0,o.pos[1]),
    heading:new THREE.Vector3(0,0,team?1:-1),ships:[],hp:o.hp*(o.groundKind?1:HP_K),hpPool:o.n*o.hp*(o.groundKind?1:HP_K),alive:true,order:null,arrow:null,fireTarget:null,retarget:Math.random()*.4,radius:0,seen:false,everSeen:false,revealT:0,lastPos:null,lostAt:-1e9,
    watchPos:o.watch?new THREE.Vector3(o.watch.pos[0],o.watch.alt||0,o.watch.pos[1]):null, stance:o.stance||'engage', queue:[]};
  if(o.postAt) f.post.set(o.postAt[0],o.postAlt??o.alt??0,o.postAt[1]);   // a guard that comes in and holds a post away from where it appears (第5節; postAlt its height)
  /* ships stand in a loose disc; offsets are in the fleet's own frame (+Z ahead) and turn with its heading (loop.js).
     In a fleet that mixes carriers with other classes, the carriers keep to the rear */
  const types=shipClasses(o), nc=types.filter(t=>CARRIERS.has(t)).length, mixed=nc>0&&nc<o.n;
  const R=Math.sqrt(mixed?o.n-nc:o.n)*1.35*o.scale, Rc=Math.sqrt(nc)*1.35*o.scale;
  for(let i=0;i<o.n;i++){ const rear=mixed&&CARRIERS.has(types[i]), rr=rear?Rc:R, a=Math.random()*Math.PI*2, r=rr*Math.sqrt(Math.random());
    const off=new THREE.Vector3(Math.cos(a)*r,(Math.random()-.5)*2.4*o.scale,Math.sin(a)*r-(rear?R+Rc+2*o.scale:0));
    f.ships.push({off,pos:f.pos.clone().add(off),wob:Math.random()*6,type:types[i]});}
  f.types0=[...new Set(f.ships.map(s=>s.type))];   // the classes at the start (the roster's window keeps a class all sunk)
  f.hangars=makeHangars(o.hangar,0,o.craft);
  f.launchR=f.hangars.reduce((m,h)=>Math.max(m,h.launchR),0);
  f.launchMin=f.hangars.reduce((m,h)=>Math.min(m,h.launchR),Infinity);
  f.carrierOnly=f.hangars.length>0&&nc===o.n;
  f.el=mkUnitLabel(o.ally?2:team,o.name,'');
  /* a gun on the base (第5節, pit): a small square with a dot, the turret seen from above (user decision 2026-10-18: 見本 B); its name only when selected.
     The enemy's guns on the rock (第4節・第6節, type aa) are marked the same, in their colour (user decision 2026-10-23) */
  /* a thruster (第6節): a small hexagon and its short name only (見本の案C, user decision 2026-10-28), the name and its hit points when selected;
     the restoring ones (east and north) in full, the others faint. Shown from the second stage on (loop.js, sim.js thrOff) */
  if(o.type==='thr'){ f.el.classList.add('thr',o.restore?'rs':'dim'); f.el.querySelector('.emb').innerHTML=`<svg viewBox="0 0 12 12" aria-hidden="true"><polygon points="6,1 10.3,3.5 10.3,8.5 6,11 1.7,8.5 1.7,3.5" fill="currentColor" fill-opacity="${o.restore?.3:.15}" stroke="currentColor" stroke-width="1.2"/></svg>`;
    const tg=document.createElement('i'); tg.className='tg'; tg.textContent=o.name.replace(/^推進器\s*/,''); f.el.appendChild(tg); }
  if(o.mark==='site'){ f.el.classList.add('site'); f.el.querySelector('.emb').innerHTML='<svg viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="5" fill="currentColor" fill-opacity=".2" stroke="currentColor" stroke-width="1.4"/><circle cx="7" cy="7" r="1.6" fill="currentColor"/></svg>'; const tg=document.createElement('i'); tg.className='tg'; tg.textContent=o.tag||''; f.el.appendChild(tg); }
  if(o.pit||o.fixed&&o.type==='aa'){ f.el.classList.add('gun'); f.el.querySelector('.emb').innerHTML='<svg viewBox="0 0 14 14" aria-hidden="true"><rect x="2.5" y="2.5" width="9" height="9" fill="currentColor" fill-opacity=".25" stroke="currentColor" stroke-width="1.4"/><circle cx="7" cy="7" r="1.8" fill="currentColor"/></svg>'; }
  if(!f.el.matches('.gun,.thr,.site')){ f.el.classList.add('fleet-label');
    f.el.insertAdjacentHTML('beforeend','<div class="mk2"></div><div class="nm"></div>');
    const mark=f.el.querySelector('.mk2');
    mark.addEventListener('pointerdown',e=>{ e.stopPropagation(); labelDown={x:e.clientX,y:e.clientY,t:performance.now(),b:e.button,closing:!!pickCtx}; closePick(); });
    mark.addEventListener('pointerup',e=>{ e.stopPropagation(); const d=labelDown; labelDown=null;
      if(d&&!d.closing&&d.b===e.button&&(e.button===0||e.button===2)&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<8&&performance.now()-d.t<450) tap(e.clientX,e.clientY,e.button===2,e.shiftKey,f); });
    mark.addEventListener('contextmenu',e=>e.preventDefault());
  }
  if(op.ground&&f.groundKind)groundSupplyInitUnit(f);
  return f;
}
/* the class of each ship, from comp ({class: count}) or type; shuffled so losses fall on every class */
function shipClasses(o){
  let list=[];
  if(o.comp){ const tot=Object.values(o.comp).reduce((a,b)=>a+b,0)||1;
    Object.entries(o.comp).forEach(([t,c])=>{ for(let i=0;i<Math.round(c*o.n/tot);i++) list.push(t); }); }
  while(list.length<o.n) list.push(o.type||(list[0]??'gen')); list.length=o.n;
  for(let i=list.length-1;i>0;i--){ const j=Math.random()*(i+1)|0; [list[i],list[j]]=[list[j],list[i]]; }
  return list.map(t=>SHAPES[t]?t:'gen');
}
/* carriers: craft sortie in squadrons. Each hangar fills up to maxOut squadrons, the rest waits aboard as reserve.
   craft: the research of the player's own fleets (prep.js): out squadrons at once, turn = speed of rearming and launching */
const WING=WOS_DATA.crafts;
/* ship classes that carry craft (a hangar in data/ships.js) */
const CARRIERS=new Set(WOS_DATA.ships.filter(c=>c.hangar).map(c=>c.id));
/* launchR: the launch distance, if not the craft's own (a fortress reaches further).
   hg may be a list of {type: count, prey?}: hangars of one type that go for different prey (第6節 the spaceport, 2026-11-05) */
function makeHangars(hg,launchR,craft){
  if(!hg) return [];
  return [].concat(hg).flatMap(o=>Object.entries(o).filter(([t,c])=>WING[t]&&c>0).map(([type,cap])=>{
    const W=WING[type], C=craft&&craft[type]||{}, out=C.out||W.maxOut, squads=[]; let left=Math.round(cap);
    while(squads.length<out&&left>0){ const n=Math.min(W.squad,left); squads.push({n,state:'docked',ready:0,wing:null}); left-=n; }
    return {type,reserve:left,squads,next:0,announced:false,launchR:launchR||W.launchR,out,slow:1/(C.turn||1),...(o.prey?{prey:o.prey}:{})};
  }));
}
function hangarText(f){
  return f.hangars.map(h=>{ const W=WING[h.type], out=h.squads.filter(q=>q.state==='out');
    const total=h.reserve+h.squads.reduce((s,q)=>s+(q.state==='out'?q.wing.n:q.n),0);
    return `${W.name}${total}　出撃${out.length}/${h.squads.length}隊　予備${h.reserve}`; }).join('　');
}
function altStr(y){ y=Math.round(y); return y===0?'±0':(y>0?'+':'−')+Math.abs(y); }
function subText(f){ return `${f.sub}　<span class="num">×${f.ships.length}　高度${altStr(f.pos.y)}</span>${f.hangars.length?`<br>${hangarText(f)}`:''}`; }

const rosterEl=document.getElementById('roster');
/* roster (見本の案H1, user decision 2026-11-05): a tab per army group down the left (its number and the armies left, 独 for the
   fleets acting alone, ＋ to form a group from the selected fleets). Each tab is a switch: an open one shows its armies as tiles
   beside it, three to a row, so with every tab open every army is in view. A tile: the mark of its main class, the number, the
   ships left and the hull bar; the corner triangle switches 自動交戦/命令優先 (gold: 命令優先). Hovering a tile shows the classes
   left (rosterTip). Drag a tile between sections to move an army into another group or take it out */
const GROUP_MAX=5;
const SHIP_NAME=Object.fromEntries(WOS_DATA.ships.map(c=>[c.id,c.name]));
/* the name a label shows for a class: an operation can call one by another name while nobody knows it yet (op.shipNames.
   第1節 未確認艦, 第2節 新型艦 for the assault ship; user decision 2026-11-07) */
const shipLabel=t=>op&&op.shipNames&&op.shipNames[t]||SHIP_NAME[t]||t;
let freeOpen=true;
function fleetMark(f){ if(f.groundKind&&f.groundKind!=='sea'){ return window.WOS_MARKS?WOS_MARKS.ground(f.groundKind,window.WOS_OPT&&WOS_OPT.groundMarks,f.team!==0):''; } const by={}; f.ships.forEach(s=>by[s.type]=(by[s.type]||0)+1); const t=mainType(by)||f.types0&&f.types0[0];
  return window.WOS_MARKS&&t?`<span class="mk">${WOS_MARKS.svg(t,window.WOS_OPT&&WOS_OPT.markSet,true)}</span>`:''; }   // not to scale (marks.js fit)
/* Labels use the same class ordering and original class list as the roster tip. */
function namedFleet(f){ return !!(f.ace||f===opCarrier||f===convoy||chase&&f===chase.fleet||op.chase&&f.name===op.chase.fleet||nukeCarrier(f)); }
function updateFleetLabel(f,lost,sub){
  const el=f.el, mark=el.querySelector('.mk2'), nm=el.querySelector('.nm'); if(!mark) return;
  const colour=String(colOf(f)); if(el.dataset.col!==colour)el.dataset.col=colour;
  const key=fleetMark(f)+(f.groundKind?`<em>×${f.bodies?groundAliveBodies(f):f.ships.length}</em>`+groundSupplyMeters([f]):'<em>'+f.ships.length+'</em>'); if(f._labelMark!==key){ f._labelMark=key; mark.innerHTML=key; }
  el.classList.toggle('named',namedFleet(f));
  el.classList.toggle('ground-label',!!f.groundKind);
  if(f.groundKind){
    const meters=groundSupplyRosterText([f],false),line=groundTransportLabel(f)+' / '+(lost?'最終確認位置':GROUND_BAND_NAMES[f.band||'ground']);
    const content=JSON.stringify([f.name,line,meters]);
    if(f._labelContent!==content){f._labelContent=content;nm.innerHTML='<b></b><span class="ln"></span><span class="ground-label-values"></span>';nm.querySelector('b').textContent=f.name;nm.querySelector('.ln').textContent=line;nm.querySelector('.ground-label-values').textContent=meters;} return;
  }
  const by={}; f.ships.forEach(s=>by[s.type]=(by[s.type]||0)+1);
  const types=[...new Set([...(f.types0||[]),...Object.keys(by)])].sort((a,b)=>NAME_RANK.indexOf(b)-NAME_RANK.indexOf(a));
  const rows=types.map(t=>`<span class="cr${by[t]?'':' z'}"><i class="mk">${window.WOS_MARKS?WOS_MARKS.svg(t,window.WOS_OPT&&WOS_OPT.markSet):''}</i>${shipLabel(t)}<em>×${by[t]||0}</em></span>`).join('');
  const content=lost?`<b>${f.name}</b><span class="ln">${sub}</span>`:`<b>${f.name}</b>`+(f.team===0?`<span class="ln">${f.sub}</span><span class="ln"><em>×${f.ships.length}　高度${altStr(f.pos.y)}</em>${f.hangars.length?'<br>'+hangarText(f):''}</span>`:'')+`<span class="cs">${rows}</span>`;
  if(f._labelContent!==content){ f._labelContent=content; nm.innerHTML=content; }
}
/* the short label on a tile: the unit's number, or a story unit's whole name in smaller type (ユーコン; the first two letters until 2026-11-05) */
const tileNo=f=>unitNo(f.name)?'第'+unitNo(f.name):f.name;   // 第12, the 第 drawn a size smaller (user decision 2026-11-06)
function buildRoster(){
  hideTip();
  rosterEl.innerHTML='';
  rosterEl.classList.toggle('ground-roster',!!op.ground);
  rosterEl.setAttribute('aria-label',op.ground?'地上軍の編成':'自軍艦隊');
  const mine=fleets.filter(f=>f.team===0&&!f.ward);
  const mk=(f)=>{ const i=mine.indexOf(f);
    const b=document.createElement('button'); b.id='fl'+i; b.setAttribute('aria-pressed','false'); b.setAttribute('aria-label',f.name);
    b.innerHTML=`<span class="mkw"></span><span class="no"><b></b><small></small></span>${op.ground?groundSupplyTile(f):'<span class="bar"><i></i></span>'}`;
    b.addEventListener('click',e=>{ if(b._dragged){ b._dragged=false; return; } if(!f.alive) return;
      if(op.ground&&groundWorkAiming==='edit'&&groundEditMode==='delete'&&(groundAirPatrolDetach(f)||groundFrontDeleteUnit(f)))return;
      if(e.shiftKey) toggleMulti(f); else { const t=orderTargets(); select(t.length===1&&t[0]===f?null:f); } });
    dragSource(b,f);
    /* the corner triangle: 自動交戦/命令優先 for this fleet */
    const st=document.createElement('button'); st.className='st'; st.title='この艦隊の自動交戦/命令優先を切り替える';
    st.addEventListener('click',()=>{ if(f.alive) applyStance([f],f.stance==='evade'?'engage':'evade'); });
    const row=document.createElement('div'); row.className='frow'; row.append(b,st);
    row.addEventListener('pointerenter',()=>showTip(f,row)); row.addEventListener('pointerleave',hideTip);
    f.btn=b; f.stBtn=st; f.mkKey=''; return row; };
  if(op.ground){ groundBuildRoster(mk); return; }
  /* a section: the tab, and beside it the tiles (open) or a one-line summary (closed) */
  const section=(zone,label,list,open,flip,title)=>{
    const z=document.createElement('div'); z.className='rzone'+(open?' open':''); z.dataset.zone=zone;
    const tab=document.createElement('button'); tab.className='gtab'; tab.setAttribute('aria-expanded',String(open)); tab.title=title;
    tab.innerHTML=`<b>${label}</b><small>${list.filter(f=>f.alive).length}</small>`; tab.addEventListener('click',flip);
    const body=document.createElement('div'); body.className='rbody'; z.append(tab,body);
    if(open){ const tl=document.createElement('div'); tl.className='tiles'; list.forEach(f=>tl.appendChild(mk(f))); body.appendChild(tl); }
    else { list.forEach(f=>{ f.btn=null; f.stBtn=null; });
      body.innerHTML=`<span class="sum">${list.length}群 ${list.reduce((s,f)=>s+f.ships.length,0)}隻</span>`; }
    rosterEl.appendChild(z); return {z,body}; };
  groups.forEach((g,gi)=>{ if(g.open==null) g.open=true;
    const {z,body}=section('group',unitNo(g.name)||gi+1,mine.filter(f=>g.members.has(f)),g.open,()=>{ g.open=!g.open; buildRoster(); updateRoster(); },`${g.name}（押すと開く・閉じる）`);
    z.dataset.g=gi;
    const gb=document.createElement('button'); gb.className='grpBtn'; gb.textContent=g.name; gb.title=`${g.name}の全軍を選ぶ（Gキーで順に）`;
    gb.addEventListener('click',()=>selectGroup(g));
    const gx=document.createElement('button'); gx.className='st rgDel'; gx.textContent='解散'; gx.title='この戦区軍を解散し、各打撃群を独立行動にする';
    gx.addEventListener('click',()=>disband(g));
    /* the army group's own switches: speed sync, 自動交戦/命令優先 for every army in it, and formation on/off */
    const gs=document.createElement('button'); gs.className='st rgSync'; gs.title='移動のとき、最も遅い艦に速度を合わせるか';
    gs.addEventListener('click',()=>toggleSync(g));
    const gt=document.createElement('button'); gt.className='st rgStance'; gt.title='戦区軍の全軍の自動交戦/命令優先をまとめて切り替える';
    gt.addEventListener('click',()=>{ const m=groupAlive(g); if(m.length) applyStance(m,m.every(f=>f.stance==='evade')?'engage':'evade',`${g.name} 全軍`); });
    const gf=document.createElement('button'); gf.className='st rgForm'; gf.title='ON: 旗艦を中心に陣形を保って動く。OFF: 指示した一点に全軍が集まる';
    gf.addEventListener('click',()=>toggleForm(g));
    /* with formation on: which formation to keep (the starting one, or one of the shapes); choosing one regroups at once */
    const gk=document.createElement('select'); gk.className='rgShape'; gk.title='陣形を選ぶと、旗艦を中心にすぐ組み直す';
    gk.setAttribute('aria-label',`${g.name}の陣形`);
    gk.innerHTML=(g.baseName?`<option value="base">${g.baseName}</option>`:'')+Object.entries(SHAPES_FORM).map(([k,v])=>`<option value="${k}">${v.name}</option>`).join('');
    gk.addEventListener('change',()=>setShape(g,gk.value));
    const gh=document.createElement('div'); gh.className='ghead'; gh.append(gb,gf,gs,gt,gk,gx);
    if(g.open) body.prepend(gh); g.ui={gb,gs,gt,gf,gk};
  });
  const free=mine.filter(f=>!groupOf(f));
  if(free.length||groups.length) section('free','独',free,freeOpen,()=>{ freeOpen=!freeOpen; buildRoster(); updateRoster(); },'独立行動の打撃群（押すと開く・閉じる。ここへドラッグで戦区軍から外す）');
  const nz=document.createElement('div'); nz.className='rnew';
  const nb=document.createElement('button'); nb.id='newGrp'; nb.className='gtab'; nb.title='選んだ艦隊で新しい戦区軍を作る（Shift+クリックでまとめて選ぶ。最大5個の打撃群）';
  nb.innerHTML='<b>＋</b>'; nb.addEventListener('click',newGroup);
  const nt=document.createElement('span'); nt.className='n'; nz.append(nb,nt);
  rosterEl.appendChild(nz);
}
/* the small window over a tile: the army's name, the ships left of each class at the start (a class all sunk stays, faint),
   the hull and the stance */
const rosterTip=document.createElement('div'); rosterTip.id='rtip'; rosterTip.hidden=true; document.body.appendChild(rosterTip);
let tipFleet=null, tipRow=null, tipGroundSummary=null;
function positionRosterTip(row){
  const r=row.getBoundingClientRect(), w=rosterTip.offsetWidth, h=rosterTip.offsetHeight;
  rosterTip.style.left=Math.max(8,Math.min(innerWidth-w-8,r.left+r.width/2-w/2))+'px'; rosterTip.style.top=Math.max(8,r.top-h-6)+'px'; }
function showTip(f,row){ tipFleet=f; tipGroundSummary=null; tipRow=row; rosterTip.classList.toggle('ground-tip',!!op.ground);fillTip(); rosterTip.hidden=false;positionRosterTip(row); }
function showGroundSummaryTip(level,item,row){ tipFleet=null;tipGroundSummary={level,item};tipRow=row;rosterTip.classList.add('ground-tip');fillTip();rosterTip.hidden=false;positionRosterTip(row); }
function hideTip(){ tipFleet=null; tipRow=null; tipGroundSummary=null;rosterTip.hidden=true; }
function fillTip(){
  if(tipGroundSummary){const {level,item}=tipGroundSummary;rosterTip.textContent=item.name+'\n'+(groundSupplyRosterText(groundMembers(level,item.id))||'対象外');return;}
  const f=tipFleet; if(!f) return; const by={}; f.ships.forEach(s=>by[s.type]=(by[s.type]||0)+1);
  if(op.ground){const meters=groundSupplyRosterText([f],false);rosterTip.textContent=f.name+' ×'+(f.bodies?groundAliveBodies(f):f.ships.length)+'\n'+(meters?meters+'\n':'')+groundSupplyStatus(f);return;}
  const types=[...new Set([...(f.types0||[]),...Object.keys(by)])].sort((a,b)=>NAME_RANK.indexOf(b)-NAME_RANK.indexOf(a)), set=window.WOS_OPT&&WOS_OPT.markSet;
  rosterTip.innerHTML=`<b>${f.name}</b><small>${f.n}隻のうち${f.ships.length}隻・耐久${Math.round(100*f.ships.length/f.n)}%・${f.stance==='evade'?'命令優先':'自動交戦'}</small>`+
    types.map(t=>`<div class="r${by[t]?'':' z'}"><span class="mk">${window.WOS_MARKS?WOS_MARKS.svg(t,set):''}</span><span>${shipLabel(t)}</span><em>×${by[t]||0}</em></div>`).join(''); }
function dragSource(b,f,level='companies'){
  const ground=!!op.ground;
  if(ground&&level==='companies'&&!groundCanReorganize(f)) return;
  let st=null,ghost=null,drop=null;
  const target=ground?window:b;
  const findZone=ground?e=>groundRosterDropZone(e,level):zoneAt;
  const move=e=>{ if(!st||e.pointerId!==st.id||(ground?!b.isConnected:!groups.length)) return;
    if(!ghost&&Math.hypot(e.clientX-st.x,e.clientY-st.y)>8){ b.setPointerCapture(e.pointerId); ghost=document.createElement('div'); ghost.className='dragGhost'; ghost.textContent=f.name; document.body.appendChild(ghost); b.classList.add('dragging'); }
    if(ghost){ ghost.style.transform=`translate(${e.clientX+10}px,${e.clientY+6}px)`; const z=findZone(e);
      if(ground){ hideTip();drop?.classList.remove('drop');z?.classList.add('drop');drop=z; }
      else rosterEl.querySelectorAll('.rzone').forEach(x=>x.classList.toggle('drop',x===z)); } };
  const end=e=>{
    if(ground&&(!st||e.pointerId!==st.id)) return;
    const z=ghost&&(!ground||e.type==='pointerup'&&b.isConnected)?findZone(e):null;
    if(ghost){ ghost.remove();ghost=null;b._dragged=true;b.classList.remove('dragging'); }
    st=null;
    if(ground){
      target.removeEventListener('pointermove',move);target.removeEventListener('pointerup',end);target.removeEventListener('pointercancel',end);
      drop?.classList.remove('drop');drop=null;
      if(z)groundRosterMove(level,f,z);
    }else{
      if(z&&f.alive) moveToGroup(f,z.dataset.zone==='group'?groups[+z.dataset.g]:null);
      rosterEl.querySelectorAll('.rzone').forEach(x=>x.classList.remove('drop'));
    }
  };
  b.addEventListener('pointerdown',e=>{
    if(ground){
      if(st||e.button!==0) return;
      b._dragged=false;
      target.addEventListener('pointermove',move);target.addEventListener('pointerup',end);target.addEventListener('pointercancel',end);
    }
    st={x:e.clientX,y:e.clientY,id:e.pointerId};
  });
  if(ground){
    b.addEventListener('click',e=>{
      if(!b._dragged) return;
      b._dragged=false;
      if(e.detail){ e.preventDefault();e.stopImmediatePropagation(); }
    },true);
  }else{
    target.addEventListener('pointermove',move);target.addEventListener('pointerup',end);target.addEventListener('pointercancel',end);
  }
}
function zoneAt(e){ const el=document.elementFromPoint(e.clientX,e.clientY); return el&&el.closest?el.closest('.rzone'):null; }
function groupOf(f){ return groups.find(g=>g.members.has(f))||null; }
function groupAlive(g){ return g?[...g.members].filter(f=>f.alive):[]; }
/* the flagship: the one chosen at sortie (or when the group was formed) while it is alive and in the group, otherwise the first army left */
function groupFlag(g){ if(!g) return null; const f=g.flag; return f&&f.alive&&g.members.has(f)?f:groupAlive(g)[0]||null; }
/* where an army stands in the formation, relative to the flagship */
function formationOffset(g,f){ const fl=groupFlag(g);
  if(g.kind!=='base'&&SHAPES_FORM[g.kind]){ if(!fl||f===fl) return new THREE.Vector3();
    const m=shapeSlots(g.kind,fleets.filter(x=>x.alive&&g.members.has(x))), a=m.get(f), b=m.get(fl);
    return a&&b?a.clone().sub(b):f.pos.clone().sub(fl.pos); }
  const a=g.off.get(f), b=fl&&g.off.get(fl);
  return a&&b?a.clone().sub(b):fl?f.pos.clone().sub(fl.pos):new THREE.Vector3(); }
/* the formation shapes, relative to the flagship (-z is ahead). The gap between armies is FORM_GAP (provisional) */
const FORM_GAP=20;
const SHAPES_FORM={line:{name:'横陣'}, column:{name:'縦陣'}, ring:{name:'輪形陣'}};
/* how far back an army belongs: the ship classes in data/ships.js run from the vanguard (top: corvettes) to the rear
   (bottom: carriers). An assault lander stands with the destroyers (ユーザー決定 2026-10-03). A fleet's rank is the mean of its ships' */
const SHIP_ORDER=WOS_DATA.ships.map(c=>c.id);
function shipRank(t){ const i=SHIP_ORDER.indexOf(t==='mas'?'dd':t); return i<0?SHIP_ORDER.indexOf('cl'):i; }
function fleetRank(f){ return f.ships.length?f.ships.reduce((s,x)=>s+shipRank(x.type),0)/f.ships.length:0; }
/* the places of a shape for these armies (ahead is -z): the heavy ones go to the rear and the centre, the light ones ahead and around.
   縦陣: light at the head, heavy at the tail. 横陣: the heaviest in the middle, lighter ones further out and a little ahead.
   輪形陣: the heaviest in the middle (a little back), the others on the ring, the lightest at the front */
function shapeSlots(kind,list){
  const by=[...list].sort((a,b)=>fleetRank(a)-fleetRank(b)), m=new Map(), G=FORM_GAP, V=(x,z)=>new THREE.Vector3(x,0,z);
  if(kind==='column'){ by.forEach((f,i)=>m.set(f,V(0,G*i))); return m; }
  const h=by.pop(); if(!h) return m;
  if(kind==='line'){ m.set(h,V(0,0)); by.reverse().forEach((f,k)=>{ const s=Math.floor(k/2)+1; m.set(f,V((k%2?-1:1)*G*s,-G*.25*s)); }); return m; }
  m.set(h,V(0,G*.2)); const n=by.length, r=G*1.1;
  const slots=by.map((_,k)=>{ const a=Math.PI*2*k/n; return V(Math.sin(a)*r,-Math.cos(a)*r); }).sort((a,b)=>a.z-b.z);
  by.forEach((f,i)=>m.set(f,slots[i])); return m;
}
/* gather the army group into its formation around the flagship, where the flagship is now (the flagship stops) */
function reform(g){ const fl=groupFlag(g); if(!fl) return; const m=groupAlive(g);
  npcAutoPlayer(m);saveUndo(m); dropArrow(fl.arrow); fl.arrow=null; fl.order=null; fl.queue=[];
  m.forEach(f=>{ if(f===fl) return; f.queue=[]; f.syncSpeed=null; order(f,{type:'move',dest:fl.pos.clone().add(turnTo(formationOffset(g,f),fl.march))}); }); }
/* a place in the formation (ahead is -z), turned so that ahead is `dir` (level) */
const _up=new THREE.Vector3(0,1,0);
function turnTo(off,dir){ return off.clone().applyAxisAngle(_up,Math.atan2(-dir.x,-dir.z)); }
function setShape(g,kind){ if(!SHAPES_FORM[kind]&&!(kind==='base'&&g.baseName)) return; g.kind=kind; reform(g); updateRoster();
  const fl=groupFlag(g); logEvent(`${g.name} ${kind==='base'?g.baseName:SHAPES_FORM[kind].name}`,`旗艦の${fl?fl.name:'—'}を基準に組み直す。このあとの移動もこの陣形を保つ。`); }
/* take an army out of its group; a group left with no armies goes away */
function leaveGroup(f){ const g=groupOf(f); if(!g) return; g.members.delete(f); f.syncSpeed=null;
  if(!g.members.size) groups.splice(groups.indexOf(g),1); }
/* drag in the roster: into another group (it takes the place where it stands now, relative to the flagship) or out to act alone */
function moveToGroup(f,g){ const from=groupOf(f); if(g===from) return;
  if(g&&g.members.size>=GROUP_MAX){ logEvent('戦区軍は満員です',`戦区軍に入れられる打撃群は${GROUP_MAX}個までです。`); return; }
  leaveGroup(f);
  if(g){ const fl=groupFlag(g); g.members.add(f); if(fl) g.off.set(f,f.pos.clone().sub(fl.pos).add(g.off.get(fl)||new THREE.Vector3())); }
  logEvent(g?`${f.name} ${g.name}へ`:`${f.name} 独立行動へ`, g?`${f.name}が${g.name}の指揮下に入った。`:`${f.name}が${from.name}を離れ、単独で行動する。`);
  if(selGroup) select(null); buildRoster(); updateRoster(); }
/* a new army group is named after its main class (the highest class among the ships alive in its fleets) */
function newGroupName(t){ const all={}; t.forEach(f=>f.ships.forEach(s=>all[s.type]=(all[s.type]||0)+1));
  return unitName('group',mainType(all),new Set(groups.map(g=>unitNo(g.name)))); }
/* a new army group from the selected fleets (Shift+click to pick several): the first one picked is the flagship,
   and the formation is how they stand now */
function newGroup(){ if(op.ground) return; const t=orderTargets(); if(!t.length||selGroup||over) return;
  if(t.length>GROUP_MAX){ logEvent('戦区軍は5個の打撃群まで',`選んでいる${t.length}隊のうち、${GROUP_MAX}隊までにしてください。`); return; }
  const fl=t.includes(selected)?selected:t[0];
  t.forEach(leaveGroup);
  const g={name:newGroupName(t),sync:true,form:false,kind:'base',baseName:'編成時の並び',members:new Set(t),flag:fl,off:new Map()};
  t.forEach(f=>g.off.set(f,f.pos.clone().sub(fl.pos)));
  groups.push(g); tutorialGroupCreated(g); buildRoster(); selectGroup(g);
  logEvent(`${g.name} 編成`,`${t.map(f=>f.name).join('・')}で戦区軍を作った。旗艦は${fl.name}。いまの並びを陣形とする。`); }
function disband(g){ const i=groups.indexOf(g); if(i<0) return; groups.splice(i,1); g.members.forEach(f=>f.syncSpeed=null);
  if(selGroup===g) select(null); buildRoster(); updateRoster();
  logEvent(`${g.name} 解散`,'各打撃群は独立行動に戻った。'); }
/* formation on: a move keeps the formation around the flagship. Off: every army goes to the point itself */
function toggleForm(g){ npcAutoPlayer(groupAlive(g));g.form=!g.form; updateRoster();
  logEvent(g.form?`${g.name} 陣形ON`:`${g.name} 陣形OFF`, g.form?`旗艦の${(groupFlag(g)||{name:'—'}).name}を中心に、陣形を保って動く。`:'移動を命じると、全軍が指示した一点に集まる。'); }
function selectGroup(g){ const m=groupAlive(g); if(!m.length) return; if(selGroup===g){ select(null); return; } setSel(m,g); }
/* G: the group of the selected fleet, then the next group, then nothing */
function cycleGroup(){ if(op.ground) return; const live=groups.filter(g=>groupAlive(g).length); if(!live.length) return;
  const own=!selGroup&&selected&&groupOf(selected);
  if(own&&live.includes(own)){ selectGroup(own); return; }
  const next=live[live.indexOf(selGroup)+1]; if(next) selectGroup(next); else select(null); }
/* Shift+click on an own fleet adds it to the selection or takes it out */
function toggleMulti(f){ const t=orderTargets(); setSel(t.includes(f)?t.filter(x=>x!==f):[...t,f]); }
/* the fleets an order goes to: the whole army group, or the selected armies */
function orderTargets(){ return selGroup?groupAlive(selGroup):selMulti.filter(f=>f.alive); }
/* o.queue (Shift) adds the order after the ones already given: a point joins the route of the last move (current or queued),
   anything after an attack waits in f.queue until that attack is over. Without Shift the queue is cleared.
   Several fleets keep their formation around a point */
/* undo: every order given from the HUD first saves what the fleets it touches were doing; 戻す (Ctrl+Z / Backspace) restores the last one */
const UNDO_MAX=30; let undoStack=[];
function copyOrder(o,f=null){
  if(!o||op.ground&&['board','bridge'].includes(o.type)) return null;
  const front=o.groundFrontId?{groundFrontId:o.groundFrontId,groundFrontEngage:o.groundFrontEngage}:null;
  if(o.type!=='move') return {type:o.type,target:o.target,...front};
  const left=o.path?(front&&f&&groundFlyingAircraft(f)?groundFrontAirWaypoints(o):pathLeft(o)):[...(o.via||[]),o.dest];
  const pts=left.length?left:[o.dest];   // the points still ahead
  const move={type:'move',via:pts.slice(0,-1).map(v=>v.clone()),dest:pts[pts.length-1].clone()};
  return front?{...move,...front,groundAdvance:o.groundAdvance,groundAdvancePace:o.groundAdvancePace,groundDeploy:o.groundDeploy,groundLine:o.groundLine,groundFrontReturn:o.groundFrontReturn}:move;
}
function saveUndo(t){
  const front=op.ground&&typeof groundFrontSnapshot==='function'?groundFrontSnapshot(t):null;
  const units=(front?.units||t).map(f=>({
    f,order:copyOrder(f.order?.groundSupplyMove?null:f.order,f),queue:f.queue.map(o=>copyOrder(o)),strike:f.strike,sync:f.syncSpeed,
    ...(op.ground?{
      groundAirPatrol:f.groundAirPatrol,groundAirPatrolRecallTarget:f.groundAirPatrolRecallTarget,groundAirPatrolReturning:f.groundAirPatrolReturning,
      groundFrontAway:f.groundFrontAway,groundFrontEngagement:f.groundFrontEngagement?{...f.groundFrontEngagement}:null,
      groundFrontRecallTarget:f.groundFrontRecallTarget,
      groundLine:f.groundLine,groundDeployed:f.groundDeployed,groundPost:f.post.clone(),groundStance:f.stance,groundGiving:f.groundGiving,
      groundAreaSalvo:f.groundAreaSalvo?{...f.groundAreaSalvo}:null,
      groundVolley:typeof groundCopyVolley==='function'?groundCopyVolley(f.groundVolley):null,groundBombRun:groundCopyBombRun(f.groundBombRun)
    }:null)
  }));
  undoStack.push({units,front});
  if(undoStack.length>UNDO_MAX) undoStack.shift(); updateUndo();
}
function undo(){
  if(op.ground)groundClearAiming();
  const entry=undoStack.pop(); updateUndo(); if(!entry||over) return;
  const {units,front}=entry;
  if(front)groundFrontRestore(front,units);
  for(const s of units){
    const f=s.f;
    // 帰投中でも所属だけは戻す。飛行と補給の状態は既存のUndo条件に従う。
    if(op.ground&&f.alive&&!f.groundExited){
      f.groundAirPatrol=s.groundAirPatrol;
      f.groundAirPatrolRecallTarget=s.groundAirPatrolRecallTarget;
      f.groundAirPatrolReturning=s.groundAirPatrolReturning;
    }
    if(!f.alive||op.ground&&(f.embarked||!groundCommandAllowed(f,'undo')))continue;
    npcAutoPlayer([f]);
    if(op.ground){groundCancelWork(f);f.groundAreaSalvo=null;f.groundGiving=null;f.groundSupplyTrip=null;}
    const o=s.order&&(s.order.type!=='attack'||s.order.target.alive)?s.order:null;
    if(o)order(f,o);
    else{f.order=null;dropArrow(f.arrow);f.arrow=null;}
    f.queue=s.queue.filter(q=>q&&(q.type!=='attack'||q.target.alive));f.strike=s.strike;f.syncSpeed=s.sync;
    if(op.ground){
      if(groundSupplyCanGive(f,s.groundGiving)){f.groundGiving=s.groundGiving;f.groundSupplyCheckLeft=0;}
      f.groundLine=s.groundLine;f.groundDeployed=s.groundDeployed;
      f.groundAreaSalvo=typeof groundRestoreSalvo==='function'?groundRestoreSalvo(f,s.groundAreaSalvo):null;
      f.groundVolley=typeof groundRestoreVolley==='function'?groundRestoreVolley(f,s.groundVolley):null;
      f.groundBombRun=groundRestoreBombRun(f,s.groundBombRun);
      f.post.copy(s.groundPost);f.stance=s.groundStance;
    }
  }
  updateRoster();logEvent('指示を取り消し',`${units.filter(s=>s.f.alive).map(s=>s.f.name).join('・')}の一つ前の指示を取り消した。`);
}
function updateUndo(){ document.querySelectorAll('.undo').forEach(b=>b.disabled=!undoStack.length); }
function groupOrder(o){
  const t=orderTargets().filter(f=>!f.locked&&(!op.ground||!f.embarked&&groundCommandAllowed(f,o.type)&&(o.type!=='attack'||groundManualTargetAllowed(f,o.target)))); if(!t.length){ if(op.ground&&o.type==='attack'){groundStrikeMessage=groundAirTarget(o.target)&&orderTargets().some(f=>groundAutoAASource(f)&&groundAARange(f)>0)?'対空は装備部隊が自動迎撃':'攻撃不可：対応兵器・高度を確認';groundHud();} if(opCarrier&&opCarrier.locked&&orderTargets().includes(opCarrier)) logEvent(`${opCarrier.name} 収容中`,'収容が終わるまで動けない。'); return; }
  if(op.ground)groundClearAiming();
  npcAutoPlayer(t);saveUndo(t);
  if(op.ground)t.forEach(groundSupplyStopMove);
  const g=selGroup, sync=g&&g.sync?Math.min(...t.map(f=>f.speed)):null;
  if(!o.queue) t.forEach(f=>f.queue=[]);
  const tail=f=>o.queue?(f.queue.length?f.queue[f.queue.length-1]:f.order):null;
  if(o.type==='move'){
    /* the whole army group: with formation on, the flagship goes to the point and the others take their places around it;
       with formation off, every army goes to the point itself. Several fleets picked one by one keep how they stand */
    /* with formation on, every army heads straight for its own place around the point (it does not chase the flagship);
       the formation is turned so that ahead is the way the flagship goes from where it is (or from its last point) */
    /* 地上戦（ユーザーの指示 2026-11-20「それぞれの速度でその一点に向かってください。陣形というか位置関係は維持しないようにして」）:
       選んだ隊はどう選んでも、全隊が指示した一点へそれぞれの速さで向かう */
    const formation=!op.ground&&g&&g.form&&groupFlag(g), point=op.ground||g&&!g.form;
    const base=f=>{ const x=tail(f); if(!x) return f.pos; if(x.type==='move'){ const l=pathLeft(x); return l[l.length-1]||x.dest; } return x.type==='bridge'?f.pos:x.target.pos; };
    const c=new THREE.Vector3(); t.forEach(f=>c.add(base(f))); c.divideScalar(t.length);
    const dir=formation?o.dest.clone().sub(base(formation)):null; if(dir&&dir.x*dir.x+dir.z*dir.z<1e-4) dir.copy(formation.march);
    t.forEach(f=>{ const x=tail(f), dest=point?o.dest.clone():formation?o.dest.clone().add(turnTo(formationOffset(g,f),dir)):o.dest.clone().add(base(f).clone().sub(c)); f.syncSpeed=sync;
      if(x&&x.type==='move'&&x===f.order) order(f,{type:'move',via:pathLeft(x).slice(-(MAX_WAYPOINTS-1)),dest});
      else if(x&&x.type==='move'){ x.via=pathLeft(x).slice(-(MAX_WAYPOINTS-1)); x.dest=dest; }
      else if(x) f.queue.push({type:'move',dest});
      else order(f,{type:'move',dest}); });
  } else t.forEach(f=>{ f.syncSpeed=sync; if(tail(f)) f.queue.push({type:o.type,target:o.target}); else order(f,o); });
  tutorialOrder(o,t);
}
function openSelectedRoster(t){
  if(op.ground){ groundOpenSelected(t); return; }
  /* a fleet picked (keys, the map) in a closed section opens that section */
  const shut=t.filter(f=>f.team===0&&!f.ward).map(groupOf).filter(g=>g?!g.open:!freeOpen);
  if(shut.length){ shut.forEach(g=>{ if(g) g.open=true; else freeOpen=true; }); buildRoster(); }
}
function updateRoster(){
  const t=orderTargets();
  if(op.ground) groundUpdateRoster(t);
  rosterEl.querySelectorAll('.rzone').forEach(z=>{ const g=z.dataset.zone==='group'?groups[+z.dataset.g]:null;
    const list=fleets.filter(f=>f.team===0&&!f.ward&&(g?g.members.has(f):!groupOf(f)));
    z.querySelector('.gtab small').textContent=list.filter(f=>f.alive).length;
    const sum=z.querySelector('.sum'); if(sum) sum.textContent=`${list.length}群 ${list.reduce((s,f)=>s+f.ships.length,0)}隻`; });
  fleets.forEach(f=>{ if(!f.btn) return; const g=groupOf(f), hull=f.ships.length/f.n;
    const mk=f.alive?fleetMark(f):''; if(mk!==f.mkKey){ f.mkKey=mk; f.btn.querySelector('.mkw').innerHTML=mk; }
    const nb=f.btn.querySelector('.no b'), nn=!unitNo(f.name); const no=(g&&f===groupFlag(g)?'★':'')+tileNo(f);
    if(nb.dataset.k!==no){ nb.dataset.k=no; if(nn) nb.textContent=no; else nb.innerHTML=no.replace('第','<i>第</i>'); }
    if(nn) nb.style.fontSize=Math.min(10,40/nb.textContent.length).toFixed(1)+'px';   // a story unit's whole name, small enough to fit the tile (2026-11-05)
    f.btn.querySelector('.no small').textContent=(npcAutoPlayerUnit(f)?'手動 ':'')+(f.queue.length?`予${f.queue.length} `:'')+(!op.ground&&nn&&f.n===1?'':'×'+(op.ground&&f.bodies?groundAliveBodies(f):f.ships.length));
    f.btn.classList.toggle('evade',f.stance==='evade'); f.btn.classList.toggle('lo',hull<.3);
    if(op.ground){
      groundSupplyUpdateTile(f);
      /* 前線に入っている隊のマスに、前線の色の枠（左端 4px の帯＋外枠 1.5px。案B、ユーザー決定 2026-12-07） */
      const front=f.alive&&f.groundFrontOf?groundPlanFrontColor(f):'';
      if(f.btn.dataset.front!==front){f.btn.dataset.front=front;f.btn.classList.toggle('in-front',!!front);if(front)f.btn.style.setProperty('--front',front);else f.btn.style.removeProperty('--front');}
      const stock=f.btn.querySelector('.ground-drone-stock');
      if(stock){const label=groundDroneStockText(f);if(stock.textContent!==label)stock.textContent=label;}
    }else f.btn.querySelector('.bar i').style.width=(100*hull)+'%';
    f.btn.disabled=!f.alive; f.btn.setAttribute('aria-pressed',String(t.includes(f)));
    if(f.stBtn){ const permit=!!op.ground&&groundPermissionOnly(f);f.stBtn.dataset.st=f.stance; f.stBtn.setAttribute('aria-label',permit?'許可制':f.stance==='evade'?'命令優先':'自動交戦'); f.stBtn.title=permit?'許可制：攻撃を命じた目標だけを撃つ':'この艦隊の自動交戦/命令優先を切り替える';f.stBtn.disabled=!f.alive||permit||!!op.ground&&!groundCommandAllowed(f,'stance'); }
  });
  if(tipFleet||tipGroundSummary) fillTip();
  const nb=document.getElementById('newGrp'); if(nb){ nb.disabled=!t.length||!!selGroup; nb.nextSibling.textContent=t.length&&!selGroup?`${t.length}隊で戦区軍を作る`:''; }
  groups.forEach(g=>{ if(!g.ui) return; const {gb,gs,gt,gf}=g.ui, m=groupAlive(g), ev=m.filter(f=>f.stance==='evade').length;
    gb.setAttribute('aria-pressed',String(selGroup===g)); gb.disabled=!m.length;
    gs.textContent=g.sync?'同速':'個別'; gs.setAttribute('aria-pressed',String(g.sync));
    gt.textContent='全'+(!m.length?'—':ev===m.length?'命令':ev?'混在':'自動'); gt.dataset.st=ev===m.length&&m.length?'evade':ev?'mixed':'engage'; gt.disabled=!m.length;
    gf.textContent=g.form?'陣形ON':'陣形OFF'; gf.setAttribute('aria-pressed',String(g.form));
    g.ui.gk.hidden=!g.form; g.ui.gk.value=g.kind; g.ui.gk.disabled=!m.length; });
  syncStance();
}

let lastCfg=null, groups=[], selGroup=null, selMulti=[];
function reset(cfg=lastCfg){
  deploying=false;deployZone.visible=false;deployEl.hidden=true;document.getElementById('deployGo').disabled=false;
  if(typeof groundFlashClear==='function')groundFlashClear();   // 作戦中の緊急通信の枠（battle/ground-flash.js）
  lastCfg=cfg; undoStack=[]; updateUndo();
  if(fleets) fleets.forEach(f=>{f.el.remove();dropArrow(f.arrow);});
  if(fortress&&fortress.el) fortress.el.remove();
  [...arrows].forEach(dropArrow); wings=[];
  document.getElementById('alt').hidden=true;
  if(fieldC.lengthSq()) shiftView(fieldC.clone().negate());   // a retry brings the view back with the field
  lastSpot=null; spotNow=false; spotLogT=-1e9; rescue=null; rescued=false; chase=null; perfect=false; evac=0; evacRate=1; evacShips=0;
  fid=1; gameSec=0; clockHeld=0; over=false; selected=null; engaged=new Map(); nextEvent=0; fortressMarks=new Set(); events=[];
  op=OPS.find(o=>o.id===(cfg&&cfg.op))||OPS[0];
  if(op.groundTutorial&&cfg?.tutorial)op={...op,...op.groundTutorial,enemies:(op.groundTutorial.enemies||op.enemies).map(f=>({...f,stance:'evade'}))};
  /* the field's centre, radius and reach (op.fieldC:[x,z], op.fieldR, op.reach; 第5節), and how far the view may pull back (op.view.max) */
  fieldC.set(op.fieldC?op.fieldC[0]:0,0,op.fieldC?op.fieldC[1]:0); FIELD_R=op.fieldR||215; REACH=op.reach||200; setAltMax(op.altMax||60); setAlt(0,false);
  controls.maxDistance=op.view&&op.view.max||330; gridMat.uniforms.uR.value=FIELD_R;
  /* how close the view may come: the ground board lets it come to GROUND_MIN_VIEW (7, about 1.7 km; user decision 2026-11-18, before 35), space keeps 35 */
  controls.minDistance=op.ground?GROUND_MIN_VIEW:35;
  /* Ground uses its own clock rate; space fits span to the scale or uses the base rate × clockScale. */
  const SC=WOS_DATA.scales&&WOS_DATA.scales[op.scale]; CLOCK_RATE=op.ground?groundRuleSet().clock.minutesPerSecond:op.span&&SC?op.span/(SC.sec*(op.pace||1)):CLOCK_BASE*(op.clockScale||1);   // op.pace: a shorter (or longer) run at 1× (user decision 2026-10-13)
  HP_K=WOS_DATA.balance&&WOS_DATA.balance.hp||1;
  timeWarned=false; gunLostSaid=false;
  casualties=0; civMarks=new Set(); civFirst=false; loseWhy=null; opCarrier=null; shieldSaid=false;
  /* the body in the middle (op.body), its habitat blocks and civilian zones (op.civil), the mining debris (op.debris) */
  const BD=op.body, CV=op.civil;
  buildBody(BD,CV&&CV.r); buildDebris(op.debris,op.debrisTilt); buildSky(op.sky); groundSetup(op.ground);
  blocks=(BD&&BD.blocks||[]).map((b,i)=>({kind:'block',team:0,id:-1-i,i,name:b.name,sub:b.sub,pos:new THREE.Vector3(b.pos[0],b.alt||0,b.pos[1]),radius:6,alive:true,seen:true,ships:[],gate:!!b.gate})).filter(b=>!b.gate);   // the gates of the base (第5節) are not habitat blocks
  debris=(op.debris||[]).map(c=>({c:new THREE.Vector3(c.pos[0],c.alt||0,c.pos[1]),r:c.r}));
  enemyWASSeen=false;
  opEvents=[...(op.reinforcements||[]),...(op.events||[])].map(e=>({...e})).sort((a,b)=>a.after-b.after);   // copies: onSpot may move an event's time
  const {fleets:spec,enemies,org:sortieOrg,supplyPenalty}=groundResolveForces(op,cfg);
  groundSupplyPenalty=supplyPenalty;
  fleets=[...spec.map(o=>makeFleet(0,o)),...enemies.map(o=>makeFleet(1,o))];
  if(op.ground)groundSeaDeploy();
  if(op.ground)groundAlliesDeploy();
  if(op.ground){ groundInitOrg(sortieOrg); groundInit(); }
  groundScriptReset();
  /* the carrier given for this operation (op.carrier, user decision 2026-10-09): it joins at the end of our fleet list, outside any
     army group; it is not one of the player's own fleets, so research does not touch it (no craft rates) */
  if(op.carrier){ const C=op.carrier; opCarrier=makeFleet(0,{...C.fleet,pos:C.at,alt:C.fleet.alt||0}); opCarrier.isCarrier=true;
    opCarrier.cs={landed:false,landMin:0,board:0,done:false,exit:new THREE.Vector3(C.exit.pos[0],C.exit.alt||0,C.exit.pos[1]),logs:new Set()};
    fleets.splice(spec.length,0,opCarrier); }
  /* allied fleets (op.allies): on our side but run by the AI (sim.js allyAI); not in the roster and not ours to select */
  for(const a of op.allies||[]){ const f=makeFleet(0,{ai:'guard',leash:40,...a,ally:true}); f.ward=true; f.home=f.post.clone(); f.mode=a.ai||'guard';
    if(a.retreat) f.fallTo=new THREE.Vector3(a.retreat.to[0],a.retreat.alt||f.post.y,a.retreat.to[1]); fleets.push(f); }
  /* ships lent for this operation (op.given, 第5節: a battleship from the base's yard): ours to command, after our own fleets,
     outside any army group, and untouched by research (like the carrier) */
  fleets.splice(spec.length+(opCarrier?1:0),0,...(op.given||[]).map(o=>makeFleet(0,o)));
  /* 第5節: the base's gates (the body's blocks with gate:true, op.base; sim.js) on the floors of their craters, their shields, the infantry
     round them and the garrison inside; and the enemy's main force to sink (op.win type 'repel'). A gate's ring (where the assault ships
     stop) is `up` over the lid along the rock's face; pos is the lid's middle, what the enemy fires on (radius for the reach) */
  const GB=op.base, looks=GB?buildBase(BD):buildBase(null);
  gates=looks.map((L,i)=>({kind:'gate',team:0,id:-100-i,i,name:L.name,sub:L.sub,look:L,pos:L.at.clone(),up:L.up.clone(),ring:L.at.clone().addScaledVector(L.up,GB.up||10),r:GB.r||10,radius:GB.radius||7,
    hp:GB.shield*HP_K,max:GB.shield*HP_K,alive:true,sealed:false,breached:false,seen:true,everSeen:true,ships:[],marks:new Set(),boomT:0,inf:(GB.infantry&&GB.infantry.n)||18,
    infSrc:{kind:'wing',inf:true,team:0,id:-200-i,name:`${L.name}の強化歩兵`}}));
  garrison=GB&&GB.garrison?{hp:GB.garrison.hp,max:GB.garrison.hp,marks:new Set(),said:false}:null; troops=[]; troopsSaid=null; troopsWent=0;   // the enemy's infantry on the rock (sim.js)
  surged=false; surgeMin=null; rotOut=[]; rotSaid={}; rotDone={}; repelBy=null; repelT=null; detailFocus=null; stageGate=null; initFronts(); initPacks(); massAt={}; lured=null; feintAll=null; autoObj=null; autoThr=null; autoStage=null; autoTry=new Map(); initNukes();   // 第6節: the battleships with the warheads (sim.js)
  mainTotal=[...op.enemies,...[...(op.events||[]),...(op.reinforcements||[]),...(op.win&&op.win.surge&&op.win.surge.events||[]),...(op.phases||[]).flatMap(S=>S.events||[])].map(e=>e.fleet)].filter(o=>o&&o.main).reduce((s,o)=>s+o.n,0);
  /* an operation in stages (op.phases): the field starts at the first stage's place; the later ones slide it (sim.js stepPhases) */
  stageAt=0; stageText=''; slideTo=null; spotObj.visible=false;
  if(op.phases){ const S=op.phases[0]; fieldC.set(S.centre[0],0,S.centre[1]); stageAt=1; stageText=S.text||''; if(S.events) opEvents.push(...S.events.map(e=>({...e}))); opEvents.sort((a,b)=>a.after-b.after); }
  selGroup=null; selMulti=[];
  /* the army groups: the ones chosen at sortie (several may go out together), or for an operation fought with its own fleets,
     op.group around all of them. More army groups can be formed during the battle (＋ in the roster) */
  const GS=cfg&&(cfg.groups||cfg.group&&[cfg.group])||(op.group&&spec===op.quick?[{...op.group,members:op.quick.map((_,i)=>i)}]:[]);
  groups=GS.map(G=>{ const AG={name:G.name,sync:G.sync,form:false,kind:'base',baseName:'出撃時の陣形',members:new Set(G.members.map(i=>fleets[i])),flag:fleets[G.flag??G.members[0]],off:new Map()};
    /* each army's place in the formation, relative to the flagship (from the cube at sortie, or from where the armies start) */
    G.members.forEach((i,k)=>{ const o=G.offsets&&G.offsets[k]; AG.off.set(fleets[i],o?new THREE.Vector3(o[0],o[1],o[2]):fleets[i].pos.clone().sub(AG.flag.pos)); });
    return AG; });
  /* the transports of an escort operation: own side, but they follow their own route and take no orders */
  convoy=null;
  if(op.convoy){ convoy=makeFleet(0,{dmg:0,range:0,eva:0,...op.convoy.fleet}); convoy.convoy=convoy.ward=true; convoy.departed=false; convoy.escaped=false; convoy.sub='乗船中'; fleets.push(convoy);
    if(!(op.convoy.depart>0)) departConvoy(); }
  /* a field that moves with the convoy: the grid, the camera and the edge go along with it (sim.js stepField) */
  fieldMoves=op.field==='convoy'&&!!convoy;
  gridMat.uniforms.uFrame.value=fieldMoves||op.phases||op.fieldR?1:0;
  clouds=buildClouds(op.clouds);
  /* the object in the middle of the field: the enemy fortress (a target), a relay station we defend (op.station: it has armour and
     batteries, and the enemy shoots at it), or a relay station as scenery. The defended station uses the fortress slot with team 0 */
  const F=op.fortress, S=op.station;
  fortress=F?{kind:'fortress',team:1,id:0,name:F.name,pos:new THREE.Vector3(0,3,0),hpPool:F.hp*HP_K,max:F.hp*HP_K,dps:F.dps,range:F.range,radius:F.radius,alive:true,retarget:0,fireTarget:null,vis:F.vis,seen:true,everSeen:true,revealT:0}
    :S?{kind:'fortress',team:0,defend:true,id:0,name:S.name,pos:new THREE.Vector3(0,0,0),hpPool:S.hp*HP_K,max:S.hp*HP_K,dps:S.dps,range:S.range,radius:S.radius||8,alive:true,retarget:0,fireTarget:null,vis:S.vis??6,seen:true,everSeen:true,revealT:0}
    :{kind:'fortress',team:1,id:0,name:'',pos:new THREE.Vector3(0,3,0),alive:false,el:null};
  const P=BD&&BD.port; portCarrier=P&&P.hangar?makeFleet(1,{...P,type:'site',n:1,hp:P.hp,dmg:0,eva:0,range:0,speed:0,scale:1,vis:6,stl:5,fixed:true}):null;
  if(portCarrier){ portCarrier.hangars=makeHangars(P.hangar,P.launchR); portCarrier.launchR=P.launchR; fleets.push(portCarrier); }
  if(S){ fortress.el=mkUnitLabel(0,S.name,S.sub||''); fortress.el.classList.add('fort');
    /* the station's own fighters (S.hangar): they go out at enemies coming within S.launchR, like a carrier's */
    fortress.hangars=makeHangars(S.hangar,S.launchR); fortress.heading=new THREE.Vector3(0,0,-1); fortress.launchR=S.launchR||0; }
  if(F){ fortress.hangars=makeHangars(F.hangar,F.launchR); fortress.heading=new THREE.Vector3(0,0,1); fortress.launchR=F.launchR||0;
    fortress.sortie=(F.sortie||[]).map(s=>({...s,started:false,left:null,next:0}));
    fortress.el=mkUnitLabel(1,fortress.name,''); fortress.el.classList.add('fort'); fortress.el.querySelector('.emb').style.cssText='width:32px;height:32px'; }
  fortressObj.visible=!!F; zoneLines.visible=!!F; gridMat.uniforms.uZone.value=F?1:0;
  stationObj.visible=op.center==='station'||!!S;
  exitObj.visible=!!op.exit; if(op.exit) exitObj.position.set(op.exit.pos[0],(op.exit.alt||0)+.2,op.exit.pos[1]);
  /* the enemy names the shield fleets guard (their block); kept for the AI */
  for(const f of fleets) if(f.team===1&&f.block!=null) f.blockAt=blocks[f.block]||null;
  /* fixed units (the batteries) stand on the body's surface, in the direction they are placed */
  if(BD) for(const f of fleets) if(f.fixed){ if(f.mark==='site') continue; if(f.pit){ pitBuild(f); continue; }   // 第5節: the base's guns in their holes (base.js)
    const R=bodySurface(f.pos,BD.r)+1.2; f.pos.sub(bodyC).setLength(R).add(bodyC); f.post.copy(f.pos);
    /* each gun sits with its base flat on the rock: where the rock is under it, turned to the rock's face (drawn in loop.js) */
    /* a thruster (第6節, type thr; user decision 2026-10-23): its nozzle points straight out from the body's centre, not along the rock's face */
    f.ships.forEach(s=>{ const h=bodyHit(_w.copy(f.pos).add(s.off),BD.r); s.up=f.type==='thr'?h.point.clone().sub(bodyC).normalize():h.normal; s.base=h.point.clone().addScaledVector(s.up,.34*f.scale); s.pos.copy(s.base); });
    if(f.type==='thr'&&f.restore) plumeBuild(f); }   // the restoring thrusters fire (base.js)
  setPhase(op.phase||'布陣');
  document.getElementById('result').hidden=true;
  document.getElementById('log').innerHTML='';
  showBrief('作戦概要',op.name,op.brief); flashBrief(8000);
  /* the body and its blocks are named on the plane like the sectors */
  /* a gate's name stands just north of the gate itself (its block's pos is only the way to its crater) */
  const gateLabel=b=>{ const g=gates.find(x=>x.name===b.name); return g?[g.pos.x,g.pos.z-6]:b.pos; };
  buildSectors([...(op.sectors||[]),...(BD?[{name:BD.name,sub:BD.sub,pos:BD.label||[0,0]},...BD.blocks.map(b=>({name:b.name,sub:CV?`${b.sub}　民間区画`:b.sub,pos:b.gate?gateLabel(b):b.pos})),
    ...(BD.port&&!BD.port.mark?[{name:BD.port.name,sub:BD.port.sub||'',pos:BD.port.pos}]:[])]:[])]);
  resetControlGuide(cfg);
  tutorialInit(cfg);
  resetSpeedControls();
  npcSpaceInit();
  fogTimer=0; updateFog();
  buildRoster(); updateRoster(); if(typeof updateGoal==='function') updateGoal();
}
