import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BRAIN, choose, rollTraits } from '../deploy/pet-game/behavior.js';
import { befriend, develop, find, favorite, relate, remember, trusting } from '../deploy/pet-game/bond.js';
import { chance, discover, mastered, practice, reward, trickFor } from '../deploy/pet-game/training.js';

// A repeatable random source.
const seeded = seed => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const stats = { hunger: 70, hygiene: 70, happiness: 70, energy: 80, thirst: 70, social: 70, exercise: 70 };
const share = (personality, ids, { friendship = 50, context = {}, over = {} } = {}) => {
  const rand = seeded(7), rolled = rollTraits(rand, personality);
  const traits = { ...rolled, secondary: personality }; // pure, so the second personality's pull doesn't blur the comparison
  let hits = 0;
  for (let i = 0; i < 3000; i++) hits += ids.includes(choose({ species: 'rabbit', traits, friendship, stats: { ...stats, ...over } }, context, i, rand).id);
  return hits / 3000;
};

test('every profile and behavior is complete', () => {
  for (const [name, p] of Object.entries(BRAIN.personalities)) {
    assert.equal(p.attributes.length, BRAIN.attributes.length, name);
    assert.equal(p.weights.reduce((a, b) => a + b), 100, name);
  }
  for (const b of BRAIN.behaviors) assert.ok(BRAIN.categories.includes(b.category) && b.line && b.move && (!b.attribute || BRAIN.attributes.includes(b.attribute)), b.id);
  assert.ok(BRAIN.behaviors.filter(b => b.species?.includes('rabbit')).length >= 6);
});

test('traits stay in range and two pets differ', () => {
  const rand = seeded(3), a = rollTraits(rand, 'mischievous'), b = rollTraits(rand, 'mischievous');
  assert.notEqual(a.secondary, a.primary);
  assert.ok(Object.values(a.values).every(v => v >= 0 && v <= 100));
  assert.notDeepEqual(a.values, b.values);
});

test('personalities behave differently', () => {
  const resting = ['sit', 'nap', 'bed', 'sprawl'], playing = ['zoomies', 'binky', 'toy'];
  assert.ok(share('lazy', resting) > share('playful', resting) * 2);
  assert.ok(share('playful', playing) > share('lazy', playing) * 2);
  assert.ok(share('shy', ['hide']) > share('adventurous', ['hide']) * 3);
});

test('friendship and needs change behavior', () => {
  const near = { context: { owner: true } }, close = ['come_close', 'watch_you', 'ask_for_pets', 'sit_with_you', 'nuzzle'];
  assert.ok(share('shy', close, { ...near, friendship: 90 }) > share('shy', close, { ...near, friendship: 0 }) * 1.5);
  assert.equal(share('loyal', ['nuzzle'], { ...near, friendship: 10 }), 0);
  assert.ok(share('playful', ['nap', 'sit'], { over: { energy: 10 } }) > share('playful', ['nap', 'sit']) * 1.5);
});

test('only what is possible is chosen', () => {
  assert.equal(share('playful', ['toy', 'bring_toy', 'come_close', 'bed']), 0);
});

test('repeating one thing is worth less, and friendship never drops', () => {
  let friendship = 19.8, memory;
  const worths = [];
  for (let i = 0; i < 4; i++) {
    const r = befriend(friendship, memory, 'feed', '2027-01-01', 'carrot');
    assert.ok(r.friendship >= friendship);
    ({ friendship, memory } = r);
    worths.push(r.worth);
  }
  assert.deepEqual(worths, [1, 0.5, 0.25, 0.125]);
  assert.equal(memory.foods.carrot, 4);
  assert.equal(memory.milestones.length, 1);
  assert.equal(befriend(friendship, memory, 'feed', '2027-01-02').worth, 1);
});

test('danger and critical needs come before personality', () => {
  const pet = { species: 'rabbit', traits: rollTraits(seeded(1), 'lazy'), friendship: 50, stats };
  assert.equal(choose(pet, { scared: true }, 0).id, 'shelter');
  assert.equal(choose(pet, { scared: true, owner: true }, 0).id, pet.traits.values.attachment >= 60 ? 'reassure' : 'shelter');
  assert.equal(choose({ ...pet, stats: { ...stats, hunger: 5 } }, {}, 0).id, 'beg');
  assert.equal(choose({ ...pet, stats: { ...stats, energy: 5 } }, {}, 0).id, 'collapse');
  assert.equal(share('lazy', ['shelter', 'reassure', 'beg', 'collapse']), 0, 'never drawn by chance');
});

test('every species has its own behaviors, and every trick can be discovered by every species that has it', () => {
  for (const species of Object.keys(BRAIN.species)) {
    assert.ok(BRAIN.behaviors.some(b => b.species?.includes(species)), species);
    for (const t of BRAIN.tricks) if (!t.species || t.species.includes(species))
      assert.ok(t.from.some(id => BRAIN.behaviors.some(b => b.id === id && (!b.species || b.species.includes(species)))), species + ' ' + t.id);
  }
});

test('tricks are noticed, practised, rewarded and mastered', () => {
  assert.equal(discover({}, 'rabbit', 'graze'), null);
  let tricks = discover({}, 'rabbit', 'binky');
  assert.deepEqual(Object.keys(tricks), ['jump']);
  const info = { trainability: 60, friendship: 40, stats, difficulty: 2 };
  assert.ok(chance({ ...info, proficiency: 90 }) > chance({ ...info, proficiency: 0 }));
  assert.ok(chance({ ...info, proficiency: 0, stranger: true }) < chance({ ...info, proficiency: 0 }));
  const good = practice(tricks.jump, info, 1000, 1, () => 0), bad = practice(tricks.jump, info, 1000, 1, () => 0.999);
  assert.equal(good.trick.proficiency, 4);
  assert.equal(bad.trick.proficiency, 1, 'a failed try still teaches, and nothing is taken away');
  assert.equal(reward({ jump: good.trick }, 2000).tricks.jump.proficiency, 8);
  assert.equal(reward({ jump: good.trick }, 10 ** 9), null);
  for (let i = 0; i < 30; i++) tricks = { jump: practice(tricks.jump, info, i, 1, () => 0).trick };
  assert.deepEqual(mastered(tricks), ['jump']);
  assert.equal(trickFor('cat', 'dig'), null);
});

test('memory stays bounded, favorites form and personality only drifts so far', () => {
  let memory;
  for (let i = 0; i < 200; i++) memory = remember(memory, 'place', 'spot' + i, 0.5, i);
  assert.equal(memory.records.length, BRAIN.memory.records);
  for (let i = 0; i < 4; i++) memory = remember(memory, 'toy', 'ball', 1, 300 + i);
  assert.equal(favorite(memory, 'toy'), 'ball');
  assert.ok(trusting(50, 'hit') < 50 && trusting(50, 'scare') < 50 && trusting(50, 'pet') > 50);
  memory = relate(memory, 'u1', { name: 'Ann', kind: 'player', affinity: 3, meeting: true }, 1);
  assert.equal(memory.relations.u1.affinity, 3);
  let traits = rollTraits(seeded(5), 'shy');
  const born = traits.values.confidence;
  for (let i = 0; i < 500; i++) traits = develop(traits, 'pet');
  assert.equal(traits.values.confidence, Math.min(100, born + BRAIN.development.most));
  assert.equal(traits.primary, 'shy');
  let found = { memory };
  for (let i = 0; i < BRAIN.collectibles.length; i++) found = find(found.memory, '2027-01-01');
  assert.equal(find(found.memory, '2027-01-01'), null);
});
