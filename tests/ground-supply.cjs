/* node tests/ground-supply.cjs。ブラウザ不要。本物の道路・経路・命令・damageを実行。 */
const assert=require('assert/strict');
const {createGroundContext}=require('./ground-landing.cjs');
function supplyCases(){
  const saved={op,fleets,groundSites,groundTerritory,groundSupplyNet,over,end,groundForests,groundBuildings,groundOrg,groundSupplyPenalty,gameSec,groundVisuals},d=WOS_TERRAIN.exercise2,oldRoads=d.objects.roads,oldBridges=d.objects.bridges,oldBuilt=groundBridges,oldBridgeRevision=groundBridgeRevision,results=[];
  const check=(name,ok,detail)=>results.push({name,ok:!!ok,detail}),near=(a,b)=>Math.abs(a-b)<1e-6;
  const unit=(team,kind,x,y=29)=>{
    const p=groundPoint(x,y),f=makeFleet(team,{name:kind+team+x,groundKind:kind,type:'cv',n:1,scale:.3,pos:[p.x,p.z],stance:'evade'});f.band=groundBands(f)[0];f.groundMaxHp=f.hpPool;f.pos.y=groundUnitHeight(f);groundSupplyInitUnit(f);return f;
  };
  const site=(id,x,owner)=>({id,x,y:29,radiusKm:1,owner,contested:false,pos:groundPoint(x,29),captureRadius:.2,captureSec:30,progress:[0,0]});
  const setup=()=>{
    op={ground:'exercise2',groundHQ:{0:'A',1:'F'},groundSupportSites:['B','C']};over=false;end=()=>{};groundForests=[];groundBuildings=[];
    d.objects.roads=[{id:'test',points:[[7,29],[41,29]]}];groundSites=[site('A',7,0),site('B',12,0),site('C',18,0),site('F',41,1)];
    groundTerritory={sections:groundRoadSections(d.objects.roads,groundSites)};fleets=[];groundSupplyBuild();
    // Explicit fixed scenario: the blue army already owns this road up to the red headquarters.
    for(const e of groundSupplyNet.edges)if(!e.circle)e.owner=e.x<39?0:1;groundSupplyRefresh();
  };
  // 仕組みの確かめは兵科の倍率なし（最大100）で行い、歩兵の士気の倍率は最後に別に確かめる。
  const moraleMax=window.WOS_GROUND_RULES.supply.moraleMax,setMoraleMax=v=>{window.WOS_GROUND_RULES.supply.moraleMax=v;groundSupplyRules().moraleMax=v;};
  try{
    setMoraleMax({});
    setup();const blue=unit(0,'infantry',15),red=unit(1,'infantry',15);fleets=[blue,red];
    const initial=blue.pos.clone();check('本営の円外への配置は拒否',!groundSupplyPlace([blue],groundPoint(20,25))&&blue.pos.equals(initial));
    check('本営の通れる円内へ消費せず配置',groundSupplyPlace([blue],groundPoint(7,29))&&blue.groundSupply===100&&blue.groundMorale===100);blue.pos.copy(initial);
    check('本営から道路を経て味方拠点につながる',groundSupplyAt({team:0,pos:groundPoint(18,29)}).rate===1);
    groundSupplyRoadCapture(.1);groundSupplyRefresh();
    check('道路競合の地点とその先も半速',groundSupplyAt(blue).rate===.5&&groundSupplyAt({team:0,pos:groundPoint(18,29)}).rate===.5);
    const downstream=unit(0,'vehicle',21);/* 拠点の円の外の道路（円の中は補充が2倍） */downstream.groundSupply=40;downstream.groundSupplyWait=2;fleets.push(downstream);groundSupplyAfter(2);check('競合の下流で実補充量も毎秒1',near(downstream.groundSupply,42));
    blue.pos.copy(groundPoint(10,27));groundSupplyRoadCapture(5);groundSupplyRefresh();
    check('敵が道路を5秒で占領し補給を切る',groundRoadAt(15,29).owner===1&&groundSupplyAt({team:0,pos:groundPoint(18,29)}).rate===0);
    red.pos.copy(groundPoint(15,27));groundSupplyRoadCapture(1);groundSupplyRefresh();
    check('敵が去っても道路占領と切断が残る',groundRoadAt(15,29).owner===1&&groundSupplyAt({team:0,pos:groundPoint(18,29)}).rate===0);
    blue.pos.copy(groundPoint(15,29));groundSupplyRoadCapture(5);groundSupplyRefresh();
    check('味方が道を再占領すれば再接続',groundRoadAt(15,29).owner===0&&groundSupplyAt({team:0,pos:groundPoint(18,29)}).rate===1);
    groundSites[0].owner=1;groundSupplyRoadCapture(0);groundSupplyRefresh();check('本営喪失で全網停止',groundSupplyAt(blue).rate===0);
    groundSites[0].owner=0;groundSupplyRoadCapture(0);groundSupplyRefresh();check('本営奪還で供給再開',groundSupplyAt(blue).rate===1);
    groundSites[0].supplyContested=true;groundSupplyRoadCapture(0);groundSupplyRefresh();check('本営競合も下流へ半速を通す',groundSupplyAt(blue).rate===.5);
    groundSites[0].supplyContested=false;groundSupplyRoadCapture(0);groundSupplyRefresh();
    // Two contested segments never compound to a quarter.
    const red2=unit(1,'infantry',16.5),blue2=unit(0,'infantry',16.5);red.pos.copy(blue.pos);fleets=[blue,red,blue2,red2];groundSupplyRoadCapture(0);groundSupplyRefresh();
    check('複数の競合でも半速を重ね掛けしない',groundSupplyAt({team:0,pos:groundPoint(18,29)}).rate===.5);
    setup();check('実道路の固定橋を渡って接続',groundSupplyAt({team:0,pos:groundPoint(30,29)}).rate===1);
    d.objects.bridges=[];groundSupplyNet.key=null;groundSupplyRefresh();check('橋のない川は浅瀬や歩兵の渡河能力で補給を通さない',groundSupplyAt({team:0,pos:groundPoint(30,29)}).rate===0);
    groundBridges=[{complete:true,hp:40,river:'main',x:23.55,y:29,tx:0,ty:1,laneHalfKm:1,halfSpanKm:1}];groundBridgeRevision++;groundSupplyRefresh();check('道路に接した完成仮設橋で再接続',groundSupplyAt({team:0,pos:groundPoint(30,29)}).rate===1);
    groundBridges[0].hp=0;groundBridgeRevision++;groundSupplyRefresh();check('仮設橋破壊で同じステップの網を切る',groundSupplyAt({team:0,pos:groundPoint(30,29)}).rate===0);
    d.objects.bridges=oldBridges;groundBridges=oldBuilt;groundBridgeRevision=oldBridgeRevision;
    setup();d.objects.roads.push({id:'cross',points:[[10,25],[10,33]]});groundTerritory.sections=groundRoadSections(d.objects.roads,groundSites);groundSupplyBuild();for(const e of groundSupplyNet.edges)if(!e.circle)e.owner=0;groundSupplyRefresh();
    check('実交点で交差する道路に補給が流れる',groundSupplyAt({team:0,pos:groundPoint(10,32)}).rate===1);
    d.objects.roads=[{id:'main',points:[[7,29],[41,29]]},{id:'near',points:[[10,25],[10,28.9]]}];groundTerritory.sections=groundRoadSections(d.objects.roads,groundSites);groundSupplyBuild();for(const e of groundSupplyNet.edges)if(!e.circle)e.owner=0;groundSupplyRefresh();
    check('近いだけで交差しない道路は接続しない',groundSupplyNet.edges.filter(e=>e.x===10&&e.y<28.9).every(e=>e.rates[0]===0));
    setup();const f=unit(0,'infantry',15);fleets=[f];f.groundSupply=40;
    groundSupplyAfter(2);check('補充開始の2秒待ち',f.groundSupply===40);groundSupplyAfter(1);check('つながった道で毎秒2補充',near(f.groundSupply,42));
    f.pos.copy(groundPoint(15,27));groundSupplyAfter(5);check('円と帯の外では補充しない',near(f.groundSupply,42)&&f.groundSupplyWait===0);
    {const g=unit(0,'infantry',12);fleets=[g];g.groundSupply=40;g.groundSupplyWait=2;g.groundMorale=50;g.groundRest=5;g.groundMoved=false;groundSupplyAfter(1);
      check('味方拠点の円の中は補充が毎秒4・士気回復が毎秒3（道路の2倍・1.5倍）',near(g.groundSupply,44)&&near(g.groundMorale,53),[g.groundSupply,g.groundMorale]);fleets=[f];}
    const a=f.pos.clone(),b=a.clone().add(new THREE.Vector3(4,0,0));groundSupplyMoved(f,a,b);check('実移動1kmで補給2消費',near(f.groundSupply,40));
    groundSupplyShot(f);check('直接射撃の実消費',near(f.groundSupply,39.5));groundSupplyShot(f,true);check('地点攻撃の実消費',near(f.groundSupply,35.5));
    f.groundSupply=0;f.groundMorale=100;check('補給0の攻撃と速度は0.5/0.7',near(groundSupplyAttackFactor(f),.5)&&near(groundSupplySpeedFactor(f),.7));
    f.groundSupply=50;f.groundMorale=50;check('補給と士気の連続倍率を合成',near(groundSupplyAttackFactor(f),.5625)&&near(groundSupplySpeedFactor(f),.85));
    // 射撃消費の確認を終え、交戦後の待機時間が過ぎた場面で通常の分配を調べる。
    gameSec+=groundSupplyRules().retreatQuietSec;
    const truck=unit(0,'supply',15.6,27);fleets=[f,truck];truck.groundSupply=20;f.groundSupply=40;f.groundMorale=100;f.pos.copy(groundPoint(15,27));
    check('補給命令を指定して分配できる',groundSupplyCommand([truck],f));groundSupplyGive(1,new Map());
    check('毎秒4を分け、供給側も渡した4だけ減る',near(f.groundSupply,44)&&near(truck.groundSupply,16)&&near(truck.groundSupplyGiven,4));
    truck.groundSupply=0;check('補給部隊は残量0でも性能低下を免除',near(groundSupplySpeedFactor(truck),1));
    truck.groundSupply=10;f.groundSupply=90;groundSupplyGive(1,new Map([[f,1]]));check('網の補充と分配を合算せず追加量だけ供給側から引く',near(f.groundSupply,93)&&near(truck.groundSupply,7));
    check('補給部隊同士の分配は拒否',!groundSupplyCommand([truck],unit(0,'supply',15,27)));
    // 同じ命令・距離・実経路で物資と士気を独立して分配する。
    f.groundSupply=40;f.groundMorale=50;truck.groundSupply=20;groundSupplyGive(2,new Map());
    check('2秒で補給8と士気8を同時に渡し補給を8+4消費',near(f.groundSupply,48)&&near(f.groundMorale,58)&&near(truck.groundSupply,8)&&groundSupplyStatus(truck)==='集中補給：'+f.name);
    {
      const r=groundSupplyRules(),apc=unit(0,'apc',15,27),carrier=unit(0,'supply',15.6,27);
      groundVisuals=new THREE.Group();groundInitUnit(apc);
      const capacity=groundMissileCapacity(apc),body=apc.bodies[0];
      body.missilesLeft=capacity-1;carrier.groundSupply=20;fleets=[apc,carrier];
      check('物資・士気が満タンでも残弾が1発減ると分配の対象',capacity>1&&groundSupplyNeeds(apc,r,false));
      groundSupplyCommand([carrier],apc);groundSupplyGive(1,new Map());
      check('補給車は残弾を満たし足した1発分だけ消費',body.missilesLeft===capacity&&
        near(carrier.groundSupply,20-r.missileRefillCost)&&near(apc.groundSupplyReceived,r.missileRefillCost),
        [body.missilesLeft,carrier.groundSupply]);
      fleets=[f,truck];
    }
    {
      const r=groundSupplyRules(),aa=unit(0,'mobileAA',12),site=groundSites.find(s=>s.id==='B');
      groundInitUnit(aa);
      const capacity=groundMissileCapacity(aa),body=aa.bodies[0];
      body.missilesLeft=capacity-1;fleets=[aa];
      groundSupplyAfter(r.refillWait);
      check('接続した自軍拠点でも補充開始まで待つ',capacity>1&&body.missilesLeft===capacity-1);
      groundSupplyAfter(.1);
      check('接続した自軍拠点は補給車なしで残弾を満たす',body.missilesLeft===capacity&&aa.groundSupplySource?.site===site);
      body.missilesLeft=capacity-1;
      for(const edge of groundSupplyNet.edges)if(!edge.circle)edge.owner=1;
      groundSupplyRefresh();groundSupplyAfter(r.refillWait+1);
      check('補給網から切れた自軍拠点では補充しない',site.owner===0&&groundSupplyAt(aa).rate===0&&body.missilesLeft===capacity-1);
      setup();fleets=[f,truck];
    }
    const was=unit(0,'was',15,27);
    check('W.A.S. の補給と士気は100から始まる',was.groundSupply===100&&was.groundMorale===100);
    truck.groundSupply=30;
    for(const [band,moveCost,idleCost] of [['ground',1,0],['cruise',1.4,1.05],['low',2,2.05]]){
      was.band=band;was.groundSupply=40;was.groundMorale=50;was.groundRest=0;
      groundSupplyMoved(was,was.pos,was.pos.clone().add(new THREE.Vector3(4,0,0)));
      const moving=was.groundSupply;was.groundMoved=false;
      fleets=[was];groundSupplyAfter(1);
      const idle=was.groundSupply;
      check('W.A.S. '+band+' の移動・停止時の補給消費',near(moving,40-moveCost)&&near(idle,moving-idleCost));
      fleets=[truck,was];
      check('W.A.S. '+band+' へ補給と士気を分配',groundSupplyCommand([truck],was));
      const morale=was.groundMorale;
      groundSupplyGive(1,new Map());
      check('W.A.S. '+band+' の物資と士気が各4回復',near(was.groundSupply,idle+4)&&near(was.groundMorale,morale+4));
      groundSupplyCancelFocus(truck);
    }
    const cell=d.meta.cellKm,cx=Math.floor(15/cell),cy=Math.floor(27/cell),index=cy*d.terrain.cols+cx,terrain=d.terrain.cells[index];
    const mountain=groundPoint((cx+.25)*cell,(cy+.5)*cell),mountainDest=groundPoint((cx+.75)*cell,(cy+.5)*cell);
    try{
      d.terrain.cells[index]='山岳';was.pos.copy(mountain);fleets=[was];
      for(const band of ['ground','cruise','low']){
        was.band=band;was.groundRest=0;was.groundMorale=50;
        groundSupplyMoved(was,mountain,mountainDest);
        const moved=was.groundMorale;
        was.groundMoved=false;groundSupplyAfter(1);
        check('W.A.S. '+band+' の山岳での移動・停止時の士気消耗',band==='ground'?
          moved<50-cell/2&&near(was.groundMorale,moved-groundSupplyRules().idleMorale):
          near(moved,50-cell/2)&&near(was.groundMorale,moved));
      }
    }finally{d.terrain.cells[index]=terrain;}
    fleets=[f,truck];
    f.groundSupply=100;f.groundMorale=79;truck.groundSupply=20;groundSupplyGive(2,new Map());
    check('物資満タンでも士気だけ80まで回復し実回復1の半分を消費',near(f.groundMorale,80)&&near(truck.groundSupply,19.5)&&groundSupplyStatus(truck)==='士気を回復中'&&groundSupplyLinkSource(f)===truck.pos);
    for(const morale of [80,90]){f.groundMorale=morale;groundSupplyGive(1,new Map());check('士気'+morale+'は増減も消費もなし',f.groundMorale===morale&&near(truck.groundSupply,19.5)&&!truck.groundSupplyGiving);}
    f.groundSupply=42;f.groundMorale=50;truck.groundSupply=20;groundSupplyGive(1,new Map([[f,4]]));
    check('網の物資補充が分配以上でも士気は別に回復',near(f.groundSupply,42)&&near(f.groundMorale,54)&&near(truck.groundSupply,18));
    f.groundSupply=100;f.groundMorale=50;truck.groundSupply=.5;groundSupplyGive(2,new Map());
    check('補給の残量で賄える士気1だけ回復し残量は負にならない',near(f.groundMorale,51)&&near(truck.groundSupply,0));
    groundSupplyGive(2,new Map());check('補給0では士気も回復しない',near(f.groundMorale,51)&&!truck.groundSupplyGiving);
    truck.groundSupply=3;f.groundSupply=40;f.groundMorale=50;groundSupplyGive(2,new Map());
    check('両方不足で物資分配が残量を使い切れば士気は増えない',near(f.groundSupply,43)&&near(f.groundMorale,50)&&near(truck.groundSupply,0));
    f.groundSupply=100;f.groundMorale=50;truck.groundSupply=20;
    groundSupplyCommand([truck],f);
    const truck2=unit(0,'supply',15.5,27);truck2.groundGiving=f;fleets=[f,truck,truck2];groundSupplyGive(1,new Map());
    check('複数補給部隊の士気回復は重ねない',near(f.groundMorale,54)&&near(truck2.groundSupply,100));
    f.groundMorale=50;truck.pos.copy(groundPoint(19,27));fleets=[f,truck];groundSupplyGive(1,new Map());
    check('分配距離外では士気も物資消費もなし',near(f.groundMorale,50)&&!truck.groundSupplyGiving);
    truck.pos.copy(groundPoint(15.6,27));truck.order={type:'move'};groundSupplyGive(1,new Map());
    check('補給部隊の移動命令中は士気を配らない',near(f.groundMorale,50)&&!truck.groundSupplyGiving);truck.order=null;
    const midpoint=truck.pos.clone().add(f.pos).multiplyScalar(.5);
    groundBuildings=[{minX:midpoint.x-.1,maxX:midpoint.x+.1,minZ:midpoint.z-.5,maxZ:midpoint.z+.5,bottom:-100,top:100}];groundSupplyGive(1,new Map());
    check('建物があっても通行経路があれば士気を配る',near(f.groundMorale,54)&&truck.groundSupplyGiving);groundBuildings=[];
    // 本流の両岸は近くても、近距離の車両経路がない。
    const riverAt=groundRiverAt(23.55,27,d.water.rivers.find(r=>r.id==='main'));
    const offset=riverAt.width/2+.15;
    truck.pos.copy(groundPoint(riverAt.x-riverAt.ty*offset,riverAt.y+riverAt.tx*offset));f.pos.copy(groundPoint(riverAt.x+riverAt.ty*offset,riverAt.y-riverAt.tx*offset));
    d.objects.bridges=[];groundBridgeRevision++;
    groundSupplyGive(1,new Map());check('川で短い通行経路がないと士気も配らない',near(f.groundMorale,54)&&!truck.groundSupplyGiving);
    d.objects.bridges=oldBridges;groundBridgeRevision++;
    truck.pos.copy(groundPoint(15.6,27));f.pos.copy(groundPoint(15,27));
    // 分配中の補給部隊自身も通常の休息条件で回復する。
    truck.groundMorale=50;truck.groundRest=5;truck.groundMoved=false;groundSupplyAfter(1);
    check('分配中も補給部隊自身の士気は休息回復する',near(truck.groundMorale,52)&&truck.groundSupplyGiving);
    truck.groundGiving=null;
    f.stance='engage';f.groundMorale=3;const hp=f.hpPool,src=unit(1,'artillery',15,27);fleets.push(src);damage(f,8,src,{source:src,resolving:true,impact:f.pos.clone(),radius:4});
    check('実damageで打撃直前の士気で耐久を軽減し、同じ一撃で士気0なら敗走',f.groundMorale===0&&near(f.hpPool,hp-8*groundRuleSet().combat.damageScale*2*(1-.5*3/100))&&f.groundRout==='routing');
    const original=f.order;order(f,{type:'move',dest:groundPoint(10,29)});check('敗走中は命令を拒否',f.order===original&&!groundCanCapture(f)&&!groundStrikeWeapon(f)&&!groundCanBoardAny(f));
    f.groundSupply=100;f.groundBlastUntil=0;f.groundHitLeft=2;check('敗走中は直射の被弾減速なし',near(groundSupplySpeedFactor(f),1)&&near(speedOf(f),f.speed));f.groundRout=null;f.groundMorale=100;f.groundHitLeft=0;
    // 直射の減速は受けた損害の割合で決まる（2026-12-04）: 3秒で6%（毎秒2%）なら0.5倍、18%なら0.25倍、下限0.1
    f.groundDirectDose=.06;check('直射で毎秒最大耐久の2%を受けると0.5倍',near(groundSupplySpeedFactor(f),.5)&&near(speedOf(f),f.speed*.5));
    f.groundDirectDose=.18;check('直射で毎秒6%なら0.25倍',near(groundSupplySpeedFactor(f),.25));
    f.groundDirectDose=3;check('直射の減速の下限は0.1倍',near(groundSupplySpeedFactor(f),.1));
    f.groundDirectDose=.03;groundDirectDecay(f,3);check('直射の記録は3秒で1/eに薄れる',near(f.groundDirectDose,.03*Math.exp(-1)));f.groundDirectDose=0;
    { // 押し負けた側だけ下がる（2026-12-04）: 自分の士気の減り − 撃ってきた相手の減り が minLoss 以上で下がる。速さは士気だけ
      const y=groundSupplyRules().yield,sites=groundSites;groundSites=[];
      const keep={pos:f.pos.clone(),stance:f.stance,morale:f.groundMorale,rout:f.groundRout,order:f.order};f.groundRout=null;f.stance='engage';f.groundMorale=50;
      const setHit=foe=>{f.groundYieldFrom=null;f.pos.copy(keep.pos);f.groundDirectDose=.06;f.groundDirectLoss=.6;f.groundHitX=.1;f.groundHitZ=0;f.groundHitW=.1;f.groundFoeLoss=.1*foe;};
      setHit(.6);groundYieldStep(f,1);check('相手も同じだけ士気を削られていれば下がらない',f.pos.distanceTo(keep.pos)<1e-9);
      setHit(0);order(f,{type:'move',dest:f.pos.clone().add(new THREE.Vector3(-GROUND_SCALE,0,0))});const march=f.order;
      groundYieldStep(f,1);const moved=f.pos.x-keep.pos.x;
      check('押し負けた側は撃ってくる向きの反対へ、士気で決まる速さで下がる',near(moved,f.speed*y.max*(1-y.moraleWeight*50/groundMoraleMax(f)))&&Math.abs(f.pos.z-keep.pos.z)<1e-9);
      const afterYield=f.pos.x,pathAt=march?.path?.s;
      groundStepMove(f,.2);
      check('下がるティックは既存の移動命令を保ち、前進も経路の消費もしない',f.groundYielding&&march?.path&&f.order===march&&march.path.s===pathAt&&near(f.pos.x,afterYield));
      f.groundFoeLoss=.1*.6;groundYieldStep(f,.2);groundStepMove(f,.2);
      check('士気の減りの差が消えると、同じ命令で前進を再開する',!f.groundYielding&&f.order===march&&f.pos.x<afterYield);
      f.pos.copy(keep.pos);f.stance=keep.stance;f.groundMorale=keep.morale;f.groundRout=keep.rout;f.order=keep.order;f.groundYieldFrom=null;f.groundDirectDose=0;f.groundDirectLoss=0;f.groundHitX=f.groundHitZ=f.groundHitW=f.groundFoeLoss=0;groundSites=sites;
    }
    f.groundMorale=0;groundRoutStart(f);groundRoutStep(f,.05);check('最寄りの味方へ実経路で自動撤退',f.groundRoutTarget===truck&&f.order?.path&&f.groundRout==='routing');
    const path=f.order?.path;groundMoraleHit(f,1,{h:1,m:1},1,false);check('敗走中に撃たれても退路を保持',f.order?.path===path&&f.groundRout==='routing');
    f.pos.copy(truck.pos);groundRoutStep(f,.05);check('到着で再集結し移動と搭乗のみ操作を返す',f.groundRout==='regroup'&&groundCommandAllowed(f,'move')&&groundCommandAllowed(f,'board')&&!groundCommandAllowed(f,'attack'));
    fleets=[f]; // ここからは補給部隊の支援なしで、通常の休息だけを確かめる。
    f.groundMorale=0;f.groundRest=0;f.groundMoved=false;groundSupplyAfter(30);check('色の外でも停止5秒後から士気回復',near(f.groundMorale,50));
    f.pos.copy(groundPoint(15,29));f.groundMorale=0;f.groundRout='regroup';f.groundMoved=false;f.groundRest=0;groundSupplyAfter(5);check('味方の道でも回復開始は5秒後',f.groundMorale===0);groundSupplyAfter(15);check('味方色の道で士気30回復し戦闘復帰',near(f.groundMorale,30)&&!f.groundRout);
    const block=groundRoadAt(10,29);block.owner=1;groundSupplyRefresh();f.groundMorale=10;f.groundSupply=40;f.groundRest=5;f.groundSupplyWait=0;groundSupplyAfter(1);check('孤立した味方色では士気だけ回復',near(f.groundMorale,12)&&near(f.groundSupply,40));
    f.groundMorale=10;groundRoadAt(15,29).owner=1;groundSupplyAfter(1);check('敵色の道でも補給は増えず士気だけ回復',near(f.groundMorale,12)&&near(f.groundSupply,40));
    // 平地での実回復を確認し、上限値の代入だけの確認にしない。
    f.pos.copy(groundPoint(15,27));f.groundRest=5;f.groundMorale=79;f.groundMoved=false;groundSupplyAfter(1);
    check('味方色の外では士気80で回復が止まる',near(f.groundMorale,80));
    f.groundMorale=90;groundSupplyAfter(1);check('領域外でも80を超える現在値を切り下げない',near(f.groundMorale,90));
    f.pos.copy(groundPoint(12,29));f.groundMorale=99;groundSupplyAfter(1);check('味方拠点では士気100まで回復',near(f.groundMorale,100));
    f.pos.copy(groundPoint(15,29));groundRoadAt(15,29).owner=0;f.groundMorale=99;groundSupplyAfter(1);check('味方道路でも士気100まで回復',near(f.groundMorale,100));
    f.pos.copy(groundPoint(15,27));f.groundMorale=50;f.groundMoved=true;groundSupplyAfter(1);check('移動中は領域外回復の停止待ちをリセット',near(f.groundMorale,50)&&f.groundRest===0);
    f.groundMoved=false;f.groundRest=5;groundMoraleHit(f,1,{h:1,m:1},1,false);const afterHit=f.groundMorale;groundSupplyAfter(1);check('被弾後も停止待ちをやり直す',near(f.groundMorale,afterHit)&&f.groundRest===1);
    truck.groundRest=0;truck.groundMoved=false;truck.groundMorale=50;fleets=[truck];groundSupplyAfter(5);
    check('補給部隊も停止5秒までは士気を回復しない',near(truck.groundMorale,50));groundSupplyAfter(1);
    check('補給部隊も停止5秒後から士気を自己回復する',near(truck.groundMorale,52));
    truck.groundMorale=79;groundSupplyAfter(1);check('補給部隊も味方色外では80まで',near(truck.groundMorale,80));
    truck.pos.copy(groundPoint(12,29));truck.groundMorale=99;groundSupplyAfter(1);check('補給部隊も味方色内では100まで',near(truck.groundMorale,100));
    truck.groundMorale=50;truck.groundMoved=true;groundSupplyAfter(1);check('補給部隊も移動すると休息をリセット',near(truck.groundMorale,50)&&truck.groundRest===0);
    truck.groundMoved=false;truck.groundRest=5;groundMoraleHit(truck,1,{h:1,m:1},1,false);groundSupplyAfter(1);check('補給部隊も被弾すると5秒待ち直す',near(truck.groundMorale,48)&&truck.groundRest===1);
    truck.groundMorale=0;truck.groundRout='regroup';truck.groundRest=5;groundSupplyAfter(10);check('補給部隊も再集結から士気30で復帰できる（拠点の中は毎秒3）',near(truck.groundMorale,30)&&!truck.groundRout);
    setup();const enemy=unit(1,'infantry',35),enemyFriend=unit(1,'vehicle',34);fleets=[enemy,enemyFriend];
    for(const e of groundSupplyNet.edges)if(!e.circle)e.owner=1;groundSupplyRefresh();enemy.groundSupply=40;enemy.groundSupplyWait=2;groundSupplyAfter(1);
    check('敵も自軍本営の接続道路で同じ速度の補充',near(enemy.groundSupply,42));enemy.groundMorale=0;groundRoutStart(enemy);groundRoutStep(enemy,.05);check('敵も士気0で味方へ敗走',enemy.groundRout==='routing'&&enemy.groundRoutTarget===enemyFriend);
    const plane=unit(0,'attack',12,29),ship=unit(0,'sea',12,5);fleets=[plane,ship];check('航空は補給のみ、船はどちらも持たない',Number.isFinite(plane.groundSupply)&&plane.groundMorale===undefined&&ship.groundSupply===undefined&&ship.groundMorale===undefined);
    const stock=plane.groundSupply;groundAirStep(plane,10);check('飛んでいるだけでも緩やかに消費',near(plane.groundSupply,stock-.5));groundSupplyShot(plane);groundSupplyShot(plane,true);check('航空の戦闘は飛行より多く消費',near(plane.groundSupply,stock-10.5));
    const flyTransit=()=>{for(let i=0;i<400&&plane.groundAirTransit;i++)groundAirMotion(plane,.05);};
    plane.groundSupply=0;groundAirStep(plane,.1);check('航空補給切れで帰投し攻撃・操作不可',plane.groundAirState==='out'&&plane.groundAirTransit&&!groundCommandAllowed(plane,'attack')&&!groundFireSolution(plane,f));
    flyTransit();check('基地補給中は盤上から外れる',plane.groundAirState==='base'&&groundAbsent(plane)&&!groundCanSee(plane,src)&&!groundCanSee(src,plane));
    groundAirStep(plane,59);const stillRefilling=plane.groundAirState==='base'&&plane.groundAirLeft===1;
    groundAirStep(plane,1);check('60秒後に補給100で戦場へ戻る',stillRefilling&&plane.groundAirState==='return'&&plane.groundSupply===100&&plane.groundAirTransit);
    flyTransit();check('帰還後に操作を返す',!plane.groundAirState&&groundCommandAllowed(plane,'move'));
    const tile=groundSupplyTile(f),airTile=groundSupplyTile(plane);check('一覧は士気と補給、航空は補給だけ、耐久なし',tile.includes('士気')&&tile.includes('補給')&&!tile.includes('class="bar"')&&!tile.includes('耐久')&&!airTile.includes('士気')&&airTile.includes('補給'));
    f.groundMorale=72;f.groundSupply=24;
    const bars=groundSupplyMeters([f]),low=bars.match(/data-meter="groundSupply"[^>]+/)[0];
    check('棒だけの通常表示・士気72%と低補給24%・低残量の印',!bars.includes('<b>')&&!bars.includes('<small>')&&bars.includes('width:72%')&&bars.includes('width:24%')&&low.includes('data-low="true"'));
    f.groundSupply=30;check('30%も低残量の印を出す',groundSupplyMeters([f]).includes('data-meter="groundSupply" data-low="true"'));f.groundSupply=31;check('31%は通常の棒',groundSupplyMeters([f]).includes('data-meter="groundSupply" data-low="false"'));
    f.groundSupply=30.9;check('低残量判定は端数を切り捨てない',groundSupplyMeters([f]).includes('data-meter="groundSupply" data-low="false"'));
    f.groundSupply=24;
    check('マウス用の数値は士気72%・補給24%',groundSupplyRosterText([f],false)==='士気 72%　補給 24%');
    check('航空の棒と数値は補給だけ',groundSupplyReadings([plane]).length===1&&groundSupplyMeters([plane]).includes('data-meter="groundSupply"')&&!groundSupplyMeters([plane]).includes('groundMorale')&&groundSupplyRosterText([plane],false)==='補給 100%');
    check('船は棒も対象外の文字も置かない',groundSupplyMeters([ship])===''&&!groundSupplyTile(ship).includes('対象外'));
    check('W.A.S. の名札は補給と士気の棒を出す',groundSupplyReadings([was]).length===2&&groundSupplyTile(was).includes('士気')&&groundSupplyTile(was).includes('補給'));
    const mixed=[f,{groundMorale:40,groundSupply:80},plane,ship];
    check('見出しの平均は対象部隊のみ、最低値も説明へ残す',groundSupplyRosterText(mixed)==='士気 56%（最低40%）　補給 68%（最低24%）'&&groundSupplyMeters(mixed).includes('data-low="true"'));
    check('空の見出しには棒なし',groundSupplyMeters([])===''&&groundSupplyRosterText([])==='');
    op={};check('宇宙では補給と士気の処理が無効',!groundSupplyActive()&&groundSupplyAttackFactor(f)===1&&groundSupplySpeedFactor(f)===1&&groundMoraleHit(f,7,{h:1,m:1},1,false)===7);
    // 歩兵の士気は高い（ユーザー決定 2026-11-17）: 最大は兵科の倍率、割合は自分の最大に対して、敗走などの点は士気の数のまま。
    setMoraleMax(moraleMax);setup();
    const inf=unit(0,'infantry',15,27),kinds=['heavyInfantry','commando','mechanicalAssault','was','vehicle','engineer'].map(k=>unit(0,k,15,27));
    check('強化歩兵とコマンドの士気は300、重強化歩兵150、機械化突撃兵500、W.A.S. 200',inf.groundMorale===300&&kinds.map(f=>f.groundMorale).join()==='150,300,500,200,100,100');
    check('満タンの歩兵の攻撃倍率は1のまま',near(groundSupplyAttackFactor(inf),1));
    inf.groundMorale=150;check('士気の攻撃倍率は自分の最大に対する割合',near(groundSupplyAttackFactor(inf),.75));
    check('一覧の士気の棒は自分の最大に対する割合',groundSupplyReadings([inf]).find(r=>r.key==='groundMorale').value===50);
    fleets=[inf];inf.groundRest=5;inf.groundMoved=false;inf.groundMorale=239;groundSupplyAfter(1);check('味方色の外では歩兵の士気240で回復が止まる',near(inf.groundMorale,240));
    inf.pos.copy(groundPoint(12,29));inf.groundMorale=299;groundSupplyAfter(1);check('味方拠点では歩兵の士気300まで回復',near(inf.groundMorale,300));
    inf.stance='engage';inf.groundMorale=300;check('歩兵は士気満タンでも耐久への打撃を半分受けて敗走する',groundMoraleHit(inf,280,{h:1,m:1},1,false)===140&&inf.groundMorale===0&&inf.groundRout==='routing');inf.groundRout=null;
    inf.stance='evade';inf.groundMorale=300;check('命令優先は士気満タンでも軽減なしで全部受ける',groundMoraleHit(inf,100,{h:1,m:1},1,false)===100);inf.groundRout=null;inf.stance='engage';
    const giver=unit(0,'supply',15.6,27);inf.pos.copy(groundPoint(15,27));fleets=[inf,giver];inf.groundSupply=100;inf.groundMorale=239;giver.groundSupply=100;
    const ordered=groundSupplyCommand([giver],inf);groundSupplyGive(2,new Map());
    check('補給部隊は歩兵の士気を自分の最大の8割（240）まで戻せる',ordered&&near(inf.groundMorale,240)&&near(giver.groundSupply,99.5));

    {
    setup();
    const stock=unit(0,'supply',14,26),a1=unit(0,'infantry',15,26),a2=unit(0,'heavyInfantry',16,26),other=unit(0,'infantry',13,26),far=unit(0,'infantry',19,26);
    for(const [i,t] of [stock,a1,a2,other,far].entries())t.companyId='s486-'+i;
    const members=[stock,a1,a2,far].map(t=>t.companyId);
    groundOrg={battalions:[{companies:members}]};
    const give=(dt=1)=>groundSupplyGive(dt,new Map());
    groundSupplyPenalty=20;
    fleets=[stock,a1,a2,other,far];
    for(const t of fleets)groundSupplyInitUnit(t);
    a1.groundSupply=56;a2.groundSupply=72;other.groundSupply=56;far.groundSupply=72;
    give();
    check('70%の隊だけに自動分配し、90%・別大隊・3km外には配らない',near(a1.groundSupply,60)&&a2.groundSupply===72&&other.groundSupply===56&&far.groundSupply===72&&groundSupplyLinkSource(a1)===stock.pos);
    give(2);check('8割を超えても補給限界適用後の満タンまで続ける',near(a1.groundSupply,68));give(3);
    a1.groundSupply=64;give();check('満タンの後はちょうど8割では開始しない',a1.groundSupply===64);
    a1.groundSupply=56;a2.groundSupply=56;a1.order={type:'move'};give();
    check('対象2隊で毎秒4を等分し、移動中の受け手にも送る',near(a1.groundSupply,58)&&near(a2.groundSupply,58)&&groundSupplyStatus(stock)==='大隊へ補給中（2隊）'&&groundSupplyLinkSource(a2)===stock.pos);
    groundOrg.battalions=[];give();check('独立補給中隊は近くの大隊外にも配る',other.groundSupply>56);
    groundOrg.battalions=[{companies:members}];
    other.groundSupply=78;const beforeFocus=a1.groundSupply;
    groundSupplyCommand([stock],other);give();
    check('大隊外の90%以上の隊へ集中し、満タンで終了',other.groundSupply===80&&a1.groundSupply===beforeFocus&&!stock.groundGiving);
    give();check('集中補給の次のステップで自動分配に戻る',a1.groundSupply>beforeFocus);
    a1.groundSupply=80;a2.groundSupply=80;far.groundSupply=56;
    groundSupplyCommand([stock],far);give();
    check('遠い集中補給先の1km手前へ走る',stock.order?.groundSupplyMove==='focus'&&near(groundDistanceTo({pos:stock.order.dest},far)/GROUND_SCALE,1)&&far.groundSupply===56);
    check('集中補給の取消で接近移動も止める',groundSupplyCancelFocus(stock)&&!stock.order);
    give();
    check('命令がなければ遠い不足隊の1km手前へ走る',stock.order?.groundSupplyMove==='follow'&&near(groundDistanceTo({pos:stock.order.dest},far)/GROUND_SCALE,1));
    order(stock,{type:'move',dest:groundPoint(12,26)});const playerMove=stock.order;give();
    check('プレイヤーの移動中は自動追従で上書きしない',playerMove&&stock.order===playerMove&&!stock.order.groundSupplyMove);
    groundClearOrders(stock);stock.groundFrontOf={id:'486'};
    give();check('前線についている間は自動追従しない',!stock.order);
    stock.groundFrontOf=null;
    fleets=[stock,far];far.groundSupply=80;give();
    check('全隊が遠方なら大隊の真ん中から1.5km後ろに追従',stock.order?.groundSupplyMove==='rear'&&near(groundDistanceTo({pos:stock.order.dest},far)/GROUND_SCALE,1.5));
    const rear=stock.order,originalPos=stock.pos.clone();stock.pos.copy(groundPoint(16.5,26));give();
    check('大隊の分配範囲に入っても後方1.5kmの目的地まで追従',stock.order===rear);
    stock.pos.copy(originalPos);

    groundClearOrders(stock);stock.groundSupply=0;far.groundSupply=70;
    groundSupplyAfter(1);
    const best=stock.groundSupplyTrip?.site;
    check('空になったら最短経路の接続拠点Bへ戻り、配らない',best?.id==='B'&&stock.order?.groundSupplyMove==='out'&&groundSupplyStatus(stock)==='補給に戻る途中'&&far.groundSupply===70);
    stock.pos.copy(best.pos);stock.groundSupplyWait=0;groundSupplyAfter(1);
    check('拠点の円内で止まって満タンまで通常補充で待つ',!stock.order&&stock.groundSupply===0&&groundSupplyStatus(stock)==='拠点で補給中');
    groundSupplyAfter(44);groundSupplyAfter(1);
    check('隊ごとの上限まで補充し大隊の後方へ戻る',stock.groundSupply===80&&stock.order?.groundSupplyMove==='return'&&groundSupplyStatus(stock)==='大隊へ戻る途中'&&far.groundSupply===70);
    stock.pos.copy(stock.order.dest);stock.order=null;groundSupplyAfter(1);
    check('大隊の後方へ着いたら往復を終了する',!stock.groundSupplyTrip);
    groundSites[0].owner=1;groundSupplyRefresh();stock.groundSupply=0;groundSupplyAfter(1);
    check('接続拠点がなければその場で待つ',!stock.order&&stock.groundSupplyTrip?.phase==='out');
    }

    { // 複数本営（groundHQs）と開始時補給線（最小全域木）
    const siteAt=(id,x,y,owner)=>({id,name:id,x,y,radiusKm:1,owner,contested:false,pos:groundPoint(x,y),captureRadius:.2,captureSec:30,progress:[0,0]});
    op={ground:'exercise2',groundHQ:{0:'A',1:'F'}};
    check('groundHQs 未指定なら groundHQ の1つだけ返す',groundHQIds(0).join()==='A'&&groundHQIds(1).join()==='F');
    op={ground:'exercise2',groundHQ:{0:'A',1:'F'},groundHQs:{0:['N','S'],1:['F','G']}};
    check('groundHQs に主本営が無ければ先頭に足す',groundHQIds(0).join()==='A,N,S'&&groundHQIds(1).join()==='F,G');

    // 複数本営の網: A(7) - B(12) - C(18) - S(22)、本営は A と S
    op={ground:'exercise2',groundHQ:{0:'A',1:'F'},groundHQs:{0:['A','S'],1:['F']}};
    d.objects.roads=[{id:'multi',points:[[7,29],[22,29]]}];
    groundSites=[siteAt('A',7,29,0),siteAt('B',12,29,0),siteAt('C',18,29,0),siteAt('S',22,29,0)];
    groundTerritory={sections:groundRoadSections(d.objects.roads,groundSites)};fleets=[];groundSupplyBuild();
    groundRoadAt(15,29).owner=1;groundSupplyRefresh();
    check('間の道を切られても別の本営につながる拠点は接続が続く',groundSupplyAt({team:0,pos:groundPoint(12,29)}).rate===1&&groundSupplyAt({team:0,pos:groundPoint(18,29)}).rate===1);
    groundSites[0].owner=1;groundSupplyRefresh();
    check('片方の本営を失っても別本営につながる側は補充が続く',groundSupplyAt({team:0,pos:groundPoint(12,29)}).rate===0&&groundSupplyAt({team:0,pos:groundPoint(18,29)}).rate===1);
    groundSites[3].owner=1;groundSupplyRefresh();
    check('全本営を失うと全網停止',groundSupplyAt({team:0,pos:groundPoint(18,29)}).rate===0);
    groundSites[3].owner=0;groundSupplyRefresh();
    check('本営の奪還でその側の供給が戻る',groundSupplyAt({team:0,pos:groundPoint(18,29)}).rate===1);
    groundSites[3].supplyContested=true;groundSupplyRefresh();
    check('片方の本営が競合ならその側は半速',groundSupplyAt({team:0,pos:groundPoint(18,29)}).rate===.5);
    groundSites[0].owner=0;groundRoadAt(15,29).owner=0;groundSupplyRefresh();
    check('別の非競合本営からつながっていれば全速になる',groundSupplyAt({team:0,pos:groundPoint(18,29)}).rate===1);

    // 開始時補給線: 三角形の道で最小全域木だけを占領（最長辺 A-C は中立のまま）
    op={ground:'exercise2',groundHQ:{0:'A',1:'F'}};
    d.objects.roads=[
      {id:'ab',points:[[7,29],[18,29]]},
      {id:'bc',points:[[18,29],[18,25]]},
      {id:'ac',points:[[7,29],[18,25]]},
    ];
    groundSites=[siteAt('A',7,29,0),siteAt('B',18,29,0),siteAt('C',18,25,0)];
    groundTerritory={sections:[]};fleets=[];groundSupplyBuild();
    check('開始時は全初期拠点を結ぶ最小全域木だけを占領',groundRoadAt(12,29).owner===0&&groundRoadAt(18,27).owner===0&&groundRoadAt(12.5,27).owner===null);

    // 開始時補給線: 敵の拠点円で切られていれば、つなげられる拠点どうしだけをつなぐ。中立拠点は含めない
    d.objects.roads=[{id:'line',points:[[7,29],[22,29]]}];
    groundSites=[siteAt('A',7,29,0),siteAt('E',11,29,1),siteAt('B',15,29,0),siteAt('C',19,29,0),siteAt('N',22,29,null)];
    groundTerritory={sections:[]};fleets=[];groundSupplyBuild();
    check('敵円で切られた拠点はつなげられる側だけ結び中立拠点は含めない',
      groundRoadAt(9,29).owner===null&&groundRoadAt(13,29).owner===null&&groundRoadAt(17,29).owner===0&&groundRoadAt(20.5,29).owner===null);

    // 開始時補給線: 両陣営が同じ区間を取り合うときは本営に近い側が優先
    op={ground:'exercise2',groundHQ:{0:'A',1:'F'}};
    d.objects.roads=[
      {id:'trunk',points:[[10,29],[17,29]]},
      {id:'a',points:[[10,25],[10,29]]},{id:'b',points:[[17,25],[17,29]]},
      {id:'g',points:[[10,29],[10,33]]},{id:'f',points:[[17,29],[17,33]]},
    ];
    groundSites=[siteAt('A',10,25,0),siteAt('B',17,25,0),siteAt('G',10,33,1),siteAt('F',17,33,1)];
    groundTerritory={sections:groundRoadSections(d.objects.roads,groundSites)};fleets=[];groundSupplyBuild();
    check('共用区間は本営に近い陣営が占領する',groundRoadAt(11,29).owner===0&&groundRoadAt(16,29).owner===1);
    }
  }finally{setMoraleMax(moraleMax);op=saved.op;fleets=saved.fleets;groundSites=saved.groundSites;groundTerritory=saved.groundTerritory;groundSupplyNet=saved.groundSupplyNet;over=saved.over;end=saved.end;groundForests=saved.groundForests;groundBuildings=saved.groundBuildings;groundOrg=saved.groundOrg;groundSupplyPenalty=saved.groundSupplyPenalty;gameSec=saved.gameSec;groundVisuals=saved.groundVisuals;d.objects.roads=oldRoads;d.objects.bridges=oldBridges;groundBridges=oldBuilt;groundBridgeRevision=oldBridgeRevision;}
  return results;
}
function retreatCases(){
  const rows=[],check=(name,ok)=>rows.push({name,ok:!!ok});
  op={ground:'exercise2',groundHQ:{0:'B',1:'F'}};groundSites=[];groundBuildings=[];
  const unit=(team,kind,x,y=29)=>{
    const f=makeFleet(team,groundUnitSpec({name:kind,kind,at:[x,y],band:'ground',stance:'evade'}));
    f.band='ground';f.companyId='retreat-'+f.id;groundSupplyInitUnit(f);return f;
  };
  const truck=unit(0,'supply',16),front=unit(0,'infantry',15),enemy=unit(1,'vehicle',20);
  const npcTruck=unit(1,'supply',19);
  fleets=[truck,front,enemy,npcTruck];
  groundOrg={battalions:[{companies:[truck.companyId,front.companyId]}]};
  enemy.groundVisible=[true,true];enemy.groundContacts=[{pos:enemy.pos.clone(),at:0},null];
  front.groundVisible=[true,true];front.groundContacts=[null,{pos:front.pos.clone(),at:0}];
  groundForests=[[16,29.5],[14,29],[13,29]].map(([x,y])=>{const p=groundPoint(x,y);return {x:p.x,z:p.z,r:.2*GROUND_SCALE};});
  front.groundSupply=40;
  const give=()=>groundSupplyGive(.05,new Map());
  gameSec=10;front.fireTarget=enemy;give();
  const retreat=truck.order;
  check('同大隊が射撃すると近い方の安全な森へ退避する',retreat?.groundSupplyMove==='retreat'&&
    groundInForest(retreat.dest.x,retreat.dest.z)&&groundMapX(retreat.dest.x)>14&&groundDistanceTo({pos:retreat.dest},enemy)>=5*GROUND_SCALE);
  for(let i=0;i<300&&truck.order;i++){gameSec+=.05;groundStepMove(truck,.05);give();}
  truck.groundMoved=false;const before=front.groundSupply,quiet=gameSec;give();
  check('退避先で停止し、届く味方には分配する',!truck.order&&!!truck.groundSupplyRetreat&&front.groundSupply>before);
  enemy.pos.copy(groundPoint(18,29));enemy.groundContacts[0].pos.copy(enemy.pos);
  gameSec+=groundSupplyRules().retreatCheckSec;give();
  check('森で待機中に見える敵が5km内へ近づくと安全な場所へ下がり直す',truck.order?.groundSupplyMove==='retreat'&&
    groundDistanceTo({pos:truck.order.dest},enemy)>=5*GROUND_SCALE);
  const replanned=truck.order;gameSec+=groundSupplyRules().retreatCheckSec/2;give();
  check('退避経路の選び直しは1秒より短い間隔では行わない',truck.order===replanned);
  for(let i=0;i<400&&truck.order;i++){gameSec+=.05;groundStepMove(truck,.05);give();}
  check('下がり直した後は敵から5km以上離れる',!truck.order&&groundDistanceTo(truck,enemy)>=5*GROUND_SCALE);
  enemy.pos.copy(groundPoint(20,29));enemy.groundContacts[0].pos.copy(enemy.pos);
  const quietAgain=gameSec;
  front.fireTarget=null;front.pos.copy(groundPoint(19,29));gameSec=quietAgain+19.99;give();
  check('戦闘停止から20秒未満は退避先で待つ',!truck.order&&!!truck.groundSupplyRetreat);
  gameSec=quietAgain+20;give();
  check('戦闘停止から20秒で不足隊の追従を再開する',!truck.groundSupplyRetreat&&truck.order?.groundSupplyMove==='follow');
  front.fireTarget=enemy;groundSupplyCommand([truck],front);give();
  check('戦闘中でもプレイヤーの集中補給で接近する',truck.groundGiving===front&&truck.order?.groundSupplyMove==='focus'&&!truck.groundSupplyRetreat);
  order(truck,{type:'move',dest:groundPoint(12,29)});const playerOrder=truck.order;give();
  check('戦闘中でもプレイヤーの移動命令を優先する',!!playerOrder&&truck.order===playerOrder&&!truck.groundSupplyRetreat);
  front.fireTarget=null;front.pos.copy(groundPoint(15,29));
  npcIssuing=true;order(npcTruck,{type:'move',dest:groundPoint(17,29)});npcIssuing=false;
  enemy.groundMorale=.001;groundMoraleHit(enemy,1,{h:1,m:1},1,true);give();
  check('NPCの前列が被弾して敗走しても補給部隊は退避し、遮蔽なしなら敵と反対へ5km下がる',enemy.groundRout==='routing'&&npcTruck.order?.groundSupplyMove==='retreat'&&
    Math.abs(groundMapX(npcTruck.order.dest.x)-24)<1e-8&&!npcGroundFree(npcTruck));
  return rows;
}
function nodeChecks(){
  return [...createGroundContext().run(`(${supplyCases.toString()})()`),...createGroundContext().run(`(${retreatCases.toString()})()`)];
}
async function checkGroundSupply(page,check){
  await page.evaluate(()=>{reset({op:'groundExercise2'});setSpeed(0);});
  for(const c of await page.evaluate(supplyCases))check(c.ok,'地上補給: '+c.name,c.detail||'');
  for(const c of createGroundContext().run(`(${retreatCases.toString()})()`))check(c.ok,'地上補給: '+c.name);
  await checkGroundSupplyUI(page,check);
}
// npm test と写真 f～i が同じ実UIの固定場面を使う。
function setupSupplyUIScene(){
  reset({op:'groundExercise2'});setSpeed(0);endDeploy();select(null);hideTip();closePick();
  if(labelEnemy){labelEnemy.el.classList.remove('label-picked');labelEnemy=null;}
  document.body.classList.remove('nolabels');groundView='all';
  for(const f of fleets.filter(f=>f.groundAirTransit)){
    for(let i=0;i<400&&f.groundAirTransit;i++)groundAirMotion(f,.05);
    if(f.groundAirState)throw new Error(f.name+'の初期進入が終わらない');
  }
  fleets.forEach((f,i)=>{f.stance='evade';groundClearOrders(f);if(!f.embarked)f.pos.copy(groundPoint(5+i%8*2,33));if(Number.isFinite(f.groundMorale))f.groundMorale=groundMoraleMax(f);if(Number.isFinite(f.groundSupply))f.groundSupply=100;});
  const mine=fleets.filter(f=>f.team===0),land=mine.find(f=>f.groundKind==='infantry'),vehicle=mine.find(f=>f.groundKind==='vehicle'),air=mine.find(f=>f.groundKind==='fighter'),exempt=mine.find(f=>!groundSupplyLand(f)&&!groundSupplyAir(f));   // W.A.S. は #496 から補給の対象
  land.groundMorale=.72*groundMoraleMax(land);land.groundSupply=24;vehicle.groundMorale=.4*groundMoraleMax(vehicle);vehicle.groundSupply=80;air.groundSupply=58;
  [land,air,exempt].forEach((f,i)=>{f.pos.copy(groundPoint(16+i*2,26));f.pos.y=groundUnitHeight(f);});
  // 保存データは触らず、見出しの平均/最低と航空だけの大隊を確かめる。
  const companies=mine.map(f=>{f.companyId='supplyUI'+f.id;return {id:f.companyId,name:f.name,kind:f.groundKind};});
  groundOrg={companies,battalions:[{id:'supplyUILand',name:'第1 大隊',companies:[land.companyId,vehicle.companyId]},{id:'supplyUIAir',name:'第2 航空大隊',companies:[air.companyId]}],brigades:[{id:'supplyUIBrigade',name:'第1 旅団',battalions:['supplyUILand','supplyUIAir']}]};
  buildRoster();updateRoster();
  camAnim=null;const at=groundPoint(18,26);controls.target.copy(at);camera.position.copy(at).add(new THREE.Vector3(0,65,65*.35));camera.lookAt(at);controls.update();camera.updateMatrixWorld(true);
  groundUpdateSight();groundDraw();groundFogDraw(true);fleets.forEach(f=>updateFleetLabel(f,false,''));
  return {land:land.id,air:air.id,exempt:exempt.id,tile:land.btn.id};
}
async function checkGroundSupplyUI(page,check){
  await page.mouse.move(5,450);
  const ids=await page.evaluate(setupSupplyUIScene);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const initial=await page.evaluate(({land,air,exempt})=>{
    const units=[land,air,exempt].map(id=>fleets.find(f=>f.id===id)),[f,a,x]=units,visible=el=>getComputedStyle(el).display!=='none';
    const fits=(child,parent)=>{const c=child.getBoundingClientRect(),p=parent.getBoundingClientRect();return c.width>0&&c.left>=p.left-.5&&c.right<=p.right+.5&&c.top>=p.top-.5&&c.bottom<=p.bottom+.5;};
    const textFits=tile=>{const box=tile.getBoundingClientRect(),walker=document.createTreeWalker(tile,NodeFilter.SHOW_TEXT);let node;while(node=walker.nextNode()){if(!node.textContent.trim())continue;const range=document.createRange();range.selectNodeContents(node);for(const r of range.getClientRects())if(r.left<box.left-.5||r.right>box.right+.5||r.top<box.top-.5||r.bottom>box.bottom+.5)return false;}return true;};
    const tiles=fleets.filter(u=>u.btn).map(u=>u.btn),mark=f.el.querySelector('.mk2');
    return {
      map:mark.querySelectorAll('.ground-track').length===2&&!!mark.querySelector('[data-meter="groundSupply"][data-low="true"]')&&[...mark.querySelectorAll('.ground-track')].every(b=>fits(b,mark))&&!visible(f.el.querySelector('.nm')),
      tile:f.btn.querySelectorAll('.ground-track').length===2&&!f.btn.textContent.includes('%')&&!f.btn.textContent.includes('士気')&&!f.btn.textContent.includes('補給')&&rosterTip.hidden,
      air:[a.el,a.btn].every(e=>e.querySelectorAll('.ground-track').length===1&&!e.querySelector('[data-meter="groundMorale"]')),
      exempt:[x.el,x.btn].every(e=>!e.querySelector('.ground-track'))&&!x.btn.textContent.includes('対象外'),
      widths:tiles.every(b=>textFits(b)&&[...b.querySelectorAll('.ground-track')].every(t=>fits(t,b)))&&[...document.querySelectorAll('.ground-rhead')].every(textFits),
      summaries:[...document.querySelectorAll('.ground-summary')].every(s=>s.querySelector('.ground-track')&&!s.textContent.trim()&&[...s.querySelectorAll('.ground-track')].every(b=>fits(b,s))),
      low: getComputedStyle(mark.querySelector('[data-low="true"]')).outlineStyle==='dashed'
    };
  },ids);
  for(const [key,ok] of Object.entries(initial))check(ok,'地上補給UI: '+key,JSON.stringify(initial));
  // 実際に描画された名札の位置へマウスを動かす。
  const hoverMap=async()=>{const p=await page.evaluate(id=>{const r=fleets.find(f=>f.id===id).el.querySelector('.mk2').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};},ids.land);await page.mouse.move(p.x,p.y);};
  await hoverMap();
  check(await page.evaluate(id=>{const nm=fleets.find(f=>f.id===id).el.querySelector('.nm');return getComputedStyle(nm).display!=='none'&&nm.textContent.includes('士気 72%　補給 24%');},ids.land),'地上補給UI: 名札のマウスで数値');
  await page.mouse.move(5,450);
  check(await page.evaluate(id=>{const f=fleets.find(f=>f.id===id);select(f);const nm=f.el.querySelector('.nm'),ok=getComputedStyle(nm).display!=='none'&&nm.textContent.includes('士気 72%　補給 24%');select(null);return ok;},ids.land),'地上補給UI: 選択した名札にも数値');
  await page.hover('#'+ids.tile);
  check(await page.evaluate(()=>!rosterTip.hidden&&rosterTip.textContent.includes('士気 72%　補給 24%')),'地上補給UI: 一覧のマウスで数値');
  const airTile=await page.evaluate(id=>fleets.find(f=>f.id===id).btn.id,ids.air);
  await page.hover('#'+airTile);
  check(await page.evaluate(()=>!rosterTip.hidden&&!rosterTip.textContent.includes('士気')&&rosterTip.textContent.includes('補給 58%')),'地上補給UI: 航空タイルのマウスは補給だけ');
  const exemptTile=await page.evaluate(id=>fleets.find(f=>f.id===id).btn.id,ids.exempt);
  await page.hover('#'+exemptTile);
  check(await page.evaluate(()=>!rosterTip.hidden&&rosterTip.textContent.includes('対象外')&&!rosterTip.textContent.includes('%')),'地上補給UI: 対象外はマウスの説明へ');
  await page.hover('[data-id="supplyUILand"] > .ground-rhead');
  check(await page.evaluate(()=>!rosterTip.hidden&&rosterTip.textContent.includes('士気 56%（最低40%）　補給 52%（最低24%）')),'地上補給UI: 大隊のマウスで平均と最低値');
  await page.hover('[data-id="supplyUIAir"] > .ground-rhead');
  check(await page.evaluate(()=>!rosterTip.hidden&&!rosterTip.textContent.includes('士気')&&rosterTip.textContent.includes('補給 58%')),'地上補給UI: 航空大隊のマウスは補給だけ');
  await page.mouse.move(5,450);
  await page.evaluate(()=>{const node=groundRosterNodes.find(n=>n.item.id==='supplyUIBrigade');node.item.open=false;buildRoster();updateRoster();});
  check(await page.evaluate(()=>!document.querySelector('[data-level="battalions"]')&&document.querySelectorAll('.ground-summary .ground-track').length===2),'地上補給UI: 閉じた旅団にも集約の棒');
  await page.hover('[data-id="supplyUIBrigade"] > .ground-rhead');
  check(await page.evaluate(()=>!rosterTip.hidden&&rosterTip.textContent.includes('補給 54%（最低24%）')),'地上補給UI: 閉じた旅団のマウスで平均と最低値');
  await page.mouse.move(5,450);
  await page.evaluate(()=>{reset({op:'charybdis'});setSpeed(0);const f=fleets.find(f=>f.el.querySelector('.mk2'));updateFleetLabel(f,false,'');});
  check(await page.evaluate(()=>!document.querySelector('.fleet-label .ground-track')&&!document.querySelector('.ground-label-values')&&!rosterEl.classList.contains('ground-roster')),'地上補給UI: 宇宙の名札に棒や数値を追加しない');
}
module.exports={supplyCases,nodeChecks,checkGroundSupply,setupSupplyUIScene,checkGroundSupplyUI};
if(require.main===module)(async()=>{
  const rows=nodeChecks(),failed=rows.filter(r=>!r.ok);
  for(const r of failed)console.error('| 失敗 | '+r.name+' |');
  console.log(`| 地上補給 | ${rows.length-failed.length}/${rows.length} 成功 |`);
  assert.equal(failed.length,0);
  if(!process.argv.includes('--browser'))return;
  const {openGame,ROOT}=require('../tools/browser.cjs');
  const {browser,page,errors}=await openGame();
  try{
    await page.goto('file://'+ROOT+'/index.html?ground=exercise2');
    await checkGroundSupply(page,(ok,name,detail)=>{
      console.log((ok?'✓ ':'✗ ')+name+(!ok&&detail?' '+detail:''));
      if(!ok)process.exitCode=1;
    });
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
