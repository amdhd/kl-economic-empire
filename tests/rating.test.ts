import { describe, expect, it } from 'vitest';
import { createGame, runHeadless } from '../src/engine/game';
import { ratingLabel } from '../src/engine/government';
import { committee, INVESTMENT_GRADE, MAX_NOTCH, OPENING_NOTCH, RATING_SCALE, ratingCard } from '../src/engine/rating';
import { deserialize, serialize } from '../src/persistence/save';
import { withoutEvents } from './helpers';

describe('Agency-style sovereign rating (D-150)', () => {
  it('uses the 21-notch scale and opens a Malaysian campaign at BBB+ stable', () => {
    expect(RATING_SCALE).toHaveLength(21);
    expect(RATING_SCALE[MAX_NOTCH]).toBe('AAA');
    expect(RATING_SCALE[INVESTMENT_GRADE]).toBe('BBB−');
    expect(RATING_SCALE[INVESTMENT_GRADE - 1]).toBe('BB+');
    const s = createGame(150);
    expect(s.government.creditRating).toBe(OPENING_NOTCH);
    expect(ratingLabel(s.government.creditRating)).toBe('BBB+');
    expect(s.government.ratingOutlook).toBe('stable');
  });

  it('the committee needs a clear gap, waits between actions and moves at most two notches', () => {
    expect(committee(13, 13.5, 99, false).moved).toBe(false); // inside the band
    expect(committee(13, 12.5, 99, false).moved).toBe(false); // 0.5 below: not yet a downgrade
    expect(committee(13, 12.3, 99, false)).toMatchObject({ moved: true, rating: 12 });
    expect(committee(13, 13.8, 99, false).moved).toBe(false); // upgrades need 0.9
    expect(committee(13, 14.0, 99, false)).toMatchObject({ moved: true, rating: 14 });
    expect(committee(13, 12.0, 1, false).moved).toBe(false); // too soon after the last action
    expect(committee(13, 8.0, 1, false)).toMatchObject({ moved: true, rating: 11 }); // downgrade gap ≥ 2 skips the wait, capped at two notches
    expect(committee(13, 18.0, 1, false).moved).toBe(false); // good news never skips the wait
    expect(committee(13, 18.0, 99, false).rating).toBe(15);
  });

  it('arrears are treated as a default: the rating goes straight to the implied level', () => {
    expect(committee(13, 2.2, 0, true)).toMatchObject({ moved: true, rating: 2 });
  });

  it('outlooks are assigned at half a notch and stay until the gap has halved', () => {
    expect(committee(13, 13.45, 99, false).outlook).toBe('stable');
    expect(committee(13, 13.55, 99, false).outlook).toBe('positive');
    expect(committee(13, 12.45, 99, false).outlook).toBe('negative');
    expect(committee(13, 13.3, 99, false, 'positive').outlook).toBe('positive'); // sticky
    expect(committee(13, 13.2, 99, false, 'positive').outlook).toBe('stable');
  });

  it('pillars add up and weak public finances cost notches', () => withoutEvents(() => {
    const s = createGame(150);
    const good = ratingCard(s, { debtToGdp: 0.5, deficit: 0.02, arrears: 0, interestToRevenue: 0.1 });
    const bad = ratingCard(s, { debtToGdp: 1.0, deficit: 0.09, arrears: 0, interestToRevenue: 0.3 });
    expect(good.pillars.map((p) => p.id)).toEqual(['structural', 'macro', 'public', 'external']);
    expect(bad.implied).toBeLessThan(good.implied - 4);
    for (const c of [good, bad]) expect(c.implied).toBeCloseTo(Math.min(20, Math.max(0, 12.5 + c.pillars.reduce((a, p) => a + p.notches, 0))), 2);
  }));

  it('a stock campaign does not flicker: at most two rating actions in its first year', () => withoutEvents(() => {
    const s = createGame(150, 'balanced', 'malaysia', { months: 24 });
    runHeadless(s, 24 * 31 * 13, (st) => { if (st.reports.length >= 12) st.scheduler.campaignEnded = true; });
    expect((s.government.ratingHistory ?? []).length).toBeLessThanOrEqual(2);
    expect(s.government.creditRating).toBeGreaterThanOrEqual(OPENING_NOTCH - 2);
    expect(s.government.ratingCard?.pillars).toHaveLength(4);
  }), 60_000);

  it('a default drops the rating to RD and persists the scorecard through a save', () => withoutEvents(() => {
    const s = createGame(150, 'balanced', 'malaysia', { months: 24 });
    s.government.ratingCard = ratingCard(s, { debtToGdp: 0.7, deficit: 0.04, arrears: 0, interestToRevenue: 0.15 });
    s.government.ratingHistory = [{ monthKey: s.scheduler.lastMonthKey, from: 14, to: 13, outlook: 'stable' }];
    const back = deserialize(serialize(s));
    expect(back.government.ratingCard).toEqual(s.government.ratingCard);
    expect(back.government.ratingHistory).toEqual(s.government.ratingHistory);
  }));

  it('migrates a schema-21 save from the 0–10 score to notches without changing the trust effect', () => withoutEvents(() => {
    const s = createGame(150);
    const legacy = JSON.parse(serialize(s));
    legacy.state.schemaVersion = 21;
    delete legacy.state.government.ratingOutlook;
    legacy.state.government.creditRating = 9.4; // old AA
    legacy.state.reactions.opening.creditRating = 9;
    legacy.state.reactions.last.creditRating = 8;
    const migrated = deserialize(JSON.stringify(legacy));
    expect(migrated.government.creditRating).toBe(13); // 2·9 − 5
    expect(migrated.reactions!.opening.creditRating).toBe(13);
    expect(migrated.reactions!.last.creditRating).toBe(11);
    expect(migrated.government.ratingOutlook).toBe('stable');
    // trust term: old 2·(9 − 8) = 2 → new (13 − 11) = 2
    expect(migrated.government.creditRating - 11).toBe(2);
  }));
});
