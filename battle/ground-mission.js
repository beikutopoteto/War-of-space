/* 地上戦の画面の組み替え（ユーザー決定 2026-12-10、見本 hudmock v2）。宇宙戦の画面は変えない。
   - 左上の任務欄: 目標・残り時間・地形マップ（拠点を A〜S の四角、色は陣営）・拠点の一覧・敗北の条件・「作戦説明」
   - 地図にカーソルを載せると、地点情報（地形と移動・視界の倍率）を任務欄の横に出す。クリックで視点が移る（今までどおり）
   - 左下の「MAP マップ」: 表示（全部・地上・低・高）と、重ねるもの（雲・天候・補給網・前線）のオンオフ
   - 命令の帯: 共有に「自動⇄命令」、固有に「高度」（地上 → 低 → 高）
   - 作戦の出来事 {frontLine:{id,label,pts}} で引く線（新しい前線など）。戦場とミニマップに出す */

/* ---------- 重ねるもの ---------- */
const groundLayers={clouds:false,weather:true,supply:false,front:true};   // 雲は初めは描かない（重さ。ユーザー決定 2026-12-10）。雲で見えなくなる決まりはオフでも効く
function groundLayerOn(k){return groundLayers[k]!==false;}
function groundLayerSet(k,on){
  if(!(k in groundLayers))return;
  groundLayers[k]=!!on;
  document.querySelectorAll('#groundLayers button').forEach(b=>b.setAttribute('aria-pressed',String(!!groundLayers[b.dataset.layer])));
  if(k==='front')groundFrontLinesDraw();
  if(typeof groundMapDraw==='function')groundMapDraw(true);
}
document.querySelectorAll('#groundLayers button').forEach(b=>b.addEventListener('click',()=>groundLayerSet(b.dataset.layer,!groundLayers[b.dataset.layer])));

