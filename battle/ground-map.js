/* 地上戦の左パネル「地形」タブ（C案）。地形・等高線は盤ごとに1回だけ描いてキャッシュし、
   タブを開いている間だけ視野枠・部隊点・架橋を間引いて重ねる。戦闘の数値・判定は変えない。 */
const GROUND_MAP_COLORS={
  '平地':'#727e62','沼地':'#416c64','山岳':'#936c59',
  '砂漠':'#9b845d','森':'#345642','市街':'#8a7280',
  '水域':'#244957','道路':'#e9c891','川':'#75bdcb',
  '橋':'#f4ece1','浅瀬':'#a0d4dc','外':'#101c26'
};
const GROUND_MAP_RGB=Object.fromEntries(Object.entries(GROUND_MAP_COLORS).map(([k,hex])=>[
  k,[parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)]
]));
const GROUND_MAP_WIDTH_CSS=160;   // 任務欄の中の地図（2026-12-10。前は左下の地形タブで 210）
const GROUND_MAP_INTERVAL_MS=100; // オーバーレイの通常更新間隔（ms、仮）。タブ閉時は描かない。

const groundMapCache=new WeakMap();
let groundMapOpen=false;
let groundMapActive=false;
let groundMapRenderedData=null;
let groundMapLegendData=null;
let groundMapHover=null; // {xKm, yKm} | null
let groundMapLastOverlayAt=-Infinity;
const groundMapStats={lastBuildMs:0,lastOverlayMs:0,overlayCount:0,overlayTotalMs:0};
const _gmRayCorner=new THREE.Vector3(), _gmRayDir=new THREE.Vector3();

function groundMapEls(){
  return {
    alt:document.getElementById('alt'),
    tabs:document.getElementById('groundAltTabs'),
    tabOps:document.getElementById('groundTabOps'),
    tabTerrain:document.getElementById('groundTabTerrain'),
    panel:document.getElementById('groundTerrainTab'),
    wrap:document.getElementById('groundTerrainMapWrap'),
    base:document.getElementById('groundTerrainBase'),
    overlay:document.getElementById('groundTerrainOverlay'),
    contourNote:document.getElementById('groundTerrainContourNote'),
    info:document.getElementById('groundTerrainInfo'),
    legend:document.getElementById('groundTerrainLegend')
  };
}

function groundMapModText(v){
  if(!v)return '不可';
  return '×'+(Number.isInteger(v)?String(v):String(Math.round(v*100)/100));
}
function groundMapModClass(v){
  if(!v||v<1)return 'gt-slow';
  if(v>1)return 'gt-fast';
  return 'gt-dim';
}

function groundMapSampleGrid(d){
  if(d.height?.grid)return d.height.grid;
  const wKm=d.meta.widthKm, hKm=d.meta.heightKm;
  const cols=96, rows=Math.max(24,Math.round(cols*hKm/wKm));
  const stepX=wKm/(cols-1), stepY=hKm/(rows-1);
  const scaleToM=1000/(GROUND_SCALE*(d.meta.elevationExaggeration||1));
  const m=new Float32Array(cols*rows);
  for(let r=0;r<rows;r++){
    const y=r*stepY;
    for(let c=0;c<cols;c++){
      const x=c*stepX;
      m[r*cols+c]=groundElevation(x,y,d)*scaleToM;
    }
  }
  return {x0:0,y0:0,stepX,stepY,stepKm:stepX,cols,rows,m};
}

function groundMapGridHeight(g,x,y){
  const sx=g.stepX||g.stepKm, sy=g.stepY||g.stepKm;
  const gx=Math.max(0,Math.min(g.cols-1.001,(x-g.x0)/sx));
  const gy=Math.max(0,Math.min(g.rows-1.001,(y-g.y0)/sy));
  const ix=Math.floor(gx), iy=Math.floor(gy), fx=gx-ix, fy=gy-iy;
  const m=g.m, k=iy*g.cols+ix;
  return (m[k]*(1-fx)+m[k+1]*fx)*(1-fy)+(m[k+g.cols]*(1-fx)+m[k+g.cols+1]*fx)*fy;
}

function groundMapContourSpec(maxM){
  if(maxM>=120)return {interval:20,major:100};
  if(maxM>=50)return {interval:10,major:50};
  if(maxM>=30)return {interval:5,major:20};
  if(maxM>=8)return {interval:2,major:10};
  return {interval:1,major:5};
}

