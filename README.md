# LUCID | The City That Can Be Remembered Only Once

CS-301L Â· Individual practical examination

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

Use Docker with Compose v2. In a fresh working copy run these commands.

    node scripts/setup.cjs
    docker build -t lucid:local .
    docker compose up --no-build -d --wait
    docker compose ps

Setup generates an untracked .env file once. Use its role passwords for the network profile. The NGINX address is http://127.0.0.1:8080/. The two services use PostgreSQL and Redis. Open Grafana at http://127.0.0.1:3100/ using admin and GRAFANA_PASSWORD. Open the Lucid dashboard. Prometheus runs at http://127.0.0.1:9090/. PostgreSQL runs ops/schema.sql when its named volume is first created. Stop the stack with docker compose down to retain the database.

Set BASE_URL to http://127.0.0.1:8080 using export BASE_URL=http://127.0.0.1:8080 in bash or $env:BASE_URL="http://127.0.0.1:8080" in PowerShell. Run network clients as follows.

    node --env-file=.env scripts/rehearsal.cjs
    node --env-file=.env scripts/field.cjs
    node --env-file=.env scripts/load.cjs

## Release environment

Retain .github when importing the repository. GitHub Actions uses GHCR on main. Use a private repository with package publishing permission. Configure the dream environment with approvals and an isolated trusted Linux runner labelled lucid with Docker Compose, curl and registry pull access. RELEASE_DIR points to a private directory outside the checkout with a separately generated .env. Set ENABLE_RELEASE to yes only on the intended repository. The script uses the lucid Compose project and the local ports above.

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

## Part C · distributed demonstration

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

## Part D · live demonstration and viva

Open the [live guide](part-d/guide.md), [engineering board and self-review](part-d/engineering.md) and [three decision records](part-d/adr/). Copy the [appeal template](part-d/template/) to a new case folder on a fresh branch. Record and commit the prediction, reasoning and falsifier before executing the changed input.

1. Run the original and changed atlases into separate folders with the existing Part A CLI. Compare history classes, the pure floor, exact lottery and tight worlds.
2. Trace the requested interface and service changes. Save a focused before/after check and compare the original published view.
3. Start from the affected seat, distinguish two explanations using a receipt or projection, and reconcile all three views. Preserve the original key.
4. For the viva, explain Tidal L under Iris sending. Two equal tickets give 7 and 10, hence 17/2. The guide traces both histories, tile indexes, the upper bound and a second optimal witness.

The live changes, interruption and examiner ruling are pending. Keep the completed bundle private and omit credentials.
