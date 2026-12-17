# Simulated clock

The operator activity simulator replays a year of activity day by day, and the
API stamps server time, so the whole local stack has to believe it is the date
the simulator says. `fake-clock.mjs` is an `--import` preload that replaces the
global `Date` in a Node process. Every process sharing `clock.txt` derives its
offset from that file's mtime, so processes that started at different moments
agree on the instant.

It is off unless you ask for it. `compose.clock.yml` is what turns it on, and a
plain `docker compose up` never reads that file.

## Running the stack on a simulated clock

```bash
docker compose -f compose.yml -f compose.clock.yml up -d
npm run clock -- 2026-02-16
```

Time flows at the real rate from there. Run `npm run clock` again to jump to
another date; it takes effect everywhere within a quarter of a second, with no
restart. Only move forwards — nothing in the stack expects to see time go
backwards. A jump of more than an hour lands beyond the lifetime of any token
already issued, so whoever is signed in has to sign in again.

`npm run clock -- off` hands the stack back to real time, which is itself a jump
backwards of however far the run had got. It ends the run: bring the stack down
rather than carrying on against it.

A process of your own joins the clock through the same preload:

```bash
NODE_OPTIONS="--import $PWD/test/support/simulator/clock/fake-clock.mjs" \
FAKE_CLOCK_FILE="$PWD/test/support/simulator/clock/clock.txt" \
node your-script.js
```

`simulated-clock.js` exports `setSimulatedNow` and `clearSimulatedClock` for a
process that moves the clock itself.

## Running journey specs on the clock

`npm run test:clock` runs Playwright with the preload, so any date a spec works
out for itself agrees with the stack. It takes the usual Playwright arguments:

```bash
npm run clock -- 2027-01-15
npm run test:clock -- --config=playwright.config.js --grep @decWaste
```

The browser Playwright drives is not on the clock, so client-side script still
sees today's date.

## Running the `@simulatedClock` specs

These specs need the stack started on a set date, and tell Playwright which one through `PW_SIMULATED_CLOCK_START`. A describe for another date skips:

```bash
start=$(jq -r '."2026-activities-closed"' test/support/simulator/clock/simulated-dates.json)
printf '%s' "$start" > test/support/simulator/clock/clock.txt
docker compose -f compose.yml -f compose.clock.yml up -d
PW_SIMULATED_CLOCK_START=$start npm run test:local -- --grep @simulatedClock
```

Bring the stack down before starting it on another date: the clock only moves forwards.

## What the override does besides mounting the preload

Mongo's TTL monitor runs on real time, so it would reap an unsubmitted summary
log whose simulated expiry is in the real past, within a minute of the upload.
The override starts mongod with `ttlMonitorEnabled=false`.

The Defra ID stub ages a registration out after three days, a lifetime meant for
a stub rather than for a year of activity. It reads the clock, so three
simulated days is all it takes. Past that it answers its sign-in page instead of
a redirect, with no error, and registering again mints a new Defra ID
organisation that has lost the scopes the backend linked. The override raises
`REGISTRATIONS_STORE_TTL` to 400 days.

The uploader stamps each upload's DynamoDB expiry on the simulated clock, a
week ahead, and floci expires it on real time. A stack started on a date more
than a week behind real time would lose every upload, so the override raises
`SESSION_TABLE_TTL` to ten years.

`npm run test:unit` checks the preload.

## What the clock does not reach

The HTTP `Date` response header stays on real time. Node stamps it from a
snapshot taken at bootstrap, which replacing the global cannot reach, so the
header and the log line for the same request disagree. Nothing reads it.

Redis is not a Node process, so its keys expire on real time. The Defra ID
stub's session keys carry a six-hour real expiry while the stub writes simulated
timestamps into their contents. A simulated jump never trips this. A run taking
more than six real hours to execute does, on a schedule that has nothing to do
with the dates being simulated.
