// node tools/beijiang-sim.cjs [idle|free|zero|play|keep ...] （SEED で乱数種を変更）
// 1ステップは台本の判定周期と同じ0.5ゲーム秒。free だけ最初の期限を外す。
const {openGame}=require('./browser.cjs');
const assert=require('node:assert/strict');
const cases=['idle','free','zero','play','keep'];

function run({profile,seed}){
  let rng=seed;
  Math.random=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
  const check=(ok,msg)=>{if(!ok)throw Error(profile+' '+gameSec+'s '+msg);};
  const o=WOS_DATA.operations.find(o=>o.id==='beijiang');
  const org={companies:[],battalions:[],brigades:[]};
  o.testForces.battalions.forEach((rows,i)=>{
    const id='tb'+i;
    org.battalions.push({id,name:'大隊'+i,companies:[]});
    for(const [kind,n] of rows)WOS_GROUND_ORG.addCompany(org,id,kind,n);
  });
  const play=!['idle','free'].includes(profile),stage=profile==='zero'?0:o.testForces.stage;
  o.npcSeed=seed;
  autoMode=false;
  reset({op:o.id,groundOrg:org,groundResearch:Object.fromEntries(org.companies.map(c=>[c.kind,stage]))});
  if(talking)endTalk();
  setSpeed(0);endDeploy();
  const r=groundScriptState,d=groundData(),me=fleets.filter(f=>f.team===0&&!f.ally&&!f.groundDrone);
  const site=id=>groundSites.find(s=>s.id===id);
  const bridge=id=>groundBridges.find(b=>b.id===id);
  const cell=(x,y)=>d.terrain.cells[Math.floor(y/d.meta.cellKm)*d.terrain.cols+Math.floor(x/d.meta.cellKm)];
  const dry=(x,y)=>groundPass(x,y,'vehicle',false)&&cell(x,y)!=='山岳'&&d.water.rivers.every(river=>{
    const a=groundRiverAt(x,y,river);
    return a.dist>=a.width/2+.12;
  });
  check(me.length===13&&me.reduce((n,f)=>n+f.groundPlatoons,0)===41,'試遊編成');
  check(o.stage===.25&&o.testForces.stage===.25,'stage');
  check(o.briefing.midop.slides.some(s=>s.code==='P-05'),'差し込み命令');
  const events=o.groundScript.events,actions=events.flatMap(e=>e.do);
  const spec=actions.find(a=>a.bridge).bridge,plan=groundBridgePlan(groundPoint(...spec.at));
  check(!plan.reason&&plan.width<=.3&&plan.river==='zhenjiang'&&site('H').y<plan.y,'H 架橋');
  for(const b of d.objects.opBridgeSites){
    check(bridge(b.id)?.complete&&groundPass(...b.at,'vehicle'),'初期橋 '+b.id);
  }
  for(const u of [...o.quick,...o.groundAllies,...o.enemies,...actions.flatMap(a=>a.spawn?.units||[])]){
    if(u.at)check(dry(...u.at),u.name+' '+u.at);
  }
  for(const f of groundSortieForces(o,org).fleets)check(dry(groundMapX(f.pos[0]),groundMapY(f.pos[1])),f.name);
  const base=site('F'),radius=o.groundSortie.radiusKm;
  let slots=0;
  for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++){
    const dx=1.5*i,dy=1.5*j;
    if(Math.hypot(dx,dy)>radius)continue;
    check(dry(base.x+dx,base.y+dy),'F 出撃候補 '+[dx,dy]);slots++;
  }
  const rates={};
  for(const s of groundSites){
    const node=groundSupplyNet.nodes[groundSupplyNet.sites.get(s)];
    check(node&&groundPass(s.x,s.y,'vehicle')&&cell(s.x,s.y)==='平地',s.id+' 地形・補給網');
    rates[s.id]=s.owner==null?Math.max(...node.rates):node.rates[s.owner];
    check(rates[s.id]===(s.owner==null?0:1),s.id+' 初期補給');
  }
  if(profile==='free')r.overrides.lose=o.groundScript.lose.filter(l=>l.when.all?.[0].at!==210);
  const move=(f,id)=>{if(f.alive)order(f,{type:'move',dest:site(id).pos.clone()});};
  // 浅瀬・丘陵の両方へ先に車両を送り、自走砲は主橋の爆破窓まで馬壩で待つ。
  if(play)me.forEach((f,i)=>{
    if(i!==12&&i!==9)move(f,[0,2,4,6,7].includes(i)?'C':'E');
  });
  const changes=[],previous=Object.fromEntries(groundSites.map(s=>[s.id,s.owner]));
  const times={},startHP=me.reduce((n,f)=>n+f.hpPool,0);
  let sentBack=false,shots=0;
  while(!over&&gameSec<1441){
    step(.5/groundRuleSet().movement.timeScale);
    groundForceCheck();
    for(const s of groundSites)if(previous[s.id]!==s.owner){
      changes.push([gameSec,s.id,s.owner]);previous[s.id]=s.owner;
    }
    if(!bridge('B'))times.Bdown??=gameSec;
    if(!bridge('D'))times.Ddown??=gameSec;
    if(bridge('hBridge'))times.start??=gameSec;
    if(bridge('hBridge')?.complete)times.built??=gameSec;
    if(gameSec===330)check(!groundPass(20.202,61.552,'vehicle'),'D 落橋後の車両通行');
    if(gameSec===930)check(fleets.filter(f=>f.force==='armorBde').length===5&&r.done.dawn===930&&r.flashOrders==='midop','増援・緊急命令');
    if(gameSec===320)times.picket=fleets.filter(f=>f.force==='picket'&&f.alive).map(f=>[groundMapX(f.pos.x),groundMapY(f.pos.z)].map(x=>+x.toFixed(2)));
    if(gameSec===810)times.was=fleets.filter(f=>f.force==='crossing'&&f.groundKind==='was'&&f.alive&&f.order?.dest).map(f=>[groundMapX(f.order.dest.x),groundMapY(f.order.dest.z)].map(x=>+x.toFixed(2)));
    if(!play)continue;
    // 第2梯団の初撃後、渡しに損害が出たら浅瀬から予備を戻す。
    if([1190,1290,1360].includes(gameSec)&&groundCapturePoints(site('H'),0)<2){
      for(const i of [0,6,7,5,3])move(me[i],'H');
    }
    if(profile!=='keep'&&gameSec>=320&&gameSec<390&&gameSec%4===0&&bridge('B')&&me[9].alive)
      shots+=groundStrikeCommand([me[9]],groundPoint(37.99,44.814));
    if(gameSec===390)move(me[9],'E');
    // 夜明けの逆襲に先立って橋頭堡を砲撃。友軍の突入前に射撃を終える。
    if(gameSec>=830&&gameSec<915&&gameSec%10===0&&me[9].alive)
      groundStrikeCommand([me[9]],groundPoint(...spec.at));
    if(gameSec===930)for(const i of [0,1,3,5,6,7,11])move(me[i],'H');
    if(!sentBack&&gameSec===Math.ceil(r.done.metH)+9){
      for(const i of [0,6,7])move(me[i],'C');
      sentBack=true;
    }
  }
  for(const f of fleets.filter(f=>!f.groundDrone)){
    check(Object.values(f.groundTechStage).every(v=>v===(me.includes(f)?stage:.25)),f.name+' 研究');
  }
  const alive=me.filter(f=>f.alive),hpPct=Math.round(100*alive.reduce((n,f)=>n+f.hpPool,0)/startHP);
  return {profile,seed,stage,rates,slots,width:plan.width,changes,times,shots,events:r.done,end:gameSec,
    result:r.result?.side,reason:r.result?.label,alive:alive.length,hpPct};
}