function groundMapContourSegments(g,level){
  const cols=g.cols, rows=g.rows, m=g.m;
  const sx=g.stepX||g.stepKm, sy=g.stepY||g.stepKm, x0=g.x0, y0=g.y0;
  const segs=[];
  for(let r=0;r<rows-1;r++){
    const rowOff=r*cols, nextOff=(r+1)*cols;
    for(let c=0;c<cols-1;c++){
      const v0=m[rowOff+c], v1=m[rowOff+c+1], v2=m[nextOff+c+1], v3=m[nextOff+c];
      const a0=v0>=level?1:0, a1=v1>=level?1:0, a2=v2>=level?1:0, a3=v3>=level?1:0;
      const mask=a0|(a1<<1)|(a2<<2)|(a3<<3);
      if(mask===0||mask===15)continue;
      const hits=[];
      if(a0!==a1){const t=(level-v0)/(v1-v0);hits.push([x0+(c+t)*sx,y0+r*sy]);}
      if(a1!==a2){const t=(level-v1)/(v2-v1);hits.push([x0+(c+1)*sx,y0+(r+t)*sy]);}
      if(a2!==a3){const t=(level-v2)/(v3-v2);hits.push([x0+(c+1-t)*sx,y0+(r+1)*sy]);}
      if(a3!==a0){const t=(level-v3)/(v0-v3);hits.push([x0+c*sx,y0+(r+1-t)*sy]);}
      if(hits.length===2){
        segs.push(hits[0],hits[1]);
      }else if(hits.length===4){
        const centerAbove=((v0+v1+v2+v3)/4>=level)?1:0;
        if(centerAbove===a0){segs.push(hits[0],hits[1],hits[2],hits[3]);}
        else{segs.push(hits[0],hits[3],hits[1],hits[2]);}
      }
    }
  }
  return segs;
}

function groundMapTracePoly(ctx,pts,toX,toY){
  if(!pts||pts.length<3)return;
  ctx.moveTo(toX(pts[0][0]),toY(pts[0][1]));
  for(let i=1;i<pts.length;i++)ctx.lineTo(toX(pts[i][0]),toY(pts[i][1]));
  ctx.closePath();
}

function groundMapStrokeLine(ctx,pts,toX,toY){
  if(!pts||pts.length<2)return;
  ctx.moveTo(toX(pts[0][0]),toY(pts[0][1]));
  for(let i=1;i<pts.length;i++)ctx.lineTo(toX(pts[i][0]),toY(pts[i][1]));
}

function groundMapDrawBridgeMark(ctx,x,y,dpr,isFord){
  const s=3*dpr;
  ctx.save();
  if(isFord){
    ctx.beginPath();
    ctx.moveTo(x,y-s);ctx.lineTo(x+s,y);ctx.lineTo(x,y+s);ctx.lineTo(x-s,y);ctx.closePath();
    ctx.fillStyle=GROUND_MAP_COLORS['浅瀬'];
    ctx.strokeStyle='#0b1521';
    ctx.lineWidth=dpr;
    ctx.fill();ctx.stroke();
  }else{
    const h=2*dpr;
    ctx.fillStyle=GROUND_MAP_COLORS['橋'];
    ctx.strokeStyle='#0b1521';
    ctx.lineWidth=dpr;
    ctx.fillRect(x-s,y-h,s*2,h*2);
    ctx.strokeRect(x-s,y-h,s*2,h*2);
    ctx.beginPath();ctx.moveTo(x,y-h*.6);ctx.lineTo(x,y+h*.6);
    ctx.strokeStyle='#5a625d';ctx.stroke();
  }
  ctx.restore();
}

function groundMapOutlinedText(ctx,text,x,y,sizePx,color,align='center',baseline='middle',fontFamily='"Chakra Petch",sans-serif'){
  ctx.save();
  ctx.font=`600 ${sizePx}px ${fontFamily}`;
  ctx.textAlign=align;
  ctx.textBaseline=baseline;
  ctx.lineJoin='round';
  ctx.lineWidth=Math.max(2,sizePx*.22);
  ctx.strokeStyle='#14212b';
  ctx.strokeText(text,x,y);
  ctx.fillStyle=color;
  ctx.fillText(text,x,y);
  ctx.restore();
}

