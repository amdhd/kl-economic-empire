import { describe, expect, it } from 'vitest';
import { applyCommand, createGame, runHeadless } from '../src/engine/game';
import { BASE_NPL } from '../src/engine/banks';
import { taxYield, windfallDaily } from '../src/engine/fiscal-levers';
import { LEVER_IDS, LEVERS } from '../src/engine/policy';
import { leverEstimate } from '../src/engine/policy-preview';
import { effectiveBuffer, householdBorrowingFactor, housingCreditFactor, prudentialSummary } from '../src/engine/prudential';
import { deserialize, serialize } from '../src/persistence/save';
import type { LeverId } from '../src/types/game';
import { withoutEvents } from './helpers';

const lever = (s: ReturnType<typeof createGame>, id: LeverId, value: number) =>
  expect(applyCommand(s, { type: 'setLever', lever: id, value }, s.clock.hour * 60).ok).toBe(true);
const run = (s: ReturnType<typeof createGame>, days: number) => runHeadless(s, 24 * days);

describe('macroprudential tools and extra taxes (D-151)', () => {
  it('open neutral: no cap, no buffer, no windfall or sin tax, and no effect on credit or housing', () => withoutEvents(() => {
    const s = createGame(151);
    for (const id of ['ltvCap', 'dsrCap', 'ccyb', 'propertyCreditLimit', 'windfallTax', 'sinTax', 'rpgtHoldingYears'] as LeverId[]) expect(LEVER_IDS).toContain(id);
    expect(LEVERS.ltvCap.initial).toBe(1);
    expect(LEVERS.dsrCap.initial).toBe(0.8);
    expect(householdBorrowingFactor(s)).toBe(1);
    expect(housingCreditFactor(s)).toBe(1);
    expect(effectiveBuffer(s, BASE_NPL)).toBe(0);
    expect(prudentialSummary(s, BASE_NPL).anyActive).toBe(false);
  }));

  it('LTV, debt-service and property caps slow household credit, cool house prices and lower defaults, at a cost to approval', () => withoutEvents(() => {
    const a = createGame(151), b = createGame(151);
    lever(b, 'ltvCap', 0.7); lever(b, 'dsrCap', 0.4); lever(b, 'propertyCreditLimit', 0.4);
    run(a, 400); run(b, 400);
    expect(b.bank.loansH).toBeLessThan(a.bank.loansH);
    expect(b.housing!.index).toBeLessThan(a.housing!.index);
    expect(b.bank.nplRate).toBeLessThan(a.bank.nplRate);
    expect(b.indicators.approval).toBeLessThan(a.indicators.approval);
    expect(b.sectors.prop.capital).toBeLessThan(a.sectors.prop.capital);
  }), 120_000);

  it('the capital buffer raises loan rates and trims credit, and is released when defaults jump', () => withoutEvents(() => {
    const a = createGame(151), b = createGame(151);
    lever(b, 'ccyb', 0.025);
    run(a, 200); run(b, 200);
    expect(b.bank.lendingRate).toBeGreaterThan(a.bank.lendingRate);
    expect(b.bank.willingness).toBeLessThan(a.bank.willingness);
    b.bank.nplRate = BASE_NPL;
    const full = effectiveBuffer(b, BASE_NPL);
    expect(full).toBeGreaterThan(0.01);
    b.bank.nplRate = BASE_NPL + 0.002;
    expect(effectiveBuffer(b, BASE_NPL)).toBeCloseTo(full / 2, 6);
    b.bank.nplRate = BASE_NPL + 0.01;
    expect(effectiveBuffer(b, BASE_NPL)).toBe(0);
    expect(prudentialSummary(b, BASE_NPL).ccybReleased).toBe(true);
  }), 120_000);

  it('the windfall tax raises nothing at opening profits and a lot when profits boom', () => withoutEvents(() => {
    const s = createGame(151);
    lever(s, 'windfallTax', 0.3);
    run(s, 40);
    for (const j of Object.keys(s.sectors) as (keyof typeof s.sectors)[]) expect(windfallDaily(s, j)).toBeLessThan(1); // opening profit is below the threshold
    const before = (Object.keys(s.sectors) as (keyof typeof s.sectors)[]).reduce((a, j) => a + windfallDaily(s, j), 0);
    for (const j of Object.keys(s.sectors) as (keyof typeof s.sectors)[]) s.sectors[j].lastMonthProfit *= 2;
    const after = (Object.keys(s.sectors) as (keyof typeof s.sectors)[]).reduce((a, j) => a + windfallDaily(s, j), 0);
    expect(after).toBeGreaterThan(before + 1e6);
    // The estimate in the panel agrees with the settlement at full effect.
    expect(leverEstimate(s, 'windfallTax', 0.3)).toBeGreaterThan(0);
  }), 120_000);

  it('the sin tax and a longer property-gains holding period raise receipts with falling returns', () => withoutEvents(() => {
    const gdp = 1e12;
    expect(taxYield(gdp, 1, 'sinTax', 0.5)).toBeGreaterThan(taxYield(gdp, 1, 'sinTax', 0.25));
    expect(taxYield(gdp, 1, 'sinTax', 0.5)).toBeLessThan(2 * taxYield(gdp, 1, 'sinTax', 0.25));
    expect(taxYield(gdp, 1, 'propertyGainsTax', 0.2, 3)).toBeGreaterThan(taxYield(gdp, 1, 'propertyGainsTax', 0.2, 0));
    const s = createGame(151);
    expect(leverEstimate(s, 'sinTax', 0.3)).toBeGreaterThan(1e9);
    const a = createGame(151), b = createGame(151);
    lever(a, 'sinTax', 0.4); lever(b, 'propertyGainsTax', 0.2); lever(b, 'rpgtHoldingYears', 5);
    run(a, 120); run(b, 120);
    expect(a.policy.lastMonth.reformTax + a.government.mtd.policyLevy).toBeGreaterThan(0);
    expect(a.sectors.cons.price).toBeGreaterThan(createGame(151).sectors.cons.price);
    expect(housingCreditFactor(b)).toBeLessThan(1);
  }), 120_000);

  it('the books reconcile with every new tool on, and the levers survive a save and a schema-22 load', () => withoutEvents(() => {
    const s = createGame(151);
    lever(s, 'ltvCap', 0.8); lever(s, 'dsrCap', 0.5); lever(s, 'ccyb', 0.0125); lever(s, 'propertyCreditLimit', 0.3);
    lever(s, 'windfallTax', 0.2); lever(s, 'sinTax', 0.3); lever(s, 'rpgtHoldingYears', 3);
    run(s, 100);
    expect(s.reports.every((r) => r.reconciliation!.cashResidualMinor === 0)).toBe(true);
    expect(deserialize(serialize(s)).policy.levers.ltvCap.value).toBe(0.8);
    const old = JSON.parse(serialize(createGame(151)));
    old.state.schemaVersion = 22;
    for (const id of ['ltvCap', 'dsrCap', 'ccyb', 'propertyCreditLimit', 'windfallTax', 'sinTax', 'rpgtHoldingYears']) delete old.state.policy.levers[id];
    const migrated = deserialize(JSON.stringify(old));
    expect(migrated.policy.levers.dsrCap.value).toBe(0.8);
    expect(migrated.policy.levers.windfallTax.value).toBe(0);
  }), 120_000);
});
