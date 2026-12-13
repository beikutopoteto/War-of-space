/* 見本だけ: 盤 shaoguan の山崩れと落ちた橋の跡（ゲームには入れていない。ruins.cjs が実行時にページへ足す）。
   形は低ポリ（面ごとに1つの向き・1つの色）。単位は盤の中の km（groundBoard の中。高さも km、0.001 = 1 m）。
   window.SAMPLE_RUINS = { landslide(slide, variant), bridge(spec, variant), clear() }。戻り値は三角形数と各部品の高さ差（m） */
(function(){
  const d=()=>groundData();
  const W=()=>d().meta.widthKm,H=()=>d().meta.heightKm;
  const lx=x=>x-W()/2,lz=y=>H()/2-y; // 盤の km → groundBoard の中の座標
  let root=null;
  const ray=new THREE.Raycaster(),down=new THREE.Vector3(0,-1,0);
  let terrainMeshes=null;
  // 描画している地面の三角網（groundMesh: renderOrder === -3）に当てて正確な高さを取る（川の水面もこの網の上）
  function surfY(x,y){
    if(!terrainMeshes){
      const gm=groundBoard.children.filter(m=>m.isMesh&&!m.isInstancedMesh&&m.renderOrder===-3);
      terrainMeshes=gm.length?gm:groundBoard.children.filter(m=>m.isMesh&&!m.isInstancedMesh&&!(m.material&&m.material.isShaderMaterial)&&m.geometry.attributes.position.count>1000);
    }
    groundBoard.updateMatrixWorld(true);
    const p=new THREE.Vector3(lx(x),50,lz(y)).applyMatrix4(groundBoard.matrixWorld);
    ray.set(p,down);
    const hit=ray.intersectObjects(terrainMeshes,false)[0];
    if(!hit)return groundElevation(x,y)/GROUND_SCALE;
    return groundBoard.worldToLocal(hit.point.clone()).y;
  }
  const rnd=seed=>()=>{seed=seed*16807%2147483647;return (seed-1)/2147483646;};
  const col=(hex,k=1)=>{const c=new THREE.Color(hex);return [c.r*k,c.g*k,c.b*k];};
  // 三角形の束（頂点非共有なのでフラットシェーディング）
  function Tris(){this.p=[];this.c=[];}
  Tris.prototype.tri=function(a,b,c,rgb){
    this.p.push(...a,...b,...c);for(let i=0;i<3;i++)this.c.push(...rgb);
  };
  Tris.prototype.quad=function(a,b,c,e,rgb,rgb2){this.tri(a,b,c,rgb);this.tri(a,c,e,rgb2||rgb);};
  Tris.prototype.quadUp=function(a,b,c,e,rgb,rgb2){
    const ny=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
    if(ny>=0)this.quad(a,b,c,e,rgb,rgb2); else this.quad(a,e,c,b,rgb,rgb2);
  };
  Tris.prototype.mesh=function(cast=true){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.c,3));
    g.computeVertexNormals();
    const m=new THREE.Mesh(g,new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true,side:THREE.DoubleSide}));
    m.castShadow=cast;m.receiveShadow=true;return m;
  };
  function frame(o,u){return {o,u,v:[-u[1],u[0]]};}
  const P=(f,a,c,h)=>[lx(f.o[0]+f.u[0]*a+f.v[0]*c),h,lz(f.o[1]+f.u[1]*a+f.v[1]*c)];
  // 断面を a0→a1 へ押し出す（h0, h1 は両端の上面基準高さ）
  function extrude(T,f,sec,a0,a1,h0,h1,rgbSide,rgbTop,rgbEnd,opt={}){
    const n=sec.length,shift=opt.shift||((c,h,end)=>0);
    const topTest=opt.topTest||((i)=>sec[i][1]>=0&&sec[(i+1)%n][1]>=0&&Math.abs(sec[i][1]-sec[(i+1)%n][1])<1e-6);
    const sideColor=opt.sideColor||((i)=>topTest(i)?rgbTop:rgbSide);
    const at=(i,end)=>{const [c,h]=sec[i%n];const a=end?a1:a0;return P(f,a+shift(c,h,end),c,(end?h1:h0)+h);};
    for(let i=0;i<n;i++)T.quad(at(i,0),at(i+1,0),at(i+1,1),at(i,1),sideColor(i));
    for(let i=1;i<n-1;i++){T.tri(at(0,0),at(i+1,0),at(i,0),rgbEnd);T.tri(at(0,1),at(i,1),at(i+1,1),rgbEnd);}
  }
  // 高さ差の統計（メートル単位。負=地面・水面より下に埋まっている、0=ちょうど接している、正=浮いている）
  function Stat(){this.min=Infinity;this.max=-Infinity;this.n=0;}
  Stat.prototype.add=function(diffKm){const m=diffKm*1000;if(m<this.min)this.min=m;if(m>this.max)this.max=m;this.n++;};
  Stat.prototype.out=function(){return this.n?{minM:+this.min.toFixed(2),maxM:+this.max.toFixed(2),n:this.n}:null;};

  // 低ポリの岩（下端が必ず地面より下へ埋まるように置く）
  function rock(T,x,y,r,rng,rgb,stat){
    const g=new THREE.IcosahedronGeometry(r,0),p=g.attributes.position;
    const base=surfY(x,y),squash=.50+rng()*.24;
    const v=[];for(let i=0;i<p.count;i++)v.push([p.getX(i)*(0.74+rng()*.52),p.getY(i)*squash*(0.78+rng()*.42),p.getZ(i)*(0.74+rng()*.52)]);
    const key=i=>[p.getX(i),p.getY(i),p.getZ(i)].map(n=>n.toFixed(4)).join(),seen=new Map();
    for(let i=0;i<p.count;i++){const k=key(i);if(seen.has(k))v[i]=seen.get(k);else seen.set(k,v[i]);}
    // 中心を地面の高さ付近に置き、下半分が地面にしっかり埋まるようにする
    const yOff=r*squash*.08;
    let minY=Infinity;
    for(let i=0;i<p.count;i+=3){
      const k=.82+rng()*.3,c=rgb.map(n=>n*k);
      const pts=[0,1,2].map(j=>{const py=base+v[i+j][1]+yOff;if(py<minY)minY=py;return [lx(x)+v[i+j][0],py,lz(y)+v[i+j][2]];});
      T.tri(...pts,c);
    }
    if(stat)stat.add(minY-base);
    g.dispose();
  }
  // 低い土砂の盛り上がり（側面なし、外周は地面より -0.0025 km = -2.5 m へ埋める、頂点は +0.005 km = +5 m 以内）
  function mound(T,x,y,rx,ry,h,ang,rng,rgb,stat){
    const NR=10,ca=Math.cos(ang),sa=Math.sin(ang);
    const pt=(rr,a,dh)=>{
      const dx=(rr*rx*Math.cos(a))*ca-(rr*ry*Math.sin(a))*sa;
      const dy=(rr*rx*Math.cos(a))*sa+(rr*ry*Math.sin(a))*ca;
      const sy=surfY(x+dx,y+dy);
      return {p:[lx(x+dx),sy+dh,lz(y+dy)],dh};
    };
    const top=pt(0,0,h);
    const mid=[],out=[];
    for(let i=0;i<NR;i++){
      const a=i/NR*Math.PI*2+(rng()-.5)*.16;
      mid.push(pt(.52+rng()*.10,a,h*(.42+rng()*.16)));
      const o=pt(1.06+rng()*.12,a,-.0025);
      out.push(o);
      if(stat)stat.add(o.dh);
    }
    for(let i=0;i<NR;i++){
      const j=(i+1)%NR;
      T.tri(top.p,mid[i].p,mid[j].p,rgb.map(n=>n*(.86+rng()*.24)));
      T.quadUp(mid[i].p,out[i].p,out[j].p,mid[j].p,rgb.map(n=>n*(.82+rng()*.22)),rgb.map(n=>n*(.80+rng()*.22)));
    }
  }
  // 倒れた木: 根元を地面より下に少し埋め、幹の先も実際の斜面高さに沿わせて寝かせる（絶対に浮かせない）
  function addFallenTree(T,x,y,dir,scale,rng,stat){
    const dl=Math.hypot(dir[0],dir[1])||1,ux=dir[0]/dl,uy=dir[1]/dl;
    const L=.25*scale,r0=.016*scale,r1=.008*scale;
    const tipX=x+ux*L,tipY=y+uy*L;
    const yRoot=surfY(x,y)-.002; // 根元は地面より 2 m 下に埋める
    const yTip=surfY(tipX,tipY)+.003; // 先端（樹冠側）は地面すれすれ（下端が地面に接する）
    // 3D 空間の根元→先端ベクトル
    const vx=lx(tipX)-lx(x),vy=yTip-yRoot,vz=lz(tipY)-lz(y);
    const vl=Math.hypot(vx,vy,vz)||1;
    const ax=vx/vl,ay=vy/vl,az=vz/vl;
    // 横軸 (px, 0, pz) と上軸 (qx, qy, qz)
    const hl=Math.hypot(ax,az)||1,px=-az/hl,pz=ax/hl;
    const qx=-ay*pz,qy=ax*pz-az*px,qz=ay*px;
    const ox=lx(x),oy=yRoot,oz=lz(y);
    const pt=(s,u,v)=>[ox+ax*s+px*u+qx*v, oy+ay*s+qy*v, oz+az*s+pz*u+qz*v];
    if(stat){
      stat.add((yRoot-r0)-surfY(x,y)); // 根元下端と地面の差
      const midY=(yRoot+yTip)/2-r1;
      stat.add(Math.min(0,midY-surfY((x+tipX)/2,(y+tipY)/2)));
    }
    const trunkRgb=col('#6b4c30'),rootRgb=col('#583c24'),leaf1=col('#3d6336'),leaf2=col('#4c7540');
    const N=5,bRing=[],tRing=[];
    for(let i=0;i<N;i++){
      const a=i/N*Math.PI*2;
      bRing.push(pt(-.018*scale,Math.cos(a)*r0,Math.sin(a)*r0));
      tRing.push(pt(vl*.88,Math.cos(a)*r1,Math.sin(a)*r1));
    }
    for(let i=0;i<N;i++){
      const j=(i+1)%N,k=.84+rng()*.28;
      T.quad(bRing[i],bRing[j],tRing[j],tRing[i],trunkRgb.map(n=>n*k));
    }
    // 枝を1本横に伸ばす
    const br0=pt(vl*.52,0,0),br1=pt(vl*.74,.050*scale,.006*scale);
    for(let i=0;i<4;i++){
      const a=i/4*Math.PI*2,b=(i+1)/4*Math.PI*2,rb=.005*scale;
      const p0=[br0[0]+px*Math.cos(a)*rb,br0[1]+Math.sin(a)*rb,br0[2]+pz*Math.cos(a)*rb];
      const p1=[br0[0]+px*Math.cos(b)*rb,br0[1]+Math.sin(b)*rb,br0[2]+pz*Math.cos(b)*rb];
      T.tri(p0,p1,br1,trunkRgb.map(n=>n*.9));
    }
    // 根株（地面に半分埋める）
    const rootC=pt(-.012*scale,0,0);
    const gR=new THREE.IcosahedronGeometry(.022*scale,0),pR=gR.attributes.position;
    for(let i=0;i<pR.count;i+=3){
      const k=.82+rng()*.28;
      T.tri(...[0,1,2].map(j=>[rootC[0]+pR.getX(i+j)*.8,rootC[1]+pR.getY(i+j)*.65,rootC[2]+pR.getZ(i+j)*.8]),rootRgb.map(n=>n*k));
    }
    gR.dispose();
    // 樹冠（小さめ、地面に接するように低め）
    const addBlob=(sOff,uOff,vOff,rx,ry,rz,rgb)=>{
      const g=new THREE.IcosahedronGeometry(1,0),p=g.attributes.position;
      const c=pt(sOff,uOff,vOff);
      for(let i=0;i<p.count;i+=3){
        const k=.82+rng()*.26;
        T.tri(...[0,1,2].map(j=>{
          const bx=p.getX(i+j)*rx,by=p.getY(i+j)*ry,bz=p.getZ(i+j)*rz;
          return [c[0]+ax*by+px*bx+qx*bz, c[1]+ay*by+qy*bz, c[2]+az*by+pz*bx+qz*bz];
        }),rgb.map(n=>n*k));
      }
      g.dispose();
    };
    addBlob(vl*.88,0,.005*scale,.048*scale,.056*scale,.038*scale,leaf1);
    addBlob(vl*.74,.036*scale,.006*scale,.034*scale,.038*scale,.028*scale,leaf2);
  }
  function hideTrees(test){
    let hidden=0;
    groundBoard.traverse(m=>{
      if(!m.isInstancedMesh||m.userData.groundObject!=='forest')return;
      const mt=new THREE.Matrix4(),pos=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();
      for(let i=0;i<m.count;i++){m.getMatrixAt(i,mt);mt.decompose(pos,q,s);const x=pos.x+W()/2,y=H()/2-pos.z;if(test(x,y)){mt.makeScale(0,0,0);m.setMatrixAt(i,mt);hidden++;}}
      m.instanceMatrix.needsUpdate=true;
    });
    return hidden;
  }
  function segDist(x,y,p0,p1){
    const vx=p1[0]-p0[0],vy=p1[1]-p0[1],l2=vx*vx+vy*vy||1e-9;
    const t=Math.max(0,Math.min(1,((x-p0[0])*vx+(y-p0[1])*vy)/l2));
    return Math.hypot(x-(p0[0]+vx*t),y-(p0[1]+vy*t));
  }
  function addRoot(){if(!root){root=new THREE.Group();root.userData.groundObject='sampleRuins';groundBoard.add(root);}return root;}
  function clear(){if(root){groundBoard.remove(root);root.traverse(m=>{if(m.geometry)m.geometry.dispose();});root=null;}}

  /* 山崩れ（A / B）:
     各頂点で描画地面メッシュの高さ surfY を取り、縁は -2.5 m（地面の中へ消える）、内側も +1〜5 m 以内。
     側面や段を作らず、赤土面自体の castShadow を切って浮いた影が出ないようにする。 */
  function landslide(slide,variant){
    const R=addRoot(),T=new THREE.Group();R.add(T);
    const rng=rnd(variant==='B'?7731:5531);
    const cx0=slide.x,cy0=slide.y;
    const ends=d().objects.roads.flatMap(r=>[r.points[0],r.points[r.points.length-1]]).filter(p=>Math.hypot(p[0]-cx0,p[1]-cy0)<.75);
    const hasRoad=ends.length>=2;
    const roadMid=hasRoad?[(ends[0][0]+ends[1][0])/2,(ends[0][1]+ends[1][1])/2]:[cx0,cy0];
    let bestTop=[roadMid[0]-.45,roadMid[1]+.35],bestElev=-1e9;
    for(let k=0;k<24;k++){
      const ang=k/24*Math.PI*2;
      const tx=roadMid[0]+Math.cos(ang)*.55,ty=roadMid[1]+Math.sin(ang)*.55;
      const el=surfY(tx,ty);
      if(el>bestElev){bestElev=el;bestTop=[tx,ty];}
    }
    const ddx=roadMid[0]-bestTop[0],ddy=roadMid[1]-bestTop[1],dl=Math.hypot(ddx,ddy)||1;
    const u=[ddx/dl,ddy/dl];
    const topPt=[bestTop[0]+u[0]*.05,bestTop[1]+u[1]*.05];
    const botPt=[roadMid[0]+u[0]*.16,roadMid[1]+u[1]*.16];
    const L=Math.hypot(botPt[0]-topPt[0],botPt[1]-topPt[1]);
    const f=frame(topPt,u);
    const halfAt=t=>.12+.13*Math.sin(Math.min(1,t*1.12)*Math.PI*.52)*(t>.85?1-(t-.85)*1.8:1);
    const red=col('#a0583a'),upperRed=col('#89472c'),scarpRgb=variant==='B'?col('#562818'):col('#6f3622');

    // 高さ差の計測器
    const stRim=new Stat(),stInner=new Stat(),stScarpEdge=new Stat(),stMound=new Stat(),stRock=new Stat(),stTree=new Stat();
    const stMeshDiff=new Stat(); // surfY と groundElevation の差（参考）

    const tris=new Tris();
    const NA=18,NC=12,grid=[];
    // 内側も地面から数 m 以内（最大 4.5 m）に抑え、縁で滑らかに地面以下 (-2.5 m) へ消す
    const thick=(t,s,x,y)=>{
      const lobe=Math.exp(-(((t-.78)/.22)**2))*.0028+.0010;
      const roadBump=hasRoad?Math.exp(-((segDist(x,y,ends[0],ends[1])/.12)**2))*.0022:0;
      const fadeS=Math.pow(Math.max(0,1-s*s),1.3);
      const fadeT=Math.pow(Math.sin(Math.min(1,Math.max(0,t))*Math.PI),.85);
      return (lobe+roadBump)*fadeS*fadeT;
    };
    for(let i=0;i<=NA;i++){
      const t=i/NA,a=L*t,row=[];
      for(let j=0;j<=NC;j++){
        const s=-1+2*j/NC;
        const rim=(i===0||i===NA||j===0||j===NC);
        const aa=a+(rim?0:(rng()-.5)*.014);
        const cc=s*halfAt(t)+(rim?0:(rng()-.5)*.014);
        const x=topPt[0]+u[0]*aa+f.v[0]*cc,y=topPt[1]+u[1]*aa+f.v[1]*cc;
        const sy=surfY(x,y);
        stMeshDiff.add(sy-groundElevation(x,y)/GROUND_SCALE);
        const dh=rim?-.0025:(.0006+thick(t,s,x,y)*(0.85+rng()*.3));
        if(rim)stRim.add(dh); else stInner.add(dh);
        row.push([lx(x),sy+dh,lz(y)]);
      }
      grid.push(row);
    }
    for(let i=0;i<NA;i++)for(let j=0;j<NC;j++){
      const k1=.84+rng()*.24,k2=.84+rng()*.24,t=(i+.5)/NA;
      const base=t<.24?upperRed:red;
      tris.tri(grid[i][j],grid[i+1][j],grid[i+1][j+1],base.map(n=>n*k1));
      tris.tri(grid[i][j],grid[i+1][j+1],grid[i][j+1],base.map(n=>n*k2));
    }
    // 上端の滑落崖（控えめな段差 7〜11 m。外縁と内側の底は地面より -2.5 m 下へ埋める）
    const arc=[],NS=12,scarpH=variant==='B'?.011:.007;
    const rc=halfAt(.06)*1.02,ra=.085;
    for(let k=0;k<=NS;k++){
      const ang=-Math.PI*.48+Math.PI*.96*k/NS;
      const aBase=.075-Math.cos(ang)*ra,cBase=Math.sin(ang)*rc;
      const nx=-Math.cos(ang),nc=Math.sin(ang);
      const ptAC=(da,dc)=>[topPt[0]+u[0]*(aBase+da)+f.v[0]*(cBase+dc),topPt[1]+u[1]*(aBase+da)+f.v[1]*(cBase+dc)];
      const [xo,yo]=ptAC(nx*.075,nc*.075);
      const [xc,yc]=ptAC(nx*.015,nc*.015);
      const [xi,yi]=ptAC(-nx*.045,-nc*.045);
      const taper=Math.sin(k/NS*Math.PI);
      const hk=Math.pow(taper,.75)*(0.85+rng()*.25);
      const dhOut=-.0025,dhBot=-.0025;
      stScarpEdge.add(dhOut);stScarpEdge.add(dhBot);
      arc.push({
        out:[lx(xo),surfY(xo,yo)+dhOut,lz(yo)],
        top:[lx(xc),surfY(xc,yc)+scarpH*hk-.002*(1-taper),lz(yc)],
        bot:[lx(xi),surfY(xi,yi)+dhBot,lz(yi)]
      });
    }
    for(let k=0;k<NS;k++){
      const s=.82+rng()*.28;
      tris.quad(arc[k].bot,arc[k+1].bot,arc[k+1].top,arc[k].top,scarpRgb.map(n=>n*s),scarpRgb.map(n=>n*s*.92));
      tris.quadUp(arc[k].top,arc[k+1].top,arc[k+1].out,arc[k].out,upperRed.map(n=>n*(.84+rng()*.2)));
    }
    // 赤土の面は地面に沿う面なので castShadow=false にして浮いた影を防ぐ
    let count=0;T.add(tris.mesh(false));count+=tris.p.length/9;

    const lumps=new Tris(),treeTris=new Tris();
    if(hasRoad){
      const [p0,p1]=ends;
      const rdx=p1[0]-p0[0],rdy=p1[1]-p0[1],rAng=Math.atan2(rdy,rdx);
      // 道を塞ぐ低い土砂の山（高さ 5〜7 m、縁は -2.5 m で地面に埋める）
      for(let k=0;k<3;k++){
        const tt=.28+k*.22+(rng()-.5)*.04;
        const mx=p0[0]+rdx*tt+(rng()-.5)*.03,my=p0[1]+rdy*tt+(rng()-.5)*.03;
        mound(lumps,mx,my,.11+rng()*.03,.085+rng()*.025,.005+rng()*.0025,rAng+(rng()-.5)*.4,rng,col('#a85e3e'),stMound);
      }
      // 道の上の岩（地面にしっかり埋める）
      const roadRockN=variant==='B'?10:5;
      for(let k=0;k<roadRockN;k++){
        const tt=.18+k*(.64/roadRockN)+(rng()-.5)*.05;
        const rx=p0[0]+rdx*tt+(rng()-.5)*.07,ry=p0[1]+rdy*tt+(rng()-.5)*.07;
        const sz=variant==='B'?(.024+rng()*.022):(.018+rng()*.015);
        rock(lumps,rx,ry,sz,rng,col(rng()<.5?'#856e5f':'#965a3e',.95),stRock);
      }
      // 道の上を横切る倒木（根元が地面に埋まり、先端も斜面高さに寝る）
      for(let k=0;k<3;k++){
        const tt=.26+k*.24+(rng()-.5)*.05;
        const bx=p0[0]+rdx*tt-u[0]*(.11+rng()*.04),by=p0[1]+rdy*tt-u[1]*(.11+rng()*.04);
        const ang=Math.atan2(u[1],u[0])+(rng()-.5)*.38;
        addFallenTree(treeTris,bx,by,[Math.cos(ang),Math.sin(ang)],.85+rng()*.2,rng,stTree);
      }
    }
    // 斜面の中腹に倒れた木（3本）
    for(let k=0;k<3;k++){
      const t=.22+k*.18+(rng()-.5)*.05;
      const a=L*t,c=(k%2===0?-1:1)*(.18+rng()*.32)*halfAt(t);
      const bx=topPt[0]+u[0]*a+f.v[0]*c,by=topPt[1]+u[1]*a+f.v[1]*c;
      const ang=Math.atan2(u[1],u[0])+(rng()-.5)*.45;
      addFallenTree(treeTris,bx,by,[Math.cos(ang),Math.sin(ang)],.80+rng()*.2,rng,stTree);
    }
    // 斜面上の岩塊
    const slopeRockN=variant==='B'?22:5;
    for(let k=0;k<slopeRockN;k++){
      const t=variant==='B'?(.08+rng()*.74):(.10+rng()*.32);
      const a=L*t,c=(rng()-.5)*1.4*halfAt(t);
      const rx=topPt[0]+u[0]*a+f.v[0]*c,ry=topPt[1]+u[1]*a+f.v[1]*c;
      const sz=variant==='B'?(.018+(1-t)*.022+rng()*.016):(.016+rng()*.012);
      rock(lumps,rx,ry,sz,rng,col(rng()<.55?'#857265':(rng()<.5?'#6f5d52':'#92593e')),stRock);
    }
    T.add(lumps.mesh(true));count+=lumps.p.length/9;
    T.add(treeTris.mesh(true));count+=treeTris.p.length/9;
    const hidden=hideTrees((x,y)=>{
      const a=(x-topPt[0])*u[0]+(y-topPt[1])*u[1],c=(x-topPt[0])*f.v[0]+(y-topPt[1])*f.v[1];
      return a>-.06&&a<L+.06&&Math.abs(c)<halfAt(Math.max(0,Math.min(1,a/L)))+.06;
    });
    return {
      tris:Math.round(count),hiddenTrees:hidden,down:u,lengthKm:L,
      center:[(topPt[0]+botPt[0])/2,(topPt[1]+botPt[1])/2],
      topElevM:Math.round(bestElev*1000),roadElevM:Math.round(surfY(roadMid[0],roadMid[1])*1000),
      clearanceM:{
        rim:stRim.out(),
        innerTop:stInner.out(),
        scarpEdge:stScarpEdge.out(),
        moundEdge:stMound.out(),
        rockBottom:stRock.out(),
        treeRootBottom:stTree.out(),
        surfVsGridElev:stMeshDiff.out()
      }
    };
  }

  /* 道路の線と川の中心線（CatmullRomCurve3: terrain.js の描画と同じ）の交点 */
  function riverRoadCross(riverId,e0,e1){
    const river=d().water.rivers.find(r=>r.id===riverId);
    const path=new THREE.CatmullRomCurve3(river.points.map(p=>new THREE.Vector3(p[0],p[1],0)),false,'centripetal');
    const pts=path.getPoints((river.points.length-1)*8);
    const rx=e1[0]-e0[0],ry=e1[1]-e0[1],rLen=Math.hypot(rx,ry)||1,ru=[rx/rLen,ry/rLen];
    let best=null;
    for(let i=0;i<pts.length-1;i++){
      const ax=pts[i].x,ay=pts[i].y,bx=pts[i+1].x,by=pts[i+1].y;
      const sx=bx-ax,sy=by-ay,det=rx*sy-ry*sx;
      if(Math.abs(det)<1e-9)continue;
      const t=((ax-e0[0])*sy-(ay-e0[1])*sx)/det;
      const s=((ax-e0[0])*ry-(ay-e0[1])*rx)/det;
      if(s>=0&&s<=1&&t>=-.5&&t<=1.5){
        const cx=ax+sx*s,cy=ay+sy*s;
        const distMid=Math.hypot(cx-(e0[0]+e1[0])/2,cy-(e0[1]+e1[1])/2);
        const idx=(i+s)/(pts.length-1)*(river.widths.length-1),k=Math.floor(idx);
        const w=river.widths[k]*(1-(idx-k))+river.widths[Math.min(k+1,river.widths.length-1)]*(idx-k);
        const sLen=Math.hypot(sx,sy)||1;
        const sinTh=Math.max(.45,Math.abs(ru[0]*sy-ru[1]*sx)/sLen);
        if(!best||distMid<best.distMid)best={x:cx,y:cy,width:w,sinTh,distMid,u:ru};
      }
    }
    return best;
  }

  /* 落ちた橋の跡:
     - 両岸の残った桁の上面を、その点の道（地面）の高さに合わせる（浮き 0）。
     - 橋台は上面を道の高さに合わせ、下端を地面より -10 m 下へ埋める。
     - 川の中の橋脚と切り株は、下端を水面（描画地面メッシュの高さ）より -10 m 下まで伸ばす。
     - 落ちた桁も、水に刺さる先端が水面より -10 m 下まで続くようにする。 */
  function bridge(spec,variant){
    const R=addRoot(),G=new THREE.Group();R.add(G);
    const rng=rnd(spec.wide?(variant==='B'?921:821):(variant==='B'?621:521));
    const [e0,e1]=spec.ends;
    const cross=riverRoadCross(spec.river,e0,e1);
    const mx=cross?cross.x:spec.x,my=cross?cross.y:spec.y;
    const u=cross?cross.u:[(e1[0]-e0[0])/Math.hypot(e1[0]-e0[0],e1[1]-e0[1]),(e1[1]-e0[1])/Math.hypot(e1[0]-e0[0],e1[1]-e0[1])];
    const rw=cross?cross.width:groundRiverAt(mx,my,d().water.rivers.find(r=>r.id===spec.river)).width;
    const waterSpan=rw/(cross?cross.sinTh:1);
    const halfWater=waterSpan/2;
    const bankPad=spec.wide?.09:.065;
    const half=halfWater+bankPad;
    const f=frame([mx,my],u);
    const g=a=>surfY(mx+u[0]*a,my+u[1]*a);
    // ゲームの川の水面の描画は groundMesh の高さそのもの
    const waterAt=a=>g(a);
    const water=waterAt(0);
    // 両岸の道の高さに合わせる（川の中央寄りだけごくわずかに水面 +8〜10 m を確保し、両岸の端は道の高さぴたり）
    const gL=g(-half),gR=g(half);
    const deckEndL=gL+.0008,deckEndR=gR+.0008; // 両岸の端は道（地面）とほぼツライチ（+0.8 m = 舗装厚のみ）
    const deckMid=Math.max((gL+gR)/2+.001,water+(spec.wide?.011:.0085)); // 川の上は水面から 8.5〜11 m
    const deckAt=a=>{
      const t=Math.min(1,Math.abs(a)/half);
      const endH=a<0?deckEndL:deckEndR;
      // 両岸の端 (t=1) で道の高さ、川の上 (t<=0.7) で水平の橋桁高さへ滑らかに繋ぐ
      const blend=t<=.7?0:(t-.7)/.3;
      return deckMid*(1-blend)+endH*blend;
    };

    const stAbutBot=new Stat(),stAbutTop=new Stat(),stPierBot=new Stat(),stStumpBot=new Stat(),stFallenTip=new Stat(),stDebrisBot=new Stat();

    const w=spec.wide?.135:.075,th=spec.wide?.007:.005;
    const concTop=col('#e2dcd0'),concSide=col('#b6b1a5'),concDark=col('#8e897f');
    const broken=col('#53504a'),pier=col('#c5c0b4'),asphalt=col('#96938c');
    const sec=spec.wide?
      [[-w/2,0],[-w/2,-th*.55],[-w*.36,-th*1.45],[w*.36,-th*1.45],[w/2,-th*.55],[w/2,0],[w/2,.0045],[w/2-.012,.0045],[w/2-.012,.001],[-w/2+.012,.001],[-w/2+.012,.0045],[-w/2,.0045]]:
      [[-w/2,0],[-w/2,-th*.5],[-w*.34,-th*1.35],[w*.34,-th*1.35],[w/2,-th*.5],[w/2,0]];
    const sideColorFor=i=>{
      if(spec.wide){
        if(i===8)return asphalt;
        if(i===6||i===10)return concTop;
        if(i===2)return concDark;
        return concSide;
      }else{
        if(i===5)return concTop;
        if(i===2)return concDark;
        return concSide;
      }
    };
    const T=new THREE.Group();G.add(T);const tris=new Tris();
    const girder=(a0,a1,jag0,jag1)=>{
      extrude(tris,f,sec,a0,a1,deckAt(a0),deckAt(a1),concSide,concTop,broken,{
        sideColor:sideColorFor,
        shift:(c,h,end)=>{const j=end?jag1:jag0;return j?j*(c/w+.5)*(end?-1:1)*(h<-th?.35:1):0;}
      });
    };
    // 落ちた桁（先端を水面より -10 m 以上下へ伸ばし、水に刺さって続くようにする）
    const fallen=(a,h,l,pitch,yaw,cShift,jagEnd)=>{
      const n=sec.length,ca=Math.cos(pitch),sa=Math.sin(pitch),cy=Math.cos(yaw),sy=Math.sin(yaw);
      const pt=(i,s)=>{
        const [c,hh]=sec[i%n];
        const along=s*ca*cy-c*sy,acr=s*ca*sy+c*cy+cShift,hgt=h+s*sa+hh*ca;
        const j=(s!==0&&jagEnd)?jagEnd*(c/w+.5):0;
        return P(f,a+along+j*ca*Math.sign(l),acr,hgt);
      };
      for(let i=0;i<n;i++){
        if(l>=0)tris.quad(pt(i,0),pt(i+1,0),pt(i+1,l),pt(i,l),sideColorFor(i));
        else tris.quad(pt(i,l),pt(i+1,l),pt(i+1,0),pt(i,0),sideColorFor(i));
      }
      for(let i=1;i<n-1;i++){
        if(l>=0){tris.tri(pt(0,0),pt(i+1,0),pt(i,0),broken);tris.tri(pt(0,l),pt(i,l),pt(i+1,l),broken);}
        else{tris.tri(pt(0,0),pt(i,0),pt(i+1,0),broken);tris.tri(pt(0,l),pt(i+1,l),pt(i,l),broken);}
      }
      // 水に刺さる先端 (s=l) の下端高さと水面の差を記録
      const tipA=a+l*ca*cy,tipWater=waterAt(tipA);
      const tipMinY=Math.min(...sec.map(([,hh])=>h+l*sa+hh*ca));
      stFallenTip.add(tipMinY-tipWater);
    };
    // 橋脚・切り株（下端を水面の 10 m 下へ伸ばす）
    const pierAt=(a,stumpH)=>{
      const wa=waterAt(a);
      const hb=wa-.010; // 水面の 10 m 下（川底の想定）
      const ht=stumpH?(wa+stumpH):(deckAt(a)-th*1.4);
      if(stumpH)stStumpBot.add(hb-wa); else stPierBot.add(hb-wa);
      const col6=(c,rx,rz,hExtra=0)=>{
        const n=6,topH=ht+hExtra;
        for(let i=0;i<n;i++){
          const a0=i/n*Math.PI*2,a1=(i+1)/n*Math.PI*2,k=.86+.14*Math.cos(a0-1);
          const p=(an,hh)=>P(f,a+Math.cos(an)*rx,c+Math.sin(an)*rz,hh);
          tris.quad(p(a0,hb),p(a1,hb),p(a1,topH),p(a0,topH),pier.map(v=>v*k));
          tris.tri(p(a0,topH),p(a1,topH),P(f,a,c,topH+(stumpH?.0025*(rng()-.3):0)),stumpH?broken:pier);
        }
      };
      if(spec.wide){
        col6(-w*.28,.016,.016,stumpH?(rng()-.4)*.002:0);
        col6(w*.28,.016,.016,stumpH?(rng()-.4)*.002:0);
        if(!stumpH){
          extrude(tris,f,[[-w*.42,0],[-w*.42,-.006],[w*.42,-.006],[w*.42,0]],a-.016,a+.016,ht+.005,ht+.005,pier,pier,pier.map(v=>v*.9));
        }
      }else{
        col6(0,.009,w*.32);
      }
    };
    // 橋台: 上面を道の高さに合わせ、下端を地面より -10 m 下へ埋める（浮き 0）
    const abut=(sgn)=>{
      const a=sgn*half,ga=g(a),hTop=deckAt(a),hBot=ga-.010;
      stAbutTop.add(hTop-ga);
      stAbutBot.add(hBot-ga);
      const bw=w/2+.005;
      const s=[[-bw,0],[-bw,-(hTop-hBot)],[bw,-(hTop-hBot)],[bw,0]];
      const aIn=a,aOut=a+sgn*.020;
      extrude(tris,f,s,Math.min(aIn,aOut),Math.max(aIn,aOut),hTop,hTop,pier.map(v=>v*.92),concTop,pier.map(v=>v*.84));
      // 道路側へ地面の下へ潜る薄いすりつけ（上面が道から地面の下 -0.002 へ消える）
      const a1=aOut,a2=aOut+sgn*.035,h2=g(a2)-.002;
      const p1L=P(f,a1,-bw,hTop),p1R=P(f,a1,bw,hTop),p2L=P(f,a2,-bw,h2),p2R=P(f,a2,bw,h2);
      tris.quadUp(p1L,p1R,p2R,p2L,col('#a39f95'));
    };
    abut(-1);abut(1);
    const debris=new Tris();
    if(variant==='A'){
      // 案 A: 両岸の橋台と短い桁の残り、川の上の中央径間が V 字に折れて水面下 (-11 m) へ深く刺さる
      const ap=halfWater*.68;
      pierAt(-ap);pierAt(ap);
      girder(-half,-ap+.012,0,.010);
      girder(ap-.012,half,-.010,0);
      const spanHalf=ap*1.06;
      const startH=deckAt(ap)-.001;
      const endH=water-.011; // 水面より 11 m 下へ深く刺さる
      const pitch=-Math.asin(Math.min(.75,(startH-endH)/spanHalf));
      fallen(-ap+.010,startH,spanHalf,pitch,.035,0,.008);
      fallen(ap-.010,startH,-spanHalf,-pitch,-.04,.003,.008);
      // 川の中に折れた橋脚の切り株（高速は 3 本、狭い普通道は V 字を隠さないよう 2 本）
      if(spec.wide){
        pierAt(0,.0065);
        pierAt(-ap*.48,.0055);
        pierAt(ap*.48,.0060);
      }else{
        pierAt(-ap*.38,.0055);
        pierAt(ap*.38,.0050);
      }
      for(let k=0;k<4;k++){
        const rx=mx+u[0]*(rng()-.5)*waterSpan*.6+f.v[0]*(rng()-.5)*w*1.4;
        const ry=my+u[1]*(rng()-.5)*waterSpan*.6+f.v[1]*(rng()-.5)*w*1.4;
        rock(debris,rx,ry,.006+rng()*.005,rng,col('#9c978c'),stDebrisBot);
      }
    }else{
      // 案 B: 川の上の 1 径間だけ落ち（水面下 -12 m へ深く傾く）、他の径間は立ったまま
      const p1=halfWater*.64;
      const p0=-halfWater*.20;
      pierAt(-p1);
      pierAt(p0);
      pierAt(p1,.0065); // 折れた橋脚の切り株
      if(spec.wide)pierAt((p0+p1)/2,.0055); // 高速は落ちた径間の下にもう 1 本切り株
      girder(-half,-p1,0,0);
      girder(-p1,p0+.010,0,.010);
      girder(p1+.012,half,-.010,0);
      const fl=p1-p0;
      const startH=deckAt(p0)-.002;
      const endH=water-.012; // 水面より 12 m 下へ深く沈む
      const pitchB=-Math.asin(Math.min(.78,(startH-endH)/(fl*1.05)));
      fallen(p0+.008,startH,fl*1.05,pitchB,.06,-.004,.008);
      for(let k=0;k<4;k++){
        const rx=mx+u[0]*(p0+rng()*fl)+f.v[0]*(rng()-.5)*w*1.5;
        const ry=my+u[1]*(p0+rng()*fl)+f.v[1]*(rng()-.5)*w*1.5;
        rock(debris,rx,ry,.006+rng()*.005,rng,col('#9c978c'),stDebrisBot);
      }
    }
    T.add(tris.mesh(true));T.add(debris.mesh(true));
    return {
      tris:Math.round((tris.p.length+debris.p.length)/9),
      center:[mx,my],bridgeLengthKm:half*2,waterSpanKm:waterSpan,riverWidthKm:rw,
      deckAboveWaterM:+((deckMid-water)*1000).toFixed(2),
      dir:u,
      clearanceM:{
        abutmentBottom:stAbutBot.out(),
        abutmentTopVsRoad:stAbutTop.out(),
        pierBottomVsWater:stPierBot.out(),
        stumpBottomVsWater:stStumpBot.out(),
        fallenTipVsWater:stFallenTip.out(),
        debrisBottom:stDebrisBot.out()
      }
    };
  }
  window.SAMPLE_RUINS={landslide,bridge,clear,surfY,riverRoadCross};
})();
