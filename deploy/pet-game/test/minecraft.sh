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

cmd forceload add -16 -16 15 15
# The barrel is one block under the middle of the floor; the space is the five blocks above the floor.
cmd setblock 0 -61 0 minecraft:barrel
cmd fill -4 -60 -4 4 -60 4 minecraft:oak_planks
cmd fill -4 -59 -4 -4 -58 4 minecraft:bricks
cmd setblock 2 -59 2 minecraft:red_carpet
cmd setblock -4 -58 -4 minecraft:oak_log
cmd item replace block 0 -61 0 container.0 with minecraft:carrot 4
cmd item replace block 0 -61 0 container.1 with minecraft:diamond 3
# Stands in for the player placing a renamed "!pet" barrel, which needs a real client.
curl -s -X POST "http://127.0.0.1:$port/family/pets/server/claim" -H 'X-Pets-Secret: test-plugin-secret' -d "{\"uuid\":\"$uuid\",\"world\":\"world\",\"x\":0,\"y\":-61,\"z\":0}" >/dev/null

until_sql "the space is saved, with no pet yet" "SELECT x||','||y||','||z||' '||(species IS NULL) FROM family_pets" "0,-61,0 true"
until_sql "the floor and five blocks of room arrive" "SELECT jsonb_array_length(room->'cells') FROM family_pets" "486"
until_sql "each block arrives with its state" "SELECT bool_or(e->>'b' <> '')::text FROM family_pets, jsonb_array_elements(room->'palette') e" "true"
until_sql "the barrel contents arrive" "SELECT string_agg(i->>'id'||':'||(i->>'count'),' ' ORDER BY i->>'id') FROM family_pets, jsonb_array_elements(barrel) i" "carrot:4 diamond:3"

# A saddled horse is left alone until the saddle comes off; an unnamed animal is never adopted.
cmd summon minecraft:pig 2 -59 -2 '{CustomName:"Porky",NoAI:1b}'
cmd summon minecraft:cow -2 -59 -2 '{NoAI:1b}'
cmd summon minecraft:horse -2 -59 2 '{CustomName:"Dobbin",Tame:1b,NoAI:1b,equipment:{saddle:{id:"minecraft:saddle"}}}'
sleep 6
until_sql "a saddled horse isn't taken" "SELECT species IS NULL FROM family_pets" "t"
cmd kill @e[type=minecraft:horse]
cmd kill @e[type=minecraft:cow]
cmd kill @e[type=minecraft:pig]
cmd summon minecraft:rabbit 1 -59 1 '{CustomName:"Clover",RabbitType:1}'
until_sql "a name-tagged rabbit becomes the pet, colour and all" "SELECT species||' '||name||' '||variant FROM family_pets" "rabbit Clover white"
sleep 4
until_log "one pet appears, by name" 'execute if entity @e[type=minecraft:rabbit,name=Clover]' 'Test passed\. Count: 1$'
until_log "it keeps its colour" 'data get entity @e[type=minecraft:rabbit,limit=1] RabbitType' 'entity data: 1$'
cmd "damage @e[type=minecraft:rabbit,limit=1] 100"
until_log "the pet can't be hurt" 'execute if entity @e[type=minecraft:rabbit]' 'Test passed\. Count: 1$'
until_sql "it has a personality and is doing something" "SELECT (traits->>'primary' IS NOT NULL)||' '||(behavior->>'line' IS NOT NULL) FROM family_pets" "true true"
# Holds one behavior for ten minutes, so what the mob does with it can be checked.
behave() { echo "UPDATE family_pets SET behavior=jsonb_build_object('id','test','move','$1','pose',$2,'fx','$3','look',false,'line','is being tested','until',(extract(epoch from now())*1000)::bigint+600000);" | sql; }
behave corner null hop
sleep 6
until_log "sent to a corner, it leaves the middle" 'execute positioned 0 -59 0 unless entity @e[type=minecraft:rabbit,distance=..3]' 'Test passed'
curl -s -X POST "http://127.0.0.1:$port/family/pets/server/care" -H 'X-Pets-Secret: test-plugin-secret' -d "{\"uuid\":\"$uuid\",\"action\":\"pet\"}" >/dev/null
until_sql "petting builds friendship" "SELECT friendship>0 FROM family_pets" "t"

echo "UPDATE family_pets SET hunger=40, stats_at=now();" | sql

