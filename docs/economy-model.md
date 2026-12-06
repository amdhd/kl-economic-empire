# Economy model

All parameters live in `src/data/economic-baseline.ts` and `src/engine/*.ts`. Fictional calibration aimed at
internal plausibility (≈ RM 300 bn GDP, 1.75 m workforce incl. commuters, 3.6 % unemployment, 2 % inflation).

## Units
Ledger balances: integer sen/cents. Flows: MYR per day (accumulated monthly). Rates: decimals. Indices: 1 = base.
CPI: 100 = start. FX: MYR per USD.

## Calibration (`calibration.ts`)
- 7 KL sectors *j* (finance, property & construction, utilities & energy, telecom & tech, consumer/retail/tourism,
  healthcare & public services, industrial & materials). Input–output matrix `A[i][j]`, import share `m_j`.
- Value-added ratio `v_j = 1 − Σ_i A_ij − m_j`; base gross output `Y0_j = VA_j / 365 / v_j`.
- Final demand `f0 = (I − A)·Y0`. Household, government and investment components come from the behavioural
  rules at baseline; **exports are the residual** `X0 = f0 − C0 − G0 − I0` (test asserts all > 0).

## Daily step (`economy.ts`, order: external → government → households/sectors → companies)
1. **Households:** wages `Σ L_j·w0_j·W`; disposable `YD = wages + transfers + distributed profits − surcharge − interest − amortisation`.
   Permanent income `P += 0.012(YD − P)`; desired spending `C* = MPC·(0.5·YD + 0.5·P) + equityWealthSpend`.
   Funded spending `C = min(max(0, C*), max(0, YD + savings))`; fuel costs reallocate this envelope (see D-051 below).
   Model 3 (D-144): `C*` adds `5%/yr × (savings − s0 × P × 365)`, where `s0` is the opening savings-to-income ratio (0.87), and
   only 35% of positive saving `YD − C` stays in liquid `savings` (the rest goes to EPF and other illiquid assets, not modelled);
   a drawdown comes fully out of `savings`. The ratio then stays near 0.85 over ten years (it rose to 1.48 before).
   New household credit is spent 35 % on property, 65 % on consumer goods.
2. **Demand:** consumption by basket share; consumer-sector spending net of the consumption levy; government
   purchases by budget line; investment by `INVESTMENT_GOODS`; exports `X0_j × index_j`, where the index mixes
   Malaysia demand, global demand, tourism (× levy elasticity 1.5, × completed tourism projects) and the tech cycle,
   each scaled by relative-price competitiveness `(p_j / (FX·P_US))^−ε`.
3. **Production:** `Y = (I − A)⁻¹ f_real`, capped by capital capacity `cap_j·(1+infra_j)` and labour capacity
   `L_j·prod_j·1.08`. Utilisation `= demand / capacity`.
4. **Accounts:** `VA_j = p_j Y_j − Σ_i A_ij p_i Y_j − m_j P^imp_j Y_j`; profit `= VA − wages − δK − interest − property levy`.
   **Nominal GDP = Σ VA + consumption levy**; real GDP = `Σ v_j Y_j` + levy at base rate (double deflation).
   Share trading, bond issuance, SWF valuation and transfers never enter GDP (tested).
5. **Prices:** each sector moves 2.5 %/day toward a cost target
   `Σ_i A_ij p_i + m_j P^imp_j + v_j (ls_j·W/prod_j + (1−ls_j)·markup(util)·CPI)`; import prices = FX × (foreign
   goods, oil). Rent index tracks property prices × housing factor × utilisation × property-levy pass-through.
   CPI = basket-weighted prices (consumer goods incl. levy, rent for property).

## Weekly
Employment moves 12 % toward `demand / labour productivity`, bounded by 98.5 % of the workforce. Seeded events spawn.

## Monthly close (`scheduler.ts` → companies → fund → government → bank → economy)
- **Government:** corporate tax `= rate × Σ max(0, sector profit)`; property levy `= rate × 0.5 × property gross output`;
  interest on debt; amortisation debt/120 refinanced to the cash-buffer target, within the debt/GDP cap.
  Yield `= MGS10 + 0.004 + 0.08·max(0, D/Y − 0.35) + 0.25·max(0, deficit − 0.03) + 0.02·arrearsFlag`. Rating and market access follow.
  Service quality → target `0.62·(real health+services+safety spend / base)^0.6 + project boosts`, 25 %/month.
- **Budget identity** (tested every month, exact to the sen):
  `ΔTreasury = taxes + grant + borrowing + SWF transfers in − opex − capex − interest − principal − emergency − SWF injections`.
- **Bank** (identity `reserves + loans = deposits + capital`, tested): NPL `= 0.0012 + 0.015·(u − 0.035) + …`; lending rate
  `= OPR + 2 % + event spread + 1.5·ΔNPL + capital stress`; supply `= min(capital/10 % − loans, 3 % of loans) × willingness`.
- **Investment:** desired capital growth `g = 3.5 % + 0.12·(after-tax ROK − base) − 0.6·Δlending rate + 0.12·(util − 85 %) + confidence`,
  partial adjustment 30 %/month, external finance rationed by bank supply. New capacity matures after **6 months**.
- **Wages:** `ΔW/W = (E[π] + 1.5 % + 0.6·(3.5 % − u)) / 12`; expectations `0.82E + 0.10π + 0.08·2 %`.
- **MPC:** gradually approaches a target within 0.835–0.875; unemployment acts through confidence rather than a second direct penalty. See D-051 below for equations.
- **Approval:** 35 %/month toward satisfaction = 25 % employment + 25 % real income + 15 % affordability + 15 % services
  + 10 % trust + 10 % stability. Trust falls with tax rises, cuts to services/transfers, arrears, downgrades.
  Real income scores `62 + 600·(real disposable per head ÷ (opening × (1 + trend productivity)^years) − 1)`; model 3
  measures against that trend path (D-138), earlier models against the opening level. `tests/income-approval.test.ts`.

## Companies & market (`companies.ts`, `stock-market.ts`)
Revenue/day `= rev0/365 × shock × (kl·KLsector + my·MYdemand + global·driver × FX)`; costs split labour/energy/other
with 35 % fixed. Taxes: KL rate on the KL share of profit, 24 % (MY) / 21 % (US) on the rest. Quarterly dividends ≤ 50 % of cash.
Fundamental value `= EPS_fwd × base P/E × ((r0+5 %)/(r+5 %))^(1.5·duration) × e^{0.6(risk−0.5)} × e^{sentiment}`.
Hourly (open sessions only): `Δln P = 0.012·ln(FV/P) + market + sector + idiosyncratic shocks`, clipped ±6 %.

## Causal chains (each covered by `tests/economic-invariants.test.ts`)
- Corporate tax 18 % → 25 %: receipts ↑ from the effective month, after-tax profit and investment ↓ with a lag, KL-exposed
  company earnings ↓, US company earnings essentially unchanged.
- Infrastructure: capex immediately (priced at the construction index), productivity only after completion,
  saturating per sector; 3 %/yr upkeep afterwards; only 60 % of capex counts as public assets.
- Oil shock: CPI ↑, real disposable income ↓.
- AI boom: US semiconductor revenue ↑ ≫ Malaysian retail.
- More public-service spending: service quality ↑ over months, at a fiscal cost.

## Phase 4 acceptance audit

The existing seven-sector model supplies Phase 4's six-sector minimum. The audit keeps its coefficients and RNG
draw order. `tests/economic-invariants.test.ts` additionally checks finite, nonnegative IO coefficients, positive
value-added shares and recovery of baseline gross output from final demand through `(I − A)⁻¹`.

- **Tax timing:** a January proposal effective 1 February leaves January company accounts, corporate collections
  and February investment plans unchanged. February earnings close at the new rate on 1 March; lower after-tax
  returns reduce the new plans then. Capacity additions enter a six-slot pipeline, so the first different capacity
  matures on 1 September. Plans and demand can change earlier; physical capacity cannot.
- **Infrastructure timing:** commissioning records a commitment. Payments start at the next daily settlement and
  buy 70% construction, 20% industrial and 10% technology output. IO links propagate demand to suppliers (including
  utilities) during the build. Treasury costs occur before any completed-project productivity boost. Real work
  accrues as `paid / constructionPrice`; completion unlocks benefits. Funding shortfalls can delay completion.
- **GDP separation:** the baseline's sector value added also equals final demand less imported intermediate
  inputs, rather than gross output. The trade test verifies actual filled buys and sells before comparing nominal
  GDP, real GDP, sector value added and corporate tax with the same-seed hands-off case.

### Policy and project estimates

`policy-preview.ts` reads state without postings or RNG draws. Estimates are changes in MYR per average month,
`D = 365/12`, with prices, current demand and the last closed corporate-profit base held fixed:

- Corporate: `(proposedRate − currentRate) × Σ max(0, lastMonthProfit_j) × D / daysInClosedMonth`.
- Property: rate change × `0.5 × currentPropertyOutput × currentPropertyPrice × D`.
- Household: rate change × current daily wages × surcharge base share × `D`.
- Consumption: let `B` be the resident consumer spending envelope (including new credit), `V` the model's current
  tax-exclusive visitor purchases. Daily levy at rate `t` is `B × t/(1+t) + V × t`; forecast the difference × `D`.
  The household plan uses funded transfers at the configured budget for this estimate, not a prediction of future
  financing constraints. Behavioral changes to income, tourism, investment and prices remain uncertain.

These bases work after tax regime changes and zero-rate months. Project quotes multiply base cost, scheduled
disbursements and annual upkeep by today's construction price index; ongoing monthly disbursement estimates are
capped by remaining real work. Future inflation and funding can change actual cost and timing. Settlement rules
and save schema are unchanged. `tests/policy-preview.test.ts` checks the forecast equations and zero-rate/short-month
cases; `e2e/phase4.spec.ts` exercises the forecasts, effective dates, reports and project payments in the browser.

Audit coverage: households, wages, CPI and bank credit already feed daily production and monthly reporting;
property/corporate taxes, operating budgets and effective-date controls are already present. Optional district
overlays and the score calibration issues in `game-balance.md` remain outside this acceptance pass (D-P4-01).

Validation (2026-10-31): strict production build, 93 unit/invariant/campaign tests, all 17 Playwright browser tests
and ESLint pass. Browser tests run on isolated port 5174, with Phase 4 tabs disabling player saves.

## Phase 5 — external economy, financial shocks and fiscal stress

The seven resident sectors remain linked to separate Malaysia, US/global and industry drivers. All values and
events below are fictional simulations. This phase retains the existing calibrated coefficients and adds the
event/fiscal corrections described here. No new saved state fields are introduced; saves remain schema 3.

### External demand, currency and company exposure

`external.ts` draws only from `s.rng`. Daily log cycles follow `cycle = persistence × cycle + sd × clippedNormal`.
Demand is `exp(annualTrend × days/365 + cycle) × activeEventModifier`. Annual real trends are 4.2% Malaysia,
3% global, 2.2% US, 6% technology and 4.5% tourism; US prices trend at 2.5%. Industry drivers combine these
states (e.g. semiconductors use `techCycle^1.4`, software uses technology plus trend, industrial uses global demand).
OPR and Fed rules meet on alternate month boundaries; only OPR has the documented small KL feedback.

FX, quoted MYR per USD, is clamped to 3.2–6.5:

`FX = baseFX × exp(fxCycle − 1.5 × relativeRateChange − 0.05 × (oil−1) − 0.08 × (riskAppetite−0.5)) × eventFX`.

Imports use FX times foreign goods/energy prices. Depreciation raises imported costs, propagates through input
prices and CPI, and can lower real household income while improving export price competitiveness. FX revalues
USD fund cash and shares in MYR; it never changes USD quote prices or share units by accounting alone.

Featured-company revenue is weighted by KL/rest-of-Malaysia/global exposure. MY issuers translate global USD
activity into MYR; US issuers translate their small local exposure into USD. KL activity uses sector output and
prices; rest-of-Malaysia prices use KL CPI as a reduced-form proxy. Global earnings use the corresponding external
industry driver and US price index. These are exposure-based earnings estimates, not separately consolidated
geographical cash ledgers. KL tax applies only to the KL share of positive pretax profit; other profits retain
exogenous MY/US tax rates. Exposure weights, earnings, benchmarks and sentiment feed the existing fundamental
valuation and correlated price-discovery model documented below. Company detail now shows model value, the
listing-market benchmark and rate sensitivity; the economy view includes US demand and both rate benchmarks.

### Event lifecycle and propagation

An event is effective on `startDay <= settledDay < endDay`. Macro strength is
`k = clamp((settledDay − startDay + 1)/7, 0, 1) × magnitude`. Multiplicative modifiers use `modifier^k`;
additive modifiers use `modifier × k`. Company beats/warnings retain 6%/day adjustment toward revenue targets
and 5%/day sentiment adjustment, without an extra macro ramp. Future or expired events cannot affect accrual.

All daily agents, including companies, settle the final valid day before expiry. Monthly banking uses that
same settled day's modifiers. A shock spawned at a Monday/month-start boundary affects the new period; it
cannot change the previous month's credit decision. Conversely, a crunch ending on 1 February still informs
January's closing bank decision. Lending rates and new-credit plans update monthly, so those consequences may
persist through the following month. Direct macro modifiers stop at expiry; price adjustment, company sentiment,
investment pipelines and household income retain their own lags. There is no blanket multi-week shock fade.

Opening recession events use the same registration, news and bounded 200-event history as weekly events,
without drawing additional randomness. Live and historical cards show cause, modelled secondary effects,
strength, active/ended status and the last active date (the exclusive end minus one day).

### Credit constraints and fiscal failure

The bank remains a reduced-form aggregate: new loans create matching deposits, repayments destroy both,
defaults reduce loans and capital, and bank earnings/distributions move value between deposits and capital.
Credit supply is capped by capital headroom at a 10% capital ratio and 3% of outstanding loans, scaled by
willingness. Credit crunches reduce willingness and raise spreads; defaults and low capital amplify the effect.
Investment and household credit compete for supply, so stronger credit cannot create unrecorded firm cash.
The bank identity is checked under stress as well as ordinary campaigns.

