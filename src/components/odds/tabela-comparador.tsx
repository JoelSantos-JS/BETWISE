"use client";

import { EstadoVazio, Numero, Secao } from "@/components/base";
import type { LinhaComparador, RespostaJogo, Resultado } from "@/lib/odds/tipos";
import { cn } from "@/lib/utils";

import { CampoEntrada, useEntrada } from "./entrada-surebet";
import { horario, idade, nomesResultados, odd, resultados } from "./formatacao";
import { IconeCasa } from "./icone-casa";
import { LinkCasa } from "./leitura-odds";
import { ListaSurebets } from "./lista-surebets";

interface LinhaCasa {
  casa: string;
  normal?: LinhaComparador;
  pa?: LinhaComparador;
  /** Margem da casa com a melhor odd de cada lado: quanto maior, melhor para quem aposta. */
  margem: number;
}

/** Uma linha por casa: a odd normal e a P.A. ficam na mesma célula. */
function porCasa(linhas: LinhaComparador[]): LinhaCasa[] {
  const casas = new Map<string, LinhaCasa>();
  for (const linha of linhas) {
    const casa = casas.get(linha.casa) ?? { casa: linha.casa, margem: 0 };
    if (linha.tipo === "pa") casa.pa = linha;
    else casa.normal = linha;
    casas.set(linha.casa, casa);
  }
  for (const casa of casas.values()) {
    casa.margem = -resultados.reduce((soma, r) => soma + 1 / Math.max(casa.normal?.odds[r] ?? 0, casa.pa?.odds[r] ?? 0, 0.01), 0);
  }
  return [...casas.values()].sort((a, b) => b.margem - a.margem || a.casa.localeCompare(b.casa));
}

// "AmazoniaSports" quebra entre as palavras, e não no meio de uma
const comQuebra = (nome: string) => nome.replace(/([a-z])([A-Z])/g, "$1\u200b$2");

const maior = (linhas: (LinhaComparador | undefined)[], r: Resultado) => Math.max(0, ...linhas.map((linha) => linha?.odds[r] ?? 0));

