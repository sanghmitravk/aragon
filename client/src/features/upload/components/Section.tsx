import clsx from 'clsx';
import { ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';

const TONES = {
  neutral: 'bg-slate-50',
  green: 'bg-green-50/70',
  red: 'bg-red-50/70',
} as const;

interface Props {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  tone?: keyof typeof TONES;
  defaultOpen?: boolean;
  children: ReactNode;
}

export function Section({ title, subtitle, icon, tone = 'neutral', defaultOpen = true, children }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className={clsx('rounded-xl', TONES[tone])}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-start justify-between gap-4 px-5 py-4 text-left"
      >
        <span>
          <span className="flex items-center gap-2 text-base font-semibold text-slate-900">
            {icon}
            {title}
          </span>
          {subtitle && <span className="mt-0.5 block text-xs text-slate-600">{subtitle}</span>}
        </span>
        <ChevronDown className={clsx('mt-1 size-4 shrink-0 text-slate-600 transition-transform', open && 'rotate-180')} />
      </button>
      {open && <div className="px-5 pb-5">{children}</div>}
    </section>
  );
}

export function ImageGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">{children}</div>;
}
