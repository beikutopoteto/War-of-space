// node tools/maps/briefing-template.cjs 盤ID 作戦JSON 出力先 [OSM地名表]
// 節固有の前線などは preview に渡す前に plan.slides に入れる。
const {preview}=require('./briefing-board.cjs');
const [id,json,dir,places]=process.argv.slice(2);
const read=f=>JSON.parse(require('fs').readFileSync(f,'utf8'));
preview({id,plan:read(json),out:require('path').resolve(dir),places:places&&read(places)})
  .catch(e=>{console.error(e);process.exitCode=1;});
