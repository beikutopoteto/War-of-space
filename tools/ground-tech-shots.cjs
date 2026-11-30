/* 地上の研究と兵種別データを1600×900で撮影。出撃の段階選択も実画面で確認する。 */
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {openGame,ROOT}=require('./browser.cjs');

async function main(){
  const dir=path.join(ROOT,'.shots','ground-tech');
  fs.mkdirSync(dir,{recursive:true});
  const {browser,page,errors}=await openGame({width:1600,height:900});
  const shot=async name=>{
    assert.deepEqual(errors,[]);
    const file=path.join(dir,name+'.png');
    await page.screenshot({path:file});
    console.log(path.relative(ROOT,file));
  };
  try{
    await page.click('#dbgT');
    await page.click('#dbgB [data-dbga="all"]');
    await page.click('#dbgB [data-dbga="funds"]');
    await page.click('[data-go="tech"]');
    await page.click('#forceTabs [data-force="ground"]');
    await page.click('#brBar [data-br="ground-tank"]');
    await page.click('#trCv [data-node="hp1"]');
    assert.match(await page.locator('#tInfo').innerText(),/87\.5 → 111\.88/);
    await shot('01-ground-tree');
    await page.click('#tRes');
    await page.click('[data-s="tech"] .back');

    await page.click('[data-go="data"]');
    const data=page.locator('#unitData');
    const choose=(key,value)=>data.locator(`[data-unit-${key}="${value}"]`).click();
    const hp=()=>data.locator('[data-unit-stat="HP"] > b').innerText();
    await choose('force','ground');
    await choose('id','vehicle');
    assert.equal(await hp(),'250');
    await shot('02-earth-maximum');
    await choose('team','1');
    assert.equal(await hp(),'200');
    await choose('research','initial');
    assert.equal(await hp(),'70');
    await shot('03-republic-initial');

    const sorties=await page.evaluate(()=>{
      const fixture=WOS_DATA.operations.find(o=>o.id==='groundExercise2'),cfg={op:fixture.id};
      const start=extra=>{
        WOS.start({...cfg,...extra});
        setSpeed(0);
        return [0,1].map(team=>{
          const tank=fleets.find(f=>f.team===team&&f.groundKind==='vehicle'&&!f.embarked);
          return [typeof tank.groundTechStage==='object'?tank.groundTechStage.hp:tank.groundTechStage,Number(tank.hp.toFixed(2))];
        });
      };
      try{
        const exercise=start({});
        fixture.stage=.4;
        const custom=start({}),quick=start({fleets:fixture.quick});
        const debug=start({stage:0});
        return {exercise,custom,quick,debug};
      }finally{delete fixture.stage;}
    });
    assert.deepEqual(sorties,{
      exercise:[[1,250],[1,200]],
      custom:[[.15,111.88],[.4,122]],
      quick:[[.4,152.5],[.4,122]],
      debug:[[0,87.5],[0,70]]
    });
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify(sorties));
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
