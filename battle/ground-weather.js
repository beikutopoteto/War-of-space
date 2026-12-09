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
  groundCloudDraw(st,nightT);
  if(!e.cur&&!e.prev&&nightT<=0&&!st.touched)return; // 晴れの昼は雲のほかに何もしない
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
  const spec=(typeof groundLayerOn!=='function'||groundLayerOn('weather'))&&cur&&(nightT>=.5&&cur.night?.particles||cur.look?.particles)||null;   // 左下のマップの「天候」で雨や雪の粒を消せる（暗さは残す）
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
  if(st.clouds)groundCloudDispose(st.clouds);
  if(st.lights){scene.remove(st.lights);st.lights.geometry.dispose();st.lights.material.map?.dispose();st.lights.material.dispose();}
  groundWeatherLookState=null;
}

/* ---------- 雲（ユーザー決定 2026-12-09、見た目は見本で承認） ----------
   雲は二通り。晴れのときの見た目だけの雲（weather.clouds.few）と、雨・雪・嵐・吹雪・曇り（types の clouds:true）の効き目のある雲（many）。
   効き目のある雲がかかっている所では、雲の層（alt、地面からの高さ）をまたぐ視線が通らない: 地上・低高度から高高度の機体は見えず、
   高高度からは地上・低高度が見えず狙えない（groundSeenFrom）。地点を指す爆撃はできる。
   雲は作戦の風（op.wind {deg,kmh}、なければ作戦ごとの向き）でゆっくり流れ、濃さも少しずつ変わる。位置は作戦の時計だけで決まる。 */
