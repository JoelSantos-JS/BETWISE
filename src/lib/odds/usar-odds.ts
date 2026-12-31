"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { ErroOdds, lerOdds } from "@/lib/odds/cliente";
import { agendar } from "@/lib/odds/relogio";
import type { FalhaOdds, RotaOdds } from "@/lib/odds/tipos";

export interface LeituraOdds<T> {
  dados: T | null;
  falha: FalhaOdds | null;
  carregando: boolean;
  atualizar: () => void;
}

interface EstadoLeitura<T> {
  chave: string;
  dados: T | null;
  falha: FalhaOdds | null;
  carregando: boolean;
}

const cancelavel = (t: ReturnType<typeof setTimeout>) => () => clearTimeout(t);

function inicial<T>(chave: string): EstadoLeitura<T> {
  return {
    chave,
    dados: null,
    falha: null,
    carregando: true,
  };
}

export function useOdds<T>(
  rota: RotaOdds,
  parametros: Record<string, string> = {},
  intervaloMs = 15000
): LeituraOdds<T> {
  const consulta = JSON.stringify(
    Object.entries(parametros).sort(([a], [b]) => a.localeCompare(b))
  );

  const intervalo = Number.isFinite(intervaloMs)
    ? Math.max(1000, intervaloMs)
    : 15000;

  const chave = JSON.stringify([rota, consulta, intervalo]);

  const [estado, definirEstado] = useState<EstadoLeitura<T>>(
    () => inicial<T>(chave)
  );

  const executar = useRef<(() => void) | null>(null);

  const atualizar = useCallback(() => {
    executar.current?.();
  }, []);

  useEffect(() => {
    let ativo = true;
    let ocupado = false;
    let ultimaBoa: number | null = null;
    let controlador: AbortController | null = null;

    let proxima: (() => void) | undefined;
    let vencimento: ReturnType<typeof setTimeout> | undefined;
    let limite: ReturnType<typeof setTimeout> | undefined;

    const validade = rota === "superodds" ? 30000 : intervalo * 3;
    const tempoLimite = Math.min(validade, Math.max(8000, intervalo));

    const entradas = JSON.parse(consulta) as [string, string][];
    const params = Object.fromEntries(entradas);

    definirEstado(inicial<T>(chave));

    function verificarValidade() {
      clearTimeout(vencimento);

      if (!ativo || ultimaBoa === null) return;

      const restante = validade - (Date.now() - ultimaBoa);

      if (restante > 0) {
        vencimento = setTimeout(verificarValidade, restante);
        return;
      }

      ultimaBoa = null;

      definirEstado((anterior) => {
        if (anterior.chave !== chave) return anterior;

        return {
          ...anterior,
          dados: null,
          falha: anterior.falha ?? "fora_do_ar",
        };
      });
    }

    async function buscar() {
      if (!ativo || ocupado) return;

      ocupado = true;
      proxima?.();
      verificarValidade();

      const pedido = new AbortController();
      controlador = pedido;

      limite = setTimeout(() => pedido.abort(), tempoLimite);

      definirEstado((anterior) => {
        if (anterior.chave !== chave) return inicial<T>(chave);
        if (anterior.dados !== null) return anterior;
        return { ...anterior, carregando: true };
      });

      try {
        const dados = await lerOdds<T>(rota, params, pedido.signal);

        if (!ativo) return;

        if (pedido.signal.aborted || dados == null) {
          throw new ErroOdds("fora_do_ar");
        }

        ultimaBoa = Date.now();

        definirEstado({
          chave,
          dados,
          falha: null,
          carregando: false,
        });

        verificarValidade();
      } catch (erro: unknown) {
        if (!ativo) return;

        const falha: FalhaOdds =
          erro instanceof ErroOdds ? erro.motivo : "fora_do_ar";

        const manter =
          falha === "fora_do_ar" &&
          ultimaBoa !== null &&
          Date.now() - ultimaBoa < validade;

        if (!manter) {
          ultimaBoa = null;
          clearTimeout(vencimento);
        }

        definirEstado((anterior) => ({
          chave,
          dados: manter && anterior.chave === chave ? anterior.dados : null,
          falha,
          carregando: false,
        }));
      } finally {
        clearTimeout(limite);
        ocupado = false;
        controlador = null;

        if (ativo) {
          // As Super Odds avisam com som: precisam continuar no ritmo com a aba escondida
          proxima = rota === "superodds"
            ? agendar(() => void buscar(), intervalo)
            : cancelavel(setTimeout(() => void buscar(), intervalo));
        }
      }
    }

    function aoVoltar() {
      verificarValidade();
    }

    executar.current = () => void buscar();

    document.addEventListener("visibilitychange", aoVoltar);
    window.addEventListener("focus", aoVoltar);
    window.addEventListener("pageshow", aoVoltar);

    void buscar();

    return () => {
      ativo = false;
      executar.current = null;
      controlador?.abort();

      proxima?.();
      clearTimeout(vencimento);
      clearTimeout(limite);

      document.removeEventListener("visibilitychange", aoVoltar);
      window.removeEventListener("focus", aoVoltar);
      window.removeEventListener("pageshow", aoVoltar);
    };
  }, [chave, consulta, intervalo, rota]);

  const atual = estado.chave === chave ? estado : inicial<T>(chave);

  return {
    dados: atual.dados,
    falha: atual.falha,
    carregando: atual.carregando,
    atualizar,
  };
}
