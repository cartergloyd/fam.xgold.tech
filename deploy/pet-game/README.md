# Family Pets: build plan

A pet game at `fam.xgold.tech/pets/` that shares each pet with the family Minecraft server.
Status: built for playtesting by Carter and Marisa. Decisions below are from 2026-12-24.

## How it plays

1. Sign in on the website with a linked Minecraft account (Java or Bedrock).
2. Adopt a pet: pick a species and a name.
3. In Minecraft, look at a barrel and run `/pet claim`. The 9x9 around it is the pet's room.
4. Care for the pet on either side. The website shows the room in 3D, as you built it.

## Rules

| Topic | Rule |
|---|---|
| Pets | One per person |
| Species | Rabbit, cat, wolf, fox, parrot. Others later |
| Stats | Hunger, hygiene, happiness, energy (0–100) |
| Growth | Baby becomes adult after 7 days with care |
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
  9x9x6 blocks (plus the floor) as block names and map colors.
- Blocks are flat-colored cubes (slabs half height). No Mojang textures.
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

Mini-games, more species, more than one pet, visiting other people's rooms.
