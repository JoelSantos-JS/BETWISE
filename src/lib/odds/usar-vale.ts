"use client";

import { useEffect, useState, type RefObject } from "react";
import type { EvalData } from "@/lib/bets/evaluate";
import { criarFila } from "./fila-vale";
import type { Pedido } from "./vale";

const fila = criarFila<EvalData>(async (pedido) => {
  const r = await fetch("/api/avaliar", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: pedido, signal: AbortSignal.timeout(32000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const dados = (await r.json()) as EvalData;
  // "Não consegui consultar a ESPN agora" vem com status 200: é falha de momento, tenta de novo depois
  if (dados.kind === "error" && /\bagora\.$/.test(dados.error)) throw new Error(dados.error);
  return dados;
});

/** Os jogos recentes da oferta, buscados só com o cartão perto da tela. undefined = ainda não chegou; null = não deu para ler. */
export function useJogosDaOferta(pedido: Pedido | null, alvo: RefObject<HTMLElement | null>, primeiro: boolean) {
  const chave = pedido ? JSON.stringify(pedido) : "";
  const [lido, definirLido] = useState<{ chave: string; dados: EvalData | null } | null>(null);

  useEffect(() => {
    const no = alvo.current;
    if (!chave || !no) return;
    let sair: (() => void) | null = null;
    // Segue olhando: quem sai da tela antes da vez desiste, e quem volta depois de uma falha tenta de novo
    const olho = new IntersectionObserver((vistos) => {
      const aparece = vistos[vistos.length - 1].isIntersecting;
      if (!aparece) { sair?.(); sair = null; return; }
      if (sair) return;
      const { dados, desistir } = fila.pedir(chave, primeiro);
      let vale = true;
      sair = () => { vale = false; desistir(); };
      void dados.then((d) => { if (vale) definirLido((antes) => (antes?.chave === chave && antes.dados === d ? antes : { chave, dados: d })); });
    }, { rootMargin: "600px" });
    olho.observe(no);
    return () => { olho.disconnect(); sair?.(); };
    // "primeiro" só muda o lugar na fila: não refaz o pedido
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alvo, chave]);

  return lido && lido.chave === chave ? lido.dados : undefined;
}
