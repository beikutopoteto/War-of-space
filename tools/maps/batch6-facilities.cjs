// node tools/maps/batch6-facilities.cjs [回数]  比較元は 14bbb67。
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const out='.shots/batch6-facilities',base=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'wos-batch6-'));
const milKeys=['obHQ','obRadar','obDepot','obHangar','obControl'];
const infraKeys=['obTanks','obCrane','obContainers','obWaterTower'];
const allKeys=[...milKeys,...infraKeys];
const save=(name,url)=>fs.writeFileSync(out+'/'+name+'.png',Buffer.from(url.split(',')[1],'base64'));

async function capture({view:[,x,y,w,angle],photo}){
  const target=groundPoint(x,y),cam=camera.clone(),a=angle*Math.PI/180;
  const d=groundData();
  target.y=(x>=0&&x<=d.meta.widthKm&&y>=0&&y<=d.meta.heightKm)?modelSurface(x,y)*GROUND_SCALE:0;
  const dist=w*GROUND_SCALE/(2*cam.aspect*Math.tan(cam.getEffectiveFOV()*Math.PI/360));
  cam.position.copy(target).addScaledVector(new THREE.Vector3(0,Math.sin(a),Math.cos(a)),dist);
  cam.lookAt(target);cam.updateMatrixWorld();
  for(let i=0;i<2;i++)await new Promise(requestAnimationFrame);
  groundLodRender(scene,cam);
  const {calls,triangles}=renderer.info.render;
  return {calls,triangles,png:photo?renderer.domElement.toDataURL():null};
}

async function studio({key}){
  const world=new THREE.Scene();
  world.background=new THREE.Color(0x26323e);
  const sun=new THREE.DirectionalLight(0xffefd9,.88);
  sun.position.set(-4,7,3);world.add(sun,new THREE.HemisphereLight(0xe6f2ff,0xa49785,.78));
  const mat=new THREE.MeshLambertMaterial({color:0xd6d3c9,vertexColors:true});
  const g=groundShapeGeo(key);g.computeBoundingBox();
  const b=g.boundingBox,s=b.getSize(new THREE.Vector3()),c=b.getCenter(new THREE.Vector3());
  const m=new THREE.Mesh(g,mat);world.add(m);
  const span=Math.max(s.x,s.y,s.z)*1.55;
  const cam=new THREE.OrthographicCamera(-span*8/9,span*8/9,span/2,-span/2,.1,100);
  cam.position.set(.58,.46,1).normalize().multiplyScalar(10).add(c);
  cam.lookAt(c);cam.updateMatrixWorld();
  await new Promise(requestAnimationFrame);
  groundLodRender(world,cam);
  return renderer.domElement.toDataURL();
}

async function combine({sources,labels}){
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d'),sheet=!!labels;
  canvas.width=sheet?1800:3200;canvas.height=sheet?Math.ceil(labels.length/2)*524:900;
  ctx.fillStyle='#18222c';ctx.fillRect(0,0,canvas.width,canvas.height);
  for(const [i,url] of sources.entries()){
    const img=new Image();img.src=url;await img.decode();
    if(!sheet){ctx.drawImage(img,i*1600,0);continue;}
    const x=(i%4)*450,y=Math.floor(i/4)*524;
    ctx.drawImage(img,350,0,900,900,x+2,y+62,446,446);
    ctx.font='bold 24px sans-serif';ctx.fillStyle=i%2?'#8ce1c3':'#b8c4d1';
    ctx.fillText(labels[i>>1]+'  /  '+(i%2?'AFTER':'BEFORE'),x+21,y+40);
  }
  return canvas.toDataURL();
}

