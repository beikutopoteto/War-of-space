// node tools/maps/ground-gfx.cjs before | after
const fs=require('node:fs');
const {openBoard,installSurface}=require('./model-check.cjs');
const phase=process.argv[2],out='.shots/ground-gfx';
if(!['before','after'].includes(phase))throw Error('before / after');
const views=[
 ['city',46,40,15,65],['arterial',45.45,39.35,3.6,48],
 ['local',44.7,40.6,1.25,49],['low',45.38,39.06,1.6,14],
 ['suburb',47.92,10,7,48]
];
(async()=>{
 fs.mkdirSync(out,{recursive:true});
 const stats={startMs:[],views:[],errors:[]};
 for(let i=0;i<3;i++){
  const {browser,page,errors,result}=await openBoard('baghdad',{gpu:true});
  try{
   stats.startMs.push(result.startMs);
   if(!i){
    await page.evaluate(installSurface);
    // 撮影専用。視界の霧だけを外し、全視点で同じ照明・地表を比較する。
    await page.evaluate(()=>{
     groundBoard.traverse(o=>{if(o.material?.map===groundFog.texture)o.visible=false;});
    });
    for(const view of views){
     const {png,calls,triangles}=await page.evaluate(async ([,x,y,width,angle])=>{
      const target=groundPoint(x,y),cam=camera.clone(),a=angle*Math.PI/180;
      target.y=modelSurface(x,y)*GROUND_SCALE;
      const dist=width*GROUND_SCALE/(2*cam.aspect*Math.tan(cam.getEffectiveFOV()*Math.PI/360));
      cam.position.copy(target).addScaledVector(new THREE.Vector3(0,Math.sin(a),Math.cos(a)),dist);
      cam.lookAt(target);cam.updateMatrixWorld();
      for(let j=0;j<2;j++)await new Promise(resolve=>requestAnimationFrame(resolve));
      const film=groundTerritory?.mesh,visible=film?.visible;
      try{
       if(film)film.visible=false;
       renderer.render(scene,cam);
       const {calls,triangles}=renderer.info.render;
       return {png:renderer.domElement.toDataURL(),calls,triangles};
      }finally{if(film)film.visible=visible;}
     },view);
     fs.writeFileSync(out+'/'+phase+'-'+view[0]+'.png',Buffer.from(png.split(',')[1],'base64'));
     if(phase==='after'){
      const before=fs.readFileSync(out+'/before-'+view[0]+'.png','base64');
      const pair=await page.evaluate(async sources=>{
       const canvas=document.createElement('canvas');
       canvas.width=3200;canvas.height=900;
       const ctx=canvas.getContext('2d');
       for(const [i,src] of sources.entries()){
        const img=new Image();img.src=src;await img.decode();
        if(img.width!==1600||img.height!==900)throw Error('unexpected size');
        ctx.drawImage(img,i*1600,0);
       }
       return canvas.toDataURL();
      },['data:image/png;base64,'+before,png]);
      fs.writeFileSync(out+'/compare-'+view[0]+'.png',Buffer.from(pair.split(',')[1],'base64'));
     }
     stats.views.push({view,calls,triangles});
    }
   }
   stats.errors.push(...errors);
   if(errors.length)throw Error(errors.join('\n'));
  }finally{await browser.close();}
 }
 console.log(JSON.stringify(stats));
 fs.writeFileSync(out+'/'+phase+'.json',JSON.stringify(stats,null,2));
})();
