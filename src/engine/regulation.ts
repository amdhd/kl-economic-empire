// Financial regulation (D-152): the AML/FATF standing, deposit insurance and bank resolution. Pure and deterministic:
// no randomness. All of it applies only in campaigns with policy levers (model 3); the opening settings reproduce the
// older behaviour exactly (no premium above the opening one, no spending, no grey list). Fictional game-balance numbers.
import type { GameState, RegulationState } from '../types/game';
import { issueDebt, post, treasuryMYR } from './government';
import { leverValue } from './policy';
import { AML_INDEX0, amlTargetFor } from './aml';
import { clamp, news } from './util';

export { AML_INDEX0, amlTargetFor };

// ---------------------------------------------------------------- AML / FATF

export const GREY_LIST_BELOW = 45;
export const GREY_LIST_EXIT_AT = 55;
export const REVIEW_MONTHS = 12;

export const amlTarget = (s: GameState) => amlTargetFor(leverValue(s, 'amlSpending'), leverValue(s, 'amlAct'));

export function initialRegulation(): RegulationState {
  return { amlIndex: AML_INDEX0, greyListed: false, lastReviewMonth: -1, depositFund: 0, bailouts: 0, bailIns: 0, stress: 0 };
}

/** What the AML standing does to borrowing costs, the investment climate and bank funding. */
export function amlEffects(s: GameState) {
  const r = s.regulation;
  if (!s.policy?.enabled || !r) return { yieldPremium: 0, climate: 0, creditSpread: 0 };
  return {
    yieldPremium: (r.greyListed ? 0.006 : 0) - clamp(0.00004 * (r.amlIndex - AML_INDEX0), -0.0012, 0.0012),
    climate: r.greyListed ? -15 : clamp(0.15 * (r.amlIndex - AML_INDEX0), -6, 4),
    creditSpread: r.greyListed ? 0.004 : 0,
  };
}
// ---------------------------------------------------------------- deposit insurance and resolution

/** Share of deposits protected by a per-depositor limit (RM): 74% at the opening RM250,000, 97% at RM1m. */
export const depositCoverage = (limit: number) => 0.55 + 0.42 * (1 - Math.exp(-(Math.max(limit, 100_000) - 100_000) / 250_000));
const COVERAGE0 = depositCoverage(250_000);
const PREMIUM = (coverage: number, act: number) => 0.0006 + 0.0004 * (coverage - 0.55) / 0.42 + 0.0005 * act;
const PREMIUM0 = PREMIUM(COVERAGE0, 0);
/** Capital ratio banks are recapitalised to when they fall below it. */
export const RECAP_FLOOR = 0.08;

export const currentCoverage = (s: GameState) => depositCoverage(leverValue(s, 'depositInsuranceLimit'));
/** Bank stress 0–1 from the default rate and the capital ratio. */
export const bankStress = (npl: number, capitalRatio: number, baseNpl: number) =>
  clamp((npl - (baseNpl + 0.0018)) / 0.007 + Math.max(0, 0.1 - capitalRatio) / 0.03, 0, 1);
/** Extra credit contraction from depositor runs: only the unprotected share runs, and an orderly regime calms it. */
export function runPressure(s: GameState, stress: number): number {
  if (!s.policy?.enabled) return 0;
  return 0.25 * stress * (1 - currentCoverage(s)) / (1 - COVERAGE0) * (1 - 0.3 * leverValue(s, 'resolutionAct'));
}
/** Monthly default-rate change from moral hazard: a higher limit invites risk, a resolution regime disciplines it. Zero at the opening settings. */
export function moralHazard(s: GameState): number {
  if (!s.policy?.enabled) return 0;
  return 0.0003 * (currentCoverage(s) - COVERAGE0) / 0.2 - 0.0002 * leverValue(s, 'resolutionAct');
}
/** Trust points lost by an ad hoc bail-out; an orderly resolution regime costs none. */
export function bailoutTrustPain(s: GameState): number {
  if (!s.policy?.enabled || !s.regulation) return 0;
  return leverValue(s, 'resolutionAct') > 0.5 ? 0 : Math.min(8, s.regulation.bailouts / 20e9 * 4);
}

// ---------------------------------------------------------------- monthly close

