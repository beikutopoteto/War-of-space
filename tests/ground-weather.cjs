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
console.log(`${passed} passed`);
