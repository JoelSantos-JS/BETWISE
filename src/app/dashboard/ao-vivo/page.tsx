'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Cabecalho, Carregando, EstadoVazio } from '@/components/base';
import { useAuth } from '@/context/auth-context';
import { brDay } from '@/lib/results/auto-check';
import { LiveBoard } from '@/components/results/live-board';
import { PropsPanel } from '@/components/props/props-panel';

/** Tela só do ao vivo: props de jogador e o placar das apostas pendentes. */
export default function AoVivoPage() {
  const { user, loading } = useAuth();
  const [today, setToday] = useState(() => brDay(new Date()));
  useEffect(() => { const t = window.setInterval(() => setToday(brDay(new Date())), 60_000); return () => window.clearInterval(t); }, []);
  if (loading) return <Carregando rotulo="Restaurando sessão…" linhas={3} />;
  if (!user) return <EstadoVazio titulo="Acesso restrito" acao={<Link href="/login" className="link-acao">Entrar para ver o ao vivo</Link>} />;
  return (
    <div className="pagina">
      <Cabecalho
        titulo="Ao vivo"
        descricao={<span className="sr-only">Acompanhamento</span>}
      />

      <PropsPanel uid={user.uid} day={today} today={today} />

      <div className="min-w-0 border-t pt-7 sm:pt-9">
        <LiveBoard always />
      </div>
    </div>
  );
}
