import { CheckCircle2, X } from "lucide-react";

export default function Toast({ toast, onDismiss, onAction }) {
  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 flex max-w-sm items-center gap-3 rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-card)]/95 px-4 py-3 text-xs text-[var(--mv-text)] shadow-2xl backdrop-blur-xl animate-in fade-in slide-in-from-bottom-3 duration-200"
    >
      <div className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-emerald-500/15 text-emerald-400">
        <CheckCircle2 className="h-4 w-4" />
      </div>

      <div className="min-w-0 flex-1">
        <p className="font-semibold text-[var(--mv-text)]">{toast.title}</p>
        {toast.subtitle && (
          <p className="mt-0.5 truncate text-[11px] text-[var(--mv-muted)]">
            {toast.subtitle}
          </p>
        )}
      </div>

      {toast.actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="shrink-0 rounded-full bg-[var(--mv-accent-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--mv-accent-deep)] transition-colors hover:bg-[var(--mv-accent)] hover:text-[var(--mv-active-text)]"
        >
          {toast.actionLabel}
        </button>
      )}

      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[var(--mv-muted)] transition-colors hover:bg-[var(--mv-border)] hover:text-[var(--mv-text)]"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
