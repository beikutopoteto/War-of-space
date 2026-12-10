/* War of Space battle: renderer, scene, stars, grid, fortress asteroid, debris.
   Classic script: top-level names are shared with the other battle/*.js files (loaded in order by index.html). */
/* while the menu is open the battle is paused and its keyboard shortcuts are off */
let menuOpen=true; document.body.classList.add('inmenu');
addEventListener('keydown',e=>{ if(menuOpen){ if(window.WOS_MENU&&WOS_MENU.onKey) WOS_MENU.onKey(e); e.stopImmediatePropagation(); } },true);   // the menu's own keys (prep.js onKey)
const EMB = [
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5 18.5 17h-13Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><ellipse cx="12" cy="13.5" rx="10" ry="3.2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.4 6.6 7 .5-5.4 4.4 1.8 6.9L12 17l-5.8 3.9L8 14 2.6 9.6l7-.5Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="12" cy="12.4" r="2.1" fill="currentColor"/></svg>'
];
document.getElementById('lg0').innerHTML = EMB[0];
document.getElementById('lg1').innerHTML = EMB[1];
/* 0: ours, 1: the enemy, 2: allied fleets that fight beside us but take no orders (green-tinted blue, 案 B, user decision 2026-10-03),
   3: an enemy ace unit (op fleet ace:true, Alvarez's in 第4節): a deep vivid crimson, more vivid than the other enemies (案 C, user decision 2026-10-09) */
const ALLY_HEX = 0x8fe8c0, ACE_HEX = 0xe8001c;
const TEAM_COL = [new THREE.Color(0x7fc8ff), new THREE.Color(0xff6a45), new THREE.Color(ALLY_HEX), new THREE.Color(ACE_HEX)];
EMB[2] = EMB[0]; EMB[3] = EMB[1];
/* the colour slot of a unit: allies and aces are drawn in their own colour; small craft take their carrier's */
const colOf = u => { const c=u.carrier||u; return c.ally ? 2 : c.ace ? 3 : u.team; };
const TEAM_NAME = ['地球連合','惑星共和国'];

/* ---------- light mode (phone / tablet) ---------- */
const WOS_LIGHT = (() => {
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('light') : null;
  if (q === '1') return true;
  if (q === '0') return false;
  // オプションの「画質」（ユーザー指示 2026-12-10）: 低 = この軽量表示、標準 = 今の描画。選んでいなければ端末で自動
  try { const g = JSON.parse(localStorage.getItem('wos.opt') || '{}').graphics; if (g === 'low') return true; if (g === 'std') return false; } catch (e) {}
  const touch = typeof matchMedia === 'function'
    ? (matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches))
    : false;
  const shortSide = Math.min(innerWidth, innerHeight, screen.width || Infinity, screen.height || Infinity);
  return touch && shortSide < 900;
})();
window.WOS_LIGHT = WOS_LIGHT;

/* ---------- renderer / scene ---------- */
const stage = document.getElementById('stage');
const WOS_AA = (() => {
  try { return JSON.parse(localStorage.getItem('wos.opt') || '{}').aa !== 'off'; } catch (e) { return true; }
})();
const renderer = new THREE.WebGLRenderer({antialias:WOS_AA});
renderer.setPixelRatio(WOS_LIGHT ? 1 : Math.min(devicePixelRatio,2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
stage.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05080f);
const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 3000);
const CAM0=new THREE.Vector3(55, 72, 175);
camera.position.copy(CAM0);
const controls = new THREE.OrbitControls(camera, renderer.domElement);
controls.target.set(0,0,24);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.minDistance = 35; controls.maxDistance = 330;
controls.minPolarAngle = THREE.MathUtils.degToRad(2);
controls.maxPolarAngle = Math.PI-0.12;
controls.screenSpacePanning = false;

const ambient = new THREE.AmbientLight(0x3a4a66, 0.9); scene.add(ambient);
const sun = new THREE.DirectionalLight(0xffe2c0, 1.6); sun.position.set(120,80,40); scene.add(sun);
const rim = new THREE.DirectionalLight(0x6fa8ff, 0.7); rim.position.set(-100,30,-120); scene.add(rim);

let composer = null;
try {
  composer = new THREE.EffectComposer(renderer);
  composer.renderTarget1.stencilBuffer=composer.renderTarget2.stencilBuffer=true;   // 第5節: the holes of the base's guns are cut through the rock with the stencil (base.js)
  composer.addPass(new THREE.RenderPass(scene, camera));
  composer.addPass(new THREE.UnrealBloomPass(new THREE.Vector2(512,512), 0.85, 0.45, 0.55));
} catch(e){ composer = null; }

/* stars: they follow the camera with the sky (loop.js), so they always lie behind the Earth and the planets */
const starField=new THREE.Group(); scene.add(starField);
{
  const n=3500, p=new Float32Array(n*3), c=new Float32Array(n*3);
  for(let i=0;i<n;i++){
    const v=new THREE.Vector3().randomDirection ? new THREE.Vector3().randomDirection() : new THREE.Vector3(Math.random()-.5,Math.random()-.5,Math.random()-.5).normalize();
    v.multiplyScalar(1200+Math.random()*400); p.set([v.x,v.y,v.z],i*3);
    const b=.35+Math.random()*.65, w=Math.random(); c.set([b*(.85+.15*w),b*.9,b*(1-.1*w)+.1],i*3);
  }
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(p,3)); g.setAttribute('color',new THREE.BufferAttribute(c,3));
  starField.add(new THREE.Points(g,new THREE.PointsMaterial({size:1.6,sizeAttenuation:false,vertexColors:true})));
}
/* distant planet (the operations without op.sky) */
const farPlanet=new THREE.Group(); scene.add(farPlanet);
{
  const pl=new THREE.Mesh(new THREE.SphereGeometry(260,64,48), new THREE.MeshStandardMaterial({color:0x2c5d8f,roughness:.9,emissive:0x0b1830}));
  pl.position.set(520,-120,-900); farPlanet.add(pl);
  const halo=new THREE.Mesh(new THREE.SphereGeometry(272,64,48), new THREE.ShaderMaterial({
    transparent:true, blending:THREE.AdditiveBlending, depthWrite:false, side:THREE.BackSide,
    vertexShader:'varying vec3 vN;varying vec3 vV;void main(){vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}',
    fragmentShader:'varying vec3 vN;varying vec3 vV;void main(){float f=pow(1.-abs(dot(vN,vV)),3.);gl_FragColor=vec4(vec3(.45,.75,1.)*f*1.2,f);}'
  }));
  halo.position.copy(pl.position); farPlanet.add(halo);
}
/* the sky of an operation (op.sky, user decision 2026-10-11: 案2, the Earth, Moon and Mars four times their true apparent size,
   docs/maps.md 6.5): {sun:[x,y,z] (the sunlight's direction), earth / moon / mars:{pos:[x,y,z], r}}. Positions are from the camera,
   so their apparent size does not change as the view zooms (the group follows the camera, loop.js). Each is lit by the sun only
   (a dark night side; the Earth has city lights there). The Earth uses an embedded land mask; the others use noise. februaria: the base seen from afar (第4節), a grey point like the Moon */
