import { useLayoutEffect, useState } from 'react';
import { useGame } from '../../store/game-store';

interface Step {
  title: string;
  body: string;
  /** CSS selector of the element to highlight; the card is centred when it is missing or hidden (narrow screens). */
  target?: string;
}

const STEPS: Step[] = [
  { title: 'Welcome, President', body: 'You run a fictional Malaysian economy from the KL skyline. This 30-second tour shows the five controls you will use most. Esc skips it; Help (?) replays it.' },
  { title: 'Start the clock', body: 'The campaign begins paused. Press Space or ▶ to run time at 1×–5×. While paused you can also skip 15 days or jump to the month close.', target: '[data-coach="speed"]' },
  { title: 'Every panel lives here', body: 'Info views holds the briefing, finances, policy, build, trade, markets and objectives. Open it any time; Esc closes the panel again.', target: '[data-testid="info-views"]' },
  { title: 'Your treasury', body: 'The money readout shows cash and the daily trend. Click it for taxes, the budget, loans and monthly accounts.', target: '[data-coach="treasury"]' },
  { title: 'News and events', body: 'Events, alerts and monthly results scroll past here. Click the ticker for the full log with the effect of each event.', target: '[data-coach="news"]' },
  { title: 'Make your first decision', body: 'Taxes and budgets take effect from the next day, so a small early change shows up in your first monthly report. Open Policy to set them.' },
];

const CARD_W = 320;

/** Non-blocking first-run tour: highlights real HUD controls one at a time without dimming or trapping input. */
export function Coach() {
  const step = useGame((s) => s.coach);
  // Deliberate dialogs (confirmations, help) always win over the tour card.
  const blocked = useGame((s) => s.confirmOpen > 0 || s.showHelp || s.showNewGame);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const def = step === null ? undefined : STEPS[step];

  useLayoutEffect(() => {
    if (!def?.target) {
      setRect(null);
      return;
    }
    const measure = () => {
      const el = document.querySelector<HTMLElement>(def.target!);
      const r = el && el.offsetParent !== null ? el.getBoundingClientRect() : null;
      setRect(r && r.width > 0 ? r : null);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [def]);

  if (step === null || !def || blocked) return null;
  const { setCoach, endCoach, setPanel } = useGame.getState();
  const last = step === STEPS.length - 1;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const pos: React.CSSProperties = rect
    ? {
        left: Math.max(12, Math.min(rect.left, vw - CARD_W - 12)),
        ...(rect.top + rect.height / 2 > vh / 2 ? { bottom: vh - rect.top + 14 } : { top: rect.bottom + 14 }),
      }
    : { left: Math.max(12, (vw - CARD_W) / 2), top: Math.max(12, vh / 2 - 110) };

  return (
    <>
      {rect && <div className="pointer-events-none fixed z-[65] rounded-xl ring-2 ring-cyan-300 shadow-[0_0_0_4px_rgba(103,232,249,0.22),0_0_24px_rgba(103,232,249,0.5)]" style={{ left: rect.left - 4, top: rect.top - 4, width: rect.width + 8, height: rect.height + 8 }} aria-hidden data-testid="coach-highlight" />}
      <div className="glass pointer-events-auto fixed z-[66] rounded-2xl p-4 text-[13px] text-slate-300" style={{ ...pos, width: CARD_W, maxWidth: 'calc(100vw - 24px)' }} role="dialog" aria-label="Quick tour" aria-live="polite" data-testid="coach">
        <div className="mb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
          <span>Quick tour</span>
          <span className="num text-slate-400">{step + 1} / {STEPS.length}</span>
        </div>
        <div className="text-[15px] font-bold text-white">{def.title}</div>
        <p className="mt-1 leading-relaxed">{def.body}</p>
        <div className="mt-3 flex items-center justify-between gap-2">
          <button className="btn !px-2 !py-1 !text-[12px]" onClick={endCoach} data-testid="coach-skip">{last ? 'Done' : 'Skip tour'}</button>
          <div className="flex gap-2">
            {step > 0 && <button className="btn !px-2 !py-1 !text-[12px]" onClick={() => setCoach(step - 1)}>Back</button>}
            {last
              ? <button className="btn btn-primary !px-3 !py-1 !text-[12px]" onClick={() => { setPanel('controls'); endCoach(); }} data-testid="coach-action">Open Policy</button>
              : <button className="btn btn-primary !px-3 !py-1 !text-[12px]" onClick={() => setCoach(step + 1)} data-testid="coach-next">Next</button>}
          </div>
        </div>
      </div>
    </>
  );
}