export function TabelaComparador({ dados }: { dados: RespostaJogo }) {
  const { jogo, casasNomes } = dados;
  const entrada = useEntrada();
  const duplos = jogo.duplos ?? [];
  const casas = porCasa(jogo.linhas);
  const times = jogo.nome.split(" x ");
  const nomes: Record<Resultado, string> = { "1": times[0] || nomesResultados["1"], X: "Empate", "2": times[1] || nomesResultados["2"] };

  const melhor = Object.fromEntries(resultados.map((r) => [r, maior(jogo.linhas, r)])) as Record<Resultado, number>;
  // No X a P.A. não muda nada: a marca de melhor P.A. é só para 1 e 2
  const melhorPA = { "1": maior(casas.map((c) => c.pa), "1"), X: 0, "2": maior(casas.map((c) => c.pa), "2") };
  const temPA = casas.some((casa) => casa.pa);

  return (
    <div className="min-w-0 space-y-6 sm:space-y-8">
      <section className="min-w-0 space-y-3">
        <div className="flex min-w-0 items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-[-0.03em] sm:text-xl">{jogo.nome}</h2>
            <p className="mt-0.5 text-sm leading-5 tabular-nums text-muted-foreground">
              {jogo.liga} · {horario(jogo.inicio)} · {jogo.casas} {jogo.casas === 1 ? "casa" : "casas"}
            </p>
          </div>
          {jogo.refSure != null && (
            <div className="shrink-0 text-right">
              <div className="text-sm leading-5 text-muted-foreground">Sure</div>
              <Numero valor={jogo.refSure} formato="porcentagem" casas={2} cor="sinal" className="text-xl font-semibold tracking-[-0.035em]" />
            </div>
          )}
        </div>

        {!casas.length ? (
          <EstadoVazio className="superficie" titulo="Nenhuma odd disponível para este jogo" />
        ) : (
          <>
            <div className="superficie overflow-hidden">
              <table className="w-full table-fixed text-sm">
                <caption className="sr-only">Odds de {jogo.nome} em cada casa</caption>
                <thead>
                  <tr className="border-b align-bottom text-muted-foreground">
                    <th scope="col" className="w-[42%] px-2.5 py-2.5 text-left font-medium sm:w-[37%] sm:px-5">Casa</th>
                    {resultados.map((r) => (
                      <th key={r} scope="col" className="px-1 py-2.5 text-center font-medium">
                        <span className="block text-base font-semibold leading-5 text-foreground">{r}</span>
                        <span className="line-clamp-2 text-xs font-normal leading-4" title={nomes[r]}>{nomes[r]}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {casas.map(({ casa, normal, pa }) => {
                    const linha = normal ?? pa;
                    const nome = casasNomes[casa] || casa;
                    return (
                      <tr key={casa} className="transition-colors hover:bg-muted/40">
                        <th scope="row" className="px-2.5 py-2 text-left font-normal sm:px-5">
                          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                            <IconeCasa id={casa} nome={nome} className="size-6 rounded-lg text-[10px] sm:size-8 sm:rounded-[10px] sm:text-xs" />
                            <div className="min-w-0 flex-1">
                              {linha?.link ? (
                                <LinkCasa endereco={linha.link} nome={linha.noJogo ? `o jogo na ${nome}` : nome} className="min-h-6 min-w-0 text-[13px] font-semibold leading-4 [&>svg]:hidden sm:text-sm sm:leading-5 sm:[&>svg]:block">
                                  <span className="min-w-0 [overflow-wrap:anywhere]">{comQuebra(nome)}</span>
                                </LinkCasa>
                              ) : (
                                <span className="block font-semibold leading-5">{nome}</span>
                              )}
                              {linha?.lido && dados.agora && (
                                <span className="block text-xs leading-4 tabular-nums text-muted-foreground">há {idade(dados.agora - linha.lido)}</span>
                              )}
                              {linha?.emPausa && <span className="block text-xs leading-4 text-aviso">em pausa</span>}
                              {linha?.invertido && <span className="block text-xs leading-4 text-aviso">times trocados lá</span>}
                            </div>
                          </div>
                        </th>

                        {resultados.map((r) => {
                          const n = normal?.odds[r] ?? null, p = pa?.odds[r] ?? null;
                          const campea = n !== null && n === melhor[r];
                          const campeaPA = p !== null && (p === melhor[r] || p === melhorPA[r]);
                          return (
                            <td key={r} className="px-1 py-2 text-center align-middle">
                              <span className={cn("numero inline-block min-w-12 rounded-lg px-1.5 py-0.5 text-base font-semibold leading-6", campea && "bg-ganho/15 text-ganho", n === null && "text-muted-foreground")}>
                                {odd(n)}
                                {campea && <span className="sr-only"> melhor odd</span>}
                              </span>
                              {p !== null && r !== "X" && (
                                <span className={cn("numero mt-0.5 block text-xs leading-4 text-muted-foreground", campeaPA && "font-semibold text-aviso")}>
                                  P.A. {odd(p)}
                                  {campeaPA && <span className="sr-only"> melhor P.A.</span>}
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <p className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-sm leading-5 text-muted-foreground">
              <span><span className="font-semibold text-ganho">Verde</span>: melhor odd</span>
              {temPA && <span><span className="font-semibold text-aviso">Amarelo</span>: melhor P.A.</span>}
            </p>
          </>
        )}
      </section>

      {(jogo.sureBets.length > 0 || duplos.length > 0) && <CampoEntrada entrada={entrada} />}

      {jogo.sureBets.length > 0 && (
        <Secao titulo="Surebet deste jogo">
          <ListaSurebets itens={jogo.sureBets} entrada={entrada} agora={dados.agora} mostrarJogo={false} />
        </Secao>
      )}

      {duplos.length > 0 && (
        <Secao titulo="Duplo green deste jogo" descricao="P.A. no 1 e no 2 em casas diferentes, com o melhor X.">
          <ListaSurebets itens={duplos} entrada={entrada} agora={dados.agora} mostrarJogo={false} duplo />
        </Secao>
      )}
    </div>
  );
}