let groundCloudField=null,groundCloudBins=null,groundCloudAtlasTex=null;
function groundCloudRules(){return groundWeatherRules()?.clouds||null;}
function groundCloudSeed(){let h=2166136261;for(const ch of String(op?.id||'op'))h=Math.imul(h^ch.charCodeAt(0),16777619);return (h>>>0)%2147483646+1;}
// 雲の並び（作戦と盤ごとに一度だけ作る）。前の few 個は晴れでも出る雲、残りは効き目のある天候で足される雲
function groundCloudFieldGet(){
  const c=groundCloudRules();
  if(!c||typeof op==='undefined'||!op?.ground||typeof groundDimensions!=='function')return null;
  const dim=groundDimensions();
  if(groundCloudField&&groundCloudField.op===op&&groundCloudField.rules===c&&groundCloudField.dim===dim)return groundCloudField;
  let sd=groundCloudSeed();const r=()=>{sd=(sd*16807)%2147483647;return sd/2147483647;};
  const margin=80,W=dim.widthWorld+margin*2,H=dim.heightWorld+margin*2,area=W*H/1e4;
  const nFew=Math.min(c.max,Math.round(c.few*area)),nAll=Math.min(c.max,Math.max(nFew,Math.round(c.many*area)));
  const deg=op.wind?.deg??r()*360,kmh=op.wind?.kmh??c.kmh,v=kmh*GROUND_SCALE/60,rad=deg*Math.PI/180;
  const clouds=[];
  for(let i=0;i<nAll;i++){
    const few=i<nFew;let x,z,ok=false;
    // 多い時は帯状に固まり、切れ間ができる
    for(let k=0;k<8&&!ok;k++){x=(r()-.5)*W;z=(r()-.5)*H;ok=few||Math.sin(x*.012+z*.02)+Math.sin(z*.017)*.8>-.6;}
    const R=few?5+r()*12:8+r()*18,stretch=1+r()*2.2,ang=r()*Math.PI,n=Math.round(2+stretch*2+r()*3),puffs=[];
    for(let j=0;j<n;j++){const sc=R*(.9+r()*.9);
      puffs.push({along:(r()*2-1)*R*stretch*.7,side:(r()*2-1)*R*.35,dy:r()*R*.25,sx:sc*(1.2+r()*.6),sy:sc*(.7+r()*.4),rot:r()*Math.PI*2,tile:Math.floor(r()*6),phase:r()*6.283});}
    clouds.push({x0:x,z0:z,R,stretch,ang,few,puffs,phase:r()*6.283,a:R*(stretch*.7+.35),b:R*.55});
  }
  return groundCloudField={op,rules:c,dim,W,H,vx:Math.sin(rad)*v,vz:-Math.cos(rad)*v,clouds,nFew,puffCount:clouds.reduce((s,q)=>s+q.puffs.length,0)};
}
const groundCloudWrap=(v,W)=>((v+W/2)%W+W)%W-W/2;
// 雲の量（many の割合 0〜1）と、効き目があるか
function groundCloudAmount(t=groundWeatherOpMin()){
  const types=groundWeatherRules()?.types||{},e=groundWeatherEntry(t),has=x=>!!(x&&types[x.type]?.clouds);
  const fade=Math.max(0,Math.min(1,(t-e.at)/GROUND_WEATHER_FADE_MIN)),a=has(e.prev)?1:0,b=has(e.cur)?1:0;
  return {amt:a+(b-a)*fade,block:!!b};
}
// 雲 i の出方 0〜1（few はいつも 1、残りは量に合わせて順に出る）
function groundCloudWeight(field,i,amt){
  if(i<field.nFew)return 1;
  return Math.max(0,Math.min(1,amt*(field.clouds.length-field.nFew)-(i-field.nFew)));
}
function groundCloudCenter(field,q,t){return [groundCloudWrap(q.x0+field.vx*t,field.W),groundCloudWrap(q.z0+field.vz*t,field.H)];}
function groundCloudSize(q,t){return .85+.15*Math.sin(t/120+q.phase);}
// 効き目のある雲を作戦の1分ごとに区画へ振り分ける
const GROUND_CLOUD_BIN=64;
function groundCloudBinsNow(){
  const field=groundCloudFieldGet();if(!field)return null;
  const t=Math.floor(groundWeatherOpMin()),A=groundCloudAmount(t);
  if(groundCloudBins&&groundCloudBins.field===field&&groundCloudBins.t===t)return groundCloudBins;
  const cells=new Map();
  if(A.block)field.clouds.forEach((q,i)=>{
    if(groundCloudWeight(field,i,A.amt)<.5)return;
    const [x,z]=groundCloudCenter(field,q,t),s=groundCloudSize(q,t),a=q.a*s,b=q.b*s,item={x,z,a,b,c:Math.cos(q.ang),sn:Math.sin(q.ang)};
    for(let cx=Math.floor((x-a)/GROUND_CLOUD_BIN);cx<=Math.floor((x+a)/GROUND_CLOUD_BIN);cx++)
      for(let cz=Math.floor((z-a)/GROUND_CLOUD_BIN);cz<=Math.floor((z+a)/GROUND_CLOUD_BIN);cz++){
        const k=cx+','+cz;if(!cells.has(k))cells.set(k,[]);cells.get(k).push(item);}
  });
  return groundCloudBins={field,t,block:A.block,cells,alt:field.rules.alt};
}
// その地点の上に効き目のある雲がかかっているか
function groundCloudCovers(x,z){
  const bins=groundCloudBinsNow();if(!bins?.block)return false;
  const list=bins.cells.get(Math.floor(x/GROUND_CLOUD_BIN)+','+Math.floor(z/GROUND_CLOUD_BIN));if(!list)return false;
  return list.some(q=>{const dx=x-q.x,dz=z-q.z,u=(dx*q.c+dz*q.sn)/q.a,w=(-dx*q.sn+dz*q.c)/q.b;return u*u+w*w<1;});
}
// 視線 a→b が雲の層をまたぎ、またぐ所に雲があれば true（a, b は {x,y,z}、y は世界の高さ）
function groundCloudBlocksLine(a,b){
  const bins=groundCloudBinsNow();if(!bins?.block||typeof groundHeight!=='function')return false;
  const ha=a.y-groundHeight(a.x,a.z)-bins.alt,hb=b.y-groundHeight(b.x,b.z)-bins.alt;
  if(ha*hb>=0)return false;
  const s=ha/(ha-hb);
  return groundCloudCovers(a.x+(b.x-a.x)*s,a.z+(b.z-a.z)*s);
}
// 霧や見え方の使い回しを、雲が動いたら捨てるための鍵（効き目のある雲がないときは空）
function groundCloudKey(){const b=groundCloudBinsNow();return b?.block?'c'+b.t:'';}
function groundCloudAbove(p){const b=groundCloudBinsNow();return !!b?.block&&typeof groundHeight==='function'&&p.y-groundHeight(p.x,p.z)>b.alt;}
// 雲の模様（形の不揃いな6枚を 3×2 に並べた1枚の絵）
function groundCloudAtlas(){
  if(groundCloudAtlasTex)return groundCloudAtlasTex;
  const hash=(x,y,s)=>{const n=Math.sin(x*127.1+y*311.7+s*74.7)*43758.5453;return n-Math.floor(n);};
  const vnoise=(x,y,s)=>{const xi=Math.floor(x),yi=Math.floor(y),xf=x-xi,yf=y-yi,u=xf*xf*(3-2*xf),v=yf*yf*(3-2*yf);
    const a=hash(xi,yi,s),b=hash(xi+1,yi,s),c=hash(xi,yi+1,s),d=hash(xi+1,yi+1,s);return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v;};
  const fbm=(x,y,s)=>{let t=0,a=.5,f=1;for(let i=0;i<5;i++){t+=a*vnoise(x*f,y*f,s+i*13);a*=.5;f*=2;}return t;};
  const N=typeof WOS_LIGHT!=='undefined'&&WOS_LIGHT?96:160,cv=document.createElement('canvas');cv.width=N*3;cv.height=N*2;
  const x=cv.getContext('2d');
  for(let s=0;s<6;s++){const img=x.createImageData(N,N);
    for(let j=0;j<N;j++)for(let i=0;i<N;i++){const u=i/N*2-1,v=j/N*2-1,r=Math.hypot(u,v*1.15);
      const edge=.62+.5*(fbm(u*2.2+s*3,v*2.2,s)-.5)*1.6;          // 縁を雲ごとに不揃いに
      let a=Math.max(0,Math.min(1,(edge-r)/.32));a*=a;            // ふちを大きくぼかす
      a*=.55+.45*fbm(u*5+9,v*5,s+5);                              // 中もまだらに薄く
      const shade=235-28*Math.max(0,v)-18*(1-fbm(u*3,v*3,s+2));   // 下側と凹みを灰色に
      const k=(j*N+i)*4;img.data[k]=shade;img.data[k+1]=shade+3;img.data[k+2]=Math.min(255,shade+10);img.data[k+3]=a*255;}
    x.putImageData(img,(s%3)*N,Math.floor(s/3)*N);}
  return groundCloudAtlasTex=new THREE.CanvasTexture(cv);
}
function groundCloudBuild(field){
  const plane=new THREE.PlaneGeometry(1,1),P=field.puffCount,S=field.clouds.length,group=new THREE.Group();
  const inst=(n,size)=>{const a=new THREE.InstancedBufferAttribute(new Float32Array(n*size),size);a.setUsage(THREE.DynamicDrawUsage);return a;};
  const geo=new THREE.InstancedBufferGeometry();geo.index=plane.index;geo.setAttribute('position',plane.attributes.position);geo.setAttribute('uv',plane.attributes.uv);
  geo.setAttribute('iPos',inst(P,3));geo.setAttribute('iShape',new THREE.InstancedBufferAttribute(new Float32Array(P*4),4));geo.setAttribute('iAlpha',inst(P,1));geo.instanceCount=P;
  const shape=geo.attributes.iShape.array;let k=0;
  for(const q of field.clouds)for(const p of q.puffs){shape.set([p.sx,p.sy,p.rot,p.tile],k*4);k++;}
  const puffs=new THREE.Mesh(geo,new THREE.ShaderMaterial({transparent:true,depthWrite:false,
    uniforms:{map:{value:groundCloudAtlas()},color:{value:new THREE.Color(0xffffff)},opacity:{value:1},fogColor:{value:new THREE.Color()},fogNear:{value:1},fogFar:{value:2}},
    vertexShader:`attribute vec3 iPos;attribute vec4 iShape;attribute float iAlpha;varying vec2 vUv;varying float vA;varying float vFog;
      void main(){vec4 mv=modelViewMatrix*vec4(iPos,1.0);float c=cos(iShape.z),s=sin(iShape.z);vec2 p=position.xy*iShape.xy;
        mv.xy+=vec2(c*p.x-s*p.y,s*p.x+c*p.y);vUv=(uv+vec2(mod(iShape.w,3.0),floor(iShape.w/3.0)))/vec2(3.0,2.0);
        vA=iAlpha;vFog=-mv.z;gl_Position=projectionMatrix*mv;}`,
    fragmentShader:`uniform sampler2D map;uniform vec3 color;uniform float opacity;uniform vec3 fogColor;uniform float fogNear;uniform float fogFar;
      varying vec2 vUv;varying float vA;varying float vFog;
      void main(){vec4 t=texture2D(map,vUv);float f=smoothstep(fogNear,fogFar,vFog);gl_FragColor=vec4(mix(t.rgb*color,fogColor,f),t.a*vA*opacity);}`}));
  puffs.frustumCulled=false;puffs.renderOrder=3;
  const sg=new THREE.InstancedBufferGeometry();sg.index=plane.index;sg.setAttribute('position',plane.attributes.position);
  sg.setAttribute('iPos',inst(S,3));sg.setAttribute('iShape',inst(S,3));sg.setAttribute('iAlpha',inst(S,1));sg.instanceCount=S;
  const shadows=new THREE.Mesh(sg,new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{opacity:{value:.6}},
    vertexShader:`attribute vec3 iPos;attribute vec3 iShape;attribute float iAlpha;varying vec2 vL;varying float vA;
      void main(){vec2 p=position.xy*iShape.xy;float c=cos(iShape.z),s=sin(iShape.z);vec3 w=iPos+vec3(c*p.x-s*p.y,0.0,s*p.x+c*p.y);
        vL=position.xy*2.0;vA=iAlpha;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.0);}`,
    fragmentShader:`uniform float opacity;varying vec2 vL;varying float vA;
      void main(){float a=(1.0-smoothstep(0.0,1.0,length(vL)))*0.4*vA*opacity;gl_FragColor=vec4(0.0,0.0,0.0,a);}`}));
  shadows.frustumCulled=false;shadows.renderOrder=2;
  group.add(shadows,puffs);scene.add(group);
  return {field,group,puffs,shadows};
}
// 毎フレーム: 雲を風で流し、濃さを少しずつ変え、昼夜と天候で色を変える
function groundCloudDraw(st,nightT,fogL){
  const field=groundCloudFieldGet(),c=groundCloudRules();
  if(!field||typeof groundLayerOn==='function'&&!groundLayerOn('clouds')){if(st.clouds)st.clouds.group.visible=false;return;}   // 左下のマップの「雲」（見た目だけ。雲で見えなくなる決まりは変わらない）
  if(!st.clouds||st.clouds.field!==field){if(st.clouds)groundCloudDispose(st.clouds);st.clouds=groundCloudBuild(field);}
  const cl=st.clouds,t=groundWeatherOpMin(),A=groundCloudAmount(t),light=typeof WOS_LIGHT!=='undefined'&&WOS_LIGHT;
  cl.group.visible=true;
  const pos=cl.puffs.geometry.attributes.iPos.array,alpha=cl.puffs.geometry.attributes.iAlpha.array;
  const spos=cl.shadows.geometry.attributes.iPos.array,sshape=cl.shadows.geometry.attributes.iShape.array,salpha=cl.shadows.geometry.attributes.iAlpha.array;
  const cam=camera.position;let k=0;
  field.clouds.forEach((q,i)=>{
    const w=groundCloudWeight(field,i,A.amt),[x,z]=groundCloudCenter(field,q,t),s=groundCloudSize(q,t),gy=w>0?groundHeight(x,z):0;
    const y=gy+c.alt,dx=Math.cos(q.ang),dz=Math.sin(q.ang);
    // カメラのすぐそばの雲は薄くする（盤が見えなくならないように）
    const near=Math.max(0,Math.min(1,(Math.hypot(cam.x-x,cam.y-y,cam.z-z)-q.R)/(q.R*1.5)));
    q.puffs.forEach((p,j)=>{
      pos[k*3]=x+(dx*p.along-dz*p.side)*s;pos[k*3+1]=y+p.dy;pos[k*3+2]=z+(dz*p.along+dx*p.side)*s;
      alpha[k]=light&&j%2?0:w*near*(light?1.3:1)*(.75+.25*Math.sin(t/45+p.phase));k++;});
    spos.set([x+8,gy+1,z+6],i*3);sshape.set([q.R*q.stretch*s*2,q.R*s*2,-q.ang],i*3);salpha[i]=w;
  });
  for(const a of [cl.puffs.geometry.attributes.iPos,cl.puffs.geometry.attributes.iAlpha,cl.shadows.geometry.attributes.iPos,cl.shadows.geometry.attributes.iShape,cl.shadows.geometry.attributes.iAlpha])a.needsUpdate=true;
  const [day,wet,night]=c.color,u=cl.puffs.material.uniforms;
  u.color.value.setHex(day).lerp(new THREE.Color(wet),A.amt).lerp(new THREE.Color(night),nightT);
  u.opacity.value=c.opacity;
  if(scene.fog){u.fogColor.value.copy(scene.fog.color);u.fogNear.value=scene.fog.near;u.fogFar.value=scene.fog.far;}else{u.fogNear.value=1e9;u.fogFar.value=1e9+1;}
  // 影は晴れの昼だけ（曇りや夜は光が散って影が消える）
  cl.shadows.material.uniforms.opacity.value=.6*(1-nightT)*(1-A.amt);
  cl.shadows.visible=cl.shadows.material.uniforms.opacity.value>.01;
}
function groundCloudDispose(cl){
  scene.remove(cl.group);cl.puffs.geometry.dispose();cl.puffs.material.dispose();cl.shadows.geometry.dispose();cl.shadows.material.dispose();
}
