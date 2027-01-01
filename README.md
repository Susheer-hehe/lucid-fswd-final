# LUCID | The City That Can Be Remembered Only Once

CS-301L · Individual practical examination

The exam defines the dream, the observation rules and the conditions of publication. The atlas describes fictional places. Use simulated sessions only. Keep the entire starter, including .github, as an identifiable baseline in your private repository.

## Local theatre

Use Node.js 22.12 or later in the 22 series, or Node.js 24 with npm. Run these commands from the folder containing package.json.

    npm ci
    npm run check
    npm run build
    npm test
    npm start

Open http://127.0.0.1:3000/ in three independent browser profiles. Use a common dive name of one to forty lowercase letters, digits or hyphens. Open the dive from the keeper profile. Each guide enters one choice per beat. When the dream ends, return to the keeper for publication.

| Account | Local password | Seat |
|---|---|---|
| keeper | keeper-local | Memory theatre |
| iris | iris-local | Visual guide |
| echo | echo-local | Auditory guide |

Use the local SQL.js profile on a private computer. It stores the default atlas history in lucid.sqlite. The Compose profile uses generated credentials, PostgreSQL, Redis and a projection worker. Use a separate working database for each atlas.

## Recordings

Run the following commands in a second terminal. Use fresh dive names each time.

    npm run smoke
    node scripts/field.cjs data/canal.json bridge
    node scripts/replay.cjs exports/bridge.json 3 iris
    node scripts/replay.cjs exports/bridge.json
    node scripts/lenses.cjs exports/bridge.json
    npm run load

The field client operates all three seats and exports a journal. The replay arguments select a version and a seat. The default replay is the final keeper view. Lenses prints the projections for all three seats and is intended for private analysis. The Postman collection in ops uses collection variables. Set role, password, dive and base. Run Sign in when changing roles.

For the second atlas stop the first service. In Bash use

    ATLAS_FILE=data/tidal.json DB_FILE=tidal.sqlite npm start

In PowerShell use

    $env:ATLAS_FILE="data/tidal.json"
    $env:DB_FILE="tidal.sqlite"
    npm start

In the replay terminal set export ATLAS_FILE=data/tidal.json in Bash or $env:ATLAS_FILE="data/tidal.json" in PowerShell. Then run

    node scripts/field.cjs data/tide.json stair
    node scripts/replay.cjs exports/stair.json

Use fresh shells to return to Lantern Canal. The smoke client operates the canal recording.

## Policy laboratory

Build before using the offline tools. The laboratory reads the named atlas independently of the deployed service. Use silent, iris or echo as the channel.

    node scripts/lab.cjs data/lantern.json silent catalogue
    npm run part-a
    npm run part-a -- data/vertex.json
    npm run verify -- data/lantern.json evidence/lantern/silent.json
    node scripts/part-a.cjs draw evidence/lantern/silent.json
    node scripts/lab.cjs data/tidal.json echo catalogue

See Part-A.pdf for calculations and evidence. In the keeper session open Memory Theatre and choose either supplied example or upload a JSON atlas. POST /api/theatre accepts a JSON object containing example ("lantern" or "tidal") or file (base64 bytes). Uploads are retained in exports by revision. The CLI stores custom results under evidence by revision. The independent checker takes the original atlas followed by a single experiment file. The altered files should fail.

Run npm run fixtures to rebuild the paired records and seed 301. To print another atlas use node scripts/fixtures.cjs 42 with optional --impossible. For the optional Chrome test install playwright-core with npm install --no-save --package-lock=false playwright-core and run node scripts/browser-a.cjs with Chrome installed.

The web folder contains the React application. The src folder contains the domain, HTTP service, database and worker. The scripts folder contains local clients. Keep exported records and private settings separate from the release.

## Network deployment in the lab

