/* Every block in its real shape. Minecraft's blockstate and model files (assets/mcmodels.json) say
   what a block looks like in each state; the few blocks the game draws from code (chests, beds, signs,
   banners, heads, shulker boxes, pots) are built here. draw.js paints what comes out.
   A face is { dir, pts: four corners in blocks (top-left, top-right, bottom-right, bottom-left as seen
   from outside), uv: the same four corners as fractions of the texture, path, tint, shade, cull }. */
(() => {
  let data = null;
  const listeners = new Set(), made = new Map();
  fetch('/assets/mcmodels.json').then(r => r.json()).then(json => { data = json; made.clear(); for (const fn of listeners) fn(); }).catch(() => {});

  const COLORS = {
    white: '#f9fffe', light_gray: '#9d9d97', gray: '#474f52', black: '#1d1d21', brown: '#835432', red: '#b02e26', orange: '#f9801d', yellow: '#fed83d',
    lime: '#80c71f', green: '#5e7c16', cyan: '#169c9c', light_blue: '#3ab3da', blue: '#3c44aa', purple: '#8932b8', magenta: '#c74ebd', pink: '#f38baa',
  };
  const GRASS = '#91bd59', FOLIAGE = '#77ab2f', WATER = '#3f76e4';
  function tintFor(name, props) {
    if (name === 'birch_leaves') return '#80a755';
    if (name === 'spruce_leaves') return '#619961';
    if (/leaves$|vine$/.test(name)) return FOLIAGE;
    if (name === 'lily_pad') return '#208030';
    if (/stem$/.test(name)) return '#e0c71c';
    if (name === 'leaf_litter') return '#a0743c';
    if (/water/.test(name)) return WATER;
    if (name === 'redstone_wire') { const p = Number(props.power || 0) / 15; return `#${Math.round(75 + 180 * p).toString(16).padStart(2, '0')}${Math.round(48 * p * p).toString(16).padStart(2, '0')}00`; }
    return GRASS;
  }

  // The six faces of a box, in the order sides() in draw.js uses.
  const CORNERS = {
    south: [[0, 1, 1], [1, 1, 1], [1, 0, 1], [0, 0, 1]], north: [[1, 1, 0], [0, 1, 0], [0, 0, 0], [1, 0, 0]],
    west: [[0, 1, 0], [0, 1, 1], [0, 0, 1], [0, 0, 0]], east: [[1, 1, 1], [1, 1, 0], [1, 0, 0], [1, 0, 1]],
    up: [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]], down: [[0, 0, 1], [1, 0, 1], [1, 0, 0], [0, 0, 0]],
  };
  const VECTOR = { south: [0, 0, 1], north: [0, 0, -1], west: [-1, 0, 0], east: [1, 0, 0], up: [0, 1, 0], down: [0, -1, 0] };
  const dirOf = v => Object.keys(VECTOR).find(d => VECTOR[d].every((n, i) => Math.round(v[i]) === n));
  // Where on a 16×16 texture a point of a face lands when the model says nothing.
  const uvAt = (dir, [x, y, z]) => ({ south: [x, 16 - y], north: [16 - x, 16 - y], east: [16 - z, 16 - y], west: [z, 16 - y], up: [x, z], down: [x, 16 - z] })[dir];

  /** A blockstate's quarter turns about the middle of the block: x first, then y. */
  function orient([x, y, z], v) {
    for (let i = 0; i < ((v.x || 0) / 90 + 4) % 4; i++) [y, z] = [z, -y];
    for (let i = 0; i < ((v.y || 0) / 90 + 4) % 4; i++) [x, z] = [-z, x];
    for (let i = 0; i < ((v.z || 0) / 90 + 4) % 4; i++) [x, y] = [y, -x];
    return [x, y, z];
  }
  const about = (p, c, fn) => fn(p.map((n, i) => n - c[i])).map((n, i) => n + c[i]);
  const rad = d => d * Math.PI / 180;
  function spinAxes([a, b, c], [rx, ry, rz]) {
    if (rx) { const s = Math.sin(rad(rx)), k = Math.cos(rad(rx)); [b, c] = [b * k - c * s, b * s + c * k]; }
    if (ry) { const s = Math.sin(rad(ry)), k = Math.cos(rad(ry)); [a, c] = [a * k + c * s, -a * s + c * k]; }
    if (rz) { const s = Math.sin(rad(rz)), k = Math.cos(rad(rz)); [a, b] = [a * k - b * s, a * s + b * k]; }
    return [a, b, c];
  }

  function resolve(ref) {
    let name = ref.replace(/^block\//, ''), elements = null;
    const textures = {};
    while (data.models[name]) {
      const model = data.models[name];
      for (const [key, value] of Object.entries(model.textures || {})) textures[key] ??= value.sprite || value;
      elements ||= model.elements;
      name = (model.parent || '').replace(/^block\//, '');
    }
    const texture = value => { for (let i = 0; i < 8 && value?.startsWith('#'); i++) value = textures[value.slice(1)]; return value?.startsWith('#') ? null : value; };
    return { elements: elements || [], texture };
  }

  /** The faces of one model, turned as its blockstate says. */
  function modelFaces(apply, name, props, out) {
    const model = resolve(apply.model), turned = apply.x || apply.y || apply.z, centre = [8, 8, 8];
    for (const el of model.elements) {
      const box = [el.from, el.to], spin = el.rotation;
      const full = el.from.every(n => n === 0) && el.to.every(n => n === 16);
      for (const [dir, face] of Object.entries(el.faces)) {
        const path = model.texture(face.texture.startsWith('#') ? face.texture : '#' + face.texture);
        if (!path || path === 'block/redstone_dust_overlay') continue; // an empty layer the pack leaves out
        const corners = CORNERS[dir].map(c => c.map((end, i) => box[end][i]));
        let pts = corners;
        if (spin) {
          const angles = spin.axis ? ['x', 'y', 'z'].map(a => a === spin.axis ? spin.angle : 0) : [spin.x || 0, spin.y || 0, spin.z || 0];
          const stretch = spin.rescale ? 1 / Math.cos(rad(Math.max(...angles.map(Math.abs)))) : 1;
          pts = pts.map(p => about(p, spin.origin, v => spinAxes(v.map((n, i) => angles[i] ? n : n * stretch), angles)));
        }
        if (turned) pts = pts.map(p => about(p, centre, v => orient(v, apply)));
        const facing = turned ? dirOf(orient(VECTOR[dir], apply)) : dir;
        let uv;
        if (apply.uvlock && !spin) uv = pts.map(p => uvAt(facing, p));
        else {
          const [u1, v1, u2, v2] = face.uv || [...uvAt(dir, corners[0]), ...uvAt(dir, corners[2])];
          const base = [[u1, v1], [u2, v1], [u2, v2], [u1, v2]], quarter = (face.rotation || 0) / 90;
          uv = base.map((_, i) => base[(i - quarter + 4) % 4]);
        }
        out.faces.push({
          pts: pts.map(p => p.map(n => n / 16)), uv: uv.map(([u, v]) => [u / 16, v / 16]), path: path.startsWith('block/') ? path : 'block/' + path, square: true,
          tint: face.tintindex === undefined ? null : tintFor(name, props), flat: el.shade === false,
          cull: face.cullface ? dirOf(orient(VECTOR[face.cullface === 'bottom' ? 'down' : face.cullface], apply)) : null,
        });
      }
      if (full) out.full = true;
    }
  }

  // ---- Blocks drawn from code -------------------------------------------------------------------
  /**
   * A box in block pixels wearing a mob-style unwrap [u, v, w, h, d] of a texture `sheet` pixels in size.
   * `spin` turns it about the block's middle (degrees). `flip` is for chests, whose picture is upside down.
   */
  function box(out, from, size, [u, v, w, h, d], path, sheet, { spin = 0, tint = null, flip = false } = {}) {
    const rect = (x, y, wide, tall) => [[x, y], [x + wide, y], [x + wide, y + tall], [x, y + tall]];
    const map = {
      up: rect(u + d, v, w, d), down: rect(u + d + w, v, w, d), west: rect(u, v + d, d, h),
      south: rect(u + d, v + d, w, h), east: rect(u + d + w, v + d, d, h), north: rect(u + d + w + d, v + d, w, h),
    };
    for (const [dir, offsets] of Object.entries(CORNERS)) {
      let uv = map[flip ? { up: 'down', down: 'up', north: 'south', south: 'north' }[dir] || dir : dir];
      if (flip && dir !== 'up' && dir !== 'down') uv = [uv[2], uv[3], uv[0], uv[1]];
      const pts = offsets.map(o => o.map((end, i) => from[i] + end * size[i])).map(p => about(p, [8, 8, 8], q => spinAxes(q, [0, spin, 0])).map(n => n / 16));
      out.faces.push({ pts, uv: uv.map(([a, b]) => [a / sheet[0], b / sheet[1]]), path, tint, fill: '#8a6a3c' });
    }
  }

  const YAW = { south: 0, west: -90, north: 180, east: 90 };
  function special(name, props, out) {
    const facing = YAW[props.facing] ?? 0, standing = -Number(props.rotation || 0) * 22.5;
    let m;
    if ((m = name.match(/^(?:(trapped|ender)_)?chest$|^(?:waxed_)?(?:(exposed|weathered|oxidized)_)?(copper)_chest$/))) {
      const skin = m[3] ? (m[2] ? 'copper_' + m[2] : 'copper') : m[1] || 'normal', half = props.type === 'left' || props.type === 'right' ? props.type : '';
      const path = `entity/chest/${skin}${half ? '_' + half : ''}`, width = half ? 15 : 14, x = half === 'left' ? 0 : half === 'right' ? 1 : 1;
      const at = { spin: facing, flip: true };
      box(out, [x, 0, 1], [width, 10, 14], [0, 19, width, 10, 14], path, [64, 64], at);
      box(out, [x, 9, 1], [width, 5, 14], [0, 0, width, 5, 14], path, [64, 64], at);
      box(out, [half === 'left' ? 0 : half === 'right' ? 15 : 7, 7, 15], [half ? 1 : 2, 4, 1], [0, 0, half ? 1 : 2, 4, 1], path, [64, 64], at);
    } else if ((m = name.match(/^(\w+?)_bed$/))) {
      // Built facing south (head towards +z), the mattress lying flat.
      const path = 'entity/bed/' + m[1], head = props.part === 'head', top = head ? 6 : 28;
      const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
      const turned = (r, quarter) => r.map((_, i) => r[(i + quarter) % 4]);
      const skin = {
        up: turned(rect(6, top, 16, 16), 2), down: rect(28, top, 16, 16),
        west: turned(rect(0, top, 6, 16), 1), east: turned(rect(22, top, 6, 16), 3),
        south: turned(rect(6, 0, 16, 6), 2), north: rect(22, 22, 16, 6),
      };
      for (const [dir, offsets] of Object.entries(CORNERS)) {
        if (dir === (head ? 'north' : 'south')) continue; // where the two halves meet
        const pts = offsets.map(o => o.map((end, i) => [0, 3, 0][i] + end * [16, 6, 16][i])).map(p => about(p, [8, 8, 8], q => spinAxes(q, [0, facing, 0])).map(n => n / 16));
        out.faces.push({ pts, uv: skin[dir].map(([a, b]) => [a / 64, b / 64]), path, fill: COLORS[m[1]] });
      }
      const z = head ? 13 : 0;
      for (const x of [0, 13]) box(out, [x, 0, z], [3, 3, 3], [50, head ? 6 : 18, 3, 3, 3], path, [64, 64], { spin: facing });
    } else if ((m = name.match(/^(\w+?)_(wall_hanging_|hanging_|wall_|)sign$/))) {
      const wood = m[1], kind = m[2], spin = kind.startsWith('wall') ? facing : standing;
      if (kind.includes('hanging')) {
        const path = 'entity/signs/hanging/' + wood;
        box(out, [1, 0, 7], [14, 10, 2], [0, 12, 14, 10, 2], path, [64, 32], { spin });
        for (const x of [3, 12]) box(out, [x, 10, 7.5], [1, 6, 1], [0, 0, 1, 6, 1], path, [64, 32], { spin });
      } else {
        const path = 'entity/signs/' + wood, wall = kind === 'wall_';
        box(out, [0, wall ? 4.5 : 9.3, wall ? 0 : 7.3], [16, 8, 1.4], [0, 0, 24, 12, 2], path, [64, 32], { spin });
        if (!wall) box(out, [7.3, 0, 7.3], [1.4, 9.3, 1.4], [0, 14, 2, 14, 2], path, [64, 32], { spin });
      }
    } else if ((m = name.match(/^(\w+?)_(wall_)?banner$/))) {
      const wall = !!m[2], spin = wall ? facing : standing, path = 'entity/banner_base', low = wall ? -12 : 2;
      box(out, [1.3, low, wall ? 0 : 7.6], [13.4, 26.6, 0.7], [0, 0, 20, 40, 1], path, [64, 64], { spin, tint: COLORS[m[1]] });
      box(out, [1.3, low + 26.6, wall ? 0 : 7.3], [13.4, 1.4, 1.4], [0, 42, 20, 2, 2], path, [64, 64], { spin });
      if (!wall) box(out, [7.3, 0, 6], [1.4, 28, 1.4], [44, 0, 2, 42, 2], path, [64, 64], { spin });
    } else if ((m = name.match(/^(skeleton|wither_skeleton|zombie|creeper|piglin|player|dragon)_(wall_)?(?:skull|head)$/))) {
      const wall = !!m[2], spin = wall ? facing : standing;
      const [path, sheet] = {
        skeleton: ['skeleton/skeleton', [64, 32]], wither_skeleton: ['skeleton/wither_skeleton', [64, 32]], zombie: ['zombie/zombie', [64, 64]],
        creeper: ['creeper/creeper', [64, 32]], piglin: ['piglin/piglin', [64, 64]], player: ['player/wide/steve', [64, 64]], dragon: ['enderdragon/dragon', [256, 256]],
      }[m[1]];
      const uv = m[1] === 'dragon' ? [112, 30, 16, 16, 16] : m[1] === 'piglin' ? [0, 0, 10, 8, 8] : [0, 0, 8, 8, 8];
      box(out, [m[1] === 'piglin' ? 3 : 4, wall ? 4 : 0, wall ? 0 : 4], [m[1] === 'piglin' ? 10 : 8, 8, 8], uv, 'entity/' + path, sheet, { spin });
    } else if ((m = name.match(/^(?:(\w+?)_)?shulker_box$/))) {
      const path = 'entity/shulker/shulker' + (m[1] ? '_' + m[1] : '');
      box(out, [0, 0, 0], [16, 8, 16], [0, 28, 16, 8, 16], path, [64, 64]);
      box(out, [-0.05, 4, -0.05], [16.1, 12, 16.1], [0, 0, 16, 12, 16], path, [64, 64]);
    } else if (name === 'decorated_pot') {
      box(out, [1, 0, 1], [14, 16, 14], [-13, -13, 14, 16, 14], 'entity/decorated_pot/decorated_pot_side', [16, 16], { spin: facing });
      box(out, [4, 16, 4], [8, 3, 8], [0, 0, 8, 3, 8], 'entity/decorated_pot/decorated_pot_base', [32, 32]);
    } else if (name === 'conduit') box(out, [5, 5, 5], [6, 6, 6], [0, 0, 6, 6, 6], 'entity/conduit/base', [32, 16]);
    else if (/copper_golem_statue$/.test(name)) {
      const metal = 'block/' + (name.replace(/^waxed_/, '').replace('copper_golem_statue', 'copper') === 'copper' ? 'copper_block' : name.replace(/^waxed_/, '').replace('_golem_statue', ''));
      for (const [from, size] of [[[4, 0, 6], [3, 4, 4]], [[9, 0, 6], [3, 4, 4]], [[4, 4, 5], [8, 6, 6]], [[3, 10, 4], [10, 6, 8]]]) box(out, from, size, [0, 0, 4, 4, 4], metal, [16, 16], { spin: facing });
    } else if (name === 'end_portal' || name === 'end_gateway') {
      box(out, [0, name === 'end_portal' ? 6 : 0, 0], [16, name === 'end_portal' ? 6 : 16, 16], [0, 0, 16, 16, 16], null, [64, 64]);
      for (const face of out.faces) face.fill = '#0b0f1e';
    } else return false;
    return true;
  }

  function fluid(path, tint, height, out, alpha) {
    for (const [dir, offsets] of Object.entries(CORNERS)) {
      const pts = offsets.map(o => [o[0], o[1] * height, o[2]]);
      out.faces.push({ pts, uv: pts.map(([x, y, z]) => uvAt(dir, [x * 16, y * 16, z * 16]).map(n => n / 16)), path, tint, square: true, cull: dir, fluid: true, alpha, fill: tint || '#d9661c' });
    }
  }

  const clear = /glass|leaves|ice|water|slime|honey|spawner|grate|^copper_bars/;
  const read = state => Object.fromEntries((state || '').split(',').filter(Boolean).map(pair => pair.split('=')));
  const fits = (when, props) => when.OR ? when.OR.some(w => fits(w, props)) : when.AND ? when.AND.every(w => fits(w, props))
    : Object.entries(when).every(([key, value]) => String(value).split('|').includes(props[key]));

  /** { faces, full } for a block in a state ("facing=east,half=top"), or null until the models arrive. */
  function get(name, state) {
    if (!data) return null;
    const key = `${name}|${state || ''}`;
    let out = made.get(key);
    if (out !== undefined) return out;
    const props = read(state);
    out = { faces: [], full: false };
    if (name === 'water' || name === 'lava' || name === 'bubble_column') {
      const level = Number(props.level || 0), lava = name === 'lava';
      fluid(lava ? 'block/lava_still' : 'block/water_still', lava ? null : WATER, level === 0 || level >= 8 ? 0.875 : (8 - level) / 9, out, lava ? 1 : 0.9);
    } else if (!special(name, props, out)) {
      const states = data.states[name];
      if (states?.variants) {
        const keys = Object.keys(states.variants);
        const chosen = keys.find(k => Object.entries(read(k)).every(([p, v]) => props[p] === undefined ? !state : props[p] === v))
          ?? keys.find(k => k.includes('axis=y')) ?? keys[0];
        const apply = states.variants[chosen];
        modelFaces([].concat(apply)[0], name, props, out);
      } else for (const part of states?.multipart || []) {
        if (!part.when || fits(part.when, props)) modelFaces([].concat(part.apply)[0], name, props, out);
      }
      if (name === 'bell') box(out, [5, 6, 5], [6, 7, 6], [0, 0, 6, 7, 6], 'entity/bell/bell_body', [32, 32]);
      if (name === 'bell') box(out, [4, 4, 4], [8, 2, 8], [0, 13, 8, 2, 8], 'entity/bell/bell_body', [32, 32]);
    }
    if (props.waterlogged === 'true' || /^(seagrass|tall_seagrass|kelp|kelp_plant)$/.test(name)) fluid('block/water_still', WATER, 0.875, out, 0.55);
    out.full = out.full && !clear.test(name);
    if (!out.faces.length) out = null;
    made.set(key, out);
    return out;
  }

  window.petBlocks = { get, onLoad: fn => listeners.add(fn), ready: () => !!data };
})();
