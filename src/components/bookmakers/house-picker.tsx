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
        <div className="min-w-0 space-y-2">
            <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-[minmax(0,0.9fr)_minmax(0,1.3fr)] sm:gap-3">
                <Input
                    className="h-10 min-w-0 sm:h-9 bg-background text-base sm:text-sm"
                    aria-label={`Buscar ${label.toLowerCase()}`}
                    placeholder="Buscar casa pelo nome"
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                />

                <Select
                    value={value ?? ''}
                    onValueChange={id => { onChange(id); setQuery(''); }}
                >
                    <SelectTrigger
                        aria-label={label}
                        className="h-10 w-full sm:h-9 min-w-0 max-w-full gap-2 bg-background text-left [&>span]:min-w-0 [&>span]:truncate [&>svg]:shrink-0"
                    >
                        <SelectValue placeholder="Selecione uma casa cadastrada" />
                    </SelectTrigger>

                    <SelectContent
                        position="popper"
                        className="max-h-[min(22rem,var(--radix-select-content-available-height))] w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-2rem)]"
                    >
                        {value?.startsWith(legacyHousePrefix) && (
                            <SelectItem
                                className="min-h-11 whitespace-normal break-words py-2.5 [overflow-wrap:anywhere]"
                                value={value}
                            >
                                {value.slice(legacyHousePrefix.length)} (sem vínculo)
                            </SelectItem>
                        )}

                        {items.map(h => (
                            <SelectItem
                                key={h.id}
                                value={h.id}
                                className="min-h-11 whitespace-normal break-words py-2.5 [overflow-wrap:anywhere]"
                            >
                                {h.name}
                            </SelectItem>
                        ))}

                        {!matches.length && (
                            <p className="px-3 py-4 text-sm leading-5 text-muted-foreground">
                                Nenhuma casa encontrada. Confira o nome ou cadastre a casa no painel.
                            </p>
                        )}
                    </SelectContent>
                </Select>
            </div>

            {!matches.length && (
                <p role="status" className="text-xs leading-5 text-muted-foreground">
                    Nenhuma casa encontrada. Confira o nome ou cadastre a casa no painel.
                </p>
            )}
        </div>
    );
}
