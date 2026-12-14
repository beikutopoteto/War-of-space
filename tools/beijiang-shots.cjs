// node tools/beijiang-shots.cjs — メニューから試遊編成で出撃し、研究の引き渡しと作戦図を確認する。
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {openGame}=require('./browser.cjs');
const {seedSupplySortie}=require('../tests/ground-forces.cjs');
const {openSortieMenu}=require('../tests/ground-drill-menu.cjs');

(async()=>{
  const {page,browser,errors}=await openGame({width:1600,height:900},{gpu:true});
  const dir='.shots/beijiang';
  fs.mkdirSync(dir,{recursive:true});
  async function shot(name){
    await page.waitForTimeout(750);
    await page.screenshot({path:dir+'/'+name+'.png'});
    assert.deepEqual(errors,[]);
  }
  try{
    await page.evaluate(seedSupplySortie,{});
    await openSortieMenu(page,{reload:true});
    await page.evaluate(()=>document.querySelectorAll('[data-op-section][aria-expanded="false"]').forEach(b=>b.click()));
    await page.click('[data-op="beijiang"]');
    await page.click('#goBrief');
    const groups=await page.evaluate(()=>WOS_BRIEFING_DATA.beijiang.groups);
    for(const [i,g] of groups.entries()){
      for(let j=0;j<g.subs.length;j++){
        assert(await page.evaluate(([i,j])=>WOS_MENU.showBriefingStage(i,j),[i,j]));
      }
      await shot('phase-'+(i+1));
    }
    await page.click('[data-s="briefing"] [data-go="sortie"]');
    await page.click('#goBattle');
    await page.click('#forcesPick [data-test-forces="1"]');
    await shot('forces');
    const battleInfo=await page.evaluate(()=>{
      document.getElementById('forcesBattle').click();
      setSpeed(0);
      if(talking)endTalk();
      const players=fleets.filter(f=>f.team===0&&!f.ally&&!f.groundDrone);
      return [players.length,players.reduce((n,f)=>n+f.groundPlatoons,0),
        WOS_DATA.groundBranches.every(b=>b.types.every(k=>lastCfg.groundResearch[k]===.25))];
    });
    await shot('battle-start');
    const shown=await page.evaluate(()=>{
      menuOpen=true;
      document.body.classList.add('inmenu');
      return WOS_MENU.showMidBriefing('beijiang',op.briefing.midop,()=>{});
    });
    const result=[shown,...battleInfo];
    assert.deepEqual(result,[true,13,41,true]);
    await shot('P-05');
    console.log('PASS',dir,result);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
