# Family Pets: build plan

A pet game at `fam.xgold.tech/pets/` that shares each pet with the family Minecraft server.
Status: built for playtesting by Carter and Marisa. Decisions below are from 2026-12-24.

## How it plays

No commands.

1. In an anvil, rename a barrel `!pet` and place it. It marks your space.
2. Build a 9×9 floor **one block above the barrel**. Your pet gets five blocks of room above the floor.
3. Bring a name-tagged animal into the space. It becomes your pet, with its name, kind and colouring.
4. Look after it in the game or at `fam.xgold.tech/pets/`, which draws the space as you built it.

The barrel holds food and diamonds, so leave a way to dig down to it. Right-click the pet: with food to
feed, a brush to bathe, a toy to play, an empty hand for its stats. Break the barrel to give up the space;
the pet moves into the next `!pet` barrel you place.

## Rules

| Topic | Rule |
|---|---|
| Pets | One per person |
| Species | Rabbit, cat, wolf, fox, parrot, horse, frog, camel, llama, turtle, armadillo |
| Stats | Hunger, hygiene, happiness, energy (0–100) |
| Growth | Baby becomes adult after 7 days with care |
| Adoption | Name tag required. Saddle, armor or chest must come off first. A grown animal stays grown |
| Personality | Rolled at adoption; changes reactions only |
| Neglect | 7 days with no care and the pet runs away. It never dies |
| Getting it back | It waits 100–300 blocks from home. Find it and offer its favorite food. Name, stats and growth are kept |
| Care | Feed (food from the barrel), bathe (brush), walk (browser) |
| Coins | 10 for the first care of each day; trade 1 diamond for 100 coins. Coins never become diamonds |
| Barrel | Normal Minecraft food works. Shop toys and furniture arrive as named items |

Numbers (decay, prices, rewards) live in one file, `pets-rules.json`, so they are easy to tune.
Set `"open": true` there to let every linked family member play.

## Parts

```
/pets/ page ──► Directus extension (pets.js) ──► Postgres (fam)
                        ▲
                        │ localhost + secret
                  FamilyPets.jar (Paper 1.21.11)
```

- **The API owns the rules.** The page and the plugin only ask for actions.
- **The barrel owns the items and diamonds.** The DB keeps a copy of its contents for display.
- **The DB owns everything else:** pet, stats, coins, room.
- Your nine modules become packages and files inside these three parts.
- Pixel Pals supplies ideas (pet states, drag to feed), not code.

### Database

| Table | Holds |
|---|---|
| `family_pets` | Owner (unique), species, name, personality, stats and when they were saved, last care, care days, away state, room position, room blocks, barrel contents |
| `family_pet_ledger` | Every coin change, with a unique key so nothing counts twice. Balance is the sum |
| `family_pet_commands` | Website actions waiting for the plugin |

Stats and runaway are calculated from timestamps when read, so no scheduled job is needed.

### Actions that touch the barrel

Feeding from the website, shop deliveries and diamond trades need the Minecraft server.

1. The API saves a command as `pending`. Shop coins are held at this point.
2. The plugin picks it up (it checks every 2 seconds) and loads the chunk.
3. The plugin changes the barrel and records the command id on the barrel.
4. The plugin reports done; the API applies the result once.

If the report is lost, the plugin finds the id on the barrel and reports again, without taking items twice.
A command that can't run (no food, not enough diamonds, full barrel) fails with a plain message and refunds held coins.
If the Minecraft server is off, the page says so and these actions are disabled. Walks still work.

Known limit: if the server crashes before saving the world, a barrel can roll back after the DB has
recorded a trade. The plugin saves the world after each trade to narrow that window.

### Protection

- The pet can't be damaged, bred, leashed or tamed by others, and is returned if it leaves the room.
- Only the owner can open or break the pet barrel. Hoppers can't move items in or out.
- The DB is the record: a missing mob is respawned when its chunk loads.
- Plugin routes need a secret kept only on gold-server.
- You see only your own pet and room.

### Website

- `pets/index.html`, `page.css`, `page.js`, using `tokens.css` and the existing family sign-in.
- The room is drawn on a 2D canvas in isometric view, with no 3D library. The plugin sends
  the 9x9 floor and five blocks of room as block names and map colors.
