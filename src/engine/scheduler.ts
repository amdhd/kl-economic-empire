import { money } from '../utils/format';
import { dailyDeals } from './deals';
import { applyPlans, automaticFx } from './policy-controls';
import { recentIncomeTrend } from './household-behavior';
import { baselineFor, budgetFor, nationalV2, trendFor } from '../data/economic-baseline';
import { updateFiscal } from './fiscal-rules';
import { dailyResources, monthCloseSoe } from './soe';
import { fiscalGini } from './fiscal-levers';
import { dailyPolicy, monthClosePolicy } from './policy';
import { dailyFdi, monthCloseFdi, operatingStock, weeklyFdi } from './fdi';
import { monthCloseStanding } from './standing';
import { coreCpiOf, updateWorld, weeklyWorld } from './world';
// Deterministic hourly tick. Ordering within a tick (see docs/decisions.md D-004):
//   1. advance clock one hour
//   2. if a KL day boundary was crossed: settle the day that just ENDED (external → government →
//      households/sectors → companies), then weekly (Mon) and monthly (1st) closes for the period
//      that just ended. Cursors make each boundary idempotent.
//   3. apply player policies whose effective time has arrived (after the close, so a tax rise
//      effective 1 Feb never taxes January)
//   4. exchange sessions, price discovery, queued order execution
//   5. campaign-end check (exactly once)
import { SECTOR_IDS } from '../data/economic-baseline';
import type { GameState, MonthlyReport, SectorId } from '../types/game';
import { BASE_NPL, monthCloseBank } from './banks';
import { monthCloseRegulation } from './regulation';
import { monthCloseCentralBank } from './central-bank';
import { dailyCompanies, monthCloseCompanies } from './companies';
import { monthCloseHousing } from './housing';
import { dailyInfra } from './infrastructure';
import { daily, monthClose as economyMonthClose, resetMonthToDate, weekly } from './economy';
import { expireEvents, weeklyEvents } from './events';
import { aggregateMods, updateExternal, type AggregatedMods } from './external';
import { applyDuePolicies, dailyGovernment, debtMYR, monthCloseGovernment, outlaysOf, revenueOf, treasuryMYR } from './government';
import { computeScore, outcomeLabel, publicNetWorth, unemploymentRate, updateSatisfaction } from './indicators';
import { isOpen } from './market-calendar';
import { expireOrders, monthCloseFund, navMYR, processQueuedOrders, receiveDividends } from './sovereign-fund';
import { hourlyMarket } from './stock-market';
import { reconcileMonth } from './reconciliation';
import { daysInMonth, klDay, klDayStartMin, klParts, monthKey, monthKeyLabel } from './time';
import { surchargeEquivalent } from './income-tax';
import { BOOM, boomOn } from '../data/boom';
import { monthCloseTradeBook, prepareTradeDay, recordTradeDay } from './trade-book';
import { clamp, news, pushBounded } from './util';
import { monthCloseReactions, weeklyReactions } from './reactions';

export function runHourTick(s: GameState): void {
  if (s.scheduler.campaignEnded) return;
  s.clock.hour += 1;
  s.scheduler.ticks += 1;
  const t = s.clock.hour * 60;
  const p = klParts(t);
  const today = klDay(t);

  if (p.hour === 0 && today > s.scheduler.lastDay) {
    const settledMods = settleDay(s, today - 1);
    s.scheduler.lastDay = today;
    if (p.weekday === 1 && today > s.scheduler.lastWeekDay) {
      weekly(s);
      weeklyEvents(s, today);
      weeklyWorld(s, today);
      weeklyFdi(s, today);
      weeklyReactions(s, today);
      s.scheduler.lastWeekDay = today;
    }
    const mk = monthKey(p.year, p.month);
    if (p.day === 1 && mk > s.scheduler.lastMonthKey) {
      closeMonth(s, mk - 1, settledMods);
      s.scheduler.lastMonthKey = mk;
    }
  }

  applyPlans(s);
  applyDuePolicies(s);
  hourlyMarket(s, t);
  for (const ex of ['MY', 'US'] as const) if (isOpen(ex, t)) processQueuedOrders(s, ex, t);
  expireOrders(s, t);

  if (s.clock.hour >= s.clock.endHour) endCampaign(s);
}

