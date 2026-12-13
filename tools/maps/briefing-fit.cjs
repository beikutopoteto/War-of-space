// 見本用。線と盤の交点は km で求め、盤外の閉じ線は塗りだけに使う。
function fitFront(slides,board,id){
  const border=board.display.board;
  const mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
  function cut(P){
    const hits=[];
    for(let i=1;i<P.length;i++){
      const [x,y]=P[i-1],dx=P[i][0]-x,dy=P[i][1]-y;
      border.forEach(([a,b],j)=>{
        const [c,d]=border[(j+1)%border.length],det=dx*(d-b)-dy*(c-a);
        if(!det)return;
        const t=((a-x)*(d-b)-(b-y)*(c-a))/det,u=((a-x)*dy-(b-y)*dx)/det;
        if(t>=0&&t<=1&&u>=0&&u<=1) hits.push({i,p:mix(P[i-1],P[i],t)});
      });
    }
    if(hits.length<2) throw Error('前線が盤を横断しない '+id);
    const a=hits[0],b=hits.at(-1);
    return [a.p,...P.slice(a.i,b.i),b.p];
  }
  // 長さの差が大きい区間も等間隔で補間してから丸める。
  function smooth(P,closed){
    const q=[P[0]];
    for(const b of P.slice(1)){
      const a=q.at(-1),n=Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])/.25);
      for(let i=1;i<=n;i++)q.push(mix(a,b,i/n));
    }
    if(closed)q.pop();
    for(let n=0;n<48;n++){
      const prev=q.slice();
      for(let i=closed?0:1;i<q.length-(closed?0:1);i++)
        q[i]=mix(prev[i],mix(prev[(i+q.length-1)%q.length],prev[(i+1)%q.length],.5),.5);
    }
    if(closed)q.push(q[0]);
    return q;
  }
  for(const s of slides){
    const p=s.frontLine.slice(id==='kuwaitSouth'?1:0);
    if(id==='baghdad')p.unshift([p[0][0],81]);
    s.frontLine=cut(smooth(p,false));
    if(s.lines)s.lines=s.lines.map(line=>smooth(line,false));
    if(s.pocketLine)s.pocketLine=smooth(s.pocketLine,true);
  }
}

// 撮影時の SVG 座標。文字は実際のフォントで測り、引出線の末端も合わせる。
function labels({fit}){
  const map=document.querySelector('#briefingView .br-svg');
  const globe=getComputedStyle(map).visibility==='hidden';
  const svg=globe?document.querySelector('.x-globe-wrap svg'):map;
  if(!svg)throw Error('表示中の地図なし');
  const {x,y,width,height}=svg.viewBox.baseVal;
  const nodes=[...svg.querySelectorAll('text')].filter(t=>t.getBoundingClientRect().width&&getComputedStyle(t).visibility!=='hidden');
  const fixed=t=>t.previousElementSibling?.tagName==='rect';
  const rect=t=>{const b=t.getBBox();return [b.x,b.y,b.x+b.width,b.y+b.height]};
  const overlap=(a,b,m=0)=>a[0]<b[2]+m&&a[2]>b[0]-m&&a[1]<b[3]+m&&a[3]>b[1]-m;
  const outside=a=>a[0]<x||a[1]<y||a[2]>x+width||a[3]>y+height;
  if(fit){
    const boxes=[...svg.querySelectorAll('.br-new path[fill^="rgba"][stroke],:scope > circle')].map(rect);
    for(const el of svg.querySelectorAll('[data-orig]')){
      for(const [k,v] of Object.entries(JSON.parse(el.dataset.orig)))el.setAttribute(k,v);
      delete el.dataset.orig;
    }
    for(const t of nodes.sort((a,b)=>Number(fixed(b))-Number(fixed(a)))){

      const box=rect(t),step=(box[3]-box[1])*.35;
      let placed=false;
      for(let i=0;i<60&&!placed;i++){
        const n=Math.max(1,i*8);
        for(let j=0;j<n;j++){
          const angle=2*Math.PI*j/n,dx=i*step*Math.sin(angle),dy=i*step*Math.cos(angle);
          const b=box.map((v,k)=>v+(k%2?dy:dx));
          if(outside(b)||boxes.some(a=>overlap(a,b,.12)))continue;
          const move=el=>{
            const orig={x:el.getAttribute('x'),y:el.getAttribute('y')};
            el.dataset.orig=JSON.stringify(orig);
            el.setAttribute('x',+orig.x+dx);el.setAttribute('y',+orig.y+dy);
          };
          if(i){
            move(t);
            const p=t.previousElementSibling;
            if(globe&&p?.tagName==='circle'){
              const line=p.previousElementSibling;
              line.setAttribute('x2',+line.getAttribute('x2')+dx);
              line.setAttribute('y2',+line.getAttribute('y2')+dy);
            }
            if(fixed(t))move(p);
            else if(t.hasAttribute('paint-order')&&p?.tagName==='path'){
              const d=p.getAttribute('d'),q=d.split('L');
              p.dataset.orig=JSON.stringify({d});
              p.setAttribute('d',[q[0],...q.slice(1).map(v=>v.split(',').map((a,k)=>+a+(k?dy:dx)).join(','))].join('L'));
            }
          }
          boxes.push(b);placed=true;break;
        }
      }
    }
  }
  const r={overlap:[],outsideText:[]};
  nodes.forEach((a,i)=>{
    if(outside(rect(a)))r.outsideText.push(a.textContent);
    for(const b of nodes.slice(i+1))if(overlap(rect(a),rect(b)))r.overlap.push([a.textContent,b.textContent]);
  });
  return r;
}

