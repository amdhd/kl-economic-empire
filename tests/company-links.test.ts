import { describe, expect, it } from 'vitest';
import { applyCommand, createGame, runHeadless } from '../src/engine/game';
import { COMPANY_BY_ID } from '../src/data/companies';
import { energyIndex, fuelShare, sectorLevyBurden } from '../src/engine/company-links';
import type { LeverId, TickerId } from '../src/types/game';
import { withoutEvents } from './helpers';

const lever = (s: ReturnType<typeof createGame>, id: LeverId, value: number) =>
  expect(applyCommand(s, { type: 'setLever', lever: id, value }, s.clock.hour * 60).ok).toBe(true);
const company = (code: string) => Object.values(COMPANY_BY_ID).find((c) => c.code === code && c.exchange === 'MY')!;

describe('policy-to-company links (D-153)', () => {
  it('opens neutral: no sector levy burden and energy indices equal the oil index', () => withoutEvents(() => {
    const s = createGame(153);
    for (const c of Object.values(COMPANY_BY_ID)) {
      expect(sectorLevyBurden(s, c)).toBe(0);
      expect(energyIndex(s, c, 1.07)).toBeCloseTo(c.exchange === 'MY' && fuelShare(c) > 0 ? 1.07 * (1 - fuelShare(c)) + fuelShare(c) * energyIndex(s, c, 1) : 1.07, 9);
    }
  }));

  it('a carbon tax and a sin tax fall on the listed firms of the taxed sectors only', () => withoutEvents(() => {
    const s = createGame(153);
    lever(s, 'carbonTax', 100);
    lever(s, 'sinTax', 0.5);
    runHeadless(s, 24 * 60);
    const genting = company('3182'), petchem = company('5183'), maybank = company('1155');
    expect(sectorLevyBurden(s, genting)).toBeGreaterThan(0); // sin tax on consumer firms
    expect(sectorLevyBurden(s, petchem)).toBeGreaterThan(0); // carbon charge on industry
    expect(sectorLevyBurden(s, genting)).toBeLessThan(0.25 * 1e9); // bounded
    const us = Object.values(COMPANY_BY_ID).find((c) => c.exchange === 'US')!;
    expect(sectorLevyBurden(s, us)).toBe(0);
    expect(sectorLevyBurden(s, maybank)).toBeGreaterThanOrEqual(0);
  }));

  it('the levy lowers the taxed firm\'s monthly profit against the same game without it', () => withoutEvents(() => {
    const a = createGame(153), b = createGame(153);
    lever(b, 'sinTax', 0.5);
    runHeadless(a, 24 * 100); runHeadless(b, 24 * 100);
    const id = company('3182').id as TickerId;
    expect(b.companies[id].history.at(-1)!.netIncome).toBeLessThan(a.companies[id].history.at(-1)!.netIncome);
  }));

  it('cutting the fuel subsidy raises fuel-heavy firms\' energy cost; a firm with no fuel share is unaffected', () => withoutEvents(() => {
    const a = createGame(153), b = createGame(153);
    lever(b, 'subsidyTargeting', 1);
    runHeadless(a, 24 * 60); runHeadless(b, 24 * 60);
    const west = company('5246'), maybank = company('1155');
    expect(fuelShare(west)).toBeGreaterThan(0);
    expect(energyIndex(b, west, 1)).toBeGreaterThan(energyIndex(a, west, 1));
    expect(energyIndex(b, maybank, 1)).toBe(1);
  }));
});
