"use client";
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function HouseReturns({ names, values, onChange, prefix }: {
    names: string[]; values: string[]; onChange: (index: number, value: string) => void; prefix: string;
}) {
    return <fieldset className="space-y-2 rounded-xl border bg-muted/40 p-3">
        <legend className="px-1 text-sm font-semibold">Retorno recebido por casa</legend>
        <p className="text-xs text-muted-foreground">Digite o valor que entrou em dinheiro, incluindo a stake devolvida. Use 0 se não recebeu.</p>
        {names.map((name, i) => <div key={i} className="grid grid-cols-[1fr_8rem] items-center gap-2">
            <Label htmlFor={`${prefix}-return-${i}`}>Perna {i + 1} · {name}</Label>
            <Input id={`${prefix}-return-${i}`} type="number" step="0.01" min="0" inputMode="decimal" value={values[i] ?? ''} onChange={e => onChange(i, e.target.value)} />
        </div>)}
    </fieldset>;
}
export function parseReturns(values: string[], count: number) {
    if (!count) return null;
    const parsed = Array.from({ length: count }, (_, i) => values[i]?.trim() ? Number(values[i]) : NaN);
    return parsed.every(v => Number.isFinite(v) && v >= 0) ? parsed : null;
}
