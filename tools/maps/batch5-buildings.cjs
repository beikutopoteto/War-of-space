// node tools/maps/batch5-buildings.cjs [回数]  比較元は c36e929。撮影だけなら1回。
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const out='.shots/batch5-buildings',base=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'wos-batch5-'));
const keys='obShop obApart obFarmCN obShed obOffice obTowerME obTower obTowerTwin obSuper obArco obMega obSuperRuin obMegaRuin obArcoRuin obTwinRuin'.split(' ');
const save=(name,url)=>fs.writeFileSync(out+'/'+name+'.png',Buffer.from(url.split(',')[1],'base64'));
const views=[['center',45.12,40,1.65,42],['low',45.14,40,1.4,18],['far',45.5,40,15,60]];
// 通常盤には対象2種がないので、撮影時のみ中庭住宅の区画内に収める。インスタンスと材質は維持。
function highRiseSample(){
  const counts={};
  for(const cell of groundLod.cells){
    const {near,far}=cell,old=groundLodKeys.get(near.geometry.attributes.position);
    const key=({obCourtyardHouse:'obOffice',obCourtyardVilla:'obTowerME'})[old];
    if(!key)continue;
    counts[key]=(counts[key]||0)+near.count;
    const g=groundShapeGeo(key),size=b=>b.getSize(new THREE.Vector3());
    g.computeBoundingBox();
    const a=size(near.geometry.boundingBox),b=size(g.boundingBox),s=Math.min(a.x/b.x,a.z/b.z);
    g.scale(s,s,s);
    const c=g.attributes.color.array;
    for(let i=0;i<c.length;i++)c[i]=.62+.38*c[i];
    const simple=groundLodGeometry(g);
    const bounds=new THREE.Box3(),matrix=new THREE.Matrix4();
    for(let i=0;i<near.count;i++){
      near.getMatrixAt(i,matrix);
      bounds.union(g.boundingBox.clone().applyMatrix4(matrix));
    }
    const sphere=bounds.getBoundingSphere(new THREE.Sphere());
    for(const [mesh,geo] of [[near,g],[far,simple]]){
      mesh.geometry.attributes=geo.attributes;
      mesh.geometry.boundingSphere=sphere;
      mesh.geometry.boundingBox=geo.boundingBox;
    }
    cell.tall*=b.y*s/a.y;
    cell.center=sphere.center;cell.radius=sphere.radius;
  }
  return counts;
}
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
// 模型と街並みは実盤とは別の比較シーン。同じ照明・画角・縮尺を両版で使う。
async function studio({keys,mode}){
  const world=new THREE.Scene(),single=keys.includes(mode);
  world.background=new THREE.Color(single?0x26323e:0xa5b4bc);
  const sun=new THREE.DirectionalLight(0xffefd9,.88);
  sun.position.set(-4,7,3);world.add(sun,new THREE.HemisphereLight(0xe6f2ff,0xa49785,.78));
  const mat=new THREE.MeshLambertMaterial({color:0xd6d3c9,vertexColors:true});
  function add(g,x,z,y=0){
    const m=new THREE.Mesh(g,mat);m.position.set(x,y,z);world.add(m);
  }
  const draw=(key,x,z)=>add(groundShapeGeo(key),x,z);
  const tile=(w,d,x,z,y,k)=>add(groundJoin([tone(obx(w,.04,d,0,-.04,0),k)]),x,z,y);
  let span,cy,dir;
  if(single){
    draw(mode,0,0);
    const i=keys.indexOf(mode);
    span=[1.41,1.65,1.48,.69,2.25,2.73,3.13,2.82,4.5,3.2,4.55,3.6,4.36,2.9,3.15][i];
    cy=[.29,.57,.17,.12,.88,1.07,1.28,1.12,1.9,1.28,1.9,1.26,1.69,.84,1.04][i];
    dir=[i===10||i===12?-.16:.52,i<4?.64:.39,1];
  }else{
    const east=mode==='east',ruin=mode==='ruins';
    tile(30,25,0,0,-.035,.43);
    for(let row=-2;row<=2;row++)for(let col=-4;col<=4;col++){
      const x=col*1.42,z=row*1.63;
      tile(1.31,1.26,x,z,0,.78);
      if(east&&row===0&&col===1){draw('obShed',x-.29,z+.13);draw('obShed',x+.28,z-.14);}
      else if(!east&&row===0&&Math.abs(col)<=2)draw((ruin?
        ['obTwinRuin','obMegaRuin','obTower','obSuperRuin','obArcoRuin']:
        ['obTowerTwin','obMega','obTower','obSuper','obArco'])[col+2],x,z);
      else draw((east?['obShop','obApart','obFarmCN','obApart']:row<0?['obApart','obTower','obOffice','obTowerME']:['obShop','obHouseFlat','obFarmCN','obBlockFlat'])[(col+row+8)%4],x,z);
    }
    span=east?2.94:5.22;cy=east?.4:1.45;dir=east?[.24,.64,1]:[.22,.39,1];
  }
  const cam=new THREE.OrthographicCamera(-span*8/9,span*8/9,span/2,-span/2,.1,100);
  cam.position.set(...dir).multiplyScalar(10);cam.position.y+=cy;cam.lookAt(0,cy,0);cam.updateMatrixWorld();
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
    if(img.width!==1600||img.height!==900)throw Error('1600x900 required');
    if(!sheet){ctx.drawImage(img,i*1600,0);continue;}
    const x=(i%4)*450,y=Math.floor(i/4)*524;
    ctx.drawImage(img,350,0,900,900,x+2,y+62,446,446);
    ctx.font='bold 24px sans-serif';ctx.fillStyle=i%2?'#8ce1c3':'#b8c4d1';
    ctx.fillText(labels[i>>1]+'    /    '+(i%2?'AFTER':'BEFORE'),x+21,y+40);
  }
  return canvas.toDataURL();
}
async function run(){
  fs.mkdirSync(out,{recursive:true});
  // 比較元のゲームと撮影用の依存ファイルだけを独立した場所に展開する。
  execFileSync('tar',['-xf','-','-C',base],{input:execFileSync('git',['archive','c36e929'],{maxBuffer:256*1024*1024})});
  fs.symlinkSync(path.resolve('node_modules'),base+'/node_modules');
  const stats=[];
  for(let i=0;i<Number(process.argv[2]||3);i++)for(const phase of ['before','after']){
    const {openBoard,installSurface,measureModels}=require(phase==='before'?base+'/tools/maps/model-check.cjs':'./model-check.cjs');
    const {page,browser,result,errors}=await openBoard('baghdad',{gpu:true});
    const sample={phase,...result,errors,views:{}};
    try{
      page.on('console',m=>{if(m.type()==='error'&&/WebGL|Shader/.test(m.text()))errors.push(m.text());});
      await page.evaluate(installSurface);
      sample.gpu=await page.evaluate(()=>{
        groundBoard.traverse(o=>{if(o.material?.map===groundFog.texture)o.visible=false;});
        if(groundTerritory?.mesh)groundTerritory.mesh.visible=false;
        const gl=renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
        return gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      });
      const pair=async(name,models)=>{const sources=(models||[name]).flatMap(k=>['before','after'].map(p=>
        'data:image/png;base64,'+fs.readFileSync(out+'/'+p+'-'+k+'.png','base64')));
        save(name,await page.evaluate(combine,{sources,labels:models}));};
      for(const group of ['actual','sample']){
        if(group==='sample')sample.counts=await page.evaluate(highRiseSample);
        if(!i){
          const {count,floating,maxGapM}=await page.evaluate(measureModels,{kind:'buildings'});
          sample[group+'Ground']={count,floating,maxGapM};
        }
        for(const view of views){
          const name=group+'-'+view[0],{png,...numbers}=await page.evaluate(capture,{view,photo:!i});
          sample.views[name]=numbers;
          if(!i){save(phase+'-'+name,png);if(phase==='after')await pair(name);}
        }
      }
      if(!i){
        for(const mode of [...keys,'east','future','ruins']){
          save(phase+'-'+mode,await page.evaluate(studio,{keys,mode}));
          if(phase==='after'&&!keys.includes(mode))await pair(mode);
        }
        if(phase==='after')for(const [name,start,end] of [['east',0,4],['towers',4,8],['future',8,11],['ruins',11,15]])
          await pair('sheet-'+name,keys.slice(start,end));
      }
      if(errors.length)throw Error(errors.join('\n'));
      stats.push(sample);console.log(sample);
      fs.writeFileSync(out+'/stats.json',JSON.stringify(stats,null,2));
    }finally{await browser.close();}
  }
}
run().finally(()=>fs.rmSync(base,{recursive:true,force:true}));
