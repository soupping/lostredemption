# Repository Guidelines

## Project Overview

Lost Redemption (失落救赎) is a Simplified-Chinese, three-layer strategy/survival game: develop an army and evade pursuit on the middle layer, recruit special units above, and recover fallen soldiers below while managing resentment. The browser and offline Windows editions share the same frontend; cloud and desktop saves are independent.

## Architecture & Data Flow

- `web/index.html` loads **classic scripts in order**: `audio.js` → `game.js` → `upper.js` → `lower.js` → `story.js` → `tutorial.js` → `scenarios.js` → `save.js`. There is no frontend framework, bundler, or compilation step. Preserve loading order and external-script event listeners; CSP disallows inline JavaScript.
- `web/game.js` owns tuning `CONFIG`, mutable run state `S`, middle-layer rules, Canvas rendering, and shared DOM panels. `upper.js`/`lower.js` register layer hooks in `UI`: actions, availability, day settlement, drawing, clicks, and panel information. Reuse `UI[S.layer]`, not a parallel dispatch/component system.
- Input → `doAction()`/`endDay()` → layer rules mutate `S` → `render()` updates maps/panels, tutorial hooks, and scheduled persistence. Layer transitions rebuild the action panel and reset transient targeting. Keep `S` identity stable: `loadState()` restores it in place, migrates old saves, and rolls back failed restores.
- `save.js` serializes Sets, coalesces writes, and allows one save request in flight. Browser requests use same-origin `/api/*` with `X-Token`; `server/server.js` delegates persistence to synchronous, parameterized SQLite access in `server/db.js`. Windows uses a restricted WebView2 bridge and local profile files instead of the Node server. Browser offline entry does **not** save.

## Key Directories

- `web/`: shipped browser assets, shared by both editions.
- `server/`: Express hosting/accounts/cloud saves; `server/data/` is runtime data, not source.
- `desktop/windows/`: .NET 8 WPF/WebView2 host and local-save bridge.
- `tools/sim/`: rule regressions, deterministic map/run checks, and balance simulations. `tools/assets/`: procedural icon generation.
- `scripts/`, `steam/windows/`: Windows packaging and Steam staging/templates. `release/` and `steam/stage/` are generated outputs.
- `docs/`: current rules in `design/`, release/QA workflows in `plans/`, historical reviews and document-rendering snapshots elsewhere. Consult `docs/README.md`; old extracted review text is not authoritative current rules.

## Development Commands

Run from the project root unless stated otherwise:

```bash
npm ci                         # Root development dependencies (jsdom)
npm ci --prefix server         # Separate Express dependency installation
npm run start:web              # http://localhost:3000; also npm start --prefix server
npm test                       # Seeded maps/run, regressions, endings/siege, rebels
npm run test:smoke             # All frontend scripts loaded in page order
npm run test:regressions       # Focused rule/integration regression script
npm run icons                  # Regenerate branded assets in web/
dotnet restore desktop/windows/LostRedemption.Windows.csproj
npm run desktop                # Windows host, Release configuration
npm run test:desktop           # Compilation only; requires prior restore
npm run pack:win               # Self-contained win-x64 directory and versioned ZIP
```

No browser build, lint, or formatter command is configured. `npm run dist:win` invokes the same packer. For reproducible initial-map balance checks:

```bash
node tools/sim/balance_runner.js --suite map-baseline --seed-set quick --verify-replay --strict
```

Use `tools/sim/balance_runner.md` for suite/seed/report contracts. `npm run sim:strategy` is an outdated exploratory simulation, not balance acceptance evidence. Steam staging instructions and required external inputs are in `steam/windows/README.md`.

## Code Conventions & Common Patterns

