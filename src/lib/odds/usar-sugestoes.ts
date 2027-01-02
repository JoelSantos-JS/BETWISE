"use client";

import { useEffect, useMemo, useState } from "react";
import { collection } from "firebase/firestore";

import { cachedAllRows, readAllRows } from "@/lib/all-rows-cache";
import type { EvalData } from "@/lib/bets/evaluate";
import { db } from "@/lib/firebase";
import type { Bet } from "@/lib/types";
import { criarFila } from "./fila-vale";
import { historicoDoMes, pedidoDoJogo, pedidosDeJogador, type Historico, type JogoSugestao, type RespostaSugestoes } from "./sugestoes";

// Dois pedidos por vez, e o mesmo jogo só de novo depois de 30 minutos
const fila = criarFila<EvalData>(async (pedido) => {
  const r = await fetch("/api/avaliar", { method: "POST", headers: { "Content-Type": "application/json" }, body: pedido, signal: AbortSignal.timeout(32000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const dados = (await r.json()) as EvalData;
  if (dados.kind === "error" && /\bagora\.$/.test(dados.error)) throw new Error(dados.error); // falha de momento: tenta de novo depois
  return dados;
});

/** Os últimos jogos de cada jogo (e dos jogadores dele). undefined = ainda não chegou; null = não deu para ler. */
export function useUltimosJogos(jogos: JogoSugestao[], inventado: RespostaSugestoes["inventado"]) {
  const [lidos, definirLidos] = useState<Record<string, EvalData | null>>({});
  const chaves = inventado ? "[]" : JSON.stringify(jogos.flatMap((j) => {
    const p = pedidoDoJogo(j);
    return p ? [JSON.stringify(p), ...pedidosDeJogador(j).map((x) => JSON.stringify(x.pedido))] : [];
  }));

  // Falha de momento da ESPN: pede de novo depois de um tempo, só enquanto houver falha na tela
  const [vez, definirVez] = useState(0);
  const falhou = useMemo(() => (JSON.parse(chaves) as string[]).some((c) => lidos[c] === null), [chaves, lidos]);
  useEffect(() => {
    if (!falhou) return;
    const t = setInterval(() => definirVez((n) => n + 1), 90e3);
    return () => clearInterval(t);
  }, [falhou]);

  useEffect(() => {
    let vale = true;
    const pedidos = (JSON.parse(chaves) as string[]).map((chave) => {
      const p = fila.pedir(chave);
      void p.dados.then((d) => { if (vale) definirLidos((antes) => (antes[chave] === d && chave in antes ? antes : { ...antes, [chave]: d })); });
      return p;
    });
    return () => { vale = false; pedidos.forEach((p) => p.desistir()); };
  }, [chaves, vez]);

  return useMemo(() => (j: JogoSugestao, jogador?: string): EvalData | null | undefined => {
    if (inventado) return inventado.dados[jogador ? `${j.id}|${jogador}` : j.id] ?? null;
    const pedido = jogador ? pedidosDeJogador(j).find((x) => x.jogador === jogador)?.pedido : pedidoDoJogo(j);
    return pedido ? lidos[JSON.stringify(pedido)] : null;
  }, [inventado, lidos]);
}

/** O histórico do mês passado, lido da conta de quem está logado e contado só neste aparelho. undefined = lendo; null = não deu. */
export function useHistoricoDoMes(uid: string | null | undefined, inventado: RespostaSugestoes["inventado"], exemplo: boolean) {
  const [historico, definir] = useState<Historico | null | undefined>(undefined);
  useEffect(() => {
    if (exemplo) { if (inventado) definir(historicoDoMes(inventado.apostas)); return; }
    if (!uid) { definir(null); return; }
    let vale = true;
    definir(undefined);
    (async () => (await cachedAllRows<Bet>(uid, "bets")) ?? (await readAllRows<Bet>(uid, "bets", collection(db, "users", uid, "bets"))))()
      .then((apostas) => { if (vale) definir(historicoDoMes(apostas)); }, () => { if (vale) definir(null); });
    return () => { vale = false; };
    // No exemplo as apostas inventadas são sempre as mesmas: não precisa refazer a cada leitura
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, exemplo, Boolean(inventado)]);
  return historico;
}
