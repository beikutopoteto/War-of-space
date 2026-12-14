// 正本の本文は docs/ に残し、ここでは読む順・対象パス・追加確認をまとめる。
const {execFileSync} = require('node:child_process');
const root = require('node:path').resolve(__dirname, '..');
const routes = {
  common: {
    docs: 'work conduct PROJECT_STATUS roadmap collaboration requests spec code DECISIONS',
    paths: ['AGENTS.md','CLAUDE.md','tools/work.cjs','tests/docs-check.cjs','tests/work-check.cjs'],
    rule: '最新の依頼と担当範囲を優先。対象語で正本・data/・battle/ を rg、git log -n 30 で照合。第一章の確定値・共通性能・既存UI・テスト期待値を無断変更しない。迷えば他モデルと協議。',
    checks: ['npm run check-docs','npm test','git diff HEAD（新規ファイルも別途全行監査）']
  },
  operation: {
    docs: 'campaign story chapter1 chapter2 maps supply briefing ground-script riko',
    paths: ['data/operations.js','data/ground-fields.js'],
    rule: '対象節と前節を照合。地上は盤の手順も参照。初期補給の孤立を確認し、早送りで進路・時刻・台詞を照合。調整は対象作戦内に限る。'
  },
  terrain: {
    docs: 'terrain town-roads graphics-review briefing models story supply ground-dimensions',
    paths: ['data/terrain/','docs/terrain/','tools/maps/','battle/terrain.js'],
    rule: 'docs/terrain/ の同名設計図と §1 の票順・写真承認を確認。年代と実地資料→地形・密度→道路→仮拠点→説明見本→都市→植生→作戦。生成元を直す。接地は model も参照。',
    checks: ['node tools/maps/site-check.cjs 盤ID 作戦JSON 地名表','node tools/town-roads-check.cjs 作戦ID 盤ID']
  },
  briefing: {
    docs: 'briefing terrain campaign story riko',
    paths: ['data/briefing-','tools/maps/briefing','prep.js'],
    rule: '配置・出来事・台詞の確定前に見本承認。全コマのはみ出し・重なりと都市反映後の再確認。',
    checks: ['node tools/maps/briefing-template.cjs 盤ID 作戦JSON 出力先 地名表']
  },
  model: {
    docs: 'models terrain town-roads graphics-review',
    paths: ['battle/shapes.js','battle/ground-shapes.js','battle/terrain.js','tools/maps/','data/terrain/'],
    rule: '新規形状は §4.1、建物は §16 と見本承認。地上の接地は groundMesh 基準、浮き0。結合模型の各部と近景・遠景・低角度を目視。',
    checks: ['node tools/maps/model-check.cjs 盤ID x y 種類 [町ID]']
  },
  ui: {
    docs: 'menu ui-review ground-controls-guide ground-controls-roadmap tutorial',
    paths: ['prep','index.html','battle/hud','battle/ground.js','battle/ground-mission','data/command-icons'],
    rule: '新デザインは見本承認。PC向け、小さく半透明で折りたたみ可。tools/ の台本で1600×900を .shots/ に撮影し提示。ページ例外は失敗。'
  },
  script: {
    docs: 'ground-script campaign story riko chapter1 chapter2 supply',
    paths: ['battle/ground-script','data/operations.js','tests/ground-script'],
    rule: '拠点・出来事IDと勝敗の優先順を確認。通信前にリコの正本を読み、地の文と区別。モブに個人名を付けない。',
    checks: ['npm run test:ground']
  },
  ground: {
    docs: 'ground-structure ground-redesign-plan ground-final-check supply ground-tuning ground-tempo ground-area ground-air ground-auto-aa ground-ballistics ground-naval ground-scatter ground-volley weather',
    paths: ['battle/ground','data/ground','tests/ground'],
    rule: '担当分野の章を照合。仮値と確定値を区別し、既存作戦への影響を確認。',
    checks: ['npm run test:ground','npm run test:drill']
  },
  npc: {
    docs: 'npc-doctrine supply',
    paths: ['battle/npc','data/npc','tests/npc'],
    rule: '規範と作戦固有の指示を分け、手動への復帰も確認。',
    checks: ['npm run test:npc']
  },
  feature: {
    docs: 'menu maps tutorial',
    paths: ['battle/','data/','prep','index.html'],
    rule: '普通の script 読み込みと file:// を維持。保存形式変更時は migrate()。仮値は専用資料に記録。',
    checks: ['npm run test:space']
  }
};

function select(args, files) {
  const names = new Set(['common']);
  for (const name of args) {
    if (!Object.hasOwn(routes,name)) throw Error('未知の種別 '+name+'。候補 '+Object.keys(routes).join(' '));
    names.add(name);
  }
  for (const file of files) {
    const matches = Object.entries(routes).filter(([,r]) =>
      r.paths.some(p=>file.startsWith(p)) || r.docs.split(' ').some(d=>file==='docs/'+d+'.md'));
    if (!matches.length) console.warn('未分類。種別を手動指定してください '+file);
    for (const [name] of matches) names.add(name);
  }
  return [...names];
}

if (require.main===module) {
  const args = process.argv.slice(2);
  const git = (...a)=>execFileSync('git',a,{cwd:root,encoding:'utf8'}).split('\0').filter(Boolean);
  const files = args.includes('--diff') ? [
    ...git('diff','--name-only','-z','HEAD'), ...git('ls-files','--others','--exclude-standard','-z')
  ] : [];
  if (!args.length) console.log('node tools/work.cjs 種別… [--diff]  複数指定可。全種別を表示します。');
  const names = select(args.length ? args.filter(a=>a!=='--diff') : Object.keys(routes), files);
  for (const name of names) {
    const r = routes[name];
    console.log('\n'+name+'  '+r.docs.split(' ').map(d=>'docs/'+d+'.md').join(' '));
    console.log(r.rule);
    for (const check of r.checks||[]) console.log('  '+check);
  }
}
module.exports = {routes, select};