function groundMapBuildBase(d){
  const t0=performance.now();
  const wKm=d.meta.widthKm, hKm=d.meta.heightKm;
  const cssW=GROUND_MAP_WIDTH_CSS;
  const cssH=Math.max(110,Math.min(180,Math.round(cssW*hKm/wKm)));
  const dpr=(typeof WOS_LIGHT!=='undefined'&&WOS_LIGHT)?1:Math.min(2,window.devicePixelRatio||1);
  const cw=Math.round(cssW*dpr), ch=Math.round(cssH*dpr);
  const scaleX=cw/wKm, scaleY=ch/hKm, scale=Math.min(scaleX,scaleY);
  const toX=km=>km*scaleX, toY=km=>(hKm-km)*scaleY;

  const canvas=document.createElement('canvas');
  canvas.width=cw; canvas.height=ch;
  const ctx=canvas.getContext('2d');

  const grid=groundMapSampleGrid(d);
  let maxM=0;
  for(let i=0;i<grid.m.length;i++)if(grid.m[i]>maxM)maxM=grid.m[i];
  const {interval,major}=groundMapContourSpec(maxM);

  // 1. 地形セル色＋陰影のラスター描画
  const img=ctx.createImageData(cw,ch);
  const data=img.data;
  const cells=d.terrain.cells, tCols=d.terrain.cols, tRows=d.terrain.rows, cellKm=d.meta.cellKm;
  const plainRgb=GROUND_MAP_RGB['平地'];
  const elevDiv=d.height?.grid?11:1.9;
  const hBuf=new Float32Array(cw*ch);
  for(let py=0;py<ch;py++){
    const kmY=hKm-(py+.5)/scaleY;
    for(let px=0;px<cw;px++){
      const kmX=(px+.5)/scaleX;
      hBuf[py*cw+px]=groundMapGridHeight(grid,kmX,kmY);
    }
  }
  for(let py=0;py<ch;py++){
    const kmY=hKm-(py+.5)/scaleY;
    const tr=Math.max(0,Math.min(tRows-1,Math.floor(kmY/cellKm)));
    const py0=Math.max(0,py-1), py1=Math.min(ch-1,py+1);
    for(let px=0;px<cw;px++){
      const kmX=(px+.5)/scaleX;
      const tc=Math.max(0,Math.min(tCols-1,Math.floor(kmX/cellKm)));
      const kind=cells[tr*tCols+tc]||'平地';
      const rgb=GROUND_MAP_RGB[kind]||plainRgb;
      const px0=Math.max(0,px-1), px1=Math.min(cw-1,px+1);
      const z=hBuf[py*cw+px];
      const dx=(hBuf[py*cw+px1]-hBuf[py*cw+px0])*.5;
      const dy=(hBuf[py1*cw+px]-hBuf[py0*cw+px])*.5;
      const shade=Math.max(-12,Math.min(12,(dx-dy)*.6))+Math.min(z/elevDiv,17);
      const off=(py*cw+px)*4;
      data[off]=Math.max(0,Math.min(255,rgb[0]+shade));
      data[off+1]=Math.max(0,Math.min(255,rgb[1]+shade));
      data[off+2]=Math.max(0,Math.min(255,rgb[2]+shade));
      data[off+3]=255;
    }
  }
  ctx.putImageData(img,0,0);

  // 2. 等高線（細線・主曲線）
  const contourLabels=[];
  const minorPath=new Path2D(), majorPath=new Path2D();
  for(let level=interval;level<=maxM;level+=interval){
    const isMajor=level%major===0;
    const segs=groundMapContourSegments(grid,level);
    const path=isMajor?majorPath:minorPath;
    for(let i=0;i<segs.length;i+=2){
      const a=segs[i], b=segs[i+1];
      path.moveTo(toX(a[0]),toY(a[1]));
      path.lineTo(toX(b[0]),toY(b[1]));
    }
    if(isMajor&&segs.length){
      // 盤内かつ陸上で端から離れた代表点を1つ拾う
      let best=null, bestScore=Infinity;
      const targetX=wKm*.36, targetY=hKm*.62;
      for(let i=0;i<segs.length;i+=4){
        const p=segs[i];
        if(p[0]<wKm*.08||p[0]>wKm*.92||p[1]<hKm*.1||p[1]>hKm*.9)continue;
        if(!groundInside(p[0],p[1],d.display.board)||groundStandingWater(p[0],p[1],d))continue;
        const score=(p[0]-targetX)**2+(p[1]-targetY)**2;
        if(score<bestScore){bestScore=score;best=p;}
      }
      if(best)contourLabels.push({level,x:best[0],y:best[1]});
    }
  }
  ctx.save();
  ctx.lineCap='round';
  ctx.strokeStyle='#a29878';
  ctx.lineWidth=Math.max(.55*dpr,scale*.21);
  ctx.stroke(minorPath);
  ctx.strokeStyle='#d5c2a0';
  ctx.lineWidth=Math.max(1.0*dpr,scale*.43);
  ctx.stroke(majorPath);
  ctx.restore();

  // 3. 森
  const forest=d.objects?.forest;
  if(forest){
    ctx.save();
    ctx.fillStyle=GROUND_MAP_COLORS['森'];
    ctx.strokeStyle=GROUND_MAP_COLORS['森'];
    ctx.lineCap='round';ctx.lineJoin='round';
    for(const band of forest.bands||[]){
      const river=d.water.rivers.find(r=>r.id===band.river);
      if(!river)continue;
      ctx.lineWidth=Math.max(dpr,scale*2*(band.bankMinKm||.25));
      ctx.beginPath();
      for(let i=0;i<river.points.length-1;i++){
        let a=river.points[i], b=river.points[i+1];
        if(a[1]>b[1]){const t=a;a=b;b=t;}
        const y0=Math.max(a[1],band.yMin), y1=Math.min(b[1],band.yMax);
        if(y0>=y1)continue;
        const dy=b[1]-a[1]||1e-6;
        const x0=a[0]+(b[0]-a[0])*(y0-a[1])/dy, x1=a[0]+(b[0]-a[0])*(y1-a[1])/dy;
        ctx.moveTo(toX(x0),toY(y0));ctx.lineTo(toX(x1),toY(y1));
      }
      ctx.stroke();
    }
    for(const island of forest.islands||[]){
      ctx.beginPath();groundMapTracePoly(ctx,island.polygon,toX,toY);ctx.fill();
    }
    for(const row of forest.windbreaks||[]){
      ctx.lineWidth=Math.max(scale*.31,(row.widthKm||.2)*scale);
      ctx.beginPath();groundMapStrokeLine(ctx,row.points,toX,toY);ctx.stroke();
    }
    ctx.restore();
  }

  // 4. 市街
  ctx.save();
  ctx.fillStyle=GROUND_MAP_COLORS['市街'];
  for(const item of [...(d.objects?.districts||[]),...(d.objects?.settlements||[])]){
    if(item.polygon){
      ctx.beginPath();groundMapTracePoly(ctx,item.polygon,toX,toY);ctx.fill();
    }
  }
  ctx.restore();

  // 5. 水域（海・池）
  ctx.save();
  ctx.fillStyle=GROUND_MAP_COLORS['水域'];
  ctx.beginPath();
  groundMapTracePoly(ctx,d.water.sea,toX,toY);
  for(const pond of d.water.ponds||[])groundMapTracePoly(ctx,pond,toX,toY);
  ctx.fill();
  ctx.restore();

  // 6. 川
  ctx.save();
  ctx.strokeStyle=GROUND_MAP_COLORS['川'];
  ctx.lineCap='round';ctx.lineJoin='round';
  for(const river of d.water.rivers||[]){
    const pts=river.points, ws=river.widths;
    for(let i=0;i<pts.length-1;i++){
      ctx.lineWidth=Math.max(scale*.57,((ws[i]+ws[i+1])/2)*scale);
      ctx.beginPath();
      ctx.moveTo(toX(pts[i][0]),toY(pts[i][1]));
      ctx.lineTo(toX(pts[i+1][0]),toY(pts[i+1][1]));
      ctx.stroke();
    }
  }
  ctx.restore();

  // 7. 道路（地方道 → 幹線道）
  const roads=[...(d.objects?.roads||[])].sort((a,b)=>(a.type==='main'?1:0)-(b.type==='main'?1:0));
  ctx.save();
  ctx.lineCap='round';ctx.lineJoin='round';
  for(const road of roads){
    const main=road.type==='main';
    const wPx=Math.max(dpr*(main?1.1:.75),scale*(main?.47:.30));
    ctx.strokeStyle='#53473d';
    ctx.lineWidth=wPx+Math.max(.5*dpr,scale*.17);
    ctx.beginPath();groundMapStrokeLine(ctx,road.points,toX,toY);ctx.stroke();
    ctx.strokeStyle=main?'#e5c18a':'#c3a575';
    ctx.lineWidth=wPx;
    ctx.beginPath();groundMapStrokeLine(ctx,road.points,toX,toY);ctx.stroke();
  }
  ctx.restore();

  // 8. 盤外マスク＋境界線
  ctx.save();
  ctx.globalCompositeOperation='destination-in';
  ctx.fillStyle='#fff';
  ctx.beginPath();groundMapTracePoly(ctx,d.display.board,toX,toY);ctx.fill();
  ctx.globalCompositeOperation='destination-over';
  ctx.fillStyle=GROUND_MAP_COLORS['外'];
  ctx.fillRect(0,0,cw,ch);
  ctx.globalCompositeOperation='source-over';
  ctx.strokeStyle='#637684';
  ctx.lineWidth=Math.max(.8*dpr,scale*.22);
  ctx.beginPath();groundMapTracePoly(ctx,d.display.board,toX,toY);ctx.stroke();
  ctx.restore();

  // 9. 固定橋・浅瀬
  for(const b of d.objects?.bridges||[])groundMapDrawBridgeMark(ctx,toX(b.x),toY(b.y),dpr,false);
  for(const f of d.objects?.fords||[])groundMapDrawBridgeMark(ctx,toX(f.x),toY(f.y),dpr,true);

  // 10. 拠点記号
  const siteOffsets=d.meta.id==='kuwaitSouth'?{B:[-7,4],C:[6,3],G:[-5,5]}:{};
  for(const s of d.sites||[]){
    const sx=toX(s.x), sy=toY(s.y);
    ctx.fillStyle='#e6edf6';
    ctx.fillRect(sx-dpr,sy-dpr,2*dpr,2*dpr);
    const off=siteOffsets[s.id]||[0,-6];
    const lx=Math.max(8*dpr,Math.min(cw-8*dpr,sx+off[0]*dpr));
    const ly=Math.max(8*dpr,Math.min(ch-8*dpr,sy+off[1]*dpr));
    groundMapOutlinedText(ctx,s.id,lx,ly,9*dpr,'#e6edf6');
  }

  // 11. 等高線ラベル（最大2個、互いに近すぎないもの）
  const placedLabels=[];
  for(const item of contourLabels){
    const lx=toX(item.x), ly=toY(item.y);
    if(placedLabels.some(p=>Math.hypot(p.x-lx,p.y-ly)<22*dpr))continue;
    groundMapOutlinedText(ctx,String(item.level),lx,ly,8.5*dpr,'#e1d5b6');
    placedLabels.push({x:lx,y:ly});
    if(placedLabels.length>=2)break;
  }

  // 12. 方位（N）と縮尺バー
  groundMapOutlinedText(ctx,'N',11*dpr,9*dpr,9.5*dpr,'#e6edf6');
  ctx.save();
  ctx.fillStyle='#e6edf6';
  ctx.beginPath();
  ctx.moveTo(11*dpr,15*dpr);ctx.lineTo(8*dpr,22*dpr);ctx.lineTo(11*dpr,20*dpr);ctx.lineTo(14*dpr,22*dpr);
  ctx.closePath();ctx.fill();
  ctx.restore();

  const barKm=wKm<=60?10:wKm<=120?20:50;
  const barLen=barKm*scaleX;
  const bx=cw-9*dpr-barLen, by=ch-9*dpr;
  ctx.save();
  ctx.strokeStyle='#1b2833';ctx.lineWidth=3*dpr;
  ctx.beginPath();ctx.moveTo(bx,by);ctx.lineTo(bx+barLen,by);ctx.stroke();
  ctx.strokeStyle='#e6edf6';ctx.lineWidth=dpr;
  ctx.beginPath();ctx.moveTo(bx,by);ctx.lineTo(bx+barLen,by);
  for(const tx of [bx,bx+barLen/2,bx+barLen]){ctx.moveTo(tx,by-2*dpr);ctx.lineTo(tx,by+1.5*dpr);}
  ctx.stroke();
  ctx.restore();
  groundMapOutlinedText(ctx,barKm+' km',bx+barLen/2,by-7*dpr,8.5*dpr,'#e6edf6');

  const buildMs=performance.now()-t0;
  groundMapStats.lastBuildMs=buildMs;
  const entry={canvas,cssW,cssH,cw,ch,dpr,interval,major,buildMs};
  groundMapCache.set(d,entry);
  return entry;
}