const skyObj=new THREE.Group(); scene.add(skyObj);
const SUN0=new THREE.Vector3(120,80,40);
const skyNoise=`
float h3(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float n3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float v=0., a=.5; for(int i=0;i<6;i++){ v+=a*n3(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=.5; } return v; }`;
let earthLandTex=null;
function earthTexture(){ if(earthLandTex) return earthLandTex;
  const {w,h,bits}=WOS_DATA.earthLand, bin=atob(bits), pixels=new Uint8Array(w*h*4);
  for(let i=0;i<w*h;i++){ const v=((bin.charCodeAt(i>>3)>>(i&7))&1)*255; pixels[i*4]=pixels[i*4+1]=pixels[i*4+2]=v; pixels[i*4+3]=255; }
  earthLandTex=new THREE.DataTexture(pixels,w,h,THREE.RGBAFormat); earthLandTex.magFilter=earthLandTex.minFilter=THREE.LinearFilter;
  earthLandTex.flipY=false; earthLandTex.needsUpdate=true; return earthLandTex;
}
function skyMat(kind){ const uniforms={uSun:{value:new THREE.Vector3(1,0,0)},uKind:{value:kind}};
  if(kind===0) uniforms.uMask={value:earthTexture()};
  return new THREE.ShaderMaterial({uniforms,
  vertexShader:'varying vec3 vN;varying vec3 vP;varying vec3 vV;void main(){vP=position;vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);vV=normalize(cameraPosition-w.xyz);gl_Position=projectionMatrix*viewMatrix*w;}',
  fragmentShader:skyNoise+`
uniform vec3 uSun; uniform float uKind; uniform sampler2D uMask; varying vec3 vN; varying vec3 vP; varying vec3 vV;
void main(){ vec3 n=normalize(vN), p=normalize(vP); float l=dot(n,uSun), day=smoothstep(-.04,.18,l), lit=max(l,0.)*.9+.1*day;
  vec3 c;
  if(uKind<.5){   // the Earth: oceans, land, ice, clouds; city lights on the night side
    vec2 uv=vec2(atan(p.x,p.z)/6.2831853+.5,acos(clamp(p.y,-1.,1.))/3.1415927);
    float land=smoothstep(.35,.65,texture2D(uMask,uv).r+(fbm(p*18.)-.5)*.25);
    float la=asin(clamp(p.y,-1.,1.))*57.29578, lo=atan(p.x,p.z)*57.29578;
    float ice=max(max(smoothstep(80.,82.,la+2.*(n3(p*9.)-.5)),land*step(la,-72.)),land*step(66.,la)*step(-75.,lo)*step(lo,-15.));
    vec3 sea=mix(vec3(.02,.07,.2),vec3(.04,.17,.36),.5);
    vec3 grd=mix(vec3(.36,.31,.2),vec3(.13,.24,.1),smoothstep(.4,.7,fbm(p*5.+2.)));
    c=mix(mix(sea,grd,land),vec3(.85,.9,.95),ice);
    float cl=smoothstep(.5,.78,fbm(p*3.4+vec3(fbm(p*1.5)*2.,0.,0.)));
    c=mix(c,vec3(.95),cl*.85)*lit;
    float city=land*(1.-ice)*smoothstep(.66,.74,fbm(p*14.))*(1.-cl)*(1.-smoothstep(-.12,.02,l));
    c+=vec3(1.,.72,.38)*city*.4;
    float f=pow(1.-max(dot(n,normalize(vV)),0.),2.5); c+=vec3(.35,.6,1.)*f*smoothstep(-.25,.35,l)*1.1;   // the thin bright air at the limb
  } else if(uKind<1.5){   // the Moon: grey highlands and dark seas
    float m=fbm(p*2.6+5.), cr=fbm(p*11.);
    c=mix(vec3(.55,.54,.52),vec3(.25,.25,.26),smoothstep(.48,.6,m))*(0.8+.35*cr)*lit;
  } else {   // Mars: rust, with darker ground and a white cap
    float m=fbm(p*3.+1.); c=mix(vec3(.72,.33,.16),vec3(.42,.2,.12),smoothstep(.45,.65,m)); c=mix(c,vec3(.95,.92,.88),smoothstep(.86,.92,p.y))*lit;
  }
  gl_FragColor=vec4(c,1.); }`}); }
function skyHalo(r){ return new THREE.Mesh(new THREE.SphereGeometry(r*1.046,64,32),new THREE.ShaderMaterial({uniforms:{uSun:{value:new THREE.Vector3(1,0,0)}},
  transparent:true, blending:THREE.AdditiveBlending, depthWrite:false, side:THREE.BackSide,
  vertexShader:'varying vec3 vN;varying vec3 vV;void main(){vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);vV=normalize(cameraPosition-w.xyz);gl_Position=projectionMatrix*viewMatrix*w;}',
  fragmentShader:'uniform vec3 uSun;varying vec3 vN;varying vec3 vV;void main(){float f=pow(1.-abs(dot(normalize(vN),normalize(vV))),3.);float l=smoothstep(-.3,.4,dot(normalize(vN),uSun));gl_FragColor=vec4(vec3(.4,.7,1.)*f*l*1.3,f*l);}'})); }
/* 第6節 (user decision 2026-10-24, 見本の案C: 案B with the long shape): a body coming closer (b.grow) is a unit sphere scaled to its radius
   (b.sq the three axes' ratio, b.rot its turn [x,y,z] in radians), with a faint glow round it (b.glow: an additive sprite, a radial
   gradient, SKY_GLOW times the radius across and never under SKY_GLOW_MIN) so it reads as a point of light, not a star, while it is small.
   Its radius at clock hour t is 1050 × tan(θ/2), θ = grow.deg × grow.d ÷ (grow.d − grow.v × (t − grow.from)) × 4 (docs/maps.md 6.5);
   growSky(t) sets it (loop.js, every frame). 第4節's quiet point (no grow) is drawn as before */
const SKY_GLOW=5, SKY_GLOW_MIN=14;
let skyGrow=[], skyGlowTex=null;
function glowTex(){ if(skyGlowTex) return skyGlowTex; const c=document.createElement('canvas'); c.width=c.height=128; const x=c.getContext('2d'), g=x.createRadialGradient(64,64,0,64,64,64);
  g.addColorStop(0,'rgba(255,248,235,.85)'); g.addColorStop(.18,'rgba(240,235,225,.35)'); g.addColorStop(1,'rgba(240,235,225,0)'); x.fillStyle=g; x.fillRect(0,0,128,128);
  return skyGlowTex=new THREE.CanvasTexture(c); }
