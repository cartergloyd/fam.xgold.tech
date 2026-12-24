# Game design questions

## Decided (2026-12-24)

- Furniture: designed in game by Carter, bought in the shop, placed as real blocks. Not built yet.
- Bath: rubbing is enough. Play: needs a bought toy.
- Runaway distance and rough hint: about right.
- Personality and behavior: the owner's engine spec. Eight personalities, a second one as a lesser streak, ten hidden attributes, shown by name.
- Accessories: website only. Favorite foods: fine.
- Room size: fine, with a lowerable ceiling on the website (done, view only).

## Chosen by Claude, please check

All in `behaviors.json` and `pets-rules.json`.

- Second personality counts 30%. Personality drifts at most 10 points from birth.
- Friendship: repeating one thing in a day is worth half each time. It never drops. Giving a pet what it asks for counts 1.5×.
- Trust starts at 30, drops a little on a fright or a hit.
- Water, company and exercise wear down 2.5, 1.5 and 1.5 an hour. No need falls below 10 from absence.
- Tricks: nine of them, mastered at 80%. In Minecraft, say the trick's name (or the pet's name and the trick) near your pet.
- Water bucket gives a drink. Other family members can stroke your pet with an empty hand; the pet remembers them.
- Each pet with more than one food has one it dislikes. Collectibles are keepsakes only, worth no coins.
- Runaway after 7 days is still in, because the pet can be lured back. The spec says pets never disappear for good.

## Not built

Your own prebuilt furniture designs (only the shop's bed, post and lamp can be placed from the web), push updates to the web page (it checks every few seconds), and resource-pack animations.

## Open

1. Pace (currently food empty in about 2 real days).
2. Coins: starting gift, daily amount, diamond rate.
3. Furniture: how to capture a design, and whether it can be picked up again.
4. What happens on a walk.
5. Growth after adulthood.
6. Releasing a pet and bringing in another.

Numbers live in `pets-rules.json` and `behaviors.json`.
