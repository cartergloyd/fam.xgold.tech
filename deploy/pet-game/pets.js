// Family Pets API. The database is the record; this file owns every game rule.
// /pets/* is for the signed-in website, /pets/server/* for the FamilyPets Minecraft plugin (shared secret).
import { existsSync, readFileSync } from 'node:fs';
import { randomInt, timingSafeEqual } from 'node:crypto';
import { BRAIN, choose, emotion, performance, reaction, rollTraits } from './behavior.js';
import { befriend, blank, develop, favorite, find, relate, remember, trusting } from './bond.js';
import { discover, mastered, practice, preferredReward, reward, trickFor } from './training.js';

export const RULES = JSON.parse(readFileSync(new URL('./pets-rules.json', import.meta.url)));
const ORIGIN = 'https://fam.xgold.tech';
// Written next to this file by install.py; without it the plugin routes refuse everyone.
const secretFile = new URL('./pets-secret', import.meta.url);
const DAY = 86400000, ROOM_CELLS = 9 * 9 * 6; // the floor and five blocks of space
const clamp = n => Math.max(0, Math.min(100, n));
const time = v => v ? new Date(v).getTime() : 0;
const json = v => typeof v === 'string' ? JSON.parse(v) : v;
function failure(code, message) { const e = Error(message); e.status = code; throw e; }
const own = (object, key) => typeof key === 'string' && Object.hasOwn(object, key) ? object[key] : null;

// Stats are stored with the moment they were true and worked forward on read. A runaway's stats are frozen.
export function statsAt(pet, now) {
  const until = pet.away_since ? Math.min(now, time(pet.away_since)) : now;
  const hours = Math.max(0, until - time(pet.stats_at)) / 3600000;
  const out = { energy: clamp(pet.energy + RULES.energyPerHour * hours) };
  // A long absence wears a pet down only so far.
  for (const [key, rate] of Object.entries(RULES.decayPerHour)) {
    const value = pet[key] ?? 100;
    out[key] = clamp(Math.max(Math.min(value, RULES.statFloor), value - rate * hours));
  }
  return out;
}

export const dayOf = now => new Intl.DateTimeFormat('en-CA', { timeZone: RULES.timezone }).format(new Date(now));

// What one act of care does. Returns the columns to change and a line to show, or throws why not.
export function care(pet, action, now, food, worth = 1) {
  if (pet.away_since) failure(409, `${pet.name} ran away. Find them in Minecraft first.`);
  const s = statsAt(pet, now), patch = {};
  let message;
  if (action === 'feed') {
    const species = RULES.species[pet.species], f = RULES.feed, treat = food === 'shop:treat';
    if (!treat && !species.foods.includes(food)) failure(400, `${pet.name} won't eat that.`);
    if (s.hunger >= f.fullAt) failure(409, `${pet.name} isn't hungry.`);
    const favorite = food === species.favorite;
    const disliked = food === json(pet.memory)?.disliked;
    s.hunger += (treat ? f.treatHunger : favorite ? f.favoriteHunger : f.hunger) * (disliked ? RULES.dislikedHungerShare : 1);
    if (treat) s.happiness += f.treatHappiness;
    if (favorite) s.happiness += f.favoriteHappiness;
    message = favorite ? `${pet.name} loved that.` : disliked ? `${pet.name} picked at it.` : `${pet.name} ate it up.`;
  } else if (action === 'water') {
    if (s.thirst >= RULES.water.fullAt) failure(409, `${pet.name} isn't thirsty.`);
    s.thirst = 100;
    message = `${pet.name} had a long drink.`;
  } else if (action === 'bathe') {
    if (s.hygiene >= RULES.bathe.cleanAt) failure(409, `${pet.name} is already clean.`);
    s.hygiene = 100; s.happiness += RULES.bathe.happiness;
    message = `${pet.name} is squeaky clean.`;
  } else if (action === 'walk' || action === 'play') {
    const rule = RULES[action], column = action === 'walk' ? 'walked_at' : 'played_at';
    const wait = Math.ceil((time(pet[column]) + rule.cooldownMinutes * 60000 - now) / 60000);
    if (wait > 0) failure(409, `${pet.name} needs a rest. Try again in ${wait} min.`);
    if (s.energy < rule.minEnergy) failure(409, `${pet.name} is too tired.`);
    for (const key of ['energy', 'happiness', 'hygiene', 'thirst', 'social', 'exercise']) s[key] += rule[key] || 0;
    patch[column] = new Date(now);
    message = action === 'walk' ? `${pet.name} had a great walk.` : `${pet.name} had fun playing.`;
  } else if (action === 'pet') {
    s.happiness += BRAIN.friendship.petHappiness * worth;
    s.social += RULES.petSocial * worth;
    message = worth < 0.2 ? `${pet.name} has had plenty of fuss for now.` : `${pet.name} enjoyed that.`;
  } else failure(400, 'Unknown action.');
  s.social += RULES.careSocial * worth;
  for (const key of Object.keys(s)) patch[key] = clamp(s[key]);
  Object.assign(patch, { stats_at: new Date(now), last_care_at: new Date(now) });
  return { patch, message };
}

export function ranAway(pet, now) {
  return !!pet.species && !!pet.world && !pet.away_since && now - time(pet.last_care_at) > RULES.runawayDays * DAY;
}

