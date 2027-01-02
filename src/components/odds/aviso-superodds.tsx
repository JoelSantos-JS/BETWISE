"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, BellOff } from "lucide-react";

import { Button } from "@/components/ui/button";
import { atrasoDoAviso, mediana, naCasa } from "@/lib/odds/superodds";
import type { RespostaSuperOdds, SuperOdd } from "@/lib/odds/tipos";
import { enderecoSeguro, odd, porcentagem } from "./formatacao";
import { GoldenCelular, useGoldenCelular } from "./golden-celular";
import { confirmada, guardar, interessa, ler, recente, temSurebet } from "./filtros-superodds";

const CHAVE_AVISO = "so_aviso";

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

async function mostrar(titulo: string, corpo: string, marca: string, destino: string | null, quieto = false) {
  try {
    const aviso = new Notification(titulo, { body: corpo, tag: marca, silent: quieto });
    aviso.onclick = () => {
      if (destino) window.open(destino, "_blank", "noopener,noreferrer");
      else window.focus();
      aviso.close();
    };
  } catch {
    // O Chrome do Android só aceita notificação pelo service worker, que já cuida do toque
    const registro = await navigator.serviceWorker?.getRegistration("/");
    await registro?.showNotification(titulo, {
      body: corpo,
      tag: marca,
      silent: quieto,
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      data: { url: destino ?? window.location.pathname },
    });
  }
}

const segundos = (ms: number) => `${(ms / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s`;

/** completa: o aviso já saiu sem a surebet; agora ela entra no mesmo aviso, sem som. */
function notificar(novas: SuperOdd[], exemplo?: boolean, completa = false) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const antes = exemplo ? "EXEMPLO · " : "";

  for (const item of novas.slice(0, 3)) {
    void mostrar(
      `${antes}${item.casas.join(" + ") || item.casaNome}: ${odd(item.base)} → ${odd(item.odd)}`,
      `${temSurebet(item) ? `Surebet ${porcentagem(item.surebet?.lucro ?? 0)}\n` : ""}${item.jogo}\n${item.pernas.map((p) => p.escolha).join(" + ")}`,
      `betwise-${item.chave}`,
      enderecoSeguro(item.link),
      completa
    ).catch(() => undefined);
  }

  if (novas.length > 3 && !completa) {
    void mostrar(
      `${antes}Mais ${novas.length - 3} Super Odds lançadas`,
      novas.slice(3, 8).map((item) => `${item.jogo}: ${odd(item.odd)}`).join("\n"),
      "betwise-superodds-resumo",
      null
    ).catch(() => undefined);
  }
}

interface AvisoProps {
  dados: RespostaSuperOdds | null;
  minimo: number;
  /** Casa escolhida no filtro: o toque no aviso abre o jogo nela, se a oferta estiver lá. */
  casa: string;
  prontas: boolean;
  /** A leitura caiu: com o aviso ligado, isso precisa aparecer. */
  semLeitura?: boolean;
}

