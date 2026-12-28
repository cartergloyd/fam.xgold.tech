// The 3D horse: how it moves, what it wears, and how it is drawn onto the page's 2D canvases.
// draw.js uses window.petHorse when this loads; without WebGL it keeps drawing the Minecraft horse.
import * as THREE from '../vendor/three.module.min.js';
import { makeHorse } from './model.js?v=1';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UNITS = 0.62; // the room's blocks to one unit of the model, per unit of pet.scale
const DEG = Math.PI / 180;

// ---- poses -------------------------------------------------------------------------------------
// Angles are degrees. Positive x tips a neck or head forward and down, and swings a leg backwards.
// t is seconds; t stays 0 for people who asked for less motion, which leaves a still pose.
export function pose(name, t) {
  const moving = t > 0, wave = (speed, phase = 0) => moving ? Math.sin(t * speed + phase) : 0;
  const p = {
    move: [0, 0, 0], tilt: [0, 0], pivot: [0, 0, 0], neck: [0, 0, 0], head: [0, 0, 0], ears: [0, 0], tail: [0, 0],
    fl: [0, 0], fr: [0, 0], bl: [0, 0], br: [0, 0], lid: 0, breathe: 0.015 * wave(2),
  };
  const neck = (x = 0, y = 0, z = 0) => { p.neck = [x, y, z]; };
  const tail = (x = 0, y = 14 * wave(1.7)) => { p.tail = [x, y]; };
  const lie = () => { p.move = [0, -0.66, 0]; p.fl = p.fr = [-72, 142]; p.bl = p.br = [-66, 128]; };
  tail();
  if (moving) p.lid = t % 3.7 < 0.14 ? 1 : 0; // blink
  if (moving && t % 4.3 < 0.2) p.ears = [-18, 0];

  if (name === 'walk') { // four beats: each hoof on its own, folding as it comes forward
    for (const [leg, phase] of [['bl', 0], ['fl', 0.5], ['br', 1], ['fr', 1.5]]) {
      const a = moving ? t * 7 + phase * Math.PI : (leg.endsWith('l') ? 1.2 : -1.2);
      p[leg] = [24 * Math.sin(a), (leg.startsWith('f') ? 38 : 30) * Math.max(0, -Math.cos(a))];
    }
    neck(4 + 4 * wave(14)); p.move = [0, 0.03 * Math.abs(wave(14)), 0];
  } else if (name === 'run') { // gallop: the hind pair drives, the fore pair reaches, the body rocks
    const g = moving ? t * 11 : 1;
    for (const [leg, phase] of [['bl', 0], ['br', 0.6], ['fl', Math.PI], ['fr', Math.PI + 0.6]]) {
      p[leg] = [42 * Math.sin(g + phase), (leg.startsWith('f') ? 75 : 55) * Math.max(0, -Math.cos(g + phase))];
    }
    p.move = [0, 0.14 * Math.abs(Math.sin(g)), 0]; p.tilt = [6 * Math.cos(g), 0]; p.pivot = [0, 1.2, 0];
    neck(18 - 8 * Math.cos(g)); tail(32, 10 * wave(11)); p.ears = [-14, 0];
  } else if (name === 'sit') { // a horse rests lying down, head up
    lie(); neck(-4 + 2 * wave(1.3)); tail(-12, 8 * wave(1.2));
  } else if (name === 'sleep') {
    lie(); neck(46, 20); p.head = [12, 10, 12]; p.lid = 1; p.ears = [-22, 8]; p.breathe = 0.045 * wave(1.3); tail(-12, 0);
  } else if (name === 'eat') { // grazing, with a chew
    neck(104 + 4 * Math.abs(wave(8)), 8 * wave(1.1)); p.head = [-34 + 9 * Math.abs(wave(8)), 0, 0];
    p.tilt = [9, 0]; p.pivot = [0, 1.2, -0.5]; p.fl = [-20, 0]; p.fr = [2, 0];
  } else if (name === 'drink') { // head down and still, swallowing
    neck(108 + 2 * wave(3)); p.head = [-36 + 3 * wave(9), 0, 0]; p.ears = [10, 0];
    p.tilt = [9, 0]; p.pivot = [0, 1.2, -0.5]; p.fl = p.fr = [-10, 0];
  } else if (name === 'dig') { // pawing the ground
    p.fl = [-30 + 24 * wave(9), 52 + 40 * wave(9, -1)]; neck(48, -8); p.head = [-6, 0, 0];
  } else if (name === 'thump') { // a stamp
    const up = !moving || t % 1.1 < 0.55;
    p.fr = up ? [-38, 82] : [0, 0]; neck(up ? -8 : 12); p.ears = [-24, 0];
  } else if (name === 'groom') { // nibbling its own flank
    neck(26 + 5 * wave(10), 62, 0); p.head = [28, 38, 0]; tail(8, 22 * wave(6)); p.lid = 0.5;
  } else if (name === 'alert') {
    neck(-14); p.head = [-6, 0, 0]; p.ears = [16, 0]; tail(22);
  } else if (name === 'look') {
    const s = moving ? Math.sin(t * 1.4) : 0.85;
    neck(-2, 30 * s); p.head = [0, 28 * s, -5 * s]; p.bl = [6, 8];
  } else if (name === 'call') { // a neigh with a toss of the head
    neck(-22 - 8 * wave(13), 5 * wave(9)); p.head = [-14 - 8 * wave(13), 0, 0]; p.lid = 0.45; p.breathe = 0.06 * Math.max(0, wave(9)); tail(24, 20 * wave(12));
  } else if (name === 'love') { // a nuzzle, eyes half shut
    neck(14 + 6 * wave(4), 12 * wave(3)); p.head = [6, 8 * wave(3), moving ? 17 * Math.sin(t * 4) : 17]; p.lid = 0.72; tail(16, 26 * wave(9));
  } else if (name === 'bow') { // at play: rears up on its hind legs
    const up = moving ? 26 + 10 * Math.sin(t * 3) : 30;
    p.tilt = [-up, 0]; p.pivot = [0, 0.7, -0.55];
    p.bl = p.br = [up - 8, 14]; p.fl = [-48 + 22 * wave(9), 90]; p.fr = [-48 - 22 * wave(9), 90];
    neck(16); tail(20); p.ears = [8, 0];
  } else if (name === 'hop') { // a jump
    const j = moving ? (t * 1.6) % Math.PI : Math.PI / 3;
    p.move = [0, 0.55 * Math.sin(j), 0]; p.tilt = [-14 * Math.cos(j), 0]; p.pivot = [0, 1.2, 0];
    p.fl = p.fr = [-42, 96]; p.bl = p.br = [30, 40]; neck(8); tail(34);
  } else if (name === 'shake') { // drying off
    const s = moving ? Math.sin(t * 34) : 1;
    p.tilt = [0, 7 * s]; p.pivot = [0, 1.2, 0]; neck(18, 0, -12 * s); p.head = [0, 0, -14 * s]; tail(14, 40 * s); p.lid = 1; p.ears = [0, 16 * s];
  } else { // idle: a slow nod, and now and then a hind hoof rested
    neck(3 * wave(1.5));
    if (moving && t % 9 > 6) p.bl = [-6, 26];
  }
  return p;
}