function growR(G,t){ const k=Math.max(G.d*.01,G.d-G.v*(t-G.from)); return 1050*Math.tan(G.deg*G.d/k*4/2*Math.PI/180); }
function growSky(t){ for(const o of skyGrow){ const r=growR(o.G,t), q=o.sq; o.m.scale.set(r*q[0],r*q[1],r*q[2]); if(o.glow){ const s=Math.max(SKY_GLOW_MIN,r*SKY_GLOW); o.glow.scale.set(s,s,1); } } }
/* UTC subsolar longitude and approximate declination. The projected north axis points up;
   its component toward the sun is needed to place the subsolar point at that latitude. */
function earthOrientation(m,sd,date,minutes){
  const day=(date-Date.UTC(date.getUTCFullYear(),0,0))/86400000+Math.floor(minutes/1440);
  const dec=23.44*Math.sin(2*Math.PI*(day-80)/365.2422)*Math.PI/180, lon=(12-minutes/60)*Math.PI/12;
  const north=new THREE.Vector3(0,1,0).addScaledVector(sd,-sd.y).normalize().multiplyScalar(Math.cos(dec)).addScaledVector(sd,Math.sin(dec));
  const noon=sd.clone().addScaledVector(north,-Math.sin(dec)).normalize(), east=new THREE.Vector3().crossVectors(north,noon);
  const z=noon.multiplyScalar(Math.cos(lon)).addScaledVector(east,-Math.sin(lon));
  const x=new THREE.Vector3().crossVectors(north,z);
  m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,north,z));
}
function buildSky(S){
  for(const m of [...skyObj.children]){ skyObj.remove(m); m.geometry.dispose(); m.material.dispose(); }
  skyGrow=[];
  farPlanet.visible=!S; sun.position.copy(S&&S.sun?new THREE.Vector3(...S.sun):SUN0); if(!S) return;
  const sd=sun.position.clone().normalize();
  [['earth',0,96],['moon',1,48],['februaria',1,16],['mars',2,32]].forEach(([k,kind,seg])=>{ const b=S[k]; if(!b) return;
    const G=b.grow, m=new THREE.Mesh(new THREE.SphereGeometry(G?1:b.r,G?48:seg,G?24:seg/2),skyMat(kind)); m.position.set(...b.pos); m.material.uniforms.uSun.value.copy(sd); m.renderOrder=-2; skyObj.add(m);
    if(kind===0){ if(b.r<10) m.rotation.y=Math.atan2(-b.pos[0],-b.pos[2])-20*Math.PI/180;
      else { const parts=op.date.match(/A\.E\.\s*(\d+)\.(\d+)\.(\d+)/), date=new Date(Date.UTC(+parts[1]+2054,+parts[2]-1,+parts[3]));
        const turn=()=>earthOrientation(m,sd,date,clockMin(opClock())); turn();
        m.onBeforeRender=()=>{ turn(); m.updateMatrixWorld(true); }; }
      const h=skyHalo(b.r); h.position.copy(m.position); h.material.uniforms.uSun.value.copy(sd); skyObj.add(h); }
    if(!G) return;
    if(b.rot) m.rotation.set(...b.rot);
    let glow=null; if(b.glow){ glow=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex(),transparent:true,blending:THREE.AdditiveBlending,depthWrite:false}));
      glow.position.copy(m.position); glow.renderOrder=-1; skyObj.add(glow); }
    skyGrow.push({m,glow,G,sq:b.sq||[1,1,1]}); });
  if(skyGrow.length) growSky(skyGrow[0].G.from);
}

