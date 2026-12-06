// 第二章第2節「バグダッド反攻」の作戦説明の見本（案、2026-12-05）。ゲームの作戦説明画面に、仮の作戦を2つ（俯瞰・作戦）入れて写す。
// 使い方: node tools/maps/briefing-sample-baghdad.cjs <Natural Earth の geojson のフォルダ> <写真を書き出すフォルダ> [俯瞰の JSON] [作戦の JSON]
//   作戦の JSON（任意）: {slides:[{code,num,title,from,to,aim,units,est,trg,say,items:[{type:unit|label|arrow|area,…}],ring,fronts}]}。from・to は 05:00 からの分
//   俯瞰の JSON（任意）: {slides:[{code,num,title,date,span:[開始日,日数],aim,units,est,trg,say,regions:[[[経度,緯度]…]],line,elines,arrows:[{pts,kind}],labels:[{at,text,team}],drops,mapUnits}],groups:[{subs:[枚の番号…],code,num,title,date,span,aim,steps,trg}]}。日は 09.03 を 0 とする
//   Natural Earth（public domain）は https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ から
//   ne_50m_admin_0_countries・ne_50m_lakes・ne_50m_rivers_lake_centerlines・ne_10m_lakes・ne_10m_rivers_lake_centerlines・ne_10m_urban_areas を取る。
// 道路・市街・拠点は手で置いた仮の線（盤ができたら盤のデータで描き直す。docs/briefing.md 1.6）。
const fs=require('fs'),path=require('path');
const ROOT=path.join(__dirname,'..','..'),NE=path.resolve(process.argv[2]),OUT=path.resolve(process.argv[3]);
const {chromium}=require(path.join(ROOT,'node_modules/playwright'));
fs.mkdirSync(path.join(OUT,'frames'),{recursive:true});
// prep.js の中の関数を外から呼べる写しと、それを読む index.html の写しを書き出しフォルダに作る
{let p=fs.readFileSync(path.join(ROOT,'prep.js'),'utf8');const i=p.lastIndexOf('})();');
 p=p.slice(0,i)+"window.__p={OPS,show:s=>show(s),open:id=>{sortieOp=id;briefingSlide=0;briefingOpId=null;show('briefing');},slide:i=>{briefingSlide=i;updateBriefingSlide();}};\n"+p.slice(i);
 fs.writeFileSync(path.join(OUT,'prep-x.js'),p);
 const h='<meta charset="utf-8"><base href="file://'+ROOT+'/">'+fs.readFileSync(path.join(ROOT,'index.html'),'utf8').replace('<script src="prep.js"></script>','<script src="file://'+path.join(OUT,'prep-x.js')+'"></script>');
 fs.writeFileSync(path.join(OUT,'index-x.html'),h);}

const ov={lon0:25,lat0:14,kx:Math.cos(30*Math.PI/180)*111.32/30,ky:110.57/30,w:118.9,h:103.2};
const lc={lon0:43.85,lat0:32.98,kx:Math.cos(33.3*Math.PI/180)*111.32,ky:110.57,w:79,h:80};
const P=(m,lon,lat)=>[+((lon-m.lon0)*m.kx).toFixed(2),+((lat-m.lat0)*m.ky).toFixed(2)];
const PP=(m,pts)=>pts.map(([a,b])=>P(m,a,b));
const read=f=>JSON.parse(fs.readFileSync(path.join(NE,f+'.geojson')));
const rings=g=>g.type==='Polygon'?g.coordinates:g.type==='MultiPolygon'?g.coordinates.flat():g.type==='LineString'?[g.coordinates]:g.type==='MultiLineString'?g.coordinates:[];
function grab(f,m,box,names,step=1){
  const out=[];
  for(const ft of read(f).features){
    const n=ft.properties.name||ft.properties.NAME;
    if(names&&!names.includes(n))continue;
    for(const r of rings(ft.geometry)){
      if(!r.some(c=>c[0]>=box[0]&&c[0]<=box[2]&&c[1]>=box[1]&&c[1]<=box[3]))continue;
      out.push(r.filter((_,i)=>i%step===0||i===r.length-1).map(c=>P(m,c[0],c[1])));
    }
  }
  return out;
}
const OVBOX=[18,6,68,48],LCBOX=[43.4,32.6,45.1,34];
const geo={
  ov:{land:grab('ne_50m_admin_0_countries',ov,OVBOX),
      lakes:grab('ne_50m_lakes',ov,OVBOX),
      rivers:grab('ne_50m_rivers_lake_centerlines',ov,OVBOX,['Al Furat','Firat','Euphrates','Dicle','Tigris','Nile','Damietta Branch','Rosetta Branch','Shatt al Arab','Suez Canal','Jordan'])},
  lc:{tigris:grab('ne_10m_rivers_lake_centerlines',lc,[43.6,32.9,45,33.85],['Tigris']).sort((a,b)=>b.length-a.length)[0].filter(([x,y])=>y>-12&&y<95&&x<95),
      lakes:grab('ne_10m_lakes',lc,LCBOX),
      rivers:grab('ne_10m_rivers_lake_centerlines',lc,LCBOX,['Tigris','Euphrates']),
      urban:grab('ne_10m_urban_areas',lc,LCBOX)}  // 市街地の範囲（Natural Earth の urban areas。衛星の画像から作った範囲）
};

// ---- 俯瞰（エジプト〜イラン）----
const O=(a,b)=>P(ov,a,b), OL=pts=>PP(ov,pts);
const cities=[['カイロ',31.24,30.04],['アレクサンドリア',29.92,31.2],['エルサレム',35.22,31.77],['ダマスカス',36.29,33.51],['アンカラ',32.85,39.93],
  ['バグダッド',44.37,33.31],['モスル',43.13,36.34],['クウェート',47.98,29.37],['リヤド',46.72,24.71],['ドバイ',55.27,25.2],['テヘラン',51.39,35.69],['バスラ',47.78,30.51]];
const mountains=[['トロス山脈',[[30.5,37.0],[32.5,36.8],[34.5,37.2],[36.5,37.8],[38.5,38.1],[40.5,38.2],[42.5,37.7],[44.0,37.4]],[33.2,38.1]],
  ['ザグロス山脈',[[45.3,36.3],[46.2,34.9],[47.2,33.8],[48.3,32.8],[49.6,31.4],[51.0,30.0],[52.6,28.8],[54.6,27.9],[56.6,27.6]],[49.6,33.0]]];
const occSinai=[[32.3,31.3],[34.25,31.3],[34.9,29.5],[34.3,27.8],[33.4,27.9],[32.55,29.9]];
const occHormuzW=[[55.0,25.5],[56.4,26.4],[57.0,24.5],[58.6,23.6],[59.8,22.4],[58.0,20.0],[55.5,22.5],[54.0,24.0]];
const occHormuzE=[[54.5,26.7],[56.0,27.4],[57.6,27.2],[58.8,26.4],[58.5,25.4],[56.5,26.0],[55.2,26.3]];
const occBig=[[29.6,31.1],[30.0,30.2],[31.2,29.8],[32.55,29.9],[33.4,27.9],[35,28],[39,21.5],[42.7,16],[43,12.6],[45,12.5],[52,15],[57,18],[60,22],[59.8,22.4],[58,25],
  [57.6,27.0],[56.6,27.2],[54.6,27.5],[52.6,28.4],[51.0,29.7],[49.6,31.0],[48.3,32.3],[47.2,33.0],[46.4,32.9],[45.6,32.7],[44.95,32.95],[44.6,33.2],[44.38,33.3],
  [44.15,33.9],[43.8,34.8],[43.45,35.6],[43.05,36.3],[42.4,37.0],[41.5,37.05],[40.0,36.85],[38.5,36.75],[37.0,36.65],[36.15,36.55],[35.9,35.9],[35.6,34.5],[35.0,32.8],[34.25,31.4],[31.5,31.65],[30.4,31.55]];
const occEarly=[[29.6,31.1],[30.0,30.2],[31.2,29.8],[32.55,29.9],[33.4,27.9],[35,28],[39,21.5],[42.7,16],[43,12.6],[45,12.5],[52,15],[57,18],[60,22],[59.8,22.4],[58,25],
  [57.6,27.0],[56.6,27.2],[54.6,27.5],[52.6,28.4],[51.0,29.0],[50.2,29.4],[48.6,29.3],[47.9,29.7],[47.0,29.2],[45.5,29.3],[44.0,29.3],[42.0,30.8],[39.2,32.2],
  [38.0,32.6],[36.6,32.8],[35.6,33.0],[35.1,33.1],[34.25,31.4],[31.5,31.65],[30.4,31.55]];
const occMid=[[29.6,31.1],[30.0,30.2],[31.2,29.8],[32.55,29.9],[33.4,27.9],[35,28],[39,21.5],[42.7,16],[43,12.6],[45,12.5],[52,15],[57,18],[60,22],[59.8,22.4],[58,25],
  [57.6,27.0],[56.6,27.2],[54.6,27.5],[52.6,28.4],[51.0,29.3],[49.2,29.6],[48.6,30.2],[48.0,30.7],[47.0,30.4],[46.0,30.3],[44.5,31.0],[42.5,32.2],[40.0,33.0],[38.6,34.1],
  [37.3,34.7],[36.6,35.0],[35.9,35.0],[35.6,34.5],[35.0,32.8],[34.25,31.4],[31.5,31.65],[30.4,31.55]];
const frontLine=[[36.15,36.75],[37.0,36.95],[38.5,37.05],[40.0,37.1],[41.5,37.3],[42.5,37.2],[43.2,36.45],[43.65,35.6],[44.0,34.8],[44.3,33.9],[44.5,33.32],[44.95,33.05],[45.7,32.85],[46.4,33.1],
  [47.3,33.3],[48.4,32.6],[49.7,31.3],[51.1,30.0],[52.7,28.7],[54.6,27.9],[56.6,27.6],[57.8,27.5]];
