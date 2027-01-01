# Live appeal · PowerShell quick guide

Use the project root. The commands assume dependencies installed with npm ci. A new branch is for the actual assessment. Inspect git status first and keep unrelated edits separate. Do not run the changed input until the prediction is sealed.

## 1. Capture and seal

```powershell
git status --short
$case = "appeal-" + (Get-Date -Format yyyyMMdd-HHmmss)
git switch -c $case
$bundle = "appeals/$case"
New-Item -ItemType Directory -Force $bundle | Out-Null
Copy-Item part-d/template/*.md $bundle
git rev-parse HEAD
Copy-Item (Read-Host "Examiner atlas path") "$bundle/original.json"
Copy-Item "$bundle/original.json" "$bundle/changed.json"
```

Apply only the specified input change to changed.json. For direction only, retain identical files and record both modes. Complete 01-prediction.md, including a falsifier. A Git commit preserves an inspectable snapshot. Show its hash to the examiner before execution.

```powershell
Get-FileHash "$bundle/*.json" -Algorithm SHA256
git add -- "$bundle/01-prediction.md" "$bundle/original.json" "$bundle/changed.json"
git commit -m "Seal prediction and inputs before measurement" -- "$bundle/01-prediction.md" "$bundle/original.json" "$bundle/changed.json"
git rev-parse HEAD
```

## 2. Measure and compare

Record the seal hash in 02-results.md. Select each mode from silent, iris or echo. Run the existing exact search and independent checker in separate folders. Do not rerun into a previous evidence folder.

```powershell
npm.cmd run build
$old = Read-Host "Original channel"
$new = Read-Host "Changed channel"
node scripts/part-a.cjs "$bundle/original.json" "$bundle/before"
node scripts/part-a.cjs "$bundle/changed.json" "$bundle/after"
node scripts/checker.cjs "$bundle/original.json" "$bundle/before/$old.json"
node scripts/checker.cjs "$bundle/changed.json" "$bundle/after/$new.json"
$a = Get-Content -Raw "$bundle/before/$old.json" | ConvertFrom-Json
$b = Get-Content -Raw "$bundle/after/$new.json" | ConvertFrom-Json
$a,$b | ForEach-Object { [pscustomobject]@{Mode=$_.mode;Status=$_.status;Vectors=$_.stats.count;Pure=$_.pure.floor;Lottery=$_.certificate.value;Tight=$_.certificate.tight -join ','} } | Format-Table
if ($a.pure -and $b.pure) { Compare-Object ($a.pure.table -split "`n") ($b.pure.table -split "`n") }
```

Read pure.map in beat order, pure.replays for supporting frames and certificate.support for tickets. Compare identical prefixes first. Two winning tables may differ because of tie-breaking. Use a fixed witness to isolate the cause. A null pure result means no safe policy. The generated altered.json is an intentional negative control. For a counterexample use two beats and 2–4 worlds. Start at two worlds and weights [1,1], the minimum allowed. Prove exclusions before claiming minimality.

## 3. Find the change and run focused regressions

| Live request | Start here | Check |
|---|---|---|
| Keyboard route or linked histories | web/main.jsx navigation and hash state, web/Theatre.jsx map, web/Performance.jsx playback and matrix, web/style.css | Focus target, keyboard activation, order and accessible text |
| Information split or delayed message | src/logic.ts cue, play and enumerate, src/dive.ts project, data/projections.json, scripts/checker.cjs | Test the beat before, at and after delivery. Check both roles and lost links. |
| Sender cost or protected minimum | src/logic.ts score, src/theatre.ts solve, src/lottery.ts, src/register.ts | Check feasibility, exact expectations, tie-break and counter-distribution. |
| Interpretation comparison | src/archive.ts effective and evidence, src/main.ts routes, web/Performance.jsx | Pin sequence zero and compare provenance at the overlap. |
| Recovery | web/queue.js, web/feed.js, src/store.ts, src/worker.ts | Original key, private progress, durable receipt, contiguous bulletins |

Before coding, add a focused test for the actual requirement. Run it before and after, changing the evidence filename. These existing checks are baselines. The new behavior needs its own assertion. For UI work use a focused Playwright assertion following scripts/curtain.cjs.