- Blocks, animals, items and armor use the Faithful 64x textures in `assets/faithful` (credit and licence there; https://faithfulpack.net). Animal shapes are in `pets/models.js`.
- Block shapes come from Minecraft 1.21.11's own blockstate and model files, packed into `assets/mcmodels.json` (Mojang's files, taken from the official client jar). `pets/blocks.js` turns them into faces, and builds the blocks the game draws from code (chests, beds, signs, banners, heads, shulker boxes, pots). Sign text and banner patterns are not sent, and copper golem statues are approximate.
- The page is a full-screen app with no site ribbon and no page scrolling: the name on top, the room in the middle, the inventory along the bottom. Coins and needs sit over the room's top left (tap for Stats); Turn and the menu (all pages, ceiling, Family home, Account, credits) sit top right.
- Horses are an original 3D cartoon horse (three.js, `pets/horse3d/`: `model.js` sculpts and rigs it, `horse.js` poses, dresses and draws it onto the 2D room). Coat color and marking style follow the real horse; patch positions don't. Without WebGL the Minecraft horse in `pets/draw.js` stands in. `/pets/horses/` shows all 35 styles doing each action.
- Tap the pet to stroke it. The whole floor fits the screen. Money is shown with `pets/coin.svg`; the menu is full-screen on phones.
- The sky behind it is smxrt's sky engine (`pets/sky.js`, weather code MIT from michaldyr, header in the file), fed by `pets/backdrop.js`. Weather is from Open-Meteo, only if the browser allows location, rounded to about 10 km.
- Laid out like classic Neopets: a menu (My pet, Closet, Shops, Games, Training, Explore, Diary, Help) with the pet and its stats down the side.
- Wearing: slots head, neck, body, legs, feet, back, held. Real items are worn while they are in the barrel; bought looks stay in the closet and are never real items. In game, horses, wolves, llamas, camels and foxes draw some of it themselves; the rest is an item display that follows the animal.
- Pets are our own block-style drawings, drawn in depth order so they can walk behind things.
- If the API is not installed, the page says pets are coming soon.

## Files

| Path | What it is |
|---|---|
| `pets.js`, `pets-rules.json` | API and game rules (Directus extension) |
| `schema.sql` | Three tables and the playtester flag |
| `plugin/` | FamilyPets Paper plugin; `plugin/build.sh` builds it with Docker |
| `install.py` | Installs both on gold-server; prints the restart commands |
| `/pets/` (repo root) | The website |
| `test.sh`, `test/` | Checks against a scratch database and a throwaway Minecraft server |

## Install or update (on gold-server)

```
cd ~/server-platform/fam-site-src/deploy/pet-game
plugin/build.sh
python3 install.py
docker restart homelab-directus-fam
systemctl --user restart minecraft-paper.service   # when nobody is playing
```

## Check

- `npm run test:pets` — rules and the page (mocked API)
- `deploy/pet-game/test.sh` on gold-server — the API on a scratch database
- `deploy/pet-game/test/minecraft.sh` on gold-server, after building — plugin, API and database together

Nothing automated plays as a person in the game: right-clicking the pet (feed, brush, play, lure home)
and Bedrock players need a hand playtest.

## Undo

Remove `plugins/FamilyPets.jar` and restart Minecraft. For the API, restore the extension folder from
the `family-pets-<date>` copy in `backup-private` and restart Directus. The tables can stay.

## Later

Mini-games, more than one pet, visiting other people's rooms.

## Personality and behavior

| File | Holds |
|---|---|
| `behaviors.json` | Personalities, behaviors per species, tricks, and every rate |
| `behavior.js` | Traits, emotion, priorities and the weighted choice |
| `bond.js` | Friendship, trust, relationships, memory, personality drift, collectibles |
| `training.js` | Noticing, practicing, rewarding and mastering tricks |
| `pets.js` | Needs, database, web and plugin routes |

The engines know nothing about Minecraft or the web: both are sent the same behavior (`move`, `pose`, `fx`, `look`, `line`) and act it out.

In game: empty hand strokes, water bucket gives a drink, say a trick's name to practice it.

`node simulate.mjs [species] [friendship]` prints how each personality spends its time.