// Natural Earth の陸域を 1/20 地図単位で標本化。船団・落下軌道とは区別する。
function overview({fit,s}){
  const svg=document.querySelector('#briefingView .br-svg');
  const report={code:s.code,sea:[],outside:{arrows:0,fronts:0,regions:0,circles:0},arrows:0};
  if(getComputedStyle(svg).visibility==='hidden')return {...report,globe:true};
  const {width:w,height:h}=svg.viewBox.baseVal;
  const canvas=document.createElement('canvas'),k=20;
  canvas.width=Math.ceil(w*k);canvas.height=Math.ceil(h*k);
  const ctx=canvas.getContext('2d');
  ctx.scale(k,k);ctx.translate(0,h);
  for(const p of svg.querySelectorAll('#x-land path'))ctx.fill(new Path2D(p.getAttribute('d')));
  const data=ctx.getImageData(0,0,canvas.width,canvas.height).data;
  const outside=([x,y])=>x<0||x>w||y>0||y< -h;
  const land=([x,y])=>!outside([x,y])&&data[4*(Math.floor((y+h)*k)*canvas.width+Math.floor(x*k))+3]>127;
  const pts=p=>p.getAttribute('d').slice(1).replace(/Z$/,'').split('L').map(v=>v.split(',').map(Number));
  const onLand=P=>P.every((b,i)=>{
    if(!land(b))return false;
    if(!i)return true;
    const a=P[i-1],n=Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])*k);
    for(let j=1;j<n;j++)if(!land(a.map((v,m)=>v+(b[m]-v)*j/n)))return false;
    return true;
  });
  for(const p of svg.querySelectorAll('.br-layer path[marker-end]')){
    if(p.getAttribute('marker-end')==='url(#br-ag)')continue;
    report.arrows++;
    let P=pts(p);
    if(fit&&!onLand(P)){
      // 最小の平行移動を優先し、経路の曲がりと進行方向を保つ。
      outer:for(let i=1;i<=100;i++)for(let j=0;j<i*6;j++){
        const a=j*Math.PI/(i*3),Q=P.map(([x,y])=>[x+i*.1*Math.cos(a),y+i*.1*Math.sin(a)]);
        if(onLand(Q)){P=Q;p.setAttribute('d','M'+P.join('L'));break outer;}
      }
    }
    if(P.some(outside))report.outside.arrows++;
    else if(!onLand(P))report.sea.push(P);
  }
  for(const [key,selector] of Object.entries({fronts:'.x-line path',regions:'.x-occ path[stroke="#ff8f7e"]',circles:'.x-fx path[fill="rgba(255,195,95,.22)"]'})){
    const paths=[...svg.querySelectorAll(selector)];
    if(fit&&key==='regions')for(const p of paths){
      const P=pts(p);
      if(P.some(outside))p.setAttribute('d','M'+P.map(([x,y])=>[Math.max(0,Math.min(w,x)),Math.min(0,Math.max(-h,y))]).join('L')+'Z');
    }
    report[key]=paths.length;
    report.outside[key]=paths.filter(p=>pts(p).some(outside)).length;
  }
  return report;
}