/**
 * Year-one inflation (D-078). Until twelve monthly reports exist there is no year-ago price level, so the missing months
 * are filled with the opening inflation assumption (prices rising at `opening` a year before the campaign; index 100 at
 * the opening). One month's price change is therefore not multiplied by twelve. At twelve months this is exactly the
 * change since the opening, and from month thirteen the true year-on-year rate takes over.
 */
export function firstYearInflation(index: number, months: number, opening: number): number {
  return (index / 100) * Math.pow(1 + opening, (12 - months) / 12) - 1;
}

/** Output gap vs the potential path from the baseline (last closed month): 3.5%/yr, or the model-3 trend. */
export function outputGap(s: GameState): number {
  const r = s.reports[s.reports.length - 1];
  if (!r) return 0;
  const days = daysInMonth(Math.floor(r.monthKey / 12), (r.monthKey % 12) + 1);
  // Boom mode (D-079): potential output includes the boom's productivity and labour growth, so the central bank does not
  // read the planned expansion itself as overheating.
  const growth = trendFor(s).potentialGrowth + (boomOn(s) ? BOOM.productivity + BOOM.laborForceGrowth : 0);
  const potential = (s.baseline.realGdpAnnual / 365) * Math.pow(1 + growth, s.reports.length / 12);
  return r.realGdp / days / potential - 1;
}

function settleDay(s: GameState, day: number): AggregatedMods {
  const p = klParts(klDayStartMin(day + 1));
  const mods = aggregateMods(s, day);
  updateExternal(s, mods, s.indicators.inflationYoY, p.day, p.month, outputGap(s));
  automaticFx(s);
  updateWorld(s, day);
  const gov = dailyGovernment(s, day);
  const res = dailyResources(s, gov.purchases);
  // Schema 9: policy programmes and FDI build-out buy domestic output; imported FDI equipment is recorded as imports.
  dailyPolicy(s, gov.purchases);
  const fdiImports = dailyFdi(s, gov.purchases).imports;
  s.trade.mtdImports += fdiImports;
  dailyDeals(s, day, gov.purchases, gov.paidFraction);
  prepareTradeDay(s, day, gov.purchases);
  const e = daily(s, mods, gov);
  e.gdpNominal += res.gdpNominal;
  recordTradeDay(s, { inputImports: e.inputImports, consumerImports: e.consumerImports, displaced: e.displaced, served: e.served, fdiImports, gdpNominal: e.gdpNominal });
  s.world.mtd.resourceVa += res.gdpNominal;
  e.gdpReal += res.gdpReal;
  // Households track listed-equity prices with a lag of a few weeks (wealth effect input).
  if (nationalV2(s)) s.households.equityIndex += 0.05 * (s.market.indices.MY.value / 1000 - s.households.equityIndex);
  dailyCompanies(s, day);
  dailyInfra(s, e.gdpReal);
  // Every agent receives the last valid day's shock before expiry.
  expireEvents(s, day + 1);
  s.scheduler.mtdGdpNominal += e.gdpNominal;
  s.scheduler.mtdGdpReal += e.gdpReal;
  s.scheduler.mtdDays += 1;
  s.indicators.unemployment = unemploymentRate(s);
  const nav = navMYR(s);
  pushBounded(s.fund.navHistory, { t: day, nav: Math.round(nav * 100) }, 800);
  pushBounded(s.daily, {
    t: day,
    treasury: treasuryMYR(s.government),
    nav,
    debt: debtMYR(s.government),
    cpi: s.indicators.cpi,
    unemployment: s.indicators.unemployment,
    approval: s.indicators.approval,
    fx: s.external.myrPerUsd,
    gdpRunRate: e.gdpNominal * 365,
  }, 800);
  return mods;
}

