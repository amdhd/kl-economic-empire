import { useEffect, useRef, type ReactNode } from 'react';

/** Open modals, topmost last: only the topmost one reacts to Esc and Tab, so a dialog above another closes alone. */
const stack: symbol[] = [];

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

const focusables = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement);

/**
 * Shared shell for every blocking dialog: role="dialog", Esc to close (when `onClose` is given), a Tab focus trap,
 * focus moved to the dialog on open (unless a child already took it with autoFocus) and returned to the opener on close.
 * `className` styles the full-screen overlay; the dialog panel itself is the child.
 */
export function Modal({ label, onClose, closeOnBackdrop, className, testId, children }: { label: string; onClose?: () => void; closeOnBackdrop?: boolean; className: string; testId?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const id = Symbol('modal');
    const root = ref.current;
    if (!root) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    stack.push(id);
    // Focus the dialog itself, not its first button: Space must not press a button the player never chose.
    if (!root.contains(document.activeElement)) root.focus();

    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== id) return;
      if (e.key === 'Escape' && closeRef.current) {
        // Stop here so the global shortcut handler does not also close the panel behind the dialog.
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
      } else if (e.key === 'Tab') {
        const items = focusables(root);
        if (items.length === 0) {
          e.preventDefault();
          root.focus();
          return;
        }
        const first = items[0];
        const last = items[items.length - 1];
        const active = document.activeElement;
        if (!root.contains(active) || (e.shiftKey && (active === first || active === root))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      const at = stack.indexOf(id);
      if (at >= 0) stack.splice(at, 1);
      if (opener && opener.isConnected) opener.focus();
    };
  }, []);

  return (
    <div ref={ref} tabIndex={-1} className={`${className} outline-none`} role="dialog" aria-modal="true" aria-label={label} data-testid={testId}
      onMouseDown={closeOnBackdrop && onClose ? (e) => { if (e.target === e.currentTarget) onClose(); } : undefined}>
      {children}
    </div>
  );
}
