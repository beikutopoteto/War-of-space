/* 天候と夜の効き目（battle/ground-weather.js）の単体点検（Node のみ、画面なし）。
   node tests/ground-weather.cjs */
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('node:assert/strict');
const read=rel=>fs.readFileSync(path.join(__dirname,'..',rel),'utf8');

const ctx=vm.createContext({window:{},Math,Object,Array,Number,String,JSON,console});
ctx.window=ctx;
vm.runInContext(read('data/ground-rules.js'),ctx);
vm.runInContext(read('data/operations.js'),ctx);
const rules=ctx.WOS_GROUND_RULES;
assert.ok(rules?.weather,'ground-rules に weather がある');
let clock=0;
ctx.groundRuleSet=()=>rules;
ctx.opClock=()=>clock;
vm.runInContext(`var op=null;function clockMin(min){const [h0,m0]=(op.start||'08:00').split(':').map(Number);return h0*60+m0+Math.floor(min);}`,ctx);
vm.runInContext(read('battle/ground-weather.js'),ctx);
const setOp=o=>vm.runInContext('op=__o',Object.assign(ctx,{__o:o}));
const now=()=>{ctx.groundWeatherCache=null;vm.runInContext('groundWeatherCache=null',ctx);return ctx.groundWeatherNow();};

let passed=0;
const test=(name,fn)=>{fn();passed++;console.log('PASS:',name);};

const meso=ctx.WOS_DATA.operations.find(o=>o.id==='mesopotamia');
const hormuz=ctx.WOS_DATA.operations.find(o=>o.id==='gulfWar3');

