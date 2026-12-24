// Tricks: noticed when a pet does something by itself, learned by asking and rewarding. Never punished.
import { BRAIN } from './behavior.js';

const rules = BRAIN.training;
export const trickFor = (species, id) => BRAIN.tricks.find(t => t.id === id && (!t.species || t.species.includes(species))) || null;
export const mastered = tricks => Object.entries(tricks || {}).filter(([, t]) => t.proficiency >= rules.mastery).map(([id]) => id);

/** Seeing a behavior may reveal a trick. Returns the new tricks, or null when nothing is new. */
export function discover(tricks, species, behaviorId) {
  const found = BRAIN.tricks.filter(t => t.from.includes(behaviorId) && (!t.species || t.species.includes(species)) && !tricks?.[t.id]);
  if (!found.length) return null;
  return { ...tricks, ...Object.fromEntries(found.map(t => [t.id, { proficiency: 0, tries: 0, successes: 0 }])) };
}

export function chance({ proficiency, trainability, friendship, stats, stranger }) {
  let p = 0.25 + proficiency / 140 + (trainability - 50) / 200 + friendship / 500;
  if (stranger) p -= 0.15;
  if (stats.energy < 30) p -= 0.2;
  if (stats.hunger < 30) p -= 0.15;
  return Math.max(0.05, Math.min(0.95, p));
}

/** What makes this pet try hardest. */
export function preferredReward(values) {
  const options = { treat: values.comfort, fuss: values.sociability, play: values.playfulness };
  return Object.entries(options).sort((a, b) => b[1] - a[1])[0][0];
}

/** One attempt. `worth` shrinks as the same day's practice repeats. */
export function practice(trick, info, now, worth = 1, rand = Math.random) {
  const success = rand() < chance({ ...info, proficiency: trick.proficiency });
  const gain = (success ? rules.gain : rules.failGain) / info.difficulty * worth;
  return {
    success,
    trick: {
      proficiency: +Math.min(100, trick.proficiency + gain).toFixed(2),
      tries: trick.tries + 1, successes: trick.successes + (success ? 1 : 0), practicedAt: now,
      rewardUntil: success ? now + BRAIN.rewardSeconds * 1000 : 0,
    },
  };
}

/** Fuss or a treat soon after a success makes it stick. */
export function reward(tricks, now) {
  const [id, t] = Object.entries(tricks || {}).find(([, t]) => t.rewardUntil > now) || [];
  if (!id) return null;
  return { id, tricks: { ...tricks, [id]: { ...t, proficiency: Math.min(100, t.proficiency + rules.rewardGain), rewardUntil: 0 } } };
}
