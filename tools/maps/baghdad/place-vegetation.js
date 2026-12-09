// Runs offline against the final roads, building footprints and forest instances from groundSetup.
function planBaghdadVegetation(d,layouts,roadWidth,nearTownBuilding){
 const spec=d.scenery.vegetation,reeds=d.objects.reeds,shrubs=d.objects.shrubs,random=townRng(d.meta.seed+29251);
 const map=d.objects.roads.flatMap(r=>{
  const pts=r.detailPoints??r.points,edge=r.edgeKm??.012;
  const road={pts,half:(Math.max(r.widthKm??.178,r.joinWidthKm??0)+edge)/2,main:r.type!=='local',id:r.id};
  if(!r.detailContinuation)return [road];
  const join=d.objects.roads.find(p=>p.id===r.detailContinuation);
  let remaining=townLen(pts);
  return pts.slice(1).map((b,i)=>{
   const a=pts[i],t=THREE.MathUtils.smoothstep(remaining,0,r.taperKm);
   remaining-=Math.hypot(b[0]-a[0],b[1]-a[1]);
   return {...road,pts:[a,b],half:(join.widthKm+(r.widthKm-join.widthKm)*t+edge)/2};
  });
 });
 const local=[...layouts.values()].flatMap(t=>t.roads.map(r=>({
  pts:r.drawPoints??r.pts,half:roadWidth(t,r,false)/2,main:r.cls==='col'
 })));
 const bridges=d.objects.bridges.map(b=>{
  const r=groundRiverAt(b.x,b.y,d.water.rivers.find(r=>r.id===b.river)),half=Math.max(.45,r.width/2+.2);
  return {pts:[[b.x+r.ty*half,b.y-r.tx*half],[b.x-r.ty*half,b.y+r.tx*half]],half:.07,bridge:true};
 });
 const detailRoads=d.scenery.detailRoads.map(pts=>({pts,half:.095}));
 const roads=townStreetIndex([...map,...local,...bridges,...detailRoads],.4);
 function polygonIndex(polys){
  const bins=new Map();
  for(const p of polys){
   const xs=p.map(q=>q[0]),ys=p.map(q=>q[1]);
   for(let x=Math.floor(Math.min(...xs));x<=Math.floor(Math.max(...xs));x++)
    for(let y=Math.floor(Math.min(...ys));y<=Math.floor(Math.max(...ys));y++){
     const key=x*65536+y;
     if(!bins.has(key))bins.set(key,[]);
     bins.get(key).push(p);
    }
  }
  return (x,y)=>(bins.get(Math.floor(x)*65536+Math.floor(y))||[]).some(p=>groundInside(x,y,p));
 }
 const refinery=d.objects.settlements.find(s=>s.industrial).clip;
 const exclusions=[...d.water.ponds,...d.surface.filter(p=>p.type==='canal').map(p=>p.polygon),...d.objects.forest.islands.map(p=>p.polygon),refinery];
 function exclusionCheck(paving){
  const polygons=[...exclusions,...paving],blocked=polygonIndex(polygons);
  const edges=townStreetIndex(polygons.map(p=>({pts:[...p,p[0]]})),.12);
  return (x,y,r)=>blocked(x,y)||edges(x,y).some(s=>townSegDist(x,y,s.A,s.B)<r+.004);
 }
 const excluded=exclusionCheck(spec.paving),islandExcluded=exclusionCheck(spec.loopPaving);
 const airfields=d.display.airfields??[];
 const airfieldEdges=townStreetIndex(airfields.map(f=>({pts:[...f.boundary,f.boundary[0]]})),.12);
 const insideAirfield=polygonIndex(airfields.map(f=>f.boundary));
 const airportBuildings=airfields.flatMap(f=>f.buildings).map(({at:[x,y],size,yaw})=>({
  x,y,hw:size[0]/2,hd:size[2]/2,c:Math.cos(yaw),s:Math.sin(yaw)
 }));
 const townBlocks=[...layouts.values()].flatMap(t=>t.blocks.filter(b=>b.kind!=='park'));
 const key=(x,y)=>Math.floor(x/.5)*65536+Math.floor(y/.5);
 const forestBins=new Map(),plantBins=new Map(),dotBins=new Map();
 function binPush(bins,x,y,value){
  const k=key(x,y);
  if(!bins.has(k))bins.set(k,[]);
  bins.get(k).push(value);
 }
 function nearby(bins,x,y){
  const k=key(x,y),out=[];
  for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)out.push(...(bins.get(k+dx*65536+dy)||[]));
  return out;
 }
 for(const {x,z,r} of groundForests){
  const a=groundMapX(x),b=groundMapY(z);
  binPush(forestBins,a,b,{x:a,y:b,r:r/GROUND_SCALE*1.9});
 }
 const blockBins=new Map();
 for(const b of townBlocks){
  const r=Math.hypot(b.hu,b.hv);
  for(let ix=Math.floor((b.x-r-.12)/.5);ix<=Math.floor((b.x+r+.12)/.5);ix++)
   for(let iy=Math.floor((b.y-r-.12)/.5);iy<=Math.floor((b.y+r+.12)/.5);iy++){
    const k=ix*65536+iy;
    if(!blockBins.has(k))blockBins.set(k,[]);
    blockBins.get(k).push(b);
   }
 }
 function clear(x,y,r,airport,extra,loop=false){
  if(x<r||y<r||x>d.meta.widthKm-r||y>d.meta.heightKm-r||
     !groundInside(x,y,d.display.board)||(loop?islandExcluded:excluded)(x,y,r)||
     nearTownBuilding(x,y,r,.009))return false;
  if(groundNearbyRivers(x,y,d.water.rivers).some(g=>{
   const at=groundNearestRiverSegment(x,y,g);return at.dist<at.width/2+r+.008;
  }))return false;
  if(airportBuildings.some(b=>{
   const dx=x-b.x,dy=y-b.y;
   return Math.abs(dx*b.c+dy*b.s)<b.hw+r+.01&&Math.abs(-dx*b.s+dy*b.c)<b.hd+r+.01;
  }))return false;
  if(!airport&&(insideAirfield(x,y)||airfieldEdges(x,y).some(s=>townSegDist(x,y,s.A,s.B)<r+.005)))return false;
  if(roads(x,y).some(s=>townSegDist(x,y,s.A,s.B)<s.road.half+Math.max(r+.003,extra)+(s.road.bridge?.12:0)))return false;
  if((blockBins.get(key(x,y))||[]).some(b=>{
   const dx=x-b.x,dy=y-b.y,[ux,uy]=b.u;
   return Math.hypot(Math.max(0,Math.abs(dx*ux+dy*uy)-b.hu),
     Math.max(0,Math.abs(-dx*uy+dy*ux)-b.hv))<r+.003;
  }))return false;
  return !nearby(forestBins,x,y).some(p=>Math.hypot(x-p.x,y-p.y)<r+p.r);
 }
 const precise=n=>Math.round(n*10000)/10000;
 const shapeFor={palm:'detailPalm',broad:'detailBroad',reed:'detailReeds',shrub:'detailLowShrub'};
 const roundShrub='baghdadShrub';
 const legacy={palm:'obPalm',broad:'obTreeBroad'};
 const triangleCount=g=>(g.index?.count??g.attributes.position.count)/3;
 const cost=Object.fromEntries([...Object.values(shapeFor),...Object.values(legacy),roundShrub].map(shape=>{
  const geo=groundShapeGeo(shape),far=groundLodGeometry(geo);
  return [shape,{near:triangleCount(geo),far:triangleCount(far)}];
 }));
 const plants={},groups={},placed=[],ground=[[],[],[],[]];
 let nearTriangles=0,farTriangles=0;
 // The work order allows approximately 262,000 additional triangles over 4h.
 const budget=261000;
 function add(x,y,kind,group,scale,townId){
  const tree=kind==='palm'||kind==='broad',loop=group==='airportLoop',park=group==='park'||group==='zawraa';
  const airport=group.startsWith('airport'),rounded=kind==='shrub'&&(loop||group==='dry');
  const shape=rounded?roundShrub:(park||airport&&!loop)&&tree?legacy[kind]:shapeFor[kind];
  const s=precise(scale??(kind==='reed'?.15+random()*.08:kind==='shrub'?.020+random()*.022:
   park?.05+random()*.028:.075+random()*.03));
  const r=(kind==='palm'?.84:kind==='broad'?.58:kind==='reed'?.07:rounded?1.08:1.22)*s;
  x=precise(x);y=precise(y);
  if(nearTriangles+cost[shape].near>budget||!clear(x,y,r,airport,loop?0:tree?.018:.011,loop)||
     nearby(plantBins,x,y).some(p=>!((loop||group==='farm')&&p.group===group)&&
       Math.hypot(x-p.x,y-p.y)<r+p.r+.003))return false;
  const rot=Math.round(random()*628);
  const plant={x,y,s,r,group,kind,townId};
  binPush(plantBins,x,y,plant);
  placed.push(plant);
  (plants[shape]??=[]).push([Math.round(x*10000),Math.round(y*10000),Math.round(s*10000),rot]);
  (groups[group]??={})[kind]=(groups[group][kind]??0)+1;
  nearTriangles+=cost[shape].near;farTriangles+=cost[shape].far;
  return true;
 }
 function fromPoints(points,kind,group,limit,scale){
  if(limit<=0)return;
  let count=0;
  for(const [x,y,type] of points||[]){
   if(add(x,y,kind??type,group,scale)&&++count===limit)break;
  }
 }
 const treeLimits={zawraa:34,park:86,treeRow:22,airportRoad:58,'airport-baghdad':20};
 for(const [group,points] of Object.entries(spec.trees))
  fromPoints(points,null,group,treeLimits[group]??7);
 const loop=d.objects.roads.find(r=>r.id==='ターミナル送迎ループ');
 const rim=loop.points.slice(0,-1);
 const inward=(loop.widthKm+loop.edgeKm)/2+.001;
 // This clockwise loop has the island to the right of its mitered road strips.
 const normals=rim.map(([x,y],i)=>{
  const [a,b]=rim[(i+1)%rim.length],len=Math.hypot(a-x,b-y);
  return [(b-y)/len,(x-a)/len];
 });
 const loopLawn=rim.map(([x,y],i)=>{
  const [ax,ay]=normals[(i+rim.length-1)%rim.length],[bx,by]=normals[i];
  const m=inward/(1+ax*bx+ay*by);
  return [precise(x+m*(ax+bx)),precise(y+m*(ay+by))];
 });
 const [loopX,loopY]=rim[0];
 const [tipX,tipY]=rim.reduce((tip,p)=>Math.hypot(p[0]-loopX,p[1]-loopY)>
  Math.hypot(tip[0]-loopX,tip[1]-loopY)?p:tip);
 const loopAxis=[[loopX,loopY],[tipX,tipY]],loopLength=townLen(loopAxis);
 function plantIsland(kind,count,inset,offset,scale){
  for(const p of townAlong(loopAxis,inset,(loopLength-2*inset)/(count-1),loopLength-inset+1e-8)){
   const x=p.x-p.ty*offset,y=p.y+p.tx*offset;
   if(groundInside(x,y,loopLawn))add(x,y,kind,'airportLoop',scale);
  }
 }
 plantIsland('palm',8,.074,-.011,.015);
 plantIsland('shrub',25,.060,.008,.011);
 fromPoints(reeds.points,'reed','bank',reeds.count);
 const shrubLimits={bank:48,airportRoad:35,'airport-baghdad':14};
 for(const [group,points] of Object.entries(shrubs.points))
  if(group!=='airportLoop'&&group!=='dry')fromPoints(points,'shrub',group,shrubLimits[group]??4);

 // Short rows along the edges actually painted by groundFieldPlots. Work in the rotated tile coordinates.
 const farms=polygonIndex(d.surface.filter(s=>s.type==='field').map(s=>s.polygon));
 const urban=polygonIndex(d.surface.filter(s=>s.type==='urban').map(s=>s.polygon));
 const rows=[],rowBins=new Map();
 let tile;
 groundFieldPlots(d,(x,y,B,angle)=>{
  tile={x,y,B,c:Math.cos(angle),s:Math.sin(angle)};
 },(u,v,w,h)=>{
  const {x,y,B,c,s}=tile;
  if(random()>.37)return;
  const length=Math.min(h-.06,.15+random()*.21);
  if(length<.13)return;
  const start=v+.03+random()*(h-.06-length),side=u+.019;
  const point=(a,b)=>[x+B/2+a*c-b*s,y+B/2-a*s-b*c];
  const count=4+Math.floor(random()*3),step=.022;
  const first=start+(length-(count-1)*step)/2;
  const row=Array.from({length:count},(_,i)=>point(side,first+i*step).map(precise));
  // Sample halfway between the trees too, to protect the continuous ground colour.
  for(let i=0;i<2*count-1;i++){
   const p=point(side,first+i*step/2);
   if(p[0]<x+.026||p[1]<y+.026||p[0]>x+B-.026||p[1]>y+B-.026||
      !farms(...p)||urban(...p)||!clear(...p,.026,false,.018))return;
  }
  rows.push(row);
 },()=>{});
 // Concentrate rows around irrigated fields west and south of the city, with space between parcels.
 const farmRowLimit=104,plots=new Map(),farmRows=[];
 for(const row of rows){
  const [x,y]=row[Math.floor(row.length/2)],k=Math.floor(x/.8)*65536+Math.floor(y/.8);
  if(!plots.has(k))plots.set(k,{x,y,rows:[],rank:random()});
  plots.get(k).rows.push(row);
 }
 const isRadwaniyah=p=>p.x>=28&&p.x<33&&p.y>=18&&p.y<23;
 const irrigated=[...plots.values()].filter(isRadwaniyah);
 const others=[...plots.values()].filter(p=>!isRadwaniyah(p)).sort((a,b)=>a.rank-b.rank);
 function placeFarmRow(plot){
  if(farmRows.length>=farmRowLimit)return;
  for(const row of plot.rows){
   if(row.some(([x,y])=>nearby(plantBins,x,y).some(p=>Math.hypot(x-p.x,y-p.y)<.029+p.r)))continue;
   const before=placed.length;
   for(const [x,y] of row)add(x,y,random()<.72?'palm':'broad','farm',.027+random()*.003);
   const planted=placed.slice(before);
   if(planted.length!==row.length)throw new Error('Incomplete Baghdad windbreak');
   farmRows.push(planted);
   break;
  }
 }
 irrigated.forEach(placeFarmRow);
 irrigated.forEach(placeFarmRow);
 others.forEach(placeFarmRow);

 // Reserve a share for the dry belt south of the western highway before filling other dry patches.
 const dry=shrubs.points.dry;
 const westernBelt=([x,y])=>x>=6&&x<11&&y>=38&&y<43;
 const dryCore=([x,y])=>x>=7&&x<9&&y>=39&&y<41;
 fromPoints(dry.filter(dryCore),'shrub','dry',120);
 fromPoints(dry.filter(p=>westernBelt(p)&&!dryCore(p)),'shrub','dry',250-(groups.dry?.shrub??0));
 fromPoints(dry.filter(p=>!westernBelt(p)),'shrub','dry',640-(groups.dry?.shrub??0));

 const towns=[];
 for(const [settlement,t] of layouts){
  if(settlement.industrial)continue;
  const clip=settlement.clip;
  const edge=clip&&townStreetIndex([{pts:[...clip,clip[0]]}],.12);
  const contains=(x,y,r=0)=>clip?groundInside(x,y,clip)&&(!r||
   !edge(x,y).some(seg=>townSegDist(x,y,seg.A,seg.B)<r)):Math.hypot(x-t.c[0],y-t.c[1])<=t.R-r;
  const old=(x,y)=>settlement.layout==='organic'||settlement.parts?.some(p=>p.layout==='organic'&&groundInside(x,y,p.polygon));
  const tiles=new Map(),town={id:settlement.id,tiles,contains,greenArea:0,coverage:0,
   boundary:clip??Array.from({length:48},(_,i)=>[t.c[0]+t.R*Math.cos(i*Math.PI/24),t.c[1]+t.R*Math.sin(i*Math.PI/24)])};
  const dense=['rusafa','karkh','dora'].includes(settlement.id);
  for(const {b} of t.buildings){
   const k=key(b.x,b.y);
   if(!tiles.has(k))tiles.set(k,{x:Math.floor(b.x/.5)*.5,y:Math.floor(b.y/.5)*.5,old:!!old(b.x,b.y),buildings:[]});
   tiles.get(k).buildings.push(b);
  }
  const streets=[...local.filter(r=>r.main&&t.roads.some(tr=>(tr.drawPoints??tr.pts)===r.pts)),
   ...map.filter(r=>r.main&&!r.id.includes('空港'))];
  for(const r of streets){
   for(const p of townAlong(r.pts,.12,dense?.055:.24,townLen(r.pts)-.12)){
    if(!contains(p.x,p.y)||dense&&!tiles.has(key(p.x,p.y)))continue;
    if(old(p.x,p.y)&&random()<.50)continue;
    for(const side of [-1,1]){
     const along=(random()-.5)*(dense?.014:.06);
     const off=side*(r.half+(dense?.033:.067)+random()*.009);
     const x=p.x+p.tx*along-p.ty*off,y=p.y+p.ty*along+p.tx*off;
     const cell=tiles.get(key(x,y));
     if(!contains(x,y)||dense&&(!cell||(cell.street??0)>=(cell.old?4:8)))continue;
     if(!dense&&(town.street??0)>=25)continue;
     if(add(x,y,'palm','street',dense?.024+random()*.006:.055+random()*.018,town.id)){
      town.street=(town.street??0)+1;
      if(cell)cell.street=(cell.street??0)+1;
     }
    }
   }
  }
  towns.push(town);
 }
 // Cycle through occupied half-kilometre squares so other districts still get trees when roads are dense.
 const cells=towns.flatMap(town=>[...town.tiles.values()].map(cell=>({town,cell})));
 for(let pass=0;pass<16;pass++)for(const {town,cell} of cells){
  const dense=['rusafa','karkh','dora'].includes(town.id);
  const target=dense?(cell.old?4:8):1;
  if((cell.yard??0)+(dense?(cell.street??0):0)>=target)continue;
  const b=cell.buildings[pass%cell.buildings.length];
  for(let attempt=0;attempt<22;attempt++){
   const angle=random()*2*Math.PI,dist=Math.max(b.hw,b.hd)+.028+random()*.12;
   const uniform=pass>=10||attempt>=9;
   const x=uniform?cell.x+random()*.5:b.x+Math.cos(angle)*dist;
   const y=uniform?cell.y+random()*.5:b.y+Math.sin(angle)*dist;
   if(key(x,y)!==key(cell.x,cell.y)||!town.contains(x,y))continue;
   const scale=pass>=10?.021+random()*.008:.026+random()*.017;
   if(add(x,y,random()<.77?'palm':'broad','yard',scale,town.id)){
    cell.yard=(cell.yard??0)+1;break;
   }
  }
 }

 function recordDot(x,y,r,color){
  ground[color].push(Math.round(x*10000),Math.round(y*10000),Math.round(r*10000));
 }
 function dot(x,y,r,color,town,airport=false){
  x=precise(x);y=precise(y);r=precise(r);
  if(town&&!town.contains(x,y,r)||!clear(x,y,r,airport,0)||
     nearby(dotBins,x,y).some(p=>Math.hypot(x-p.x,y-p.y)<r+p.r))return false;
  binPush(dotBins,x,y,{x,y,r});
  recordDot(x,y,r,color);
  if(town)town.greenArea+=Math.PI*r*r*.8;
  return true;
 }
 for(const p of placed){
  if(p.kind==='reed'||p.group==='airportLoop')continue;
  if(p.group==='farm'||p.group==='dry'){
   recordDot(p.x,p.y,p.group==='farm'?.021:p.s*.98,p.group==='farm'?0:3);
   continue;
  }
  const town=towns.find(t=>t.id===p.townId)??towns.find(t=>t.contains(p.x,p.y));
  const radius=Math.max(.014,p.s*(town ? .9 : .7)),color=random()<.47?0:1;
  for(const factor of [1,.74,.5]){
   if(dot(p.x,p.y,radius*factor,color,town,p.group.startsWith('airport')))break;
  }
 }
 for(const t of towns){
  const p=t.boundary,area=Math.abs(p.reduce((sum,[x,y],i)=>{
   const [a,b]=p[(i+1)%p.length];return sum+x*b-a*y;
  },0))/2;
  const xs=p.map(([x])=>x),ys=p.map(([,y])=>y);
  const left=Math.min(...xs),bottom=Math.min(...ys),right=Math.max(...xs),top=Math.max(...ys);
  const candidates=[];
  for(let y=bottom;y<top;y+=.205)for(let x=left;x<right;x+=.205){
   const a=x+random()*.205,b=y+random()*.205;
   if(t.contains(a,b))candidates.push([a,b,random()]);
  }
  candidates.sort((a,b)=>a[2]-b[2]);
  for(const [x,y] of candidates){
   if(t.greenArea/area>=.055)break;
   const r=.042+random()*.040,color=random()<.53?0:1;
   if(!dot(x,y,r,color,t))dot(x,y,r*.62,color,t);
  }
  t.coverage=100*t.greenArea/area;
 }
 const samples={rusafa:[53,41,1],dora:[49,30,1],karkh:[47,38,2.4],farm:[30,20,1],dry:[8,40,1]};
 const inSample=(p,[x,y,w])=>Math.abs(x-p.x)<=w/2&&Math.abs(y-p.y)<=w/2;
 return {vegetation:{lawns:spec.lawns,loopLawn,plants,ground},groups,cost,nearTriangles,farTriangles,forest:groundForests.length,
  windbreaks:{rows:farmRows.length,inSample:farmRows.filter(row=>row.filter(p=>inSample(p,samples.farm)).length>=2).length},
  towns:towns.map(({id,tiles,coverage})=>{
   const counts=[...tiles.values()].map(t=>(t.yard??0)+(t.street??0));
   return {id,coverage:+coverage.toFixed(2),blocks:tiles.size,blocks8:counts.filter(n=>n>=8).length,
    trees:counts.reduce((sum,n)=>sum+n,0),old:[...tiles.values()].filter(t=>t.old).length,
    blocksAtTarget:[...tiles.values()].filter(t=>(t.yard??0)+(t.street??0)>=(t.old?4:8)).length};
  }),samples:Object.fromEntries(Object.entries(samples).map(([id,[x,y,w]])=>[id,
    placed.filter(p=>inSample(p,[x,y,w])).reduce((counts,p)=>{
     counts[p.group]=(counts[p.group]??0)+1;return counts;
    },{})]))};
}