function groundMapEnsureBase(){
  const d=groundData();
  const els=groundMapEls();
  if(!els.base||!els.overlay||!els.wrap)return null;
  let entry=groundMapCache.get(d);
  if(!entry)entry=groundMapBuildBase(d);
  if(groundMapRenderedData!==d){
    groundMapRenderedData=d;
    els.wrap.style.height=entry.cssH+'px';
    els.base.width=entry.cw; els.base.height=entry.ch;
    els.overlay.width=entry.cw; els.overlay.height=entry.ch;
    els.base.getContext('2d').drawImage(entry.canvas,0,0);
    if(els.contourNote)els.contourNote.textContent=`等高線 ${entry.interval} m ／ 太線 ${entry.major} m`;
  }
  if(groundMapLegendData!==d){
    groundMapLegendData=d;
    groundMapBuildLegend(d,els.legend);
  }
  return entry;
}

function groundMapCameraBoundsKm(d){
  if(typeof camera==='undefined'||!camera||typeof controls==='undefined'||!controls)return null;
  const wKm=d.meta.widthKm, hKm=d.meta.heightKm;
  const planeY=controls.target.y;
  const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
  let minX=Infinity, maxX=-Infinity, minY=Infinity, maxY=-Infinity, hits=0;
  const dist=camera.position.distanceTo(controls.target);
  for(const [nx,ny] of corners){
    _gmRayCorner.set(nx,ny,.5).unproject(camera);
    _gmRayDir.copy(_gmRayCorner).sub(camera.position).normalize();
    let wx, wz;
    if(_gmRayDir.y<-0.04){
      const t=Math.min(dist*4,(planeY-camera.position.y)/_gmRayDir.y);
      wx=camera.position.x+_gmRayDir.x*t;
      wz=camera.position.z+_gmRayDir.z*t;
      hits++;
    }else{
      const t=dist*2.5;
      wx=camera.position.x+_gmRayDir.x*t;
      wz=camera.position.z+_gmRayDir.z*t;
    }
    const kmX=groundMapX(wx), kmY=groundMapY(wz);
    if(kmX<minX)minX=kmX; if(kmX>maxX)maxX=kmX;
    if(kmY<minY)minY=kmY; if(kmY>maxY)maxY=kmY;
  }
  if(!hits){
    const cx=groundMapX(controls.target.x), cy=groundMapY(controls.target.z);
    const half=Math.max(4,dist/GROUND_SCALE*.6);
    minX=cx-half; maxX=cx+half; minY=cy-half*.75; maxY=cy+half*.75;
  }
  minX=Math.max(0,Math.min(wKm,minX)); maxX=Math.max(0,Math.min(wKm,maxX));
  minY=Math.max(0,Math.min(hKm,minY)); maxY=Math.max(0,Math.min(hKm,maxY));
  if(maxX-minX<.5||maxY-minY<.5)return null;
  return {minX,maxX,minY,maxY};
}

