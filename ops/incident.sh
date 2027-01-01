#!/usr/bin/env bash
set -euo pipefail
# Isolated Compose rehearsal only, fresh volumes
export BASE_URL=http://127.0.0.1:8080
mkdir -p evidence/distributed
docker compose stop loom loom2
trap 'docker compose start loom loom2' EXIT
node --env-file=.env scripts/field.cjs data/canal.json appeal
node --env-file=.env scripts/appeal.cjs appeal
docker compose run --rm --no-deps -v "$PWD/scripts:/opt/lucid/scripts:ro" loom node scripts/fence.cjs > evidence/distributed/fence.txt
failpoint(){
 local code=0
 docker compose run --rm --no-deps -e "CRASH_AT=$1" loom node dist/worker.js || code=$?
 test "$code" = "$2"
}
failpoint send 71
failpoint commit 72
docker compose start loom loom2
sleep 10
docker compose stop loom loom2
docker compose exec -T cache redis-cli DEL lucid:dispatch
docker compose exec -T db psql -U logic -d logic -c "DELETE FROM bulletin WHERE dive='appeal' AND version=2 AND interpretation=1"
docker compose run --rm --no-deps loom node dist/worker.js --reconcile
docker compose start loom loom2
sleep 10
docker compose exec -T db psql -U logic -At logic -c "select interpretation,count(*),count(distinct version) from bulletin where dive='appeal' group by interpretation order by interpretation" > evidence/distributed/effects.txt
test "$(grep -c '|8|8$' evidence/distributed/effects.txt)" = 5
