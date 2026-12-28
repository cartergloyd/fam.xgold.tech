// An original cartoon horse, sculpted in code: one smooth skin from blended shapes, with eyes, mane, tail and hooves,
// hung on a skeleton so it can move. +z is forward, y is up, the hooves stand on y = 0.
import * as THREE from '../vendor/three.module.min.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const COATS = {
  white: ['#efe9df', '#f6f1e8'], creamy: ['#e6bd77', '#3a2a20'], chestnut: ['#b8642c', '#f0c98a'], brown: ['#8a4f2a', '#2a1a12'],
  black: ['#3a3330', '#171312'], gray: ['#9a9593', '#4c4846'], dark_brown: ['#5a3521', '#1d110b'],
};

// ---- shapes (signed distances), each {a, b, ra, rb, k}: a tapered capsule blended into the rest by k
const cone = (a, b, ra, rb, k = 0.12) => ({ a: V(...a), b: V(...b), ra, rb, k });
// Joints, as [name, parent, x, y, z] where they sit at rest.
const JOINTS = [['root', null, 0, 0, 0], ['body', 'root', 0, 1.2, 0], ['neck', 'body', 0, 1.34, 0.44], ['head', 'neck', 0, 1.98, 0.76], ['tail', 'body', 0, 1.42, -0.83]];
for (const [s, n] of [[1, 'l'], [-1, 'r']]) {
  JOINTS.push(['ear_' + n, 'head', s * 0.2, 2.42, 0.82]);
  JOINTS.push(['leg_f' + n, 'body', s * 0.23, 1.12, 0.4], ['knee_f' + n, 'leg_f' + n, s * 0.245, 0.62, 0.47]);
  JOINTS.push(['leg_b' + n, 'body', s * 0.24, 1.2, -0.46], ['knee_b' + n, 'leg_b' + n, s * 0.27, 0.66, -0.64]);
}
function parts() {
  const list = [], on = (bone, ...shapes) => shapes.forEach(c => list.push({ ...c, bone }));
  on('body',
    cone([0, 1.16, -0.42], [0, 1.18, 0.3], 0.44, 0.42),        // barrel
    cone([0, 1.27, -0.46], [0, 1.2, -0.3], 0.44, 0.43, 0.15),   // rump
    cone([0, 1.18, 0.38], [0, 1.3, 0.45], 0.4, 0.34, 0.15));    // chest
  on('neck', cone([0, 1.34, 0.44], [0, 1.98, 0.76], 0.3, 0.215, 0.18));
  on('head',
    cone([0, 2.17, 0.86], [0, 2.14, 0.98], 0.37, 0.34, 0.12),   // skull
    cone([0, 2.07, 1.08], [0, 1.9, 1.42], 0.235, 0.2, 0.16),    // face
    cone([-0.08, 1.85, 1.45], [0.08, 1.85, 1.45], 0.2, 0.2, 0.09), // soft muzzle
    cone([0, 1.76, 1.3], [0, 1.74, 1.45], 0.13, 0.11, 0.08));   // chin
  for (const [s, n] of [[-1, 'r'], [1, 'l']]) {
    on('head', cone([s * 0.14, 2.0, 0.96], [s * 0.12, 1.96, 1.12], 0.2, 0.15, 0.12)); // cheek
    on('ear_' + n, cone([s * 0.2, 2.42, 0.82], [s * 0.31, 2.66, 0.78], 0.105, 0.085, 0.07), cone([s * 0.31, 2.66, 0.78], [s * 0.36, 2.83, 0.76], 0.085, 0.012, 0.03));
    on('leg_f' + n, cone([s * 0.23, 1.12, 0.4], [s * 0.245, 0.62, 0.47], 0.19, 0.1, 0.1));
    on('knee_f' + n, cone([s * 0.245, 0.62, 0.47], [s * 0.245, 0.2, 0.47], 0.105, 0.095, 0.04));
    on('leg_b' + n, cone([s * 0.24, 1.2, -0.46], [s * 0.27, 0.66, -0.64], 0.27, 0.11, 0.12));
    on('knee_b' + n, cone([s * 0.27, 0.66, -0.64], [s * 0.27, 0.2, -0.56], 0.11, 0.095, 0.04));
  }
  return list;
}
function roundCone(p, c) { // Inigo Quilez's rounded cone
  const bax = c.b.x - c.a.x, bay = c.b.y - c.a.y, baz = c.b.z - c.a.z, l2 = bax * bax + bay * bay + baz * baz, rr = c.ra - c.rb, a2 = l2 - rr * rr, il2 = 1 / l2;
  const pax = p.x - c.a.x, pay = p.y - c.a.y, paz = p.z - c.a.z, y = pax * bax + pay * bay + paz * baz, z = y - l2;
  const qx = pax * l2 - bax * y, qy = pay * l2 - bay * y, qz = paz * l2 - baz * y, x2 = qx * qx + qy * qy + qz * qz, y2 = y * y * l2, z2 = z * z * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - c.rb;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - c.ra;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - c.ra;
}
const SHAPES = parts();
function sdf(p) {
  let d = 1e9;
  for (const c of SHAPES) {
    const e = roundCone(p, c), h = Math.max(c.k - Math.abs(d - e), 0) / c.k;
    d = Math.min(d, e) - h * h * c.k * 0.25;
  }
  return d;
}
const gradient = (p, e = 0.004) => V(
  sdf(V(p.x + e, p.y, p.z)) - sdf(V(p.x - e, p.y, p.z)),
  sdf(V(p.x, p.y + e, p.z)) - sdf(V(p.x, p.y - e, p.z)),
  sdf(V(p.x, p.y, p.z + e)) - sdf(V(p.x, p.y, p.z - e))).normalize();
