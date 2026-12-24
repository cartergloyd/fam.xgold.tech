/* Draws the pet's room and the pet in isometric view on a 2D canvas. Blocks are flat-colored boxes;
   no Minecraft textures. The room arrives as a 9×7×9 grid from the FamilyPets plugin. */
(() => {
  const SIZE = 9, LAYERS = 6; // the floor and five blocks of space

  const shade = (hex, f) => {
    const n = parseInt(hex.slice(1), 16);
    const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(f > 1 ? v + (255 - v) * (f - 1) : v * f))));
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  };

  // Pets are our own block models: [x, y, z, width, height, depth, color], facing +z, centred on x and z.
  const box = (x, y, z, w, h, d, c) => [x - w / 2, y, z - d / 2, w, h, d, c];
  const legs = (color, x, z, h, w = 0.1) => [[-x, -z], [x, -z], [-x, z], [x, z]].map(([a, b]) => box(a, 0, b, w, h, w, color));
  const eyes = (x, y, z) => [box(-x, y, z, 0.06, 0.06, 0.02, '#1d1d1f'), box(x, y, z, 0.06, 0.06, 0.02, '#1d1d1f')];
  // Each model also says where its neck and the top of its head are, for accessories.
  const MODELS = {
    rabbit: { neck: [0.34, 0.14, 0.3], head: [0.62, 0.2], boxes: [
      ...legs('#a98762', 0.12, 0.14, 0.08), box(0, 0.08, -0.04, 0.4, 0.3, 0.44, '#c9a57c'), box(0, 0.34, 0.2, 0.3, 0.28, 0.26, '#c9a57c'),
      box(-0.08, 0.62, 0.16, 0.08, 0.3, 0.06, '#c9a57c'), box(0.08, 0.62, 0.16, 0.08, 0.3, 0.06, '#c9a57c'),
      box(0, 0.22, -0.3, 0.16, 0.16, 0.1, '#f5f2ee'), ...eyes(0.08, 0.5, 0.34), box(0, 0.4, 0.335, 0.08, 0.05, 0.02, '#e8a0a8')] },
    cat: { neck: [0.42, 0.22, 0.3], head: [0.72, 0.26], boxes: [
      ...legs('#d9822b', 0.1, 0.18, 0.18), box(0, 0.18, -0.02, 0.32, 0.26, 0.54, '#e8953a'), box(0, 0.38, 0.28, 0.34, 0.3, 0.26, '#e8953a'),
      box(-0.11, 0.68, 0.26, 0.08, 0.1, 0.06, '#c46f1f'), box(0.11, 0.68, 0.26, 0.08, 0.1, 0.06, '#c46f1f'),
      box(0, 0.36, -0.34, 0.08, 0.42, 0.08, '#c46f1f'), box(0, 0.4, 0.42, 0.16, 0.1, 0.04, '#fff4e6'), ...eyes(0.09, 0.55, 0.42)] },
    wolf: { neck: [0.46, 0.28, 0.32], head: [0.84, 0.3], boxes: [
      ...legs('#a9a9ae', 0.13, 0.2, 0.24, 0.12), box(0, 0.24, -0.04, 0.4, 0.34, 0.58, '#c7c7cc'), box(0, 0.44, 0.3, 0.4, 0.36, 0.28, '#d1d1d6'),
      box(0, 0.46, 0.5, 0.2, 0.16, 0.16, '#b7b7bd'), box(0, 0.56, 0.59, 0.1, 0.08, 0.03, '#1d1d1f'),
      box(-0.13, 0.8, 0.26, 0.1, 0.12, 0.08, '#8e8e93'), box(0.13, 0.8, 0.26, 0.1, 0.12, 0.08, '#8e8e93'),
      box(0, 0.42, -0.42, 0.14, 0.14, 0.26, '#a9a9ae'), ...eyes(0.11, 0.66, 0.445)] },
    fox: { neck: [0.38, 0.24, 0.3], head: [0.7, 0.28], boxes: [
      ...legs('#3a3a3c', 0.1, 0.18, 0.18), box(0, 0.18, -0.04, 0.34, 0.26, 0.52, '#e3691e'), box(0, 0.34, 0.28, 0.42, 0.3, 0.26, '#e3691e'),
      box(0, 0.34, 0.45, 0.16, 0.12, 0.14, '#f5f2ee'), box(0, 0.42, 0.53, 0.07, 0.06, 0.03, '#1d1d1f'),
      box(-0.13, 0.64, 0.24, 0.1, 0.14, 0.08, '#b84f10'), box(0.13, 0.64, 0.24, 0.1, 0.14, 0.08, '#b84f10'),
      box(0, 0.22, -0.44, 0.22, 0.2, 0.3, '#e3691e'), box(0, 0.24, -0.63, 0.18, 0.16, 0.1, '#f5f2ee'), ...eyes(0.11, 0.53, 0.415)] },
    parrot: { neck: [0.4, 0.2, 0.2], head: [0.7, 0.16], boxes: [
      box(-0.07, 0, 0, 0.05, 0.12, 0.05, '#6e6e73'), box(0.07, 0, 0, 0.05, 0.12, 0.05, '#6e6e73'),
      box(0, 0.12, 0, 0.26, 0.34, 0.24, '#e0352b'), box(-0.17, 0.16, -0.02, 0.08, 0.28, 0.2, '#1e6fd9'), box(0.17, 0.16, -0.02, 0.08, 0.28, 0.2, '#1e6fd9'),
      box(0, 0.46, 0.04, 0.24, 0.24, 0.24, '#e0352b'), box(0, 0.5, 0.2, 0.1, 0.12, 0.1, '#f2c230'),
      box(0, 0.14, -0.2, 0.14, 0.08, 0.22, '#1e6fd9'), ...eyes(0.07, 0.58, 0.165)] },
    horse: { neck: [0.6, 0.22, 0.42], head: [1.12, 0.52], boxes: [
      ...legs('#8a5a2b', 0.13, 0.28, 0.4, 0.11), box(0, 0.4, -0.04, 0.4, 0.34, 0.74, '#9c6b35'), box(0, 0.62, 0.34, 0.2, 0.38, 0.22, '#9c6b35'),
      box(0, 0.9, 0.46, 0.24, 0.22, 0.38, '#9c6b35'), box(-0.08, 1.12, 0.34, 0.06, 0.12, 0.06, '#8a5a2b'), box(0.08, 1.12, 0.34, 0.06, 0.12, 0.06, '#8a5a2b'),
      box(0, 0.74, 0.21, 0.08, 0.4, 0.08, '#3b2616'), box(0, 0.34, -0.45, 0.12, 0.38, 0.1, '#3b2616'), ...eyes(0.09, 1.02, 0.655)] },
    frog: { neck: [0.18, 0.3, 0.2], head: [0.38, 0.14], boxes: [
      ...legs('#b8642c', 0.19, 0.14, 0.08, 0.14), box(0, 0.06, 0, 0.42, 0.2, 0.44, '#d07a3a'), box(0, 0.07, 0.04, 0.44, 0.08, 0.38, '#e8c9a0'),
      box(-0.12, 0.26, 0.14, 0.12, 0.12, 0.12, '#d07a3a'), box(0.12, 0.26, 0.14, 0.12, 0.12, 0.12, '#d07a3a'), ...eyes(0.12, 0.29, 0.205)] },
    camel: { neck: [0.86, 0.22, 0.56], head: [1.32, 0.66], boxes: [
      ...legs('#b8894a', 0.15, 0.3, 0.55, 0.11), box(0, 0.55, -0.02, 0.46, 0.34, 0.78, '#d2a35f'), box(0, 0.89, -0.08, 0.3, 0.22, 0.32, '#c99a55'),
      box(0, 0.66, 0.46, 0.18, 0.5, 0.18, '#d2a35f'), box(0, 1.08, 0.58, 0.24, 0.24, 0.36, '#d2a35f'),
      box(-0.1, 1.3, 0.46, 0.06, 0.08, 0.06, '#b8894a'), box(0.1, 1.3, 0.46, 0.06, 0.08, 0.06, '#b8894a'),
      box(0, 0.44, -0.45, 0.07, 0.36, 0.07, '#b8894a'), ...eyes(0.09, 1.2, 0.765)] },
    llama: { neck: [0.74, 0.26, 0.34], head: [1.16, 0.34], boxes: [
      ...legs('#d8c7a4', 0.13, 0.22, 0.34, 0.12), box(0, 0.34, -0.04, 0.42, 0.34, 0.62, '#e6d6b3'), box(0, 0.6, 0.26, 0.26, 0.56, 0.22, '#e6d6b3'),
      box(0, 0.88, 0.44, 0.18, 0.14, 0.16, '#cbb78f'), box(-0.09, 1.16, 0.26, 0.07, 0.18, 0.07, '#d8c7a4'), box(0.09, 1.16, 0.26, 0.07, 0.18, 0.07, '#d8c7a4'),
      ...eyes(0.09, 1.02, 0.375)] },
    turtle: { neck: [0.16, 0.2, 0.34], head: [0.34, 0.4], boxes: [
      ...legs('#3f8f4f', 0.27, 0.2, 0.08, 0.14), box(0, 0.06, -0.02, 0.5, 0.14, 0.58, '#2f6b3a'), box(0, 0.2, -0.02, 0.36, 0.09, 0.42, '#4d8a46'),
      box(0, 0.08, 0.37, 0.22, 0.2, 0.2, '#57a866'), ...eyes(0.08, 0.19, 0.475)] },
    armadillo: { neck: [0.22, 0.24, 0.26], head: [0.4, 0.34], boxes: [
      ...legs('#a0685c', 0.13, 0.14, 0.1), box(0, 0.08, -0.02, 0.4, 0.28, 0.44, '#8b5f55'), box(0, 0.36, -0.02, 0.32, 0.08, 0.34, '#a8786a'),
      box(0, 0.12, 0.3, 0.22, 0.2, 0.22, '#c4978a'), box(-0.08, 0.3, 0.26, 0.07, 0.14, 0.05, '#a0685c'), box(0.08, 0.3, 0.26, 0.07, 0.14, 0.05, '#a0685c'),
      box(0, 0.12, -0.32, 0.08, 0.1, 0.18, '#a0685c'), ...eyes(0.07, 0.23, 0.415)] },
  };

  // Each model is drawn in one coat; another variant swaps those colors: [the coat color in the model, its replacement].
  const COATS = {
    rabbit: { from: ['#c9a57c', '#a98762'], white: ['#f4f4f2', '#d8d8d4'], black: ['#3a3a3c', '#242426'], white_splotched: ['#e8e4dc', '#3a3a3c'], gold: ['#f0d98a', '#d1b765'], salt_and_pepper: ['#8d8880', '#6c675f'], brown: ['#9c7650', '#7c5b3c'] },
    cat: { from: ['#e8953a', '#c46f1f'], black: ['#3a3a3c', '#242426'], all_black: ['#2c2c2e', '#1d1d1f'], white: ['#f4f4f2', '#d8d8d4'], siamese: ['#e9dcc3', '#5b4332'], british_shorthair: ['#b9bcc2', '#8f939b'], persian: ['#f0d9b0', '#d1b483'], ragdoll: ['#ece5d8', '#7b6656'], tabby: ['#8a7458', '#4f4030'], calico: ['#f0ede6', '#d9822b'], jellie: ['#a7a9ae', '#f0f0ee'] },
    fox: { from: ['#e3691e', '#b84f10'], snow: ['#eef1f4', '#b9c2cc'] },
    parrot: { from: ['#e0352b', '#1e6fd9'], blue: ['#1e6fd9', '#0b3f8a'], green: ['#4cab3c', '#2f7a26'], cyan: ['#2fb6c9', '#1c7f8e'], gray: ['#b4b7bd', '#777b83'] },
    horse: { from: ['#9c6b35', '#8a5a2b'], white: ['#ece9e2', '#d5d1c8'], creamy: ['#c99a55', '#ae8142'], chestnut: ['#a8582c', '#8c4520'], brown: ['#7a4a26', '#63391b'], black: ['#35302d', '#24201e'], gray: ['#8d8d90', '#737376'], dark_brown: ['#4a2f1c', '#382212'] },
    llama: { from: ['#e6d6b3', '#d8c7a4'], white: ['#ecece8', '#dcdcd6'], brown: ['#8a6440', '#735233'], gray: ['#9a9a9e', '#838388'] },
    frog: { from: ['#d07a3a', '#b8642c'], cold: ['#7a9a4a', '#617c39'], warm: ['#d9d4c8', '#bbb5a6'] },
    wolf: { from: ['#c7c7cc', '#d1d1d6'], black: ['#3a3a3c', '#48484a'], ashen: ['#d8dce2', '#e4e7ec'], chestnut: ['#a97e5f', '#b98d6d'], rusty: ['#b4643a', '#c27248'], snowy: ['#f1f3f5', '#fafbfc'], spotted: ['#c99a62', '#d6a970'], striped: ['#b9a077', '#c6ae86'], woods: ['#8a6b4c', '#997a5a'] },
  };

  function coated(species, variant, boxes) {
    const coat = COATS[species], next = coat?.[String(variant || '').split(':')[0]];
    if (!next) return boxes;
    return boxes.map(b => { const i = coat.from.indexOf(b[6]); return i < 0 ? b : [...b.slice(0, 6), next[i]]; });
  }

  function accessory(kind, model) {
    const [ny, nw, nz] = model.neck, [hy, hz] = model.head;
    if (kind === 'collar') return [box(0, ny - 0.04, nz - 0.1, nw + 0.2, 0.07, 0.22, '#d70015')];
    if (kind === 'bow') return [box(-0.09, hy + 0.02, hz, 0.12, 0.1, 0.08, '#0a6cff'), box(0.09, hy + 0.02, hz, 0.12, 0.1, 0.08, '#0a6cff'), box(0, hy + 0.04, hz, 0.06, 0.06, 0.09, '#0646a8')];
    if (kind === 'hat') return [box(0, hy, hz, 0.22, 0.09, 0.22, '#ffcc00'), box(0, hy + 0.09, hz, 0.15, 0.09, 0.15, '#ff375f'), box(0, hy + 0.18, hz, 0.07, 0.09, 0.07, '#ffcc00')];
    return [];
  }

  /**
   * Moves the body parts for one moment of an animation. Parts are told apart by where they sit on the
   * model: legs stand on the ground, the head is in front above the neck, the tail hangs out behind.
   * anim: { name, t } with t in seconds. t stays 0 for people who asked for less motion, leaving a still pose.
   */
  function animate(species, model, parts, anim) {
    const { name = 'idle', t = 0 } = anim || {}, moving = t > 0;
    const neck = model.neck[0], legH = Math.max(...model.boxes.filter(b => b[1] === 0).map(b => b[4]));
    const wave = (speed, phase = 0) => moving ? Math.sin(t * speed + phase) : 0;
    const blink = moving && t % 4 < 0.14;
    return parts.map(part => {
      let [x, y, z, w, h, d, c] = part;
      const cx = x + w / 2, cy = y + h / 2, cz = z + d / 2;
      const leg = y === 0, head = !leg && cy >= neck - 0.03 && cz > 0.02, tail = !leg && !head && cz < -0.15;
      const ear = head && cy > model.head[0] - 0.05, eye = c === '#1d1d1f' && d === 0.02;
      const wing = species === 'parrot' && !leg && Math.abs(cx) > 0.12 && !head;
      const front = cz > 0, side = cx < 0 ? -1 : 1;
      const raise = up => { y = Math.max(0, y + up); };
      // Always a little alive: breathing, a tail that sways, a blink.
      if (!leg && !head && !tail) h *= 1 + 0.03 * wave(2.2);
      if (tail) x += 0.03 * wave(2);
      if (ear && moving && t % 5 < 0.25) h *= 0.75;
      if (eye && (blink || name === 'sleep')) { y += h / 2; h = 0.015; }

      if (name === 'walk') {
        const step = wave(11, (side > 0) === front ? 0 : Math.PI);
        if (leg) { raise(Math.max(0, step) * legH * 0.45); z += step * 0.06; }
        if (head) raise(0.02 * wave(22));
        if (tail) x += 0.04 * wave(11);
      } else if (name === 'sit') {
        // Hindquarters down, front stays up. A short animal sits up on them instead.
        if (legH < 0.15) { if (head) raise(0.1); if (leg && front) raise(0.07); if (!leg && !head && !tail && !front) raise(-legH / 2); }
        // A tall one folds its legs, the hind ones most; head and body come down together.
        else if (leg) h *= front ? 0.6 : 0.3;
        else raise(tail ? -legH * 0.7 : -legH * 0.4);
      } else if (name === 'sleep') {
        if (leg) { h = Math.min(h, 0.05); z += front ? 0.06 : -0.03; }
        else { raise(-legH * 0.85); if (head) raise(-Math.min(0.14, neck * 0.4)); if (!head) h *= 1 + 0.05 * wave(1.4); }
        if (ear) h *= 0.6;
      } else if (name === 'eat') {
        if (head) { raise(-(neck - 0.08) * (0.7 + 0.3 * Math.abs(wave(7)))); z += 0.07; }
      } else if (name === 'dig') {
        if (head) { raise(-(neck - 0.1)); z += 0.06; }
        if (leg && front) { z += 0.09 * wave(18, side > 0 ? 0 : Math.PI); raise(Math.max(0, wave(18, side)) * 0.07); }
        if (tail) raise(0.05);
      } else if (name === 'groom') {
        if (head) { x += 0.09; raise(-neck * 0.25 - 0.05 * Math.abs(wave(9))); }
        if (leg && front && side > 0) { raise(legH * 0.5 + 0.03 * wave(9)); z += 0.06; }
      } else if (name === 'thump') {
        if (leg && !front && side > 0 && (!moving || t % 1.4 < 0.5)) raise(0.11 * Math.abs(wave(25)));
        if (ear) h *= 1.3;
      } else if (name === 'alert') {
        if (ear) h *= 1.35;
        if (head) raise(0.06);
      } else if (name === 'look') {
        if (head) x += 0.09 * wave(1.6);
      } else if (name === 'call') {
        if (head) { raise(0.09 + 0.02 * wave(14)); z -= 0.04; }
        if (!leg && !head && !tail) h *= 1 + 0.12 * Math.max(0, wave(8));
      } else if (name === 'love') {
        if (head) { raise(-0.04 + 0.02 * wave(5)); x += 0.05 * wave(5); }
        if (tail) x += 0.12 * wave(14);
        if (eye) { y += h / 3; h *= 0.35; }
      } else if (name === 'bow') {
        if (leg && front) { h *= 0.45; z += 0.08; }
        else if (head) raise(-legH * 0.6);
        else if (!leg) raise(front ? -legH * 0.45 : 0.02);
        if (tail) { raise(0.08); x += 0.1 * wave(12); }
      } else if (name === 'hop') {
        if (leg) raise(0.05 * Math.abs(wave(6)));
        if (ear) { z -= 0.05 * Math.abs(wave(6)); h *= 0.85; }
      } else if (name === 'shake') {
        if (!leg) x += 0.06 * wave(42);
        if (ear) x += 0.05 * wave(42, 1.5);
      }
      if (wing && ['walk', 'hop', 'call', 'love', 'shake'].includes(name)) { x += side * 0.07 * Math.abs(wave(16)); raise(0.1 * Math.abs(wave(16))); }
      return [x, y, z, w, h, d, c];
    });
  }

  /** Turns a box a quarter at a time about the point (cx, cz). */
  function rotate([x, y, z, w, h, d, c], turns, cx, cz) {
    let a = x - cx, b = z - cz, wide = w, deep = d;
    for (let i = 0; i < turns; i++) [a, b, wide, deep] = [-b - deep, a, deep, wide];
    return [a + cx, y, b + cz, wide, h, deep, c];
  }

  function paint(ctx, [x, y, z, w, h, d, color], scale, ox, oy) {
    const point = (px, py, pz) => [ox + (px - pz) * scale, oy + (px + pz) * scale / 2 - py * scale];
    const face = (points, fill) => {
      ctx.beginPath();
      points.forEach(([px, py], i) => i ? ctx.lineTo(px, py) : ctx.moveTo(px, py));
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = fill; // hides the hairline gaps between neighbours
      ctx.lineWidth = 0.6;
      ctx.stroke();
    };
    face([point(x, y + h, z), point(x + w, y + h, z), point(x + w, y + h, z + d), point(x, y + h, z + d)], shade(color, 1.12));
    face([point(x, y + h, z + d), point(x + w, y + h, z + d), point(x + w, y, z + d), point(x, y, z + d)], shade(color, 0.82));
    face([point(x + w, y + h, z), point(x + w, y + h, z + d), point(x + w, y, z + d), point(x + w, y, z)], shade(color, 0.64));
  }

  /** The room's boxes, in grid units. A heavy roof is left off so the inside can be seen. */
  function blocks(room) {
    if (!room) {
      return Array.from({ length: SIZE * SIZE }, (_, i) => ({ x: i % SIZE, y: 0, z: Math.floor(i / SIZE), h: 1, color: (i % SIZE + Math.floor(i / SIZE)) % 2 ? '#6fae4a' : '#66a343', small: false }));
    }
    const all = [], count = Array(LAYERS).fill(0);
    room.cells.forEach((cell, i) => {
      if (!cell) return;
      const entry = room.palette[cell - 1], y = Math.floor(i / (SIZE * SIZE));
      count[y]++;
      all.push({ x: i % SIZE, y, z: Math.floor(i / SIZE) % SIZE, h: entry.h, color: entry.c, small: !!entry.s, name: entry.n });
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

  /** scene: { room, turns, pet: {species, accessory, scale, x, y, z, facing} | null, extras: [boxes] } */
  function render(canvas, scene) {
    const ratio = Math.min(2, window.devicePixelRatio || 1), width = canvas.clientWidth, height = canvas.clientHeight;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const turns = scene.turns || 0, mid = SIZE / 2;
    // The viewer can lower the ceiling to see into a tall or roofed space.
    const view = canvas.view = { turns };
    const list = blocks(scene.room).filter(b => b.y <= (scene.ceiling ?? LAYERS));
    const top = Math.max(2, ...list.map(b => b.y + 1));
    const scale = Math.min(width / (SIZE * 2 + 1), height / (SIZE + top + 1));
    const ox = width / 2, oy = (height - (SIZE + top) * scale) / 2 + top * scale;
    Object.assign(view, { ox, oy, scale });

    const floor = [], things = [];
    for (const b of list) {
      const inset = b.small ? 0.3 : 0;
      const [x, y, z, w, h, d, c] = rotate([b.x + inset, b.y, b.z + inset, 1 - inset * 2, b.h, 1 - inset * 2, b.color], turns, mid, mid);
      // Walls on the two near sides are cut away so they never hide the pet.
      const near = y >= 2 && (x + w > SIZE - 2 || z + d > SIZE - 2);
      const item = { boxes: [[x, y, z, w, h, d, c]], key: (x + w / 2) + (z + d / 2), y, alpha: /glass/.test(b.name || '') ? 0.45 : 1 };
      if (!near) (b.y === 0 ? floor : things).push(item);
    }

    const pet = scene.pet;
    if (pet) {
      const model = MODELS[pet.species] || MODELS.rabbit, size = pet.scale || 1;
      const [px, , pz] = rotate([pet.x, 0, pet.z, 0, 0, 0, ''], turns, mid, mid);
      const facing = ((pet.facing || 0) + turns) % 4;
      const parts = animate(pet.species, model, [...coated(pet.species, pet.variant, model.boxes), ...accessory(pet.accessory, model)], pet.anim)
        .map(part => rotate(part, facing, 0, 0))
        .map(([x, y, z, w, h, d, c]) => [px + x * size, pet.y + y * size, pz + z * size, w * size, h * size, d * size, c])
        .sort((a, b) => (a[0] + a[3] / 2 + a[2] + a[5] / 2 + a[1] + a[4] / 2) - (b[0] + b[3] / 2 + b[2] + b[5] / 2 + b[1] + b[4] / 2));
      things.push({ boxes: parts, key: px + pz + 0.01, y: Math.floor(pet.y), alpha: 1 });
    }
    for (const extra of scene.extras || []) things.push({ boxes: [extra], key: extra[0] + extra[3] / 2 + extra[2] + extra[5] / 2 + 0.02, y: extra[1], alpha: 0.85 });

    const order = (a, b) => a.key - b.key || a.y - b.y;
    for (const item of [...floor.sort(order), ...things.sort(order)]) {
      ctx.globalAlpha = item.alpha;
      for (const part of item.boxes) paint(ctx, part, scale, ox, oy);
    }
    ctx.globalAlpha = 1;
    const [sx, , sz] = pet ? rotate([pet.x, 0, pet.z, 0, 0, 0, ''], turns, mid, mid) : [mid, 0, mid];
    return { x: ox + (sx - sz) * scale, y: oy + (sx + sz) * scale / 2 - (pet ? pet.y + 0.5 : 1) * scale, scale };
  }

  /** How near the viewer a spot is, for the current turn of the room. */
  function depth(spot, turns) {
    const [x, , z] = rotate([spot.x + 0.5, 0, spot.z + 0.5, 0, 0, 0, ''], turns, SIZE / 2, SIZE / 2);
    return x + z;
  }

  /** The top of every block whose name passes the test, e.g. a bed to curl up on. */
  const find = (room, test) => blocks(room).filter(b => b.name && test(b)).map(b => ({ x: b.x, z: b.z, y: b.y + b.h }));

  /** Which floor square a point on the canvas is over, or null. */
  function cellAt(canvas, sx, sy) {
    const view = canvas.view;
    if (!view?.scale) return null;
    const u = (sx - view.ox) / view.scale, v = (sy - view.oy) / view.scale + 1; // the top of the floor is one up
    const [x, , z] = rotate([v + u / 2, 0, v - u / 2, 0, 0, 0, ''], (4 - view.turns) % 4, SIZE / 2, SIZE / 2);
    return x >= 0 && x < SIZE && z >= 0 && z < SIZE ? { x: Math.floor(x), z: Math.floor(z) } : null;
  }

  // What an item looks like in the inventory: a few boxes in a one-block space.
  const ICONS = {
    water: [[.2,0,.2,.6,.6,.6,'#9aa4ad'],[.26,.6,.26,.48,.06,.48,'#3f8fe0']],
    brush: [[.15,.25,.35,.7,.18,.3,'#8a5a35'],[.2,.05,.38,.6,.2,.24,'#e8d9a8']],
    carrot: [[.3,0,.3,.4,.6,.4,'#e8862a'],[.38,.6,.38,.24,.3,.24,'#4f9a3a']],
    food: [[.2,0,.2,.6,.35,.6,'#b07b45'],[.32,.35,.32,.36,.2,.36,'#d9a66a']],
    diamond: [[.3,.15,.3,.4,.4,.4,'#5fd8d0']],
    ball: [[.25,.05,.25,.5,.5,.5,'#5ab552']],
    rope: [[.1,.15,.4,.8,.14,.14,'#d8d2c0'],[.1,.15,.4,.14,.14,.45,'#d8d2c0']],
    bed: [[.05,0,.2,.9,.3,.6,'#b02e26'],[.65,.3,.22,.28,.12,.56,'#f2f2f2']],
    post: [[.38,0,.38,.24,.9,.24,'#aa8a55']],
    lamp: [[.3,0,.3,.4,.45,.4,'#f4b942'],[.34,.45,.34,.32,.12,.32,'#4a4f57']],
    collar: [[.15,.2,.15,.7,.14,.7,'#c0392b']],
    bow: [[.1,.25,.35,.34,.3,.3,'#2f6fd0'],[.56,.25,.35,.34,.3,.3,'#2f6fd0']],
    hat: [[.22,0,.22,.56,.2,.56,'#f2c531'],[.34,.2,.34,.32,.3,.32,'#f2c531'],[.43,.5,.43,.14,.2,.14,'#e0559a']],
  };

  function icon(name, size = 44) {
    const canvas = document.createElement('canvas'), ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = canvas.height = size * ratio;
    canvas.style.width = canvas.style.height = size + 'px';
    canvas.setAttribute('aria-hidden', 'true');
    const ctx = canvas.getContext('2d'), scale = size / 2.3;
    ctx.scale(ratio, ratio);
    const boxes = [...(ICONS[name] || ICONS.food)].sort((a, b) => a[1] - b[1] || (a[0] + a[2]) - (b[0] + b[2]));
    for (const box of boxes) paint(ctx, box, scale, size / 2, size * 0.42);
    return canvas;
  }

  window.petDraw = { render, walkable, depth, find, cellAt, icon };
})();
