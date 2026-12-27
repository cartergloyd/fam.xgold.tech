-- Family Pets. Safe to run again. Apply to the fam database.
BEGIN;
ALTER TABLE family_users ADD COLUMN IF NOT EXISTS pets_tester boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS family_pets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL UNIQUE REFERENCES family_users(id),
 species text NOT NULL, name text NOT NULL CHECK(length(name) BETWEEN 1 AND 16), personality text NOT NULL,
 hunger real NOT NULL, hygiene real NOT NULL, happiness real NOT NULL, energy real NOT NULL,
 stats_at timestamptz NOT NULL, last_care_at timestamptz NOT NULL,
 care_days integer NOT NULL DEFAULT 0, care_day text, walked_at timestamptz, played_at timestamptz, accessory text,
 away_since timestamptz, away_x integer, away_z integer,
 world text, x integer, y integer, z integer,
 room jsonb, barrel jsonb NOT NULL DEFAULT '[]'::jsonb,
 date_created timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS family_pet_ledger (
 id bigserial PRIMARY KEY, pet_id uuid NOT NULL REFERENCES family_pets(id),
 delta integer NOT NULL, reason text NOT NULL, key text NOT NULL UNIQUE,
 date_created timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS family_pet_commands (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), pet_id uuid NOT NULL REFERENCES family_pets(id),
 type text NOT NULL CHECK(type IN ('feed','deliver','trade')), args jsonb NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','done','failed')), message text,
 date_created timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
-- A row starts as a claimed space; the pet arrives when a name-tagged animal is brought into it.
ALTER TABLE family_pets ADD COLUMN IF NOT EXISTS variant text;
ALTER TABLE family_pets ALTER COLUMN species DROP NOT NULL;
ALTER TABLE family_pets ALTER COLUMN name DROP NOT NULL;
ALTER TABLE family_pets ALTER COLUMN personality DROP NOT NULL;
ALTER TABLE family_pets DROP CONSTRAINT IF EXISTS family_pets_name_check;
ALTER TABLE family_pets ADD CONSTRAINT family_pets_name_check CHECK(length(name) BETWEEN 1 AND 50);
-- Personality, bond, what it is doing and what it remembers. See behavior.js.
ALTER TABLE family_pets ADD COLUMN IF NOT EXISTS traits jsonb;
ALTER TABLE family_pets ADD COLUMN IF NOT EXISTS friendship real NOT NULL DEFAULT 0;
ALTER TABLE family_pets ADD COLUMN IF NOT EXISTS behavior jsonb;
ALTER TABLE family_pets ADD COLUMN IF NOT EXISTS memory jsonb;
ALTER TABLE family_pets ADD COLUMN IF NOT EXISTS thirst real NOT NULL DEFAULT 100;
ALTER TABLE family_pets ADD COLUMN IF NOT EXISTS social real NOT NULL DEFAULT 100;
ALTER TABLE family_pets ADD COLUMN IF NOT EXISTS exercise real NOT NULL DEFAULT 100;
ALTER TABLE family_pets ADD COLUMN IF NOT EXISTS trust real NOT NULL DEFAULT 30;
ALTER TABLE family_pets ADD COLUMN IF NOT EXISTS familiarity real NOT NULL DEFAULT 0;
ALTER TABLE family_pets ADD COLUMN IF NOT EXISTS tricks jsonb;
ALTER TABLE family_pets ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 0;
ALTER TABLE family_pet_commands DROP CONSTRAINT IF EXISTS family_pet_commands_type_check;
ALTER TABLE family_pet_commands ADD CONSTRAINT family_pet_commands_type_check CHECK(type IN ('feed','deliver','trade','place'));
-- What the pet has on, by slot, and the looks bought for it.
ALTER TABLE family_pets ADD COLUMN IF NOT EXISTS outfit jsonb;
ALTER TABLE family_pets ADD COLUMN IF NOT EXISTS wardrobe jsonb;
UPDATE family_pets SET outfit=jsonb_build_object(CASE WHEN accessory='collar' THEN 'neck' ELSE 'head' END,'shop:'||accessory), accessory=NULL WHERE accessory IS NOT NULL;
-- One barrel action at a time per pet, so coins and food can't be spent twice.
CREATE UNIQUE INDEX IF NOT EXISTS family_pet_commands_pending ON family_pet_commands(pet_id) WHERE status='pending';
ALTER TABLE family_pets OWNER TO fam;
ALTER TABLE family_pet_ledger OWNER TO fam;
ALTER TABLE family_pet_commands OWNER TO fam;
-- Minigame saves, one per member and game.
CREATE TABLE IF NOT EXISTS family_pet_games (
 user_id uuid NOT NULL REFERENCES family_users(id), game text NOT NULL,
 state jsonb, best integer NOT NULL DEFAULT 0, played_at bigint NOT NULL DEFAULT 0,
 PRIMARY KEY (user_id, game)
);
ALTER TABLE family_pet_games OWNER TO fam;
-- Playtesters. To open the game to every linked member, set "open": true in pets-rules.json.
UPDATE family_users SET pets_tester=true WHERE name IN ('Carter','Marisa');
COMMIT;
