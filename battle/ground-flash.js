/* 作戦中の緊急通信（groundScript の出来事 {flash:{pre, from, to, text, orders, post}}。2026-12-09、第二章第2節の翌04:00）
   流れ: pre（会話欄の一言）→ 緊急通信の枠 → 命令の枚（作戦説明画面。op.briefing[orders]。prep.js showMidBriefing）→ post（会話欄の一言）→ 戦闘に戻る。
   その間、戦闘は止まる（会話欄は talking、枠は groundFlashOn、作戦説明は menuOpen。どれも battle/loop.js で dt を 0 にする）。速さは変えない。
   台詞は全部、作戦概要の記録（logEvent）にも残す。画面のない早送り（tools の step 直叩き）や自動モードでは記録だけ残して止めない */
let groundFlashOn=false, groundFlashNext=null;
const groundFlashEl=document.getElementById('groundFlash');
function groundFlashStart(spec){
  const ui=!autoMode&&!over&&groundFlashEl;
  const say=l=>{ if(l)logEvent(...l); };
  if(!ui){ say(spec.pre);say([spec.from,spec.text]);say(spec.post);return; }
  const post=()=>{ say(spec.post); if(spec.post)startTalk([spec.post],null,true); };
  if(spec.orders&&groundScriptState)groundScriptState.flashOrders=spec.orders;   // このあと任務欄の「作戦説明」にも命令の段を並べる
  const orders=()=>{
    const mid=spec.orders&&op.briefing?.[spec.orders];
    if(!mid||!window.WOS_MENU?.showMidBriefing){ post(); return; }
    menuOpen=true;document.body.classList.add('inmenu');select(null);
    const opened=WOS_MENU.showMidBriefing(op.id,mid,()=>{ menuOpen=false;document.body.classList.remove('inmenu');post(); });
    if(!opened){ menuOpen=false;document.body.classList.remove('inmenu');post(); }
  };
  const flash=()=>{
    say([spec.from,spec.text]);
    groundFlashEl.querySelector('.gf-time').textContent=clockStr(Math.round(opClock()));   // 出来事は時計が 04:00 になる直前（03:59.98 など）に来ることがあるので丸める
    groundFlashEl.querySelector('.gf-who').textContent=spec.to?`${spec.from} → ${spec.to}`:spec.from;
    groundFlashEl.querySelector('.gf-text').textContent=fillText(spec.text);
    groundFlashEl.querySelector('.gf-go').textContent=mid()?'命令を見る ▶':'戦闘に戻る ▶';
    groundFlashOn=true;groundFlashEl.hidden=false;
    groundFlashNext=()=>{ groundFlashNext=null;groundFlashEl.hidden=true;orders();groundFlashOn=false; };
    groundFlashEl.querySelector('.gf-go').focus();
  };
  const mid=()=>!!(spec.orders&&op.briefing?.[spec.orders]);
  if(spec.pre){ say(spec.pre);startTalk([spec.pre],flash,true); }else flash();
}
/* 作戦をやり直す・やめるとき（battle/state.js reset）に枠を閉じる */
function groundFlashClear(){ groundFlashOn=false;groundFlashNext=null;if(groundFlashEl)groundFlashEl.hidden=true; }
if(groundFlashEl){
  groundFlashEl.querySelector('.gf-go').addEventListener('click',()=>groundFlashNext?.());
  addEventListener('keydown',e=>{ if(groundFlashOn&&!menuOpen&&(e.key==='Enter'||e.key===' ')){ e.preventDefault();groundFlashNext?.(); } });
}