Use Node 22.12+ and Docker Compose v2 with Linux containers. If Windows virtualization is unavailable, use the private GitHub Actions **Docker proof** workflow on Ubuntu. It runs on pushes changing the deployment files. The runner is temporary and provides no permanent public URL. The release scan is a separate gate.

### Start and inspect

Run from the repository root in PowerShell. Keep the original .env for subsequent starts. Never commit credentials or print rendered Compose configuration.

    if (!(Test-Path .env)) { node scripts/setup.cjs }
    docker compose config --quiet
    docker build -t lucid:local .
    docker compose up --no-build -d --wait --wait-timeout 150
    docker compose ps
    curl.exe -fsS http://127.0.0.1:8080/health
    curl.exe -fsS http://127.0.0.1:8080/ready

For Bash substitute `test -f .env || node scripts/setup.cjs` and `curl`. Leave IMAGE unset for the local build. For releases pull the approved immutable IMAGE reference first.

| Service | Address and purpose |
|---|---|
| React through NGINX | http://127.0.0.1:8080/ in separate keeper, Iris and Echo profiles with role passwords from .env |
| NestJS | http://127.0.0.1:8080/docs and http://127.0.0.1:8080/docs-json for OpenAPI |
| Events | Authenticated GET /api/dive/{id}/feed?after={cursor} using the role-specific snapshot version |
| Grafana | http://127.0.0.1:3100/ using admin and GRAFANA_PASSWORD |
| Prometheus | http://prometheus:9090 on the internal Compose network. No published host port. |
| Storage | db:5432 and cache:6379 on the private data network, with no host ports |

NGINX routes static content to the React frontend and API calls to east and west. Docker DNS refreshes addresses. Streaming uses HTTP/1.1 without response buffering. After a lost acknowledgement check the receipt using the original command key before retrying.

The Compose APIs and workers require PostgreSQL. The standalone SQL.js fallback is disabled in this profile. PostgreSQL loads the initial schema on a fresh volume. Startup uses a database advisory lock to serialize TypeORM migrations. Readiness queries the dive table. Worker health requires a recent heartbeat from the Redis and database loop. The pg, stream, history and dashboards volumes retain PostgreSQL, Redis AOF, Prometheus and Grafana data.

### Operational checks

    docker compose exec -T db psql -U logic -d logic -c "SELECT name FROM migrations"
    docker compose exec -T db psql -U logic -d logic -c "SELECT count(*) AS decisions, count(receipt) AS receipts FROM decision"
    docker compose exec -T cache redis-cli XINFO CONSUMERS lucid:dispatch loom
    docker compose exec -T prometheus wget -qO- http://127.0.0.1:9090/-/ready
    docker compose exec -T edge nginx -t
    $env:BASE_URL="http://127.0.0.1:8080"
    node --env-file=.env scripts/gate.cjs

For Bash use `export BASE_URL=http://127.0.0.1:8080`. The gate opens a rehearsal and checks privacy and three worker effects. In an isolated Lantern deployment only, run this additional test. It stops west during a sealed pair, submits through the survivor, restarts west, then checks SSE and database records.

    node --env-file=.env scripts/docker-proof.cjs

### Shutdown and troubleshooting

    docker compose stop
    docker compose start
    docker compose down

Stop and start retain containers. Down removes containers and retains named volumes. Avoid the volumes flag on installations containing records.

- For missing configuration, check .env and run docker compose config --quiet. Do not replace credentials for an existing volume.
- For 502 errors or readiness timeouts, run docker compose ps -a and docker compose logs --tail 50 east west edge db. Confirm the migration and /ready. Use docker compose start west after an interrupted drill.
- For delayed effects, inspect docker compose logs --tail 50 loom loom2 and the Redis group. Run docker compose run --rm --no-deps loom node dist/worker.js --reconcile only after confirming missing effects.
- For an expired stream, renew the session, fetch the current role projection and reconnect using its cursor. The edge hides /metrics.

## Release environment

