import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BRAIN, befriend, choose, rollTraits } from '../deploy/pet-game/behavior.js';

// A repeatable random source.
const seeded = seed => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const stats = { hunger: 70, hygiene: 70, happiness: 70, energy: 80 };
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
