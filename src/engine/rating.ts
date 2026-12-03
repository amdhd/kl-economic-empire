import type { GameState, RatingCard, RatingFactor, RatingOutlook, RatingPillar } from '../types/game';
import { amlRatingNotches } from './aml';
import { clamp } from './util';

/**
 * Sovereign credit rating in the style of the large agencies (Fitch's Sovereign Rating Model, S&P and Moody's scorecards):
 * four pillars (structural, macroeconomic, public finances, external finances) are scored in notches, a committee moves the
 * assigned rating only when the implied rating has clearly left it, and an outlook says which way the next move is likelier.
 * The agency, its scale and all figures are a fictional simulation (D-150).
 */

/** 21-notch long-term foreign-currency scale, worst first. Index = notch. */
export const RATING_SCALE = ['D', 'RD', 'C', 'CC', 'CCC', 'B−', 'B', 'B+', 'BB−', 'BB', 'BB+', 'BBB−', 'BBB', 'BBB+', 'A−', 'A', 'A+', 'AA−', 'AA', 'AA+', 'AAA'] as const;
export const MAX_NOTCH = RATING_SCALE.length - 1;
/** BBB− and above is investment grade. */
export const INVESTMENT_GRADE = 11;
/** Opening rating of a Malaysian campaign: BBB+ with a stable outlook (D-150). */
export const OPENING_NOTCH = 13;
/** Lowest notch with market access (CCC); below it new bonds cannot be placed. */
export const MARKET_ACCESS_NOTCH = 4;
/** Notch an insolvent government must regain (BB) before the default flag can clear (D-136). */
export const INSOLVENCY_EXIT_NOTCH = 9;

/** The committee acts when the implied rating is this many notches above (upgrade) or below (downgrade) the assigned one. */
export const UPGRADE_GAP = 0.9;
export const DOWNGRADE_GAP = 0.6;
/** An outlook is assigned when the implied rating is this far from the assigned one but short of an action. */
export const OUTLOOK_GAP = 0.5;
/** Months between ordinary rating actions; arrears and downgrade gaps of 2+ notches skip the wait. */
export const REVIEW_MONTHS = 3;
export const MAX_NOTCH_STEP = 2;

export const ratingLabel = (notch: number) => RATING_SCALE[clamp(Math.round(notch), 0, MAX_NOTCH)];
export const isInvestmentGrade = (notch: number) => Math.round(notch) >= INVESTMENT_GRADE;

/** Fiscal inputs the scorecard takes from the caller, so the year review and the Fiscal tab can ask "what if". */
export interface RatingInputs {
  debtToGdp: number;
  /** Deficit as a share of GDP over the trailing 12 months (negative = surplus). */
  deficit: number;
  arrears: 0 | 1;
  /** Interest paid ÷ revenue over the trailing months. */
  interestToRevenue: number;
}

/** Notches added to the pillar sum so a campaign opening lands on `OPENING_NOTCH`; the agencies' "qualitative overlay". */
export const OVERLAY = 12.5;

