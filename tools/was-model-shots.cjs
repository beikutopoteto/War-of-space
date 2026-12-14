/* node tools/was-model-shots.cjs before|after
   ゲームで組み立てた模型と材質を固定照明で撮る。左が地球連合、右が惑星共和国。近景は前方、中景は後方。 */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {openGame,ROOT}=require('./browser.cjs');

async function main(){
  const stage=process.argv[2];
  assert(['before','after'].includes(stage));
  const dir=path.join(ROOT,'.shots/was-models',stage);
  fs.mkdirSync(dir,{recursive:true});
  const {browser,page,errors}=await openGame({width:1600,height:900});
  try{
    page.on('console',m=>{if(m.type()==='error'&&/Shader|WebGLProgram/.test(m.text()))errors.push(m.text());});
    await page.evaluate(()=>WOS.start({op:'groundExercise2'}));
    const stats=await page.evaluate(()=>{
      reset({op:'groundExercise2',fleets:[{name:'撮影小隊',kind:'was',at:[9,27],platoons:1}]});
      if(talking)endTalk();
      if(deploying)endDeploy();
      setSpeed(0);
      const enemy=makeFleet(1,groundUnitSpec({name:'比較小隊',kind:'was',at:[11,27],platoons:1}));
      fleets.push(enemy);
      groundInitUnit(enemy);
      const units=[fleets.find(f=>!f.team&&f.groundKind==='was'),enemy].map(f=>f.groundModel.userData);
      scene.visible=false; // 撮影中の戦場の描画を止める。
      const stats={};
      for(const key of [...Object.keys(WAS_EARTH_KEYS),...Object.values(WAS_EARTH_KEYS)]){
        const g=groundShapeGeo(key),far=groundLodGeometry(g,GROUND_LOD_DIV.units,false);
        g.computeBoundingBox();
        stats[key]={tri:g.attributes.position.count/3,lod:far.attributes.position.count/3,
          min:g.boundingBox.min.toArray(),max:g.boundingBox.max.toArray(),anchors:g.userData};
        g.dispose(); far.dispose();
      }
      const view=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
      view.setSize(1600,900);
      view.toneMapping=renderer.toneMapping;
      view.toneMappingExposure=renderer.toneMappingExposure;
      const studio=new THREE.Scene(),cam=new THREE.OrthographicCamera(-1,1,1,-1,.1,50);
      const key=new THREE.DirectionalLight(0xfff2e2,1.1),fill=new THREE.DirectionalLight(0xabcaff,.68);
      key.position.set(-4,8,5); fill.position.set(4,3,-4);
      studio.add(new THREE.AmbientLight(0xb7cbd0,.52),key,fill);
      window.wasShot=(pose,medium)=>{
        view.setScissorTest(true);
        view.toneMapping=pose==='space'?THREE.ACESFilmicToneMapping:THREE.NoToneMapping;
        let calls=0;
        for(let i=0;i<2;i++){
          const unit=units[i],space=pose==='space',src=space?craftMeshes[i].wasFlyMove:null;
          const g=space?src.geometry:['stand','front','rear'].includes(pose)?unit.pose.rest:unit.special.get(pose);
          const mesh=new THREE.Mesh(g,space?src.material:unit.material);
          studio.add(mesh);
          studio.background=new THREE.Color(space?0x0a101d:0x586373);
          const half=(space?.435:pose==='wasFly'?1.15:1.08)*(medium?2.45:1);
          cam.top=half; cam.bottom=-half; cam.right=half*8/9; cam.left=-cam.right;
          cam.updateProjectionMatrix();
          const aim=new THREE.Vector3(0,space?0:pose==='wasFly'?.65:.73,space?.06:.27);
          if(!medium&&['stand','wasFly'].includes(pose)&&i===1)aim.x=.09;
          cam.position.set(...(pose==='rear'?[-4,2,-8]:pose==='front'?[0,1,9]:medium?[5,5,-7]:pose==='wasFire'?[6,2,7]:[-5,2.7,8])).add(aim);
          cam.lookAt(aim);
          view.setViewport(i*800,0,800,900); view.setScissor(i*800,0,800,900);
          view.render(studio,cam);
          calls+=view.info.render.calls;
          studio.remove(mesh);
        }
        return {calls,png:view.domElement.toDataURL().split(',')[1]};
      };
      return stats;
    });
    fs.writeFileSync(path.join(dir,'stats.json'),JSON.stringify(stats,null,2));
    const base=path.join(dir,'../before/stats.json');
    if(stage==='after'&&fs.existsSync(base)){
      const before=JSON.parse(fs.readFileSync(base));
      assert.deepEqual(Object.keys(stats),Object.keys(before));
      for(const [key,row] of Object.entries(stats)){
        assert.deepEqual(row.anchors,before[key].anchors,key);
        assert(row.lod>0&&row.lod<row.tri,key);
      }
    }
    for(const pose of ['stand','front','rear','wasFly','wasFire','space'])for(const dist of ['near','mid']){
      const {png,calls}=await page.evaluate(async ([pose,dist])=>{
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        return window.wasShot(pose,dist==='mid');
      },[pose,dist]);
      assert.equal(calls,2);
      fs.writeFileSync(path.join(dir,pose+'-'+dist+'.png'),Buffer.from(png,'base64'));
    }
    assert.deepEqual(errors,[],'ページ例外・シェーダーエラー');
    console.log(dir,stats.wasE.tri,stats.was4.tri);
  }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
