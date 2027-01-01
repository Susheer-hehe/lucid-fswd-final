#!/bin/bash
set -euo pipefail
# Restore only to a NEW database in an isolated project.
mkdir -p evidence/distributed
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U logic logic < ops/performance.sql > evidence/distributed/plans.txt
umask 077
file=$(mktemp)
trap 'rm -f "$file"' EXIT
docker compose exec -T db pg_dump -U logic -Fc logic > "$file"
target=restore_$(date +%s)
docker compose exec -T db createdb -U logic "$target"
docker compose exec -T db pg_restore -U logic --exit-on-error -d "$target" < "$file"
query="select id,md5(state) from dive where state::jsonb->>'phase'='Published' order by id"
for db in logic "$target";do
 docker compose exec -T db psql -U logic -At "$db" -c "$query" > "evidence/distributed/$db.txt"
done
test -s evidence/distributed/logic.txt
diff evidence/distributed/logic.txt "evidence/distributed/$target.txt"
echo "Restored $target. Use a fresh Redis instance for replay."