const REG={"sinai2":[[32.2,31.3],[34.5,31.55],[34.9,29.5],[34.3,27.8],[33.4,27.9],[32.3,29.9],[32.1,30.6]],"uae2":[[54,24],[55,25.5],[56.4,26.4],[57,24.5],[58.6,23.6],[59.8,22.4],[58,20],[55.5,22.5]],"iran2":[[54,26.6],[56,27.4],[57.6,27.2],[58.8,26.4],[58.5,25.4],[56.5,26],[55.2,26.3]],"egypt3":[[30.9,30],[31.4,29.8],[32.55,29.9],[33.4,27.9],[34.3,27.8],[34.9,29.5],[35.5,31.5],[35.6,32.3],[35,32.8],[34.25,31.4],[32.2,31.3],[31.3,31]],"coast3":[[51.5,24],[53,24.2],[54,24],[55.5,22.5],[58,20],[59.8,22.4],[58.6,23.6],[57,24.5],[56.4,26.4],[55,25.5],[52,24.4],[51,25.8],[50.2,26.6],[49.6,27.4],[48.6,28.2],[48,28.9],[47.5,28.6],[48.3,27.6],[49,26.6],[49.8,25.4],[50.5,24.6]],"iran3":[[50.6,29.2],[51.6,28.4],[53,27.6],[54.5,27.3],[56,27.5],[57.6,27.2],[58.8,26.4],[58.5,25.4],[56.5,26],[55.2,26.3],[54,26.6],[52.5,27.2],[51.2,27.9],[50.8,28.8]],"north4":[[29.6,31.1],[30,30.2],[31.2,29.8],[32.55,29.9],[33.4,27.9],[34.3,27.8],[35,28.3],[36.5,29.4],[38.5,29.8],[41,29.6],[44,29],[46.5,28.6],[47.5,28.6],[47.9,29],[48.1,29.5],[47.7,29.95],[47,29.4],[46,29.3],[44.7,29.2],[43,30],[41.5,31],[39.2,32.2],[38,32.6],[36.6,32.8],[35.6,33],[35.1,33.1],[34.25,31.4],[31.5,31.65],[30.4,31.55]],"east4":[[47.5,28.6],[48.6,28.2],[49.6,27.4],[50.2,26.6],[51,25.8],[52,24.4],[55,25.5],[56.4,26.4],[57,24.5],[58.6,23.6],[59.8,22.4],[58.5,21],[56,20.6],[52,21],[48.5,22],[46,23.2],[45.2,24.5],[45.5,26],[46.2,27.5]],"iran4":[[48.2,30.4],[48.8,31.4],[49.6,31],[50.6,30],[51.6,28.6],[53,27.8],[54.6,27.5],[56.6,27.6],[57.6,27.2],[58.8,26.4],[58.5,25.4],[56.5,26],[55.2,26.3],[54,26.6],[52.5,27.2],[51.2,27.9],[50.6,28.9],[50.1,29.6],[49.2,30.1]]};
const ovSlides=[
  {code:'S-01',num:'俯瞰1',title:'第二次降下',date:'A.E.45.09.03',
    aim:'共和国軍、シナイ半島およびホルムズ海峡両岸に降下。スエズとペルシャ湾口を同時に制圧。',
    units:[{k:'gar',name:'湾岸守備隊',task:'アラビア半島東岸に展開',team:'g'},{k:'gar',name:'エジプト守備隊',task:'スエズ運河の線にて交戦',team:'g'}],
    est:['シナイ方面：スエズ運河・ガザへ','ホルムズ方面：ドバイとイラン沿岸へ。湾口を封鎖'],
    trg:['西（欧州・アフリカ）からの増援路を遮断'],
    say:['中東方面司令部','共和国軍、シナイとホルムズの両岸に降下。湾の出口とスエズを同時に押さえられた。'],
    regions:[occSinai,occHormuzW,occHormuzE],
    items:[{type:'drop',at:O(33.6,29.8)},{type:'drop',at:O(56.6,24.6)},{type:'drop',at:O(56.8,26.9)},
      {type:'label',at:O(31,27.2),text:'シナイ降下',team:'e'},{type:'label',at:O(57.6,23),text:'ホルムズ降下',team:'e'},
      {type:'arrow',pts:OL([[33.6,30.1],[32.9,30.2],[32.4,30.25]]),kind:'enemy'},{type:'arrow',pts:OL([[34,30.4],[34.3,31],[34.45,31.4]]),kind:'enemy'},
      {type:'arrow',pts:OL([[56.4,25],[55.9,25.2],[55.3,25.2]]),kind:'enemy'},{type:'arrow',pts:OL([[56.6,27.1],[55.8,26.9],[55,26.85]]),kind:'enemy'},
      {type:'unit',at:O(54.2,24.4),kind:'gar',team:'g'},{type:'unit',at:O(32.3,30.6),kind:'gar',team:'g'}]},
  {code:'S-02',num:'俯瞰2',title:'湾岸撤退',date:'A.E.45.09.08',
    aim:'湾岸守備隊、ドバイより海路クウェートへ撤退。中央アジア新兵大隊、クウェート南部にて遅滞戦（第1節）。',
    units:[{k:'gar',name:'湾岸守備隊',task:'ジュベル・アリ港より船団にて撤退',team:'g'},{k:'inf',name:'中央アジア新兵大隊',task:'クウェート南部にて遅滞戦',team:'f'}],
    est:['ホルムズ方面の敵、湾岸を北上しクウェートへ','シナイ方面の敵、カイロ・エルサレムへ','イラン沿岸の敵、ブーシェフルへ'],
    trg:['撤退船団、シュアイバ港に入港'],
    say:['中東方面司令部','船団は入港した。だが半島はもう保てん。クウェートも長くはもたない。'],
    regions:[REG.sinai2,REG.uae2,REG.iran2],
    items:[{type:'arrow',pts:OL([[55.1,25.4],[53.2,26.6],[51.0,27.6],[49.4,28.6],[48.3,29.2]]),kind:'convoy'},{type:'label',at:O(50,26.6),text:'撤退船団',team:'gold'},
      {type:'arrow',pts:OL([[55.3,24.8],[52.5,24.5],[50.6,25.6],[49.6,26.8],[48.3,28.1]]),kind:'enemy'},
      {type:'arrow',pts:OL([[32.6,30.1],[31.6,30]]),kind:'enemy'},{type:'arrow',pts:OL([[34.6,31],[35,31.5],[35.2,31.9]]),kind:'enemy'},{type:'arrow',pts:OL([[55,26.8],[53,27.4],[51.2,28.6]]),kind:'enemy'},
      {type:'unit',at:O(47.8,29.0),kind:'inf',team:'f'},{type:'label',at:O(43.4,28.3),text:'第1節 ホルムズ撤退',team:'f'}]},
  {code:'S-03',num:'俯瞰3',title:'北部進出',date:'A.E.45.09.09',
    aim:'シナイの敵はヨルダンを経て東へ、クウェート南方の敵は西へ。両者はイラク国境の手前で合流を図る。別動隊はリヤドへ。',
    units:[{k:'gar',name:'クウェート守備隊',task:'船団の揚陸を援護。損耗大',team:'g'},{k:'gar',name:'リヤドの部隊',task:'敵別動隊を遅滞',team:'g'}],
    est:['シナイの敵、ヨルダンを経て東進','クウェート南方の敵、イラク国境沿いに西進','別動隊、湾岸よりリヤドへ','カイロよりアレクサンドリアへ、ブーシェフルよりフーゼスターンへ'],
    trg:['東西の敵、イラク国境の手前で合流'],
    say:['中東方面司令部','シナイの敵が東へ出た。クウェートの敵と結べば、半島は北で切られる。'],
    regions:[REG.egypt3,REG.coast3,REG.iran3],
    items:[{type:'arrow',pts:OL([[35.6,30.8],[37.6,30.2],[40.5,29.9],[43.4,29.5]]),kind:'enemy'},{type:'arrow',pts:OL([[47.4,28.8],[46,29],[44.6,29.25]]),kind:'enemy'},
      {type:'arrow',pts:OL([[49.9,26],[48.3,25.4],[47,24.8]]),kind:'enemy'},{type:'label',at:O(48,24),text:'別動隊',team:'e'},
      {type:'arrow',pts:OL([[31.3,30.1],[30.4,30.7],[30,31.1]]),kind:'enemy'},{type:'arrow',pts:OL([[51.2,28.6],[50.1,29.9],[48.8,31]]),kind:'enemy'}]},
  {code:'S-04',num:'俯瞰4',title:'半島南進',date:'A.E.45.09.10',
    aim:'イラク国境の手前に敵の前線。クウェート陥落。リヤドの別動隊は紅海とイエメンへ、ドバイ・オマーンの敵もイエメンへ。',
    units:[{k:'gar',name:'クウェート守備隊',task:'クウェートを放棄、バスラへ後退',team:'g'}],
    est:['リヤドより紅海岸（ジッダ）へ','リヤドよりイエメンへ','ドバイ・オマーンよりイエメンへ'],
    trg:['半島全域の陥落'],
    say:['中東方面司令部','クウェートを放棄する。湾岸の部隊はバスラへ下がれ。'],
    regions:[REG.north4,REG.east4,REG.iran4],
    items:[{type:'arrow',pts:OL([[46.4,24.3],[43.5,23],[40,21.8]]),kind:'enemy'},{type:'arrow',pts:OL([[46.3,23.7],[45.6,20],[44.6,16.2]]),kind:'enemy'},{type:'arrow',pts:OL([[56,22],[53,19],[49.5,16.6],[47,15.6]]),kind:'enemy'},
      {type:'label',at:O(37,31),text:'イラク国境の手前の前線',team:'e'},
      {type:'arrow',pts:OL([[47.9,29.5],[47.8,30.3]]),kind:'back'}]},
  {code:'S-05',num:'俯瞰5',title:'半島陥落',date:'A.E.45.09.11',
    aim:'アラビア半島全域・エジプト北部が敵占領下。敵、ダマスカスとバスラへ。',
    units:[{k:'gar',name:'エジプト守備隊',task:'ナイル・デルタより西方へ後退',team:'g'},{k:'gar',name:'湾岸・クウェートの部隊',task:'バスラにて遅滞戦',team:'g'}],
    est:['エルサレムよりダマスカスへ','クウェートよりバスラへ','ヨルダンより西部砂漠を東進'],
    trg:['ダマスカスに敵接近'],
    say:['中東方面司令部','半島は落ちた。次はダマスカスとバスラだ。'],
    regions:[occEarly,REG.iran4],
    items:[{type:'arrow',pts:OL([[35.5,32.6],[35.9,33],[36.2,33.4]]),kind:'enemy'},{type:'arrow',pts:OL([[47.9,29.6],[47.85,30.3]]),kind:'enemy'},{type:'arrow',pts:OL([[37.5,31.5],[39.5,32.6],[41,33]]),kind:'enemy'},
      {type:'label',at:O(38.2,26.2),text:'エジプト・半島陥落',team:'e'}]},
  {code:'S-06',num:'俯瞰6',title:'全面後退',date:'A.E.45.09.12–09.14',
    aim:'ダマスカス・バスラ陥落。敵、レバントを北上し西部砂漠を東進。各地の部隊は敵を遅滞しつつ北へ後退。',
    units:[{k:'inf',name:'遅滞部隊（緊急投入）',task:'各地で敵の進撃を遅滞',team:'f'},{k:'gar',name:'湾岸の部隊',task:'バスラよりチグリス川の線へ後退',team:'g'},{k:'gar',name:'レバントの部隊',task:'シリア北部を経てトロス山脈へ後退',team:'g'}],
    est:['ダマスカスよりアレッポへ','バスラよりアマーラへ','西部砂漠よりラマーディへ'],
    trg:['後退部隊、トロス・チグリス・ザグロスの線に到達'],
    say:['中東方面司令部','ダマスカスを放棄。遅滞部隊が時間を稼ぐ間に、北へ下がれ。'],
    regions:[occMid,REG.iran4],
    items:[{type:'arrow',pts:OL([[36.3,33.6],[36.8,34.6],[37.2,35.9]]),kind:'enemy'},{type:'arrow',pts:OL([[47.8,30.6],[47.1,31.8],[46.4,32.4]]),kind:'enemy'},{type:'arrow',pts:OL([[41,33],[42.3,33.3],[43.2,33.42]]),kind:'enemy'},
      {type:'arrow',pts:OL([[47.9,30.4],[46.8,31.2],[45.8,32.4]]),kind:'back'},
      {type:'arrow',pts:OL([[36.3,34.5],[36.5,35.8],[36.6,37.3]]),kind:'back'},
      {type:'label',at:O(37.2,29.2),text:'敵を遅滞しつつ後退',team:'f'}]},
  {code:'S-07',num:'俯瞰7',title:'防衛線構築',date:'A.E.45.09.15–09.20',
    aim:'アラビア半島・エジプト北部を放棄。トロス山脈・チグリス川・ザグロス山脈の線に後退し、防衛線を構築。',
    units:[{k:'gar',name:'中東方面軍（再編）',task:'防衛線に展開',team:'g'},{k:'inf',name:'遅滞部隊（緊急投入）',task:'前線にて敵の進撃を遅滞',team:'f'}],
    est:['エジプトはアレクサンドリア・カイロまで敵占領下','アラビア半島は全域が敵占領下','敵、トロス山脈の南麓とチグリス川の西岸へ'],
    trg:['防衛線の構築完了'],
    say:['中東方面司令部','トロス、チグリス、ザグロス。この線で踏みとどまる。退いた部隊は線の後ろで立て直せ。'],
    regions:[occBig],line:frontLine,
    items:[{type:'label',at:O(45,39),text:'防衛線',team:'f'}]},
  {code:'S-08',num:'俯瞰8',title:'バグダッド危機',date:'A.E.45.09.24',
    aim:'敵主力、バグダッドに集中。市街の8割を喪失。陥落すればチグリスの線は南北に分断、テヘランへの道が開く。',
    units:[{k:'gar',name:'バグダッド守備隊',task:'市街東部を保持。損耗大',team:'g'}],
    est:['西（ラマーディ）・南（ヒッラ）より敵主力が市街へ集中','敵主力の両翼は手薄'],
    trg:['本作戦：バグダッド反攻'],
    say:['中東方面司令部','バグダッドが落ちれば、線は二つに割れる。敵が市街に食い込んでいる今が好機だ。'],
    regions:[occBig],line:frontLine,
    items:[{type:'arrow',pts:OL([[40.5,34.2],[42.3,33.7],[43.8,33.4]]),kind:'enemy'},{type:'arrow',pts:OL([[45.2,31.0],[44.8,32.2],[44.45,33.05]]),kind:'enemy'},
      {type:'area',at:O(44.37,33.31),rx:2.6,ry:2.6,kind:'fire'},
      {type:'arrow',pts:OL([[44.6,33.45],[46.6,34.3],[49.0,35.0],[51.1,35.6]]),kind:'plan',dash:true},{type:'label',at:O(47,35.4),text:'テヘランへの道',team:'f'}]}
];

// ---- 作戦（バグダッド周辺）----
const L=(a,b)=>P(lc,a,b), LL=pts=>PP(lc,pts);
const city=[[44.25,33.30],[44.28,33.38],[44.34,33.42],[44.42,33.43],[44.50,33.41],[44.55,33.36],[44.55,33.28],[44.50,33.23],[44.42,33.22],[44.33,33.23],[44.27,33.26]];
const pocket=[[44.47,33.40],[44.50,33.41],[44.55,33.36],[44.55,33.28],[44.52,33.25],[44.485,33.27],[44.47,33.33]];
const roads=[['1号線',[[44.38,33.36],[44.33,33.43],[44.29,33.50],[44.27,33.56],[44.25,33.65],[44.22,33.72]],[44.17,33.60]],
  ['10号線',[[44.33,33.31],[44.20,33.30],[44.08,33.29],[43.95,33.32],[43.80,33.35]],[43.93,33.345]],
  ['8号線',[[44.37,33.25],[44.37,33.15],[44.37,33.06],[44.35,32.95]],[44.38,33.00]],
  ['6号線',[[44.50,33.27],[44.58,33.17],[44.68,33.05]],[44.61,33.09]],
  ['2号線',[[44.50,33.38],[44.58,33.50],[44.66,33.70]],[44.60,33.60]],
  ['',[[44.27,33.52],[44.15,33.42],[44.08,33.29]]],['',[[44.08,33.29],[44.16,33.17],[44.30,33.12],[44.37,33.12]]]];
const sites=[['A','バグダッド東部',44.505,33.34],['B','バグダッド西部',44.31,33.33],['C','タージ',44.27,33.52],['D','アブ・グレイブ',44.08,33.29],
  ['E','マフムーディーヤ',44.37,33.07],['F','バグダッド飛行場',44.235,33.262],['N','北橋頭堡',44.29,33.64],['S','南橋頭堡',44.445,33.17]];
