import { describe, expect, it } from 'vitest';
import { applyCommand, createGame, runHeadless } from '../src/engine/game';
import { BASE_NPL, bankIdentityGap } from '../src/engine/banks';
import { taxYield } from '../src/engine/fiscal-levers';
import { capitalControls } from '../src/engine/policy';
import { ratingCard } from '../src/engine/rating';
import { AML_INDEX0, amlEffects, amlTargetFor, depositCoverage, monthCloseRegulation, moralHazard, runPressure } from '../src/engine/regulation';
import { deserialize, serialize } from '../src/persistence/save';
import type { LeverId } from '../src/types/game';
import { withoutEvents } from './helpers';

const lever = (s: ReturnType<typeof createGame>, id: LeverId, value: number) =>
  expect(applyCommand(s, { type: 'setLever', lever: id, value }, s.clock.hour * 60).ok).toBe(true);
const run = (s: ReturnType<typeof createGame>, days: number) => runHeadless(s, 24 * days);
const months = (s: ReturnType<typeof createGame>, n: number) => { for (let i = 0; i < n; i++) { s.scheduler.lastMonthKey += 1; monthCloseRegulation(s, BASE_NPL); } };

describe('financial regulation and capital-flow taxes (D-152)', () => {
  it('opens neutral: AML score steady, no premium, no runs, no moral hazard, no effect on yields or the rating', () => withoutEvents(() => {
    const s = createGame(152);
    expect(s.regulation.amlIndex).toBeCloseTo(AML_INDEX0, 9);
    expect(amlEffects(s).yieldPremium).toBeCloseTo(0, 12);
    expect(amlEffects(s).climate).toBeCloseTo(0, 12);
    expect(amlEffects(s).creditSpread).toBe(0);
    expect(moralHazard(s)).toBeCloseTo(0, 12);
    expect(runPressure(s, 0.8)).toBeCloseTo(0.25 * 0.8, 9); // the opening coverage is the reference
    months(s, 3);
    expect(s.regulation.amlIndex).toBeCloseTo(AML_INDEX0, 6);
    expect(s.regulation.depositFund).toBe(0);
  }));

  it('AML spending and the act raise the score; neglect risks a grey list that costs yield, climate and credit', () => withoutEvents(() => {
    expect(amlTargetFor(2e9, 1)).toBeGreaterThan(AML_INDEX0 + 10);
    const s = createGame(152);
    s.regulation.amlIndex = 40;
    s.regulation.lastReviewMonth = s.scheduler.lastMonthKey - 12;
    months(s, 1);
    expect(s.regulation.greyListed).toBe(true);
    const fx = amlEffects(s);
    expect(fx.yieldPremium).toBeGreaterThan(0.005);
    expect(fx.climate).toBeLessThan(-10);
    expect(fx.creditSpread).toBeGreaterThan(0);
    // The rating's structural pillar notices.
    const card = ratingCard(s, { debtToGdp: 0.6, deficit: 0.04, arrears: 0, interestToRevenue: 0.14 });
    expect(card.pillars[0].factors.find((f) => f.id === 'aml')!.notches).toBeLessThan(-1);
    // Recovery above 55 at the next review lifts it.
    s.regulation.amlIndex = 60;
    s.regulation.lastReviewMonth = s.scheduler.lastMonthKey - 12;
    months(s, 1);
    expect(s.regulation.greyListed).toBe(false);
  }));

  it('a higher deposit-insurance limit covers more, calms runs, nudges defaults up and charges banks a bigger premium', () => withoutEvents(() => {
    expect(depositCoverage(1_000_000)).toBeGreaterThan(depositCoverage(250_000));
    const s = createGame(152);
    lever(s, 'depositInsuranceLimit', 1_000_000);
    run(s, 120);
    expect(runPressure(s, 0.8)).toBeLessThan(0.25 * 0.8);
    expect(moralHazard(s)).toBeGreaterThan(0);
    expect(s.regulation.depositFund).toBeGreaterThan(0);
    expect(Math.abs(bankIdentityGap(s))).toBeLessThan(1);
  }), 120_000);

  it('a bank failure is recapitalised by the fund first, then the treasury; the resolution act shifts half to a bail-in', () => withoutEvents(() => {
    const mk = (act: number) => {
      const s = createGame(152);
      if (act) lever(s, 'resolutionAct', 1);
      run(s, 120);
      s.regulation.depositFund = 5e9;
      s.bank.capital = (s.bank.loansH + s.bank.loansF) * 0.04; // capital has collapsed to 4% of loans
      s.bank.reserves += 0; // identity is restored below
      s.bank.deposits = s.bank.reserves + s.centralBank.bills / 100 + s.bank.loansH + s.bank.loansF - s.bank.capital;
      s.government.treasury += 1e13;
      return s;
    };
    const a = mk(0), b = mk(1);
    const tA = a.government.treasury, tB = b.government.treasury;
    monthCloseRegulation(a, BASE_NPL); monthCloseRegulation(b, BASE_NPL);
    for (const s of [a, b]) {
      expect(s.bank.capital / (s.bank.loansH + s.bank.loansF)).toBeCloseTo(0.08, 2);
      expect(Math.abs(bankIdentityGap(s))).toBeLessThan(1);
      expect(s.regulation.depositFund).toBeLessThan(5e9);
    }
    expect(a.regulation.bailIns).toBe(0);
    expect(b.regulation.bailIns).toBeGreaterThan(0);
    expect(tA - a.government.treasury).toBeGreaterThan(tB - b.government.treasury); // ad hoc bail-out costs the treasury more
  }), 120_000);

  it('the withholding tax raises receipts from abroad, weakens the ringgit and raises yields; the transaction tax damps FX swings and follows turnover', () => withoutEvents(() => {
    const gdp = 1e12;
    expect(taxYield(gdp, 1, 'withholdingTax', 0.1)).toBeGreaterThan(taxYield(gdp, 1, 'withholdingTax', 0.05));
    expect(taxYield(gdp, 1, 'withholdingTax', 0.2)).toBeLessThan(4 * taxYield(gdp, 1, 'withholdingTax', 0.05));
    expect(taxYield(gdp, 1.3, 'transactionTax', 0.003)).toBeGreaterThan(taxYield(gdp, 1, 'transactionTax', 0.003)); // volatile market, more turnover
    const a = createGame(152), b = createGame(152);
    lever(b, 'withholdingTax', 0.15); lever(b, 'transactionTax', 0.004);
    run(a, 120); run(b, 120);
    expect(b.policy.lastMonth.reformTax).toBeGreaterThan(a.policy.lastMonth.reformTax);
    expect(capitalControls(b).yieldPremium).toBeGreaterThan(capitalControls(a).yieldPremium);
    expect(capitalControls(b).fxDamping).toBeGreaterThan(0.1);
    expect(b.external.myrPerUsd).toBeGreaterThanOrEqual(a.external.myrPerUsd);
  }), 120_000);

  it('the GLC dividend levy moves cash from the state firms to the treasury at a cost to approval', () => withoutEvents(() => {
    const a = createGame(152), b = createGame(152);
    lever(b, 'glcDividendLevy', 0.5);
    run(a, 100); run(b, 100);
    expect(b.government.mtd.soeDividend + b.reports.reduce((x, r) => x + r.gov.soeDividend, 0)).toBeGreaterThan(a.government.mtd.soeDividend + a.reports.reduce((x, r) => x + r.gov.soeDividend, 0));
    expect(b.soe.khazanah.cash + b.soe.petronas.cash).toBeLessThan(a.soe.khazanah.cash + a.soe.petronas.cash);
    expect(b.reports.every((r) => r.reconciliation!.cashResidualMinor === 0)).toBe(true);
  }), 120_000);

  it('survives a save, and a schema-23 save gains the regulation state and neutral levers', () => withoutEvents(() => {
    const s = createGame(152);
    lever(s, 'depositInsuranceLimit', 500_000); lever(s, 'amlAct', 1);
    run(s, 60);
    const back = deserialize(serialize(s));
    expect(back.regulation).toEqual(s.regulation);
    const old = JSON.parse(serialize(createGame(152)));
    old.state.schemaVersion = 23;
    delete old.state.regulation;
    for (const id of ['withholdingTax', 'glcDividendLevy', 'amlSpending', 'amlAct', 'depositInsuranceLimit', 'resolutionAct']) delete old.state.policy.levers[id];
    const migrated = deserialize(JSON.stringify(old));
    expect(migrated.regulation.amlIndex).toBeCloseTo(AML_INDEX0, 9);
    expect(migrated.policy.levers.depositInsuranceLimit.value).toBe(250_000);
    expect(migrated.policy.levers.amlAct.value).toBe(0);
  }));
});
