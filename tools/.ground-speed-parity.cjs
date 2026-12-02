const {readFileSync}=require('node:fs');
const {execFileSync}=require('node:child_process');
const {openGame}=require('./browser.cjs');
const old=file=>execFileSync('git',['show','HEAD:'+file],{encoding:'utf8'});
const section=(source,start,end)=>source.slice(source.indexOf('function '+start+'('),source.indexOf('function '+end+'('));
const sight=old('battle/ground-sight.js'),supply=old('battle/ground-supply.js'),ground=old('battle/ground.js');
const original=[
  section(sight,'groundSightHeight','groundEye'),
  section(sight,'groundClearLine','groundSiteRoof').split('// 占領した拠点')[0],
  section(sight,'groundSiteSees','groundSeenBy'),
  section(sight,'groundUpdateSight','groundSightInit').replace('f=>f.alive&&!f.embarked','f=>f.alive&&!f.embarked&&!f.groundConvoy'),
  section(supply,'groundRoadAt','groundSupplyRoadOpen'),
  section(ground,'groundFireFactor','groundDistanceTo'),
  section(ground,'groundDirectTarget','groundStep')
].join('\n');
const names=['groundSightHeight','groundClearLine','groundCanSee','groundSiteSees','groundUpdateSight','groundRoadAt','groundSupplyRoadCapture','groundFireFactor','groundDirectTarget'];
const simulation=readFileSync('tools/gulf-war-3-sim.cjs','utf8');
const runShort=new Function('const END_SEC=380;\n'+simulation.slice(simulation.indexOf('async function runCase'),simulation.indexOf('\n(async()=>'))+'\nreturn runCase;')();
const assert=require('node:assert/strict');
const baseline=process.argv[2],marker=process.argv[3]??'groundSaveDrawStep';
(async()=>{
  const results=[];
  for(const before of [true,false]){
    const {browser,page,errors}=await openGame(undefined,{sourceDir:before?baseline:undefined});
    try{
      await page.evaluate(async ({before,original,names})=>{
        const request=window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame=callback=>callback===frame?0:request(callback);
        await new Promise(request);
        if(before)Object.assign(window,new Function(original+'\nreturn {'+names.join(',')+'};')());
      },{before:before&&!baseline,original,names});
      if(baseline){
        const loaded=await page.evaluate(name=>typeof window[name]==='function',marker);
        assert.equal(loaded,!before,'比較する JavaScript が実際に読み込まれたこと');
      }
      const short=await runShort(page,'play',1);
      const snapshot=await page.evaluate(()=>({
        units:fleets.map(f=>[f.id,f.alive,f.hpPool,...f.pos.toArray(),f.groundMorale,f.groundSupply,f.heading.toArray(),f.bodies?.map(b=>[b.alive,b.hp,b.shotT]),f.groundVisible]),
        sites:groundSites.map(s=>[s.id,s.owner,s.progress]),
        draws:(()=>{
          const original=Math.random,used={};
          Math.random=()=>{const caller=(new Error().stack||'').split('\n')[2]?.trim();used[caller]=(used[caller]||0)+1;return original();};
          try{groundDraw();}finally{Math.random=original;}
          return used;
        })()
      }));
      if(errors.length)throw new Error(errors.join('\n'));
      results.push({short,snapshot});
      console.log(before?'変更前の計算':'変更後の計算',JSON.stringify({short,draws:snapshot.draws}));
    }finally{await browser.close();}
  }
  const [a,b]=results;
  assert.equal(JSON.stringify(b.snapshot.units)===JSON.stringify(a.snapshot.units),true,'部隊スナップショット');
  assert.equal(JSON.stringify(b.snapshot.sites)===JSON.stringify(a.snapshot.sites),true,'拠点スナップショット');
  assert.deepEqual(b.short,a.short);
  console.log('部隊・体の状態、視界、補給、士気、拠点、作戦集計が完全一致');
})().catch(error=>{console.error(error);process.exitCode=1;});