// A name tag can say anything; drop formatting codes and control characters and keep the rest.
const name = v => typeof v === 'string' && v.replace(/§.|\p{C}/gu, '').trim().slice(0, 50) || null;
const int = (v, limit = 30000000) => Number.isInteger(v) && Math.abs(v) <= limit ? v : null;
function cleanBarrel(list) {
  if (!Array.isArray(list) || list.length > 27) return null;
  if (!list.every(i => i && /^(shop:)?[a-z0-9_]{1,64}$/.test(i.id) && int(i.count, 1728) > 0)) return null;
  return list.map(i => ({ id: i.id, count: i.count }));
}
function cleanRoom(room) {
  if (!room || !Array.isArray(room.palette) || room.palette.length > ROOM_CELLS || !Array.isArray(room.cells) || room.cells.length !== ROOM_CELLS) return null;
  if (!room.cells.every(c => Number.isInteger(c) && c >= 0 && c <= room.palette.length)) return null;
  if (!room.palette.every(p => p && /^[a-z0-9_]{1,64}$/.test(p.n) && /^#[0-9a-f]{6}$/.test(p.c) && p.h > 0 && p.h <= 1 && /^[a-z0-9_=,]{0,300}$/.test(p.b || ''))) return null;
  return { palette: room.palette.map(p => ({ n: p.n, c: p.c, h: p.h, s: p.s ? 1 : 0, b: p.b || '' })), cells: room.cells };
}
const has = (barrel, id) => barrel.some(i => i.id === id && i.count > 0);

// What one pet's owner can buy: the common shelf, plus the plain foods that animal eats.
// Golden foods are left out, so coins never turn into something valuable.
export function shopFor(species) {
  const { foods, favorite } = RULES.species[species], food = {};
  for (const id of foods.filter(f => !f.startsWith('golden_'))) {
    const label = id.replaceAll('_', ' ').replace(/^./, c => c.toUpperCase());
    food['food:' + id] = { label, kind: 'food', price: RULES.foodPrice[id === favorite ? 'favorite' : 'regular'], material: id, plain: true };
  }
  return { ...food, ...RULES.shop };
}

const cleanRun = run => Number.isInteger(run?.seed) && run.seed >= 0 && run.seed < 2 ** 32 && typeof run.moves === 'string' && /^[0-3]{0,20000}$/.test(run.moves)
  ? { seed: run.seed, moves: run.moves } : undefined;

// The page's tile spawns come from this, so a game can be played again here from its seed and moves.
export function chance(seed, n) {
  let t = (seed + Math.imul(n + 1, 0x6D2B79F5)) >>> 0;
  t = Math.imul(t ^ t >>> 15, t | 1);
  t ^= t + Math.imul(t ^ t >>> 7, t | 61);
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
}

// Plays a 2048 game again. Cells are [x][y] as in the page; null means a move the game would not have made.
export function replay2048(seed, moves) {
  const cells = [0, 1, 2, 3].map(() => [0, 0, 0, 0]);
  let score = 0;
  const spawn = n => {
    const free = [];
    cells.forEach((column, x) => column.forEach((v, y) => { if (!v) free.push([x, y]); }));
    const [x, y] = free[Math.floor(chance(seed, 2 * n + 1) * free.length)];
    cells[x][y] = chance(seed, 2 * n) < 0.9 ? 2 : 4;
  };
  spawn(0); spawn(1);
  // For each direction, the j-th cell of line i, counting from the edge tiles move towards.
  const at = [(i, j) => [i, j], (i, j) => [3 - j, i], (i, j) => [i, 3 - j], (i, j) => [j, i]];
  for (let m = 0; m < moves.length; m++) {
    let moved = false;
    for (let i = 0; i < 4; i++) {
      const spots = [0, 1, 2, 3].map(j => at[moves[m]](i, j));
      const values = spots.map(([x, y]) => cells[x][y]).filter(Boolean), line = [];
      for (let k = 0; k < values.length; k++) {
        if (values[k] === values[k + 1]) { line.push(values[k] * 2); score += values[k] * 2; k++; }
        else line.push(values[k]);
      }
      spots.forEach(([x, y], j) => { if (cells[x][y] !== (line[j] || 0)) moved = true; cells[x][y] = line[j] || 0; });
    }
    if (!moved) return null;
    spawn(m + 2);
  }
  return { cells, score };
}

// A saved 2048 board, rebuilt from only the fields the game reads. Null means no game in progress.
export function clean2048(state) {
  if (state === null) return null;
  const cells = state?.grid?.cells;
  const tile = (t, x, y) => t === null || (t?.position?.x === x && t.position.y === y && t.value >= 2 && t.value <= 131072 && Number.isInteger(Math.log2(t.value)));
  const good = state?.grid?.size === 4 && Array.isArray(cells) && cells.length === 4
    && cells.every((column, x) => Array.isArray(column) && column.length === 4 && column.every((t, y) => tile(t, x, y)))
    && Number.isInteger(state.score) && state.score >= 0 && state.score <= 5000000
    && [state.over, state.won, state.keepPlaying].every(v => typeof v === 'boolean');
  if (!good) return undefined;
  const run = state.run == null ? null : cleanRun(state.run);
  if (run === undefined) return undefined;
  return {
    ...(run && { run }),
    grid: { size: 4, cells: cells.map(column => column.map(t => t && { position: { x: t.position.x, y: t.position.y }, value: t.value })) },
    score: state.score, over: state.over, won: state.won, keepPlaying: state.keepPlaying,
  };
}

// ---- Wearing things ----
export const SLOTS = ['head', 'neck', 'body', 'legs', 'feet', 'back', 'held'];
// Gear has one place it goes. Anything else can be worn on the head or carried.
export function slotsFor(id) {
  if (id.startsWith('shop:')) { const slot = RULES.shop[id.slice(5)]?.slot; return slot ? [slot] : ['held', 'head']; }
  if (/_(helmet|skull|head)$|^carved_pumpkin$/.test(id)) return ['head', 'held'];
  if (/_(chestplate|horse_armor|carpet)$|^wolf_armor$|^elytra$/.test(id)) return ['body', 'held'];
  if (/_leggings$/.test(id)) return ['legs', 'held'];
  if (/_boots$/.test(id)) return ['feet', 'held'];
  if (/^saddle$|_harness$/.test(id)) return ['back', 'held'];
  return ['held', 'head'];
}
// A real item is worn while it is in the barrel; a bought look is kept for good.
const have = (pet, id) => id.startsWith('shop:')
  ? (json(pet.wardrobe) || []).includes(id.slice(5)) || has(json(pet.barrel) || [], id)
  : has(json(pet.barrel) || [], id);
/** { wearing: { slot: item id }, outfit: { slot: what it looks like } }, leaving out what is gone. */
export function dressed(pet) {
  const wearing = {}, outfit = {};
  for (const [slot, id] of Object.entries(json(pet.outfit) || {})) {
    if (!SLOTS.includes(slot) || !have(pet, id)) continue;
    wearing[slot] = id;
    outfit[slot] = id.startsWith('shop:') ? RULES.shop[id.slice(5)]?.look || RULES.shop[id.slice(5)]?.material || id.slice(5) : id;
  }
  return { wearing, outfit };
}

export default function petsHub(router, { database }, options) {
  const { sessionUser } = options;
  const secret = options.secret || process.env.SECRET;
  const pluginSecret = options.pluginSecret || (existsSync(secretFile) ? readFileSync(secretFile, 'utf8').trim() : '');
  const clock = options.now || Date.now;
  let polled = 0; // when the plugin last asked for work; the website uses it to know the Minecraft server is up

  const allowed = user => RULES.open || !!user.pets_tester;
  const linked = user => !!(user.mc_java_uuid || user.mc_bedrock_uuid);
  const balance = async (db, pet) => Number((await db('family_pet_ledger').where({ pet_id: pet.id }).sum('delta as total').first()).total || 0);
  const ledger = (db, pet, delta, reason, key) => db('family_pet_ledger').insert({ pet_id: pet.id, delta, reason, key }).onConflict('key').ignore();

  // Marks a neglected pet as gone and picks where it went.
  async function settle(db, pet) {
    const now = clock();
    if (!ranAway(pet, now)) return pet;
    const [near, far] = RULES.runawayDistance, angle = randomInt(360) * Math.PI / 180, distance = randomInt(near, far + 1);
    const patch = {
      ...statsAt(pet, now), stats_at: new Date(now), away_since: new Date(now),
      away_x: Math.round(pet.x + Math.cos(angle) * distance), away_z: Math.round(pet.z + Math.sin(angle) * distance),
    };
    // Only if it is still neglected, so care that lands at the same moment wins.
    const changed = await db('family_pets').where({ id: pet.id }).whereNull('away_since').where('last_care_at', '<', new Date(now - RULES.runawayDays * DAY)).update(patch);
    return changed ? { ...pet, ...patch } : db('family_pets').where({ id: pet.id }).first();
  }

  // A request that was already answered is answered the same way again, not carried out twice.
  const answered = (pet, requestId) => requestId && json(pet.memory)?.requests?.find(r => r.id === requestId);
  const keep = (memory, requestId, result) => requestId ? { ...memory, requests: [...memory.requests, { id: requestId, ...result }].slice(-20) } : memory;

  async function applyCare(trx, pet, action, food, requestId) {
    const before = answered(pet, requestId);
    if (before) return { message: before.message, coins: before.coins };
    const now = clock(), today = dayOf(now), behavior = json(pet.behavior);
    // Giving a pet what it was asking for means more to it.
    const asked = behavior?.until > now - 60000 && behavior.request === (action === 'feed' ? 'food' : action);
    const bond = befriend(pet.friendship, json(pet.memory), action, today, food, asked ? BRAIN.requestMultiplier : 1);
    const { patch, message } = care(pet, action, now, food, bond.worth);
    let memory = remember(bond.memory, 'activity', action, 0.6, now), tricks = json(pet.tricks) || {}, extra = '';
    if (food) {
      const liked = food === RULES.species[pet.species].favorite ? 1 : food === memory.disliked ? -0.6 : 0.4;
      memory = remember(memory, 'food', food, liked, now);
    }
    if (action === 'play') {
      const toys = (json(pet.barrel) || []).filter(i => RULES.shop[i.id.slice(5)]?.kind === 'toy').map(i => i.id.slice(5));
      if (toys.length) memory = remember(memory, 'toy', toys[randomInt(toys.length)], 0.8, now);
    }
    if (action === 'pet' || action === 'play' || food === 'shop:treat') {
      const rewarded = reward(tricks, now);
      if (rewarded) { tricks = rewarded.tricks; extra = ' That reward will stick.'; }
    }
    if (action === 'walk') {
      if (randomInt(100) < BRAIN.findChance.walk * 100) {
        const found = find(memory, today);
        if (found) { memory = { ...found.memory, foundAt: now }; extra = ` You found ${found.name}.`; }
      }
      // A walk is where family pets run into each other.
      const others = await trx('family_pets').whereNot({ id: pet.id }).whereNotNull('species').whereNull('away_since');
      if (others.length) {
        const other = others[randomInt(others.length)];
        memory = relate(memory, 'pet:' + other.id, { name: other.name, kind: 'pet', affinity: 3, meeting: true }, now);
        extra += ` You met ${other.name} on the way.`;
      }
    }
    Object.assign(patch, {
      friendship: bond.friendship, trust: trusting(pet.trust, action, bond.worth), tricks: JSON.stringify(tricks),
      traits: JSON.stringify(develop(json(pet.traits), action, bond.worth)), version: (pet.version || 0) + 1,
      behavior: JSON.stringify({ ...reaction(action, now), recent: behavior?.recent || {} }),
    });
    let coins = 0;
    // Petting and water are free and instant, so neither counts as the day's care.
    if (!['pet', 'water'].includes(action) && pet.care_day !== today) {
      patch.care_day = today; patch.care_days = pet.care_days + 1;
      coins = RULES.dailyCoins;
      await ledger(trx, pet, coins, 'daily care', `daily:${pet.id}:${today}`);
    }
    const done = { message: message + extra, coins };
    patch.memory = JSON.stringify(keep(memory, requestId, done));
    await trx('family_pets').where({ id: pet.id }).update(patch);
    return done;
  }

  async function applyPractice(trx, pet, id, requestId) {
    const before = answered(pet, requestId);
    if (before) return { message: before.message, success: before.success };
    const now = clock(), trick = trickFor(pet.species, id), tricks = json(pet.tricks) || {};
    if (!trick || !tricks[id]) failure(409, `${pet.name} hasn't shown you that yet. Watch them for a while.`);
    if (pet.away_since) failure(409, `${pet.name} ran away. Find them in Minecraft first.`);
    const s = statsAt(pet, now), rules = BRAIN.training, traits = json(pet.traits);
    if (s.energy < rules.minEnergy) failure(409, `${pet.name} is too tired to practice.`);
    if ((tricks[id].practicedAt || 0) > now - 3000) failure(409, 'Give them a moment.');
    const bond = befriend(pet.friendship, json(pet.memory), 'train', dayOf(now));
    const tried = practice(tricks[id], {
      trainability: traits.values.trainability, friendship: pet.friendship || 0, stats: s, difficulty: trick.difficulty,
      stranger: context(pet).stranger,
    }, now, Math.max(0.25, bond.worth));
    const wasMastered = tricks[id].proficiency >= rules.mastery, nowMastered = tried.trick.proficiency >= rules.mastery;
    let memory = remember(bond.memory, 'trick', id, tried.success ? 0.8 : 0.1, now);
    if (nowMastered && !wasMastered) memory = { ...memory, milestones: [...memory.milestones, { day: dayOf(now), text: `mastered “${trick.label.toLowerCase()}”` }].slice(-20) };
    s.energy = clamp(s.energy + rules.energy);
    const message = tried.success ? `${pet.name} did it.` : traits.values.mischief > 70 && tried.trick.proficiency < 40 ? `${pet.name} decided not to.` : `${pet.name} didn't quite get it.`;
    const done = { message, success: tried.success };
    await trx('family_pets').where({ id: pet.id }).update({
      ...s, stats_at: new Date(now), last_care_at: new Date(now), friendship: bond.friendship, trust: trusting(pet.trust, 'train', bond.worth),
      tricks: JSON.stringify({ ...tricks, [id]: tried.trick }), traits: JSON.stringify(develop(traits, 'train', bond.worth)),
      memory: JSON.stringify(keep(memory, requestId, done)), version: (pet.version || 0) + 1,
      behavior: JSON.stringify({ ...performance(trick, tried.success, now), recent: json(pet.behavior)?.recent || {} }),
    });
    return done;
  }

  // Who is around, from the plugin's polls and from the website being open.
  const presence = new Map();
  const seen = id => presence.get(id) || presence.set(id, {}).get(id);
  function context(pet, neighbors = []) {
    const now = clock(), p = seen(pet.id), room = json(pet.room), blocks = new Set((room?.cells || []).map(c => room.palette[c - 1]?.n));
    const memory = blank(json(pet.memory)), behavior = json(pet.behavior);
    const owner = now - (p.near || -Infinity) < 6000 || now - (p.web || -Infinity) < 20000;
    const neighbor = neighbors[0];
    return {
      owner, arrived: owner && now - (p.since || -Infinity) < 20000, stranger: now - (p.stranger || -Infinity) < 6000,
      scared: now - (p.scared || -Infinity) < 8000, noise: now - (p.noise || -Infinity) < 8000, busy: now - (p.busy || -Infinity) < 8000,
      newthing: now - (p.changed || -Infinity) < 120000, woke: behavior?.pose === 'sleep',
      toy: (json(pet.barrel) || []).some(i => RULES.shop[i.id.slice(5)]?.kind === 'toy'),
      bed: [...blocks].some(n => n?.endsWith('_bed')),
      furniture: (room?.palette || []).some(b => blocks.has(b.n) && (b.s || b.h < 1 || b.n.endsWith('_bed'))),
      neighbor: !!neighbor, friendpet: !!neighbor && (memory.relations['pet:' + neighbor.id]?.affinity || 0) >= 5,
      mastered: mastered(json(pet.tricks)).length > 0, found: !!memory.foundAt && now - memory.foundAt < 3600000,
    };
  }
  function arrive(id, key) {
    const now = clock(), p = seen(id);
    // A return counts after a minute away.
    if (!(now - Math.max(p.near || 0, p.web || 0) < 60000)) p.since = now;
    p[key] = now;
  }

  // Pets whose spaces stand close enough to notice each other.
  const nextDoor = async (db, pet) => (await db('family_pets').where({ world: pet.world }).whereNot({ id: pet.id }).whereNotNull('species').whereNull('away_since'))
    .filter(o => Math.abs(o.x - pet.x) <= 16 && Math.abs(o.z - pet.z) <= 16 && Math.abs(o.y - pet.y) <= 8);

  const dislikes = species => {
    const others = RULES.species[species].foods.filter(f => f !== RULES.species[species].favorite);
    return others.length > 1 ? others[randomInt(others.length)] : null;
  };

  // Fills in what an older row lacks.
  async function complete(db, pet) {
    const patch = {}, memory = json(pet.memory);
    if (!pet.traits) {
      const traits = rollTraits(undefined, pet.personality);
      Object.assign(patch, { traits: JSON.stringify(traits), personality: traits.primary });
    }
    if (!memory || memory.disliked === undefined) patch.memory = JSON.stringify({ ...blank(memory), disliked: dislikes(pet.species) });
    if (!Object.keys(patch).length) return pet;
    await db('family_pets').where({ id: pet.id }).update(patch);
    return { ...pet, ...patch };
  }

  // Picks the next behavior when the last one is over, or at once if something frightens the pet.
  async function think(db, pet) {
    if (!pet.species) return pet;
    pet = { ...pet, ...await complete(db, pet) };
    const due = row => {
      const now = clock(), old = json(row.behavior), p = seen(row.id);
      return !old || old.until <= now || now - (p.scared || -Infinity) < 8000 && (old.priority || 1) < 6;
    };
    if (!pet.world || pet.away_since || !due(pet)) return pet;
    const chosen = await db.transaction(async trx => {
      const row = await trx('family_pets').where({ id: pet.id }).forUpdate().first();
      if (!row.world || row.away_since || !due(row)) return row;
      const now = clock(), old = json(row.behavior), neighbors = await nextDoor(trx, row), around = context(row, neighbors);
      const traits = json(row.traits), stats = statsAt(row, now);
      let memory = blank(json(row.memory)), tricks = json(row.tricks) || {};
      const next = choose({
        species: row.species, traits, friendship: row.friendship, trust: row.trust, stats, memory, recent: old?.recent, last: old?.id,
      }, around, now);
      const rule = BRAIN.behaviors.find(b => b.id === next.id), patch = {};
      if (neighbors[0] && next.move === 'neighbor') {
        const other = neighbors[0];
        memory = relate(memory, 'pet:' + other.id, { name: other.name, kind: 'pet', affinity: 1, meeting: true }, now);
      }
      if (next.id === 'show_find') memory = { ...memory, foundAt: 0 };
      if (next.pose === 'sleep') memory = remember(memory, 'sleep', next.move === 'bed' ? 'the bed' : next.move === 'owner' ? 'beside you' : 'the floor', 0.5, now);
      if (next.move === 'furniture' || next.move === 'corner') memory = remember(memory, 'place', next.move, 0.3, now);
      if (next.id === 'shelter' || next.id === 'reassure') {
        memory = remember(memory, 'scare', 'a fright', -0.8, now);
        patch.trust = trusting(row.trust, 'scare');
      }
      if (rule.finds && Math.random() < BRAIN.findChance.behavior) {
        const found = find(memory, dayOf(now));
        if (found) memory = { ...found.memory, foundAt: now };
      }
      // Being there is how a pet gets to know you, a little each day.
      if (around.owner) {
        const day = dayOf(now), today = memory.today?.day === day ? memory.today : { day, counts: {} };
        const grown = today.familiar || 0;
        if (grown < BRAIN.familiarity.ownerDailyCap) {
          patch.familiarity = clamp((row.familiarity || 0) + BRAIN.familiarity.ownerPerChoice);
          memory = { ...memory, today: { ...today, familiar: grown + BRAIN.familiarity.ownerPerChoice } };
        }
        tricks = discover(tricks, row.species, next.id) || tricks;
      }
      if (rule.effect) {
        for (const [key, value] of Object.entries(rule.effect)) stats[key] = clamp(stats[key] + value);
        Object.assign(patch, stats, { stats_at: new Date(now) });
      }
      Object.assign(patch, {
        behavior: JSON.stringify({ ...next, recent: { ...old?.recent, [next.id]: now, ['cat:' + rule.category]: now } }),
        memory: JSON.stringify(memory), tricks: JSON.stringify(tricks),
      });
      await trx('family_pets').where({ id: row.id }).update(patch);
      return { ...row, ...patch };
    });
    return { ...pet, ...chosen };
  }

  const view = pet => {
    const stats = statsAt(pet, clock()), traits = json(pet.traits), memory = blank(json(pet.memory)), behavior = json(pet.behavior);
    const food = Object.entries(memory.foods).sort((a, b) => b[1] - a[1])[0];
    const known = json(pet.tricks) || {};
    let doing = null;
    if (behavior && !pet.away_since) {
      const { recent, ...rest } = behavior;
      doing = rest;
    }
    return {
      friendship: Math.floor(pet.friendship || 0), trust: Math.floor(pet.trust ?? BRAIN.trust.start), familiarity: Math.floor(pet.familiarity || 0),
      doing, version: pet.version || 0, habitat: BRAIN.species[pet.species]?.habitat || null,
      tricks: BRAIN.tricks.filter(t => known[t.id] && trickFor(pet.species, t.id)).map(t => ({
        id: t.id, label: t.label, proficiency: Math.floor(known[t.id].proficiency), mastered: known[t.id].proficiency >= BRAIN.training.mastery,
        tries: known[t.id].tries, successes: known[t.id].successes,
      })),
      toDiscover: BRAIN.tricks.filter(t => !known[t.id] && trickFor(pet.species, t.id)).length,
      reward: traits ? preferredReward(traits.values) : null,
      favorites: { food: favorite(memory, 'food'), toy: favorite(memory, 'toy'), sleep: favorite(memory, 'sleep'), disliked: memory.disliked || null },
      relations: Object.values(memory.relations).map(r => ({ name: r.name, kind: r.kind, affinity: Math.floor(r.affinity), met: r.met })),
      collection: memory.collection,
      nature: traits ? { primary: traits.primary, secondary: traits.secondary } : null,
      feeling: traits ? emotion(stats, context(pet), traits, pet.friendship) : null,
      usualFood: food && food[1] >= 3 ? food[0] : null, milestones: memory.milestones.slice(-5),
      id: pet.id, name: pet.name, species: pet.species, variant: pet.variant, personality: pet.personality, ...dressed(pet), wardrobe: json(pet.wardrobe) || [],
      adult: pet.care_days >= RULES.adultAfterCareDays, careDays: pet.care_days,
      stats: Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, Math.round(v)])),
    };
  };

  async function state(user) {
    const base = { serverOnline: clock() - polled < 15000, rules: { runawayDays: RULES.runawayDays, species: RULES.species, shop: RULES.shop, coinsPerDiamond: RULES.coinsPerDiamond, dailyCoins: RULES.dailyCoins, adultAfterCareDays: RULES.adultAfterCareDays } };
    if (!allowed(user)) return { status: 'closed', ...base };
    if (!linked(user)) return { status: 'unlinked', ...base };
    let pet = await database('family_pets').where({ user_id: user.id }).first();
    const space = p => ({ home: p.world ? { world: p.world, x: p.x, y: p.y, z: p.z } : null, room: p.room ? json(p.room) : null, barrel: json(p.barrel) || [] });
    // No barrel placed yet, or a space waiting for its animal.
    if (!pet?.species) return pet?.world ? { status: 'waiting', ...base, ...space(pet) } : { status: 'new', ...base };
    arrive(pet.id, 'web');
    pet = await think(database, await settle(database, pet));
    const command = await database('family_pet_commands').where({ pet_id: pet.id }).orderBy('date_created', 'desc').select('id', 'type', 'status', 'message').first();
    const round = v => Math.round(v / 25) * 25;
    return {
      status: 'ok', ...base, rules: { ...base.rules, shop: shopFor(pet.species) }, pet: view(pet), coins: await balance(database, pet),
      ...space(pet),
      wearables: Object.fromEntries([...(json(pet.barrel) || []).map(i => i.id), ...(json(pet.wardrobe) || []).map(id => 'shop:' + id)]
        .filter(id => !id.startsWith('shop:') || !['food', 'tool', 'furniture', 'toy'].includes(RULES.shop[id.slice(5)]?.kind)).map(id => [id, slotsFor(id)])),
      // A rough area only: finding the pet is the game.
      away: pet.away_since ? { world: pet.world, x: round(pet.away_x), z: round(pet.away_z) } : null,
      command: command || null,
    };
  }

  const fail = (res, e) => {
    if (!e.status) console.error('pets:', e.message);
    if (e.code === '23505') return res.status(409).json({ error: 'One thing at a time. Refresh and try again.' });
    res.status(e.status || 503).json({ error: e.status ? e.message : 'Family Pets is temporarily unavailable.' });
  };
  const requestId = req => /^[0-9a-f-]{36}$/i.test(req.body?.requestId) ? req.body.requestId : null;
  const web = fn => async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      if (req.method !== 'GET' && req.get('Origin') !== ORIGIN) failure(403, 'Please use the family website.');
      const user = await sessionUser(database, req.get('X-Family-Session') || '', secret);
      if (!user) failure(401, 'Sign in with your email and PIN to see your pet.');
      await fn(req, res, user);
    } catch (e) { fail(res, e); }
  };
  const plugin = fn => async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const given = Buffer.from(req.get('X-Pets-Secret') || ''), wanted = Buffer.from(pluginSecret);
      if (!wanted.length || given.length !== wanted.length || !timingSafeEqual(given, wanted)) failure(403, 'Not allowed.');
      await fn(req, res);
    } catch (e) { fail(res, e); }
  };

  // The signed-in member's pet, locked for the length of one change.
  const mine = (user, fn) => database.transaction(async trx => {
    if (!allowed(user) || !linked(user)) failure(403, 'Family Pets is not open for this account yet.');
    const pet = await trx('family_pets').where({ user_id: user.id }).forUpdate().first();
    if (!pet?.species) failure(404, 'Bring a name-tagged animal into your space first.');
    return fn(trx, await settle(trx, pet));
  });

  async function queue(trx, pet, type, args) {
    if (!pet.world) failure(409, `Place your !pet barrel for ${pet.name} first.`);
    if (clock() - polled >= 15000) failure(503, 'The Minecraft server is offline, so the barrel is out of reach.');
    if (await trx('family_pet_commands').where({ pet_id: pet.id, status: 'pending' }).first()) failure(409, 'Still working on the last one. Give it a moment.');
    const [row] = await trx('family_pet_commands').insert({ pet_id: pet.id, type, args: JSON.stringify(args) }).returning('*');
    return row;
  }

  // Craft 2048 saves, open to every signed-in family member. The saved score and best come from the browser.
  const save2048 = row => ({ best: row?.best || 0, state: row ? json(row.state) : null, at: row ? Number(row.played_at) : 0 });
  const row2048 = user => database('family_pet_games').where({ user_id: user.id, game: '2048' }).first();
  router.get('/pets/game/2048', web(async (_req, res, user) => res.json(save2048(await row2048(user)))));
  router.post('/pets/game/2048', web(async (req, res, user) => {
    const { best, at } = req.body || {}, state = clean2048(req.body?.state);
    if (state === undefined || !(int(best, 5000000) >= 0) || !Number.isSafeInteger(at) || at < 0) failure(400, 'That save could not be read.');
    const played = Math.min(at, clock() + 60000);
    // The newest game wins; the best score only ever goes up.
    await database.raw(`INSERT INTO family_pet_games AS g (user_id, game, state, best, played_at) VALUES (?, '2048', ?::jsonb, ?, ?)
      ON CONFLICT (user_id, game) DO UPDATE SET best = GREATEST(g.best, EXCLUDED.best),
      state = CASE WHEN EXCLUDED.played_at >= g.played_at THEN EXCLUDED.state ELSE g.state END,
      played_at = GREATEST(g.played_at, EXCLUDED.played_at)`, [user.id, JSON.stringify(state), best, played]);
    res.json(save2048(await row2048(user)));
  }));

  // Coins are paid on the score this server gets by playing the moves again, never on one the browser states.
  // shortcut: the browser picks the seed, so a script could still play for someone; the daily limit bounds it.
  router.post('/pets/game/2048/finish', web(async (req, res, user) => {
    const run = cleanRun(req.body);
    if (!run) failure(400, 'That game could not be read.');
    const game = replay2048(run.seed, run.moves);
    if (!game) failure(400, 'That game does not add up.');
    const { pointsPerCoin, paidPerDay } = RULES.game2048;
    res.json(await mine(user, async (trx, pet) => {
      const key = `2048:${run.seed}`, reason = `2048 ${dayOf(clock())}`;
      const paid = Number((await trx('family_pet_ledger').where({ pet_id: pet.id, reason }).count('* as n').first()).n);
      const done = { coins: 0, paid, limit: paidPerDay };
      if (await trx('family_pet_ledger').where({ key }).first()) return { ...done, already: true };
      const coins = Math.floor(game.score / pointsPerCoin);
      if (!coins || paid >= paidPerDay) return done;
      await ledger(trx, pet, coins, reason, key);
      return { ...done, coins, paid: paid + 1 };
    }));
  }));

  router.get('/pets/me', web(async (_req, res, user) => res.json(await state(user))));

  router.post('/pets/care', web(async (req, res, user) => {
    const action = req.body?.action;
    if (!['bathe', 'walk', 'play', 'pet', 'water'].includes(action)) failure(400, 'Unknown action.');
    const done = await mine(user, async (trx, pet) => {
      const barrel = json(pet.barrel) || [];
      if (action === 'bathe' && !pet.away_since && !has(barrel, 'shop:brush') && !has(barrel, 'brush')) failure(409, `Put a brush in ${pet.name}'s barrel first.`);
      if (action === 'play' && !(json(pet.barrel) || []).some(i => RULES.shop[i.id.slice(5)]?.kind === 'toy')) failure(409, `Put a toy in ${pet.name}'s barrel first.`);
      return applyCare(trx, pet, action, undefined, requestId(req));
    });
    res.json({ ...done, state: await state(user) });
  }));

  router.post('/pets/train', web(async (req, res, user) => {
    const done = await mine(user, (trx, pet) => applyPractice(trx, pet, req.body?.trick, requestId(req)));
    res.json({ ...done, state: await state(user) });
  }));

  router.post('/pets/place', web(async (req, res, user) => {
    const id = req.body?.item, item = own(RULES.shop, id), x = req.body?.x, z = req.body?.z;
    if (item?.kind !== 'furniture') failure(400, 'That can’t be placed.');
    if (![x, z].every(n => Number.isInteger(n) && n >= 0 && n < 9)) failure(400, 'Pick a spot on the floor.');
    await mine(user, async (trx, pet) => {
      if (!has(json(pet.barrel) || [], 'shop:' + id)) failure(409, 'Buy it first: it has to be in the barrel.');
      await queue(trx, pet, 'place', { item: id, material: item.material, label: item.label, dx: x - 4, dz: z - 4 });
    });
    res.status(202).json({ state: await state(user) });
  }));

  router.post('/pets/feed', web(async (req, res, user) => {
    const food = req.body?.food;
    await mine(user, async (trx, pet) => {
      care(pet, 'feed', clock(), food); // refuse now rather than after taking it from the barrel
      if (!has(json(pet.barrel) || [], food)) failure(409, 'That food is not in the barrel.');
      await queue(trx, pet, 'feed', { food });
    });
    res.status(202).json({ state: await state(user) });
  }));

  router.post('/pets/buy', web(async (req, res, user) => {
    const id = req.body?.item;
    await mine(user, async (trx, pet) => {
      const item = own(shopFor(pet.species), id);
      if (!item) failure(400, 'That is not in the shop.');
      const wear = item.kind === 'accessory', closet = json(pet.wardrobe) || [];
      if (wear && closet.includes(id)) failure(409, 'That is already in the closet.');
      if (await balance(trx, pet) < item.price) failure(409, 'Not enough coins.');
      // A look is only a picture, so it goes straight to the closet, Minecraft server or not.
      if (wear) {
        await trx('family_pets').where({ id: pet.id }).update({ wardrobe: JSON.stringify([...closet, id]) });
        return ledger(trx, pet, -item.price, `bought ${id}`, `buy:${pet.id}:${id}`);
      }
      const row = await queue(trx, pet, 'deliver', { item: id, material: item.material, label: item.label, price: item.price, plain: !!item.plain });
      await ledger(trx, pet, -item.price, `bought ${id}`, `buy:${row.id}`);
    });
    res.status(202).json({ state: await state(user) });
  }));

  router.post('/pets/trade', web(async (req, res, user) => {
    const diamonds = req.body?.diamonds;
    if (!(int(diamonds, 64) > 0)) failure(400, 'Trade between 1 and 64 diamonds.');
    await mine(user, async (trx, pet) => {
      if (!(json(pet.barrel) || []).some(i => i.id === 'diamond' && i.count >= diamonds)) failure(409, 'Not enough diamonds in the barrel.');
      await queue(trx, pet, 'trade', { diamonds });
    });
    res.status(202).json({ state: await state(user) });
  }));

  router.post('/pets/wear', web(async (req, res, user) => {
    const slot = req.body?.slot, id = req.body?.item ?? null;
    if (!SLOTS.includes(slot)) failure(400, 'Pick where it goes.');
    await mine(user, async (trx, pet) => {
      const worn = { ...dressed(pet).wearing };
      if (id === null) delete worn[slot];
      else {
        if (typeof id !== 'string' || !/^(shop:)?[a-z0-9_]{1,64}$/.test(id) || !have(pet, id)) failure(409, 'Keep it in the barrel to wear it.');
        if (!slotsFor(id).includes(slot)) failure(400, 'That doesn’t go there.');
        for (const [other, on] of Object.entries(worn)) if (on === id) delete worn[other];
        worn[slot] = id;
      }
      await trx('family_pets').where({ id: pet.id }).update({ outfit: JSON.stringify(worn) });
    });
    res.json({ state: await state(user) });
  }));

  // ---- The Minecraft plugin ----
  async function member(db, uuid) {
    if (typeof uuid !== 'string' || !/^[0-9a-f-]{36}$/i.test(uuid)) failure(400, 'Bad player id.');
    const user = await db('family_users').where('mc_java_uuid', uuid).orWhere('mc_bedrock_uuid', uuid).first();
    if (!user || !allowed(user)) failure(403, 'Family Pets is not open for this player yet.');
    return user;
  }
  const playersPet = async (trx, uuid) => {
    const user = await member(trx, uuid);
    const pet = await trx('family_pets').where({ user_id: user.id }).forUpdate().first();
    if (!pet?.species) failure(404, 'You have no pet yet.');
    return settle(trx, pet);
  };

  router.get('/pets/server/state', plugin(async (req, res) => {
    polled = clock();
    // The plugin says whose owner is beside the space, and where someone else is.
    for (const [key, list] of Object.entries({ near: 'near', stranger: 'strangers', scared: 'scared', noise: 'noise', busy: 'busy' }).map(([k, q]) => [k, req.query?.[q]])) {
      for (const id of String(list || '').split(',').filter(Boolean).slice(0, 50)) key === 'near' ? arrive(id, key) : seen(id)[key] = clock();
    }
    const rows = await database('family_pets').join('family_users', 'family_users.id', 'family_pets.user_id')
      .select('family_pets.*', 'family_users.mc_java_uuid', 'family_users.mc_bedrock_uuid');
    const pets = [];
    for (const row of rows) {
      const pet = await think(database, await settle(database, row));
      pets.push({
        ...view(pet), owners: [row.mc_java_uuid, row.mc_bedrock_uuid].filter(Boolean),
        foods: RULES.species[pet.species]?.foods || [], favorite: RULES.species[pet.species]?.favorite || '',
        home: pet.world ? { world: pet.world, x: pet.x, y: pet.y, z: pet.z } : null,
        away: pet.away_since ? { x: pet.away_x, z: pet.away_z } : null,
      });
    }
    const commands = await database('family_pet_commands').where({ status: 'pending' }).orderBy('date_created').select('id', 'pet_id as pet', 'type', 'args');
    res.json({ pets, commands: commands.map(c => ({ ...c, args: json(c.args) })) });
  }));

  // A placed !pet barrel. The row is the player's space, with or without a pet in it yet.
  router.post('/pets/server/claim', plugin(async (req, res) => {
    const { uuid, world } = req.body || {}, x = int(req.body?.x), y = int(req.body?.y, 2000), z = int(req.body?.z);
    if (typeof world !== 'string' || !/^[A-Za-z0-9_./-]{1,64}$/.test(world) || x === null || y === null || z === null) failure(400, 'Bad position.');
    const result = await database.transaction(async trx => {
      const user = await member(trx, uuid), now = new Date(clock());
      let pet = await trx('family_pets').where({ user_id: user.id }).forUpdate().first();
      if (pet?.species) pet = await settle(trx, pet);
      if (pet?.away_since) failure(409, `Bring ${pet.name} home first.`);
      const others = await trx('family_pets').where({ world });
      if (others.some(o => o.user_id !== user.id && Math.abs(o.x - x) < 9 && Math.abs(o.z - z) < 9 && Math.abs(o.y - y) < 7)) failure(409, 'That overlaps another pet space. Move a little further away.');
      const patch = { world, x, y, z, room: null, barrel: JSON.stringify([]), behavior: null };
      if (!pet) {
        [pet] = await trx('family_pets').insert({ user_id: user.id, ...patch, hunger: 70, hygiene: 70, happiness: 70, energy: 100, stats_at: now, last_care_at: now }).returning('*');
      } else {
        // A pet that had no home gets a fresh seven days.
        if (!pet.world) Object.assign(patch, statsAt(pet, clock()), { stats_at: now, last_care_at: now });
        await trx('family_pets').where({ id: pet.id }).update(patch);
      }
      return { pet: pet.id, name: pet.name || null };
    });
    res.json(result);
  }));

  // A name-tagged animal in an empty space becomes that player's pet.
  router.post('/pets/server/adopt', plugin(async (req, res) => {
    const { uuid, variant, adult } = req.body || {};
    const species = own(RULES.species, req.body?.species) && req.body.species, petName = name(req.body?.name);
    if (!species || !petName) failure(400, 'That animal can’t be a pet.');
    if (variant != null && !/^[a-z0-9_:]{1,64}$/.test(variant)) failure(400, 'Bad variant.');
    const result = await database.transaction(async trx => {
      const user = await member(trx, uuid), now = new Date(clock());
      const pet = await trx('family_pets').where({ user_id: user.id }).forUpdate().first();
      if (!pet?.world) failure(409, 'Place your !pet barrel first.');
      if (pet.species) failure(409, `You already have ${pet.name}.`);
      const traits = rollTraits();
      await trx('family_pets').where({ id: pet.id }).update({
        species, name: petName, variant: variant || null, personality: traits.primary, traits: JSON.stringify(traits),
        friendship: 0, trust: BRAIN.trust.start, familiarity: 0, tricks: JSON.stringify({}), behavior: null, thirst: 70, social: 70, exercise: 70,
        memory: JSON.stringify({ ...blank({ disliked: dislikes(species) }), milestones: [{ day: dayOf(clock()), text: 'came to live with you' }] }),
        hunger: 70, hygiene: 70, happiness: 70, energy: 100, stats_at: now, last_care_at: now,
        care_days: adult ? RULES.adultAfterCareDays : 0, // a grown animal stays grown
      });
      return { message: `${petName} is your pet now.` };
    });
    res.status(201).json(result);
  }));

  router.post('/pets/server/unclaim', plugin(async (req, res) => {
    const result = await database.transaction(async trx => {
      const user = await member(trx, req.body?.uuid);
      let pet = await trx('family_pets').where({ user_id: user.id }).forUpdate().first();
      if (!pet) failure(404, 'You have no pet space.');
      if (pet.species) pet = await settle(trx, pet);
      if (pet.away_since) failure(409, `Bring ${pet.name} home first.`);
      await trx('family_pets').where({ id: pet.id }).update({ world: null, x: null, y: null, z: null, room: null, barrel: JSON.stringify([]) });
      return { name: pet.name || null };
    });
    res.json(result);
  }));

  router.post('/pets/server/room', plugin(async (req, res) => {
    const patch = {};
    if (req.body?.room !== undefined) { const room = cleanRoom(req.body.room); if (!room) failure(400, 'Bad room.'); patch.room = JSON.stringify(room); }
    if (req.body?.barrel !== undefined) { const barrel = cleanBarrel(req.body.barrel); if (!barrel) failure(400, 'Bad barrel.'); patch.barrel = JSON.stringify(barrel); }
    if (!/^[0-9a-f-]{36}$/i.test(req.body?.pet) || !Object.keys(patch).length) failure(400, 'Nothing to save.');
    if (patch.room) {
      const old = (await database('family_pets').where({ id: req.body.pet }).first())?.room;
      if (old && JSON.stringify(json(old).cells) !== JSON.stringify(req.body.room.cells)) seen(req.body.pet).changed = clock();
    }
    await database('family_pets').where({ id: req.body.pet }).whereNotNull('world').update(patch);
    res.json({ ok: true });
  }));

  router.post('/pets/server/care', plugin(async (req, res) => {
    const { uuid, action, food } = req.body || {};
    if (!['feed', 'bathe', 'play', 'pet', 'water'].includes(action)) failure(400, 'Unknown action.');
    res.json(await database.transaction(async trx => applyCare(trx, await playersPet(trx, uuid), action, food, requestId(req))));
  }));

  // A trick's name said near the pet.
  router.post('/pets/server/cue', plugin(async (req, res) => {
    const word = String(req.body?.word || '').toLowerCase();
    const trick = BRAIN.tricks.find(t => t.label.toLowerCase() === word);
    if (!trick) failure(400, 'Unknown trick.');
    res.json(await database.transaction(async trx => applyPractice(trx, await playersPet(trx, req.body?.uuid), trick.id, requestId(req))));
  }));

  // Someone other than the owner was kind, or unkind, to a pet. It remembers who.
  router.post('/pets/server/met', plugin(async (req, res) => {
    const { uuid, pet: id, kind, who } = req.body || {};
    if (!/^[0-9a-f-]{36}$/i.test(id) || !/^[0-9a-f-]{36}$/i.test(uuid) || !['stroke', 'hit'].includes(kind)) failure(400, 'Bad report.');
    const result = await database.transaction(async trx => {
      const pet = await trx('family_pets').where({ id }).forUpdate().first();
      if (!pet?.species) failure(404, 'No such pet.');
      const now = clock(), name = String(who || 'someone').slice(0, 32);
      let memory = blank(json(pet.memory));
      const old = memory.relations[uuid];
      if (old?.at > now - 60000) return { message: `${pet.name} already said hello.` };
      memory = relate(memory, uuid, { name, kind: 'player', affinity: kind === 'hit' ? -3 : BRAIN.familiarity.otherPerMeeting, meeting: true }, now);
      if (kind === 'hit') memory = remember(memory, 'hit', name, -1, now);
      await trx('family_pets').where({ id }).update({ memory: JSON.stringify(memory), ...(kind === 'hit' ? { trust: trusting(pet.trust, 'hit') } : {}) });
      return { message: kind === 'hit' ? `${pet.name} flinched.` : `${pet.name} lets you say hello.` };
    });
    res.json(result);
  }));

  router.post('/pets/server/return', plugin(async (req, res) => {
    const result = await database.transaction(async trx => {
      const pet = await playersPet(trx, req.body?.uuid);
      if (!pet.away_since) failure(409, `${pet.name} is already home.`);
      if (req.body?.food !== RULES.species[pet.species].favorite) failure(409, `${pet.name} wants their favorite food.`);
      const now = new Date(clock()), stats = statsAt(pet, clock());
      for (const key of Object.keys(stats)) stats[key] = Math.max(stats[key], RULES.returnStatFloor);
      stats.trust = trusting(pet.trust, 'return');
      await trx('family_pets').where({ id: pet.id }).update({ ...stats, stats_at: now, last_care_at: now, away_since: null, away_x: null, away_z: null });
      return { message: `${pet.name} is coming home.` };
    });
    res.json(result);
  }));

  // The plugin says how a command went. Applied once: a repeat of the same report changes nothing.
  router.post('/pets/server/result', plugin(async (req, res) => {
    const { id, ok } = req.body || {};
    if (!/^[0-9a-f-]{36}$/i.test(id) || typeof ok !== 'boolean') failure(400, 'Bad result.');
    const barrel = req.body.barrel === undefined ? null : cleanBarrel(req.body.barrel);
    await database.transaction(async trx => {
      const command = await trx('family_pet_commands').where({ id }).forUpdate().first();
      if (!command || command.status !== 'pending') return;
      const pet = await trx('family_pets').where({ id: command.pet_id }).forUpdate().first();
      const args = json(command.args);
      let message = typeof req.body.message === 'string' ? req.body.message.slice(0, 200) : '';
      if (barrel) await trx('family_pets').where({ id: pet.id }).update({ barrel: JSON.stringify(barrel) });
      if (command.type === 'feed' && ok) {
        // The food is already eaten, so a pet that filled up meanwhile is not an error.
        try { message = (await applyCare(trx, pet, 'feed', args.food)).message; } catch (e) { if (!e.status) throw e; message = e.message; }
      }
      if (command.type === 'trade' && ok) {
        const coins = args.diamonds * RULES.coinsPerDiamond;
        await ledger(trx, pet, coins, `traded ${args.diamonds} diamonds`, `trade:${id}`);
        message = `Traded ${args.diamonds} diamonds for ${coins} coins.`;
      }
      if (command.type === 'place' && ok) message = `${args.label} is in the room.`;
      if (command.type === 'deliver') {
        if (ok) message = `${args.label} is in the barrel.`;
        else await ledger(trx, pet, args.price, `refund ${args.item}`, `refund:${id}`);
      }
      await trx('family_pet_commands').where({ id }).update({ status: ok ? 'done' : 'failed', message, updated_at: new Date(clock()) });
    });
    res.json({ ok: true });
  }));
}