/** Where a ray from outside first meets the skin. */
function onSkin(from, dir, lift = 0) {
  const p = from.clone(), d = dir.clone().normalize();
  for (let i = 0; i < 200; i++) { const s = sdf(p); if (s < 0.0005) break; p.addScaledVector(d, Math.max(0.002, s * 0.8)); }
  return p.addScaledVector(gradient(p), lift);
}

// Surface nets: one vertex in every cell the skin passes through, joined into quads.
function skinGeometry(step = 0.028) {
  const min = V(-0.75, 0.05, -1.05), max = V(0.75, 2.95, 1.8);
  const nx = Math.ceil((max.x - min.x) / step), ny = Math.ceil((max.y - min.y) / step), nz = Math.ceil((max.z - min.z) / step);
  const at = (i, j, k) => (k * (ny + 1) + j) * (nx + 1) + i;
  const field = new Float32Array((nx + 1) * (ny + 1) * (nz + 1)), p = V(0, 0, 0);
  // Blocks of samples that are clearly inside or outside take their middle's value, which saves most of the work.
  const B = 4, far = step * B * 1.5;
  for (let k0 = 0; k0 <= nz; k0 += B) for (let j0 = 0; j0 <= ny; j0 += B) for (let i0 = 0; i0 <= nx; i0 += B) {
    const mid = sdf(p.set(min.x + (i0 + 1.5) * step, min.y + (j0 + 1.5) * step, min.z + (k0 + 1.5) * step));
    for (let k = k0; k < k0 + B && k <= nz; k++) for (let j = j0; j < j0 + B && j <= ny; j++) for (let i = i0; i < i0 + B && i <= nx; i++)
      field[at(i, j, k)] = Math.abs(mid) > far ? mid : sdf(p.set(min.x + i * step, min.y + j * step, min.z + k * step));
  }
  const index = new Int32Array(field.length).fill(-1), pos = [], idx = [];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let x = 0, y = 0, z = 0, n = 0;
    for (let c = 0; c < 8; c++) for (const bit of [1, 2, 4]) {
      if (c & bit) continue;
      const d = c | bit, a = field[at(i + (c & 1), j + (c >> 1 & 1), k + (c >> 2))], b = field[at(i + (d & 1), j + (d >> 1 & 1), k + (d >> 2))];
      if ((a < 0) === (b < 0)) continue;
      const t = a / (a - b);
      x += (c & 1) + ((d & 1) - (c & 1)) * t; y += (c >> 1 & 1) + ((d >> 1 & 1) - (c >> 1 & 1)) * t; z += (c >> 2) + ((d >> 2) - (c >> 2)) * t; n++;
    }
    if (!n) continue;
    index[at(i, j, k)] = pos.length / 3;
    pos.push(min.x + (i + x / n) * step, min.y + (j + y / n) * step, min.z + (k + z / n) * step);
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c); };
  for (let k = 1; k < nz; k++) for (let j = 1; j < ny; j++) for (let i = 1; i < nx; i++) {
    const inside = field[at(i, j, k)] < 0;
    if (inside !== (field[at(i + 1, j, k)] < 0)) quad(index[at(i, j - 1, k - 1)], index[at(i, j, k - 1)], index[at(i, j - 1, k)], index[at(i, j, k)], !inside);
    if (inside !== (field[at(i, j + 1, k)] < 0)) quad(index[at(i - 1, j, k - 1)], index[at(i - 1, j, k)], index[at(i, j, k - 1)], index[at(i, j, k)], !inside);
    if (inside !== (field[at(i, j, k + 1)] < 0)) quad(index[at(i - 1, j - 1, k)], index[at(i, j - 1, k)], index[at(i - 1, j, k)], index[at(i, j, k)], !inside);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const normal = [];
  for (let i = 0; i < pos.length; i += 3) normal.push(...gradient(p.set(pos[i], pos[i + 1], pos[i + 2])).toArray());
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  // Each point of the skin follows the joints whose shapes are nearest to it.
  const bones = [], weights = [], near = new Map();
  for (let i = 0; i < pos.length; i += 3) {
    p.set(pos[i], pos[i + 1], pos[i + 2]);
    near.clear();
    for (const c of SHAPES) { const d = roundCone(p, c); if (!(near.get(c.bone) <= d)) near.set(c.bone, d); }
    const least = Math.min(...near.values());
    const four = [...near].map(([bone, d]) => [JOINTS.findIndex(j => j[0] === bone), Math.exp(-(d - least) / 0.045)]).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = four.reduce((n, f) => n + f[1], 0);
    for (let j = 0; j < 4; j++) { bones.push(four[j]?.[0] || 0); weights.push((four[j]?.[1] || 0) / sum); }
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(bones, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  return geo;
}

// ---- coat ------------------------------------------------------------------------------------
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = [x - i, y - j, z - k].map(t => t * t * (3 - 2 * t));
  let v = 0;
  for (let c = 0; c < 8; c++) v += hash(i + (c & 1), j + (c >> 1 & 1), k + (c >> 2)) * (c & 1 ? f[0] : 1 - f[0]) * (c & 2 ? f[1] : 1 - f[1]) * (c & 4 ? f[2] : 1 - f[2]);
  return v;
}
const ease = THREE.MathUtils.smoothstep;
function paint(geo, coat, mark) {
  const base = new THREE.Color(COATS[coat][0]), white = new THREE.Color('#fbf6ee'), dark = new THREE.Color('#1b1310');
  const belly = base.clone().lerp(new THREE.Color('#ffe6c4'), coat === 'black' ? 0.08 : 0.28), muzzle = new THREE.Color(coat === 'white' ? '#e7b6ab' : '#d9a58c');
  if (coat === 'black' || coat === 'dark_brown') muzzle.set('#7a5a4e');
  const pos = geo.attributes.position, colors = [], c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    c.copy(base).multiplyScalar(0.93 + 0.14 * noise(x * 4, y * 4, z * 4));
    c.lerp(belly, ease(1.12 - y, 0, 0.28) * ease(y, 0.55, 0.9) * ease(0.3 - Math.abs(x), 0, 0.2));
    if (mark !== 'white' && y < 0.6) c.lerp(dark, ease(0.6 - y, 0, 0.35) * (coat === 'white' ? 0.12 : 0.4));
    if (mark === 'white') {
      const wob = noise(x * 14, y * 14, z * 14) * 0.08;
      c.lerp(white, ease(0.5 + wob - y, 0, 0.025));                                               // stockings
      const blaze = 0.035 + 0.055 * ease(y, 1.95, 2.3) * ease(2.45 - y, 0, 0.15);
      if (z > 1.05 && y > 1.8) c.lerp(white, ease(blaze + wob * 0.4 - Math.abs(x), 0, 0.02));      // blaze
    }
    if (mark === 'whitefield') c.lerp(white, ease(noise(x * 2.6 + 3, y * 2.6, z * 2.6), 0.52, 0.56));
    if (mark === 'white_dots') c.lerp(white, ease(noise(x * 9, y * 9, z * 9), 0.68, 0.73) * ease(1.9 - y, 0, 0.4));
    if (mark === 'black_dots') c.lerp(dark, ease(noise(x * 9 + 7, y * 9, z * 9), 0.66, 0.71) * ease(1.9 - y, 0, 0.4));
    const nose = 1 - ease(Math.hypot(x * 0.8, y - 1.83, z - 1.55), 0.2, 0.36);
    c.lerp(muzzle, nose);
    // Inner ear
    if (y > 2.45 && y < 2.76 && Math.abs(x) > 0.2) c.lerp(new THREE.Color('#e59a8c'), ease(z - 0.8, 0.005, 0.05) * 0.9);
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
}

// ---- hair: tapered locks along a curve ---------------------------------------------------------
function lock(points, radius, material, flat = 0.55, blunt = 0.35) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => V(...p))), n = 40, sides = 14;
  const frames = curve.computeFrenetFrames(n, false), pos = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = curve.getPointAt(t), r = radius * Math.pow(Math.sin(Math.PI * (blunt + (1 - blunt) * t * 0.995)), 0.75) + 0.001;
    for (let j = 0; j < sides; j++) {
      const a = j / sides * Math.PI * 2, groove = 1 + 0.07 * Math.sin(a * 5);
      const v = p.clone().addScaledVector(frames.normals[i], Math.cos(a) * r * groove).addScaledVector(frames.binormals[i], Math.sin(a) * r * flat * groove);
      pos.push(v.x, v.y, v.z);
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < sides; j++) {
    const a = i * sides + j, b = i * sides + (j + 1) % sides, c = a + sides, d = b + sides;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}