Retain .github when importing the repository. GitHub Actions uses GHCR on main. Use a private repository with package publishing permission. Configure the staging and examination environments with approvals and an isolated trusted Linux runner labelled lucid with Docker Compose, curl and registry pull access. RELEASE_DIR points to a private directory outside the checkout with a separately generated .env. Set ENABLE_RELEASE to yes only on the intended repository. The script uses the lucid Compose project and the local ports above.

Use an isolated lab environment. Exclude private credentials, access tokens, development databases and dependency folders from submissions.


## Part B - The performance

Use npm ci, npm run build, npm test and npm start. Use three separate Chrome profiles and the same fresh dive ID. The keeper chooses rehearsal or official. Each guide opens Dive. After publication select Archive for playback or Journal for the record and annotations. Memory Theatre and Certificates provide the Part A evidence. Laboratory includes the score matrix. Part-B.pdf describes the experiments.

For full local checks on Windows with Chrome installed, run these PowerShell commands after building. These extra test tools are isolated from the app.

    npm.cmd install --prefix "$env:TEMP\lucidpw" playwright-core@1.66.1 embedded-postgres@19.0.0-beta.20 --no-audit --no-fund
    $env:NODE_PATH="$env:TEMP\lucidpw\node_modules"
    npm.cmd run part-b

Use free ports 3971, 3972 and 56487. The runner creates temporary synthetic databases and local login credentials. It refreshes evidence/performance, including new random live tickets. To regenerate just the HTTP records use node scripts/performance.cjs --records. For manual ticket selection set LUCID_TEST_DRAW=1 only on a local demonstration server. Without this flag the server rejects explicit tickets.

POST /api/dive/{id} accepts open with key, version 0, revision, kind, world, channel and optional testTicket. For choose send key, version from your private view, seat, beat and bit. Publish uses a keeper key and current version. GET the same path for a projection, optionally with ?at= for a private step or keeper version. The /feed suffix accepts ?after= and streams projections. /receipt/{key} checks your own submission. /events returns the keeper or published journal. /notes accepts tag, version (resolved beat), op, text and seen tags after publication.

### Part B audit and replay