queue() { echo "INSERT INTO family_pet_commands(pet_id,type,args) SELECT id,'$1','$2' FROM family_pets;" | sql; }
queue feed '{"food":"carrot"}'
until_sql "website feeding takes a carrot and feeds" "SELECT status||' '||(SELECT round(hunger)>70 FROM family_pets)||' '||(SELECT barrel::text LIKE '%\"carrot\", \"count\": 3%' OR barrel::text LIKE '%\"count\": 3, \"id\": \"carrot\"%' FROM family_pets) FROM family_pet_commands WHERE type='feed'" "done true true"
# As if the report had been lost: the same command is offered again and must not take a second carrot.
echo "UPDATE family_pet_commands SET status='pending' WHERE type='feed';" | sql
until_sql "a repeated command is only reported" "SELECT status FROM family_pet_commands WHERE type='feed'" "done"
until_log "...and took nothing more" 'data get block 0 -61 0 Items' 'count: 3, Slot: 0b|Slot: 0b, count: 3|count: 3, id: "minecraft:carrot"|id: "minecraft:carrot", count: 3'

queue trade '{"diamonds":2}'
until_sql "trading diamonds pays coins" "SELECT coalesce(sum(delta),0) FROM family_pet_ledger WHERE reason LIKE 'traded%'" "200"
queue deliver '{"item":"ball","material":"slime_ball","label":"Bouncy ball","price":60}'
until_sql "a purchase lands in the barrel" "SELECT count(*) FROM family_pets, jsonb_array_elements(barrel) i WHERE i->>'id'='shop:ball'" "1"
queue trade '{"diamonds":50}'
until_sql "too few diamonds fails" "SELECT status FROM family_pet_commands WHERE args->>'diamonds'='50'" "failed"

cmd setblock 0 -62 0 minecraft:hopper
sleep 4
until_log "a hopper can't drain the barrel" 'data get block 0 -62 0 Items' 'data: \[\]'
cmd setblock 0 -62 0 minecraft:dirt
cmd summon minecraft:tnt 1 -59 0 '{fuse:1}'
sleep 3
until_log "an explosion leaves the barrel" 'execute if block 0 -61 0 minecraft:barrel' 'Test passed'
cmd fill -4 -60 -4 4 -60 4 minecraft:oak_planks

echo stop >&3; wait $mc; : > "$dir/console.log"; start_server
until_log "after a restart there is exactly one pet" 'execute if entity @e[type=minecraft:rabbit,name=Clover]' 'Test passed\. Count: 1$'

echo "UPDATE family_pets SET last_care_at=now()-interval '8 days';" | sql
until_sql "a neglected pet runs away" "SELECT away_since IS NOT NULL FROM family_pets" "t"
read -r ax az <<< "$(echo "SELECT away_x||' '||away_z FROM family_pets" | sql)"
[ -n "${az:-}" ] || { echo "FAIL the runaway has no hiding place"; fails=$((fails+1)); ax=200; az=200; }
cmd forceload add $ax $az
until_log "...and waits $ax,$az" "execute positioned $ax ~ $az if entity @e[type=minecraft:rabbit,distance=0..400]" 'Test passed'
until_log "...away from the room" "execute positioned 0 -59 0 unless entity @e[type=minecraft:rabbit,distance=..50]" 'Test passed'
curl -s -X POST "http://127.0.0.1:$port/family/pets/server/return" -H 'X-Pets-Secret: test-plugin-secret' -d "{\"uuid\":\"$uuid\",\"food\":\"carrot\"}" >/dev/null
until_log "and is back in its room once lured" "execute positioned 0 -59 0 if entity @e[type=minecraft:rabbit,distance=..12]" 'Test passed'

grep -E 'Exception|\[FamilyPets\].*(failed|unavailable)|Could not pass event' "$dir/console.log" | head -10
# Animals that think for themselves (no goals to remove) still get adopted and stay.
echo "UPDATE family_pets SET species=NULL, name=NULL, variant=NULL;" | sql
cmd kill @e[type=minecraft:rabbit]
for kind in frog camel armadillo; do
  echo "UPDATE family_pets SET species=NULL, name=NULL, variant=NULL;" | sql
  sleep 5
  cmd summon minecraft:$kind 1 -59 1 '{CustomName:"Kind"}'
  until_sql "a $kind can be the pet" "SELECT species FROM family_pets" "$kind"
  sleep 6
  until_log "...and stays in the space" "execute positioned 0 -59 0 if entity @e[type=minecraft:$kind,distance=..9]" 'Test passed\. Count: 1$'
