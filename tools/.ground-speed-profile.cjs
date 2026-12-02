/* 例: node tools/.ground-speed-profile.cjs 180 240
   第3引数が old-draw / real-draw のとき、6倍速相当の間隔で描画処理も計る（GPUの描画は含めない）。 */
const {openGame}=require('./browser.cjs');
const [from='180',to='240',visual='headless']=process.argv.slice(2);
(async()=>{
  const {browser,page,errors}=await openGame();
  try{
    const results=await page.evaluate(({from,to,visual})=>{
      let rng=1;
      Math.random=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
      const idx=WOS_DATA.operations.findIndex(o=>o.id==='gulfWar3');
      const operation=WOS_DATA.operations[idx],draw=visual!=='headless';
      WOS_DATA.operations[idx]={...operation,npcSeed:1,groundRuleOverrides:{...operation.groundRuleOverrides,
        visual:{realTimeAnimation:visual==='real-draw'}}};
      autoMode=false;
      reset({op:'gulfWar3'});
      if(talking)endTalk();
      setSpeed(0);
      endDeploy();
      const names=['groundStep','groundUpdateSight','groundRememberTerritory','groundCanSee','groundClearLine','groundBodyTrack','groundDirectTarget','groundStepMove','groundCaptureStep','npcGroundStep','groundSupplyBefore','groundSupplyAfter','groundBodyTarget','groundSupplyMove','groundAutoAAStep','groundAirMotion',
        'groundDraw','groundFormationDraw','groundFxDraw','groundFogDraw','groundCaptureDraw','groundPaintTerritory','groundVisualDirect'];
      const metrics=Object.fromEntries(names.filter(name=>typeof window[name]==='function').map(name=>[name,{ms:0,calls:0}]));
      const originals={};
      function measure(name){
        const original=originals[name]=window[name], metric=metrics[name];
        window[name]=function(...args){
          const t=performance.now();
          const value=original(...args);
          metric.ms+=performance.now()-t;metric.calls++;
          return value;
        };
      }
      const samples=[];
      let ticks=0;
      while(gameSec<to-1e-8){
        if(gameSec>=120&&gameSec<120.06){
          const unit=fleets.find(f=>f.name.startsWith('第1 強化歩兵'));
          if(unit)order(unit,{type:'move',dest:groundPoint(70,31.5)});
        }
        const active=gameSec>=from;
        if(active&&!originals.groundStep)for(const name of Object.keys(metrics))measure(name);
        if(active&&!over){const t=performance.now();step(.05);samples.push(performance.now()-t);}
        else if(!over)step(.05);
        else break;
        if(draw&&++ticks%2===0&&active)groundWithVisualRandom(()=>groundDraw(1/60));
      }
      for(const name of Object.keys(originals))window[name]=originals[name];
      samples.sort((a,b)=>a-b);
      return {sec:gameSec,steps:samples.length,p95:samples[Math.floor(samples.length*.95)],metrics,units:fleets.length,snapshot:fleets.map(f=>[f.id,f.hpPool,...f.pos.toArray()])};
    },{from:Number(from),to:Number(to),visual});
    if(errors.length)throw new Error(errors.join('\n'));
    console.log(JSON.stringify(results));
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
