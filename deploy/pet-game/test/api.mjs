// The API against a real PostgreSQL: the whole life of a pet. Run with test.sh.
import assert from 'node:assert/strict';
import { app, database, SECRET, PLUGIN, RULES } from './harness.mjs';
import { replay2048 } from './pets.js';
import { issueSession } from './hub-session.js';

let now = Date.parse('2027-01-10T18:00:00Z');
const call = app({ now: () => now });
const later = hours => { now += hours * 3600000; };
const user = async name => database('family_users').where({ name }).first();
const [carter, stranger] = [await user('Carter'), await user('Stranger')];
const web = u => ({ 'X-Family-Session': issueSession(u, SECRET, now), Origin: 'https://fam.xgold.tech' });
const bot = { 'X-Pets-Secret': PLUGIN };
const me = async () => (await call('GET', '/pets/me', web(carter))).data;
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.data)); return r.data; };
const no = (r, status, pattern) => { assert.equal(r.status, status, JSON.stringify(r.data)); if (pattern) assert.match(r.data.error, pattern); };
const uuid = carter.mc_java_uuid;
const pending = async () => ok(await call('GET', '/pets/server/state', bot)).commands;
const report = (id, good, barrel, message) => call('POST', '/pets/server/result', bot, { id, ok: good, barrel, message });
const barrel = [{ id: 'carrot', count: 4 }, { id: 'diamond', count: 3 }, { id: 'shop:brush', count: 1 }];

// Who gets in
no(await call('GET', '/pets/me', {}), 401);
assert.equal(ok(await call('GET', '/pets/me', web(stranger))).status, 'closed');
no(await call('POST', '/pets/care', web(stranger), { action: 'bathe' }), 403);
no(await call('GET', '/pets/server/state', { 'X-Pets-Secret': 'wrong-plugin-secret' }), 403);
no(await call('POST', '/pets/care', { ...web(carter), Origin: 'https://evil.example' }, { action: 'bathe' }), 403);

// Place the barrel: a space with no pet in it yet
const uuidAdopt = { uuid, species: 'rabbit', name: 'Clover', variant: 'brown', adult: false };
assert.equal((await me()).status, 'new');
no(await call('POST', '/pets/server/adopt', bot, uuidAdopt), 409, /barrel/);
await pending();
ok(await call('POST', '/pets/server/claim', bot, { uuid, world: 'world', x: 100, y: 65, z: -40 }));
let state = await me();
assert.equal(state.status, 'waiting'); assert.equal(state.home.x, 100);
no(await call('POST', '/pets/feed', web(carter), { food: 'carrot' }), 404, /name-tagged/);
const id = ok(await call('GET', '/pets/server/state', bot)).pets[0].id;
ok(await call('POST', '/pets/server/room', bot, { pet: id, barrel, room: { palette: [{ n: 'oak_planks', c: '#aa8855', h: 1, b: 'axis=y' }], cells: Array(486).fill(1) } }));
no(await call('POST', '/pets/server/room', bot, { pet: id, room: { palette: [{ n: 'oak_planks', c: '#aa8855', h: 1, b: '<x>' }], cells: Array(486).fill(1) } }), 400);
no(await call('POST', '/pets/server/room', bot, { pet: id, barrel: [{ id: 'bad id', count: 1 }] }), 400);
assert.equal((await me()).room.cells.length, 486);

// Bring a name-tagged animal in
no(await call('POST', '/pets/server/adopt', bot, { ...uuidAdopt, species: 'constructor' }), 400);
no(await call('POST', '/pets/server/adopt', bot, { ...uuidAdopt, uuid: stranger.mc_java_uuid }), 403);
ok(await call('POST', '/pets/server/adopt', bot, uuidAdopt), 201);
no(await call('POST', '/pets/server/adopt', bot, uuidAdopt), 409, /already/);
state = await me();
assert.equal(state.status, 'ok'); assert.equal(state.pet.name, 'Clover'); assert.equal(state.pet.variant, 'brown'); assert.equal(state.pet.adult, false); assert.equal(state.coins, 0);
assert.deepEqual(state.barrel, barrel); assert.equal(state.serverOnline, true);

// Web feeding goes through the barrel, once
ok(await call('POST', '/pets/feed', web(carter), { food: 'carrot' }), 202);
no(await call('POST', '/pets/feed', web(carter), { food: 'carrot' }), 409, /Still working/);
let [command] = await pending();
assert.equal(command.type, 'feed'); assert.equal(command.args.food, 'carrot');
const left = [{ id: 'carrot', count: 3 }, { id: 'diamond', count: 3 }, { id: 'shop:brush', count: 1 }];
ok(await report(command.id, true, left));
ok(await report(command.id, true, left)); // a repeated report
state = await me();
assert.equal(state.coins, RULES.dailyCoins, 'first care of the day pays once');
assert.equal(state.pet.stats.hunger, 100); assert.equal(state.command.status, 'done');

