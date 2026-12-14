// node tools/maps/batch7-urban-paving.cjs [回数]  比較元は 2a800dd。
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const out='.shots/batch7-urban-paving',base=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'wos-batch7-'));
const save=(name,url)=>fs.writeFileSync(out+'/'+name+'.png',Buffer.from(url.split(',')[1],'base64'));

async function capture({view:[,x,y,w,angle],photo}){
  const target=groundPoint(x,y),cam=camera.clone(),a=angle*Math.PI/180;
  target.y=modelSurface(x,y)*GROUND_SCALE;
  const dist=w*GROUND_SCALE/(2*cam.aspect*Math.tan(cam.getEffectiveFOV()*Math.PI/360));
  cam.position.copy(target).addScaledVector(new THREE.Vector3(0,Math.sin(a),Math.cos(a)),dist);
  cam.lookAt(target);cam.updateMatrixWorld();
  for(let i=0;i<2;i++)await new Promise(requestAnimationFrame);
  groundLodRender(scene,cam);
  const {calls,triangles}=renderer.info.render;
  return {calls,triangles,png:photo?renderer.domElement.toDataURL():null};
}

function checkOverlaps(){
  const overlap=(p,q)=>{for(const ax of [p.u,p.v,q.u,q.v]){const dist=Math.abs((q.x-p.x)*ax[0]+(q.y-p.y)*ax[1]);const rp=p.hw*Math.abs(p.u[0]*ax[0]+p.u[1]*ax[1])+p.hd*Math.abs(p.v[0]*ax[0]+p.v[1]*ax[1]);const rq=q.hw*Math.abs(q.u[0]*ax[0]+q.u[1]*ax[1])+q.hd*Math.abs(q.v[0]*ax[0]+q.v[1]*ax[1]);if(dist>rp+rq-1e-4)return false;}return true;};
  const d=groundData(),keys=['obHouseFlat','obBlockFlat','obDome','obOffice','obTowerME','obHQ','obWarehouse','obHangar','obTanks','obRadar','obDepot','obContainers','obCourtyardHouse','obCourtyardVilla','obSchool','obWaterTower','obFactory','obPipeRack'];
  const foot={},heights={};
  for(const k of keys){const g=groundShapeGeo(k);g.computeBoundingBox();const s=g.boundingBox.getSize(new THREE.Vector3());foot[k]=[s.x,s.z];heights[k]=s.y;g.dispose();}
  const layouts=groundPlanTowns(d,foot,heights);
  let towns=0,buildings=0,overlaps=0;
  const byLayout={};
  for(const [spec,t] of layouts){
    towns++;
    const kind=spec.layout||(spec.clip?'grid':'auto');
    byLayout[kind]=(byLayout[kind]||0)+1;
    const bs=t.buildings.map(p=>p.b);
    buildings+=bs.length;
    for(let i=0;i<bs.length;i++)for(let j=i+1;j<bs.length;j++){
      if(Math.hypot(bs[i].x-bs[j].x,bs[i].y-bs[j].y)>.5)continue;
      if(overlap(bs[i],bs[j]))overlaps++;
    }
  }
  return {towns,buildings,overlaps,byLayout};
}

async function combine({sources}){
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  canvas.width=3200;canvas.height=900;
  for(const [i,url] of sources.entries()){
    const img=new Image();img.src=url;await img.decode();
    ctx.drawImage(img,i*1600,0);
  }
  return canvas.toDataURL();
}

async function run(){
  fs.mkdirSync(out,{recursive:true});
  execFileSync('tar',['-xf','-','-C',base],{input:execFileSync('git',['archive','2a800dd'],{maxBuffer:256*1024*1024})});
  fs.symlinkSync(path.resolve('node_modules'),base+'/node_modules');
  const stats=[],runs=Number(process.argv[2]||3);
  const bagViews=[
    ['baghdad-grid',45.12,40.0,1.65,42],
    ['baghdad-organic',42.4,41.6,1.8,42]
  ];
  let bkViews=null;

  for(let i=0;i<runs;i++)for(const phase of ['before','after']){
    const {openBoard,installSurface,measureModels}=require(phase==='before'?base+'/tools/maps/model-check.cjs':'./model-check.cjs');
    const {page,browser,result,errors}=await openBoard('baghdad',{gpu:true});
    const sample={phase,board:'baghdad',...result,errors,views:{}};
    try{
      await page.evaluate(installSurface);
      await page.evaluate(()=>{
        groundBoard.traverse(o=>{if(o.material?.map===groundFog.texture)o.visible=false;});
        if(groundTerritory?.mesh)groundTerritory.mesh.visible=false;
      });
      for(const view of bagViews){
        const r=await page.evaluate(capture,{view,photo:i===0});
        sample.views[view[0]]={calls:r.calls,triangles:r.triangles};
        if(r.png)save(phase+'-'+view[0],r.png);
      }
      if(i===0){
        const g=await page.evaluate(measureModels,{kind:'buildings'});
        sample.ground={count:g.count,floating:g.floating,maxGapM:g.maxGapM};
        sample.overlaps=await page.evaluate(checkOverlaps);
      }
    }finally{await browser.close();}
    stats.push(sample);
    console.log(JSON.stringify(sample));
  }

  for(const phase of ['before','after']){
    const {openBoard,installSurface}=require(phase==='before'?base+'/tools/maps/model-check.cjs':'./model-check.cjs');
    const {page,browser,result,errors}=await openBoard('baikonur2',{gpu:true});
    const sample={phase,board:'baikonur2',...result,errors,views:{}};
    try{
      await page.evaluate(installSurface);
      await page.evaluate(()=>{
        groundBoard.traverse(o=>{if(o.material?.map===groundFog.texture)o.visible=false;});
        if(groundTerritory?.mesh)groundTerritory.mesh.visible=false;
      });
      if(!bkViews){
        bkViews=await page.evaluate(()=>{
          const d=groundData();
          const rad=d.objects.settlements.find(s=>s.layout==='radial'||(s.tier??1)>=2)||d.objects.settlements[0];
          const org=d.objects.settlements.find(s=>s.layout==='organic')||d.objects.settlements[1]||rad;
          const siteOf=s=>d.sites.find(v=>v.id===s.site)||{x:s.x||d.meta.widthKm/2,y:s.y||d.meta.heightKm/2};
          const pr=siteOf(rad),po=siteOf(org);
          return [
            ['baikonur-radial',pr.x,pr.y,2.0,42],
            ['baikonur-organic',po.x,po.y,1.8,42]
          ];
        });
      }
      for(const view of bkViews){
        const r=await page.evaluate(capture,{view,photo:true});
        sample.views[view[0]]={calls:r.calls,triangles:r.triangles};
        if(r.png)save(phase+'-'+view[0],r.png);
      }
      sample.overlaps=await page.evaluate(checkOverlaps);
    }finally{await browser.close();}
    stats.push(sample);
    console.log(JSON.stringify(sample));
  }

  const {openBoard}=require('./model-check.cjs');
  const {page,browser}=await openBoard('baghdad',{gpu:true});
  try{
    const load=n=>'data:image/png;base64,'+fs.readFileSync(out+'/'+n+'.png').toString('base64');
    for(const v of [...bagViews,...bkViews]){
      save('compare-'+v[0],await page.evaluate(combine,{sources:[load('before-'+v[0]),load('after-'+v[0])]}));
    }
  }finally{await browser.close();}
  fs.writeFileSync(out+'/stats.json',JSON.stringify(stats,null,2));
  fs.rmSync(base,{recursive:true,force:true});
}
run().catch(e=>{console.error(e);process.exit(1);});
