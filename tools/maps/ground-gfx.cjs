// node tools/maps/ground-gfx.cjs before | after
const fs=require('node:fs');
const {openBoard,installSurface}=require('./model-check.cjs');
// 第2引数に baghdad / shaoguan を指定すると農地の比較を撮る。
// node tools/maps/ground-gfx.cjs before|after roads 盤ID
// node tools/maps/ground-gfx.cjs before|after nature 盤ID
// node tools/maps/ground-gfx.cjs before|after water 盤ID
const nature=process.argv[3]==='nature',roads=process.argv[3]==='roads',water=process.argv[3]==='water';
// node tools/maps/ground-gfx.cjs before|after forest 盤ID
const forest=process.argv[3]==='forest';
const forestViews={
 shaoguan:[['forest',33.85,39.35,3.6,40],['paddy',16.5,49.5,3.2,52],['valley',31.5,50.5,8,55]],
 baghdad:[['palm',44.35,51.5,3.4,35],['suburb',47.92,10,7,48]],
 baikonur2:[['reeds',61,32,3,38]],
 kuwaitSouth:[['field',50,13,6,52]]
};
const waterViews={
 shaoguan:[['river',35.087,38.969,3.2,50],['bend',20.202,61.552,2.4,42]],
 baghdad:[['tigris',48.5,40.5,7,52],['canal',47.92,10,5.5,48]],
 kuwaitSouth:[['coast',56.5,68.4,5.5,50]],
 baikonur2:[['coast',36,10,12,52]]
};
const natureViews={
 shaoguan:[['mountain',14,56,7,32],['redrock',53,70.3,2.7,41],['landslide',34.65,66.25,1.85,42]],
 kuwaitSouth:[['desert',32,44,10,52],['sand',68,15,3.5,46],['rock',50.6,64.2,4,35],['sabkha',89,2.6,3.5,55],['field',50,13,3,52]],
 baikonur2:[['terrain',77,30,23,54],['wetland',61,32,5,48],['salt',83,29,5,50]],
 baghdad:[['suburb',47.92,10,7,48]],
 exercise2:[['field',16,21,6,52]],field150:[['plain',20,78,4,48]],field300:[['plain',177,120,5,55]]
};
const roadViews={
 shaoguan:[['static',35.087,38.969,2.4,55],['deck',20.202,61.552,1.65,40],['highway',21.716,38.448,7,60],['ruin',29.014,37.679,1.65,40],['deck-broken',20.202,61.552,1.65,40]],
 kuwaitSouth:[['town',55.2,68.4,3.8,52],['road',49.6,34.5,6,60],['outer',39.08,46.99,2.4,45]],
 baghdad:[['arterial',45.45,39.35,3.6,48],['local',44.7,40.6,1.25,49],['park',53.5,41.4,2.8,55]],
 exercise2:[['town',7,29,2.5,53]],baikonur2:[['plaza',10,56,2.8,58]],
 field150:[['hq',20,78,2.5,58]],field300:[['bridge',177,120,5,55]]
};
const mode=forest||water||nature||roads;
const phase=process.argv[2],board=process.argv[mode?4:3],out=forest?'.shots/batch4-forest-fields':water?'.shots/batch3-water':nature?'.shots/batch2-nature':roads?'.shots/batch1-roads-v4':board?'.shots/ground-gfx-fields':'.shots/ground-gfx';
const presets=forest?forestViews:water?waterViews:nature?natureViews:roadViews;
if(mode?!Object.hasOwn(presets,board):board&&!['baghdad','shaoguan'].includes(board))throw Error('unknown board');
if(!['before','after'].includes(phase))throw Error('before / after');
const views=mode?presets[board].map(([name,...args])=>[board+'-'+name,...args]):board==='baghdad'?[
 ['near',19.5,28.5,1.65,46],['middle',18,29,5,51],
 ['far',21,30,17,64],['suburb',47.92,10,7,48]
]:board==='shaoguan'?[
 ['paddy',16.5,49.5,3.2,52],['valley',31.5,50.5,8,55]
]:[
 ['city',46,40,15,65],['arterial',45.45,39.35,3.6,48],
 ['local',44.7,40.6,1.25,49],['low',45.38,39.06,1.6,14],
 ['suburb',47.92,10,7,48]
];
(async()=>{
 fs.mkdirSync(out,{recursive:true});
 const stats={startMs:[],views:[],errors:[]};
 for(let i=0;i<3;i++){
  const {browser,page,errors,result}=await openBoard(board??'baghdad',{gpu:true});
  page.on("console",msg=>{if(msg.type()==="error"&&/WebGL|Shader/.test(msg.text()))errors.push(msg.text());});
  try{
   stats.startMs.push(result.startMs);
   if(!i){
    await page.evaluate(installSurface);
    // 撮影専用。視界の霧だけを外し、全視点で同じ照明・地表を比較する。
    await page.evaluate(()=>{
     groundBoard.traverse(o=>{if(o.material?.map===groundFog.texture)o.visible=false;});
    });
    for(const view of views){
     if(view[0]==='shaoguan-deck-broken'){
      if(!await page.evaluate(()=>groundBridgeDown('D')))throw Error('D bridge missing');
     }
     const {png,calls,triangles}=await page.evaluate(async ({view:[,x,y,width,angle],useLod})=>{
      const target=groundPoint(x,y),cam=camera.clone(),a=angle*Math.PI/180;
      target.y=modelSurface(x,y)*GROUND_SCALE;
      const dist=width*GROUND_SCALE/(2*cam.aspect*Math.tan(cam.getEffectiveFOV()*Math.PI/360));
      cam.position.copy(target).addScaledVector(new THREE.Vector3(0,Math.sin(a),Math.cos(a)),dist);
      cam.lookAt(target);cam.updateMatrixWorld();
      for(let j=0;j<2;j++)await new Promise(resolve=>requestAnimationFrame(resolve));
      const film=groundTerritory?.mesh,visible=film?.visible;
      try{
       if(film)film.visible=false;
       // 農地・道路の比較では撮影カメラに合わせて背景模型の精細度も揃える。
       if(useLod)groundLodRender(scene,cam);else renderer.render(scene,cam);
       const {calls,triangles}=renderer.info.render;
       return {png:renderer.domElement.toDataURL(),calls,triangles};
      }finally{if(film)film.visible=visible;}
     },{view,useLod:!!board});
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
 fs.writeFileSync(out+'/'+phase+(board?'-'+board:'')+'.json',JSON.stringify(stats,null,2));
})();