- JavaScript is plain browser scripting or Node CommonJS: `'use strict'`, two-space indentation, semicolons, mostly single-quoted strings. Match nearby code; use `camelCase`, `UPPER_SNAKE_CASE` tuning constants, lowercase filenames, and kebab-case action/DOM IDs. Chinese comments and UI strings are normal.
- Prefer free functions, literal registries, and existing shared state over new classes or dependency-injection frameworks. Optional cross-script integrations use `typeof hook === 'function'`; DOM helpers include `$('#id')` and standard selectors. Keep gameplay tuning in `CONFIG`, `SKY`, or `ABYSS`.
- Action definitions come from each layer's `UI.buttons`; `ACTION_GROUPS`, `buildActionPanel()`, and `setActionLabel()` in `game.js` handle presentation. Preserve `data-act`, stable grouping/order, unavailable-but-visible actions, disabled explanations, armed targeting, and scenario guidance. Theme selection is `body.dataset.layer`; check lower/upper overrides and compact/mobile CSS when changing shared styles.
- Browser async code uses `async`/`await` or promise chains with local failure handling. Preserve the save queue's dirty/busy semantics and restoration rollback. Use `textContent` for account/user-provided text.
- Express 4 async handlers explicitly catch errors and call `next(error)`; final middleware returns JSON errors without exposing internal details. Use parameterized database queries and asynchronous password hashing; never add blocking password derivation.
- **Bump changed JS/CSS `?v=` URLs in `web/index.html`.** The server serves these resources immutable for a year; HTML is not cached. Keep document/server CSP policies aligned.

## Important Files

- `web/game.js`: shared state, combat, transitions, input, action panels, save migration.
- `web/upper.js`, `web/lower.js`: layer rules and registrations; `web/story.js`: optional map stories.
- `web/scenarios.js`: teaching lessons/action gates; `web/tutorial.js`: in-game guidance; `web/save.js`: account/save lifecycle.
- `web/index.html`, `web/style.css`: entrypoint, script/cache versions, DOM hooks, themes/responsive layouts.
- Root and `server/package.json`/lockfiles: actual commands and dependencies; `server/server.js`, `server/db.js`: HTTP/storage boundaries.
- `desktop/windows/LostRedemption.Windows.csproj`, `MainWindow.xaml.cs`: desktop toolchain, web asset inclusion, bridge initialization.
- `docs/design/lost_redemption_v4_7.docx`: current design; `docs/plans/steam-first-release-checklist.md`: release acceptance.

## Runtime/Tooling Preferences

- Use **Node + npm**, not Bun as the application/test runtime. Server minimum is Node 22.5 for `node:sqlite`; locked jsdom development tooling needs `^22.22.2 || ^24.15.0 || >=26.0.0`. **Node 24.15+ is the practical shared baseline.** Root and server installs are separate.
- Windows development requires the .NET 8 SDK, NuGet access, and WebView2 Evergreen Runtime; packaging uses PowerShell. Published builds include .NET but still require WebView2. Distribute the whole release directory, not only the executable.
- Configure through process environment, not an assumed `.env` loader: `PORT`, `HOST`, `SAVE_TTL_DAYS`, `LOGIN_RATE_PER_MIN`, `TRUST_PROXY`, `GAME_DATA_DIR`; optional `HEALTH_DETAILS=1`. Use `HOST=127.0.0.1` behind a same-host proxy. Relative `GAME_DATA_DIR` resolves against the process working directory.
- Never commit databases/WAL files, passwords, tokens, production configuration, or generated releases. Desktop data lives under `%LOCALAPPDATA%\LostRedemption`; keep cloud and local save expectations separate.

## Testing & QA

- Tests are standalone CommonJS scripts using **jsdom + `node:vm`** and throwing assertions against actual game scripts, not Jest/Vitest. Canvas/timers are stubbed: these checks do not prove visual layout. No coverage threshold is configured; cover relevant state transitions, boundaries, and save compatibility rather than source text or incidental wording.
- Run `npm test` after rule/balance changes, plus the relevant simulation. Reuse `tools/sim/balance_harness.js` for seeded balance suites rather than copying game formulas. Initial-map baseline results do not establish whole-run win rates; inspect ending/simulation output as well as exit status.
- Before submitting gameplay/UI changes, start the real server, verify `GET /api/health` returns `{ "ok": true }`, and exercise the affected path in a browser. Review all affected layer themes, short windows/mobile, targeting/disabled states, tutorial guidance, and scrolling with end-day controls reachable. Capture screenshots for UI changes.
- Save changes require login, save/reload, password protection/recovery, and clearing saves; exercise browser and desktop paths when affected. Desktop build checks are not runtime QA: use the clean-machine checklist for Windows/WebView2, offline operation, DPI/input, and persistence.