export function AvisoSuperOdds({ dados, minimo, casa, prontas, semLeitura }: AvisoProps) {
  const [ligado, definirLigado] = useState(false);
  const [ativando, definirAtivando] = useState(false);
  const [mensagem, definirMensagem] = useState("");
  /** Ligado, mas o navegador só solta o som depois de um toque na página. */
  const [esperaToque, definirEsperaToque] = useState(false);
  // Só na memória: some ao fechar a página
  const [atrasos, definirAtrasos] = useState<number[]>([]);

  const golden = useGoldenCelular();

  const som = useRef<AudioContext | null>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const vistos = useRef(new Map<string, number>());
  const semSurebet = useRef(new Set<string>());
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

  // O aviso volta como a pessoa deixou
  useEffect(() => {
    if (ler(CHAVE_AVISO, "0") !== "1") return;

    definirLigado(true);

    try {
      const contexto = som.current ?? new AudioContext();
      som.current = contexto;
      definirEsperaToque(contexto.state !== "running");
      contexto.onstatechange = () => {
        if (montado.current && contexto.state === "running") definirEsperaToque(false);
      };
    } catch {
      definirMensagem("Não foi possível ligar o som neste navegador.");
    }
  }, []);

  useEffect(() => {
    if (!ligado || !esperaToque) return;

    function soltar(evento: Event) {
      // O próprio botão já cuida do som no clique dele
      if (botao.current?.contains(evento.target as Node)) return;
      void som.current?.resume().catch(() => undefined);
    }

    window.addEventListener("pointerup", soltar);
    window.addEventListener("keydown", soltar);

    return () => {
      window.removeEventListener("pointerup", soltar);
      window.removeEventListener("keydown", soltar);
    };
  }, [ligado, esperaToque]);

  useEffect(() => {
    if (!dados || !prontas || ultimaLeitura.current === dados) return;

    ultimaLeitura.current = dados;

    const agora = dados.agora;
    const novas: SuperOdd[] = [];
    const completas: SuperOdd[] = [];

    vistos.current.forEach((quando, chave) => {
      if (agora - quando > 600000) {
        vistos.current.delete(chave);
        semSurebet.current.delete(chave);
      }
    });

    for (const item of dados.itens) {
      if (!recente(item, agora) || !interessa(item, minimo) || !confirmada(item, dados.casas)) continue;

      const chave = JSON.stringify([item.chave, item.odd]);

      if (vistos.current.has(chave)) {
        if (temSurebet(item) && semSurebet.current.delete(chave)) completas.push(naCasa(item, casa));
        continue;
      }

      vistos.current.set(chave, agora);
      if (!temSurebet(item)) semSurebet.current.add(chave);
      novas.push(naCasa(item, casa));
    }

    if (primeira.current) {
      primeira.current = false;
      return;
    }

    if (ligado && completas.length) notificar(completas, dados.exemplo, true);
    if (!novas.length) return;

    document.title = `(${novas.length}) Super Odds · BetWise`;

    if (!ligado) return;

    const contexto = som.current;

    // À espera do toque, o bip não fica na fila para tocar atrasado
    if (contexto && contexto.state !== "closed" && !esperaToque) {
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

    notificar(novas, dados.exemplo);

    // Oferta que só interessa pela surebet espera a conta: não entra na medida
    const medidos = novas
      .filter((item) => item.golden || item.aumento >= minimo)
      .map((item) => atrasoDoAviso(item, dados))
      .filter((ms): ms is number => ms !== null);
    if (medidos.length) definirAtrasos((antes) => [...antes, ...medidos].slice(-50));
  }, [casa, dados, esperaToque, ligado, minimo, prontas]);

  async function alternar() {
    if (ativando) return;

    if (ligado && !esperaToque) {
      definirLigado(false);
      definirMensagem("");
      guardar(CHAVE_AVISO, "0");
      golden.acompanhar(false);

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
      definirEsperaToque(false);
      definirLigado(true);
      guardar(CHAVE_AVISO, "1");
      golden.acompanhar(true);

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
        ref={botao}
        type="button"
        variant={ligado ? "secondary" : "default"}
        aria-pressed={ligado}
        disabled={ativando}
        onClick={() => void alternar()}
        className="h-auto min-h-10 max-w-full gap-2 whitespace-normal rounded-full px-5 py-2.5 text-sm font-semibold aria-pressed:bg-accent aria-pressed:text-primary disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100"
      >
        <Icone aria-hidden="true" className="size-4 shrink-0" />
        {ativando ? "Ativando…" : ligado ? "Aviso ligado" : "Ligar aviso com som"}
      </Button>

      {ligado && esperaToque && (
        <p role="status" className="max-w-72 text-sm font-medium leading-5 text-aviso sm:text-right">
          Clique em qualquer lugar da página para o som voltar.
        </p>
      )}

      {ligado && semLeitura && (
        <p role="alert" className="max-w-72 text-sm font-medium leading-5 text-aviso sm:text-right">
          Sem leitura agora: nenhum aviso vai tocar até ela voltar.
        </p>
      )}

      {ligado && atrasos.length > 0 && (
        <p className="max-w-72 text-xs leading-5 tabular-nums text-muted-foreground sm:text-right">
          Último aviso: até {segundos(atrasos[atrasos.length - 1])} depois de o servidor ver a oferta
          {atrasos.length > 1 && ` · mediana de ${atrasos.length}: ${segundos(mediana(atrasos))}, pior ${segundos(Math.max(...atrasos))}`}
        </p>
      )}

      {ligado && !semLeitura && dados?.exemplo && (
        <p className="max-w-72 text-sm leading-5 text-muted-foreground sm:text-right">
          No exemplo, uma Super Odd é lançada por minuto.
        </p>
      )}

      {mensagem && (
        <p
          role="status"
          className="max-w-72 text-xs leading-5 text-muted-foreground sm:text-right"
        >
          {mensagem}
        </p>
      )}

      <GoldenCelular golden={golden} ligado={ligado} />
    </div>
  );
}
