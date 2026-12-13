const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {routes, select} = require('../tools/work.cjs');
const root = path.join(__dirname,'..');
const read = file=>fs.readFileSync(path.join(root,file),'utf8');
const list = dir=>fs.readdirSync(path.join(root,dir));

function guide(fail) {
  const docs = new Set();
  const scripts = JSON.parse(read('package.json')).scripts;
  for (const [name,r] of Object.entries(routes)) {
    for (const d of r.docs.split(' ')) {
      docs.add(d+'.md');
      if (!fs.existsSync(path.join(root,'docs',d+'.md'))) fail(name+' 正本なし docs/'+d+'.md');
    }
    for (const cmd of r.checks||[]) {
      const [,tool] = cmd.match(/^node (\S+)/)||[];
      const [,task] = cmd.match(/^npm (?:run )?(\S+)/)||[];
      if (tool && !fs.existsSync(path.join(root,tool)) || task && !Object.hasOwn(scripts,task))
        fail(name+' 確認コマンドの参照切れ '+cmd);
    }
  }
  for (const file of list('docs'))
    if (file.endsWith('.md') && file!=='history.md' && !docs.has(file)) fail('tools/work.cjs に正本を登録 docs/'+file);
  for (const file of ['CLAUDE.md','AGENTS.md','docs/conduct.md'])
    if (!read(file).includes('node tools/work.cjs --diff')) fail(file+' に共通の作業案内がない');
  for (const file of list('data/terrain').filter(f=>f.endsWith('.js'))) {
    const plan = 'docs/terrain/'+path.basename(file,'.js')+'.md';
    if (!fs.existsSync(path.join(root,plan))) fail('盤の設計図なし '+plan);
  }
  if (!/^\s*const\s+KEY\s*=\s*(['"])wos\.save\.v1\1\s*;?\s*$/m.test(read('prep.js')))
    fail('prep.js の保存キーを docs/code.md と照合してください');
}

// index.html と同じ順でデータを評価。生成された検証場と遅延読み込みの盤も対象。
function loadData() {
  const context = vm.createContext({});
  context.window = context;
  const html = read('index.html').replace(/<!--[\s\S]*?-->/g,'');
  for (const [,file] of html.matchAll(/<script\b[^>]*\ssrc\s*=\s*["'](?:\.\/)?(data\/[\w./-]+\.js)["']/gi))
    vm.runInContext(read(file),context,{filename:file});
  return [context.WOS_DATA.operations,context.WOS_TERRAIN];
}

function validate(operations,boards,fail) {
  function ids(label,values) {
    const seen = new Set();
    for (const id of values) {
      if (typeof id!=='string'||!id.trim()||seen.has(id)) fail(label+' IDなし・重複 '+id);
      seen.add(id);
    }
    return seen;
  }
  if (!operations.length) fail('作戦なし');
  ids('作戦',operations.map(o=>o.id));
  for (const [id,board] of Object.entries(boards)) ids(id+' 盤の拠点',board.sites.map(s=>s.id));
  for (const op of operations) {
    if (op.groundTutorial) check({...op,...op.groundTutorial,id:op.id+'/tutorial'});
    if (op.ground || op.groundScript || op.groundSites || op.groundHQ || op.groundHQs) check(op);
  }
  function check(op) {
    const label = op.id+' / '+op.ground;
    if (!Object.hasOwn(boards,op.ground)) return fail(label+' 盤未読込。index.html を確認');
    const board = new Set(boards[op.ground].sites.map(s=>s.id));
    const active = ids(label+' 作戦の拠点',(op.groundSites||[]).map(s=>s.site));
    for (const id of active) if (!board.has(id)) fail(label+' 盤にない拠点 '+id);
    // 演習中に追加される拠点は初期配置にない（battle/ground-drill.js）。
    function site(id,field) {
      if (!(op.groundDrill ? board : active).has(id)) fail(label+' '+field+' 未登録拠点 '+id);
    }
    for (const id of Object.values(op.groundHQ||{})) site(id,'groundHQ');
    for (const group of Object.values(op.groundHQs||{})) {
      if (!Array.isArray(group)) fail(label+' groundHQs は陣営ごとに配列');
      else for (const id of group) site(id,'groundHQs');
    }
    for (const id of op.groundSupportSites||[]) site(id,'groundSupportSites');
    const script = op.groundScript;
    if (!script) return;
    const events = script.events||[];
    const known = ids(label+' 出来事',events.map(e=>e.id));
    function condition(c,field) {
      if (!c) return;
      if (Array.isArray(c)) return c.forEach(r=>condition(r.when,field));
      for (const child of [...(c.all||[]),...(c.any||[])]) condition(child,field);
      if (c.not) condition(c.not,field);
      if ('site' in c) site(c.site,field);
      if ('lost' in c) site(c.lost,field);
      if (c.hold) site(c.hold.site,field);
      if (c.after && !known.has(c.after.event)) fail(label+' '+field+' 未登録の出来事 '+c.after.event);
    }
    condition(script.win,'win');
    condition(script.lose,'lose');
    for (const e of events) {
      if (!e.when) fail(label+' '+e.id+' 発火条件なし');
      condition(e.when,e.id);
    }
  }
}

// prep.js の CAMP と同じ並び。仮の性能値は固定しない。
function campaign(ops,fail) {
  const chapters = ops.filter(o=>o.chapter&&!o.hidden);
  const first = ['shinano','retreat','nile','denali','februaria','denaliBreak'];
  first.forEach((id,i)=>{
    if (chapters[i]?.id!==id || chapters[i].chapter!=='第一章 第'+(i+1)+'節')
      fail('第一章 第'+(i+1)+'節 '+id+' の登録・順序を docs/campaign.md と照合');
  });
  const known = new Set(['tutorial','tutorial2',...ops.map(o=>o.id)]);
  for (const op of ops) {
    if (op.requires && !known.has(op.requires)) fail(op.id+' 前提作戦なし '+op.requires);
    if (!op.hidden && Object.hasOwn(op,'briefing') && !op.briefing)
      fail(op.id+' 作戦説明未読込。index.html の順序とデータ名を確認');
  }
}

function regression() {
  assert(select([],['data/operations.js']).includes('script'));
  assert(select(['ui'],['data/terrain/new.js']).includes('terrain'));
  assert.throws(()=>select(['unknown'],[]));
  const boards = {map:{sites:[{id:'A'},{id:'B'}]}};
  const op = {id:'sample',ground:'map',groundSites:[{site:'A'}],groundHQs:{0:['A']},
    groundScript:{events:[{id:'end',when:{after:{event:'start',sec:1}}},{id:'start',when:{at:0}}]}};
  const errors = patch=>{
    const messages = [];
    validate([{...op,...patch}],boards,m=>messages.push(m));
    return messages.join('\n');
  };
  assert.equal(errors({}),'');
  const issues = [];
  campaign([{id:'missing',briefing:null,requires:'unknown'}],m=>issues.push(m));
  for (const text of ['第一章 第1節','前提作戦なし','作戦説明未読込'])
    assert(issues.some(m=>m.includes(text)));
  assert.match(errors({ground:'missing'}),/盤未読込/);
  assert.match(errors({groundHQs:{0:['B']}}),/未登録拠点 B/);
  assert.match(errors({groundScript:{win:[{when:{any:[{not:{lost:'X'}}]}}]}}),/未登録拠点 X/);
  assert.match(errors({groundScript:{events:[op.groundScript.events[0]]}}),/未登録の出来事 start/);
  assert.match(errors({groundScript:{events:Array(2).fill(op.groundScript.events[1])}}),/重複 start/);
}

module.exports = function checkWork(fail) {
  regression();
  guide(fail);
  const [ops,boards] = loadData();
  validate(ops,boards,fail);
  campaign(ops,fail);
  console.log('作業案内 '+Object.keys(routes).length+' 種別、作戦 '+ops.length+' 件、読込済みの盤 '+Object.keys(boards).length+' 件を検査');
};
