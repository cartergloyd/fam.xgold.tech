// What would each personality spend its time doing? `node simulate.mjs [species] [friendship]`
import { BRAIN, choose, rollTraits } from './behavior.js';

const species = process.argv[2] || 'rabbit', friendship = Number(process.argv[3] ?? 50);
const stats = { hunger: 70, hygiene: 70, happiness: 70, energy: 80 };
for (const name of Object.keys(BRAIN.personalities)) {
  const traits = rollTraits(Math.random, name), seen = {}, recent = {};
  let last, now = 0;
  for (let i = 0; i < 2000; i++) {
    const next = choose({ species, traits, friendship, stats, recent, last }, { owner: i % 2 === 0, toy: true, bed: true }, now);
    seen[next.id] = (seen[next.id] || 0) + 1;
    recent[next.id] = now; last = next.id; now = next.until;
  }
  const top = Object.entries(seen).sort((a, b) => b[1] - a[1]).slice(0, 5);
  console.log(name.padEnd(13), top.map(([id, n]) => `${id} ${Math.round(n / 20)}%`).join(', '));
}