// Bathe, walk: no second daily reward
later(12);
assert.equal(ok(await call('POST', '/pets/care', web(carter), { action: 'bathe' })).coins, RULES.dailyCoins, 'next day');
assert.equal(ok(await call('POST', '/pets/care', web(carter), { action: 'walk' })).coins, 0);
no(await call('POST', '/pets/care', web(carter), { action: 'walk' }), 409, /rest/);
no(await call('POST', '/pets/care', web(carter), { action: 'play' }), 409, /toy/);

// Diamonds to coins, then shopping
await pending();
no(await call('POST', '/pets/trade', web(carter), { diamonds: 9 }), 409);
ok(await call('POST', '/pets/trade', web(carter), { diamonds: 2 }), 202);
[command] = await pending();
ok(await report(command.id, true, [{ id: 'carrot', count: 3 }, { id: 'diamond', count: 1 }]));
ok(await report(command.id, true));
const rich = (await me()).coins;
assert.equal(rich, RULES.dailyCoins * 2 + 2 * RULES.coinsPerDiamond);
no(await call('POST', '/pets/buy', web(carter), { item: 'yacht' }), 400);
ok(await call('POST', '/pets/buy', web(carter), { item: 'ball' }), 202);
assert.equal((await me()).coins, rich - RULES.shop.ball.price, 'held while waiting');
[command] = await pending();
ok(await report(command.id, false, undefined, 'The barrel is full.'));
assert.equal((await me()).coins, rich, 'refunded');
await pending();
// A look is bought once, straight into the closet; real gear is worn while it is in the barrel
ok(await call('POST', '/pets/buy', web(carter), { item: 'hat' }), 202);
assert.deepEqual((await me()).pet.wardrobe, ['hat']);
assert.equal((await me()).coins, rich - RULES.shop.hat.price);
no(await call('POST', '/pets/buy', web(carter), { item: 'hat' }), 409, /closet/);
ok(await call('POST', '/pets/wear', web(carter), { slot: 'head', item: 'shop:hat' }));
assert.deepEqual((await me()).pet.outfit, { head: 'hat' });
no(await call('POST', '/pets/wear', web(carter), { slot: 'head', item: 'shop:bow' }), 409);
no(await call('POST', '/pets/wear', web(carter), { slot: 'feet', item: 'shop:hat' }), 400);
no(await call('POST', '/pets/wear', web(carter), { slot: 'tail', item: 'shop:hat' }), 400);
await database('family_pets').update({ barrel: JSON.stringify([{ id: 'diamond_helmet', count: 1 }, { id: 'saddle', count: 1 }, { id: 'oak_planks', count: 2 }, { id: 'shop:ball', count: 1 }]) });
ok(await call('POST', '/pets/wear', web(carter), { slot: 'back', item: 'saddle' }));
ok(await call('POST', '/pets/wear', web(carter), { slot: 'head', item: 'diamond_helmet' }));
assert.deepEqual((await me()).pet.outfit, { head: 'diamond_helmet', back: 'saddle' });
assert.deepEqual((await me()).wearables.diamond_helmet, ['head', 'held']);
no(await call('POST', '/pets/wear', web(carter), { slot: 'head', item: 'saddle' }), 400);
ok(await call('POST', '/pets/wear', web(carter), { slot: 'head', item: 'oak_planks' }));
ok(await call('POST', '/pets/wear', web(carter), { slot: 'back', item: null }));
assert.deepEqual((await me()).pet.outfit, { head: 'oak_planks' });
await database('family_pets').update({ barrel: JSON.stringify([{ id: 'shop:ball', count: 1 }]) });
assert.deepEqual((await me()).pet.outfit, {}, 'gear taken out of the barrel comes off');
ok(await call('POST', '/pets/care', web(carter), { action: 'play' }));

// Server offline
later(1);
no(await call('POST', '/pets/buy', web(carter), { item: 'ball' }), 503, /offline/);

