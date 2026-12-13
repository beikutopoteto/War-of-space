// 見本専用。盤と同じ南西原点の km。地形 JS はページのグローバルを汚さずに読む。
const fs = require('fs');
const vm = require('vm');

function readBoard(file, id) {
  const window = { WOS_TERRAIN: {} };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { window }, { filename: file });
  const { meta, water, objects, height, terrain } = window.WOS_TERRAIN[id];
  const { roads, bridges, opBridgeSites, brokenBridges, fords, settlements } = objects;
  return { w: meta.widthKm, h: meta.heightKm, cell: meta.cellKm, water, grid: height.grid,
    terrain, roads, bridges, opBridgeSites, brokenBridges, fords, settlements };
}

// Playwright の page.evaluate に渡す。陰影は標高格子の北西光、川幅は各断面の実寸。
function drawBoard({ board, labels, towns }) {
  const { el, d } = window.__geo;
  const svg = document.querySelector('#briefingView .br-svg');
  const { w, h, grid, water, terrain, cell } = board;
  const group = before => {
    const g = el('g', { 'clip-path': 'url(#br-front-board)' });
    svg.insertBefore(g, svg.querySelector(before));
    return g;
  };
  const base = group('.br-front-fill'), layer = group('.br-front-lines');
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w / grid.stepKm);
  canvas.height = Math.round(h / grid.stepKm);
  const ctx = canvas.getContext('2d');
  for (let j = 0; j < canvas.height; j++) for (let i = 0; i < canvas.width; i++) {
    const x = i * grid.stepKm, y = j * grid.stepKm;
    const k = Math.round((y-grid.y0)/grid.stepKm)*grid.cols + Math.round((x-grid.x0)/grid.stepKm);
    const slope = (grid.m[k+1]-grid.m[k-1]+grid.m[k-grid.cols]-grid.m[k+grid.cols]) / (2000*grid.stepKm);
    const mountain = terrain.cells[Math.floor(y/cell)*terrain.cols+Math.floor(x/cell)] === '山岳';
    ctx.fillStyle = slope > 0 ? '#c8c8c8' : '#07111f';
    ctx.globalAlpha = Math.min(.42, Math.abs(slope)*(mountain ? .85 : .45));
    ctx.fillRect(i, canvas.height-1-j, 1, 1);
  }
  el('image', { href: canvas.toDataURL(), x:0, y:-h, width:w, height:h }, base);
  for (const town of [...(board.settlements || []), ...towns]) {
    if (town.polygon) el('path', { d:d(town.polygon)+'Z', fill:'rgba(200,200,200,.24)', stroke:'#c8c8c8',
      'stroke-width':.15, 'stroke-dasharray':'.4 .4' }, base);
    else el('circle', { cx:town.x, cy:-town.y, r:.48, fill:'#e9eef3' }, layer);
  }
  for (const lake of water.ponds) el('path', { d:d(lake)+'Z', fill:'#0b2a44', stroke:'#5fa4c4', 'stroke-width':.15 }, layer);
  const stroke = (pts, color, width) => el('path', { d:d(pts), fill:'none', stroke:color,
    'stroke-width':width, 'stroke-linejoin':'round', 'stroke-linecap':'round' }, layer);
  for (const r of water.rivers) {
    for (let i=1; i<r.points.length; i++)
      stroke([r.points[i-1],r.points[i]], '#5fa4c4', (r.widths[i-1]+r.widths[i])/2);
  }
  for (const road of board.roads) {
    const main = road.type === 'main';
    stroke(road.points, main ? '#a99d82' : '#6f6858', main ? .32 : .22);
  }
  // 橋は同じ道路の切れ目を結ぶ。落橋は切れ目を残し、既存の爆破印の×を使う。
  for (const b of [...board.bridges, ...board.opBridgeSites]) {
    const [x,y] = b.at || [b.x,b.y];
    const ends = board.roads.filter(r=>r.id.replace(/・\d+$/,'')===b.road)
      .flatMap(r=>[r.points[0],r.points.at(-1)]).filter(([u,v])=>Math.hypot(u-x,v-y)<1);
    if (ends.length) stroke([ends[0],[x,y],ends[1] || [2*x-ends[0][0],2*y-ends[0][1]]], '#c9bc9a', .32).dataset.bridge=b.id;
  }
  for (const {x,y} of board.brokenBridges) for (const s of [-1,1])
    stroke([[x-.4,y-s*.4],[x+.4,y+s*.4]], '#ffd066', .18);
  for (const {x,y,widthKm} of board.fords)
    el('circle',{cx:x,cy:-y,r:widthKm/2,fill:'#c9bc9a'},layer);
  for (const [name,x,y] of labels) {
    const t = el('text',{x,y:-y,fill:'#c9bc9a',class:'br-lbl'},layer);
    t.style.fontSize='1.15px';
    t.textContent=name;
  }
}

module.exports = { readBoard, drawBoard };