const enemyCity=[{type:'unit',at:L(44.36,33.36),kind:'tank',team:'e'},{type:'unit',at:L(44.30,33.29),kind:'hinf',team:'e'},{type:'unit',at:L(44.43,33.31),kind:'inf',team:'e'},
  {type:'unit',at:L(44.45,33.38),kind:'tank',team:'e'},{type:'label',at:L(44.24,33.40),text:'敵主力（市街）',team:'e'}];
const opSlides=[
  {code:'P-00',num:'状況',title:'戦線状況',from:0,to:0,
    aim:'敵主力を市街に拘束したまま、両翼を突破しアブ・グレイブにて合流。市街の敵を包囲せよ。',
    units:[{k:'gar',name:'バグダッド守備隊',task:'市街東部（A）を保持。損耗大',team:'g'},{k:'tank',name:'北翼打撃群',task:'中央アジア新兵大隊＋友軍。北橋頭堡に集結',team:'f'},
      {k:'tank',name:'南翼打撃群',task:'友軍。南橋頭堡に集結',team:'g'},{k:'art',name:'東岸砲兵群',task:'チグリス東岸に展開',team:'g'}],
    est:['敵主力、市街にて A へ攻撃続行','両翼（C・E）は二線級部隊にて警戒','補給路は10号線（D）と8号線（E）'],
    trg:['05:00 攻撃準備射撃開始'],
    say:['中東方面司令部','敵の主力は市街に食い込んで動けん。両翼は薄い。そこを断つ。'],
    items:[...enemyCity,
      {type:'unit',at:L(44.25,33.535),kind:'inf',team:'e'},{type:'label',at:L(44.06,33.555),text:'敵 北翼（二線級）',team:'e'},
      {type:'unit',at:L(44.35,33.075),kind:'inf',team:'e'},{type:'label',at:L(44.19,33.04),text:'敵 南翼（二線級）',team:'e'},
      {type:'arrow',pts:LL([[43.88,33.33],[44.08,33.29],[44.26,33.30]]),kind:'enemy'},{type:'arrow',pts:LL([[44.36,32.99],[44.37,33.12],[44.37,33.23]]),kind:'enemy'},
      {type:'unit',at:L(44.31,33.655),kind:'tank',team:'f'},{type:'unit',at:L(44.28,33.665),kind:'inf',team:'f'},{type:'label',at:L(44.08,33.69),text:'北翼打撃群',team:'f'},
      {type:'unit',at:L(44.445,33.155),kind:'tank',team:'g'},{type:'label',at:L(44.47,33.125),text:'南翼打撃群',team:'g'},
      {type:'unit',at:L(44.52,33.34),kind:'gar',team:'g'},
      {type:'unit',at:L(44.56,33.47),kind:'art',team:'g'},{type:'unit',at:L(44.58,33.22),kind:'art',team:'g'},{type:'label',at:L(44.585,33.44),text:'東岸砲兵群',team:'g'}]},
  {code:'P-01',num:'第1段階',title:'攻撃準備射撃',from:0,to:90,
    aim:'降雨下、両翼の敵陣地を制圧。敵の航空偵察は低調。',
    units:[{k:'art',name:'東岸砲兵群',task:'C・E の敵陣地を制圧射撃',team:'g'},{k:'tank',name:'北翼・南翼打撃群',task:'射撃終了まで橋頭堡にて待機',team:'f'}],
    est:['雨により敵の航空偵察は困難'],
    trg:['06:30 射撃終了'],
    say:['中東方面司令部','雨で敵の目は利かん。射撃開始。'],
    items:[{type:'area',at:L(44.26,33.53),rx:5,ry:4,kind:'fire'},{type:'area',at:L(44.36,33.08),rx:5,ry:4,kind:'fire'},
      {type:'label',at:L(44.13,33.48),text:'制圧射撃',team:'gold'}]},
  {code:'P-02',num:'第2段階',title:'両翼突破',from:90,to:300,
    aim:'C・E の敵陣地を突破。残敵には構わず前進。',
    units:[{k:'tank',name:'北翼打撃群',task:'C の敵陣地を突破',team:'f'},{k:'tank',name:'南翼打撃群',task:'8号線を遮断、E の敵を拘束',team:'g'},
      {k:'inf',name:'拘束隊（友軍）',task:'チグリス川を渡り市街北部を攻撃。敵主力の反転を遅滞',team:'g'},{k:'gar',name:'バグダッド守備隊',task:'A より西へ反撃し、敵主力を拘束',team:'g'}],
    est:['敵主力の反転は遅延（市街戦にて拘束中）'],
    trg:['C 突破'],
    say:['中東方面司令部','残敵には構うな。前へ出ろ。'],
    items:[{type:'arrow',pts:LL([[44.29,33.63],[44.27,33.58],[44.25,33.53]]),kind:'plan'},
      {type:'arrow',pts:LL([[44.44,33.165],[44.40,33.14],[44.36,33.12]]),kind:'plan',team:'g'},
      {type:'unit',at:L(44.47,33.475),kind:'inf',team:'g'},{type:'unit',at:L(44.44,33.485),kind:'hinf',team:'g'},{type:'label',at:L(44.47,33.51),text:'拘束隊（友軍）',team:'g'},
      {type:'arrow',pts:LL([[44.455,33.465],[44.40,33.44],[44.36,33.41]]),kind:'plan',team:'g'},
      {type:'arrow',pts:LL([[44.52,33.33],[44.475,33.325]]),kind:'plan',team:'g'}]},
  {code:'P-03',num:'第3段階',title:'突進',from:300,to:600,
    aim:'北翼は C から D へ、南翼はユーフラテス河畔を北西へ。D にて合流せよ。',
    units:[{k:'tank',name:'北翼打撃群',task:'残敵を迂回し D へ突進',team:'f'},{k:'tank',name:'南翼打撃群',task:'E 北方より D へ突進',team:'g'}],
    est:['市街の敵の一部、反転し北翼の側面を攻撃するおそれ'],
    trg:['D 到達'],
    say:['中東方面司令部','止まれば囲まれるのはこちらだ。D まで走れ。'],
    items:[{type:'arrow',pts:LL([[44.24,33.51],[44.15,33.42],[44.10,33.33]]),kind:'plan'},
      {type:'arrow',pts:LL([[44.34,33.12],[44.24,33.15],[44.15,33.2],[44.10,33.26]]),kind:'plan',team:'g'},
      {type:'arrow',pts:LL([[44.33,33.40],[44.24,33.44]]),kind:'enemy'}]},
  {code:'P-04',num:'第4段階',title:'包囲完成',from:600,to:780,
    aim:'D にて合流。10号線・8号線を遮断し、市街の敵の補給を断つ。',
    units:[{k:'tank',name:'北翼・南翼打撃群',task:'D にて合流、包囲網を形成',team:'f'},{k:'gar',name:'バグダッド守備隊',task:'A を保持',team:'g'}],
    est:['包囲下の敵、補給途絶により戦力低下'],
    trg:['合流完了'],
    say:['中東方面司令部','輪は閉じた。敵の補給は止まる。'],
    ring:[[44.29,33.62],[44.22,33.52],[44.12,33.40],[44.07,33.29],[44.14,33.19],[44.26,33.13],[44.40,33.15],[44.46,33.18]],
    items:[{type:'unit',at:L(44.09,33.30),kind:'tank',team:'f'},{type:'unit',at:L(44.07,33.275),kind:'tank',team:'g'},{type:'label',at:L(43.88,33.255),text:'合流',team:'f'},
      {type:'unit',at:L(44.255,33.565),kind:'tank',team:'f'},{type:'unit',at:L(44.17,33.46),kind:'inf',team:'f'},{type:'unit',at:L(44.105,33.36),kind:'apc',team:'f'},
      {type:'unit',at:L(44.105,33.225),kind:'tank',team:'g'},{type:'unit',at:L(44.20,33.15),kind:'inf',team:'g'},{type:'unit',at:L(44.33,33.125),kind:'hinf',team:'g'},{type:'unit',at:L(44.42,33.15),kind:'inf',team:'g'}]},
  {code:'P-05',num:'第5段階',title:'内外両面防御',from:780,to:1440,
    aim:'翌05:00まで包囲網を保持。市街の敵の脱出と、外からの救援を阻止。',
    units:[{k:'tank',name:'北翼打撃群',task:'D 西方に外周防衛線を構築',team:'f'},{k:'tank',name:'南翼打撃群',task:'包囲網南部を保持',team:'g'},
      {k:'inf',name:'拘束隊（友軍）',task:'包囲下の敵を北と南から攻撃し、脱出を遅滞',team:'g'},{k:'gar',name:'バグダッド守備隊',task:'市街にて反撃開始',team:'g'}],
    est:['包囲下の敵、西へ脱出の動き','ファルージャ方面より救援部隊のおそれ（規模・時期不明）'],
    trg:['翌05:00 包囲網保持'],
    say:['中東方面司令部','中からも外からも来る。朝まで輪を保てば、市街の敵は干上がる。'],
    ring:[[44.29,33.62],[44.22,33.52],[44.12,33.40],[44.07,33.29],[44.14,33.19],[44.26,33.13],[44.40,33.15],[44.46,33.18]],
    items:[...[{type:'unit',at:L(44.255,33.565),kind:'tank',team:'f'},{type:'unit',at:L(44.17,33.46),kind:'inf',team:'f'},{type:'unit',at:L(44.105,33.36),kind:'apc',team:'f'},
      {type:'unit',at:L(44.105,33.225),kind:'tank',team:'g'},{type:'unit',at:L(44.20,33.15),kind:'inf',team:'g'},{type:'unit',at:L(44.33,33.125),kind:'hinf',team:'g'},{type:'unit',at:L(44.42,33.15),kind:'inf',team:'g'}],{type:'arrow',pts:LL([[44.28,33.32],[44.18,33.30],[44.12,33.30]]),kind:'enemy'},{type:'label',at:L(44.13,33.355),text:'脱出（推定）',team:'e'},
      {type:'arrow',pts:LL([[43.80,33.36],[43.92,33.33],[44.02,33.30]]),kind:'enemy'},{type:'label',at:L(43.86,33.39),text:'救援（推定）',team:'e'},
      {type:'arrow',pts:LL([[44.30,33.47],[44.31,33.40]]),kind:'plan',team:'g'},{type:'arrow',pts:LL([[44.40,33.17],[44.35,33.22]]),kind:'plan',team:'g'},
      {type:'unit',at:L(44.29,33.49),kind:'inf',team:'g'},{type:'unit',at:L(44.405,33.185),kind:'inf',team:'g'},{type:'label',at:L(44.30,33.205),text:'拘束攻撃',team:'g'}],
    fronts:true}
];

let OV_JSON=null,OP_GROUPS=null;  // 作戦の JSON の groups（任意）: 俯瞰と同じく、最初と最後のほかを動く枚にまとめる（ユーザー 2026-12-06）
if(process.argv[4]){
  OV_JSON=JSON.parse(fs.readFileSync(path.resolve(process.argv[4]),'utf8'));
  ovSlides.length=0;
  for(const s of OV_JSON.slides){
    const items=[];
    for(const d of s.drops||[]) items.push({type:'drop',at:O(...d)});
    for(const r of s.mapUnits||[]) items.push({type:'unit',at:O(...r.at),kind:r.kind,team:r.team});
    for(const a of s.arrows||[]) items.push({type:'arrow',pts:OL(a.pts),kind:a.kind});
    for(const l of s.labels||[]) items.push({type:'label',at:O(...l.at),text:l.text,team:l.team});
    ovSlides.push({...s,items,elines:(s.elines||[]).map(OL)});
  }
}
for(const s of ovSlides){if(s.regions)s.regions=s.regions.map(OL);if(s.line)s.line=OL(s.line);if(s.regions&&s.regions.some(r=>!r))throw new Error('region '+s.code);}
function offset(pts,dd){return pts.map((p,i)=>{const a=pts[Math.max(0,i-1)],b=pts[Math.min(pts.length-1,i+1)],dx=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dx,dy)||1;return [+(p[0]-dy/L*dd).toFixed(2),+(p[1]+dx/L*dd).toFixed(2)];});}
// ▲の大きさは部隊の規模（ユーザー 2026-12-06「規模によって三角の大きさを変える」）。半径 km: 大隊・旅団・師団。名前の「（…）」付きは本隊から分けた大隊
// 両軍で約25万（ユーザー 2026-12-06「20〜30万」）。▲は旅団・師団・軍団の3段。プレイヤーの大隊だけは一番小さい水色の▲
const UNIT_R={'大隊':1.15,'旅団':1.5,'師団':2.1,'軍団':2.8};
const UNIT_SIZE={'中央アジア新兵大隊':'大隊','中央アジア新兵師団':'師団','第1打撃群':'軍団','第2打撃群':'軍団','第3打撃群':'師団','バグダッド守備隊':'軍団','東岸砲兵群':'師団',
  '第1打撃群（北の警戒）':'師団','第2打撃群（内周・南）':'師団','新兵師団の一部':'旅団','敵の装甲部隊（10号線）':'旅団','敵の装甲部隊（8号線）':'旅団',
  '敵主力（市街）':'軍団','敵の機甲予備':'師団','タージの守備隊':'旅団','マフムーディーヤの守備隊':'旅団','西の救援（ファルージャ方面）':'師団','南の救援（ヒッラ方面）':'旅団'};
