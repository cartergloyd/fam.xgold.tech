// Personality, friendship, memory and the choice of what a pet does next. No Minecraft, web or database
// in here: everything is passed in, so it can be tested and simulated. Numbers live in behaviors.json.
import { readFileSync } from 'node:fs';

export const BRAIN = JSON.parse(readFileSync(new URL('./behaviors.json', import.meta.url)));
const { attributes, categories, personalities } = BRAIN;
const clamp = n => Math.max(0, Math.min(100, n));
const between = ([low, high], rand) => low + rand() * (high - low);

/** A new individual: a main personality, a lesser second one, and its own spread around the blend. */
export function rollTraits(rand = Math.random, primary) {
  const names = Object.keys(personalities), pick = list => list[Math.floor(rand() * list.length)];
  if (!personalities[primary]) primary = pick(names);
  const secondary = pick(names.filter(n => n !== primary)), share = BRAIN.secondaryShare;
  const values = {};
  attributes.forEach((name, i) => {
    const base = personalities[primary].attributes[i] * (1 - share) + personalities[secondary].attributes[i] * share;
    values[name] = Math.round(clamp(base + between(BRAIN.variation, rand) * (rand() < 0.5 ? -1 : 1)));
  });
  return { primary, secondary, values };
}

export function emotion(stats, context = {}, traits) {
  if (stats.energy < 25) return 'sleepy';
  if (stats.hunger < 30) return 'hungry';
  if (stats.happiness < 30) return 'lonely';
  if (stats.hygiene < 30) return 'grubby';
  if (context.stranger && traits?.values.confidence < 40) return 'nervous';
  if (stats.energy > 70 && traits?.values.playfulness > 70) return 'playful';
  return stats.happiness > 75 ? 'happy' : 'content';
}

function eligible(b, pet, context, friendship, now) {
  if (b.species && !b.species.includes(pet.species)) return false;
  if (b.friendship && friendship < b.friendship) return false;
  if (b.cooldown && pet.recent?.[b.id] !== undefined && now - pet.recent[b.id] < b.cooldown * 1000) return false;
  return (b.needs || []).every(need => need === 'alone' ? !context.owner : !!context[need]);
}

// How much the pet's needs and relationship push a whole category up or down.
function mood(category, stats, traits, context, friendship, liked) {
  let m = 1;
  if (stats.energy < 30) m *= { rest: 3, play: 0.3, explore: 0.5 }[category] || 1;
  if (stats.hunger < 30) m *= { explore: 1.8, play: 0.6 }[category] || 1;
  if (stats.happiness < 30) m *= { owner: 1.6, play: 0.6 }[category] || 1;
  // Bonding: a stranger to you keeps back, a friend comes to you.
  if (category === 'owner') m *= 0.4 + friendship / 100;
  if (category === 'observe') m *= 1.3 - friendship / 160;
  if (context.stranger && category === 'observe' && traits.values.confidence < 40) m *= 2;
  if (category === liked) m *= 1.2;
  return m;
}

// What the owner does most with a pet becomes something it leans toward on its own.
const LEANING = { play: 'play', walk: 'explore', pet: 'owner', feed: 'owner', bathe: 'rest' };
export function leaning(memory) {
  const top = Object.entries(memory?.did || {}).sort((a, b) => b[1] - a[1])[0];
  return top && top[1] >= 5 ? LEANING[top[0]] : null;
}

/**
 * The next thing to do, by weighted chance.
 * pet: { species, traits, friendship, stats, memory, recent: {id: when}, last: id }
 * context: { owner, arrived, stranger, toy, bed, furniture }
 * Personality weighs the categories; within a category a behavior's attribute only splits that share,
 * so a preference is never counted twice.
 */
export function choose(pet, context, now, rand = Math.random) {
  const { traits, stats } = pet, friendship = pet.friendship || 0, share = BRAIN.secondaryShare;
  const open = BRAIN.behaviors.filter(b => eligible(b, pet, context, friendship, now));
  const own = open.map(b => {
    const value = b.attribute ? traits.values[b.attribute] : 50;
    let weight = (b.base || 1) * (0.2 + (b.invert ? 100 - value : value) / 100);
    if (b.id === pet.last) weight *= 0.2;
    if (b.id === 'groom' && stats.hygiene < 50) weight *= 3;
    return weight;
  });
  const totals = {};
  open.forEach((b, i) => { totals[b.category] = (totals[b.category] || 0) + own[i]; });
  const liked = leaning(pet.memory);
  const weights = open.map((b, i) => {
    const c = categories.indexOf(b.category);
    const category = personalities[traits.primary].weights[c] * (1 - share) + personalities[traits.secondary].weights[c] * share;
    return category * mood(b.category, stats, traits, context, friendship, liked) * own[i] / totals[b.category];
  });
  let roll = rand() * weights.reduce((a, b) => a + b, 0);
  const at = weights.findIndex(w => (roll -= w) < 0);
  const chosen = open[at < 0 ? open.length - 1 : at];
  return { ...act(chosen), until: now + Math.round(between(chosen.seconds || [15, 30], rand) * 1000) };
}

/** What an adapter needs to act a behavior out. */
const act = b => ({ id: b.id, move: b.move, pose: b.pose || null, fx: b.fx || null, look: !!b.look, line: b.line });

/** The immediate answer to being cared for. */
export const reaction = (action, now) => ({
  id: 'enjoy', move: 'stay', pose: null, fx: 'hearts', look: true,
  line: { pet: 'leans into your hand', feed: 'enjoys the food', bathe: 'shakes off the water', play: 'had fun', walk: 'is glad to be home' }[action],
  until: now + BRAIN.reactionSeconds * 1000,
});

/**
 * Friendship only ever grows. Repeating one thing in a day is worth half as much each time.
 * Returns the new friendship and memory, and how much of the action counted (1, 0.5, 0.25…).
 */
export function befriend(friendship, memory, action, day, food) {
  const m = { did: {}, foods: {}, milestones: [], ...memory };
  const today = m.today?.day === day ? m.today : { day, counts: {} };
  const worth = 0.5 ** Math.min(20, today.counts[action] || 0);
  const next = clamp((friendship || 0) + BRAIN.friendship.gain[action] * worth);
  const reached = Object.entries(BRAIN.friendship.milestones).filter(([at]) => friendship < at && next >= at).map(([, text]) => ({ day, text }));
  return {
    worth, friendship: next,
    memory: {
      ...m,
      today: { day, counts: { ...today.counts, [action]: (today.counts[action] || 0) + 1 } },
      did: { ...m.did, [action]: (m.did[action] || 0) + 1 },
      foods: food ? { ...m.foods, [food]: (m.foods[food] || 0) + 1 } : m.foods,
      milestones: [...m.milestones, ...reached].slice(-20),
    },
  };
}
