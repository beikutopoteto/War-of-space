/* 広い景色の簡略形（LOD、2026-12-03 見本）: 画面で小さく見える遠くの木・建物・部隊の模型を、頂点を升でまとめた簡単な形で描く。
   形の色と大きさは同じ。近くの物は今の形のまま。景色は升ごとに近い形と簡単な形の2つを持ち、毎フレーム片方だけを見せる。
   模型は描く直前に簡単な形へ差し替え、描いた直後に戻す（戦闘の計算は元の形の userData を読むため） */
const GROUND_LOD_PX=8;        // 仮: 景色の物の高さがこの画素より小さく見えたら簡単な形
const GROUND_LOD_UNIT_PX=4;   // 仮: 部隊の模型は目印なので、もっと小さくなってから
const groundLodPx=()=>(typeof WOS_LIGHT!=='undefined'&&WOS_LIGHT)?GROUND_LOD_PX*2:GROUND_LOD_PX;
const groundLodUnitPx=()=>(typeof WOS_LIGHT!=='undefined'&&WOS_LIGHT)?GROUND_LOD_UNIT_PX*2:GROUND_LOD_UNIT_PX;
const GROUND_LOD_CELL=16;     // 景色を分ける升の一辺（world）
const GROUND_LOD_OBJECTS=new Set(['forest','reeds','townPalms','sceneryPalms','buildings','parkTrees','sceneryCranes','detailVegetation']);
const groundLodFar=new Map();       // grid divisions → WeakMap(position attribute → simple geometry); wrappers share the attribute
const GROUND_LOD_DIV={scenery:6,units:10};   // 仮: 景色は最大の辺を6升、模型は形を残すため10升
let groundLod={cells:[],units:true};
const groundLodKeys=new WeakMap();  // position attribute → shape key (battle/ground-shapes.js groundShapeGeo)
function groundLodTag(geo,key){groundLodKeys.set(geo.attributes.position,key);}
/* Hand-made far shapes where vertex clustering loses the look (thin palm leaves collapse into sticks).
   ヤシ: 3面の幹と、上へ開く6枚の葉の傘（表裏）。広葉樹: 幹なしの8面の塊 */
const GROUND_LOD_SHAPES={
  obPalm:()=>{
    const trunk=new THREE.CylinderGeometry(.045,.065,1.38,3,1,true);trunk.translate(0,.69,0);
    // lean the trunk toward +x like the near palm (from x 0 at the foot to x .2 at the crown)
    const p=trunk.attributes.position;for(let i=0;i<p.count;i++)p.setX(i,p.getX(i)+p.getY(i)/1.38*.2);
    // a six-pointed star of drooping leaves: tips far and low, the gaps between them close to the crown
    const crown=[],top=[.2,1.42,0],rim=i=>{const a=i/12*Math.PI*2,tip=i%2===0,r=tip?.56:.4;return [top[0]+Math.cos(a)*r,tip?1.2:1.3,Math.sin(a)*r];};
    for(let i=0;i<12;i++){const pa=rim(i),pb=rim(i+1);crown.push(...top,...pb,...pa, ...top,...pa,...pb);}
    const leaves=new THREE.BufferGeometry();leaves.setAttribute('position',new THREE.Float32BufferAttribute(crown,3));
    return groundJoin([tone(trunk,OT.trunk),tone(leaves,[(OT.rain[0]+OT.rain2[0])/2,(OT.rain[1]+OT.rain2[1])/2,(OT.rain[2]+OT.rain2[2])/2])]);
  },
  obTreeBroad:()=>{
    const g=new THREE.OctahedronGeometry(.5,0);g.scale(1,.95,1);g.translate(0,.85,0);
    return groundJoin([tone(g,OT.broad)]);
  },
  forestBroad:()=>groundJoin([tone(obBlob(.59,.34,.58,0,.29,0),[.26,.42,.21])]),
  forestConifer:()=>groundJoin(groundFirGrove(true)),
  detailPalm:()=>groundJoin(groundDetailPalm(true)),
  detailBroad:()=>groundJoin([tone(at(new THREE.OctahedronGeometry(.56),0,.82,0),OT.broad)]),
  detailLowShrub:()=>groundJoin(groundDetailShrub(true)),
  baghdadShrub:()=>groundJoin(groundBaghdadShrub(true)),
  detailReeds:()=>groundJoin(groundReedClump(true)),
};

/* Vertex clustering: snap every vertex to a grid of div cells across the largest side, average the snapped vertices,
   and keep only triangles whose three corners land in different cells. Colours stay per vertex; normals become flat */
