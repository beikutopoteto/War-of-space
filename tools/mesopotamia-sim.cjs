/* 第二章 第2節「オペレーション・メソポタミア」（mesopotamia）のブラウザ早送り釣り合わせ検証。
   放置（idle）で seed 1〜3 がすべて敗北になることを確かめる。
   実行: node tools/mesopotamia-sim.cjs [idle] [seed] */
const {openGame}=require('./browser.cjs');
const END_SEC=1740; // 翌10:00

async function runCase(page,profile,seed){
  await page.evaluate(({seed})=>{
    let rng=(seed>>>0)||1;
    Math.random=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
    const idx=WOS_DATA.operations.findIndex(o=>o.id==='mesopotamia');
    WOS_DATA.operations[idx]={...WOS_DATA.operations[idx],npcSeed:seed};
    autoMode=false;
    reset({op:'mesopotamia'});
    if(talking)endTalk();
    setSpeed(0);
    endDeploy();
  },{seed});

  await page.evaluate(()=>{
    window._simSites=Object.fromEntries(groundSites.map(s=>[s.id,s.owner]));
    window._simCaptures=[];
    window._simPocketClosedAt=null;
    window._simStep=function(untilSec){
      while(gameSec<untilSec-1e-8&&!over){
        step(Math.min(.05,(untilSec-gameSec)/groundRuleSet().movement.timeScale));
        for(const s of groundSites)if(_simSites[s.id]!==s.owner){
          _simCaptures.push({t:+gameSec.toFixed(1),site:s.id,owner:s.owner});
          _simSites[s.id]=s.owner;
        }
        if(_simPocketClosedAt===null&&typeof groundForceSupplyGraph==='function'){
          const g=groundForceSupplyGraph();
          const tg=g?.teams?.[1];
          if(tg&&tg.hqComp!==null){
            const linked=[...tg.siteComp.entries()].filter(([,c])=>c===tg.hqComp).map(([id])=>id);
            if(linked.length===1&&linked[0]==='B')_simPocketClosedAt=+gameSec.toFixed(1);
          }
        }
      }
      return over;
    };
  });

  const triInfo=await page.evaluate(()=>{
    if(typeof renderer!=='undefined'&&renderer?.info?.render){
      return {triangles:renderer.info.render.triangles,calls:renderer.info.render.calls};
    }
    return null;
  });

  for(let target=20;target<=END_SEC;target+=20){
    const done=await page.evaluate(({target})=>window._simStep(target),{target});
    if(process.env.WOS_SIM_TRACE==='1'){
      const sample=await page.evaluate(()=>{
        const live=fleets.filter(f=>f.alive&&f.hpPool>0&&!f.groundConvoy);
        return {sec:+gameSec.toFixed(1),clock:clockStr(),
          owned:groundSites.filter(s=>s.owner===0).map(s=>s.id).join(''),
          own:live.filter(f=>f.team===0&&!f.ally).length,
          ally:live.filter(f=>f.ally).length,
          foes:live.filter(f=>f.team===1).length};
      });
      console.log(JSON.stringify(sample));
    }
    if(done)break;
  }

  return await page.evaluate((triInfo)=>{
    const mine=fleets.filter(f=>f.team===0&&!f.ally&&!f.ward&&f.alive&&f.hpPool>0).length;
    const allies=fleets.filter(f=>f.team===0&&f.ally&&!f.groundConvoy&&f.alive&&f.hpPool>0).length;
    const enemies=fleets.filter(f=>f.team===1&&f.alive&&f.hpPool>0).length;
    const owned=groundSites.filter(s=>s.owner===0).map(s=>s.id).join(',');
    const aOwner=groundSites.find(s=>s.id==='A')?.owner;
    const fOwner=groundSites.find(s=>s.id==='F')?.owner;
    const reason=aOwner!==0?'A陥落':mine===0?'自軍全滅':(fOwner!==0&&gameSec>=1740-0.2)?'期限F未占領':'F喪失/その他';
    const forces=typeof groundForceStatus==='function'?groundForceStatus():[];
    const forceLog=typeof groundForceLog==='function'?groundForceLog():[];
    return {over,outcome,sec:+gameSec.toFixed(1),clock:clockStr(),owned,aOwner,fOwner,mine,allies,enemies,
      reason,captures:window._simCaptures,pocketClosedAt:window._simPocketClosedAt,triInfo,forces,forceLog};
  },triInfo);
}

(async()=>{
  const only=process.argv[2],seedArg=process.argv[3];
  const profiles=only&&only!=='all'?[only]:['idle'];
  const seeds=seedArg?[Number(seedArg)]:[1,2,3];
  const {browser,page,errors}=await openGame({width:1280,height:800});
  const rows=[];
  try{
    for(const profile of profiles)for(const seed of seeds){
      const r={profile,seed,...(await runCase(page,profile,seed))};
      rows.push(r);
      const tri=r.triInfo?` | tri=${r.triInfo.triangles}`:'';
      console.log(`${r.profile.padEnd(4)} | seed=${r.seed} | ${r.outcome===true?'WIN ':r.outcome===false?'LOSE':'OPEN'} | t=${String(r.sec).padStart(6)}s (${r.clock}) | ${r.reason} | pocketClosed=${r.pocketClosedAt??'none'} | A=${r.aOwner} F=${r.fOwner} owned=[${r.owned}] | me=${r.mine} ally=${r.allies} enemy=${r.enemies}${tri} | captures=${r.captures.map(c=>`${c.t}:${c.site}->${c.owner}`).join(',')}`);
      if(r.forces?.length){
        const sum=t=>{
          const list=r.forces.filter(x=>x.team===t);
          return {troops:list.reduce((s,x)=>s+x.troops,0),left:list.reduce((s,x)=>s+x.left,0)};
        };
        const e0=sum(0),e1=sum(1);
        console.log(`  forces seed=${r.seed} | 地球 ${e0.left}/${e0.troops} | 敵 ${e1.left}/${e1.troops}`);
        for(const x of r.forces){
          console.log(`    [${x.team===0?'地球':'敵'}] ${x.name} (${x.id}/${x.echelon}): ${x.left}/${x.troops} (lost=${x.troops-x.left}, onBoard=${x.onBoard}, seen=${x.seen})`);
        }
      }
      if(r.forceLog?.length){
        const respawns=r.forceLog.filter(x=>x.reason==='respawn');
        const surges=r.forceLog.filter(x=>x.reason==='surge');
        console.log(`  forceLog seed=${r.seed} | respawns=${respawns.length} surges=${surges.length}`);
        for(const x of r.forceLog){
          console.log(`    t=${String(x.t).padStart(6)}s [${x.reason}] ${x.force} -> ${x.via==='site'?`site:${x.site}(minEnemy=${x.minEnemyDistKm}km)`:'approach'} (${x.name}/${x.kind})`);
        }
      }
    }
    if(errors.length)throw new Error(errors.join('\n'));
  }finally{
    await browser.close();
  }
  const idleRows=rows.filter(r=>r.profile==='idle');
  const idleLosses=idleRows.filter(r=>r.over&&r.outcome===false).length;
  console.log(`SUMMARY idle=${idleLosses}/${idleRows.length} LOSE`);
  if(idleLosses!==idleRows.length)process.exitCode=1;
})();