// 描画された面（包囲の穴・演習標的を含む）と盤の輪郭を使って、見本の座標を確定する。
function operation({i,id,sea}){
  const svg=document.querySelector('#briefingView .br-svg');
  const s=__p.OPS.find(o=>o.id==='__op').briefing.slides[i];
  const {width,height}=svg.viewBox.baseVal,box=svg.getBoundingClientRect();
  const k=Math.max(width*box.height/box.width,height)/80;
  const border=svg.querySelector('#br-front-board path');
  const point=([x,y])=>new DOMPoint(x,-y);
  const water=new Path2D(sea.length?window.__geo.d(sea)+'Z':'');
  const ctx=document.createElement('canvas').getContext('2d');
  const wet=([x,y])=>ctx.isPointInPath(water,x,-y);
  const inside=p=>border.isPointInFill(point(p));
  const fronts=[s.frontLine,...(s.pocketLine?[s.pocketLine]:[]),...(s.lines||[])];
  if(id==='kuwaitSouth'){
    // 西→東の境界。両端から盤外へ水平に延長して北側を味方色にする。
    const a=s.frontLine[0],b=s.frontLine.at(-1);
    const d=window.__geo.d([[0,a[1]],...s.frontLine,[120,b[1]],[120,90],[0,90]])+'Z';
    const [red,blue]=svg.querySelectorAll('.br-front-fill path');
    red.setAttribute('d','M0,0L120,0L120,-90L0,-90Z'+d);
    blue.setAttribute('d',d);
  }
  const fills=[...svg.querySelectorAll('.br-front-fill path')];
  const own=(p,e)=>fills.some(f=>f.getAttribute('fill').startsWith(e?'rgba(255,':'rgba(80,')&&f.isPointInFill(point(p)));
  const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const clear=([x,y],r)=>x>=r&&y>=r&&x<=width-r&&y<=height-r&&fronts.every(line=>line.every(([a,b],j)=>{
    if(!j)return true;
    const dx=line[j-1][0]-a,dy=line[j-1][1]-b;
    const t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1)));
    return Math.hypot(x-a-t*dx,y-b-t*dy)>=r;
  }));
  const nearest=(p,ok)=>{
    if(ok(p))return p;
    for(let n=1;n<=160;n++)for(let j=0;j<48;j++){
      const a=j*Math.PI/24,q=[p[0]+n*.2*Math.cos(a),p[1]+n*.2*Math.sin(a)];
      if(ok(q))return q;
    }
    throw Error('配置不可 '+s.code+' '+p);
  };
  const around=(p,r,ok)=>Array.from({length:16},(_,j)=>j*Math.PI/8).every(a=>ok([p[0]+r*Math.cos(a),p[1]+r*Math.sin(a)]));
  const last=window.__lastPositions??={};
  const moving=new Set(s.items.filter(a=>a.type==='arrow'&&a.kind!=='enemy').map(a=>a.name));
  for(const it of s.items){
    const arrow=it.type==='arrow',enemy=it.team==='e'||it.kind==='enemy';
    if(!arrow&&(it.type!=='unit'||moving.has(it.name)))continue;
    const ship=it.name?.endsWith('艦'),valid=q=>inside(q)&&(ship||!wet(q));
    const r=arrow&&enemy?2.25*k:1.155*(it.r||2.1)*k;
    const p=nearest(arrow?it.pts.at(-1):it.at,q=>valid(q)&&own(q,enemy)&&clear(q,r+(arrow&&enemy?0:1.2*k))&&
      around(q,r,v=>valid(v)&&own(v,enemy)));
    if(!arrow)it.at=p;
    else{
      let P=it.pts.slice(0,-1).map(q=>nearest(q,valid));
      if(!enemy&&!it.fromUnit&&last[it.name])P[0]=last[it.name];
      if(enemy){
        // 前線を越えてから戻る折り返しをなくす。矢頭全体を敵側に収める。
        while(P.length>1&&(!own(P.at(-1),true)||dist(P.at(-1),p)<3*k))P.pop();
        if(dist(P.at(-1),p)>2*k){
          const a=P.at(-1),t=2*k/dist(a,p);
          P.push(p.map((v,j)=>v+(a[j]-v)*t));
        }
      }else{
        const L=Math.max(r*.75,Math.min(5.5*k,dist(P[0],p)*.6));
        while(P.length>1&&dist(P.at(-1),p)<L+.1)P.pop();
        const a=P.at(-1),v=it.face||it.dir||[p[0]-a[0],p[1]-a[1]];
        const angle=Math.round(Math.atan2(v[1],v[0])/(Math.PI/4))*Math.PI/4;
        const q=[p[0]-L*Math.cos(angle),p[1]-L*Math.sin(angle)];
        if(L&&valid(q))P.push(q);
        else {delete it.face;delete it.dir;}
      }
      // 岬を横切る区間だけ、陸側に折点を置く。
      const route=[P[0]];
      const segment=(a,b)=>{
        const n=Math.ceil(dist(a,b)*30);
        for(let j=1;j<n;j++)if(!valid(a.map((v,m)=>v+(b[m]-v)*j/n)))return false;
        return true;
      };
      for(const b of [...P.slice(1),p]){
        const a=route.at(-1);
        if(sea.length&&!segment(a,b)){
          const mid=a.map((v,j)=>(v+b[j])/2);
          route.push(nearest(mid,q=>valid(q)&&segment(a,q)&&segment(q,b)));
        }
        route.push(b);
      }
      it.pts=route;
    }
    if(!enemy&&it.name)last[it.name]=p;
  }
  const g=svg.querySelector('.br-layer .br-new');
  g.replaceChildren();
  __p.brDrawFrontItems(g,s,true,s.pocketLine,true);
  for(const tooth of svg.querySelectorAll('.br-front-lines path[fill]:not([fill="none"])')){
    const pts=tooth.getAttribute('d').slice(1,-1).split('L').map(t=>t.split(',').map(Number));
    if(pts.some(p=>!border.isPointInFill(new DOMPoint(...p))))tooth.remove();
  }
}

