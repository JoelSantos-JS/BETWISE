import { Activity } from 'lucide-react';

export function Brand() {
  return (
    <span className="inline-flex shrink-0 items-center gap-2.5 text-lg font-bold tracking-tight text-foreground">
      <span className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground">
        <Activity aria-hidden="true" className="size-5" strokeWidth={2.5} />
      </span>
      BetWise
    </span>
  );
}
