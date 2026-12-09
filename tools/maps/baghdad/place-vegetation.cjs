/* Read the generator's draft board script from stdin and return final decorative planting as JSON. */
const fs = require('node:fs');
const path = require('node:path');
const {createContext} = require('../../terrain-check.cjs');

const c = createContext();
const noop = () => {};
const canvasContext = new Proxy({
  createImageData: (width, height) => ({data: new Uint8ClampedArray(width * height * 4)}),
  createRadialGradient: () => ({addColorStop: noop}),
  createLinearGradient: () => ({addColorStop: noop}),
}, {get: (target, key) => target[key] ?? noop});
c.ctx.document.createElement = () => ({getContext: () => canvasContext});
c.ctx.document.getElementById = () => ({setAttribute: noop, classList: {remove: noop, toggle: noop}});
for (const key of ['grid','starField','skyObj','fieldRocks','debrisObj','cloudObj','farPlanet','rim']) c.ctx[key] = {};
const T = c.ctx.THREE;
Object.assign(c.ctx, {
  scene: new T.Scene(), sun: new T.DirectionalLight(), ambient: new T.AmbientLight(),
  renderer: {shadowMap: {}, capabilities: {maxTextureSize: 4096, getMaxAnisotropy: () => 1}},
});
c.run(c.read('battle/ground-lod.js'));
c.run(fs.readFileSync(0, 'utf8'));
c.run(fs.readFileSync(path.join(__dirname, 'place-vegetation.js'), 'utf8'));
const terrain = c.read('battle/terrain.js');
const start = terrain.indexOf('function groundSetup(');
const end = terrain.indexOf('function groundBoundScenery(', start);
const setup = terrain.slice(start, end);
const render = 'groundDetailVegetation(scenery.vegetation,world,renderElevation,toX,toZ);';
if (!setup.includes(render)) throw new Error('Vegetation renderer call changed in groundSetup');
c.run(setup.replace(render, 'return planBaghdadVegetation(d,townLayouts,roadWidth,nearTownBuilding);'));
process.stdout.write(JSON.stringify(c.run("groundSetup('baghdad')")));