// Neglect, the search, and coming home
later(24 * 7 + 1);
state = await me();
assert.ok(state.away, 'ran away'); assert.equal(Math.abs(state.away.x % 25), 0);
no(await call('POST', '/pets/care', web(carter), { action: 'bathe' }), 409, /ran away/);
const searching = ok(await call('GET', '/pets/server/state', bot)).pets[0];
const distance = Math.hypot(searching.away.x - 100, searching.away.z + 40);
assert.ok(distance >= 99 && distance <= 301, 'lost ' + distance + ' blocks away');
no(await call('POST', '/pets/server/claim', bot, { uuid, world: 'world', x: 0, y: 65, z: 0 }), 409);
no(await call('POST', '/pets/server/return', bot, { uuid, food: 'dandelion' }), 409, /favorite/);
ok(await call('POST', '/pets/server/return', bot, { uuid, food: 'carrot' }));
state = await me();
assert.equal(state.away, null); assert.ok(state.pet.stats.hunger >= 50); assert.equal(state.pet.name, 'Clover');

// Growing up, and in-game care
for (let day = 0; day < 6; day++) { later(24); ok(await call('POST', '/pets/server/care', bot, { uuid, action: 'bathe' })); }
assert.equal((await me()).pet.adult, true);
no(await call('POST', '/pets/server/care', bot, { uuid: stranger.mc_java_uuid, action: 'bathe' }), 403);

// Personality, petting, friendship and what the pet is doing
state = await me();
assert.ok(state.pet.nature.primary && state.pet.nature.secondary !== state.pet.nature.primary);
assert.ok(state.pet.friendship > 0, 'care built friendship');
assert.ok(state.pet.milestones.length >= 1);
later(24);
const before = (await me()).coins;
ok(await call('POST', '/pets/care', web(carter), { action: 'pet' }));
state = await me();
assert.equal(state.coins, before, 'petting pays nothing');
assert.equal(state.pet.doing.id, 'enjoy');
now += 7000;
const first = (await me()).pet.doing;
assert.ok(first.line && first.until > now && first.id !== 'enjoy', JSON.stringify(first));
assert.deepEqual((await me()).pet.doing, first, 'the same until it is over');
const served = ok(await call('GET', `/pets/server/state?near=${id}&strangers=${id}`, bot)).pets[0];
assert.deepEqual(served.doing, first, 'Minecraft and the website see one behavior');
now = first.until + 1;
assert.notEqual((await me()).pet.doing.until, first.until);
ok(await call('POST', '/pets/server/care', bot, { uuid, action: 'pet' }));