function groundLodGeometry(geo,div=GROUND_LOD_DIV.scenery,blendColour=true){
  const storeKey=div+(blendColour?'':'v');let store=groundLodFar.get(storeKey);if(!store)groundLodFar.set(storeKey,store=new WeakMap());
  const cached=store.get(geo.attributes.position);if(cached)return cached;
  const key=groundLodKeys.get(geo.attributes.position);
  if(key&&GROUND_LOD_SHAPES[key]){
    const out=GROUND_LOD_SHAPES[key]();out.computeBoundingBox();out.computeBoundingSphere();out.userData={...geo.userData,lodOf:geo};
    store.set(geo.attributes.position,out);return out;
  }
  const src=geo.index?geo.toNonIndexed():geo,pos=src.attributes.position,col=src.attributes.color;
  if(!src.boundingBox)src.computeBoundingBox();
  const box=src.boundingBox,size=box.getSize(new THREE.Vector3()),cell=Math.max(size.x,size.y,size.z)/div||1;
  const keyOf=i=>Math.floor((pos.getX(i)-box.min.x)/cell*.999)+','+Math.floor((pos.getY(i)-box.min.y)/cell*.999)+','+Math.floor((pos.getZ(i)-box.min.z)/cell*.999);
  const sums=new Map(),keys=new Array(pos.count);
  for(let i=0;i<pos.count;i++){
    const k=keys[i]=keyOf(i);let s=sums.get(k);if(!s)sums.set(k,s=[0,0,0,0]);
    s[0]+=pos.getX(i);s[1]+=pos.getY(i);s[2]+=pos.getZ(i);s[3]++;
  }
  // Thin details (windows, stripes) vanish in the clustering. Keep their share of the colour: every simple face takes the
  // area-weighted mean colour of the original faces that look the same way (one of six directions).
  const facing=(ax,ay,az)=>{const x=Math.abs(ax),y=Math.abs(ay),z=Math.abs(az);return x>=y&&x>=z?(ax>0?0:1):y>=z?(ay>0?2:3):(az>0?4:5);};
  const mean=[...Array(6)].map(()=>[0,0,0,0]),A=new THREE.Vector3(),B=new THREE.Vector3(),C=new THREE.Vector3();
  if(col&&blendColour)for(let i=0;i+2<pos.count;i+=3){
    A.fromBufferAttribute(pos,i);B.fromBufferAttribute(pos,i+1).sub(A);C.fromBufferAttribute(pos,i+2).sub(A);B.cross(C);
    const area=B.length();if(!area)continue;const m=mean[facing(B.x,B.y,B.z)];
    for(const j of [i,i+1,i+2]){m[0]+=col.getX(j)*area;m[1]+=col.getY(j)*area;m[2]+=col.getZ(j)*area;m[3]+=area;}
  }
  const outPos=[],outCol=[],seen=new Set();
  for(let i=0;i+2<pos.count;i+=3){
    const a=keys[i],b=keys[i+1],c=keys[i+2];
    if(a===b||b===c||a===c)continue;
    // The same face kept once per facing: rotate the corner list so the smallest key comes first.
    const r=[a,b,c],m=r.indexOf([a,b,c].sort()[0]),id=r[m]+'|'+r[(m+1)%3]+'|'+r[(m+2)%3];
    if(seen.has(id))continue;seen.add(id);
    const start=outPos.length;
    for(const j of [i,i+1,i+2]){const s=sums.get(keys[j]);outPos.push(s[0]/s[3],s[1]/s[3],s[2]/s[3]);}
    if(col){
      A.fromArray(outPos,start);B.fromArray(outPos,start+3).sub(A);C.fromArray(outPos,start+6).sub(A);B.cross(C);
      const m=mean[facing(B.x,B.y,B.z)],w=m[3]||1;
      for(let j=0;j<3;j++)m[3]?outCol.push(m[0]/w,m[1]/w,m[2]/w):outCol.push(col.getX(i+j),col.getY(i+j),col.getZ(i+j));
    }
  }
  const out=new THREE.BufferGeometry();
  out.setAttribute('position',new THREE.Float32BufferAttribute(outPos,3));
  if(col)out.setAttribute('color',new THREE.Float32BufferAttribute(outCol,3));
  out.computeBoundingBox();
  if(out.boundingBox&&out.boundingBox.min.y>box.min.y)out.translate(0,box.min.y-out.boundingBox.min.y,0);
  out.computeVertexNormals();out.computeBoundingBox();out.computeBoundingSphere();
  out.userData={...geo.userData,lodOf:geo};
  if(src!==geo)src.dispose();
  store.set(geo.attributes.position,out);
  return out;
}

/* Scenery: split each listed batch into GROUND_LOD_CELL cells and give every cell a twin drawn with the simple shape.
   Both twins share the instance buffers; the twin's geometry is a thin wrapper holding only this cell's bounds */
