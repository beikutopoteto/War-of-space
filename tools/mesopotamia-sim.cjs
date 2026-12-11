/* 第二章 第2節「オペレーション・メソポタミア」（mesopotamia）のブラウザ早送り釣り合わせ検証。
   放置（idle）で seed 1〜3 がすべて敗北になること、作り物の包囲（pocket）で
   輪の中出直し→脱出攻撃→降伏が順に起き groundForceCheck() が破れないことを確かめる。
   実行: node tools/mesopotamia-sim.cjs [idle|pocket] [seed] */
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
    window._simNextForceCheck=0;
    window._simForceCheckCount=0;
    window._simLockSites=[];
    window._simStep=function(untilSec){
      while(gameSec<untilSec-1e-8&&!over){
        step(Math.min(.05,(untilSec-gameSec)/groundRuleSet().movement.timeScale));
        if(window._simLockSites.length){
          let changed=false;
          for(const id of window._simLockSites){
            const s=groundSites.find(x=>x.id===id);
            if(!s)continue;
            if(s.owner!==0)changed=true;
            s.owner=0;s.contested=false;s.capturingTeam=null;s.progress=[0,0];
          }
          if(changed)groundSupplyRefresh();
        }
        if(gameSec+1e-8>=window._simNextForceCheck&&typeof groundForceCheck==='function'){
          groundForceCheck();
          window._simForceCheckCount++;
          window._simNextForceCheck=Math.floor(gameSec+1e-8)+1;
        }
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
      if(typeof groundForceCheck==='function')groundForceCheck();
      return over;
    };
  });

  const triInfo=await page.evaluate(()=>{
    if(typeof renderer!=='undefined'&&renderer?.info?.render){
      return {triangles:renderer.info.render.triangles,calls:renderer.info.render.calls};
    }
    return null;
  });

  if(profile==='pocket'){
    // 1) t=5s: C・D・E と外周の道を地球へ渡し、B・F の2拠点の輪を作る
    await page.evaluate(()=>window._simStep(5));
    await page.evaluate(()=>{
      for(const id of ['C','D','E'])groundScriptApply({owner:{site:id,team:0}});
      for(const e of groundSupplyNet.edges){
        if(!e.circle&&(e.x<32||e.y<24||e.y>48)){e.owner=0;e.contested=false;e.progress=[0,0];}
      }
      groundSupplyNet.revision++;
      groundSupplyRefresh();
    });
    // 2) t=10s: enemyMain の1中隊を撃破し、輪の中での出直し（30秒後）を発生させる
    await page.evaluate(()=>window._simStep(10));
    await page.evaluate(()=>{
      const victim=fleets.find(f=>f.force==='enemyMain'&&f.alive&&f.hpPool>0&&!f.groundDrone&&!f.groundConvoy&&groundSupplyLand(f));
      if(victim){victim.hpPool=0;destroyFleet(victim,victim,false);}
      groundForceCheck();
    });
    await page.evaluate(()=>window._simStep(50));
    // 3) t=50s: F を地球へ渡し、B 残り1拠点にして脱出攻撃を発火させる（約30秒後）
    await page.evaluate(()=>{
      groundScriptApply({owner:{site:'F',team:0}});
      groundSupplyRefresh();
    });
    await page.evaluate(()=>window._simStep(100));
    // 4) t=100s: B を地球へ渡し、降伏を発火させる（脱出攻撃・降伏は状態が30ゲーム秒続いてから起きる。敵に再占領されないよう試しの台本で B を地球に保つ）
    await page.evaluate(()=>{
      window._simLockSites=['B'];
      groundScriptApply({owner:{site:'B',team:0}});
      groundSupplyRefresh();
    });
    await page.evaluate(()=>window._simStep(140));
  }else{
    const sampleTimes=[0,240,540,780,960];
    const snapPos=()=>page.evaluate(()=>{
      const dSite=groundSites.find(s=>s.id==='D');
      const dx=dSite?groundMapX(dSite.pos.x):29.6,dy=dSite?groundMapY(dSite.pos.z):35.63;
      const byForce={};
      for(const f of fleets){
        if(f.team!==0||!f.ally||!f.alive||f.hpPool<=0||f.groundExited||f.groundConvoy||f.groundDrone)continue;
        const fid=f.force||'other';
        const x=groundMapX(f.pos.x),y=groundMapY(f.pos.z);
        (byForce[fid]||=[]).push({x,y,d:Math.hypot(x-dx,y-dy)});
      }
      const summary={};
      for(const [fid,list] of Object.entries(byForce)){
        const cx=list.reduce((s,u)=>s+u.x,0)/list.length;
        const cy=list.reduce((s,u)=>s+u.y,0)/list.length;
        const minD=Math.min(...list.map(u=>u.d));
        const near10=list.filter(u=>u.d<=10).length;
        summary[fid]={n:list.length,cx:+cx.toFixed(1),cy:+cy.toFixed(1),dD:+Math.hypot(cx-dx,cy-dy).toFixed(1),minD:+minD.toFixed(1),near10};
      }
      return {sec:+gameSec.toFixed(1),clock:clockStr(),owned:groundSites.filter(s=>s.owner===0).map(s=>s.id).join(''),forces:summary};
    });
    const posSamples=[];
    if(sampleTimes.includes(0))posSamples.push(await snapPos());
    for(let target=20;target<=END_SEC;target+=20){
      const done=await page.evaluate(({target})=>window._simStep(target),{target});
      if(sampleTimes.includes(target))posSamples.push(await snapPos());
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
    await page.evaluate(samples=>{window._simPosSamples=samples;},posSamples);
  }

  return await page.evaluate((triInfo)=>{
    const mine=fleets.filter(f=>f.team===0&&!f.ally&&!f.ward&&f.alive&&f.hpPool>0).length;
    const allies=fleets.filter(f=>f.team===0&&f.ally&&!f.groundConvoy&&f.alive&&f.hpPool>0).length;
    const enemies=fleets.filter(f=>f.team===1&&f.alive&&f.hpPool>0).length;
    const owned=groundSites.filter(s=>s.owner===0).map(s=>s.id).join(',');
    const aOwner=groundSites.find(s=>s.id==='A')?.owner;
    const fOwner=groundSites.find(s=>s.id==='F')?.owner;
    const scriptReason=typeof groundScriptState!=='undefined'?(groundScriptState?.result?.label||groundScriptState?.result?.text):null;
    const reason=scriptReason||(aOwner!==0?'A陥落':mine===0?'自軍全滅':(fOwner!==0&&gameSec>=1740-0.2)?'期限F未占領':'F喪失/その他');
    const forces=typeof groundForceStatus==='function'?groundForceStatus():[];
    const forceLog=typeof groundForceLog==='function'?groundForceLog():[];
    return {over,outcome,sec:+gameSec.toFixed(1),clock:clockStr(),owned,aOwner,fOwner,mine,allies,enemies,
      reason,captures:window._simCaptures,pocketClosedAt:window._simPocketClosedAt,
      forceCheckCount:window._simForceCheckCount,triInfo,forces,forceLog,posSamples:window._simPosSamples||[]};
  },triInfo);
}

