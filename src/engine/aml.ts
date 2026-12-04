// AML/FATF scoring constants and the rating link (D-152). A leaf module (it imports nothing from the engine but `util`),
// so the rating scorecard can use it without creating an import cycle with government.ts.
import type { GameState } from '../types/game';
import { clamp } from './util';

/** Supervision spending that already exists at the opening (RM a year), folded into the opening AML score. */
const AML_BASELINE_SPEND = 0.6e9;
/** Target AML effectiveness (0–100) for a spending level (RM a year, extra to the baseline) and the act. */
export const amlTargetFor = (extraSpend: number, act: number) =>
  clamp(25 + 55 * (1 - Math.exp(-(AML_BASELINE_SPEND + extraSpend) / 0.5e9)) + 12 * act, 0, 100);
/** The opening score: the target with no extra spending and no act, so the opening settings hold it steady. */
export const AML_INDEX0 = amlTargetFor(0, 0);

/** Notches the rating's structural pillar gains or loses from AML standing (neutral at the opening score). */
export const amlRatingNotches = (s: GameState) => (s.policy?.enabled && s.regulation ? clamp((s.regulation.amlIndex - AML_INDEX0) / 20, -1.5, 1) - (s.regulation.greyListed ? 1 : 0) : 0);
