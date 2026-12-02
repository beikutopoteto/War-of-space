/* ブラウザ不要。prep.js の実関数で2つの入口・解放・報酬・保存移行を確認。 */
const assert=require('assert/strict'),fs=require('fs'),path=require('path'),vm=require('vm');
function runMenuChecks(){
  const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8'),nodes=new Map(),stored=new Map(),calls=[];
  // Button clicks run the real handlers; focus and layout are checked in Chromium below.
  const node=id=>{if(!nodes.has(id)){
    const n={innerHTML:'',textContent:'',hidden:false,scrollTop:0};
    Object.defineProperty(n,'innerHTML',{get(){return this.html||'';},set(html){this.html=html;this.buttons=[...html.matchAll(/<button\b([^>]*)>/g)].map(([,attrs])=>{
      const dataset=Object.fromEntries([...attrs.matchAll(/data-([\w-]+)="([^"]*)"/g)].map(([,k,v])=>[k.replace(/-([a-z])/g,(_,c)=>c.toUpperCase()),v]));
      return {dataset,tagName:'BUTTON',closest(){return this.dataset.opSection!==undefined?this:null;},click(){this.onclick();},focus(){}};
    });}});
    n.querySelectorAll=selector=>(n.buttons||[]).filter(({dataset})=>{
      const key=selector.includes('op-section')?'opSection':'op',value=selector.match(/="([^"]*)"/)?.[1];
      return dataset[key]!==undefined&&(value===undefined||dataset[key]===value);
    });
    n.querySelector=selector=>n.querySelectorAll(selector)[0]; nodes.set(id,n);
  }return nodes.get(id);};
  let mapChoose;
  const ctx=vm.createContext({window:{WOS:{start:cfg=>calls.push(cfg)}},document:{body:{classList:{toggle(){}}},getElementById:node},localStorage:{getItem:k=>stored.get(k)||null,setItem:(k,v)=>stored.set(k,v)},WOS_BG:{focus:(o,list,choose)=>{mapChoose=choose;},ground(){}},scaleText:()=>''});
  const run=s=>vm.runInContext(s,ctx);
  run('var WOS_DATA=window.WOS_DATA={}');
  for(const file of ['data/ships.js','data/bonuses.js','data/operations.js','data/tech.js','data/ground-rules.js','data/terrain/exercise2.js','data/terrain/baikonur2.js','data/ground-org.js'])run(read(file));
  const prep=read('prep.js');
  run(prep.slice(prep.indexOf("'use strict';"),prep.indexOf('const esc=')));
  run("let sortieOp='tutorial2',sortieInitialized=false,sortieGroups=[];const esc=s=>String(s);");
  run(prep.slice(prep.indexOf('const groundSortieExcluded='),prep.indexOf('\nfunction show(s)')));
  run(prep.slice(prep.indexOf('function sortieSections(){'),prep.indexOf('function renderForces(){')));
  run(prep.slice(prep.indexOf('function renderGroundForces('),prep.indexOf('/* the battle\'s scale')));
  run("const groundMark=()=>'',groundOwner=(org,id)=>org.brigades.find(p=>p.battalions.includes(id));");
  run("function show(s){screen=s;if(s==='forces')renderGroundForces(TUT2_BASE,document.getElementById('sgLoad'));}");
  run(prep.slice(prep.indexOf('function onKey(e){'),prep.indexOf('window.WOS_MENU=')));
  run("const menu={hidden:false};let screen='sortie',shortcutCalls=0;");
  run(prep.split('\n').find(line=>line.startsWith('const aidNow=')));
  let count=0;
  const check=(code,message)=>{assert.equal(run(code),true,message);count++;};
  const checkOpList=()=>{
    const actual=node('opList').querySelectorAll('[data-op]').map(b=>b.dataset.op).sort();
    const expected=JSON.parse(run("JSON.stringify([...OPS.filter(o=>!o.hidden).map(o=>o.id),'tutorial','tutorial2'].sort())"));
    assert.deepEqual(actual,expected,'一覧はhidden以外の作戦とチュートリアル2件だけ（重複なし）');count++;
    const secondChapter=node('opList').innerHTML.match(/<section[^>]*data-section="第二章"[\s\S]*?<\/section>/)[0];
    assert.match(secondChapter,/data-op="gulfWar3"[^>]*disabled[\s\S]*?ホルムズ撤退/);count++;
    assert.doesNotMatch(secondChapter,/準備中/);count++;
    assert.equal(node('opList').querySelectorAll('[data-op-section]').length,3);count++;
  };
  run('renderSortie()');
  checkOpList();
  assert.match(node('opList').innerHTML,/<button[^>]*data-op="tutorial2"[^>]*disabled/);count++;
  check("!opOpen(TUT2)&&!opOpen(TUT2_BASE)",'新規保存では両方に鍵');
  run("prog().tutorialCleared=true;prog().cleared=CAMP.filter(o=>o.chapter.startsWith('第一章')&&o.id!=='denaliBreak').map(o=>o.id)");
  check("!opOpen(TUT2)&&!opOpen(TUT2_BASE)",'第一章最終節前は両方に鍵');
  run("prog().cleared.push('denaliBreak');sortieOp='tutorial2';renderSortie()");
  checkOpList();
  check("opOpen(TUT2)&&!opOpen(TUT2_BASE)",'第一章後はチュートリアル2だけ解放');
  const section=id=>node('opList').innerHTML.match(new RegExp(`<section[^>]*data-section="${id}"[\\s\\S]*?</section>`))[0];
  const exercises=section('演習');
  assert.match(exercises,/data-op="tutorial2"[^>]*>[\s\S]*?チュートリアル2/);count++;
  assert.match(exercises,/data-op="baikonur"[^>]*disabled[\s\S]*?バイコヌール演習/);count++;
  check("TUT2.tutorial===TUT2_BASE.tutorial&&TUT2.groundDrill&&!TUT2_BASE.groundDrill&&TUT2.tutorial.length===26",'案内は基本演習と共有する26手順');
  check("TUT2.quick.length===9&&TUT2_BASE.quick.length===11&&TUT2.quick.find(f=>f.kind==='mobileAA').at[0]===33&&TUT2_BASE.quick.find(f=>f.kind==='mobileAA').at[0]===8",'案内の旧配備9隊と演習の西側配備11隊を分ける');
  check("TUT2.ground==='exercise2'&&TUT2_BASE.ground==='baikonur2'&&TUT2.groundHQ[0]==='B'&&TUT2_BASE.groundHQ[0]==='A'&&TUT2.groundSea[0].at[0]===17&&TUT2.view.max===350&&TUT2_BASE.view.max===650",'案内の地形・本営・艦・カメラを従来値で保持');
  assert.equal(node('goQuick').hidden,true);count++;
  node('goBattle').onclick();
  assert.deepEqual(JSON.parse(JSON.stringify(calls.at(-1))),{op:'baikonur',tutorial:true});count++;
  check("onEnd('baikonur',false)===''&&!cleared('tutorial2')",'敗北ではクリア・報酬なし');
  check("onEnd('baikonur',true).includes('資金 +100')&&cleared('tutorial2')&&!cleared('baikonur')&&prog().funds===100&&opOpen(TUT2_BASE)",'案内付き勝利は専用記録・資金100・通常演習解放');
  check("onEnd('baikonur',true).includes('資金 +67')&&prog().funds===167",'チュートリアル2再戦は67');
  run("sortieOp='baikonur';renderSortie()");
  assert.equal(node('fixedNote').textContent,'');count++;
  node('goBattle').onclick();
  assert.match(node('sgList').innerHTML,/6個中隊/);count++;
  assert.match(node('sgLoad').innerHTML,/18 \/ 64小隊[\s\S]*88 \/ 95/);count++;
  run("var originalSortie=TUT2_BASE.groundSortie;TUT2_BASE.groundSortie={...originalSortie,bannedKinds:['was']};show('forces')");
  assert.match(node('sgList').innerHTML,/5個中隊/);count++;
  assert.match(node('forcesDetail').innerHTML,/陸戦型 W.A.S. は出撃できません。/);count++;
  assert.match(node('sgLoad').innerHTML,/14 \/ 64小隊[\s\S]*40 \/ 95/);count++;
  run("TUT2_BASE.groundSortie=originalSortie;show('sortie');renderSortie()");
  assert.equal(node('fixedNote').textContent,'');count++;
  assert.equal(node('goQuick').hidden,false);count++;
  node('goQuick').onclick();
  assert.equal(calls.at(-1).fleets.length,11);count++;
  assert.equal(calls.at(-1).quickOrg,true);count++;
  check("onEnd('baikonur',true)===''&&!cleared('baikonur')&&prog().funds===167",'クイックは報酬・クリア記録なし');
  node('goBattle').onclick();
  assert.equal(calls.at(-1).quickOrg,true);count++;
  node('forcesBattle').onclick();
  assert.deepEqual(JSON.parse(JSON.stringify(calls.at(-1).groundBattalions)),['gb1','gb2']);count++;
  assert.equal(calls.at(-1).op,'baikonur');count++;
  run("show('sortie')");
  check("onEnd('baikonur',true).includes('資金 +300')&&cleared('baikonur')&&prog().funds===467",'通常演習の初回は300');
  check("onEnd('baikonur',true).includes('資金 +200')&&prog().funds===667",'通常演習の再戦は200');
  run("globalThis.legacy=defaults();delete legacy.sortieMenu;legacy.prog.tutorialCleared=true;legacy.prog.cleared=['denaliBreak','ch2drill','tutorial2'];legacy.prog.funds=1234;migrate(legacy);save=legacy");
  check("Object.keys(save.sortieMenu.closed).length===0&&save.sortieMenu.seen.length===0",'旧保存に章タブの状態を補う');
  check("cleared('tutorial2')&&!cleared('ch2drill')&&!cleared('baikonur')&&prog().cleared.filter(id=>id==='tutorial2').length===1&&prog().funds===1234&&opOpen(TUT2_BASE)",'旧クリアは重複なくtutorial2へ移行・資金維持・通常演習解放');
  check("(()=>{const before=JSON.stringify(save);migrate(save);return JSON.stringify(save)===before;})()",'移行を再実行しても変わらない');
  run("prog().cleared=prog().cleared.filter(id=>id!=='denaliBreak')");
  check("!opOpen(TUT2)&&!opOpen(TUT2_BASE)",'旧案内クリアだけでもデナリ破砕前は両方に鍵');
  run("save=defaults();prog().tutorialCleared=true;prog().cleared=CAMP.filter(o=>o.chapter.startsWith('第一章')&&o.id!=='denaliBreak').map(o=>o.id);renderSortie()");
  const clickTab=id=>node('opList').querySelectorAll('[data-op-section]').find(b=>b.dataset.opSection===id).onclick();
  const clickOp=id=>node('opList').querySelectorAll('[data-op]').find(b=>b.dataset.op===id).onclick();
  assert.match(section('第二章'),/第二章　重力[\s\S]*ホルムズ撤退/);count++;
  // Acknowledge the currently open exercises, then fold every section before the unlock.
  clickTab('演習');clickTab('演習');
  check("!sortieSections().find(s=>s.id==='演習').ops.some(sortieUnseen)&&!save.sortieMenu.seen.includes('tutorial2')",'開いた段の解放済み作戦だけ既読にする');
  clickTab('第一章');
  check("save.sortieMenu.closed['第一章']&&!save.sortieMenu.closed['第二章']&&!save.sortieMenu.closed['演習']",'第一章だけを畳んでもほかの段は開いたまま');
  for(const id of ['第二章','演習'])clickTab(id);
  checkOpList();
  check("Object.values(save.sortieMenu.closed).every(Boolean)",'3段を独立して畳める');
  run("persist();save=load();renderSortie()");
  for(const id of ['第一章','第二章','演習']){assert.match(section(id),/aria-expanded="false"[\s\S]*class="op-rows"[^>]*hidden/);count++;}
  run("prog().cleared.push('denaliBreak');persist();save=load();renderSortie()");
  assert.match(section('演習'),/op-tab unseen[\s\S]*op-new/);count++;
  check("sortieUnseen(TUT2)&&!sortieUnseen(TUT2_BASE)&&save.sortieMenu.closed['演習']",'デナリ破砕で案内が未読になり折り畳みを維持');
  run("renderSortie()");
  check("sortieUnseen(TUT2)",'自動選択・再描画では未読を消さない');
  clickTab('演習');
  check("!sortieUnseen(TUT2)&&!save.sortieMenu.closed['演習']",'段を開くと通知が止まる');
  assert.doesNotMatch(section('演習'),/op-tab unseen|op-new/);count++;
  run("persist();save=load();renderSortie()");
  check("!sortieUnseen(TUT2)&&!save.sortieMenu.closed['演習']",'開閉と既読を読み直して維持');
  run("prog().cleared.push('tutorial2');renderSortie()");
  check("opOpen(TUT2_BASE)&&sortieUnseen(TUT2_BASE)",'案内をクリアすると開いている段にも通常演習の新規通知');
  check("opOpen(OPS.find(o=>o.id==='gulfWar3'))&&sortieUnseen(OPS.find(o=>o.id==='gulfWar3'))",'チュートリアル2をクリアすると第二章 第1節も解放され新規通知');
  clickOp('baikonur');
  check("!sortieUnseen(TUT2_BASE)&&sortieOp==='baikonur'",'作戦を選ぶとその作戦が既読になる');
  run("save.sortieMenu.seen=[];renderSortie()");clickTab('演習');mapChoose('baikonur');
  check("!sortieUnseen(TUT2_BASE)&&!save.sortieMenu.closed['演習']",'地図から選ぶと段を開いて選んだ作戦を既読にする');
  run("save.sortieMenu.seen=['ch2drill','tutorial2'];migrate(save)");
  check("save.sortieMenu.seen.join(',')==='tutorial2'",'旧案内の既読も重複なく移行');
  run("persist()");
  assert.ok(!stored.get('wos.save.v1').includes('ch2drill'));count++;
  node('goBattle').click=()=>run('shortcutCalls++');
  run("prog().cleared=prog().cleared.filter(id=>id!=='tutorial2'&&id!=='baikonur');save.sortieMenu={closed:{'演習':true},seen:[]};renderSortie();let keyPrevents=0;");
  run("function sectionKey(key,repeat=false){onKey({key,repeat,target:document.getElementById('opList').querySelector('[data-op-section=\"演習\"]'),preventDefault(){keyPrevents++;}});}");
  check("sortieUnseen(TUT2)&&save.sortieMenu.closed['演習']",'Enter前は畳んだ演習欄に未読通知');
  run("sectionKey('Enter')");
  check("shortcutCalls===0&&keyPrevents===1&&!save.sortieMenu.closed['演習']&&!sortieUnseen(TUT2)",'章タブのEnterは実クリックで開き既読にする・出撃しない');
  assert.doesNotMatch(section('演習'),/op-tab unseen|op-new/);count++;
  run("sectionKey('Enter',true)");
  check("keyPrevents===2&&!save.sortieMenu.closed['演習']",'Enter長押しで開閉を繰り返さない・標準クリックも抑止');
  run("sectionKey(' ');sectionKey(' ',true)");
  check("shortcutCalls===0&&keyPrevents===4&&save.sortieMenu.closed['演習']",'Spaceは1回だけ畳む・長押しで開閉しない');
  run("sectionKey(' ');save=load();renderSortie()");
  check("!save.sortieMenu.closed['演習']&&!sortieUnseen(TUT2)",'Spaceでも開き、キー操作の開閉と既読を保存');
  run("onKey({key:'Enter',target:{tagName:'BODY',closest:()=>null},preventDefault(){}})");
  check("shortcutCalls===1",'画面のEnterは従来どおり出撃');
  run("onKey({key:'Enter',target:{tagName:'BUTTON',closest:()=>null},preventDefault(){}})");
  check("shortcutCalls===2",'既存ボタンにフォーカスがあっても従来のEnter出撃を保つ');
  console.log(`| メニューの章タブ・解放・報酬・保存移行（ブラウザ不要） | ${count}/${count} 成功 |`);
}
// Reloading ?ground=exercise2 starts a battle again. Always reopen the menu before navigating.
async function openSortieMenu(page,{reload=false}={}){
  if(reload)await page.reload();
  await page.waitForFunction(()=>window.WOS_MENU&&window.WOS?.openMenu);
  await page.evaluate(()=>WOS.openMenu());
  await page.locator('#mainNav [data-go="mode"]').click();
  await page.locator('[data-s="mode"]:not([hidden]) [data-go="sortie"]').click();
  await page.locator('[data-s="sortie"]:not([hidden]) #goBattle').waitFor({state:'visible'});
}
// 実ボタンと保存の再読込を通し、自由選択の鍵無視に頼らず両方の入口が開くことを確認。
async function checkDebugGroundUnlocks(page,check){
  const saved=await page.evaluate(()=>({save:localStorage.getItem('wos.save.v1'),debug:localStorage.getItem('wos.debug')}));
  try{
    for(const [action,label] of [['skip','チュートリアルスキップ'],['all','全作戦クリア']]){
      await page.evaluate(()=>{localStorage.removeItem('wos.save.v1');localStorage.removeItem('wos.debug');});
      await page.reload();await page.waitForFunction(()=>window.WOS_MENU&&window.WOS?.openMenu);
      await page.evaluate(()=>WOS.openMenu());
      if(await page.locator('#dbgT').getAttribute('aria-expanded')!=='true')await page.locator('#dbgT').click();
      await page.locator('[data-dbga="'+action+'"]').click();
      const state=await page.evaluate(()=>({save:JSON.parse(localStorage.getItem('wos.save.v1')),debug:JSON.parse(localStorage.getItem('wos.debug')||'{}')}));
      check(!state.debug.free&&state.save.prog.flags.groundOpen&&state.save.prog.cleared.includes('tutorial2'),'デバッグ: '+label+'で地上の鍵と案内クリアを保存（自由選択なし）');
      if(action==='skip')check(!state.save.prog.cleared.includes('denaliBreak')&&!state.save.prog.cleared.includes('baikonur'),'デバッグ: スキップは第一章最終節・通常演習の勝利記録を作らず解放');
      await openSortieMenu(page,{reload:true});
      const tab=page.locator('[data-op-section="演習"]');if(await tab.getAttribute('aria-expanded')==='false')await tab.click();
      for(const id of ['tutorial2','baikonur']){
        check(await page.locator('[data-op="'+id+'"]').isEnabled(),'デバッグ: '+label+'後に再読込しても'+id+'が解放');
        await page.locator('[data-op="'+id+'"]').click();
        check(await page.locator('#goBattle').isEnabled(),'デバッグ: '+label+'から'+id+'を選んで出撃可能');
      }
    }
  }finally{
    await page.evaluate(saved=>{for(const [key,value] of [['wos.save.v1',saved.save],['wos.debug',saved.debug]]){if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);}},saved);
    await page.reload();await page.waitForFunction(()=>window.WOS_MENU&&window.WOS?.openMenu);
  }
}
async function checkSortieSections(page,check,menu,onState=async()=>{}){
  const tabs=page.locator('[data-op-section]'),tab=id=>page.locator(`[data-op-section="${id}"]`);
  const state=()=>page.evaluate(()=>{
    const active=document.activeElement,sortie=document.querySelector('[data-s="sortie"]'),rect=sortie.getBoundingClientRect();
    return {tabs:[...document.querySelectorAll('[data-op-section]')].map(e=>({id:e.dataset.opSection,expanded:e.getAttribute('aria-expanded'),unseen:e.classList.contains('unseen'),tagName:e.tagName,tabIndex:e.tabIndex,focused:e===active,rowsHidden:document.getElementById(e.getAttribute('aria-controls'))?.hidden})),
      activeElement:{tagName:active?.tagName,id:active?.id,opSection:active?.dataset.opSection},
      sortie:{hidden:sortie.hidden,menuHidden:document.getElementById('menu').hidden,menuOpen,width:rect.width,height:rect.height}};
  });
  const verify=async(ok,name)=>{if(!ok)throw new Error(`${name}: ${JSON.stringify(await state())}`);check(true,name);};
  const waitFor=async(fn,name)=>{
    try{await page.waitForFunction(fn);}catch(e){throw new Error(`${name}: ${JSON.stringify(await state())}\n${e.message}`);}
  };
  await verify(await tabs.count()===3,'章タブ: 第一章・第二章・演習');
  await tab('演習').click();await tab('演習').click(); // acknowledge only operations available before Denali
  for(const id of ['第一章','第二章','演習'])await tab(id).click();
  await menu();
  await verify(await page.locator('[data-op-section][aria-expanded="false"]').count()===3&&await page.locator('.op-rows:visible').count()===0,'章タブ: 3段の折り畳みを再読込して保存');
  await onState('a');
  await page.evaluate(()=>{const s=JSON.parse(localStorage.getItem('wos.save.v1'));s.prog.cleared.push('denaliBreak');localStorage.setItem('wos.save.v1',JSON.stringify(s));});await menu();
  await verify(await tab('演習').evaluate(e=>e.classList.contains('unseen')),'章タブ: 新しく解放した演習を黄色で通知');
  await menu();
  await verify(await tab('演習').evaluate(e=>getComputedStyle(e).animationName==='op-unseen'),'章タブ: 再読込後も未読なら点滅');
  await onState('b');
  await page.emulateMedia({reducedMotion:'reduce'});
  await verify(await tab('演習').evaluate(e=>getComputedStyle(e).animationName==='none')&&await tab('演習').locator('.op-new').isVisible(),'章タブ: 動きを減らす設定では黄色の印だけ');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await tab('演習').focus();
  await verify(await tab('演習').evaluate(e=>e.tagName==='BUTTON'&&e.tabIndex===0&&e===document.activeElement),'章タブ: Enter前に演習タブへフォーカス');
  await page.keyboard.press('Enter');
  await waitFor(()=>{const e=document.querySelector('[data-op-section="演習"]');return e?.getAttribute('aria-expanded')==='true'&&!e.classList.contains('unseen');},'章タブ: Enter後の開閉・未読待ち');
  // The section has zero height because all its children are absolutely positioned; inspect the controls.
  await verify(await tab('演習').isVisible()&&await tab('演習').evaluate(e=>e.getAttribute('aria-expanded')==='true'&&!e.classList.contains('unseen')&&e===document.activeElement)&&await page.locator('[data-s="sortie"]:not([hidden]) #goBattle').isVisible(),'章タブ: Enterで開き通知を消す');
  await menu();
  await verify(await tab('演習').getAttribute('aria-expanded')==='true'&&await tab('演習').locator('.op-new').count()===0,'章タブ: 開いた状態と既読を保存');
  await tab('第一章').focus();
  await verify(await tab('第一章').evaluate(e=>e.tagName==='BUTTON'&&e.tabIndex===0&&e===document.activeElement),'章タブ: Space前に第一章タブへフォーカス');
  await page.keyboard.press('Space');
  await waitFor(()=>document.querySelector('[data-op-section="第一章"]')?.getAttribute('aria-expanded')==='true','章タブ: Space後の開閉待ち');
  await verify(await tab('第一章').evaluate(e=>e.getAttribute('aria-expanded')==='true'&&e===document.activeElement),'章タブ: Spaceでも開く');
  // Keep the existing battle checks in their original state: first chapter complete, all sections open.
  await tab('第二章').click();
}
module.exports={runMenuChecks,openSortieMenu,checkSortieSections,checkDebugGroundUnlocks};
if(require.main===module)runMenuChecks();