function groundLodScenery(world){
  groundLod.cells=[];
  if(typeof GFX!=='undefined'&&GFX.lod===false)return;
  const pose=new THREE.Matrix4(),box=new THREE.Box3(),local=new THREE.Box3(),scale=new THREE.Vector3(),color=new THREE.Color();
  const wrap=(g,sphere)=>{const w=new THREE.BufferGeometry();w.index=g.index;w.attributes=g.attributes;w.groups=g.groups;w.drawRange=g.drawRange;
    w.boundingBox=g.boundingBox;w.boundingSphere=sphere;return w;};
  for(const mesh of world.children.slice()){
    if(!mesh.isInstancedMesh||!GROUND_LOD_OBJECTS.has(mesh.userData.groundObject)||!mesh.count)continue;
    const geometry=mesh.geometry;if(!geometry.boundingBox)geometry.computeBoundingBox();
    const far=groundLodGeometry(geometry);
    const height=geometry.boundingBox.max.y-geometry.boundingBox.min.y;
    const bins=new Map();
    for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,pose);
      const key=Math.floor(pose.elements[12]/GROUND_LOD_CELL)*65536+Math.floor(pose.elements[14]/GROUND_LOD_CELL);
      let list=bins.get(key);if(!list)bins.set(key,list=[]);list.push(i);
    }
    for(const list of bins.values()){
      const near=new THREE.InstancedMesh(wrap(geometry,null),mesh.material,list.length);
      box.makeEmpty();let tall=0;
      for(let i=0;i<list.length;i++){
        mesh.getMatrixAt(list[i],pose);near.setMatrixAt(i,pose);
        if(mesh.instanceColor){mesh.getColorAt(list[i],color);near.setColorAt(i,color);}
        box.union(local.copy(geometry.boundingBox).applyMatrix4(pose));
        scale.setFromMatrixScale(pose);tall=Math.max(tall,height*scale.y);
      }
      const sphere=box.getBoundingSphere(new THREE.Sphere());
      near.geometry.boundingSphere=sphere;
      const twin=new THREE.InstancedMesh(wrap(far,sphere),mesh.material,list.length);
      for(const m of [near,twin])Object.assign(m,{castShadow:mesh.castShadow,receiveShadow:mesh.receiveShadow,matrixAutoUpdate:false,frustumCulled:true}),m.userData=mesh.userData;
      twin.instanceMatrix=near.instanceMatrix;twin.instanceColor=near.instanceColor;
      twin.visible=false;
      world.add(near);world.add(twin);
      groundLod.cells.push({near,far:twin,center:sphere.center,radius:sphere.radius,tall});
    }
    world.remove(mesh);mesh.dispose();
  }
}

/* Pixels per world unit at distance 1 for the current camera and canvas */
function groundLodPixels(camera){
  const h=renderer.domElement.clientHeight||renderer.domElement.height||900;
  return h/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov)/2));
}
const groundLodPoint=new THREE.Vector3();
function groundLodUpdate(camera){
  if(!groundLod.cells.length)return;
  const k=groundLodPixels(camera),p=camera.position,at=groundLodPoint,lodPx=groundLodPx();
  for(const c of groundLod.cells){
    // The cell's bounds are in the scenery group's frame; the group is scaled and moved into the scene.
    const m=c.near.parent?.matrixWorld;if(!m)continue;
    const s=m.getMaxScaleOnAxis(),d=Math.max(p.distanceTo(at.copy(c.center).applyMatrix4(m))-c.radius*s,.01),near=c.tall*s*k/d>=lodPx;
    c.near.visible=near;c.far.visible=!near;
  }
}

/* Units: swap each far model's meshes to the simple shape for this one render, then put them back */
const groundLodSwapped=[];
function groundLodUnitsBefore(camera){
  groundLodSwapped.length=0;
  if(!groundLod.units||typeof fleets==='undefined'||(typeof GFX!=='undefined'&&GFX.lod===false))return;
  const k=groundLodPixels(camera),p=camera.position,at=new THREE.Vector3(),unitPx=groundLodUnitPx();
  for(const f of fleets){
    const model=f.groundModel;if(!model||!model.visible||!model.parent)continue;
    model.getWorldPosition(at);
    const form=model.userData.formation,body=form?.bodies?.[0];
    const tall=body?(body.geometry.boundingBox||(body.geometry.computeBoundingBox(),body.geometry.boundingBox)).max.y*body.scale.y*model.scale.y:.3;
    if(tall*k/Math.max(p.distanceTo(at),.01)>=unitPx)continue;
    model.traverse(o=>{
      if(!o.isMesh||o.isInstancedMesh||!o.visible||!o.geometry?.attributes?.position)return;
      const far=groundLodGeometry(o.geometry,GROUND_LOD_DIV.units,false);
      groundLodSwapped.push(o,o.geometry);o.geometry=far;
    });
  }
}
function groundLodUnitsAfter(){
  for(let i=0;i<groundLodSwapped.length;i+=2)groundLodSwapped[i].geometry=groundLodSwapped[i+1];
  groundLodSwapped.length=0;
}
function groundLodRender(scene,camera){
  groundLodUpdate(camera);groundLodUnitsBefore(camera);
  try{renderer.render(scene,camera);}finally{groundLodUnitsAfter();}
}