function groundMapDraw(force=false){
  if(!groundMapActive||!groundMapOpen||typeof op==='undefined'||!op?.ground)return;
  if(!groundMapEls().wrap?.offsetParent)return;   // 任務欄をたたんだとき・パネルを隠したときは描かない
  const now=performance.now();
  if(!force&&now-groundMapLastOverlayAt<GROUND_MAP_INTERVAL_MS)return;
  groundMapLastOverlayAt=now;

  const entry=groundMapEnsureBase();
  if(!entry)return;
  const t0=performance.now();
  const d=groundData();
  const {cw,ch,dpr}=entry;
  const wKm=d.meta.widthKm, hKm=d.meta.heightKm;
  const scaleX=cw/wKm, scaleY=ch/hKm;
  const toX=km=>km*scaleX, toY=km=>(hKm-km)*scaleY;

  const ctx=groundMapEls().overlay.getContext('2d');
  ctx.clearRect(0,0,cw,ch);

  // 1. 完成した工兵橋
  if(typeof groundBridges!=='undefined'){
    for(const b of groundBridges){
      if(b.complete&&b.hp>0)groundMapDrawBridgeMark(ctx,toX(b.x),toY(b.y),dpr,false);
    }
  }

  // 2. カメラの視野枠
  const cam=groundMapCameraBoundsKm(d);
  if(cam){
    const l=Math.round(toX(cam.minX))+.5, r=Math.round(toX(cam.maxX))-.5;
    const t=Math.round(toY(cam.maxY))+.5, b=Math.round(toY(cam.minY))-.5;
    const rw=Math.max(4,r-l), rh=Math.max(4,b-t);
    ctx.strokeStyle='#372f22';
    ctx.lineWidth=Math.max(1,dpr);
    ctx.strokeRect(l-dpr,t-dpr,rw+2*dpr,rh+2*dpr);
    ctx.strokeStyle='#f0d49a';
    ctx.lineWidth=Math.max(1,dpr);
    ctx.strokeRect(l,t,rw,rh);
  }

  // 3. 自軍点・見えている敵点（groundVisible / revealMode に従う）
  const rDot=2.2*dpr;
  const reveal=typeof revealMode!=='undefined'&&revealMode;
  if(typeof fleets!=='undefined'){
    for(const f of fleets){
      if(!f.alive||f.embarked||f.mark==='site')continue;
      if(f.team===0){
        if(!f.groundApproach&&groundAbsent(f))continue;
      }else{
        if(groundAbsent(f)||!(groundSeenBy(0,f)||reveal))continue;
      }
      const px=toX(groundMapX(f.pos.x)), py=toY(groundMapY(f.pos.z));
      if(px<-rDot||px>cw+rDot||py<-rDot||py>ch+rDot)continue;
      ctx.beginPath();ctx.arc(px,py,rDot+dpr,0,Math.PI*2);
      ctx.fillStyle='#111920';ctx.fill();
      ctx.beginPath();ctx.arc(px,py,rDot,0,Math.PI*2);
      ctx.fillStyle=f.team===0?'#7fc8ff':'#ff6a45';ctx.fill();
    }
  }

  // 拠点の四角（陣営の色）と、引いた線（battle/ground-mission.js）
  if(typeof groundMissionMapDraw==='function')groundMissionMapDraw(ctx,toX,toY,dpr);

  // 4. ホバー地点の輪
  if(groundMapHover){
    const hx=toX(groundMapHover.xKm), hy=toY(groundMapHover.yKm);
    ctx.beginPath();ctx.arc(hx,hy,4*dpr,0,Math.PI*2);
    ctx.strokeStyle='#07141c';ctx.lineWidth=3*dpr;ctx.stroke();
    ctx.beginPath();ctx.arc(hx,hy,4*dpr,0,Math.PI*2);
    ctx.strokeStyle='#fff6d0';ctx.lineWidth=dpr;ctx.stroke();
  }

  const cost=performance.now()-t0;
  groundMapStats.lastOverlayMs=cost;
  groundMapStats.overlayCount++;
  groundMapStats.overlayTotalMs+=cost;
}

