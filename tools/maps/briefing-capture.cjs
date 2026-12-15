// 第1〜3節をゲームの段階指定で撮影。差し込みも見本帳では作戦の続きに番号を振る。
const path=require('path');
const {measure}=require('./briefing-fit.cjs');
const {saveAudit}=require('./briefing-board.cjs');

module.exports=async function capture({page,browser,pageErrors,op,OUT,board,expected,map,skipGif}){
  const audit=[];
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.evaluate(({op,map,expected})=>{
    const ov=op.briefing.overview;
    if(ov) window.WOS_BRIEFING_MAPS[ov.mapId]=map;
    // 韶関の見本は作戦JSONの橋の座標を使い、地形と周辺地図は本物の盤から読む。
    if(expected) WOS_TERRAIN[op.ground].sites=expected;
    __p.OPS.push(op);
    __p.open(op.id);
  },{op,map,expected});
  let phase=0;
  for(const [prefix,section] of [['a',op.briefing.overview],['b',op.briefing]]){
    if(!section)continue;
    const groups=section.groups?.length?section.groups:section.slides.map((_,i)=>({subs:[i]}));
    for(const [gi,group] of groups.entries()){
      const stem=prefix+'-'+String(gi+1).padStart(2,'0');
      for(const [k,i] of group.subs.entries()){
        const name=group.subs.length>1?'frames/'+stem+'-'+(k+1)+'.png':stem+'.png';
        const rect=await page.evaluate(async({phase,k,prefix})=>{
          if(!WOS_MENU.showBriefingStage(phase,k))throw Error('撮影段階なし');
          await document.fonts.ready;
          const svg=document.querySelector('#briefingView .br-svg');
          if(prefix==='a'?!svg.querySelector('#br-ov-land path'):
            !svg.querySelector('#br-surround')||!svg.querySelector('.br-front-outside'))
            throw Error('俯瞰または盤外の地図なし');
          return svg.getBoundingClientRect().toJSON();
        },{phase,k,prefix});
        const result=await measure(page,{s:section.slides[i],which:prefix==='a'?'ov':'op',i,name,id:op.ground,board,expected});
        audit.push({...result,rect});
        await page.screenshot({path:path.join(OUT,name),animations:'disabled'});
      }
      phase++;
    }
  }
  await browser.close();
  if(pageErrors.length)throw new AggregateError(pageErrors,'撮影中にページ例外');
  saveAudit(OUT,audit);
  if(!skipGif)require('child_process').execFileSync('python3',[path.join(__dirname,'briefing-gif.py'),OUT,'[]']);
};