function closeMonth(s: GameState, key: number, mods: AggregatedMods): void {
  const BASELINE = baselineFor(s);
  const y = Math.floor(key / 12);
  const m = (key % 12) + 1;
  const dim = daysInMonth(y, m);
  const today = s.scheduler.lastDay;
  const prev = s.reports[s.reports.length - 1];
  const navBefore = prev ? prev.fundNav : s.scheduler.startNav;
  const flowsBefore = prev ? prev.fundNetFlows : 0;

  const divs = monthCloseCompanies(s, key);
  // dividends are paid to holders at the close of the declaring month
  receiveDividends(s, divs);
  monthCloseFund(s);
  const palmTax = monthCloseSoe(s, key, divs, Math.max(1, s.scheduler.mtdDays));
  monthCloseCentralBank(s); // before the government close so its remittance falls inside this month's flows
  const govClose = monthCloseGovernment(s, palmTax);

  const ind = s.indicators;
  const days = Math.max(1, s.scheduler.mtdDays);
  const nominal = s.scheduler.mtdGdpNominal;
  const real = s.scheduler.mtdGdpReal;
  ind.nominalGdpAnnual = (nominal * 365) / days;
  ind.realGdpAnnual = (real * 365) / days;
  const yearAgo = s.reports.length >= 12 ? s.reports[s.reports.length - 12] : undefined;
  const months = s.reports.length + 1;
  if (yearAgo) {
    ind.inflationYoY = ind.cpi / yearAgo.cpi - 1;
    ind.realGrowthYoY = ind.realGdpAnnual / ((yearAgo.realGdp * 365) / daysInMonth(Math.floor(yearAgo.monthKey / 12), (yearAgo.monthKey % 12) + 1)) - 1;
  } else {
    ind.inflationYoY = firstYearInflation(ind.cpi, months, BASELINE.inflationTarget);
    // First year: growth vs the starting level (annualising a few months exaggerates noise).
    ind.realGrowthYoY = ind.realGdpAnnual / s.baseline.realGdpAnnual - 1;
  }
  ind.inflationMoM = prev ? ind.cpi / prev.cpi - 1 : ind.cpi / 100 - 1;
  const u = unemploymentRate(s);
  ind.unemployment = u;
  // Core inflation excludes administered pump prices, whose direct real-income effect households already
  // feel through the fuel bill (model 2); behavioural spending responses key off core inflation.
  const coreCpi = nationalV2(s) ? coreCpiOf(s) : ind.cpi;
  const coreYearAgo = yearAgo?.coreCpi;
  const coreInflation = !nationalV2(s) ? ind.inflationYoY : coreYearAgo ? coreCpi / coreYearAgo - 1 : yearAgo ? ind.inflationYoY : firstYearInflation(coreCpi, months, BASELINE.inflationTarget);

  const hh = s.households;
  const cpiF = ind.cpi / 100;
  const realDispPerCap = ((hh.mtd.disposable / cpiF) * (365 / days)) / hh.population;
  const rentBurden = hh.mtd.rent / Math.max(hh.mtd.disposable, 1);
  const incomeTrend = recentIncomeTrend(s, realDispPerCap);

  monthCloseBank(s, mods, u);
  monthCloseRegulation(s, BASE_NPL);
  economyMonthClose(s, ind.inflationYoY, u, incomeTrend, days, coreInflation);
  monthCloseHousing(s);
  updateSatisfaction(s, realDispPerCap, rentBurden, ind.inflationYoY);

  ind.debtToGdp = debtMYR(s.government) / ind.nominalGdpAnnual;
  const g = govClose.flows;
  const revenue = revenueOf(g);
  const spend = outlaysOf(g);
  ind.deficitToGdp = ((spend - revenue) * (365 / days)) / ind.nominalGdpAnnual;
  ind.publicNetWorth = publicNetWorth(s);
  const tax = s.government.policies.tax;
  ind.gini = clamp(0.4 + 0.6 * (tax.consumption - 0.04) - 1.0 * (surchargeEquivalent(s) - 0.02) - 0.03 * (s.government.policies.budget.transfers / budgetFor(s).transfers - 1) + 0.5 * (u - BASELINE.unemployment) + fiscalGini(s), 0.25, 0.6);

  const gdpBySector = {} as Record<SectorId, number>;
  let investment = 0;
  for (const j of SECTOR_IDS) {
    gdpBySector[j] = s.sectors[j].mtd.va;
    investment += s.sectors[j].investmentMonthly;
  }
  const nav = navMYR(s);
  const label = monthKeyLabel(key);
  const report: MonthlyReport = {
    monthKey: key,
    label,
    nominalGdp: nominal,
    realGdp: real,
    gdpBySector,
    resourceGdp: s.world.mtd.resourceVa,
    cpi: ind.cpi,
    coreCpi,
    inflationYoY: ind.inflationYoY,
    unemployment: u,
    employment: hh.employed,
    wageIndex: hh.wageIndex,
    realDisposablePerCapita: realDispPerCap,
    gov: g,
    developmentPaid: s.government.mtdDevelopmentPaid ?? 0,
    reconciliation: reconcileMonth(prev, g, s.government.treasury, s.government.debt, { treasury: s.baseline.openingTreasury, debt: s.baseline.openingDebt }),
    treasury: treasuryMYR(s.government),
    debt: debtMYR(s.government),
    bondYield: s.government.bondYield,
    fundNav: nav,
    fundNetFlows: s.fund.totalInjectedMYR - s.fund.totalWithdrawnMYR,
    fundReturnMoM: navBefore > 0 ? (nav - (s.fund.totalInjectedMYR - s.fund.totalWithdrawnMYR - flowsBefore)) / navBefore - 1 : 0,
    approval: ind.approval,
    housingIndex: s.housing.index,
    investment,
    newLoans: s.bank.mtdNewLoans,
    npl: s.bank.nplRate,
    myrPerUsd: s.external.myrPerUsd,
    indexMY: s.market.indices.MY.value,
    indexUS: s.market.indices.US.value,
    events: s.events.log.filter((e) => e.startDay >= today - dim && e.startDay < today).map((e) => e.title),
    policies: s.policyLog.filter((p) => p.atMin >= klDayStartMin(today - dim) && p.atMin < klDayStartMin(today)).map((p) => p.label),
    notes: [],
    score: ind.score,
  };
  report.notes = explainMonth(s, report, prev, govClose.corporateTax);
  // Long campaigns (D-079) keep every monthly report: months elapsed are counted from this list.
  pushBounded(s.reports, report, 130);
  if (nationalV2(s)) updateFiscal(s, key, outputGap(s));
  monthCloseStanding(s, key, s.trade.mtdExports, days);
  ind.score = computeScore(s);
  report.score = ind.score;
  news(s, {
    kind: 'report',
    tone: ind.realGrowthYoY >= 0.03 && ind.approval >= 55 ? 'good' : ind.realGrowthYoY < 0.01 || ind.approval < 45 ? 'bad' : 'neutral',
    title: `${label} report: GDP ${(ind.realGrowthYoY * 100).toFixed(1)}% real, CPI ${(ind.inflationYoY * 100).toFixed(1)}%, jobless ${(u * 100).toFixed(1)}%`,
    body: report.notes.slice(0, 3).join(' '),
  });
  monthCloseReactions(s, key);

  s.trade.history.push({ monthKey: key, exports: s.trade.mtdExports, imports: s.trade.mtdImports, tariff: g.importTariff, support: g.exportSupport });
  monthClosePolicy(s, operatingStock(s, 'datacentre'));
  monthCloseFdi(s, key);
  monthCloseTradeBook(s, key);
  s.trade.history = s.trade.history.slice(-60);
  s.trade.mtdExports = 0;
  s.trade.mtdImports = 0;
  s.world.mtd = { fuelSubsidy: 0, wheatSubsidy: 0, palmDuty: 0, steelDuty: 0, bilateralDuty: 0, resourceVa: 0 };
  resetMonthToDate(s);
  s.scheduler.mtdGdpNominal = 0;
  s.government.mtdDevelopmentPaid = 0;
  s.scheduler.mtdGdpReal = 0;
  s.scheduler.mtdDays = 0;
}

