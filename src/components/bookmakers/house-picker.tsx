"use client";

import { useState } from 'react';
import type { Bookmaker } from '@/lib/types';
import { searchHouses } from '@/lib/bankroll';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export const legacyHousePrefix = 'legacy:';
export function HousePicker({ houses, value, onChange, label }: {
    houses: Bookmaker[]; value?: string; onChange: (id: string) => void; label: string;
}) {
    const [query, setQuery] = useState('');
    const matches = searchHouses(houses, query);
    const chosen = houses.find(h => h.id === value);
    const items = chosen && !matches.includes(chosen) ? [chosen, ...matches] : matches;
    return (
        <div className="grid gap-2">
            <Input className="h-10" aria-label={`Buscar ${label.toLowerCase()}`} placeholder="Buscar casa pelo nome" value={query} onChange={e => setQuery(e.target.value)} />
            <Select value={value ?? ''} onValueChange={id => { onChange(id); setQuery(''); }}>
                <SelectTrigger aria-label={label} className="min-h-11"><SelectValue placeholder="Selecione uma casa cadastrada" /></SelectTrigger>
                <SelectContent>
                    {value?.startsWith(legacyHousePrefix) && <SelectItem value={value}>{value.slice(legacyHousePrefix.length)} (sem vínculo)</SelectItem>}
                    {items.map(h => <SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>)}
                    {!matches.length && <p className="p-2 text-sm text-muted-foreground">Nenhuma casa encontrada. Confira o nome ou cadastre a casa no painel.</p>}
                </SelectContent>
            </Select>
        </div>
    );
}
