/* War of Space battle: 地上戦の天候と夜（ユーザー決定 2026-12-09。値は data/ground-rules.js の weather、仮）。
   夜はどの作戦でも作戦の時計で来る（weather.night の dusk〜dawn）。天候は作戦の weather:[{at:作戦開始からの分, type}] に書いた所だけ。
   効き目（視界・道のない所の速さ・ドローン・補給）は、夜の明け暮れと天候の始まりで段を切って変える。見た目だけ fadeMin かけてなめらかに移る。
   Classic script: top-level names are shared with the other battle/*.js files (loaded in order by index.html). */
const GROUND_WEATHER_FADE_MIN=20;  // 天候の見た目が移り変わる作戦の分数
let groundWeatherCache=null, groundWeatherLookState=null;
function groundWeatherRules(){return typeof groundRuleSet==='function'?groundRuleSet().weather:null;}
const groundWeatherHM=s=>{const [h,m]=String(s).split(':').map(Number);return h*60+(m||0);};
// 作戦開始からの分（作戦の時計）
function groundWeatherOpMin(){return typeof opClock==='function'?opClock():0;}
// 夜の深さ 0〜1（夕方と明け方は fadeMin かけて移る）
function groundNightLevel(opMin=groundWeatherOpMin()){
  const n=groundWeatherRules()?.night;if(!n||typeof clockMin!=='function')return 0;
  const m=clockMin(opMin),half=Math.max(1e-6,(n.fadeMin||0)/2);
  // 境の時刻からの符号つきの分（-720〜720）と、その前後 half 分で 0→1 に移る段
  const sd=a=>((m-groundWeatherHM(a))%1440+1440+720)%1440-720,up=x=>Math.max(0,Math.min(1,(x+half)/(2*half)));
  return up(sd(n.dusk))*(1-up(sd(n.dawn)));
}
// 作戦の weather の、その時刻の天候と始まった時刻
function groundWeatherEntry(opMin=groundWeatherOpMin()){
  const list=typeof op!=='undefined'&&Array.isArray(op?.weather)?op.weather:[];
  let cur=null,prev=null;
  for(const e of list)if(opMin>=e.at){prev=cur;cur=e;}
  return {cur:cur?.type?cur:null,prev:prev?.type?prev:null,at:cur?.at??-Infinity};
}
// 今の効き目（同じ作戦の時刻ならまとめて使い回す）
function groundWeatherNow(){
  const t=groundWeatherOpMin(),rules=groundWeatherRules();
  if(groundWeatherCache&&groundWeatherCache.t===t&&groundWeatherCache.rules===rules&&groundWeatherCache.op===(typeof op!=='undefined'?op:null))return groundWeatherCache;
  const e=groundWeatherEntry(t),w=e.cur&&rules?.types?.[e.cur.type]||{},night=rules?groundNightLevel(t)>=.5:false,ns=night?rules.night.sight||[1,1]:[1,1];
  const ws=w.sight||[1,1];
  return groundWeatherCache={t,rules,op:typeof op!=='undefined'?op:null,type:e.cur?.type||null,night,
    sight:[ws[0]*ns[0],ws[1]*ns[1]],offroad:w.offroad??1,noDrone:!!w.noDrone,supply:w.supply??1};
}
function groundWeatherAirSight(f){return f.groundKind==='drone'||['fighter','attack','supportAircraft'].includes(f.groundKind)||f.band==='low'||f.band==='high';}
function groundWeatherSight(f){const w=groundWeatherNow();return f&&groundWeatherAirSight(f)?w.sight[1]:w.sight[0];}