function groundMapSwatchClass(kind){
  if(kind==='道路'||kind==='川')return 'gt-swatch line';
  if(kind==='橋')return 'gt-swatch bridge';
  if(kind==='浅瀬')return 'gt-swatch ford';
  if(kind==='森')return 'gt-swatch forest';
  return 'gt-swatch';
}

function groundMapInspect(xKm,yKm){
  const d=groundData(), rules=groundRuleSet();
  const inBoard=xKm>=0&&xKm<d.meta.widthKm&&yKm>=0&&yKm<d.meta.heightKm&&groundInside(xKm,yKm,d.display.board);
  if(!inBoard)return {inBoard:false,terrain:'盤外',elevM:0,movement:{vehicle:0,wheel:0,infantry:0},note:'盤の外（通行不可）'};
  const wx=groundWorldX(xKm), wz=groundWorldZ(yKm);
  const elevM=Math.round(groundHeight(wx,wz)*1000/(GROUND_SCALE*(d.meta.elevationExaggeration||1)));
  const move={
    vehicle:groundPass(xKm,yKm,'vehicle')?groundFactor(wx,wz,'vehicle'):0,
    wheel:groundPass(xKm,yKm,'wheel')?groundFactor(wx,wz,'wheel'):0,
    infantry:groundPass(xKm,yKm,'infantry')?groundFactor(wx,wz,'infantry'):0
  };
  const c=Math.max(0,Math.min(d.terrain.cols-1,Math.floor(xKm/d.meta.cellKm)));
  const r=Math.max(0,Math.min(d.terrain.rows-1,Math.floor(yKm/d.meta.cellKm)));
  const cellKind=d.terrain.cells[r*d.terrain.cols+c]||'平地';

  let onRiver=false, onBridge=false, onFord=false;
  for(const river of d.water.rivers||[]){
    const rv=groundRiverAt(xKm,yKm,river);
    if(rv.dist>=rv.width/2+.12)continue;
    onRiver=true;
    if((d.objects.bridges||[]).some(b=>b.river===river.id&&Math.hypot(xKm-b.x,yKm-b.y)<.9)||groundBuiltBridgeAt(xKm,yKm,river.id)){
      onBridge=true;
    }else if((d.objects.fords||[]).some(f=>f.river===river.id&&Math.abs((xKm-f.x)*rv.tx+(yKm-f.y)*rv.ty)<=(f.widthKm+d.meta.cellKm)/2&&Math.hypot(xKm-f.x,yKm-f.y)<rv.width/2+d.meta.cellKm)){
      onFord=true;
    }
  }
  const cover=typeof groundTerrainCover==='function'?groundTerrainCover({pos:{x:wx,z:wz}}):null;
  let terrain=cellKind;
  if(groundStandingWater(xKm,yKm,d))terrain='水域';
  else if(onBridge)terrain='橋';
  else if(onFord)terrain='浅瀬';
  else if(onRiver)terrain='川';
  else if(groundRoadQuery(d)(xKm,yKm))terrain='道路';
  else if(cover==='town')terrain='市街';
  else if(cover==='forest')terrain='森';

  let note='遮蔽・視界の地形補正なし';
  if(cover==='town'){
    const cv=rules.combat.infantryCover.town;
    note=`歩兵遮蔽 ${cv.direct.h}/${cv.blast.h}・建物で遮断`;
  }else if(cover==='forest'){
    const cv=rules.combat.infantryCover.forest;
    note=`歩兵遮蔽 ${cv.direct.h}/${cv.blast.h}・発見${groundMapModText(rules.sight.forest)}`;
  }else if(cellKind==='山岳'){
    note='起伏で視線遮断';
  }
  if(typeof groundSites!=='undefined'&&typeof groundForceStatus==='function'){
    const nearSite=groundSites.find(s=>Math.hypot(s.x-xKm,s.y-yKm)<Math.max(1.8,(s.captureRadius||0)/GROUND_SCALE));
    if(nearSite){
      const hqs=groundForceStatus().filter(r=>r.forwardHqKnownSiteId===nearSite.id&&!r.hasSurrendered&&(r.team===0||r.seen));
      if(hqs.length){
        const labels=hqs.map(r=>`${r.name}${r.inPocketKnown?'（包囲下）':''}`).join('・');
        note=`前線指揮所 [${nearSite.id} ${nearSite.name}]: ${labels}`;
      }
    }
  }
  return {inBoard:true,terrain,elevM,movement:move,note};
}