let sculpt = null; // the skin is the same for every horse; only its colors differ
/** A horse: { object, bones by name, lids, skin } standing at rest. */
export function makeHorse({ coat = 'chestnut', mark = 'none' } = {}) {
  if (!COATS[coat]) coat = 'brown';
  const horse = new THREE.Group(), bones = {}, lids = [];
  for (const [name, parent, x, y, z] of JOINTS) {
    const bone = bones[name] = new THREE.Bone(), from = JOINTS.find(j => j[0] === parent);
    bone.name = name;
    bone.userData.rest = V(x - (from?.[2] || 0), y - (from?.[3] || 0), z - (from?.[4] || 0));
    bone.position.copy(bone.userData.rest);
    (parent ? bones[parent] : horse).add(bone);
  }
  horse.updateMatrixWorld(true);
  let into = 'head'; // the bone that the next piece rides on
  const add = m => { m.traverse(o => { o.castShadow = o.receiveShadow = true; }); horse.add(m); m.updateMatrixWorld(true); bones[into].attach(m); return m; };
  sculpt ||= skinGeometry();
  const geo = new THREE.BufferGeometry();
  geo.setIndex(sculpt.index);
  for (const [name, attribute] of Object.entries(sculpt.attributes)) geo.setAttribute(name, attribute);
  paint(geo, coat, mark);
  const fur = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.62, sheen: 0.7, sheenRoughness: 0.45, sheenColor: new THREE.Color(coat === 'black' ? '#6a6070' : '#ffd9b0') });
  const skin = new THREE.SkinnedMesh(geo, fur), skeleton = new THREE.Skeleton(JOINTS.map(j => bones[j[0]]));
  skin.castShadow = skin.receiveShadow = true;
  skin.frustumCulled = false;
  horse.add(skin);
  skin.updateMatrixWorld(true);
  skin.bind(skeleton);
  const std = (color, roughness = 0.5, more = {}) => new THREE.MeshPhysicalMaterial({ color, roughness, ...more });
  const skinColor = COATS[coat][0];
  const hair = std(COATS[coat][1], 0.42, { sheen: 0.5, sheenColor: new THREE.Color('#fff0d8'), sheenRoughness: 0.35, side: THREE.DoubleSide });

  // eyes: big, glossy, set into the head and looking a little outwards
  const R = 0.168, white = std('#fbfaf7', 0.12, { clearcoat: 1 }), iris = std('#7a4a22', 0.18, { clearcoat: 1 }), rim = std('#3c2010', 0.2, { clearcoat: 1 }),
    pupil = std('#0b0706', 0.05, { clearcoat: 1 }), glint = new THREE.MeshBasicMaterial({ color: '#ffffff' }), lid = std(new THREE.Color(skinColor).multiplyScalar(0.92), 0.62), lash = std('#1a100c', 0.5);
  for (const s of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(s * 0.197, 2.17, 1.155);
    eye.rotation.y = s * 0.36;
    const cap = (radius, angle, material) => { const m = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 24, 0, Math.PI * 2, 0, angle), material); m.rotation.x = Math.PI / 2; return m; };
    const ball = new THREE.Group();
    ball.rotation.y = -s * 0.2;
    ball.rotation.x = 0.03;
    ball.add(new THREE.Mesh(new THREE.SphereGeometry(R, 48, 32), white), cap(R * 1.004, 0.74, rim), cap(R * 1.008, 0.67, iris), cap(R * 1.012, 0.43, pupil));
    for (const [gx, gy, gr] of [[0.042, 0.05, 0.028], [-0.035, -0.04, 0.012]]) {
      const g = new THREE.Mesh(new THREE.SphereGeometry(gr, 16, 12), glint);
      g.position.set(gx, gy, Math.sqrt((R * 1.015) ** 2 - gx * gx - gy * gy));
      ball.add(g);
    }
    eye.add(ball);
    const upper = new THREE.Group(); // the lid and its lashes turn together
    const shell = new THREE.Mesh(new THREE.SphereGeometry(R * 1.07, 48, 24, 0, Math.PI * 2, 0, 0.82), lid);
    const edge = new THREE.Mesh(new THREE.TorusGeometry(R * 1.07 * Math.sin(0.82), 0.012, 8, 48, Math.PI), lash);
    edge.rotation.x = Math.PI / 2; edge.position.y = R * 1.07 * Math.cos(0.82);
    upper.add(shell, edge);
    for (let i = 0; i < 3; i++) {
      const a = Math.PI / 2 - s * (0.45 + i * 0.28), r = R * 1.07 * Math.sin(0.82), y = edge.position.y, at = [Math.cos(a) * r, y, Math.sin(a) * r];
      upper.add(lock([at, [at[0] * 1.16, y + 0.025, at[2] * 1.14], [at[0] * 1.3, y + 0.07, at[2] * 1.2]], 0.013, lash, 0.7, 0.5));
    }
    upper.rotation.x = -0.12;
    upper.rotation.z = -s * 0.1;
    eye.add(upper);
    lids.push(upper);
    into = 'head';
    add(eye).traverse(m => { m.castShadow = false; });
    // brow
    const brow = [[0.07, 2.4], [0.19, 2.47], [0.3, 2.4]].map(([x, y]) => onSkin(V(s * x, y, 2.4), V(0, 0, -1), 0.012).toArray());
    add(lock(brow, 0.022, std(new THREE.Color(COATS[coat][1]).lerp(new THREE.Color(skinColor), 0.35), 0.6), 0.6, 0.3));
    // nostril
    const n = onSkin(V(s * 0.11, 1.9, 2.4), V(0, 0, -1), -0.004);
    const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.04, 24, 16), std('#3a1c18', 0.6));
    nostril.position.copy(n); nostril.scale.set(0.75, 1, 0.35); nostril.rotation.z = -s * 0.45; nostril.rotation.y = s * 0.3;
    add(nostril);
  }
  // a small smile
  const smile = [[-0.15, 1.8], [-0.09, 1.755], [0, 1.74], [0.09, 1.755], [0.15, 1.8]].map(([x, y]) => onSkin(V(x, y, 2.4), V(0, 0, -1), 0.002).toArray());
  add(lock(smile, 0.011, std('#6b3128', 0.5), 1, 0.12));

  // hooves
  const hoof = std(mark === 'white' ? '#7a5a45' : '#2e201a', 0.3, { clearcoat: 0.6 });
  const profile = [[0, 0], [0.135, 0], [0.15, 0.02], [0.14, 0.09], [0.118, 0.19], [0.1, 0.215], [0, 0.22]].map(([x, y]) => new THREE.Vector2(x, y));
  for (const [x, z] of [[-0.245, 0.48], [0.245, 0.48], [-0.27, -0.55], [0.27, -0.55]]) {
    const h = new THREE.Mesh(new THREE.LatheGeometry(profile, 40), hoof);
    h.position.set(x, 0, z);
    into = `knee_${z > 0 ? 'f' : 'b'}${x > 0 ? 'l' : 'r'}`;
    add(h);
  }
  // mane: locks rooted along the crest, falling to one side in uneven lengths
  for (let i = 0; i < 9; i++) {
    const t = i / 8, y = 2.45 - t * 0.9, z = 0.66 - t * 0.5, w = Math.sin(i * 2.3) * 0.05, out = 0.26 + 0.05 * Math.sin(Math.PI * t), d = 0.45 + 0.13 * Math.sin(i * 1.7 + 1);
    into = i < 2 ? 'head' : 'neck';
    add(lock([[0, y + 0.06, z + 0.1], [0.14, y + 0.09 + w, z - 0.06], [out, y - 0.08, z - 0.16 + w], [out + 0.04, y - d * 0.7, z - 0.18], [out + 0.09 + w, y - d, z - 0.1 + w]], 0.125, hair, 0.45));
  }
  into = 'head';
  // forelock: a swoop lying over the brow, each point pressed onto the skull
  const head = V(0, 2.14, 0.96), on = ([x, y, z], lift) => onSkin(head.clone().add(V(x, y, z).sub(head).setLength(1.2)), head.clone().sub(V(x, y, z)), lift).toArray();
  for (const [dx, endX, endY, r] of [[-0.09, 0.19, 2.42, 0.075], [0, 0.29, 2.35, 0.095], [0.09, 0.34, 2.26, 0.075]]) {
    add(lock([on([dx * 0.5, 2.6, 0.72], 0.02), on([dx, 2.6, 0.98], 0.07), on([dx + 0.08, 2.53, 1.2], 0.08), on([endX * 0.8, endY + 0.07, 1.27], 0.065), on([endX, endY, 1.18], 0.05)], r, hair, 0.55));
  }
  // tail: a full, curling plume
  into = 'tail';
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, x = Math.sin(a) * 0.11, l = Math.cos(a) * 0.1;
    add(lock([[0, 1.42, -0.83], [x * 0.6, 1.62 + l * 0.4, -1.1], [x * 1.6, 1.32 + l, -1.34], [x * 2, 0.86 + l, -1.33 + l * 0.5], [x * 1.3, 0.5 + l * 1.4, -1.22]], 0.12, hair, 0.7));
  }
  return { object: horse, bones, lids, skin, skeleton };
}
