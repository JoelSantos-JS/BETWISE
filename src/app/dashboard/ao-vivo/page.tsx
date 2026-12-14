'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/auth-context';
import { brDay } from '@/lib/results/auto-check';
import { LiveBoard } from '@/components/results/live-board';
import { PropsPanel } from '@/components/props/props-panel';

/** Tela só do ao vivo: props de jogador e o placar das apostas pendentes. */
export default function AoVivoPage() {
  const { user, loading } = useAuth();
  const [today, setToday] = useState(() => brDay(new Date()));
  useEffect(() => { const t = window.setInterval(() => setToday(brDay(new Date())), 60_000); return () => window.clearInterval(t); }, []);
  if (loading) return <p role="status" className="text-sm text-muted-foreground">Restaurando sessão…</p>;
  if (!user) return <p><Link href="/login" className="underline">Entrar para ver o ao vivo</Link></p>;
  return (
    <div className="space-y-5 text-foreground">
      <header className="betwise-hero rounded-2xl border p-3">
        <p className="betwise-eyebrow">Acompanhamento</p>
        <h1 className="text-2xl font-bold">Ao vivo</h1>
      </header>
      <PropsPanel uid={user.uid} day={today} today={today} />
      <LiveBoard always />
    </div>
  );
}
