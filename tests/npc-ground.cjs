/* Nodeの実地上処理と、Chromiumの実画面から同じ橋渡しを確認する。 */
const assert=require('node:assert/strict');
function bridgeCases(){
 const rows=[],check=(name,ok)=>rows.push({name,ok:!!ok});
 npcGroundInit();const c=npcGroundState.commanders.get(1),sit=npcGroundSituation(c);
 check('単独占領・複数占領の資格と必要隊数を頭へ渡す',sit.captureGroup===groundRuleSet().capture.group&&sit.units.every(u=>{const f=fleets.find(f=>f.id===u.id);return u.canHold===groundCanCapture(f)&&u.canPair===groundCaptureCounts(f);}));
 const cfg=op.npc[c.team],oldIntent=cfg.intent;
 check('intent未指定はseize、stylesの表も指揮官へ渡す',sit.goal.type==='seize'&&c.styles===window.WOS_DATA.npc.styles);
 check('軍ごとのintentのtype・zones・until・styleをsit.goalへ渡す',['seize','hold','delay','withdraw'].every(type=>{
  cfg.intent={type,zones:['F','E'],until:300,style:'depth'};const g=npcGroundSituation(c).goal;
  return g.type===type&&g.zones.join(',')==='F,E'&&g.until===300&&g.style==='depth';
 }));
 if(oldIntent===undefined)delete cfg.intent;else cfg.intent=oldIntent;
 check('本営・目標・初期所有・影響半径をkmで渡す',sit.zones.find(z=>z.id===op.groundHQ[0]).goal&&sit.zones.find(z=>z.id===op.groundHQ[0]).base==='foe'&&sit.zones.find(z=>z.id==='F').base==='own'&&sit.zones.find(z=>z.id==='A').known==='foe'&&sit.zones.find(z=>z.id==='A').r===groundData().sites.find(s=>s.id==='A').radiusKm);
 const hidden=sit.zones.find(z=>z.id==='A');check('見えていない他軍の拠点はowner:null',!hidden.seen&&hidden.owner===null);
 const red=fleets.find(f=>f.team===1&&f.groundKind==='vehicle'),blue=fleets.find(f=>f.team===0&&f.groundKind==='vehicle'),full=red.hpPool;
 red.hpPool=full/2;check('兵科の重み×残存耐久',Math.abs(npcGroundPower(red)-1)<1e-8);red.hpPool=full;
 const flags=['groundRout','groundRecover','embarked','groundAirState','groundBuilding','groundUnloading','locked'];
 check('敗走・再集結・搭乗・帰投・架橋・上陸は命令不可',flags.every(key=>{const old=red[key];red[key]=true;const blocked=!npcGroundFree(red);red[key]=old;return blocked;}));
 // 既知の接触を固定し、見えない相手の兵科・位置・耐久を替えても記録値を使う。
 const oldContact=blue.groundContacts[1],oldVisible=blue.groundVisible[1],oldPos=blue.pos.clone(),oldHp=blue.hpPool,oldKind=blue.groundKind;
 blue.groundContacts[1]={pos:groundPoint(14,20),at:gameSec-12,power:.75,role:'shock',kind:'vehicle'};
 blue.groundVisible[1]=false;blue.pos.copy(groundPoint(5,10));blue.hpPool=1;blue.groundKind='infantry';
 const contact=npcGroundSituation(c).contacts.find(e=>e.id===blue.id);
 check('視界外は記録した兵科・位置・力・経過秒を渡す',contact.armor&&contact.x===14&&contact.z===20&&contact.power===.75&&contact.age===12);
 blue.pos.copy(oldPos);blue.hpPool=oldHp;blue.groundKind=oldKind;blue.groundContacts[1]=oldContact;blue.groundVisible[1]=oldVisible;
 const savedNet=groundSupplyNet;
 const fakeSites=groundSites.slice(0,3),nodes=[0,1,2].map(x=>({x:x*3,y:0,edges:[]})),edges=[{a:0,b:1,open:true},{a:1,b:2,open:false}];
 edges.forEach((e,i)=>{nodes[e.a].edges.push(i);nodes[e.b].edges.push(i);});groundSupplyNet={nodes,edges,sites:new Map(fakeSites.map((s,i)=>[s,i]))};
 const links=npcGroundLinks();check('道路長・閉鎖・他拠点で探索を止める',links.length===2&&links.every(l=>l.len===3)&&links.some(l=>l.open===false)&&!links.some(l=>[l.a,l.b].includes(fakeSites[0].id)&&[l.a,l.b].includes(fakeSites[2].id)));
 edges[1].open=true;check('開通した道路の状態を再構築する',npcGroundLinks().every(l=>l.open));groundSupplyNet=savedNet;
 const point=npcGroundPassPoint(red,12,3);check('海の中の目的地は通れる近傍へ補正',point&&groundPass(groundMapX(point.x),groundMapY(point.z),groundMoveKind(red)));
 const air=fleets.find(f=>f.team===1&&f.groundKind==='fighter'),band=air.band,p=npcGroundPassPoint(air,35,26);check('航空機の高度段を変えない',p.y===air.pos.y&&air.band===band);
 const original=order;let issued=0;order=(...args)=>{issued++;original(...args);};
 const u=sit.units.find(u=>u.id===red.id),plan={tasks:[{type:'hold',zone:'E',from:'F',units:[{id:red.id,as:'main'}]}]};
 npcGroundApply(c,sit,plan);const first=issued;npcGroundApply(c,sit,plan);check('同じ目的地へ命令を出し直さない',first===1&&issued===1);
 red.order=null;red.pos.copy(groundPoint(26,27));npcGroundApply(c,sit,plan);check('命令なしで1km以上離れた隊には再発令',issued===2);order=original;
 return rows;
}
// 実際の地上ステップで退避点まで歩かせる。頭の再判断と敵の攻撃は混ぜない。
function retireCases(){
 const rows=[],check=(name,ok)=>rows.push({name,ok:!!ok});
 const red=fleets.find(f=>f.team===1&&f.groundKind==='infantry'),blue=fleets.find(f=>f.team===0&&f.groundKind==='infantry');
 blue.pos.copy(groundPoint(7,29));blue.order=null;blue.stance='evade';fleets=[red,blue];
 red.pos.copy(groundPoint(33,29));red.order=null;red.groundSupply=red.groundMorale=groundSupplyRules().max;
 npcGroundInit();const c=npcGroundState.commanders.get(1);c.nextThink=Infinity;
 const sit=npcGroundSituation(c),target=sit.zones.find(z=>z.id==='E');
 const k={key:'retire:E',type:'retire',stage:'wait',zone:'E',from:null,units:[{id:red.id,as:'main'}]};
 const start=red.pos.clone();npcGroundApply(c,sit,{tasks:[k]});
 const dest=red.order?.dest?.clone();
 check('retireは指定拠点へ通常の移動命令を出す',red.order?.type==='move'&&dest?.distanceTo(groundPoint(target.x,target.z))<.001);
 const limit=(red.order?.path?.cost||0)*groundDimensions().data.meta.cellKm*GROUND_SCALE/red.speed+60;
 for(let i=0;i<Math.ceil(limit/.05)&&red.order;i++)step(.05);
 check('retireの隊は実地上ステップで拠点まで移動して止まる',dest&&red.pos.distanceTo(start)>GROUND_SCALE&&red.pos.distanceTo(dest)<.001&&!red.order);
 const at=red.pos.clone();npcGroundApply(c,npcGroundSituation(c),{tasks:[k]});for(let i=0;i<100;i++)step(.05);
 check('退避点へ着いたretireは待機し道路係にもならない',!red.order&&red.pos.distanceTo(at)<.001&&npcGroundRoadOrders(c,sit,{tasks:[k]}).size===0);
 return rows;
}
function logisticsCases(){
 const rows=[],check=(name,ok)=>rows.push({name,ok:!!ok});
 const red=fleets.find(f=>f.team===1&&f.groundKind==='vehicle'),other=fleets.find(f=>f.team===1&&f.groundKind==='infantry');
 fleets=[red,other];
 const site=(id,x,owner)=>({id,x,y:29,pos:groundPoint(x,29),radiusKm:1,captureRadius:GROUND_SCALE,owner,contested:false});
 groundSites=[site('H',7,1),site('T',17,1),site('X',25,0)];op={...op,groundHQ:{0:'X',1:'H'}};
 const nodes=[7,9,11,13,15,17,25].map(x=>({x,y:29,edges:[],rates:[0,0]}));
 const edges=nodes.slice(1).map((n,i)=>({a:i,b:i+1,path:[[nodes[i].x,29],[n.x,29]],x:(nodes[i].x+n.x)/2,y:29,open:true,owner:i===0?1:null,progress:[0,0],rates:[0,i===0?1:0]}));
 edges.forEach((e,i)=>{nodes[e.a].edges.push(i);nodes[e.b].edges.push(i);});
 groundSupplyNet={nodes,edges,sites:new Map(groundSites.map((s,i)=>[s,[0,5,6][i]])),revision:0,key:'logistics-test'};
 npcGroundInit();const c=npcGroundState.commanders.get(1),sit=npcGroundSituation(c);sit.contacts=[];
 const task=(type,stage,zone,units,from=null)=>({key:type+':'+zone,type,stage,zone,from,units:units.map(f=>({id:f.id,as:'main'}))});
 red.pos.copy(groundPoint(8,27));other.pos.copy(groundPoint(16,29));
 const hold=task('hold','wait','H',[red]),reserve=task('reserve','wait','H',[other]),plan={tasks:[hold,reserve]};
 let road=npcGroundRoadOrders(c,sit,plan);
 check('安全な守備・予備から道路係は1隊、未占領区間を本営側から選ぶ',road.size===1&&road.has(red.id)&&groundMapX(road.get(red.id).x)===10);
 red.pos.copy(road.get(red.id));const seconds=groundRoadCaptureSeconds(edges[1]);
 groundSupplyRoadCapture(seconds-.1);road=npcGroundRoadOrders(c,sit,plan);
 check('中立の占領秒数までは中点で止まる',groundMapX(road.get(red.id).x)===10&&edges[1].owner!==1);
 groundSupplyRoadCapture(.1);road=npcGroundRoadOrders(c,sit,plan);
 check('占領完了後に次の区間へ進む',edges[1].owner===1&&groundMapX(road.get(red.id).x)===12);
 sit.contacts=[{id:'visible',age:0}];check('敵が見えたら道路係を中断する',npcGroundRoadOrders(c,sit,plan).size===0);sit.contacts=[];
 hold.stage='defend';reserve.type='refit';check('脅威のある守備や再編から道路係を取らない',npcGroundRoadOrders(c,sit,plan).size===0);
 hold.stage='wait';reserve.type='reserve';red.pos.copy(groundPoint(8,27));road=npcGroundRoadOrders(c,sit,plan);
 edges.forEach(e=>e.owner=1);road=npcGroundRoadOrders(c,sit,plan);
 check('道路が全部自軍になれば元の位置へ戻る',road.get(red.id)?.distanceTo(groundPoint(8,27))<1e-8);
 npcGroundState.roadWork.clear();edges[2].owner=null;edges[3].owner=null;
 const seize=task('seize','advance','T',[red,other],'H');road=npcGroundRoadOrders(c,sit,{tasks:[seize]});
 check('主攻の先頭を止めず最後尾の地上隊だけが取る',road.size===1&&road.has(red.id)&&!road.has(other.id));
 check('主攻の地上隊が1隊なら先頭を道路で止めない',npcGroundRoadOrders(c,sit,{tasks:[task('seize','advance','T',[red],'H')]}).size===0);
 edges[2].open=false;edges[3].open=false;check('閉じた道路へ占領命令を出さない',npcGroundRoadOrders(c,sit,{tasks:[seize]}).size===0);
 // 供給円の縁と道路帯を横切る経路。実際のgroundSupplyAtで結果を確かめる。
 edges.forEach(e=>{e.owner=1;e.open=true;e.rates=[0,0];});red.pos.copy(groundPoint(20,29));
 let p=npcGroundRefitEntry(red,[red.pos,groundPoint(7,29)]);
 check('再編は本営の中心でなく補給円の手前の縁に止まる',p&&Math.abs(groundMapX(p.x)-8)<.001&&groundSupplyAt({team:1,pos:p}).rate>0);
 edges[3].rates[1]=.5;red.pos.copy(groundPoint(14,26));p=npcGroundRefitEntry(red,[red.pos,groundPoint(14,32),groundPoint(7,29)]);
 check('再編経路が最初に交差する補給道路帯を選ぶ',p&&Math.abs(groundMapY(p.z)-(29-groundRuleSet().capture.roadWidthKm/2))<.001&&groundSupplyAt({team:1,pos:p}).rate>0);
 edges[3].rates[1]=0;p=npcGroundRefitEntry(red,[red.pos,groundPoint(14,32),groundPoint(7,29)]);
 check('未補給の自軍道路は再編先にしない',p&&groundMapX(p.x)<8.1);
 red.pos.copy(groundPoint(7.5,29));p=npcGroundRefitEntry(red,[red.pos,groundPoint(7,29)]);
 check('すでに補給範囲内ならその場で再編する',p?.equals(red.pos));
 return rows;
}
// 平坦な固定場面。実際の命令・経路・斉射を使い、頭の再割当てから切り離す。
function tacticsCases(){
 const rows=[],check=(name,ok)=>rows.push({name,ok:!!ok}),near=(a,b)=>Math.abs(a-b)<1e-7;
 op={...op,groundHQ:null,npc:{0:{doctrine:'earth',level:'standard'},1:{doctrine:'mars',level:'standard'}}};
 groundHeight=()=>0;groundHeightCacheReset();groundForests=[];groundBuildings=[];groundPass=()=>true;groundSupplyNet=null;
 groundSites=[{id:'H',x:6,y:29,pos:groundPoint(6,29),radiusKm:2,captureRadius:GROUND_SCALE*.3,owner:1},
  {id:'T',x:18,y:29,pos:groundPoint(18,29),radiusKm:2,captureRadius:GROUND_SCALE*.3,owner:null}];
 const unit=(team,kind,x,y=29,band='ground')=>{
  const f=makeFleet(team,{...groundUnitSpec(op.quick[0]),groundKind:kind,n:1,band,name:kind});f.pos.copy(groundPoint(x,y));f.band=band;f.pos.y=groundUnitHeight(f);
  f.groundVisible=[true,true];f.groundContacts=[];f.groundMorale=f.groundSupply=100;f.groundShotT=1000;return f;
 };
 const tank=unit(1,'vehicle',8),inf=unit(1,'infantry',8,30),heavy=unit(1,'heavyInfantry',8,28),air=unit(1,'attack',8,29,'low');
 const trucks=['apc','engineer','supply'].map((kind,i)=>unit(1,kind,7,28+i)),enemy=unit(0,'infantry',18),enemy2=unit(0,'vehicle',19);
 fleets=[tank,inf,heavy,air,...trucks,enemy,enemy2];npcGroundInit();const c=npcGroundState.commanders.get(1);
 const withoutBlock=c=>{c.D={...c.D,layers:{...c.D.layers,block:{...c.D.layers.block,share:0}}};};
 withoutBlock(c);
 const sit=npcGroundSituation(c),task=(type,stage,group)=>({key:type+':T',type,stage,zone:'T',from:'H',units:group.map(f=>({id:f.id,as:'main'}))});
 const advance=task('seize','advance',[tank,inf,heavy]);
 const destinations=advance.units.map((x,i)=>npcGroundDestination(c,sit,advance,x,i,3));
 check('前進は手前r+1kmを中心に横1.5km間隔、全隊が影響円外',destinations.every(p=>near(groundMapX(p.x),15)&&groundDistanceTo({pos:p},groundSites[1])>2*GROUND_SCALE)&&near(destinations[0].distanceTo(destinations[1])/GROUND_SCALE,1.5)&&near(destinations[1].distanceTo(destinations[2])/GROUND_SCALE,1.5));
 const [apc,...support]=trucks,escort={id:apc.id,as:'escort'};
 const escorted={...advance,units:[...advance.units,escort]};
 const escortPoint=npcGroundDestination(c,sit,escorted,escort,3,4);
 check('随伴の輸送車は最寄りの主力の現在地から0.4km後ろへ進み、主力の隊形を広げない',
   near(groundMapX(escortPoint.x),7.6)&&near(groundMapY(escortPoint.z),28)&&
   npcGroundDestination(c,sit,escorted,escorted.units[0],0,4).equals(destinations[0]));
 npcGroundApply(c,sit,{tasks:[escorted]});
 const firstEscort=apc.order;
 const moved={...sit,units:sit.units.map(u=>u.id===heavy.id?{...u,x:u.x+.2}:u)};
 npcGroundApply(c,moved,{tasks:[escorted]});
 check('前進の随伴は主力の移動を追い、速度同期で減速しない',apc.order!==firstEscort&&near(groundMapX(apc.order.dest.x),7.8)&&apc.syncSpeed==null);
 const threatened={...sit,contacts:[{x:8,z:29,age:0}]};
 const behindEnemy=npcGroundDestination(c,threatened,escorted,escort,3,4);
 check('敵が見えているときは最寄り主力の敵と反対側へ付く',near(groundMapX(behindEnemy.x),8)&&near(groundMapY(behindEnemy.z),27.6));
 const diagonal={...sit,zones:sit.zones.map(z=>z.id==='H'?{...z,x:10,z:21}:z)},dp=npcGroundDestination(c,diagonal,advance,advance.units[1],1,3);
 check('斜めの前進もfromから目標への向きで手前に置く',near(groundMapX(dp.x),18-3/Math.sqrt(2))&&near(groundMapY(dp.z),29-3/Math.sqrt(2)));
 groundPass=(x,y)=>x>=17.5;const corrected=npcGroundDestination(c,sit,advance,advance.units[1],1,3);check('通行補正でも前進先を影響円内へ入れない',corrected&&groundMapX(corrected.x)>=17.5&&groundDistanceTo({pos:corrected},groundSites[1])>2*GROUND_SCALE);groundPass=()=>true;
 const fix=task('fix','pin',[heavy]),fp=npcGroundDestination(c,sit,fix,fix.units[0],0,1);
 check('助攻は拘束でも直射射程の8割で止まる',near(groundMapX(fp.x),18-groundFireRanges(heavy).direct/GROUND_SCALE*.8));
 let calls=0;const original=order;order=(...args)=>{calls++;return original(...args);};
 const assault=task('seize','assault',[tank,inf,heavy,...support]);assault.units.push(escort);npcGroundApply(c,sit,{tasks:[assault]});
 check('突入では占拠担当と随伴の輸送車を含む武装全隊が最寄りの敵を攻撃', [tank,inf,heavy,apc].every(f=>f.order?.type==='attack'&&f.order.target===enemy));
 check('工兵・補給は突入でも攻撃の位置に残る',support.every(f=>f.order?.type==='move'&&near(groundMapX(f.order.dest.x),15)));
 const first=calls;enemy2.pos.copy(groundPoint(16,29));npcGroundApply(c,sit,{tasks:[assault]});
 check('より近い敵が来ても生存・可視の攻撃命令を出し直さない',calls===first&&tank.order.target===enemy);
 enemy.groundVisible[1]=false;npcGroundApply(c,sit,{tasks:[assault]});check('見失った攻撃先から次の見える敵へ切り替える',tank.order.target===enemy2&&inf.order.target===enemy2);
 enemy2.alive=false;enemy.groundVisible[1]=true;npcGroundApply(c,sit,{tasks:[assault]});check('死亡した攻撃先は選ばない',tank.order.target===enemy);
 enemy.groundVisible[1]=false;npcGroundApply(c,sit,{tasks:[assault]});
 check('敵が見えなければ占拠隊は占拠円、ほかの武装隊は1km以内へ分散',inf.order?.type==='move'&&groundDistanceTo({pos:inf.order.dest},groundSites[1])<groundSites[1].captureRadius&&[tank,heavy].every(f=>f.order?.type==='move'&&groundDistanceTo({pos:f.order.dest},groundSites[1])<=GROUND_SCALE)&&!tank.order.dest.equals(heavy.order.dest));
 enemy.alive=true;enemy.groundVisible[1]=true;enemy.pos.copy(groundPoint(20.9,29));npcGroundApply(c,sit,{tasks:[assault]});
 check('攻撃候補は影響半径rの1.5倍までを含む',tank.order.target===enemy);
 enemy.pos.copy(groundPoint(21.01,29));tank.order=inf.order=heavy.order=null;npcGroundApply(c,sit,{tasks:[assault]});check('rの1.5倍の外にいる敵は新しい攻撃先にしない',tank.order?.type==='move');
 // 守備の配置、射程、視界と追撃境界。
 const hold=task('hold','wait',[inf,tank,heavy]);npcGroundApply(c,sit,{tasks:[hold]});
 const homes=[inf,tank,heavy].map(f=>f.order.dest.clone());
 check('守備の占拠隊は占拠円、ほかは異なる位置で中心1km以内',groundDistanceTo({pos:homes[0]},groundSites[1])<groundSites[1].captureRadius&&homes.slice(1).every(pos=>groundDistanceTo({pos},groundSites[1])<=GROUND_SCALE+1e-7)&&!homes[1].equals(homes[2]));
 [inf,tank,heavy].forEach((f,i)=>{f.pos.copy(homes[i]);});enemy.pos.copy(groundPoint(18.9,29));hold.stage='defend';npcGroundApply(c,sit,{tasks:[hold]});
 check('脅威時は占拠隊も直射射程の1.5倍以内の可視敵を攻撃',inf.order?.target===enemy&&tank.order?.target===enemy);
 const repeated=calls;npcGroundApply(c,sit,{tasks:[hold]});check('守備の攻撃命令も同じ敵へ出し直さない',calls===repeated);
 enemy.groundVisible[1]=false;npcGroundHoldStep();check('思考間隔を待たず見失った敵から元の守備位置へ戻す',inf.order?.type==='move'&&inf.order.dest.equals(homes[0])&&tank.order.dest.equals(homes[1]));
 enemy.groundVisible[1]=true;enemy.pos.copy(groundPoint(19.21,29));npcGroundApply(c,sit,{tasks:[hold]});check('歩兵の直射射程1.5倍の外へは攻撃命令を出さない',inf.order?.type==='move');
 enemy.pos.copy(groundPoint(19.9,29));npcGroundApply(c,sit,{tasks:[hold]});tank.order.path={points:[tank.pos.clone(),groundPoint(21,29),enemy.pos.clone()]};
 check('敵が円内でも、円外を通る追撃経路は進まない',!npcGroundHoldChase(tank,enemy));
 tank.order.path={points:[tank.pos.clone(),enemy.pos.clone()]};check('円内だけを通る追撃経路は使える',npcGroundHoldChase(tank,enemy));
 enemy.pos.copy(groundPoint(20.01,29));check('敵が影響円から出た瞬間に追撃を止める',!npcGroundHoldChase(tank,enemy));npcGroundHoldStep();check('円外の敵は射程内なら攻撃を保ち、追撃はしない',tank.order?.type==='attack'&&!npcGroundHoldChase(tank,enemy));enemy.pos.copy(groundPoint(25,29));npcGroundHoldStep();check('交戦範囲を離れた敵から元の守備位置へ戻る',tank.order?.type==='move'&&tank.order.dest.equals(homes[1]));
 enemy.pos.copy(groundPoint(20.1,29));npcGroundApply(c,sit,{tasks:[hold]});check('円外の敵も直射射程1.5倍以内なら攻撃命令を出す',heavy.order?.target===enemy&&!npcGroundHoldChase(heavy,enemy));
 hold.stage='wait';npcGroundApply(c,sit,{tasks:[hold]});check('脅威のないwaitでは攻撃命令を出さない',tank.order?.type==='move');
 // 単独占領できる主力がいない突入では、混成の主力全隊を小さな占領円へ入れる。
 for(const type of ['seize','cut']){
  const pair=task(type,'assault',[tank,heavy,...trucks]);pair.units.push({id:inf.id,as:'support'});
  const points=pair.units.slice(0,-1).map((x,i)=>npcGroundDestination(c,sit,pair,x,i,pair.units.length));
  check(type+' の戦車・重歩兵・非武装支援の主力は占領円内へ',points.every(p=>p&&groundDistanceTo({pos:p},groundSites[1])<groundSites[1].captureRadius));
  groundPass=(x,y)=>y>=29;
  const corrected=pair.units.slice(0,-1).map((x,i)=>npcGroundDestination(c,sit,pair,x,i,pair.units.length));
  check(type+' の通行補正も占領円内に保つ',corrected.every(p=>p&&groundDistanceTo({pos:p},groundSites[1])<=groundSites[1].captureRadius));
  groundPass=()=>true;
 }
 // syncSpeedは既存の実移動でも使う。航空・別任務を含めない。
 advance.units.push({id:air.id,as:'main'});tank.speed=4;inf.speed=2;heavy.speed=3;air.speed=8;
 npcGroundApply(c,sit,{tasks:[advance]});check('前進中の同任務地上隊は最も遅い速度、航空は同期しない',[tank,inf,heavy].every(f=>f.syncSpeed===2)&&air.syncSpeed==null);
 op={...op,groundHQ:{1:'H'}};inf.groundSupply=0;
 npcGroundApply(c,sit,{tasks:[advance]});check('補給による減速も含めて実速度を同期する',near(speedOf(tank),speedOf(inf))&&near(speedOf(heavy),speedOf(inf)));op={...op,groundHQ:null};
 npcGroundApply(c,sit,{tasks:[advance]});check('前進の再判断で同期速度を累積減速しない',tank.syncSpeed===2);
 const start=tank.pos.clone();groundFollow(tank,.1);check('実経路の移動もsyncSpeedで進む',near(tank.pos.distanceTo(start),.2));
 npcGroundApply(c,sit,{tasks:[assault]});check('前進を終えたらsyncSpeedを消す',[tank,inf,heavy].every(f=>f.syncSpeed===null));
 npcGroundApply(c,sit,{tasks:[advance]});npcGroundApply(c,sit,{tasks:[]});check('任務を外れた隊のsyncSpeedを消す',[tank,inf,heavy].every(f=>f.syncSpeed===null));
 npcGroundApply(c,sit,{tasks:[advance]});npcGroundReset();check('再初期化でも以前のsyncSpeedを消す',tank.syncSpeed===null);
 order=original;
 // 火力支援は両軍、単独目標、射程、装填、味方巻き込み、通常ステップの別経路を確認。
 for(const team of [0,1])for(const kind of ['artillery','guidedRocket']){
  const gun=unit(team,kind,5),main=unit(team,'vehicle',10),foe=unit(1-team,'infantry',18),friend=unit(team,'infantry',8,33);
  fleets=[gun,main,foe,friend];npcGroundInit();const commander=npcGroundState.commanders.get(team),s=npcGroundSituation(commander);
  const k=task('seize','advance',[main]);k.units.push({id:gun.id,as:'support'});
  const resetShot=()=>{groundVolleyCancel(gun);groundStrikes=[];gun.groundStrikeCooldown=0;};
  npcGroundApply(commander,s,{tasks:[k]});check(team+'軍 '+kind+' は目標円内の単独可視敵へ斉射',groundStrikes.length===1&&groundStrikes[0].source===gun&&groundStrikes[0].aim.x===foe.pos.x);
  const count=groundStrikes.length;npcGroundSupportFire(commander,k,s.zones.find(z=>z.id==='T'));check(team+'軍 '+kind+' は装填・斉射中に重ね撃ちしない',groundStrikes.length===count);
  resetShot();gun.groundStrikeCooldown=1;npcGroundSupportFire(commander,k,s.zones.find(z=>z.id==='T'));check(team+'軍 '+kind+' は装填中なら斉射なしでも撃たない',groundStrikes.length===0);gun.groundStrikeCooldown=0;friend.pos.copy(foe.pos);npcGroundSupportFire(commander,k,s.zones.find(z=>z.id==='T'));check(team+'軍 '+kind+' は味方のいる着弾円を撃たない',groundStrikes.length===0);
  friend.pos.copy(groundPoint(8,33));foe.groundVisible[team]=false;foe.pos.copy(groundPoint(17,29));npcGroundSupportFire(commander,k,s.zones.find(z=>z.id==='T'));check(team+'軍 '+kind+' は敵を見失うと拠点中心へ地点砲撃',groundStrikes.length===1&&near(groundMapX(groundStrikes[0].aim.x),18)&&!gun.groundVolley?.ledger.target);
  resetShot();friend.pos.copy(groundSites[1].pos);npcGroundSupportFire(commander,k,s.zones.find(z=>z.id==='T'));check(team+'軍 '+kind+' は味方が入った拠点中心を撃たない',groundStrikes.length===0);friend.pos.copy(groundPoint(8,33));
  resetShot();foe.groundVisible[team]=true;foe.pos.copy(groundPoint(14,29));npcGroundSupportFire(commander,k,s.zones.find(z=>z.id==='T'));check(team+'軍 '+kind+' は任務外で主攻から3km超の敵へ照準しない',groundStrikes.length===1&&near(groundMapX(groundStrikes[0].aim.x),18));
  resetShot();foe.pos.copy(groundPoint(13,29));npcGroundSupportFire(commander,k,s.zones.find(z=>z.id==='T'));check(team+'軍 '+kind+' は目標円外でも主攻から3km以内を撃つ',groundStrikes.length===1&&near(groundMapX(groundStrikes[0].aim.x),13));
  resetShot();gun.pos.copy(foe.pos).add(new THREE.Vector3(-groundStrikeRange(gun).max-.01,0,0));npcGroundSupportFire(commander,k,s.zones.find(z=>z.id==='T'));check(team+'軍 '+kind+' は射程外を撃たない',groundStrikes.length===0);
 }
 {
 const batteries=['artillery','guidedRocket'].map(kind=>unit(1,kind,5));
 const footKinds=['infantry','heavyInfantry','commando'],feet=footKinds.map((kind,i)=>unit(1,kind,10+i));
 const armor=Array.from({length:5},()=>unit(1,'vehicle',11)),mech=unit(1,'mechanicalAssault',11);
 const excluded=['was','apc','scout','engineer','supply'].map(kind=>unit(1,kind,8));
 const contact=unit(0,'vehicle',17);contact.groundPlatoons=4;
 fleets=[...batteries,...feet,...armor,mech,...excluded,contact];
 npcGroundInit();
 const layered=npcGroundState.commanders.get(1),config=layered.D.layers;
 withoutBlock(layered);
 const assignment=task('seize','advance',[...armor.slice().reverse(),mech,...feet,...batteries,...excluded]);
 const layers=npcGroundLayers(layered,assignment);
 check('兵科ごとの層と、ID順に四捨五入して第一層へ出す戦車を決める',
   feet.every(f=>layers.get(f.id)===1)&&layers.get(armor[0].id)===1&&armor.slice(1).every(f=>layers.get(f.id)===2)&&
   layers.get(mech.id)===2&&batteries.every(f=>layers.get(f.id)===3)&&excluded.every(f=>!layers.has(f.id)));
 check('戦車4隊の1割は四捨五入で0隊',npcGroundLayers(layered,task('seize','advance',armor.slice(1))).get(armor[1].id)===2);
 const [gunOpening]=batteries,[first,,leader]=feet,follower=armor[1];
 fleets=[gunOpening,first,leader,follower,contact];contact.groundVisible[1]=false;
 const field=npcGroundSituation(layered),k=task('seize','advance',[first,leader,follower]);
 k.units.push({id:gunOpening.id,as:'support'});k.since=gameSec;
 const plan={tasks:[k]},apply=()=>npcGroundApply(layered,field,plan);
 const destinationsFor=stage=>k.units.slice(0,3).map((x,i)=>npcGroundDestination(layered,field,{...k,stage},x,i,k.units.length));
 const assembly=destinationsFor('assemble'),approach=destinationsFor('advance');
 const lines=[first,leader,follower];
 groundStrikes=[];
 check('目標付近に隊がいても斉射前の突入を止める',!field.canAssault(k,k.since));
 for(let i=1;i<config.shotsToGo;i++){
   gunOpening.groundStrikeCooldown=0;apply();
   check('開始'+i+'斉射目は第一・第二層を集結位置に留める',groundStrikes.length===i&&lines.every((f,j)=>f.order?.dest.equals(assembly[j])));
 }
 apply();
 check('装填中も集結を続け、斉射を数え増ししない',groundStrikes.length===config.shotsToGo-1&&first.order?.dest.equals(assembly[0]));
 gunOpening.groundStrikeCooldown=0;apply();
 check('指定回の斉射を始めると第一層が前進し、突入判定を再開する',
   groundStrikes.length===config.shotsToGo&&first.order?.dest.equals(approach[0])&&field.canAssault(k,k.since));
 check('接敵前の第二層は目標に最も近い第一層から4km後ろへ進む',
   near(groundMapX(follower.order.dest.x),groundMapX(leader.pos.x)-config.trailKm)&&near(groundMapY(follower.order.dest.z),groundMapY(leader.pos.z)));
 contact.pos.copy(groundPoint(12.1,29));contact.groundVisible[1]=true;
 const followerHeadsTo=pos=>follower.order?.type==='move'&&groundDistanceTo({pos:follower.order.dest},{pos})<1e-7;
 apply();check('第一層が可視敵を射程に入れると第二層はその重心へ向かう',followerHeadsTo(contact.pos));
 follower.pos.copy(follower.order.dest);apply();
 const siteAssault=destinationsFor('assault')[2];
 check('目標拠点から遠い敵の重心に着くと第二層は拠点の突入先へ向かう',followerHeadsTo(siteAssault));
 contact.groundVisible[1]=false;
 apply();check('敵を見失っても同じ任務で第二層の追随を再開しない',followerHeadsTo(siteAssault));
 k.stage='assault';gunOpening.groundStrikeCooldown=0;apply();
 check('突入に移っても拠点への砲撃を続ける',groundStrikes.length===config.shotsToGo+1);
 k.stage='advance';apply(); // 同じ任務へ集まり直しても接敵の記録を維持する。
 npcGroundApply(layered,field,{tasks:[]});k.units.pop();apply();
 check('砲兵が付かない任務の第一層はすぐ進む',first.order?.dest.equals(destinationsFor('advance')[0]));
 npcGroundApply(layered,field,{tasks:[]});k.units.push({id:gunOpening.id,as:'support'});
 const gunPost=gunOpening.pos.clone(),targetPoint=groundSites[1].pos;
 gunOpening.pos.copy(targetPoint).add(new THREE.Vector3(-groundStrikeRange(gunOpening).max-1,0,0));apply();
 check('全砲兵が射程外のときも第一層はすぐ進む',
   field.canAssault(k,k.since)&&near(first.order?.dest.x,approach[0].x));
 npcGroundApply(layered,field,{tasks:[]});
 gunOpening.pos.copy(gunPost);gunOpening.groundStrikeCooldown=config.goWait+10;k.since=gameSec;apply();
 gameSec+=config.goWait;apply();
 check('装填が終わらなくても待機上限で第一層は進む',first.order?.dest.equals(approach[0]));
 // 攻めの外では最初の地点を維持し、味方が離れたら残りを撃つ。
 contact.pos.copy(groundPoint(18,29));contact.groundVisible[1]=true;groundStrikes=[];
 const ordinary=()=>{gunOpening.groundStrikeCooldown=0;npcGroundApply(layered,field,{tasks:[]});};
 ordinary();const fixed=groundStrikes[0]?.aim.clone(),firstPost=first.pos.clone();
 contact.pos.copy(groundPoint(20,29));first.pos.copy(groundPoint(18,29));ordinary();
 check('ふだんの砲撃は味方が入った地点を撃たず、残りの斉射を保留する',groundStrikes.length===1&&gunOpening.npcGroundBurst?.left===config.burst-1);
 first.pos.copy(firstPost);
 for(let i=1;i<config.burst;i++)ordinary();
 check('ふだんの砲撃は最初の地点へ指定回数続ける',groundStrikes.length===config.burst&&fixed&&groundStrikes.every(s=>s.aim.equals(fixed)));
 ordinary();
 check('連続砲撃を終えると新しい敵の位置を選ぶ',groundStrikes.length===config.burst+1&&near(groundMapX(groundStrikes.at(-1).aim.x),20));
 }
 {
  const reserveTank=unit(1,'vehicle',8);
  reserveTank.groundPlatoons=3;reserveTank.bodies0=12;
  reserveTank.bodies=Array.from({length:12},(_,i)=>({alive:[0,3,9].includes(i)}));
  check('生存する体がいる小隊だけを数え、同じ小隊の複数の体は重複させない',npcGroundSupplyValue(reserveTank)===12);
  reserveTank.bodies.forEach(b=>{b.alive=false;});
  check('全小隊が失われた隊の補給値は0',npcGroundSupplyValue(reserveTank)===0);
  const line=unit(1,'heavyInfantry',15.6),armor=unit(1,'vehicle',10),mech=unit(1,'mechanicalAssault',10.5);
  const cluster=[unit(0,'heavyInfantry',15.8),unit(0,'heavyInfantry',16.2),unit(0,'infantry',17.4)];
  const isolated=unit(0,'infantry',14.5,31);isolated.groundPlatoons=2;
  const hidden=unit(0,'vehicle',15.5,30),airborne=unit(0,'attack',15.6,29,'low'),distant=unit(0,'vehicle',24);
  const group=[...cluster,isolated];
  [line,armor,mech,...cluster].forEach(f=>{f.groundPlatoons=1;});
  fleets=[line,armor,mech,...group,hidden,airborne,distant];npcGroundInit();
  const commander=npcGroundState.commanders.get(1),rules=commander.D.layers.form;
  withoutBlock(commander);
  const active=task('seize','advance',[line,armor,mech]),field=npcGroundSituation(commander);
  const apply=()=>npcGroundApply(commander,field,{tasks:[active]});
  const state=()=>npcGroundState.attacks.get(commander).get(active.key);
  const at=(f,x,y=29)=>f.order?.type==='move'&&near(groundMapX(f.order.dest.x),x)&&near(groundMapY(f.order.dest.z),y);
  [...group,hidden,airborne].forEach(f=>{f.groundVisible[1]=false;});
  apply();
  check('接敵前の戦車と機械化突撃兵は第一層の後ろを追随し、攻め方を決めない',
    !state().form&&[armor,mech].every(f=>at(f,15.6-commander.D.layers.trailKm)));
  [...group,airborne].forEach(f=>{f.groundVisible[1]=true;});
  apply();
  check('第一・第二層の補給値9対、可視かつ範囲内の地上敵6で、ちょうど1.5倍は包囲',
    [line,armor,mech].reduce((sum,f)=>sum+npcGroundSupplyValue(f),0)===9&&
    group.reduce((sum,f)=>sum+npcGroundSupplyValue(f),0)===6&&state().form==='envelop');
  const center=group.reduce((sum,f)=>sum+groundMapX(f.pos.x),0)/group.length;
  const flankY=29.5+state().block.side*commander.D.layers.block.flankKm;
  check('包囲では第二層がまず敵全体の重心から横の側面へ向かう',at(armor,center,flankY)&&at(mech,center,flankY));
  const splitOrder=armor.order;
  isolated.groundPlatoons=3;isolated.pos.copy(groundPoint(14.7,31));apply();
  check('初接敵後は補給値が変わっても判定を保持し、重心の1km未満の移動で命令を出し直さない',
    state().form==='envelop'&&armor.order===splitOrder);
  isolated.pos.copy(groundPoint(14.5,31));
  armor.pos.copy(armor.order.dest);apply();
  check('側面に着いた戦車はそこから重心へ向かう',at(armor,center,29.5)&&at(mech,center,flankY));
  armor.pos.copy(armor.order.dest).add(new THREE.Vector3(-rules.reachKm*GROUND_SCALE/2,0,0));
  active.stage='assault';apply();
  const clusterCenter=cluster.reduce((sum,f)=>sum+groundMapX(f.pos.x),0)/cluster.length;
  check('拠点近くで交戦中なら、重心に着いた戦車は連結した最大の塊の重心に向かう',
    at(armor,clusterCenter)&&at(mech,center,flankY));
  armor.pos.copy(armor.order.dest);apply();
  check('塊の重心に着いた隊は次の塊へ向かう',at(armor,14.5,31));
  group.forEach(f=>{f.groundVisible[1]=false;});apply();
  const assault=npcGroundDestination(commander,field,active,active.units[1],1,active.units.length);
  check('まとまりの敵を見失えば拠点の突入先へ向かう',armor.order?.type==='move'&&armor.order.dest.equals(assault));
  npcGroundApply(commander,field,{tasks:[]});
  group.forEach(f=>{f.groundVisible[1]=true;});active.stage='advance';apply();
  check('補給値9対7は1.5倍未満なので突破',state().form==='breakthrough');
  const tied=npcGroundClusters([cluster[0],isolated],rules.clusterKm);
  check('同じ隊数の塊なら補給値の大きい塊を先にする',tied[0][0]===isolated);
 }
 {
  const foot=Array.from({length:6},()=>unit(1,'infantry',8));
  const apcs=Array.from({length:4},()=>unit(1,'apc',8)),battery=unit(1,'artillery',5),armor=unit(1,'vehicle',9);
  const frontEnemy=unit(0,'vehicle',12.4),rearEnemy=unit(0,'infantry',24.4);
  frontEnemy.groundPlatoons=4;[...foot,armor].forEach(f=>{f.groundPlatoons=1;});
  frontEnemy.groundVisible[1]=rearEnemy.groundVisible[1]=false;
  fleets=[...foot,...apcs,battery,armor,frontEnemy,rearEnemy];npcGroundInit();
  let commander=npcGroundState.commanders.get(1);
  let field=npcGroundSituation(commander),active=task('seize','advance',[...foot,...apcs]);
  active.units.slice(6).forEach(x=>{x.as='escort';});
  const apply=()=>npcGroundApply(commander,field,{tasks:[active]});
  const state=()=>npcGroundState.attacks.get(commander).get(active.key);
  const zone=()=>field.zones.find(z=>z.id==='T');
  apply();
  check('歩兵6隊とAPC4隊の先回りはID順にAPC3隊、各1隊に搭乗を命じる',
    [...state().block.teams.keys()].join()===apcs.slice(0,3).map(f=>f.id).join()&&apcs.slice(0,3).every(f=>f.groundBoarder?.order.target===f)&&!apcs[3].groundBoarder);
  groundTransportStep(0);field=npcGroundSituation(commander);apply();
  const carrier=apcs[0],rider=carrier.groundPassenger;
  check('先回りAPCは側面の経由点を通り、目標の4km奥を目指す',
    rider&&carrier.order?.type==='move'&&near(groundMapX(carrier.order.dest.x),22)&&
    carrier.order.via?.length===1&&near(Math.abs(groundMapY(carrier.order.via[0].z)-29),commander.D.layers.block.flankKm));
  if(carrier.order?.dest)carrier.pos.copy(carrier.order.dest);
  apply();
  check('奥に着くと既存コマンドで降車し、歩兵を見張りに置く',rider&&!rider.embarked&&!carrier.groundPassenger&&npcGroundState.holds.get(rider.id)?.fixed);
  const watch=rider?.pos.clone();
  active.units.push({id:battery.id,as:'support'},{id:armor.id,as:'main'});
  rearEnemy.groundVisible[1]=frontEnemy.groundVisible[1]=true;
  const line=foot.find(f=>!f.embarked&&f!==rider);line.pos.copy(groundPoint(12.2,29));
  carrier.fireTarget=rearEnemy;
  const aims=npcGroundSupportAims(commander,active,zone());
  check('先回りが接敵すると、砲兵は正面より先に先回りの近くを狙う',aims.get(battery)?.target===rearEnemy);
  apply();armor.pos.copy(frontEnemy.pos);apply();
  const assault=npcGroundDestination(commander,field,{...active,stage:'assault'},active.units[6],6,active.units.length,null,true);
  check('突破の戦車が拠点を攻める段になると、降車済みAPCも突入位置へ向かう',
    state().form==='breakthrough'&&state().breakthrough.get(armor.id)?.phase==='site'&&assault&&
    carrier.order?.type==='move'&&groundDistanceTo({pos:carrier.order.dest},{pos:assault})<1e-7&&rider?.pos.equals(watch));
  const flankApc=unit(1,'apc',8),riding=unit(1,'infantry',8),fighting=unit(1,'heavyInfantry',12.2),enemy=unit(0,'infantry',12.4);
  enemy.groundPlatoons=1;enemy.groundVisible[1]=false;
  fleets=[flankApc,riding,fighting,enemy];npcGroundInit();commander=npcGroundState.commanders.get(1);
  field=npcGroundSituation(commander);active=task('seize','advance',[fighting,flankApc,riding]);
  apply();groundTransportStep(0);apply();
  if(flankApc.order?.dest)flankApc.pos.copy(flankApc.order.dest);
  apply();
  const watchPost=riding.pos.clone();
  enemy.groundVisible[1]=true;apply();
  const joinedFromBehind=near(groundMapX(flankApc.order?.dest.x),13.4);
  if(flankApc.order?.dest)flankApc.pos.copy(flankApc.order.dest);
  apply();
  check('包囲のAPCは歩兵を見張りに残し、敵の重心の1km後ろを経て重心に向かう',
    state().form==='envelop'&&!riding.embarked&&riding.pos.equals(watchPost)&&joinedFromBehind&&near(groundMapX(flankApc.order?.dest.x),12.4));
  const speeds=[1,2,6,4,3,1.5];
  const march=Array.from({length:6},(_,i)=>{const f=unit(1,'infantry',i===0?12:8);f.speed=speeds[i];return f;});
  const only=unit(1,'apc',8);
  fleets=[...march,only];npcGroundInit();commander=npcGroundState.commanders.get(1);
  field=npcGroundSituation(commander);active=task('seize','advance',fleets);active.since=gameSec;
  apply();
  const fast=march[2],lineFirst=march[0];
  check('APCが足りなければ第一層の素の速度が最大の隊を先回りに回す',
    [...state().block.teams.keys()].join()===[only.id,fast.id].join());
  check('代わりの歩兵が先頭の1km後方へ向かう間、第一層は集結地点で待つ',
    near(groundMapX(fast.order?.dest.x),11)&&near(groundMapX(lineFirst.order?.dest.x),6.5)&&!state().released&&!field.canAssault(active,active.since));
  if(fast.order?.dest)fast.pos.copy(fast.order.dest);
  apply();
  check('代わりの歩兵が所定位置に着いたら第一層は前進し、歩兵は接敵まで後方にいる',
    state().released&&near(groundMapX(lineFirst.order?.dest.x),15)&&state().block.teams.get(fast.id).phase==='stage');
 }
 // team 1の旧密集砲撃と自動交戦も安全判定を迂回しない。
 const gun=unit(1,'artillery',5),foe=unit(0,'infantry',18),second=unit(0,'vehicle',18.1),friend=unit(1,'infantry',18.2);
 fleets=[gun,foe,second,friend];npcGroundInit();for(const commander of npcGroundState.commanders.values())commander.nextThink=Infinity;
 groundStrikes=[];gun.groundShotT=0;groundStep(.05);check('通常ステップの密集砲撃・自動間接射撃が味方付近へ迂回発射しない',groundStrikes.length===0);
 const guard=unit(1,'infantry',19.5),runner=unit(0,'infantry',20.5);runner.stance='evade';fleets=[guard,runner];npcGroundInit();
 const defense=task('hold','defend',[guard]);npcGroundApply(npcGroundState.commanders.get(1),npcGroundSituation(npcGroundState.commanders.get(1)),{tasks:[defense]});
 for(const commander of npcGroundState.commanders.values())commander.nextThink=Infinity;
 const post=guard.pos.clone();for(let i=0;i<10;i++)groundStep(.05);
 check('実地上ステップも円外の敵を追わず守備位置を維持する',guard.order?.type==='attack'&&guard.order.target===runner&&guard.pos.equals(post));

 {
  const site=(id,x,y,owner)=>({id,x,y,owner,pos:groundPoint(x,y),radiusKm:2,captureRadius:.3*GROUND_SCALE});
  groundSites=[site('H',6,29,1),site('T',18,28,1),site('N',18,30,1),site('E',26,29,0)];
  op={...op,groundHQ:{1:'H',0:'E'}};
  const home=unit(1,'vehicle',6),mid=unit(1,'vehicle',13),was=unit(1,'was',13,30),rear=unit(1,'artillery',9);
  const offensive=unit(1,'vehicle',10),foot=[6,3,2,5,1,4].map(speed=>{const f=unit(1,'infantry',18,28);f.speed=speed;f.groundPlatoons=1;return f;});
  const intruder=unit(0,'infantry',14),tankEnemy=unit(0,'vehicle',14);
  intruder.groundPlatoons=tankEnemy.groundPlatoons=1;
  intruder.groundVisible[1]=tankEnemy.groundVisible[1]=false;
  fleets=[home,mid,was,rear,offensive,...foot,intruder,tankEnemy];npcGroundInit();
  const d=npcGroundState.commanders.get(1),rules=d.styles.mobile.defense;
  const field=npcGroundSituation(d);
  field.links=[{a:'H',b:'T'},{a:'T',b:'E'},{a:'N',b:'E'}];
  const hold=task('hold','wait',foot),base={...task('hold','wait',[home]),key:'hold:H',zone:'H'};
  const reserve=task('reserve','wait',[mid,was,rear]),fix={...task('fix','advance',[offensive]),key:'fix:E',zone:'E'};
  const plan={posture:'defend',tasks:[base,hold,reserve,fix]},apply=()=>npcGroundApply(d,field,plan);
  const heads=(f,x,y)=>f.order?.type==='move'&&near(groundMapX(f.order.dest.x),x)&&(y===undefined||near(groundMapY(f.order.dest.z),y));
  const mode=f=>npcGroundState.modes.get(f.id);
  d.style='firm';apply();
  const baseOrder=home.order,fixOrder=offensive.order,guards=foot.map(f=>f.order);
  const standardReserve=[mid,rear].map(f=>npcGroundState.last.get(f.id)?.clone());
  const ordinaryReserve=()=>[mid,rear].every((f,i)=>{
    const pos=npcGroundState.last.get(f.id);
    return mode(f)==='reserve:T:wait'&&pos&&standardReserve[i]&&groundDistanceTo({pos},{pos:standardReserve[i]})<1e-7;
  });
  check('固守では同じ地形と編成でも防御層の上書きをしない',npcGroundMobileDefense(d,field,plan).size===0&&ordinaryReserve());
  d.style='mobile';apply();
  check('機動防御の戦車とW.A.S.は前線の重心から5km、砲兵は10km本営側へ配置',
    heads(mid,18-rules.middleKm)&&heads(was,18-rules.middleKm)&&!near(mid.order.dest.z,was.order.dest.z)&&heads(rear,18-rules.rearKm));
  check('本営のhold・正面の歩兵・攻めの任務は従来の命令を保つ',
    !!baseOrder&&!!fixOrder&&home.order===baseOrder&&offensive.order===fixOrder&&foot.every((f,i)=>f.order===guards[i]));
  intruder.groundVisible[1]=true;apply();
  const chasers=()=>foot.filter(f=>f.order?.type==='attack');
  check('抜けた敵が軽いときは最速の前衛1隊だけが追撃する',chasers().length===1&&chasers()[0]===foot[0]&&foot[0].order.target===intruder);
  check('中衛は2/3より後ろに入った敵の塊の側面へ先に向かう',
    heads(mid,14)&&near(Math.abs(groundMapY(mid.order.dest.z)-29),rules.flankKm)&&mode(mid)==='mobile:flank');
  mid.pos.copy(mid.order.dest);apply();
  check('側面到着後は塊を攻撃し、前へ出た中衛がいる間は後衛がその場で待つ',
    mid.order?.type==='attack'&&mid.order.target===intruder&&heads(rear,9,29)&&mode(rear)==='mobile:wait');
  tankEnemy.groundVisible[1]=true;apply();
  check('抜けた敵の補給値が大きくても追撃は前衛の2/3まで。速度順で4隊',
    chasers().map(f=>f.speed).sort((a,b)=>b-a).join()==='6,5,4,3');
  intruder.pos.copy(groundPoint(23,29));tankEnemy.pos.copy(groundPoint(23.5,29));apply();
  check('敵の塊が前線の4kmより奥へ戻れば中衛は戻り、前衛は元のholdへ戻る',
    heads(mid,18-rules.middleKm)&&mode(mid)==='mobile:middle'&&chasers().length===0);
  const lured=foot[1],baseDest=lured.order.dest.clone();
  tankEnemy.pos.copy(groundPoint(19.5,28));lured.groundDirectDose=.1;apply();
  check('戦車から直射を受けた前衛は元のholdから1kmだけ下がり、中衛は側面へ出る',
    heads(lured,groundMapX(baseDest.x)-rules.lureKm,groundMapY(baseDest.z))&&heads(mid,19.5)&&mode(mid)==='mobile:flank');
  const luredOrder=lured.order;apply();
  check('誘い込み中のholdの後退は同じ場所から積み重ならない',lured.order===luredOrder);
  lured.groundDirectDose=0;gameSec+=rules.lureSec;apply();
  check('直射が止んで20秒経つと前衛は元のholdに戻る',heads(lured,groundMapX(baseDest.x),groundMapY(baseDest.z)));
  tankEnemy.groundVisible[1]=intruder.groundVisible[1]=false;
  apply();check('視界を失った直後は中衛が最後に見た塊を追う',mode(mid)==='mobile:flank'||mode(mid)==='mobile:counter');
  gameSec+=d.L.memory;apply();
  check('見失って記憶時間が経つと中衛は配置へ戻る',heads(mid,18-rules.middleKm));
  intruder.groundVisible[1]=true;intruder.pos.copy(groundPoint(10,29));apply();
  check('後衛の4km以内に敵が来ると、その位置から4kmだけ本営側へ下がる',heads(rear,9-rules.withdrawKm)&&mode(rear)==='mobile:withdraw');
  const front=npcGroundMobileFront(field),sortie={sortie:null,returned:new Set()},bait=new Set([tankEnemy]);
  const sortieThink=()=>{sortie.sortie=npcGroundMobileSortie(d,front,[tankEnemy],bait,rules,sortie);return sortie.sortie;};
  tankEnemy.pos.copy(groundPoint(18+rules.stopKm+.25,29));
  const starts=!!sortieThink(),waits=!!sortieThink();
  tankEnemy.pos.copy(groundPoint(18+rules.middleKm-.25,29));
  const returns=!sortieThink(),stays=!sortieThink();
  check('誘い込みで停止線より先に出た中衛は、敵がさらに戻ると帰還し、その場で再出撃しない',starts&&waits&&returns&&stays);

  npcGroundState.mobile.delete(d);d.style=null; // npcThink は攻勢中に c.style を空にする。
  plan.posture='attack';
  intruder.groundVisible[1]=tankEnemy.groundVisible[1]=false;
  hold.units=hold.units.slice(0,4);
  reserve.units=[{id:foot[5].id,as:'main'}];
  const otherArmor=unit(1,'vehicle',17);fleets.push(otherArmor);
  field.units.push(npcGroundSituation(d).units.find(u=>u.id===otherArmor.id));
  const seize={...task('seize','advance',[foot[4],mid,otherArmor]),key:'seize:E',zone:'E',from:'T'};
  plan.tasks=[base,hold,reserve,fix,seize];
  apply();
  check('攻撃姿勢の機動防御では第一層の予備も中衛の位置へ進む',
    heads(foot[5],18-rules.middleKm)&&mode(foot[5])==='mobile:middle'&&seize.units.length===3&&heads(rear,18-rules.rearKm));
  intruder.pos.copy(groundPoint(14,29));intruder.groundVisible[1]=true;apply();
  check('攻撃姿勢でも前線を抜けた敵に予備の中衛が側面へ出撃し、前衛も追撃する',
    heads(foot[5],14)&&mode(foot[5])==='mobile:flank'&&chasers().length===1);
  intruder.groundVisible[1]=false;npcGroundState.mobile.delete(d);
  plan.posture='probe';apply();
  check('偵察姿勢でも予備を中衛に置く',heads(foot[5],18-rules.middleKm));
  plan.posture='attack';plan.tasks=[base,hold,fix,seize];
  mid.pos.copy(groundPoint(11,29));otherArmor.pos.copy(groundPoint(17,29));
  const styles=d.styles;
  d.styles={...styles,mobile:{...styles.mobile,defense:{...rules,keepMiddle:0}}};
  check('keepMiddleが0なら中衛が空でも主攻を減らさない',
    !npcGroundMobileDefense(d,{...field,units:field.units.filter(u=>u.id!==foot[5].id)},plan).has(mid.id)&&seize.units.length===3);
  d.styles=styles;apply();
  check('中衛が空なら本営に近い第二層1隊を主攻から外して中衛に置く',
    heads(mid,18-rules.middleKm)&&mode(mid)==='mobile:middle'&&!seize.units.some(x=>x.id===mid.id)&&seize.units.some(x=>x.id===otherArmor.id));
 }
 {
  const site=(id,x,owner)=>({id,x,y:29,owner,pos:groundPoint(x,29),radiusKm:1,captureRadius:.3*GROUND_SCALE});
  op={...op,groundHQ:{1:'H',0:'E'}};
  groundSites=[site('H',6,1),site('T',12,0),site('E',29,0)];
  groundSupplyNet=null;
  const guard=unit(1,'scout',7),first=unit(1,'scout',8),second=unit(1,'scout',8),spare=unit(1,'scout',8),foot=unit(1,'infantry',10);
  fleets=[guard,first,second,spare,foot];npcGroundInit();
  const c=npcGroundState.commanders.get(1),rules=c.D.layers.raid,field=npcGroundSituation(c);
  const seize=task('seize','assemble',[foot,first]);
  const hold={...task('hold','wait',[guard]),key:'hold:H',zone:'H'};
  const recon={...task('recon','advance',[second,spare]),key:'recon:E',zone:'E'};
  const plan={tasks:[hold,seize,recon]},apply=()=>npcGroundApply(c,field,plan);
  const attack=()=>npcGroundState.attacks.get(c)?.get(seize.key);
  const heads=(f,x,y)=>f.order?.type==='move'&&near(groundMapX(f.order.dest.x),x)&&(y===undefined||near(groundMapY(f.order.dest.z),y));
  const edge=(a,b,owner,circle=null)=>({x:(a+b)/2,y:29,owner,circle,path:[[a,29],[b,29]],progress:[0,0]});
  const road=edge(17.5,19.5,0),nearTown=edge(17,19,0,groundSites[1]),friendly=edge(17,19,1),before=edge(10,11,0);
  groundSupplyNet={edges:[nearTown,friendly,before,road],sites:new Map(),revision:0};
  apply();check('集結中は偵察隊を遮断に回さない',!attack()?.raid);
  seize.stage='advance';apply();
  check('前進開始で偵察隊を上限まで選び、本営holdを残す',attack().raid.size===rules.count&&
    [...attack().raid.keys()].join()===[first.id,second.id].join()&&!attack().raid.has(guard.id));
  check('補給路の目標は敵が持つ目標より奥の道路区間。拠点内、味方の道、手前の道は対象外',
    attack().raid.get(first.id).target.edge===road&&road.x>12);
  const state=()=>attack().raid.get(first.id),flankY=groundMapY(state().flank.z);
  check('先に目標の側面へ向かう',heads(first,12,flankY)&&near(Math.abs(flankY-29),rules.flankKm));
  first.pos.copy(first.order.dest);apply();
  check('側面に着くと道路の中点を目指す',heads(first,road.x,29)&&state().phase==='road');
  first.pos.copy(first.order.dest);apply();
  check('着いた隊は道路の持ち場に残り、追撃範囲を登録する',state().phase==='watch'&&npcGroundState.holds.get(first.id)?.z.r===rules.raidKm);
  groundSupplyRoadCapture(groundRoadCaptureSeconds(road));apply();
  const supports=()=>npcGroundDestination(c,field,seize,seize.units[1],1,seize.units.length);
  const supportsFront=()=>state().phase==='support'&&first.order?.type==='move'&&groundDistanceTo({pos:first.order.dest},{pos:supports()})<1e-7;
  check('既存の道路占領で自軍の道になると主攻の前進先へ戻る',road.owner===1&&supportsFront());
  road.owner=0;apply();
  check('同じ任務で道路を奪い返されても再出撃しない',supportsFront());
  const reset=()=>{
    npcGroundApply(c,field,{tasks:[hold,recon]});
    first.pos.copy(groundPoint(8,29));second.pos.copy(groundPoint(8,29));apply();
  };
  reset();first.pos.copy(first.order.dest);apply();first.pos.copy(first.order.dest);apply();
  gameSec+=rules.maxSec;apply();
  check('敵が道路を持ったままでも到着からmaxSecで支援に戻る',road.owner===0&&supportsFront());
  groundSupplyNet=null;reset();
  first.pos.copy(first.order.dest);apply();
  check('補給網がなければ目標からdeepKm奥の通れる点へ行く',
    !state().target.edge&&heads(first,12+rules.deepKm,29));
  first.alive=false;apply();
  check('偵察隊を失っても同じ任務で予備の偵察隊を選び直さない',!attack().raid.has(first.id)&&!attack().raid.has(spare.id));
  npcGroundApply(c,field,{tasks:[hold,recon]});
  check('主攻が消えると遮断の記録も消える',!attack());
  fleets=[foot];field.units=field.units.filter(u=>u.id===foot.id);seize.units=seize.units.slice(0,1);
  groundClearOrders(foot);foot.pos.copy(groundPoint(8,29));
  npcGroundApply(c,field,{tasks:[seize]});
  check('偵察隊がいなければ主攻は従来の前進先へ向かう',attack().raid.size===0&&heads(foot,10,29));
 }
 {
  const site=(id,x,owner)=>({id,x,y:29,owner,pos:groundPoint(x,29),radiusKm:1,captureRadius:.3*GROUND_SCALE});
  op={...op,groundHQ:{1:'H',0:'E'}};
  groundSites=[site('H',8,1),site('F',18,1),site('T',12,0),site('E',36,0)];
  groundSupplyNet=null;
  const guard=unit(1,'was',8),wing=unit(1,'was',8),scanning=unit(1,'was',9),free=unit(1,'was',10),foot=unit(1,'infantry',10);
  const foe=unit(0,'infantry',17),close=unit(0,'vehicle',12.5);
  foe.groundVisible[1]=close.groundVisible[1]=false;
  fleets=[guard,wing,scanning,free,foot,foe,close];npcGroundInit();
  const c=npcGroundState.commanders.get(1),rules=c.D.layers.was,field=npcGroundSituation(c);
  const seize=task('seize','assemble',[foot,wing]),hold={...task('hold','wait',[guard]),key:'hold:H',zone:'H'};
  const reserve=task('reserve','wait',[scanning]);
  const plan={posture:'attack',tasks:[hold,seize,reserve]},apply=()=>npcGroundApply(c,field,plan);
  const attack=()=>npcGroundState.attacks.get(c)?.get(seize.key);
  const state=f=>attack().was.get(f.id);
  const heads=(f,x)=>f.order?.type==='move'&&near(groundMapX(f.order.dest.x),x);
  const edge=(a,b,owner)=>({x:(a+b)/2,y:29,owner,path:[[a,29],[b,29]],progress:[0,0],rates:owner===1?[0,1]:[0,0]});
  const road=edge(17.5,19.5,0),supplyRoad=edge(4,6,1);
  groundSupplyNet={edges:[road,supplyRoad],sites:new Map(),nodes:[],revision:0};
  apply();check('W.A.S.の編成は主攻の集結中に行わない',!attack()?.was);
  seize.stage='advance';apply();
  check('前進時に主攻・予備・未割当のW.A.S.を選び、本営の守備隊を除く',
    attack().was.size===3&&[wing,scanning,free].every(f=>attack().was.has(f.id))&&!attack().was.has(guard.id));
  check('W.A.S.は目標からdeepKm奥を目指し、長距離では既存の巡航に入る',
    state(wing).phase==='deep'&&heads(wing,12+rules.deepKm)&&wing.bandTo==='cruise');
  wing.pos.copy(groundPoint(16,29));wing.groundSupply=80;
  foe.groundVisible[1]=close.groundVisible[1]=true;apply();
  check('目標の奥の増援だけを攻撃し、交戦開始時の補給を保存する',
    state(wing).phase==='hunt'&&state(wing).supplyStart===80&&wing.order?.type==='attack'&&wing.order.target===foe);
  wing.groundSupply=40;apply();
  check('補給が交戦開始の半分で出発拠点の後ろへ戻る',state(wing).phase==='return'&&heads(wing,8-rules.returnKm));
  wing.pos.copy(wing.order.dest);wing.band='ground';wing.bandTo=null;
  wing.groundSupply=groundSupplyUnitMax(wing)*rules.refill-.01;apply();
  check('帰着しても補給が最大の2/3未満なら待つ',state(wing).phase==='return');
  wing.groundSupply=groundSupplyUnitMax(wing)*rules.refill;apply();
  check('帰着して補給が最大の2/3になると前線を支援する',
    state(wing).phase==='support'&&wing.order?.type==='attack'&&wing.order.target===close);
  foe.groundVisible[1]=close.groundVisible[1]=false;
  scanning.pos.copy(state(scanning).deep);scanning.band='ground';scanning.bandTo=null;
  apply();const scanAt=state(scanning).scanAt;
  gameSec=scanAt+rules.scanSec-.01;apply();
  check('増援が見えない間は所定の時間まで奥の点で待つ',state(scanning).phase==='scan');
  gameSec=scanAt+rules.scanSec;apply();
  check('増援が見えずscanSec経つと既存の遮断と同じ補給路へ向かう',
    state(scanning).phase==='road'&&state(scanning).road.edge===road&&heads(scanning,road.x));
  scanning.pos.copy(scanning.order.dest);foe.pos.copy(groundPoint(15,32));apply();
  groundSupplyRoadCapture(groundRoadCaptureSeconds(road));apply();
  check('W.A.S.が着陸して補給路を取ると帰投する',road.owner===1&&state(scanning).phase==='return');
  free.band='cruise';free.bandTo=null;free.groundSupply=0;
  groundWasAutoLand(free);groundStepBand(free,100);apply();
  check('補給切れで自動着陸したW.A.S.は地上から帰投を続ける',
    free.band==='ground'&&!free.bandTo&&state(free).phase==='return'&&heads(free,8-rules.returnKm));
  free.alive=false;apply();check('撃破されたW.A.S.は当該任務の記録から外れる',!state(free));
  npcGroundApply(c,field,{tasks:[hold,reserve],posture:'attack'});
  check('主攻が消えるとW.A.S.の浸透の記録も消える',!attack());
  groundSupplyNet=null;c.style='mobile';field.links=[{a:'H',b:'F'},{a:'F',b:'T'}];
  seize.units=seize.units.slice(0,1);reserve.units=[{id:wing.id,as:'main'}];plan.posture='defend';
  apply();
  check('守りの姿勢ではW.A.S.を浸透に回さず従来の中衛に置く',
    !attack()?.was&&npcGroundState.modes.get(wing.id)==='mobile:middle'&&heads(wing,18-c.styles.mobile.defense.middleKm));
 }
 {
  // 膠着を破る（ユーザー決定 2026-12-05）
  const foot=[unit(1,'infantry',12,29),unit(1,'infantry',12,30)],armor=unit(1,'vehicle',9),battery=unit(1,'artillery',5);
  const shooter=unit(0,'vehicle',15,29),decoy=unit(0,'infantry',18,29);
  fleets=[...foot,armor,battery,shooter,decoy];npcGroundInit();
  const commander=npcGroundState.commanders.get(1);withoutBlock(commander);
  const field=npcGroundSituation(commander),active=task('seize','advance',[...foot,armor]),pin=commander.D.layers.pin;
  active.units.push({id:battery.id,as:'support'});
  const apply=()=>npcGroundApply(commander,field,{tasks:[active]});
  const state=()=>npcGroundState.attacks.get(commander).get(active.key);
  apply();state().contacted=true;
  foot.forEach(f=>{f.groundYielding=true;});shooter.fireTarget=foot[0];
  apply();const pinFrom=state().pinFrom;
  gameSec=pinFrom+pin.sec-.01;apply();
  check('第一層の半分以上が押し下げられても pin.sec 秒たつまでは膠着にしない',pinFrom!=null&&!state().pinned);
  gameSec=pinFrom+pin.sec;apply();
  check('膠着が pin.sec 続くと、第二層の戦車が第一層を押し下げている敵を撃ちに出る',
    !!state().pinned?.includes(shooter)&&armor.order?.type==='attack'&&armor.order.target===shooter);
  const aims=npcGroundSupportAims(commander,active,field.zones.find(z=>z.id==='T'));
  check('膠着の間、砲兵は拠点の敵より先に押し下げている敵を狙う',aims.get(battery)?.target===shooter);
  foot.forEach(f=>{f.groundYielding=false;});gameSec+=pin.sec;apply();
  check('押し下げが止んで pin.sec/2 より長くたつと膠着を解く',!state().pinned);
 }
 return rows;
}
// 同じ確認をNodeの実地上処理とブラウザで実行する。時計はゲーム秒で進める。
function autoCases(){
 const rows=[],check=(name,ok)=>rows.push({name,ok:!!ok});
 const originalAuto=autoMode,originalReturn=npcAutoReturn;
 autoMode=false;npcGroundInit();check('オート前には軍0の指揮官がいない',!npcGroundState.commanders.has(0));
 autoMode=true;npcAutoToggle();const c=npcGroundState.commanders.get(0);
 check('オート開始で連合・標準の軍0指揮官を作る',c?.debugAuto&&c.D===WOS_DATA.npc.doctrines.earth&&c.L===WOS_DATA.npc.levels.standard);
 npcGroundStep();check('軍0へ任務と命令が出る',!!c.plan&&fleets.some(f=>f.team===0&&f.order));
 const f=fleets.find(f=>f.team===0&&f.alive&&f.groundKind==='infantry'),z=groundSites[0];
 select(f);groupOrder({type:'move',dest:z.pos.clone()});const commanded=f.order,full=WOS_DATA.npc.power.ground[f.groundKind];
 let sit=npcGroundSituation(c);
 check('画面の命令だけを先導へ渡し、自軍の命令対象から外す',npcAutoPlayerUnit(f)&&!sit.units.some(u=>u.id===f.id)&&sit.lead.units.some(u=>u.id===f.id&&u.to===z.id)&&c.side==='ally');
 npcGroundApply(c,sit,{tasks:[{key:'hold:'+z.id,type:'hold',zone:z.id,stage:'wait',units:[{id:f.id,as:'main'}]}]});
 check('古い任務を渡してもプレイヤーの命令を上書きしない',f.order===commanded);
 f.hpPool*=.4;sit=npcGroundSituation(c);check('初期の力は損害前、先導の力は損害後',sit.lead.full===full&&Math.abs(sit.lead.units[0].power-full*.4)<1e-8);f.hpPool/=.4;
 const other=fleets.find(x=>x.team===0&&x!==f&&x.alive&&!x.embarked);order(other,{type:'move',dest:other.pos.clone()});
 check('低層orderの自動命令はプレイヤーの隊にならない',!npcAutoPlayerUnit(other));
 f.order=null;f.queue=[{type:'move',dest:z.pos.clone()}];gameSec+=50;npcGroundAutoSync();check('予約がある間は戻らない',npcAutoPlayerUnit(f));
 f.queue=[];npcGroundAutoSync();gameSec+=19.99;npcGroundAutoSync();check('無命令19.99秒では戻らない',npcAutoPlayerUnit(f));
 gameSec+=.01;npcGroundAutoSync();sit=npcGroundSituation(c);check('無命令20秒で戻り制限なしへ切り替わる',!npcAutoPlayerUnit(f)&&sit.units.some(u=>u.id===f.id)&&c.side==='foe'&&!sit.lead);
 npcAutoPlayer([f]);npcAutoReturn=false;f.order=null;f.queue=[];npcGroundAutoSync();gameSec+=60;npcGroundAutoSync();check('自動復帰オフでは20秒を超えても戻さない',npcAutoPlayerUnit(f));
 f.groundPlan={dest:z.pos.clone()};npcAutoReturn=true;npcGroundAutoSync();gameSec+=30;npcGroundAutoSync();check('未実行の進撃計画も予約として扱う',npcAutoPlayerUnit(f));f.groundPlan=null;
 const oldOrder={type:'move',dest:z.pos.clone()};f.order=oldOrder;autoMode=false;npcAutoToggle();check('オート解除は指揮官と所有だけを外し現在命令を保つ',!npcGroundState.commanders.has(0)&&!npcAutoPlayerUnit(f)&&f.order===oldOrder);
 autoMode=true;npcAutoToggle();check('再度オンで指揮官を作り直す',npcGroundState.commanders.get(0)!==c&&npcGroundState.auto.players.size===0);
 // 通信は任務開始と状態変更だけ。任務の継続や30秒未満の同文を出さない。
 const savedLog=logEvent,messages=[];logEvent=text=>messages.push(text);const commander={side:'ally'},radio={};
 const radioSit={zones:[{id:'T',name:'拠点T'}]},task=(type,why='')=>({key:type+':T',type,zone:'T',stage:'wait',why,units:[{id:f.id}]});
 const plan={lead:{mode:'follow'},tasks:[task('hold','引き継いで守る'),task('fix'),task('seize'),task('reserve'),task('refit'),task('recon')]};
 npcAllyCommunicate(radio,commander,radioSit,plan);npcAllyCommunicate(radio,commander,radioSit,plan);
 check('友軍の任務の通信文（予備・再編・偵察は出さない）',messages.join('|')==='友軍: 拠点Tを引き継ぐ|友軍: 拠点Tへの攻撃を支援する|友軍: 拠点Tを確保する');
 npcAllyCommunicate(radio,commander,radioSit,{lead:{mode:'rescue'},tasks:[task('hold')]});npcAllyCommunicate(radio,commander,radioSit,{lead:{mode:'quiet'},tasks:[]});
 check('友軍の状態通信と通常の保持文',messages.includes('友軍: 支援に入る')&&messages.includes('友軍: 残敵は任せる')&&messages.includes('友軍: 拠点Tを保持する'));
 npcAllyCommunicate(radio,commander,radioSit,{tasks:[]});npcAllyCommunicate(radio,commander,radioSit,plan);check('任務再開でも同文30秒未満は抑制',messages.length===6);
 gameSec+=30;npcAllyCommunicate(radio,commander,radioSit,{tasks:[]});npcAllyCommunicate(radio,commander,radioSit,plan);check('30秒後の任務再開では再通知できる',messages.length===9);logEvent=savedLog;
 autoMode=false;npcAutoToggle();npcGroundSplit(.5);const leader=npcGroundState.commanders.get(0);
 // 分割道具は明示した通常指揮官を使うので、ここでは作戦へ軍0を付けて確認。
 if(!leader){op={...op,npc:{...op.npc,0:{doctrine:'earth',level:'standard'}}};npcGroundInit();npcGroundSplit(.5);}
 const lead=npcGroundState.commanders.get(0),ally=npcGroundState.commanders.get('0:ally'),leadId=[...lead.unitIds][0],target=groundSites.at(-1).id;
 lead.plan={tasks:[{type:'seize',stage:'assemble',zone:target,from:groundSites[0].id,units:[{id:leadId}]}]};
 sit=npcGroundSituation(ally);check('同じ軍の2指揮官は隊を重複させず、集結中も目標拠点を先導toに渡す',!sit.units.some(u=>lead.unitIds.has(u.id))&&sit.lead.units.find(u=>u.id===leadId).to===target&&ally.leadFull>0);
 autoMode=false;npcGroundReset();op={...op,npc:{1:op.npc[1]},npcAuto:{doctrine:'mars',level:'hard'}};autoMode=true;npcAutoPlayer([f]);check('作戦のnpcAuto上書きと最初のステップ前の手動命令',npcGroundState.commanders.get(0).D===WOS_DATA.npc.doctrines.mars&&npcGroundState.commanders.get(0).L===WOS_DATA.npc.levels.hard&&npcAutoPlayerUnit(f));
 autoMode=originalAuto;npcAutoReturn=originalReturn;npcGroundReset();return rows;
}
function counterCombatCases(){
 const data=WOS_DATA.operations.find(o=>o.id==='groundExercise2');
 reset({op:data.id,fleets:data.quick});if(talking)endTalk();setSpeed(0);endDeploy();
 const saved={groundHeight,groundBuildings,groundForests};
 const rows=[],check=(name,ok)=>rows.push({name,ok:!!ok});
 try{
  groundHeight=()=>0;groundBuildings=[];groundForests=[];
  op={...op,groundHQ:null,npc:{0:{doctrine:'earth',level:'standard'}}};
  const heavy=fleets.find(f=>f.team===0&&f.groundKind==='heavyInfantry');
  const tank=fleets.find(f=>f.team===1&&f.groundKind==='vehicle');
  const enemy=fleets.find(f=>f.team===1&&f.groundKind==='infantry');
  const site=groundSites.find(s=>s.id==='B');
  const place=(f,offset)=>{f.pos.copy(groundPoint(site.x+offset,site.y));f.groundTrack=null;};
  fleets=[heavy,enemy,tank];
  place(heavy,0);place(enemy,1);place(tank,2);
  for(const f of fleets){groundClearOrders(f);f.stance=f===heavy?'engage':'evade';}
  npcGroundInit();const c=npcGroundState.commanders.get(0);c.nextThink=Infinity;
  groundUpdateSight();const sit=npcGroundSituation(c);
  check('見えた戦車を記録し、自軍の重強化歩兵に対戦車の印を渡す',
    tank.groundContacts[0]?.kind==='vehicle'&&sit.contacts.find(u=>u.id===tank.id)?.armor&&
    sit.contacts.find(u=>u.id===enemy.id)?.armor===false&&sit.units.find(u=>u.id===heavy.id)?.antiArmor);
  const fire=()=>{
   const hp=fleets.map(f=>f.hpPool);
   for(const b of heavy.bodies)b.shotT=0;
   step(.05);
   return fleets.filter((f,i)=>f.hpPool<hp[i]);
  };
  check('近い歩兵より射程内の戦車を自動で撃つ',groundCanFire(heavy,enemy)&&groundCanFire(heavy,tank)&&
    groundDistanceTo(heavy,enemy)<groundDistanceTo(heavy,tank)&&fire()[0]===tank&&heavy.fireTarget===tank);
  place(tank,5);
  check('戦車が射程外なら近い歩兵を撃つ',fire()[0]===enemy&&heavy.fireTarget===enemy);
  fleets=[heavy,enemy];
  check('戦車がいないときも近い歩兵を撃つ',fire()[0]===enemy&&heavy.fireTarget===enemy);
  fleets.push(tank);place(tank,2);groundUpdateSight();
  order(heavy,{type:'attack',target:enemy});
  check('攻撃命令の歩兵を優先して撃つ',fire()[0]===enemy&&heavy.fireTarget===enemy&&heavy.order?.target===enemy);
  groundClearOrders(heavy);heavy.stance='evade';
  check('命令優先は自分で目標を選ばない',fire().length===0&&heavy.fireTarget===null);
  heavy.stance='engage';
  for(const [type,stage] of [['hold','defend'],['seize','assault']]){
   groundClearOrders(heavy);
   const task={key:type+':'+site.id,type,stage,zone:site.id,units:[{id:heavy.id,as:'main'}]};
   const apply=()=>npcGroundApply(c,sit,{tasks:[task]});
   apply();check(type+'の新しい攻撃先は撃てる戦車を優先',heavy.order?.target===tank);
   order(heavy,{type:'attack',target:enemy});
   apply();check(type+'はすでに命じた攻撃先を維持',heavy.order?.target===enemy);
  }
  return rows;
 }finally{
  ({groundHeight,groundBuildings,groundForests}=saved);
 }
}
function brainCases(){
 const rows=[],check=(name,ok)=>rows.push({name,ok:!!ok});
 const site=(id,x,y,owner)=>({id,x,y,pos:groundPoint(x,y),radiusKm:2,captureRadius:.3*GROUND_SCALE,owner,contested:false});
 op={...op,groundHQ:{0:'A',1:'H'},npc:{1:{doctrine:'mars',level:'standard',intent:{type:'seize',zones:['E','F','A']}}}};
 groundHeight=()=>0;groundHeightCacheReset();groundForests=[];groundBuildings=[];groundPass=()=>true;
 groundSites=[site('H',40,10,1),site('G',30,15,1),site('F',25,25,0),site('E',15,15,0),site('A',10,30,0)];
 const nodes=groundSites.map(s=>({x:s.x,y:s.y,edges:[],rates:[0,0]}));
 const pairs=[[0,1],[1,2],[1,3],[2,4],[3,4]];
 const edges=pairs.map(([a,b])=>({a,b,path:[[nodes[a].x,nodes[a].y],[nodes[b].x,nodes[b].y]],x:(nodes[a].x+nodes[b].x)/2,y:(nodes[a].y+nodes[b].y)/2,open:true,owner:a===0&&b===1?1:null,progress:[0,0],rates:[0,a===0&&b===1?1:0]}));
 edges.forEach((e,i)=>{nodes[e.a].edges.push(i);nodes[e.b].edges.push(i);});
 groundSupplyNet={nodes,edges,sites:new Map(groundSites.map((s,i)=>[s,i])),revision:0,key:'brain-test'};
 const mk=(team,kind,x,y)=>{
  const f=makeFleet(team,{...groundUnitSpec(op.quick[0]),groundKind:kind,n:1,band:'ground',name:kind});
  f.pos.copy(groundPoint(x,y));f.pos.y=groundUnitHeight(f);f.groundVisible=[true,true];f.groundContacts=[];f.groundMorale=f.groundSupply=100;return f;
 };
 // 1. 8隊以下は1戦闘団で親指揮官のまま
 fleets=[mk(1,'infantry',31,15),mk(1,'vehicle',32,15),mk(1,'artillery',33,15),mk(0,'infantry',10,30)];
 npcGroundInit();const small=npcGroundState.commanders.get(1);npcGroundSyncGroups(small);
 check('8隊以下の小規模軍は1戦闘団で親指揮官のまま動く',small.groups.length===1&&small.groups[0].commander===small);
 // 2. 12隊は2戦闘団に分かれ、各戦闘団に第1・2・3層が混ざる
 const east=[mk(1,'infantry',31,18),mk(1,'heavyInfantry',31.5,18),mk(1,'vehicle',32,17),mk(1,'vehicle',32.5,17),mk(1,'artillery',33,16),mk(1,'scout',33.5,16)];
 const west=[mk(1,'infantry',24,14),mk(1,'heavyInfantry',24.5,14),mk(1,'vehicle',25,13),mk(1,'vehicle',25.5,13),mk(1,'artillery',26,12),mk(1,'scout',26.5,12)];
 fleets=[...east,...west,mk(0,'infantry',10,30)];
 npcGroundInit();const c=npcGroundState.commanders.get(1);c.nextThink=0;npcGroundGroupStep(c);
 const hasAllLayers=bg=>[1,2,3].every(l=>[...bg.unitIds].some(id=>npcGroundGroupLayer(c,fleets.find(f=>f.id===id))===l));
 check('12隊は4〜8隊ずつの2戦闘団に分かれ各戦闘団に1〜3層が混ざる',c.groups.length===2&&c.groups.every(bg=>bg.unitIds.size>=4&&bg.unitIds.size<=8&&hasAllLayers(bg)));
 // 3. 主攻と助攻が別々の拠点を同時に狙う
 const atkGroups=c.groups.filter(bg=>bg.role==='main'||bg.role==='sub');
 check('攻めるときは主攻と助攻が別々の拠点を同時に狙う',atkGroups.length===2&&new Set(atkGroups.map(bg=>bg.target)).size===2);
 // 4. 増援4隊が盤内に入ると新戦闘団になり、予備に入る
 const wave=[mk(1,'infantry',40,10),mk(1,'heavyInfantry',40.5,10),mk(1,'vehicle',41,10),mk(1,'artillery',41.5,10)];
 fleets.push(...wave);gameSec+=30;npcGroundGroupStep(c);
 check('増援4隊が盤内に入ると新しい戦闘団になり3戦闘団以上で予備を残す',c.groups.length===3&&c.groups.some(bg=>bg.role==='reserve'));
 // 5. 消耗で波が切り替わり予備が次の波として出る
 const mainBg=c.groups.find(bg=>bg.role==='main'),resBg=c.groups.find(bg=>bg.role==='reserve'),wavesBefore=c.brain.waves;
 for(const id of mainBg.unitIds){const f=fleets.find(u=>u.id===id);if(f)f.groundSupply=10;}
 gameSec+=c.D.commit+1;npcGroundGroupStep(c);
 check('攻め戦闘団の補給低下で波が切り替わり予備が次の波として出撃する',c.brain.waves>wavesBefore&&mainBg.role==='reserve'&&(resBg.role==='main'||resBg.role==='sub'));
 // 6. notBefore より前には攻めない
 op.npc[1].intent={type:'seize',zones:['E','F'],notBefore:gameSec+100};
 npcGroundGroupStep(c);
 check('台本のnotBeforeより前の時刻には攻め戦闘団を出さない',c.groups.every(bg=>bg.role!=='main'&&bg.role!=='sub'));
 return rows;
}
function nodeChecks(){
 const {run}=require('./ground-drill.cjs').createDrillContext(false);
 const movement=run(`(()=>{
   const start=new Map(fleets.filter(f=>f.team===1).map(f=>[f.id,f.pos.clone()]));
   for(let i=0;i<80&&!over;i++)step(.05);
   const tasks=npcDebug()[1].plan.tasks.filter(k=>['seize','recon','cut'].includes(k.type));
   const moves=tasks.flatMap(k=>k.units.map(x=>({f:fleets.find(f=>f.id===x.id),k}))).filter(({f})=>f&&start.get(f.id).distanceTo(f.pos)>GROUND_SCALE);
   return {name:'通常演習で敵が動き出し任務の拠点へ近づく',ok:moves.some(({f,k})=>{const s=groundSites.find(s=>s.id===k.zone);return s.pos.distanceTo(f.pos)<s.pos.distanceTo(start.get(f.id));})};
 })()`);
 const auto=require('./ground-drill.cjs').createDrillContext(false);auto.ctx.selGroup=null;
 const bridge=run('('+bridgeCases.toString()+')()');
 const retire=require('./ground-drill.cjs').createDrillContext(false).run('('+retireCases.toString()+')()');
 const logistics=require('./ground-drill.cjs').createDrillContext(false).run('('+logisticsCases.toString()+')()');
 const brain=require('./ground-drill.cjs').createDrillContext(false).run('('+brainCases.toString()+')()');
 const tactics=require('./ground-drill.cjs').createDrillContext(false);
 // 実ゲームのspeedOfを読み、同期を無視する土台のstubから差し替える。
 const sim=require('node:fs').readFileSync(require('node:path').join(__dirname,'../battle/sim.js'),'utf8');
 tactics.run(sim.slice(sim.indexOf('function speedOf('),sim.indexOf('function speedOf(')+sim.slice(sim.indexOf('function speedOf(')).indexOf('\n')));
 return [...require('./npc-lift.cjs').nodeChecks(),movement,...auto.run('('+autoCases.toString()+')()'),...bridge,...retire,...logistics,...brain,...tactics.run('('+tacticsCases.toString()+')()')];
}
function npcWasFlightCase(){
  const operation=OPS.find(o=>o.id==='baikonur');
  reset({op:'baikonur',fleets:operation.quick});
  if(talking)endTalk();setSpeed(0);if(deploying)endDeploy();
  const target=groundSites.find(s=>s.id===op.groundHQ[1]);
  const at=target.pos.clone();
  const was=makeFleet(1,groundUnitSpec({name:'W.A.S. 巡航確認隊',kind:'was',at:[target.x,target.y],platoons:1}));
  const blue=fleets.find(f=>f.team===0&&f.groundKind==='infantry');
  blue.pos.copy(groundSites.find(s=>s.id===op.groundHQ[0]).pos);
  blue.stance='evade';
  groundClearOrders(blue);
  fleets=[blue,was];groundInitUnit(was);npcGroundInit();
  const c=npcGroundState.commanders.get(1);c.nextThink=Infinity;
  const plan={tasks:[{key:'was-flight',zone:target.id,type:'withdraw',stage:'advance',units:[{id:was.id,as:'main'}]}]};
  const assign=()=>npcGroundApply(c,npcGroundSituation(c),plan);
  const short=groundPoint(target.x-1,target.y);
  was.pos.copy(short);assign();
  const walked=!!was.order&&!was.bandTo;
  groundClearOrders(was);
  const start=groundSites.filter(s=>s!==target&&groundLandable(was,s.pos)&&groundDistanceTo(s,target)>=6*GROUND_SCALE)
    .sort((a,b)=>groundDistanceTo(a,target)-groundDistanceTo(b,target))[0];
  was.pos.copy(start.pos);assign();
  const launched=was.bandTo==='cruise'&&was.order?.type==='move'&&was.groundWasNpcCruise;
  const distanceKm=groundDistanceTo(was,{pos:was.order?.dest||at})/GROUND_SCALE;
  let cruised=false;
  for(let i=0;i<1200;i++){
    gameSec+=.05;groundStep(.05);
    if(was.band==='cruise'&&was.order?.type==='move')cruised=true;
    if(cruised&&was.band==='ground'&&!was.bandTo&&!was.order)break;
  }
  return {walked,launched,cruised,landed:was.band==='ground'&&!was.bandTo&&groundCanCapture(was)&&groundDistanceTo(was,{pos:at})<GROUND_SCALE,distanceKm};
}
async function checkNpcGround(page,check){
 await page.evaluate(()=>{const data=WOS_DATA.operations.find(o=>o.id==='baikonur');reset({op:'baikonur',fleets:data.quick});if(talking)endTalk();setSpeed(0);endDeploy();});
 const movement=await page.evaluate(()=>{
  const start=new Map(fleets.filter(f=>f.team===1).map(f=>[f.id,f.pos.clone()]));
  for(let i=0;i<200&&!over;i++)step(.05);
  const c=npcGroundState.commanders.get(1),sit=npcGroundSituation(c),tasks=c.plan.tasks.filter(k=>['seize','recon','cut'].includes(k.type));
  const moves=tasks.flatMap(k=>k.units.map(x=>({f:fleets.find(f=>f.id===x.id),k}))).filter(({f})=>f&&start.get(f.id).distanceTo(f.pos)>GROUND_SCALE);
  return {moved:moves.length,heading:moves.some(({f,k})=>{const z=sit.zones.find(z=>z.id===k.zone);return groundPoint(z.x,z.z).distanceTo(f.pos)<groundPoint(z.x,z.z).distanceTo(start.get(f.id));}),debug:npcDebug()};
 });
 check(movement.moved>0&&movement.heading,'NPC演習: 敵が動き出し任務の拠点へ近づく',JSON.stringify(movement));
 for(const r of await page.evaluate(autoCases))check(r.ok,'NPCオート: '+r.name);
 // W.A.S. の飛行の確かめは盤を作り直すので、前の盤を使う autoCases のあとに置く
 const wasFlight=await page.evaluate(npcWasFlightCase);
 check(wasFlight.walked&&wasFlight.launched&&wasFlight.cruised&&wasFlight.landed,'NPC演習: W.A.S. は短距離を歩き、長距離を巡航して着陸',JSON.stringify(wasFlight));
 await page.evaluate(()=>{reset({op:'baikonur',fleets:op.quick});if(talking)endTalk();setSpeed(0);endDeploy();});
 for(const r of await page.evaluate(bridgeCases))check(r.ok,'NPC橋渡し: '+r.name);
 for(const r of await page.evaluate(counterCombatCases))check(r.ok,'地上対戦車: '+r.name);
 for(const id of ['groundExercise2','shinano']){
  const ok=await page.evaluate(id=>{reset({op:id});if(talking)endTalk();setSpeed(0);if(deploying)endDeploy();let calls=0;const original=npcThink;npcThink=(...args)=>{calls++;return original(...args);};for(let i=0;i<80&&!over;i++)step(.05);npcThink=original;return calls===0&&Object.keys(npcDebug()).length===0;},id);
  check(ok,'NPC無効: '+id+'で頭を呼ばずdebugが空');
 }
}
// 実際のメニューボタン・方針ボタン・部隊一覧・デバッグ保存を確認する（Claude実行用）。
async function checkNpcAuto(page,check){
 // メニューのオート切替は保存値どおりに body の dbg-battle を付け直すので、デバッグのボタンを押す前に毎回付ける
 const clickDbg=async sel=>{await page.evaluate(()=>document.body.classList.add('dbg-battle'));await page.click(sel,{noWaitAfter:true});};
 // 全体のテスト（tests/smoke.cjs）は台本どおりの要塞を確かめるため WOS_NO_NPC を立てている。この確認のあいだだけ外す。
 const saved=await page.evaluate(()=>{const v={debug:localStorage.getItem('wos.debug'),auto:autoMode,ret:npcAutoReturn,battle:document.body.classList.contains('dbg-battle'),noNpc:window.WOS_NO_NPC};window.WOS_NO_NPC=false;return v;});
 try{
  for(const id of ['baikonur','charybdis']){
   await page.evaluate(id=>{WOS_MENU.setAuto(false);WOS_MENU.setAutoReturn(true);WOS.start({op:id,tutorial:false});if(talking)endTalk();endDeploy();setSpeed(0);document.body.classList.add('dbg-battle');openPause();},id);
   await clickDbg('#pause [data-pm="auto"]');
   check(await page.evaluate(()=>npcAutoState().commanders.get(0)?.debugAuto&&JSON.parse(localStorage.getItem('wos.debug')).auto),'NPCオート '+id+': メニューから軍0を追加・保存');
   await page.click('#pause [data-pm="resume"]');
   const first=await page.evaluate(()=>{for(let i=0;i<12;i++)step(.05);const c=npcAutoState().commanders.get(0);return !!c.plan&&fleets.some(f=>f.team===0&&(f.order||f.npcTask));});
   check(first,'NPCオート '+id+': 開始後に自軍が命令を受ける');
   await page.evaluate(()=>{const f=fleets.find(f=>f.team===0&&f.alive&&!f.embarked&&(!op.ground||f.groundKind==='infantry'));select(f);groupOrder({type:'move',dest:f.pos.clone().add(new THREE.Vector3(2,0,2))});});
   // 地上戦は命令の帯の「自動⇄命令」（2026-12-10）。宇宙戦は左下の方針ボタン
   await page.click(await page.evaluate(()=>!!op.ground)?'#groundStanceToggle':'#stance [data-st="evade"]');
   check(await page.evaluate(()=>{const f=selected,state=npcAutoState(),c=state.commanders.get(0),sit=op.ground?npcGroundSituation(c):npcSpaceSituation(c),old=f.order;gameSec+=3;if(op.ground)npcGroundStep();else{npcSpaceStep();enemyAI();}updateRoster();return f.order===old&&f.stance==='evade'&&sit.lead.units.some(u=>u.id===f.id)&&!sit.units.some(u=>u.id===f.id)&&f.btn.querySelector('.no small').textContent.includes('手動');}),'NPCオート '+id+': 画面の移動・方針指定を保護し手動と表示');
   await page.evaluate(()=>openPause());
   await clickDbg('#pause [data-pm="autoReturn"]');
   check(await page.evaluate(()=>{const f=selected;f.order=null;f.queue=[];npcAutoToggle();gameSec+=21;npcAutoToggle();return npcAutoPlayerUnit(f)&&!npcAutoReturn&&JSON.parse(localStorage.getItem('wos.debug')).autoReturn===false;}),'NPCオート '+id+': 復帰オフを保存し20秒後も所有を保つ');
   await clickDbg('#pause [data-pm="autoReturn"]');
   check(await page.evaluate(()=>{npcAutoToggle();return !npcAutoPlayerUnit(selected)&&npcAutoReturn;}),'NPCオート '+id+': 復帰オンで待機した隊を戻す');
   await page.evaluate(()=>{window.npcAutoCheckOrder=selected.order={type:'move',dest:selected.pos.clone()};});await clickDbg('#pause [data-pm="auto"]');
   check(await page.evaluate(()=>!npcAutoState().commanders.has(0)&&selected.order===window.npcAutoCheckOrder),'NPCオート '+id+': オフでも現在命令を継続');
   await page.click('#pause [data-pm="resume"]');
  }
 }finally{
  await page.evaluate(saved=>{window.WOS_NO_NPC=saved.noNpc;autoMode=saved.auto;npcAutoReturn=saved.ret;WOS_MENU.setAuto(saved.auto);WOS_MENU.setAutoReturn(saved.ret);document.body.classList.toggle('dbg-battle',saved.battle);if(saved.debug===null)localStorage.removeItem('wos.debug');else localStorage.setItem('wos.debug',saved.debug);delete window.npcAutoCheckOrder;npcAutoToggle();},saved);
 }
}
module.exports={nodeChecks,checkNpcGround,npcWasFlightCase,bridgeCases,autoCases,checkNpcAuto};
if(require.main===module){const rows=nodeChecks();for(const r of rows)console.log((r.ok?'✓ ':'✗ ')+r.name);assert(rows.every(r=>r.ok));}
