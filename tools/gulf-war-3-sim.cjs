/* 第二章 第1節「ホルムズ撤退」（gulfWar3）のブラウザ早送り釣り合わせ検証。
   3つの乱数種（1,2,3）で idle（操作なし→敗北）と play（遅滞＋後退操作→勝利）を順に実行し、結果を比較表で出す。
   実行: node tools/gulf-war-3-sim.cjs */
const {openGame}=require('./browser.cjs');
const END_SEC=1440; // 翌06:00

async function runCase(page,profile,seed){
  await page.evaluate(({seed})=>{
    let rng=(seed>>>0)||1;
    Math.random=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
    const idx=WOS_DATA.operations.findIndex(o=>o.id==='gulfWar3');
    WOS_DATA.operations[idx]={...WOS_DATA.operations[idx],npcSeed:seed};
    autoMode=false;
    reset({op:'gulfWar3'});
    if(talking)endTalk();
    setSpeed(0);
    endDeploy();
  },{seed});

  await page.evaluate(()=>{
    window._simSites=Object.fromEntries(groundSites.map(s=>[s.id,s.owner]));
    window._simCaptures=[];
    window._simOuterAt=null;
    window._nextCheck=0;
    let frontReady=false;
    const harbor=groundSites.find(s=>s.id==='A');
    window._simStep=function(untilSec,profile){
      const mine=()=>fleets.filter(f=>f.team===0&&!f.ally&&!f.ward&&f.alive&&f.hpPool>0);
      const enemies=()=>fleets.filter(f=>f.team===1&&f.alive&&f.hpPool>0);
      const seenEnemies=()=>enemies().filter(e=>groundSeenBy(0,e)&&!e.embarked&&!groundAbsent(e));
      const moveIf=(f,xKm,yKm)=>{
        if(!f||!f.alive||f.groundRout||f.groundRecover)return;
        const dest=groundPoint(xKm,yKm);
        if(f.order?.type==='move'&&f.order.dest&&groundDistanceTo({pos:dest},{pos:f.order.dest})<.05*GROUND_SCALE)return;
        if(groundDistanceTo(f,{pos:dest})<.15*GROUND_SCALE)return;
        order(f,{type:'move',dest});
      };
      const aiOrder=sec=>{
        const ps=mine(),seen=seenEnemies();
        const byName=re=>ps.find(f=>re.test(f.name));
        const inf1=byName(/^第1 強化歩兵/);
        const inf2=byName(/^第2 強化歩兵/);
        const hinf=byName(/重強化歩兵/);
        const tank=byName(/主力戦車/);
        const apc=byName(/装甲兵員輸送車/);
        const scout=byName(/斥候/);
        const art=byName(/自走砲/);
        const air=byName(/攻撃航空/);
        const done=groundScriptState.done;
        const secondLine=done.secondLine!==undefined||sec>=600; // ズール喪失、または計画上の16:00
        const threatened=done.outerDefense!==undefined||sec>=900; // アブドラへの敵接近、または計画上の21:00
        const cLost=groundSites.find(s=>s.id==='C').owner!==0;
        const port=sec>=1260; // 翌03:00 港湾確保
        let airPost;
        if(port){
          moveIf(inf1,57.1,64.7);
          moveIf(inf2,56.1,65.0);
          moveIf(hinf,56.9,62.8);
          moveIf(tank,55.8,62.7);
          moveIf(apc,56.5,64.7);
          moveIf(scout,55.5,65.0);
          moveIf(art,54.6,65.1);
          airPost=[56.0,64.0];
        }else if(sec>=900||threatened&&cLost){
          // 外周防御。工業地区に前衛を置き、港の占領範囲にも守備を残す。
          moveIf(inf1,56.2,63.8);
          moveIf(inf2,55.5,63.4);
          moveIf(hinf,56.9,62.8);
          moveIf(tank,55.8,62.7);
          moveIf(apc,55.0,62.6);
          moveIf(scout,54.5,66.4);
          moveIf(art,54.9,64.0);
          airPost=[56.8,61.8];
        }else if(secondLine){
          // 第二線後退。前衛は市街から C を支援し、機動予備の一部は港を確保。
          moveIf(inf1,56.2,63.8);
          moveIf(inf2,52.4,60.6);
          moveIf(hinf,58.2,55.6);
          moveIf(tank,58.1,54.8);
          moveIf(apc,57.9,54.6);
          moveIf(scout,56.6,54.8);
          moveIf(art,...(threatened?[54.9,64.0]:[53.2,59.6]));
          airPost=[59.3,54.8];
        }else{
          if(sec<340){ // 06:00〜12:00 前線支援。重歩兵と装甲部隊をそろえてからズールへ。
            frontReady ||= [hinf,tank,apc].filter(Boolean).every(f=>groundMapY(f.pos.z)<38);
            moveIf(hinf,...(frontReady?[70.0,31.5]:[67.8,37.1]));
            moveIf(tank,...(frontReady?[70.3,31.8]:[68.9,36.7]));
            moveIf(apc,...(frontReady?[69.0,32.2]:[67.4,36.4]));
            moveIf(scout,56.5,37.4);
            moveIf(art,52.5,50.0);
          }else{ // 11:40以降、第1段階の終わりに合わせて前衛を第二線側へ離脱させる。
            moveIf(hinf,58.2,55.6);
            moveIf(tank,58.1,54.8);
            moveIf(apc,57.9,54.6);
            moveIf(scout,56.6,54.8);
            moveIf(art,53.2,59.6);
          }
          if(sec>=270){ // 10:30〜16:00 迂回阻止
            moveIf(inf1,47.4,38.6);
            moveIf(inf2,46.2,36.4);
          }
          airPost=[72.0,24.5];
        }
        if(air&&!air.groundAirState){
          const pri=e=>(e.groundKind==='was'?0:e.groundKind==='artillery'?1:e.groundKind==='vehicle'?2:e.groundKind==='heavyInfantry'?3:4)*1000+
            Math.hypot(groundMapX(e.pos.x)-airPost[0],groundMapY(e.pos.z)-airPost[1]);
          const t=seen.filter(e=>e.band==='ground'&&groundManualTargetAllowed(air,e)&&
            groundDistanceTo(e,{pos:groundPoint(...airPost)})<11*GROUND_SCALE).sort((a,b)=>pri(a)-pri(b))[0];
          if(t)order(air,{type:'attack',target:t});
          else moveIf(air,...airPost);
        }
      };
      while(gameSec<untilSec-1e-8&&!over){
        step(Math.min(.05,(untilSec-gameSec)/groundRuleSet().movement.timeScale));
        for(const s of groundSites)if(_simSites[s.id]!==s.owner){
          _simCaptures.push({t:+gameSec.toFixed(1),site:s.id,owner:s.owner});
          _simSites[s.id]=s.owner;
        }
        if(_simOuterAt===null&&fleets.some(f=>f.team===1&&f.alive&&f.hpPool>0&&
          groundSupplyLand(f)&&!groundAbsent(f)&&groundDistanceTo(f,harbor)<=6*GROUND_SCALE)){
          _simOuterAt=+gameSec.toFixed(1);
        }
        if(profile==='play'&&gameSec>=window._nextCheck){aiOrder(gameSec);window._nextCheck=gameSec+4;}
      }
      return over;
    };
  });

  for(let target=20;target<=END_SEC;target+=20){
    const done=await page.evaluate(({target,profile})=>window._simStep(target,profile),{target,profile});
    if(process.env.WOS_SIM_TRACE==='1'){
      const sample=await page.evaluate(()=>{
        const fmt=f=>[f.name,Math.round(f.hpPool),Math.round(f.groundMorale??0),
          Math.round(groundMapX(f.pos.x)),Math.round(groundMapY(f.pos.z))];
        const live=fleets.filter(f=>f.alive&&f.hpPool>0&&!f.groundConvoy);
        return {sec:+gameSec.toFixed(1),clock:clockStr(),owned:groundSites.filter(s=>s.owner===0).map(s=>s.id).join(''),
          outer:_simOuterAt,intents:groundScriptState.intents,
          main:npcDebug()[1]?.plan?.tasks.filter(k=>['seize','fix','cut'].includes(k.type)).map(k=>[k.zone,k.type,k.stage]),
          own:live.filter(f=>f.team===0&&!f.ally).map(fmt),ally:live.filter(f=>f.ally).map(fmt),foes:live.filter(f=>f.team===1).map(fmt)};
      });
      console.log(JSON.stringify(sample));
    }
    if(done)break;
  }

  return await page.evaluate(()=>{
    const mine=fleets.filter(f=>f.team===0&&!f.ally&&!f.ward&&f.alive&&f.hpPool>0).length;
    const allies=fleets.filter(f=>f.team===0&&f.ally&&!f.groundConvoy&&f.alive&&f.hpPool>0).length;
    const enemies=fleets.filter(f=>f.team===1&&f.alive&&f.hpPool>0).length;
    const wasAlive=fleets.filter(f=>f.team===1&&f.groundKind==='was'&&f.alive&&f.hpPool>0).length;
    const owned=groundSites.filter(s=>s.owner===0).map(s=>s.id).join(',');
    const aOwner=groundSites.find(s=>s.id==='A')?.owner;
    const convoy=fleets.filter(f=>f.groundConvoy).map(f=>[Math.round(groundMapX(f.pos.x)),Math.round(groundMapY(f.pos.z))]);
    return {over,outcome,sec:+gameSec.toFixed(1),clock:clockStr(),owned,aOwner,mine,allies,enemies,wasAlive,
      outerAt:window._simOuterAt,captures:window._simCaptures,convoyEnd:convoy[0]};
  });
}