const unitR=n=>UNIT_R[UNIT_SIZE[n]||'師団'];
// 作戦の枚を JSON で渡す（第4引数）。座標は経度・緯度、area の rx・ry は km
if(process.argv[5]){
  const OJ=JSON.parse(fs.readFileSync(path.resolve(process.argv[5]),'utf8'));OP_GROUPS=OJ.groups||null;
  opSlides.length=0;
  for(const s of OJ.slides){
    // 敵の部隊の矢印（team e）は、退却（back）でも敵の矢印（点線・先の三角つき）で描く
    const items=(s.items||[]).map(it=>it.type==='arrow'?{...it,kind:it.team==='e'?'enemy':it.kind,back:it.kind==='back',pts:LL(it.pts),r:unitR(it.name)}:it.at?{...it,at:L(...it.at),...(it.type==='unit'?{r:unitR(it.name)}:{})}:it);
    opSlides.push({...s,items,...(s.lines?{lines:s.lines.map(l=>LL(l))}:{})});
  }
}
// 作戦開始の時の地球側の前線（北→南に引く。敵は右＝西と市街の側）。枚に front（経度・緯度の列）があればそれを使う
const FRONT0=[[44.408,33.70],[44.37,33.66],[44.33,33.672],[44.285,33.675],[44.245,33.66],[44.237,33.645],[44.245,33.628],[44.285,33.616],[44.32,33.605],[44.33,33.59],[44.313,33.561],[44.305,33.503],[44.342,33.456],[44.346,33.42],
  [44.42,33.43],[44.47,33.415],[44.47,33.33],[44.485,33.27],[44.52,33.25],[44.50,33.23],[44.483,33.224],[44.489,33.205],[44.46,33.195],[44.425,33.19],[44.408,33.17],[44.425,33.148],[44.46,33.145],[44.52,33.15],[44.551,33.136],[44.576,33.073],[44.605,33.082],[44.646,33.026],[44.66,32.98]];
// 飛行場 F は新兵大隊が占領している（P-06 から）。輪の西の縁は F の東を 4.5 km 離れて回る（F のまわりだけ輪を東へ押す。ユーザー 2026-12-06）
{const F=L(44.235,33.262),RF=4.5;const dens=P=>{const o=[];for(let i=0;i<P.length;i++){const A=L(...P[i]),B=L(...P[(i+1)%P.length]),n=Math.max(1,Math.ceil(Math.hypot(B[0]-A[0],B[1]-A[1])/.8));for(let k=0;k<n;k++)o.push([P[i][0]+(P[(i+1)%P.length][0]-P[i][0])*k/n,P[i][1]+(P[(i+1)%P.length][1]-P[i][1])*k/n]);}return o;};
 // 飛行場の側の輪の西の縁は、まっすぐな線（44.275,33.305 → 44.318,33.19 を延ばした線）より西へ出さない（ユーザー 2026-12-06 の手描きの線）
 for(const s of opSlides.filter(s=>s.pocket))s.pocket=dens(s.pocket).map(p=>{if(p[1]<33.16||p[1]>33.33)return p;const xl=44.275+(33.305-p[1])/.115*.0425;return p[0]<xl?[xl,p[1]]:p;});}
{const ps=opSlides.filter(s=>s.pocket);if(ps.length){
  const P0=LL(ps[0].pocket),cx=P0.reduce((m,p)=>m+p[0],0)/P0.length,cy=P0.reduce((m,p)=>m+p[1],0)/P0.length,R0=Math.max(...P0.map(p=>Math.hypot(p[0]-cx,p[1]-cy))),B=5;
  ps.forEach((s,k)=>{const f=1-.08*Math.min(k,4);if(k===0)return;
    // 最初の輪の中の点だけ f 倍に寄せる（輪が小さくなる）。輪の外は動かさない（内周の隊は placeRing が輪に合わせて置く。輪の外の前線や部隊を引き寄せない）
    const inP=(x,y)=>{let c=false;for(let i=0,j=P0.length-1;i<P0.length;j=i++){const A=P0[i],B=P0[j];if((A[1]>y)!==(B[1]>y)&&x<(B[0]-A[0])*(y-A[1])/(B[1]-A[1])+A[0])c=!c;}return c;};
    const m=([x,y])=>{const dx=x-cx,dy=y-cy,r=Math.hypot(dx,dy);if(!r||!inP(x,y))return [x,y];return [cx+dx*f,cy+dy*f];};
    const mR=([x,y])=>[cx+(x-cx)*f,cy+(y-cy)*f];
    const mLL=p=>{const q=mR(L(p[0],p[1]));return [q[0]/lc.kx+lc.lon0,q[1]/lc.ky+lc.lat0];};
    s.pocket=s.pocket.map(mLL);
    s.items=(s.items||[]).map(it=>it.type==='arrow'?{...it,pts:it.pts.map(m)}:it.at&&it.type!=='area'?{...it,at:m(it.at)}:it);if(s.lines)s.lines=s.lines.map(l=>l.map(m));});}}
// 包囲を固めたあと（包囲が閉じた枚の2枚目から）の地球側の部隊は、輪のまわりに置き直す（ユーザー 2026-12-06「この位置なら包囲を突破される」）。
// 内周: 西＝新兵大隊、北＝第3打撃群（東から回る）、南＝第2打撃群の一部、東＝守備隊。外周: 北＝第1打撃群の一部（北橋頭堡で警戒）、西＝第1打撃群、南＝第2打撃群
function placeRing(s){
  const pk=s.pocketLine,fr=s.frontLine,cx=pk.reduce((m,p)=>m+p[0],0)/pk.length,cy=pk.reduce((m,p)=>m+p[1],0)/pk.length;
  const hit=(poly,ux,uy)=>{let best=0;for(let i=1;i<poly.length;i++){const a=poly[i-1],b=poly[i],ex=b[0]-a[0],ey=b[1]-a[1],den=ux*ey-uy*ex;if(Math.abs(den)<1e-9)continue;
    const t=((a[0]-cx)*ey-(a[1]-cy)*ex)/den,u=((a[0]-cx)*uy-(a[1]-cy)*ux)/den;if(t>0&&u>=0&&u<=1)best=Math.max(best,t);}return best;};
  const at=(poly,ang,off)=>{const ux=Math.cos(ang),uy=Math.sin(ang),r=hit(poly,ux,uy);return [+(cx+ux*(r+off)).toFixed(2),+(cy+uy*(r+off)).toFixed(2)];};
  const W=Math.PI,N=Math.PI/2,S=-Math.PI/2,E=0;
  const moving=new Set((s.items||[]).filter(it=>it.type==='arrow'&&it.kind!=='enemy'&&it.name).map(it=>it.name));
  const keep=(s.items||[]).filter(it=>!(it.type==='unit'&&it.team!=='e'&&it.name!=='東岸砲兵群'&&!it.keep));
  // 外周は要所の3か所: 救援が通る道（1号線・10号線・8号線）と外周の線が交わる所の 2.6 km 内側（ユーザー 2026-12-06「包囲は4つ、外周の要所には3つ」）
  // 道と線の交わる所（道を市街から外へたどって最初）。{p:交点, e:道の外向きの単位ベクトル}
  const xr=(poly,n)=>{const r=roads.find(x=>x[0]===n)[1].map(([a,b])=>L(a,b));for(let i=1;i<r.length;i++){let bt=2,bp=null;const A=r[i-1],B=r[i],ex=B[0]-A[0],ey=B[1]-A[1];
    for(let k=1;k<poly.length;k++){const C=poly[k-1],D=poly[k],fx=D[0]-C[0],fy=D[1]-C[1],den=ex*fy-ey*fx;if(Math.abs(den)<1e-9)continue;
      const t=((C[0]-A[0])*fy-(C[1]-A[1])*fx)/den,u=((C[0]-A[0])*ey-(C[1]-A[1])*ex)/den;if(t>=0&&t<=1&&u>=0&&u<=1&&t<bt){bt=t;bp=[A[0]+ex*t,A[1]+ey*t];}}
    if(bp){const L0=Math.hypot(ex,ey);return {p:bp,e:[ex/L0,ey/L0]};}}return null;};
  const rd=v=>[+v[0].toFixed(2),+v[1].toFixed(2)];
  // 内周は道と輪の交わる所の 2.6 km 外で、道に沿って中の敵を向く。外周は道と外周の線の交わる所の 2.6 km 内で、道に沿って外を向く（ユーザー 2026-12-06「向きと位置を道寄りに」）
  const inn=(n,fb)=>{const x=xr(pk,n);return x?[rd([x.p[0]+x.e[0]*2.6,x.p[1]+x.e[1]*2.6]),[-x.e[0],-x.e[1]]]:[at(pk,fb,2.6),null];};
  const out=(n,fb)=>{const x=xr(fr,n);return x?[rd([x.p[0]-x.e[0]*2.6,x.p[1]-x.e[1]*2.6]),x.e]:[at(fr,fb,-2.6),null];};
  const eA=at(pk,E,2.4);
  // 北の内周は、東で手の空いた第3打撃群が受け持つ。北の第1打撃群の一部は北橋頭堡のそばの1号線で警戒（ユーザー 2026-12-06）
  const FA=L(44.235,33.262);
  // 内周の西は新兵師団（10号線）、プレイヤーの大隊はそのすぐ南の飛行場 F（ユーザー 2026-12-06「プレイヤーは飛行場を占領、周辺も新兵」）
  const add=[['中央アジア新兵師団','g',...inn('10号線',W)],['中央アジア新兵大隊','f',[+FA[0].toFixed(2),+FA[1].toFixed(2)],[cx-FA[0],cy-FA[1]]],['第3打撃群','g',...inn('1号線',N)],['第2打撃群（内周・南）','g',...inn('8号線',S)],['バグダッド守備隊','g',eA,[cx-eA[0],cy-eA[1]]],
    ['第1打撃群（北の警戒）','g',...out('1号線',N)],['第1打撃群','g',...out('10号線',W)],['第2打撃群','g',...out('8号線',S)]];
  // 持ち場へ向かう矢印（toPost）は、終わりを持ち場にそろえる
  for(const it of s.items||[])if(it.type==='arrow'&&it.toPost){const r=add.find(x=>x[0]===it.name);if(r)it.pts=[...it.pts.slice(0,-1),r[2]];}
  // その枚で矢印で動く部隊は、矢印の始まりを前の枚の位置にそろえる
  for(const it of s.items||[])if(it.type==='arrow'&&it.name&&placeRing.last[it.name])it.pts=[placeRing.last[it.name],...it.pts.slice(1)];
  // 部隊の持ち場から分かれて出る矢印（fromUnit: 分かれる元の部隊。ユーザー 2026-12-06「一部が分離して小さい三角に」）
  for(const it of s.items||[])if(it.type==='arrow'&&it.fromUnit){const r=add.find(x=>x[0]===it.fromUnit);if(r)it.pts=[r[2],...it.pts.slice(1)];}
  // 持ち場から輪へ押し込む矢印（push: km）。持ち場から道に沿って中へ
  for(const it of s.items||[])if(it.type==='arrow'&&it.push){const r=add.find(x=>x[0]===it.name);if(r){const d=r[3]||[cx-r[2][0],cy-r[2][1]],l=Math.hypot(d[0],d[1])||1;it.pts=[r[2],rd([r[2][0]+d[0]/l*it.push,r[2][1]+d[1]/l*it.push])];}}
  // 前の枚で矢印で動いた部隊は、動いた先にいる
  // 最後の枚は、救援を退けて元の持ち場に戻った形（外周の要所3か所がそろう）
  // 元の持ち場へ戻すのは returnPosts の枚（作戦の予定の最後）だけ
  if(!s.returnPosts)for(const r of add)if(placeRing.moved[r[0]]&&!moving.has(r[0])){r[2]=placeRing.moved[r[0]];r[3]=null;}
  // 内周の部隊は、動いた枚も矢印の先も、いつも輪の中心（中の敵）を向く（ユーザー 2026-12-06「北と東の包囲部隊の向きが変わる」）
  const INNER=new Set(['中央アジア新兵師団','第3打撃群','第2打撃群（内周・南）','バグダッド守備隊']);
  for(const r of add)if(INNER.has(r[0]))r[3]=[cx-r[2][0],cy-r[2][1]];
  for(const it of s.items||[])if(it.type==='arrow'&&INNER.has(it.name)&&it.kind!=='enemy'){const e=it.pts[it.pts.length-1];it.face=[cx-e[0],cy-e[1]];}  // 動いた先では持ち場の向きを使わない（近い前線の敵の側を向く）
  placeRing.moved={};
  for(const [n,,a] of add)if(!moving.has(n))placeRing.last[n]=a;
  for(const it of s.items||[])if(it.type==='arrow'&&it.name&&it.kind!=='enemy'){placeRing.last[it.name]=it.pts[it.pts.length-1];if(!it.toPost&&!it.push)placeRing.moved[it.name]=it.pts[it.pts.length-1];}
  s.items=[...keep,...add.filter(([n])=>!moving.has(n)).map(([name,team,at,dir])=>({type:'unit',name,team,kind:'tank',at,r:unitR(name),...(dir?{dir}:{})}))];
}
placeRing.last={};placeRing.moved={};
for(const s of opSlides){s.frontLine=LL(s.front||FRONT0);
  if(s.pocket){let r=LL(s.pocket);const f=r[0],l=r[r.length-1];if(Math.hypot(f[0]-l[0],f[1]-l[1])<.5)r=r.slice(0,-1);let A=0;for(let i=0;i<r.length;i++){const a=r[i],b=r[(i+1)%r.length];A+=a[0]*b[1]-b[0]*a[1];}if(A<0)r.reverse();s.pocketLine=[...r,r[0]];}}
