const path=require('path');
const {openGame,ROOT}=require('../browser.cjs');

async function openBoard(ground, {gpu=false, sample}={}) {
  const { browser, page, errors } = await openGame({ width: 1600, height: 900 }, { gpu });
  try {
    if (!await page.evaluate(id=>id in WOS_TERRAIN,ground))
      await page.addScriptTag({path:path.join(ROOT,'data/terrain',ground+'.js')});
    const result = await page.evaluate(({ground,sample}) => {
      const d = WOS_TERRAIN[ground];
      if(sample) d.sites=sample.sites;
      const {widthKm:w,heightKm:h}=d.meta;
      // 作戦未登録の盤でも撮影できるよう、写真専用の仮拠点を置く。
      if (!d.sites.length) d.sites.push(
        {id:'A',name:'仮・撮影用',x:w/2,y:h*.2,radiusKm:3,owner:'blue',role:'本営'},
        {id:'B',name:'仮・撮影用',x:w/2,y:h*.9,radiusKm:3,owner:'orange',role:'本営'});
      const [a, b] = d.sites;
      const unit = (name, kind, at) => ({ name, kind, at, band: 'ground' });
      WOS_DATA.operations.push({
        id: 'terrainShot', hidden: true, debug: true, ground, forces: 'fixed', name: '地形の写真（仮）', summary: '', brief: '',
        date: 'A.E. 45.10.03', start: '14:00', scale: 'S', phase: '地形', view: { targetKm: [w/2, h/2], dist: 260, dir: [0, 1, 1], max: 400 },
        groundHQ: sample?.groundHQ??{ 0: a.id, 1: b.id }, groundSites: sample?.groundSites??[{ site: a.id, owner: 0 }, { site: b.id, owner: 1 }],
        quick: [unit('第1 強化歩兵中隊', 'infantry', [a.x + 1, a.y])], enemies: [unit('仮想敵 歩兵中隊', 'infantry', [b.x + 1, b.y])],
        win: { type: 'ground', text: '—' }, result: { win: '', lose: '', winLog: ['', ''], loseLog: ['', ''] },
        // 爆破できる橋（B・B2・D）は作戦データの橋として置く（地形の objects.opBridgeSites から）。
        groundBridges: (d.objects.opBridgeSites || []).map(s => ({ id: s.id, at: s.at, label: s.name }))
      });
      const t0 = performance.now();
      WOS.start({ op: 'terrainShot' });
      const startMs = performance.now() - t0;
      if (typeof talking !== 'undefined' && talking) endTalk();
      setSpeed(0);
      if (typeof deploying !== 'undefined' && deploying) endDeploy();
      select(null);
      return { startMs: Math.round(startMs) };
    }, {ground,sample});
    return { browser, page, errors, result };
  } catch(e){await browser.close();throw e;}
}

// page.evaluate(installSurface) の後、盤内 km の座標で window.modelSurface(x,y) を使う。
function installSurface(){
  const land=groundBoard.children.filter(m=>m.isMesh && m.renderOrder===-3 && !m.isInstancedMesh);
  if(land.length!==1) throw Error('地面の網を特定できない');
  const p=land[0].geometry.attributes.position;
  const {widthKm:w,heightKm:h,mesh,light}=groundDimensions();
  const nx=Math.ceil(mesh.segmentsX/(light?2:1)), nz=Math.ceil(mesh.segmentsZ/(light?2:1));
  // terrain.js の先頭タイル。川・池の水面も同じ三角網。勢力圏などの重ね描きは参照しない。
  window.modelSurface=(x,y)=>{
    if(!(x>=0&&x<=w&&y>=0&&y<=h)) throw Error('盤外 '+[x,y]);
    const fx=x/w*nx,fz=(1-y/h)*nz,c=Math.min(nx-1,Math.floor(fx)),r=Math.min(nz-1,Math.floor(fz));
    const i=r*(nx+1)+c,u=fx-c,v=fz-r;
    const a=p.getY(i),b=p.getY(i+1),d=p.getY(i+nx+1),e=p.getY(i+nx+2);
    return u+v<=1?a+(b-a)*u+(d-a)*v:e+(d-e)*(1-u)+(b-e)*(1-v);
  };
  window.modelGapM=(x,y,bottomKm)=>1000*(bottomKm-window.modelSurface(x,y));
}