/* tactical grid plane */
const gridMat = new THREE.ShaderMaterial({
  transparent:true, depthWrite:false, extensions:{derivatives:true},
  uniforms:{uTime:{value:0},uZone:{value:1},uC:{value:new THREE.Vector2()},uFrame:{value:0},uR:{value:215},uSq:{value:1}},
  vertexShader:'varying vec2 vP;void main(){vP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:`
    varying vec2 vP; uniform float uTime, uZone, uFrame, uR, uSq; uniform vec2 uC;
    float ln(float x,float w){float d=abs(fract(x-.5)-.5)/max(fwidth(x),1e-4);return 1.-min(d/w,1.);}
    void main(){
      float r=length(vP);
      vec2 wP=vP+uC;   /* the squares stay put in space while the plane follows a moving field (uC) */
      /* uSq (the grid option, prep.js WOS_OPT.grid; 2026-11-05): 1 = squares over the whole plane and rings only round the selected fleet
         (units.js layer), 0 = the rings and spokes here and squares round the selected fleet */
      float cell=mix(10.,15.,uSq);   /* the squares as the base: 15 a side, fading out in rings from the field's centre over a wide range */
      float sq=max(ln(wP.x/cell,1.),ln(wP.y/cell,1.))*mix(.16,.5,uSq)*mix(1.,1.-smoothstep(30.,350.,r),uSq);
      float ring=(r<161.)?ln(r/20.,1.6)*.75*(1.-uSq):0.;
      float ang=atan(vP.y,vP.x)/6.2831853*12.;
      float rad=ln(ang,1.3)*.45*smoothstep(9.,14.,r)*(1.-uSq);
      float fade=1.-smoothstep(130.,260.,r);
      vec3 cyan=vec3(.5,.8,1.);
      vec3 col=cyan; float a=max(sq*mix(fade,1.,uSq),max(ring,rad)*fade);
      float zone=(1.-smoothstep(39.6,40.,r))*uZone;
      float edge=ln(r/40.,2.2)*step(30.,r)*step(r,50.)*uZone;
      col=mix(col,vec3(1.,.42,.3),zone*.85);
      a=max(a,zone*.13);
      a+=edge*(.9+.1*sin(uTime*2.));
      float frame=ln(r/uR,1.6)*step(uR-15.,r)*step(r,uR+15.)*uFrame;   /* the edge of a field that moves with the convoy (or of a stage's field) */
      a=max(a,frame*.55);
      col=mix(col,vec3(1.,.45,.32),edge);
      gl_FragColor=vec4(col*1.15,a*.95);
    }`
});
gridMat.side=THREE.DoubleSide;
const grid = new THREE.Mesh(new THREE.PlaneGeometry(1400,1400), gridMat);   // wide enough for the edge of a larger field (op.fieldR 480 off the centre by 120: 第5節)
grid.rotation.x = -Math.PI/2; scene.add(grid);

/* fortress asteroid */
function rock(radius, detail, seed, squash){
  const g=new THREE.IcosahedronGeometry(radius,detail), pos=g.attributes.position, v=new THREE.Vector3();
  const h=(x,y,z)=>{const s=Math.sin(x*127.1+y*311.7+z*74.7+seed)*43758.5453;return s-Math.floor(s);};
  for(let i=0;i<pos.count;i++){
    v.fromBufferAttribute(pos,i); const d=v.clone().normalize();
    let k=1+.16*Math.sin(3.1*d.x+seed)*Math.sin(2.7*d.y+1.3*seed)*Math.cos(2.2*d.z)
          +.09*Math.sin(7*d.x+2*d.z+seed)*Math.sin(6*d.y)
          +.05*(h(Math.round(d.x*14),Math.round(d.y*14),Math.round(d.z*14))-.5);
    v.copy(d).multiplyScalar(radius*k); v.x*=squash[0]; v.y*=squash[1]; v.z*=squash[2];
    pos.setXYZ(i,v.x,v.y,v.z);
  }
  g.computeVertexNormals(); return g;
}
const rockMat = new THREE.MeshStandardMaterial({color:0x4a423b, roughness:1, metalness:0, flatShading:true});
const fortressObj = new THREE.Group();
const capRock = new THREE.Mesh(rock(9,4,1.7,[1.25,.62,1.15]), rockMat); capRock.position.y=2.5;
const stemRock = new THREE.Mesh(rock(5,3,4.2,[.9,1.05,.9]), rockMat); stemRock.position.set(.5,-4.5,.6);
fortressObj.add(capRock, stemRock);
{ // port lights
  const n=60,p=new Float32Array(n*3);
  for(let i=0;i<n;i++){const a=Math.random()*Math.PI*2,y=-2+Math.random()*3; p.set([Math.cos(a)*10.6,y,Math.sin(a)*9.6],i*3);}
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(p,3));
  fortressObj.add(new THREE.Points(g,new THREE.PointsMaterial({color:0xffb070,size:.55,transparent:true,blending:THREE.AdditiveBlending})));
}
fortressObj.position.y=3; scene.add(fortressObj);

/* relay station (中継ステーション): a hub, a turning habitat ring on spokes, solar wings and a docking arm */
const stationObj=new THREE.Group(), stationRing=new THREE.Group();
{
  const hull=new THREE.MeshStandardMaterial({color:0x8a96a8,metalness:.6,roughness:.4}), dark=new THREE.MeshStandardMaterial({color:0x3a4658,metalness:.5,roughness:.6});
  const panel=new THREE.MeshStandardMaterial({color:0x1d3f7a,emissive:0x16306a,emissiveIntensity:.5,metalness:.4,roughness:.3});
  const hub=new THREE.Mesh(new THREE.CylinderGeometry(2.2,2.2,7,16),hull); stationObj.add(hub);
  const cap=new THREE.Mesh(new THREE.SphereGeometry(2.3,16,10),dark); cap.position.y=3.6; stationObj.add(cap);
  const ring=new THREE.Mesh(new THREE.TorusGeometry(10,1.1,10,48),hull); ring.rotation.x=Math.PI/2; stationRing.add(ring);
  for(let i=0;i<4;i++){ const sp=new THREE.Mesh(new THREE.BoxGeometry(.5,.5,10),dark); sp.rotation.y=i*Math.PI/2; sp.position.set(Math.sin(i*Math.PI/2)*5,0,Math.cos(i*Math.PI/2)*5); stationRing.add(sp); }
  stationObj.add(stationRing);
  [-1,1].forEach(s=>{ const arm=new THREE.Mesh(new THREE.BoxGeometry(9,.3,.3),dark); arm.position.set(s*6.5,-2.8,0); stationObj.add(arm);
    const w=new THREE.Mesh(new THREE.BoxGeometry(6,.12,3.2),panel); w.position.set(s*11.5,-2.8,0); stationObj.add(w); });
  const dock=new THREE.Mesh(new THREE.BoxGeometry(1.2,1.2,7),dark); dock.position.set(0,-2,5.5); stationObj.add(dock);
  const n=40,p=new Float32Array(n*3); for(let i=0;i<n;i++){ const a=i/n*Math.PI*2; p.set([Math.cos(a)*10,.9*(i%2?1:-1),Math.sin(a)*10],i*3); }
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(p,3));
  stationRing.add(new THREE.Points(g,new THREE.PointsMaterial({color:0xbfe4ff,size:.5,transparent:true,blending:THREE.AdditiveBlending})));
}
stationObj.position.y=3; stationObj.visible=false; scene.add(stationObj);

/* departure point (離脱点) for escort operations: a slowly turning ring on the plane */
const exitObj=new THREE.Group();
{
  const m=new THREE.MeshBasicMaterial({color:0x9fe8c8,transparent:true,opacity:.55,depthWrite:false,side:THREE.DoubleSide});
  const r=new THREE.Mesh(new THREE.RingGeometry(9,9.6,64),m); r.rotation.x=-Math.PI/2; exitObj.add(r);
  for(let i=0;i<4;i++){ const t=new THREE.Mesh(new THREE.PlaneGeometry(2.4,.5),m); t.rotation.x=-Math.PI/2; t.rotation.z=i*Math.PI/2; t.position.set(Math.cos(i*Math.PI/2)*11,0,Math.sin(i*Math.PI/2)*11); exitObj.add(t); }
}
exitObj.visible=false; scene.add(exitObj);
/* the place of the current stage (op.phases, 第5節): a larger blue ring our fleets are told to go to */
const spotObj=new THREE.Group();
{
  const m=new THREE.MeshBasicMaterial({color:0x6fb8ff,transparent:true,opacity:.5,depthWrite:false,side:THREE.DoubleSide});
  const r=new THREE.Mesh(new THREE.RingGeometry(16,16.8,72),m); r.rotation.x=-Math.PI/2; spotObj.add(r);
  for(let i=0;i<4;i++){ const t=new THREE.Mesh(new THREE.PlaneGeometry(3.2,.6),m); t.rotation.x=-Math.PI/2; t.rotation.z=i*Math.PI/2; t.position.set(Math.cos(i*Math.PI/2)*19,0,Math.sin(i*Math.PI/2)*19); spotObj.add(t); }
}
spotObj.visible=false; scene.add(spotObj);

/* plasma clouds (プラズマ雲): left by D-RAMS exhaust. A soft pale glow, a few overlapping puffs each;
   the battle uses one sphere per cloud (data: {pos:[x,z], alt, r}). A cloud the camera is inside fades (loop.js) */
const cloudObj=new THREE.Group(); scene.add(cloudObj);
const cloudGeo=new THREE.IcosahedronGeometry(1,3);
function cloudMat(){ return new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,
  uniforms:{uOp:{value:1},uTime:{value:0}},
  vertexShader:'varying vec3 vN;varying vec3 vV;varying vec3 vW;void main(){vN=normalize(normalMatrix*normal);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vec4 mv=viewMatrix*w;vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}',
  fragmentShader:'varying vec3 vN;varying vec3 vV;varying vec3 vW;uniform float uOp,uTime;void main(){float f=pow(abs(dot(vN,vV)),1.8);float n=.65+.35*sin(vW.x*.11+uTime*.15)*sin(vW.y*.13-uTime*.1)*sin(vW.z*.09);gl_FragColor=vec4(vec3(.62,.58,.95),f*n*.17*uOp);}'}); }
function buildClouds(list){
  for(const m of [...cloudObj.children]){ cloudObj.remove(m); m.material.dispose(); }
  const out=[];
  (list||[]).forEach((c,i)=>{ const at=new THREE.Vector3(c.pos[0],c.alt||0,c.pos[1]), mat=cloudMat();
    const rnd=k=>{ const x=Math.sin((i+1)*91.7+k*13.3)*43758.5453; return x-Math.floor(x); };
    for(let k=0;k<5;k++){ const m=new THREE.Mesh(cloudGeo,mat), r=k?c.r*(.45+.25*rnd(k)):c.r;
      if(k) m.position.set((rnd(k+5)-.5)*c.r,(rnd(k+9)-.5)*c.r*.6,(rnd(k+13)-.5)*c.r);
      m.position.add(at); m.scale.set(r*(1+.15*rnd(k+2)),r*(.75+.2*rnd(k+3)),r); cloudObj.add(m); }
    out.push({c:at,r:c.r,mat}); });
  return out;
}

/* debris field */
let fieldRocks;
{
  const n=160, m=new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1,0), rockMat, n), o=new THREE.Object3D();
  for(let i=0;i<n;i++){
    const a=Math.random()*Math.PI*2, r=18+Math.pow(Math.random(),.7)*120;
    o.position.set(Math.cos(a)*r,(Math.random()-.5)*60,Math.sin(a)*r);
    o.rotation.set(Math.random()*6,Math.random()*6,Math.random()*6);
    const s=.3+Math.random()*Math.random()*2.4; o.scale.set(s,s*.8,s*1.1); o.updateMatrix(); m.setMatrixAt(i,o.matrix);
  }
  scene.add(m); fieldRocks=m;
}

/* a large body in the middle of the field (op.body: 第4節 the resource satellite Denali): a big asteroid with lit habitat blocks,
   a docking frame by the spaceport and a ring where the carrier lands. The civilian zone around each block is a faint amber shell
   (op.civil.r). Data: {r, blocks:[{pos:[x,z], alt}], port:{pos, alt, r}} */
const bodyObj=new THREE.Group(); bodyObj.visible=false; scene.add(bodyObj);
const ZONE_HEX=0xffb347;   // 仮: the civilian zone colour (shown to the user as a sample before it is fixed)
/* the body's rock: darker than the fortress so a large lit face does not glare */
const bodyMat=new THREE.MeshStandardMaterial({color:0x2f2b28, roughness:1, metalness:0, flatShading:true});
function zoneMat(){ return new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,
  uniforms:{uTime:{value:0}},
  vertexShader:'varying vec3 vN;varying vec3 vV;void main(){vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}',
  fragmentShader:'varying vec3 vN;varying vec3 vV;uniform float uTime;void main(){float f=pow(1.-abs(dot(vN,vV)),2.2);gl_FragColor=vec4(vec3(1.,.7,.28),f*(.22+.04*sin(uTime*1.3))+.012);}'}); }
let bodyZoneMats=[], bodyCore=null;
/* the body's centre (op.body.c [x,y,z]; 第5節 Februaria lies outside the field to the south). Shape and buildings are made around it */
const bodyC=new THREE.Vector3();
/* the rock's surface in the direction of p from the body's centre (a ray from outside toward the centre): {point, normal, d} (d: its distance from the centre) */
const _bray=new THREE.Raycaster(), _bd=new THREE.Vector3();
function bodyHit(p,R){ _bd.copy(p).sub(bodyC); if(_bd.lengthSq()<1e-6) _bd.set(0,0,1); _bd.normalize();
  _bray.set(_bd.clone().multiplyScalar(R*3).add(bodyC),_bd.clone().negate()); const h=bodyCore&&_bray.intersectObject(bodyCore)[0];
  return h?{point:h.point,normal:h.face.normal.clone(),d:h.point.distanceTo(bodyC)}:{point:_bd.clone().multiplyScalar(R).add(bodyC),normal:_bd.clone(),d:R}; }
/* the distance of the surface from the body's centre in the direction of p (p in world coordinates) */
function bodySurface(p,R){ if(bodyShape){ _bd.copy(p).sub(bodyC); if(_bd.lengthSq()<1e-6) _bd.set(0,0,1); return bodyShape.R(_bd.normalize()); } return bodyHit(p,R).d; }
/* the body's shape (op.body; 第4節 Denali, user decision 2026-10-09): a lumpy squashed rock with a lobe bulging out of it (B.lobe {c:[x,y,z], r}),
   a crater for each town (B.craterA, radians), one big open-pit mine cut in terraces (B.mine {dir:[x,y,z], a, depth, steps}), and trenches
   joining the towns to each other and to the mine (the towns' railway, B.groove {w, depth}). It is a radius for each direction from the
   centre, so the surface is known anywhere without a ray (bodyShape.R) */
let bodyShape=null;
function makeBodyShape(B){
  const R0=B.r, sq=B.sq||[1.08,.78,1], seed=B.seed??3.3, C=new THREE.Vector3(...(B.c||[0,0,0]));
  const dir=a=>new THREE.Vector3(...a).normalize(), towns=(B.blocks||[]).map(b=>B.c?new THREE.Vector3(b.pos[0],b.alt||0,b.pos[1]).sub(C).normalize():new THREE.Vector3(b.pos[0],(b.alt||0)*.4,b.pos[1]).normalize());
  const L=B.lobe&&{c:new THREE.Vector3(...B.lobe.c),r:B.lobe.r};
  const craters=towns.map(d=>({d,a:B.craterA||.3,depth:2.6,rim:.7,steps:0}));
  const M=B.mine&&{d:dir(B.mine.dir),a:B.mine.a,depth:B.mine.depth,rim:1,steps:B.mine.steps||0}; if(M) craters.push(M);
  const G=B.groove||{w:.045,depth:1.3}, grooves=[];
  towns.forEach((a,i)=>{ towns.forEach((b,j)=>{ if(j>i) grooves.push([a,b]); }); if(M) grooves.push([a,M.d]); });
  /* small impact craters and boulders all over the rock, so it looks rough rather than smooth (user decision 2026-10-10; number and sizes 仮).
     None on a town or the mine */
  const pits=[], hs=k=>{ const x=Math.sin(k*91.7+17.3)*43758.5453; return x-Math.floor(x); };
  const nPit=B.pits||48, pitA=B.pitA||1, crag=B.crag||1;
  for(let k=0;pits.length<nPit&&k<nPit*6;k++){ const z=hs(k)*2-1, a=hs(k+.5)*Math.PI*2, s=Math.sqrt(1-z*z), d=new THREE.Vector3(s*Math.cos(a),z,s*Math.sin(a));
    const a0=(.05+hs(k+.25)*.11)*pitA; if(craters.some(c=>d.angleTo(c.d)<c.a*1.3+a0*1.3)) continue;
    pits.push({d,a:a0,depth:a0*R0*.22,rim:a0*R0*.07,bump:k%3===0}); }
  const _n=new THREE.Vector3();
  function base(d){
    let r=R0/Math.sqrt((d.x/sq[0])**2+(d.y/sq[1])**2+(d.z/sq[2])**2);
    r*=1+.12*Math.sin(3.1*d.x+seed)*Math.sin(2.7*d.y+1.3*seed)*Math.cos(2.2*d.z)+.07*Math.sin(7*d.x+2*d.z+seed)*Math.sin(6*d.y)+.02*Math.sin(13*d.x+5*d.y+1.7)*Math.sin(11*d.z-4*d.x+.4)*Math.sin(9*d.y+3*d.z);
    if(L){ const b=d.dot(L.c), disc=b*b-L.c.lengthSq()+L.r*L.r; if(disc>0) r=Math.max(r,b+Math.sqrt(disc)); }
    return r; }
  /* the fracture faces: planes at random directions, each cutting a little off the rock (number and depth 仮) */
  const facets=[]; for(let k=0;k<70;k++){ const z=hs(k+300)*2-1, a=hs(k+300.5)*Math.PI*2, s=Math.sqrt(1-z*z), n=new THREE.Vector3(s*Math.cos(a),z,s*Math.sin(a));
    facets.push({n,h:base(n)*(.93+.05*hs(k+300.25))}); }
  function R(d){
    let r=base(d);
    /* flat fracture faces sliced off the rock, and a little sharp-crested noise: the ゴツゴツ */
    for(const f of facets){ const c=d.dot(f.n); if(c>.25) r=Math.min(r,f.h/c); }
    const rg=(f,o)=>1-Math.abs(Math.sin(f*d.x+o)*Math.sin(f*.9*d.y+2*o)*Math.sin(f*1.1*d.z-o)*1.6+Math.sin(f*1.3*(d.x+d.z)+.5*o)*.5);
    r+=R0*(.025*rg(7,1.2)+.012*rg(13,4.1)-.02);
    if(B.fine) r+=B.fine*(rg(60,2.3)+.5*rg(140,.7)-.8);   // a large body: finer sharp-crested roughness (in field units)
    for(const c of pits){ const t=Math.acos(Math.min(1,d.dot(c.d)));
      if(c.bump){ if(t<c.a) r+=c.depth*.7*crag*Math.pow(Math.cos(Math.PI/2*t/c.a),crag>1?2.2:1); continue; }   // a boulder (B.crag: taller and sharper crags)
      if(t<c.a) r-=c.depth*(1-(t/c.a)**2); else if(t<c.a*1.4) r+=c.rim*Math.sin(Math.PI*(t-c.a)/(c.a*.4)); }
    let inCrater=false;
    for(const c of craters){ const t=Math.acos(Math.min(1,d.dot(c.d)));
      if(t<c.a){ inCrater=true; const k=1-t/c.a; r-=c.steps?c.depth*Math.min(1,Math.ceil(k*c.steps*1.3)/c.steps):c.depth*Math.min(1,k*2.2); }
      else if(t<c.a*1.3) r+=c.rim*Math.sin(Math.PI*(t-c.a)/(c.a*.3)); }
    /* the trenches run between the craters, not through their floors */
    if(!inCrater) for(const [a,b] of grooves){ _n.crossVectors(a,b).normalize(); const off=Math.asin(Math.min(1,Math.abs(d.dot(_n))));
      if(off<G.w&&Math.acos(Math.min(1,d.dot(a)))+Math.acos(Math.min(1,d.dot(b)))<Math.acos(Math.min(1,a.dot(b)))+.02) r-=G.depth*Math.min(1,2*(1-off/G.w)); }
    return r; }
  /* a body much larger than the field (B.face): only the side facing the field is made, finely (a cap around B.face, B.faceA radians) */
  let g;
  let cap=null;   // the cap's grid (widthSegments W, heightSegments H, its angle A, the turn q from +y to B.face): base.js finds the rendered surface from it
  if(B.face){ cap={W:B.seg?B.seg[0]:360,H:B.seg?B.seg[1]:120,A:B.faceA||.9,q:new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),dir(B.face))};
    g=new THREE.SphereGeometry(1,cap.W,cap.H,0,Math.PI*2,0,cap.A); g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(cap.q)); }
  else g=new THREE.IcosahedronGeometry(1,56);   // fine enough for the trenches (about 63,000 faces)
  /* the rest of it, the side away from the field (2026-10-15, user decision: make the back too), coarser. It starts on the cap's edge with
     as many points around, so the two meet without a gap, and the normals along the seam are shared so no line shows. It is only seen,
     not hit (the rays and the push-out use the cap and R) */
  let back=null;
  if(B.face){ const W=B.seg?B.seg[0]:360, A=B.faceA||.9, rows=Math.max(12,Math.round((B.seg?B.seg[1]:120)*(Math.PI-A)/A/1.5));
    back=new THREE.SphereGeometry(1,W,rows,0,Math.PI*2,A,Math.PI-A); back.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),dir(B.face)))); }
  const v=new THREE.Vector3();
  for(const geo of back?[g,back]:[g]){ const pos=geo.attributes.position;
    for(let i=0;i<pos.count;i++){ v.fromBufferAttribute(pos,i).normalize(); v.multiplyScalar(R(v)); pos.setXYZ(i,v.x,v.y,v.z); }
    geo.computeVertexNormals(); }
  if(back){ const W=B.seg?B.seg[0]:360, H=B.seg?B.seg[1]:120, gn=g.attributes.normal, bn=back.attributes.normal;
    for(let ix=0;ix<=W;ix++){ const i=H*(W+1)+ix; v.fromBufferAttribute(gn,i).add(_bd.fromBufferAttribute(bn,ix)).normalize(); gn.setXYZ(i,v.x,v.y,v.z); bn.setXYZ(ix,v.x,v.y,v.z); } }
  return {R,geo:g,back,cap,towns,craters,grooves,mine:M};
}
function buildBody(B,zoneR){
  for(const m of [...bodyObj.children]){ bodyObj.remove(m); m.traverse(x=>{ if(x.geometry&&x.geometry!==cloudGeo) x.geometry.dispose(); }); }
  bodyZoneMats=[]; bodyCore=null; bodyShape=null; bodyObj.visible=!!B; bodyC.set(0,0,0); bodyObj.position.set(0,0,0); if(!B) return;
  if(B.c){ bodyC.set(...B.c); bodyObj.position.copy(bodyC); }
  bodyShape=makeBodyShape(B);
  const core=new THREE.Mesh(bodyShape.geo,bodyMat); bodyObj.add(core); bodyObj.updateMatrixWorld(true); bodyCore=core;
  if(bodyShape.back) bodyObj.add(new THREE.Mesh(bodyShape.back,bodyMat));   // the far side (seen only)
  const hull=new THREE.MeshStandardMaterial({color:0x8a8f99,metalness:.5,roughness:.5}), dark=new THREE.MeshStandardMaterial({color:0x3b4250,metalness:.4,roughness:.7});
  const ring=(r0,r1,col,op)=>{ const m=new THREE.Mesh(new THREE.RingGeometry(r0,r1,64),new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:op,depthWrite:false,side:THREE.DoubleSide})); m.rotation.x=-Math.PI/2; return m; };
  (B.blocks||[]).forEach((b,i)=>{ if(b.gate) return;   // a gate of the base (第5節): no town on its crater floor; the gate is built in base.js
    const at=new THREE.Vector3(b.pos[0],b.alt||0,b.pos[1]).sub(bodyC), g=new THREE.Group();
    /* a town of small habitat modules set into the rock, facing outward: blocks of different heights on a loose grid, joined by
       round tubes low down and by bridges across their tops only, with warm window lights (user decision 2026-10-09) */
    const mods=[], tube=(a,b,r)=>{ const d=b.clone().sub(a), m=new THREE.Mesh(new THREE.CylinderGeometry(r,r,d.length(),10),hull);
      m.position.copy(a).add(b).multiplyScalar(.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize()); g.add(m); };
    for(let gx=0;gx<5;gx++) for(let gz=0;gz<4;gz++){ const k=gx*4+gz+i*7; if((k*7)%11===3||(gx===0||gx===4)&&(gz===0||gz===3)) continue;
      const w=.5+((k*37)%5)*.12, h=.5+((k*53)%6)*.32, x=(gx-2)*1.45+((k*13)%3-1)*.18, z=(gz-1.5)*1.5+((k*17)%3-1)*.18;
      const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,w*(1+((k*29)%3)*.25)),k%4?hull:dark); m.position.set(x,h/2-.3,z); g.add(m); mods.push({x,z,h}); }
    mods.forEach((a,p)=>mods.forEach((b,q)=>{ if(q<=p) return; const d=Math.hypot(a.x-b.x,a.z-b.z); if(d>1.75) return;
      if((p+q)%2) tube(new THREE.Vector3(a.x,.05,a.z),new THREE.Vector3(b.x,.05,b.z),.12);   // a round tube low between neighbours
      else { const y=Math.min(a.h,b.h)-.3+.06; const br=new THREE.Mesh(new THREE.BoxGeometry(.16,.1,d),dark); br.position.set((a.x+b.x)/2,y,(a.z+b.z)/2);   // a bridge across the tops
        br.rotation.y=Math.atan2(b.x-a.x,b.z-a.z); g.add(br); } }));
    /* B.dark (第6節, 2026-10-24): the people are gone and the windows are dark */
    if(!B.dark){ const n=46,p=new Float32Array(n*3); for(let k=0;k<n;k++){ const m=mods[k%mods.length]; p.set([m.x+(Math.random()-.5)*.6,Math.random()*m.h-.25,m.z+(Math.random()-.5)*.6],k*3); }
      const pg=new THREE.BufferGeometry(); pg.setAttribute('position',new THREE.BufferAttribute(p,3));
      g.add(new THREE.Points(pg,new THREE.PointsMaterial({color:0xffc27a,size:.42,transparent:true,blending:THREE.AdditiveBlending}))); }
    /* the town sits on the floor of its crater, facing out from the centre */
    const on=bodyShape.towns[i]; g.position.copy(on).multiplyScalar(bodyShape.R(on)-.25); g.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),on); bodyObj.add(g);
    /* where the railway trenches leave the crater, a dark tunnel mouth in the crater wall */
    bodyShape.grooves.forEach(([a,b])=>{ const from=a===on?a:b===on?b:null; if(!from) return; const to=from===a?b:a;
      const ax=new THREE.Vector3().crossVectors(from,to).normalize(), d=from.clone().applyAxisAngle(ax,(B.craterA||.3)*.82);
      const m=new THREE.Mesh(new THREE.BoxGeometry(1.1,.9,1.6),dark); m.position.copy(d).multiplyScalar(bodyShape.R(d)-.2);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d); bodyObj.add(m); });
    if(zoneR){ const mat=zoneMat(), z=new THREE.Mesh(new THREE.SphereGeometry(zoneR,40,24),mat); z.position.copy(at); bodyObj.add(z); bodyZoneMats.push(mat);
      const r=ring(zoneR-.35,zoneR,ZONE_HEX,.5); r.position.set(at.x,at.y,at.z); bodyObj.add(r); } });
  /* thin pipes laid over the rock from town to town, beside the railway trenches (user decision 2026-10-10; thickness and spacing 仮).
     Two pipes side by side on one side of the trench, following the surface a little above it, on small posts */
  /* by a gate of the base (第5節, 2026-10-16) the pipes start clear of it (GATE_PIPE craters out), and none runs past a third crater
     (the pipes from the west gate to the east one would cross the middle gate) */
  const T=bodyShape.towns, ca=B.craterA||.3, GATE_PIPE=1.6, isGate=i=>!!(B.blocks[i]&&B.blocks[i].gate);
  T.forEach((a,i)=>T.forEach((b,j)=>{ if(j<=i) return;
    const n=new THREE.Vector3().crossVectors(a,b).normalize(), ang=a.angleTo(b);
    if((isGate(i)||isGate(j))&&T.some((c,k)=>k!==i&&k!==j&&Math.abs(Math.asin(Math.min(1,Math.abs(c.dot(n)))))<ca*3&&c.angleTo(a)<ang&&c.angleTo(b)<ang)) return;
    const s0=isGate(i)?GATE_PIPE:.55, s1=isGate(j)?GATE_PIPE:.55;
    [[ca*.25,.1],[ca*.31,.08]].forEach(([off,rad],w)=>{ const pts=[];
      const ds=[], rs=[]; for(let k=0;k<=48;k++){ const th=ca*s0+(ang-ca*(s0+s1))*k/48, d=a.clone().applyAxisAngle(n,th).addScaledVector(n,off).normalize(); ds.push(d); rs.push(bodyShape.R(d)); }
      /* the pipe runs level over small pits: the highest ground nearby, never below the rock */
      ds.forEach((d,k)=>{ let h=0; for(let q=Math.max(0,k-2);q<=Math.min(48,k+2);q++) h=Math.max(h,rs[q]); pts.push(d.clone().multiplyScalar(h+.45)); });
      bodyObj.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),96,rad,6,false),w?dark:hull));
      for(let k=4;k<48;k+=6){ const p=pts[k], up=p.clone().normalize(), post=new THREE.Mesh(new THREE.BoxGeometry(.14,.6,.14),dark);
        post.scale.y=(p.length()-bodyShape.R(up)+.3)/.6; post.position.copy(up).multiplyScalar((p.length()+bodyShape.R(up)-.3)/2); post.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),up); bodyObj.add(post); } }); }));
  /* the open-pit mine: work lights on its terraces (none on a dark body, B.dark) and a few machines on the floor */
  if(bodyShape.mine){ const M=bodyShape.mine, n=70, p=new Float32Array(n*3), q=new THREE.Quaternion(), v=new THREE.Vector3();
    const ax=new THREE.Vector3().crossVectors(M.d,new THREE.Vector3(0,1,0)).normalize();
    if(!B.dark){ for(let k=0;k<n;k++){ q.setFromAxisAngle(M.d,Math.random()*Math.PI*2); v.copy(M.d).applyAxisAngle(ax,Math.random()*M.a*.95).applyQuaternion(q); v.multiplyScalar(bodyShape.R(v)+.3); p.set([v.x,v.y,v.z],k*3); }
      const pg=new THREE.BufferGeometry(); pg.setAttribute('position',new THREE.BufferAttribute(p,3));
      bodyObj.add(new THREE.Points(pg,new THREE.PointsMaterial({color:0xffd27a,size:.45,transparent:true,blending:THREE.AdditiveBlending}))); }
    for(let k=0;k<5;k++){ q.setFromAxisAngle(M.d,k*1.3); v.copy(M.d).applyAxisAngle(ax,M.a*(.15+.12*k)).applyQuaternion(q);
      const m=new THREE.Mesh(new THREE.BoxGeometry(.9,.6,1.5),k%2?hull:dark); m.position.copy(v).multiplyScalar(bodyShape.R(v)+.3); m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),v); bodyObj.add(m); } }
  if(B.port){ const P=B.port, at=new THREE.Vector3(P.pos[0],P.alt||0,P.pos[1]).sub(bodyC);
    /* the spaceport: a docking frame reaching out of the rock toward the landing ring */
    const toward=(B.c?at.clone():at.clone().setY(0)).normalize(), base=toward.clone().multiplyScalar(bodyShape.R(toward)-1);
    const arm=new THREE.Mesh(new THREE.BoxGeometry(1.4,1.4,at.distanceTo(base)),dark); arm.position.copy(base).lerp(at,.5); arm.lookAt(at); bodyObj.add(arm);
    const pad=new THREE.Mesh(new THREE.CylinderGeometry(P.r*.55,P.r*.62,.6,8),hull); pad.position.copy(at).setY(at.y-1.6); bodyObj.add(pad);
    if(!B.dark){ const l=ring(P.r-.4,P.r,0x9fe8c8,.7); l.position.set(at.x,at.y+.1,at.z); bodyObj.add(l); } }   // the landing ring's light: off on a dark body
}
/* mining debris (op.debris, 第4節): gravel and slag from Denali's mines along its orbit, a thick, curved, lumpy mass made of
   overlapping clouds that no line of sight passes through (user decision 2026-10-09). It is tilted from the battle plane
   (op.debrisTilt degrees, about the east-west axis), so each cloud is flattened along that tilted plane. Each cloud {pos:[x,z], alt, r}:
   a faint dusty haze and many small, irregular tumbling rocks */
const debrisObj=new THREE.Group(); scene.add(debrisObj);
const debrisMat=new THREE.MeshStandardMaterial({color:0x3a342e, roughness:1, metalness:0, flatShading:true});
/* a few lumpy rock shapes, squashed and stretched differently, so no two pieces look alike */
const debrisGeos=[[1.3,.7,.9],[.8,.6,1.5],[1.1,1,.7],[1.6,.55,.8]].map((sq,i)=>rock(1,1,2.1+i*1.7,sq));
function dustMat(){ return new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,
  uniforms:{uOp:{value:1},uTime:{value:0}},
  vertexShader:'varying vec3 vN;varying vec3 vV;varying vec3 vW;void main(){vN=normalize(normalMatrix*normal);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vec4 mv=viewMatrix*w;vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}',
  fragmentShader:'varying vec3 vN;varying vec3 vV;varying vec3 vW;uniform float uOp,uTime;void main(){float f=pow(abs(dot(vN,vV)),1.5);float n=.7+.3*sin(vW.x*.17+uTime*.08)*sin(vW.z*.13-uTime*.06);gl_FragColor=vec4(vec3(.55,.5,.44),f*n*.2*uOp);}'}); }
let debrisMats=[];
function buildDebris(list,tiltDeg=0){
  for(const m of [...debrisObj.children]){ debrisObj.remove(m); if(m.geometry!==cloudGeo&&!debrisGeos.includes(m.geometry)) m.geometry.dispose(); }
  debrisMats=[]; if(!list||!list.length) return;
  const tilt=tiltDeg*Math.PI/180, q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),tilt);   // tilted about the east-west axis: the north side is higher
  let n=0; list.forEach(c=>n+=Math.round(c.r*c.r*.9));
  const per=Math.ceil(n/debrisGeos.length)+1, meshes=debrisGeos.map(g=>{ const m=new THREE.InstancedMesh(g,debrisMat,per); m.count=0; return m; }), o=new THREE.Object3D(), v=new THREE.Vector3();
  list.forEach((c,i)=>{ const at=new THREE.Vector3(c.pos[0],c.alt||0,c.pos[1]), mat=dustMat(); debrisMats.push(mat);
    const d=new THREE.Mesh(cloudGeo,mat); d.position.copy(at); d.quaternion.copy(q); d.scale.set(c.r*1.05,c.r*.7,c.r*1.05); debrisObj.add(d);
    for(let j=Math.round(c.r*c.r*.9);j>0;j--){ const a=Math.random()*Math.PI*2, r=c.r*Math.pow(Math.random(),.7);
      v.set(Math.cos(a)*r,(Math.random()+Math.random()-1)*c.r*.55,Math.sin(a)*r).applyQuaternion(q).add(at);
      o.position.copy(v); o.rotation.set(Math.random()*6,Math.random()*6,Math.random()*6);
      const z=.15+Math.pow(Math.random(),3)*1.7; o.scale.set(z,z*(.6+Math.random()*.5),z*(.8+Math.random()*.6)); o.updateMatrix();
      const m=meshes[(Math.random()*meshes.length)|0]; if(m.count<per) m.setMatrixAt(m.count++,o.matrix); } });
  meshes.forEach(m=>debrisObj.add(m));
}