async function measure(page,{s,which,i,name,board,id,expected}){
  const {inspectMap}=require('./briefing-board.cjs');
  let r;
  if(which==='ov'){
    r=await page.evaluate(overview,{s,fit:true});
    if(r.globe)r.before=await page.evaluate(labels,{fit:false});
    if(s.clearanceKm){
      if(r.circles!==s.airburstCircles.length)throw Error('空中爆発の描画数 '+s.code);
      r.clearanceKm=s.clearanceKm;
    }
  }
  else{
    if(id!=='shaoguan')await page.evaluate(operation,{i,id,sea:board.water.sea||[]});
    r=await page.evaluate(inspectMap,{slide:s,w:board.w,h:board.h,sea:board.water.sea,...(id==='shaoguan'?{bridges:['B','B2','D'],ends:['east','north']}:{})});
    r.sites=await page.evaluate(sites=>{
      const marks=[...document.querySelectorAll('#briefingView .br-svg > circle')];
      return sites.map(({id,x,y})=>{
        const c=marks.find(c=>c.nextElementSibling?.textContent.startsWith(id+' '));
        if(!c)throw Error('拠点なし '+id);
        return [id,Math.hypot(+c.getAttribute('cx')-x,+c.getAttribute('cy')+y)];
      });
    },expected||board.sites);
  }
  return {...r,...await page.evaluate(labels,{fit:true}),name};
}
module.exports={fitFront,labels,overview,measure};
