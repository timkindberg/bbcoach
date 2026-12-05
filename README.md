# bbcoach

Bench Coach: a mobile-first, offline PWA for running subs and playing time for a youth rec basketball team on game day. No accounts and no backend. Everything is saved in the browser's localStorage.

## Use it

```sh
npm install
npm run dev       # local dev server
npm test          # planner + game logic unit tests
npm run build     # type-check and build the PWA into dist/
npm run preview   # serve the built app
```

Deployed on Vercel: every push to `main` goes to production, and every pull request gets its own preview URL. Saved data lives in the browser per web address, so install the production URL on your phone; previews start empty. You can also host `dist/` on any static host, open it on your phone once while online, then "Add to Home Screen". After that it works with no connection.

## Screens

- **Team**: roster (name, jersey, primary + secondary floor spots, optional balancing tier) and league rules.
- **Plan**: attendance (Here / 2nd half / Out), generate the shift plan, and tap two players to swap. Warnings update live, but a plan is never blocked from being saved.
- **Live**: half-court with the five spots, bench with a "next in" queue, one-tap subs (bench player, then court player), Start/Pause/Resume, End half, clock nudges, fouls, timeouts, undo, and re-plan.
- **Summary**: minutes, fouls, minimum met, and optional effort stats.

## Floor spots

| Spot | Where | Group |
| --- | --- | --- |
| 1 | Top of the key (brings the ball up) | Top |
| 2 / 3 | Left / right wing | Wings |
| 4 / 5 | Left / right low | Low |

## Planner

`src/domain/planner.ts`. A greedy fill (fewest minutes first) is improved by a deterministic local search that swaps court and bench players within a shift and trades shifts between players. Spots within a shift are assigned exactly (all 120 orderings). The score is weighted in the league's priority order:

1. Every player reaches the minimum (hard)
2. Someone who plays spot 1 is at spot 1 (near-hard, warns if impossible)
3. Players on spots they list (neighbouring spot preferred as a fallback)
4. Even minutes
5. Skill-tier balance across shifts
6. No more than 2 shifts sitting in a row

Re-planning uses the same solver with already-played shifts locked, real minutes as a starting balance, and only players who can still play.

## Sharing a team between coaches (optional)

The roster, lineups, rules and finished-game summaries can be shared through a Turso database. Every phone keeps its own copy and works fully offline. It syncs in the background whenever it has a connection, and live games stay on the phone running them.

Setup:
1. Create a database at [turso.tech](https://turso.tech), then copy its URL and a read & write token.
2. In the Vercel project settings, add the environment variables `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` for Production and Preview.
3. In the app, tap **Team → Share → Share this team** and give the code to the other coach. They tap **Join**.

The database token stays on the server (`api/`). Only a hash of each team code is stored. Anyone with a code can edit that team.