// Water, tricks, other people, furniture and repeats
later(30);
ok(await call('POST', '/pets/care', web(carter), { action: 'water' }));
assert.equal((await me()).pet.stats.thirst, 100);
const rid = '22222222-2222-4222-8222-222222222222';
later(1);
const once = ok(await call('POST', '/pets/care', web(carter), { action: 'pet', requestId: rid }));
const bond = once.state.pet.friendship, version = once.state.pet.version;
const again = ok(await call('POST', '/pets/care', web(carter), { action: 'pet', requestId: rid }));
assert.equal(again.state.pet.version, version, 'the same request is applied once');
await database('family_pets').where({ id }).update({ tricks: JSON.stringify({}) });
no(await call('POST', '/pets/train', web(carter), { trick: 'dig' }), 409, /hasn't shown/);
await database('family_pets').where({ id }).update({ tricks: JSON.stringify({ spin: { proficiency: 0, tries: 0, successes: 0 } }) });
const tried = ok(await call('POST', '/pets/train', web(carter), { trick: 'spin' }));
assert.equal(tried.state.pet.tricks[0].tries, 1);
assert.ok(tried.state.pet.tricks[0].proficiency > 0);
assert.equal(tried.state.pet.doing.id, 'trick:spin');
later(1);
ok(await call('POST', '/pets/server/cue', bot, { uuid, word: 'Spin' }));
no(await call('POST', '/pets/server/cue', bot, { uuid, word: 'banana' }), 400);
now += 120000;
ok(await call('GET', `/pets/server/state?scared=${id}`, bot));
assert.match((await me()).pet.doing.id, /shelter|reassure/);
assert.ok(bond >= 0);
const friend = '33333333-3333-4333-8333-333333333333';
ok(await call('POST', '/pets/server/met', bot, { uuid: friend, pet: id, kind: 'stroke', who: 'Ann' }));
assert.equal((await me()).pet.relations.find(r => r.name === 'Ann').affinity, 1);
const trust = (await me()).pet.trust;
now += 120000;
ok(await call('POST', '/pets/server/met', bot, { uuid: friend, pet: id, kind: 'hit', who: 'Ann' }));
assert.ok((await me()).pet.trust < trust);
no(await call('POST', '/pets/place', web(carter), { item: 'hat', x: 1, z: 1 }), 400);
no(await call('POST', '/pets/place', web(carter), { item: 'lamp', x: 1, z: 1 }), 409, /Buy it/);
await database('family_pets').where({ id }).update({ barrel: JSON.stringify([{ id: 'shop:lamp', count: 1 }]) });
await pending();
ok(await call('POST', '/pets/place', web(carter), { item: 'lamp', x: 1, z: 2 }), 202);
[command] = await pending();
assert.equal(command.type, 'place'); assert.equal(command.args.dx, -3); assert.equal(command.args.dz, -2);
ok(await report(command.id, true, []));
// A long absence stops at the floor
await database('family_pets').where({ id }).update({ stats_at: new Date(now - 500 * 3600000) });
assert.equal((await me()).pet.stats.thirst, RULES.statFloor);
await database('family_pets').where({ id }).update({ stats_at: new Date(now), last_care_at: new Date(now) });

// The shop sells this animal's plain food, and the website bathes only with a brush
state = await me();
assert.equal(state.rules.shop['food:carrot'].price, RULES.foodPrice.favorite);
assert.equal(state.rules.shop['food:golden_carrot'], undefined);
await database('family_pets').where({ id }).update({ barrel: JSON.stringify([]), hygiene: 30, stats_at: new Date(now) });
no(await call('POST', '/pets/care', web(carter), { action: 'bathe' }), 409, /brush/);
await database('family_pet_ledger').insert({ pet_id: id, delta: 100, reason: 'test', key: 'test:food' });
await pending();
no(await call('POST', '/pets/buy', web(carter), { item: 'food:salmon' }), 400);
ok(await call('POST', '/pets/buy', web(carter), { item: 'food:carrot' }), 202);
[command] = await pending();
assert.equal(command.args.material, 'carrot'); assert.equal(command.args.plain, true);
ok(await report(command.id, true, [{ id: 'carrot', count: 1 }, { id: 'brush', count: 1 }]));
ok(await call('POST', '/pets/care', web(carter), { action: 'bathe' }));

// Craft 2048 saves: the newest board wins, the best score never drops, junk is refused
const board = v => ({ grid: { size: 4, cells: [0, 1, 2, 3].map(x => [0, 1, 2, 3].map(y => x + y ? null : { position: { x, y }, value: v })) }, score: v, over: false, won: false, keepPlaying: false });
const play = (body, u = stranger) => call('POST', '/pets/game/2048', web(u), body);
assert.deepEqual(ok(await call('GET', '/pets/game/2048', web(stranger))), { best: 0, state: null, at: 0 });
ok(await play({ best: 100, state: board(8), at: now }));
assert.deepEqual(ok(await play({ best: 40, state: board(2), at: now - 1000 })), { best: 100, state: board(8), at: now });
assert.deepEqual(ok(await play({ best: 100, state: null, at: now + 1 })), { best: 100, state: null, at: now + 1 });
no(await play({ best: 1, state: board(3), at: now }), 400);
no(await play({ best: -1, state: null, at: now }), 400);
no(await call('GET', '/pets/game/2048', {}), 401);
assert.equal(ok(await call('GET', '/pets/game/2048', web(carter))).at, 0);

// Craft 2048 pays for the score the server replays: once a game, three games a day
const playOut = seed => { let moves = ''; for (let i = 0; i < 4000; i++) { const d = [3, 0, 1, 2].find(d => replay2048(seed, moves + d)); if (d === undefined) break; moves += d; } return { seed, moves, score: replay2048(seed, moves).score }; };
const finish = (g, u = carter) => call('POST', '/pets/game/2048/finish', web(u), { seed: g.seed, moves: g.moves });
const games = [1, 2, 3, 4].map(playOut), per = RULES.game2048.pointsPerCoin;
const coins2048 = (await me()).coins;
assert.deepEqual(ok(await finish(games[0])), { coins: Math.floor(games[0].score / per), paid: 1, limit: 3 });
assert.equal(ok(await finish(games[0])).already, true);
assert.equal((await me()).coins, coins2048 + Math.floor(games[0].score / per));
ok(await finish(games[1])); ok(await finish(games[2]));
assert.deepEqual(ok(await finish(games[3])), { coins: 0, paid: 3, limit: 3 });
later(24);
assert.ok(ok(await finish(games[3])).coins > 0);
no(await finish({ seed: 9, moves: '3'.repeat(500) }), 400);
no(await finish(playOut(10), stranger), 403);

// Unclaim
ok(await call('POST', '/pets/server/unclaim', bot, { uuid }));
assert.equal((await me()).home, null); assert.equal((await me()).status, 'ok');
console.log('API: all checks passed');
await database.destroy();