function apply(horse, p) {
  const b = horse.bones, turn = (bone, x = 0, y = 0, z = 0) => bone.rotation.set(x * DEG, y * DEG, z * DEG, 'YXZ');
  // the whole animal tips about a pivot, then moves
  turn(b.root, p.tilt[0], 0, p.tilt[1]);
  b.root.position.copy(V(...p.pivot)).sub(V(...p.pivot).applyQuaternion(b.root.quaternion)).add(V(...p.move));
  b.body.scale.set(1 + p.breathe, 1 + p.breathe, 1);
  turn(b.neck, ...p.neck);
  turn(b.head, ...p.head);
  for (const [n, s] of [['l', 1], ['r', -1]]) {
    turn(b['ear_' + n], p.ears[0], 0, -s * p.ears[1]);
    turn(b['leg_f' + n], p['f' + n][0]); turn(b['knee_f' + n], p['f' + n][1]);
    turn(b['leg_b' + n], p['b' + n][0]); turn(b['knee_b' + n], p['b' + n][1]);
  }
  turn(b.tail, p.tail[0], p.tail[1]);
  for (const lid of horse.lids) lid.rotation.x = -0.12 + p.lid * 1.72;
}

// ---- wearables ---------------------------------------------------------------------------------
const WOOL = { white: '#e9ecec', light_gray: '#8e8e86', gray: '#3e4447', black: '#1d1c21', brown: '#724728', red: '#a12722', orange: '#f07613', yellow: '#f8c527', lime: '#70b919', green: '#546d1b', cyan: '#158991', light_blue: '#3aafd9', blue: '#35399d', purple: '#792aac', magenta: '#bd44b3', pink: '#ed8dac' };
const METAL = { leather: '#8a5a32', chainmail: '#8f9296', copper: '#c56f4c', iron: '#d7dadd', golden: '#f2c33c', diamond: '#45d6cf', netherite: '#43393c', turtle: '#47a04a' };
const std = (color, roughness = 0.55, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
const colorOf = id => WOOL[/^(white|light_gray|gray|black|brown|red|orange|yellow|lime|green|cyan|light_blue|blue|purple|magenta|pink)_/.exec(id)?.[1]];

/** A layer lying on the skin wherever test(x, y, z) holds, moving with the skin. */
function shell(horse, test, material, lift) {
  const geo = horse.skin.geometry, at = geo.attributes.position, up = geo.attributes.normal, index = geo.index.array, keep = [];
  const inside = Array.from({ length: at.count }, (_, i) => test(at.getX(i), at.getY(i), at.getZ(i)));
  for (let i = 0; i < index.length; i += 3) if (inside[index[i]] && inside[index[i + 1]] && inside[index[i + 2]]) keep.push(index[i], index[i + 1], index[i + 2]);
  const own = new THREE.BufferGeometry(), position = at.array.slice();
  for (let i = 0; i < position.length; i++) position[i] += up.array[i] * lift;
  own.setAttribute('position', new THREE.BufferAttribute(position, 3));
  for (const name of ['normal', 'skinIndex', 'skinWeight']) own.setAttribute(name, geo.attributes[name]);
  own.setIndex(keep);
  material.side = THREE.DoubleSide;
  const mesh = new THREE.SkinnedMesh(own, material);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  horse.object.add(mesh);
  mesh.updateMatrixWorld(true);
  mesh.bind(horse.skeleton, horse.skin.bindMatrix);
}

const onBone = (horse, bone, thing, [x, y, z]) => {
  thing.position.set(x, y, z);
  thing.traverse(o => { o.castShadow = o.receiveShadow = true; });
  horse.object.add(thing);
  thing.updateMatrixWorld(true);
  horse.bones[bone].attach(thing);
};

const loader = new THREE.TextureLoader();
function picture(path, redraw) {
  const map = loader.load(`/assets/faithful/${path}.png`, redraw);
  map.magFilter = THREE.NearestFilter;
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

// Where a thing without a shape of its own goes: [bone, position].
const PLACE = { head: ['head', [0, 2.72, 0.95]], held: ['head', [0, 1.66, 1.62]], neck: ['neck', [0, 1.55, 1]], back: ['body', [0, 1.95, -0.1]], body: ['body', [0, 1.95, -0.1]], legs: ['body', [0, 1.95, -0.1]], feet: ['body', [0, 1.95, -0.1]] };

function dress(horse, outfit, redraw) {
  const neckAxis = V(0, 0.64, 0.32).normalize(), upright = V(0, 1, 0);
  const saddle = color => {
    shell(horse, (x, y, z) => y > 1.22 && z > -0.42 && z < 0.22, std(color, 0.7), 0.022);
    const seat = new THREE.Group(), leather = std(color, 0.5), part = (r, scale, at) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 20), leather); m.scale.set(...scale); m.position.set(...at); seat.add(m); };
    part(0.25, [1, 0.34, 1.15], [0, 0, 0]);
    part(0.11, [1.5, 0.9, 0.7], [0, 0.08, -0.25]); // cantle
    part(0.07, [1, 1.3, 1], [0, 0.11, 0.24]);      // pommel
    onBone(horse, 'body', seat, [0, 1.65, -0.1]);
    shell(horse, (x, y, z) => y > 0.7 && z > -0.14 && z < -0.02, std('#3a2618', 0.6), 0.03); // girth
    for (const s of [-1, 1]) {
      const iron = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.02, 10, 24), std('#c9ccd1', 0.3, { metalness: 0.8 }));
      iron.rotation.y = Math.PI / 2;
      onBone(horse, 'body', iron, [s * 0.5, 0.86, -0.08]);
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.46, 0.06), std('#3a2618', 0.6));
      strap.rotation.z = s * 0.06;
      onBone(horse, 'body', strap, [s * 0.49, 1.16, -0.08]);
    }
  };
  for (const [slot, id] of Object.entries(outfit || {})) {
    if (!id) continue;
    const armor = /^(leather|chainmail|copper|iron|golden|diamond|netherite|turtle)_(helmet|chestplate|leggings|boots|horse_armor)$/.exec(id);
    if (armor) {
      const [, material, kind] = armor, metal = () => std(METAL[material], 0.34, { metalness: material === 'leather' ? 0 : 0.65 });
      const face = (x, y, z) => y > 2.02 && z > 0.98 && Math.abs(x) < 0.11;
      if (kind === 'horse_armor') {
        shell(horse, (x, y, z) => (y > 0.92 && z < 0.55 && z > -0.86) || (y > 1.15 && y < 1.95 && z > 0.36 && z < 1.05) || face(x, y, z), metal(), 0.03);
      } else if (kind === 'helmet') shell(horse, (x, y, z) => y > 2.36 && y < 2.55 && z > 0.55 && Math.abs(x) < 0.26 || face(x, y, z), metal(), 0.035);
      else if (kind === 'chestplate') shell(horse, (x, y, z) => y > 0.86 && z > 0.02 && y < 1.6 && z < 0.95, metal(), 0.032);
      else if (kind === 'leggings') shell(horse, (x, y, z) => y > 0.45 && y < 0.95 && z < 0.8, metal(), 0.022);
      else shell(horse, (x, y, z) => y < 0.46, metal(), 0.028);
    } else if (id === 'saddle') saddle('#8a4b24');
    else if (/_harness$/.test(id)) saddle(colorOf(id) || '#8a4b24');
    else if (/_carpet$/.test(id)) shell(horse, (x, y, z) => y > 1.05 && z > -0.62 && z < 0.34, std(colorOf(id) || '#e9ecec', 0.95), 0.028);
    else if (slot === 'neck') {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.268, 0.042, 12, 48), std('#c4302b', 0.45));
      band.quaternion.setFromUnitVectors(V(0, 0, 1), neckAxis);
      onBone(horse, 'neck', band, [0, 1.66, 0.6]);
      const tag = new THREE.Mesh(new THREE.SphereGeometry(0.06, 20, 16), std('#f2c33c', 0.3, { metalness: 0.8 }));
      onBone(horse, 'neck', tag, [0, 1.51, 0.88]);
    } else if (slot === 'head' && id === 'bow') {
      const bow = new THREE.Group(), silk = std('#3b6fd0', 0.4);
      for (const s of [-1, 1]) { const loop = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.2, 24), silk); loop.rotation.z = s * Math.PI / 2; loop.position.x = s * 0.1; loop.scale.z = 0.55; bow.add(loop); }
      bow.add(new THREE.Mesh(new THREE.SphereGeometry(0.06, 20, 16), std('#7fb0ff', 0.4)));
      bow.rotation.z = -0.3;
      onBone(horse, 'head', bow, [0.24, 2.55, 0.98]);
    } else if (slot === 'head' && id === 'hat') {
      const hat = new THREE.Group(), felt = std('#f2b92c', 0.6), tube = (top, bottom, high, y, material) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, high, 32), material); m.position.y = y; hat.add(m); };
      tube(0.3, 0.3, 0.04, 0, felt); tube(0.16, 0.19, 0.22, 0.12, felt); tube(0.194, 0.2, 0.06, 0.06, std('#d94f8a', 0.5));
      hat.quaternion.setFromUnitVectors(upright, V(0, 1, 0.1).normalize());
      onBone(horse, 'head', hat, [0, 2.56, 0.84]);
    } else {
      // A block is worn as a little block, and an item as its picture.
      const [bone, at] = PLACE[slot] || PLACE.body, item = window.petFaithful?.item.includes(id), faces = !item && window.petDraw.blockFaces(id);
      if (item || faces?.cross) {
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: picture(item ? 'item/' + id : faces.cross, redraw), alphaTest: 0.5 }));
        sprite.scale.setScalar(0.46);
        onBone(horse, bone, sprite, at);
      } else if (faces) {
        const skin = path => std(faces.tint || '#ffffff', 0.9, { map: picture(path, redraw), alphaTest: 0.5 });
        const top = skin(faces.top), side = skin(faces.side);
        onBone(horse, bone, new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.34), [side, side, top, top, side, side]), at);
      }
    }
  }
}

