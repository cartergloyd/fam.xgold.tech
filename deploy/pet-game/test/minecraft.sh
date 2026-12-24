#!/usr/bin/env bash
# Run on gold-server after plugin/build.sh. A throwaway Paper server (localhost only, flat world) with just
# FamilyPets, talking to the API over a scratch database. Drives it from the console and checks the results.
set -uo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
live="/home/gold/Minecraft Server"
dir=$HOME/pets-test/server
port=8899
uuid=11111111-1111-4111-8111-111111111111
fails=0

cleanup() {
  [ -n "${mc:-}" ] && { echo stop >&3; for _ in $(seq 60); do kill -0 "$mc" 2>/dev/null || break; sleep 1; done; kill "$mc" 2>/dev/null; }
  docker rm -f pets-test-api >/dev/null 2>&1
  wait "${api:-}" 2>/dev/null
}
trap cleanup EXIT

sql() { docker exec -i gold-platform-postgres sh -c 'psql -qAt -U "$POSTGRES_USER" -d pets_scratch'; }
cmd() { echo "$*" >&3; sleep 1; }
# Waits until a query answers with the wanted text.
until_sql() { # description, query, wanted
  for _ in $(seq 40); do [ "$(echo "$2" | sql 2>/dev/null)" = "$3" ] && { echo "ok   $1"; return 0; }; sleep 1; done
  echo "FAIL $1 (got: $(echo "$2" | sql 2>&1 | head -c 200))"; fails=$((fails+1))
}
until_log() { # description, console command, wanted pattern
  local from
  for _ in $(seq 30); do
    from=$(wc -l < "$dir/console.log"); cmd "$2"
    tail -n +"$((from+1))" "$dir/console.log" | grep -qE "$3" && { echo "ok   $1"; return 0; }
  done
  echo "FAIL $1: $(tail -n 3 "$dir/console.log")"; fails=$((fails+1))
}

docker rm -f pets-test-api >/dev/null 2>&1 # a leftover would make the new run drop its own database
rm -rf "$dir"; mkdir -p "$dir/plugins/FamilyPets"
cp -L "$live/server.jar" "$dir/server.jar"
cp -r "$live/libraries" "$live/versions" "$live/cache" "$dir/"
cp "$here/plugin/target/FamilyPets.jar" "$dir/plugins/"
echo "eula=true" > "$dir/eula.txt"
cat > "$dir/server.properties" <<P
online-mode=false
server-ip=127.0.0.1
server-port=25599
level-type=minecraft\:flat
view-distance=4
simulation-distance=4
spawn-protection=0
P
printf 'api-url: "http://127.0.0.1:%s/family"\nsecret: "test-plugin-secret"\n' "$port" > "$dir/plugins/FamilyPets/config.yml"

"$here/test.sh" serve $port > "$HOME/pets-test/api.log" 2>&1 &
api=$!
for _ in $(seq 40); do curl -s -o /dev/null "http://127.0.0.1:$port/family/pets/server/state" && break; sleep 1; done

start_server() {
  rm -f "$dir/in"; mkfifo "$dir/in"
  (cd "$dir" && exec "$live/java/jre-25/bin/java" -Xms256M -Xmx900M -jar server.jar nogui < in >> console.log 2>&1) &
  mc=$!
  exec 3> "$dir/in"
  for _ in $(seq 180); do grep -q 'Done (' "$dir/console.log" 2>/dev/null && return 0; sleep 1; done
  echo "server did not start"; tail -30 "$dir/console.log"; exit 1
}
: > "$dir/console.log"; start_server

echo "INSERT INTO family_pets(user_id,species,name,personality,hunger,hygiene,happiness,energy,stats_at,last_care_at)
 SELECT id,'rabbit','Clover','shy',40,40,40,100,now(),now() FROM family_users WHERE name='Carter';" | sql

cmd forceload add -16 -16 15 15
cmd fill -4 -61 -4 4 -61 4 minecraft:oak_planks
cmd fill -4 -60 -4 -4 -59 4 minecraft:bricks
cmd setblock 2 -60 2 minecraft:red_carpet
cmd setblock 0 -60 0 minecraft:barrel
cmd item replace block 0 -60 0 container.0 with minecraft:carrot 4
cmd item replace block 0 -60 0 container.1 with minecraft:diamond 3
cmd pet claim world 0 -60 0 $uuid

