import { XCircle } from 'lucide-react';
import { useId } from 'react';

interface Props {
  label: string;
  message: string;
}

/** Underlined rejection reason that reveals a "Try again" explanation on hover or focus. */
export function ReasonTooltip({ label, message }: Props) {
  const id = useId();
  return (
    <span className="group relative inline-block">
      <button
        type="button"
        aria-describedby={id}
        className="text-xs text-slate-700 underline decoration-slate-400 underline-offset-2 hover:text-slate-900"
      >
        {label}
      </button>
      <span
        id={id}
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 w-56 -translate-x-1/2 rounded-lg bg-slate-900 px-3 py-2 text-left text-xs text-slate-100 opacity-0 shadow-lg transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
      >
        <span className="mb-1 flex items-center gap-1.5 font-semibold text-white">
          <XCircle className="size-3.5 text-red-400" /> Try again
        </span>
        {message}
      </span>
    </span>
  );
}
