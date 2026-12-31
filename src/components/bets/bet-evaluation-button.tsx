'use client';

// O botão "Avaliar aposta" aparece em todo lugar, mas a avaliação (cálculo, histórico e quadro dos times) só baixa quando a pessoa toca nele.

import { useState, type ComponentType } from 'react';
import { Loader2, Scale } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { BetEvaluation, EvalFields } from './bet-evaluation';

type Full = ComponentType<Parameters<typeof BetEvaluation>[0]>;
let loaded: Full | null = null;

export function BetEvaluationButton({ fields, uid }: { fields: EvalFields; uid: string | null | undefined }) {
  const [Panel, setPanel] = useState<Full | null>(null), [loading, setLoading] = useState(false), [failed, setFailed] = useState(false);
  if (Panel) return <Panel fields={fields} uid={uid} autoRun />;
  const ready = Boolean(fields.event?.trim());
  const open = async () => {
    setLoading(true); setFailed(false);
    try { loaded ??= (await import('./bet-evaluation')).BetEvaluation; setPanel(() => loaded); }
    catch { setFailed(true); }
    finally { setLoading(false); }
  };
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="-ml-2 min-h-10 max-w-full gap-2 whitespace-normal px-2 text-sm font-medium text-muted-foreground hover:text-foreground"
        onClick={() => void open()}
        disabled={!ready || loading}
        aria-busy={loading}
        title={ready ? 'Mostra quem deve ganhar e compara a odd com os jogos recentes e com o seu histórico' : 'Preencha o evento'}
      >
        {loading ? <Loader2 aria-hidden="true" className="size-4 shrink-0 animate-spin" /> : <Scale aria-hidden="true" className="size-4 shrink-0" />}
        {fields.betType?.trim() ? 'Avaliar aposta' : 'Comparar os times'}
      </Button>
      {!ready && <span className="text-xs leading-5 text-muted-foreground">Preencha o evento</span>}
      {failed && <span role="alert" className="text-sm leading-5 text-perda">Não abriu agora. Confira a internet e toque de novo.</span>}
    </div>
  );
}