// 1模型（結合済みなら1メッシュ）ごとに、地面に最も近い下端の頂点を調べる。
function measureModels({kind,site}){
  groundBoard.updateMatrixWorld(true);
  const inverse=groundBoard.matrixWorld.clone().invert(),v=new THREE.Vector3(),instance=new THREE.Matrix4();
  const rows=[];
  groundBoard.traverse(m=>{
    if(!m.isMesh||m.userData.groundObject!==kind||site&&m.userData.settlement!==site) return;
    const pos=m.geometry.attributes.position;
    for(let j=0;j<(m.isInstancedMesh?m.count:1);j++){
      const matrix=inverse.clone().multiply(m.matrixWorld);
      if(m.isInstancedMesh){m.getMatrixAt(j,instance);matrix.multiply(instance);}
      let gapM=Infinity,at;
      for(let i=0;i<pos.count;i++){
        v.fromBufferAttribute(pos,i).applyMatrix4(matrix);
        const x=v.x+groundDimensions().halfWidthKm,y=groundDimensions().halfHeightKm-v.z;
        const gap=window.modelGapM(x,y,v.y);
        if(gap<gapM){gapM=gap;at=[x,y];}
      }
      if(!Number.isFinite(gapM)) throw Error('下端なし');
      rows.push({id:m.userData.ruinId||m.userData.settlement,kind:m.userData.ruinKind||kind,mesh:m.id,j,at,gapM});
    }
  });
  if(!rows.length) throw Error('対象模型なし '+kind);
  return {count:rows.length,floating:rows.filter(r=>r.gapM>0).length,maxGapM:Math.max(...rows.map(r=>r.gapM)),rows};
}

async function shoot(page,out,x,y){
  const fs=require('fs'), path=require('path');
  const views=[];
  for(const [name,widthKm,angle] of [['near',1,45],['far',8,60],['low',1,12]]){
    const png=await page.evaluate(async({x,y,widthKm,angle})=>{
      const wait=()=>new Promise(r=>requestAnimationFrame(r));
      const target=groundPoint(x,y);
      target.y=window.modelSurface(x,y)*GROUND_SCALE;
      const cam=camera.clone(),a=angle*Math.PI/180;
      const dist=widthKm*GROUND_SCALE/(2*cam.aspect*Math.tan(cam.getEffectiveFOV()*Math.PI/360));
      cam.position.copy(target).addScaledVector(new THREE.Vector3(0,Math.sin(a),Math.cos(a)),dist);
      cam.lookAt(target);cam.updateMatrixWorld();
      await wait();await wait();
      const film=groundTerritory?.mesh,visible=film?.visible;
      try{
        if(film) film.visible=false;
        // この1枚だけ後処理（被写界深度）を通さず、描画バッファを直接保存。
        groundLodRender(scene,cam);
        return renderer.domElement.toDataURL();
      }finally{if(film) film.visible=visible;}
    },{x,y,widthKm,angle});
    fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(png.split(',')[1],'base64'));
    views.push({name,x,y,widthKm,angle});
  }
  return views;
}
module.exports={openBoard,installSurface,measureModels,shoot};
if(require.main===module) (async()=>{
  const fs=require('fs');
  const [id,x,y,kind,site]=process.argv.slice(2);
  const out=path.resolve('.shots/procedure',id);
  fs.mkdirSync(out,{recursive:true});
  const {page,browser,errors}=await openBoard(id);
  try{
    await page.evaluate(installSurface);
    const result=await page.evaluate(measureModels,{kind,site});
    result.views=await shoot(page,out,+x,+y);
    if(errors.length) throw Error(errors.join('\n'));
    fs.writeFileSync(path.join(out,'models.json'),JSON.stringify(result,null,2));
    console.log(id,result.count,result.floating,result.maxGapM);
    if(result.floating) process.exitCode=1;
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
