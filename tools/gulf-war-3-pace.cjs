/* 計測: node tools/gulf-war-3-pace.cjs [seed] [idle|auto]
   JSON Lines: 初期補給、60秒ごとの全敵隊、占領、目標からの後退と敗北時刻。
   WOS_PACE_SOURCE は battle/ と data/ の差し替え元。 */
const {openGame}=require('./browser.cjs');

(async()=>{
  const seed=Number(process.argv[2]??1);
  const profiles=process.argv[3]?[process.argv[3]]:['idle','auto'];
  if(profiles.some(p=>!['idle','auto'].includes(p)))throw new Error('profile must be idle or auto');
  const {browser,page,errors}=await openGame({width:1600,height:900},{sourceDir:process.env.WOS_PACE_SOURCE});
  const print=row=>console.log(JSON.stringify(row));
  try{
    await page.evaluate(()=>{
      window.initialSupply=()=>groundSites.filter(s=>s.owner!==null).map(s=>({
        site:s.id,team:s.owner,rate:groundSupplyAt({pos:s.pos,team:s.owner}).rate
      }));
      window.initialRoads=()=>[0,1].map(team=>groundSupplyNet?.edges.filter(e=>e.owner===team).length??0);
    });
    const supplyAudit=await page.evaluate(()=>[...WOS_DATA.operations.filter(o=>o.ground).map(o=>({op:o.id})),
      {op:'baikonur',tutorial:true}].map(cfg=>{
      reset(cfg);
      if(talking)endTalk();
      setSpeed(0);
      if(cfg.tutorial)groundSupplyDrillSetup(true);
      return {operation:cfg.op,tutorial:!!cfg.tutorial,sites:initialSupply(),roads:initialRoads()};
    }));
    print({type:'supplyAudit',operations:supplyAudit});
    for(const profile of profiles){
      const initial=await page.evaluate(({seed,profile})=>{
        let rng=seed>>>0||1;
        Math.random=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
        const scenario=WOS_DATA.operations.find(o=>o.id==='gulfWar3');
        scenario.npcSeed=seed;
        autoMode=false;
        reset({op:scenario.id});
        if(talking)endTalk();
        setSpeed(0);
        endDeploy();
        if(profile==='auto'){
          autoMode=true;
          npcAutoToggle();
        }

        const owners=new Map(groundSites.map(s=>[s.id,s.owner]));
        const captures=[],units=new Map(),nearSpans=[];
        const fSite=groundSites.find(s=>s.id==='F');
        const mainNames=/^共和国 (?:先遣第[123] (?:歩兵|戦車|重歩兵)|第[234]梯団)/;
        let next=0,nearSince=null,nearSec=0,last=0,multiAttackSec=0,fIdleSec=0;
        const waveEvents=[];
        const rounded=n=>+n.toFixed(2);
        const coordinate=p=>[rounded(groundMapX(p.x)),rounded(groundMapY(p.z))];
        const log=[],regroup=new WeakMap();
        const originalLog=window.npcLog;
        window.npcLog=(c,t,what,zone,why)=>{
          originalLog(c,t,what,zone,why);
          if(c.team!==1)return;
          log.push({t:rounded(t),what,zone,why});
          if(what==='seize:regroup')regroup.set(c,{zone,t});
          if(what==='brain:wave'||what==='brain:role')waveEvents.push({t:rounded(t),what,zone,why});
        };
        const enemyCommanders=()=>{
          const list=[];
          for(const c of npcGroundState?.commanders?.values()||[]){
            if(c.team!==1)continue;
            if(c.groups?.length)for(const g of c.groups)list.push(g.commander);
            else list.push(c);
          }
          return list;
        };
        const state=f=>{
          const list=enemyCommanders();
          let c=null,task=null;
          for(const cand of list){
            const found=cand.plan?.tasks?.find(k=>k.units.some(u=>u.id===f.id));
            if(found){c=cand;task=found;break;}
          }
          if(!c)c=list[0]||npcGroundState?.commanders?.get(1);
          const mode=npcGroundState?.modes.get(f.id);
          const r=groundSupplyRules();
          const u=units.get(f.id);
          const refit=task?.type==='refit'||f.groundRecover||f.groundSupplyRetreat;
          if(u&&refit&&!u.refitReason){
            u.refitReason=f.groundSupplyRetreat||f.groundSupply/r.max<(c?.D.pullSupply??r.aiSupply/r.max)?'補給の再編':'士気';
          }
          if(u&&!refit)u.refitReason=null;
          const change=c&&regroup.get(c);
          const reason=f.groundRout||f.groundYielding?'士気':refit?u?.refitReason??'補給の再編':
            mode?.endsWith(':pinbreak')?'拘束を破る処理':
            change?.zone===task?.zone&&task?.stage==='advance'&&change.t>=task.since?'主力交代':
            /:assemble$/.test(mode)||task?.why==='下がって立て直す'?'AI の集まり直し':'その他';
          const targetZone=['seize','fix','cut'].includes(task?.type)?task.zone:null;
          return {reason,targetZone,task:task?.key,stage:task?.stage,why:task?.why,mode,
            order:f.order?.type,dest:f.order?.dest?coordinate(f.order.dest):undefined,target:f.order?.target?.name,
            supply:rounded(f.groundSupply??0),morale:rounded(f.groundMorale??0),
            rate:groundSupplyAt(f).rate,yielding:!!f.groundYielding,rout:f.groundRout??undefined,retreat:!!f.groundSupplyRetreat};
        };
        const live=f=>f.alive&&f.hpPool>0&&!groundAbsent(f)&&!f.embarked;
        const track=()=>{
          const dtSec=gameSec-last;
          const nearUnits=fleets.filter(f=>f.team===1&&live(f)&&groundSupplyLand(f)&&mainNames.test(f.name)&&
            groundDistanceTo(f,fSite)<=5*GROUND_SCALE);
          const near=nearUnits.length>=2;
          if(near&&nearSince===null)nearSince=gameSec;
          if(!near&&nearSince!==null){nearSpans.push([rounded(nearSince),rounded(gameSec)]);nearSince=null;}
          if(near)nearSec+=dtSec;
          if(near&&fSite.owner===1){
            const idleNear=nearUnits.filter(f=>!f.order&&!f.fireTarget&&!(f.groundHitLeft>0));
            if(idleNear.length>=2)fIdleSec+=dtSec;
          }
          const attackZones=new Set();
          for(const c of enemyCommanders()){
            for(const k of c.plan?.tasks||[]){
              if(['seize','fix','cut'].includes(k.type)&&k.units?.length&&k.zone!=null)attackZones.add(k.zone);
            }
          }
          if(attackZones.size>=2)multiAttackSec+=dtSec;
          last=gameSec;
          for(const f of fleets){
            if(f.team!==1||!live(f)||!groundSupplyLand(f)||groundWasFlying(f)){
              const u=units.get(f.id);
              if(u)u.run=null;
              continue;
            }
            if(!units.has(f.id))units.set(f.id,{name:f.name,zone:null,run:null,retreats:[]});
            const u=units.get(f.id),snapshot=state(f);
            // 後退命令が出ても直前の攻撃目標を参照し続ける。別の攻撃目標が出たら計り直す。
            if(snapshot.targetZone&&snapshot.targetZone!==u.zone){
              u.zone=snapshot.targetZone;u.run=null;
            }
            const site=groundSites.find(s=>s.id===u.zone);
            if(!site)continue;
            const km=groundDistanceTo(f,site)/GROUND_SCALE;
            let run=u.run;
            // 150 mを超えて近づくか、5秒間遠ざからなければ、別の動きとして計り直す。
            if(!run||km<run.peak-.15||gameSec-run.movedAt>5){
              u.run={at:gameSec,base:km,peak:km,movedAt:gameSec,evidence:null};
              continue;
            }
            if(km<=run.peak+.005)continue;
            run.peak=km;run.movedAt=gameSec;
            if(!run.evidence||run.evidence.reason==='その他'&&snapshot.reason!=='その他'){
              run.evidence={t:rounded(gameSec),...snapshot};
            }
            if(!run.event&&km-run.base>=1.5&&gameSec-run.at>=30){
              run.event={zone:u.zone,from:rounded(run.at),...run.evidence};
              u.retreats.push(run.event);
            }
            if(run.event)Object.assign(run.event,{to:rounded(gameSec),distanceKm:rounded(km-run.base)});
          }
          next=gameSec+1;
        };
        window.paceStep=target=>{
          while(gameSec<target-1e-8&&!over){
            step(Math.min(.05,(target-gameSec)/groundRuleSet().movement.timeScale));
            for(const s of groundSites)if(owners.get(s.id)!==s.owner){
              captures.push({t:rounded(gameSec),site:s.id,owner:s.owner});
              owners.set(s.id,s.owner);
            }
            if(gameSec>=next-1e-8)track();
          }
          return {t:rounded(gameSec),clock:clockStr(),over,outcome:over?outcome:null,intent:groundScriptState.intents[1],
            enemies:fleets.filter(f=>f.team===1).map(f=>({name:f.name,pos:coordinate(f.pos),
              hp:rounded(f.hpPool),live:live(f),approach:!!f.groundApproach,...state(f)}))};
        };
        window.paceSummary=()=>{
          if(nearSince!==null)nearSpans.push([rounded(nearSince),rounded(gameSec)]);
          window.npcLog=originalLog;
          const brain=npcGroundState?.commanders?.get(1)?.brain;
          return {t:rounded(gameSec),clock:clockStr(),over,outcome,captures,nearSec:rounded(nearSec),nearSpans,
            fIdleSec:rounded(fIdleSec),multiAttackSec:rounded(multiAttackSec),
            waves:brain?.waves??(waveEvents.filter(e=>e.what==='brain:wave').length||1),waveEvents,
            retreats:[...units.values()].map(({name,retreats})=>({name,retreats})),log};
        };
        return {sites:initialSupply(),roads:initialRoads()};
      },{seed,profile});
      print({type:'initial',seed,profile,...initial});
      for(let target=0;target<=1440;target+=60){
        const sample=await page.evaluate(t=>paceStep(t),target);
        if(errors.length)throw new Error(errors.join('\n'));
        print({type:'sample',seed,profile,...sample});
        if(sample.over)break;
      }
      print({type:'summary',seed,profile,...await page.evaluate(()=>paceSummary())});
    }
    if(errors.length)throw new Error(errors.join('\n'));
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