done
# A sitting behavior really sits an animal that can.
echo "UPDATE family_pets SET species=NULL, name=NULL, variant=NULL, behavior=NULL;" | sql
cmd kill @e[type=minecraft:armadillo]
sleep 5
cmd summon minecraft:wolf 1 -59 1 '{CustomName:"Kind"}'
until_sql "a wolf can be the pet" "SELECT species FROM family_pets" "wolf"
behave stay "'sit'" none
sleep 8
until_log "...and sits when it wants to" 'data get entity @e[type=minecraft:wolf,limit=1] Sitting' 'entity data: 1b$'
# A bought bed is placed in the room, and a monster outside frightens the pet.
cmd kill @e[type=minecraft:wolf]
queue deliver '{"item":"lamp","material":"lantern","label":"Night lamp","price":100}'
until_sql "a lamp arrives" "SELECT count(*)>0 FROM family_pets, jsonb_array_elements(barrel) i WHERE i->>'id'='shop:lamp'" "t"
queue place '{"item":"lamp","material":"lantern","label":"Night lamp","dx":-2,"dz":-2}'
until_log "a placed lamp stands in the room" 'execute if block -2 -59 -2 minecraft:lantern' 'Test passed'
queue deliver '{"item":"bed","material":"red_bed","label":"Pet bed","price":150}'
until_sql "a bed arrives" "SELECT count(*)>0 FROM family_pets, jsonb_array_elements(barrel) i WHERE i->>'id'='shop:bed'" "t"
queue place '{"item":"bed","material":"red_bed","label":"Pet bed","dx":2,"dz":-2}'
until_sql "the bed is taken from the barrel and placed" "SELECT status||' '||coalesce(message,'') FROM family_pet_commands WHERE args->>'item'='bed' AND type='place'" "done Pet bed is in the room."
until_log "a placed bed has both halves" 'execute if block 2 -59 -2 minecraft:red_bed[part=foot] if block 2 -59 -1 minecraft:red_bed[part=head]' 'Test passed'
cmd summon minecraft:zombie 6 -60 0 '{NoAI:1b,CustomName:"Boo",PersistenceRequired:1b}'
until_sql "a monster close by frightens it" "SELECT behavior->>'id' IN ('shelter','reassure') FROM family_pets" "t"
cmd kill @e[type=minecraft:zombie]
queue deliver '{"item":"food:carrot","material":"carrot","label":"Carrot","price":9,"plain":true}'
until_sql "bought food is ordinary food" "SELECT status FROM family_pet_commands WHERE args->>'item'='food:carrot'" "done"
until_log "...with no name or tag on it" 'execute if items block 0 -61 0 container.* minecraft:carrot[!custom_name,!custom_data]' 'Test passed'
# Gear: a horse draws its own armor and saddle, anything else is carried beside the animal.
dressed() { echo "UPDATE family_pets SET outfit='$1'::jsonb, barrel='$2'::jsonb;" | sql; sleep 5; }
echo "UPDATE family_pets SET species=NULL, name=NULL, variant=NULL, behavior=NULL;" | sql
cmd kill @e[type=minecraft:rabbit]
cmd kill @e[type=minecraft:wolf]
sleep 5
cmd summon minecraft:horse 1 -59 1 '{CustomName:"Kind"}'
until_sql "a horse can be the pet" "SELECT species FROM family_pets" "horse"
dressed '{"body":"diamond_horse_armor","back":"saddle","head":"diamond_helmet"}' '[{"id":"diamond_horse_armor","count":1},{"id":"saddle","count":1},{"id":"diamond_helmet","count":1}]'
until_log "the horse wears its armor" 'execute if entity @e[type=minecraft:horse,nbt={equipment:{body:{id:"minecraft:diamond_horse_armor"}}}]' 'Test passed'
until_log "...and its saddle" 'execute if entity @e[type=minecraft:horse,nbt={equipment:{saddle:{id:"minecraft:saddle"}}}]' 'Test passed'
until_log "the helmet is carried beside it" 'execute if entity @e[type=minecraft:item_display]' 'Test passed\. Count: 1$'
cmd kill @e[type=minecraft:item]
cmd "kill @e[type=minecraft:horse]"
until_log "a killed pet drops none of it" 'execute unless entity @e[type=minecraft:item]' 'Test passed'
sleep 6
dressed '{}' '[]'
until_log "taking it off removes the display" 'execute unless entity @e[type=minecraft:item_display]' 'Test passed'
echo "failures: $fails"
exit $((fails > 0))