(async()=>{
  const {page,browser,errors}=await openGame({width:1600,height:900});
  const seed=Number(process.env.SEED||1);
  try{
    for(const profile of process.argv.length>2?process.argv.slice(2):cases){
      assert(cases.includes(profile));
      const data=await page.evaluate(run,{profile,seed});
      console.log(JSON.stringify(data));
      assert.deepEqual(errors,[]);
      try{
        const {events:e,times:t,end,result,reason}=data;
        if(profile==='idle'){
          assert.equal(result,'lose');assert.equal(end,210);assert.equal(reason,'浅瀬と丘陵に布陣できなかった');
        }else if(profile==='free'){
          assert.equal(reason,'本営 A 喪失');
          for(const id of ['C','H'])assert(data.changes.some(([,s,team])=>s===id&&team===1));
        }else{
          assert.equal(result,'win');assert.equal(end,1440);
          assert(e.metC<=210&&e.metE<=210&&e.metH<=1200&&e.counter>=930);
          assert.equal(e.second,Math.min(1200,e.metH+30));
          assert.equal(t.Ddown,330);assert.equal(t.start,570);
          assert(profile==='keep'?t.Bdown==null:data.shots>0&&t.Bdown>=320&&t.Bdown<=390);
          for(const [id,at] of Object.entries({contact:120,withdraw:290,clear:320,demolition:330,rush:345,feint:360,
            heat:420,ford:480,bridge:570,night:660,infiltrate:810,dawn:930,final:1200,slow:1380}))assert.equal(e[id],at,id);
        }
        console.log('PASS',profile);
      }catch(e){
        console.error('FAIL',profile,e.message);
        process.exitCode=1;
      }
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
