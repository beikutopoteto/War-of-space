/* ホルムズ撤退の地形を 1600×900 のゲーム画面で確認する。 */
const fs=require('node:fs');
const path=require('node:path');
const {openGame,ROOT}=require('./browser.cjs');

const shots=[
  ['02-top.png',58,36,390,[0,1,.025]],
  ['10-north-city.png',54,62,60,[.1,1,.6]],
  ['11-sabah-city.png',49.8,34.5,52,[0,1,.025]],
  ['12-sabah-oblique.png',49.8,34.5,48,[.05,1,.7]],
  ['13-wafra-close.png',52,13,45,[0,1,.6]],
  ['16-north-bypass.png',51,68.6,62,[0,1,.025]],
  ['17-ali-sabah-bypass.png',58,54.4,37,[0,1,.025]],
  ['18-khiran-bypass.png',76.8,18.8,64,[0,1,.025]],
  ['19-wafra-bypass.png',44.2,15.8,37,[0,1,.025]],
  ['20-coastal-bypass.png',55.5,67.5,46,[0,1,.025]],
];

(async()=>{
  const out=path.join(ROOT,'.shots','kuwait-streets');
  fs.mkdirSync(out,{recursive:true});
  const {browser,page,errors}=await openGame({width:1600,height:900},{gpu:true,scale:1});
  try{
    await page.evaluate(()=>{
      WOS.start({op:'gulfWar3'});
      if(talking)endTalk();
      setSpeed(0);
      endDeploy();
      select(null);
      const fog=groundBoard.children.find(o=>o.material?.map===groundFog?.texture);
      if(fog)fog.visible=false;
      groundTerritory.mesh.visible=false;
      for(const site of groundSites)site.ring.visible=false;
    });
    for(const [name,x,y,dist,dir] of shots){
      const png=await page.evaluate(({x,y,dist,dir})=>{
        camAnim=null;
        const target=groundPoint(x,y);
        target.y=0;
        controls.target.copy(target);
        camera.position.copy(target).add(new THREE.Vector3(...dir).normalize().multiplyScalar(dist));
        camera.lookAt(target);
        controls.update();
        camera.updateMatrixWorld(true);
        groundDraw();
        renderer.render(scene,camera);
        return renderer.domElement.toDataURL('image/png').split(',')[1];
      },{x,y,dist,dir});
      if(errors.length)throw new Error(errors.join('\n'));
      fs.writeFileSync(path.join(out,name),Buffer.from(png,'base64'));
      console.log(name);
    }
  }finally{
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
