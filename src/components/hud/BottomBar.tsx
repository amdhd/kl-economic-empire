import { Clock, SpeedControls } from './TopBar';
import { TreasuryChip } from './TreasuryChip';
import { useMemo } from 'react';
import { daysInMonth, formatKL, klParts } from '../../engine/time';
import { campaignMonths } from '../../data/boom';
import { useGame, useGameState } from '../../store/game-store';

/** City-builder style bottom toolbar: time, news, approval and one money readout that opens the Economy window. */
export function BottomBar() {
  const g = useGameState();
  const setPanel = useGame.getState().setPanel;
  // News is a bounded array mutated in place, so key on the id counter: length stops changing at the cap.
  const items = useMemo(() => g.news.slice(-14).reverse(), [g.nextNewsId]); // eslint-disable-line react-hooks/exhaustive-deps
  const p = klParts(g.clock.hour * 60);
  const daysLeft = daysInMonth(p.year, p.month) - p.day + 1;
  const text = items.map((n) => ({ ...n, when: formatKL(n.atMin) }));
  const approval = g.indicators.approval;
  const months = campaignMonths(g);
  const mood = approval >= 70 ? '😄' : approval >= 60 ? '🙂' : approval >= 45 ? '😐' : '☹️';
  return (
    <footer className="cs-bar pointer-events-auto" data-testid="stats">
      <div className="cs-time"><SpeedControls /><Clock /></div>
      <div className="cs-month" title="Monthly accounts close automatically at midnight on the 1st">
        <span>Month <b className="num">{Math.min(months, g.reports.length + 1)}</b>/{months}</span>
        <span>closes in <b className="num">{daysLeft}</b>d</span>
      </div>
      <button className="cs-ticker" data-coach="news" onClick={() => setPanel('reports')} title="Open reports & event log">
        <div className="ticker-track flex w-max gap-10 whitespace-nowrap">
          {[...text, ...text].map((n, i) => (
            <span key={`${n.id}-${i}`}>
              <span className="num mr-2 text-slate-500">{n.when.date.slice(0, 6)} {n.when.time}</span>
              <span className={n.tone === 'good' ? 'text-emerald-300' : n.tone === 'bad' ? 'text-rose-300' : 'text-slate-200'}>{n.voice && <span aria-label="public reaction">💬 </span>}{n.title}</span>
            </span>
          ))}
        </div>
      </button>
      <button className="cs-chip" onClick={() => useGame.getState().explain('approval')} title={`Approval ${approval.toFixed(0)}% · victory needs 60%`} data-testid="bottom-approval">
        <span aria-hidden>{mood}</span><b className="num">{approval.toFixed(0)}%</b>
      </button>
      <TreasuryChip />
    </footer>
  );
}
