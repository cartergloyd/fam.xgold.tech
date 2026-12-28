/* Draws the pet's room and the pet in isometric view on a 2D canvas, textured with Faithful 64x
   (assets/faithful). The room arrives as a 9×7×9 grid from the FamilyPets plugin; animals are the
   models in models.js, except the horse, which horse3d/ renders in 3D when the browser can. */
(() => {
  const SIZE = 9, LAYERS = 6; // the floor and five blocks of space
  const VISIBLE = 17.5; // half-blocks across the screen; the floor's far corners are 18 apart
  const ROOT = '/assets/faithful/', PX = 1 / 16; // a model pixel, in blocks
  const have = { block: new Set(window.petFaithful?.block), item: new Set(window.petFaithful?.item) };

  // ---- Textures: loaded when first wanted, then kept, tinted and shaded ------------------------
  const images = new Map(), cooked = new Map(), waiting = new Set();
  const TINT = { grass: '#91bd59', leaves: '#77ab2f', water: '#3f76e4' };
  const SHADE = { top: 0, front: 0.2, side: 0.38 };

  function image(path) {
    let entry = images.get(path);
    if (!entry) {
      const img = new Image();
      entry = { img, ready: false };
      images.set(path, entry);
      img.onload = () => { entry.ready = true; for (const fn of waiting) fn(); };
      img.src = ROOT + path + '.png';
    }
    return entry.ready ? entry.img : null;
  }

  // A texture ready to draw: first frame of an animated one, tinted, and darkened for the face it is on.
  function texture(path, tint, shade = 0, square = false) {
    const key = `${path}|${tint || ''}|${shade}`;
    let out = cooked.get(key);
    if (out) return out;
    const layers = path.split('+').map(image);
    if (layers.includes(null)) return null;
    const img = layers[0];
    out = document.createElement('canvas');
    out.width = img.width;
    out.height = square ? Math.min(img.width, img.height) : img.height;
    const ctx = out.getContext('2d');
    for (const layer of layers) ctx.drawImage(layer, 0, 0, img.width, img.height);
    if (tint) { ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = tint; ctx.fillRect(0, 0, out.width, out.height); }
    if (shade) { ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = `rgba(0,0,0,${shade})`; ctx.fillRect(0, 0, out.width, out.height); }
    if (tint) { ctx.globalCompositeOperation = 'destination-in'; ctx.drawImage(img, 0, 0); }
    cooked.set(key, out);
    return out;
  }

  // ---- Which textures a block wears -------------------------------------------------------------
  const CROSS = /(^|_)(poppy|dandelion|blue_orchid|allium|azure_bluet|tulip|oxeye_daisy|cornflower|lily_of_the_valley|wither_rose|torchflower|sapling|fern|short_grass|tall_grass|dead_bush|bush|red_mushroom|brown_mushroom|torch|wheat|carrots|potatoes|beetroots|sugar_cane|cobweb|seagrass|kelp|roots|fungus|sprouts|lantern|chain|candle|amethyst_cluster|sweet_berry_bush|pink_petals|azalea)$/;
  const tintOf = n => /water/.test(n) ? TINT.water : /^(oak|jungle|acacia|dark_oak|mangrove)_leaves$|vine$/.test(n) ? TINT.leaves
    : /^(grass_block|short_grass|tall_grass|fern|large_fern|sugar_cane|lily_pad|spruce_leaves|birch_leaves)$/.test(n) ? TINT.grass : null;
  const EXACT = {
    grass_block: ['grass_block_top', 'grass_block_side'], dirt_path: ['dirt_path_top', 'dirt_path_side'], farmland: ['farmland', 'dirt'],
    barrel: ['barrel_top', 'barrel_side'], crafting_table: ['crafting_table_top', 'crafting_table_side'], furnace: ['furnace_top', 'furnace_front'],
    bookshelf: ['oak_planks', 'bookshelf'], chest: ['oak_planks', 'oak_planks'], trapped_chest: ['oak_planks', 'oak_planks'], ender_chest: ['obsidian', 'obsidian'],
    tnt: ['tnt_top', 'tnt_side'], hay_block: ['hay_block_top', 'hay_block_side'], melon: ['melon_top', 'melon_side'], pumpkin: ['pumpkin_top', 'pumpkin_side'],
    carved_pumpkin: ['pumpkin_top', 'carved_pumpkin'], jack_o_lantern: ['pumpkin_top', 'jack_o_lantern'], water: ['water_still', 'water_still'], lava: ['lava_still', 'lava_still'],
    snow: ['snow', 'snow'], snow_block: ['snow', 'snow'], quartz_block: ['quartz_block_top', 'quartz_block_side'], sandstone: ['sandstone_top', 'sandstone'],
    red_sandstone: ['red_sandstone_top', 'red_sandstone'], smooth_sandstone: ['sandstone_top', 'sandstone_top'], smooth_red_sandstone: ['red_sandstone_top', 'red_sandstone_top'],
    smooth_quartz: ['quartz_block_bottom', 'quartz_block_bottom'], magma_block: ['magma', 'magma'],
  };
  const faces = new Map();
  /** { top, side, tint, cross } for a block's name, or null to draw it as a plain color. */
  function blockFaces(name) {
    if (faces.has(name)) return faces.get(name);
    const found = name => have.block.has(name) ? name : null;
    const bare = name.replace(/^(waxed|infested)_/, '').replace(/_wall(?=_torch|_sign|_banner|_head|_fan)/, '');
    let out = null;
    if (EXACT[bare]) out = { top: found(EXACT[bare][0]), side: found(EXACT[bare][1]) };
    else if (CROSS.test(bare)) {
      // Lanterns, chains and the like are shaped models, so their item picture stands in.
      const flat = found(bare) ? 'block/' + bare : have.item.has(bare) ? 'item/' + bare : found(bare + '_top') ? 'block/' + bare + '_top' : found(bare + '_stage7') ? 'block/' + bare + '_stage7' : null;
      if (flat) out = { cross: /lantern|chain/.test(bare) && have.item.has(bare) ? 'item/' + bare : flat };
    }
    if (!out) {
      const wool = bare.match(/^(.+?)_(bed|carpet|banner)$/);
      const stripped = bare.replace(/_(stairs|slab|fence_gate|fence|wall|pressure_plate|button|pane)$/, '');
      const names = wool ? [wool[1] + '_wool', wool[1] + '_block'] : [bare, stripped, stripped + '_planks', stripped + 's', stripped + '_block', stripped.replace(/_wood$/, '_log').replace(/_hyphae$/, '_stem'), stripped + '_side', stripped + '_top'];
      const side = names.map(found).find(Boolean);
      if (side) out = { side, top: found(side.replace(/_side$/, '') + '_top') || side };
    }
    if (out && !out.cross) out = out.side || out.top ? { top: 'block/' + (out.top || out.side), side: 'block/' + (out.side || out.top) } : null;
    if (out) out.tint = tintOf(bare);
    faces.set(name, out);
    return out;
  }

  // ---- Faces ------------------------------------------------------------------------------------
  // A face is four corners in blocks (as seen from outside: top-left, top-right, bottom-right, bottom-left),
  // the part of a texture it shows, and what to paint if the texture isn't there yet.
  const shadeHex = (hex, f) => {
    const n = parseInt(hex.slice(1), 16);
    const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(f > 1 ? v + (255 - v) * (f - 1) : v * f))));
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const normal = ([tl, tr, , bl]) => {
    const a = sub(bl, tl), b = sub(tr, tl);
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  };
  // The viewer looks from +x, +y, +z.
  const seen = corners => { const n = normal(corners); return n[0] + n[1] + n[2] > 1e-9; };
  const lit = corners => {
    const [x, y, z] = normal(corners).map(Math.abs);
    return y >= x && y >= z ? SHADE.top : z >= x ? SHADE.front : SHADE.side;
  };
  const FLAT = { 0: 1.12, 0.2: 0.82, 0.38: 0.64 };

  /** The six faces of a box given by its eight corners, keyed like the Minecraft box unwrap. */
  function sides(at) {
    // at(i, j, k): the corner at the low (0) or high (1) end of x, y and z.
    return {
      front: [at(0, 1, 1), at(1, 1, 1), at(1, 0, 1), at(0, 0, 1)],
      back: [at(1, 1, 0), at(0, 1, 0), at(0, 0, 0), at(1, 0, 0)],
      right: [at(0, 1, 0), at(0, 1, 1), at(0, 0, 1), at(0, 0, 0)],
      left: [at(1, 1, 1), at(1, 1, 0), at(1, 0, 0), at(1, 0, 1)],
      top: [at(0, 1, 0), at(1, 1, 0), at(1, 1, 1), at(0, 1, 1)],
      bottom: [at(0, 0, 1), at(1, 0, 1), at(1, 0, 0), at(0, 0, 0)],
    };
  }

  /** A block-shaped box [x, y, z, w, h, d, color], optionally wearing { top, side, tint } textures. */
  function boxFaces([x, y, z, w, h, d, color], skin, turns = 0) {
    const all = sides((i, j, k) => [x + i * w, y + j * h, z + k * d]), out = [];
    for (const [name, corners] of Object.entries(all)) {
      if (!seen(corners)) continue;
      const shade = lit(corners), face = { corners, fill: shadeHex(color, FLAT[shade]) };
      if (skin) {
        const top = name === 'top' || name === 'bottom';
        // A part block shows the matching part of its texture.
        const across = top || name === 'front' || name === 'back' ? w : d, down = top ? d : h;
        Object.assign(face, { path: top ? skin.top : skin.side, tint: skin.tint && (top || !/grass_block/.test(skin.top)) ? skin.tint : null, shade, square: true,
          rect: [(1 - across) / 2, top ? (1 - down) / 2 : 1 - down, across, down], unit: true });
      }
      out.push(face);
    }
    return out;
  }

  // Maps the texture onto the face through its corners, so any turn or flip of the picture works.
  function paintMapped(ctx, img, face, [p0, p1, p2, p3]) {
    const src = face.uv.map(([u, v]) => [u * img.width, v * img.height]);
    const [s0, s1, , s3] = src, ax = s1[0] - s0[0], ay = s1[1] - s0[1], bx = s3[0] - s0[0], by = s3[1] - s0[1];
    const det = ax * by - bx * ay;
    if (Math.abs(det) < 1e-6) return;
    const xs = src.map(p => p[0]), ys = src.map(p => p[1]), x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y;
    const cx = (p0[0] + p2[0]) / 2, cy = (p0[1] + p2[1]) / 2;
    // A hair bigger than the face, which closes the seams between neighbours.
    const [q0, q1, q3] = [p0, p1, p3].map(([px, py]) => { const d = Math.hypot(px - cx, py - cy) || 1; return [px + (px - cx) / d * 0.4, py + (py - cy) / d * 0.4]; });
    const a = ((q1[0] - q0[0]) * by - (q3[0] - q0[0]) * ay) / det, c = ((q3[0] - q0[0]) * ax - (q1[0] - q0[0]) * bx) / det;
    const b = ((q1[1] - q0[1]) * by - (q3[1] - q0[1]) * ay) / det, d = ((q3[1] - q0[1]) * ax - (q1[1] - q0[1]) * bx) / det;
    ctx.save();
    if (face.alpha) ctx.globalAlpha *= face.alpha;
    ctx.transform(a, b, c, d, q0[0] - a * s0[0] - c * s0[1], q0[1] - b * s0[0] - d * s0[1]);
    ctx.drawImage(img, x, y, w, h, x, y, w, h);
    ctx.restore();
  }

  function paintFace(ctx, face, scale, ox, oy) {
    const points = face.corners.map(([x, y, z]) => [ox + (x - z) * scale, oy + (x + z) * scale / 2 - y * scale]);
    const [p0, p1, p2, p3] = points;
    const img = face.path && texture(face.path, face.tint, face.shade, face.square);
    if (img && face.uv) { paintMapped(ctx, img, face, points); return; }
    if (!img) {
      ctx.beginPath();
      [p0, p1, p2, p3].forEach(([px, py], i) => i ? ctx.lineTo(px, py) : ctx.moveTo(px, py));
      ctx.closePath();
      ctx.fillStyle = face.fill;
      ctx.fill();
      ctx.strokeStyle = face.fill; // hides the hairline gaps between neighbours
      ctx.lineWidth = 0.6;
      ctx.stroke();
      return;
    }
    // rect is in fractions of a block texture, or in the model's texture units.
    const fx = face.unit ? img.width : img.width / face.size[0], fy = face.unit ? img.height : img.width / face.size[0];
    const [sx, sy, sw, sh] = [face.rect[0] * fx, face.rect[1] * fy, face.rect[2] * fx, face.rect[3] * fy];
    if (!sw || !sh) return;
    ctx.save();
    ctx.transform((p1[0] - p0[0]) / sw, (p1[1] - p0[1]) / sw, (p3[0] - p0[0]) / sh, (p3[1] - p0[1]) / sh, p0[0], p0[1]);
    const grow = 0.35 / scale; // closes the seams between neighbouring faces
    if (face.mirror) { ctx.translate(sw, 0); ctx.scale(-1, 1); }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw * (1 + grow), sh * (1 + grow));
    ctx.restore();
  }

  // A flat picture facing the viewer, standing on a point: a flower, or an item being worn or held.
  function paintSprite(ctx, { at, size, path, tint }, scale, ox, oy) {
    const img = texture(path, tint, 0, true);
    if (!img) return;
    const x = ox + (at[0] - at[2]) * scale, y = oy + (at[0] + at[2]) * scale / 2 - at[1] * scale, w = size * scale * 1.4;
    ctx.drawImage(img, x - w / 2, y - w, w, w);
  }
  const depthOf = item => item.at ? item.at[0] + item.at[1] + item.at[2] + item.size / 2
    : item.corners.reduce((n, c) => n + c[0] + c[1] + c[2], 0) / 4;
  function paintAll(ctx, items, scale, ox, oy) {
    for (const item of items.map(i => [depthOf(i), i]).sort((a, b) => a[0] - b[0])) {
      if (item[1].at) paintSprite(ctx, item[1], scale, ox, oy); else paintFace(ctx, item[1], scale, ox, oy);
    }
  }

  // ---- Animals ----------------------------------------------------------------------------------
  const rad = d => d * Math.PI / 180;
  function turn([x, y, z], [rx, ry, rz], [px, py, pz]) {
    let a = x - px, b = y - py, c = z - pz;
    if (rx) { const s = Math.sin(rad(rx)), k = Math.cos(rad(rx)); [b, c] = [b * k - c * s, b * s + c * k]; }
    if (ry) { const s = Math.sin(rad(ry)), k = Math.cos(rad(ry)); [a, c] = [a * k + c * s, -a * s + c * k]; }
    if (rz) { const s = Math.sin(rad(rz)), k = Math.cos(rad(rz)); [a, b] = [a * k - b * s, a * s + b * k]; }
    return [a + px, b + py, c + pz];
  }

  const measured = new WeakMap();
  // Where a model's parts are once their resting rotation is applied.
  function measure(model) {
    let m = measured.get(model);
    if (m) return m;
    const bounds = test => {
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (const part of model.parts) {
        if (!test(part.name)) continue;
        for (const cube of part.cubes) for (let n = 0; n < 8; n++) {
          const p = turn(cube.from.map((v, i) => v + (n >> i & 1) * cube.size[i]), part.rotation, part.pivot);
          p.forEach((v, i) => { min[i] = Math.min(min[i], v); max[i] = Math.max(max[i], v); });
        }
      }
      return min[0] === Infinity ? null : { min, max };
    };
    const all = bounds(() => true), legs = bounds(n => n.startsWith('leg_'));
    m = {
      all, legH: legs ? legs.max[1] : 0, frontZ: bounds(n => /^leg_f/.test(n))?.max[2] ?? all.max[2], backZ: bounds(n => /^leg_b/.test(n))?.min[2] ?? all.min[2],
      head: bounds(n => n === 'head') || all, body: bounds(n => n === 'body') || all,
    };
    measured.set(model, m);
    return m;
  }

  /**
   * How each part moves for one moment of an animation: { move, rot, pivot, scale } by part name, plus
   * `all` for the whole animal. anim: { name, t } with t in seconds. t stays 0 for people who asked for
   * less motion, leaving a still pose.
   */
  function animate(species, model, anim) {
    let { name = 'idle', t = 0 } = anim || {};
    if (species === 'horse') return horsePose(name, t);
    // Other animals gallop as they walk, and drink as they eat.
    name = { run: 'walk', drink: 'eat' }[name] || name;
    const moving = t > 0, m = measure(model);
    const wave = (speed, phase = 0) => moving ? Math.sin(t * speed + phase) : 0;
    const pose = {};
    const part = n => pose[n] ||= { move: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] };
    const tip = (n, x = 0, y = 0, z = 0) => { const p = part(n); p.rot = [p.rot[0] + x, p.rot[1] + y, p.rot[2] + z]; };
    const shift = (n, x = 0, y = 0, z = 0) => { const p = part(n); p.move = [p.move[0] + x, p.move[1] + y, p.move[2] + z]; };
    const front = ['leg_fl', 'leg_fr'], back = ['leg_bl', 'leg_br'], legs = [...front, ...back];
    const head = (x = 0, y = 0, z = 0) => ['head', 'ear_l', 'ear_r'].forEach(n => tip(n, x, y, z));
    const headTo = (x = 0, y = 0, z = 0) => ['head', 'ear_l', 'ear_r'].forEach(n => shift(n, x, y, z));
    const ears = s => ['ear_l', 'ear_r'].forEach(n => { part(n).scale = [1, s, 1]; });
    const low = Math.min(m.legH, 8);
    // Always a little alive: breathing, a tail that sways, a twitch of the ears.
    part('body').scale = [1, 1 + 0.02 * wave(2.2), 1];
    tip('tail', 0, 8 * wave(2));
    if (moving && t % 5 < 0.25) ears(0.75);

    if (name === 'walk') {
      legs.forEach((n, i) => tip(n, 32 * wave(11, i === 0 || i === 3 ? 0 : Math.PI)));
      headTo(0, 0.4 * wave(22));
      tip('tail', 0, 14 * wave(11));
    } else if (name === 'sit') {
      // Hindquarters down and legs forward; the front stays up.
      const reach = Math.max(1, m.frontZ - m.backZ), lean = Math.min(32, Math.atan2(low * 0.8, reach) * 180 / Math.PI);
      pose.all = { move: [0, 0, 0], rot: [-lean, 0, 0], pivot: [0, 0, m.frontZ], scale: [1, 1, 1] };
      front.forEach(n => tip(n, lean));
      back.forEach(n => tip(n, -62));
      head(lean * 0.8);
      tip('tail', -20);
    } else if (name === 'sleep') {
      pose.all = { move: [0, -low * 0.8, 0], rot: [0, 0, 0], pivot: [0, 0, 0], scale: [1, 1, 1] };
      legs.forEach(n => { part(n).scale = [1, 0.25, 1]; shift(n, 0, low * 0.8, /_f/.test(n) ? 2 : -1); });
      head(22); headTo(0, -Math.min(4, m.head.min[1] * 0.4));
      part('body').scale = [1, 1 + 0.05 * wave(1.4), 1];
      ears(0.6);
    } else if (name === 'eat') {
      head(38 + 10 * Math.abs(wave(7))); headTo(0, -Math.max(1, (m.head.min[1] - 1) * 0.75), 1.5);
    } else if (name === 'dig') {
      head(40); headTo(0, -Math.max(1, (m.head.min[1] - 1) * 0.8), 1.5);
      front.forEach((n, i) => tip(n, -30 + 35 * wave(18, i * Math.PI)));
      tip('tail', 25);
    } else if (name === 'groom') {
      head(25 + 8 * Math.abs(wave(9)), 38); headTo(0, -1.5);
      tip('leg_fl', -55 + 8 * wave(9));
    } else if (name === 'thump') {
      tip('leg_bl', !moving || t % 1.4 < 0.5 ? 35 + 20 * Math.abs(wave(25)) : 0);
      ears(1.3);
    } else if (name === 'alert') {
      ears(1.35); head(-12); headTo(0, 1.2);
    } else if (name === 'look') {
      head(0, 30 * (moving ? Math.sin(t * 1.6) : 0.8));
    } else if (name === 'call') {
      head(-28 - 6 * wave(14)); headTo(0, 1);
      part('body').scale = [1, 1 + 0.08 * Math.max(0, wave(8)), 1];
    } else if (name === 'love') {
      head(6, 0, 18 * (moving ? Math.sin(t * 5) : 1));
      tip('tail', 15, 30 * wave(14));
    } else if (name === 'bow') {
      const lean = 22;
      pose.all = { move: [0, 0, 0], rot: [lean, 0, 0], pivot: [0, 0, m.backZ], scale: [1, 1, 1] };
      back.forEach(n => tip(n, -lean));
      front.forEach(n => tip(n, -62));
      head(-lean);
      tip('tail', 30, 25 * wave(12));
    } else if (name === 'hop') {
      pose.all = { move: [0, 1.5 * Math.abs(wave(6)) + (moving ? 0 : 2), 0], rot: [0, 0, 0], pivot: [0, 0, 0], scale: [1, 1, 1] };
      front.forEach(n => tip(n, -28)); back.forEach(n => tip(n, 28));
      ['ear_l', 'ear_r'].forEach(n => tip(n, -20));
    } else if (name === 'shake') {
      pose.all = { move: [0, 0, 0], rot: [0, 0, 9 * (moving ? Math.sin(t * 42) : 1)], pivot: [0, m.body.min[1], 0], scale: [1, 1, 1] };
      head(0, 0, -14 * (moving ? Math.sin(t * 42) : 1));
    }
    if (species === 'parrot' && ['walk', 'hop', 'call', 'love', 'shake'].includes(name)) {
      const flap = 25 + 45 * Math.abs(wave(16));
      tip('wing_l', 0, 0, flap); tip('wing_r', 0, 0, -flap);
    }
    return pose;
  }

  // ---- Horses move like horses ------------------------------------------------------------------
  const MARKINGS = { white: 'white', whitefield: 'whitefield', white_dots: 'whitedots', black_dots: 'blackdots' };
  function horsePose(name, t) {
    const moving = t > 0, wave = (speed, phase = 0) => moving ? Math.sin(t * speed + phase) : 0;
    const pose = {};
    const part = n => pose[n] ||= { move: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] };
    const tip = (n, x = 0, y = 0, z = 0) => { const p = part(n); p.rot = [p.rot[0] + x, p.rot[1] + y, p.rot[2] + z]; };
    const whole = (move, rot = [0, 0, 0], pivot = [0, 0, 0]) => { pose.all = { move, rot, pivot, scale: [1, 1, 1] }; };
    const HEAD = ['head', 'ear_l', 'ear_r'], LEGS = ['leg_fl', 'leg_fr', 'leg_bl', 'leg_br'];
    // The head part is the whole neck: tipping it lowers the muzzle, shifting it reaches the ground.
    const neck = (x = 0, y = 0, z = 0, down = 0, forward = 0) => HEAD.forEach(n => { tip(n, x, y, z); const m = part(n).move; m[1] -= down; m[2] += forward; });
    const ears = s => ['ear_l', 'ear_r'].forEach(n => { part(n).move[1] += (s - 1) * 1.6; });
    const lieDown = () => {
      whole([0, -8.5, 0]);
      LEGS.forEach(n => { const p = part(n); p.scale = [1, 0.25, 1]; p.move = [0, 8.5, /_f/.test(n) ? 2.5 : -1]; });
    };
    part('body').scale = [1, 1 + 0.02 * wave(2), 1];
    tip('tail', 0, 14 * wave(1.7));
    if (moving && t % 4.3 < 0.2) ears(0.7);

    if (name === 'walk') { // four beats: each hoof on its own
      [['leg_bl', 0], ['leg_fl', 0.5], ['leg_br', 1], ['leg_fr', 1.5]].forEach(([n, phase]) => tip(n, 26 * (moving ? Math.sin(t * 7 + phase * Math.PI) : n.endsWith('l') ? 0.8 : -0.8)));
      neck(6 + 5 * wave(14));
    } else if (name === 'run') { // gallop: hind pair drives, fore pair reaches, the body rocks
      const g = moving ? t * 11 : 1;
      tip('leg_bl', 45 * Math.sin(g)); tip('leg_br', 45 * Math.sin(g + 0.6));
      tip('leg_fl', 45 * Math.sin(g + Math.PI)); tip('leg_fr', 45 * Math.sin(g + Math.PI + 0.6));
      whole([0, 2 * Math.abs(Math.sin(g)), 0], [6 * Math.cos(g), 0, 0], [0, 16, 0]);
      neck(14 - 8 * Math.cos(g));
      tip('tail', 45, 10 * wave(11));
    } else if (name === 'sit') { // a horse rests lying down, head up
      lieDown(); neck(-6 + 2 * wave(1.3));
    } else if (name === 'sleep') {
      lieDown(); neck(52, 24, 0, 5, 1); ears(0.6);
      part('body').scale = [1, 1 + 0.05 * wave(1.3), 1];
    } else if (name === 'eat') { // grazing, with a chew
      neck(78 + 7 * Math.abs(wave(8)), 8 * wave(1.1), 0, 9, 2);
      tip('leg_fr', 10); tip('leg_fl', -8);
    } else if (name === 'drink') { // head down and still, swallowing
      neck(84 + 2 * wave(3), 0, 0, 10, 2); ears(1.15);
      tip('leg_fl', -6); tip('leg_fr', -6);
    } else if (name === 'dig') { // pawing the ground
      tip('leg_fl', -38 + 30 * wave(9)); neck(38, -8, 0, 3);
    } else if (name === 'thump') { // a stamp
      const lifted = !moving || t % 1.1 < 0.55;
      tip('leg_fr', lifted ? -48 : 0); neck(lifted ? -6 : 10); ears(0.7);
    } else if (name === 'groom') { // nibbling its own flank
      neck(34 + 6 * wave(10), 78, 0, 3); tip('tail', 10, 20 * wave(6));
    } else if (name === 'alert') {
      neck(-16, 0, 0, -1); ears(1.4); tip('tail', 25);
    } else if (name === 'look') {
      neck(-4, moving ? 48 * Math.sin(t * 1.4) : 40); tip('leg_bl', 10);
    } else if (name === 'call') { // a neigh with a toss of the head
      neck(-30 - 10 * wave(13), 6 * wave(9)); part('body').scale = [1, 1 + 0.08 * Math.max(0, wave(9)), 1];
      tip('tail', 30, 20 * wave(12));
    } else if (name === 'love') { // a nuzzle
      neck(24 + 6 * wave(4), 14 * wave(3), moving ? 14 * Math.sin(t * 4) : 14, 1, 2);
      tip('tail', 20, 26 * wave(9));
    } else if (name === 'bow') { // at play: rears up on its hind legs
      const up = moving ? 26 + 12 * Math.sin(t * 3) : 32;
      whole([0, 0, 0], [-up, 0, 0], [0, 4, -9]);
      ['leg_bl', 'leg_br'].forEach(n => tip(n, up));
      tip('leg_fl', -55 + 25 * wave(9)); tip('leg_fr', -55 - 25 * wave(9));
      neck(14); tip('tail', 30);
    } else if (name === 'hop') { // a jump
      const j = moving ? (t * 1.6) % Math.PI : Math.PI / 3;
      whole([0, 7 * Math.sin(j), 0], [-16 * Math.cos(j), 0, 0], [0, 14, 0]);
      tip('leg_fl', -60); tip('leg_fr', -60); tip('leg_bl', 38); tip('leg_br', 38);
      neck(10); tip('tail', 40);
    } else if (name === 'shake') { // drying off
      const s = moving ? Math.sin(t * 34) : 1;
      whole([0, 0, 0], [0, 0, 7 * s], [0, 16, 0]);
      neck(20, 0, -14 * s); tip('tail', 15, 40 * s);
    } else { // idle: a slow nod, and now and then a hind hoof rested
      neck(3 * wave(1.5));
      if (moving && t % 9 > 6) tip('leg_bl', 16);
    }
    return pose;
  }

  // ---- Wearables --------------------------------------------------------------------------------
  // Where each face of the humanoid armor cubes sits on the armor textures: [u, v, w, h, d].
  const ARMOR = { head: [0, 0, 8, 8, 8], body: [16, 16, 8, 12, 4], legs: [0, 16, 4, 12, 4], feet: [0, 16, 4, 12, 4] };
  const METAL = m => ({ golden: 'gold', turtle: 'turtle_scute' })[m] || m;
  const unwrap = ([u, v, w, h, d]) => ({
    top: [u + d, v, w, d], bottom: [u + d + w, v, w, d], right: [u, v + d, d, h], front: [u + d, v + d, w, h], left: [u + d + w, v + d, d, h], back: [u + d + w + d, v + d, w, h],
  });
  const colorOf = id => /^(white|light_gray|gray|black|brown|red|orange|yellow|lime|green|cyan|light_blue|blue|purple|magenta|pink)_/.exec(id)?.[1];

  /**
   * Turns what is worn, { slot: item name }, into extra cubes on parts, textures that replace the
   * animal's own on a part, and flat item pictures hung on the head or back.
   */
  function dress(species, model, outfit = {}) {
    const m = measure(model), shells = [], cubes = [], sprites = [];
    const PARTS = { head: ['head'], body: ['body'], legs: ['leg_fl', 'leg_fr', 'leg_bl', 'leg_br'], feet: ['leg_fl', 'leg_fr', 'leg_bl', 'leg_br'], back: ['body'] };
    // A box in model space that moves with a part.
    const add = (part, from, size, skin) => cubes.push({ part, from, size, ...skin });
    const block = name => blockFaces(name);
    const cloth = name => { const f = block(name); return f && { skin: f }; };
    const top = m.head.max, headMid = [(m.head.min[0] + m.head.max[0]) / 2, m.head.max[1], (m.head.min[2] + m.head.max[2]) / 2];
    const neck = [m.head.min[1], Math.max(4, m.head.max[0] - m.head.min[0]), m.head.min[2]];

    for (const [slot, id] of Object.entries(outfit || {})) {
      if (!id) continue;
      if (slot === 'neck') { add('head', [-neck[1] / 2 - 0.6, neck[0] - 0.4, neck[2] - 0.4], [neck[1] + 1.2, 1.2, 3], cloth('red_wool')); continue; }
      if (slot === 'head' && id === 'bow') {
        for (const x of [-3, 0.8]) add('head', [x, top[1], headMid[2] - 1], [2.2, 1.8, 1.6], cloth('blue_wool'));
        add('head', [-0.8, top[1] + 0.2, headMid[2] - 1.1], [1.6, 1.4, 1.8], cloth('light_blue_wool'));
        continue;
      }
      if (slot === 'head' && id === 'hat') {
        add('head', [-2.5, top[1], headMid[2] - 2.5], [5, 1.6, 5], cloth('yellow_wool'));
        add('head', [-1.6, top[1] + 1.6, headMid[2] - 1.6], [3.2, 1.6, 3.2], cloth('pink_wool'));
        add('head', [-0.8, top[1] + 3.2, headMid[2] - 0.8], [1.6, 1.6, 1.6], cloth('yellow_wool'));
        continue;
      }
      const armor = /^(leather|chainmail|copper|iron|golden|diamond|netherite|turtle)_(helmet|chestplate|leggings|boots|horse_armor)$/.exec(id);
      if (armor) {
        const [, material, kind] = armor;
        // Horses and wolves have armor made for their own shape.
        if (species === 'horse' && kind === 'horse_armor') { shells.push({ parts: null, path: 'equipment/horse_body/' + METAL(material), grow: 0.25 }); continue; }
        const layer = slot === 'legs' ? 'humanoid_leggings' : 'humanoid';
        const path = `equipment/${layer}/${METAL(material)}`;
        shells.push({ parts: PARTS[slot] || ['body'], path, box: ARMOR[slot] || ARMOR.body, size: [64, 32], grow: slot === 'feet' ? 0.7 : 0.45, part: slot === 'feet' ? [0, 0.35] : slot === 'legs' ? [0.3, 1] : [0, 1] });
        continue;
      }
      if (id === 'wolf_armor' && species === 'wolf') { shells.push({ parts: null, path: 'equipment/wolf_body/armadillo_scute', grow: 0.25 }); continue; }
      if (/_carpet$/.test(id) && slot === 'body') {
        const color = colorOf(id);
        if (species === 'llama' && color) shells.push({ parts: null, path: 'equipment/llama_body/' + color, grow: 0.3 });
        else add('body', [m.body.min[0] - 0.5, m.body.max[1] - 0.4, m.body.min[2] + 1], [m.body.max[0] - m.body.min[0] + 1, 1, Math.max(2, m.body.max[2] - m.body.min[2] - 2)], cloth(color + '_wool'));
        continue;
      }
      if (slot === 'back' && (id === 'saddle' || /_harness$/.test(id))) {
        const wide = m.body.max[0] - m.body.min[0], long = Math.max(4, (m.body.max[2] - m.body.min[2]) * 0.45), mid = (m.body.min[2] + m.body.max[2]) / 2;
        const skin = cloth(id === 'saddle' ? 'brown_wool' : colorOf(id) + '_wool');
        add('body', [m.body.min[0] - 0.5, m.body.max[1] - 0.3, mid - long / 2], [wide + 1, 1.4, long], skin);
        add('body', [-wide / 4, m.body.max[1] + 1.1, mid - long / 2], [wide / 2, 1.2, 1.4], skin);
        for (const x of [m.body.min[0] - 0.9, m.body.max[0] + 0.1]) add('body', [x, m.body.max[1] - 5, mid - 0.7], [0.8, 5, 1.4], cloth('iron_block'));
        continue;
      }
      // Anything else: a block sits on the head as a little block; an item shows as its picture.
      const item = have.item.has(id) ? 'item/' + id : null, faces = !item && block(id);
      if (slot === 'held') sprites.push({ part: 'head', at: [0, m.head.min[1] - 1, m.head.max[2] + 1], size: 3.5, path: item || faces?.cross || faces?.side });
      else if (faces && !faces.cross) add('head', [-3, top[1], headMid[2] - 3], [6, 6, 6], { skin: faces });
      else sprites.push({ part: slot === 'head' ? 'head' : 'body', at: [0, slot === 'head' ? top[1] : m.body.max[1], slot === 'head' ? headMid[2] : (m.body.min[2] + m.body.max[2]) / 2], size: 8, path: item || faces?.cross });
    }
    return { shells, cubes, sprites: sprites.filter(s => s.path) };
  }

  /** Every face and picture of one animal. place(point in model pixels) puts it in the room. */
  function animal(species, variant, outfit, anim, place) {
    const models = window.petModels, model = models[species] || models.rabbit;
    const [key, style] = String(variant || '').split(':');
    const marks = species === 'horse' && MARKINGS[style];
    const skin = 'entity/' + (model.variants?.[key] || model.texture) + (marks ? '+entity/horse/horse_markings_' + marks : '');
    const pose = animate(species, model, anim), worn = dress(species, model, outfit), out = [];
    // Resting rotation, then the animation on the part, then on the whole animal.
    const posed = part => {
      const move = pose[part.name], whole = pose.all;
      // Ears turn with the head, and pieces sharing a name turn together, so nothing comes apart.
      const hinge = (model.parts.find(q => q.name === (part.name.startsWith('ear_') ? 'head' : part.name)) || part).pivot;
      return point => {
        let p = turn(point, part.rotation, part.pivot);
        if (move) {
          p = p.map((v, i) => part.pivot[i] + (v - part.pivot[i]) * move.scale[i]);
          p = turn(p, move.rot, hinge).map((v, i) => v + move.move[i]);
        }
        if (whole) p = turn(p, whole.rot, whole.pivot || [0, 0, 0]).map((v, i) => v + whole.move[i]);
        return place(p);
      };
    };
    const faces = (at, corner, rects, extra) => {
      for (const [name, corners] of Object.entries(sides((i, j, k) => at(corner(i, j, k))))) {
        if (!seen(corners)) continue;
        const shade = lit(corners);
        out.push({ corners, shade, fill: shadeHex('#b9b9be', FLAT[shade]), ...extra, ...rects(name, shade) });
      }
    };
    const size3 = c => c.size[0] * c.size[1] * c.size[2];
    const main = Object.fromEntries(['head', 'body'].map(n => [n, model.parts.filter(q => q.name === n).flatMap(q => q.cubes).sort((a, b) => size3(b) - size3(a))[0]]));
    for (const part of model.parts) {
      const at = posed(part);
      for (const cube of part.cubes) {
        const grow = cube.inflate || 0, corner = (i, j, k) => [i, j, k].map((end, a) => cube.from[a] - grow + end * (cube.size[a] + grow * 2));
        const rects = unwrap([...cube.uv, ...cube.size]);
        if (cube.mirror) [rects.left, rects.right] = [rects.right, rects.left];
        faces(at, corner, name => ({ rect: rects[name], mirror: cube.mirror }), { path: skin, size: model.size });
        for (const shell of worn.shells) {
          if (shell.parts && (!shell.parts.includes(part.name) || (main[part.name] && cube !== main[part.name]))) continue;
          const [low, high] = shell.part || [0, 1], g = grow + shell.grow;
          const over = (i, j, k) => [i, j, k].map((end, a) => {
            const size = a === 1 ? cube.size[a] * (high - low) : cube.size[a], from = a === 1 ? cube.from[a] + cube.size[a] * low : cube.from[a];
            return from - g + end * (size + g * 2);
          });
          const theirs = shell.box ? unwrap(shell.box) : rects;
          faces(at, over, name => ({ rect: theirs[name], mirror: cube.mirror }), { path: shell.path.startsWith('equipment/') ? shell.path : 'entity/' + shell.path, size: shell.size || model.size });
        }
      }
    }
    const partFor = name => ({ ...(model.parts.find(p => p.name === name) || { name, pivot: [0, 0, 0] }), rotation: [0, 0, 0] });
    for (const extra of worn.cubes) {
      if (!extra.skin) continue;
      const at = posed(partFor(extra.part)), corner = (i, j, k) => [i, j, k].map((end, a) => extra.from[a] + end * extra.size[a]);
      faces(at, corner, (name, shade) => ({ path: name === 'top' ? extra.skin.top : extra.skin.side, tint: extra.skin.tint, unit: true, square: true, rect: [0, 0, 1, 1], shade }), {});
    }
    for (const s of worn.sprites) out.push({ at: posed(partFor(s.part))(s.at), size: s.size * PX, path: s.path });
    return out;
  }

  // ---- The room ---------------------------------------------------------------------------------
  /** The room's boxes, in grid units. A heavy roof is left off so the inside can be seen. */
  function blocks(room) {
    if (!room) {
      return Array.from({ length: SIZE * SIZE }, (_, i) => ({ x: i % SIZE, y: 0, z: Math.floor(i / SIZE), h: 1, color: '#6fae4a', small: false, name: 'grass_block' }));
    }
    const all = [], count = Array(LAYERS).fill(0);
    room.cells.forEach((cell, i) => {
      if (!cell) return;
      const entry = room.palette[cell - 1], y = Math.floor(i / (SIZE * SIZE));
      count[y]++;
      all.push({ x: i % SIZE, y, z: Math.floor(i / SIZE) % SIZE, h: entry.h, color: entry.c, small: !!entry.s, name: entry.n, state: entry.b });
    });
    const roof = count.findIndex((n, y) => y >= 3 && n > 40);
    return roof < 0 ? all : all.filter(b => b.y < roof);
  }

  /** Cells a pet can stand in, as {x, z, y}: something to stand on with room above. */
  function walkable(room) {
    const list = blocks(room), at = new Map(list.map(b => [`${b.x},${b.y},${b.z}`, b]));
    const open = (x, y, z) => { const b = at.get(`${x},${y},${z}`); return !b || b.small || b.h <= 0.2; };
    const spots = [];
    for (let x = 0; x < SIZE; x++) for (let z = 0; z < SIZE; z++) for (let y = 0; y < 3; y++) {
      const floor = at.get(`${x},${y},${z}`);
      if (floor && !floor.small && floor.h > 0.2 && open(x, y + 1, z)) { spots.push({ x, z, y: y + floor.h }); break; }
    }
    return spots;
  }

  /** Turns a point or a box a quarter at a time about the point (cx, cz). */
  function rotate([x, y, z, w = 0, h = 0, d = 0, c], turns, cx, cz) {
    let a = x - cx, b = z - cz, wide = w, deep = d;
    for (let i = 0; i < turns; i++) [a, b, wide, deep] = [-b - deep, a, deep, wide];
    return [a + cx, y, b + cz, wide, h, deep, c];
  }
  const spin = ([x, y, z], turns) => { for (let i = 0; i < turns; i++) [x, z] = [-z, x]; return [x, y, z]; };

  /** scene: { room, turns, ceiling, pet: {species, variant, outfit, scale, x, y, z, facing, anim} | null, extras: [boxes with a block name] } */
  function render(canvas, scene) {
    const ratio = Math.min(2, window.devicePixelRatio || 1), width = canvas.clientWidth, height = canvas.clientHeight;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = false;
    const turns = scene.turns || 0, mid = SIZE / 2;
    // The viewer can lower the ceiling to see into a tall or roofed space.
    const view = canvas.view = { turns };
    const list = blocks(scene.room).filter(b => b.y <= (scene.ceiling ?? LAYERS));
    const top = Math.max(2, ...list.map(b => b.y + 1));
    // The whole floor, side to side, standing a little below the middle so there is sky above it.
    const scale = Math.min(width / VISIBLE, height / 13); // a wide screen is limited by its height
    const ox = width / 2, oy = height * 0.6 - (SIZE / 2 - 1) * scale;
    Object.assign(view, { ox, oy, scale });

    // A full opaque block hides the faces pressed against it.
    const models = new Map(list.map(b => [b, b.name ? window.petBlocks?.get(b.name, b.state) : null]));
    const key = (x, y, z) => `${x},${y},${z}`;
    const solid = new Set(), wet = new Set();
    for (const b of list) {
      const model = models.get(b);
      if (model ? model.full : !b.small && b.h === 1 && !/glass|leaves|ice|water/.test(b.name || '')) solid.add(key(b.x, b.y, b.z));
      if (model?.faces.some(f => f.fluid) || b.name === 'water') wet.add(key(b.x, b.y, b.z));
    }
    const STEP = { up: [0, 1, 0], down: [0, -1, 0], north: [0, 0, -1], south: [0, 0, 1], east: [1, 0, 0], west: [-1, 0, 0] };
    const about = ([x, y, z]) => { let a = x - mid, c = z - mid; for (let i = 0; i < turns; i++) [a, c] = [-c, a]; return [a + mid, y, c + mid]; };
    const floor = [], things = [];
    for (const b of list) {
      const model = models.get(b);
      // Walls on the two near sides are cut away so they never hide the pet.
      const [mx, , mz] = about([b.x + 0.5, 0, b.z + 0.5]);
      if (b.y >= 2 && solid.has(key(b.x, b.y, b.z)) && (mx > SIZE - 2 || mz > SIZE - 2)) continue;
      const item = { key: mx + mz, y: b.y, alpha: 1 };
      if (model) {
        item.parts = [];
        for (const face of model.faces) {
          const step = face.cull && STEP[face.cull];
          if (step) {
            const next = key(b.x + step[0], b.y + step[1], b.z + step[2]);
            if (solid.has(next) || (face.fluid && wet.has(next))) continue;
          }
          const corners = face.pts.map(([x, y, z]) => about([b.x + x, b.y + y, b.z + z]));
          if (!seen(corners)) continue;
          const shade = face.flat ? 0 : lit(corners);
          item.parts.push({ corners, uv: face.uv, path: face.path, tint: face.tint, square: face.square, alpha: face.alpha, shade, fill: shadeHex(face.fill || b.color, FLAT[shade]) });
        }
      } else {
        // Until the models load: a plain box wearing the nearest texture.
        const inset = b.small ? 0.3 : 0;
        item.parts = boxFaces(rotate([b.x + inset, b.y, b.z + inset, 1 - inset * 2, b.h, 1 - inset * 2, b.color], turns, mid, mid), b.name ? blockFaces(b.name) : null);
      }
      (b.y === 0 ? floor : things).push(item);
    }

    const pet = scene.pet;
    if (pet?.species === 'horse' && window.petHorse) {
      const [px, , pz] = rotate([pet.x, 0, pet.z], turns, mid, mid);
      const at = { x: ox + (px - pz) * scale, y: oy + (px + pz) * scale / 2 - pet.y * scale, scale, ratio, facing: ((pet.facing || 0) + turns) % 4, size: pet.scale || 1 };
      // Its spot on the page isn't its real one, so no block is allowed to cut through it.
      things.push({ draw: () => window.petHorse.draw(ctx, pet, pet.anim, at), over: 1, key: px + pz + 0.01, y: Math.floor(pet.y), alpha: 1 });
    } else if (pet) {
      const size = (pet.scale || 1) * PX;
      const [px, , pz] = rotate([pet.x, 0, pet.z], turns, mid, mid);
      const facing = ((pet.facing || 0) + turns) % 4;
      const parts = animal(pet.species, pet.variant, pet.outfit, pet.anim, p => { const [x, y, z] = spin(p, facing); return [px + x * size, pet.y + y * size, pz + z * size]; });
      things.push({ parts, key: px + pz + 0.01, y: Math.floor(pet.y), alpha: 1 });
    }
    for (const extra of scene.extras || []) {
      const [x, y, z, w, h, d, name] = extra;
      const skin = name[0] === '#' ? null : blockFaces(name);
      things.push({ over: pet?.species === 'horse' ? 1 : 0, parts: boxFaces([x, y, z, w, h, d, name[0] === '#' ? name : '#b9b9be'], skin), key: x + w / 2 + z + d / 2 + 0.02, y, alpha: 0.9 });
    }

    const order = (a, b) => (a.over || 0) - (b.over || 0) || a.key - b.key || a.y - b.y;
    for (const item of [...floor.sort(order), ...things.sort(order)]) {
      ctx.globalAlpha = item.alpha;
      if (item.draw) item.draw(); else paintAll(ctx, item.parts, scale, ox, oy);
    }
    ctx.globalAlpha = 1;
    const [sx, , sz] = pet ? rotate([pet.x, 0, pet.z], turns, mid, mid) : [mid, 0, mid];
    return { x: ox + (sx - sz) * scale, y: oy + (sx + sz) * scale / 2 - (pet ? pet.y + 0.5 : 1) * scale, scale };
  }

  /** The animal on its own, filling a canvas: the sidebar picture and the closet. */
  function portrait(canvas, pet, anim) {
    if (pet.species === 'horse' && window.petHorse) return window.petHorse.portrait(canvas, pet, anim);
    const ratio = Math.min(2, window.devicePixelRatio || 1), width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width) return;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.imageSmoothingEnabled = false;
    // Three-quarter view, facing the viewer's left.
    const posed = a => animal(pet.species, pet.variant, pet.outfit, a, p => p.map(v => v * PX));
    // Framed on the animal standing still (with room to move when it is animated), so it doesn't jump about.
    const still = posed({ name: 'idle', t: 0 }), items = anim ? posed(anim) : still, fill = anim ? 0.62 : 0.86;
    const points = still.flatMap(i => i.at ? [[i.at[0], i.at[1] + i.size * 1.4, i.at[2]], i.at] : i.corners).map(([x, y, z]) => [x - z, (x + z) / 2 - y]);
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const scale = Math.min(width * fill / (maxX - minX), height * fill / (maxY - minY));
    paintAll(ctx, items, scale, width / 2 - (minX + maxX) / 2 * scale, height / 2 - (minY + maxY) / 2 * scale);
  }

  /** How near the viewer a spot is, for the current turn of the room. */
  function depth(spot, turns) {
    const [x, , z] = rotate([spot.x + 0.5, 0, spot.z + 0.5], turns, SIZE / 2, SIZE / 2);
    return x + z;
  }

  /** The top of every block whose name passes the test, e.g. a bed to curl up on. */
  const find = (room, test) => blocks(room).filter(b => b.name && test(b)).map(b => ({ x: b.x, z: b.z, y: b.y + b.h }));

  /** Which floor square a point on the canvas is over, or null. */
  function cellAt(canvas, sx, sy) {
    const view = canvas.view;
    if (!view?.scale) return null;
    const u = (sx - view.ox) / view.scale, v = (sy - view.oy) / view.scale + 1; // the top of the floor is one up
    const [x, , z] = rotate([v + u / 2, 0, v - u / 2], (4 - view.turns) % 4, SIZE / 2, SIZE / 2);
    return x >= 0 && x < SIZE && z >= 0 && z < SIZE ? { x: Math.floor(x), z: Math.floor(z) } : null;
  }

  // ---- Item pictures -----------------------------------------------------------------------------
  // What stands for a thing that isn't an item or a block of the same name.
  const ALIAS = { water: 'water_bucket', ball: 'slime_ball', rope: 'string', treat: 'cookie', collar: 'red_dye', bow: 'blue_dye', hat: 'yellow_dye', post: 'oak_fence', lamp: 'lantern', bed: 'red_bed' };

  /** A picture of an item: its own texture, or a little isometric block. */
  function icon(name, size = 44) {
    const canvas = document.createElement('canvas'), ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = canvas.height = size * ratio;
    canvas.style.width = canvas.style.height = size + 'px';
    canvas.setAttribute('aria-hidden', 'true');
    const id = ALIAS[name] || name;
    const draw = () => {
      const ctx = canvas.getContext('2d');
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, size, size);
      ctx.imageSmoothingEnabled = false;
      const flat = have.item.has(id) ? 'item/' + id : null, skin = !flat && blockFaces(id);
      const model = !flat && !skin?.cross && window.petBlocks?.get(id, /fence|wall|pane|bars/.test(id) ? 'east=true,west=true,up=true' : '');
      if (model) {
        const items = [];
        for (const face of model.faces) {
          if (!seen(face.pts)) continue;
          const shade = face.flat ? 0 : lit(face.pts);
          items.push({ ...face, corners: face.pts, shade, fill: shadeHex(face.fill || '#b9b9be', FLAT[shade]) });
        }
        paintAll(ctx, items, size * 0.46, size / 2, size * 0.5);
        return items.every(f => !f.path || texture(f.path, f.tint, f.shade, f.square));
      }
      const path = flat || skin?.cross;
      if (path) { const img = texture(path, skin?.tint, 0, true); if (img) ctx.drawImage(img, size * 0.08, size * 0.08, size * 0.84, size * 0.84); return !!img; }
      if (skin) {
        const items = boxFaces([0, 0, 0, 1, 1, 1, '#b9b9be'], skin);
        paintAll(ctx, items, size * 0.46, size / 2, size * 0.5);
        return items.every(f => texture(f.path, f.tint, f.shade, true));
      }
      // A bed has no block texture of its own.
      paintAll(ctx, boxFaces([0, 0, 0, 1, 0.55, 1, '#b02e26'], null), size * 0.46, size / 2, size * 0.42);
      return true;
    };
    if (!draw()) {
      const again = () => { if (draw()) waiting.delete(again); };
      waiting.add(again);
    }
    return canvas;
  }

  window.petDraw = { render, portrait, walkable, depth, find, cellAt, icon, blockFaces, onTexture: fn => { waiting.add(fn); window.petBlocks?.onLoad(fn); }, refresh: () => { for (const fn of waiting) fn(); } };
})();
