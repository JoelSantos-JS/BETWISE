"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, BellOff } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { RespostaSuperOdds, SuperOdd } from "@/lib/odds/tipos";
import { enderecoSeguro, odd } from "./formatacao";
import { confirmada, interessa, recente } from "./filtros-superodds";

function bip(contexto: AudioContext) {
  const inicio = contexto.currentTime;

  [0, 0.18, 0.36].forEach((atraso, indice) => {
    const oscilador = contexto.createOscillator();
    const ganho = contexto.createGain();
    const momento = inicio + atraso;

    oscilador.frequency.value = 740 + indice * 220;
    ganho.gain.setValueAtTime(0.2, momento);
    ganho.gain.exponentialRampToValueAtTime(0.001, momento + 0.16);

    oscilador.connect(ganho);
    ganho.connect(contexto.destination);

    oscilador.onended = () => {
      oscilador.disconnect();
      ganho.disconnect();
    };

    oscilador.start(momento);
    oscilador.stop(momento + 0.17);
  });
}

function notificar(novas: SuperOdd[]) {
  if (!("Notification" in window) || Notification.permission !== "granted") {
    return;
  }

  try {
    for (const item of novas.slice(0, 3)) {
      const titulo = `${item.casas.join(" + ") || item.casaNome}: ${odd(item.base)} → ${odd(item.odd)}`;

      const aviso = new Notification(titulo, {
        body: `${item.jogo}\n${item.pernas.map((p) => p.escolha).join(" + ")}`,
        tag: `betwise-${item.chave}`,
      });

      const destino = enderecoSeguro(item.link);

      aviso.onclick = () => {
        if (destino) {
          window.open(destino, "_blank", "noopener,noreferrer");
        } else {
          window.focus();
        }

        aviso.close();
      };
    }

    if (novas.length > 3) {
      new Notification(`Mais ${novas.length - 3} Super Odds lançadas`, {
        body: novas
          .slice(3, 8)
          .map((item) => `${item.jogo}: ${odd(item.odd)}`)
          .join("\n"),
        tag: "betwise-superodds-resumo",
      });
    }
  } catch {
    // Alguns navegadores oferecem apenas notificações por serviço em segundo plano.
  }
}

interface AvisoProps {
  dados: RespostaSuperOdds | null;
  minimo: number;
  prontas: boolean;
}

export function AvisoSuperOdds({ dados, minimo, prontas }: AvisoProps) {
  const [ligado, definirLigado] = useState(false);
  const [ativando, definirAtivando] = useState(false);
  const [mensagem, definirMensagem] = useState("");

  const som = useRef<AudioContext | null>(null);
  const vistos = useRef(new Map<string, number>());
  const primeira = useRef(true);
  const ultimaLeitura = useRef<RespostaSuperOdds | null>(null);
  const tituloOriginal = useRef("");
  const montado = useRef(false);

  useEffect(() => {
    montado.current = true;
    tituloOriginal.current = document.title;

    function restaurar() {
      document.title = tituloOriginal.current;
    }

    window.addEventListener("focus", restaurar);

    return () => {
      montado.current = false;
      window.removeEventListener("focus", restaurar);
      restaurar();

      const contexto = som.current;
      som.current = null;

      if (contexto && contexto.state !== "closed") {
        void contexto.close().catch(() => undefined);
      }
    };
  }, []);

  useEffect(() => {
    if (!dados || !prontas || ultimaLeitura.current === dados) return;

    ultimaLeitura.current = dados;

    if (dados.exemplo) {
      primeira.current = true;
      vistos.current.clear();
      document.title = tituloOriginal.current;
      return;
    }

    const agora = dados.agora;
    const novas: SuperOdd[] = [];

    vistos.current.forEach((quando, chave) => {
      if (agora - quando > 600000) vistos.current.delete(chave);
    });

    for (const item of dados.itens) {
      if (!recente(item, agora) || !interessa(item, minimo) || !confirmada(item, dados.casas)) continue;

      const chave = JSON.stringify([item.chave, item.odd]);

      if (vistos.current.has(chave)) continue;

      vistos.current.set(chave, agora);
      novas.push(item);
    }

    if (primeira.current) {
      primeira.current = false;
      return;
    }

    if (!novas.length) return;

    document.title = `(${novas.length}) Super Odds · BetWise`;

    if (!ligado) return;

    const contexto = som.current;

    if (contexto && contexto.state !== "closed") {
      void contexto
        .resume()
        .then(() => {
          if (montado.current && contexto.state === "running") bip(contexto);
        })
        .catch(() => {
          if (montado.current) {
            definirMensagem("O navegador bloqueou o som. Ligue o aviso novamente.");
          }
        });
    }

    notificar(novas);
  }, [dados, ligado, minimo, prontas]);

  async function alternar() {
    if (ativando) return;

    if (ligado) {
      definirLigado(false);
      definirMensagem("");

      if (som.current?.state === "running") {
        void som.current.suspend().catch(() => undefined);
      }

      return;
    }

    definirAtivando(true);
    definirMensagem("");

    try {
      const contexto = som.current ?? new AudioContext();
      som.current = contexto;

      const iniciarSom = contexto.resume();

      const permissao =
        "Notification" in window
          ? Notification.permission === "default"
            ? Notification.requestPermission().catch(() => "denied" as const)
            : Promise.resolve(Notification.permission)
          : Promise.resolve(null);

      await iniciarSom;

      if (!montado.current) return;

      bip(contexto);
      definirLigado(true);

      const resultado = await permissao;

      if (!montado.current) return;

      if (resultado !== "granted") {
        definirMensagem(
          resultado === null
            ? "Som ligado. Este navegador não oferece notificações."
            : "Som ligado. Permita notificações no navegador para receber avisos na tela."
        );
      }
    } catch {
      if (montado.current) {
        definirLigado(false);
        definirMensagem("Não foi possível ligar o som neste navegador.");
      }
    } finally {
      if (montado.current) definirAtivando(false);
    }
  }

  const Icone = ligado ? Bell : BellOff;

  return (
    <div className="flex min-w-0 max-w-full flex-col items-start gap-1.5 sm:items-end">
      <Button
        type="button"
        variant={ligado ? "secondary" : "default"}
        aria-pressed={ligado}
        disabled={ativando || Boolean(dados?.exemplo)}
        onClick={() => void alternar()}
        className="h-auto min-h-10 max-w-full gap-2 whitespace-normal rounded-lg px-4 py-2.5 text-sm font-semibold aria-pressed:bg-accent aria-pressed:text-primary disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100"
      >
        <Icone aria-hidden="true" className="size-4 shrink-0" />
        {ativando ? "Ativando…" : ligado ? "Aviso ligado" : "Ligar aviso com som"}
      </Button>

      {mensagem && (
        <p
          role="status"
          className="max-w-72 text-xs leading-5 text-muted-foreground sm:text-right"
        >
          {mensagem}
        </p>
      )}
    </div>
  );
}
