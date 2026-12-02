import { useGame } from '../../store/game-store';

const TONE = {
  good: { icon: '✓', label: 'Success', cls: 'text-emerald-200' },
  bad: { icon: '⚠', label: 'Warning', cls: 'text-rose-200' },
  neutral: { icon: 'ℹ', label: 'Info', cls: 'text-slate-200' },
} as const;

/** Transient notices. Economic alerts stay until dismissed and can open the panel that explains them; tone is shown by an icon as well as colour. */
export function Toasts() {
  const toasts = useGame((s) => s.toasts);
  const { dismissToast, investigateAlert } = useGame.getState();
  return (
    <div className="pointer-events-none fixed bottom-20 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2" aria-live="polite">
      {toasts.map((t) => {
        const tone = TONE[t.tone];
        return (
          <div key={t.id} className={`glass pointer-events-auto flex max-w-[min(600px,90vw)] items-center gap-2 rounded-xl px-3 py-2 text-[13px] font-semibold ${tone.cls}`} role={t.sticky ? 'alert' : 'status'} data-testid={t.source === 'alert' ? 'economic-alert-toast' : 'toast'}>
            <span aria-label={tone.label} className="shrink-0">{tone.icon}</span>
            <span>{t.text}</span>
            {t.alert && <button className="btn shrink-0 !px-2 !py-0.5 !text-[12px]" onClick={() => { investigateAlert(t.alert!); dismissToast(t.id); }} data-testid="toast-investigate">Investigate</button>}
            {t.sticky && <button className="shrink-0 rounded px-1.5 text-[15px] leading-none text-slate-300 hover:bg-slate-700 hover:text-white" onClick={() => dismissToast(t.id)} aria-label="Dismiss alert" data-testid="toast-dismiss">×</button>}
          </div>
        );
      })}
    </div>
  );
}
