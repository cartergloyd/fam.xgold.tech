// The relationship and what a pet remembers. Pure functions over the pet's memory; limits in behaviors.json.
import { BRAIN } from './behavior.js';

const clamp = n => Math.max(0, Math.min(100, n));
export const blank = memory => ({ did: {}, foods: {}, milestones: [], records: [], relations: {}, collection: [], requests: [], ...memory });

/**
 * Friendship only ever grows. Repeating one thing in a day is worth half as much each time.
 * `boost` is for giving a pet what it asked for. Returns the new friendship, memory and the share that counted.
 */
export function befriend(friendship, memory, action, day, food, boost = 1) {
  const m = blank(memory);
  const today = m.today?.day === day ? m.today : { day, counts: {} };
  const worth = 0.5 ** Math.min(20, today.counts[action] || 0);
  const next = clamp((friendship || 0) + BRAIN.friendship.gain[action] * worth * boost);
  const reached = Object.entries(BRAIN.friendship.milestones).filter(([at]) => friendship < at && next >= at).map(([, text]) => ({ day, text }));
  return {
    worth, friendship: next,
    memory: {
      ...m,
      today: { ...today, counts: { ...today.counts, [action]: (today.counts[action] || 0) + 1 } },
      did: { ...m.did, [action]: (m.did[action] || 0) + 1 },
      foods: food ? { ...m.foods, [food]: (m.foods[food] || 0) + 1 } : m.foods,
      milestones: [...m.milestones, ...reached].slice(-20),
    },
  };
}

/** Trust moves with how the pet is treated. */
export const trusting = (trust, action, worth = 1) => clamp((trust ?? BRAIN.trust.start) + (BRAIN.trust.gain[action] ?? BRAIN.trust[action] ?? 0) * worth);

/**
 * One kind of experience with one thing, however often it happened. `feeling` runs -1 to 1.
 * The list is bounded: what was felt little and long ago goes first.
 */
export function remember(memory, type, target, feeling, now) {
  const m = blank(memory), records = [...m.records];
  const i = records.findIndex(r => r.type === type && r.target === target);
  const old = records[i] || { type, target, feeling, count: 0 };
  const record = { type, target, feeling: +((old.feeling * old.count + feeling) / (old.count + 1)).toFixed(2), count: old.count + 1, at: now };
  if (i < 0) records.push(record); else records[i] = record;
  const weight = r => Math.log2(1 + r.count) * (0.5 + Math.abs(r.feeling)) - (now - r.at) / 86400000 / 30;
  return { ...m, records: records.sort((a, b) => weight(b) - weight(a)).slice(0, BRAIN.memory.records) };
}

/** The best-liked thing of one type, once it has happened often enough to mean something. */
export function favorite(memory, type, least = 3) {
  const found = (memory?.records || []).filter(r => r.type === type && r.count >= least && r.feeling > 0);
  return found.sort((a, b) => b.count * b.feeling - a.count * a.feeling)[0]?.target || null;
}

/** How one player or neighbouring pet stands with this pet. */
export function relate(memory, key, { name, kind, affinity = 0, meeting = false }, now) {
  const m = blank(memory), old = m.relations[key] || { name, kind, affinity: 0, met: 0 };
  const next = { name: name || old.name, kind, affinity: +clamp(old.affinity + affinity).toFixed(2), met: old.met + (meeting ? 1 : 0), at: now };
  const all = Object.entries({ ...m.relations, [key]: next });
  all.sort((a, b) => b[1].affinity - a[1].affinity || b[1].at - a[1].at);
  return { ...m, relations: Object.fromEntries(all.slice(0, BRAIN.memory.relationships)) };
}

/** Experience nudges the personality, never further than `most` from how the pet was born. */
export function develop(traits, action, worth = 1) {
  const { by, step, most } = BRAIN.development;
  if (!traits || !by[action]) return traits;
  const born = traits.born || traits.values, values = { ...traits.values };
  for (const key of by[action]) values[key] = +Math.max(0, Math.min(100, born[key] + most, values[key] + step * worth)).toFixed(2);
  return { ...traits, born, values };
}

/** Something new for the collection, or null when it has one of everything. */
export function find(memory, day, rand = Math.random) {
  const m = blank(memory), left = BRAIN.collectibles.filter(c => !m.collection.some(x => x.name === c));
  if (!left.length) return null;
  const name = left[Math.floor(rand() * left.length)];
  return { name, memory: { ...m, collection: [...m.collection, { name, day }] } };
}
