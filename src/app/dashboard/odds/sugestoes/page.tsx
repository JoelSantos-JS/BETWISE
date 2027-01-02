"use client";

import { useMemo, useState } from "react";
import { usePathname } from "next/navigation";

import { Cabecalho, EstadoVazio, Secao } from "@/components/base";
import { porcentagem } from "@/components/odds/formatacao";
import { ItemMultipla } from "@/components/odds/item-multipla";
import { acertos, ItemSugestao } from "@/components/odds/item-sugestao";
import { Atualizacao, ConteudoOdds } from "@/components/odds/leitura-odds";
import { useAuth } from "@/context/auth-context";
import { ehExemplo } from "@/lib/odds/base";
import {
  APOSTAS_PARA_PESAR, ehEsporte, montarLista, NOME_ESPORTE,
  type EsporteSugestao, type Historico, type JogoSugestao, type RespostaSugestoes, type Sugestao,
} from "@/lib/odds/sugestoes";
import { montarMultiplas } from "@/lib/odds/multiplas";
import { useOdds } from "@/lib/odds/usar-odds";
import { useHistoricoDoMes, useUltimosJogos } from "@/lib/odds/usar-sugestoes";
import { cn } from "@/lib/utils";

/** Cada jogo custa uma consulta aos últimos jogos dos dois times: confere os que começam antes, e mais quando a pessoa pedir. */
const JOGOS_POR_VEZ = 8;
type Filtro = EsporteSugestao | "todos";

