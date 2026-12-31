import { Activity } from 'lucide-react';

export function Brand() {
  return (
    <span className="inline-flex shrink-0 items-center gap-2.5 text-[19px] font-semibold tracking-[-0.045em] text-foreground">
      <span className="grid size-8 place-items-center rounded-[10px] bg-primary text-primary-foreground">
        <Activity aria-hidden="true" className="size-5" strokeWidth={2.5} />
      </span>
      BetWise
    </span>
  );
}
