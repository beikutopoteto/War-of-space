// node tools/start-supply.cjs 作戦ID ... （開始直後、時刻を進めない）
const {openGame}=require('./browser.cjs');

function inspectSupply() {
  const net=groundSupplyNet;
  if(!net) throw Error('補給網が未生成');
  return [0,1].map(team=>{
    const owned=groundSites.filter(s=>s.owner===team);
    const ids=[op.groundHQ?.[team]].flat().filter(Boolean);
    const reached=new Set(), missingHQ=[];
    for(const id of ids){
      const node=net.sites.get(owned.find(s=>s.id===id));
      if(node==null) missingHQ.push(id);
      else reached.add(node);
    }
    // 競合・中立・通行止めは初期占領に数えない。支援拠点も本営に読み替えない。
    for(const i of reached) for(const index of net.nodes[i].edges){
      const e=net.edges[index];
      if(e.open&&!e.contested&&e.owner===team) reached.add(e.a===i?e.b:e.a);
    }
    const isolated=owned.filter(s=>!reached.has(net.sites.get(s))).map(s=>s.id);
    return {team,hq:ids,owned:owned.map(s=>s.id),missingHQ,isolated,
      ok:!missingHQ.length&&!isolated.length&&(!owned.length||ids.length>0)};
  });
}

async function run(ids){
  if(!ids.length) throw Error('作戦IDを指定');
  const {page,browser,errors}=await openGame();
  try{
    for(const id of ids){
      const exists=await page.evaluate(id=>{
        if(!WOS_DATA.operations.some(o=>o.id===id&&o.ground)) return false;
        reset({op:id});
        setSpeed(0);
        return true;
      },id);
      const teams=exists?await page.evaluate(inspectSupply):null;
      if(errors.length) throw Error(errors.join('\n'));
      console.log(JSON.stringify({id,teams,status:!exists?'地上作戦未登録':teams.every(t=>t.ok)?'合格':'要修正'}));
      if(!teams?.every(t=>t.ok)) process.exitCode=1;
    }
  }finally{await browser.close();}
}
if(require.main===module) run(process.argv.slice(2)).catch(e=>{console.error(e);process.exitCode=1;});
module.exports={inspectSupply};