/** Plain-language causal notes for the monthly report. */
function explainMonth(s: GameState, r: MonthlyReport, prev: MonthlyReport | undefined, corporateTax: number): string[] {
  const BASELINE = baselineFor(s);
  const notes: string[] = [];
  const e = s.external;
  if (prev) {
    // Compare per day (D-143), so a 28-day February is not reported as a fall in output.
    const days = (m: MonthlyReport) => daysInMonth(Math.floor(m.monthKey / 12), (m.monthKey % 12) + 1);
    const dr = days(r), dp = days(prev);
    const dGdp = (r.realGdp / dr) / (prev.realGdp / dp) - 1;
    let best: SectorId = 'fin';
    let bestD = 0;
    for (const j of SECTOR_IDS) {
      // Value-added change at this month's length: the 30-day equivalent of the per-day move.
      const d = (r.gdpBySector[j] / dr - prev.gdpBySector[j] / dp) * 30;
      if (Math.abs(d) > Math.abs(bestD)) {
        bestD = d;
        best = j;
      }
    }
    notes.push(`Real output per day ${dGdp >= 0 ? 'rose' : 'fell'} ${(Math.abs(dGdp) * 100).toFixed(1)}% on the month (adjusted for month length); the biggest mover was ${best} (${bestD >= 0 ? '+' : '−'}${money(Math.abs(bestD))} value added per 30 days).`);
    if (Math.abs(r.gov.taxCorporate - prev.gov.taxCorporate) > 0.08 * prev.gov.taxCorporate) notes.push(`Corporate tax receipts ${r.gov.taxCorporate > prev.gov.taxCorporate ? 'rose' : 'fell'} to ${money(corporateTax)} at a ${(s.government.policies.tax.corporate * 100).toFixed(0)}% rate.`);
    if (r.investment < prev.investment * 0.97) notes.push(`Private investment plans were cut ${(100 - (r.investment / prev.investment) * 100).toFixed(1)}% — after-tax returns, credit (${(s.bank.firmCreditRatio * 100).toFixed(0)}% of demand met) or lending rates (${(s.bank.lendingRate * 100).toFixed(2)}%) weighed.`);
    if (r.investment > prev.investment * 1.03) notes.push(`Private investment plans rose ${((r.investment / prev.investment - 1) * 100).toFixed(1)}% on stronger returns and capacity pressure.`);
  }
  if (e.oil > 1.15) notes.push(`Oil is ${((e.oil - 1) * 100).toFixed(0)}% above normal, pushing utility and transport costs into CPI.`);
  if (e.myrPerUsd > BASELINE.myrPerUsd * 1.04) notes.push(`A weaker ringgit (${e.myrPerUsd.toFixed(2)}/USD) raises import prices but lifts the MYR value of US holdings.`);
  if (s.government.daysInArrears > 0) notes.push('The treasury is in arrears: unpaid obligations are eroding services and trust.');
  if (r.gov.borrowing > 0) notes.push(`${money(r.gov.borrowing)} of bonds were issued at ~${(s.government.bondYield * 100).toFixed(2)}%.`);
  if (r.fundReturnMoM !== 0) notes.push(`SWF return ${r.fundReturnMoM >= 0 ? '+' : ''}${(r.fundReturnMoM * 100).toFixed(2)}% for the month (market moves, FX, dividends and fees; treasury transfers excluded).`);
  return notes;
}

function endCampaign(s: GameState): void {
  if (s.scheduler.campaignEnded) return;
  s.scheduler.campaignEnded = true;
  s.clock.paused = true;
  s.clock.subHourMs = 0;
  s.indicators.publicNetWorth = publicNetWorth(s);
  s.indicators.score = computeScore(s);
  const o = outcomeLabel(s);
  news(s, { kind: 'system', tone: o.won ? 'good' : 'neutral', title: `Campaign complete — score ${s.indicators.score.total.toFixed(0)}/100`, body: o.text });
}
