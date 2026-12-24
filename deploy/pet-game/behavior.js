// Personality and the choice of what a pet does next. No Minecraft, web or database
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

export function emotion(stats, context = {}, traits, friendship = 0) {
  if (context.scared) return 'frightened';
  if (stats.energy < 25) return 'sleepy';
  if (stats.thirst < 30) return 'thirsty';
  if (stats.hunger < 30) return 'hungry';
  if (stats.social < 30 || stats.happiness < 30) return 'lonely';
  if (stats.hygiene < 30) return 'grubby';
  if (context.stranger && traits?.values.confidence < 40) return 'nervous';
  if (stats.exercise < 30) return 'bored';
  if (context.arrived) return 'excited';
  if (context.newthing && traits?.values.curiosity > 60) return 'curious';
  if (context.owner && friendship >= 60) return 'affectionate';
  if (stats.energy > 70 && traits?.values.playfulness > 70) return 'playful';
  if (context.bed && traits?.values.comfort > 70) return 'comfortable';
  return stats.happiness > 75 ? 'happy' : 'content';
}

const NEEDS = {
  alone: c => !c.owner, peckish: (c, s) => s.hunger < 55, dry: (c, s) => s.thirst < 55, bored: (c, s) => s.exercise < 50,
};

function eligible(b, pet, context, friendship, now) {
  if (b.only) return false;
  if (b.species && !b.species.includes(pet.species)) return false;
  if (b.friendship && friendship < b.friendship) return false;
  const waiting = (key, seconds) => seconds && pet.recent?.[key] !== undefined && now - pet.recent[key] < seconds * 1000;
  if (waiting(b.id, b.cooldown) || waiting('cat:' + b.category, BRAIN.categoryCooldown[b.category])) return false;
  return (b.needs || []).every(need => NEEDS[need] ? NEEDS[need](context, pet.stats) : !!context[need]);
}

// How much the pet's needs and relationship push a whole category up or down.
function mood(category, stats, traits, context, friendship, trust, liked) {
  let m = 1;
  if (stats.energy < 30) m *= { rest: 3, play: 0.3, explore: 0.5 }[category] || 1;
  if (stats.hunger < 30 || stats.thirst < 30) m *= { explore: 1.8, play: 0.6 }[category] || 1;
  if (stats.happiness < 30 || stats.social < 30) m *= { owner: 1.6, play: 0.6 }[category] || 1;
  if (stats.exercise < 30) m *= { play: 1.6, explore: 1.6 }[category] || 1;
  // Bonding: a stranger to you keeps back, a friend comes to you.
  if (category === 'owner') m *= (0.4 + friendship / 100) * (0.7 + trust / 100);
  if (category === 'observe') m *= (1.3 - friendship / 160) * (1.3 - trust / 100);
  if (context.stranger && category === 'observe' && traits.values.confidence < 40) m *= 2;
  if (category === liked) m *= 1.2;
  return m;
}

// What the owner does most with a pet becomes something it leans toward on its own.
const LEANING = { play: 'play', walk: 'explore', pet: 'owner', feed: 'owner', bathe: 'rest', train: 'owner' };
export function leaning(memory) {
  const top = Object.entries(memory?.did || {}).sort((a, b) => b[1] - a[1])[0];
  return top && top[1] >= 5 ? LEANING[top[0]] || null : null;
}

// Safety first, then needs that can't wait. These are decided, not drawn.
function urgent(pet, context, rand) {
  const { stats, traits } = pet, at = BRAIN.critical;
  if (context.scared) return context.owner && traits.values.attachment >= 60 ? 'reassure' : 'shelter';
  if (stats.energy < at.energy) return 'collapse';
  if ((stats.hunger < at.hunger || stats.thirst < at.thirst) && (pet.last !== 'beg' || rand() < 0.3)) return 'beg';
  return null;
}

const byId = id => BRAIN.behaviors.find(b => b.id === id);
const timed = (b, now, rand) => ({ ...act(b), until: now + Math.round(between(b.seconds || [15, 30], rand) * 1000) });

/**
 * The next thing to do.
 * pet: { species, traits, friendship, trust, stats, memory, recent: {id: when}, last: id }
 * context: { owner, arrived, stranger, scared, noise, busy, newthing, woke, toy, bed, furniture, neighbor, friendpet, mastered, found }
 * Priority: danger, critical needs, then weighted chance. (Commands are set directly and left to finish.)
 * Personality weighs the categories; within a category a behavior's attribute only splits that share,
 * so a preference is never counted twice.
 */
export function choose(pet, context, now, rand = Math.random) {
  const { traits, stats } = pet, friendship = pet.friendship || 0, trust = pet.trust ?? BRAIN.trust.start, share = BRAIN.secondaryShare;
  const must = urgent(pet, context, rand);
  if (must) return timed(byId(must), now, rand);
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
    return category * mood(b.category, stats, traits, context, friendship, trust, liked) * own[i] / totals[b.category];
  });
  let roll = rand() * weights.reduce((a, b) => a + b, 0);
  const at = weights.findIndex(w => (roll -= w) < 0);
  return timed(open[at < 0 ? open.length - 1 : at], now, rand);
}

/** What an adapter needs to act a behavior out. */
const act = b => ({
  id: b.id, move: b.move, pose: b.pose || null, fx: b.fx || null, look: !!b.look, line: b.line,
  priority: b.priority || 1, request: b.request || null,
});

/** The immediate answer to being cared for. */
export const reaction = (action, now) => ({
  id: 'enjoy', move: 'stay', pose: null, fx: 'hearts', look: true, priority: 2, request: null,
  line: { pet: 'leans into your hand', feed: 'enjoys the food', water: 'has a long drink', bathe: 'shakes off the water', play: 'had fun', walk: 'is glad to be home' }[action],
  until: now + BRAIN.reactionSeconds * 1000,
});

/** A command being obeyed, or not quite. */
export const performance = (trick, success, now) => ({
  id: 'trick:' + trick.id, ...(success ? trick.act : { move: 'stay', pose: null, fx: 'turn', look: true }),
  priority: 3, request: null,
  line: success ? `does “${trick.label.toLowerCase()}”` : 'looks at you, puzzled',
  until: now + (trick.id === 'stay' && success ? BRAIN.training.stayingSeconds : BRAIN.training.cueSeconds) * 1000,
});