(async()=>{
  const only=process.argv[2],seedArg=process.argv[3];
  const profiles=only&&only!=='all'?[only]:['idle'];
  const seeds=seedArg?[Number(seedArg)]:(profiles.length===1&&profiles[0]==='pocket'?[1]:[1,2,3]);
  const {browser,page,errors}=await openGame({width:1280,height:800});
  const rows=[];
  try{
    for(const profile of profiles)for(const seed of seeds){
      const r={profile,seed,...(await runCase(page,profile,seed))};
      rows.push(r);
      const tri=r.triInfo?` | tri=${r.triInfo.triangles}`:'';
      console.log(`${r.profile.padEnd(6)} | seed=${r.seed} | ${r.outcome===true?'WIN ':r.outcome===false?'LOSE':'OPEN'} | t=${String(r.sec).padStart(6)}s (${r.clock}) | ${r.reason} | checks=${r.forceCheckCount} | pocketClosed=${r.pocketClosedAt??'none'} | A=${r.aOwner} F=${r.fOwner} owned=[${r.owned}] | me=${r.mine} ally=${r.allies} enemy=${r.enemies}${tri}`);
      if(r.forces?.length){
        const sum=t=>{
          const list=r.forces.filter(x=>x.team===t);
          return {troops:list.reduce((s,x)=>s+x.troops,0),left:list.reduce((s,x)=>s+x.left,0)};
        };
        const e0=sum(0),e1=sum(1);
        console.log(`  forces seed=${r.seed} | 地球 ${e0.left}/${e0.troops} | 敵 ${e1.left}/${e1.troops}`);
        for(const x of r.forces){
          console.log(`    [${x.team===0?'地球':'敵'}] ${x.name} (${x.id}/${x.echelon}): left=${x.left}/${x.troops} (lost=${x.lost}, surrendered=${x.surrendered}, onBoard=${x.onBoard}, queued=${x.queued}, breakout=${x.breakoutCount}, inPocket=${x.inPocket})`);
        }
      }
      if(r.forceLog?.length){
        const respawns=r.forceLog.filter(x=>x.reason==='respawn');
        const surges=r.forceLog.filter(x=>x.reason==='surge');
        const breakouts=r.forceLog.filter(x=>x.reason==='breakout'&&!x.kind);
        const surrenders=r.forceLog.filter(x=>x.reason==='surrender');
        const pockets=r.forceLog.filter(x=>x.reason==='pocket');
        console.log(`  forceLog seed=${r.seed} | respawns=${respawns.length} surges=${surges.length} breakouts=${breakouts.length} surrenders=${surrenders.length} pocketChanges=${pockets.length}`);
        for(const x of r.forceLog){
          if(x.reason==='pocket'){
            console.log(`    t=${String(x.t).padStart(6)}s [pocket] team=${x.team} pockets=${JSON.stringify(x.pockets)}`);
          }else if(x.reason==='breakout'&&!x.kind){
            console.log(`    t=${String(x.t).padStart(6)}s [breakout] ${x.force} site=${x.site} target=${x.target} count=${x.count}`);
          }else if(x.reason==='surrender'){
            console.log(`    t=${String(x.t).padStart(6)}s [surrender] ${x.force} troops=${x.troops} text=${x.text}`);
          }else if(x.reason==='respawn'||x.reason==='surge'){
            console.log(`    t=${String(x.t).padStart(6)}s [${x.reason}${x.inPocket?'/pocket':''}] ${x.force} -> ${x.via==='site'?`site:${x.site}(minEnemy=${x.minEnemyDistKm}km)`:'approach'} (${x.name}/${x.kind})`);
          }
        }
      }
      if(r.posSamples?.length){
        console.log(`  posSamples seed=${r.seed} (D=[29.6,35.6]):`);
        for(const s of r.posSamples){
          const cols=['strike1','strike2','strike3','baghdadGuard','eastArty'].map(fid=>{
            const v=s.forces[fid];
            return v?`${fid}=(${v.cx},${v.cy})[n=${v.n},dD=${v.dD},min=${v.minD},<=10:${v.near10}]`:`${fid}=none`;
          }).join(' | ');
          console.log(`    t=${String(s.sec).padStart(5)}s (${s.clock}) owned=[${s.owned}] | ${cols}`);
        }
      }
      if(profile==='pocket'){
        const mainResp=r.forceLog.find(x=>x.reason==='respawn'&&x.force==='enemyMain'&&x.inPocket);
        const mainBreak=r.forceLog.find(x=>x.reason==='breakout'&&!x.kind&&x.force==='enemyMain');
        const pocketBreakTotal=r.forceLog.filter(x=>x.reason==='breakout'&&!x.kind&&x.site===mainBreak?.site).reduce((s,x)=>s+x.count,0);
        const mainSurr=r.forceLog.find(x=>x.reason==='surrender'&&x.force==='enemyMain');
        const mainSt=r.forces.find(x=>x.id==='enemyMain');
        const ok=!!(mainResp&&mainBreak&&mainSurr&&mainResp.t<mainBreak.t&&mainBreak.t<mainSurr.t&&mainBreak.count>0&&pocketBreakTotal<=12&&mainSurr.troops>0&&mainSt.onBoard>0&&mainSt.queued===0&&r.forceCheckCount>0);
        console.log(`  POCKET CHECK: ${ok?'PASS':'FAIL'} | respawn@${mainResp?.t}s(site=${mainResp?.site}) -> breakout@${mainBreak?.t}s(site=${mainBreak?.site},count=${mainBreak?.count},pocketTotal=${pocketBreakTotal},target=${mainBreak?.target}) -> surrender@${mainSurr?.t}s(troops=${mainSurr?.troops},onBoard=${mainSt?.onBoard},text=${mainSurr?.text})`);
        if(!ok)process.exitCode=1;
      }
    }
    if(errors.length)throw new Error(errors.join('\n'));
  }finally{
    await browser.close();
  }
  const idleRows=rows.filter(r=>r.profile==='idle');
  if(idleRows.length){
    const idleLosses=idleRows.filter(r=>r.over&&r.outcome===false).length;
    console.log(`SUMMARY idle=${idleLosses}/${idleRows.length} LOSE`);
    if(idleLosses!==idleRows.length)process.exitCode=1;
  }
})();
