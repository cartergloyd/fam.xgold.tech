#!/usr/bin/env python3
"""Install Family Pets on gold-server. Safe to run again.

Applies schema.sql, adds the API to the family Directus extension (backing it up first), and puts the
built plugin and its config in the Minecraft plugins folder. Restarts nothing: it prints the commands.
Run plugin/build.sh first.
"""
from pathlib import Path
import datetime
import secrets
import shutil
import subprocess

source = Path(__file__).resolve().parent
platform = Path('/home/gold/server-platform')
roots = [platform / 'public-apps/fam/extensions/directus-extension-family-directory',
         platform / 'homelab-dashboard-src/deploy/family-directory/directus-extension-family-directory']
plugins = Path('/home/gold/Minecraft Server/plugins')
jar = source / 'plugin/target/FamilyPets.jar'
stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
backup = platform / 'backup-private' / ('family-pets-' + stamp)

assert jar.exists(), 'Build the plugin first: deploy/pet-game/plugin/build.sh'
roots = [root for root in roots if (root / 'index.js').exists()]
assert roots, 'The family extension was not found.'

prepared = []
for root in roots:
    body = (root / 'index.js').read_text()
    if "import petsHub from './pets.js';" not in body:
        anchor = 'minecraftHub(router, { database });'
        assert anchor in body, 'Endpoint handler changed; review integration before installing.'
        body = ("import petsHub from './pets.js';\nimport { sessionUser as petSessionUser } from './hub-session.js';\n"
                + body.replace(anchor, anchor + '\n petsHub(router, { database }, { sessionUser: petSessionUser });'))
    prepared.append((root, body))

# One secret, shared by the API and the plugin. Kept from an earlier install.
existing = [root / 'pets-secret' for root in roots if (root / 'pets-secret').exists()]
secret = existing[0].read_text().strip() if existing else secrets.token_hex(32)

with open(source / 'schema.sql') as schema:
    subprocess.run(['docker', 'exec', '-i', 'gold-platform-postgres', 'sh', '-c',
                    'psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d fam'], stdin=schema, check=True)

for index, (root, body) in enumerate(prepared):
    shutil.copytree(root, backup / str(index))
    for name in ['pets.js', 'pets-rules.json', 'behavior.js', 'behaviors.json', 'bond.js', 'training.js']:
        shutil.copy2(source / name, root / name)
    (root / 'pets-secret').touch(mode=0o600)
    (root / 'pets-secret').write_text(secret + '\n')
    (root / 'index.js').write_text(body)

config = plugins / 'FamilyPets/config.yml'
config.parent.mkdir(exist_ok=True)
config.touch(mode=0o600)
config.write_text('api-url: "http://127.0.0.1:8056/family"\nsecret: "%s"\n' % secret)
shutil.copy2(jar, plugins / 'FamilyPets.jar')

print(f'Installed. Previous extension files: {backup}\nNow restart, when nobody is playing:\n'
      '  docker restart homelab-directus-fam\n  systemctl --user restart minecraft-paper.service')