Daily treasury financing continues to respect market access and debt/GDP limits. Opex, transfers, capex and
emergency work share available funds. **Operating arrears = operating/maintenance/transfer amounts due + old
arrears − actual operating/transfer postings** (floored at zero). Unbuilt project work stays in the project's
remaining real work; unpaid emergency work stays in `pendingEmergency`. Neither shortfall is also recorded as
opex arrears. Otherwise funding recovery would pay the same obligation twice. Unpaid month-end interest still
enters arrears. Historical saved arrears remain payable; the engine does not invent a retroactive breakdown.

Debt interest accrues daily at the debt stock's average coupon. New issuance uses the current MGS benchmark plus
the fiscal premium, changing the average coupon by issue size. Debt principal is a liability, not revenue.
At monthly close, at least 30 consecutive arrears days plus no market access triggers insolvency, lowers trust
and caps the score at 30. A funded recovery before that condition does not automatically fail the campaign.
**Payment priority (D-137).** Each day the treasury first bridge-borrows any shortfall (when it has market access),
with a cash buffer of `cashBufferMonths × 0.25 × 30` days of *recurring* dues (old arrears excluded). If cash is still
short it pays in order: (1) operating budgets, transfers, upkeep, emergency relief and price subsidies; (2) arrears;
(3) project and infrastructure capex and the development programme. Each tier gets `min(1, cash left ÷ tier due)`.
Unpaid tier-1 operating bills and transfers become arrears; unpaid capex stays as unbuilt work. The returned
`paidFraction` (used by government supply contracts) is the tier-1 share. `tests/arrears-priority.test.ts`.
Insolvency is not permanent (D-136): after `INSOLVENCY_EXIT_MONTHS` = 6 consecutive month closes with no arrears days
and unpaid obligations below RM1m, and a credit rating of at least BB (`INSOLVENCY_EXIT_RATING` = 4), the government
exits default, market access returns, the trust penalty and score cap lift, and policy churn rises by 10 (fading as usual).
Without market access only a cash surplus clears arrears, so the exit needs real consolidation. `tests/insolvency-exit.test.ts`.

`tests/phase5-external.test.ts` covers AI versus unrelated sectors, all-issuer tax exposure, filled USD positions
under FX revaluation, FX/import inflation, rate-sensitive model values and prices, KL/US separation, shock
boundaries, save/load replay, constrained credit, bank identity, arrears recovery, coupons, fiscal risk and
insolvency/approval. The existing 12-seed adaptive and 20-seed recession campaign comparisons remain required.
`e2e/phase5.spec.ts` covers recession selection, readable live/retained shocks, expiry, banking reports and MY/US
valuation benchmarks, in isolated tabs with player saves disabled.

Validation (2026-10-31): strict production build, ESLint, 108 unit/invariant/campaign tests and the full 19-test
Playwright suite pass. The final Phase 5 UI additions also pass their two targeted browser tests. Event history
and valuation details were visually inspected in an isolated no-save browser tab.

## Phase 6 — campaign scoring and term report

Scoring stays 30% growth, 30% public wealth, 25% satisfaction and 15% stability. The victory gate remains 75
points, approval ≥60 and solvency. Insolvency caps the total at 30; unemployment >12% or approval <25 caps it at
40. The same pure calculation drives the live HUD/objectives preview and the final result. Historical monthly
scores in existing saves keep their prior calibration; newly calculated scores use these rules. No saved fields
change, so schema 3 and the existing migrations remain supported.

### Growth and external conditions

For the last up to three closed months, `realRunRate = Σ realGDP × 365 / Σ calendarDays` (including leap years).
Annualised growth since opening is `(realRunRate / openingRealRunRate)^(1 / max(closedMonths/12, 0.25)) − 1`.
This fixes month-length bias from multiplying every month by 12. Growth points remain
`clamp(50 + 1000 × (growth − benchmark) − 400 × (unemployment − openingUnemployment), 0, 100)`.

The benchmark is 3.5% plus a bounded external-condition estimate. For each retained macro event, define:

`pressure = .35 ln(MY-demand modifier) + .25 ln(global-demand modifier) + .15 ln(tourism modifier)
          + .05 ln(technology modifier) + .10 ln(credit-willingness modifier) − .10 ln(oil modifier)`.

Missing modifiers are 1. Sum `pressure × magnitude × rampStrength` over **elapsed** overlapping KL days, using
the existing seven-day ramp, then divide by elapsed campaign days and multiply by .25. Clamp the resulting
benchmark adjustment to ±0.01 (one annual percentage point). Future event duration has no effect until elapsed.
Company-specific events, FX, stock returns and player commands do not enter the adjustment. Tailwinds raise
the target and headwinds lower it. This can change at most 10 growth-component points (3 total points) relative
to the unadjusted benchmark. It only partly cushions external shocks; it is not a replayed counterfactual economy.
It uses the bounded 200-event retained history, and cannot recover events missing from legacy saves. Persistent
second-order damage and shocks without a weighted modifier are not fully compensated.

### Sustainable real public wealth

`realWealthChange = (treasury + fundNAV + publicAssets − debt − arrears) / (CPI/100) − openingNetWealth`.
`rawWealthPoints = clamp(50 + 400 × realWealthChange / openingNominalGDP, 0, 100)`.

Compute `credit = clamp(min(latestRealDisposableIncome/openingIncome, realRunRate/openingRealRunRate,
serviceQuality/openingServiceQuality), 0, 1)`. If raw points exceed 50, award `50 + (raw−50) × credit`; otherwise
keep raw points. Before the first monthly report, income and output use their opening levels. This reduces extra
wealth credit from taxes or austerity when living standards or services erode, without hiding actual collected
cash or changing its ledger. A genuine wealth loss retains its full score penalty. Satisfaction and stability
retain their existing rules; debt proceeds, fund transfers and inflation are not new real public wealth.

### End report and saves

The report compares campaign-creation balances with the latest/final state, not January's closing accounts.
Monthly real GDP comparisons and charts use actual calendar days. Fiscal totals sum closed monthly flows plus
current postings in integer minor units before display. Taxes/grants, operating/capital/emergency outlays,
interest, bond proceeds, principal and fund contributions are shown separately. Fiscal balance excludes financing.
Fund gain = final NAV − opening NAV − net treasury transfers; its percentage divides by opening NAV. This simple
measure includes FX/dividends/costs and is not a time-weighted return.

Score explanations, output/finance/fund charts, full retained policy/event disclosures and a link to monthly
accounts remain inspectable after completion. The last tick pauses exactly at 1 Jan 2029 08:00 MYT and zeros
fractional display time; further commands/ticks do nothing. The current net worth is refreshed at that boundary.
The end autosave restores paused and opens the Presidency Report. Legacy completed saves have any fractional
display overshoot clamped to zero, without economic accrual. Save validation rejects invalid speed/clock bounds,
RNG words, missing histories/securities, nonpositive CPI/capacity/productivity and malformed investment pipelines.

`tests/phase6-campaign.test.ts` covers calendar invariance, elapsed/capped shock adjustment, inflation/wealth,
sustainability, failure caps, opening accounts, transfer exclusion, final-boundary idempotence, multi-seed save
replay and corrupt saves. Shared scripts in `tools/campaigns.ts` drive both campaign regression tests and the
`npm run balance` CLI. These tools never add player controls or consume randomness outside `s.rng`.

Phase 6 validation: strict build, ESLint, 131 unit/invariant/campaign tests and 21 browser tests pass. The balance
pass uses 12 calibration seeds plus 12 separate validation seeds. `docs/performance.md` records the real 3× and
engine timings, including hosted-map stalls. `docs/playtesting.md` explicitly leaves human difficulty validation
open. Production bundles contain neither `__klDev` nor `runHours`.

## Stock market (Phase 2)

Implemented in `src/engine/stock-market.ts`, `src/engine/market-calendar.ts` and `src/engine/market-view.ts`.

### Exchanges and sessions

| Exchange | Currency | Local time | Continuous sessions | Economic ticks (whole hours) |
|---|---|---|---|---|
| `MY` Bursa Malaysia | MYR | MYT, UTC+8 (no DST) | 09:00–12:30, 14:30–17:00 | 09, 10, 11, 12, 15, 16 |
| `US` NYSE/Nasdaq | USD | America/New_York (EST −5 / EDT −4) | 09:30–16:00 | 10, 11, 12, 13, 14, 15 |

- Weekends are closed. NYSE holidays are computed by rule (incl. Good Friday and observed dates). Bursa fixed holidays
  are exact; its lunar holidays are a documented approximation.
- US DST runs from the 2nd Sunday of March to the 1st Sunday of November, so the US open is 22:30 MYT in winter and
  21:30 MYT in summer.
- Prices move only on hourly ticks while that exchange is open. A closed market shows its last price.

### Price discovery (hourly, open market only)

For each security `i` on exchange `x`:

```
EPS_i       = max((0.5·TTM_NI + 0.5·4·last-3-month NI) / shares, 0.15·|baseline EPS|)
rateMult    = ((r0 + ERP) / (r + ERP)) ^ (1.5·rateSensitivity)    r = MGS10 (MY) or UST10 (US), ERP = 5%
riskMult    = exp(0.6·(riskAppetite − 0.5))
Fundamental = EPS · basePE · rateMult · riskMult · exp(sentiment)

r_t = clamp( 0.012·ln(Fundamental / P) + σ_mkt,x/√1512 · β_i · z_mkt + 0.10/√1512 · z_driver + 0.8·σ_i/√1512 · z_i , ±6% )
P_t+1 = roundTick(P_t · e^{r_t})
```

- σ_mkt = 11% (MY) / 15% (US) annualised. The market shock is scaled by `0.6 + 0.8·(1 − riskAppetite)`.
  β = 0.7 + 0.4·min(σ_i/0.25, 2). One sector shock per global driver per tick. All normals are clipped and drawn from `s.rng`.
- The pull-to-fundamental half-life is about 9.5 trading days. KL corporate tax reaches prices only through
  after-tax earnings (KL-exposed share only).
- Tick sizes: US $0.01. Bursa RM0.005 (< RM1), RM0.01 (< RM10), RM0.02 (< RM100), RM0.10 otherwise.
- Volume (traded value) = market cap × turnover (0.15%/day MY, 0.6%/day US), split over 6 ticks and raised by large moves.

### Bars, indices and history

- Hourly bars are appended on each open tick (retention 120). A daily OHLCV bar is finalised once the session has
  closed (retention 800). Bar `t` is the epoch hour (hourly) or the exchange-local day number `Date.UTC(y,m,d)/864e5`
  (daily).
- **KL Economic Stock Index** and **US Game Index** are market-cap weighted over the 20 featured names of each exchange,
  with a divisor set so both start at 1000. They are fictional and are not the FTSE Bursa Malaysia KLCI or the S&P 500.
- Pre-game history: see D-P2-04 (180 trading-date sessions, hourly Brownian bridge for the last 10, last close =
  opening price).

### Display metrics (read-only, `market-view.ts`)

| Metric | Definition |
|---|---|
| Day % | price / previous session close − 1 |
| 1M % | price / close 21 sessions ago − 1 |
| P/E | price / (TTM net income / shares). "n/m" if earnings ≤ 0 |
| Yield | TTM declared dividends per share / price |
| Market cap (MYR) | price × shares × MYR/USD for US names |

### FX

`MYR per USD` is an external, fictional, mean-reverting rate (see `external.ts`). It is fixed daily into `s.daily[].fx`.
The SWF pays a 0.25% conversion spread. FX changes the MYR value of US holdings but never their share quantities.

Tests: `tests/market-calendar.test.ts`, `tests/market-view.test.ts`, `tests/securities.test.ts`, `tests/market-orders.test.ts`.

## Sovereign fund & public accounting (Phase 3)

All prices, company accounts and economic series are fictional simulation data. The baseline engine already contains broader macro/campaign logic; this milestone changes fund/accounting behavior only.

### Units and rounding

Fund MYR and USD cash, treasury, public debt, position cost basis, realized returns and dividend totals are safe integer minor units (sen / US cents). `assertSafeMinor` guards postings and accumulated balances. Corporate and macro flows remain floats in major units of the explicitly named currency. `toMinor` rounds to nearest minor unit, halfway away from zero. Reject non-finite, non-positive, fractional-share and unsafe inputs. FX receipts round down. Treasury payments are limited to available cash, with the actual paid amount posted; financing and arrears are explicit in the existing government settlement. This also prevents multiple daily rounded disbursements overdrawing by a few sen.

### Equity orders and cash conservation

Immediate settlement, no leverage or short sales. MY board lots are 100 shares, US lots one share. The hard single-equity concentration limit is 20% of NAV; the fund's cumulative trading in one stock may not exceed 25% of its simulated average daily traded value per session (D-010).

- Impact = `0.1 × sqrt((fund value already traded this session + midPrice × shares) / averageDailyValue)`.
- Execution price = `mid × (1 ± (halfSpread + impact))`, plus for buys, minus for sells.
- MY half spread 0.10%, fee 0.20%; US half spread 0.02%, fee 0.03%.
- Buy: cash decreases by rounded `(executionPrice × shares + fees)`; units increase and basis increases by exactly the paid cash. MYR basis converts that rounded cash at execution FX.
- Sell: cash increases by rounded `(executionPrice × shares − fees)`; average cost basis is removed proportionately. Final liquidation removes the entire remaining basis. Realized local profit = proceeds less released local basis. Realized MYR profit = proceeds translated at sale FX less released acquisition-date MYR basis.
- Cumulative realized totals survive deletion of fully sold positions. Trades/mark-to-market gains never post government taxes or GDP.

An equal-value asset replaces spent cash; only fees/spread/impact reduce NAV. The external market is the counterparty, not a public account. Settlement functions enforce session hours, expiry and order status themselves. Filled/cancelled/expired orders cannot execute again. Closed-market orders queue for seven calendar days and can be cancelled. Pending sells reserve shares; buys do not reserve cash and compete in submission order. Revalidate all constraints at execution. Queued execution occurs at the first open **hourly tick**, potentially 30 minutes after the session opens. Quotes shown before confirmation include all estimated costs; actual future queued execution can differ.

### FX and portfolio valuation

`f = MYR per USD`. MYR→USD: `receivedCents = floor(paidSen / (f × 1.0025))`. USD→MYR: `receivedSen = floor(paidCents × f × 0.9975)`. Reject conversions whose receipt rounds to zero. Journal both currency cash legs and the FX snapshot. A round trip loses the spread and rounding; no nominal share quantities change.

`NAV_MYR = MYRCash/100 + USDCash/100 × f + Σ(shares × lastSimulatedPrice × currencyFX)`.