function groundMapRenderInfo(info){
  const el=groundMapEls().info;
  if(!el)return;
  if(!info){
    el.innerHTML='<div class="gt-info-idle">地図にカーソルを載せると地点情報を表示</div>';
    return;
  }
  const swColor=GROUND_MAP_COLORS[info.terrain]||'#4a5a68';
  const swCls=groundMapSwatchClass(info.terrain);
  const swStyle=info.terrain==='橋'?'':`style="background:${swColor}"`;
  const m=info.movement;
  const elevText=info.inBoard?`標高 ${info.elevM} m`:'盤外';
  el.innerHTML=
    `<div class="gt-info-top"><span class="gt-info-kind"><i class="${swCls}" ${swStyle}></i>${info.terrain}</span><span class="gt-info-elev">${elevText}</span></div>`+
    `<div class="gt-info-move">`+
      `<span>装軌<b class="${groundMapModClass(m.vehicle)}">${groundMapModText(m.vehicle)}</b></span>`+
      `<span>装輪<b class="${groundMapModClass(m.wheel)}">${groundMapModText(m.wheel)}</b></span>`+
      `<span>歩兵<b class="${groundMapModClass(m.infantry)}">${groundMapModText(m.infantry)}</b></span>`+
    `</div>`+
    `<div class="gt-info-note">${info.note}</div>`;
}