See [Part-B-Audit.md](Part-B-Audit.md) for the requirement checks and [Part-B.pdf](Part-B.pdf) for the reader test. After the Part B setup above, run these commands in the same PowerShell session.

    npm.cmd run check
    npm.cmd run build
    node --test --test-reporter=tap tests/*.test.cjs | Set-Content -Encoding utf8 evidence/performance/unit.tap
    node scripts/browser-a.cjs
    npm.cmd run part-b

The full run tests both local atlases, a real temporary PostgreSQL cluster, two API replicas, browser recovery, reverse-order event delivery and the projection contract. Evidence appears in evidence/performance. Live ticket samples and draw IDs vary. The reader test is a retained observation, not generated by the runner.

For Docker after Windows restarts, use a clean local checkout with Docker Desktop running. If .env is absent run node scripts/setup.cjs once. Use docker compose config --quiet followed by docker compose up --build -d --wait and visit http://127.0.0.1:8080. Use separate Compose projects and databases for different atlases. The default is Lantern. Set ATLAS_FILE=data/tidal.json for the other profile. The internal metrics endpoint is reserved for the isolated Compose network. Direct local servers require keeper authorization for metrics. Do not enable INTERNAL_METRICS on directly exposed APIs. The Docker runtime was not exercised in this audit.

## Part C - distributed demonstration

See Part-C-Audit.md for limitations. Use Bash in an isolated checkout. Set up Docker Desktop after Windows has been restarted by the operator. Never run fault scripts on a shared stack.

    npm ci
    npm run build
    npm test
    test -f .env || node scripts/setup.cjs
    docker compose up --build -d --wait
    export BASE_URL=http://127.0.0.1:8080
    node --env-file=.env scripts/gate.cjs
    node --env-file=.env scripts/histories.cjs
    node scripts/linear.cjs evidence/distributed/race.json
    bash ops/incident.sh
    bash ops/recover.sh
    node --env-file=.env scripts/workload.cjs
    node --env-file=.env scripts/workload.cjs --fault
    docker compose run --rm --no-deps loom node dist/worker.js --reconcile
    docker compose down

Run the appeal on a fresh atlas without prior corrections. Incident rehearsal deliberately deletes the isolated Redis stream and one derived effect. Keep credentials and backups outside source control. Migrations run at startup. The browser and /docs share the edge address. Use the Postman sign-in item with local variables. Choose commands use beat plus version (2 times beat minus 1), seat and bit. Existing files translate via scripts/field.cjs. For evidence GET /api/dive/appeal/evidence?beat=2&sequence=1. For corrected optimization POST /api/dive/appeal/jobs with channel and sequence, then GET /api/dive/appeal/jobs/{job} or POST its pause, resume or cancel suffix. Supply parent on a new opening to reference a published dive.

Release only from a reviewed main branch with ENABLE_RELEASE=yes, protected examination environment and configured staging and examination runners. ops/release.sh retains the previous digest and uses the same database on rollback.

## PostgreSQL-only verification

Run in PowerShell using two free API ports 3991 and 3992 and database port 56491.

    npm.cmd ci
    npm.cmd run build
    npm.cmd install --prefix "$env:TEMP\lucidpw" embedded-postgres@19.0.0-beta.20 --no-audit --no-fund
    $env:NODE_PATH="$env:TEMP\lucidpw\node_modules"
    node scripts/postgres-audit.cjs

The harness creates an isolated, persistent PostgreSQL data directory under TEMP, runs two Nest API processes, injects a failure only in this test database, restarts the database and one API, then stops them. It does not use the default developer database. See evidence/distributed/postgres.json. No SQL.js tests are included. The API still defaults to SQL.js outside this harness when DATABASE_URL is absent.

Final run passed 17 checks. An earlier assertion incorrectly counted correction dispatches as original outbox rows. The corrected check separately requires eight rows for each of sequences 0, 1 and 2. This is restart persistence, not backup restoration. Redis delivery and Docker were outside the audit.

## Part D - live demonstration and viva

Open the [live guide](part-d/guide.md), [engineering board and self-review](part-d/engineering.md) and [three decision records](part-d/adr/). Copy the [appeal template](part-d/template/) to a new case folder on a fresh branch. Record and commit the prediction, reasoning and falsifier before executing the changed input.

1. Run the original and changed atlases into separate folders with the existing Part A CLI. Compare history classes, the pure floor, exact lottery and tight worlds.
2. Trace the requested interface and service changes. Save a focused before/after check and compare the original published view.
3. Start from the affected seat, distinguish two explanations using a receipt or projection, and reconcile all three views. Preserve the original key.
4. For the viva, explain Tidal L under Iris sending. Two equal tickets give 7 and 10, hence 17/2. The guide traces both histories, tile indexes, the upper bound and a second optimal witness.

The live changes, interruption and examiner ruling are pending. Keep the completed bundle private and omit credentials.

### Remote Docker verification

[Ubuntu run 53129338882](https://github.com/Susheer-hehe/lucid-fswd-final/actions/runs/53129338882) passed at commit ea2ad4b. All ten services were healthy. PostgreSQL 17.12 recorded migration Performance1800000000000. NGINX reached both replicas, served a sealed pair while west was stopped, and reached both after restart. SSE resumed at private version 3. Three durable effects and two Redis consumers were verified. See [runner evidence](evidence/docker/runner.txt). The temporary environment was removed after verification.

The separate [release workflow](https://github.com/Susheer-hehe/lucid-fswd-final/actions/runs/53129338888) blocked promotion at the image scan. Its scan.json reported 47 HIGH and 2 CRITICAL vulnerability entries. Resolve and rescan before release. Windows Docker Desktop was not used.