US holdings show local return against USD basis and MYR return against acquisition-date MYR basis. Daily NAV history contains real simulation marks (bounded at 800 points), with units and game dates shown. Monthly performance = `(endingNAV − netTreasuryInflowsDuringMonth) / previousNAV − 1`; this simple transfer-adjusted return is not a money-weighted or time-weighted attribution model. It includes FX, net dividends, fees and market moves.

### Company statements, dividends and taxes

Revenue less labor, energy and other costs = EBITDA. EBITDA less depreciation = EBIT. EBIT less net interest = pretax profit. KL corporate tax applies only to positive pretax profit × KL exposure. Other exposure uses exogenous MY 24% / US 21% rates. Net income = pretax profit less taxes. No tax refund on losses.

Featured companies are samples within the sector aggregates: their KL taxes are informational and already contained in the sector collections. Do not collect both independently. Operating revenue/costs accrue daily. At monthly close, maintenance capex equals depreciation, so the simplified net cash change before financing and dividends equals net income. Negative corporate cash is financed by matching new corporate debt.

Opening retained earnings are the undistributed net income in synthetic opening history. Thereafter retained earnings increase by net income minus dividends. At quarter end, declared dividends = `max(0, min(quarterNetIncome × payoutRatio, availableCash × 0.5, cumulativeRetainedEarnings + currentNetIncome))`. They cannot be paid from accumulated losses. Total declared dividends reduce company cash and retained earnings. The SWF receives its share by units / shares outstanding; other shareholders receive the remainder outside the public accounts. US dividends have fictional 15% withholding. Net SWF receipts increase listing-currency cash and cumulative dividend totals.

The configured fraction of net dividend receipts accrues as a pending MYR treasury distribution. Actual month-end payment is limited to available fund MYR cash; convert USD separately. Unpaid distributions carry forward. A transfer decreases fund cash and increases treasury cash by identical sen, without creating public wealth or tax revenue.

### Government and monthly reconciliation

Each treasury posting records signed integer cash and resulting treasury balance in a bounded journal (800 entries); monthly flow aggregates remain available in reports after journal pruning. Debt issuance increases cash **and debt**; repayment decreases both. Treasury contributions to and distributions from the SWF are separate from revenue and expenditure.

At month end: close companies, pay their dividends to holders, settle fund distributions, then close government flows. This includes distributions in the same month's report rather than the next month's opening ledger.

`EndingTreasury = OpeningTreasury + Taxes + Grants + Borrowing + FundDistributions − Opex − Capex − Interest − Principal − FundContributions − EmergencyOutlays`.

`EndingDebt = OpeningDebt + Borrowing − Principal`.

The report records opening/closing integer balances, net cash postings and both residuals. Residuals must equal exactly zero sen. Opening balances come from the prior report or fictional baseline for the first month. Reports, cash balances, histories, orders, boundary cursors and RNG are saved; restoring never settles another financial event.

### Save compatibility

Schema 3 (integration) holds cumulative realized/dividend totals, the treasury journal and project `work`. The schema 1→2→3 migration recovers totals from still-held positions; previously deleted positions and historical sale FX cannot be reconstructed. Legacy MYR realized profit is recoverable; legacy USD base-currency realized profit is not invented. New schema-2 activity records complete totals. Restore validates safe balances, positive FX/prices, valid positions and queued orders, and resumes paused.

### Validation

`tests/phase3-accounting.test.ts` covers closed/double/expired settlement, malformed inputs, liquidation returns, FX round trips, cash competition, sell reservations, company cash/earnings/debt reconciliation, dividend limits, jurisdictional tax exposure, save validation/migration and twelve exact monthly cash/debt reconciliations with treasury/fund transfers. Existing trading, clock, invariant and seeded campaign suites remain mandatory. `e2e/phase3.spec.ts` exercises quotes/order confirmation, open and closed orders, cancellation, FX, transfers, statements, reports, save/load and pause behavior in a real browser.

## Malaysia baseline and trade/FX expansion (schema 4)

The 31 Oct 2026 user amendment changes **new** campaigns to a national Malaysia baseline while retaining the KL map.
Legacy KL saves select `LEGACY_CAL`, legacy fiscal/FX constants and the original sector calibration. Migration never
rescales cash, debt, history, RNG or the clock. The source ledger in `docs/data-sources.md` distinguishes observations
from assumptions and estimates; official data is pinned locally in code, with no live data service.

### National opening calibration and fiscal flows

Scale the seven fictional sector VA weights by a common scalar `a`. Calibration at fixed national budgets/credit is
affine in `a`, including the consumption product levy: solve `a = 1 + (observedGDP − GDP(1))/(GDP(2) − GDP(1))`.
Then `GDP0 = Σ sectorVA0 + openingProductLevy = RM2,025,379,140,000` (2025 current prices). Real GDP starts at this
same value in opening prices; it is **not** DOSM GDP at constant 2015 prices. Positive residual final exports are tested.
The IO coefficients, seven-sector weights, lending stocks and policy elasticities remain fictional model assumptions.

Monthly controlled opex = MOF annual 2027 operating allocations / 12. Healthcare uses B.42; services B.63+B.64;
safety B.60+B.62; development B.27+B.28 (operations only); household transfers T.14 pensions/allowances/gratuities.
Administration = total operating estimate − T.13 debt service − all five other groups. Debt interest is separate; the
opening average coupon is `61.013bn / openingDebt`, calibrated to the debt-service estimate. Subsequent financing
changes it normally. Development appropriations are not silently auto-spent; commissioned game projects remain capex.

The reduced tax system does not cover all federal revenue. Fix omitted receipts to
`(2027 official receipts − 365 × modeledOpeningDailyTaxes)/12`, where modeled taxes include corporate, property,
consumption and household receipts. These receipts use the legacy `federalGrant` key; nationally the UI says “other
public receipts.” They are a derived residual, not an observed grant or a policy-responsive tax base. The original
legacy KL grant remains RM1bn/month. National starting borrowing cap 80% and rating/premium thresholds 60%/65% are
fictional game rules; they are not legal debt limits. Legacy thresholds and cap remain unchanged. Service population
pressure is normalized against the selected baseline; transfers in inequality scoring use that profile's opening budget.
Company domestic demand and taxable exposure combine its KL and rest-of-Malaysia weights nationally; global exposure
remains external. Featured-company tax is still informational inside sector collections, never a second collection.

### Trade policy and accounting

Queue tariff `t ∈ [0,.2]` and export-service budget `B ∈ [0,2bn]` from the next day.
`importCostIndex_j = FXrelative × foreign/energy basket_j × (1+t)`.
For actual delivered output `Y_j`, `imports_j = foreignCostIndex_j × importShare_j × Y_j` before tariffs.
`tariffReceipts = Σ imports_j × t`, posted via `post('importTariff')` to treasury. Sector input costs include this tariff;
nominal GDP adds the same net product tax back after sector VA. Real GDP at opening prices adds no tariff (base tariff0).
Tariffs therefore affect costs, profits, prices and subsequent demand, without directly manufacturing real GDP.

Each day `paidSupport = post('exportSupport', B ×12/365)`, capped to available treasury cash after essential outlays and
household withholding. It buys technology/financial services 60%/40%. `targetReadiness = clamp(.12 × paidSupport /
(1bn ×12/365),0,.12)`; `readiness += (targetReadiness−readiness)/90`. Multiply sector export demand by `1+readiness`.
No cash payment means no new boost; existing readiness decays. There is no support arrears balance or free GDP multiplier.
Delivered nominal exports = requested real exports × sector price × `actualOutput / requestedGrossOutput` (0 if no demand).
MTD and monthly trade records contain these delivered exports, production-input imports, paid tariffs and support.
This is a reduced sector trade account, excluding final household imports and re-exports, **not** official merchandise
trade or a complete balance of payments. Migrated campaigns record only flows since migration and label the partial month.
Fiscal revenue, expenditure, deficit, risk, monthly reconciliation and term report include both new treasury flow kinds.

### Central-bank FX operations

New national campaigns receive usable foreign currency USD116.4bn (15 Oct 2026 BNM component) and a **fictional** RM5bn
sterilisation float. Gold, SDRs, IMF and other reserve assets are excluded. Separate USD cents and MYR sen inventories
are guarded safe integers, nonnegative, nontransferable to treasury/SWF. This desk does not print treasury money.
`openingEquityMYR = openingUSD × openingFX + openingMYR` is a fixed accounting offset, not a government cash balance.

At current pre-intervention FX `f`, buying USD costs `ceil(usdCents × f ×1.002)` sen; selling yields
`floor(usdCents × f ×.998)` sen. Validate both resulting inventories before mutating; reject insufficient or unsafe
balances and nonpositive/unsafe requests. Shared turnover cap: USD1bn per KL calendar day across both directions,
not per order. Persist both legs, execution FX, timestamp, pressure and daily usage. Immediate round trips lose the
spread; intervention never directly changes GDP, treasury, fund cash or RNG.

Pressure `p` changes by `±.003 × USDamount/1bn` (+ for buying USD, − for selling), bounded ±.08. At each subsequent
daily fixing, first decay `p *= exp(−1/30)`, then include `exp(p)` in the existing FX equation, still bounded3.2–6.5.
Selling USD thus supports MYR (lower MYR/USD); buying weakens it. No exact rate or peg is guaranteed; external shocks
continue and all draws retain their order. OPR remains automatic, starting from the observed 2.75% reference.
Opening FX is `RM538,759,540,269 / USD132.1bn`, an implied reserve valuation ratio, **not** a spot-market quote.

