# KL Economic Empire

A single-player, local-first economic strategy simulation set on an interactive 3D map of Kuala Lumpur.
You are the President of a **fictional, alternate-history autonomous Kuala Lumpur**: set taxes and budgets,
commission infrastructure, manage public debt and the central bank, and run a sovereign wealth fund across
**80 simulated equities** (36 Bursa Malaysia + 44 US names). Choose a 2-, 3-, 5- or 10-year term (default 2). Score is
judged at the end of the term on growth, public wealth, citizen satisfaction, stability and global standing; victory needs
75/100 with approval of at least 60 and no insolvency. An opt-in **Boom mode** sandbox removes realistic speed limits on growth.

> **Fiction notice.** Real KL has no president with these powers. Company names and tickers are real, but every
> price, financial statement, dividend and event is a deterministic **simulation** — not market data and not
> investment advice.

## Screenshots

![President's briefing: Info views menu, GDP and treasury charts, news with fictional public figures, and nearest rival economies over the 3D KL map](docs/screenshots/briefing.jpg)
*The President's briefing over the 3D Kuala Lumpur map, with the Info views menu and nearest-rival GDP ranking.*

![Economy window: GDP, treasury, debt, unemployment, inflation, approval, cash positions, monthly fiscal flows and housing](docs/screenshots/finances.jpg)
*The Economy window opened from the treasury readout. All figures are simulated.*

## Run it (macOS, Node 20+)

```bash
npm install
npm run dev        # http://localhost:5173
```

| Script | What it does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | Strict type-check + production build to `dist/` |
| `npm test` | Vitest: clock, calendars, orders, accounting invariants, causal chains, campaign and Boom suites |
| `npm run e2e` | Playwright browser tests (first time: `npx playwright install chromium`). `E2E_PORT=5174 npm run e2e` runs a separate server so parallel worktrees don't test each other |
| `npm run lint` / `npm run format` | ESLint / Prettier |
| `npm run balance` | Dev-only multi-seed strategy comparison; JSON in `artifacts/balance.json`. Optional `-- --seeds 401,402 --output artifacts/check.json` |
| `npm run multipliers` | Dev-only macro validation: paired shock experiments (spending, OPR, oil, levy, RON95) against published ranges; JSON in `artifacts/multipliers.json` |
| `npm run profile` | Dev-only engine timings plus isolated 12-second real 3× Chromium sample across a month close; port 5176, results in `artifacts/` |

No backend, accounts or paid APIs. The map uses free **OpenFreeMap** vector tiles (needs internet; the simulation
keeps running offline and the map shows a fallback message).

## Controls

- **Space** pause/resume · **1/2/3/5** speed · **Esc** close panel · **?** help
- 1× = 20 game minutes per real second, 2× = 40, 3× = 60, 5× = 100. The only time skips are the paused-only **Skip 15 days** and **Skip to month close** buttons (PROJECT_SPEC §26): they run the same hourly ticks, one game day per frame, stop early on critical alerts, decisions, steered MPC meetings and the term end, and Pause cancels them (autosave before each; **Undo skip** restores it). A 24-month term is ~14.6 h at 1×,
  ~4.9 h at 3× or ~2.9 h at 5×; a 10-year term is about 15 h at 5×. The game auto-pauses (and autosaves) when the tab is hidden and never catches up offline.
- Click company pills on the map (only **OSM-verified** KL locations), or open *Stock markets*.
- Bursa trades 09:00–12:30 & 14:30–17:00 MYT; US stocks trade 09:30–16:00 New York time (overnight in KL).
  Orders on a closed exchange queue for the next open and expire after 7 days.

## Project layout

```
src/engine/      pure, deterministic simulation (no React)
src/data/        companies, OSM-verified locations, fictional economic baseline, events, projects
src/store/       Zustand store + real-time loop (rAF), visibility auto-pause, autosave
src/map/         MapLibre GL + OpenFreeMap 3D buildings and company markers
src/components/  HUD, panels, charts
src/persistence/ versioned save format + IndexedDB storage
tests/           Vitest suites        e2e/  Playwright specs        docs/  design records
```

See `PROJECT_SPEC.md` (source of truth), `docs/decisions.md`, `docs/economy-model.md`, `docs/game-balance.md`
and `docs/data-sources.md`.

The campaign report explains calendar-adjusted growth, a small capped external-shock adjustment, sustainable real
public wealth, cumulative fiscal flows and fund gain excluding transfers. Human validation of the 75-point victory
bar is pending; see `docs/playtesting.md`. Browser profiling includes hosted-map/rendering costs, so results depend
on the machine and network; measured results are in `docs/performance.md`. Neither developer script adds time-skip
controls to the player UI; the only player skips are the safe ones in §26.

### Malaysia baseline, trade and forex

New campaigns now start from dated official Malaysian GDP, federal debt, a treasury cash proxy and2027 operating
allocations, while retaining the KL map. **Baseline & sources** explains reference dates, groupings, links and remaining
model assumptions. Prices, companies' financials, future economic outcomes and events remain fictional.

Open **Trade & central bank** to queue import tariffs/export services for next month and buy/sell USD using segregated
central-bank inventory. The OPR follows BNM's automatic rule unless you choose **I set the rate**; a manual target is moved
at most 50bp per MPC meeting and clamped to 1.25–6%. Treasury and SWF cash appear in full digits beside **Month closes in**;
click either to open its account panel. Treasury uses federal deposits at BNM only, not all government cash.

Schema4 preserves older KL saves with their original money and calibration. Start a new campaign to use the national
baseline and sourced reserve inventory; existing saves are not silently converted. Trade history in upgraded saves
starts from the upgrade date, so the first recorded month is partial.

### Economic controls

Open **Economic controls** in the Government rail for sector tax relief, multi-year ministry appropriations,
new-debt term/refinancing strategy and automatic reserve-limited FX bands. Review dialogs show fiscal costs and
tradeoffs. Ministry outcomes are synthetic coverage/readiness indices; debt uses an amortising pool, not bullet bonds.
Schema5 saves preserve these settings; older saves receive neutral controls without changing money or RNG.

### Economic explanations and alerts

Click GDP, unemployment, inflation, approval or treasury in the Economy summary to inspect the measured changes,
current mechanisms and policy/project delays. The bottom approval indicator also opens its explanation.
Accounting contributions and current conditions are separated; the game does not claim exact causal policy forecasts.

Open **Alerts & settings** for treasury coverage, unemployment, housing-cost pressure and project-cost warnings.
Thresholds, notification detail, confirmation pause and optional critical-alert pause are saved on this device.
Critical alerts pause only when enabled; resume manually after reviewing them. History covers the current session,
and loading a save does not repeat existing warnings. Time remains Pause / 1× / 2× / 3× / 5× plus the paused-only safe skips (§26), with no offline catch-up.
New campaigns also offer **Export downturn** and **Energy squeeze**, with starting shocks explained on their cards. Each
scenario costs output over the term and does not out-score the balanced start (D-141).

### How the economy responds (recent rule changes)

Each rule below is recorded in `docs/decisions.md` and covered by a test.

- **Default is recoverable (D-136).** After 30 days in arrears without market access the government is insolvent:
  no borrowing, a trust penalty and a score cap of 30. Six clean month closes with a rating of BB or better end it.
  Without market access only a cash surplus clears arrears, so recovery needs real consolidation.
- **Cash runs out in a set order (D-137).** A short treasury pays wages, transfers, upkeep, relief and subsidies first,
  then old arrears, then capital works.
- **Taxes and cuts keep costing approval (D-138, D-140).** Households judge real income against the growth they expect
  (trend productivity, plus the planned boom in Boom mode), so ordinary growth no longer masks a tax rise or a transfer cut.
- **Boom growth answers to policy (D-139, D-140).** Half of Boom's productivity boom arrives only with new investment,
  and the investment drive follows after-tax returns. Taxes, interest rates, credit, demand and infrastructure all
  compound into GDP: five-year Boom GDP runs from about ×2.3 with every tax at its maximum to ×3.0 with none.
- **Savings and surpluses (D-144, D-145).** Only part of household saving stays as liquid savings, so the stock tracks
  income. Treasury cash above 12 months of outlays buys back debt, then moves to the sovereign fund.
- **Monthly report notes compare output per day (D-143),** so a short February is not reported as a slump.

### Deal Room

Open **Info views → Deal Room** for fictional public investment and contracts:

- Negotiate FDI grants, sourcing, training and delivery; grants release at build milestones.
- Compare private infrastructure concessions with direct public project funding.
- Lock fleet fuel or participating manufacturers' steel prices, with indexation and default risks.
- Invest minority SWF equity in startups, handle follow-on rounds/dilution and seek exits.
- Rescue fictional employers through staged Khazanah loans or equity restructuring.
- Bid for controlling private-company stakes and manage integration, dividends and exits.

Review an opportunity, send terms, inspect the counteroffer and sign. Signatures reserve real cash; future service
payments and guarantees can extend beyond the presidency. **Exposure** and the campaign report show those obligations.
Later fictional cohorts arrive during the campaign. Existing model-3 saves can enable agreements prospectively from
the Deal Room; existing signed FDI keeps its original rules. All counterparties, terms and outcomes are simulated.

### Reload recovery and stable public play

Refreshes and development code reloads preserve a best-effort, tab-local checkpoint. Choose **Restore previous
session** on the opening screen to recover it paused; **Continue autosave** remains available separately. Recovery
uses session storage and can be unavailable if browser storage is full or blocked. Manual slots remain unchanged.

Use the Firebase-hosted production version for uninterrupted play while source files are edited locally.
Production only changes when a tested build is explicitly deployed. To publish: run `npm run build`, `npm test`,
`npm run lint` and `npm run e2e`, then `npx firebase-tools deploy --only hosting --project cities-skylines-3-hadi`.
Local browser saves belong to their domain: localhost saves do not automatically appear on the hosted site.
Use the configured cloud slots to transfer progress. Hosting deployments do not
clear browser saves; compatible save migrations still apply when loading after an update.

Public play: https://cities-skylines-3-hadi.web.app

Release validation (6 November 2026): strict build, lint, 458 simulation tests and all 64 browser tests passed on `master`.
Browser tests were run serially after parallel software-map rendering caused intermittent timeouts.
If a hosting release breaks starting or restoring a campaign, roll back to the preceding release in the Firebase
Hosting release history. No database rules or account configuration are changed by a hosting-only deployment.