```powershell
npm.cmd run build
node --test --test-name-pattern="persistent delivery|independent tidal|official action|sealed partner|stale command" tests/part-a.test.cjs tests/performance.test.cjs tests/curtain.test.cjs 2>&1 | Tee-Object "$bundle/baseline.txt"
git diff --stat
```

A presentation-only change can retain verified mathematical records. A timing change can invalidate reachable histories and pruning. A fee or new objective requires fresh scores or bounds even if feasible action tables survive. Retain original records. Existing atlas hashes alone do not version the rule code. Keep the old code path for existing dives and identify new rules separately before changing semantics. Compare the same published dive through the API before and after deployment.

## 4. Recover without guessing

Start with one seat's symptom and two explanations. For a missing acknowledgement, distinguish a lost reply from an unsent draft using the original key. For stale display, compare the fresh private snapshot with the selected historical cursor. For projection delay, compare committed journal versions and contiguous bulletins as keeper.

Run the following in separate role terminals. Use port 3000 locally or 8080 for Compose. Use the same role as the affected draft. Do not record tokens.

```powershell
$base = "http://127.0.0.1:3000"
$dive = Read-Host "Dive ID"
$role = Read-Host "Role"
$cred = Get-Credential -UserName $role -Message "Local theatre login"
$body = @{name=$role;password=$cred.GetNetworkCredential().Password} | ConvertTo-Json
$auth = Invoke-RestMethod "$base/login" -Method Post -ContentType application/json -Body $body
$headers = @{Authorization="Bearer " + $auth.token}
$uri = "$base/api/dive/$dive"
Invoke-RestMethod $uri -Headers $headers | ConvertTo-Json -Depth 80
$key = Read-Host "Original command key"
Invoke-RestMethod "$uri/receipt/$key" -Headers $headers
if ($role -eq "keeper") {
  Invoke-RestMethod "$uri/events" -Headers $headers | Select-Object -ExpandProperty version
  Invoke-RestMethod "$uri/bulletins?sequence=0" -Headers $headers | Select-Object -ExpandProperty version
}
```

If accepted, refresh and return to Live. Never issue another choice. If absent, verify the current session, dive, seat, beat, revision and unsealed status before syncing the existing draft with its original key. After expiry sign in again and review the draft. If another profile sealed, preserve that accepted choice. For a published record save each role's view with separate filenames. Use the keeper's exported full journal with matching ATLAS_FILE for offline replay.

```powershell
node scripts/replay.cjs "$bundle/journal.json" 1 iris
node scripts/replay.cjs "$bundle/journal.json" 1 echo
docker compose ps
docker compose logs --tail 30 loom loom2
docker compose run --rm --no-deps loom node dist/worker.js --reconcile
```

The Docker commands require a running Compose stack. Use reconciliation only for confirmed missing effects. Never run the destructive incident demonstration against the live assessment. Recheck all three authorized views and record any uncertainty.

## 5. Viva example from existing evidence

Tidal, Iris sends, world L. Open evidence/tidal/iris.json. The two one-ticket policies give L 7 and 10. The expectation is 17/2. On this lost link the receiver sees ? from beat two.

| Beat | Iris key | Echo key | Tile | Pairs and points |
|---|---|---|---|---|
| 1 | iris/0//_ | echo/0//_ | +--+ | Both 00, index 0, +2 |
| 2 | iris/00/0/_ | echo/01/0/? | +--+ | Both 11, index 3, +5 |
| 3 | iris/001/01/_ | echo/010/01/? | -++- | 00 at index 0 earns 0, 01 at index 1 earns 3 |

The council gives L and R half the weight each. All safe vectors average at most 17/2 against that distribution. Every optimal mixture must therefore give both L and R exactly 17/2. K and M need not receive 10. In K,L,M,N,P,Q,R order mix witness index 6, [8,7,8,10,10,10,10], equally with [10,10,10,10,10,10,7]. K and M now get 9. Changing L's final entry at index 0 from minus to X would fracture the first supported policy, invalidating that lower-bound witness.

```powershell
node scripts/checker.cjs data/tidal.json evidence/tidal/iris.json
```

Complete 03-changes.md, 04-incident.md and 05-ruling.md. Include reviewer notes, both inputs, prediction commit, results, focused test logs and sanitized incident evidence. Inspect the folder for secrets. Package only the appeal folder.

```powershell
git show HEAD --stat
Compress-Archive -Path "$bundle/*" -DestinationPath "$case.zip"
```
