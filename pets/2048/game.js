/* Craft 2048: the original 2048 rules (engine/) with our own items, input, drawing and saving. */
(() => {
  'use strict';
  const URL_ = 'https://fam-api.xgold.tech/family/pets/game/2048';
  const $ = id => document.getElementById(id);
  const node = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };

  // ---- The items: Faithful 64x textures (assets/faithful) -------------------------------------
  const ITEMS = [
    // name, tile tint, texture
    ['Stick', '#efe6d8', 'item/stick'], ['Planks', '#ecd9b4', 'block/oak_planks'], ['Wood Log', '#e2cdb0', 'block/oak_log'],
    ['Cobblestone', '#dcdcdc', 'block/cobblestone'], ['Coal', '#cfcfd2', 'item/coal'], ['Copper', '#f6d3c0', 'item/copper_ingot'],
    ['Iron', '#e9ebee', 'item/iron_ingot'], ['Gold', '#fbeeb0', 'item/gold_ingot'], ['Redstone', '#f8cccc', 'item/redstone'],
    ['Emerald', '#cdf0d6', 'item/emerald'], ['Diamond', '#cdf1f2', 'item/diamond'], ['Netherite', '#d9d0d3', 'item/netherite_ingot'],
    ['Nether Star', '#e7dcfa', 'item/nether_star'],
  ];
  // The original game's colours, 2 to 2048, then everything above.
  const CLASSIC = ['#eee4da', '#ede0c8', '#f2b179', '#f59563', '#f67c5f', '#f65e3b', '#edcf72', '#edcc61', '#edc850', '#edc53f', '#edc22e', '#3c3a32'];
  const SKIN = 'craft2048:skin'; // a choice for this device
  let classic = false;
  try { classic = localStorage.getItem(SKIN) === 'classic'; } catch { /* private browsing: Minecraft it is */ }
  const item = value => ITEMS[Math.min(ITEMS.length, Math.log2(value)) - 1];
  function sprite([, , texture]) {
    const img = node('img');
    img.src = `/assets/faithful/${texture}.png`;
    img.alt = '';
    img.draggable = false;
    return img;
  }

  // ---- Saving: this device always, and the account when signed in ------------------------------
  const session = () => { try { return JSON.parse(localStorage.getItem('family-session')); } catch { return null; } };
  const who = () => { const s = session(); return s?.token && s.name === window.familyAccount.current?.name ? s.name : null; };
  const empty = () => ({ best: 0, state: null, at: 0, synced: false, unpaid: [] });
  let owner = null, save = empty(), ready = false, timer = 0, manager = null;
  const key = () => 'craft2048:' + (owner || 'guest');
  const read = () => { try { return { ...empty(), ...JSON.parse(localStorage.getItem(key())) }; } catch { return empty(); } };
  const write = () => { try { localStorage.setItem(key(), JSON.stringify(save)); } catch { /* private browsing: the account copy remains */ } };
  const note = text => { $('save').textContent = text; };

  class Storage {
    getBestScore() { return save.best; }
    setBestScore(score) { save.best = score; write(); }
    getGameState() { return save.state && structuredClone(save.state); }
    setGameState(state) { save.state = state; write(); }
    clearGameState() { save.state = null; write(); }
  }

  async function call(body, path = '') {
    const r = await fetch(URL_ + path, {
      method: body ? 'POST' : 'GET', credentials: 'omit', cache: 'no-store', keepalive: true, signal: AbortSignal.timeout(10000),
      headers: { 'X-Family-Session': session().token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body && JSON.stringify(body),
    });
    if (!r.ok) throw Object.assign(Error('save failed'), { status: r.status });
    return r.json();
  }
  // Take the account's copy.
  function adopt(remote) {
    save = { best: Math.max(save.best, remote.best), state: remote.state, at: remote.at, synced: true, unpaid: save.unpaid };
    write();
    redraw();
  }
  async function sync() {
    clearTimeout(timer);
    const name = owner;
    if (!name || who() !== name) return;
    try {
      if (!save.synced) {
        const remote = await call();
        if (owner !== name) return;
        // A device that has never synced must not overwrite what the account already holds.
        if (remote.at) adopt(remote); else save.synced = true;
      }
      const sent = save.at, remote = await call({ best: save.best, state: save.state, at: sent });
      if (owner !== name) return;
      if (remote.at > save.at) adopt(remote); // played somewhere else since
      else if (remote.best > save.best) { save.best = remote.best; write(); redraw(); }
      note(save.at === sent ? 'Saved to your account.' : 'Saving…');
      await pay(name);
    } catch (e) {
      note(e.status === 401 ? 'Sign in again to save to your account.' : 'Saved on this device. Your account will catch up.');
    }
  }
  // Finished games wait here until the server has seen them.
  async function pay(name) {
    while (owner === name && save.unpaid.length) {
      const run = save.unpaid[0];
      let text;
      try {
        const r = await call(run, '/finish');
        if (!r.already) text = r.coins ? `+${r.coins} coins. ${r.paid} of ${r.limit} paid games today.` : r.paid >= r.limit ? `${r.limit} games already paid today.` : '';
      } catch (e) {
        if (![400, 403, 404].includes(e.status)) return; // try again with the next save
        if (e.status !== 400) text = 'Coins need a pet. Set yours up in Family Pets first.';
      }
      if (owner !== name) return;
      if (text) $('coins').textContent = text;
      save.unpaid = save.unpaid.filter(g => g.seed !== run.seed);
      write();
    }
  }
  function finished(run) {
    if (!owner || !run?.moves || save.unpaid.some(g => g.seed === run.seed)) return;
    save.unpaid = [...save.unpaid, { ...run }].slice(-5);
  }
  const later = () => { clearTimeout(timer); if (owner) { note('Saving…'); timer = setTimeout(sync, 800); } };

  async function start() {
    try { await window.familyAccount.ready; } catch { /* the sign-in dialog reports this itself */ }
    // The account script can announce the same person again; reloading then would replace a finished game.
    if (manager && who() === owner) return;
    ready = false;
    owner = who();
    save = read();
    $('signin').hidden = !!owner;
    note(owner ? 'Loading your game…' : 'Saved on this device.');
    if (!manager) manager = new GameManager(4, Input, Actuator, Storage); else redraw();
    if (owner) await sync();
    ready = true;
  }

  // ---- Drawing and input ------------------------------------------------------------------------
  class Actuator {
    actuate(grid, meta) {
      const tiles = [], labels = [];
      const add = (tile, cls) => {
        const info = item(tile.value), n = node('div', undefined, 'tile ' + cls), from = tile.previousPosition || tile;
        const place = p => { n.style.setProperty('--x', p.x); n.style.setProperty('--y', p.y); };
        place(from);
        if (classic) {
          n.style.setProperty('--tint', CLASSIC[Math.min(CLASSIC.length, Math.log2(tile.value)) - 1]);
          if (tile.value > 4) n.classList.add('bright');
          if (tile.value > 1000) n.classList.add('long');
          n.append(node('b', tile.value));
        } else {
          n.style.setProperty('--tint', info[1]);
          n.append(sprite(info), node('b', tile.value), node('small', info[0]));
        }
        if (tile.mergedFrom) tile.mergedFrom.forEach(m => add(m, ''));
        tiles.push(n);
        if (tile.previousPosition) requestAnimationFrame(() => requestAnimationFrame(() => place(tile)));
      };
      grid.cells.forEach(column => column.forEach(t => t && add(t, t.mergedFrom ? 'merged' : t.previousPosition ? '' : 'new')));
      for (let y = 0; y < 4; y++) labels.push(grid.cells.map(column => column[y] ? (classic ? column[y].value : item(column[y].value)[0]) : 'empty').join(', '));
      board.querySelectorAll('.tile').forEach(n => n.remove());
      board.append(...tiles);
      $('score').textContent = meta.score;
      $('best').textContent = meta.bestScore;
      $('said').textContent = `Score ${meta.score}. Rows: ${labels.join('; ')}.`;
      $('over').hidden = !meta.terminated;
      $('over-title').textContent = meta.over ? 'No moves left.' : classic ? 'You win.' : 'Diamond.';
      $('keep').hidden = meta.over;
    }
    continueGame() { $('over').hidden = true; }
  }

  let emit = () => {};
  class Input {
    constructor() { this.events = {}; emit = (name, data) => this.events[name]?.(data); }
    on(name, fn) { this.events[name] = fn; }
  }
  // Every change the player makes is stamped, then sent.
  function act(name, data) {
    if (!ready) return;
    const before = JSON.stringify(save.state), was = manager.run && { ...manager.run };
    emit(name, data);
    // A game ends when no moves are left, or when a new one is started over it.
    if (name === 'restart') finished(was);
    else if (manager.over) finished(manager.run);
    if (name === 'keepPlaying') manager.actuate();
    if (JSON.stringify(save.state) === before) return;
    save.at = Date.now(); write(); later();
  }
  // The original picks new tiles with Math.random. Here they come from the game's seed, and the moves are
  // kept, so the server can play the game again before paying for it. Keep in step with pets.js.
  function chance(seed, n) {
    let t = (seed + Math.imul(n + 1, 0x6D2B79F5)) >>> 0;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
  const { setup, move, serialize, addRandomTile } = GameManager.prototype;
  Object.assign(GameManager.prototype, {
    setup() {
      const saved = this.storageManager.getGameState();
      // A game saved before this has no seed, and pays nothing.
      this.run = saved ? saved.run || null : { seed: crypto.getRandomValues(new Uint32Array(1))[0], moves: '' };
      this.direction = null;
      setup.call(this);
    },
    move(direction) { this.direction = direction; move.call(this, direction); this.direction = null; },
    serialize() { return { ...serialize.call(this), ...(this.run && { run: { ...this.run } }) }; },
    addRandomTile() {
      if (!this.run) return addRandomTile.call(this);
      if (!this.grid.cellsAvailable()) return;
      let n;
      if (this.direction === null) n = 16 - this.grid.availableCells().length;
      else { this.run.moves += this.direction; n = this.run.moves.length + 1; }
      const value = chance(this.run.seed, 2 * n) < 0.9 ? 2 : 4, free = this.grid.availableCells();
      this.grid.insertTile(new Tile(free[Math.floor(chance(this.run.seed, 2 * n + 1) * free.length)], value));
    },
  });
  function redraw() { if (!manager) return; $('over').hidden = true; manager.setup(); }

  const board = $('board');
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    const cell = node('div', undefined, 'cell');
    cell.style.setProperty('--x', x); cell.style.setProperty('--y', y);
    board.append(cell);
  }
  $('ladder').append(...ITEMS.map((info, i) => {
    const li = node('li');
    li.append(sprite(info), node('small', info[0]), node('small', 2 ** (i + 1)));
    return li;
  }));

  // Words and colours for the chosen skin. The board is the same game either way.
  function dress() {
    $('title').textContent = classic ? '2048.' : 'Craft 2048.';
    document.title = classic ? '2048' : 'Craft 2048';
    $('lead').textContent = classic ? 'Join the numbers to reach 2048.' : 'Match two items to craft the next one.';
    board.classList.toggle('classic', classic);
    $('ladder').hidden = classic;
    for (const b of $('skin').querySelectorAll('button')) b.setAttribute('aria-pressed', String((b.value === 'classic') === classic));
  }
  $('skin').addEventListener('click', e => {
    const value = e.target.closest('button')?.value;
    if (!value) return;
    classic = value === 'classic';
    try { localStorage.setItem(SKIN, value); } catch { /* lasts until the page closes */ }
    dress();
    manager?.actuate();
  });
  dress();

  const KEYS = { ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3, w: 0, d: 1, s: 2, a: 3, k: 0, l: 1, j: 2, h: 3 };
  addEventListener('keydown', e => {
    const direction = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (direction === undefined || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (document.querySelector('dialog[open]') || e.target.closest?.('input, select, textarea')) return;
    e.preventDefault();
    act('move', direction);
  });
  let from = null;
  board.addEventListener('pointerdown', e => { from = { x: e.clientX, y: e.clientY }; board.setPointerCapture(e.pointerId); });
  board.addEventListener('pointercancel', () => { from = null; });
  board.addEventListener('pointerup', e => {
    if (!from) return;
    const dx = e.clientX - from.x, dy = e.clientY - from.y;
    from = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) > 10) act('move', Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0));
  });
  $('new').addEventListener('click', () => act('restart'));
  $('again').addEventListener('click', () => act('restart'));
  $('keep').addEventListener('click', () => act('keepPlaying'));
  $('signin').addEventListener('click', () => window.familyAccount.show());
  addEventListener('family-account-change', start);
  addEventListener('visibilitychange', () => { if (ready && owner) sync(); });
  start();
})();
