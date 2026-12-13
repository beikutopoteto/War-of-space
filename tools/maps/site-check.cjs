// OSM nodes.json または盤生成時の places（南西原点 km）と、拠点→node ID の対応表。
function checkSites(board,sites,{elements,sites:refs}){
  const {lon,lat,kmPerDegLon:kx,kmPerDegLat:ky}=board.origin||{};
  const points=new Map(elements.filter(p=>p.tags?.place).map(p=>[p.id,{
    name:p.tags.name,x:p.x??(p.lon-lon)*kx,y:p.y??(p.lat-lat)*ky
  }]));
  if(!sites.length) throw Error('仮拠点なし');
  return sites.map(({id,name,x,y})=>{
    if(!(x>=0&&x<=board.w&&y>=0&&y<=board.h)) throw Error('拠点が盤外 '+id);
    const node=refs[id],town=points.get(node);
    if(node===null) return {id,name,x,y,reason:'町以外'};
    if(!town?.name||!Number.isFinite(town.x+town.y)) throw Error('OSM地名の対応なし '+id);
    return {id,name,x,y,node,town,km:+Math.hypot(town.x-x,town.y-y).toFixed(3)};
  });
}
module.exports={checkSites};
if(require.main===module){
  const {loadBoard,sitesOf}=require('./briefing-board.cjs');
  const [id,file,places]=process.argv.slice(2);
  const board=loadBoard(id),read=f=>JSON.parse(require('fs').readFileSync(f,'utf8'));
  console.log(JSON.stringify(checkSites(board,sitesOf(board,file&&file!=='-'?read(file):{}),
    places?read(places):require('./'+id+'/places.json')),null,2));
}
