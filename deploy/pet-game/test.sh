#!/usr/bin/env bash
# Run on gold-server. Makes a throwaway database, runs the API checks against it, and drops it.
# `./test.sh serve PORT` instead leaves the API listening for a test Minecraft server.
set -euo pipefail
cd "$(dirname "$0")"
DB=pets_scratch
pg() { docker exec -i gold-platform-postgres sh -c 'psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$0"' "$1"; }
work=$(mktemp -d)
cp pets.js pets-rules.json behavior.js behaviors.json bond.js training.js ../family-hub/hub-session.js package.json test/harness.mjs test/api.mjs "$work/"
chmod -R a+rX "$work"
echo "DROP DATABASE IF EXISTS $DB; CREATE DATABASE $DB;" | pg postgres
trap 'echo "DROP DATABASE IF EXISTS $DB WITH (FORCE);" | pg postgres; rm -rf "$work"' EXIT
pg $DB < test/seed.sql
pg $DB < schema.sql
url=$(docker exec gold-platform-postgres sh -c 'printf "postgres://%s:%s@127.0.0.1:5432/pets_scratch" "$POSTGRES_USER" "$POSTGRES_PASSWORD"')
image=$(docker inspect homelab-directus-fam --format '{{.Image}}')
run() { PETS_DB="$url" docker run --rm --network host -e PETS_DB -v "$work:/t:ro" --entrypoint node "$@"; }
if [ "${1:-}" = serve ]; then
  run --name pets-test-api "$image" -e "import('/t/harness.mjs').then(h=>h.serve(${2:-8899}))"
else
  run "$image" /t/api.mjs
fi
