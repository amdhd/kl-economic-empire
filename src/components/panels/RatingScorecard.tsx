import { interestToRevenue, ratingLabel } from '../../engine/government';
import { DOWNGRADE_GAP, INVESTMENT_GRADE, RATING_SCALE, REVIEW_MONTHS, UPGRADE_GAP, ratingCard } from '../../engine/rating';
import { useGameState } from '../../store/game-store';
import { monthKeyLabel } from '../../engine/time';
import { Section } from '../ui';

const sign = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`;
const OUTLOOK_TONE = { positive: 'up', stable: 'text-slate-300', negative: 'down' } as const;

/** Agency-style sovereign scorecard (D-150): the assigned rating and outlook, the four pillars behind the implied rating, and recent actions. */
export function RatingScorecard() {
  const g = useGameState();
  const gov = g.government;
  const last = g.fiscal.history.at(-1);
  const card = ratingCard(g, {
    debtToGdp: g.indicators.debtToGdp,
    deficit: last?.deficit ?? g.indicators.deficitToGdp,
    arrears: gov.mtdArrearsDays > 0 ? 1 : 0,
    interestToRevenue: interestToRevenue(g),
  });
  const outlook = gov.ratingOutlook ?? 'stable';
  const gap = card.implied - gov.creditRating;
  const history = (gov.ratingHistory ?? []).slice(-4).reverse();
  return (
    <Section title="Sovereign rating · fictional agency" right={<span className={`num text-[11px] ${OUTLOOK_TONE[outlook]}`} data-testid="rating-outlook">{outlook} outlook</span>}>
      <div className="flex items-baseline gap-3" data-testid="rating-breakdown">
        <span className="num text-[28px] font-bold text-white" data-testid="rating-label">{ratingLabel(gov.creditRating)}</span>
        <span className="text-[12px] text-slate-300">
          {gov.creditRating >= INVESTMENT_GRADE ? 'Investment grade' : 'Speculative grade'} · scorecard implies <b className="num">{ratingLabel(card.implied)}</b> ({sign(gap)} notches from the assigned rating)
        </span>
      </div>
      <div className="mt-2 flex gap-[2px]" role="img" aria-label={`Rating scale, ${ratingLabel(gov.creditRating)} assigned`}>
        {[...RATING_SCALE.keys()].reverse().map((notch) => {
          const assigned = notch === gov.creditRating;
          const implied = notch === Math.round(card.implied);
          return <div key={notch} title={RATING_SCALE[notch]} className={`flex h-6 flex-1 items-center justify-center rounded-sm text-[8.5px] font-semibold ${assigned ? 'bg-cyan-400 text-slate-950' : notch >= INVESTMENT_GRADE ? 'bg-slate-700/70 text-slate-300' : 'bg-slate-800/70 text-slate-500'} ${implied && !assigned ? 'ring-1 ring-amber-300' : ''}`}>{RATING_SCALE[notch]}</div>;
        })}
      </div>
      <div className="mt-1 text-[10.5px] text-slate-500">Highlighted: assigned rating. Amber ring: where the scorecard points. The agency moves a notch only when the gap is clear (about {DOWNGRADE_GAP} down, {UPGRADE_GAP} up), at most every {REVIEW_MONTHS} months, and downgrades faster than it upgrades.</div>
      <div className="mt-3 grid gap-2 md:grid-cols-2">
        {card.pillars.map((p) => (
          <div key={p.id} className="rounded-lg border border-slate-700/50 p-2" data-testid={`pillar-${p.id}`}>
            <div className="mb-1 flex items-center justify-between text-[12px] font-semibold text-slate-100"><span>{p.label}</span><span className={`num ${p.notches >= 0 ? 'up' : 'down'}`}>{sign(p.notches)}</span></div>
            <table className="w-full text-[11.5px]"><tbody>
              {p.factors.map((f) => (
                <tr key={f.id} title={f.note}>
                  <td className="py-[1px] pr-2 text-slate-400">{f.label}</td>
                  <td className="num pr-2 text-right text-slate-200">{f.value}</td>
                  <td className={`num w-10 text-right ${f.notches > 0.05 ? 'up' : f.notches < -0.05 ? 'down' : 'text-slate-500'}`}>{sign(f.notches)}</td>
                </tr>
              ))}
            </tbody></table>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11.5px] leading-snug text-slate-400">
        Notches are relative to a neutral position; the four pillars sum to the implied rating. A rating below CCC closes the bond market. Hover a line for its neutral level.
      </p>
      {history.length > 0 && (
        <div className="mt-2 text-[11.5px] text-slate-300" data-testid="rating-history">
          <div className="label mb-1">Recent rating actions</div>
          {history.map((h) => <div key={h.monthKey} className="num">{monthKeyLabel(h.monthKey)}: {ratingLabel(h.from)} → <b>{ratingLabel(h.to)}</b> ({h.outlook})</div>)}
        </div>
      )}
    </Section>
  );
}