function SeuMes({ historico }: { historico: Historico | null | undefined }) {
  if (historico === undefined) return <p role="status" className="text-sm text-muted-foreground">Lendo suas apostas do mês passado…</p>;
  if (historico === null) return <p className="text-sm text-muted-foreground">Não consegui ler suas apostas agora. As sugestões aparecem sem o seu histórico.</p>;
  const tipos = [...historico.tipos.values()].sort((a, b) => b.apostas - a.apostas);
  const fortes = tipos.filter((t) => t.apostas >= APOSTAS_PARA_PESAR).sort((a, b) => b.retorno - a.retorno);
  const poucas = tipos.length - fortes.length;

  return (
    <section aria-label={`Seu mês de ${historico.mes}`} className="superficie min-w-0 rounded-2xl border border-border/70 px-4 py-3 text-sm leading-5">
      <h2 className="font-semibold">Você em {historico.mes}</h2>
      {!tipos.length ? (
        <p className="mt-1 text-muted-foreground">Nenhuma aposta simples de futebol ou NBA resolvida no mês.</p>
      ) : (
        <>
          {fortes.length > 0 && (
            <ul className="mt-1.5 grid gap-x-6 gap-y-1 sm:grid-cols-2">
              {fortes.slice(0, 6).map((t) => (
                <li key={t.chave} className="numero flex min-w-0 items-baseline justify-between gap-3">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{t.nome[0].toUpperCase() + t.nome.slice(1)}</span>
                  <span className="shrink-0 text-muted-foreground">
                    {acertos(t)} <span className={cn("font-semibold", t.retorno >= 0 ? "text-ganho" : "text-perda")} title="Lucro médio por aposta, como se todas tivessem o mesmo valor">{porcentagem(t.retorno * 100)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {poucas > 0 && (
            <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
              {fortes.length ? `Mais ${poucas} ${poucas === 1 ? "tipo" : "tipos"} com` : "Todos os tipos têm"} menos de {APOSTAS_PARA_PESAR} apostas: aparecem no cartão, mas não mudam a ordem.
            </p>
          )}
        </>
      )}
    </section>
  );
}

function Grupo({ itens, dadosDe, mes }: { itens: Sugestao[]; dadosDe: ReturnType<typeof useUltimosJogos>; mes?: string }) {
  return (
    <ul className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {itens.map((s) => (
        <li key={`${s.jogo.id}|${s.entrada.id}`} className="grid min-w-0">
          <ItemSugestao item={s} dados={dadosDe(s.jogo, s.entrada.jogador)} mes={mes} />
        </li>
      ))}
    </ul>
  );
}

function Sugestoes({ dados }: { dados: RespostaSugestoes }) {
  const { user } = useAuth();
  const exemplo = ehExemplo(usePathname());
  const historico = useHistoricoDoMes(user?.uid, dados.inventado, exemplo);
  const [filtro, definirFiltro] = useState<Filtro>("todos");
  const [limite, definirLimite] = useState(JOGOS_POR_VEZ);

  const conhecidos = useMemo(() => dados.jogos.filter((j) => ehEsporte(j.esporte)), [dados.jogos]);
  const esportes = (Object.keys(NOME_ESPORTE) as EsporteSugestao[]).filter((e) => conhecidos.some((j) => j.esporte === e));
  const jogos = conhecidos.filter((j) => filtro === "todos" || j.esporte === filtro);
  const vistos = useMemo<JogoSugestao[]>(() => jogos.slice(0, limite), [conhecidos, filtro, limite]); // eslint-disable-line react-hooks/exhaustive-deps
  const dadosDe = useUltimosJogos(vistos, dados.inventado);
  const { boas, caras, conferidas } = useMemo(() => montarLista(vistos, dadosDe, historico ?? null), [vistos, dadosDe, historico]);
  const multiplas = useMemo(() => ([["Duplas", 2], ["Triplas", 3]] as const).map(([titulo, n]) => ({ titulo, n, itens: montarMultiplas(conferidas, n) })), [conferidas]);
  const buscando = vistos.filter((j) => dadosDe(j) === undefined).length;
  const semDados = vistos.filter((j) => { const d = dadosDe(j); return d === null || (d?.kind === "error" && !d.compare); }).length;

  return (
    <div className="space-y-5 sm:space-y-6">
      <SeuMes historico={historico} />

      {esportes.length > 1 && (
        <div role="group" aria-label="Esporte" className="flex min-w-0 flex-wrap gap-2">
          {(["todos", ...esportes] as Filtro[]).map((e) => (
            <button
              key={e}
              type="button"
              aria-pressed={filtro === e}
              onClick={() => definirFiltro(e)}
              className={cn(
                "inline-flex min-h-10 items-center rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                filtro === e ? "border-primary/60 bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground"
              )}
            >
              {e === "todos" ? "Todos" : NOME_ESPORTE[e]}
            </button>
          ))}
        </div>
      )}

      <Secao
        titulo={<span className="flex items-baseline gap-2.5">Sugestões <span className="numero text-sm font-medium text-ganho">{boas.length}</span></span>}
        descricao="Só entra o que tem 20 jogos conferidos, bateu em pelo menos 7 de cada 10 e está com a odd boa. A chance junta os 20 jogos com a odd justa do mercado. É estimativa, não certeza."
        acoes={
          <p role="status" className="numero text-xs text-muted-foreground">
            {buscando > 0 ? `Conferindo ${vistos.length - buscando} de ${vistos.length} jogos…` : `${vistos.length - semDados} de ${jogos.length} jogos conferidos`}
            {semDados > 0 && ` · ${semDados} sem dados na ESPN`}
          </p>
        }
      >
        {boas.length > 0 ? (
          <Grupo itens={boas} dadosDe={dadosDe} mes={historico?.mes} />
        ) : buscando > 0 ? (
          <p className="text-sm text-muted-foreground">Buscando os últimos jogos…</p>
        ) : (
          <EstadoVazio className="superficie px-5 py-8" titulo="Nenhuma entrada boa agora" descricao={jogos.length ? "Nos jogos conferidos, nada bateu bastante com uma odd que pague." : "As casas não mandaram jogos das próximas 36 horas."} />
        )}
        {jogos.length > limite && (
          <div className="mt-4 flex justify-center">
            <button type="button" className="acao-discreta min-h-11 px-5 text-foreground" disabled={buscando > 0} onClick={() => definirLimite((n) => n + JOGOS_POR_VEZ)}>
              Conferir mais jogos ({jogos.length - limite})
            </button>
          </div>
        )}
      </Secao>

      {multiplas.map(({ titulo, n, itens }) => (
        <Secao
          key={titulo}
          titulo={<span className="flex items-baseline gap-2.5">{titulo} <span className="numero text-sm font-medium text-muted-foreground">{itens.length}</span></span>}
          descricao={n === 2 ? "Duas odds baixas que bateram em pelo menos 7 de cada 10, em jogos diferentes e na mesma casa." : "A mesma regra com três jogos: paga mais e bate menos."}
        >
          {itens.length > 0 ? (
            <ul className="grid min-w-0 gap-3 sm:grid-cols-2">
              {itens.map((m) => <li key={m.id} className="grid min-w-0"><ItemMultipla item={m} /></li>)}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{buscando > 0 ? "Conferindo os jogos…" : `Nos jogos conferidos, nenhuma casa tem ${n === 2 ? "duas" : "três"} odds assim agora.`}</p>
          )}
        </Secao>
      ))}

      {caras.length > 0 && (
        <Secao
          titulo={<span className="flex items-baseline gap-2.5">Bate bastante, mas a odd é baixa <span className="numero text-sm font-medium text-muted-foreground">{caras.length}</span></span>}
          descricao="As que mais bateram em 20 jogos vêm primeiro. Só valem se a odd subir."
        >
          <Grupo itens={caras.slice(0, 9)} dadosDe={dadosDe} mes={historico?.mes} />
        </Secao>
      )}
    </div>
  );
}

export default function SugestoesPage() {
  const leitura = useOdds<RespostaSugestoes>("sugestoes", {}, 30000);

  return (
    <div className="pagina space-y-5 sm:space-y-6">
      <Cabecalho
        titulo="Sugestões"
        descricao={<Atualizacao intervalo={30} atualizado={leitura.dados?.atualizado} atualizar={leitura.atualizar} carregando={leitura.carregando} />}
      />
      {!leitura.dados && leitura.falha === "nao_encontrado" ? (
        <EstadoVazio className="superficie px-5 py-10" titulo="Falta atualizar o servidor de odds" descricao="A aba está pronta, mas a VPS ainda roda a versão sem as sugestões." />
      ) : (
        <ConteudoOdds leitura={leitura}>{(dados) => <Sugestoes dados={dados} />}</ConteudoOdds>
      )}
    </div>
  );
}