const pct = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`;
const factor = (id: string, label: string, value: string, notches: number, note: string): RatingFactor => ({ id, label, value, notches: +notches.toFixed(3), note });
const pillar = (id: RatingPillar['id'], label: string, factors: RatingFactor[]): RatingPillar => ({ id, label, notches: +factors.reduce((a, f) => a + f.notches, 0).toFixed(3), factors });

/** Debt/GDP at which the debt factor is neutral, and the deficit "free" level (share of GDP). */
export function fiscalAnchors(s: GameState) {
  const national = s.baseline.profile === 'malaysia';
  return { debtFree: national ? 0.6 : 0.3, deficitFree: national ? 0.045 : 0.025 };
}

/** Months of imports the usable FX reserves cover, or null before any imports are recorded. */
export function reserveCover(s: GameState): number | null {
  const hist = s.trade.history.slice(-3);
  if (!hist.length) return null;
  const importsUsd = hist.reduce((a, h) => a + h.imports, 0) / hist.length / s.external.myrPerUsd;
  return importsUsd > 0 ? s.centralBank.usdReserves / 100 / importsUsd : null;
}

/** Trailing trade balance as a share of GDP, or null before 3 months of history. */
export function tradeBalance(s: GameState): number | null {
  const hist = s.trade.history.slice(-12);
  if (hist.length < 3) return null;
  const net = hist.reduce((a, h) => a + h.exports - h.imports, 0) * (12 / hist.length);
  return net / Math.max(s.indicators.nominalGdpAnnual, 1e9);
}

/** Ringgit change against the dollar over up to 12 months (positive = depreciation), or null before 6 months. */
export function fxChange(s: GameState): number | null {
  const past = s.reports[Math.max(0, s.reports.length - 12)];
  if (!past || s.reports.length < 6) return null;
  return s.external.myrPerUsd / past.myrPerUsd - 1;
}

/** The full scorecard: pillars → implied rating. Pure and deterministic. */
export function ratingCard(s: GameState, inp: RatingInputs): RatingCard {
  const ind = s.indicators;
  const { debtFree, deficitFree } = fiscalAnchors(s);

  const credibility = (s.fiscal.credibility + s.centralBank.credibility) / 2;
  const structural = pillar('structural', 'Structural features', [
    factor('credibility', 'Policy credibility', credibility.toFixed(0), clamp((credibility - 60) / 15, -2.5, 1.5), 'Fiscal-rule and central-bank credibility (0–100); 60 is neutral'),
    factor('aml', 'AML / FATF standing', s.regulation && s.policy?.enabled ? `${s.regulation.amlIndex.toFixed(0)}/100${s.regulation.greyListed ? ' (grey list)' : ''}` : 'n/a', amlRatingNotches(s), 'Anti-money-laundering effectiveness; neutral at the opening score, −1 notch on the grey list'),
    factor('trust', 'Public trust', ind.satisfaction.trust.toFixed(0), clamp((ind.satisfaction.trust - 60) / 25, -1.5, 1), 'Trust in institutions (0–100); 60 is neutral'),
  ]);

  const macro = pillar('macro', 'Macroeconomic performance', [
    // Growth since the start is only a few months of data at first, so it scores neutral until half a year has closed.
    factor('growth', 'Real GDP growth', s.reports.length < 6 ? 'n/a' : pct(ind.realGrowthYoY), s.reports.length < 6 ? 0 : clamp((ind.realGrowthYoY - 0.04) * 30, -2, 1.2), 'Neutral at 4% a year'),
    factor('inflation', 'Inflation', pct(ind.inflationYoY), -clamp(Math.abs(ind.inflationYoY - 0.025) * 30, 0, 1.5), 'Neutral at 2.5%; either side costs notches'),
    factor('unemployment', 'Unemployment', pct(ind.unemployment), clamp((0.035 - ind.unemployment) * 25, -1.5, 0.5), 'Neutral at 3.5%'),
  ]);

  const publicFinance = pillar('public', 'Public finances', [
    factor('debt', 'Government debt / GDP', pct(inp.debtToGdp), -clamp(12 * Math.max(0, inp.debtToGdp - debtFree), 0, 8), `Free up to ${pct(debtFree, 0)}; about 1 notch per 8 points above`),
    factor('deficit', 'Budget deficit / GDP', pct(inp.deficit), -clamp(50 * Math.max(0, inp.deficit - deficitFree), 0, 6) + (s.reports.length >= 3 ? clamp(8 * Math.max(0, deficitFree - inp.deficit), 0, 0.6) : 0), `Free up to ${pct(deficitFree)}; about 1 notch per 2 points above`),
    factor('interest', 'Interest / revenue', pct(inp.interestToRevenue), clamp((0.14 - inp.interestToRevenue) * 12, -2.5, 0.6), 'Neutral at 14% of revenue'),
    factor('arrears', 'Payment arrears', inp.arrears ? 'yes' : 'none', inp.arrears ? -6 : 0, 'Unpaid government obligations are a default signal'),
  ]);

  const cover = reserveCover(s);
  const tb = tradeBalance(s);
  const fx = fxChange(s);
  const external = pillar('external', 'External finances', [
    factor('reserves', 'FX reserve cover', cover === null ? 'n/a' : `${cover.toFixed(1)} months`, cover === null ? 0 : clamp((cover - 5) * 0.2, -1.5, 1), 'Months of imports covered by usable FX reserves; neutral at 5'),
    factor('trade', 'Trade balance / GDP', tb === null ? 'n/a' : pct(tb), tb === null ? 0 : clamp((tb - 0.12) * 6, -1, 1), 'Neutral at a 12% surplus (trade is large against GDP here)'),
    factor('fx', 'Ringgit, 12 months', fx === null ? 'n/a' : `${fx >= 0 ? '−' : '+'}${Math.abs(fx * 100).toFixed(1)}%`, fx === null ? 0 : clamp(-fx * 8, -1.2, 0.4), 'Depreciation signals external pressure'),
  ]);

  const pillars = [structural, macro, publicFinance, external];
  const implied = clamp(OVERLAY + pillars.reduce((a, p) => a + p.notches, 0), 0, MAX_NOTCH);
  return { implied: +implied.toFixed(3), pillars };
}

export interface Committee {
  rating: number;
  outlook: RatingOutlook;
  /** True when this review changed the assigned rating. */
  moved: boolean;
  /** Notches moved (positive = upgrade). */
  step: number;
}

/** Outlooks are sticky: one is assigned at `OUTLOOK_GAP` and only withdrawn once the gap has shrunk to half of it, so it does not flicker. */
function outlookFor(gap: number, prev: RatingOutlook): RatingOutlook {
  if (gap >= OUTLOOK_GAP) return 'positive';
  if (gap <= -OUTLOOK_GAP) return 'negative';
  if (prev === 'positive' && gap > OUTLOOK_GAP / 2) return 'positive';
  if (prev === 'negative' && gap < -OUTLOOK_GAP / 2) return 'negative';
  return 'stable';
}

/**
 * The committee: given the assigned rating and the implied one, decide the new rating and outlook.
 * Hysteresis keeps the rating from flickering: a change needs a clear gap, a 3-month wait since the last action
 * (waived for arrears or a downgrade gap of 2+ notches), and moves at most two notches at a time.
 */
export function committee(assigned: number, implied: number, monthsSinceAction: number, arrears: boolean, prevOutlook: RatingOutlook = 'stable'): Committee {
  const gap = implied - assigned;
  const need = gap > 0 ? UPGRADE_GAP : DOWNGRADE_GAP;
  const urgent = arrears || gap <= -2; // only bad news skips the wait: upgrades are always slow
  const mayAct = monthsSinceAction >= REVIEW_MONTHS || urgent;
  if (Math.abs(gap) >= need && mayAct) {
    // Arrears are a default: the agency goes straight to the implied rating. Otherwise at most two notches a time.
    const limit = arrears ? MAX_NOTCH : MAX_NOTCH_STEP;
    const step = clamp(Math.round(gap), -limit, limit) || Math.sign(gap);
    const rating = clamp(assigned + step, 0, MAX_NOTCH);
    const left = implied - rating;
    // A residual gap that still points the same way keeps the outlook open.
    return { rating, outlook: outlookFor(left, 'stable'), moved: rating !== assigned, step: rating - assigned };
  }
  return { rating: assigned, outlook: outlookFor(gap, prevOutlook), moved: false, step: 0 };
}
