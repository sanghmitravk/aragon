import clsx from 'clsx';
import { HelpCircle } from 'lucide-react';

interface Props {
  accepted: number;
  max: number;
  min: number;
}

export function ProgressHeader({ accepted, max, min }: Props) {
  const pct = Math.min(100, (accepted / max) * 100);
  const markerPct = (min / max) * 100;
  const enough = accepted >= min;

  return (
    <div className="sticky top-0 z-10 bg-white pt-2 pb-3">
      <div className="relative mb-1 flex items-end justify-between text-sm">
        <span className="font-semibold text-slate-800">Uploaded Images</span>
        <div
          className="group absolute bottom-0 flex -translate-x-1/2 flex-col items-center text-xs text-slate-500"
          style={{ left: `${markerPct}%` }}
        >
          <HelpCircle className="mb-0.5 size-3.5" aria-label={`At least ${min} accepted photos are required`} />
          <span>{min}</span>
          <span className="pointer-events-none absolute bottom-full mb-1 w-44 rounded bg-slate-900 px-2 py-1 text-center text-[11px] text-white opacity-0 transition-opacity group-hover:opacity-100">
            At least {min} accepted photos are required
          </span>
        </div>
        <span className="text-slate-500">
          <span className="font-semibold text-slate-800">{accepted}</span> of {max}
        </span>
      </div>
      <div className="relative h-1.5 rounded-full bg-slate-200">
        <div
          className={clsx('h-full rounded-full transition-all duration-500', enough ? 'bg-green-500' : 'bg-brand-500')}
          style={{ width: `${pct}%` }}
        />
        <div className="absolute top-0 h-full w-px bg-slate-400" style={{ left: `${markerPct}%` }} />
      </div>
    </div>
  );
}
