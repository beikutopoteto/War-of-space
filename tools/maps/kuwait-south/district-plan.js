
// 地区を1つの町として埋める（docs/terrain.md 3.5「市街地・工場は範囲を埋める」）。
// 向き o.angle の集散路を D おきに地区の端から端まで通し、あいだに生活道路を .48 km おき（列ごとに半分ずらして T 字）に張る。
// 道は水と地区の外（o.wet）で切り、地図の幹線に当たる所は幹線の縁までで止める（幹線とつながる）。
// 建物は道の両側に置く。遮蔽の町の範囲は 2.4 km の升（p.zone）ごとに分ける（地区全体の凸包は海や空き地まで覆うため）。
// 返す形は townPlan と同じ。
function districtPlan(o){
 const rnd=townRng(o.seed),T=o.tier,Wc=TOWN_W.col[T],Wl=TOWN_W.loc[T],a=o.angle??0,u=[Math.cos(a),Math.sin(a)],n=[-u[1],u[0]];
 const poly=o.clip,wet=o.wet,D=[.8,.9,.95,1][T],STEP=.48;
 const toST=([x,y])=>[x*u[0]+y*u[1],x*n[0]+y*n[1]],toXY=(s,t)=>[u[0]*s+n[0]*t,u[1]*s+n[1]*t];
 const st=poly.map(toST),s0=Math.min(...st.map(p=>p[0])),s1=Math.max(...st.map(p=>p[0])),t0=Math.min(...st.map(p=>p[1])),t1=Math.max(...st.map(p=>p[1]));
 // 地図の幹線の辺を 0.5 km の升に入れる
 const BIN=.5,mapBins=new Map(),addBin=(bins,key,v)=>{let l=bins.get(key);if(!l)bins.set(key,l=[]);l.push(v);};
 for(const pts of o.mapRoads)for(let i=0;i<pts.length-1;i++){const A=pts[i],B=pts[i+1];for(let bx=Math.floor((Math.min(A[0],B[0])-.3)/BIN);bx<=Math.floor((Math.max(A[0],B[0])+.3)/BIN);bx++)for(let by=Math.floor((Math.min(A[1],B[1])-.3)/BIN);by<=Math.floor((Math.max(A[1],B[1])+.3)/BIN);by++)addBin(mapBins,bx*65536+by,[A,B]);}
 const mapDist=(x,y)=>{let best=9;for(const [A,B] of mapBins.get(Math.floor(x/BIN)*65536+Math.floor(y/BIN))||[])best=Math.min(best,townSegDist(x,y,A,B));return best;};
 const MAIN=TOWN_W.art/2+.01;
 const roads=[];
 // 線を .04 km ごとに歩き、水・地区の外・幹線の帯で切る。幹線で切れた端は幹線の縁まで延ばす。
 function lay(sA,tA,sB,tB,cls){const N=Math.max(2,Math.ceil(Math.hypot(sB-sA,tB-tA)/.04));let start=null,end=null,prevMain=false,prev=null;
  const close=()=>{if(start&&end&&Math.hypot(end[0]-start[0],end[1]-start[1])>.2)roads.push({cls,pts:[start,end]});start=end=null;};
  for(let k=0;k<=N;k++){const f=k/N,p=toXY(sA+(sB-sA)*f,tA+(tB-tA)*f);
   if(wet(p[0],p[1])){close();prevMain=false;prev=p;continue;}
   if(mapDist(p[0],p[1])<MAIN){if(start){end=p;close();}prevMain=true;prev=p;continue;}
   if(!start)start=prevMain&&prev?prev:p;
   end=p;prevMain=false;prev=p;}
  close();}
 const rows=[];for(let t=Math.ceil(t0/D)*D;t<=t1;t+=D)rows.push(t);
 for(const t of rows)lay(s0-.2,t,s1+.2,t,'col');
 // 生活道路: 集散路の列と列のあいだ（端の外側の帯も）に、列ごとに半分ずらして張る
 const bands=[t0-.01,...rows,t1+.01];
 for(let b=0;b<bands.length-1;b++){const ta=bands[b],tb=bands[b+1],off=(b%2)*STEP/2;
  for(let s=Math.floor(s0/STEP)*STEP+off;s<=s1;s+=STEP)lay(s,ta,s,tb,'loc');}
 // 道の辺を升に入れ、建物が道にかからないようにする
 const W=r=>r.cls==='col'?Wc:Wl,roadBins=new Map();
 for(const r of roads)for(let i=0;i<r.pts.length-1;i++){const A=r.pts[i],B=r.pts[i+1];for(let bx=Math.floor((Math.min(A[0],B[0])-.3)/BIN);bx<=Math.floor((Math.max(A[0],B[0])+.3)/BIN);bx++)for(let by=Math.floor((Math.min(A[1],B[1])-.3)/BIN);by<=Math.floor((Math.max(A[1],B[1])+.3)/BIN);by++)addBin(roadBins,bx*65536+by,[A,B,W(r)]);}
 const roadClear=(x,y,m)=>{for(const [A,B,w] of roadBins.get(Math.floor(x/BIN)*65536+Math.floor(y/BIN))||[])if(townSegDist(x,y,A,B)<w/2+m)return false;return mapDist(x,y)>=TOWN_W.art/2+m;};
 // 建物の候補: 道の両側（生活道路は2列）。順番は乱数で混ぜ、地区全体に散らす
 const cand=[];
 for(const r of roads){const offs=r.cls==='loc'?[W(r)/2+.1,W(r)/2+.29]:[W(r)/2+.1];
  for(const p of townAlong(r.pts,.06,.1)){const ang=Math.atan2(p.ty,p.tx);for(const sd of [-1,1])for(const off of offs)cand.push({x:p.x-p.ty*off*sd,y:p.y+p.tx*off*sd,ang,k:rnd()});}}
 cand.sort((A,B)=>A.k-B.k);
 const keys=o.industrial?[['obTanks',.3],['obWarehouse',.32],['obHangar',.14],['obDepot',.12],['obContainers',.12]]:null;
 const foot=o.foot,heights=o.heights,shapeRnd=townRng(o.seed+100003),hr=townRng(o.seed+9133);
 function shapeFor(h){const ratio=h/.17,choice=shapeRnd();shapeRnd();
  if(keys){let k=0,acc=keys[0][1];while(choice>acc&&k<keys.length-1)acc+=keys[++k][1];return {key:keys[k][0],vertical:1};}
  let pair,first;if(ratio<.85){pair=['obHouseFlat','obBlockFlat'];first=choice<.75?0:1;}else if(ratio<1.2){pair=['obBlockFlat','obDome'];first=choice<.7?0:1;}else if(ratio<1.6){pair=['obDome','obOffice'];first=choice<.5?0:1;}else{pair=['obOffice','obTowerME'];first=choice<.55?0:1;}
  const scale=k=>ratio/heights[k],valid=k=>scale(k)>=.7&&scale(k)<=1.35;let key=pair[first];if(!valid(key)){const ot=pair[1-first];key=valid(ot)?ot:(Math.abs(scale(key)-1)<=Math.abs(scale(ot)-1)?key:ot);}
  return {key,vertical:Math.max(.7,Math.min(1.35,scale(key)))};}
 const box=(x,y,ang,w,d)=>({x,y,u:[Math.cos(ang),Math.sin(ang)],v:[-Math.sin(ang),Math.cos(ang)],hw:w/2,hd:d/2,ang});
 const corners=b=>[[-1,-1],[1,-1],[1,1],[-1,1],[0,0]].map(([i,j])=>[b.x+b.u[0]*b.hw*i+b.v[0]*b.hd*j,b.y+b.u[1]*b.hw*i+b.v[1]*b.hd*j]);
 const overlap=(p,q,m)=>{for(const ax of [p.u,p.v,q.u,q.v]){const dist=Math.abs((q.x-p.x)*ax[0]+(q.y-p.y)*ax[1]);const rp=(p.hw+m)*Math.abs(p.u[0]*ax[0]+p.u[1]*ax[1])+(p.hd+m)*Math.abs(p.v[0]*ax[0]+p.v[1]*ax[1]);const rq=(q.hw+m)*Math.abs(q.u[0]*ax[0]+q.u[1]*ax[1])+(q.hd+m)*Math.abs(q.v[0]*ax[0]+q.v[1]*ax[1]);if(dist>rp+rq)return false;}return true;};
 const placed=[],placedBins=new Map(),ZONE=2.4;
 for(const q of cand){if(placed.length>=o.target)break;
  const h0=(.16+hr()*.2)*(T>=2?.75:.5),{key,vertical}=shapeFor(h0),h=keys?heights[key]*.17:h0,b=box(q.x,q.y,q.ang,foot[key][0]*.17,foot[key][1]*.17);
  if(!corners(b).every(([x,y])=>!wet(x,y)&&roadClear(x,y,.012)))continue;
  const bk=Math.floor(b.x/BIN)*65536+Math.floor(b.y/BIN);let hit=false;
  for(let dx=-1;dx<=1&&!hit;dx++)for(let dy=-1;dy<=1&&!hit;dy++)for(const p of placedBins.get(bk+dx*65536+dy)||[])if(overlap(p.b,b,.012)){hit=true;break;}
  if(hit)continue;
  const [s,t]=toST([b.x,b.y]),zone=o.id+':'+Math.floor(s/ZONE)+','+Math.floor(t/ZONE);
  const p={key,b,s:.17,vertical,h,damage:0,zone};placed.push(p);addBin(placedBins,bk,p);}
 const xs=poly.map(p=>p[0]),ys=poly.map(p=>p[1]),c=[(Math.min(...xs)+Math.max(...xs))/2,(Math.min(...ys)+Math.max(...ys))/2],Redge=Math.max(...poly.map(p=>Math.hypot(p[0]-c[0],p[1]-c[1])));
 const tee=roads.filter(r=>r.cls==='loc').length;
 return {c,R0:Redge/1.24,Redge,grow:1,arms:[],roads,blocks:[],plaza:null,compound:null,parks:[],facilities:[],buildings:placed,tee,dead:0,W:{art:TOWN_W.art,col:Wc,loc:Wl}};
}