Public net worth adds `CBUSD × currentFX + CBMYR − openingEquityMYR`, so reserve sales are asset exchanges and fees/
revaluations count. The wealth score instead uses `scoreNetWorth`, which values `CBUSD` at the opening FX rate: spreads and
trading losses lower the score, but reserve revaluation (random or caused by the player's own interventions) never
raises or lowers it (D-029). These are modeled balance-sheet changes, not an assertion of the consolidated Malaysian balance
sheet. National opening net worth is negative because unmodeled public assets are not invented. National wealth-score
change = `(currentNetWorth + debt + arrears)/CPIrelative − debt − arrears − openingNetWorth`; retaining nominal liabilities
prevents inflation alone from granting wealth score. Legacy KL keeps the prior CPI-adjusted net-wealth formula.


### Reserve-accumulation programme (D-132)

Player policy in the Central bank tab: `monthlyUsd` (realistic ≤ US$5bn, Boom ≤ US$40bn), `targetUsd` (≤ US$800bn, total of
dollars + gold at market), `goldShare` (0–60%), `sterilise` (0–100%). At each month close, after reserve income, if
`monthlyUsd > 0` and total reserves are below the target, BNM buys `u = min(monthlyUsd, target − total)`:

- dollar leg `u(1−g)` costs `×FX×1.002` ringgit, gold leg `ug` costs `×FX×1.005`; `M` = total ringgit paid;
- bills `S = min(M × sterilise, billsRoom)` (cap: half of banks' reserves); new base money `C = M − S` goes to `moneyCreated`;
- `bank.deposits += M`, `bank.reserves += C`, `centralBank.bills += S`; the bank identity is unchanged;
- `usdReserves += u(1−g)`, `goldTonnes += ug ÷ goldPrice`, `goldCostUsd += ug`;
- FX pressure `+0.003 × u/1bn × (1 − 0.5 × sterilise)`; `reserveLiquidity += C` (fades ×0.85 a month) and enters
  `monetaryEffects` as inflation `+0.08 r` and log FX `+0.1 r`, with `r = reserveLiquidity ÷ nominal GDP`.

Reserve income: dollars earn half the 10-year US yield; gold earns nothing and costs 0.2% a year of its value; bill
interest at the OPR is paid as before from this income. Gold price index (fictional, pure): `1.04^(days/365) × (1 + .12 sin(2πd/480+φ1)) × (1 + .06 sin(2πd/150+φ2)) × (1 − 2(UST10 − 4%))`,
clamped 0.5–3, USD 2,600 an ounce at 1. Central-bank equity, used in public net worth, is
`(CBUSD + gold at market) × FX + CBMYR − bills − moneyCreated − openingEquity`; the wealth score uses gold at cost and
FX at the opening rate, so a programme changes it only by spreads, storage and bill interest. Programme state is `centralBank.reserveProgramme`;
the target is checked before each purchase and the programme switches itself off at the target. Reserves still never fund the treasury or fund.

### Boom offer supply (D-130)

Boom only. Weekly pledge hazard `weeklyHazard × max(0.7, attractiveness/50)² × 4`, plus one forced pledge (hash-chosen kind) when 30 days pass
without any. Export buyers are re-checked every 30 days; a template has up to 6 slots, slot `k > 0` is offered once slot `k−1` is
agreed or active, at `1 + 0.4k` times the base volume. Closed deals are pruned past 120 so the 150-deal room never blocks cohorts.

### Mining and processing ventures (D-131)

Boom only; an export contract (D-077) per mineral with `bond = 8%` and `build-out = 30%` of the yearly value in escrow. For `mineralBuildDays` = 120
days from the first day, `buildOut ÷ 120` a day is paid from escrow (treasury expense, `policyGrant`) as sector purchases: industry 45%, construction 35%
(20% imported). Output share `= ramp × min(1, max(0.5, 1 − 2(util − 1)))` with `ramp` rising linearly 0→1. On completion, sector capacity (util) `+= volume × 0.5 ÷ 365 ÷ 0.85`.
Each delivered day: extra exports `= units × 0.5 × spot` (D-105 flows), contract-vs-spot gap to sector value added and profit, and royalty `8% × units × contractPrice`
charged as a cost inside the sector's daily profit (`mineralRoyaltyDaily`, D-133) and posted to `policyLevy`, so corporate tax and dividends fall with it. Spot indices: copper = world copper; lithium = copper^1.6 × cycle(540 d, ±30%);
tin = copper^0.5 × aluminium^0.6 × cycle(400 d, ±15%); rare earths = copper^0.4 × cycle(700 d, ±25%); all × FX relative to the base FX. Realistic mode never offers these.

### Validation

`tests/trade-fx-baseline.test.ts` covers official units and grouped opex, fiscal residual calibration, national corporate
jurisdiction, v3 compatibility, tariff timing/propagation, cash-funded export lags, exact reconciliation, unsafe inputs,
reserve inventory/turnover constraints, round-trip costs, directional FX effects, RNG/save continuation and full-digit
sen formatting. Existing economic/campaign checks also exercise the national default. Browser checks cover sources,
full cash balances, confirmation, policy timing and reserve settlement. Strategy budget amounts are proportions of
the selected opening budget; the victory threshold still needs human playtesting at the new scale.

### Reference charts and deficit display

Historical charts are display-only DOSM observations (D-024), separate from all simulated reports, RNG and scoring.
Before settlements, campaign charts display their opening state as one marked point. The cash-budget deficit is paid
operating+capex+interest+emergency+export support minus taxes+other public receipts+tariffs. Exclude borrowing, principal
repayment and both SWF transfers. Positive means deficit; negative means surplus. MTD uses current postings, monthly
history uses closed reports. This is the existing cash accounting model, not an accrual deficit or GDP annualisation.

## Additional economic controls (schema5)

Sector relief: `effectiveCorporateRate_j = max(0, statutoryRate − activeRelief_j)`. Relief0–15pp starts on the next
calendar month's first minute and expires after1–60 months. Settlement uses the period just ended (`boundary−1minute`),
so February relief cannot touch January. Corporate sector receipts, featured-company domestic tax and private investment
use this same rate. No loss refunds. Closed-month tax expenditure = statutory tax on positive sector profits minus actual
corporate receipts, rounded to sen; it is forgone revenue, not another treasury outflow. Overlapping incentives are rejected.

Ministry plans: monthly appropriation0–RM50bn, annual escalation−10% to15%, horizon1–5 years. First applies next month;
subsequent appropriations apply every12 months. Reject a plan exceeding the budget ceiling in any scheduled year.
Daily settlement still pays through the normal treasury/financing/arrears path. No funds are reserved or granted upfront.
Cancelling affects future scheduled changes, retaining the current budget. Plans run after period settlement and before
manual policies due at the same boundary, so manual overrides win. Queuing a manual budget for a planned category
cancels that plan's future steps, so a later annual step never overwrites it (D-030). No offline catch-up is introduced; the only skip is the paused-only safe skip (D-083), which runs the same hourly ticks.
For health, services and safety, `realFundingRatio = budget / profileOpeningBudget / CPIrelative × clamp(1−arrearsDays/30,0,1)`;
`outcomeTarget = clamp(62 × realFundingRatio^.6 + serviceBoost×100,0,98)` and `outcome += .25×(target−outcome)` monthly.
These diagnostic synthetic coverage/readiness indices expose individual budget outcomes; aggregate satisfaction retains
the existing service-quality channel, avoiding a second approval boost from the same expenditure.

Debt remains an amortising pool. On issuance, weighted term = `(oldDebt×oldTerm + newDebt×selectedTerm)/(oldDebt+newDebt)`.
Selected terms36/120/240 months price new coupons at current bond yield−0.002/+0/+0.005 respectively. Existing average
coupon is weighted by principal as before. Scheduled monthly principal = debt/weightedTerm, paid from available cash.
Cash-buffer rebuilding target = `max(0, configuredBufferMonths×monthlyOutlays − principalActuallyPaid×(1−refinanceShare))`.
Refinance share0–100% therefore trades lower borrowing against lower liquidity; essential daily financing remains subject
to debt cap/access rules. This is not a bullet-bond maturity ladder or a guarantee all desired refinancing is available.

Automatic FX bands: bounds3.2–6.5 MYR/USD, strictly ordered; configured daily operation>0 up toUSD1bn; reserve floor0–200bn.
After daily external fixing, if above upper bound sell USD; below lower buy USD; inside band do nothing. Size is the
minimum of configured cap, remaining shared daily turnover and available inventory (for sales, reserves above the floor;
for buys, MYRcash/(FX×1.002)). Round down to cents and execute through the manual intervention function. Both currency legs,
spread and inventory constraints remain identical. Floor applies to automatic USD sales; manual operations remain separately
player-directed. Pressure begins at the next fixing. Persist controller status; insufficient inventory pauses execution,
not fiscal spending. Migration enables no controller, grants no cash and consumes no RNG. Tests cover timing, expiry,
revenue/investment propagation, appropriation schedules, funding outcomes, debt terms/rollover, FX bounds and save continuity.

Validation for economic controls: strict build and lint pass;156 unit/invariant/campaign tests and24 browser tests pass.
The browser control test reviews all four settings, checks the selected debt coupon and observes automatic reserve sales.

## Resources, SOEs, commodities, partners and fiscal rules (schema 6, model 2)

Model-2 national campaigns only (`nationalV2`). Schema-5 saves migrate as model 1 with these systems off (D-031).

### Calibration
`NATIONAL_GDP = Σ sector VA + product levy + RESOURCE_VA0`, with `RESOURCE_VA0 = 148bn × 0.75 + 80bn × 0.6`. The private
capital stock is `capitalToVa × VA × (1 − φ)`, where `φ = development / (Σ K_full × (δ + g))` is the public share of fixed
investment; development purchases enter `G0`. Opening receipts: `380.8bn = modelled taxes + modelledResourceRevenue0 +
residual × 12`.

### Daily order
external → automatic FX → world (commodity prices, partner responses) → government (operating, transfers, projects,
development, fuel and wheat subsidies) → resources (upstream and palm VA, palm duty, PETRONAS capex deviation added to
purchases) → households and sectors → companies. Resource VA is added to nominal and real GDP.

### Resources
- Upstream revenue/day = `148bn/365 × production × (0.6 oil + 0.4 gas) × FX`; gas follows oil with a ~180-day lag.
  VA = 75% of revenue. Taxable profit = VA − 35% of opening VA × CPI. PITA = 38% × max(0, monthly taxable profit).
- `production *= 1 + 6%/365 × (capexAvg / 50bn − 1)`; capexAvg is a 365-day average. Capex below RM50bn shrinks output.
- PETRONAS cash += profit after tax + RM30bn/yr depreciation − capex − dividend + interest. Below RM30bn cash, capex is cut 30%.
- Palm value/day = `80bn/365 × volume × palm price × FX`; VA 60%, wages 30% of VA; duty on 28% of value; monthly
  corporate tax on profit. Households receive changes in estate wages and 40% of after-tax plantation profit.

### Commodities, subsidies and duties
- Pump price `= 2.60 × (0.45 + 0.55 × oil × FX)`. Effective household price `= e × min(market, ceiling) + (1 − e) × market`.
  Subsidy/yr `= 17bn L × e × max(0, market − ceiling) × (1 + 12% × leakage above 85% eligibility)`.
- CPI `= 94.5% × sector CPI + 5.5% × pump-price index`. Households pay `17bn/365 × (effective − opening)` from consumption.
- Imported inputs per unit of requirement (ringgit): `FX × [generic × importPriceIndex + energy × (1 + pass × (oil − 1))
  + wheat × wheatUserPrice + steel × (1 + safeguard)] × (1 + MFN tariff)`; utilities `pass = 0.4`, others 1.
- Wheat user price `= 1 + (1 − subsidy) × (p − 1)` above reference; the treasury pays the difference on yesterday's imports.
- Steel safeguard: 40% × duty of steel demand shifts to domestic industry (added to industry final demand); duty is
  collected on the remaining imports; users pay the duty-inclusive price on all steel (import parity).
- Companies: listed cost shares (`commodityCost`) are priced off world indices in listing currency.

### Trading partners
`exportAccess = Σ x_p × e^{cycle_p} × (1 + their_p)^{−2.5} × (1 + 0.05 × agreement_p)` multiplies the global and tech
export mixes and Malaysian companies' foreign sales. `importPriceIndex = (Σ m_p × price_p^{1−4})^{1/(1−4)}` with
`price_p = (1 + our_p)(1 − 0.02 × agreement_p)`; the duty share of that bill is collected as import tariff.

### Fiscal rules
Trailing-12-month window, annualised: deficit = (outlays − revenue)/GDP; primary = deficit − interest/GDP; current
balance = (revenue − (outlays − capital))/GDP; structural = deficit + 0.2 × output gap. Credibility
`C += 0.15 × (goal − C)`, goal = 35 + 30 (deficit ≤ target, else −20 × overshoot/2pp) + 20 (debt ok) + 15 (golden).
Premium `= 0.5% × (60 − C)/60` below 60, `−0.2% × (C − 60)/40` above.

### Wealth effect
`equityIndex += 0.05 × (MY index/1000 − equityIndex)` daily; consumption `+= 3%/365 × 450bn × (equityIndex − 1)`.

### Validation
`tests/phase7-world.test.ts`: official opening GDP, revenue and deficit; exact monthly reconciliation with the new flows;
separate RNG stream; SOE dividends are wealth-neutral; capex cuts lower production; Khazanah blocks; fuel, wheat, steel
and palm policies; tariffs, diversion, retaliation, agreements; glide path, credibility, escape clause; development and
public capital; wealth effect; schema-6 round trip, schema-5 migration and corrupt-save rejection.

### Historical limitation (addressed by D-051 below; not empirical calibration)
The engine's demand multiplier is large: removing the RON95 ceiling lowers real GDP by ~1.8% after 200 days in a
controlled run, and oil +50% by ~4.5% (model 1 gave ~5.6% before this change). Real-world estimates are several times
smaller. The cause is the existing feedback between unemployment, confidence and the propensity to consume, not the new
systems; D-051 reduces the repeated behavioural amplification. Further empirical calibration remains open; the historical numbers below and new controlled experiments use different shock durations and should not be directly compared.

## Schema 7: ten commodities and 60 securities
Prices: `p_c = exp(cycle_c + link_c + episodes_c)` with links coal `0.3 ln oil + g`, palm `0.4 ln oil + 0.3 g`, rubber
`0.3 ln oil + 2g`, rice `0.1 ln oil`, wheat `0.25 ln oil`, steel `3g`, aluminium `0.2 ln oil + 2g`, copper `3g` (g = global
cycle); LNG `= gasIndex × e^{cycle}`, gasIndex `+= (oil − gasIndex)/180`. Imported inputs are priced commodity by commodity
(`COMMODITY_IMPORT`); utilities' energy index `= 1 + 0.15(oil−1) + 0.25(LNG−1) + 0.25(coal−1)`. Food subsidy
`= σ × Σ_{wheat,rice} imports × FX × max(0, p − 1)`. Rubber VA `= 2.5bn × 0.7 × volume × price × FX`, 90% of its change
to households. Company revenue `× (1 + Σ s_c (p_c − 1))` for commodity-priced producers (Press Metal: aluminium 0.8).
Covered by `tests/phase7-world.test.ts` ("ten commodities", schema-6 migration).


## Schema 15: 80 securities (D-080)
Twenty more listings use the same company model. New producers' realised prices: SD Guthrie palm 0.75, KLK palm 0.45; Top
Glove buys rubber (0.12 of costs), D&O copper (0.03), CAT steel (0.1). REITs (Sunway REIT, Prologis) pay out 90–95% and
carry rate sensitivity 1.5–1.6. Older saves list them at the current month: `history` = 12 baseline months before the
current one, `mtd = baseline monthly × elapsed share of the month`, price `= roundTick(FV × (0.88 + 0.24u))` with `u` from
`seedRng(seed ⊕ fnv1a(ticker))`, and each exchange's divisor `×= cap_after / cap_before`. The MY index, and so the equity
wealth effect and Tobin's q, now span 36 Bursa names. Covered by `tests/listings-migration.test.ts`.

## D-051: bounded household feedback and funded spending (31 October 2026)

The correction applies to future ticks of all campaigns, including existing saves; it does not rewrite previous
reports, cash, debt, RNG or the opening baseline. No fields or schema version change. A loaded old MPC moves toward
its new target gradually rather than jumping at load. Coefficients are fictional gameplay assumptions, not fitted
Malaysian estimates. Approval and wealth scoring still compare living standards with campaign-opening income.

### Confidence and precautionary saving

Use calendar-normalised real disposable income per person from monthly reports. At close, compare current income
with the report up to three months earlier: `trend = clamp((income / prior)^(1/n) − 1, −0.03, 0.03)`.
`n = min(3, prior report count)`; before any report use the opening income with `n = 1`. Thus a permanent level loss
stops being a negative trend after three stable intervals. Nonpositive current/prior incomes use −3%/+3% respectively
(current takes precedence); this avoids undefined ratios without claiming a precise growth rate at zero income.

- `inflationStress = max(0, coreInflation − 0.03)` (pump-price CPI remains excluded in model 2).
- `confidenceTarget = clamp(0.6 − (u − naturalU) − 0.5·inflationStress + 1.5·trend + 0.15·(risk − 0.5), 0.1, 0.95)`.
- `confidence += 0.25·(confidenceTarget − confidence)` monthly.
- `mpcTarget = 0.86 + clamp(0.06·(confidence − 0.6) − 0.1·inflationStress, −0.025, 0.015)`.
- `mpc += clamp(0.25·(mpcTarget − mpc), −0.005, 0.005)` monthly.

Wage losses still reduce actual disposable income. The separate direct unemployment penalty in MPC is removed.
Confidence's investment-growth contribution is `0.01·(confidence − 0.6)` per year (formerly 0.03); the multiplier on
net household credit-growth demand is `clamp(1 + 0.5·(confidence − 0.6), 0.8, 1.2)` (formerly confidence/0.6).
Both use the incoming month's confidence as before, while profitability, utilisation, rates, repayment demand and
bank supply retain their existing channels. No price, GDP or employment outcome is capped to force recovery.

### Household funding and fuel accounting

Daily desired cash spending uses the existing 50/50 current/permanent-income blend plus the equity wealth effect.
It is limited to `max(0, disposable + savings)`. This prevents paper gains or stale income expectations from financing
unavailable spending. Already-approved new credit is spent separately as before, with the existing bank loan/deposit
entries; the cap does not manufacture loans or count new credit twice.

The fuel-price delta reallocates that funded envelope: `fuelAdjustment = min(fuelDelta, C)` and nonfuel basket spending
is `C − fuelAdjustment`. If C is zero, both are zero. Higher fuel costs reduce other purchases; lower fuel costs release
basket spending within the same total cash outlay. If extra fuel costs exceed the envelope, other purchases reach zero
and fuel spending is affordability-rationed. Desired fuel volume/CPI pricing remains a reduced-form approximation.
Savings change by `YD − C`, and month-to-date total consumption records `C + newCredit`. Previously subtracting the
extra fuel bill only from basket demand accidentally booked that amount as household saving.

**Remaining boundary:** savings are the existing aggregate net liquid position. If mandatory tax/debt deductions alone
exceed income plus savings, the signed shortfall remains visible; discretionary spending is zero. This patch does not
forgive that shortfall, create emergency credit, or introduce a full household arrears/default waterfall. Normal
campaigns in the controlled four-seed runs never exhausted savings; explicit low-cash tests exercise the funding cap.

### Verification

`tests/household-behavior.test.ts` covers recovery after a persistent income-level loss, bounded/gradual saving responses,
separate investment/credit confidence channels, exhausted resources, fuel reallocation, read-only previews, actual daily
cash settlement and deterministic save/resume. Existing invariant tests cover fiscal/bank identities and policy lags.
`node scripts/household-balance.mjs artifacts/household-balance.json` runs paired 24-month baseline, temporary oil,
subsidy-removal and recession experiments across four seeds, with fixed-MPC and fixed-confidence diagnostic variants.
The script is dev-only. See `docs/game-balance.md` for measured before/after results and scoring limitations.

## D-052–D-054: explainability, risk signals and scenario settings

The read-only explanation module reports arithmetic contributions, not causal policy estimates:
- Unemployment: `−Δemployed / previousLabourForce + employedNow·(1/previousLabourForce − 1/currentLabourForce)`;
  multiply by 100 for percentage points. Previous workforce is reconstructed from last reported jobs/unemployment.
- CPI: each weighted basket price change from opening, with pump-price weight in national model 2. A reconciliation
  row separates any difference between the published CPI and prices under a just-effective policy awaiting daily settlement.
- Approval: `0.35 × componentWeight × (componentTarget − previousApproval)` at the latest monthly close.
- GDP: sector nominal value added annualised by actual calendar days; resources/net product taxes are the residual
  needed to reconcile total nominal GDP. These are explicitly not real-growth contributions.
- Treasury: month-to-date receipts minus paid outlays plus borrowing minus principal plus net SWF transfers.

Alerts are read-only daily UI signals. Treasury coverage = cash / average paid daily gross outlays, using the last
closed month or settled days so far before that. No estimate exists before spending is observed. This excludes future
revenue/financing and is not an insolvency prediction. Housing pressure = `100·(rentIndex/wageIndex − 1)`, not an observed
rent-to-income ratio. Estimated project cost = spent + remaining real work × current construction price, compared with
base cost. Completed/cancelled projects are excluded. Default warning thresholds: 14 days treasury, 6% unemployment,
25% housing pressure, 20% project overrun. Critical thresholds: half the treasury limit; +2, +15 and +20 percentage
points respectively for the other rules. A 10% release margin avoids boundary chatter. Alerts do not post money,
change RNG or alter economic decisions; optional pause only controls the existing clock.

New export-slump and energy-shock scenarios use existing slowdown/oil event templates, at magnitude 2 for 270 days and
1.5 for 150 days (`SCENARIO_SHOCK`, D-141; normal magnitude for 180/90 days before). Their future hazards equal the balanced scenario. Existing recession hazards remain unchanged and are
now explicitly shown before campaign creation. Tests cover explanation reconciliation, read-only behaviour, alert
entry/escalation/recovery, disabled rules, invalid preferences, project estimates and scenario save/resume. Browser
coverage verifies metric clicks, critical versus warning pause, deduplication and persisted preferences.

## D-055: national growth trend (model 3, schema 8)

New national campaigns use model 3; model-1/2 saves keep their previous trend and calibration (`trendFor`, `calibrationFor`).

| Parameter (`NATIONAL_TREND`) | Model 3 | Model 1/2 (`LEGACY_TREND`) | Used in |
|---|---:|---:|---|
| Labour productivity growth | 2.3%/yr (2.6% before D-056) | 1.5% | sector productivity, wage rule |
| Workforce trend | 1.6%/yr | 1.0% | `LF *= 1 + trend/12`, then the 6% monthly pull toward `employed/(1−u*)` |
| Natural unemployment `u*` | 3.0% | 3.5% | workforce pull, Phillips curve, confidence, NPLs |
| Capital growth `g0` | 4.0%/yr | 3.5% | calibration (`I0 = K(δ+g0)`, private capital share, residual exports) and the investment rule |
| Potential growth | 3.6%/yr (3.8% before D-056) | 3.5% | OPR output gap path and growth-score benchmark (`growthTarget`) |
| Other receipts | × nominal GDP index | fixed | see below |
| Opening budget path | 6%/yr, monthly | none | inherited ministry plans |

Steady-state logic: output is demand-determined (`Y = (I−A)⁻¹ f`, capped by capacity), so growth equals the growth
of autonomous demand (exports, government purchases, resources) with consumption and investment following income
and utilisation. Supply then has to match: seven-sector potential ≈ workforce + productivity ≈ 4.2%. Resources (~8%
of GDP) are flat in volume at PETRONAS's opening capex, giving 3.8% overall. Opening capital growth is 4.0% rather
than 4.2% because property & construction's residual exports turn negative above ~4.1%. Utilisation closes the
small gap through the investment rule.

**Inherited budget path.** Each operating budget category starts with a ministry plan:
`monthly = base × (1+m)`, `m = 1.06^{1/12} − 1`, applied on the 1st of every month from February 2027 (`everyMonths = 1`,
60 steps). After twelve steps the budget is 6% higher, which is trend real growth plus the 2% inflation target. Steps are monthly
so real purchases do not fall for a year and then jump. They are disclosed once (news item and Economic controls),
not logged monthly. A manual budget or a cancelled plan stops that category's indexation (D-030). Development capex
(`fiscal.developmentAnnual`) stays at its 2027 level, as Malaysia's development allocation has been broadly flat.

**Revenue buoyancy.** `otherPublicReceiptsMonthly = residual0 × nominalGdpAnnual / openingNominalGdp`, using the last
closed month's run rate (the opening value before the first close). It still never responds directly to tax sliders.
Unit elasticity is an assumption; resource revenue keeps its own commodity-price drivers.

**Results** (no-event runs, see `docs/game-balance.md`): growth ~3.3–3.6% with unemployment flat at 3.0% in a
noise-free run; 8-seed noisy mean 3.35% with unemployment ~3.2–3.4%. Unchanged policy keeps the deficit near its
opening level (~3.9%), so fiscal-rule credibility still falls without consolidation. **Open:** CPI settles near 1.3%/yr,
below the 2% anchor, because world commodity prices are flat in nominal USD while US prices trend at 2.5%, and
expectations put only an 8% monthly weight on the target. `tests/trend.test.ts` covers the steady opening, the 24-month
no-event path, plan indexation, buoyant receipts, the shared potential and schema-7 compatibility.

## D-056: macro validation and demand recalibration (model 3)

`tools/multipliers.ts` (dev/test only; `npm run multipliers -- --seeds …`) runs a baseline and one shocked campaign per
experiment with the same seed, random events and commodity episodes disabled, the shock starting 1 Feb 2027. A
harness-only oil event template sits outside `EVENTS`, so the weekly draws stay aligned. Definitions:

- Spending multiplier = Σ ΔrealGDP / Σ Δreal government purchases over months 1–12 (4q) or 1–23 (8q); the shock is
  +1% of opening GDP a year across health, services, safety, development and administration (and their plans).
- OPR: the policy rate is held +25bp / +100bp above the baseline run's daily path; GDP gap averaged over months 21–23.
- Sacrifice ratio = cumulative output loss (%-years, +100bp) / fall in YoY inflation at month 23.
- Okun = Δunemployment (pp) / Δreal GDP (%) in months 10–12 of the spending shock.
- Levy multiplier = −Σ ΔrealGDP / Σ Δreal levy receipts, months 2–13 (+1pp, effective 1 March).

| Metric (mean of seeds 2027, 11, 42, 201) | Before (D-055 only) | After (D-056) | Benchmark |
|---|---:|---:|---|
| Spending multiplier, 4q / 8q | 1.17 / 1.13 | 0.81 / 0.79 | 0.3–0.8 / 0.3–0.9 |
| OPR +25bp, real GDP after 8q | −0.47% | −0.13% | −0.25 … −0.02% |
| OPR +100bp, real GDP after 8q | −2.21% | −0.55% | — |
| Okun coefficient | 0.65 | 0.29 | 0.1–0.45 |
| Sacrifice ratio | 5.8 | 2.7 | 0.5–4 |
| Oil +10%, real GDP after 4q | −0.87% | −0.38% | −0.3 … +0.3% |
| Oil +50%, real GDP after ~200 days | −3.25% | −1.76% | — |
| RON95 eligibility removed, real GDP after ~200 days | −1.38% | −0.28% | — |
| Consumption levy +1pp, multiplier (4q) | 2.25 | 0.90 | 0.1–0.6 |

Changes (all `NATIONAL_DEMAND`, model 3 only):
- `desired = MPC·(0.2·YD + 0.8·P) + wealthSpend`; `P ← P·(1 + 0.059/365) + 0.002·(YD − P)`: permanent income expects
  trend nominal growth and adjusts with a ~1-year half-life.
- 12% of the non-fuel cash basket buys finished imports (`importedConsumption`), also removed from calibrated `C0`; it is recorded in `trade.mtdImports`
  with imported inputs (D-076), so the trade balance and current account include it.
  These imports are a demand leakage; they are not added to the reduced sector trade account.
- Hiring moves 2% a week toward output-implied labour (labour hoarding); the workforce pull is 15% a month.
- Investment `g −= 0.2·Δlending rate`; household credit demand `× clamp(1 − 4·Δrate, 0.2, 1.6)`.
- OPR target `+ 0.75 × output gap`.
- Price targets index non-labour margins to `producerAnchor` (basket prices without the levy or pump prices).
- Visitor demand `× (1 − 0.75·Δlevy)`; PETRONAS effective capex `× gasIndex^0.5` (lagged oil/LNG index).

**Remaining gaps, documented rather than forced:** the 4-quarter spending multiplier sits at the top of the range
because the model has no crowding-out channel besides the OPR: public purchases have ~15% import content, so the
direct effect alone is ~0.8. Oil and levy shocks are still about 1.3–1.5× the range. The oil windfall (petroleum
tax, PETRONAS cash) is saved unless the player spends it, and households bear the full levy. Both are player-visible
levers rather than hidden amplifiers. Coefficients remain fictional game calibration checked against published
ranges, not estimated Malaysian parameters. `tests/multipliers.test.ts` locks these results in on two seeds.

## D-058: sovereign fund macro effects (model 3)

- **Capital flows.** `convertFx` MYR→USD: `centralBank.pressure = clamp(p + 0.003 × usdReceived/1e9, ±0.08)`;
  USD→MYR subtracts `0.003 × usdSold/1e9`. The existing daily fixing decays pressure by `e^{−1/30}`, then applies
  `exp(pressure)` to MYR/USD. Fund and central-bank flows share the one bounded state. Converting ~US$3.7bn (the
  fund's RM15bn ringgit cash) weakens the ringgit ~1.1% next day; the whole ~RM25bn ≈ 1.8%.
- **Persistent impact.** On each fill, `sentiment += ±0.5 × impact` (impact = `0.1·√(fund value traded today / ADV)`).
  Sentiment multiplies the fundamental value (`e^{sentiment}`) and decays 5%/day toward event targets. Prices then
  move toward the higher fundamental with the usual ~9.5-day half-life. The KL index rises, feeding
  `equityIndex` (5%/day) and the 3% wealth effect. The fund pays the full impact in its fill price, so it cannot
  profit from its own buying: a one-week round trip in a large Maybank order loses NAV (tested).
- **Tobin's q.** Monthly desired capital growth adds `0.008 × ln(equityIndex)`, so all listed-equity moves (fund
  trades, rates, earnings, events) feed investment modestly: a 10% higher index adds ~0.08pp to desired growth.
- **Validation after D-058** (`npm run multipliers`, 4 seeds): spending multiplier 0.81 / 0.76 (4q/8q), OPR +25bp
  −0.17% after 8q, Okun 0.30, sacrifice ratio 3.3, oil +10% −0.43% (4q), levy multiplier 0.92, oil +50% −1.95%
  after ~200 days, RON95 removal −0.30%. The equity channel strengthens rate and oil transmission slightly.
`tests/fund-macro.test.ts` covers pressure size, reversal and decay, the RM25bn bound, sentiment lift and fade,
round-trip losses, the q effect and model-2 neutrality.

## Deal Room phase A (schema 10)
Cash reservations are segregated escrow: treasury uses financing lines dealEscrowOut/dealEscrowIn; SWF/Khazanah
reservations debit their cash and retain equal escrow assets in public wealth/NAV. Signing cannot borrow or spend
reserved cash twice. Cancellation returns escrow. The optional RM250k fictional advisory agreement pays once after
its next-day settlement date, books policyGrant expenditure and purchases finance output. Unaccepted offers expire
at their deadline. A daily settlement cursor prevents repeated payments; histories are bounded. Existing schema-9
saves migrate with empty disabled deals, zero new financing flows and unchanged clocks, balances and RNG.

## Deal Room phase B: negotiated FDI
Existing standard approvals and signed projects retain schema-9 behaviour. Every offered pledge (data centre, semiconductor, EV and battery, solar and storage, hub; D-116 lifted the earlier
limit to three kinds, which left semiconductor and EV pledges with no way to negotiate) is mirrored in the Deal Room. Reviewing a pledge in Deal Room activates negotiated terms. Three counteroffer rounds price additional domestic
sourcing/training and faster delivery into the requested grant. Signing reserves the full grant without borrowing;
funds release at 25/50/75/100% build milestones. The external investor prefunds its project; grants reimburse costs
and do not add a second construction purchase. Domestic sourcing reallocates the existing project spend, and up to
2% of domestic costs fund training services. Jobs remain demand/capacity-driven. Power-price pressure can slow daily
build rates (floor 40%); missing the nominal delivery term plus 90 days cancels unused grant and creates a 25% paid-grant
claim. Claims have zero public value until collection from remaining counterparty cash; collections reverse grant
expense. The original FDI pipeline owns all imports, construction and exports, preventing duplicate projects.

## Deal Room phase C: concessions
Fibre/clinic concessions use the existing project work and completion effects but exclude that project from public
capex and maintenance loops. Private consortium capital plus segregated public contribution buys actual construction
output. Private assets never enter public wealth. The negotiated public share (10–40%), user-price index (0.5–1.5),
12–60 month operating term and capped guarantee (0–30% of base capital) reprice availability payments. Annual payment
is max(1% of cost, [private capital / term-years + 6% cost − 4% cost × user-price index] × guarantee-risk adjustment).
Payments start only after physical completion. User receipts are an allocated slice of existing sector activity,
not extra GDP/public revenue; capacity utilisation drives a minimum-revenue guarantee call. Calls reduce the remaining
cap and unpaid calls become explicit arrears, deducted from public wealth. Service payments buy sector services.
Active termination costs 10% of base capital and leaves unpaid claims recorded; pre-start cancellation returns escrow.
Overruns can exhaust private/public funding and fail delivery after a 90-day buffer. The public can still choose the
original direct-funded project instead, but cannot commission the same project twice.

## Deal Room phase D: physical supply contracts
Government fleet fuel replaces up to 50,000 litres/day of an existing RM150k/day fleet envelope. Delivered quantity
is capped by that envelope divided by spot price (fictional RM3/litre × oil index). Admin operating outlays change
only by delivered quantity × (contract price − spot); other public programmes and household fuel subsidies do not
receive a second saving. The indexed share blends locked signing price with current spot × negotiated markup.
Industry contracts are voluntary aggregate cohorts covering 20% of industrial steel imports, repricing only that
share through the existing import-cost function. Firms pay production input costs normally; no extra government
input purchase is added to GDP. Reported industry volumes are activity-equivalent units, not verified tonnes.
A treasury/Khazanah collateral deposit stays an asset and returns on expiry; cancellation after activation costs
20% of collateral. A >2.5× spot/locked-price squeeze defaults the supplier, loses 20% of collateral and restores spot
purchasing. Longer fully fixed terms require a visible premium (0.2% per month). No cash-settled derivatives or leverage.

## Deal Room phase E: private startup equity
Awan Grid is a fictional private enterprise sampled within technology-sector operating sales. Primary investment
uses the displayed RM80m pre-money net assets; public ownership 10–40% determines new capital at pre-money × stake /
(1−stake). A 1% closing fee is a real loss. SWF private holdings plus escrow cannot exceed 10% NAV. Escrow becomes
company cash and an equity claim on closing; neither transaction is GDP. Mark equity at the public share of book net assets, including actual retained earnings but no forecast profits.
This preserves cash/equity conservation when public holdings distribute earned profits. Secured loans are limited
to outstanding principal or recoverable cash plus 40% capital, whichever is lower. Actual sale proceeds may
realise gains/losses, limited by a cash-backed outside buyer budget. Ownership always sums to 100%.
60% of initial funding is scheduled for capex over 183 days, with 80% capitalised; purchases enter existing sector
investment demand and capacity matures through the six-slot pipeline. Operating earnings are a sample of existing
sector output, not extra GDP; maturity, persisted venture quality, wages and sector conditions determine runway.
Unpaid supplier bills become explicit payables. Sixty unpaid days writes equity off. A six-month RM20m follow-on
round prices pre-money at 70% of book equity: joining maintains ownership, declining dilutes it. After 30 days the
outside round proceeds automatically. Reopening/saving cannot reroll venture quality or repeat a financing round.

## Deal Room phase F: rescues
Fictional Cahaya Clinics is solvent but illiquid; Lestari Textiles opens with negative net assets. Loans are rejected
if net assets are nonpositive or the principal exceeds 40% capital liquidation value. Equity recaps require positive
net assets after the first tranche and creditor consent: retained claims must cover their liquidation alternative.
Khazanah funds the mandate from actual cash, not treasury borrowing. A 1% fee is lost; half of principal is released
at closing and half after a 90-day liquidity review, otherwise returned. Loan releases have matching enterprise debt;
equity releases have matching ownership and can entail immediate impairment. Interest is 8%/year, accrued daily and
paid from company cash with principal on calendar-month anniversaries. Unpaid interest earns no immediate public
wealth; two missed payments or 60 unpaid supplier days trigger liquidation. Liquidation sells capital at 40%, capped
by outside buyer cash, pays senior public loans, other creditors, then shareholders; losses are written off. Equity
can distribute only half of earned cash profits, revaluing ownership at the same time. Operating sales remain sector
samples; cash injections, principal repayments and distributions are not GDP.

## Deal Room phase G: private takeovers
Nusa Logistics is a fictional existing company with RM140m opening net assets. Control requires 51–100% ownership.
A cash-backed fictional rival offers a persisted 1.08–1.25× net-asset valuation. Shareholders reject lower valuations;
counteroffers add a 1% certainty premium. Purchase cash goes to sellers, not company cash; 1% fees and control premiums
reduce public wealth relative to book equity. Khazanah strategic holdings plus reservations are limited to 10% of
its capital including deal assets. No listed-stock concentration rule is bypassed and public-to-public purchases
are rejected. Integration takes 3–12 negotiated months with 5% temporary operating-cost overhead. Persisted quality
then produces either company costs −6%/sales +3% or costs +8%/sales −5%/capital impairment 10%, once. These affect the
sample company's earned cash flow, not economy-wide productivity. Earned dividends reduce the equity claim; exits
require outside buyer cash. Private ownership plus public ownership remains exactly one.

## Deal Room variety by campaign seed (D-116)
- Counterparties, notes and headline sizes are pure hashes of `state.seed` (`deal-flavour.ts`): one seed always gives the same Deal Room, other seeds give different ones, and no rng stream is consumed. Nothing new is saved.
- A campaign theme (six kinds) ranks start-up sectors, biases the opening FDI pledge and tags each quarterly cohort note.
- Per-seed draws: start-up archetype and name, rescue and takeover targets, export buyer and its home market, fuel and steel supplier, opening pledge kind/investor/size/ask, and a 60% investor subset per FDI kind. Later quarters use the next name in that campaign's order.
- Money and term limits are unchanged: start-up price is still 25.25% of its asset value (20% stake, 1% fee); balance sheets scale together (start-up ×0.75-1.30, takeover ×0.75-1.25); export volume ×0.75-1.25 with the 2% bond; supply volume ×0.75-1.25, opening price factor 0.97-1.09 inside the 0.85-1.20 range; opening pledges stay inside each FDI kind's amount and ask ranges.
- All names are fictional and simulated; none is market data.

## Deal Room integration and campaign safeguards
20% of rescue principal funds a scheduled equipment/rehabilitation programme; it enters the existing investment
pipeline and demand model. Noncapitalised development costs reduce retained profit. Supplier arrears are paid when
cash returns; an old unpaid invoice cannot cause permanent false distress. Equity recap ownership cannot exceed the
public cash share of post-restructuring book interest: solvent shareholders reject underpriced control grabs.

New private opportunity cohorts arrive every 90 in-game days (at most seven subsequent cohorts per 24-month term).
They use distinct fictional companies; procurement renewals cannot overlap an active envelope. The deal RNG is
persisted and does not consume main/world/FDI random streams. Unaccepted opportunities have no macro effects.

Current-utilisation guarantee reserve projects the daily minimum-revenue shortfall over the remaining concession
term, capped by remaining guarantees. It is a conservative scenario provision, not an empirical probability forecast.
Both that reserve and called unpaid claims reduce public wealth; scoring treats them as nominal obligations when
adjusting for inflation. Remaining service/purchasing commitments, escrow, guarantees, claims and holdings remain
visible in the 24-month report. Indexed supply costs are signing-price estimates, not guaranteed maxima.

Deal alerts reuse device settings and critical pause preferences: approaching deadlines, financing rounds, short
cash runway, failed agreements and unpaid contracts notify on entry/escalation. Existing preferences remain valid.
Save validation checks cash units, ownership totals, financial amounts, terms and project links. Old model-3 saves
can explicitly enable new opportunities from today; existing signed FDI is not rewritten. Earlier economic models
remain disabled. All money claims are simulated, and no legal/real-market equivalence is claimed.

## Policy timing and corporate tax instalments (D-072)
Tax, trade, commodity, development, partner-tariff and lever decisions take effect at the next 00:00 KL. Daily, companies
remit `0.8 × last closed month's corporate tax / 30` (month one: `0.8 × Σ max(0, profit0) × corporate rate`). At month close the
treasury settles `bill − instalments paid` either way: a shortfall is posted, an overpayment is refunded (D-076; bridge-financed if the
cash has been spent), so firms pay exactly the bill their after-tax profits assume. Palm-plantation corporate tax is posted on the same
line by the SOE close and is excluded from the instalments credited against the sector bill. Tax relief forgone is measured against the
full bill. BNM FX reserves are display-only and cannot fund budgets.

## Personal income tax and non-tax revenue (D-073)
`incomeTaxDaily = k0 × wages × e(avgWage × 365 / jobs, scale)` where `e` averages `bandTax(max(0, m_i·w − 13,000), scale) / (m_i·w)` over
ten earner groups `m_i` (mean 1) and `k0` scales opening receipts to the calibrated household tax. `scale ∈ [0.5, 1.5]` multiplies
every band rate. Disposable income falls by the tax; the lever is a tax change like any other (effective tomorrow, estimate in
the panel, mild trust cost). `nonTaxRevenue = RM25.89bn/12 × nominalGDP/openingGDP` per month, posted daily; the receipts residual
shrinks by the same opening amount. Debt-history chart data is display-only (`OFFICIAL_FEDERAL_DEBT`).

## Central-bank policy (D-075)
Rule target (each MPC meeting): `OPR0 + 1.3·(π − 2%) + w_d·ln(myDemand ÷ trend) + w_g·outputGap`, with `w_d` = 0.5 in legacy
campaigns and 0.1 in national (model 3) campaigns, where the modelled economy is Malaysia itself so the external demand index
would count a slump twice (D-141; `w_g` = 0.2 / 0.75).
**Scenario fairness (D-141).** `weeklyEvents` draws each template's random number before checking whether that episode is
already running, so an opening shock no longer shifts every later random draw. The score's allowance for external shocks
fades with `exp(−days since the episode ended ÷ 180)`. In model 3 the growth score's `realGrowth` is the mean of endpoint
growth (last 3 months) and term growth (average output over the term, annualised to the term midpoint), so a slump that
recovers still costs score; steady growth scores the same on both. `tests/scenario-shocks.test.ts`.
`applyMpcDecision` at each MPC meeting: auto: `opr += sign(rule - opr) × 25bp` when the gap exceeds 12.5bp; manual: move towards `targetOpr` by
`min(50bp, round(gap/25bp) × 25bp)` (a manual target outside 1.25–6% is clamped to those limits, D-142); `credibility += 2` if `|opr - rule| <= 50bp` else `-600 × (|opr - rule| - 0.005)`.
`monetaryEffects`: `pen = max(0, 80 - credibility)`, `q = qeHoldings / nominalGDP`; inflation `+0.00025·pen + 0.1q`, yield `+0.0001·pen - 0.06q`,
FX log `+0.0003·pen + 0.35q`. Banks: lending rate `+3(srr - 2%) + 2·bills/loans`. Bank identity: `reserves + bills + loans = deposits + capital`.
Month close: `income = usd × 0.5 × UST10 / 12 × fx + bonds × debtRate / 12`; `net = income - bills × OPR / 12`; `remit = remitShare × max(0, net)`.
Bills: outstanding `bills ≤ 0.5 × (reserves + bills)` (cumulative cap). Bill interest is paid to banks as `reserves += i; capital += i`
(deposits unchanged).


## Trade ministry ledger (D-077)
A satellite account at official 2025 levels (`src/data/trade.ts`), opened at `value2025 × scale`, `scale = opening nominal
GDP / 2025 GDP`. Daily export value of product `p`, before policy:
`X_p = X0_p/365 × (D_p/D_p0)^ε_p × P_p`, where `D` is the product's driver (semis, industrial, consumer, global demand,
tech cycle, tourism; world oil, gas × PETRONAS production, palm price × volume, steel price × √industrial),
`ε = 0.5` for the equity-linked semis and tech drivers (1 otherwise), and `P_p = MYR/USD ÷ opening` for world-priced
lines or `(p_j/p_j0)^0.4 × (fx·usPrice ÷ opening)^0.6` for manufactures and services (supplying sector `j`). Non-commodity
goods are also scaled by partner access `exportAccess / opening`.
Policy gains: `won_p = X_p × (promotion_p + deals_p) + contracts_p`. Promotion: each programme's boost moves 1/150 a day
toward `1 − exp(−paid×365 / scale_k)` and lifts listed products by `max_p,k × boost` (credit insurance ×(1 + 3·slump));
costs post daily to `exportSupport` (40% fin, 20% tech, 40% cons purchases). Deals in force: `share_k × {10%, 20%} × ramp`
(180-day ramp). Contracts: `volume/365 × delivered × 0.5 × unit price ÷ signing spot` (LNG: a PETRONAS price hedge,
`volume/365 × (unit/spot − 1)`, with no volume). Only `won_p × domesticContent_p / price_j` enters the core model, as extra
real export demand for sector `j`; the rest is imported content in the ledger's intermediate imports.
Concessions in force remove `{0.15%, 0.3%} × importShare_k × 10 × ramp` (cap 5%) of the conceding sector's home demand
(procurement: ministry purchases only) to imports. Imports by end use index the core: intermediate ∝ input imports,
capital ∝ private investment (+ FDI equipment), consumption ∝ finished consumer imports, other goods ∝ goods exports,
services ∝ ½ nominal GDP + ½ goods imports. With no trade policy the core economy is unchanged (tested).
Deals: required offer `ask × (1.3 − relations/100)`; offer value `depth × (1 if the partner's preferred market else 0.6)`;
talks 120/180 days; collapse on a tariff dispute or relations < 40; in-force deals add 4 to the partner's relations target;
withdrawal costs 15 (in force) or 5 (talks). Buyer contracts: 2% bond in escrow; buyer pays at most
`1.04 − 0.002 × months × (1 − indexation)` × spot; delivery `clamp(1 − 2(util − 1), 0.5, 1)`; shortfall penalty 25% of the
undelivered value from the bond, then the treasury; buyer exits if the contract price exceeds spot by 40%.

## First-year inflation (D-078)
Until twelve monthly reports exist, `inflationYoY = (CPI/100) × (1 + π0)^((12 − m)/12) − 1` (and the same for core CPI), with
`m` the months elapsed and `π0` the 2% opening inflation assumption: the missing months of the year-ago comparison are
filled at the opening rate. At `m = 12` it equals the change since the opening; from month 13 the true year-on-year rate
applies. This replaces annualising the few months observed (`(CPI/100)^(12/m) − 1`), which multiplied one month's noise
by up to twelve and fed it to wage expectations, the MPC rule, household confidence and the stability score.
- **Validation after D-078** (`npm run multipliers`, 4 seeds): spending multiplier 0.80 / 0.75 (4q/8q), OPR +25bp −0.19%
  after 8q, Okun 0.30, oil +10% −0.45% (4q), levy multiplier 0.84, oil +50% −1.84% after ~200 days, RON95 removal −0.26%.
  **Known gap:** sacrifice ratio 4.19 (range 3.9–4.5 by seed) against the published 0.5–4, up from 3.3. The old annualised
  year-one reading over-reacted to every price move, which made rate rises look more disinflationary than they are; with
  anchored year-one expectations the same +100bp buys less disinflation. A wage–price recalibration would close it.

## Term length and Boom sandbox (D-079)
`mode.months ∈ {24, 36, 60, 120}`. With `mode.boom` (all values in `BOOM`, `src/data/boom.ts`):
- **Investment:** desired capital growth adds `0.12 × min(1, month/12) × min(1.3, ((1 − τ_j) ÷ (1 − 18%))²)`, where `τ_j` is the
  sector's effective corporate tax (D-139; `tests/boom-tax-push.test.ts`), capped at 60% a year (realistic cap 9%). Plans close
  60% of the gap a month. Credit supply is `min(capital/0.05 − loans, 12% × loans) × willingness`.
- **Productivity:** `productivity` and sector `capacity` both grow by an extra `28% × (0.5 + 0.5 × min(1.5, investment rate ÷ planned rate))`
  a year, per sector (D-140). Investment rate = this month's delivered investment × 12 ÷ capital; planned rate = depreciation +
  trend capital growth + the ramped capital push. Wages pass through 1.15× the capital-weighted realised gain. Anything that cuts
  investment (taxes, rates, reserve requirement, weak demand, rationed investment goods) therefore also slows productivity.
- **Income approval:** `62 + 120 × ln(real income per head ÷ (opening × (1 + 2.3% + 28%)^years))` (D-140).
- **Wages:** monthly growth adds `1.15 ×` the realised Boom productivity gain ÷ 12, capped at 4% a month.
- **Labour force:** adds 6% a year of trend growth and closes 50% of the gap to labour demand monthly. Population scales
  with the labour force. Weekly hiring speed is 0.12.
- **Exports:** `X_j × max(1, capacity_j/cap0_j)` (foreign demand follows capacity).
- **Ringgit:** `ln(MYR/USD)` adds `−0.35 × ln(max(1, realGDP/realGDP0))`, floor 1.00.
- **FDI:** pledge hazard ×4, size × (3 + 2 × years).
- **Central bank:** the output gap measures against potential growth plus 34% (28% productivity + 6% labour), so the
  central bank does not read the planned expansion as overheating.


## Safe time skip (D-083, PROJECT_SPEC §26)

Skip 15 days and Skip to month close are timing controls, not economic rules. They run whole hourly ticks through
`runHourTick` (`src/engine/skip.ts`) with no extra randomness, so the state after a skip equals the state after the same
number of game hours at normal speed. They need a paused clock, never touch the sub-hour clock accumulator, and do not turn
real time into game time. Stops: fresh critical alert, steered MPC meeting, deal/FDI offer closing within 3 days (once
per offer), term end. Tested in `tests/skip.test.ts`.

## Infrastructure capacity (Boom mode, D-084)

Three networks, each with a capacity index (opening load = 1.00, capacity 1.25) and a load index driven by smoothed real
GDP (housing: workforce and income per worker). Overload multiplies sector output capacity by
`max(0.35, 1/(1 + 1.2 × Σ weight × overload))`; the existing demand-versus-capacity logic then lifts prices and utilisation.
Capacity grows only through player orders (+0.25 × 1, 2 or 4) paid over the build time (power 1 month, transport 24,
housing 12) from the treasury's capex line; completion adds capacity. No randomness. Realistic campaigns have no
`infra` and are bit-for-bit unchanged. Tests: `tests/infrastructure.test.ts`.

**Boom FDI (D-087).** Boom pledges build in 1 month (`BOOM.fdiBuildMonths`), every kind gets +10 climate points (`BOOM.fdiAttractiveness`) and the weekly hazard is capped at 0.9. Realistic mode keeps the 9–30 month builds.

**Boom trade deals (D-088).** `BOOM.tradeDealGain` (0.25 / 0.5), `tradeTalkDays` (30 / 45), `tradeRampDays` (60), `tradeNeedScale` (0.5), `tradeOtherConcession` (0.9), `tradeRounds` (6). Realistic mode keeps the `DEAL_*` constants in `src/data/trade.ts`.

**PETRONAS outlook (D-089).** `petronasOutlook(state, dividend, capex)` replays the daily upstream formulas for 365 days on copies of cash, production and trailing capex (floor cut included). It reads but never writes state, and a test checks it lands within 20% of the year-end cash the real run produces.

**Boom max profit (D-090).** `BOOM.upsideEventsOnly` (D-094: only good events start, and they fade out), `exportMaxPrice` (1.30), `supplyMinPrice` (0.85); export shortfall penalties, buyer walk-aways, supplier price-shock failures and concession termination claims are off. Realistic mode keeps all of them.

- **Boom ledger:** trade-ledger product exports are multiplied by the same capacity reach the core uses (`exportReach`), so ledger and core trade stay consistent in Boom mode (D-091).

**Boom supply limits (D-099).** Month-close capital and capacity additions are `investmentMonthly × investmentDelivery(s)`, where delivery = Σₖ IGₖ·pₖ·min(1, outputₖ/demandₖ) ÷ Σₖ IGₖ·pₖ over the closing month (IG = investment-goods shares). `exportReach` uses `capacity × infra.mult` ÷ opening capacity. The trade ledger ships each non-commodity product at `served[sector]` = output ÷ demand of that day, and adds operating FDI plants' exports (`fdiExports × price`) split across the sector's products by base exports. Realistic campaigns: delivery and served are 1 unless a sector rations, and `exportReach` stays 1.

**Boom FX cap (D-093).** `BOOM.fxMaxDepreciationDaily` (0.0003) limits daily ringgit weakening in `updateExternal`.

**Boom events (D-094).** `BOOM.upsideEventsOnly`, `upsideEvents` (ringgit rally), `eventFadeDays` (45): only good events start, they surge in over 7 days and fade out linearly over the last 45 days (`aggregateMods`).

## Year-end review and budget outlook (D-107)

Read-only presentation over the closed monthly reports; no simulation rule changes. Year summary: real growth compares December's annualised real GDP with the previous December (or the opening level); deficit = revenue − outlays summed over the year's reports (borrowing and fund transfers excluded, as in the rating). Next-year outlook: revenue = trailing 12 months × (1 + last year's nominal growth, 0–30%); outlays = trailing non-operating outlays + proposed appropriations × 12 + December's operating overshoot of today's appropriations; debt/GDP adds the projected deficit; rating = `ratingScore` (the same formula as the monthly close). Service-quality target per line = `62 × (monthly / base / CPI)^0.6`, as in `ministryOutcomes`.

- **Hub policies (D-098):** `hqRegime`, `financialHub`, `freeZones`, `goldenVisa`, `tourismDrive` and `ringgitPush` follow the usual lever cycle (announce → effective → ramp). Fees post as `policyLevy`, spending as `policyGrant`. In a 12-month test with all on (seed 98, no events): ringgit 4.19 → 3.92 per US$, real growth 4.2% → 6.7%, FDI pledges 4 → 12, fees about RM1.4bn a month against about RM1.1bn of grants and promotion.
- **Regional projects (D-096):** `national` templates skip the KL-share discount in `completeProject`; otherwise they follow the same capex, asset-capitalisation and completion rules as the KL projects. A test checks that each completes and none is cancelled when cash is available.
- **Negotiations (D-097):** counterparties in deals and trade talks accept any in-range offer; talks take one month and the access gain phases in over one month.
- **Surplus sweep (D-145):** at each month close, cash above `SURPLUS_CASH_MONTHS` = 12 × that month's outlays (or the
  RM60tn ceiling, whichever is lower) is posted as `principal` (debt buyback) and the rest as `swfContribution` into fund MYR
  cash. Net worth is unchanged by the move; the fund then earns returns the idle cash did not.
- **Treasury ceiling (D-101):** `issueDebt` room is also limited by `TREASURY_LIMIT_MYR − treasury` (RM60tn). `sweepExcessCash` runs in the government month close after the cash-buffer rebuild: cash above the limit is posted as `principal` (debt buyback), and any remainder as `swfContribution` into fund MYR cash. Both are ordinary cash flows, so reconciliation holds.
- **Reconciliation in sen (D-102):** `reconcileMonth` opens from the previous report's `closingTreasuryMinor` and `closingDebtMinor` when present.
- **Hub fees and costs (D-103):** zone fee for sector j = `freeZones × 0.002 × GDP / 365 × share_j / 0.75` with share ind 0.3, tech 0.3, fin 0.15, subtracted from that sector's daily profit and posted as `policyLevy` (`hubFees`). `sectorTax` multiplies the corporate rate by `1 − freeZones × share_j × 0.8`. The golden visa multiplies the rent target by `1 + 0.02 × goldenVisa`. Financial-hub and visa fees remain `policyLevy` receipts from non-residents. 12-month test (seed 98, no events), each lever alone against none: free zones −RM0.74bn a month net (corporate tax −1.09bn, fees +0.35bn); golden visa +RM0.7bn a month net.
- **Boom scenarios (D-104):** `createGame` uses `balanced` whenever Boom is on.
- **Export contract premiums (D-105):** `exportContractFlows` returns `volume` = units × 0.5 × spot (new real demand, into `policyReal`) and `price` = units × (contract price − spot) plus the LNG hedge gain (ledger value only), where units = delivered RM-at-signing ÷ signing spot. `dailyExportContract` adds the same gap to the sector's profit, taxable profit and value added, and to nominal GDP.

**Boom power and supply offers (D-108).** Power-grid builds take 1 month (`NETWORK_SPECS.power.buildDays` = 30); transport and housing are unchanged. In Boom mode the fuel and steel supply offers return every quarterly cohort, not once in year two; realistic mode keeps its existing schedule.

**Boom build times and cost (D-109).** Projects 30–60 days (`projectBuildDays`), infrastructure power/housing 30 and transport 60 days at 25% of the realistic price (`BOOM.infraCostFactor`), sector capacity pipeline lag 2 months (`BOOM.capacityLagMonths`; new capacity is written to `pipeline[capacitySlot]`), policy-lever ramps ≤ 30 days, export promotion speed 1/30 a day. Realistic mode keeps the original values. Capex is paid from treasury cash first, then bridge bonds, and counts in outlays, the deficit and the rating.

**Boom company earnings (D-110).** For Malaysian-listed companies in Boom mode: labour cost index = `wageIndex ÷ sector productivity` (realistic: `wageIndex`); foreign-sales revenue term and volume term × `exportReach(sector)`. US-listed firms and realistic campaigns are unchanged.

**Petrol subsidy calibration (D-111).** `FUEL_MARKET0` = RM2.82/L (was 2.60), so the opening RON95 bill is about RM12bn a year; it is carved out of the Administration residual as before. The Economy window shows the modelled petrol and food bills beside official subsidy totals (`SUBSIDY_REFERENCE`).

**Boom bottlenecks (D-112).** Weekly labour step: if labour demand exceeds 98.5% of the workforce, `laborForce += weeklyMigration × (demand ÷ 0.96 − laborForce)`. A finished FDI plant (`fdi.ts`, `investment-deals.ts`) adds `amount × exportRatio ÷ 365 ÷ fdiCapacityUtil` to its sector's capacity. Realistic mode keeps the labour cap and adds no plant capacity.


**Fiscal reforms (D-114).** Module `src/engine/fiscal-levers.ts`; levers in `policy.ts`. All values are the lever's ramped setting (`leverValue`); investment-climate effects use the announced setting (`leverTarget`). Nothing happens unless the Malaysia policy model is on.

| Lever | Range (opening) | Upside | Downside |
| --- | --- | --- | --- |
| `retirementAge` | 60–67 (60), ramp 3 y | Pension saving 0.6 × 5% × (age − 60) of the transfers line | Labour supply: structural unemployment +0.2pp per year added (`ageingMismatch`, enters the labour-force pull in `economy.ts`); trust −30 × (age−60)/7; Gini +0.01 × (age−60)/7 |
| `pensionIndexation` | 0–1 (1), ramp 2 y | Saving 0.6 × 30% × (1 − x) | Lower retiree income (it comes out of `transfersPaid`, so household spending falls); trust −20 × (1 − x); Gini +0.015 × (1 − x) |
| `pensionMeansTest` | 0–0.5 (0), ramp 1 y | Saving 0.6 × 30% × x | Trust −15 × x/0.5; Gini −0.01 × x/0.5 |
| `subsidyTargeting` | 0–1 (0), ramp 180 d | Fuel and food subsidy bill × (1 − 0.35x) | The saving is charged back to households: pump price + `cut × bill ÷ FUEL_VOLUME` per litre (so `fuelPriceIndex` and CPI rise) and the food saving is added to `householdFuelBillDelta`; trust −20x, cut by up to 60% when cash aid reaches RM6bn |
| `cashAid` | RM0–10bn (0) | Paid to households each day on top of transfers; Gini −0.02 × aid/RM10bn | Costs the treasury the full amount |
| `topBandSurcharge` | 0–10pp (0) | Added to income above RM100,000 in `bandTax`, less avoidance `min(50%, 3 × rate)` | Investment climate −10 × x/0.1; trust −3 × x/0.1 (popular); Gini −0.03 × x/0.1. Needs the progressive income tax |
| `personalRelief` | RM8k–30k (13k) | Lower allowance raises tax | Higher allowance costs revenue; Gini −0.015 × (relief − 13k)/17k |
| `capitalGainsTax` | 0–30% (0), ramp 60 d | Receipts `r × 3% GDP × equityIndex × (1 − min(60%, 1.5r))`, paid out of household savings | Climate −12 × r/0.3; ringgit +1.5% log at 30%; trust −4 × r/0.3 |
| `wealthTax` | 0–2% (0), ramp 180 d | Receipts `r × 60% GDP × (1 − min(70%, 25r))` out of savings | Climate −20 × r/0.02; ringgit +2% log at 2%; Gini −0.03; trust −3 (popular) |
| `digitalLevy` | 0–8% (0) | Receipts `r × 4% GDP × 0.7`, split tech 70% / consumer 30% | A sector cost: half passed into that sector's price target (`÷ opening output`), half out of profit; climate −5 × r/0.08; trust −4 × r/0.08 |
| `propertyGainsTax` | 0–30% (0) | Receipts `r × 1.2% GDP × (1 − min(50%, 1.2r))` | Property-sector cost (same pass-through, so rents rise); climate −3 × r/0.3; trust −5 × r/0.3 |
| `transactionTax` | 0–0.5% (0) | Receipts `r × 120% GDP × (1 − min(80%, 150r))` | Financial-sector cost (same pass-through); climate −8 × r/0.005; ringgit +1% log at 0.5%; trust −2 |

Settlement. Pension and aid: `dailyGovernment` pays `transfers × (1 − pensionSavingShare) + cashAid ÷ 365` through the same `opex` posting as before (saving capped at 40% of the transfers line). Household taxes (capital gains, wealth) post to `policyLevy` in `dailyPolicy` and reduce `households.savings`. Business levies are charged to sectors in the daily production step, subtracted from profit, and posted to `policyLevy` there, so the ledger still reconciles. Approval: `fiscalTrustPain` is added to the trust pain in `updateSatisfaction`. Inequality: `fiscalGini` is added to the monthly Gini. Monthly counters `policy.mtd.{reformTax, pensionSaved, subsidySaved, cashAid}` feed the panel summary. The panel's per-lever estimate (`leverEstimate` in `policy-preview.ts`) is the annual treasury effect at full effect, all else equal, before second-round effects. Save schema 17 adds the levers (neutral) and the four counters.

**Sovereign rating (D-115, D-150).** `ratingCard` in `src/engine/rating.ts` scores four pillars in notches around neutral levels; implied rating = `12.5 + Σ pillars`, clamped to 0–20. Structural: credibility `(avg of fiscal and BNM credibility − 60) ÷ 15` (−2.5…+1.5), trust `(trust − 60) ÷ 25` (−1.5…+1). Macro: growth `(g − 4%) × 30` (−2…+1.2, neutral for the first six months), inflation `−|π − 2.5%| × 30` (≥ −1.5), unemployment `(3.5% − u) × 25` (−1.5…+0.5). Public finances: debt `−12 × max(0, D/Y − free)` (≥ −8; free 60%, or 30% outside the Malaysian profile), deficit `−50 × max(0, deficit − free)` (≥ −6; free 4.5%, 2.5% outside model 2; up to +0.6 for a surplus), interest/revenue `(14% − x) × 12` (−2.5…+0.6), arrears −6. External: reserve cover `(months of imports − 5) × 0.2` (−1.5…+1), trade balance `(x − 12%) × 6` (±1), ringgit `−12-month depreciation × 8` (−1.2…+0.4). The committee (`committee`) assigns the rating: downgrade gap 0.6, upgrade gap 0.9, 3 months between actions (arrears and downgrade gaps of 2+ skip the wait), two notches a step (arrears: straight to implied). Insolvency sets RD. Market access needs CCC; the insolvency exit needs BB. The Fiscal control tab shows the pillars and every factor next to the controls that move them. `ratingScore(s, debt, deficit, arrears)` is the implied rating for a hypothetical position (used by the year review outlook).

## Macroprudential tools and extra taxes (D-151)

All are policy levers (neutral at opening, schema 23) and act only in campaigns with policy levers enabled. Tightness: `ltv = (1 − cap)/0.4`, `dsr = (0.8 − cap)/0.5`, `prop = limit/0.5`, each 0–1. Household new-borrowing multiplier `clamp(1 − 0.45·ltv − 0.40·dsr − 0.25·prop, 0.15, 1)` applies to the 0.4%/month growth term of household credit demand, not to repayments. House-price fair value is multiplied by `1 − 0.10·ltv − 0.07·dsr − 0.08·prop − 0.02·years·(RPGT/0.30)`. The monthly default rate falls by `0.0008·ltv + 0.0006·dsr + 0.0003·prop`. Property-sector planned investment is multiplied by `1 − 0.35·prop`. Trust pain `4·ltv + 3·dsr + 2·prop` joins the fiscal trust term. Capital buffer in force `= ccyb × clamp(1 − max(0, defaults − 0.12%)/0.4%, 0, 1)`; it adds `0.2 × buffer` to the lending rate, multiplies credit willingness by `1 − 6 × buffer` and removes `min(30%, 12 × buffer)` of the credit-crunch penalty. Windfall tax: sector cost `r × max(0, 12 × last month's profit − 1.25 × opening annual profit) × (1 − min(40%, 0.6r)) ÷ 365` a day, passed half into prices like the other business levies. Sin tax: receipts `r × 4% GDP × (1 − min(45%, 0.8r))`, charged to the consumer sector, Gini `+0.008 × r/0.5`, trust `+3 × r/0.5`. Property-gains tax with holding `y` years: receipts `r × 1.2% GDP × (1 + 0.2y) × (1 − min(50%, 1.2r(1 + 0.1y)))`. Previews: `leverEstimate` gives the annual treasury effect of the three taxes at full effect.

## Financial regulation (D-152)

Policy-lever campaigns only. **AML score** `a` drifts `a += 0.08 × (target − a)` each close, target `= 25 + 55·(1 − e^(−(0.6bn + extra)/0.5bn)) + 12·act` (opening `a` = target with no extra spending and no act = 63.4). Yearly review: grey list if `a < 45`, removed at `a ≥ 55`. Effects: yield `+0.6%` on the list, else `−0.004%·(a − 63.4)` (±0.12%); climate `−15` on the list, else `0.15·(a − 63.4)` in −6…+4; bank lending spread `+0.4%` on the list; rating structural notches `(a − 63.4)/20` in −1.5…+1, −1 more on the list. Spending: `amlSpending + 0.0005·GDP·act + 0.0003·GDP·resolutionAct` a year buys local financial, technology and consumer services. **Deposit insurance**: coverage `0.55 + 0.42·(1 − e^(−(limit − 100k)/250k))`; monthly premium above the opening rate `(0.0006 + 0.0004·(cov − 0.55)/0.42 + 0.0005·act − opening)/12 × deposits` moves from bank reserves and capital to the fund. Bank stress `clamp((npl − base − 0.18%)/0.7% + max(0, 10% − capital ratio)/3%, 0, 1)`; run pressure on credit willingness `0.25 × stress × (1 − cov)/(1 − 0.74) × (1 − 0.3·act)`; moral hazard on the monthly default rate `0.0003·(cov − 0.74)/0.2 − 0.0002·act`. **Recapitalisation** when capital < 8% of loans: need `(8% − ratio) × loans`; with the act half is a bail-in (deposits become capital); then the fund pays, then the treasury (borrowing if short; posted as `emergency` outlay). Bank reserves and capital rise by the fund and treasury parts, so the bank identity holds. **Withholding tax** receipts `r × 1.5% GDP × (1 − min(70%, 3r))` a year, FX `+0.02 × r/0.2` (log), yield `+0.4% × r/0.2`, climate `−8 × r/0.2`. **GLC levy** `r × (PETRONAS subsidiary dividends + Khazanah dividend income)` a month, from the firms' cash to `soeDividend`; climate `−6 × r/0.5`, trust `+2 × r/0.5`. **Transaction tax** receipts × `min(1.6, 1 + 1.5·|ln equity index|)`; FX damping `+0.25 × r/0.5%`.

## House price index (D-118)

A one-number readout, not a market: `state.housing.index` (opening 100) in `src/engine/housing.ts`. It has no levers and uses no randomness, so it is deterministic for a seed in both realistic and Boom modes.

Each monthly close (before approval is updated) the index moves 10% of the way toward a **fair value**, by at most 2% of itself in a month, within 50–250. Fair value is 100 times:

- **Incomes:** wage index ^ 0.8.
- **Jobs:** 1 − 1.5 × (unemployment − opening unemployment).
- **Interest rates:** exp(−5 × (OPR − opening OPR)); +1pp of OPR is about −5%.
- **Property levy:** 1 − 2.5 × (levy − 4%); the 4% base is the opening commercial property levy.
- **FDI:** 1 + 3 × (trailing-12-month realised FDI ÷ GDP), capped at +8%.
- **Scarcity:** 1 + 0.6 × (property-sector utilisation − opening) + in Boom mode 0.6 × (housing load ÷ capacity − opening), the sum held to −12%…+15%. Overbuilt housing capacity pushes prices down; a full network pushes them up.

The opening references (OPR, unemployment, utilisation, housing load ÷ capacity) are stored in the state, so a new campaign starts exactly at fair value. The monthly report records `housingIndex` for the trend chart.

**Affordability** is price ÷ income against the opening: index/100 ÷ wage index. Up to 1.10× is "Affordable" (good), to 1.30× "Stretched" (watch), above that "Unaffordable" (bad). It is shown in the Economy window Summary ("Housing" card) with a small trend chart.

**Effect on play (mild by design):** when the ratio is above 1.30× the Affordability satisfaction component loses 30 points per 1.00 of excess, capped at 5 points. With the 0.15 weight that is at most 0.75 points of target satisfaction, so approval and the score move only slightly. Nothing else reads the index; rents, CPI, banks and the property sector are unchanged.

**Saves:** schema 18. Migration 17 → 18 gives older saves an index of 100 with today's OPR, unemployment, utilisation and housing load as references; older reports have no `housingIndex` and the chart starts from the upgrade.

All values are fictional game-balance numbers, not real market data.

## Reactive news and group polls (D-146)

**Display only.** Nothing in this section changes output, prices, approval, the score or the rng sequence.

**Reactions.** Each Monday the engine compares a snapshot (taxes in force, announced levers, OPR, total operating budget, MYR/USD, CPI inflation, unemployment, approval, house price index, MY index, the credit rating in whole notches and congested Boom networks) with the previous Monday's. Each change crossing its threshold, and each condition below, is a story quoting fictional public figures:

| Story | Trigger | Cooldown |
|---|---|---|
| Policy reaction | tax rate ±0.5 pt (income tax ±0.05×), minimum wage or worker levy ±RM50, cash aid +RM0.5bn, subsidy targeting +10 pts, top-earner/wealth taxes changed, carbon tax +RM5/t, a hub regime switched on, productivity programme +10 pts, OPR ±25bp, operating budget ±3% | none (the snapshot moves on) |
| Sector overheating | worst sector with utilisation > 115% (construction: "Contractors fully booked"); the story gives the unserved share 1 − 1/utilisation and the sector price change | 42 days per sector |
| House prices | index moved ≥ 6% over the last 13 Mondays | 60 days |
| Network congestion (Boom) | a network newly over capacity | none |
| Credit rating | whole notch changed | 90 days |
| Month close | inflation > 4% or < −0.5%; unemployment +0.3 pt or < 2.5%; MYR/USD ±3%; MY index ±8%; approval −4 pts; approval < 40 | 90 days per topic |

At most three stories are published per weekly or monthly pass. Quote variants are chosen by a deterministic hash of day, topic and voice.

**Group polls** (0–100, clamped). Base = weighted satisfaction components; then policy points against the opening settings:

| Group | Component weights | Policy points (ASSUMPTION) |
|---|---|---|
| B40 | jobs 0.30, income 0.25, housing 0.25, services 0.20 | −250 × Δconsumption levy; +8 × Δcash aid ÷ RM10bn; +4 × Δsubsidy targeting; +10 × Δminimum wage ÷ RM1,300 |
| M40 | income 0.30, housing 0.30, jobs 0.20, trust 0.10, stability 0.10 | −30 × Δincome-tax multiple; −150 × Δconsumption levy; −4 × Δsubsidy targeting; +6 × Δtax-free allowance ÷ RM17,000 |
| T20 | income 0.30, stability 0.30, trust 0.25, services 0.15 | −150 × Δtop-band surcharge; −1,000 × Δwealth tax; −40 × ΔCGT; −20 × Δincome-tax multiple; +20 × ln(MY index ÷ opening), ±15 |
| Business | stability 0.40, trust 0.30, jobs 0.30 | −150 × Δcorporate tax; −12 × Δminimum wage ÷ RM1,300; −8 × Δworker levy ÷ RM2,150; −8 if intake frozen; −8 × Δcarbon tax ÷ RM150; −400 × ΔOPR; demand 20 × (min(avg utilisation, 1) − 0.85) − 30 × max(0, avg utilisation − 1.1); +3 × productivity programme |
| Foreign investors | trust 0.40, stability 0.60 | +3 per rating notch; ringgit 30 × ln(opening ÷ MYR/USD), ±10; +3 per HQ/financial-hub/golden-visa regime, +6 × free zones; −8 hot-money controls, −10 × export conversion ÷ 75%; −2,000 × transaction tax − 20 × CGT; +15 × ln(MY index ÷ opening), ±10 |

The UI lists each group's largest drivers, with components shown as points against a neutral 60. Polls are recorded at each month close (last 36 kept). All people, organisations and quotes are fictional.

## Policy-to-company links (D-153)

Two direct channels from policy to listed Malaysian companies (`src/engine/company-links.ts`), on top of sector demand:

- **Pump fuel:** a firm's energy-cost index is `(1 − f)·oil index + f·pump-price index`. `f` is the pump-fuel share of its energy bill (Westports 0.5, Gamuda 0.45, SD Guthrie and KLK 0.35, Sunway 0.2, Sime Darby 0.15). The pump-price index (`fuelPriceIndex`) rises with subsidy targeting and is capped by the fuel ceiling, so a ceiling cushions an oil spike. Neutral at the opening (index 1).
- **Sector levies:** carbon charge (`carbonCost × output`) plus `sectorTaxDaily` (digital, property gains, transaction, sin, windfall) fall on the sector; a listed firm bears `levy × revenue share of the sector` (capped at 25%), added to other costs daily. Zero with no levy.

Fictional game-balance numbers. At maximum settings single-name earnings move about −2% to −13%.

## Regulated electricity tariff (D-154)

`electricityTariff` (−20% to +30%) scales the utility sector's price target by `1 + tariff`, so it flows to CPI, to other sectors through the input-output costs, and to Tenaga's revenue. When the tariff is below today's level the treasury pays Tenaga a quarter of the revenue the cut removes at constant volumes (`tariffCompensationAnnual`, RM53bn × 95% domestic share × 25% × the cut), as a subsidy outflow credited to Tenaga's revenue. Trust, climate and inequality terms are in `fiscal-levers.ts`. Neutral at 0.
