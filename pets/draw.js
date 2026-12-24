/* Draws the pet's room and the pet in isometric view on a 2D canvas. Blocks are flat-colored boxes;
   no Minecraft textures. The room arrives as a 9×7×9 grid from the FamilyPets plugin. */
(() => {
  const SIZE = 9, LAYERS = 7;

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
  };

  function accessory(kind, model) {
    const [ny, nw, nz] = model.neck, [hy, hz] = model.head;
    if (kind === 'collar') return [box(0, ny - 0.04, nz - 0.1, nw + 0.2, 0.07, 0.22, '#d70015')];
    if (kind === 'bow') return [box(-0.09, hy + 0.02, hz, 0.12, 0.1, 0.08, '#0a6cff'), box(0.09, hy + 0.02, hz, 0.12, 0.1, 0.08, '#0a6cff'), box(0, hy + 0.04, hz, 0.06, 0.06, 0.09, '#0646a8')];
    if (kind === 'hat') return [box(0, hy, hz, 0.22, 0.09, 0.22, '#ffcc00'), box(0, hy + 0.09, hz, 0.15, 0.09, 0.15, '#ff375f'), box(0, hy + 0.18, hz, 0.07, 0.09, 0.07, '#ffcc00')];
    return [];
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
    const list = blocks(scene.room);
    const top = Math.max(2, ...list.map(b => b.y + 1));
    const scale = Math.min(width / (SIZE * 2 + 1), height / (SIZE + top + 1));
    const ox = width / 2, oy = (height - (SIZE + top) * scale) / 2 + top * scale;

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
      const parts = [...model.boxes, ...accessory(pet.accessory, model)]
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

  window.petDraw = { render, walkable };
})();