until_sql "claiming saves the room's place" "SELECT world||','||x||','||y||','||z FROM family_pets" "world,0,-60,0"
until_sql "the room's blocks arrive" "SELECT jsonb_array_length(room->'cells') FROM family_pets" "567"
until_sql "the barrel contents arrive" "SELECT string_agg(i->>'id'||':'||(i->>'count'),' ' ORDER BY i->>'id') FROM family_pets, jsonb_array_elements(barrel) i" "carrot:4 diamond:3"
until_log "one pet appears, by name" 'execute if entity @e[type=minecraft:rabbit,name=Clover]' 'Test passed\. Count: 1$'
cmd "damage @e[type=minecraft:rabbit,limit=1] 100"
until_log "the pet can't be hurt" 'execute if entity @e[type=minecraft:rabbit]' 'Test passed\. Count: 1$'

queue() { echo "INSERT INTO family_pet_commands(pet_id,type,args) SELECT id,'$1','$2' FROM family_pets;" | sql; }
queue feed '{"food":"carrot"}'
until_sql "website feeding takes a carrot and feeds" "SELECT status||' '||(SELECT round(hunger)>70 FROM family_pets)||' '||(SELECT barrel::text LIKE '%\"carrot\", \"count\": 3%' OR barrel::text LIKE '%\"count\": 3, \"id\": \"carrot\"%' FROM family_pets) FROM family_pet_commands WHERE type='feed'" "done true true"
# As if the report had been lost: the same command is offered again and must not take a second carrot.
echo "UPDATE family_pet_commands SET status='pending' WHERE type='feed';" | sql
until_sql "a repeated command is only reported" "SELECT status FROM family_pet_commands WHERE type='feed'" "done"
until_log "...and took nothing more" 'data get block 0 -60 0 Items' 'count: 3, Slot: 0b|Slot: 0b, count: 3|count: 3, id: "minecraft:carrot"|id: "minecraft:carrot", count: 3'

queue trade '{"diamonds":2}'
until_sql "trading diamonds pays coins" "SELECT coalesce(sum(delta),0) FROM family_pet_ledger WHERE reason LIKE 'traded%'" "200"
queue deliver '{"item":"ball","material":"slime_ball","label":"Bouncy ball","price":60}'
until_sql "a purchase lands in the barrel" "SELECT count(*) FROM family_pets, jsonb_array_elements(barrel) i WHERE i->>'id'='shop:ball'" "1"
queue trade '{"diamonds":50}'
until_sql "too few diamonds fails" "SELECT status FROM family_pet_commands WHERE args->>'diamonds'='50'" "failed"

cmd setblock 0 -61 0 minecraft:hopper
sleep 4
until_log "a hopper can't drain the barrel" 'data get block 0 -61 0 Items' 'data: \[\]'
cmd setblock 0 -61 0 minecraft:oak_planks
cmd summon minecraft:tnt 1 -60 0 '{fuse:1}'
sleep 3
until_log "an explosion leaves the barrel" 'execute if block 0 -60 0 minecraft:barrel' 'Test passed'

echo stop >&3; wait $mc; : > "$dir/console.log"; start_server
until_log "after a restart there is exactly one pet" 'execute if entity @e[type=minecraft:rabbit,name=Clover]' 'Test passed\. Count: 1$'

echo "UPDATE family_pets SET last_care_at=now()-interval '8 days';" | sql
until_sql "a neglected pet runs away" "SELECT away_since IS NOT NULL FROM family_pets" "t"
read -r ax az <<< "$(echo "SELECT away_x||' '||away_z FROM family_pets" | sql)"
[ -n "${az:-}" ] || { echo "FAIL the runaway has no hiding place"; fails=$((fails+1)); ax=200; az=200; }
cmd forceload add $ax $az
until_log "...and waits $ax,$az" "execute positioned $ax ~ $az if entity @e[type=minecraft:rabbit,distance=0..400]" 'Test passed'
until_log "...away from the room" "execute positioned 0 -60 0 unless entity @e[type=minecraft:rabbit,distance=..50]" 'Test passed'
curl -s -X POST "http://127.0.0.1:$port/family/pets/server/return" -H 'X-Pets-Secret: test-plugin-secret' -d "{\"uuid\":\"$uuid\",\"food\":\"carrot\"}" >/dev/null
until_log "and is back in its room once lured" "execute positioned 0 -60 0 if entity @e[type=minecraft:rabbit,distance=..12]" 'Test passed'

grep -E 'Exception|\[FamilyPets\].*(failed|unavailable)|Could not pass event' "$dir/console.log" | head -10
echo "failures: $fails"
exit $((fails > 0))
