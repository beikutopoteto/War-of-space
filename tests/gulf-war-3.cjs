/* 第二章 第1節「ホルムズ撤退」（gulfWar3）のNode単体検証。地形・固定8中隊・友軍・輸送船団・台本勝敗を確かめる。 */
const assert=require('node:assert/strict');
const {createGroundContext}=require('./ground-landing.cjs');

function nodeChecks(){
  const {ctx,read,run}=createGroundContext();
  const hud=read('battle/hud.js');
  run(hud.slice(hud.indexOf('function clockMin('),hud.indexOf('function setPhase(')));
  ctx.URLSearchParams=URLSearchParams;ctx.location={search:''};
  const stubEl=()=>{const e={classList:{add(){},remove(){},toggle(){},contains:()=>false},matches:()=>false,insertAdjacentHTML(){},setAttribute(){},toggleAttribute(){},addEventListener(){},remove(){},appendChild(){},hidden:false,disabled:false,style:{},dataset:{},textContent:'',innerHTML:'',querySelectorAll:()=>[],querySelector:()=>stubEl(),getContext:()=>({fillRect(){},clearRect(){},beginPath(){},arc(){},fill(){},stroke(){},moveTo(){},lineTo(){},save(){},restore(){},createImageData:(w,h)=>({data:new Uint8ClampedArray(Math.max(1,w*h*4))}),putImageData(){},drawImage(){},fillText(){},measureText:()=>({width:10})})};return e;};
  ctx.document.getElementById=stubEl;
  ctx.document.createElement=stubEl;
  const label=ctx.mkUnitLabel;
  ctx.mkUnitLabel=(...args)=>{const el=label(...args);el.classList=stubEl().classList;return el;};
  ctx.scene=new ctx.THREE.Scene();
  ctx.renderer={capabilities:{getMaxAnisotropy:()=>1},maxTextureSize:4096};
  ctx.controls={target:new ctx.THREE.Vector3(),update(){}};
  ctx.camera=new ctx.THREE.PerspectiveCamera();
  ctx.TEAM_COL=[0x7fc8ff,0xff6a45,0x64f0b0,0xffd166].map(c=>new ctx.THREE.Color(c));
  Object.assign(ctx,{
    labelsEl:{appendChild(){}},
    proj:p=>({x:p.x,y:p.z,z:0}),
    SHIP_SIZE:Object.fromEntries(ctx.WOS_DATA.ships.map(s=>[s.id,s.scale*1.2])),
    autoMode:false,
    over:false,
    outcome:null,
    ended:[],
    radio:[]
  });
  run(`
    groundHud=()=>{};
    groundSightInit=()=>{};
    groundSites=[];
    groundTerritory=null;
    buildRoster=()=>{};
    updateRoster=()=>{};
    updateGoal=()=>{};
    logEvent=(...line)=>radio.push(line);
    globalThis.opClock=()=>gameSec*groundRuleSet().clock.minutesPerSecond;
    groundBoard=new THREE.Group();
    groundVisuals=new THREE.Group();
    globalThis.shipMeshes=[0,1,2,3].map(()=>Object.fromEntries(Object.keys(SHAPES).map(k=>[k,new THREE.Mesh(shapeGeo(k),new THREE.MeshStandardMaterial())])));
    globalThis.craftMeshes=[0,1,2,3].map(()=>Object.fromEntries(Object.keys(CRAFT_SHAPES).map(k=>[k,new THREE.Mesh(craftGeo(k),new THREE.MeshStandardMaterial())])));
    globalThis.end=win=>{over=true;outcome=!!win;ended.push(!!win);};
    globalThis.setupGulfWar3=()=>{
      gameSec=0;over=false;outcome=null;ended.length=0;radio.length=0;fid=1;autoMode=false;
      op=WOS_DATA.operations.find(o=>o.id==='gulfWar3');
      lastCfg={op:'gulfWar3'};
      groundTerrainId=op.ground;groundDimensionCache=null;groundBridges=[];groundBridgeRevision++;
      rebuildGroundRuleSet();groundSetupCoordinates();
      groundForests=[];groundBuildings=[];
      const {fleets:spec,enemies}=groundResolveForces(op,lastCfg);
      fleets=[...spec.map(o=>makeFleet(0,o)),...enemies.map(o=>makeFleet(1,o))];
      groundAlliesDeploy();
      groundInitOrg(null);
      groundInit();
      groundScriptReset();
      npcGroundInit();
      groundUpdateSight();
    };
    setupGulfWar3();
  `);

  const rows=[],check=(name,code)=>{assert.equal(run(code),true,name);rows.push({name,ok:true});};

  check('友軍の戦闘機は守備の組を分担し、視界の縁を含む2〜4区画を巡回し、組の移動で選び直す',`(()=>{
    const commander=npcGroundState.commanders.get('0:ally');
    const fighters=fleets.filter(f=>f.ally&&f.groundKind==='fighter');
    for(const f of fighters)groundAirFinishTransit(f);
    const update=()=>npcGroundGroupStep(commander);
    update();
    const [f,g]=fighters,group=commander.airGroups.get(f.id),before=f.groundAirPatrol;
    if(!before?.defend||!g.groundAirPatrol?.defend||group.id===commander.airGroups.get(g.id)?.id)return false;
    // 2026-12-08 ユーザー決定: NPC の戦闘機は、航空機以外の味方の視界の縁を含む2〜4区画を巡回する（組の中心の区画とは限らない）
    const edges=groundNonAirSightEdges(0);
    if(before.keys.size<2||before.keys.size>4||![...before.keys].some(k=>edges.sectors.has(k)))return false;
    const enemy=fleets.find(u=>u.team===1&&u.groundKind==='fighter');
    groundAirFinishTransit(enemy);
    enemy.groundVisible[0]=true;
    // 巡回している区画の中の敵機は迎え撃ち、巡回の外へ出た敵機は追わない
    const grid=groundAirSectorGrid(),cell=grid.cells.get([...before.keys][0]);
    enemy.pos.copy(cell.center);f.pos.copy(cell.center);
    if(!groundAirPatrolTarget(f,enemy,null))return false;
    const outKey=[...before.keys].flatMap(k=>grid.cells.get(k).neighbors).find(k=>k&&!before.keys.has(k)&&grid.cells.has(k));
    if(!outKey)return false;
    enemy.pos.copy(grid.cells.get(outKey).center);
    if(groundAirPatrolDistance(before.route,enemy.pos)>12*GROUND_SCALE||
       groundAirPatrolTarget(f,enemy,enemy))return false;
    update();
    if(f.groundAirPatrol!==before)return false;
    for(const u of fleets.filter(u=>group.unitIds.has(u.id)))u.pos.copy(groundPoint(30,30));
    update();
    const moved=f.groundAirPatrol!==before&&f.groundAirPatrol.keys.size>=2&&f.groundAirPatrol.keys.size<=4;   // 組が巡回の外へ出たら選び直す
    setupGulfWar3();
    return moved;
  })()`);

  check('1組の攻撃機も目標変更で巡回を更新し、帰投中は元の飛行任務を保つ',`(()=>{
    const c={team:0,debugAuto:true},f=fleets.find(u=>u.team===0&&u.groundKind==='attack');
    groundAirFinishTransit(f);
    const infantry=fleets.find(u=>u.team===0&&!u.ally&&u.groundKind==='infantry');
    const group={id:1,unitIds:new Set([f.id,infantry.id]),target:'A',plan:{tasks:[]}};
    const sit=npcGroundSituation(npcGroundState.commanders.get('0:ally'));
    const update=()=>npcGroundPatrolGroups(c,sit,[group]);
    const key=id=>groundAirSectorAt(groundSites.find(s=>s.id===id).pos).key;
    update();
    const before=f.groundAirPatrol;
    if(!before?.keys.has(key('A')))return false;
    group.target='H';f.groundAirState='out';update();
    if(f.groundAirPatrol!==before)return false;
    f.groundAirState=null;update();
    const moved=f.groundAirPatrol!==before&&f.groundAirPatrol.keys.has(key('H'));
    setupGulfWar3();
    return moved;
  })()`);

  check('作戦データとkuwaitSouthの座標・章立て',`op.id==='gulfWar3'&&op.chapter==='第二章 第1節'&&op.requires==='tutorial2'&&op.forces==='fixed'&&op.stage===0&&op.ground==='kuwaitSouth'&&op.name==='ホルムズ撤退'`);

  check('初回報酬450・再編資金なし',`op.reward===450&&op.aid==null`);

  check('作戦時計は06:00に始まり、日付をまたいで翌06:00まで進む',`(()=>{
    const start=clockStr()==='06:00'&&dateStr()==='A.E. 45.09.08';
    gameSec=1079;
    const beforeMidnight=clockStr()==='23:59'&&dateStr()==='A.E. 45.09.08';
    gameSec=1080;
    const midnight=clockStr()==='00:00'&&dateStr()==='A.E. 45.09.09';
    gameSec=1440;
    const finish=clockStr()==='06:00'&&dateStr()==='A.E. 45.09.09';
    gameSec=0;
    return start&&beforeMidnight&&midnight&&finish;
  })()`);

  check('盤外の地形は見た目のみで、陸・海・空の移動には使わない',`(()=>{
    const d=groundData(), {widthKm,heightKm}=groundDimensions();
    return widthKm===96&&heightKm===72&&d.scenery.marginKm===160&&
      groundInside(106,-10,d.scenery.sea)&&!groundInside(60,-10,d.scenery.sea)&&
      !groundPass(60,-10,'vehicle')&&!groundPass(106,-10,'sea')&&!groundPass(106,-10,'air')&&
      !groundPass(1,40,'vehicle')&&!groundPass(1,40,'air');
  })()`);

  check('港拠点の多角形を占拠・勢力圏・補給で共有する',`(()=>{
    const harbor=groundSites.find(s=>s.id==='A');
    const inside=[58.3,64.6],outside=[55.6,67.0];
    const walker=fleets.find(f=>f.team===0&&f.groundKind==='infantry');
    const original=walker.pos.clone();
    const baseline=groundCapturePoints(harbor,0);
    walker.pos.copy(groundPoint(...inside));
    const added=groundCapturePoints(harbor,0)===baseline+1;
    walker.pos.copy(groundPoint(...outside));
    const excluded=groundCapturePoints(harbor,0)===baseline;
    walker.pos.copy(original);
    return added&&excluded&&groundCaptureIncludes(harbor,...harbor.area[1])&&
      groundCircleAt(...inside)===harbor&&groundInfluenceAt(...inside)===harbor&&
      groundCircleAt(...outside)===null&&groundInfluenceAt(...outside)===null;
  })()`);

  check('市街地と占領拠点は別データで、シュアイバ市街と本営は同じ位置に置ける',`(()=>{
    const d=groundData(),town=d.objects.settlements.find(s=>s.id==='shuaiba-port');
    const a=groundSites.find(s=>s.id==='A');
    return d.objects.settlements.every(s=>!s.site&&groundPass(s.x,s.y,'vehicle'))&&
      groundCaptureIncludes(a,town.x,town.y)&&town.x===a.x&&town.y===a.y;
  })()`);

  check('30号線から港の岸壁まで陸上の道路で接続し、埠頭は岸壁から張り出す',`(()=>{
    const d=groundData(),road=d.objects.roads.find(r=>r.id==='シュアイバ港アクセス道路');
    const r30=d.objects.roads.find(r=>r.id.startsWith('30号線'));
    const h=d.scenery.harbor,quay=[...h.quay,h.quay[0]];
    return groundDistance(...road.points[0],r30.points)<.02&&
      road.points.slice(1).every(([x,y],i)=>Array.from({length:33},(_,j)=>j/32).every(t=>{
        const [a,b]=road.points[i];return groundPass(a+(x-a)*t,b+(y-b)*t,'vehicle');
      }))&&groundDistance(...road.points.at(-1),quay)<.3&&
      h.piers.length===3&&h.piers.every(p=>groundDistance(...p.from,quay)<.1&&!groundPass(...p.to,'vehicle'));
  })()`);

  check('中央市街の外周を一周でき、西・南・東から市内につながる',`(()=>{
    const roads=groundData().objects.roads;
    const points=name=>roads.find(r=>r.id==='サバ・アル・アハマド'+name).points;
    const touches=(line,p)=>line.some(([x,y])=>x===p[0]&&y===p[1]);
    const west=points('外周道路'),east=points('外周道路（東）');
    const north=points('南東道路'),south=points('東道路'),city=points('市内道路');
    if(!touches(north,west[0])||!touches(south,west.at(-1))||
       !touches(south,east[0])||!touches(north,east.at(-1)))return false;
    return ['西連絡路','南連絡路','東街区連絡路'].every(name=>{
      const link=points(name),outer=name==='東街区連絡路'?east:west;
      return touches(outer,link[0])&&touches(city,link.at(-1))||
        touches(city,link[0])&&touches(outer,link.at(-1));
    });
  })()`);

  check('外周道路は北口と西口から306号線に接続する',`(()=>{
    const roads=groundData().objects.roads;
    const points=id=>roads.find(r=>r.id===id).points;
    const trunk=points('306号線');
    const ring=points('サバ・アル・アハマド外周道路');
    const link=points('サバ・アル・アハマド306号線連絡路');
    const touches=(line,p)=>line.some(([x,y])=>x===p[0]&&y===p[1]);
    return touches(trunk,ring[0])&&touches(trunk,link[0])&&touches(ring,link.at(-1));
  })()`);

  check('中央市街の集散路が外周へ北5本・南5本、東街区から南へ1本つながる',`(()=>{
    const d=groundData(),mapRoadSpecs=d.objects.roads.map(r=>({id:r.id,pts:r.points}));
    const bySide=(id)=>{
      const spec=d.objects.settlements.find(s=>s.id===id);
      const water=(x,y)=>!groundPass(x,y,'vehicle');
      const layout=districtPlan({
        clip:spec.clip,tier:spec.tier,angle:spec.angle,seed:d.meta.seed,target:0,
        wet:(x,y)=>water(x,y)||!groundInside(x,y,spec.clip),water,edgeLinks:spec.edgeLinks,
        mapRoadSpecs,mapRoads:mapRoadSpecs.map(r=>r.pts)
      });
      const counts={north:0,south:0};
      for(const road of layout.roads){
        if(road.cls!=='col'||groundInside(...road.pts.at(-1),spec.clip))continue;
        const side=road.pts.at(-1)[1]>road.pts[0][1]?'north':'south';
        const target=mapRoadSpecs.find(r=>r.id===spec.edgeLinks[side]);
        if(target&&groundDistance(...road.pts.at(-1),target.pts)<1e-6)counts[side]++;
      }
      return counts;
    };
    const city=bySide('sabah-al-ahmad'),east=bySide('sabah-al-ahmad-east');
    return city.north===5&&city.south===5&&east.north===0&&east.south===1;
  })()`);

  check('各町の外周バイパスは既設道路に両端でつながり、陸上を通る',`(()=>{
    const roads=groundData().objects.roads;
    const path=id=>roads.find(r=>r.id===id)?.points;
    const connections=[
      ['アハマディ・ファハヒール外周道路','ブルガン油田道路','30号線（ファハヒール高速道路）'],
      ['ファハヒール・シュアイバ海岸側外周道路','30号線（ファハヒール高速道路）','シュアイバ港アクセス道路'],
      ['アリー・サバーフ外周道路','40号線','30号線（ファハヒール高速道路）'],
      ['キラン外周道路','40号線','キラン連絡路'],
      ['アル・ワフラ外周道路','ワフラ道路','309号線']
    ];
    return connections.every(([name,start,end])=>{
      const points=path(name);
      if(!points||!path(start)?.some(p=>p.join()===points[0].join())||
         !path(end)?.some(p=>p.join()===points.at(-1).join()))return false;
      return points.slice(1).every(([x,y],i)=>{
        const [a,b]=points[i],steps=Math.ceil(Math.hypot(x-a,y-b)/.04);
        return Array.from({length:steps+1},(_,j)=>j/steps).every(t=>
          groundPass(a+(x-a)*t,b+(y-b)*t,'vehicle'));
      });
    });
  })()`);

  check('固定8中隊（地上7＋支援攻撃機1・WASなし・研究段階0）がgroundOrgに入る',`(()=>{
    const mine=fleets.filter(f=>f.team===0&&!f.ally&&!f.ward);
    return mine.length===8&&groundOrg.companies.length===8&&
      mine.every(f=>groundDistanceTo(f,{pos:groundPoint(61.5,49)})<2.5*GROUND_SCALE)&&
      mine.filter(f=>f.band==='ground').length===7&&
      mine.filter(f=>f.groundKind==='attack'&&f.band==='low'&&f.groundAirExit).length===1&&
      mine.every(f=>f.groundKind!=='was'&&GROUND_TECH_KEYS.every(k=>f.groundTechStage?.[k]===0));
  })()`);

  check('sea:tr 輸送船モデルの形状・法線・頂点色が有効',`(()=>{
    const m=groundModelFor('sea:tr','earth'),g=groundShapeGeo('seaTR');
    return m?.key==='seaTR'&&!!g&&['position','normal','color'].every(k=>g.attributes[k].count===g.attributes.position.count&&[...g.attributes[k].array].every(Number.isFinite));
  })()`);

  check('友軍11隊（地上9・戦闘機2、ミント色）と撤退船団5隻は編成名簿・プレイヤー集計から除外',`(()=>{
    gameSec=1200;groundConvoyStep();
    const allies=fleets.filter(f=>f.team===0&&f.ally&&!f.groundConvoy);
    const convoy=fleets.filter(f=>f.groundConvoy);
    return allies.length===11&&allies.filter(groundSupplyLand).length===9&&allies.filter(f=>f.groundKind==='fighter').length===2&&
      allies.some(f=>f.groundKind==='mobileAA'&&f.groundHoldSite==='C')&&allies.every(f=>f.ward&&f.groundModel.children[0].material.emissive.equals(TEAM_COL[2]))&&
      convoy.length===5&&convoy.filter(f=>f.type==='tr').length===3&&
      convoy.filter(f=>['cl','ff'].includes(f.type)).length===2&&
      convoy.every(f=>f.ward&&f.ally&&f.dmg===0&&f.range===0&&f.stance==='evade'&&
        f.groundModel.children[0].material.emissive.equals(TEAM_COL[2]))&&
      fleets.filter(f=>f.team===0).every(f=>f.ally||f.companyId);
  })()`);

  check('初期の陸戦隊・友軍・敵は通行可能な地点に配置され、開幕に敵WASはいない',`(()=>{
    const okUnit=f=>f.band!=='ground'||groundPass(groundMapX(f.pos.x),groundMapY(f.pos.z),groundMoveKind(f));
    return fleets.every(okUnit)&&fleets.filter(f=>f.team===1).every(f=>f.groundKind!=='was');
  })()`);

  check('撤退船団5隻は02:00に南東沖に現れ、岸から15km以上東の沖を北上して06:00に最後尾がシュアイバ沖通過点を過ぎ、交戦・索敵・霧解除から外れる',`(()=>{
    setupGulfWar3();
    gameSec=1199.95;groundConvoyStep();
    if(fleets.some(f=>f.groundConvoy))return false;
    gameSec=1200;groundConvoyStep();groundConvoyStep();
    const convoy=fleets.filter(f=>f.groundConvoy);
    if(convoy.length!==5||!convoy.every(f=>f.pos.equals(f.groundConvoyRoute[0])))return false;
    const enemy=fleets.find(f=>f.team===1&&f.band==='ground');
    const enemyAir=fleets.find(f=>f.team===1&&f.groundKind==='fighter');
    const escort=convoy.find(f=>f.type==='cl');
    const tr=convoy.find(f=>f.type==='tr');
    enemy.pos.copy(tr.pos);tr.groundVisible=[true,true];enemy.groundVisible=[true,true];
    enemyAir.pos.copy(escort.pos);enemyAir.groundVisible=[true,true];escort.groundVisible=[true,true];
    const noCombat=!groundFireSolution(enemy,tr)&&!groundFireSolution(escort,enemy)&&
      !groundAASolution(escort,enemyAir)&&groundSightRange(tr)===0&&groundSightRange(escort)===0;
    const d=groundData(), {heightKm}=groundDimensions();
    const isSea=(x,y)=>groundPass(x,y,'sea')||groundInside(x,y,d.scenery.sea);
    const oldX=convoy.map(f=>f.pos.x),oldZ=convoy.map(f=>f.pos.z);
    for(gameSec=1200;gameSec<=1440;gameSec+=5){
      groundConvoyStep();
      if(!convoy.every(f=>{
        const x=groundMapX(f.pos.x), y=groundMapY(f.pos.z);
        return isSea(x,y)&&x>=84&&!groundCaptureIncludes(groundSites.find(s=>s.id==='A'),x,y);
      }))return false;
    }
    const rear=convoy.at(-1), rx=groundMapX(rear.pos.x), ry=groundMapY(rear.pos.z);
    const endNorth=convoy.every(f=>groundMapY(f.groundConvoyRoute.at(-1).z)>heightKm);
    return noCombat&&endNorth&&Math.abs(rx-87.8)<1.5&&Math.abs(ry-65.0)<1.0&&
      convoy.every((f,i)=>Math.hypot(f.pos.x-oldX[i],f.pos.z-oldZ[i])>5);
  })()`);

  check('沖合の船団は全12便・最大14隻で、景観の海を岸から15km以上離れて通る',`(()=>{
    setupGulfWar3();
    const d=groundData(), lanes=groundVisuals.userData.seaTraffic;
    const farCoasts=d.scenery.farLand.map(poly=>[...poly,poly[0]]);
    const coasts=[d.water.coast,d.scenery.coast,...farCoasts];
    const fleetCount=fleets.length, counts=lanes.map(()=>0), visible=lanes.map(()=>false);
    let peak=0;
    for(let now=0;now<=1440;now++){
      groundSeaTrafficDraw(now);
      let ships=now>=1200?5:0;
      for(const [i,{traffic,model}] of lanes.entries()){
        if(model.visible&&!visible[i])counts[i]++;
        visible[i]=model.visible;
        if(!model.visible)continue;
        ships+=model.children.length;
        // 同じ航路を繰り返すので、海上かどうかは各方向の最初の便で確かめる。
        if(now>=traffic.startSec+traffic.everySec)continue;
        for(const {position} of model.children){
          const x=groundMapX(model.position.x+position.x),y=groundMapY(model.position.z+position.z);
          if(!groundInside(x,y,d.scenery.sea)||d.scenery.farLand.some(poly=>groundInside(x,y,poly))||
            coasts.some(poly=>groundDistance(x,y,poly)<15))return false;
        }
      }
      peak=Math.max(peak,ships);
    }
    return lanes.length===2&&counts.every(n=>n===6)&&peak===14&&visible.every(v=>!v)&&fleets.length===fleetCount;
  })()`);

  check('友軍NPCは0:allyで動き、プレイヤー自走砲の間接自動砲撃を止めない',`(()=>{
    setupGulfWar3();
    const c=npcGroundState.commanders.get('0:ally');
    const pArt=fleets.find(f=>f.team===0&&!f.ally&&f.groundKind==='artillery');
    const aArt=fleets.find(f=>f.team===0&&f.ally&&f.groundKind==='artillery');
    const eArt=fleets.find(f=>f.team===1&&f.groundKind==='artillery');
    const sit=npcGroundSituation(c);
    npcGroundStep();
    const holders=fleets.filter(f=>f.ally&&!f.groundConvoy&&f.groundHoldSite);
    const onPost=holders.every(f=>{
      const h=npcGroundState.holds.get(f.id),s=groundSites.find(s=>s.id===f.groundHoldSite);
      return h?.z.id===s.id&&groundCaptureIncludes(s,groundMapX(h.dest.x),groundMapY(h.dest.z))&&
        !npcGroundHoldChase(f,fleets.find(e=>e.team===1));
    });
    return onPost&&!!c&&c.allyOnly&&!npcGroundState.commanders.has(0)&&
      !npcGroundFires(pArt)&&npcGroundFires(aArt)&&npcGroundFires(eArt)&&
      sit.units.length===11&&sit.units.every(u=>fleets.find(f=>f.id===u.id).ally&&!fleets.find(f=>f.id===u.id).groundConvoy)&&
      sit.lead.units.length===8;
  })()`);

  check('敵WASは19:00に投入され、敵の攻勢段階と友軍の後退は指定時刻・ズール喪失・アブドラ接近で切り替わる',`(()=>{
    setupGulfWar3();
    const initialEnemy=op.npc[1]?.intent?.type==='seize'&&op.npc[1]?.intent?.zones.join(',')==='F,E,D';
    groundSites.find(s=>s.id==='F').owner=1;gameSec=600;groundScriptStep(.05);
    const fallback=groundScriptIntent(0)?.posts?.F==='C'&&groundScriptIntent(0)?.zones.join(',')==='D,E,C,A';
    gameSec=719.5;groundScriptStep(.05);
    const beforeAdvance=groundScriptIntent(1)==null;
    gameSec=720;groundScriptStep(.05);
    const outerAdvance=groundScriptIntent(1)?.type==='seize'&&groundScriptIntent(1)?.zones.join(',')==='F,E,D,C,B';
    gameSec=779.5;groundScriptStep(.05);
    const before=fleets.some(f=>f.team===1&&f.groundKind==='was')||radio.some(line=>line[1].includes('W.A.S.'));
    gameSec=780;groundScriptStep(.05);
    const was=fleets.filter(f=>f.team===1&&f.groundKind==='was');
    const stillSecondLine=groundScriptIntent(0)?.zones.join(',')==='D,E,C,A';
    fleets.find(f=>f.team===1&&f.band==='ground').pos.copy(groundPoint(58.4,56.1));
    gameSec=781;groundScriptStep(.05);
    const intent=groundScriptIntent(0);
    groundSites.find(s=>s.id==='C').owner=1;gameSec=899.5;groundScriptStep(.05);
    const port=groundScriptIntent(0);
    const beforePortAssault=groundScriptIntent(1)?.zones.join(',')==='F,E,D,C,B';
    gameSec=900;groundScriptStep(.05);
    const portAssault=groundScriptIntent(1)?.type==='seize'&&groundScriptIntent(1)?.zones.join(',')==='A';
    return initialEnemy&&fallback&&beforeAdvance&&outerAdvance&&!before&&was.length===2&&was.every(f=>groundMapY(f.pos.z)<0)&&
      radio.some(line=>line[1].includes('W.A.S.'))&&stillSecondLine&&intent?.type==='hold'&&intent.zones.join(',')==='A,B,C'&&
      port?.zones.join(',')==='A,B'&&port.posts.C==='A'&&beforePortAssault&&portAssault;
  })()`);

  check('増援は指定時刻に盤外へ出現し、シュアイバ沖通過前の通信は05:00',`(()=>{
    setupGulfWar3();
    for(const [id,at,start,count] of [['flank',255,[40,-8],4],['wave2',450,[86,-12],3],['flankReserve',680,[40,-8],1]]){
      gameSec=at-.5;groundScriptStep(.05);
      if(groundScriptState.done[id]!==undefined)return false;
      const before=fleets.length;
      gameSec=at;groundScriptStep(.05);
      const added=fleets.slice(before);
      if(groundScriptState.done[id]!==at||added.length!==count||!added.every(f=>f.groundApproach)||
        groundDistanceTo(added[0],{pos:groundPoint(...start)})>1e-8)return false;
    }
    gameSec=1379.5;groundScriptStep(.05);
    if(radio.some(line=>line[1].includes('シュアイバ沖')))return false;
    gameSec=1380;groundScriptStep(.05);
    return clockStr()==='05:00'&&radio.some(line=>line[1].includes('シュアイバ沖')&&line[1].includes('06:00'));
  })()`);

  check('増援は盤外に出現し、境界から通常の移動・交戦・占領・索敵に戻る',`(()=>{
    setupGulfWar3();
    gameSec=74.5;groundScriptStep(.05);
    const wave=()=>fleets.filter(f=>f.name.includes('第2梯団'));
    if(wave().length)return false;
    gameSec=75;groundScriptStep(.05);
    const [f]=wave(),c=npcGroundState.commanders.get(1);
    const player=fleets.find(u=>u.team===0&&!u.ally);
    if(wave().length!==3||groundMapX(f.pos.x)!==86||groundMapY(f.pos.z)!==-12||
      !groundAbsent(f)||groundSeenBy(1,f)||groundCaptureCounts(f)||groundFireSolution(f,player)||
      npcGroundSituation(c).units.some(u=>u.id===f.id))return false;
    const start=f.pos.clone();
    groundStepMove(f,.5);
    if(!groundAbsent(f)||Math.abs(groundDistanceTo(f,{pos:start})-f.speed*3*.5)>1e-8)return false;
    groundStepMove(f,20);groundUpdateSight();
    const h=groundSites.find(s=>s.id==='H'),x=groundMapX(f.pos.x),y=groundMapY(f.pos.z);
    const entered=y>=0&&y<.01&&groundPass(x,y,groundMoveKind(f))&&!groundAbsent(f)&&groundCanCapture(f)&&
      groundSeenBy(1,f)&&groundCommandAllowed(f,'move')&&npcGroundSituation(c).units.some(u=>u.id===f.id)&&
      f.order?.groundEntry&&groundDistanceTo({pos:f.order.dest},h)<.01;
    groundStepMove(f,60);
    return entered&&!f.order&&npcGroundFree(f)&&groundDistanceTo(f,h)<.01;
  })()`);

  check('シュアイバ港Aの喪失と自軍8中隊全滅で敗北、翌06:00のA保持で勝利',`(()=>{
    setupGulfWar3();
    groundSites.find(s=>s.id==='A').owner=1;groundScriptStep(.05);
    const loseBySite=over===true&&outcome===false;
    setupGulfWar3();
    gameSec=1200;groundConvoyStep();
    for(const f of fleets)if(f.team===0&&!f.ally&&!f.ward){f.alive=false;f.hpPool=0;}
    groundScriptStep(.05);
    const loseByPlayerWipe=over===true&&outcome===false&&
      fleets.some(f=>f.team===0&&f.ally&&f.alive)&&fleets.some(f=>f.groundConvoy&&f.alive);
    setupGulfWar3();
    for(const f of fleets)if(f.team===1){f.alive=false;f.hpPool=0;}
    gameSec=1439.5;groundScriptStep(.05);
    const waiting=!over;
    gameSec=1440;groundScriptStep(.05);
    const winByHold=over===true&&outcome===true;
    return loseBySite&&loseByPlayerWipe&&waiting&&winByHold;
  })()`);

  check('作戦説明はfront形式（俯瞰3枚＋作戦5枚）で作戦の長さ内に収まり、W.A.S.を含まず、座標がviewBoxに入る',`(()=>{
    const b=op.briefing, d=groundData();
    const limit=op.groundScript.win.hold.until;
    if(!b||b.mapStyle!=='front'||!Array.isArray(b.slides)||b.slides.length!==10||!Array.isArray(b.groups)||b.groups.length!==5||b.duration!==limit)return false;
    const ov=b.overview, ovMap=ov?.mapId&&window.WOS_BRIEFING_MAPS?.[ov.mapId];
    if(!ov||!Array.isArray(ov.slides)||ov.slides.length!==5||!Array.isArray(ov.groups)||ov.groups.length!==3||!ovMap?.land?.length)return false;
    if(ov.groups.flatMap(g=>g.subs).join(',')!=='0,1,2,3,4'||b.groups.flatMap(g=>g.subs).join(',')!=='0,1,2,3,4,5,6,7,8,9')return false;
    const raw=JSON.stringify(b);
    if(/W\.?A\.?S\.?/i.test(raw))return false;
    const timesOk=b.slides.every(s=>Number.isFinite(s.from)&&Number.isFinite(s.to)&&s.from>=0&&s.from<=s.to&&s.to<=limit&&Array.isArray(s.frontLine)&&s.frontLine.length>=2&&!!s.force);
    const roadIds=new Set(d.objects.roads.map(r=>r.id));
    const roadsOk=Array.isArray(b.map?.roads)&&b.map.roads.length>0&&b.map.roads.every(id=>roadIds.has(id));
    const [vx,vy,vw,vh]=b.map.viewBox;
    const inView=([x,y])=>x>=vx&&x<=vx+vw&&-y>=vy&&-y<=vy+vh;
    const labelsOk=(b.map.labels||[]).every(l=>inView(l.at));
    const itemsOk=b.slides.every(s=>Array.isArray(s.items)&&s.items.every(item=>{
      if(item.type==='arrow') return Array.isArray(item.pts)&&item.pts.length>=2&&item.pts.every(inView);
      return Array.isArray(item.at)&&item.at.length===2&&inView(item.at);
    })&&(!s.convoy?.checkpoint||inView(s.convoy.checkpoint.at)));
    return timesOk&&roadsOk&&labelsOk&&itemsOk;
  })()`);

  return rows;
}

module.exports={nodeChecks};
if(require.main===module){
  const rows=nodeChecks();
  for(const r of rows)console.log((r.ok?'✓ ':'✗ ')+r.name);
  console.log(`gulfWar3 Node検証: ${rows.length}/${rows.length} 成功`);
}