async function run(){
  fs.mkdirSync(out,{recursive:true});
  execFileSync('tar',['-xf','-','-C',base],{input:execFileSync('git',['archive','14bbb67'],{maxBuffer:256*1024*1024})});
  fs.symlinkSync(path.resolve('node_modules'),base+'/node_modules');
  const stats=[];
  const runs=Number(process.argv[2]||3);
  let bagViews=null;

  for(let i=0;i<runs;i++)for(const phase of ['before','after']){
    const {openBoard,installSurface,measureModels}=require(phase==='before'?base+'/tools/maps/model-check.cjs':'./model-check.cjs');
    const {page,browser,result,errors}=await openBoard('baghdad',{gpu:true});
    const sample={phase,board:'baghdad',...result,errors,views:{}};
    try{
      page.on('console',m=>{if(m.type()==='error'&&/WebGL|Shader/.test(m.text()))errors.push(m.text());});
      await page.evaluate(installSurface);
      await page.evaluate(()=>{
        groundBoard.traverse(o=>{if(o.material?.map===groundFog.texture)o.visible=false;});
        if(groundTerritory?.mesh)groundTerritory.mesh.visible=false;
      });
      if(!bagViews){
        bagViews=await page.evaluate(()=>{
          const af=groundData().display.airfields?.[0]?.buildings||[];
          const sh=af.find(b=>b.shape==='shelter')||af[0];
          const tw=af.find(b=>b.shape==='tower')||sh;
          return [
            ['airfield-shelter',sh.at[0],sh.at[1],1.3,35],
            ['airfield-tower',tw.at[0],tw.at[1],1.2,32],
            ['baghdad-industry',45.5,40.0,3.2,40]
          ];
        });
      }
      for(const view of bagViews){
        const r=await page.evaluate(capture,{view,photo:i===0});
        sample.views[view[0]]={calls:r.calls,triangles:r.triangles};
        if(r.png)save(phase+'-'+view[0],r.png);
      }
      if(i===0){
        const g=await page.evaluate(measureModels,{kind:'buildings'});
        sample.ground={count:g.count,floating:g.floating,maxGapM:g.maxGapM};
        const afg=await page.evaluate(measureModels,{kind:'airfieldBuildings'});
        sample.airfieldGround={count:afg.count,floating:afg.floating,maxGapM:afg.maxGapM};
        for(const key of allKeys)save(phase+'-'+key,await page.evaluate(studio,{key}));
      }
    }finally{await browser.close();}
    stats.push(sample);
    console.log(JSON.stringify(sample));
  }

  // Kuwait South: port cranes/containers + sceneryHouses
  let kwViews=null;
  for(const phase of ['before','after']){
    const {openBoard,installSurface}=require(phase==='before'?base+'/tools/maps/model-check.cjs':'./model-check.cjs');
    const {page,browser,result,errors}=await openBoard('kuwaitSouth',{gpu:true});
    const sample={phase,board:'kuwaitSouth',...result,errors,views:{}};
    try{
      await page.evaluate(installSurface);
      await page.evaluate(()=>{
        groundBoard.traverse(o=>{if(o.material?.map===groundFog.texture)o.visible=false;});
        if(groundTerritory?.mesh)groundTerritory.mesh.visible=false;
      });
      if(!kwViews){
        kwViews=await page.evaluate(()=>{
          const d=groundData();
          const h=d.scenery?.harbor?.origin||[73.5,24.5];
          const st=d.scenery?.settlements?.[0]||{x:60,y:40};
          return [
            ['kuwait-port',h[0],h[1],2.2,36],
            ['kuwait-scenery',st.x,st.y,2.0,36]
          ];
        });
      }
      for(const view of kwViews){
        const r=await page.evaluate(capture,{view,photo:true});
        sample.views[view[0]]={calls:r.calls,triangles:r.triangles};
        if(r.png)save(phase+'-'+view[0],r.png);
      }
    }finally{await browser.close();}
    stats.push(sample);
    console.log(JSON.stringify(sample));
  }

  // Combine images
  const {openBoard}=require('./model-check.cjs');
  const {page,browser}=await openBoard('baghdad',{gpu:true});
  try{
    const load=name=>'data:image/png;base64,'+fs.readFileSync(out+'/'+name+'.png').toString('base64');
    for(const [name,list] of [['sheet-mil',milKeys],['sheet-infra',infraKeys]]){
      const sources=list.flatMap(k=>[load('before-'+k),load('after-'+k)]);
      save(name,await page.evaluate(combine,{sources,labels:list}));
    }
    for(const v of [...bagViews,...kwViews]){
      save('compare-'+v[0],await page.evaluate(combine,{sources:[load('before-'+v[0]),load('after-'+v[0])]}));
    }
  }finally{await browser.close();}
  fs.writeFileSync(out+'/stats.json',JSON.stringify(stats,null,2));
  fs.rmSync(base,{recursive:true,force:true});
}
run().catch(e=>{console.error(e);process.exit(1);});
