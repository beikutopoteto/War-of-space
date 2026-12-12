/* 試遊用の編成（docs/menu.md「試遊用の編成」、ユーザー決定 2026-12-12）: 地上の出撃画面のタブ・上限の値・保存を変えないこと・
   バイコヌール演習の W.A.S. の禁止を確かめる。ground 組。単独では node tests/ground-test-forces.cjs */
const assert=require('node:assert/strict');
const {seedSupplySortie}=require('./ground-forces.cjs');
const {openSortieMenu}=require('./ground-drill-menu.cjs');

async function checkGroundTestForces(page,check){
  const keys=['wos.save.v1','wos.debug','wos.opt'];
  const saved=await page.evaluate(keys=>keys.map(k=>[k,localStorage.getItem(k)]),keys);
  const tabs=page.locator('#forcesPick [data-test-forces]'),own=tabs.nth(0),test=tabs.nth(1);
  const load=page.locator('#sgLoad'),values=()=>load.locator('td:nth-child(2)').allTextContents();
  const cards=page.locator('[data-ground-sortie]');
  const savedOrg=()=>page.evaluate(()=>JSON.stringify(JSON.parse(localStorage.getItem('wos.save.v1')).groundOrg));
  const open=async id=>{
    await openSortieMenu(page);
    await page.evaluate(()=>document.querySelectorAll('[data-op-section]').forEach(b=>{if(b.getAttribute('aria-expanded')==='false')b.click();}));
    await page.click(`[data-op="${id}"]`);
    await page.click('#goBattle');
  };
  try{
    await page.evaluate(seedSupplySortie,{});
    await openSortieMenu(page,{reload:true});
    const org0=await savedOrg();
    await open('baikonur');
    check(await page.locator('#forcesPick').isVisible()&&await tabs.count()===2&&await own.getAttribute('aria-selected')==='true'&&
      (await values()).join()===['14 / 64小隊','40 / 95'].join()&&/陸戦型 W.A.S. は出撃できません/.test(await page.locator('#forcesDetail').textContent()),
      '試遊用の編成: タブが出て、自分の編成ではバイコヌール演習の W.A.S. が外れる（14小隊・補給値40）');
    await test.click();
    check(await test.getAttribute('aria-selected')==='true'&&(await values()).join()===['41 / 64小隊','89 / 111'].join()&&
      await cards.count()===1&&(await cards.first().textContent()).includes('試遊用・保存しない')&&
      /11個中隊・41小隊/.test(await page.locator('#forcesPick').textContent())&&!await page.locator('#forcesCreate').isVisible()&&
      await load.locator('tr.over').count()===0&&await page.locator('#forcesBattle').isEnabled(),
      '試遊用の編成: バイコヌール演習は11中隊・41/64小隊・補給値89/111');
    await cards.first().click();
    check((await values()).join()===['0 / 64小隊','0 / 95'].join(),'試遊用の編成: 札を外すと上限の値も減る');
    await own.click();
    check(await own.getAttribute('aria-selected')==='true'&&(await values())[0]==='14 / 64小隊'&&await page.locator('#forcesCreate').isVisible(),
      '試遊用の編成: 自分の編成へ戻すと元の編成と選択');
    await test.click();
    check((await values())[0]==='41 / 64小隊'&&await cards.first().getAttribute('aria-pressed')==='true','試遊用の編成: 切り替えると札はすべて選ばれ直す');
    check(await savedOrg()===org0,'試遊用の編成: タブを切り替えても保存の地上編成は変わらない');
    await page.click('#forcesBattle');
    const started=await page.evaluate(()=>{
      setSpeed(0);
      const ids=new Set(groundOrg.battalions.flatMap(b=>b.companies)),own=fleets.filter(f=>f.team===0&&ids.has(f.companyId));
      return {companies:own.length,platoons:own.reduce((n,f)=>n+f.groundPlatoons,0),brigade:groundOrg.brigades.map(g=>g.name).join(),
        battalions:groundOrg.battalions.length,was:own.some(f=>f.groundKind==='was')};
    });
    check(started.companies===11&&started.platoons===41&&started.brigade==='試遊旅団（演習）'&&started.battalions===3&&!started.was,
      '試遊用の編成: 出撃すると試遊旅団の11中隊・3大隊で戦闘が始まる',JSON.stringify(started));
    check(await savedOrg()===org0,'試遊用の編成: 出撃のあとも保存の地上編成は変わらない');
    await open('mesopotamia');
    check(await own.getAttribute('aria-selected')==='true','試遊用の編成: 作戦を選び直すと自分の編成から始まる');
    await test.click();
    check((await values()).join()===['37 / 64小隊','99 / 118'].join()&&/12個中隊・37小隊/.test(await page.locator('#forcesPick').textContent())&&
      (await cards.first().textContent()).includes('試遊旅団（第2節）'),'試遊用の編成: 第二章第2節は12中隊・37/64小隊・補給値99/118');
    await open('nile');
    check(!await page.locator('#forcesPick').isVisible(),'試遊用の編成: 宇宙の作戦にはタブを出さない');
  }finally{
    await page.evaluate(entries=>{
      for(const [key,value] of entries){if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);}
    },saved);
    await page.reload();
  }
}
module.exports={checkGroundTestForces};
if(require.main===module)(async()=>{
  const rows=[];
  const {browser,page,errors}=await require('../tools/browser.cjs').openGame();
  try{
    await checkGroundTestForces(page,(ok,name,error)=>rows.push({ok,name,error}));
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
  for(const r of rows)console.log((r.ok?'✓ ':'✗ ')+r.name+(r.error?' '+r.error:''));
  assert(rows.length&&rows.every(r=>r.ok));
})().catch(e=>{console.error(e);process.exitCode=1;});