/* ---------- 任務欄 ---------- */
// 勝ちの条件から、守る拠点と期限を拾う（groundMissionHud と同じたどり方）
function groundMissionKeys(){
  const rule=typeof groundScriptCurrent==='function'&&groundScriptState?groundScriptCurrent().win:op.win,holds=[],sites=new Set();
  const visit=c=>{if(!c)return;if(Array.isArray(c)){c.forEach(r=>visit(r.when));return;}
    if(c.hold){holds.push(c.hold);if(c.hold.site)sites.add(c.hold.site);}
    if(c.site&&c.owner===0)sites.add(c.site);
    (c.all||c.any||[]).forEach(visit);};
  visit(rule);
  return {holds,sites};
}
function groundMissionUpdate(){
  const box=document.getElementById('goalMap'),goal=document.getElementById('goal');
  const topBar=document.getElementById('topBattleBar'),tbSites=document.getElementById('tbSites');
  const on=!!op.ground&&!op.groundDrill&&!over;
  box.hidden=!on;goal.classList.toggle('gmap',on);
  if(topBar)topBar.hidden=!on;
  if(!on)return;
  const {holds,sites}=groundMissionKeys(),S=groundScriptState;
  const short=S?.goalShort||op.groundScript?.goalShort||S?.objective||op.win?.text||'';
  groundSetText(document.getElementById('gmGoal'),short);
  const h=S?.deadline||holds.find(x=>x.until!=null);
  const left=h?Math.max(0,Math.ceil(h.until-gameSec-1e-8)):null;   // 地上戦は 1秒＝1分
  groundSetText(document.getElementById('gmRemain'),left==null?'':`${Math.floor(left/60)}:${String(left%60).padStart(2,'0')}`);
  groundSetText(document.getElementById('gmUntil'),h?(h.label||'').replace(/^[^\d]*\s*/,'')+(h.label?' まで':''):'');
  box.querySelector('.gm-rem').hidden=left==null;
  groundSetText(document.getElementById('gmLose'),op.groundScript?.loseText?('敗北: '+op.groundScript.loseText.replace(/で敗北$/,'')):'敗北: 自軍全滅');
  const key=groundSites.map(s=>s.id+s.owner+(sites.has(s.id)?'k':'')).join(',');
  const list=document.getElementById('gmSites');
  if(list._key!==key){
    list._key=key;
    list.innerHTML=groundSites.map(s=>`<div class="${sites.has(s.id)?'key':''}"><i class="${s.owner===0?'b':s.owner===1?'r':'n'}">${s.id}</i><span>${s.name}</span></div>`).join('');
  }
  if(tbSites&&tbSites._key!==key){
    tbSites._key=key;
    tbSites.innerHTML=groundSites.map(s=>`<button type="button" class="tb-site ${s.owner===0?'b':s.owner===1?'r':'n'}${sites.has(s.id)?' key':''}" data-site="${s.id}" title="${s.id} ${s.name}">${s.id}</button>`).join('');
  }
  const hasBrief=!!(op.briefing&&window.WOS_MENU?.showBattleBriefing);
  document.getElementById('gmBrief').hidden=!hasBrief;
  const tlBrief=document.getElementById('tlBriefBtn');
  if(tlBrief)tlBrief.hidden=!hasBrief;
}
// 地図の上の拠点（四角に文字、色は陣営）と前線指揮所マーカー、引いた線
function groundMissionMapDraw(ctx,toX,toY,dpr){
  const fhqBySite=new Map();
  if(typeof groundForceStatus==='function'){
    for(const r of groundForceStatus()){
      if(!r.forwardHqKnownSiteId||r.hasSurrendered)continue;
      if(r.team===1&&!r.seen)continue;
      let list=fhqBySite.get(r.forwardHqKnownSiteId);
      if(!list){list=[];fhqBySite.set(r.forwardHqKnownSiteId,list);}
      list.push(r);
    }
  }
  for(const s of groundSites){
    const x=toX(s.x),y=toY(s.y),r=5.5*dpr;
    const hqs=fhqBySite.get(s.id);
    if(hqs?.length){
      const anyPocket=hqs.some(h=>h.inPocketKnown);
      const col=anyPocket?'#f2b84b':(s.owner===0?'#8fe8c0':'#ff6a45');
      ctx.save();
      ctx.strokeStyle=col;ctx.lineWidth=1.8*dpr;
      if(anyPocket)ctx.setLineDash([3*dpr,2*dpr]);
      ctx.strokeRect(x-r-2.5*dpr,y-r-2.5*dpr,2*(r+2.5*dpr),2*(r+2.5*dpr));
      ctx.restore();
      // 前線指揮所の旗印と軍団ラベル
      ctx.fillStyle=col;
      ctx.beginPath();ctx.moveTo(x+r+1*dpr,y-r-2*dpr);ctx.lineTo(x+r+6*dpr,y-r+.5*dpr);ctx.lineTo(x+r+1*dpr,y-r+3*dpr);ctx.closePath();ctx.fill();
      if(typeof groundMapOutlinedText==='function'){
        const ech=typeof GROUND_FORCE_ECH!=='undefined'?(GROUND_FORCE_ECH[hqs[0].echelon]||''):'';
        const short=hqs.length>1?`${ech||'HQ'}×${hqs.length}`:`${ech?ech+' ':''}${hqs[0].name.slice(0,5)}`;
        groundMapOutlinedText(ctx,short,x,y+r+6.5*dpr,7.2*dpr,col);
      }
    }
    ctx.fillStyle=s.owner===0?'#7fc8ff':s.owner===1?'#ff6a45':'#aab4c0';ctx.strokeStyle='#07141c';ctx.lineWidth=1.5*dpr;
    ctx.fillRect(x-r,y-r,2*r,2*r);ctx.strokeRect(x-r,y-r,2*r,2*r);
    ctx.fillStyle='#07141c';ctx.font=`bold ${8.5*dpr}px sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(s.id,x,y+.5);
  }
  if(!groundLayerOn('front'))return;
  for(const L of groundFrontLines){
    const P=L.pts;ctx.lineJoin='round';
    const path=()=>{ctx.beginPath();P.forEach(([x,y],i)=>i?ctx.lineTo(toX(x),toY(y)):ctx.moveTo(toX(x),toY(y)));};
    path();ctx.strokeStyle='#07141c';ctx.lineWidth=4.5*dpr;ctx.stroke();
    path();ctx.strokeStyle='#8bdfff';ctx.lineWidth=2.2*dpr;ctx.stroke();
    groundFrontTeeth(P,1.6,(cx,cy,nx,ny)=>{ctx.beginPath();ctx.moveTo(toX(cx),toY(cy));ctx.lineTo(toX(cx+nx*.9),toY(cy+ny*.9));ctx.lineWidth=1.6*dpr;ctx.stroke();});
  }
}
document.getElementById('gmBrief').addEventListener('click',e=>{e.stopPropagation();groundMissionBriefing();});
document.getElementById('tlBriefBtn')?.addEventListener('click',e=>{e.stopPropagation();groundMissionBriefing();});
// 地図やレイヤー操作をさわっても任務欄はたたまない（たたむのは目標の行）
document.getElementById('goalMap').addEventListener('click',e=>{if(!e.target.closest('.gm-top'))e.stopPropagation();});
// 上部中央の拠点アイコンをクリックすると、その拠点へ視点を移す
document.getElementById('tbSites')?.addEventListener('click',e=>{
  const btn=e.target.closest('.tb-site[data-site]');
  if(!btn||typeof groundSites==='undefined')return;
  const s=groundSites.find(x=>x.id===btn.dataset.site);
  if(s?.pos&&typeof flyTo==='function'&&typeof camera!=='undefined'&&typeof controls!=='undefined'){
    flyTo(s.pos,camera.position.clone().sub(controls.target));
  }
});
// 作戦説明を戦闘中に開く（止まる）。作戦中の命令の枚が出たあとなら、その段も最後に並べる
function groundMissionBriefing(){
  if(!op.briefing||!window.WOS_MENU?.showBattleBriefing||menuOpen||over)return;
  const mid=groundScriptState?.flashOrders?op.briefing[groundScriptState.flashOrders]:null;
  menuOpen=true;document.body.classList.add('inmenu');select(null);
  const ok=WOS_MENU.showBattleBriefing(op.id,mid,()=>{menuOpen=false;document.body.classList.remove('inmenu');});
  if(!ok){menuOpen=false;document.body.classList.remove('inmenu');}
}

/* ---------- 地点情報（地図にカーソル） ---------- */
function groundPointInfoShow(on,ev){
  const box=document.getElementById('groundPointInfo'),info=document.getElementById('groundTerrainInfo');
  if(!box||!info)return;
  if(info.parentElement!==box)box.appendChild(info);
  box.hidden=!on;
  if(on&&ev){
    const r=document.getElementById('goal').getBoundingClientRect();
    box.style.left=Math.round(r.right+10)+'px';
    box.style.top='auto';
    box.style.bottom=Math.max(16,Math.round(window.innerHeight-r.bottom))+'px';
  }
}

/* ---------- 命令の帯の「自動／命令」と「高度」（今の状態だけを出し、押すと入れ替わる） ---------- */
const GROUND_BAND_CYCLE=['ground','low','high'];
function groundTogglesHud(list){
  const st=document.getElementById('groundStanceToggle');
  if(st){
    const usable=list.filter(f=>!groundPermissionOnly(f)&&groundCommandAllowed(f,'stance'));
    const evade=usable.length&&usable.every(f=>f.stance==='evade');
    st.disabled=!usable.length;st.classList.toggle('evade',!!evade);
    st.querySelector('b').textContent=evade?'命令':'自動';
  }
  const bt=document.getElementById('groundBandToggle');
  if(bt){
    const cmd=document.getElementById('groundCommand'),btns=[...cmd.querySelectorAll('button')];
    const ok=GROUND_BAND_CYCLE.filter(b=>{const x=btns.find(y=>y.dataset.band===b);return x&&!x.hidden&&!x.disabled;});
    const cur=list.length?(list[0].bandTo||list[0].band):null;
    const next=groundBandNext(cur,ok);
    bt.hidden=cmd.hidden||!list.length||!next||ok.length<1||ok.length===1&&ok[0]===cur;
    if(!bt.hidden){
      const onlyWas=list.every(f=>f.groundKind==='was');
      const name=b=>onlyWas&&b==='ground'?'超低空':GROUND_BAND_NAMES[b]||b;
      bt.querySelector('b').textContent=name(cur==='cruise'?'ground':cur);
      bt.title='高度: '+name(cur==='cruise'?'ground':cur)+'。押すと '+name(next)+' へ';
      bt.dataset.next=next;
    }
  }
}
function groundBandNext(cur,ok){
  if(!ok.length)return null;
  const i=GROUND_BAND_CYCLE.indexOf(cur==='cruise'?'ground':cur);
  for(let k=1;k<=3;k++){const b=GROUND_BAND_CYCLE[(Math.max(0,i)+k)%3];if(ok.includes(b)&&b!==cur)return b;}
  return null;
}
document.getElementById('groundStanceToggle')?.addEventListener('click',()=>{
  const t=orderTargets().filter(f=>!groundPermissionOnly(f)&&groundCommandAllowed(f,'stance'));if(!t.length)return;
  setStance(t.every(f=>f.stance==='evade')?'engage':'evade');groundHud();
});
document.getElementById('groundBandToggle')?.addEventListener('click',e=>{
  const next=e.currentTarget.dataset.next;if(!next)return;
  groundSetBand(orderTargets(),next);groundHud();
});

/* ---------- 引いた線（新しい前線など） ---------- */
let groundFrontLines=[];
// 線に沿って step km ごとに歯の根元と、敵の側（進む向きの右）の向きを渡す
function groundFrontTeeth(P,step,fn){
  let run=0;
  for(let i=1;i<P.length;i++){
    const [ax,ay]=P[i-1],[bx,by]=P[i],len=Math.hypot(bx-ax,by-ay);if(!len)continue;
    const ux=(bx-ax)/len,uy=(by-ay)/len,nx=uy,ny=-ux;
    for(let s=Math.ceil(run/step)*step;s<run+len;s+=step){const t=s-run;fn(ax+ux*t,ay+uy*t,nx,ny,ux,uy);}
    run+=len;
  }
}
function groundFrontLineAdd(spec){
  groundFrontLines=groundFrontLines.filter(L=>L.id!==spec.id);
  groundFrontLines.push({id:spec.id||'front'+groundFrontLines.length,label:spec.label||'',pts:spec.pts.map(p=>[...p]),visual:null});
  groundFrontLinesDraw();
  if(typeof groundMapDraw==='function')groundMapDraw(true);
}
function groundFrontLineDrop(L){
  if(!L.visual)return;
  L.visual.mesh.parent?.remove(L.visual.mesh);L.visual.mesh.geometry.dispose();L.visual.mesh.material.dispose();L.visual.el.remove();L.visual=null;
}
function groundFrontLinesClear(){groundFrontLines.forEach(groundFrontLineDrop);groundFrontLines=[];}
// 地面に沿った帯と、敵の側への歯（作戦説明の前線と同じ形）
function groundFrontLinesDraw(){
  for(const L of groundFrontLines){
    if(!groundLayerOn('front')||!groundVisuals){groundFrontLineDrop(L);continue;}
    if(L.visual&&L.visual.mesh.parent===groundVisuals)continue;
    groundFrontLineDrop(L);
    const P=[];
    for(let i=1;i<L.pts.length;i++){const [ax,ay]=L.pts[i-1],[bx,by]=L.pts[i],n=Math.max(1,Math.ceil(Math.hypot(bx-ax,by-ay)/.4));for(let k=0;k<n;k++)P.push([ax+(bx-ax)*k/n,ay+(by-ay)*k/n]);}
    P.push(L.pts.at(-1));
    const W=.28,TOOTH=.5,pos=[];
    const at=(x,y)=>{const p=groundPoint(x,y);p.y=groundSurfaceHeight(p.x,p.z)+.5;return p;};
    const quad=(a,b,c,d)=>{for(const p of [a,b,c,a,c,d])pos.push(p.x,p.y,p.z);};
    for(let i=1;i<P.length;i++){
      const [ax,ay]=P[i-1],[bx,by]=P[i],len=Math.hypot(bx-ax,by-ay);if(!len)continue;
      const nx=(by-ay)/len,ny=-(bx-ax)/len;
      quad(at(ax-nx*W,ay-ny*W),at(bx-nx*W,by-ny*W),at(bx+nx*W,by+ny*W),at(ax+nx*W,ay+ny*W));
    }
    groundFrontTeeth(L.pts,1.4,(cx,cy,nx,ny,ux,uy)=>{const h=TOOTH/2;
      quad(at(cx-ux*h+nx*W,cy-uy*h+ny*W),at(cx+ux*h+nx*W,cy+uy*h+ny*W),at(cx+ux*h+nx*(W+TOOTH),cy+uy*h+ny*(W+TOOTH)),at(cx-ux*h+nx*(W+TOOTH),cy-uy*h+ny*(W+TOOTH)));});
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    const mesh=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:0x8bdfff,transparent:true,opacity:.95,depthWrite:false,side:THREE.DoubleSide}));
    mesh.renderOrder=5;groundVisuals.add(mesh);
    const el=document.createElement('div');el.className='ground-strike-label ground-script-mark';el.style.color='#d5f8ff';el.textContent=L.label;labelsEl.appendChild(el);
    L.visual={mesh,el,at:groundPoint(...L.pts[0])};
  }
}
// 名札の位置（毎こま。battle/ground-script.js groundScriptDraw から）
function groundFrontLabelsDraw(){
  for(const L of groundFrontLines){if(!L.visual)continue;const p=proj(L.visual.at),el=L.visual.el;el.hidden=p.z>1||!L.label;el.style.transform=`translate(${p.x}px,${p.y-10}px) translate(-50%,-100%)`;}
}

/* 作戦を始めるとき・やめるとき（battle/ground.js groundConfigure） */
function groundMissionReset(){
  groundFrontLinesClear();
  for(const k of Object.keys(groundLayers))groundLayers[k]=k==='clouds'?(window.WOS_OPT?.clouds==='on'):k!=='supply';
  document.querySelectorAll('#groundLayers button').forEach(b=>b.setAttribute('aria-pressed',String(!!groundLayers[b.dataset.layer])));
  groundPointInfoShow(false);
  ['tbListEa','tbListEn'].forEach(id=>{const el=document.getElementById(id);if(el)el.hidden=true;});
  ['tbSideEa','tbSideEn'].forEach(id=>{const el=document.getElementById(id);if(el)el.setAttribute('aria-expanded','false');});
  const goal=document.getElementById('goal');
  if(goal)goal.classList.remove('fold');
  if(typeof groundStrengthUpdate==='function')setTimeout(groundStrengthUpdate,0);
}