test('ホルムズ撤退は天候なし、昼は視界そのまま、夜（23:00）は地上×0.6・空×0.7',()=>{
  setOp(hormuz);assert.equal(hormuz.weather,undefined);
  clock=6*60;let w=now();assert.equal(w.night,false);assert.deepEqual([...w.sight],[1,1]);assert.equal(w.type,null);
  clock=17*60;w=now();assert.equal(w.night,true);assert.deepEqual([...w.sight],[.6,.7]);
  clock=23*60+45;w=now();assert.equal(w.night,false,'翌 05:45 は昼');
});
test('夜の深さは夕方と明け方に1時間かけて移る',()=>{
  setOp(hormuz);
  assert.equal(ctx.groundNightLevel(12*60-6*60),0);
  assert.equal(ctx.groundNightLevel(18*60+30-6*60),.5);
  assert.equal(ctx.groundNightLevel(19*60-6*60),1);
  assert.equal(ctx.groundNightLevel(24*60-6*60),1);
  assert.equal(ctx.groundNightLevel(29*60+30-6*60),.5);
  assert.equal(ctx.groundNightLevel(30*60-6*60),0);
});
test('メソポタミアは翌01:00（開始から1200分）から雨。夜の雨は 0.8×0.6',()=>{
  setOp(meso);
  clock=1199;let w=now();assert.equal(w.type,null);assert.equal(w.night,true);
  clock=1200;w=now();assert.equal(w.type,'rain');
  assert.ok(Math.abs(w.sight[0]-.48)<1e-9&&Math.abs(w.sight[1]-.56)<1e-9,JSON.stringify(w.sight));
  clock=1700;w=now();assert.equal(w.type,'rain');assert.equal(w.night,false);assert.deepEqual([...w.sight],[.8,.8]);
  assert.equal(w.noDrone,false);assert.equal(w.offroad,1);assert.equal(w.supply,1);
});
test('嵐・吹雪・砂嵐はドローンなし、雪は道のない所 ×0.85、猛暑は補給 ×1.2',()=>{
  const t=rules.weather.types;
  assert.ok(t.storm.noDrone&&t.blizzard.noDrone&&t.sandstorm.noDrone&&!t.rain.noDrone&&!t.snow.noDrone);
  assert.equal(t.snow.offroad,.85);assert.equal(t.blizzard.offroad,.7);assert.equal(t.heat.supply,1.2);
});
test('天候を書いたのはメソポタミアだけ（ユーザーが指示した所のみ）',()=>{
  const withWeather=ctx.WOS_DATA.operations.filter(o=>o.weather).map(o=>o.id);
  assert.deepEqual([...withWeather],['mesopotamia']);
});
test('空の部隊とドローンは空の倍率',()=>{
  setOp(hormuz);clock=17*60;now();
  assert.equal(ctx.groundWeatherSight({groundKind:'tank',band:'ground'}),.6);
  assert.equal(ctx.groundWeatherSight({groundKind:'drone',band:'low'}),.7);
  assert.equal(ctx.groundWeatherSight({groundKind:'fighter',band:'high'}),.7);
  assert.equal(ctx.groundWeatherSight(null),.6);
});
// 雲（2026-12-09）: 盤 200×150 km、平らな地面
vm.runInContext(`var GROUND_SCALE=4;function groundDimensions(){return __dim;}function groundHeight(){return 0;}`,Object.assign(ctx,{__dim:{widthWorld:800,heightWorld:600}}));
const clouds=()=>{ctx.groundCloudBins=null;vm.runInContext('groundCloudBins=null',ctx);return ctx.groundCloudBinsNow();};
const coveredPoint=()=>{const b=clouds();for(const list of b.cells.values())for(const q of list)if(ctx.groundCloudCovers(q.x,q.z))return {x:q.x,z:q.z};return null;};
test('晴れの作戦の雲は見た目だけ（視線を切らない）',()=>{
  setOp({...hormuz,ground:true});clock=300;
  const f=ctx.groundCloudFieldGet();assert.ok(f.nFew>0&&f.clouds.length>=f.nFew);
  assert.equal(clouds().block,false);assert.equal(ctx.groundCloudKey(),'');
  assert.equal(ctx.groundCloudBlocksLine({x:0,y:40,z:0},{x:0,y:0,z:0}),false);
});
test('雨の雲は、雲の層をまたぐ視線だけを切る（高高度⇔地上・低高度）',()=>{
  setOp({...meso,ground:true});clock=1300;
  assert.equal(clouds().block,true);const p=coveredPoint();assert.ok(p,'雲のかかった地点がある');
  assert.equal(ctx.groundCloudBlocksLine({x:p.x,y:40,z:p.z},{x:p.x,y:0,z:p.z}),true,'高高度→地上');
  assert.equal(ctx.groundCloudBlocksLine({x:p.x,y:12.288,z:p.z},{x:p.x,y:40,z:p.z}),true,'低高度→高高度');
  assert.equal(ctx.groundCloudBlocksLine({x:p.x,y:0,z:p.z},{x:p.x+5,y:12.288,z:p.z}),false,'地上⇔低高度は雲の下');
  assert.equal(ctx.groundCloudBlocksLine({x:p.x,y:40,z:p.z},{x:p.x+3,y:44,z:p.z}),false,'高高度どうし');
  let open=null;for(let x=-400;x<400&&!open;x+=4)for(let z=-300;z<300&&!open;z+=4)if(!ctx.groundCloudCovers(x,z))open={x,z};
  assert.ok(open,'切れ間がある');assert.equal(ctx.groundCloudBlocksLine({x:open.x,y:40,z:open.z},{x:open.x,y:0,z:open.z}),false,'切れ間からは見える');
});
test('雲は風で流れ、同じ時刻なら同じ所にある',()=>{
  setOp({...meso,ground:true});clock=1300;
  const field=ctx.groundCloudFieldGet(),q=field.clouds[0],a=ctx.groundCloudCenter(field,q,1300),b=ctx.groundCloudCenter(field,q,1300),c=ctx.groundCloudCenter(field,q,1360);
  assert.deepEqual([...a],[...b]);
  const moved=Math.hypot(c[0]-a[0],c[1]-a[1]);assert.ok(Math.abs(moved-2.5*4)<1e-6,'1時間で 2.5 km（10 戦闘単位）: '+moved);
});
console.log(`${passed} passed`);