// 前線と輪をなめらかに（Chaikin 3回。前線の両端は固定。ユーザー 2026-12-06「線をなめらかに」）
{// 輪は 2.5 km おきに点を取り直してから丸める（点が細かいと角が丸まらない。ユーザー 2026-12-06「鋭い角を取って」）
 const rs=(P,st)=>{const o=[P[0]];let acc=0;for(let i=1;i<P.length;i++){const a=P[i-1],b=P[i],L=Math.hypot(b[0]-a[0],b[1]-a[1]);let t=st-acc;while(t<=L){o.push([a[0]+(b[0]-a[0])*t/L,a[1]+(b[1]-a[1])*t/L]);t+=st;}acc=L-(t-st);}const f=o[0],l=o[o.length-1];if(Math.hypot(f[0]-l[0],f[1]-l[1])<st*.5)o.pop();return o;};
 const ch=(P,closed)=>{let Q=P;for(let n=0;n<3;n++){const R=closed?[]:[Q[0]],m=closed?Q.length:Q.length-1;for(let i=0;i<m;i++){const a=Q[i],b=Q[(i+1)%Q.length];R.push([a[0]*.75+b[0]*.25,a[1]*.75+b[1]*.25],[a[0]*.25+b[0]*.75,a[1]*.25+b[1]*.75]);}if(!closed)R.push(Q[Q.length-1]);Q=R;}return Q;};
 // 輪の中の敵の▲が輪の外（味方の地域）にかからないよう、▲のまわりだけ輪を外へ押し出す（ユーザー 2026-12-06）
 const inR=(q,r)=>{let c=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const A=r[i],B=r[j];if((A[1]>q[1])!==(B[1]>q[1])&&q[0]<(B[0]-A[0])*(q[1]-A[1])/(B[1]-A[1])+A[0])c=!c;}return c;};
 for(const s of opSlides){s.frontLine=ch(s.frontLine,false);if(s.pocketLine){let r=rs(s.pocketLine,2.5);
   // ▲の方向だけ、輪を中心から外へなだらかにふくらませる（角度 ±70 度で cos² に減る。でこぼこにしない。ユーザー 2026-12-06「滑らかな曲線」）
   for(const it of s.items||[])if(it.type==='unit'&&it.team==='e'&&inR(it.at,r)){const cx=r.reduce((m,p)=>m+p[0],0)/r.length,cy=r.reduce((m,p)=>m+p[1],0)/r.length;
     const R=(it.r||2.1)*1.3+.8,tu=Math.atan2(it.at[1]-cy,it.at[0]-cx);let need=0;
     for(const p of r){const L=Math.hypot(p[0]-it.at[0],p[1]-it.at[1]);if(L<R)need=Math.max(need,R-L);}
     if(need>0){const W=70*Math.PI/180,k=need*1.3;r=r.map(p=>{const dx=p[0]-cx,dy=p[1]-cy,L=Math.hypot(dx,dy)||1;let da=Math.atan2(dy,dx)-tu;da=Math.atan2(Math.sin(da),Math.cos(da));if(Math.abs(da)>=W)return p;const w=Math.cos(da/W*Math.PI/2)**2;return [cx+dx/L*(L+k*w),cy+dy/L*(L+k*w)];});}}
   r=ch(r,true);s.pocketLine=[...r,r[0]];}}}
{const ps=opSlides.filter(s=>s.pocketLine);ps.slice(1).forEach(placeRing);}
// ▲の下とそのまわりは、その部隊の陣営の色にする（ユーザー 2026-12-06、何度も指摘あり）。
// 全部の▲（部隊と、地球側の矢印の先）を、陣営の境（外の前線・包囲の輪）から ▲の大きさ＋余白 だけ自分の側へ離す。包囲の内周の部隊はこれで輪から少し下がる
{const near=(P,q,closed)=>{let best=null;const n=closed?P.length:P.length-1;for(let i=0;i<n;i++){const A=P[i],B=P[(i+1)%P.length],dx=B[0]-A[0],dy=B[1]-A[1],L2=dx*dx+dy*dy;if(!L2)continue;
    let t=((q[0]-A[0])*dx+(q[1]-A[1])*dy)/L2;t=Math.max(0,Math.min(1,t));const c=[A[0]+dx*t,A[1]+dy*t],d=Math.hypot(q[0]-c[0],q[1]-c[1]);if(!best||d<best.d){const L=Math.sqrt(L2);best={d,c,n:[-dy/L,dx/L]};}}return best;};
  const inR=(q,r)=>{let c=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const A=r[i],B=r[j];if((A[1]>q[1])!==(B[1]>q[1])&&q[0]<(B[0]-A[0])*(q[1]-A[1])/(B[1]-A[1])+A[0])c=!c;}return c;};
  // wantLeft: 線の進む向きの左側に置きたいか。前線は北→南で左（東）が地球側、輪は左回りで左（内）が敵
  const keep=(q,P,closed,wantLeft,R)=>{const b=near(P,q,closed);if(!b)return q;const sd=(q[0]-b.c[0])*b.n[0]+(q[1]-b.c[1])*b.n[1];
    if(wantLeft&&sd<R)return [b.c[0]+b.n[0]*R,b.c[1]+b.n[1]*R];if(!wantLeft&&sd>-R)return [b.c[0]-b.n[0]*R,b.c[1]-b.n[1]*R];return q;};
  const fix=(s,q,team,r,inPocket)=>{const R=r*1.155+1.2,pk=s.pocketLine?s.pocketLine.slice(0,-1):null;
    for(let k=0;k<4;k++){if(team==='e'){q=inPocket&&pk?keep(q,pk,true,true,R):keep(q,s.frontLine,false,false,R);}
      else{q=keep(q,s.frontLine,false,true,R);if(pk&&(inR(q,pk)||near(pk,q,true).d<R))q=keep(q,pk,true,false,R);}}return q;};
  for(const s of opSlides){const pk=s.pocketLine?s.pocketLine.slice(0,-1):null;
    for(const it of s.items||[]){if(it.type==='unit'){it.at=fix(s,it.at,it.team,it.r||unitR(it.name),it.team==='e'&&pk&&inR(it.at,pk));}
      else if(it.type==='arrow'&&it.kind!=='enemy'&&it.kind!=='back'){const n=it.pts.length;it.pts[n-1]=fix(s,it.pts[n-1],it.team,it.r||unitR(it.name),false);}}}}
// 名前のある地球側の部隊の矢印は、前の枚でその部隊がいた所から始める（▲が飛ばないように。敵は推定の動きなので JSON のまま）
{const last={};for(const s of opSlides){for(const it of s.items||[])if(it.type==='arrow'&&it.name&&it.kind!=='enemy'&&!it.fromUnit&&last[it.name])it.pts=[last[it.name],...it.pts.slice(1)];
  for(const it of s.items||[]){if(it.type==='unit'&&it.name)last[it.name]=it.at;if(it.type==='arrow'&&it.name)last[it.name]=it.pts[it.pts.length-1];}}}
// 輪は閉じた輪（最初と最後の点が同じ）でも、両端が川に着く弧でもよい。閉じた輪は左回りにそろえ、内側＝輪の中
function offsetClosed(pts,dd){const n=pts.length;return pts.map((p,i)=>{const a=pts[(i-1+n)%n],b=pts[(i+1)%n],dx=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dx,dy)||1;return [+(p[0]-dy/L*dd).toFixed(2),+(p[1]+dx/L*dd).toFixed(2)];});}
for(const s of opSlides){if(s.ring){const w=(s.ringW||4)/2;let r=LL(s.ring);
  const f=r[0],l=r[r.length-1];s.closed=Math.hypot(f[0]-l[0],f[1]-l[1])<1.5;
  if(s.closed){r=r.slice(0,-1);let A=0;for(let i=0;i<r.length;i++){const a=r[i],b=r[(i+1)%r.length];A+=a[0]*b[1]-b[0]*a[1];}if(A<0)r.reverse();
    s.ring=r;s.inner=offsetClosed(r,w);s.outer=offsetClosed(r,-w);s.inner.push(s.inner[0]);s.outer.push(s.outer[0]);}
  else{s.ring=r;s.inner=offset(r,w);s.outer=offset(r,-w);}}}
