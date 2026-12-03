// Macroprudential tools (D-151): loan-to-value and debt-service caps, a countercyclical capital buffer and a cap on
// property lending. They are policy levers (policy.ts), so they announce, take effect and phase in like the others.
// Everything here is a pure function of the lever settings and the bank state; no randomness, no stored state.
// Fictional game-balance numbers, not estimates of any real regime.
import type { GameState } from '../types/game';
import { calibrationFor } from './calibration';
import { leverValue } from './policy';
import { clamp } from './util';

/** Tightness of each tool, 0 (off) to 1 (the strictest setting the slider allows). */
export const ltvTightness = (s: GameState) => clamp((1 - leverValue(s, 'ltvCap')) / 0.4, 0, 1);
export const dsrTightness = (s: GameState) => clamp((0.8 - leverValue(s, 'dsrCap')) / 0.5, 0, 1);
export const propertyLimit = (s: GameState) => clamp(leverValue(s, 'propertyCreditLimit') / 0.5, 0, 1);

/**
 * The buffer banks must hold now. It is released as defaults rise: at the baseline default rate it is whole, and it
 * is gone once monthly defaults are 0.4 points above it, so it softens a credit crunch (as BNM and other regulators did in 2020).
 */
export function effectiveBuffer(s: GameState, baseNpl: number): number {
  const set = leverValue(s, 'ccyb');
  if (!(set > 0)) return 0;
  return set * clamp(1 - Math.max(0, s.bank.nplRate - baseNpl) / 0.004, 0, 1);
}

/** Multiplier on the growth part of household borrowing demand. */
export const householdBorrowingFactor = (s: GameState) => clamp(1 - 0.45 * ltvTightness(s) - 0.4 * dsrTightness(s) - 0.25 * propertyLimit(s), 0.15, 1);
/** Multiplier on the property sector's planned investment (speculative building is refused credit). */
export const propertyInvestmentFactor = (s: GameState) => 1 - 0.35 * propertyLimit(s);
/** Multiplier on the house-price fair value: tighter lending means smaller bids. */
export function housingCreditFactor(s: GameState): number {
  const holding = leverValue(s, 'rpgtHoldingYears');
  const pgt = leverValue(s, 'propertyGainsTax');
  return 1 - 0.1 * ltvTightness(s) - 0.07 * dsrTightness(s) - 0.08 * propertyLimit(s) - 0.02 * holding * (pgt / 0.3);
}
/** Monthly default rate removed by sounder lending standards. */
export const defaultRelief = (s: GameState) => 0.0008 * ltvTightness(s) + 0.0006 * dsrTightness(s) + 0.0003 * propertyLimit(s);
/** Multiplier on new bank credit supply and on credit willingness from the capital buffer in force. */
export const bufferCreditFactor = (s: GameState, baseNpl: number) => 1 - 6 * effectiveBuffer(s, baseNpl);
/** Added to bank lending rates (share a year). */
export const bufferRateSpread = (s: GameState, baseNpl: number) => 0.2 * effectiveBuffer(s, baseNpl);
/** Share of the credit-crunch penalty on willingness that the buffer absorbs. */
export const bufferShockAbsorption = (s: GameState, baseNpl: number) => clamp(12 * effectiveBuffer(s, baseNpl), 0, 0.3);
/** Trust points lost: locked-out buyers and refused borrowers are unhappy. */
export const prudentialTrustPain = (s: GameState) => 4 * ltvTightness(s) + 3 * dsrTightness(s) + 2 * propertyLimit(s);

/** Everything the Central bank panel shows about the tools in one place. */
export function prudentialSummary(s: GameState, baseNpl: number) {
  const set = leverValue(s, 'ccyb');
  const eff = effectiveBuffer(s, baseNpl);
  return {
    ltv: leverValue(s, 'ltvCap'), dsr: leverValue(s, 'dsrCap'), ccyb: set, ccybInForce: eff, ccybReleased: set > 0 && eff < set * 0.999,
    propertyLimit: leverValue(s, 'propertyCreditLimit'),
    borrowingFactor: householdBorrowingFactor(s), housingFactor: housingCreditFactor(s), defaultRelief: defaultRelief(s),
    anyActive: ltvTightness(s) + dsrTightness(s) + propertyLimit(s) > 0 || set > 0,
  };
}

/** Annual profit (MYR) of sector j above the windfall threshold: 125% of its opening profit. */
export function excessProfitAnnual(s: GameState, j: import('../types/game').SectorId): number {
  const opening = calibrationFor(s).profit0[j] * 365;
  return Math.max(0, s.sectors[j].lastMonthProfit * 12 - 1.25 * opening);
}