/** Month close, after the bank settles: AML drift and the yearly review, fund premiums, and any bank recapitalisation. */
export function monthCloseRegulation(s: GameState, baseNpl: number): void {
  const r = s.regulation;
  if (!s.policy?.enabled || !r) return;
  const key = s.scheduler.lastMonthKey;

  // AML score drifts 8% of the way to its target each month; a yearly mutual evaluation decides the grey list.
  r.amlIndex = clamp(r.amlIndex + (amlTarget(s) - r.amlIndex) * 0.08, 0, 100);
  if (r.lastReviewMonth < 0) r.lastReviewMonth = key;
  else if (key - r.lastReviewMonth >= REVIEW_MONTHS) {
    r.lastReviewMonth = key;
    if (!r.greyListed && r.amlIndex < GREY_LIST_BELOW) {
      r.greyListed = true;
      news(s, { kind: 'policy', tone: 'bad', title: 'Country placed on the AML grey list', body: `The yearly assessment rates anti-money-laundering effectiveness at ${r.amlIndex.toFixed(0)}/100. Bond yields rise about 0.6 points, correspondent banks pull back and the investment climate falls until the score recovers above ${GREY_LIST_EXIT_AT}. (Fictional assessment.)` });
    } else if (r.greyListed && r.amlIndex >= GREY_LIST_EXIT_AT) {
      r.greyListed = false;
      news(s, { kind: 'policy', tone: 'good', title: 'Country removed from the AML grey list', body: `AML effectiveness is ${r.amlIndex.toFixed(0)}/100. The yield premium and the credit penalty are lifted. (Fictional assessment.)` });
    } else if (!r.greyListed && r.amlIndex < GREY_LIST_BELOW + 8) {
      news(s, { kind: 'policy', tone: 'bad', title: 'AML assessors warn of weak enforcement', body: `Effectiveness is ${r.amlIndex.toFixed(0)}/100; below ${GREY_LIST_BELOW} at the next yearly assessment means the grey list. (Fictional assessment.)` });
    }
  }

  const b = s.bank;
  const loans = b.loansH + b.loansF;
  if (!(loans > 0)) return;
  const act = leverValue(s, 'resolutionAct');

  // Premiums above the opening rate flow from bank capital into the deposit-insurance fund.
  const premium = Math.min(b.reserves, Math.max(0, PREMIUM(currentCoverage(s), act) - PREMIUM0) / 12 * b.deposits);
  if (premium > 0) { b.reserves -= premium; b.capital -= premium; r.depositFund += premium; }

  // Stress and recapitalisation of banks below the capital floor.
  const ratio = b.capital / loans;
  r.stress = bankStress(b.nplRate, ratio, baseNpl);
  if (ratio < RECAP_FLOOR) {
    const need = (RECAP_FLOOR - ratio) * loans;
    const bailIn = act > 0.5 ? 0.5 * need : 0; // creditors and shareholders absorb half under the resolution act
    const fromFund = Math.min(r.depositFund, need - bailIn);
    let fromTreasury = need - bailIn - fromFund;
    if (fromTreasury > treasuryMYR(s.government) && s.government.marketAccess) issueDebt(s, fromTreasury - treasuryMYR(s.government), 'Bank recapitalisation', true);
    fromTreasury = post(s.government, 'emergency', Math.min(fromTreasury, treasuryMYR(s.government)));
    r.depositFund -= fromFund;
    r.bailIns += bailIn;
    r.bailouts += fromTreasury;
    b.deposits -= bailIn; // bail-in converts creditor claims into capital
    const injected = bailIn + fromFund + fromTreasury;
    b.capital += injected;
    b.reserves += fromFund + fromTreasury;
    if (fromTreasury > 0) s.policyChurn += act > 0.5 ? 1 : 4;
    news(s, {
      kind: 'policy', tone: 'bad',
      title: act > 0.5 ? 'Failing banks recapitalised under the resolution act' : 'Government bails out the banks',
      body: `Bank capital had fallen to ${(ratio * 100).toFixed(1)}% of loans. The rescue is RM${(injected / 1e9).toFixed(1)}bn: deposit-insurance fund RM${(fromFund / 1e9).toFixed(1)}bn, bail-in RM${(bailIn / 1e9).toFixed(1)}bn, treasury RM${(fromTreasury / 1e9).toFixed(1)}bn. (Simulated.)`,
    });
  }
}

export function validateRegulation(r: RegulationState | undefined): void {
  if (!r) throw new Error('Corrupt save: missing regulation');
  for (const v of [r.amlIndex, r.depositFund, r.bailouts, r.bailIns, r.stress]) if (!Number.isFinite(v)) throw new Error('Corrupt save: invalid regulation');
  if (r.amlIndex < 0 || r.amlIndex > 100 || r.depositFund < 0 || r.stress < 0 || r.stress > 1 || typeof r.greyListed !== 'boolean' || !Number.isSafeInteger(r.lastReviewMonth)) throw new Error('Corrupt save: regulation out of range');
}