(async()=>{
  const browser=await chromium.launch();
  const page=await browser.newPage({viewport:{width:1600,height:900}});
  await page.goto('file://'+path.join(OUT,'index-x.html'));
  await page.waitForTimeout(1500);
  const setup=await page.evaluate(({geo,ovSlides,opSlides,cities,mountains,roads,sites,city,pocket,O,lcSize,heads})=>{
    const NS='http://www.w3.org/2000/svg';
    const el=(t,a,p)=>{const e=document.createElementNS(NS,t);for(const k in a)e.setAttribute(k,a[k]);p&&p.appendChild(e);return e;};
    const d=pts=>'M'+pts.map(([x,y])=>x+','+(-y)).join('L');
    window.__geo={geo,cities,mountains,roads,city,pocket,el,d,heads};
    const board=(w,h)=>({meta:{widthKm:w,heightKm:h},display:{board:[[0,0],[w,0],[w,h],[0,h]]}});
    window.WOS_TERRAIN.__ov=board(O.w,O.h);
    window.WOS_TERRAIN.__op={...board(lcSize.w,lcSize.h),sites:sites.map(([id,name,x,y])=>({id,name,x,y}))};
    __p.OPS.push({id:'__ov',name:'中東戦線の推移（案）',ground:'__ov',date:'A.E. 45.09.24',start:'05:00',briefing:{en:'MIDDLE EAST FRONT',command:'EARTH FEDERATION / MIDDLE EAST COMMAND',file:'OV-2-02',theater:'EGYPT — IRAN',duration:1440,map:{viewBox:[0,-O.h,O.w,O.h],labels:[]},slides:ovSlides.map(s=>({...s,from:0,to:0}))}});
    __p.OPS.push({id:'__op',name:'バグダッド反攻（案）',ground:'__op',date:'A.E. 45.09.24',start:'05:00',briefing:{en:'BAGHDAD COUNTEROFFENSIVE',command:'EARTH FEDERATION / MIDDLE EAST COMMAND',file:'OP-2-02',theater:'BAGHDAD',duration:Math.max(1440,...opSlides.map(s=>s.to||0)),map:{viewBox:[-2,-lcSize.h,lcSize.w+2,lcSize.h],roads:[],labels:[
      {text:'チグリス川',at:[47.5,52],color:'#5f8fae'},{text:'ユーフラテス川',at:[3,14],color:'#5f8fae'},{text:'ファルージャへ',at:[-1,42.5],color:'#8a96a3',size:1.2},
      {text:'ヒッラへ',at:[42,1.5],color:'#8a96a3',size:1.2},{text:'クートへ',at:[70,5],color:'#8a96a3',size:1.2},{text:'バアクーバへ',at:[70,78],color:'#8a96a3',size:1.2}]},slides:opSlides}});
    return true;
  },{geo,ovSlides,opSlides,cities:cities.map(([n,a,b])=>[n,...O(a,b)]),mountains:mountains.map(([n,pts,at])=>[n,OL(pts),O(...at)]),
     roads:roads.map(([n,pts,at])=>[n,LL(pts),at?L(...at):null]),sites:sites.map(([id,n,a,b])=>[id,n,...L(a,b)]),city:LL(city),pocket:LL(pocket),heads:[[...L(44.285,33.645),4.2,3.2],[...L(44.44,33.17),3.4,2.8]],O:{w:ov.w,h:ov.h},lcSize:{w:lc.w,h:lc.h}});

  // 地形と、枚ごとの面（占領・防衛線・包囲網）を足す
  await page.evaluate(()=>{
    window.__decorate=(which,slide,s)=>{
      const {geo,cities,mountains,roads,city,pocket,el,d}=window.__geo;
      const svg=document.querySelector('#briefingView .br-svg'),layer=svg.querySelector('.br-layer');
      let base=svg.querySelector('.x-base');
      if(!base){
        base=el('g',{class:'x-base'});svg.insertBefore(base,layer);
        if(which==='ov'){
          const vb=svg.getAttribute('viewBox').split(' ').map(Number);
          el('rect',{x:vb[0]-5,y:vb[1]-5,width:vb[2]+10,height:vb[3]+10,fill:'#0b2a44'},base);
          const cp=el('clipPath',{id:'x-land'},svg.querySelector('defs'));
          for(const r of geo.ov.land){el('path',{d:d(r)+'Z'},cp);el('path',{d:d(r)+'Z',fill:'#2a2f33',stroke:'#46525e','stroke-width':.12},base);}
          for(const r of geo.ov.lakes) el('path',{d:d(r)+'Z',fill:'#0b2a44'},base);
          el('g',{class:'x-occ','clip-path':'url(#x-land)'},base);
          for(const r of geo.ov.rivers) el('path',{d:d(r),fill:'none',stroke:'#5fa4c4','stroke-width':.22},base);
          for(const [n,pts,at] of mountains){el('path',{d:d(pts),fill:'none',stroke:'rgba(160,128,86,.38)','stroke-width':2.4,'stroke-linecap':'round','stroke-linejoin':'round'},base);
            const t=el('text',{x:at[0],y:-at[1],fill:'#bda57e',class:'br-lbl'},base);t.textContent=n;}
          el('g',{class:'x-line'},base);
          for(const [n,x,y] of cities){el('circle',{cx:x,cy:-y,r:.45,fill:'#e9eef3'},base);const t=el('text',{x:x+.8,y:-y+.5,fill:'#e9eef3',class:'br-lbl'},base);t.style.fontSize='1.3px';t.textContent=n;}
          for(const [n,x,y] of [['地中海',4,77],['紅海',10,32],['ペルシャ湾',75,42],['カスピ海',78,96],['黒海',30,99],['アラビア海',100,8]]){const t=el('text',{x,y:-y,fill:'#5f8fae',class:'br-lbl'},base);t.textContent=n;}
        }else{
          const tg=geo.lc.tigris,east=[...tg,[95,-15],[95,100]],west=[...tg,[95,-15],[-15,-15],[-15,100]];
          const bc=el('clipPath',{id:'x-board'},svg.querySelector('defs'));
          {const hp=el('pattern',{id:'x-hatch',width:1.1,height:1.1,patternUnits:'userSpaceOnUse',patternTransform:'rotate(45)'},svg.querySelector('defs'));el('line',{x1:0,y1:0,x2:0,y2:1.1,stroke:'rgba(255,143,126,.45)','stroke-width':.22},hp);}el('rect',{x:0,y:-80,width:79,height:80},bc);
          const ctl=el('g',{'clip-path':'url(#x-board)'},base);
          // 陣営の色は「敵の地域」「味方の地域」の2つだけ（ユーザー 2026-12-05「市街地とそれ以外で分けず一つに」）。市街の中の塗りは枚ごとに x-occ で
          // 市街地は下地に薄い灰色（ユーザー 2026-12-05。範囲は衛星の画像から作った urban areas）。陣営の色はその上に重ねる
          el('path',{d:geo.lc.urban.map(r=>d(r)+'Z').join(''),'fill-rule':'evenodd',fill:'rgba(200,200,200,.24)','clip-path':'url(#x-board)'},base);
          el('g',{class:'x-occ'},base);
          for(const r of geo.lc.lakes) el('path',{d:d(r)+'Z',fill:'#0b2a44',stroke:'#5fa4c4','stroke-width':.15},base);
          for(const r of geo.lc.rivers) el('path',{d:d(r),fill:'none',stroke:'#5fa4c4','stroke-width':.55,'stroke-linejoin':'round'},base);
          for(const [n,pts,at] of roads){el('path',{d:d(pts),fill:'none',stroke:n?'#a99d82':'#6f6858','stroke-width':n?.32:.22,'stroke-linejoin':'round'},base);
            if(at){const t=el('text',{x:at[0],y:-at[1],fill:'#c9bc9a',class:'br-lbl'},base);t.style.fontSize='1.15px';t.textContent=n;}}
          el('g',{class:'x-line'},base);
          // 拠点の印は道より上に（ゲームの描き方と同じ順）
          for(const c of [...svg.querySelectorAll(':scope > circle, :scope > text')]) svg.insertBefore(c,layer);
        }
      }
      const occ=base.querySelector('.x-occ'),line=base.querySelector('.x-line');occ.innerHTML='';line.innerHTML='';
      // 前線: 太い線＋敵の側に四角い歯（ゲームの布陣の線 battle/ground-plan.js groundPlanFront と同じ形、枠なし）。side は進む向きの左が +1。
      // o: {col,w,thin,tw,th,gap,near,R}。near（点の列）があれば、その点から R 以内だけ太線＋歯、ほかは細い線（ユーザー 2026-12-06）
      const teeth=(pts,side,o)=>{const g2=el('g',{},line),st=.4,smp=[];
        for(let k=1;k<pts.length;k++){const a=pts[k-1],b=pts[k],L=Math.hypot(b[0]-a[0],b[1]-a[1]);if(!L)continue;const n=Math.max(1,Math.ceil(L/st));
          for(let j=(k===1?0:1);j<=n;j++){const t=j/n;smp.push({p:[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],u:[(b[0]-a[0])/L,(b[1]-a[1])/L]});}}
        const isNear=q=>!o.near||o.near.some(f=>Math.hypot(f[0]-q[0],f[1]-q[1])<o.R);
        el('path',{d:d(pts),fill:'none',stroke:o.col,'stroke-width':o.thin,'stroke-linejoin':'round',opacity:.85},g2);
        let run=[],acc=o.gap/2;const flush=()=>{if(run.length>1)el('path',{d:d(run),fill:'none',stroke:o.col,'stroke-width':o.w,'stroke-linejoin':'round'},g2);run=[];};
        smp.forEach((q,i)=>{const nr=isNear(q.p);if(nr)run.push(q.p);else flush();
          if(i){acc+=Math.hypot(q.p[0]-smp[i-1].p[0],q.p[1]-smp[i-1].p[1]);}
          if(nr&&acc>=o.gap){acc=0;const [ux,uy]=q.u,nx=-uy*side,ny=ux*side,[cx,cy]=q.p,w=o.tw/2,h=o.w*.4,oo=o.w*.4+o.th;
            el('path',{d:d([[cx-ux*w+nx*h,cy-uy*w+ny*h],[cx+ux*w+nx*h,cy+uy*w+ny*h],[cx+ux*w+nx*oo,cy+uy*w+ny*oo],[cx-ux*w+nx*oo,cy-uy*w+ny*oo]])+'Z',fill:o.col},g2);}});
        flush();};
      const inPoly=(q,r)=>{let c=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>q[1])!==(b[1]>q[1])&&q[0]<(b[0]-a[0])*(q[1]-a[1])/(b[1]-a[1])+a[0])c=!c;}return c;};
      // 線のどちらの側が占領地域かを、線にそって数か所で調べる（+1: 左、-1: 右、0: わからない）
      const occSide=(pts,regs)=>{let v=0;for(let k=1;k<pts.length;k++){const a=pts[k-1],b=pts[k],L=Math.hypot(b[0]-a[0],b[1]-a[1]);if(!L)continue;const m=[(a[0]+b[0])/2,(a[1]+b[1])/2],nx=-(b[1]-a[1])/L,ny=(b[0]-a[0])/L;
        for(const dd of [.8,1.6]){const l=regs.some(r=>inPoly([m[0]+nx*dd,m[1]+ny*dd],r)),rr=regs.some(r=>inPoly([m[0]-nx*dd,m[1]-ny*dd],r));if(l&&!rr)v++;if(rr&&!l)v--;}}return Math.sign(v);};
      if(which==='ov'){
        for(const r of s.regions||[]) el('path',{d:d(r)+'Z',fill:'rgba(255,120,100,.2)',stroke:'#ff8f7e','stroke-width':.15,'stroke-dasharray':'.6 .4'},occ);
        // 俯瞰の前線は歯のない太線（ユーザー 2026-12-06: 歯を付けた版から戻した）
        if(s.line) el('path',{d:d(s.line),fill:'none',stroke:'#8bdfff','stroke-width':.55,'stroke-linejoin':'round'},line);
        for(const l of s.elines||[]) el('path',{d:d(l),fill:'none',stroke:'#ff6a55','stroke-width':.6,'stroke-linejoin':'round','stroke-linecap':'round'},line);
        // 降下の印
        for(const g of svg.querySelectorAll('.x-drop'))g.remove();
      }else{
        // 陣営の色は前線で決める: 前線の東（進む向きの左）が味方、西が敵。包囲の輪（pocket）の中は敵で斜線（ユーザー 2026-12-05）
        const fr=s.frontLine,pk=s.pocketLine;
        const fpoly=[...fr,[fr[fr.length-1][0]+60,fr[fr.length-1][1]-30],[fr[0][0]+60,fr[0][1]+30]];
        const cg=el('g',{'clip-path':'url(#x-board)'},occ);
        el('path',{d:'M-20,20L120,20L120,-120L-20,-120Z'+d(fpoly)+'Z'+(pk?d(pk)+'Z':''),'fill-rule':'evenodd',fill:'rgba(255,100,80,.24)'},cg);
        el('path',{d:d(fpoly)+'Z'+(pk?d(pk)+'Z':''),'fill-rule':'evenodd',fill:'rgba(80,165,255,.22)'},cg);
        if(pk) el('path',{d:d(pk)+'Z',fill:'url(#x-hatch)'},cg);
        const near=[];for(const it of s.items||[]){if(it.type==='unit'&&it.team!=='e')near.push(it.at);if(it.type==='arrow'&&it.kind!=='enemy')near.push(it.pts[it.pts.length-1]);}
        // 自陣の中の前線（lines）に付いた部隊は、外の前線に歯を付けない（ユーザー 2026-12-06「この小さい前線いらない」）
        const onLine=q=>(s.lines||[]).some(l=>l.some((p,k)=>k&&(()=>{const A=l[k-1],dx=p[0]-A[0],dy=p[1]-A[1],L2=dx*dx+dy*dy||1;let t=((q[0]-A[0])*dx+(q[1]-A[1])*dy)/L2;t=Math.max(0,Math.min(1,t));return Math.hypot(A[0]+dx*t-q[0],A[1]+dy*t-q[1])<3;})()));
        for(let k=near.length-1;k>=0;k--)if(onLine(near[k]))near.splice(k,1);
        const OPT={col:'#a9e4ff',w:.6,thin:.2,tw:.66,th:.5,gap:1.7,near,R:5};
        teeth(fr,-1,OPT); if(pk) teeth(pk,1,OPT);
        for(const l of s.lines||[]) teeth(l,-1,{...OPT,near:null});
      }
      // 友軍の計画矢印（team g）は灰色に、降下の印は描き足す
      layer.querySelectorAll('g').forEach((g,k)=>{});
    };
  });

  const OV_GROUPS=OV_JSON?OV_JSON.groups:[
    {subs:[0]},
    {subs:[1,2,3,4],code:'S-02',num:'俯瞰2',title:'半島陥落',date:'A.E.45.09.08–09.11',seg:[5,4],
      aim:'ホルムズとシナイの敵、湾岸・北部・リヤドを経て4日で半島全域とエジプト北部を制圧。湾岸守備隊は海路クウェートへ撤退し、さらにバスラへ後退。',
      steps:['09.08　湾岸撤退：船団、ドバイよりクウェートへ（第1節）','09.09　北部進出：シナイとクウェート南方の敵、イラク国境の手前へ。別動隊はリヤドへ','09.10　半島南進：リヤドより紅海・イエメンへ。クウェートを放棄','09.11　半島陥落：半島全域とエジプト北部が敵占領下'],
      trg:['敵、ダマスカスとバスラへ']},
    {subs:[5,6],code:'S-03',num:'俯瞰3',title:'全面後退・防衛線',date:'A.E.45.09.12–09.20',seg:[9,8],
      aim:'ダマスカス・バスラ陥落。遅滞部隊が時間を稼ぐ間に各地の部隊は北へ後退し、トロス山脈・チグリス川・ザグロス山脈の線に防衛線を構築。',
      steps:['09.12–14　全面後退：アレッポ・アマーラ・ラマーディへ敵進撃。敵を遅滞しつつ後退','09.15–20　防衛線構築：トロス・チグリス・ザグロスの線に展開'],
      trg:['防衛線の構築完了']},
    {subs:[7],code:'S-04',num:'俯瞰4'}
  ];
  await page.evaluate(([n,m])=>{window.__ovCount=n;window.__opN=m;},[OV_GROUPS.length,OP_GROUPS?OP_GROUPS.length:opSlides.length]);
  const shoot=async(which,opId,slides,prefix)=>{
    await page.evaluate(id=>{__p.open(id);},opId);
    const GR=which==='ov'?OV_GROUPS:OP_GROUPS;
    const frames=GR?GR.flatMap((g,gi)=>g.subs.map((i,k)=>({i,gi,k}))):slides.map((s,i)=>({i}));
    for(const fr of frames){
      const i=fr.i,grp=GR?GR[fr.gi]:null;
      await page.evaluate(({i,which,s,slides,grp,fr,groups})=>{
        __p.slide(i);window.__decorate(which,i,s);
        const NS='http://www.w3.org/2000/svg',svg=document.querySelector('#briefingView .br-svg'),layer=svg.querySelector('.br-layer');
        // 降下の印（▼）と、友軍（team g）の計画矢印の色
        layer.querySelectorAll('g').forEach((g,k)=>{
          const items=slides[k].items||[];let n=0;
          for(const it of items){
            if(it.type==='drop'){const p=document.createElementNS(NS,'path');p.setAttribute('d',`M${it.at[0]-1.4},${-it.at[1]-1.4}L${it.at[0]+1.4},${-it.at[1]-1.4}L${it.at[0]},${-it.at[1]+1}Z`);p.setAttribute('fill','#ff8f7e');g.appendChild(p);}
          }
          const arrows=[...g.querySelectorAll('path[marker-end]')],planItems=items.filter(it=>it.type==='arrow');
          arrows.forEach((a,j)=>{const it=planItems[j];if(it?.team==='g'){a.setAttribute('stroke','#8fe8c0');}if(it?.dash)a.setAttribute('stroke-dasharray','1 .6');});
        });
        // 矢印を濃く・太く（ユーザー 2026-12-05「矢印はもっと濃く」）。前の枚も薄くしすぎない
        const k=which==='ov'?1.9:1.6;
        layer.querySelectorAll(':scope > g').forEach((g,j,all)=>{ if(j<all.length-1) g.setAttribute('opacity',which==='ov'?.6:.5); });
        if(which!=='ov'){
          // 作戦: 矢印は俯瞰と同じ「線＋三角の先」で、透けない濃い色。主攻（w:"main"）は太く、助攻（w:"sub"）はやや太く（ユーザー 2026-12-05「前の形で太く濃く」）。
          // 前の枚は矢印だけを薄い点線で残し、隊と名札は消す。隊は▲で、先を進む方へ向ける（ユーザー 2026-12-05）
          const NS2='http://www.w3.org/2000/svg';
          const gs=[...layer.querySelectorAll(':scope > g')];
          gs.forEach((g,j)=>{
            // 前の枚の矢印は、同じ動く枚の中の前の段階のぶんだけ残す（ユーザー 2026-12-06「途中で矢印が増えすぎ」）
            if(grp&&!grp.subs.includes(j)){g.remove();return;}
            const cur=j===gs.length-1,items=slides[j].items||[],arrs=items.filter(it=>it.type==='arrow'),ps=[...g.querySelectorAll('path[marker-end]')];
            const arrowEnds=[];
            ps.forEach((p,m)=>{const it=arrs[m];if(!it)return;
              // 線の先を自分で三角に描く（marker は線の太さで大きくなりすぎるため）
              const w=parseFloat(p.getAttribute('stroke-width'))*1.6*(it.w==='main'?1.65:it.w==='sub'?1.2:.9),col=p.getAttribute('stroke');
              const pts=it.pts.map(q=>[...q]),n=pts.length,A=pts[n-2],B=pts[n-1],L=Math.hypot(B[0]-A[0],B[1]-A[1])||1,ux=(B[0]-A[0])/L,uy=(B[1]-A[1])/L,hl=Math.min(1.1+w*1.5,L*.7),hw=.6+w*1.05;
              const base=[B[0]-ux*hl,B[1]-uy*hl];pts[n-1]=[B[0]-ux*hl*.6,B[1]-uy*hl*.6];
              const dd=q=>'M'+q.map(([a,b])=>a+','+(-b)).join('L');
              p.removeAttribute('marker-end');p.setAttribute('d',dd(pts));p.setAttribute('stroke-width',w);p.setAttribute('stroke-linecap','butt');
              if(!cur) p.setAttribute('stroke-dasharray',(1.2*Math.max(1,w))+' '+(.8*Math.max(1,w)));

              if(cur&&it.kind!=='enemy'){p.setAttribute('d',dd(it.pts));{let dr=[ux,uy];if(it.face){const an=Math.round(Math.atan2(it.face[1],it.face[0])/(Math.PI/4))*(Math.PI/4);dr=[Math.cos(an),Math.sin(an)];}arrowEnds.push({team:it.team==='g'?'g':'f',at:B,dir:dr,r:it.r||2.1});}return;}
              const hd=document.createElementNS(NS2,'path');hd.setAttribute('d',dd([B,[base[0]-uy*hw,base[1]+ux*hw],[base[0]+uy*hw,base[1]-ux*hw]])+'Z');
              hd.setAttribute('fill',col);
              p.after(hd);
            });
            if(!cur){g.querySelectorAll('text,rect,ellipse').forEach(e=>e.remove());return;}
            // 隊の四角と字を▲に描き直す
            g.querySelectorAll('rect').forEach(r=>{const t=r.nextElementSibling;if(t&&t.tagName==='text')t.remove();r.remove();});
            // ▲1つ＝1つの集団（ユーザー 2026-12-05）。同じ陣営で 5 km 以内の隊はまとめて大きめの▲1つに
            // 部隊名（name）があれば名前で1つに。その枚の矢印で動く部隊は、矢印の終わりの▲だけにする（ユーザー 2026-12-06「▲が増えている」）
            const moving=new Set(arrs.filter(a=>a.name&&a.kind!=='enemy').map(a=>a.name));
            const raw=items.filter(it=>it.type==='unit'&&!(it.name&&moving.has(it.name))),units=[],used=new Set();
            raw.forEach((u,a)=>{if(used.has(a))return;const grp=[u];used.add(a);
              for(let q=0;q<grp.length;q++)raw.forEach((v,b)=>{if(used.has(b)||(v.team!==grp[q].team))return;if(u.name||v.name){if(v.name===u.name){used.add(b);grp.push(v);}return;}if(Math.hypot(v.at[0]-grp[q].at[0],v.at[1]-grp[q].at[1])<5){used.add(b);grp.push(v);}});
              units.push({team:u.team,n:grp.length,str:u.str,co:u.co,r:Math.max(...grp.map(v=>v.r||2.1)),dir:(grp.find(v=>v.face)||{}).face||grp.find(v=>v.dir)?.dir,at:[grp.reduce((m,v)=>m+v.at[0],0)/grp.length,grp.reduce((m,v)=>m+v.at[1],0)/grp.length]});});
            const segDir=(u)=>{let best=null,bd=6;for(const a of arrs){for(let q=1;q<a.pts.length;q++){const A=a.pts[q-1],B=a.pts[q],dx=B[0]-A[0],dy=B[1]-A[1],L2=dx*dx+dy*dy||1;
                let t=((u.at[0]-A[0])*dx+(u.at[1]-A[1])*dy)/L2;t=Math.max(0,Math.min(1,t));const dd=Math.hypot(A[0]+dx*t-u.at[0],A[1]+dy*t-u.at[1]);
                if(dd<bd&&!a.back&&(a.kind==='enemy')===(u.team==='e')){bd=dd;best=[dx,dy];}}}return best;};
            const tri=(team,x,y,ux,uy,r=2.1)=>{const nx=-uy,ny=ux,c=team==='e'?'#ff8f7e':team==='g'?'#8fe8c0':'#8bdfff';
              const P=[[x+ux*r*1.155,y+uy*r*1.155],[x-ux*r*.577+nx*r,y-uy*r*.577+ny*r],[x-ux*r*.577-nx*r,y-uy*r*.577-ny*r]],dd=q=>'M'+q.map(([a,b])=>a+','+(-b)).join('L');
              const pth=document.createElementNS(NS2,'path');pth.setAttribute('d',dd(P)+'Z');
              pth.setAttribute('fill',team==='e'?'rgba(120,30,24,.92)':team==='g'?'rgba(18,64,50,.95)':'rgba(10,60,92,.95)');pth.setAttribute('stroke',c);pth.setAttribute('stroke-width','.55');pth.setAttribute('stroke-linejoin','round');g.appendChild(pth);
              // 底辺を太線に（向きをわかりやすく。ユーザー 2026-12-05）。▲は正三角形（ユーザー 2026-12-06「正三角形で」。細長くした版から戻した）
              const t=.275,q1=[P[1][0]+(P[0][0]-P[1][0])*t,P[1][1]+(P[0][1]-P[1][1])*t],q2=[P[2][0]+(P[0][0]-P[2][0])*t,P[2][1]+(P[0][1]-P[2][1])*t];
              const bs=document.createElementNS(NS2,'path');bs.setAttribute('d',dd([P[1],P[2],q2,q1])+'Z');bs.setAttribute('fill',c);bs.setAttribute('stroke',c);bs.setAttribute('stroke-width','.55');bs.setAttribute('stroke-linejoin','round');g.appendChild(bs);};
            for(const e of arrowEnds) tri(e.team,e.at[0]-e.dir[0]*e.r*.57,e.at[1]-e.dir[1]*e.r*.57,e.dir[0],e.dir[1],e.r);
            for(const u of units){
              // 決まった向き（包囲の持ち場は道に沿う）が先。退却の矢印では向きを決めない（外の敵はこちらを向く。ユーザー 2026-12-06）
              let dir=u.dir||segDir(u);
              // 近い方の前線（外周の線・内周の輪）の敵の側を向く。外周の線は進む向きの右が敵、内周の輪（左回り）は左が敵
              if(!dir&&(s.frontLine||s.pocketLine)){let bd=7,bn=null;for(const [ln,sd] of [[s.frontLine,-1],[s.pocketLine,1],...(s.lines||[]).map(l=>[l,-1])]){if(!ln)continue;for(let q=1;q<ln.length;q++){const A=ln[q-1],B=ln[q],dx=B[0]-A[0],dy=B[1]-A[1],L2=dx*dx+dy*dy;if(!L2)continue;
                let t=((u.at[0]-A[0])*dx+(u.at[1]-A[1])*dy)/L2;t=Math.max(0,Math.min(1,t));const dd=Math.hypot(A[0]+dx*t-u.at[0],A[1]+dy*t-u.at[1]);if(dd<bd){bd=dd;const L=Math.sqrt(L2);bn=[-dy/L*sd,dx/L*sd];}}}
                if(bn) dir=u.team==='e'?[-bn[0],-bn[1]]:bn;}
              if(!dir){let bd=1e9;for(const v of units){if((v.team==='e')===(u.team==='e'))continue;const dd=Math.hypot(v.at[0]-u.at[0],v.at[1]-u.at[1]);if(dd<bd){bd=dd;dir=[v.at[0]-u.at[0],v.at[1]-u.at[1]];}}}
              if(!dir) dir=[0,1];
              // 正三角形は 120 度ごとに同じ形なので、斜め 30 度などでは別の向きに見える。部隊の向きは 45 度ごとにそろえる（ユーザー 2026-12-06「三角の向き」）
              {const an=Math.round(Math.atan2(dir[1],dir[0])/(Math.PI/4))*(Math.PI/4);dir=[Math.cos(an),Math.sin(an)];}
              const L=Math.hypot(dir[0],dir[1])||1;tri(u.team,u.at[0],u.at[1],dir[0]/L,dir[1]/L,u.r);
              if(u.str){const c=u.team==='e'?'#ff8f7e':u.team==='g'?'#8fe8c0':'#8bdfff',co=u.co||[1,1],cl=Math.hypot(co[0],co[1])||1,ux=co[0]/cl,uy=co[1]/cl,
                p0=[u.at[0]+ux*(u.r+.4),u.at[1]+uy*(u.r+.4)],p1=[u.at[0]+ux*(u.r+3.2),u.at[1]+uy*(u.r+3.2)],sx=ux<0?-1:1,p2=[p1[0]+sx*2.2,p1[1]];
                const ln=document.createElementNS(NS2,'path');ln.setAttribute('d','M'+[p0,p1,p2].map(([a,b])=>a+','+(-b)).join('L'));ln.setAttribute('fill','none');ln.setAttribute('stroke',c);ln.setAttribute('stroke-width','.32');g.appendChild(ln);
                const tx=document.createElementNS(NS2,'text');tx.setAttribute('x',p2[0]+sx*.5);tx.setAttribute('y',-p2[1]+.8);tx.setAttribute('text-anchor',sx<0?'end':'start');tx.setAttribute('font-size','2.3');tx.setAttribute('font-weight','700');tx.setAttribute('fill',c);
                tx.setAttribute('stroke','rgba(6,12,20,.9)');tx.setAttribute('stroke-width','.55');tx.setAttribute('paint-order','stroke');tx.textContent=u.str;g.appendChild(tx);}
            }
          });
        }
        layer.querySelectorAll('path[marker-end]').forEach(p=>{
          const w=parseFloat(p.getAttribute('stroke-width'))*k;p.setAttribute('stroke-width',w);
          const da=p.getAttribute('stroke-dasharray');if(da)p.setAttribute('stroke-dasharray',da.split(/[ ,]+/).map(v=>parseFloat(v)*k).join(' '));
        });
        // 俯瞰は実際に起きたこと: その枚の侵攻は実線、前の枚は濃さ5割の点線（ユーザー 2026-12-05）
        if(which==='ov'){
          const gs=[...layer.querySelectorAll(':scope > g')];
          gs.forEach((g,j)=>{
            const cur=j===gs.length-1;
            if(!cur) g.setAttribute('opacity',.5);
            g.querySelectorAll('path[marker-end]').forEach(p=>{
              if(cur){ if(p.getAttribute('stroke')==='#ff8f7e') p.removeAttribute('stroke-dasharray'); }
              else p.setAttribute('stroke-dasharray','1.4 1');
            });
          });
          const lg=document.querySelector('#briefingView .br-legend');
          if(lg) lg.innerHTML='<span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#ff8f7e" stroke-width="2"/></svg>侵攻（この時期）</span><span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#ff8f7e" stroke-width="2" stroke-dasharray="4 3" opacity=".5"/></svg>それ以前の侵攻</span><span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#7fe0c2" stroke-width="2"/></svg>味方の後退</span><span><svg viewBox="0 0 26 8" aria-hidden="true"><rect x="1" y="1" width="22" height="6" fill="rgba(255,120,100,.3)" stroke="#ff8f7e"/></svg>敵の占領地域</span><span><svg viewBox="0 0 26 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="#8bdfff" stroke-width="2"/></svg>防衛線</span>';
        }
        if(which!=='ov'){const lg=document.querySelector('#briefingView .br-legend');const sv=(x)=>'<svg viewBox="0 0 26 10" aria-hidden="true">'+x+'</svg>';
          if(lg) lg.innerHTML=['<span>'+sv('<line x1="0" y1="5" x2="16" y2="5" stroke="#8bdfff" stroke-width="2.4"/><path d="M14 1L25 5L14 9Z" fill="rgba(10,60,92,.95)" stroke="#8bdfff"/>')+'計画進路（先の▲が動く部隊）</span>',
            '<span>'+sv('<line x1="0" y1="5" x2="18" y2="5" stroke="#ff8f7e" stroke-width="2" stroke-dasharray="3 2"/><path d="M18 1L25 5L18 9Z" fill="#ff8f7e"/>')+'敵の推定進路</span>',
            '<span>'+sv('<path d="M2 9L8 1L14 9Z" fill="rgba(10,60,92,.95)" stroke="#8bdfff"/><line x1="2" y1="9" x2="14" y2="9" stroke="#8bdfff" stroke-width="2"/><path d="M14 9L20 1L26 9Z" fill="rgba(120,30,24,.92)" stroke="#ff8f7e"/><line x1="14" y1="9" x2="26" y2="9" stroke="#ff8f7e" stroke-width="2"/>')+'部隊（集団。尖った方へ進む）</span>','<span>'+sv('<path d="M1 9L3.5 5L6 9Z" fill="none" stroke="#c9d6e2"/><path d="M8 9L11.5 3L15 9Z" fill="none" stroke="#c9d6e2"/><path d="M17 9L21 1.5L25 9Z" fill="none" stroke="#c9d6e2"/>')+'大きさ＝規模（旅団・師団・軍団。一番小さい水色はプレイヤーの大隊）</span>','<span>'+sv('<path d="M1 9L5 1L9 9Z" fill="rgba(10,60,92,.95)" stroke="#8bdfff" stroke-width="1.4"/><path d="M10 9L14 1L18 9Z" fill="rgba(18,64,50,.95)" stroke="#8fe8c0" stroke-width="1.4"/><path d="M19 9L23 1L27 9Z" fill="rgba(120,30,24,.92)" stroke="#ff8f7e" stroke-width="1.4"/>')+'プレイヤー／友軍／敵</span>',
            '<span>'+sv('<line x1="0" y1="3" x2="26" y2="3" stroke="#a9e4ff" stroke-width="2"/><path d="M4 4h4v4h-4zM12 4h4v4h-4zM20 4h4v4h-4z" fill="#a9e4ff"/>')+'前線（歯が敵の方）</span>',
            '<span>'+sv('<rect x="1" y="1" width="11" height="8" fill="rgba(255,100,80,.45)"/><rect x="14" y="1" width="11" height="8" fill="rgba(80,165,255,.45)"/>')+'敵の地域／味方の地域</span>',
            '<span>'+sv('<rect x="1" y="1" width="24" height="8" fill="rgba(255,90,70,.3)"/><path d="M1 9L9 1M7 9L15 1M13 9L21 1M19 9L25 3" stroke="#ff8f7e" stroke-width="1"/>')+'戦闘が予想される所</span>'].join('');}
        const root=document.getElementById('briefingView');
        if(which==='ov'){
          const caps=root.querySelectorAll('.br-side .br-cap b');
          const names=['OVERVIEW　俯瞰','SITUATION　状況','FORCES　我が部隊','ENEMY　敵情','RESULT　結果'];
          caps.forEach((c,k)=>{if(names[k])c.textContent=names[k];});
          root.querySelector('.br-title span').textContent=s.date;
          root.querySelector('.br-mapbox .br-cap .end').textContent='EGYPT — IRAN　約3,600 × 3,100 km';
          const tl=root.querySelector('.br-timeline');tl.querySelectorAll('.br-tick').forEach(t=>t.remove());
          const days=[['09.03',0],['09.08',5],['09.14',11],['09.20',17],['09.24',21]];
          for(const [txt,dd] of days){const t=document.createElement('span');t.className='br-tick';t.style.left=(dd/21*100)+'%';t.textContent=txt;tl.appendChild(t);}
          const seg=root.querySelector('.br-seg'),pos=s.span||[[0,1],[5,.6],[6,1],[7,1],[8,1],[9,3],[12,5],[21,.6]][i];seg.style.left=(pos[0]/21*100)+'%';seg.style.width=(pos[1]/21*100)+'%';
          root.querySelector('.br-status span').textContent='A.E.45.09.03–09.24';
        }
        const esc=x=>String(x).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
        if(which==='ov'){
          // 段階の札を、まとめた4枚に置き換える
          const ph=root.querySelector('.br-phases');ph.style.setProperty('--n',groups.length);
          ph.innerHTML=groups.map((g,gi)=>{const s0=slides[g.subs[0]];return `<button type="button" class="br-plate br-ph" aria-pressed="${gi===fr.gi}"><code>${esc(g.code||s0.code)}　${esc(g.num||s0.num)}</code>${esc(g.title||s0.title)}</button>`;}).join('');
          if(grp.subs.length>1){
            const seg=root.querySelector('.br-seg');const gs=grp.span||grp.seg;seg.style.left=(gs[0]/21*100)+'%';seg.style.width=(gs[1]/21*100)+'%';
            root.querySelector('.br-side').innerHTML=
              `<div class="br-sec"><div class="br-cap"><b>OVERVIEW　俯瞰</b><span class="end">${esc(grp.code)}</span></div><div class="br-title"><b>${esc(grp.title)}</b><span>${esc(grp.date)}</span></div></div>`+
              `<div class="br-sec"><div class="br-cap"><b>SITUATION　状況</b></div><p>${esc(grp.aim)}</p></div>`+
              `<div class="br-sec"><div class="br-cap"><b>SEQUENCE　経過</b><span class="end">${fr.k+1} / ${grp.subs.length}</span></div><ul class="x-steps">${grp.steps.map((x,j)=>`<li class="${j===fr.k?'on':j<fr.k?'done':''}">${esc(x)}</li>`).join('')}</ul></div>`+
              `<div class="br-sec br-trg"><div class="br-cap"><b>RESULT　結果</b></div><ul>${grp.trg.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`;
          }
          root.querySelector('.br-count').textContent=(fr.gi+1)+' / '+(groups.length+window.__opN);
          root.querySelector('.br-side .br-cap .end').textContent=grp.code||s.code;
          const n=root.querySelector('.br-side .br-cap b');if(n&&grp.subs.length===1)root.querySelector('.br-title b').textContent=s.title;
          if(grp.subs.length===1) root.querySelector('.br-side .br-cap .end').textContent=grp.code;
        }else if(groups){
          // 作戦: 最初と最後のほかは動く枚にまとめる。札はまとめの数、右の板は目的・経過（時刻つき）・その段階の運用部隊
          const ph=root.querySelector('.br-phases');ph.style.setProperty('--n',groups.length);
          ph.innerHTML=groups.map((g,gi)=>{const s0=slides[g.subs[0]];return `<button type="button" class="br-plate br-ph" aria-pressed="${gi===fr.gi}"><code>${esc(g.code||s0.code)}　${esc(g.num||s0.num)}</code>${esc(g.title||s0.title)}</button>`;}).join('');
          if(grp.subs.length>1){
            const a=slides[grp.subs[0]],b=slides[grp.subs[grp.subs.length-1]],clk=m=>String(Math.floor(m/60+5)%24).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
            const seg=root.querySelector('.br-seg');const DUR=Math.max(1440,...slides.map(s=>s.to||0));seg.style.left=(a.from/DUR*100)+'%';seg.style.width=((b.to-a.from)/DUR*100)+'%';
            root.querySelector('.br-side').innerHTML=
              `<div class="br-sec"><div class="br-cap"><b>PHASE　段階</b><span class="end">${esc(grp.code)}</span></div><div class="br-title"><b>${esc(grp.title)}</b><span>${clk(a.from)}–${clk(b.to)}</span></div></div>`+
              `<div class="br-sec"><div class="br-cap"><b>OBJECTIVE　目的</b></div><p>${esc(grp.aim)}</p></div>`+
              `<div class="br-sec"><div class="br-cap"><b>SEQUENCE　経過</b><span class="end">${fr.k+1} / ${grp.subs.length}</span></div><ul class="x-steps">${grp.steps.map((x,j)=>`<li class="${j===fr.k?'on':j<fr.k?'done':''}">${esc(x)}</li>`).join('')}</ul></div>`+
              `<div class="br-sec br-trg"><div class="br-cap"><b>TRIGGER　移行条件</b></div><ul>${grp.trg.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`;
          }
          root.querySelector('.br-count').textContent=(fr.gi+1+window.__ovCount)+' / '+(window.__ovCount+window.__opN);
        }else root.querySelector('.br-count').textContent=(i+1+window.__ovCount)+' / '+(window.__ovCount+window.__opN);
        if(which!=='ov'&&!groups&&slides.length>8&&!document.getElementById('x-ph-css')){const st=document.createElement('style');st.id='x-ph-css';st.textContent='#briefingView .br-ph{font-size:13px;letter-spacing:0;padding-left:8px;padding-right:6px;white-space:nowrap}#briefingView .br-ph code{font-size:10px}';document.head.appendChild(st);}
        // 両軍の規模を見出しの右に（枚ごとに変わる。敵は推定。ユーザー 2026-12-06「囲った位置に両軍規模」「一枚一枚軍量を書き、変化させて」）
        if(s.force){const t=root.querySelector('.br-side .br-title');if(t){const d=document.createElement('span');d.className='x-force';
          d.innerHTML=`<em style="color:#8bdfff">地球 <b>${esc(s.force.f)}</b></em><em style="color:#ff8f7e">敵（推定） <b>${esc(s.force.e)}</b></em>`;t.appendChild(d);}
          if(!document.getElementById('x-force-css')){const st=document.createElement('style');st.id='x-force-css';st.textContent='#briefingView .br-title .x-force{margin-left:auto;flex:none;white-space:nowrap;align-self:center;display:grid;justify-items:end;gap:2px;font:12.5px/1.3 var(--f-jp,sans-serif);letter-spacing:0;color:inherit}#briefingView .x-force em{font-style:normal}#briefingView .x-force b{font-size:16px;font-variant-numeric:tabular-nums;margin-left:4px}';document.head.appendChild(st);}}
        if(!document.getElementById('x-noanim')){const st=document.createElement('style');st.id='x-noanim';st.textContent='#briefingView .br-new{animation:none!important}';document.head.appendChild(st);}
        if(!document.getElementById('x-steps-css')){const st=document.createElement('style');st.id='x-steps-css';st.textContent='#briefingView .x-steps{list-style:none;margin:0;padding:0;display:grid;gap:8px}#briefingView .x-steps li{padding:6px 10px;border-left:3px solid #2a3a4e;color:#8ea3b8;font-size:14px;line-height:1.55}#briefingView .x-steps li.done{color:#b7c4d1;border-left-color:#7a5a55}#briefingView .x-steps li.on{color:#fff;border-left-color:#ff8f7e;background:rgba(255,143,126,.1)}';document.head.appendChild(st);}
      },{i,which,s:slides[i],slides,grp,fr,groups:GR});
      await page.waitForTimeout(150);
      const name=grp?(grp.subs.length>1?`frames/${prefix}${String(fr.gi+1).padStart(2,'0')}-${fr.k+1}.png`:`${prefix}${String(fr.gi+1).padStart(2,'0')}.png`):`${prefix}${String(i+1).padStart(2,'0')}.png`;
      await page.screenshot({path:path.join(OUT,name)});
    }
  };
  await shoot('ov','__ov',ovSlides,'a-');
  await shoot('op','__op',opSlides,'b-');
  await browser.close();
  // 動く枚（俯瞰の2・3枚目）を GIF に。1段階2.2秒、最後は4秒止める。Python の Pillow で組む
  const PY="import glob,sys\nfrom collections import Counter\nfrom PIL import Image\nout,fr=sys.argv[1],sys.argv[2]\ngroups={}\nfor f in sorted(glob.glob(fr+'/[ab]-*-*.png')):\n    groups.setdefault(f.split('/')[-1].rsplit('-',1)[0],[]).append(f)\nrgb={f:Image.open(f).convert('RGB').resize((1280,720),Image.LANCZOS) for fs in groups.values() for f in fs}\n# 全部の GIF で共通の色の表。地図の面の色（多く出る色）はそのまま入れ、残りを減色で埋める（GIF ごと・枚ごとの表だと色がずれる。ユーザー 2026-12-06）\ncnt=Counter()\nfor im in rgb.values(): cnt.update({c:n for n,c in im.getcolors(1<<24)})\ntop=[c for c,n in cnt.most_common(230)]\nsheet=Image.new('RGB',(1280,720*len(rgb)))\nfor i,im in enumerate(rgb.values()): sheet.paste(im,(0,720*i))\nrest=sheet.quantize(colors=25,method=1).getpalette()[:25*3]\npal=[v for c in top for v in c]+rest\npal+= [0]*(768-len(pal))\npi=Image.new('P',(1,1));pi.putpalette(pal)\n# Pillow の減色は近い色をまとめてしまう（93,60,58 が 92,59,57 になる）。表にある色はそのままの番号にする\nimport numpy as np\nkey=lambda a:(a[...,0].astype(np.int64)<<16)|(a[...,1].astype(np.int64)<<8)|a[...,2]\npk=key(np.array(pal[:768],dtype=np.int64).reshape(-1,3)[:255])\ndef exact(im):\n    q=np.array(im.quantize(palette=pi,dither=0),dtype=np.uint8)\n    k=key(np.array(im))\n    order=np.argsort(pk);pos=np.searchsorted(pk[order],k);pos=np.clip(pos,0,len(pk)-1);hit=pk[order][pos]==k\n    q[hit]=order[pos][hit]\n    o=Image.fromarray(q,'P');o.putpalette(pal);return o\nfor name,fs in groups.items():\n    ims=[exact(rgb[f]) for f in fs]\n    d=[2200]*len(ims);d[-1]=4000\n    ims[0].save(out+'/'+name+'.gif',save_all=True,append_images=ims[1:],duration=d,loop=0,optimize=False)";
  require('child_process').execFileSync('python3',['-c',PY,OUT,path.join(OUT,'frames')]);
  console.log('ok');
})().catch(e=>{console.error(e);process.exit(1);});
