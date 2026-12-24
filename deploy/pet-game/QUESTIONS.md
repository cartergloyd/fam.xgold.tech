# Game design questions

## Decided (2026-12-24)

- Furniture: designed in game by Carter, bought in the shop, placed as real blocks. Not built yet.
- Bath: rubbing is enough. Play: needs a bought toy.
- Runaway distance and rough hint: about right.
- Personality and behavior: the owner's engine spec. Eight personalities, a second one as a lesser streak, ten hidden attributes, shown by name.
- Accessories: website only. Favorite foods: fine.
- Room size: fine, with a lowerable ceiling on the website (done, view only).

## Chosen by Claude, please check (in `behaviors.json`)

- A second personality counts 30%.
- Friendship: petting .25, feed or bathe .5, play or walk .75, halved for each repeat that day. It never drops.
- A favorite activity (5+ times) makes the pet lean toward that kind of behavior.
- The spec says pets must never disappear from inactivity. The earlier choice that they run away after 7 days (and can be lured back) is still in. Keep it?

## Not built from the spec

Training and tricks, trust and familiarity as separate numbers, relationships with other players and pets, personality drift over time, thirst and exercise needs, pet requests as tasks, extra species behaviors beyond the shared list.

## Open

1. Pace (currently food empty in about 2 real days).
2. Coins: starting gift, daily amount, diamond rate.
3. Furniture: how to capture a design, and whether it can be picked up again.
4. What happens on a walk.
5. Growth after adulthood.
6. Releasing a pet and bringing in another.

Numbers live in `pets-rules.json` and `behaviors.json`.
