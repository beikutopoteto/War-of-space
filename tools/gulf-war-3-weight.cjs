// tools/ground-weight.cjs --gulf [--profile] [--shots] [--dpr=1] [--at=200]
const {openGame}=require('./browser.cjs');

async function gulfWeight(args){
  const value=(key,fallback)=>Number(args.find(a=>a.startsWith('--'+key+'='))?.split('=')[1]??fallback);
  const dpr=value('dpr',1), at=value('at',200);
  const sourceDir=args.find(a=>a.startsWith('--before='))?.slice('--before='.length);
  const {browser,page,errors}=await openGame({width:1600,height:900},{gpu:!args.includes('--sw'),scale:dpr,sourceDir});
  try{
    const cdp=await page.context().newCDPSession(page);
    const setup=await page.evaluate(async at=>{
      // Drive exactly one frame loop manually at known times, independently of browser scheduling.
      const request=requestAnimationFrame.bind(window);
      window.requestAnimationFrame=cb=>cb===frame?0:request(cb);
      await new Promise(request);
      let rng=1;
      Math.random=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
      autoMode=false;WOS.start({op:'gulfWar3'});
      if(talking)endTalk();
      setSpeed(0);endDeploy();camAnim=null;
      const unit=fleets.find(f=>f.name.startsWith('第1 強化歩兵'));
      let ordered=false;
      while(gameSec<at&&!over){
        if(!ordered&&gameSec>=120){order(unit,{type:'move',dest:groundPoint(70,31.5)});ordered=true;}
        step(.05);
      }
      const gl=renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
      return {at:gameSec,interpolation:typeof groundSaveDrawStep==='function',gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null,
        drawingBuffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],pixelRatio:renderer.getPixelRatio()};
    },at);
    if(sourceDir&&setup.interpolation)throw new Error('変更前の JS を読み込めませんでした');
    const isolated=await page.evaluate(()=>{
      const gl=renderer.getContext();
      const original={auto:sun.shadow.autoUpdate,enabled:renderer.shadowMap.enabled,info:renderer.info.autoReset};
      const compare=()=>{
        const rows={redraw:[],cached:[],off:[]},stats={};
        for(let i=0;i<18;i++)for(const mode of Object.keys(rows)){
          renderer.shadowMap.enabled=mode!=='off';sun.shadow.autoUpdate=mode==='redraw';
          renderer.info.reset();
          const t=performance.now();renderer.render(scene,camera);gl.finish();
          if(i>=3)rows[mode].push(performance.now()-t);
          stats[mode]={...renderer.info.render};
        }
        const pixels=()=>{
          renderer.render(scene,camera);
          const data=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
          gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,data);
          return data;
        };
        renderer.shadowMap.enabled=true;sun.shadow.autoUpdate=true;const reference=pixels();
        sun.shadow.autoUpdate=false;const cached=pixels();
        const samePixels=reference.every((value,i)=>value===cached[i]);
        const median=Object.fromEntries(Object.entries(rows).map(([k,list])=>[k,+list.sort((a,b)=>a-b)[Math.floor(list.length/2)].toFixed(2)]));
        return {median,stats,samePixels};
      };
      function gpuData(){
        const attributes=new Set(),textures=new Set([scene.background]);
        scene.traverse(o=>{
          if(o.geometry){
            if(o.geometry.index)attributes.add(o.geometry.index);
            for(const attribute of Object.values(o.geometry.attributes))attributes.add(attribute.data??attribute);
          }
          if(o.instanceMatrix)attributes.add(o.instanceMatrix);
          if(o.instanceColor)attributes.add(o.instanceColor);
          if(o.material){
            for(const value of Object.values(o.material))if(value?.isTexture)textures.add(value);
            for(const uniform of Object.values(o.material.uniforms??{}))if(uniform.value?.isTexture)textures.add(uniform.value);
          }
        });
        let bufferBytes=0,textureBytes=0;
        for(const attribute of attributes)bufferBytes+=attribute.array.byteLength;
        for(const tex of textures)if(tex?.image&&renderer.properties.get(tex).__webglTexture){
          const {width,height}=tex.image;
          textureBytes+=width*height*4*(tex.generateMipmaps?4/3:1);
        }
        const samples=Math.max(1,gl.getParameter(gl.SAMPLES));
        const frameBufferBytes=gl.drawingBufferWidth*gl.drawingBufferHeight*(samples*8+4);
        const shadowBufferBytes=sun.shadow.map?sun.shadow.map.width*sun.shadow.map.height*8:0;
        return {bufferBytes,textureBytes:Math.round(textureBytes),frameBufferBytes,shadowBufferBytes,samples};
      }
      try{
        renderer.info.autoReset=false;
        groundWithVisualRandom(()=>groundDraw());
        const wide=compare();
        const buffers=gpuData();
        const f=fleets.find(f=>f.name.startsWith('第1 強化歩兵'));
        const cam=camera.position.clone(),target=controls.target.clone();
        controls.target.copy(f.pos);camera.position.copy(f.pos).add(new THREE.Vector3(0,22,18));controls.update();
        const close=compare();
        controls.target.copy(target);camera.position.copy(cam);controls.update();
        return {wide,close,buffers};
      }finally{
        sun.shadow.autoUpdate=original.auto;renderer.shadowMap.enabled=original.enabled;renderer.info.autoReset=original.info;
      }
    });
    const smooth=await page.evaluate(()=>{
      const unit=fleets.find(f=>f.name.startsWith('第1 強化歩兵'));
      if(gameSec<120)order(unit,{type:'move',dest:groundPoint(70,31.5)});
      const point=new THREE.Vector3(),body=unit.groundModel.userData.formation.bodies[0],result={};
      for(const rate of [1,2,4]){
        setSpeed(rate);const samples=[];
        for(let i=0;i<12;i++){
          const now=last+1000/60;drawProbe(now);
          body.getWorldPosition(point);
          if(i>=3)samples.push({sec:+gameSec.toFixed(4),x:+point.x.toFixed(7),z:+point.z.toFixed(7)});
        }
        result[rate]=samples;
      }
      setSpeed(0);return result;
      function drawProbe(now){
        // The motion probe tests interpolation without applying load-dependent time drops.
        advanceGroundFrame((now-last)/1000,Infinity);
        last=now;groundWithVisualRandom(()=>drawFrame(now,1/60,1/60,0));
      }
    });
    const metrics=await page.evaluate(()=>{
      const gl=renderer.getContext(), median=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)];
      const sample=(shadow, mode='normal')=>{
        renderer.shadowMap.enabled=shadow;
        // Skip only the shadow pass, leaving its texture and lighting in the color pass.
        if(mode==='cached')renderer.shadowMap.autoUpdate=false;
        const orig={groundStep,groundDraw,advanceGroundFrame,updateFleetLabel,groundHud,render:renderer.render};
        let current;
        groundStep=function(dt){const t=performance.now();orig.groundStep(dt);current.step+=performance.now()-t;current.steps++;};
        groundDraw=function(...args){const t=performance.now();orig.groundDraw(...args);current.draw+=performance.now()-t;};
        updateFleetLabel=function(...args){const t=performance.now();orig.updateFleetLabel(...args);current.labels+=performance.now()-t;};
        groundHud=function(){const t=performance.now();orig.groundHud();current.hud+=performance.now()-t;};
        advanceGroundFrame=function(elapsed){const t=performance.now();const advanced=orig.advanceGroundFrame(elapsed);current.advance+=performance.now()-t;return advanced;};
        renderer.render=function(...args){const t=performance.now();orig.render.apply(this,args);gl.finish();current.render+=performance.now()-t;};
        try{
          const rows=[];
          let end=performance.now();
          setSpeed(mode==='fast'?8:1);
          const startSec=gameSec;
          let wall=0;
          for(let i=0;i<66;i++){
            const start=performance.now(),elapsed=Math.max(1000/60,start-end);end=start;
            current={step:0,steps:0,draw:0,render:0,advance:0,labels:0,hud:0};
            const t=performance.now();
            frame(last+elapsed);
            current.frame=performance.now()-t;
            if(i>=6)rows.push(current);
            wall+=elapsed;
          }
          const sum=key=>rows.reduce((s,r)=>s+r[key],0),avg=key=>+(sum(key)/rows.length).toFixed(2);
          const render={...renderer.info.render},memory={...renderer.info.memory};
          return {stepMs:+(sum('step')/sum('steps')).toFixed(2),stepFrameMs:avg('step'),advanceMs:avg('advance'),drawMs:avg('draw'),
            rendererMs:avg('render'),labelsMs:avg('labels'),hudMs:avg('hud'),otherMs:+((sum('frame')-sum('advance')-sum('draw')-sum('render'))/rows.length).toFixed(2),
            frameMs:avg('frame'),medianMs:+median(rows.map(r=>r.frame)).toFixed(2),effective:+((gameSec-startSec)/groundRuleSet().movement.timeScale/(wall/1000)).toFixed(2),
            calls:render.calls,triangles:render.triangles,geometries:memory.geometries,textures:memory.textures};
        }finally{
          groundStep=orig.groundStep;groundDraw=orig.groundDraw;advanceGroundFrame=orig.advanceGroundFrame;renderer.render=orig.render;updateFleetLabel=orig.updateFleetLabel;groundHud=orig.groundHud;
          renderer.shadowMap.autoUpdate=true;renderer.shadowMap.enabled=true;setSpeed(0);
        }
      };
      return {normal:sample(true),fast:sample(true,'fast')};
    });
    const heap=await cdp.send('Runtime.getHeapUsage');
    await cdp.send('HeapProfiler.collectGarbage');
    const retained=await cdp.send('Runtime.getHeapUsage');
    let profile=null;
    if(args.includes('--profile')){
      await cdp.send('Profiler.enable');
      await cdp.send('Profiler.start');
      await cdp.send('HeapProfiler.startSampling',{samplingInterval:4096,includeObjectsCollectedByMajorGC:true,includeObjectsCollectedByMinorGC:true});
      await page.evaluate(()=>{
        for(let i=0;i<240&&!over;i++){
          step(.05);
          if(i%3===0)groundWithVisualRandom(()=>groundDraw(1/60));
        }
      });
      const {profile:allocation}=await cdp.send('HeapProfiler.stopSampling');
      const {profile:cpu}=await cdp.send('Profiler.stop');
      const allocated={};
      const visit=node=>{
        const name=node.callFrame.functionName||'(anonymous)';
        allocated[name]=(allocated[name]||0)+node.selfSize;
        node.children.forEach(visit);
      };
      visit(allocation.head);
      const nodes=new Map(cpu.nodes.map(n=>[n.id,n])),parent=new Map(),times={};
      for(const n of cpu.nodes)for(const child of n.children||[])parent.set(child,n.id);
      for(const [i,sample] of cpu.samples.entries()){
        const stack=new Set();
        for(let node=sample;node;node=parent.get(node))stack.add(nodes.get(node).callFrame.functionName||'(anonymous)');
        for(const name of stack)times[name]=(times[name]||0)+cpu.timeDeltas[i]/1000;
      }
      const top=values=>Object.entries(values).sort((a,b)=>b[1]-a[1]).slice(0,24).map(([k,v])=>[k,Math.round(v)]);
      profile={allocationBytes:top(allocated),cpuMs:top(times),selectedMs:Object.fromEntries([
        'groundStep','groundUpdateSight','groundDirectTarget','groundSupplyBefore','groundSupplyAfter','groundMoraleHit','groundPath',
        'npcGroundStep','groundBodyTrack','groundBodyFire','groundStrikeStep','groundFxDraw','groundHud','groundCaptureDraw','(garbage collector)'
      ].map(name=>[name,Math.round(times[name]||0)]))};
    }
    if(args.includes('--shots')){
      await page.evaluate(()=>{
        const f=fleets.find(f=>f.name.startsWith('第1 強化歩兵'));
        select(f);
        camAnim=null;controls.target.copy(f.pos);camera.position.copy(f.pos).add(new THREE.Vector3(0,22,18));controls.update();setSpeed(1);
        for(let i=0;i<6;i++)frame(last+1000/60);
      });
      await require('node:fs/promises').mkdir('.shots/ground-speed-round3',{recursive:true});
      await page.screenshot({path:'.shots/ground-speed-round3/gulf-interpolation.png'});
    }
    if(errors.length)throw new Error(errors.join('\n'));
    return {setup,smooth,metrics,isolated,heap,retained,profile};
  }finally{await browser.close();}
}
module.exports={gulfWeight};