/* ---------- 見た目 ---------- */
function groundWeatherLerpHex(a,b,t){return new THREE.Color(a).lerp(new THREE.Color(b),t).getHex();}
function groundWeatherMix(a,b,t){
  if(t<=0)return a;if(t>=1)return b;
  const out={};
  out.amb=[groundWeatherLerpHex(a.amb[0],b.amb[0],t),a.amb[1]+(b.amb[1]-a.amb[1])*t];
  out.sun=[groundWeatherLerpHex(a.sun[0],b.sun[0],t),a.sun[1]+(b.sun[1]-a.sun[1])*t];
  out.fog=[groundWeatherLerpHex(a.fog[0],b.fog[0],t),a.fog[1]+(b.fog[1]-a.fog[1])*t,a.fog[2]+(b.fog[2]-a.fog[2])*t];
  out.sky=[groundWeatherLerpHex(a.sky[0],b.sky[0],t),groundWeatherLerpHex(a.sky[1],b.sky[1],t)];
  out.fogRGB=a.fogRGB.map((v,i)=>v+(b.fogRGB[i]-v)*t);
  out.cover=[b.cover[0],a.cover[1]+(b.cover[1]-a.cover[1])*t];
  return out;
}
// 見た目の表を、カメラの距離で靄の距離を実数にした形にそろえる
function groundWeatherLook(base,look,dist){
  if(!look)return base;
  return {amb:look.amb||base.amb,sun:look.sun||base.sun,sky:look.sky||base.sky,
    fog:look.fog?[look.fog[0],look.fog[1]*dist,look.fog[2]*dist]:base.fog,
    fogRGB:look.fogRGB||base.fogRGB,cover:look.cover||[base.cover[0],0]};
}
function groundWeatherDraw(realDt=0){
  if(typeof groundBoard==='undefined'||!groundBoard||typeof scene==='undefined')return;
  const rules=groundWeatherRules();if(!rules)return;
  let st=groundWeatherLookState;
  const sky=groundBoard.children.find(o=>o.renderOrder===-4);
  if(!st||st.board!==groundBoard){
    if(st)groundWeatherClear(st);
    st=groundWeatherLookState={board:groundBoard,sky,particles:null,particleKey:'',cover:null,fogRGBKey:'',fog:null,
      base:{amb:[ambient.color.getHex(),ambient.intensity],sun:[sun.color.getHex(),sun.intensity],
        fog:scene.fog?[scene.fog.color.getHex(),scene.fog.near,scene.fog.far]:[0,0,0],
        sky:sky?[sky.material.uniforms.horizon.value.getHex(),sky.material.uniforms.zenith.value.getHex()]:[0,0],
        fogRGB:[0,0,0],cover:[0xc4ceda,0]}};
  }
  const t=groundWeatherOpMin(),e=groundWeatherEntry(t),nightT=groundNightLevel(t);
  if(!e.cur&&!e.prev&&nightT<=0&&!st.touched)return; // 晴れの昼は何もしない
  st.touched=true;
  const dist=camera.position.distanceTo(controls.target),types=rules.types||{};
  const cur=e.cur&&types[e.cur.type],prev=e.prev&&types[e.prev.type];
  const fade=Math.max(0,Math.min(1,(t-e.at)/GROUND_WEATHER_FADE_MIN));
  const day=groundWeatherMix(groundWeatherLook(st.base,prev?.look,dist),groundWeatherLook(st.base,cur?.look,dist),fade);
  const nightLook=groundWeatherLook(st.base,{...(cur?.look||{}),...rules.night.look,...(cur?.night||{}),fogRGB:cur?.night?.fogRGB||[0,0,0]},dist);
  const L=groundWeatherMix(day,nightLook,nightT);
  ambient.color.setHex(L.amb[0]);ambient.intensity=L.amb[1];sun.color.setHex(L.sun[0]);sun.intensity=L.sun[1];
  if(scene.fog){scene.fog.color.setHex(L.fog[0]);scene.fog.near=L.fog[1];scene.fog.far=L.fog[2];}
  if(sky){sky.material.uniforms.horizon.value.setHex(L.sky[0]);sky.material.uniforms.zenith.value.setHex(L.sky[1]);}
  groundWeatherFogTint(st,L.fogRGB);
  groundWeatherCover(st,L.cover);
  const spec=cur&&(nightT>=.5&&cur.night?.particles||cur.look?.particles)||null;
  groundWeatherParticles(st,spec,fade,dist,realDt);
  groundWeatherTownLights(st,rules.night.lights,nightT);
}
// 街の灯り: 建物の一部の屋根に暖かい点を置き、夜の深さに合わせて明るくする
function groundWeatherTownLights(st,spec,level){
  if(!spec||level<=.001||typeof groundBuildings==='undefined'||!groundBuildings?.length){if(st.lights)st.lights.visible=false;return;}
  if(!st.lights){
    let sd=5;const r=()=>{sd=(sd*16807)%2147483647;return sd/2147483647;};const p=[],col=[];
    for(const b of groundBuildings){if(r()>spec.share)continue;p.push(b.x+(r()-.5)*b.w*.6,b.top+.05,b.z+(r()-.5)*b.d*.6);const w=r()<.8;col.push(1,w?.78:.95,w?.45:.85);}
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
    const c=document.createElement('canvas');c.width=c.height=32;const x=c.getContext('2d'),g=x.createRadialGradient(16,16,0,16,16,16);
    g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.3,'rgba(255,255,255,.6)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,32,32);
    st.lights=new THREE.Points(geo,new THREE.PointsMaterial({map:new THREE.CanvasTexture(c),vertexColors:true,size:spec.size,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,fog:false}));
    scene.add(st.lights);
  }
  st.lights.visible=true;st.lights.material.opacity=level;
}
// 見えていない所を覆う色（雪は白）。色が変わったときだけ塗り直す
function groundWeatherFogTint(st,rgb){
  if(typeof groundFog==='undefined'||!groundFog)return;
  const c=rgb.map(v=>Math.round(v/4)*4),key=c.join(',');
  if(key===st.fogRGBKey&&st.fog===groundFog)return;
  st.fogRGBKey=key;st.fog=groundFog;
  const px=groundFog.pixels.data;for(let i=0;i<px.length;i+=4){px[i]=c[0];px[i+1]=c[1];px[i+2]=c[2];}
  groundFog.ctx.putImageData(groundFog.pixels,0,0);
  const v=groundFog.viewCtx;v.clearRect(0,0,groundFog.view.width,groundFog.view.height);v.filter=`blur(${groundFogViewScale()*.6}px)`;v.imageSmoothingEnabled=true;
  v.drawImage(groundFog.canvas,0,0,groundFog.view.width,groundFog.view.height);v.filter='none';groundFog.texture.needsUpdate=true;
}
// 雪の積もり（地形と同じ形のまだらの白い層）
function groundWeatherCover(st,cover){
  const [color,opacity]=cover;
  if(opacity<=.001){if(st.cover)st.cover.visible=false;return;}
  if(!st.cover){
    let terrain=null;groundBoard.traverse(o=>{if(o.isMesh&&o.renderOrder===-3&&o.material?.map)terrain=o;});if(!terrain)return;
    const c=document.createElement('canvas');c.width=c.height=512;const x=c.getContext('2d');x.fillStyle='rgba(255,255,255,.75)';x.fillRect(0,0,512,512);
    let sd=3;const r=()=>{sd=(sd*16807)%2147483647;return sd/2147483647;};
    for(let i=0;i<900;i++){const px=r()*512,py=r()*512,rad=6+r()*40,g=x.createRadialGradient(px,py,0,px,py,rad),a=r()<.5?'rgba(255,255,255,':'rgba(200,208,216,';
      g.addColorStop(0,a+'.6)');g.addColorStop(1,a+'0)');x.fillStyle=g;x.fillRect(px-rad,py-rad,rad*2,rad*2);}
    const tex=new THREE.CanvasTexture(c);tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.repeat.set(10,10);
    const m=new THREE.MeshLambertMaterial({map:tex,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
    const mesh=new THREE.Mesh(terrain.geometry,m);mesh.position.copy(terrain.position);mesh.rotation.copy(terrain.rotation);mesh.scale.copy(terrain.scale);mesh.renderOrder=-2.5;
    terrain.parent.add(mesh);st.cover=mesh;
  }
  st.cover.visible=true;st.cover.material.color.setHex(color);st.cover.material.opacity=opacity;
}
let groundWeatherDot=null;
function groundWeatherDotTexture(){
  if(groundWeatherDot)return groundWeatherDot;
  const c=document.createElement('canvas');c.width=c.height=32;const x=c.getContext('2d'),g=x.createRadialGradient(16,16,0,16,16,16);
  g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,32,32);
  return groundWeatherDot=new THREE.CanvasTexture(c);
}
// 雨・雪・砂の粒。画面の中で落とし、下へ抜けたら上へ戻す（数は軽い設定では半分）
function groundWeatherParticles(st,spec,strength,dist,realDt){
  const key=spec?JSON.stringify(spec):'';
  if(key!==st.particleKey){
    if(st.particles){scene.remove(st.particles.group);st.particles.group.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});st.particles=null;}
    st.particleKey=key;
    if(spec){
      const light=typeof WOS_LIGHT!=='undefined'&&WOS_LIGHT,n=Math.round(spec.n*(light?.5:1)),group=new THREE.Group();
      const unit=new Float32Array(n*3);let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
      for(let i=0;i<n*3;i++)unit[i]=rnd();
      const line=spec.kind==='rain'||spec.streak,pos=new Float32Array(n*(line?6:3)),geo=new THREE.BufferGeometry();
      geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
      const mat=line?new THREE.LineBasicMaterial({color:spec.color||(spec.streak?0xffffff:0xc8d4de),transparent:true,opacity:spec.streak?.55:.38,fog:false,depthWrite:false})
        :new THREE.PointsMaterial({map:groundWeatherDotTexture(),color:spec.kind==='dust'?0xc89a60:0xffffff,size:spec.kind==='dust'?.5:.45,transparent:true,opacity:spec.kind==='dust'?.45:.9,fog:false,depthWrite:false});
      const obj=line?new THREE.LineSegments(geo,mat):new THREE.Points(geo,mat);obj.frustumCulled=false;group.add(obj);
      let dots=null;
      if(spec.streak){ // 吹雪は横に流れる筋と粒
        const m=Math.round(n/2),dp=new Float32Array(m*3),dg=new THREE.BufferGeometry();dg.setAttribute('position',new THREE.BufferAttribute(dp,3));
        dots=new THREE.Points(dg,new THREE.PointsMaterial({map:groundWeatherDotTexture(),color:0xffffff,size:.45,transparent:true,opacity:.9,fog:false,depthWrite:false}));dots.frustumCulled=false;group.add(dots);
      }
      scene.add(group);
      st.particles={group,obj,dots,unit,n,line,spec,base:[mat.opacity,dots?.material.opacity],phase:0};
    }
  }
  const p=st.particles;if(!p)return;
  // 落ちる速さ（画面の高さに対する1秒あたりの割合）
  const fall=p.spec.kind==='rain'?1.2:p.spec.streak?.6:p.spec.kind==='dust'?.15:.2,drift=p.spec.streak?.8:p.spec.kind==='dust'?.5:.05;
  p.phase=(p.phase+Math.min(.1,Math.max(0,realDt||0)))%1e4;
  // 見本と同じく画面の中に散らす: 画面の位置（-1〜1）を落とし、カメラから奥行き d の点にする
  const c=camera.position,e=camera.matrixWorld.elements,tanY=Math.tan(camera.fov*Math.PI/360),tanX=tanY*camera.aspect;
  const rx=e[0],ry=e[1],rz=e[2],ux=e[4],uy=e[5],uz=e[6],fx=-e[8],fy=-e[9],fz=-e[10];
  const frac=x=>x-Math.floor(x),u=p.unit;
  const at=(sx,sy,d,out,k)=>{let x=fx+rx*sx*tanX+ux*sy*tanY,y=fy+ry*sx*tanX+uy*sy*tanY,z=fz+rz*sx*tanX+uz*sy*tanY;const l=Math.hypot(x,y,z)||1;
    out[k]=c.x+x/l*d;out[k+1]=c.y+y/l*d;out[k+2]=c.z+z/l*d;};
  const arr=p.obj.geometry.attributes.position.array;
  for(let i=0;i<p.n;i++){
    const sx=frac(u[i*3]+p.phase*drift*.3)*2-1,sy=frac(u[i*3+1]-p.phase*fall)*2-1,d=2+u[i*3+2]*dist*1.1;
    if(p.line){
      const k=i*6;at(sx,sy,d,arr,k);const x=arr[k],y=arr[k+1],z=arr[k+2],L=(p.spec.len||.6)*(.25+d*.012);
      arr[k+3]=x+(p.spec.streak?L*1.4:L*.08);arr[k+4]=y-L*(p.spec.streak?.35:1);arr[k+5]=z+(p.spec.streak?L*.3:0);
    }else at(sx,sy,d,arr,i*3);
  }
  p.obj.geometry.attributes.position.needsUpdate=true;
  if(p.dots){const a=p.dots.geometry.attributes.position.array;for(let i=0;i<a.length/3;i++)
    at(frac(u[i*3+2]+p.phase*.2)*2-1,frac(u[i*3]-p.phase*.3)*2-1,2+u[i*3+1]*dist,a,i*3);
    p.dots.geometry.attributes.position.needsUpdate=true;}
  p.obj.material.opacity=p.base[0]*strength;if(p.dots)p.dots.material.opacity=p.base[1]*strength;
}
function groundWeatherClear(st=groundWeatherLookState){
  if(!st)return;
  if(st.particles){scene.remove(st.particles.group);st.particles.group.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});}
  if(st.cover){st.cover.parent?.remove(st.cover);st.cover.material.map?.dispose();st.cover.material.dispose();}
  if(st.lights){scene.remove(st.lights);st.lights.geometry.dispose();st.lights.material.map?.dispose();st.lights.material.dispose();}
  groundWeatherLookState=null;
}
