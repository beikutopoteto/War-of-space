/* 第二章 第1節「ホルムズ撤退」（gulfWar3）の 1600×900 確認写真 4枚を撮影する。
   出力: .shots/gulf-war-3/{01-overview,02-convoy-port,03-frontline,04-was-climax}.png
   実行: node tools/gulf-war-3-shots.cjs。港は --port、地形の俯瞰は --terrain、北部市街は --town、沖合船団は --sea-traffic。 */
const fs=require('fs'),path=require('path');
const {openGame,ROOT}=require('./browser.cjs');

(async()=>{
  const outDir=path.join(ROOT,'.shots','gulf-war-3');
  fs.mkdirSync(outDir,{recursive:true});
  const {browser,page,errors}=await openGame({width:1600,height:900},{gpu:process.argv.includes('--gpu')});
  try{
    await page.evaluate(()=>{
      let rng=1;
      Math.random=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
      const idx=WOS_DATA.operations.findIndex(o=>o.id==='gulfWar3');
      WOS_DATA.operations[idx]={...WOS_DATA.operations[idx],npcSeed:1};
      autoMode=false;
      WOS.start({op:'gulfWar3'});
      if(talking)endTalk();
      setSpeed(0);
      endDeploy();
      select(null);
    });

    const cameraAt=async(xKm,yKm,dist,dir=[0,1,.75])=>{
      await page.evaluate(({xKm,yKm,dist,dir})=>{
        camAnim=null;
        const target=groundPoint(xKm,yKm);target.y=0;
        const v=new THREE.Vector3(...dir).normalize().multiplyScalar(dist);
        controls.target.copy(target);
        camera.position.copy(target).add(v);
        camera.lookAt(target);
        controls.update();
        camera.updateMatrixWorld(true);
        groundDraw();
        updateGoal();
        renderer.render(scene,camera);
      },{xKm,yKm,dist,dir});
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    };
    const shoot=async name=>{
      await page.screenshot({path:path.join(outDir,name)});
    };

    if(process.argv.includes('--sea-traffic')){
      const at=async(sec,expected)=>{
        const counts=await page.evaluate(sec=>{
          // 撮影時刻の船団だけを描く。戦闘の早送りや勝敗の変更は行わない。
          gameSec=sec;
          groundConvoyStep();
          groundDraw();
          return groundVisuals.userData.seaTraffic.map(({model})=>model.visible?model.children.length:0);
        },sec);
        if(counts.join(',')!==expected)throw new Error('沖合船団の隻数: '+counts.join(','));
      };
      // 07:30、東の沖を北上する先発。岸と沖合の間隔が見える斜め俯瞰。
      await at(90,'4,0');
      await cameraAt(86,38,180,[.24,1,.60]);
      await shoot('30-hormuz-offshore-northbound.png');
      // 翌04:05、航路が重なる時間。シュアイバ港行きは岸寄り、沖合2船団は北東。
      await at(1325,'4,5');
      await page.addStyleTag({content:'.fleet-label{display:none!important}'});
      await cameraAt(83,54,250,[.08,1,.20]);
      await shoot('31-hormuz-offshore-and-shuaiba.png');
      if(errors.length)throw new Error(errors.join('\n'));
      return;
    }

    if(process.argv.includes('--town')){
      await page.addStyleTag({content:'.fleet-label{display:none!important}'});
      await cameraAt(30.6,65.7,115,[.12,1,.29]);
      await shoot('29-hormuz-north-coast-town.png');
      if(errors.length)throw new Error(errors.join('\n'));
      return;
    }

    if(process.argv.includes('--terrain')){
      await page.addStyleTag({content:'.fleet-label{display:none!important}'});
      await cameraAt(49,36,384,[0,1,.025]);
      await shoot('26-hormuz-map-rebuild-top.png');
      await cameraAt(53,39,336,[.18,1,.63]);
      await shoot('27-hormuz-map-rebuild-oblique.png');
      await cameraAt(33.7,65.7,71,[.18,1,.32]);
      await shoot('28-hormuz-map-town-and-port.png');
      if(errors.length)throw new Error(errors.join('\n'));
      return;
    }

    if(process.argv.includes('--port')){
      await page.addStyleTag({content:'#hint,.fleet-label,.ground-site{display:none!important}'});
      const seen=await page.evaluate(()=>{
        groundTerritory.mesh.visible=false;
        for(const s of groundSites)s.ring.visible=false;
        const kinds=['sceneryPiers','sceneryCranes','sceneryYards','sceneryContainers','sceneryFerryRamp'];
        return kinds.map(kind=>{
          const mesh=groundBoard.children.find(o=>o.userData.groundObject===kind);
          return mesh?mesh.count??1:0;
        });
      });
      if(seen.join(',')!=='1,2,1,25,1')throw new Error('港の描画が不足: '+seen.join(','));
      await cameraAt(35.45,66.15,47,[.28,1,.40]);
      await shoot('22-hormuz-compact-port-town.png');
      await cameraAt(36.05,67.32,28,[.35,1,.43]);
      await shoot('23-hormuz-compact-port-terminal.png');
      if(errors.length)throw new Error(errors.join('\n'));
      return;
    }

    // 1. 開幕俯瞰（96×72km全体・青自軍8中隊・ミント友軍・沖合船団・HUD）
    await cameraAt(55,31,365,[0,1,.62]);
    await shoot('01-overview.png');

    await page.evaluate(()=>{
      window._shotAdvance=untilSec=>{
        const mine=()=>fleets.filter(f=>f.team===0&&!f.ally&&!f.ward&&f.alive&&f.hpPool>0);
        const enemies=()=>fleets.filter(f=>f.team===1&&f.alive&&f.hpPool>0);
        const seen=()=>enemies().filter(e=>groundSeenBy(0,e)&&!e.embarked&&!groundAbsent(e));
        const moveIf=(f,xKm,yKm)=>{
          if(!f||!f.alive||f.groundRout||f.groundRecover)return;
          const dest=groundPoint(xKm,yKm);
          if(f.order?.type==='move'&&f.order.dest&&Math.hypot(f.order.dest.x-dest.x,f.order.dest.z-dest.z)<2*GROUND_SCALE)return;
          if(Math.hypot(groundMapX(f.pos.x)-xKm,groundMapY(f.pos.z)-yKm)<1.8)return;
          order(f,{type:'move',dest});
        };
        const aiOrder=sec=>{
          const ps=mine(),s=seen();
          const byName=re=>ps.find(f=>re.test(f.name));
          const inf1=ps.filter(f=>f.groundKind==='infantry')[0];
          const inf2=ps.filter(f=>f.groundKind==='infantry')[1];
          const hinf=byName(/重強化歩兵/),tank=byName(/主力戦車/),apc=byName(/装甲兵員輸送車/);
          const scout=byName(/斥候/),art=byName(/自走砲/),air=byName(/攻撃航空/);
          const fOwner=id=>groundSites.find(x=>x.id===id)?.owner;
          const siteThreat=id=>{const st=groundSites.find(x=>x.id===id);return st?s.filter(e=>Math.hypot(groundMapX(e.pos.x)-st.x,groundMapY(e.pos.z)-st.y)<14).length:0;};
          const retreat=sec>=255||fOwner('D')===1&&fOwner('C')===1;
          if(!retreat){
            moveIf(inf1,41.5,53);
            moveIf(apc,40,51);
            moveIf(inf2,...(sec>=95&&siteThreat('E')>0?[23,25]:[34.5,39]));
            moveIf(hinf,...(sec>=95&&siteThreat('E')>0?[25,26]:[36,41]));
            moveIf(tank,...(sec>=100&&siteThreat('E')>0?[26,25]:[37.5,39]));
            moveIf(scout,40,35);
            moveIf(art,35,52);
          }else{
            moveIf(inf1,...(fOwner('C')===0?[41,53.5]:[35.5,61.5]));
            moveIf(inf2,...(fOwner('B')===0&&siteThreat('B')>0?[20,49]:[32.5,62]));
            moveIf(hinf,35,60.5);
            moveIf(tank,36,58.5);
            moveIf(apc,34,61.5);
            moveIf(scout,32,57);
            moveIf(art,29,63);
          }
          if(air&&!air.groundAirState){
            const pri=e=>(e.groundKind==='was'?0:e.groundKind==='artillery'?1:e.groundKind==='vehicle'?2:e.groundKind==='heavyInfantry'?3:4)*1000+
              Math.hypot(groundMapX(e.pos.x)-33,groundMapY(e.pos.z)-64);
            const t=s.filter(e=>e.band==='ground'&&groundManualTargetAllowed(air,e)).sort((a,b)=>pri(a)-pri(b))[0];
            if(t)order(air,{type:'attack',target:t});
            else moveIf(air,...(retreat?[37,57]:sec>=100&&siteThreat('E')>0?[26,25]:[46,35]));
          }
        };
        window._nextShotOrder??=0;
        while(gameSec<untilSec-1e-8&&!over){
          step(.05);
          if(gameSec>=window._nextShotOrder){aiOrder(gameSec);window._nextShotOrder=gameSec+4;}
        }
      };
    });

    // 3. 中盤前線（160秒: キラン・ブルガン・ワフラ周辺の交戦）
    await page.evaluate(()=>window._shotAdvance(160));
    await cameraAt(40,37,135,[0,1,.8]);
    await shoot('03-frontline.png');

    // 4. 終盤W.A.S.投入（320秒: W.A.S.南下と防衛線縮小）
    await page.evaluate(()=>window._shotAdvance(320));
    const wasFocus=await page.evaluate(()=>{
      const w=fleets.find(f=>f.team===1&&f.groundKind==='was'&&f.alive);
      if(!w)return [42,48];
      return [Math.max(30,Math.min(54,(groundMapX(w.pos.x)+38)/2)),Math.max(36,Math.min(58,(groundMapY(w.pos.z)+55)/2))];
    });
    await cameraAt(wasFocus[0],wasFocus[1],125,[0,1,.78]);
    await shoot('04-was-climax.png');

    // 2. 撤退船団とシュアイバ港クローズアップ（390秒ごろ、外港へ迫る5隻と港湾A）
    await page.evaluate(()=>window._shotAdvance(395));
    const convoyCenter=await page.evaluate(()=>{
      const c=fleets.filter(f=>f.groundConvoy&&f.alive);
      if(!c.length)return [46,59];
      const mx=c.reduce((s,f)=>s+groundMapX(f.pos.x),0)/c.length;
      const my=c.reduce((s,f)=>s+groundMapY(f.pos.z),0)/c.length;
      return [(mx+36)/2,(my+62)/2];
    });
    await cameraAt(convoyCenter[0],convoyCenter[1],95,[0.3,0.9,0.75]);
    await shoot('02-convoy-port.png');

    if(errors.length)throw new Error(errors.join('\n'));
    console.log('4枚撮影完了:',['01-overview.png','02-convoy-port.png','03-frontline.png','04-was-climax.png'].join(', '));
  }finally{
    await browser.close();
  }
})();
