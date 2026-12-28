/* Family Pets. The server owns every rule; this page shows the pet and asks for things to happen. */
(() => {
  'use strict';
  const BASE = 'https://fam-api.xgold.tech/family';
  const $ = id => document.getElementById(id);
  const node = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
  const words = id => id.startsWith('shop:') ? (state?.rules.shop[id.slice(5)]?.label || id.slice(5)) : id.replaceAll('_', ' ').replace(/^./, c => c.toUpperCase());
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let state = null, busy = false, seenCommand = null, timer = 0, built = '';
  // What is on the canvas: where the pet is, and any activity (bath or walk) taking over.
  let acting = 0; // which behavior the pet on screen has started
  let react = null; // a short animation answering something you just did
  let picked = null, drag = null, dragged = false, suds = 0, aim = null; // the inventory
  let ceiling = Number(localStorage.getItem('pets-ceiling')) || 5, turns = 0, spot = null, target = null, pause = 0, facing = 0, spots = [], mode = null, progress = 0, hearts = 0, center = null;

  // ---- Talking to the server ------------------------------------------------------------------
  const session = () => { try { return JSON.parse(localStorage.getItem('family-session')); } catch { return null; } };
  const signedIn = () => { const s = session(); return !!s?.token && s.name === window.familyAccount.current?.name; };
  async function api(path, body) {
    const r = await fetch(BASE + path, {
      method: body ? 'POST' : 'GET', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(15000),
      headers: { Accept: 'application/json', 'X-Family-Session': session().token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    let data;
    try { data = await r.json(); } catch { data = {}; }
    if (!r.ok) throw Object.assign(Error(data.error || 'Family Pets is temporarily unavailable.'), { status: r.status, missing: r.status === 404 && !data.error });
    return data;
  }
  // An amount of money: the coin, then the number.
  function money(amount) {
    const out = node('span', undefined, 'money'), coin = node('img', undefined, 'coin');
    coin.src = '/pets/coin.svg';
    coin.alt = 'coins';
    out.append(coin, ` ${amount}`);
    return out;
  }
  function say(text, error = false, earned = 0) {
    $('message').textContent = text;
    if (earned) $('message').append(' +', money(earned));
    $('message').classList.toggle('error', error);
  }

  async function load() {
    clearTimeout(timer);
    try { await window.familyAccount.ready; } catch { /* the sign-in dialog reports this itself */ }
    if (!signedIn()) return gate('Meet your pet.', 'Sign in with your family email and PIN.', 'signin');
    try {
      if (!busy) show(await api('/pets/me'));
    } catch (e) {
      if (e.status === 401) { localStorage.removeItem('family-session'); return gate('Meet your pet.', 'Sign in again to continue.', 'signin'); }
      // The website can be newer than the server it talks to.
      if (e.missing) return gate('Coming soon.', 'Family Pets is still being set up.');
      say(e.message, true);
    }
    const waiting = state?.command?.status === 'pending';
    clearTimeout(timer); // overlapping loads must leave one loop, not two
    timer = setTimeout(() => (document.hidden ? null : load()), waiting ? 1500 : 8000);
  }

  async function act(path, body, done) {
    if (busy) return null;
    busy = true;
    say('');
    try {
      const result = await api(path, body);
      show(result.state || result);
      if (done) done(result);
      return result;
    } catch (e) {
      say(e.message, true);
      return null;
    } finally {
      busy = false;
      load();
    }
  }

  // ---- Showing it -----------------------------------------------------------------------------
  function gate(title, text, action) {
    state = null; built = '';
    $('title').textContent = 'Family Pets';
    $('lead').textContent = 'A pet that lives in your Minecraft world.';
    $('game').hidden = $('setup').hidden = $('runaway').hidden = $('menu').hidden = $('hud').hidden = $('turn').hidden = $('care').hidden = $('room-notes').hidden = true;
    document.body.classList.remove('playing');
    $('gate-card').hidden = false;
    $('gate-title').textContent = title;
    $('gate-text').textContent = text;
    $('signin').hidden = action !== 'signin';
    $('link-mc').hidden = action !== 'link';
    say('');
  }

  function show(next) {
    const first = !state;
    state = next;
    if (next.status === 'closed') return gate('Coming soon.', 'Family Pets is being playtested.');
    if (next.status === 'unlinked') return gate('Link Minecraft first.', 'Add your Java or Bedrock account on the Minecraft page, under Join.', 'link');
    $('gate-card').hidden = true;
    $('game').hidden = next.status === 'new';
    $('menu').hidden = next.status === 'new';
    if (next.status === 'ok') $('purse').replaceChildren(money(next.coins));
    document.body.classList.toggle('playing', next.status === 'ok' && !next.away);
    route();
    const gone = next.status === 'ok' && !!next.away;
    $('runaway').hidden = !gone;
    if (gone) { $('menu').hidden = $('setup').hidden = true; return runaway(next); }
    if (next.status === 'new') return setup(next);
    if (next.status === 'waiting') return waiting(next);
    const { pet } = next;
    $('title').textContent = pet.name;
    // An older server sends no nature, behavior or bond; the page then shows what it always did.
    const kind = `${pet.adult ? '' : 'baby '}${next.rules.species[pet.species].label.toLowerCase()}`;
    const feeling = !state.away && pet.feeling ? `Feeling ${pet.feeling}.` : mood(pet);
    $('lead').textContent = pet.nature
      ? `Your ${pet.nature.primary} ${kind}, with a ${pet.nature.secondary} streak. ${feeling}`
      : `Your ${pet.personality} ${kind}. ${mood(pet)}`;
    $('doing').textContent = pet.doing ? `${pet.name} ${pet.doing.line}.` : '';
    $('side-name').textContent = pet.name;
    $('side-kind').textContent = `${next.rules.species[pet.species].label} · ${mood(pet)} · ${pet.careDays ?? 0} days cared for`;
    // Pages that need what only a newer server sends.
    for (const name of ['tricks', 'memories']) $('tab-' + name).hidden = !pet.tricks;
    if (pet.tricks) { tricks(pet); memories(pet); }
    $('habitat').textContent = pet.habitat ? `${next.rules.species[pet.species].label}s like ${pet.habitat}.` : '';
    $('stage').setAttribute('aria-label', `${pet.name} the ${pet.species} in ${next.room ? 'the room you built' : 'a patch of grass'}. ${mood(pet)} Tap or press Enter to pet.`);
    stats(pet);
    glance(pet);
    notes(next);
    // Rebuild the lists only when what they show changes, so focus stays put between refreshes.
    const key = JSON.stringify([next.barrel, next.coins, next.command?.status, pet.outfit, pet.wardrobe, next.serverOnline, next.away, !!next.home]);
    if (key !== built) { built = key; inventory(next); shop(next); closet(next); }
    pictures();
    spots = roomy(window.petDraw.walkable(next.room), next.room, pet.species);
    if (!spot || !spots.some(s => s.x + 0.5 === spot.x && s.z + 0.5 === spot.z) && !target) place();
    const command = next.command;
    if (command && command.id !== seenCommand && command.status !== 'pending') {
      if (!first && command.message) { say(command.message, command.status === 'failed'); if (command.type === 'feed' && command.status === 'done') { hearts = 40; react = { name: 'eat', until: Date.now() + 4000 }; } }
      seenCommand = command.id;
    }
    $('walk').disabled = !!next.away || !!mode;
  }

  // ---- Pages, like a classic pet site: one at a time, picked from the menu ----------------------
  const PAGES = ['room', 'stats', 'closet', 'shop-page', 'games', 'training', 'explore', 'diary', 'help'];
  function page() {
    const wanted = location.hash.slice(1);
    return state?.status === 'ok' && PAGES.includes(wanted) ? wanted : state?.status === 'waiting' && wanted === 'help' ? 'help' : 'room';
  }
  function route() {
    const open = page();
    for (const name of PAGES.filter(n => n !== 'help')) $('page-' + name).hidden = name !== open;
    $('setup').hidden = state?.status !== 'new' && open !== 'help';
    $('game').hidden = !state || state.status === 'new' || !!state.away || open === 'help';
    // What lies over and under the room belongs to the room alone.
    const room = open === 'room' && !state?.away, playing = room && state?.status === 'ok';
    $('turn').hidden = !room || state?.status === 'new';
    $('hud').hidden = $('care').hidden = $('room-notes').hidden = !playing;
    for (const link of $('menu').children) link.toggleAttribute('aria-current', false);
    const current = $('menu').querySelector(`[href="#${open}"]`);
    current?.setAttribute('aria-current', 'page');
  }
  // The pet's own picture, beside every page and in the closet.
  function pictures() {
    if (state?.status !== 'ok') return;
    window.petDraw.portrait($('portrait'), state.pet);
    window.petDraw.portrait($('mannequin'), state.pet);
  }

  const SLOT_NAMES = { head: 'Head', neck: 'Neck', body: 'Body', legs: 'Legs', feet: 'Feet', back: 'Back', held: 'Holding' };
  const named = id => id.startsWith('shop:') ? state.rules.shop[id.slice(5)]?.label || words(id) : words(id);
  function closet(next) {
    const { pet, wearables = {} } = next, focused = document.activeElement?.dataset?.slot;
    if (!pet.wearing) return $('closet').replaceChildren(node('p', 'Dressing up is on its way.', 'fine'));
    $('closet').replaceChildren(...Object.entries(SLOT_NAMES).map(([slot, label]) => {
      const wrap = node('label', label), select = node('select');
      select.dataset.slot = slot;
      select.append(new Option('Nothing', ''), ...Object.entries(wearables).filter(([, slots]) => slots.includes(slot)).map(([id]) => new Option(named(id), id)));
      select.value = pet.wearing[slot] || '';
      select.addEventListener('change', () => act('/pets/wear', { slot, item: select.value || null }));
      wrap.append(select);
      return wrap;
    }));
    if (focused) $('closet').querySelector(`[data-slot="${focused}"]`)?.focus();
  }
  // Puts something on, or takes it off if it is already there.
  const toggleWear = id => {
    const slot = state.wearables[id][0];
    return act('/pets/wear', { slot, item: state.pet.wearing[slot] === id ? null : id });
  };

  // Shown instead of the game until the pet is lured home.
  function runaway(next) {
    const { pet, away, home, rules, coins } = next, species = rules.species[pet.species];
    const food = words(species.favorite).toLowerCase(), days = rules.runawayDays || 7;
    $('title').textContent = `${pet.name} ran away!`;
    $('lead').textContent = 'Nothing is lost. You can bring them back.';
    $('runaway-reason').textContent = `Nobody fed, bathed, walked, played with or petted ${pet.name} for more than ${days} days, so they went off on their own. Your bond and their memories are still there.`;
    let where = `Search around x ${away.x}, z ${away.z}`;
    if (home) {
      // In Minecraft, north is toward lower z and east toward higher x.
      const dx = away.x - home.x, dz = away.z - home.z, far = Math.round(Math.hypot(dx, dz) / 25) * 25;
      const way = ['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast'][(Math.round(Math.atan2(dz, dx) / (Math.PI / 4)) + 8) % 8];
      where += `, about ${far} blocks ${way} of their home`;
    }
    $('runaway-where').textContent = where + '.';
    $('runaway-food').textContent = `Take ${food} with you. It is their favorite, and nothing else will do.`;
    $('runaway-offer').textContent = `When you find ${pet.name}, hold the ${food} and right-click them.`;
    const item = rules.shop['food:' + species.favorite], buy = $('runaway-buy');
    buy.hidden = !item;
    if (item) {
      buy.replaceChildren(`Send ${food} to the barrel · `, money(item.price));
      buy.disabled = coins < item.price || !next.serverOnline || !home || next.command?.status === 'pending';
    }
    built = ''; // the inventory is rebuilt when they are back
  }

  function mood(pet) {
    const s = pet.stats;
    if (state?.away) return 'Ran away.';
    if (s.hunger < 30) return 'Very hungry.';
    if (s.hygiene < 30) return 'Needs a bath.';
    if (s.happiness < 30) return 'Feeling lonely.';
    if (s.energy < 20) return 'Sleepy.';
    return s.happiness > 75 ? 'Delighted.' : 'Doing fine.';
  }

  // Label, value, and whether a low value is worth worrying about.
  function meters(pet) {
    const s = pet.stats, rows = [['Food', s.hunger, 1], ['Water', s.thirst, 1], ['Clean', s.hygiene, 1], ['Happy', s.happiness, 1], ['Energy', s.energy, 1],
      ['Exercise', s.exercise, 1], ['Company', s.social, 1], ['Bond', pet.friendship], ['Trust', pet.trust]];
    return rows.filter(row => row[1] !== undefined);
  }

  // The needs worth a glance without opening the stats.
  function glance(pet) {
    const rows = meters(pet).filter(([label]) => ['Food', 'Water', 'Clean', 'Happy'].includes(label));
    $('hud-stats').replaceChildren(...rows.flatMap(([label, value]) => {
      const meter = node('span', undefined, value < 30 ? 'meter low' : 'meter'), fill = node('i');
      fill.style.width = value + '%';
      meter.append(fill);
      meter.setAttribute('aria-label', `${value} of 100`);
      return [node('span', label), meter];
    }));
  }

  function stats(pet) {
    const list = $('stats'), rows = meters(pet);
    if (list.children.length !== rows.length) {
      list.replaceChildren();
      for (const [label] of rows) {
        const wrap = node('div'), dt = node('dt'), dd = node('dd'), meter = node('span', undefined, 'meter');
        dt.append(node('span', label), node('span'));
        meter.append(node('i'));
        meter.setAttribute('aria-hidden', 'true');
        dd.append(meter);
        wrap.append(dt, dd);
        list.append(wrap);
      }
    }
    rows.forEach(([, value, need], i) => {
      const wrap = list.children[i];
      wrap.querySelector('dt span:last-child').textContent = value;
      wrap.querySelector('.meter').classList.toggle('low', !!need && value < 30);
      wrap.querySelector('i').style.width = value + '%';
    });
  }

  function tricks(pet) {
    const reward = { treat: 'a treat', fuss: 'a fuss', play: 'a game' }[pet.reward];
    $('tricks-text').textContent = `${pet.toDiscover ? `Watch ${pet.name} to notice ${pet.toDiscover} more.` : `You have noticed everything ${pet.name} can do.`} After a success, ${reward} helps it stick.`;
    const key = JSON.stringify([pet.tricks, pet.stats.energy < 10, state.away]);
    if ($('tricks').dataset.key === key) return;
    $('tricks').dataset.key = key;
    const focused = document.activeElement?.dataset?.trick;
    $('tricks').replaceChildren(...pet.tricks.map(t => {
      const card = node('button', undefined, 'item'), meter = node('span', undefined, 'meter'), fill = node('i');
      card.type = 'button';
      card.dataset.trick = t.id;
      card.disabled = !!state.away;
      fill.style.width = t.proficiency + '%';
      meter.append(fill);
      card.append(node('small', t.mastered ? 'Mastered' : 'Learning', 'eyebrow'), node('strong', t.label), meter, node('small', `${t.proficiency}% · Tap to practice`));
      card.addEventListener('click', () => act('/pets/train', { trick: t.id, requestId: crypto.randomUUID() }, r => say(r.message)));
      return card;
    }));
    if (focused) $('tricks').querySelector(`[data-trick="${focused}"]`)?.focus();
  }

  function memories(pet) {
    const f = pet.favorites, lines = [];
    if (pet.usualFood) lines.push(`Eats ${words(pet.usualFood).toLowerCase()} most.`);
    if (f.disliked) lines.push(`Not keen on ${words(f.disliked).toLowerCase()}.`);
    if (f.toy) lines.push(`Likes the ${words('shop:' + f.toy).toLowerCase()} best.`);
    if (f.sleep) lines.push(`Likes to sleep ${f.sleep === 'beside you' ? f.sleep : 'on ' + f.sleep}.`);
    for (const r of pet.relations) lines.push(r.kind === 'pet' ? `Has met ${r.name}, the pet, ${r.met} ${r.met === 1 ? 'time' : 'times'}.` : r.affinity > 0 ? `Knows ${r.name}.` : `Is wary of ${r.name}.`);
    if (pet.collection.length) lines.push(`Collection: ${pet.collection.map(c => c.name).join(', ')}.`);
    for (const m of [...pet.milestones].reverse()) lines.push(`${pet.name} ${m.text}.`);
    $('memories').replaceChildren(...lines.map(line => node('li', line)));
  }

  function notes(next) {
    const note = $('stage-note'), { pet } = next;
    let text = '';
    if (next.away) text = `${pet.name} ran away. Search around x ${next.away.x}, z ${next.away.z} with ${words(next.rules.species[pet.species].favorite).toLowerCase()} in hand.`;
    else if (!next.home) text = `${pet.name} needs a home. Place your !pet barrel again.`;
    else if (!next.room) text = 'Visit your space in Minecraft once so it can appear here.';
    note.textContent = text;
    note.hidden = !text;
    $('barrel-line').textContent = !next.home || next.serverOnline ? '' : 'The Minecraft server is offline, so the barrel is out of reach. Water, play and walks still work.';
  }

  // ---- The inventory: what is in the barrel, plus the tap ------------------------------------
  function kindOf(id) {
    if (id === 'water') return 'water';
    if (id === 'brush' || id === 'shop:brush') return 'brush';
    if (id === 'shop:treat' || state.rules.species[state.pet.species].foods.includes(id)) return 'food';
    if (state.wearables?.[id] && state.wearables[id][0] !== 'held') return 'accessory';
    return id.startsWith('shop:') ? state.rules.shop[id.slice(5)]?.kind || 'other' : 'other';
  }
  const look = id => id.startsWith('shop:') ? state.rules.shop[id.slice(5)]?.material || id.slice(5) : id;

  function owned(next) {
    const items = next.barrel.map(i => ({ ...i }));
    if (next.pet.friendship !== undefined) items.unshift({ id: 'water', count: null });
    if (!next.rules.shop.brush) items.unshift({ id: 'brush', count: null }); // an older server needs no brush
    return items;
  }

  function blocked(item) {
    const kind = kindOf(item.id);
    if (state.away || mode || kind === 'other') return true;
    // Food and furniture come out of the barrel, so Minecraft has to be up.
    if (kind === 'food' || kind === 'furniture') return !state.serverOnline || !state.home || state.command?.status === 'pending' || (kind === 'furniture' && state.pet.friendship === undefined);
    return false;
  }

  function inventory(next) {
    const focused = document.activeElement?.dataset?.item, items = owned(next);
    if (!items.some(i => i.id === picked)) picked = null;
    $('items').replaceChildren(...items.map(item => {
      const slot = node('button', undefined, 'slot'), name = item.id === 'water' ? 'Water' : words(item.id);
      slot.type = 'button';
      slot.dataset.item = item.id;
      slot.disabled = blocked(item) && item.id !== 'diamond';
      slot.setAttribute('aria-pressed', picked === item.id);
      slot.append(window.petDraw.icon(look(item.id)), node('span', name), node('small', item.count === null ? 'Always' : `× ${item.count}`));
      slot.addEventListener('pointerdown', e => {
        if (blocked(item) || e.button > 0) return;
        drag = { id: item.id, x: e.clientX, y: e.clientY, ghost: null, last: null };
        dragged = false;
      });
      slot.addEventListener('click', () => {
        if (dragged) { dragged = false; return; }
        if (blocked(item)) return;
        picked = picked === item.id ? null : item.id;
        for (const other of $('items').children) other.setAttribute('aria-pressed', other.dataset.item === picked);
        chosen();
      });
      return slot;
    }));
    if (!items.length) $('items').append(node('p', 'Nothing in the barrel yet. Visit the shops.', 'fine'));
    if (focused) $('items').querySelector(`[data-item="${CSS.escape(focused)}"]`)?.focus();
    chosen();
  }

  // What the picked item can do without dragging.
  function chosen() {
    const kind = picked && kindOf(picked);
    $('use').hidden = !kind;
    for (const label of $('use').querySelectorAll('.cell')) label.hidden = kind !== 'furniture';
    $('use').querySelector('button').textContent = { water: 'Give water', food: 'Feed', brush: 'Scrub', toy: 'Play', accessory: 'Put on or take off', furniture: 'Place' }[kind] || 'Use';
    $('hint').hidden = !kind;
    $('hint').textContent = !kind ? ''
      : kind === 'furniture' ? 'Drag it onto the floor, or tap a square and press Place.'
      : kind === 'brush' ? `Drag the brush back and forth over ${state.pet.name}.` : `Drag it onto ${state.pet.name}.`;
  }

  const point = (x, y) => { const box = $('stage').getBoundingClientRect(); return { x: x - box.left, y: y - box.top, inside: x >= box.left && x <= box.right && y >= box.top && y <= box.bottom }; };
  const onPet = at => !!center && at.inside && Math.hypot(at.x - center.x, at.y - center.y) < Math.max(44, center.scale * 2.2);

  function give(id, cell) {
    const kind = kindOf(id);
    if (kind === 'food') return act('/pets/feed', { food: id }, () => say('Fetching it from the barrel…'));
    if (kind === 'water') return care('water');
    if (kind === 'toy') return care('play');
    if (kind === 'accessory') return toggleWear(id);
    if (kind === 'brush') return scrub(25);
    if (kind === 'furniture' && cell) return act('/pets/place', { item: id.slice(5), x: cell.x, z: cell.z }, () => say('Carrying it in…'));
  }

  async function scrub(amount) {
    if (suds >= 100) return;
    if (state.pet.stats.hygiene >= 90) return say(`${state.pet.name} is already clean.`, true);
    suds = Math.min(100, suds + amount);
    say(suds >= 100 ? 'Rinsing…' : `Scrubbing · ${Math.round(suds)}%`);
    if (suds < 100) return;
    await care('bathe');
    suds = 0;
  }

  addEventListener('pointermove', e => {
    if (!drag || !state?.pet) return;
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
      // A sideways swipe scrolls the inventory; only an upward pull picks something up.
      if (e.pointerType === 'touch' && Math.abs(e.clientX - drag.x) > Math.abs(e.clientY - drag.y)) { drag = null; return; }
      drag.ghost = node('div', undefined, 'ghost');
      drag.ghost.append(window.petDraw.icon(look(drag.id), 64));
      document.body.append(drag.ghost);
      picked = drag.id;
      for (const other of $('items').children) other.setAttribute('aria-pressed', other.dataset.item === picked);
      chosen();
    }
    drag.ghost.style.left = e.clientX + 'px';
    drag.ghost.style.top = e.clientY + 'px';
    const at = point(e.clientX, e.clientY), kind = kindOf(drag.id);
    aim = kind === 'furniture' && at.inside ? window.petDraw.cellAt($('stage'), at.x, at.y) : null;
    // A brush works while it moves over the pet.
    if (kind === 'brush' && onPet(at) && drag.last) scrub(Math.hypot(e.clientX - drag.last[0], e.clientY - drag.last[1]) / 8);
    drag.last = [e.clientX, e.clientY];
  });
  function letGo(e) {
    if (!drag) return;
    const { id, ghost } = drag;
    drag = null; aim = null;
    if (!ghost) return; // a tap, not a drag
    ghost.remove();
    dragged = true;
    setTimeout(() => { dragged = false; }); // the click that may follow belongs to this drag
    if (e.type === 'pointercancel' || !state?.pet) return;
    const at = point(e.clientX, e.clientY), kind = kindOf(id);
    if (kind === 'furniture') {
      const cell = at.inside && window.petDraw.cellAt($('stage'), at.x, at.y);
      if (cell) give(id, cell);
    } else if (kind !== 'brush' && onPet(at)) give(id);
  }
  addEventListener('pointerup', letGo);
  addEventListener('pointercancel', letGo);

  function shop(next) {
    const { rules, pet, barrel, coins } = next, waiting = next.command?.status === 'pending';
    $('coins').replaceChildren(money(coins));
    $('earn').textContent = `Earn ${rules.dailyCoins} a day for looking after ${pet.name}. A diamond is worth ${rules.coinsPerDiamond}.`;
    $('trade').querySelector('button').disabled = waiting || !next.serverOnline || !next.home;
    $('shop').replaceChildren(...Object.entries(rules.shop).map(([id, item]) => {
      const wear = item.kind === 'accessory', mine = 'shop:' + id;
      const owned = barrel.some(i => i.id === (id.startsWith('food:') ? id.slice(5) : mine)) || (wear && pet.wardrobe?.includes(id));
      const on = wear && Object.values(pet.wearing || {}).includes(mine);
      const card = node('button', undefined, 'item');
      card.type = 'button';
      card.append(window.petDraw.icon(item.material), node('small', wear ? 'look' : item.kind, 'eyebrow'), node('strong', item.label));
      const price = node('small', wear && owned ? (on ? 'Wearing. Tap to take off.' : 'In your closet. Tap to wear.') : undefined);
      if (!(wear && owned)) price.append(money(item.price), owned ? ' · in the barrel' : '');
      card.append(price);
      if (wear && owned) card.addEventListener('click', () => toggleWear(mine));
      else {
        card.disabled = coins < item.price || (!wear && (waiting || !next.serverOnline || !next.home));
        card.addEventListener('click', () => act('/pets/buy', { item: id }, () => say(wear ? 'It’s in your closet.' : 'On its way to the barrel…')));
      }
      return card;
    }));
  }

  function setup(next) {
    $('title').textContent = 'Family Pets';
    $('lead').textContent = 'A pet that lives in your Minecraft world.';
    $('animals').textContent = `Animals that can be pets: ${Object.values(next.rules.species).map(s => s.label.toLowerCase()).join(', ')}.`;
    built = '';
  }

  // The barrel is down and the space is drawn; no animal has been brought in yet.
  function waiting(next) {
    $('title').textContent = 'Your space is ready.';
    $('lead').textContent = 'Bring in a name-tagged animal.';
    $('stage').setAttribute('aria-label', 'Your pet space, with no pet yet.');
    $('stage-note').hidden = !!next.room;
    $('stage-note').textContent = 'Visit your space in Minecraft once so it can appear here.';
    $('barrel-line').textContent = next.serverOnline ? '' : 'The Minecraft server is offline.';
    spots = [];
    built = '';
  }

  // ---- The canvas -----------------------------------------------------------------------------
  // Where the pet is on screen is the page's own business, not where the animal is in Minecraft. A horse
  // is bigger than a square, so it keeps to the squares with the most level, empty floor around them.
  function roomy(all, room, species) {
    if (species !== 'horse') return all;
    const level = new Set(all.map(s => `${s.x},${s.z},${s.y}`));
    const things = window.petDraw.find(room, b => b.y > 0 && b.h > 0.2); // fences and flowers count too
    const crowd = s => [-1, 0, 1].flatMap(dx => [-1, 0, 1].map(dz => [s.x + dx, s.z + dz]))
      .filter(([x, z]) => !level.has(`${x},${z},${s.y}`) || things.some(t => t.x === x && t.z === z && t.y > s.y && t.y <= s.y + 3)).length;
    const scored = all.map(s => [crowd(s), s]), least = Math.min(...scored.map(([n]) => n));
    return scored.filter(([n]) => n === least).map(([, s]) => s);
  }
  // Turning the room leaves a horse where it was on screen, or on the nearest open square to there.
  function turnRoom() {
    turns = (turns + 1) % 4;
    if (state?.pet?.species !== 'horse' || !spot || !spots.length) return;
    const x = 4.5 + (spot.z - 4.5), z = 4.5 - (spot.x - 4.5);
    const off = s => Math.hypot(s.x + 0.5 - x, s.z + 0.5 - z);
    spot = middleOf([...spots].sort((a, b) => off(a) - off(b))[0]);
    target = null;
    facing = (facing + 3) % 4;
  }
  function place() {
    const home = spots.length ? spots[Math.floor(Math.random() * spots.length)] : { x: 4, z: 4, y: 1 };
    spot = { x: home.x + 0.5, z: home.z + 0.5, y: home.y };
    target = null;
  }

  const faceTo = to => to.x > spot.x + 0.1 ? 3 : to.x < spot.x - 0.1 ? 1 : to.z > spot.z ? 0 : 2;
  const middleOf = s => ({ x: s.x + 0.5, z: s.z + 0.5, y: s.y });
  const any = list => list[Math.floor(Math.random() * list.length)];

  // Where a behavior wants the pet, in this view of the room. Nowhere means stay put.
  function destination(move) {
    if (!spots.length) return null;
    const near = [...spots].sort((a, b) => window.petDraw.depth(b, turns) - window.petDraw.depth(a, turns));
    if (move === 'spot' || move === 'run') return middleOf(any(spots));
    if (move === 'barrel') return middleOf([...spots].sort((a, b) => Math.hypot(a.x - 4, a.z - 4) - Math.hypot(b.x - 4, b.z - 4))[0]);
    if (move === 'neighbor') return middleOf(any([...spots].sort((a, b) => b.x - a.x).slice(0, 4)));
    if (move === 'owner' || move === 'front') return middleOf(any(near.slice(0, 5))); // you are in front of the screen
    if (move === 'retreat') return middleOf(any(near.slice(-5)));
    if (move === 'corner') {
      const far = s => Math.abs(s.x - 4) + Math.abs(s.z - 4);
      return middleOf(any([...spots].sort((a, b) => far(b) - far(a)).slice(0, 4)));
    }
    if (move === 'bed') {
      const beds = window.petDraw.find(state.room, b => b.name.endsWith('_bed'));
      return beds.length ? middleOf(any(beds)) : null;
    }
    if (move === 'furniture') {
      const things = window.petDraw.find(state.room, b => b.y > 0 && (b.small || b.h < 1));
      if (!things.length) return null;
      const thing = any(things), by = s => Math.hypot(s.x - thing.x, s.z - thing.z);
      return middleOf([...spots].sort((a, b) => by(a) - by(b))[0]);
    }
    return null;
  }

  // Acts out what the server says the pet is doing. Reduced motion moves it there without the walk.
  function follow(dt, doing) {
    if (doing.until !== acting) {
      acting = doing.until;
      target = destination(doing.move);
      if (doing.fx === 'hearts') hearts = 40;
    }
    if (!target && doing.move === 'run' && !calm.matches) target = destination('run');
    if (!target) return;
    if (calm.matches) { spot = target; target = null; return; }
    facing = faceTo(target);
    const dx = target.x - spot.x, dz = target.z - spot.z, left = Math.hypot(dx, dz), step = dt * (doing.move === 'run' ? 3.5 : 1.4);
    if (left <= step) { spot = target; target = null; return; }
    spot = { x: spot.x + dx / left * step, z: spot.z + dz / left * step, y: target.y };
  }

  // What the behavior looks like once there: how it sits or lies, and any movement or bits around it.
  function acted(doing, time, extras) {
    const still = !target, moving = !calm.matches;
    const look = { hop: 0, facing };
    if (still && (doing.look || doing.move === 'owner')) look.facing = [0, 3, 2, 1].find(f => (f + turns) % 4 === 0);
    if (!moving) return look;
    if (doing.fx === 'hop') look.hop = Math.abs(Math.sin(time / 170)) * 0.35;
    if (doing.fx === 'thump') look.hop = time % 900 < 120 ? 0.1 : 0;
    if (doing.fx === 'spin' && still) look.facing = Math.floor(time / 260) % 4;
    if (doing.fx === 'turn' && still) look.facing = Math.floor(time / 1800) % 4;
    if (doing.fx === 'dig' && still) {
      for (let i = 0; i < 6; i++) {
        const t = (time / 500 + i / 6) % 1, a = i * 1.7;
        extras.push([spot.x + Math.cos(a) * t * 0.9, spot.y + Math.sin(t * Math.PI) * 0.6, spot.z + Math.sin(a) * t * 0.9, 0.12, 0.12, 0.12, 'dirt']);
      }
    }
    return look;
  }

  // Which animation shows right now: what you just did, then walking, then what the pet chose.
  function animation(doing, time) {
    const t = calm.matches ? 0 : time / 1000;
    if (suds) return { name: 'shake', t };
    if (react && react.until > Date.now()) return { name: react.name, t };
    if (target) return { name: doing?.move === 'run' ? 'run' : 'walk', t };
    if (!doing) return { name: 'idle', t };
    const byName = { ears_up: 'alert', startle: 'alert', stretch: 'bow', play_bow: 'bow', 'trick:stay': 'sit' }[doing.id];
    const byFx = { dig: 'dig', nibble: 'eat', groom: 'groom', thump: 'thump', sound: 'call', mimic: 'call', turn: 'look', hearts: 'love', hop: 'hop' }[doing.fx];
    return { name: byName || { sleep: 'sleep', sit: 'sit' }[doing.pose] || byFx || 'idle', t };
  }

  // Walks to a neighbouring spot now and then. Reduced motion keeps the pet still.
  function wander(dt) {
    if (!target) {
      pause -= dt;
      if (pause > 0 || calm.matches) return;
      const near = spots.filter(s => Math.abs(s.x + 0.5 - spot.x) + Math.abs(s.z + 0.5 - spot.z) === 1 && Math.abs(s.y - spot.y) <= 0.6);
      pause = 0.6 + Math.random() * 3;
      if (!near.length) return;
      const next = near[Math.floor(Math.random() * near.length)];
      target = { x: next.x + 0.5, z: next.z + 0.5, y: next.y };
      facing = target.x > spot.x ? 3 : target.x < spot.x ? 1 : target.z > spot.z ? 0 : 2;
      return;
    }
    const dx = target.x - spot.x, dz = target.z - spot.z, left = Math.hypot(dx, dz), step = dt * 1.2;
    if (left <= step) { spot = target; target = null; return; }
    spot = { x: spot.x + dx / left * step, z: spot.z + dz / left * step, y: target.y };
  }

  let last = 0;
  function frame(time) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (time - last) / 1000);
    if (dt < 1 / 40) return;
    last = time;
    if (state?.status === 'waiting') { window.petDraw.render($('stage'), { room: state.room, turns, ceiling, pet: null }); return; }
    if (state?.status !== 'ok' || !spot || state.away) return;
    const { pet } = state, size = (pet.adult ? 1.7 : 1.2);
    const extras = [];
    let scene;
    if (mode === 'walk') {
      progress += dt / 10;
      const offset = calm.matches ? 0 : progress * 30;
      // A lane of path through grass, scrolling past, with a few trees.
      const cells = [];
      for (let z = 0; z < 9; z++) for (let x = 0; x < 9; x++) cells.push(x >= 3 && x <= 5 ? 1 : 2);
      for (let y = 1; y < 7; y++) for (let z = 0; z < 9; z++) for (let x = 0; x < 9; x++) {
        const tree = (x === 1 || x === 7) && (Math.floor(z + offset) + x) % 5 === 0;
        cells.push(tree && y <= 2 ? 4 : tree && y === 3 ? 5 : 0);
      }
      const room = { cells, palette: [{ n: 'dirt_path', c: '#b9975b', h: 1 }, { n: 'grass_block', c: '#6fae4a', h: 1 }, { n: 'grass_block', c: '#6fae4a', h: 1 }, { n: 'oak_log', c: '#7a5a35', h: 1, s: 1, b: 'axis=y' }, { n: 'oak_leaves', c: '#3f7f34', h: 1 }] };
      const hop = calm.matches ? 0 : Math.abs(Math.sin(time / 140)) * 0.18;
      scene = { room, turns: 0, pet: { ...pet, scale: size, x: 4.5, z: 5, y: 1 + hop, facing: 0, anim: { name: 'walk', t: calm.matches ? 0 : time / 1000 } } };
      if (progress >= 1) endMode(`${pet.name} had a great walk.`);
    } else {
      const doing = state.away ? null : pet.doing;
      if (!suds) { if (doing) follow(dt, doing); else wander(dt); }
      const look = doing ? acted(doing, time, extras) : { hop: 0, facing };
      // Where a piece of furniture would go.
      const square = aim || (picked && kindOf(picked) === 'furniture' ? { x: $('across').value - 1, z: $('back').value - 1 } : null);
      if (square) extras.push([square.x + 0.1, 1, square.z + 0.1, 0.8, 0.06, 0.8, '#2997ff']);
      // A tub around the pet, with suds that build up as you brush.
      if (suds) {
        for (let i = 0; i < Math.floor(suds / 4); i++) {
          const a = i * 2.4, r = 0.25 + (i % 5) * 0.11;
          extras.push([spot.x + Math.cos(a) * r - 0.08, spot.y + 0.05 + (i % 7) * 0.09, spot.z + Math.sin(a) * r - 0.08, 0.16, 0.16, 0.16, 'white_wool']);
        }
        extras.push([spot.x - 0.75, spot.y, spot.z + 0.6, 1.5, 0.3, 0.15, 'iron_block'], [spot.x + 0.6, spot.y, spot.z - 0.75, 0.15, 0.3, 1.5, 'iron_block']);
        target = null; // it stands still for its bath
      }
      const hop = pet.species === 'rabbit' && target && !calm.matches ? Math.abs(Math.sin(time / 110)) * 0.22 : look.hop;
      scene = { room: state.room, turns, ceiling, extras, pet: state.away ? null : { ...pet, scale: size, ...spot, y: spot.y + hop, facing: look.facing, anim: animation(doing, time) } };
    }
    center = window.petDraw.render($('stage'), scene);
    if (!mode && center && pet.doing?.fx === 'sleep' && !state.away && !target) {
      const ctx = $('stage').getContext('2d');
      ctx.fillStyle = '#8e8e93';
      ctx.font = '600 18px sans-serif';
      ctx.fillText('z z', center.x + center.scale * 0.5, center.y - center.scale * 0.6 - (calm.matches ? 0 : (time / 120) % 10));
    }
    if (hearts > 0 && center && !state.away) {
      const ctx = $('stage').getContext('2d');
      hearts -= dt * 20;
      ctx.fillStyle = '#ff375f';
      for (let i = 0; i < 5; i++) {
        const x = center.x + (i - 2) * center.scale * 0.6, y = center.y - center.scale - (calm.matches ? 0 : (40 - hearts) * 1.2) - (i % 2) * 12;
        ctx.font = '18px sans-serif';
        ctx.fillText('♥', x - 6, y);
      }
    }
  }

  function endMode(text) {
    mode = null; progress = 0; hearts = 40;
    $('walk').disabled = false;
    $('walk-text').textContent = 'A walk lifts their mood and takes some energy.';
    say(text);
    built = '';
    load();
  }

  // ---- Wiring ---------------------------------------------------------------------------------
  $('signin').addEventListener('click', () => window.familyAccount.show());
  $('ceiling').value = ceiling;
  $('account').addEventListener('click', () => window.familyAccount.show());
  $('drop').addEventListener('click', e => { if (e.target.closest('a, button')) $('drop').hidePopover(); });
  $('ceiling').addEventListener('input', e => { ceiling = Number(e.target.value); localStorage.setItem('pets-ceiling', ceiling); });
  $('turn').addEventListener('click', turnRoom);
  const care = action => act('/pets/care', { action, requestId: crypto.randomUUID() }, r => {
    say(r.message, false, r.coins);
    hearts = 40;
    react = { name: { water: 'drink', bathe: 'shake', play: 'bow', pet: 'love' }[action] || 'love', until: Date.now() + 3000 };
  });
  // Tapping the pet strokes it. An older server has no friendship, and nothing to stroke for.
  const stroke = () => { if (!mode && state?.status === 'ok' && !state.away && state.pet.friendship !== undefined) care('pet'); };
  // With furniture picked, a tap on the floor chooses its square instead.
  $('stage').addEventListener('click', e => {
    const at = point(e.clientX, e.clientY);
    if (picked && kindOf(picked) === 'furniture') {
      const cell = !mode && window.petDraw.cellAt($('stage'), at.x, at.y);
      if (cell) { $('across').value = cell.x + 1; $('back').value = cell.z + 1; }
    } else if (onPet(at)) stroke();
  });
  $('stage').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); stroke(); } });
  $('use').addEventListener('submit', e => {
    e.preventDefault();
    if (picked) give(picked, { x: Number($('across').value) - 1, z: Number($('back').value) - 1 });
  });
  $('runaway-buy').addEventListener('click', () => act('/pets/buy', { item: 'food:' + state.rules.species[state.pet.species].favorite }, () => say('On its way to your barrel…')));
  $('walk').addEventListener('click', async () => {
    const result = await act('/pets/care', { action: 'walk' });
    if (!result) return;
    mode = 'walk'; progress = 0;
    location.hash = '#room';
    $('walk').disabled = true;
    built = ''; // the inventory rests during a walk
    $('walk-text').textContent = `Strolling with ${state.pet.name}…`;
    say(`Strolling with ${state.pet.name}…`, false, result.coins);
  });
  $('trade').addEventListener('submit', e => {
    e.preventDefault();
    act('/pets/trade', { diamonds: Number($('diamonds').value) }, () => say('Counting diamonds in the barrel…'));
  });
  addEventListener('hashchange', () => { if (state?.status === 'ok' || state?.status === 'waiting') { route(); pictures(); } });
  addEventListener('resize', pictures);
  window.petDraw.onTexture(pictures);
  addEventListener('family-account-change', () => { state = null; built = ''; load(); });
  addEventListener('storage', e => { if (e.key === 'family-session') load(); });
  addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
  requestAnimationFrame(frame);
  load();
})();
