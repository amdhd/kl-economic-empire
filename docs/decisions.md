# Architecture & design decisions

Interpretations of ambiguous points in `PROJECT_SPEC.md`. Newest last.

| ID | Decision | Why |
|---|---|---|
| D-001 | **Money representation:** ledger balances (treasury, debt, fund cash, positions' cost) are integer minor units (sen / US cents) in JS `number`, guarded by `assertSafeMinor` (safe to ±9×10¹⁵ = RM 90 trillion). Macro flows (GDP, wages, sector output) are MYR floats. Rounding: half away from zero at each posting (`toMinor`). | Spec allows any overflow-safe fixed-point; `bigint` would complicate JSON saves and arithmetic for no benefit at KL scale. |
| D-002 | **Time:** state stores `clock.hour` (UTC epoch hours of the last processed boundary) + `clock.subHourMs` (visual only). Economic changes happen only in `runHourTick`. Frames are clamped to 250 ms; hidden tabs auto-pause. | Determinism independent of frame rate; no background catch-up. |
| D-003 | **Map:** OpenFreeMap `liberty` style. Inspected style JSON: 3D layer `building-3d`, source-layer `building`, properties `render_height`/`render_min_height`. We recolour by height; missing heights fall back to the style's own default. MapLibre v6's worker is loaded via an explicit `setWorkerUrl` (bundling breaks its self-location). | Spec: inspect, don't assume. |
| D-004 | **Tick ordering:** at a boundary tick we first settle the period that just *ended* (day → week → month), then apply player policies whose effective time has arrived, then markets. | A tax effective 1 Feb must not tax January. Spec §13 lists commands first; we document the deviation. |
| D-005 | **Daily cadence for flows:** monthly policy amounts are "per average month"; daily flow = monthly × 12/365. Month-close distributions are normalised to an average month. | Avoids 31-day vs 28-day sawtooth in demand. |
| D-006 | **Featured companies are a sample, not an addition.** Government corporate tax is computed on the 7 KL *sector aggregates*; company-level KL tax (exposure × rate) is informational. Company revenue indexes KL sector activity, Malaysia demand and a global driver by exposure. | Avoids double counting (spec §8). |
| D-007 | **Taxes collected:** consumption levy and household surcharge are remitted daily (point of sale / withholding); corporate tax and property levy settle at month close on that month's base. | Simple, testable timing that makes the treasury dip within a month. |
| D-008 | **Closed-market orders queue** as market orders for the next open hourly tick and expire after 7 days; cancellable. Orders on an open exchange fill immediately at the last tick's price + spread + impact. Settlement is T+0. | Spec asks to pick one rule. |
| D-009 | **Bursa holidays:** fixed-date holidays exact; lunar/religious holidays for 2027–2029 are an approximation in `market-calendar.ts`. NYSE holidays (incl. Good Friday, observed rules) and New York DST are computed by rule. | Spec: weekends/time zones mandatory, holidays may be approximate. |
| D-010 | **Liquidity & impact are cumulative per stock per session** (`fundDayValue`): impact = 0.1·√(today's fund value / ADV); hard cap 25 % of ADV per session. | Prevents splitting orders to dodge impact/limits. |
| D-011 | **Workforce is elastic**: KL workforce (incl. commuters/migrants) grows 1 %/yr and moves 6 %/month toward labour demand. | Without it any demand shock pinned unemployment at the floor (see game-balance.md). |
| D-012 | **Central bank:** OPR is exogenous (fictional rule on national inflation, Malaysia demand and a 0.2 weight on the KL output gap); the president cannot set it. | Spec §8. |
| D-013 | **Dev tooling:** `window.__klDev.runHours()` exists only when `import.meta.env.DEV` (stripped from production). `sessionStorage.klDevNoSave` disables saving in automated test tabs. `runHeadless()` is test-only. | Spec allows bulk simulation only for tests/dev tooling. |
| D-014 | **Deliberation pause:** confirmation dialogs (trades, policies, projects, transfers) pause the clock while open — a user preference in Save/Load, default on. | Spec §11 UX. |
| D-015 | **Score preview** uses the same function as the final score; during year one real growth in the HUD is shown vs the starting level rather than annualised. | Annualising 2–3 months exaggerated noise ("−10 % YoY"). |
| D-016 | **Project accounting:** 60 % of capex is capitalised as public assets; completed projects cost 3 %/yr upkeep; project cost escalates with the construction price index (progress tracked as real `work`); productivity gains saturate per sector. Save schema bumped to v2 with a migration. | Removed the "commission everything" free lunch (game-balance.md, pass 2). |
| D-017 | **Victory threshold 75** (spec suggested 80 as a starting point to tune). | Seeded replays: hands-off ≤ 71, crude scripted play ≤ 77 on favourable seeds. |

## Phase 2 — 40 stocks, companies and market UI

Plan: (1) verify the 20 + 20 listings and KL marker points, recording provenance; (2) generate synthetic history on the
real exchange calendars; (3) add pure market view models; (4) build the market UI with search, detail and charts;
(5) add unit and e2e tests; (6) stop at Phase 2. No SWF trading UI (Phase 3) and no economy changes (Phase 4+).

- **D-P2-01 Integration.** Phase 1 owns the app shell, map and store, and that work was uncommitted while Phase 2 was built.
  Reusable market UI therefore lives in `src/components/markets/` under names Phase 1 does not use (`MarketBrowser`,
  `SecurityDetail`, `PriceChart`, `ExchangeStatusChips`). Pure logic lives in `src/engine/market-view.ts` and
  `src/map/company-markers.ts`. `src/phase2/` is a thin harness (rAF loop, auto-pause when hidden, Space/1/2/3, marker
  map) mounted by `src/main.tsx`, so this phase can be run and tested alone. On merge, keep the Phase 1 shell in
  `main.tsx`, render `MarketBrowser`/`SecurityDetail` in its Markets panel, and the harness can be deleted.
  Phase 1's map already draws markers from `CompanySeed.geo`, so the verified data flows into it unchanged.
- **D-P2-02 Listing verification.** The spec seed lists are kept: all 40 were confirmed as listed / S&P 500 members as of
  31 Oct 2026 (sources in `docs/data-sources.md`). Genting Malaysia was checked specifically after its 2025 takeover
  offer, and it remains listed. The exact code lists are pinned in `tests/securities.test.ts`.
- **D-P2-03 Map markers.** A company gets a marker only for an OSM feature looked up by name, with the OSM ID recorded in
  `verificationSource`. Candidate buildings owned by separately listed affiliates (Sunway REIT, Sime Darby Property) are
  rejected, and so are offices outside KL (Gamuda, in Petaling Jaya). Companies sharing a building get one grouped
  marker. A test pins the 18 verified IDs, so a new marker needs a matching docs entry.
- **D-P2-04 Synthetic history.** At game creation each security gets 180 sessions of fictional daily bars, only on that
  exchange's real trading dates (weekends and calendar holidays skipped). Bars are walked backwards from the opening
  price, so the last close equals the game's opening price. The last 10 sessions also get hourly bars at the session's
  whole-hour ticks: a Brownian bridge from that day's open to its close, with the daily high/low widened to contain it.
  Retention: `DAILY_BARS = 800`, `HOURLY_BARS = 120` (about 20 sessions). All draws come from `s.rng` at creation, so
  history is deterministic per seed and shifts later random streams compared with Phase 0.
- **D-P2-05 Campaign scenario test.** Shifting the RNG stream showed that a single seed's 24-month score is bimodal
  (about 40 vs about 70) and far noisier than the recession-vs-balanced effect: the old 3-seed test passed by luck. It now
  compares 20-seed averages (balanced ≈ 51, recession ≈ 47). Reducing outcome variance is Phase 6 balancing work.
- **D-P2-06 Seed data sanity.** With the default 5–6% depreciation, Costco, Walmart, UnitedHealth and Sime Darby came out
  loss-making or at about 0.3–1% net margin. They now have explicit D&A ratios (1–2.5% of revenue), so all 40 show
  positive fictional earnings and P/E between 5 and 200 (tested). The values remain fictional.
- **D-P2-07 Market metrics.** The 1M change compares with the close about 21 sessions back. P/E uses trailing-12-month
  fictional net income and shows "n/m" when that is ≤ 0. Yield uses trailing-12-month declared dividends. While a session
  runs, day and month charts append a provisional "live" bar from the open/high/low/last, which is replaced by the
  finalised bar after the close. Monthly charts aggregate daily bars. Hourly labels use the exchange's local time.
- **D-P2-08 Search and status.** A non-empty search spans both markets, so a ticker is found from either tab. Exchange
  status shows local time with MYT/EST/EDT and the next open or close. Next-change search uses 30-minute steps, which hit
  every boundary (09:00, 12:30, 14:30, 17:00 MYT; 09:30, 16:00 ET).
- **D-P2-09 Parallel dev servers.** `playwright.config.ts` reads `E2E_PORT` (default 5173) and starts its own
  `vite --strictPort`, so parallel checkouts never test another branch's server through `reuseExistingServer`.

## Phase 3 — sovereign fund, treasury and company accounting

Developed concurrently on `codex/phase-3-sovereign-fund` without the shared log, so its original D-004…D-013 numbers were
renumbered here as D-P3-xx (restatements of conventions already recorded above — D-004, D-006, D-008, D-009 — are folded in).

- **D-P3-01 Settlement & orders** (refines D-008). Settlement is idempotent and re-validates cash, holdings and limits at
  fill time; `executeOrder` itself enforces session hours, expiry and status, so filled/cancelled/expired orders can never
  execute again. Buys do not reserve cash and compete in submission order; pending sells reserve held shares.
- **D-P3-02 Minor-unit safety.** Integer sen/cents use nearest minor-unit rounding for trades and transfers; FX receipts round down. Reject invalid/unsafe inputs before mutating accounts. All balances and basis amounts must remain safe integers. Enforce the existing hard 20% concentration cap, 25% daily-liquidity cap and no leverage/shorts.
- **D-P3-03 Realised returns & dividends.** Persist realized gains and dividends in cumulative currency-specific fund totals, including after a position is fully liquidated. Track realized MYR gains at sale FX against acquisition-date MYR basis. Transaction records include the FX snapshot and both FX cash legs. Daily NAV is marked to simulated prices and current FX; monthly returns exclude treasury transfers.
- **D-P3-04 Monthly reconciliation.** Monthly reconciliation includes all month-end SWF distributions in the same treasury flow report. Derive opening cash/debt from prior reports (fictional baseline for first month) and test the exact minor-unit identity. Fund transaction retention is bounded; cumulative totals survive pruning.
- **D-P3-05 Company accounting.** Company accounts use listing-currency major-unit accrual flows. Maintenance capex equals depreciation, so cash change before dividends/financing equals net income. Dividends are capped by cash and cumulative distributable retained earnings; opening retained earnings equal the synthetic historical undistributed earnings. Cash shortfalls receive explicit matching corporate debt. No Phase 4–6 expansion is included.
- **D-P3-06 Treasury clamp.** `post()` limits outflows to available treasury cash and records the amount actually paid;
  callers already finance or record arrears first, so the clamp only absorbs sub-sen rounding across daily disbursements.
- **D-P3-07 Integration.** The standalone `src/phase3/App.tsx` desk was not mounted: the shell's Fund, Treasury & debt and
  Reports panels gained its unique views instead (realised P&L and dividend totals, treasury journal, month-to-date flows,
  company statements, reconciliation residuals). Save schema 3 chains master's v2 (project `work`) and Phase 3's v2
  (fund totals, treasury journal); the v2→v3 step fills whichever fields are missing, so saves from either branch load.

## Phase 4 — interconnected economy acceptance audit

- **D-P4-01 Scope.** Keep the existing seven-sector economy (the milestone's six sectors are a minimum), household,
  bank, fiscal and project systems. Audit their causal behavior and strengthen the existing invariant suite rather
  than replace the model. External-shock score adjustment, tax/wealth scoring and human calibration of the victory
  bar remain Phase 6 work. The explicitly optional district overlays remain deferred; no district geography or
  synthetic allocation rules are introduced by this audit.
- **D-P4-02 Static fiscal previews.** Quote fictional MYR per average month (365/12 days). Corporate previews use the
  latest closed month's positive sector profits, normalised for its calendar length; other previews use current
  prices and demand. Reuse the settlement household spending calculation without changing state or consuming RNG.
  Keep resident consumer spending tax-inclusive and visitor spending tax-exclusive, and freeze current tourism
  demand for this all-else-equal preview. Never divide historical receipts by the currently effective rate: these
  may refer to different tax regimes, including a zero-rate month. Project quotes use the current construction
  index for cost, disbursement and upkeep; template costs remain base-price costs. These are forecast corrections,
  not changes to settlement, economic parameters or the save schema.

## Phase 5 — external markets, credit and shock propagation

Plan: retain the existing external/credit/valuation systems; test the three acceptance chains and stress paths;
correct event-period settlement and fiscal arrears; expose event causes and lifecycle in the UI; verify and commit.

- **D-P5-01 Event periods.** Events apply on KL days `startDay <= day < endDay`. Macro modifiers ramp in over seven
  days; company shocks retain their existing revenue/sentiment smoothing. Finish every accrual for the last valid
  day before expiring an event. Monthly bank decisions use modifiers from the final settled day, so newly spawned
  Monday/month-start events cannot change the month just ended. Initial recession events enter the same bounded
  history/news path as random events. Expiry removes direct modifiers; prices, credit plans, capital and company
  sentiment can retain lagged consequences. No extra RNG draws are introduced.
- **D-P5-02 Unpaid spending.** `unpaidObligations` carries unpaid operating/transfer obligations and unpaid interest.
  Unbuilt project work and `pendingEmergency` already carry their own unpaid balances; never also book those
  amounts as operating arrears. Daily operating arrears are due less actual posted operating payments. Commitments
  remain subject to financing and the existing 30-day/no-market-access insolvency rule. No state fields change;
  old recorded arrears remain payable, with no speculative historical adjustment on load.
- **D-P5-03 Scope.** Keep seven domestic sectors plus the external Malaysia/US/global drivers as the Phase 5 model.
  Add causal and accounting coverage for credit stress, geographical tax/earnings separation, FX, rates, market
  response and fiscal failure. Preserve the existing fictional calibrations and defer score/threshold tuning and
  optional map overlays to later work.

## Phase 6 — campaign, calibration and polish

Plan: correct calendar-based scoring and true opening/closing comparisons; add transparent sustainability and
bounded external-condition adjustments; run shared strategies across multiple seeds; finish the term report,
modal/keyboard and save checks; profile browser play at 3×; verify and commit.

- **D-P6-01 Score calibration.** Annualise the last three months' real GDP using their actual total days. Adjust
  the 3.5% growth benchmark by a symmetric, capped ±1 percentage point estimate from *elapsed* recorded macro
  events, never future exposure or player actions. This only partly cushions external shocks; it is not a
  counterfactual economy. Deflate public net wealth by CPI. Additional wealth credit above 50 is scaled by the
  weakest of real disposable income, real output and service quality relative to their opening levels (0–100%).
  Genuine losses keep their full penalty. Preserve component weights, hard failure caps and the 75/60 victory
  gate pending human playtesting; do not claim automated replay as human validation. No saved fields change.
- **D-P6-02 Term report.** Opening means campaign creation, not the first monthly close. Show actual calendar
  run rates, transfer-adjusted fund gain, cumulative fiscal flows, score explanations and inspectable full retained
  policy/event history. Reset visual fractional time at the exact campaign boundary. Existing save schema 3 stays
  valid; imported historical scores retain their prior calibration while current previews use the new formula.
- **D-P6-03 Validation/tooling.** Share scripted strategies between campaign tests and a Node/Vite command-line
  balance runner. Both remain outside player controls. Profile real 3× browser play and tick/serialization costs
  with explicit machine/sample caveats. Modal help uses the deliberation-pause preference; speed shortcuts cannot
  resume a paused deliberation dialog. Validate corrupt saves before they can restore an unusable clock or economy.

## Malaysia baseline, trade and central-bank FX — user-directed expansion

- **D-018 Scope override (31 Oct 2026).** The user explicitly chose “Switch the economic baseline to Malaysia,
  keeping the KL map.” New campaigns therefore use dated Malaysian GDP, federal debt/cash proxy and federal
  operating estimates. This supersedes the original city-only fiscal scope in §§1, 2, 8 and 10. Keep the title,
  verified KL geography and fictional presidency, securities, future events and economic paths. Preserve legacy
  KL saves, including their original calibration, rather than silently resetting/scaling their money or history.
- **D-019 Observation boundaries.** Pin official data available on 31 Oct 2026, with reference dates and units.
  GDP is the sum of DOSM 2025 nominal quarters; the real game series is rebased to opening prices. Cash uses
  federal deposits at BNM only, expressly a narrow proxy rather than consolidated treasury cash. The 2027
  operating estimates are allocations, not actual spending. Group education/higher education, defence/home
  affairs, works/transport operations and pensions into existing controls. Other operations are a derived residual;
  exclude debt service (paid separately) and development capital appropriations (projects remain commissioned).
  Do not claim the seven fictional sector splits, taxes, loans, SWF or public asset stock are national statistics.
- **D-020 Fiscal scale.** Solve sector scale so value added plus the opening product levy equals observed nominal
  GDP exactly. Keep positive residual exports. Calibrate fixed omitted federal receipts to the official 2027
  total less the modeled opening tax base; changing tax sliders cannot move that residual. Existing `federalGrant`
  storage key means “other public receipts” nationally and still means the old grant in legacy saves. National
  debt cap starts at 80% (a game rule, not a legal limit); risk/rating debt thresholds are 65%/60%, keeping the
  old 35%/30% thresholds for KL. Normalize population pressure and transfers to the matching profile. National
  company tax/demand exposure combines KL and rest-of-Malaysia weights; global exposure stays separate.
- **D-021 Trade.** Tariffs (0–20%) and export services (RM0–2bn/month) are effective next month. Tariffs charge
  actual imported production inputs and increase costs; net product-tax treatment prevents counting that same
  domestic transfer as lost GDP. Export services require actual cash, buy domestic services and build bounded
  demand access over 90 days. No unpaid discretionary support is carried as an essential fiscal obligation.
  Measured exports are capacity-rationed sector deliveries; imports are production inputs, not complete customs
  or balance-of-payments statistics. These are modeled flows, not calibrated official merchandise totals.
- **D-022 Central bank.** User-directed FX control supersedes D-012's prohibition on player central-bank action;
  OPR remains automatic. Use the BNM foreign-currency reserve component, excluding gold/SDRs/IMF/other assets.
  A separate fictional RM5bn sterilisation inventory permits purchases without printing fiscal cash. Reserve
  operations cannot transfer to treasury/SWF; both currency legs, fees and turnover are journalled. Effect is
  temporary, bounded pressure on the next daily fixing, not a guaranteed peg. Subtract opening portfolio equity
  when adding central-bank gains/losses to modeled public wealth. For the negative national opening net worth,
  deflate asset values and retain nominal liabilities in scoring, preventing inflation alone from earning wealth
  credit. The initial FX anchor is an implied reserve valuation ratio, expressly not an observed spot quote.
- **D-023 Compatibility and balances.** Schema 4 chains 1→2→3→4. Persist profile, opening cash/debt, trade and CB
  accounts. Legacy saves receive zero new reserve inventory; do not reconstruct trade activity that was never
  recorded. Label their first upgraded trade month partial. Keep all prior clocks/RNG/cash/history. Display exact
  treasury sen and both SWF cash currencies beside “Month closes in”; distinguish spendable cash from fund NAV.

- **D-024 Historical chart references.** On user request, display pinned DOSM GDP, CPI/inflation and unemployment
  history separately from campaign charts. Historical quarterly nominal GDP is annualised by multiplying by four,
  retaining seasonality; it is not a rolling annual series. Official CPI retains 2010=100, separately from campaign
  opening=100. Campaign charts show a visible opening point before any daily/monthly settlements. No invented
  historical FX series: explicitly identify the opening FX anchor as an implied reserve valuation. Deficit display
  uses paid expenditure less public receipts, excluding financing, debt principal and SWF transfers; positive is deficit.

- **D-025 GDP chart units.** Format historical GDP ticks/tooltips as explicit MYR trillions (e.g. RM2.18tn),
  and dates as quarter/year. Bare billion values near2000 were easily mistaken for calendar years. This changes
  presentation only; source values remain quarterly nominal GDP ×4 in RM billion, with seasonality retained.

- **D-026 Economic controls (user requested all four).** Sector corporate tax relief starts next month, expires after
  1–60 months and cannot overlap within a sector. It reduces tax on positive eligible profits only, including company
  domestic exposure; investment uses the same effective rate. Show static cost and actual closed-month receipts forgone.
  Ministry plans schedule 1–5 annual appropriations starting next month, with nominal annual escalation. Queuing a
  manual budget for a planned category replaces that plan (D-030). Cancelling removes future changes while retaining current funding.
  Health/education/safety outcomes are lagged synthetic coverage/readiness indices from real funded budgets, not official
  service statistics. Aggregate service quality retains its existing fiscal channel.
- **D-027 Debt strategy.** Retain the existing amortising debt-pool abstraction, rather than falsely imply bullet bonds.
  Select 3/10/20-year terms for new issuance, with coupon adjustment −0.20/0/+0.50pp. Weighted term and coupon of existing
  debt change only when new debt is issued. Monthly scheduled principal uses weighted term. A refinancing share below100%
  reduces the rebuilt liquidity target by the corresponding share of principal actually paid; it does not prohibit
  essential bridge financing or bypass debt caps/market access. No new debt is invented during save migration.
- **D-028 FX band.** Optional automatic controller checks each daily fixing once, sells USD above the upper MYR/USD bound
  or buys below the lower bound, subject to daily configured size, segregated inventory, USD-sale reserve floor, spreads
  and the same shared daily turnover cap as manual interventions. Pressure affects subsequent fixings, never guarantees
  a peg. No new RNG draws. Schema5 persists all controls; schema4 migrates to neutral defaults without resetting accounts.
- **D-029 Reserve revaluation is outside the wealth score.** Public net worth still shows central-bank reserve equity
  at the current MYR/USD rate. The wealth score values USD reserves at the opening rate (`scoreNetWorth`), so spreads and
  trading losses still cost score, but exchange-rate moves do not count. Reason: review found that selling USD early and
  buying late weakened the ringgit and raised the score by up to ~3 points, and random FX moves swung reserve equity by
  −RM6bn to +RM34bn across seeds. The SWF's own USD holdings keep their existing market valuation.
- **D-030 Manual budgets replace ministry plans.** Queuing a manual appropriation for a category with a ministry plan
  cancels that plan's future annual steps, and the review dialog says so. Previously the plan's next annual step silently
  overwrote the player's manual budget.
- **D-031 Model generations (schema 6).** New national campaigns are "model 2": oil & gas and palm oil form a resource
  sector outside the seven input–output industries, the federal development programme is modelled, and SOEs,
  commodities, trading partners, fiscal rules and the equity wealth effect are active. Schema-5 saves migrate as
  "model 1" with all of these off and their original calibration (`CAL_V1`, `BASE_BUDGET_V1`), so balances and outcomes
  do not jump. Legacy KL saves are unaffected.
- **D-032 Development expenditure (OFFICIAL RM85.0bn, Budget 2027).** Paid daily as capital outlays, bought from
  construction, industry, ICT and social programmes, 60% capitalised as public assets, and accumulated in a separate
  public-capital stock (depreciation 4%/yr) that raises every sector's productivity with elasticity 0.05. Because the
  sector capital-output ratios describe the whole capital stock, model 2 scales the private stock and private investment
  down by the public share of fixed investment; adding RM85bn on top double-counted public investment and drove
  construction's calibrated exports negative. Opening deficit = (376.84 + 85.0 − 380.82)/GDP ≈ 4.0%.
- **D-033 Resource sector and receipts.** Opening value added: upstream oil & gas RM111bn, palm oil RM48bn (APPROX scale);
  the seven sectors are recalibrated so total GDP still equals the official figure. Petroleum income tax (38% statutory)
  is paid on upstream profit with fixed costs; palm pays corporate tax and the export duty, whose opening rate is set so
  receipts match the OFFICIAL RM1.914bn 2027 export duty estimate. PETRONAS (RM32bn APPROX dividend) and Khazanah
  (payout of its listed dividends) pay the treasury. Every opening modelled receipt is subtracted from the residual
  "other receipts", so opening revenue still equals the OFFICIAL RM380.8bn. Line 75200 (RM35.5bn, returns from
  non-financial enterprises) is dominated by the PETRONAS dividend.
- **D-034 SOE wealth accounting.** Public net worth includes changes in PETRONAS book equity (cash − debt) and Khazanah
  NAV at market. A dividend or special dividend therefore moves cash between public accounts without creating wealth,
  so extracting SOE cash cannot raise the wealth score. PNB is not modelled as a dividend source: its income goes to
  unit holders, not the federal government.
- **D-035 KL projects in national campaigns.** City projects' productivity, rent, service and tourism effects are scaled
  by KL's share of national output (≈15%). Previously a RM4.5bn KL rail line raised productivity in every Malaysian
  sector by up to 2%, a large free lunch exposed by the "commission everything" balance test.
- **D-036 Commodities.** World prices are exogenous indices (oil reuses the existing oil cycle; palm, wheat and steel
  have their own AR(1) cycles plus seeded supply/demand episodes). They come from a separate persisted RNG stream
  (`world.rng`) so the existing seeds' draw order, prices and events are unchanged. Players control domestic
  instruments only: RON95 ceiling and eligibility, wheat subsidy, steel safeguard duty, palm export duty.
- **D-037 Fuel subsidy and core inflation.** The opening RON95 subsidy (17bn litres × 85% eligible × RM0.61 ≈ RM8.8bn,
  APPROX) is carved out of the administration residual so total operating spending still equals the official estimate.
  Households pay any change in their fuel bill out of other consumption, and the CPI carries pump prices at a 5.5% weight.
  Because that direct real-income effect is now explicit, the behavioural spending and confidence penalties key off core
  inflation (excluding administered fuel prices); otherwise a one-off pump-price change compounded through the existing
  inflation→MPC→unemployment loop. Utilities feel 40% of crude moves (regulated gas, ICPT pass-through).
- **D-038 Trading partners.** Eight partners with APPROX rounded trade shares. Bilateral surcharges are relative to
  opening conditions. Imports follow a CES price index across partners (substitution elasticity 4: diversion means costs
  rise less than the tariff). Partners mirror a share of surcharges after 60 days (de-escalate after 30). Agreements
  need relations ≥ 50 and no dispute, take 180 days, and add 5% export access and 2% cheaper imports per tier (max 2).
- **D-039 Fiscal rules.** Modelled on the Public Finance and Fiscal Responsibility Act 2023: deficit ≤ 3% of GDP, debt
  ≤ 60% (or falling), golden rule. The deficit target glides from the opening deficit to the ceiling over 24 months.
  Rules are not self-enforcing. Monthly credibility moves 15% toward a compliance target and shifts the sovereign
  premium by −20bp to +50bp and the rating by up to ±1 notch; credibility below 50 lowers the stability score.
  Loosening a rule costs credibility at once. The escape clause is justified by an output gap below −2% or an active
  adverse macro shock (−2 points); otherwise −20 and capped. It lapses after 18 months. Model 2's deficit-premium and
  rating thresholds start at 4.5% of GDP, because the real budget opens near 4%.
- **D-040 Equity wealth effect.** Households hold an APPROX RM450bn of listed equity and spend 3% a year of gains or
  losses on Bursa prices (smoothed over ~20 days). This is how share prices reach the real economy; trading itself still
  never enters GDP.

- **D-041 City-first info views (user-directed UI, 31 Oct 2026).** The reference screenshots supersede §11's
  persistent left navigation and top stat rows: a single Info views button opens the category grid; the chosen
  inspector appears beside it, while clock/speed, key indicators and exact treasury/fund cash remain in a bottom
  dock. Categories stay open until toggled, and a panel can remain open with the menu hidden. District camera
  shortcuts move into a compact location picker. Original SVG icons and charcoal/cyan glass take visual cues
  from the references without copying game assets. Population uses existing household totals and sector job
  shares; do not fabricate birth/death, age, homelessness or geographic overlays absent from the model. No
  economic rules, saved game fields, RNG draws or clock behavior change.

- **D-042 Info-view dismissal and market space (user correction, 31 Oct 2026).** Supersedes D-041's independent
  panel visibility: switching Info views off dismisses the active category panel and company selection, returning
  to the map. Reopening starts with categories only. Market windows use available workspace width, a compact
  title/subtitle/status header and inline index sparklines. The company list owns bounded vertical/horizontal
  scrolling; fixed header/filter/footer rows never compete with it through nested percentage-height scrollers.
  Ordinary inspectors retain their body scroll. No simulation behavior changes.
- **D-043 60 securities (user request, 31 Oct 2026).** Supersedes the spec's 40-security universe. Added 14 US-listed
  semiconductor and software leaders (TSMC, ASML and Arm as ADRs, not S&P 500 members) and 6 Bursa semiconductor and
  automation names (Inari, ViTrox, Frontken, Unisem, MPI, Greatech), because Penang's back-end chip cluster is central
  to Malaysia's exports. Names and tickers are real; every financial value is fictional seed data at roughly realistic
  scale. No map markers: none has a verified OSM location in KL. Schema-6 saves gain them from a fresh same-seed game,
  with each index divisor rescaled so index values do not jump.
- **D-044 Ten commodities (user request).** Oil, LNG, coal, palm oil, rubber, rice, wheat, steel, aluminium, copper.
  LNG reprices with a ~6-month lag to oil plus its own cycle and sets 40% of PETRONAS's realised price; utilities'
  fuel costs follow a damped oil/LNG/coal mix (15/25/25%); rubber is a smallholder plantation crop (≈RM2.5bn, 90% to
  households) inside the resource sector; the food subsidy covers rice as well as wheat; aluminium sets 80% of Press
  Metal's realised price; copper and aluminium are construction, industrial and chipmaker inputs. Reference prices
  are APPROX. Adding cycles changes the world stream's draw order, so model-2 world paths differ from schema 6.
- **D-045 Net development expenditure.** Use the Fiscal Outlook's net development expenditure (RM81.5bn = gross RM83.0bn
  − RM1.5bn loan recoveries) instead of the expenditure book's RM85bn line, which adds a RM2bn contingency reserve. The
  opening overall deficit is then RM77.5bn, matching the official 2027 overall balance (−RM77,523m).
- **D-046 Official deficit history.** The fiscal chart shows MOF's federal overall deficit for 2021–2025 (outturns) and
  2026 (revised), then the simulated 12-month deficit. Official ratios use same-year GDP; the simulation measures
  against opening (2025) GDP, so the same ringgit deficit reads higher in the game, as the panel states.

- **D-047 Cloud saves (user-directed).** Optional Firebase email/password sign-in with console-provisioned account; no social login. Realtime Database stores versioned JSON snapshots because campaign saves may exceed Firestore document limits. Local saving is first and independent. Slots opt into session sync through upload/load; revision transactions reject concurrent or unseen overwrites. Missing configuration leaves the game local-only. No economic rules change.
- **D-048 Cloud sync volume.** Saves are 2–5 MB, and daily autosaves would upload every ~24 real seconds at 3×. Routine
  autosaves are coalesced per slot and throttled to one upload per 5 minutes; pause, tab hide, manual slot saves and
  campaign end upload immediately; only the newest snapshot is sent, and snapshots the game just serialized skip
  re-validation. Rules also require the email/password provider (`email_verified` is optional; see docs/cloud-saves.md).
- **D-049 City-builder bottom toolbar and Economy window (user request, 31 Oct 2026).** Supersedes D-041's bottom dock of
  nine stat cards plus a cash row. The bottom is one slim toolbar: time controls and clock, campaign month and close
  countdown, the news ticker, an approval chip and a single money readout (treasury balance with its change over the
  last day). Clicking the money readout opens a centred, tabbed Economy window modelled on city-builder finance screens:
  Summary (all former stat cards, cash positions, fiscal flows), Budget, Taxation, Loans and Production, each with a
  line list, a slider editor and an explanation column, and the monthly balance pinned to the list. Edits use the same
  commands and lags as the full panels (budgets tomorrow, taxes next month); no economic rule changes.
- **D-050 Modern Glass appearance (user-directed).** Default to London-inspired steel-blue building colors, charcoal roads, muted greenery and overcast lighting, with an original KL palette toggle. Add one original 168m tiered elliptical extrusion prototype near KLCC, explicitly labeled fictional and switchable; no copied models, company ownership or economic effects. This is stylized glass shading, not physically reflective materials. Cosmetic preferences persist separately in local storage and optionally in the save envelope (including cloud saves); old saves remain valid without an engine schema change. No construction tools or economic rules are introduced.

- **D-051 Household feedback correction (user-directed).** Replace the campaign-opening income gap in confidence
  with up to three months of geometric monthly real-income-per-person change. Keep opening comparisons in approval
  and scoring. Remove unemployment's second direct MPC penalty; bound precautionary saving and ease into it monthly.
  Reduce confidence's separate investment and credit-demand multipliers without changing bank supply. Bound daily
  ordinary spending by income plus net savings; approved credit remains separate. Fuel costs reallocate the funded
  spending envelope and no longer appear as fictitious saving. Mandatory-payment shortfalls remain a visible signed
  net liquid position (no new household debt/default model). Apply prospectively to existing saves, with no state,
  RNG, clock, schema or historical-balance reset. The 24-month score still emphasizes recent conditions and adjusts
  for external shocks: recession tests now measure cumulative output/income costs, not guaranteed lower final scores.
  Record the new equations, boundaries and paired replay results in economy-model.md and game-balance.md.
- **D-052 Economic explanations (user request #4).** Click GDP, unemployment, inflation, approval or treasury in the
  Economy summary (also approval in the bottom bar) for a read-only inspector. Decompose nominal GDP run-rate change,
  workforce/employment arithmetic, CPI level versus opening, monthly approval formula and month-to-date cash flows.
  Label periods/units and separate those measured contributions from present mechanisms, recent decisions, active
  events and pending delivery. Do not invent counterfactual policy shares or statistical forecast bands. CPI includes
  an explicit settlement-timing reconciliation when a newly effective rate is not yet reflected in published prices.
- **D-053 Alerts and settings (user request #10).** Device-local preferences persist separately from engine saves:
  enabled rules and thresholds for gross-outlay treasury coverage, unemployment, rent/wage-index pressure and estimated
  project cost escalation; brief/detailed notifications, confirmation pause and optional critical-alert pause.
  Evaluate at daily UI settlements, notify on entry/escalation, rearm after a 10% recovery margin. Store at most 40
  session alerts. Loading seeds the monitor without replaying existing risks; new games reset it. Critical pauses
  require player resume and cannot be undone by closing a deliberation dialog. No speed, offline or simulation changes.
- **D-054 Additional starting scenarios.** Export downturn starts the existing global slowdown for 180 days at
  magnitude 1; Energy squeeze starts the existing +40% oil shock for 90 days at magnitude 1 (seven-day ramp).
  Both retain normal later event probabilities. The Recession card now discloses its existing persistent 3× adverse /
  0.6× other hazard weights and 180-day, 1.3× opening shocks. Scenarios reuse deterministic registered events without
  additional random draws; no new economic equations or saved fields. Saved scenario strings remain in schema 7.
- **D-055 National growth trend for an untouched economy (model 3, schema 8).** Diagnosis with a monthly probe (events
  off): the opening is steady (month-1 output, jobs and investment equal the calibration), but the trends disagree.
  (1) The natural rate was the KL-era 3.5% against a 3.0% national opening, so the workforce pull and Phillips curve
  dragged unemployment up. (2) Output is demand-determined; autonomous demand grew ~2.6%: exports ~4.4%, government
  purchases flat in ringgit (≈ −1.2%/yr real), resources flat, investment following utilisation. (3) Supply (workforce
  1% + productivity 1.5%), capital growth and the OPR/score potential (3.5%) were KL-era values. (4) The omitted-receipts
  residual was fixed in ringgit, so revenue/GDP fell with nominal growth. Raising supply alone made unemployment worse,
  confirming demand as the binding constraint. New campaigns use **model 3**: natural rate 3.0%, workforce trend 1.6%,
  productivity 2.6%, opening capital growth 4.0% (higher turns property's residual exports negative), potential 3.8%
  (seven sectors ≈ 4.2%, resources flat) for both the OPR output gap and the growth-score benchmark, other receipts
  indexed to last month's nominal GDP, and inherited ministry plans indexing each operating budget at 6%/yr (trend real
  growth + 2% target) in monthly steps for five years. Monthly steps avoid a year of falling real purchases followed by a
  January jump. Development capex stays at its 2027 level. Plans are ordinary, visible, cancellable controls; manual
  budgets replace them as in D-030. Plans gain optional `everyMonths` (1 or 12; absent = annual), hence schema 8 with
  a no-op migration. Model 1/2 saves keep their trend, calibration, fixed receipts and no plans, so they replay unchanged.
  Unchanged policy now leaves the deficit near its opening ~3.8–3.9% (spending tracks the economy), so consolidation
  remains the player's choice. CPI still settles ~1.3%/yr because world commodity prices are flat in nominal USD;
  this is recorded as an open calibration issue.
- **D-056 Demand multiplier recalibration (model 3).** Harness first: `tools/multipliers.ts` (`npm run multipliers`,
  `tests/multipliers.test.ts`) runs paired same-seed campaigns with events/episodes off and one shock from 1 Feb 2027:
  +1% of GDP government purchases, OPR +25/+100bp held above the baseline path, oil +10%/+50%, consumption levy +1pp,
  RON95 eligibility removal. Benchmarks: spending multiplier 0.3–0.8 (Rafiq, IMF WP/13/149, finds Malaysian multipliers
  declined after 1998), OPR 25bp ≈ 0.1–0.16pp of GDP (Bank Muamalat SVAR, 2025), Okun 0.1–0.45 and sacrifice ratio
  0.5–4 (typical EM ranges; no Malaysia-specific Okun estimate was found, so these are labelled assumptions).
  Model-3 changes (`NATIONAL_DEMAND`; model 1/2 keep `LEGACY_DEMAND`): 12% of household cash spending buys finished
  imports (in calibration too); desired spending weights current income 0.2 (was 0.5); permanent income corrects
  0.2%/day (was 1.2%) and drifts with expected trend nominal income (5.9%/yr); hiring adjusts 2%/week (was 12%);
  investment −0.2 and household credit −4 per unit lending-rate change (were −0.6, −8); workforce pull 15%/month (was
  6%, migrant/participation flows); OPR gap weight 0.75 (was 0.2); producers anchor non-labour margins to prices
  excluding the levy and pump prices; visitor levy elasticity 0.75 (was 1.5); PETRONAS capex scales with the lagged
  oil/gas index (elasticity 0.5). Productivity is lowered to 2.3% and potential to 3.6% (revising D-055) so supply
  matches the ~3.5% demand path and unemployment holds near 3%. Results and remaining gaps (4-quarter spending 0.81,
  oil +10% −0.38%, levy multiplier 0.9: an unrecycled oil windfall and full levy incidence) are in economy-model.md.
- **D-057 Wealth credit against trend (model 3).** After D-056, tax rises cost much less output, and the tax-maximiser
  bot scored best (61.2 vs hands-off 57.1) on 93 wealth points despite 0.7% real growth: the D-051 credit compared
  living standards with *opening* levels. Model 3 compares output with the potential path and real income per head
  with the productivity path, removes 4% of the credit per 1% shortfall (`1 − 4·(1 − min(ratios, services))`), and
  lowers the wealth slope from 400 to 300 points per unit of real net-wealth change ÷ opening GDP. Losses keep their
  full penalty. Model 1/2 saves keep the D-051 rule. The counter-cyclical bot in `tools/campaigns.ts` now measures
  "neutral" against the inherited budget path, not the 2027 level (it had been cancelling indexation). Its campaign test
  now checks recession unemployment and a bounded score cost instead of a score gain.
- **D-058 Sovereign fund macro effects (user-requested trade-off, model 3).** (a) Fund MYR→USD conversions are capital
  outflows: `pressure += 0.003 × US$bn` through the central bank's bounded (±0.08) pressure, decaying over 30 days from
  the next fixing; USD→MYR reverses it. Converting the fund's whole ~RM25bn (≈US$6bn) gives ≈1.8% weaker ringgit at
  peak. (b) Half of each fill's price impact becomes company sentiment, decaying 5%/day, so domestic buying lifts
  the price and KL index (and, through the existing equity index, household spending). The fill price still pays the
  full impact, so buy-and-sell round trips lose value (tested). (c) Tobin's q: desired capital growth `+ 0.008 ×
  ln(equityIndex)` for all share-price moves, using the lagged equity index. 0.02 nearly doubled OPR transmission, so
  0.008 keeps OPR +25bp at −0.17% after 8 quarters. Model 1/2 saves keep trades macro-neutral. The FX desk discloses
  the expected pressure before conversion.
- **D-059 FDI, policy levers, AI and global standing (user request; schema 9, model 3).** Twelve levers (AI programme,
  AI adoption credit, reskilling, FDI incentive, green lane, minimum wage, foreign-worker levy and freeze, export-proceeds
  conversion, short-term flow controls, carbon tax, green incentives) with a phase cycle: announced → effective
  (tomorrow or the 1st of next month) → linear phase-in → full effect. FDI attractiveness reacts to announcements at once.
  New treasury lines `policyLevy`/`policyGrant`; the opening worker levy leaves the receipts residual, so opening revenue
  is unchanged. FDI pledges arrive on a separate RNG stream (main RNG untouched); a scripted opening Alphabet RM10bn data
  centre pledge. Approved projects buy domestic output, import equipment, pay grants as they build, support the ringgit
  (−0.003 log per US$bn converted) and add exports once operating. Rivals follow IMF WEO (Oct 2026) US$ GDP paths moved by
  the simulated cycles. Standing (US$ GDP 50%, exports 25%, ringgit 25%) is 15% of the model-3 score; weights 25/25/22/13/15.
  All defaults are neutral (existing tests and calibration hold). Schema-8 saves migrate with these systems off.
- **D-060 Real company logos (user-directed spec amendment).** See PROJECT_SPEC §20 and docs/data-sources.md.
- **D-061 Living map (user request: trains, construction, market cues).** Display-only; reads state, never changes it.
  Seven KL rail lines (Kelana Jaya, Ampang, Sri Petaling, Monorail, MRT Kajang, MRT Putrajaya, Shah Alam) are pinned from
  OpenStreetMap route relations (ODbL, fetched via Overpass on 31 Oct 2026, simplified to ~4 m). Train counts follow service
  hours (none 00:00–06:00, ×1.35 at peaks), employment (elastic, so recessions visibly thin service), tourism and a completed
  LRT project; motion is real-time, scaled by game speed and stopped while paused. Projects and approved FDI show a crane
  marker and a rising extrusion at illustrative **fictional** sites (the game has no real addresses), then a lit "operating"
  block. Company markers flash on hourly moves ≥1% and show an 8-second bubble when a company event starts.
  Automated browsers (navigator.webdriver) update trains every 500 ms to keep tests light.
- **D-062 Treasury chip shows daily closes (user request).** Display-only. The bottom-bar treasury reads the latest
  `s.daily` close instead of the live ledger, so it changes once per settled day (the opening balance before the first
  close). Its trend is the change vs the previous close in signed billions ("+1.2B", millions below 0.1B), green/red.
  Hovering (or focusing) the chip shows a card with the balance, the change vs the close seven days earlier (or the oldest
  close), and a sparkline of the last 30 daily closes coloured by that weekly trend. The live balance stays in the Economy window.
- **D-063 Deals expansion planning (user request, 31 Oct 2026).** Scope ideas 2–7: negotiated investment, takeovers,
  concessions, rescues, startup rounds and supply contracts. See `docs/deals-expansion-plan.md` for the proposed
  phased design. Extend schema-9 FDI rather than duplicate it; plan a shared Deal Room and explicit contract/ownership
  accounting. Fictional private targets and a separate SOE strategic mandate avoid silently changing listed-security
  concentration rules. Budgets/caps and migration details are provisional until implementation; no runtime rules,
  saved fields or economic effects are changed by this planning entry.
- **D-064 Deal foundations.** Implement plan phases sequentially on codex/deals-power-expansion. Schema 10 adds a
  segregated escrow reservation ledger, using treasury financing lines or actual fund/SOE cash transfers. Escrow
  remains an asset until payment; no borrowing on signature. An optional fictional advisory offer exercises the
  shared lifecycle. Existing saves receive empty disabled deals; signed FDI is untouched. No new randomness is drawn.
- **D-065 Negotiated FDI.** Preserve existing standard approvals; opt into delivery/sourcing/training negotiation by
  reviewing the linked offer in Deal Room. Deterministic bounded counteroffers (three rounds), fully reserved grants,
  quarterly build milestones and deadline clawbacks extend the original pledge instead of creating another project.
  Training changes the funded purchasing mix, not an arbitrary employment counter. Claims earn no wealth until collected.
- **D-066 Private concessions.** Reuse project completion effects and reject duplicate funding routes. Private assets
  are excluded from public assets; public support is an expense. Contribution/charges/term/guarantee alter the service
  quote. Record capped contingent calls and unpaid contractual arrears separately from essential fiscal obligations.
  No automatic discretionary bridge financing. User revenue is a slice of existing service activity, not extra GDP.
- **D-067 Physical supply agreements.** Reprice the fleet's existing nominal envelope and only a voluntary 20% industry
  cohort. Keep household pump subsidies separate. Collateral is an asset until refunded or impaired; operating bills
  remain ordinary operating/input costs. Explicit quantities, indexation, duration premium and capped exit/default
  loss make fixed prices a trade-off, not a guaranteed subsidy. Industry quantities are activity-equivalent units.
- **D-068 Startup equity.** Private firms remain outside the listed stock universe. Primary equity, 1% fees, capped
  SWF private exposure, conservative net-asset marks, ownership dilution and cash-backed exits share one enterprise
  ledger. Operating sales sample the existing sector; only funded incremental capex adds demand/capacity. Persist
  venture quality on deals.rng. No public wealth is created by signing, moving money or marking future profits.
- **D-069 Rescues.** Distinguish illiquidity from insolvency, validate creditor recovery and require positive post-
  recap assets. Khazanah cash funds staged equity/secured loans, with actual monthly cash repayments and matching
  enterprise liabilities. Failed milestones withhold funding; recovery is bounded by estate/buyer cash. Public
  distributions require earned profits and reduce equity claims, preventing cash-extraction wealth exploits.
- **D-070 Private takeovers.** Cash-backed rival bids, shareholder acceptance, control premiums, one-time ownership
  closing and delayed persisted integration outcomes operate on fictional private firms only. Sellers receive the
  acquisition payment; company capital is not conjured by a share sale. Khazanah mandate exposure is capped; fees,
  impairments, actual earnings, distributions and exits all reconcile through the enterprise ownership ledger.
- **D-071 Deal integration.** Preserve sampled-firm versus aggregate production boundaries; rescue rehabilitation
  uses funded capex and the existing six-month capacity pipeline. Repay supplier arrears when cash returns and
  require shareholder consent to recap dilution. Record actual retained earnings in book claims so distributions
  cannot generate public wealth. Concession cancellation from Projects routes through the contract; a supplier
  default restores spot pricing for unfulfilled volume. Guarantee provisions use capped current-utilisation stress
  projections, separate from maximum exposure and unpaid calls. Add opt-in deal alerts and unfinished-contract
  reporting. Later fictional cohorts arrive every 90 days without touching existing random streams. Schema-9 model-3
  saves may enable new agreements prospectively; older models retain their disabled rules.

- **D-072 Next-day policy, instalments and reserve display (user request).** Every player policy (taxes, trade tariff and
  export support, partner surcharges, commodity policy, development expenditure and the labour/capital/green levers) now
  takes effect at the next 00:00 KL, like budgets; previously these waited for the 1st of next month. Ministry plans and
  sector incentives keep their monthly schedule. Companies now pay corporate tax in daily instalments of 80% of the last closed
  month's bill (the opening modelled bill in month one); month close settles only the difference, so total tax is
  unchanged while the treasury no longer sags for two weeks and triggers bridge borrowing. The treasury readout is
  explained as the government's spendable working float (federal deposits), not income, with days of outlays covered; BNM's
  US$116.4bn FX reserve is shown beside it in the treasury card and the Economy summary, marked not spendable (D-022).
  Budget sliders show compact RM (RM3.41bn) instead of raw millions.


- **D-073 Reload recovery and stable hosting.** User authorised reload protection and Firebase Hosting deployment.
  Keep an independent tab-local sessionStorage checkpoint on beforeunload, pagehide and Vite full reload/dispose;
  async IndexedDB cannot be relied on at unload. Offer explicit recovery using the existing validated loader,
  always paused with no catch-up. Do not replace manual slots or auto-load over the player's choice. If the
  session quota is unavailable, ordinary autosaves remain the fallback; recovery is best effort, not crash-proof.
  Publish a tested production dist to the configured Firebase Hosting project, separate from development edits.

- **D-073 Income tax, fees and debt history (user request).** New Malaysia campaigns (`baseline.pit`, `baseline.nonTax`,
  schema 11) replace the flat household surcharge with a progressive resident income tax on the statutory YA2025 bands
  (0% to RM5k, 1%, 3%, 6%, 11%, 19%, 25%, 26%, 28%, 30% above RM2m; RM9k personal + RM4k EPF relief). The model has no tax
  returns, so bands apply to a stylised ten-point earnings distribution around average sector pay, giving bracket creep as
  wages rise; the *level* is normalised so the opening yield equals the old calibrated household tax, leaving the opening
  economy and receipts residual unchanged. The player lever scales every band rate (0.5x–1.5x, queued like other taxes). It posts
  to a new `taxIncome` line; the old surcharge stays at 0 and hidden. Non-tax revenue (licences, vehicle/business/individual
  fees, service fees, fines, rentals, MTJA; RM25.9bn of the RM72.5bn 2027 non-tax estimate, MOF Fiscal Outlook 2027) is its own
  `nonTaxRevenue` line indexed to nominal GDP and removed from the receipts residual so opening revenue still equals RM380.8bn.
  Investment returns (code 75000) stay with SOE dividends/other receipts. Old saves keep the surcharge and no fees line
  (migration 10→11 adds zeroed lines). Budgets are shown per year (stored monthly). The debt chart gains a 10-year official
  federal-debt reference (2017–Jun 2026; 2023/2025 rounded press figures, 2016 and treasury cash not found citably, so omitted).


- **D-074 Plain-English Deal Room (user request).** Display-only: each deal shows a short tag (Foreign investment, Private build, Long-term supply, Startup stake, Bailout, Buy a company, Background check) with a one-line meaning, and each negotiable term has a plain label, a live percentage and a hint. Underlying term keys, rules and accessibility labels changed only in wording; no economic change.

- **D-075 Central-bank powers (user request, schema 12).** Overrides D-012/D-022 ("OPR is exogenous"): the president may steer
  Bank Negara, defaulting to the old automatic rule so existing results are unchanged. (1) **OPR:** in manual mode the OPR moves
  towards `targetOpr` only at the existing MPC meetings (1st of odd months), by at most 50bp in 25bp steps, within 1.25%-6%.
  (2) **Credibility** (0-100, starts 80): manual policy within 50bp of the rule gains 2 per meeting, larger gaps lose 6 points per
  1pp beyond 50bp; automatic mode recovers a quarter of the gap to 80 each meeting. Below 80 it adds inflation (+0.025pp/pt),
  10y yield (+1bp/pt) and ringgit weakness (+0.03%/pt). (3) **SRR** 1%-6% (neutral 2%): +3pp loan rate per +1pp requirement and
  lower willingness. (4) **Bond purchases/sales** up to 8% of GDP, RM20bn per order: -60bp yield, +0.1pp inflation and +0.35% ringgit
  weakness per 1% of GDP held; no treasury cash and no bank-identity change; BNM earns the average debt coupon on holdings.
  (5) **BNM bills** drain up to 50% of bank reserves into BNM's MYR float (`bills` is a sen liability, included in the bank identity and
  netted from reserve equity, so equity is unchanged); BNM pays the OPR on them to banks. This is how the float, and so USD purchases,
  grows. (6) **Reserve income** monthly: half the 10y UST yield on the USD reserves plus bond coupons, less bill interest, credited
  to the float; `remitShare` pays that share of net income to the treasury (booked with state-entity dividends and posted before the
  government close, so reconciliation holds). Opening BNM dividends already sit in other public receipts, so this is extra. Reserves
  still cannot be spent on the budget. Stylised simulation, not real BNM policy.

- **D-076 Economic accounting fixes from the PR 5-17 review (user request).** (1) **Corporate tax refunds** override part of
  D-072: an instalment overpayment is now refunded at month close instead of kept, because firms' after-tax profits use the
  statutory bill, so a kept overpayment was revenue nobody paid (a cut to 0% still booked ~RM9bn/month, decaying slowly).
  The refund reduces the `taxCorporate` line, so revenue and reconciliation stay exact. (2) **Palm tax** posted by the SOE
  close is no longer counted as a sector instalment (it had silently cancelled ~RM0.25bn/month of sector top-up).
  (3) **BNM bills** cap is cumulative: outstanding bills at most 50% of reserves + bills (the per-order check let repeated
  orders drain ~100% of reserves). (4) **Bill interest** is paid into bank reserves, not taken from deposits. (5) **Consumer
  imports** (`importedConsumption`, ~RM7bn/month) are recorded in trade imports; the Trade panel says "Imports" rather than
  "Imported inputs". The score is unchanged (standing uses exports only); the displayed trade balance and current account fall.
  (6) **Startup liquidation** pays proceeds to the deal's owner (the SWF for startups) and realises the SWF gain or loss once;
  it previously paid Khazanah.

- **D-077 Trade ministry (user request, schema 13).** The user asked to act as trade secretary: import/export charts at real
  trillion-ringgit scale, product deals, export promotion and buyer contracts. The core calibration's "exports" are a
  final-demand residual (about RM0.8tn, more than half rest-of-Malaysia demand from the KL era), so the user chose a
  **separate trade layer** over recalibrating the core: a product-level ledger at official 2025 levels (MITI goods, DOSM
  services) driven by the simulation's own cycles, prices, FX and partner access. Only policy-won exports (at their
  domestic content) and concession displacement feed back into GDP, so an untouched campaign is identical to before
  (tested), and cyclical moves are not counted twice. Product deals live in the ministry panel (no public money);
  buyer contracts are a new Deal Room kind `export` with a performance bond in escrow. Commodities are excluded from
  product deals (world prices). The score formula is unchanged; the standing board's current account now uses the ledger.
  Model-3 saves migrate by opening the ledger from today; earlier models keep it off. Magnitudes are documented assumptions.

- **D-078 Steadier first-year inflation (user request).** The year-one inflation reading annualised the months observed so far,
  so a one-month price move was multiplied by up to twelve (a quiet campaign showed −4.4% "deflation" in April). The missing
  year-ago months are now filled at the 2% opening inflation assumption; from month 13 nothing changes. This moves early
  wage expectations, MPC decisions and the stability score; the opening state and all accounting are unchanged.
  Validation consequence, accepted by the user as a documented gap: the sacrifice ratio rises from 3.3 to 4.19 (published
  0.5–4), and one seed's oil +10% response moves to −0.55% (mean −0.45%, already a known gap). Test guards: sacrifice ratio
  ≤ 4.6, oil +10% (4q) > −0.6%. Closing the gap needs a wage–price recalibration, not done here.

- **D-079 Term length and Boom sandbox (user request, schema 14).** New games pick a 24/36/60/120-month term; `mode.months`
  sets the end date. Long terms keep up to 130 monthly reports (months elapsed are counted from that list) and 131 standing
  records. Pledge and Deal Room pruning now removes only decided-against or unsigned offers, so building or operating FDI
  and signed agreements are never dropped (the old 120-pledge cap could silently delete operating plants). **Boom mode**
  (opt-in, Malaysia profile, `src/data/boom.ts`) is a game-design sandbox, not an estimate. It adds:
  - productivity growth +28% a year, raising output per worker and per machine;
  - full wage pass-through (×1.15), so pay and demand keep up and prices do not fall;
  - an investment drive (+12pp, phased in over 12 months; cap 60%, faster plans, looser credit);
  - migration (+6% a year, faster labour-force response, population follows);
  - foreign demand that scales with sector capacity (small open economy);
  - productivity-led ringgit appreciation (−0.35 × log real GDP growth, floor MYR1.00);
  - FDI pledges ×4 as frequent, growing in size;
  - Deal Room cohorts for the whole term;
  - a central-bank growth path that includes the boom.
  Seeded runs with FDI approvals reach about US$2.0–2.3tn by December 2029 and US$48–52tn (rank 1–2) by year ten. Year-two
  inflation can overheat to about 8% before cooling. New public debt stops at RM85tn (`DEBT_LIMIT_MYR`) because integer-sen
  balances top out near RM90tn; ten-year treasury balances stay under RM30tn in tests. Bursa lunar holidays are listed only to
  2029. The realistic mode is unaffected (tested).
- **D-080 80 securities (user request, schema 15).** The player wanted more ways to make money in the market, so 20 real
  names fill sector gaps: Bursa plantations (5285 SD Guthrie, 2445 KLK; realised palm price shares 0.75/0.45), gloves
  (7113 Top Glove, 5168 Hartalega), hospitals (5878 KPJ), a REIT (5176 Sunway REIT, 95% payout, rate-sensitive), port and
  shipping (5246 Westports, 3816 MISC) and E&E (7160 Pentamaster, 7204 D&O); US AI and chip names (ANET, KLAC, ADI, SMCI,
  NOW) plus pharma (LLY), parcels (UPS), a logistics REIT (PLD), staples (KO) and machinery (CAT), all S&P 500 members
  per knowledge as of mid-2026 (reconfirm). Names and tickers are real; every financial value is fictional seed data.
  No map markers (none has a verified OSM point in KL; MISC's tower is not PETRONAS's). Logos follow D-060; six Bursa
  names without a Wikipedia/Commons logo use monograms. **Migration** (v14 → v15): unlike D-043's fresh-game copy, each
  newcomer opens at its baseline financials for the save's current month (month-to-date accruals pro rata), a price within
  ±12% of today's fundamental and synthetic history on its exchange's existing bar dates. Its draws come from a stream
  seeded by (campaign seed, ticker), so the save's `rng`, fund and existing companies are untouched; index divisors are
  rescaled so index levels do not jump. New games draw for 80 securities each hour, so paths differ from 60-security
  games; paired macro experiments move by up to ~0.1pp per seed with the draw path (dropping *any* three listings moves
  them as much), so the multiplier harness's 4-quarter spending multiplier and residual-gap guards are now checked on the
  two-seed mean (both still pass), and one FX lever test's per-seed threshold reflects its measured 1.2–2.0% range.
  Combined with D-078, the sacrifice ratio's 4-seed mean moves from 4.19 to 4.51 (seeds 3.6–5.0; published 0.5–4), so its
  guard is now a two-seed mean ≤ 5.0. This widens D-078's documented gap; the user accepted it (1 Nov 2026).
- **D-081 5× speed (user request, PROJECT_SPEC §25).** Overrides the 3× ceiling (§2/§3, AGENTS rule 4). `SPEEDS` is now
  1/2/3/5; 5× = 100 game minutes per real second, button `5×` and key `5`. The clock still accumulates real time into
  whole hourly ticks, so a 5× run produces the same state as 1× for the same game hours (tested), and the 250 ms frame
  clamp still prevents catch-up (at 5× one clamped frame is 25 game minutes, below one tick). No 4× is added. The living
  map's trains run at 3× visual pace at 5×. Engine cost is ~1.7 hourly ticks per real second; the browser sample is in
  `docs/performance.md`. Saves accept speed 5 with no schema change; older builds would reject such a save.
- **D-082 GDP is displayed in US dollars (user request).** Every GDP amount shown to the player (HUD, economy charts, reports, objectives, sector value added, GDP explanation) is the MYR figure ÷ MYR/USD: nominal at that month's (or today's) rate, real GDP and the official history at the opening rate so real growth is not distorted by the ringgit. The engine, saves and ratios ("0f GDP") are unchanged and still MYR; budget, debt, treasury, FDI and trade stay in ringgit. Helper: `gdpUsd` in `src/utils/format.ts`.
- **D-083 Safe time skip (user request, PROJECT_SPEC §26).** The user explicitly asked to amend the "no skip" rule
  (AGENTS rule 4, §2/§3/§15, an e2e test). Engine: `src/engine/skip.ts` is pure and React-free and calls the same
  `runHourTick` as the real-time clock; it uses no randomness of its own and never reads or changes `clock.subHourMs`, so
  a skip over N hours equals a normal run over N hours (tested, like D-081). It is refused unless the clock is paused.
  `stepSkip` runs up to 24 ticks per UI frame. Interpretations: (1) "a Deal Room offer or FDI pledge that needs a decision
  before it expires" = an open/negotiating deal or an `offered` pledge whose deadline is within 3 days (the same window
  as the existing deal-expiry alert), checked before each tick; each offer stops a skip once and is then remembered
  (in memory, cleared on load/new game) so the player can choose to let it lapse. (2) "a central-bank meeting the player
  is steering" = the MPC meeting (1st of odd months) while the central bank is in manual mode; the stop is before the
  tick that opens that day, once per meeting. (3) "critical alert" = a fresh critical alert from the existing daily alert
  evaluation, regardless of the pause-on-critical preference. (4) Skip to month close ends on the tick that closes the
  next month. (5) A 15-day skip never goes past the end of the term. Undo: the pre-skip state is serialized, written to
  the autosave slot and also held in memory (later pause autosaves overwrite the slot), and is dropped when play resumes.
  Normal speeds stay at 1/2/3/5 and the 250 ms clamp is unchanged. Skipping changes no economic rule.
- **D-084 Infrastructure capacity in Boom mode (user request, PROJECT_SPEC §27).** Game design, not an estimate.
  `src/data/infrastructure.ts`, `src/engine/infrastructure.ts`; state `GameState.infra` (created for new Boom games only;
  absent in realistic campaigns and in older saves, which stay unconstrained, so there is no schema bump).
  Three networks open at load 1.00 with capacity 1.25. Load = (30-day smoothed real GDP ÷ opening) ^ elasticity (power
  0.85, transport 0.70); housing = workforce ratio × (GDP per worker ratio)^0.5. Overload `x = max(0, load/capacity − 1)`
  cuts each sector's output capacity by `1/(1 + 1.2 × Σ weight × x)`, floored at 0.35; the daily economy reads the
  multiplier computed the day before. The player orders +0.25, +0.50 or +1.00 capacity (`buildInfra`, up to four builds per
  network) which is paid evenly over 12–24 months through the treasury's capex (buying construction, industry and tech
  output) and adds capacity only when fully paid; `cancelInfra` sinks money already spent. Cost per +1.00 is 6–8% of the
  opening nominal GDP × price level × (real size ratio)^0.5, so it stays a real but not overwhelming charge as the
  economy grows. The panel shows load, capacity, builds under way and the load expected in about 18 months on the current
  trend. Effects measured on the seed-2027 ten-year Boom run with FDI approved: a player who never builds reaches about
  US$1.8tn by Dec 2029 and US$27tn by Dec 2036; one who orders capacity ahead reaches about US$2.4tn and US$54tn, with
  debt near the RM85tn limit. Bottlenecks raise the year-two inflation hump to about 11–12% (was 8%), so the Boom
  inflation test bound is now 14%. The test `infraAutopilot` helper is the reference competent player.
- **D-085 Peer ladder and rival board (user request, PROJECT_SPEC §28).** `PEERS` in `src/data/countries.ts` holds the
  49 economies ranked 11th–60th (Canada … Slovakia) by IMF WEO Oct 2026 NGDPD 2026, with the same indicators as `RIVALS`
  (GDP 2026–28, 2027 growth and inflation, 2026 current account, population), pulled from the IMF DataMapper API on
  1 Nov 2026 (same vintage as D-059; Malaysia's 547.1 matches). All move with the simulated global cycle. They are
  deliberately NOT in `RIVALS`, so the standing score, `gapToTopTen` and the 11-row Global standing table are unchanged.
  `peerBoard` ranks Malaysia among all 60 and `peerWindow` returns five rows, two above and two below (shifted at the
  ends of the ladder). The HUD board (`RivalsBoard`, top right under the settings row, clicking opens Global standing)
  shows rank, economy, GDP and the gap to Malaysia, and appears only where the board exists (new Malaysia campaigns).
  Opening US$497bn puts Malaysia 38th, with the Philippines $5bn ahead and Denmark $3bn. Rivals beyond 2028 keep their
  2027–28 growth rate, as before. Iran, Iraq and Ukraine appear because the IMF lists them; their paths are the IMF's, not a judgement.
- **D-086 Deal Room clarity, looser deals, monthly GDP reasons (user request, PROJECT_SPEC §29).**
  *Looser negotiation:* `DEAL_ROUNDS` 3 → 6 for every deal kind; takeover rival premium 1.08–1.25 → 1.00–1.06 (same single
  random draw, so streams are unchanged), counter premium +0.01 → +0.005, bid floor 1.05 → 0.90; supply duration premium
  0.002 → 0.0005 a month and price floor 0.95 → 0.85; export buyer ceiling `1.04 − 0.002·months·(1−indexation)` →
  `1.15 − 0.0005·…` and bid cap 1.15 → 1.30; Deal Room investors ask 15% less grant. Signing checks are unchanged.
  *Expected profit* (`src/engine/deal-outlook.ts`, read-only estimates from the terms): enterprise deals show the stake's share
  of yearly profit and payback years (takeover and startup), or 8% loan interest (rescue loan); the LNG hedge shows gain at today's
  gas price; export, supply, concession and investment deals pay no direct profit, so they say so and show the economic
  return or cost instead (extra exports, jobs and leverage, price protection, service payments). Hidden quality rolls are not
  revealed; takeover risk is stated as about 1 in 4 failing integration (quality below 0.75 of 0.5–1.5).
  *Charts:* `bnTick` formats billions as RM850bn then RM1.4tn. *Monthly GDP* (`src/engine/gdp-history.ts`) is derived from
  closed reports, so older saves work: per month, US$ run rate at that month's FX, the move split into output (valued at last
  month's rate) and ringgit rate, top two sector movers in ringgit, real output and CPI change, and the first active shock.
- **D-087 Boom mode FDI: 1-month builds and more offers (user request).** In Boom mode every new FDI pledge builds in `BOOM.fdiBuildMonths` = 1 month (the Deal Room "months to build" slider goes down to 1), the climate gets +`BOOM.fdiAttractiveness` = 10 points, and the weekly arrival hazard is capped at 0.9 (multiplier stays 4). Realistic mode is unchanged. Instant builds front-load demand, so the year-two inflation hump rises to about 14% (the boom test bound is now 15%) and year-three GDP reaches about US$2.5tn.
- **D-088 Looser trade deals in Boom mode and a simpler Trade deals tab (user request).** In Boom mode a tariff chapter adds +25% (deep +50%) of that product's exports to the partner (realistic 10% / 20%), talks take 30 / 45 days and the phase-in 60 days (realistic 120 / 180 and 180), partners ask half the concession depth, a non-preferred concession is worth 0.9 (realistic 0.6) and there are six rounds (realistic three). Constants are in `BOOM`; realistic mode is unchanged. The Trade deals tab now leads with a plain sentence and an "Accept & sign" button; term selects and the old technical text sit in folds.
- **D-089 Oil window (user request).** A new Oil window (left rail, Trade & resources) holds PETRONAS and the petrol subsidy. The PETRONAS section moved out of State enterprises (Khazanah stays there) and the RON95 ceiling and eligibility sliders moved out of Commodities (food, steel and palm stay). PETRONAS now leads with a plain "made / lost RM x after tax" line, a 12-month profit, dividend and capex chart, and a next-12-months table comparing current policy with the sliders (`petronasOutlook` in `src/engine/soe.ts`: a pure replay of the daily upstream model at today's prices, with petroleum tax approximated daily). It warns when cash would fall below the RM30bn floor. No model rules changed.
- **D-090 Boom max-profit rules (user request).** In Boom mode no adverse random event ever starts (`BOOM.noBadEvents`, widened to all macro events by D-092). Export buyer contracts accept up to 1.30× market for any length (`BOOM.exportMaxPrice`; realistic: about 1.0–1.15×), buyers never walk away from a premium, and shortfall penalties are zero. Suppliers sell down to 0.85× market (`BOOM.supplyMinPrice`), a supplier no longer fails after a 2.5× price shock, and ending an active concession adds no 10% termination claim. Deals that you leave unfunded can still fail, and the "Adverse" opening scenarios have no bad events to show. Realistic mode is unchanged.
- **D-091 Boom ledger follows export reach (review fix).** In Boom mode the core economy scales foreign demand with sector capacity (`exportReach`, D-079). The trade ledger's `baseExports` now applies the same factor to non-commodity products, so the ledger balance and the standing board's current account no longer drift to about −30% of GDP while core exports surge. Policy gains are a share of the base, so they scale with reach too. Realistic campaigns are unchanged (reach = 1). Test: `tests/boom-trade-ledger.test.ts`.
- **D-092 Boom mode has no temporary macro events (bug fix, user report).** Months 5–12 of a Boom run showed one-month falls of up to about 10% in US$ GDP with no policy change. Cause: D-090 only blocked bad events, but neutral and good ones also end as cliffs. A 44-day "Ringgit rally" (fx × 0.93) lifts US$ GDP about 7% and then reverses it, and a "Visitor arrivals surge" removes a 20% tourism boost in one day. Boom mode now starts no non-company event (`BOOM.noMacroEvents`); company earnings events remain. Realistic mode is unchanged. A test bounds month-on-month falls (3% real, 6% US$) over 18 months on three seeds.
- **D-100 3D site models (user request; renumbered from a duplicate D-093, which stays with the Boom ringgit cap that code and tests cite).** Construction and FDI sites on the map are drawn as three.js models in a MapLibre custom layer (`src/map/site-models.ts`), replacing the flat extrusion boxes. Display only: it reads the same site list as before and never changes game state. Each kind (data centre, fab, EV plant, renewables, HQ, housing, station, clinic, generic) is built procedurally; a building rises with progress under a tower crane, and finished sites show the full model. A file `public/models/<kind>.glb` (metres, Y up, origin at the base centre) overrides the procedural model for that kind. Positions are relative to the map centre and folded into the projection in double precision, to avoid jitter at street zoom.
- **D-093 Boom ringgit weakens at most about 0.9% a month (user request: cap monthly GDP falls near 1%).** After D-092, real and nominal ringgit GDP never fell month on month in Boom runs; the remaining dips (up to about 3% in US$ GDP) were the ringgit weakening. In Boom mode the daily exchange-rate step may not weaken the ringgit by more than `BOOM.fxMaxDepreciationDaily` = 0.03% (about 0.9% a month); strengthening is uncapped. A test checks no month loses more than 1% of real, ringgit or US$ GDP over 36 months on three seeds. Realistic mode is unchanged. This caps the modelled exchange rate, so the Boom ringgit is smoother than a real one.
- **D-094 Boom brings back upside events, with fades (user request; supersedes the no-events part of D-092).** Boom mode starts only upside macro events: every "good" one (AI boom, tourism surge, earnings beats) plus the ringgit rally. Oil hikes and slumps, global slowdowns, credit crunches, floods, Fed hikes and other adverse events never start (`BOOM.upsideEventsOnly`, `upsideEvents`). Surges still arrive in 7 days, but every event now fades out over `BOOM.eventFadeDays` = 45 days (or half its length if shorter) instead of ending in a one-day cliff, and the ringgit cap (D-093) slows any unwind of a rally. Across 8 seeds and 36 months no month fell in real or US$ GDP, with best months up to about +8% real and +17% US$. Realistic mode is unchanged.
- **D-107 Year-in-review window with next-year budget plan (user request).** When the first December close of a calendar year appears in the reports, a window opens (clock paused through the normal dialog counter, Skip stops there, Esc closes) with the year's real and US$ growth, inflation, unemployment, approval, score, government finances, rating, fund value and notable events, then a next-year budget plan: one slider per appropriation, an "Index to inflation" preset, the service-quality target each line supports, and a projected revenue, spending, deficit and rating. "Queue budget" sends the ordinary `queueBudget` command (effective tomorrow; it replaces that line's multi-year ministry plan as in D-030). It shows once per year, is not shown at the term end, and can be reopened from "Year end" in the Info views rail. The window is read-only over the monthly reports (`src/engine/year-review.ts`), uses no rng, and its UI state is not saved. The projection grows revenue with last year's nominal GDP, carries capital, interest and subsidies at last year's level, and runs the real rating formula (now the exported `ratingScore`, same maths as before) on the projected deficit and debt. It is an estimate, not a forecast. Test: `tests/year-review.test.ts`.

- **D-098 Hub and free-zone policies (user request).** Six new levers under Policy decisions, modelled on the Singapore and Dubai playbooks (fictional game-balance settings, not estimates of either regime): regional headquarters regime, financial hub regime, free zones (slider), golden residency visa, tourism and mega-events budget (slider) and a strong-ringgit programme (slider). Climate points (`hubClimate`) raise FDI attractiveness at once; the financial hub and strong-ringgit programme lower the ringgit (up to −3% and −8% in log terms, with `exportConversion`'s existing term); the visa and promotion budget lift tourism demand (`tourismLift`). Licence, land and visa fees are treasury `policyLevy` receipts of up to 0.25%, 0.2% and 0.3% of GDP a year; grants and promotion are `policyGrant` outlays that buy local services, so the budget identity and reconciliation hold. Trade-off: a stronger ringgit costs exporters competitiveness through the existing export-price terms. Schema 16 adds the levers (switched off) to older saves.
- **D-096 Regional projects (user request).** Eight fictional projects outside Kuala Lumpur join the Projects list in national Malaysia campaigns: Johor financial & special economic zone, Johor–Singapore rapid transit link, Penang port, Port Klang gateway, East Coast rail link, Kulim chip park, Borneo green-energy grid and the Langkawi hub (`REGIONAL_PROJECTS`, `national: true`). KL projects keep their effects at KL's 15% share (D-035); a regional project's effects apply at full national strength, so its listed numbers are modest. They use the existing project pipeline: real treasury cash, daily payments, productivity only on completion. Nothing in that pipeline is random, so a commissioned project is never failed or cancelled by chance; the only ways it stops are the player cancelling it, or the treasury running out of cash, which slows work pro rata. They have no map site, because the map is limited to the KL area. Sizes are game-balance assumptions.
- **D-095 Boom investors settle for a small grant (user request).** Superseded by D-097: investors now accept any grant in every mode.
- **D-097 Counterparties cannot reject you (user request).** In every mode, Deal Room and trade-ministry counterparties accept whatever you offer inside the allowed range: FDI investors ask no grant (zero is accepted), export buyers accept up to 1.30× market, suppliers down to 0.85×, takeover sellers accept any bid from 0.9× even below a rival's, and trade partners require nothing, so a deal that gives them nothing is accepted. Trade talks always conclude and take one month (was 4–6), and a signed deal phases in over one month (was six). A partner no longer walks away over a tariff dispute or weak relations; those can still block *proposing* a deal. Ranges, escrow and validity rules are unchanged, and buyers can still walk away from a contract that later runs far above market in realistic mode. Boom's separate looseness constants remain but now match.
- **D-099 Boom supply limits reach capital, export demand and the trade ledger (review fix).** A review of PRs 20–31 found three gaps that let Boom output feed on itself. (1) Month-close investment became capital and capacity in full even when the sectors that make investment goods could not produce it; in Boom, tech ran at 2–5× its capacity, so most new capacity was never built. Capital and the capacity pipeline now add `investmentMonthly × investmentDelivery`, the price-weighted share of the month's investment-goods demand that was produced (`economy.ts`). The new plan is scaled by the closing month's delivery, a one-month proxy. (2) `exportReach` grew foreign demand with raw capacity, ignoring infrastructure bottlenecks; it now uses capacity × the infrastructure multiplier. (3) The trade ledger did not ration exports when a sector could not meet demand, so a Boom run that skipped infrastructure showed exports at 124% of GDP against the core's 63%. `recordTradeDay` now scales manufactured and service exports by each sector's served share (output ÷ demand, from `daily`), with partner flows, policy exports and imported content scaled alike; commodities are unchanged. Rationing exposed that the ledger never counted exports from operating FDI plants (core `fdiExports`), which dominate Boom exports; `fdiProductExports` now adds them, split across each sector's products by today's base exports. Realistic campaigns are effectively unchanged (sectors rarely ration there, and every existing test passes unmodified). Not changed: firms still spend their full investment plan when goods are short, so tech demand can stay well above capacity in Boom; the ledger's capital imports still swing with one-month FDI equipment imports, as the core's do. Tests: `tests/boom-delivery.test.ts`.
- **D-101 Treasury cash ceiling (review fix).** Money is integer sen, so any balance tops out near RM90tn. D-079 capped new debt at RM85tn but not treasury cash, and a 10-year Boom player who borrows to the 80%-of-GDP limit and never spends reached 65% of the ceiling; a little more growth would overflow it, after which every tick throws and the campaign is stuck paused. `TREASURY_LIMIT_MYR` = RM60tn: new borrowing cannot lift cash above it, and at month close any cash above it first buys back debt (a government should not hold idle cash while paying interest), then moves to the sovereign fund. The 60tn level leaves about RM30tn of headroom for a month of surpluses. It never binds in realistic mode.
- **D-102 Reconciliation carries balances in sen (review fix).** Monthly reports store the treasury and debt as ringgit floats, which cannot hold every sen above about RM35tn, so late Boom months showed a red RM0.01 cash or debt residual although no money was lost. The next month's opening balance now comes from the previous report's `closingTreasuryMinor` / `closingDebtMinor` (exact sen); older reports without them fall back to the float.
- **D-103 Hub fees have payers and costs (review fix of D-098).** Free-zone fees were treasury receipts that nobody paid, and the free zones and golden visa had no downside, so switching them on was always right. Free-zone licence and land fees (0.2% of GDP a year at the full plan) are now a business cost of the zone sectors (industry 40%, tech 40%, finance 20%), charged in the daily production step like the carbon tax, and zone firms are excused 80% of corporate tax on the zone share of their sector (30% of industry and tech, 15% of finance). Net, the full plan costs the budget about RM0.7bn a month in exchange for FDI interest, a fiscal trade-off like real zone tax holidays. Golden-visa and offshore financial-licence fees stay as treasury receipts, because non-residents pay them (a transfer from abroad); the visa now also raises rents by up to 2% as wealthy arrivals bid for housing (about +0.4 CPI points). Settings are fictional game balance, not estimates of any real regime.
- **D-104 Boom mode opens balanced (review fix).** D-094 stops adverse events from starting in Boom, but choosing the recession, export-slump or energy-shock scenario still started their slowdown, credit-crunch or oil-spike events on day one. Boom is the sandbox mode, so `createGame` now ignores the shock scenarios when Boom is on, and the new-game screen disables those cards while Boom is ticked. Realistic mode keeps all four scenarios.
- **D-105 Export contract premiums are price, not volume (review fix of D-077).** The ledger divided the contract value, premium included, by the sector price, so a 1.30× price became 30% more real exports and more demand for the sector. Now the extra real volume is half the delivered units valued at spot, whatever the contract price; the gap between the contract price and spot on every delivered unit is export value and exporter income (sector profit, taxable profit and nominal value added), not output. A locked price below a rising spot is a loss on the same line. The Boom chip contract still delivers only half its volume while tech runs far above capacity: that is the existing delivery rule, and Boom waives the shortfall penalty (D-090).
- **D-106 Economy window shows the year, not just the month (user request).** The Budget tab mixed yearly budget lines with one month of interest and subsidies, and never showed infrastructure builds or FDI grants, so it was unclear where those payments went. Every line in the Budget and Taxation tabs is now per year: budget lines at the settings in force, and actual flows over the last 12 closed months (or the closed months so far, scaled to a year). New lines show projects and infrastructure builds (capex less the development programme, tracked per month as `developmentPaid`), FDI and policy grants, export support, emergency relief, and policy levies and hub fees. A pinned footer gives total spending or total revenue per year, the other side of the budget, the annual balance with its share of GDP (the same measure as the fiscal rule's deficit) and, below it, the last closed month.

- **D-095 Year-in-review window with next-year budget plan (user request).** When the first December close of a calendar year appears in the reports, a window opens (clock paused through the normal dialog counter, Skip stops there, Esc closes) with the year's real and US$ growth, inflation, unemployment, approval, score, government finances, rating, fund value and notable events, then a next-year budget plan: one slider per appropriation, an "Index to inflation" preset, the service-quality target each line supports, and a projected revenue, spending, deficit and rating. "Queue budget" sends the ordinary `queueBudget` command (effective tomorrow; it replaces that line's multi-year ministry plan as in D-030). It shows once per year, is not shown at the term end, and can be reopened from "Year end" in the Info views rail. The window is read-only over the monthly reports (`src/engine/year-review.ts`), uses no rng, and its UI state is not saved. The projection grows revenue with last year's nominal GDP, carries capital, interest and subsidies at last year's level, and runs the real rating formula (now the exported `ratingScore`, same maths as before) on the projected deficit and debt. It is an estimate, not a forecast. Test: `tests/year-review.test.ts`.
- **D-108 Boom: power grid builds in 1 month, supply deals every quarter (user request).** `NETWORK_SPECS.power.buildDays` falls from 540 to 30, so a power order is paid and delivered in about a month (cost unchanged; transport 24 months and housing 12 are as before). In Boom mode `periodicDealOffers` calls the fuel and steel supply offers every 90-day cohort (skipping templates that already have an agreed or running contract); realistic campaigns keep their existing schedule. Infrastructure orders exist only in Boom mode, so realistic runs are unchanged. Tests: `tests/boom-supply-power.test.ts`, `tests/infrastructure.test.ts`.
- **D-109 Boom build times and infrastructure cost (user request).** Everything that is "built" in Boom mode now takes one to two months, and infrastructure is cheap. Government and concession projects take their template days ÷ 9, clamped to 30–60 (`projectBuildDays`); infrastructure builds take power 30, housing 30 and transport 60 days (D-108 had power at 30); an infrastructure order costs `BOOM.infraCostFactor` = 25% of the realistic price (a +1.00 power order falls from about RM147bn to about RM37bn); new sector capacity lands after `BOOM.capacityLagMonths` = 2 months instead of 6 (`capacitySlot`, with only two pipeline slots filled at the opening); policy-lever phase-ins last at most `BOOM.leverRampDays` = 30 days (`leverRampDays`); export promotion builds at 1/30 a day instead of 1/150. Realistic mode is unchanged. Capex is still paid from treasury cash and bridge bonds, and it counts in the deficit. Not shortened, on purpose: negotiation (round-based, instant), the 30-day trade talks and 60-day phase-in, FDI (already 1 month), service quality (25% a month), and contract lengths. A one-month build ends its spending burst, so the US$ month-on-month test bound in `tests/boom-profit.test.ts` is -2% (was -1.1%); real and ringgit GDP stay within -1%. Tests: `tests/boom-supply-power.test.ts`.
- **D-110 Boom company earnings and trade-deal status (user request).** In a 6-month Boom run Bursa stocks fell, mostly exporters (Axiata -11%, IHH -15%, Genting -16%): wages rose about 20% with productivity, but company labour cost used the raw wage index, and foreign sales ignored the capacity growth that lifts the core economy's exports. In Boom mode a Malaysian company's labour cost index is now wages ÷ its sector's productivity, and its foreign-sales revenue and volume scale with `exportReach` of its sector (as in D-079). After the change 26 of 36 Bursa stocks were up and the average was +15% over six months (was mostly negative for exporters). Realistic mode and US-listed companies are unchanged. The Trade ministry Deals tab now says how long talks and phase-in take (days, from `BOOM`/`DEAL_*`), the days left in talks, and, once in force, the share phased in and the gain so far; the old "about six months" text was stale. A deal's gain is also small beside total exports (RM52bn on RM1.7tn), and the Overview chart showed the right scale in fresh runs (about RM150-180bn a month), so no chart bug was found. Test: `tests/boom-earnings.test.ts`.
- **D-111 Menu windows, no Taxes & budget page, subsidies in the Economy window (user request).** The Info views rail now has one button per window (15 buttons, was 27) and sibling panels become tabs along the top: Policy (Economic controls, Policy decisions), Money & debt (Treasury & debt, Fiscal rules, Central bank), Build (Projects, Infrastructure), Trade (Trade ministry, Trading partners, Tariffs & FX), Resources (Commodities, Oil & PETRONAS), Deals & investment (Deal Room, Investment & FDI), Funds & state firms (Sovereign fund, State enterprises) and Economy & data (Economy, Reports & log, Baseline & sources). The central bank no longer sits under trade. The separate Taxes & budget page is gone: the Finances (Economy) window already has Budget and Taxation tabs, and it now warns when a budget change would replace a ministry plan (the one thing the old page did that it did not). The Economy window's Budget tab has a Subsidies (petrol & food) row with the modelled petrol and food bills per year beside the official figures (subsidies and social assistance RM55.3bn in 2025, RM74.5bn in the 2026 Budget, RM72.7bn in the 2027 estimate; petrol and diesel RM15bn in Budget 2026 and about RM40bn in the PM's 2026 outlook; LPG RM2.6bn; pensions and gratuities RM40.6bn in Budget 2025), and the household transfers line is now labelled Pensions & transfers. The opening RON95 subsidy was about RM9bn and fell to about RM1bn when the ringgit strengthened in a Boom run; `FUEL_MARKET0` is now 2.82 so it opens near RM12bn (RM20bn blanket in the 2024 speech less the RM8bn targeting saving). Diesel, electricity, LPG, cooking oil and cash aid are not separate modelled flows; they stay inside Administration and Pensions & transfers. Test: `tests/subsidy.test.ts`; the e2e specs that used the old page now use the Economy window.
- **D-112 Boom bottlenecks: plants are capacity, migrants fill jobs (user request: fix utilisation above 100%).** In a Boom run Tech sat at 150-200% utilisation and Property and Industry at 130-150%. Two causes. (1) Labour: when jobs outran the workforce, output was capped by labour, and the workforce only followed jobs already filled, a few percent a month (`weekly`). In Boom a labour shortfall now pulls the workforce up at once (`BOOM.weeklyMigration` = 25% of the gap a week, aiming at 4% unemployment), the same "migrants arrive with the jobs" idea as D-079. (2) Capital: operating FDI plants added export demand (`fdiExports`) but no capacity, so the data-centre and chip sectors were asked to produce what no plant existed to make. In Boom a finished plant, ordinary or negotiated, adds `amount × exportRatio ÷ 365 ÷ 0.85` to its sector's capacity (`BOOM.fdiCapacityUtil`). Across 3 seeds the highest sector utilisation after 23 months fell from 150-200% to 103-112%, and inflation is 1-3% by year three. I first tried an automatic capacity response to utilisation; it removed the bottleneck but made GDP lurch (month falls of 3-5%) and pushed prices down, so it was dropped. Side effects: year-three US$ GDP is about US$3.4-4.0tn (was 2.3-3.2tn), so the boom test's ceiling is 4.5tn (the US$2tn aim is a floor); the one remaining month-4 dip (the infrastructure spending burst ends) is bounded at ringgit -1.5% and US$ -2.5%. Realistic mode is unchanged. Test: `tests/boom-bottlenecks.test.ts`.

- **D-114 Fiscal reforms: pension, subsidy and advanced-tax levers in the Money & debt window (user request).** Policy decisions were mostly FDI and investment. Twelve new levers use the existing lever cycle (announced → effective → phase-in) and sit in a new Fiscal reforms tab of Money & debt, in three groups. Pensions: retirement age (60–67), pension indexation, means-testing. Subsidies: targeting of fuel and food subsidies, and targeted cash aid. Taxes: a surcharge on income above RM100,000, the tax-free allowance, capital-gains tax, net-wealth tax, a digital-services levy, a property-gains tax and a financial-transaction tax. All open at neutral settings (age 60, full indexation, allowance RM13,000, the rest off), so existing campaigns are unchanged (save v16 → v17). Each lever has a number for the upside and one or more for the downside: pension cuts lose approval, raise inequality and (for later retirement) unemployment; subsidy targeting raises pump prices and CPI unless cash aid compensates; the new taxes are avoided more as the rate rises (receipts flatten), and weaken the investment climate and the ringgit; business-side levies are half passed into prices and half cut profit, so corporate tax falls too. Taxes on the rich are mildly popular and lower the Gini. Every base is a share of nominal GDP and an ASSUMPTION: these are fictional game-balance settings modelled on the pension, subsidy and tax debates in Europe and the US, not real regimes. The retirement-age, indexation and means-test savings share one cap (40% of the transfers line). Indexation uses the lever ramp (two years) as a stand-in for cumulative real erosion, which avoids new saved state. Receipts post as `policyLevy`, cash aid inside `opex` transfers, so no new ledger kind; the Fiscal reforms panel shows an all-else-equal annual estimate per lever (`leverEstimate`). Test: `tests/fiscal-levers.test.ts`.
- **D-115 Fiscal control tab: every rating lever in one place (user request).** The Money & debt window's third tab (testid `tab-reforms`, now "Fiscal control", was "Fiscal reforms") pins a readout at the top (credit rating, debt/GDP, 12-month deficit, new-issue yield, fiscal credibility) so the effect shows while sliders move. Under it: a plain-language breakdown of what moves the rating, the development expenditure slider, the borrowing rule (cash buffer, debt cap), debt term and refinancing, link buttons (with current values) to the fiscal rules, tax rates and ministry budgets, ministry plans, and the fuel and food subsidy panels, then the D-114 reform levers. Rating inputs, from `ratingBreakdown` in `government.ts` (which `ratingScore` now uses): 9 − 15 × (debt/GDP − 60%) − 40 × (12-month deficit − 4.5%) − 3 if bills are unpaid + (credibility − 60) ÷ 40, clamped 0–10. The development, borrowing and debt-term controls were moved here from Fiscal rules, Treasury & debt and Economic controls (no duplicates); their testids and labels are kept, and the e2e specs open this tab first. The ministry-budget and tax-rate editors (the same master/detail editors, queued from tomorrow, with the plan-replaced warning and static tax estimate) were moved here from the Economy window, whose Budget and Taxation tabs are gone; the development row left that editor too, since the development slider is here. The discretionary Issue bonds / Repay debt buttons moved here too (government borrowing), while BNM bills, reserve income and the FX desk stay in the Central bank tab, with a note on each side. Later the same turn the rest of the GDP and fiscal levers moved in too, each out of its old panel: the fiscal rule ceilings, golden rule and escape clause; the policy rate (OPR) and bank reserve rule; the petrol subsidy; the food subsidy and steel and palm duties; PETRONAS dividend and capex with its 12-month outlook; the import tariff and export support; sector tax relief and multi-year ministry plans; and the labour levers (minimum wage, foreign-worker levy and freeze). The old panels keep their analysis (prices, charts, bond buying, bills, FX desk, outlook tables) and point here. Central bank bond buying, bills and the FX desk, the trade ministry and Khazanah stay where they are and are linked. The tab is long (about 7,000px); the readout stays pinned. The tab is 1180px wide to fit the editors. E2E specs that used the old tabs open this tab (`openEconomyWindow('budget'|'taxation')` does it). Tests: `tests/fiscal-levers.test.ts`, `e2e/fdi-policy.spec.ts`.
- **D-116 Deal Room varies by campaign seed (user request).** Every new presidency showed the same Google-style pledge, Awan Grid, Lestari Textiles, Nusa Logistics, the same four export buyers and the same fuel and steel suppliers. `src/engine/deal-flavour.ts` now draws counterparties, backstories and headline sizes from pure hashes of `(state.seed, salt)`. They use no random numbers, so the main, deals and FDI rng streams and the existing golden tests are untouched, and saves need no new fields (the draw is recomputed from the seed). Each campaign has a theme (digital corridor, green transition, maritime gateway, agri-food heartland, care economy, heavy industry) that ranks the sectors of start-up offers, biases the opening pledge, and labels each quarterly cohort. Drawn per seed: the start-up (14 fictional ventures, covering joint ventures, training and tech-transfer partnerships, solar and wind PPA developers, port-logistics concessions, offtake agreements and sovereign co-investments, all still the existing minority-equity start-up mechanic); the distressed firm in rescues, the acquisition target in takeovers, the export buyer (four per product, with a home country matching the template's trading partner) and the fuel and steel supplier. Later quarters take the next name in the campaign's shuffled order. Sizes move within bounds: start-up and takeover balance sheets scale ×0.75-1.30 and ×0.75-1.25 together, export volume ×0.75-1.25 (bond stays 2%), supply volume ×0.75-1.25 and opening price factor 0.97-1.09. The FDI opening pledge is a datacentre, solar park or regional hub (kinds that build within 18 months) with seeded investor, size inside the kind's range and ask inside its range; weekly pledges draw from a seeded 60% of each kind's investor list, with the same draw count as before. Templates, term limits, rescue maths and escrow rules are unchanged, and every counterparty stays labelled fictional. Not added: new deal kinds with their own mechanics. Also: a trade-talks confirmation with depth 0 now says Malaysia offers nothing in return instead of "opens ... at depth 0". Semiconductor and EV pledges were never copied into the Deal Room (only data-centre, hub and solar kinds were), so they could be approved or declined in Investment & FDI but not negotiated; every offered pledge now gets a Deal Room opportunity (the negotiated build is kind-agnostic). Tests: `tests/deal-variety.test.ts`; `tests/policy-fdi.test.ts` and the FDI e2e no longer assume a Google opening.

- **D-119 Deal Room category chips (user request: tell foreign investment from long-term supply at a glance).** The Deal Room was one long mixed list (FDI pledges, due diligence, supply, export, rescue and takeover offers) with only small tags. A chip row under the tabs now filters by category — All, Foreign investment, Long-term supply, Export contracts, Enterprise & rescue (concession, startup, rescue, takeover), Advisory (diligence) and Other (shown only when a deal of an unrecognised kind exists). A deal with a `pledgeId` is always Foreign investment; otherwise the mapping follows `kind`, then the `template` prefix (`src/engine/deal-categories.ts`, display only). Each chip carries a count of the deals in the current tab, so the number matches the list; the filter combines with the tab and is kept when switching tabs. Zero-count chips are dimmed but stay clickable. The Opportunities tab shows a red badge with the number of open offers so a new one is noticed. No simulation or save-format change. (Numbered D-119 because D-117/D-118 are on the unmerged `feature/housing-index` branch.)
- **D-118 House price index: an information-first readout (user request).** A new simple "Housing" card in the Economy window Summary shows one fictional house price index (opening 100), a plain Affordable / Stretched / Unaffordable label (price against incomes relative to the start) and a small monthly trend. The index drifts 10% a month (max 2%) toward a fair value built from existing variables: wages, unemployment, OPR, the commercial property levy, FDI and housing scarcity (property-sector utilisation and, in Boom mode, the housing network's load against capacity). Constants and formula are in `docs/economy-model.md`. It has no levers and no randomness. Per the request not to make the game harder or more technical, its only effect is a small approval drag: above 1.3× incomes the Affordability satisfaction component loses up to 5 points (at most about 0.75 points of target satisfaction); it does not touch rents, CPI, banks or the property sector. Not added: mortgages, a housing-credit loop, regional prices or any control. Save schema is now 18; migration 17 → 18 opens older saves at index 100 with their current OPR, unemployment, utilisation and housing load as references. Tests: `tests/housing.test.ts`.
- **D-117 Ministry budgets and tax rates return to the Economy window (user request; amends D-115).** D-115 moved the ministry budget and tax rate editors into the Fiscal control tab of Money & debt, where their three-column layout overflowed a laptop-width panel. They are big, main settings, so the Economy window has its Budget and Taxation tabs again (same editors, annual totals and queued-changes list as before D-115). Fiscal control keeps the rating readout, development budget, borrowing rule, debt terms, rules, rates, subsidies, sector relief and the reform levers; its text no longer mentions budgets or taxes. The embedded-editor frame (`.econ-embed`) and the `bare` mode of the editors are removed. UI only: no engine or save change. Tests: the Economy window and tax e2e specs use the Economy window tabs again.

- **D-120 Starting sovereign fund is about RM100bn (user request: RM25bn is too low).** `BASELINE.fundMYR` 15bn → 60bn and `fundUSD` 2.5bn → 9.8bn, so the opening NAV is ≈ RM100bn (was ≈ RM25bn). Side effects, all from existing rules: FX pressure per dollar converted is unchanged (0.003 per US$bn, D-058), so rotating the whole fund abroad now weakens the ringgit by about 4–6% (was ~2%) and one session of liquidity buys a smaller share of the fund; fund-macro and market-orders test bounds were rescaled. Fund-NAV-based scores and the starting `startNav` scale with it. Real Khazanah is larger than the old figure but the game fund stays fictional.

- **D-121 Local AI and chip stocks follow AI FDI (user request: "if I push many data-centre FDI, YTL and Inari should go up too").** Before, a stock's revenue came from its sector, Malaysian demand and a global driver, none of which respond to data-centre FDI (Inari is 90% the global semiconductor driver). New optional `CompanySeed.fdiBeta` multiplies daily revenue by `1 + fdiBeta × min(1.5, pipeline / RM40bn)`, where `pipeline` (`aiFdiPipeline`) is operating AI data-centre and semiconductor FDI in full plus half of what is being built (an offered pledge counts for nothing). Betas (ASSUMPTION): Inari 0.30, ViTrox 0.25, Unisem, MPI, Greatech and YTL Power 0.20, Frontken, Pentamaster, D&O 0.15, YTL Corporation 0.10. Costs follow volume, so profit rises by more than revenue; the lift is capped at 1.5× the RM40bn scale (Inari at most +45% revenue). Tested in `tests/ai-fdi-stocks.test.ts`. Stored state is unchanged; nothing in the save depends on it.

- **D-122 The fund may trade 200% of a stock's daily value per session (user request: the Malaysian allocation moved too slowly).** `MAX_ADV_SHARE` 0.25 → 2 (first 1, then raised again on request). Malaysian stocks trade about RM2.2bn a day in total, so even at 200% a rebalance to RM80bn+ of Malaysian equity takes weeks of sessions, not one. Price impact is unchanged (`0.1 × √(fund value traded today ÷ ADV)` is paid in the fill price and feeds persistent sentiment, D-058): buying twice a day's volume costs ~14% slippage per stock against ~5% at the old cap, and pushes the price up. The limit was raised, not removed: with no limit one rebalance would cost tens of percent in slippage and spike the KL index through the wealth effect. The 20% per-stock NAV cap, lot sizes and no leverage/shorting are unchanged. Test lot size in `market-orders.test.ts` rescaled.

- **D-123 Start-up stakes are billion-ringgit deals (user request: stakes under RM30m are too cheap; want JP Morgan-sized deals).** The start-up offer's base size (RM80m asset, RM12m sales, RM76m capital) is multiplied by `STARTUP_SCALE` = 100 in `enterpriseOffers`, so a 20% stake now costs about RM1.4-2.9bn (a 40% stake up to about RM6bn) instead of RM14-30m, which suits the RM100bn fund (D-120). The ownership range (10-40%), 1% entry fee, follow-on round, dilution and the 10%-of-SWF-NAV cap on private holdings are unchanged; the cap (about RM10bn) now binds after a few stakes. Rescue and takeover sizes were not changed. Test in `tests/deal-variety.test.ts`.

- **D-124 Boom mode has no fund volume limit (user request: place a RM50bn order in the first day or week of Bursa).** In Boom mode `advShareLimit` is unlimited (Realistic keeps 200% of a stock's daily value, D-122), so one rebalance can build RM50bn+ of Malaysian equity in a single session. Without a limit the square-root impact would reach tens of percent on a thin stock, so in Boom the price impact is capped at `BOOM_MAX_IMPACT` = 15% per fill (it also caps the persistent sentiment from the fill). The 20%-of-NAV per-stock cap (about RM20bn each), lot sizes, fees and no leverage or shorting still apply, so a single RM50bn order into one stock is still refused; a rebalance across the names is not. Fund panel wording follows the mode. Test: `tests/boom-fund-orders.test.ts`.

- **D-125 Budget and tax on one page (user request: compare spending and revenue side by side).** The Economy window's Budget and Taxation tabs now show the same three-column page: spending lines on the left (with total spending, annual balance and monthly balance), the slider, amounts and the explanatory notes for the selected line in the middle (notes below the slider, not in a column of their own), and the revenue and tax lines on the right (with total revenue). Selecting a spending line or a tax puts it in the middle; the Budget tab opens on a spending line and the Taxation tab on a tax. Both tabs and all test ids are kept; no rule changes. UI only: `BudgetTax` in `EconomyWindow.tsx`.

- **D-126 Construction & industry productivity programme, Boom mode only (user request: a cheap way to ease sectors running above capacity; a first +15% version could not fix a 160% overshoot).** New lever `buildProductivity` (0-100%, group "Industry & green transition", Boom campaigns only; hidden and inert in Realistic). At 100% it multiplies output per worker by 1.6 in property & construction, 1.5 in industry, 1.4 in tech, 1.3 in utilities, 1.2 in consumer and 1.1 in finance and health (`BUILD_PRODUCTIVITY`, ASSUMPTION), phasing in over 30-60 days like other levers, and costs `BUILD_PROGRAMME_COST` = RM30bn a year as a credit to firms (no purchases in the sector, so it adds no demand). It enters through `productivityBoost` beside AI productivity. Save schema 18 → 19: older saves gain the lever switched off. A/B headless run (Boom, seed 21, 8 months, no events, property and industry capacity cut to 65% to mimic an overheated economy): without the lever property 125%, industry 132%, CPI 111.0; lever at 50%: 108%, 114%, CPI 99.1, nominal GDP -1%; lever at 100%: 96%, 101%, CPI 90.5 (prices fall, spare capacity), nominal GDP -3%. So about 50% suits a 130-150% overshoot; 100% overshoots the cure. Tests: `tests/build-productivity.test.ts`.

- **D-127 Personal income tax opens at RM50bn (user request: RM15.7bn was too low; real individual income tax is roughly RM45-55bn).** `OPENING_PIT_ANNUAL` = RM50bn. "Other public receipts" falls by the difference from the old modelled household tax (about RM106bn → RM68bn a year), so total opening receipts still equal the official Budget 2027 estimate. To keep the opening economy unchanged, only the old modelled amount (about RM12bn) is charged to households' disposable income as before; the extra RM38bn (`incomeTaxUnmodelledDaily`) is received but not deducted at opening, grows with the wage bill and scales with the band-rate lever, and has no bracket creep, allowance or surcharge. A rate change therefore moves receipts and household burden by the full amount (the old lever moved only a quarter of it), while the progressive bands, allowance and top-band surcharge still act on the modelled part. Opening GDP, CPI and consumption match the previous run to within 0.5% (RM2.038tn against RM2.046tn at three months). Tests: `tests/income-tax.test.ts`; the official-revenue checks in `phase7-world` and `trade-fx-baseline` now use `OPENING_PIT_ANNUAL`. Corporate tax (higher than real) was not changed.

- **D-128 One Budget & Tax tab (user request: the two tabs showed the same page).** The Economy window's Budget and Taxation tabs are merged into a single "Budget & Tax" tab (`econ-tab-budget`) showing the D-125 three-column page; it opens on a spending line and a tax row switches the middle column. The `econ-tab-taxation` test id is gone; the e2e helper `openEconomyWindow(page, 'taxation')` opens the merged tab. UI only, no rule changes.

- **D-130 Boom offers keep arriving (user request: FDI pledges and export offers stop after about month two).** Three things dried up supply. (1) The weekly pledge hazard is `weeklyHazard × (attractiveness ÷ 50)² × 4`, and attractiveness runs from 5 to 100; with a high corporate tax or the wealth, capital-gains, top-band and transaction taxes it fell to the floor and the hazard to a few percent of normal. (2) An export template could hold one contract, so once a player signed each of the five, nothing more was ever offered, and buyers were only re-checked every 90 days. (3) Closed deals (completed, failed) were never pruned, so a long campaign filled the 150-deal room and every quarterly cohort stopped. In Boom mode only: the climate term in the hazard cannot go below `BOOM.fdiMinClimate` = 0.7 (so the weekly hazard is at least about half of the neutral Boom figure); a month with no new pledge forces one of a hash-chosen kind (`BOOM.fdiMaxGapDays` = 30, `flavourPick`, no RNG); export buyers are re-checked every `BOOM.exportOfferDays` = 30 days; a product can have up to `BOOM.exportSlots` = 6 contracts, each further one offered only after the one before it is signed and 40% larger per slot (template `…:cohort-x<n>`); completed and failed deals with no escrow or arrears are pruned like rejected ones. Realistic mode is unchanged. The attractiveness number shown in the Investment panel is unchanged: the floor applies only to arrivals. Test: `tests/offer-supply.test.ts` (fixed seed; pledges and export offers in months 6, 12 and 24, also under a hostile tax mix; it fails on the old rules).
- **D-131 Mining and processing ventures in the Deal Room (user request: become a minerals conglomerate).** Boom mode only. Four export-contract templates (`export:copper` RM15bn a year, `export:lithium` RM10bn, `export:tin` RM4bn, `export:rareearths` RM6bn, sizes ×0.75–1.25 by campaign seed) sell a mineral to a fictional buyer. They use the export-contract machinery (D-077, D-105) with these additions: the escrow is an 8% bond plus a 30% build-out (`BOOM.mineralBondShare`, `mineralCapexShare`); the build-out is paid from escrow over `BOOM.mineralBuildDays` = 120 days as demand for industry (45%) and construction (35%; the rest is imported equipment), and is not returned; output ramps linearly from 0 to 100% over the same days (`mineralRamp`, part of `deliveryShare`); when the build is finished the supplying sector (Utilities & resources, the `mining` product's sector) gains the capacity the extra exports need (`volume × 50% ÷ 365 ÷ 0.85`, as D-112); delivery is still capped by that sector's utilisation; and the state takes a 8% royalty on delivered value (`BOOM.mineralRoyalty`) as a policy levy, deducted from the sector's profit so it is a transfer, not new GDP. Revenue and GDP follow the spot price: contract volume is in units, extra exports are valued at spot, and the gap between a locked contract price and spot is sector income (D-105). Prices are FICTIONAL indices (`src/data/minerals.ts`, `mineralIndex`): copper is the engine's copper price; lithium = copper^1.6 × a 540-day cycle (±30%), tin = copper^0.5 × aluminium^0.6 × a 400-day cycle (±15%), rare earths = copper^0.4 × a 700-day cycle (±25%), cycle phases from the campaign seed. No new commodity, saved price or random number was added, so realistic mode and every existing golden result are unchanged. Not added: ore reserves that deplete, foreign ownership shares, environmental levies. Test: `tests/mineral-ventures.test.ts`.
- **D-132 Reserve-accumulation programme (user request: build reserves like China).** The Central bank tab has a new section 3. The player sets a monthly purchase (US$0.5–5bn in realistic mode, up to US$40bn in Boom, `BOOM.reserveMaxMonthlyUsd`), a target for total reserves (dollars plus gold at market, up to US$800bn), a share to put in gold (0–60%) and a sterilisation share. At each month close (after reserve income) BNM buys that much until the target is reached, then switches itself off. Funding (the source is BNM's own balance sheet, never the treasury or fund): the ringgit paid is `USD × FX × (1.002)` for dollars and `× 1.005` for gold; `sterilise × cost` is raised by selling BNM bills to banks, up to the existing bills cap (half of banks' reserves); the rest is newly created base money, recorded in `centralBank.moneyCreated` as a BNM liability. Books: bank deposits rise by the ringgit paid, bank reserves by the unsterilised part, bills by the sterilised part, so `reserves + bills + loans = deposits + capital` still holds; the central bank's equity (`reserveEquityChange`) is dollars + gold + float − bills − moneyCreated, so a purchase changes it by only the spread. Costs and side effects: (a) spread of 0.2% on dollars and 0.5% on gold; (b) bill interest at the OPR against a reserve yield of half the 10-year US yield, usually a loss that falls on the float and reduces remittances; (c) gold earns nothing and costs 0.2% a year of its value in storage; its price (`goldIndex`, a FICTIONAL deterministic index: 4% drift, two seed-phased cycles of 480 and 150 days, minus 2 points per point of US 10-year yield above 4%) swings the market value; (d) ringgit pressure like the FX desk, 0.003 per US$bn, scaled by `1 − 0.5 × sterilise` (full sterilisation halves it), which feeds the daily fixing and decays over 30 days; (e) the unsterilised money forms `reserveLiquidity`, which fades 15% a month and adds `0.08 × (it ÷ GDP)` to inflation and `0.1 × (it ÷ GDP)` to the log FX effect. The wealth score values gold at cost and dollars at the opening FX (as D-029), so the programme can never earn score; public net worth values gold at market. The US$116.4bn opening figure is BNM's usable foreign-currency component (15 Oct 2026); official total reserves also include gold, SDRs and the IMF position, so a number above that (such as US$130bn) in news is the wider measure. Save schema 19 → 20: older saves gain no gold and a switched-off programme. Test: `tests/reserve-programme.test.ts`.
- **D-129 Concession builds no longer stall at 99
- **D-129 Concession builds no longer stall at 99% (user bug report: the first private concession sat at 99% for months after its ETA).** A concession is funded from public escrow plus private capital sized at base cost, but each ringgit buys only 1 / property-price of work, so when construction prices were above 1 the funds ran out a little short of the full work and the project crawled until the 90-day overdue rule cancelled it. Now the contract is fixed-price: once the escrow and private cash are both empty, the contractor absorbs the remaining overrun (`overrun` in `dailyConcessions`), so the project completes and the existing escalation note shows spent above base cost. Ordinary treasury-funded projects were not affected (they pay the escalated price from the treasury). Test: `tests/deals.test.ts` (prices held at 1.35 still completes).

- **D-133 Fixes from reviewing PRs #52–#55 (user request: find bugs and inefficiency).** (1) Concession overrun (D-129): once the escrow and private capital are spent, the contractor's extra funding is now recorded on the deal (`overrunMinor`, shown in the completion log) and capped at `CONTRACTOR_OVERRUN_CAP` = 50% of base cost, so a fixed-price contractor no longer funds unlimited work and the build stalls beyond that. The money still comes from the same off-ledger private-capital source as the private pot (see D-105-style external prefunding), as before; the review's first reading, that it was an unfunded ledger hole, was wrong for this reason, and only the missing record and cap were real. (2) Mining royalty (D-131): it was posted to the treasury and subtracted from the sector's month-to-date profit after the day's profit and household income were already computed, so the sector's cash and dividends did not bear it. `mineralRoyaltyDaily(s, j)` now supplies it as a cost inside the daily sector profit (like the carbon tax and the business-side levies) and the same amount is posted to `policyLevy`; the treasury's receipt equals the sector's extra cost, and corporate tax falls with it. (3) Repeat export buyers (D-130): the offer round was the count of existing deals for the template, so pruning finished deals reset it and the same buyer and volume came back. `deals.exportRounds` now counts offers per template and persists (an absent counter starts from the old count, so older saves behave as before; no schema change). Not changed: the forced Boom FDI pledge ignores climate by design (D-130), and gold storage costs beyond reserve income are still absorbed by the `max(0, …)` clamp on BNM income. Tests: `tests/review-fixes.test.ts`.

- **D-134 Boom automatic rate rule no longer reads planned growth as overheating (user report: BNM on automatic kept raising the OPR with CPI at 99 and inflation −0.8%, and trust fell to 20).** In Boom the modelled output gap runs +30–40% (capital and FDI capacity growth outrun the productivity-and-labour potential), and the rule weighted it at 0.75, so it "wanted" 24–33% and the OPR climbed every meeting. In manual mode that gap from the rule also drained market trust (D-075). In Boom only, the gap term now counts up to ±5% and only in proportion to inflation's progress to the 2% target (zero at or below 0% inflation), and the rule target is clamped to the OPR limits (1.25–6%). Realistic mode is unchanged. Test: `tests/boom-opr-rule.test.ts` (it fails on the old rule, which asked for more than 6%). Trust in a campaign already below 80 recovers 25% of the gap at each automatic meeting.

- **D-135 UI tidy (user request).** The Resources window no longer has an "Oil & PETRONAS" tab: it only pointed to Money & debt, Fiscal control, where the petrol subsidy and PETRONAS dividend and capex already live, and links to it now open that tab. The ministry-plan "Starting budget" slider is in RMbn a month (step 0.05) instead of RMm; the order sent is unchanged.

- **D-136 Insolvency can end (review P0: a default was permanent, so a 5- or 10-year term was dead for the rest of its run).** `gov.insolvent` was set once and never cleared, and market access depends on it, so a government that later cleared its arrears, rebuilt a RM1.9tn surplus and an AAA rating still had no market access, −40 trust and a score capped at 30 for 105 months. Now each month close of an insolvent government counts closes with no arrears days and unpaid obligations ≤ RM1m (`gov.solventMonths`, optional; absent in older saves = 0, no schema change); any arrears reset it. After 6 such closes with a rating of BB or better, the government exits default: `insolvent` false, market access restored, +10 policy churn (the memory of default fades over a few months) and a news item. The 30-day insolvency trigger is unchanged. Test: `tests/insolvency-exit.test.ts`.
- **D-137 Current bills before arrears, and no arrears in the cash buffer (review P1: a short treasury spiralled).** Two formula faults in `dailyGovernment`. (1) Old arrears were added to the day's bill and every line got the same share of cash, so as arrears grew, today's wages, transfers and supplies were paid an ever smaller share (in a budget ×5 run arrears reached RM6.2tn). Now cash pays, in order, today's operating budgets, transfers, upkeep, emergency relief and subsidies; then arrears; then capex and the development programme (unpaid capex already stays as unbuilt work, so deferring it loses nothing). (2) Bridge financing sized its cash buffer on the whole bill including arrears (`0.25 × totalDue × 30 × bufferMonths`), borrowing about 7.5× the arrears per buffer month on top of the arrears themselves; the buffer now uses recurring dues only. Total cash paid each day is unchanged, so the drop in GDP when the treasury runs dry is the hard budget constraint, not a bug, and stays. Test: `tests/arrears-priority.test.ts` (both cases fail on the old rule).
- **D-138 Income approval is measured against the trend path (review P1: maximum taxes was the best realistic strategy over ten years, and deep austerity cost almost no approval).** The income satisfaction component was `62 + 600 × (real income per head ÷ opening − 1)`, clamped at 100, so about 6% cumulative real-income growth, reached in two or three years of ordinary growth, pinned it at 100 for every strategy and tax rises or transfer cuts stopped registering. In model 3 the denominator is now the opening level grown at trend productivity (`(1 + TREND.productivity)^(reports/12)`), the same path the wealth score already uses (D-057). Seed 2027, 10-year scores before → after: hands-off 61.8 → 60.8, balanced growth 60.6 → 59.8, investment-heavy 59.6 → 58.6, tax maximiser 63.9 → 58.4 (approval 78 → 54), maximum taxes 60.9 → 56.4, austerity 57.6 → 52.2. Two-year games lose about one score point and 6–7 approval points (seed 2027 hands-off approval 77 → 70; real income grows below trend early in a term), still above the 60 victory bar. Legacy models are unchanged. Test: `tests/income-approval.test.ts`.
- **D-139 The Boom investment drive follows after-tax returns (review P1: in Boom a 35% corporate tax tripled the treasury and cost almost nothing).** The flat `BOOM.capitalPush` (+12% a year of desired capital growth) swamped the only tax-sensitive term, `0.12 × (after-tax ROK − base)`, so over five years max taxes left real GDP at ×2.59 against ×2.66 and the score unchanged. The push is now multiplied by `((1 − sectorTax) ÷ (1 − BASE_TAX.corporate))^2`, capped at 1.3 (`BOOM.pushTaxElasticity`, `pushTaxCap`; ASSUMPTION): ×0.63 at 35%, ×1 at the opening 18%, ×1.3 at 0% (sector incentives and free-zone relief count through `sectorTax`). Five-year Boom real GDP, seed 2027: max taxes ×2.43, default ×2.66, zero corporate tax ×2.77. Not changed: in Boom the growth and wealth score components are already at 100, so the total score barely moves; that saturation is the sandbox's design (D-079). Realistic mode is unchanged. Test: `tests/boom-tax-push.test.ts` (fails on the old rule).
- **D-140 Boom growth and approval answer to policy (user request: in Boom every policy and tax rate must have a consequence; GDP should not grow ×2.6 automatically, and maximum taxes must hurt the economy and demand).** A scan of every tax, budget line, central-bank tool, trade and commodity setting and policy lever (Boom, 24 months, no events, infrastructure autopilot) found two faults. (1) The +28% a year Boom productivity growth was exogenous: it applied to every sector whatever the player did, so policy could only bend the level of demand, never the growth engine. Now half of it is embodied in new machines: each sector's gain is `28% × (0.5 + 0.5 × min(1.5, investment rate ÷ planned rate))` (`BOOM.embodiedShare` = 0.5, `embodiedCap` = 1.5; ASSUMPTION), where the planned rate is depreciation + trend capital growth + the ramped capital push, and wages pass through 1.15× the capital-weighted realised gain. Hands-off growth is unchanged (+0.6% GDP at two years) because hands-off investment runs at about the planned rate. A share of 0.6 made one month dip 1.04%, failing the D-094 smoothness bound, so 0.5 was kept. (2) Boom real income per head roughly doubles in two years, so the income approval component sat at 100 and taxes or cuts cost 0–4 approval points. Boom now measures it against the planned path `(1 + 2.3% + 28%)^years` on a log scale, `62 + 120 × ln(ratio)` (`BOOM.incomeApprovalSlope`), since the realistic slope (6 points per 1%) is too steep where incomes triple. Two-year effects, before → after (GDP %, approval points): corporate tax 35% −7.7 → −11.3, −1 → −5; all taxes at maximum −14.8 → −18.6, −2 → −13; OPR 6% −5.9 → −6.7, −3 → −5; reserve requirement 6% −7.8 → −9.6, −1 → −6; tariff 20% −8.3 → −8.5, −4 → −7; budgets halved −7.9 → −8.4, −6 → −9. Five-year GDP, seed 2027: hands-off ×2.71, all taxes max ×2.34, zero taxes ×2.97; hands-off approval at five years 80 → 68 (still above the 60 victory bar). Not changed: the Boom score's growth and wealth parts still saturate near 100, so totals stay near 90 for most strategies (D-079 sandbox); FDI incentive and green-lane levers act only through pledges the player approves, so a run with no approvals shows no effect. Unemployment in Boom stays near its natural rate because the labour force follows jobs (D-112), so weak policy shows up as a smaller workforce rather than higher joblessness. Test: `tests/boom-policy-consequences.test.ts` (fails on the old rule).
- **D-141 Scenario shocks are a real handicap (review P2: shock scenarios cost almost nothing and out-scored the balanced start).** Four causes, four fixes. (1) `weeklyEvents` skipped the random draw for an episode already running, so a scenario's opening event shifted every later random number: with events switched off, the Malaysian demand cycle at month 15 differed by 4 points between the balanced and recession starts, and seed noise swamped the shock. The draw now comes before the check; balanced campaigns change wherever a macro episode was running (all seeded outcomes move a little). (2) The export-slump and energy-shock scenarios used one ordinary episode; now `SCENARIO_SHOCK` runs the slowdown at magnitude 2 for 270 days and the oil spike at 1.5 for 150 days. (3) In national campaigns the OPR rule took `0.5 × ln(myDemand ÷ trend)` on top of 0.75 × the modelled output gap, counting the same slump twice: BNM cut 1.5 points for a 1% dip and the investment boom that followed outlasted the shock. The external-demand weight is 0.1 in model 3 (legacy 0.5). (4) The score is judged at the endpoint, and the shock allowance kept lowering the growth target after recovery (the D-051 limitation). The allowance now fades `exp(−days since the episode ended ÷ 180)`, and in model 3 growth is the mean of endpoint growth and term-average growth annualised to the midpoint, which equal each other on a steady path. Seed 2027, no random events, cumulative real GDP vs balanced and score (balanced 59.3): recession −0.96% → −1.00%, 65.3 → 57.7; export slump +0.36% → −0.64%, 57.0 → 59.0; energy shock −0.16% → −0.67%, 57.5 → 58.8. Across six seeds with events, the export slump still averages +0.6 points over balanced, within seed noise. `tests/campaign.test.ts` "counter-cyclical" now asks that stimulus not raise unemployment by more than 0.01 point: its rule fires only above 4.5% unemployment, which these recession runs barely reach, and the average effect was −0.006 point before and +0.004 after, so the old strict `< 0` passed on seed noise. Tests: `tests/scenario-shocks.test.ts` (fails on the old rules).
- **D-142 An out-of-range OPR target is clamped (review P2).** `cbPolicy` rejected a target outside 1.25–6% while tax rates outside their bounds are clamped (`queueTax`). The target is now rounded to the 25bp step and clamped to `OPR_MIN`/`OPR_MAX`; a non-finite target is still refused, and the reserve-requirement and remittance bounds still reject. Test: `tests/central-bank.test.ts`.
- **D-143 The monthly report compares output per day (review P2).** `explainMonth` compared raw monthly sums ("partly calendar length"), so every January → February note read as a ~9% fall in real output and every 30/31-day step as ±3%. It now compares real output per day, and the biggest sector mover's value-added change is shown per 30 days. The Monthly GDP history window, the year review and the GDP explanation already annualised each month by its days and are unchanged. Test: `tests/monthly-note-days.test.ts` (fails on the old note: 9.1%).
- **D-144 Household liquid savings track income (review P2: savings grew without limit, RM1.06tn → RM2.4tn in ten years, RM13.9tn in Boom).** Every ringgit households did not spend stayed in `households.savings`, which only caps spending and never bound, so the stock rose from 0.87 to 1.48 years of disposable income in ten years. In model 3 two rules now apply. Only `liquidSavingShare` = 35% of positive saving stays liquid; the rest is treated as EPF and other illiquid saving that leaves the spending buffer (ASSUMPTION; about the share that keeps the ratio flat at trend income growth). And `savingsDrawdown` = 5% a year of the gap between savings and the opening savings-to-income ratio × permanent income is added to desired spending (negative below it), a small symmetric wealth effect. Ten-year hands-off (seed 2027): ratio 0.87 → 0.84 (was 1.48), savings RM1.37tn (was RM2.4tn). In Boom, where incomes multiply, the ratio drifts down to about 0.5. Savings still earn no interest; linking them to bank deposits would change the bank identity and is not done. Legacy campaigns are unchanged. Test: `tests/household-savings.test.ts` (fails on the old rule: ratio ×1.42 in five years).
- **D-145 Idle treasury surplus is put to work; the Boom ringgit is unchanged (review P2: the Boom treasury reached RM9.5tn and the ringgit 2.05 per US$).** The month-close sweep (D-101) acted only above RM60tn, so a surplus sat as zero-yield cash while the government still paid interest on its bonds (realistic maximum taxes: RM1.44tn of cash against RM527bn of debt after ten years; Boom: RM10.7tn against RM583bn). Now cash above 12 months of that month's outlays (`SURPLUS_CASH_MONTHS`) first buys back debt, then moves to the sovereign fund, with a news item; the cash-buffer rule and the RM60tn ceiling are unchanged, and the player can still withdraw from the fund. Ten-year results (seed 2027): realistic hands-off unchanged (its cash never exceeds a year of outlays); maximum taxes ends with RM513bn of cash, no debt and a RM559bn fund; Boom ends with RM497bn of cash, no debt and a RM9.8tn fund. Scores and the ringgit path are unchanged. The Boom ringgit's rise is the intended Balassa–Samuelson catch-up (D-079, `BOOM.fxProductivityElasticity` = 0.35 on real GDP growth). A version keyed to output per worker was tried and rejected: Boom growth is mostly productivity, so it strengthened the ringgit further (1.45 per US$ after ten years). Since D-140 it already moves with policy: ten-year Boom at maximum taxes ends at 2.37 against 2.02. Test: `tests/review-round-2.test.ts`.


- **D-146 Reactive news, public figures and group polls (user request: make the game feel alive rather than static).** New module `src/engine/reactions.ts`, display only. (1) **Reactions.** Each Monday, after the weekly economy step, it compares a snapshot of policy and conditions with last Monday's: taxes in force, announced levers (minimum wage, worker levy and freeze, cash aid, subsidy targeting, top-earner and wealth taxes, carbon tax, hub regimes, the productivity programme), the OPR, the operating budget (±3%), whole credit-rating notches and newly congested Boom networks. It also reports the worst sector above 115% utilisation (construction gets a "Contractors fully booked" story naming the largest FDI build still under way, with the unserved share and price rise) and a house-price move of 6% or more over 13 weeks. Each month close adds inflation above 4% or below −0.5%, a 0.3-point rise in unemployment or a rate below 2.5%, a 3% ringgit move, an 8% Bursa move, a 4-point approval drop and approval below 40 ("Protests in KL"). Every story quotes two or three of seven **fictional** public figures (`src/data/voices.ts`: a union leader, an opposition spokesman, an employers' council, a builders' association, a think-tank economist, a consumer group and a foreign fund strategist). No real person, union, party or fund is named, and every story says so. Condition stories have cooldowns (42 days for overheating per sector, 60 for housing, 90 for monthly ones) and each pass publishes at most three. (2) **No randomness.** Quote variants are picked by a djb2 hash of the day, topic and voice, so the rng sequence and every economic result are unchanged (test: identical indicators, government, sectors, market and rng with and without the module). (3) **Group polls.** B40, M40, T20, business and foreign investors each weigh the six satisfaction components differently and add points for the policies that touch them, measured against the opening settings (`groupPolls`; weights in `docs/economy-model.md`). They are recorded at each month close for the change shown in the UI. **Approval and the score still come only from the satisfaction formula:** the polls explain it by group and do not feed back. (4) **UI:** a Public mood tab in the Population window (polls with their biggest drivers, latest quotes) and a link to it from the approval explanation; ticker items that carry a quote show 💬. Save schema 20 → 21: older saves gain an empty reaction state whose opening snapshot is the settings at load, so nothing already decided is reported. Test: `tests/reactions.test.ts`.
- **D-147 First-run quick tour and one dialog shell (UX review P0/P1).** (1) `src/components/Modal.tsx` is the single shell for the New game, Help, confirmation and year-review dialogs: Esc closes only the topmost dialog and stops there (so the panel behind stays open), Tab is trapped inside, focus lands on the dialog itself rather than its first button (so Space cannot press a button the player did not choose, which would break "shortcuts cannot resume the clock inside dialogs"), and returns to the opener on close. New game closes on Esc only once a campaign is under way. (2) `src/components/hud/Coach.tsx` is a six-step, non-blocking tour (no dimming, no input trap; Space and the speed keys still work) shown on the first campaign on a device and stored as `coachSeen` in the play preferences; Esc or Skip ends it, Help replays it. It hides while a confirmation, Help or New game dialog is open. Dev/Playwright tabs skip it unless `sessionStorage.klCoachTest` is set. It never changes the clock, speeds or any simulation state. Test: `e2e/onboarding-dialogs.spec.ts`.
- **D-148 Alert toasts persist (UX review P0).** Economic alert toasts (`source: 'alert'`) no longer auto-dismiss: they stay until the player clicks × or Investigate, which opens the explanation panel (`investigateAlert`, shared with Alerts & settings). Other toasts still fade (4.2 s; errors 8 s), and every toast shows a tone icon as well as colour. Alerts never pause the clock by themselves; that stays the "Pause on a new critical economic alert" preference. Display only; no simulation state changes. Test: `e2e/alert-toasts.spec.ts`.
- **D-149 Review fixes after the PR 56–65 audit.** (1) The ministry-plan review dialog multiplied the monthly figure by 1e6 instead of 1e9 for the "current-year nominal commitment" (shown 1,000× too small since D-135); the Starting budget slider now also stops at the engine's RM50bn/month limit. (2) Reaction stories start their cooldown only when published: the three-per-pass cap, or a story with no usable quote, used to spend the cooldown of overheating, housing, rating and the monthly stories without showing them (D-146). (3) `validateReactions` now checks every field the reaction engine and the Public mood panel read (snapshots, quote voice and stance, polls, cooldowns), so a corrupt save is refused at load instead of throwing every Monday. (4) Map site labels are built with `textContent`, not `innerHTML`. No economic result changes. Tests: `tests/reactions.test.ts` (both new cases fail on the old code), `e2e/policy-controls.spec.ts`.
