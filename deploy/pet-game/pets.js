// Family Pets API. The database is the record; this file owns every game rule.
// /pets/* is for the signed-in website, /pets/server/* for the FamilyPets Minecraft plugin (shared secret).
import { existsSync, readFileSync } from 'node:fs';
import { randomInt, timingSafeEqual } from 'node:crypto';
import { BRAIN, befriend, choose, emotion, reaction, rollTraits } from './behavior.js';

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
  for (const [key, rate] of Object.entries(RULES.decayPerHour)) out[key] = clamp(pet[key] - rate * hours);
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
    s.hunger += treat ? f.treatHunger : favorite ? f.favoriteHunger : f.hunger;
    if (treat) s.happiness += f.treatHappiness;
    if (favorite) s.happiness += f.favoriteHappiness;
    message = favorite ? `${pet.name} loved that.` : `${pet.name} ate it up.`;
  } else if (action === 'bathe') {
    if (s.hygiene >= RULES.bathe.cleanAt) failure(409, `${pet.name} is already clean.`);
    s.hygiene = 100; s.happiness += RULES.bathe.happiness;
    message = `${pet.name} is squeaky clean.`;
  } else if (action === 'walk' || action === 'play') {
    const rule = RULES[action], column = action === 'walk' ? 'walked_at' : 'played_at';
    const wait = Math.ceil((time(pet[column]) + rule.cooldownMinutes * 60000 - now) / 60000);
    if (wait > 0) failure(409, `${pet.name} needs a rest. Try again in ${wait} min.`);
    if (s.energy < rule.minEnergy) failure(409, `${pet.name} is too tired.`);
    s.energy += rule.energy; s.happiness += rule.happiness; s.hygiene += rule.hygiene || 0;
    patch[column] = new Date(now);
    message = action === 'walk' ? `${pet.name} had a great walk.` : `${pet.name} had fun playing.`;
  } else if (action === 'pet') {
    s.happiness += BRAIN.friendship.petHappiness * worth;
    message = worth < 0.2 ? `${pet.name} has had plenty of fuss for now.` : `${pet.name} enjoyed that.`;
  } else failure(400, 'Unknown action.');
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
  if (!room || !Array.isArray(room.palette) || room.palette.length > 128 || !Array.isArray(room.cells) || room.cells.length !== ROOM_CELLS) return null;
  if (!room.cells.every(c => Number.isInteger(c) && c >= 0 && c <= room.palette.length)) return null;
  if (!room.palette.every(p => p && /^[a-z0-9_]{1,64}$/.test(p.n) && /^#[0-9a-f]{6}$/.test(p.c) && p.h > 0 && p.h <= 1)) return null;
  return { palette: room.palette.map(p => ({ n: p.n, c: p.c, h: p.h, s: p.s ? 1 : 0 })), cells: room.cells };
}
const has = (barrel, id) => barrel.some(i => i.id === id && i.count > 0);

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

  async function applyCare(trx, pet, action, food) {
    const now = clock(), today = dayOf(now);
    const bond = befriend(pet.friendship, json(pet.memory), action, today, food);
    const { patch, message } = care(pet, action, now, food, bond.worth);
    Object.assign(patch, {
      friendship: bond.friendship, memory: JSON.stringify(bond.memory),
      behavior: JSON.stringify({ ...reaction(action, now), recent: json(pet.behavior)?.recent || {} }),
    });
    let coins = 0;
    // Petting is free and instant, so it does not count as the day's care.
    if (action !== 'pet' && pet.care_day !== today) {
      patch.care_day = today; patch.care_days = pet.care_days + 1;
      coins = RULES.dailyCoins;
      await ledger(trx, pet, coins, 'daily care', `daily:${pet.id}:${today}`);
    }
    await trx('family_pets').where({ id: pet.id }).update(patch);
    return { message, coins };
  }

  // Who is around, from the plugin's polls and from the website being open.
  const presence = new Map();
  const seen = id => presence.get(id) || presence.set(id, {}).get(id);
  function context(pet) {
    const now = clock(), p = seen(pet.id), room = json(pet.room), blocks = new Set((room?.cells || []).map(c => room.palette[c - 1]?.n));
    const owner = now - (p.near || -Infinity) < 6000 || now - (p.web || -Infinity) < 20000;
    return {
      owner, arrived: owner && now - (p.since || -Infinity) < 20000, stranger: now - (p.stranger || -Infinity) < 6000,
      toy: (json(pet.barrel) || []).some(i => RULES.shop[i.id.slice(5)]?.kind === 'toy'),
      bed: [...blocks].some(n => n?.endsWith('_bed')),
      furniture: (room?.palette || []).some(b => blocks.has(b.n) && (b.s || b.h < 1 || b.n.endsWith('_bed'))),
    };
  }
  function arrive(id, key) {
    const now = clock(), p = seen(id);
    // A return counts after a minute away.
    if (!(now - Math.max(p.near || 0, p.web || 0) < 60000)) p.since = now;
    p[key] = now;
  }

  // Gives a pet its personality if it has none, and picks its next behavior when the last one is over.
  async function think(db, pet) {
    if (!pet.species) return pet;
    if (!pet.traits) {
      const traits = rollTraits(undefined, pet.personality);
      await db('family_pets').where({ id: pet.id }).whereNull('traits').update({ traits: JSON.stringify(traits), personality: traits.primary });
      pet = await db('family_pets').where({ id: pet.id }).select('*').first().then(row => ({ ...pet, ...row }));
    }
    if (!pet.world || pet.away_since) return pet;
    const now = clock(), old = json(pet.behavior);
    if (old && old.until > now) return pet;
    const next = choose({
      species: pet.species, traits: json(pet.traits), friendship: pet.friendship, stats: statsAt(pet, now),
      memory: json(pet.memory), recent: old?.recent, last: old?.id,
    }, context(pet), now);
    const behavior = { ...next, recent: { ...old?.recent, [next.id]: now } };
    // Only if nobody else has chosen in the meantime.
    const changed = await db('family_pets').where({ id: pet.id }).whereRaw("coalesce(behavior->>'until', '0') = ?", [String(old?.until || 0)]).update({ behavior: JSON.stringify(behavior) });
    if (changed) return { ...pet, behavior };
    return { ...pet, behavior: (await db('family_pets').where({ id: pet.id }).first()).behavior };
  }

  const view = pet => {
    const stats = statsAt(pet, clock()), traits = json(pet.traits), memory = json(pet.memory), behavior = json(pet.behavior);
    const food = Object.entries(memory?.foods || {}).sort((a, b) => b[1] - a[1])[0];
    let doing = null;
    if (behavior && !pet.away_since) {
      const { recent, ...rest } = behavior;
      doing = rest;
    }
    return {
      friendship: Math.floor(pet.friendship || 0), doing,
      nature: traits ? { primary: traits.primary, secondary: traits.secondary } : null,
      feeling: traits ? emotion(stats, context(pet), traits) : null,
      usualFood: food && food[1] >= 3 ? food[0] : null, milestones: (memory?.milestones || []).slice(-5),
      id: pet.id, name: pet.name, species: pet.species, variant: pet.variant, personality: pet.personality, accessory: pet.accessory,
      adult: pet.care_days >= RULES.adultAfterCareDays, careDays: pet.care_days,
      stats: Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, Math.round(v)])),
    };
  };

  async function state(user) {
    const base = { serverOnline: clock() - polled < 15000, rules: { species: RULES.species, shop: RULES.shop, coinsPerDiamond: RULES.coinsPerDiamond, dailyCoins: RULES.dailyCoins, adultAfterCareDays: RULES.adultAfterCareDays } };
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
      status: 'ok', ...base, pet: view(pet), coins: await balance(database, pet),
      ...space(pet),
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

  router.get('/pets/me', web(async (_req, res, user) => res.json(await state(user))));

  router.post('/pets/care', web(async (req, res, user) => {
    const action = req.body?.action;
    if (!['bathe', 'walk', 'play', 'pet'].includes(action)) failure(400, 'Unknown action.');
    const done = await mine(user, async (trx, pet) => {
      if (action === 'play' && !(json(pet.barrel) || []).some(i => RULES.shop[i.id.slice(5)]?.kind === 'toy')) failure(409, `Put a toy in ${pet.name}'s barrel first.`);
      return applyCare(trx, pet, action);
    });
    res.json({ ...done, state: await state(user) });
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
    const id = req.body?.item, item = own(RULES.shop, id);
    if (!item) failure(400, 'That is not in the shop.');
    await mine(user, async (trx, pet) => {
      if (await balance(trx, pet) < item.price) failure(409, 'Not enough coins.');
      const row = await queue(trx, pet, 'deliver', { item: id, material: item.material, label: item.label, price: item.price });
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
    const id = req.body?.item ?? null;
    await mine(user, async (trx, pet) => {
      if (id !== null && (own(RULES.shop, id)?.kind !== 'accessory' || !has(json(pet.barrel) || [], 'shop:' + id))) failure(409, 'Keep it in the barrel to wear it.');
      await trx('family_pets').where({ id: pet.id }).update({ accessory: id });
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
    for (const [key, list] of [['near', req.query?.near], ['stranger', req.query?.strangers]]) {
      for (const id of String(list || '').split(',').filter(Boolean).slice(0, 50)) key === 'near' ? arrive(id, key) : seen(id).stranger = clock();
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
        friendship: 0, behavior: null, memory: JSON.stringify({ milestones: [{ day: dayOf(clock()), text: 'came to live with you' }] }),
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
    await database('family_pets').where({ id: req.body.pet }).whereNotNull('world').update(patch);
    res.json({ ok: true });
  }));

  router.post('/pets/server/care', plugin(async (req, res) => {
    const { uuid, action, food } = req.body || {};
    if (!['feed', 'bathe', 'play', 'pet'].includes(action)) failure(400, 'Unknown action.');
    res.json(await database.transaction(async trx => applyCare(trx, await playersPet(trx, uuid), action, food)));
  }));

  router.post('/pets/server/return', plugin(async (req, res) => {
    const result = await database.transaction(async trx => {
      const pet = await playersPet(trx, req.body?.uuid);
      if (!pet.away_since) failure(409, `${pet.name} is already home.`);
      if (req.body?.food !== RULES.species[pet.species].favorite) failure(409, `${pet.name} wants their favorite food.`);
      const now = new Date(clock()), stats = statsAt(pet, clock());
      for (const key of Object.keys(stats)) stats[key] = Math.max(stats[key], RULES.returnStatFloor);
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
      if (command.type === 'deliver') {
        if (ok) message = `${args.label} is in the barrel.`;
        else await ledger(trx, pet, args.price, `refund ${args.item}`, `refund:${id}`);
      }
      await trx('family_pet_commands').where({ id }).update({ status: ok ? 'done' : 'failed', message, updated_at: new Date(clock()) });
    });
    res.json({ ok: true });
  }));
}