// ---- drawing -----------------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

// Studio light, after the zach-d-films skill's stage (github.com/artemnovitckii/claude-animation-skills).
const scene = new THREE.Scene();
const surround = new THREE.Scene();
surround.add(new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, toneMapped: false,
  vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: 'varying vec3 d; void main(){ float y=normalize(d).y; vec3 h=vec3(1.,.89,.73); gl_FragColor=vec4(y>0.?mix(h,vec3(.48,.66,.87),smoothstep(0.,.55,y)):mix(h,vec3(.25,.2,.1),smoothstep(0.,-.12,y)),1.); }',
})));
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(surround, 0.04).texture;
scene.environmentIntensity = 0.55;
const sun = new THREE.DirectionalLight('#ffedd6', 2.3);
sun.position.set(2, 7, 5);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 4, bottom: -3 });
sun.shadow.normalBias = 0.02;
sun.shadow.radius = 5;
const rim = new THREE.DirectionalLight('#cfe2ff', 1.4);
rim.position.set(-4, 3, -4);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.ShadowMaterial({ opacity: 0.22 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(sun, rim, new THREE.HemisphereLight('#dcecff', '#8b7a55', 0.7), ground);
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 60);

const redraw = () => window.petDraw?.refresh();
const horses = new Map();
function horseFor(pet) {
  const [coat, mark] = String(pet.variant || '').split(':'), outfit = pet.outfit || {}, key = JSON.stringify([coat, mark, outfit]);
  let horse = horses.get(key);
  if (!horse) {
    horse = makeHorse({ coat, mark: mark || 'none' });
    dress(horse, outfit, redraw);
    horses.set(key, horse);
  }
  return horse;
}

/**
 * Renders the horse seen from 45° round and `elevation` up, `px` canvas pixels to a model unit, onto a
 * square `size` units across centred `middle` units above its hooves.
 */
function shoot(pet, anim, { px, size, middle, elevation, heading }) {
  const horse = horseFor(pet), side = Math.max(1, Math.round(size * px));
  apply(horse, pose(anim?.name || 'idle', anim?.t || 0));
  horse.object.rotation.y = heading;
  if (renderer.domElement.width !== side) renderer.setSize(side, side, false);
  Object.assign(camera, { left: -size / 2, right: size / 2, top: size / 2, bottom: -size / 2 });
  camera.updateProjectionMatrix();
  const e = elevation * DEG, flat = Math.cos(e) * Math.SQRT1_2;
  camera.position.set(flat, Math.sin(e), flat).multiplyScalar(20).add(V(0, middle, 0));
  camera.lookAt(0, middle, 0);
  scene.add(horse.object);
  renderer.render(scene, camera);
  scene.remove(horse.object);
  return renderer.domElement;
}
function paste(ctx, image, x, y, wide) {
  const smooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(image, x, y, wide, wide);
  ctx.imageSmoothingEnabled = smooth;
}

window.petHorse = {
  /** In the room: hooves at canvas point (x, y), with `scale` as draw.js uses it and ratio canvas pixels to a CSS one. */
  draw(ctx, pet, anim, { x, y, scale, ratio, facing, size }) {
    const unit = size * UNITS * scale * Math.SQRT2; // CSS pixels to a model unit, in draw.js's isometric view
    const box = 6, middle = 1.4, elevation = 30;
    const image = shoot(pet, anim, { px: unit * ratio, size: box, middle, elevation, heading: -facing * Math.PI / 2 });
    paste(ctx, image, x - box * unit / 2, y + middle * Math.cos(elevation * DEG) * unit - box * unit / 2, box * unit);
  },
  /** On its own, filling a canvas: three-quarter view facing the viewer's left. */
  portrait(canvas, pet, anim) {
    const ratio = Math.min(2, window.devicePixelRatio || 1), width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width) return;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const unit = Math.min(width, height) / (anim ? 4.4 : 3.6), box = 4.8;
    const image = shoot(pet, anim, { px: unit * ratio, size: box, middle: 1.45, elevation: 14, heading: -12 * DEG });
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    paste(ctx, image, (width - box * unit) / 2, (height - box * unit) / 2, box * unit);
  },
};
redraw();