(async()=>{
  const only=process.argv[2],seedArg=process.argv[3];
  const profiles=only&&only!=='all'?[only]:['idle','play'];
  const seeds=seedArg?[Number(seedArg)]:[1,2,3];
  const {browser,page,errors}=await openGame({width:1280,height:800});
  const rows=[];
  try{
    for(const profile of profiles)for(const seed of seeds){
      const r={profile,seed,...(await runCase(page,profile,seed))};
      rows.push(r);
      console.log(`${r.profile.padEnd(4)} | seed=${r.seed} | ${r.outcome===true?'WIN ':r.outcome===false?'LOSE':'OPEN'} | t=${String(r.sec).padStart(5)}s (${r.clock}) | A=${r.aOwner} owned=[${r.owned}] | me=${r.mine}/8 ally=${r.allies}/8 enemy=${r.enemies}(WAS:${r.wasAlive}) | outer=${r.outerAt??'-'} | captures=${r.captures.map(c=>`${c.t}:${c.site}->${c.owner}`).join(',')}`);
    }
    if(errors.length)throw new Error(errors.join('\n'));
  }finally{
    await browser.close();
  }
  const idleRows=rows.filter(r=>r.profile==='idle'),playRows=rows.filter(r=>r.profile==='play');
  const idleLosses=idleRows.filter(r=>r.over&&r.outcome===false&&r.sec<END_SEC).length;
  const playWins=playRows.filter(r=>r.over&&r.outcome===true&&r.sec>=END_SEC-.1).length;
  console.log(`SUMMARY ${idleRows.length?`idle=${idleLosses}/${idleRows.length} LOSE `:''}${playRows.length?`play=${playWins}/${playRows.length} WIN`:''}`);
  if(idleLosses!==idleRows.length||playWins!==playRows.length)process.exitCode=1;
})();
