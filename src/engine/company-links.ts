// Policy-to-company links (D-153): two channels that let named listed firms feel a policy directly, on top of the sector
// demand they already see. Pure and deterministic; both are neutral at the opening settings (no levy, pump price index 1).
// Fictional game-balance numbers.
import { calibrationFor } from './calibration';
import { carbonCost } from './policy';
import { sectorTaxDaily } from './fiscal-levers';
import { fuelPriceIndex } from './world';
import { domesticExposure } from './companies';
import type { CompanySeed, GameState } from '../types/game';

/** Share of a firm's energy bill that is pump fuel (diesel for fleets, cranes, plantations and sites), by exchange code. */
export const FUEL_SHARE: Record<string, number> = {
  '5246': 0.5,  // Westports: cranes and prime movers
  '5398': 0.45, // Gamuda: construction plant
  '5285': 0.35, // SD Guthrie: estate transport
  '2445': 0.35, // Kuala Lumpur Kepong
  '5211': 0.2,  // Sunway: construction arm
  '4197': 0.15, // Sime Darby: logistics and heavy equipment
};
export const fuelShare = (c: CompanySeed) => (c.exchange === 'MY' ? FUEL_SHARE[c.code] ?? 0 : 0);

/**
 * Energy-cost index for a Malaysian firm: the market oil index, except that the fuel share is priced at the pump. A subsidy
 * ceiling cushions an oil spike; a subsidy cut (targeting) raises the pump price and so these firms' costs.
 */
export function energyIndex(s: GameState, c: CompanySeed, oilIndex: number): number {
  const f = fuelShare(c);
  return f > 0 ? (1 - f) * oilIndex + f * fuelPriceIndex(s) : oilIndex;
}

/** Most of a sector's levy a single firm can bear (share of the whole sector's activity). */
const MAX_SHARE = 0.25;

/**
 * Daily cost (MYR) of the sector-level levies that fall on this firm: the carbon charge, sin tax, windfall tax, digital
 * levy, property gains and transaction taxes, each charged to the sector as a whole. The firm bears the share of the sector
 * its revenue represents; the part passed on in prices comes back through its revenue, so it is charged in full here.
 */
export function sectorLevyBurden(s: GameState, c: CompanySeed): number {
  if (c.exchange !== 'MY' || !s.policy?.enabled) return 0;
  const sec = s.sectors[c.sector];
  const activity = calibrationFor(s).Y0[c.sector] * sec.price; // sector nominal output, MYR/day
  if (!(activity > 0)) return 0;
  const levy = carbonCost(s, c.sector) * sec.output + sectorTaxDaily(s, c.sector);
  if (!(levy > 0)) return 0;
  const share = Math.min(MAX_SHARE, (c.revenue / 365) * domesticExposure(c, s.baseline.profile) / activity);
  return levy * share;
}