function groundMapBuildLegend(d,container){
  if(!container)return;
  const rules=groundRuleSet(), mv=rules.movement, cov=rules.combat.infantryCover, sight=rules.sight;
  const hasMountain=d.terrain.cells.includes('山岳');
  const hasFords=(d.objects?.fords?.length||0)>0;
  const types=['平地','沼地','山岳','砂漠','森','市街','水域','道路','川','橋'];
  if(!hasMountain&&hasFords){
    types.splice(types.indexOf('山岳'),1);
    types.push('浅瀬');
  }else if(hasFords){
    types.push('浅瀬');
  }
  const moveFor=kind=>{
    if(kind==='沼地')return mv.marsh;
    if(kind==='道路'||kind==='橋')return mv.road;
    if(kind==='川')return mv.river;
    if(kind==='水域')return {vehicle:0,wheel:0,infantry:0};
    return {vehicle:1,wheel:1,infantry:1};
  };
  const rows=types.map(kind=>{
    const m=moveFor(kind);
    const cv=kind==='森'?cov.forest:kind==='市街'?cov.town:null;
    const harm=cv?`${cv.direct.h}/${cv.blast.h}`:'–';
    const sg=kind==='森'?'発見'+groundMapModText(sight.forest):kind==='市街'?'建物で遮断':kind==='山岳'?'起伏で遮断':'—';
    const swCls=groundMapSwatchClass(kind);
    const swStyle=kind==='橋'?'':`style="background:${GROUND_MAP_COLORS[kind]}"`;
    return `<tr>`+
      `<td><i class="${swCls}" ${swStyle}></i>${kind}</td>`+
      `<td class="${m.vehicle?'gt-num ':''}${groundMapModClass(m.vehicle)}">${groundMapModText(m.vehicle)}</td>`+
      `<td class="${m.wheel?'gt-num ':''}${groundMapModClass(m.wheel)}">${groundMapModText(m.wheel)}</td>`+
      `<td class="${m.infantry?'gt-num ':''}${groundMapModClass(m.infantry)}">${groundMapModText(m.infantry)}</td>`+
      `<td class="${cv?'gt-num':'gt-dim'}">${harm}</td>`+
      `<td class="${sg==='—'?'gt-dim':''}">${sg}</td>`+
    `</tr>`;
  }).join('');
  const riverWas=groundMapModText(mv.river.was);
  const marshWas=groundMapModText(mv.marsh.was);
  const highSight=groundMapModText(Math.round((1+sight.heightGain)*100)/100);
  container.innerHTML=
    `<div class="gt-legend-head"><b>移動倍率</b><span>遮蔽＝歩兵の被害倍率</span></div>`+
    `<table class="gt-table"><thead><tr><th></th><th>装軌</th><th>装輪</th><th>歩兵</th><th>直撃/爆風</th><th>視界</th></tr></thead><tbody>${rows}</tbody></table>`+
    `<div class="gt-notes">`+
      `<div>川は橋・浅瀬の外。橋は道路上の値。</div>`+
      `<div>川：W.A.S.・偵察・APC・工兵 ${riverWas}</div>`+
      `<div>沼地：W.A.S.・工兵 ${marshWas}</div>`+
      `<div>高所：索敵距離 最大${highSight}</div>`+
    `</div>`;
}

function groundMapSetTab(tab){
  const els=groundMapEls();
  if(!els.alt||!els.panel||!els.tabOps||!els.tabTerrain)return;
  const open=groundMapActive&&tab==='terrain';
  groundMapOpen=open;
  els.alt.classList.toggle('ground-terrain-open',open);
  els.panel.hidden=!open;
  els.tabOps.setAttribute('aria-selected',String(!open));
  els.tabTerrain.setAttribute('aria-selected',String(open));
  if(open){
    groundMapEnsureBase();
    groundMapDraw(true);
  }
}

function groundMapConfigure(active){
  groundMapActive=!!active;
  groundMapHover=null;
  groundMapLastOverlayAt=-Infinity;
  const els=groundMapEls();
  if(els.tabs)els.tabs.hidden=true;
  groundMapSetTab('ops');
  groundMapOpen=!!active;   // 地図は任務欄にあり、地上戦のあいだはいつも描く（2026-12-10）
  if(active){groundMapEnsureBase();groundMapDraw(true);}
  groundMapRenderInfo(null);
  if(!active){
    groundMapRenderedData=null;
    groundMapLegendData=null;
  }
}

function groundMapEventToKm(e){
  const overlay=groundMapEls().overlay;
  if(!overlay)return null;
  const rect=overlay.getBoundingClientRect();
  if(!rect.width||!rect.height)return null;
  const d=groundData();
  const u=Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width));
  const v=Math.max(0,Math.min(1,(e.clientY-rect.top)/rect.height));
  return {xKm:u*d.meta.widthKm, yKm:(1-v)*d.meta.heightKm};
}

function groundMapInitEvents(){
  const els=groundMapEls();
  if(els.tabOps)els.tabOps.addEventListener('click',()=>groundMapSetTab('ops'));
  if(els.tabTerrain)els.tabTerrain.addEventListener('click',()=>groundMapSetTab('terrain'));
  if(els.overlay){
    els.overlay.addEventListener('pointermove',e=>{
      if(!groundMapOpen||!groundMapActive)return;
      const pt=groundMapEventToKm(e);
      if(!pt)return;
      groundMapHover=pt;
      groundMapRenderInfo(groundMapInspect(pt.xKm,pt.yKm));
      if(typeof groundPointInfoShow==='function')groundPointInfoShow(true,e);
      groundMapDraw(true);
    });
    els.overlay.addEventListener('pointerleave',()=>{
      if(!groundMapHover)return;
      groundMapHover=null;
      groundMapRenderInfo(null);
      if(typeof groundPointInfoShow==='function')groundPointInfoShow(false);
      groundMapDraw(true);
    });
    els.overlay.addEventListener('click',e=>{
      if(!groundMapOpen||!groundMapActive)return;
      const pt=groundMapEventToKm(e);
      if(!pt||typeof flyTo!=='function')return;
      const target=groundPoint(pt.xKm,pt.yKm);
      const offset=camera.position.clone().sub(controls.target);
      flyTo(target,offset,offset.length());
      groundMapDraw(true);
    });
  }
}
groundMapInitEvents();
