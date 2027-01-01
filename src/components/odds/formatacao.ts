import type { Resultado } from "@/lib/odds/tipos";

export const resultados: readonly Resultado[] = ["1", "X", "2"];

export const nomesResultados: Record<Resultado, string> = {
  "1": "Mandante",
  X: "Empate",
  "2": "Visitante",
};

const dataHora = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const horaCompleta = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

const decimal = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const percentual = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function horario(valor: string | number | null | undefined) {
  if (valor == null || valor === "") return "—";

  const data = new Date(valor);

  return Number.isNaN(data.getTime()) ? "—" : dataHora.format(data);
}

export function hora(valor: string | number | null | undefined) {
  if (valor == null || valor === "") return "—";

  const data = new Date(valor);

  return Number.isNaN(data.getTime()) ? "—" : horaCompleta.format(data);
}

export function odd(valor: number | null | undefined) {
  return valor != null && Number.isFinite(valor)
    ? decimal.format(valor)
    : "—";
}

export function porcentagem(
  valor: number | null | undefined,
  comSinal = true
) {
  if (valor == null || !Number.isFinite(valor)) return "—";

  const sinal = comSinal && valor > 0 ? "+" : "";

  return `${sinal}${percentual.format(valor)}%`;
}

export function idade(ms: number | null | undefined) {
  if (ms == null || !Number.isFinite(ms)) return "—";

  const segundos = Math.max(0, Math.floor(ms / 1000));

  if (segundos < 60) return `${segundos} s`;
  if (segundos < 3600) return `${Math.floor(segundos / 60)} min`;
  if (segundos < 86400) return `${Math.floor(segundos / 3600)} h`;

  return `${Math.floor(segundos / 86400)} d`;
}

export function enderecoSeguro(valor: string | null | undefined) {
  if (!valor || !valor.startsWith("https://")) return null;

  try {
    const url = new URL(valor);

    if (
      url.protocol !== "https:" ||
      !url.hostname ||
      url.username ||
      url.password
    ) {
      return null;
    }

    return url.href;
  } catch {
    return null;
  }
}

/** Divide o total em centavos inteiros: a soma das pernas é sempre o total digitado. */
export function dividirTotal(fracoes: number[], total: number): number[] {
  const centavos = Math.round(total * 100);
  const exatos = fracoes.map((fracao) => fracao * centavos);
  const partes = exatos.map(Math.floor);
  const sobra = centavos - partes.reduce((soma, parte) => soma + parte, 0);
  exatos
    .map((exato, indice) => ({ indice, resto: exato - Math.floor(exato) }))
    .sort((a, b) => b.resto - a.resto)
    .slice(0, Math.max(0, sobra))
    .forEach(({ indice }) => { partes[indice] += 1; });
  return partes.map((parte) => parte / 100);
}

export type AlvoValor = "total" | Resultado;

export interface PernaCalculo {
  resultado: Resultado;
  odd: number;
  fracao: number;
}

/**
 * Quanto colocar em cada perna.
 * `alvo` diz o que o valor digitado é: o total, ou o que já está (ou cabe) numa das pernas.
 * `passo` arredonda as outras pernas (1, 5, 10 reais). O lucro é refeito com os valores arredondados.
 */
export function calcularEntrada(pernas: PernaCalculo[], valor: number, alvo: AlvoValor, passo: number) {
  const fixa = pernas.find((perna) => perna.resultado === alvo);
  const total = fixa ? valor / fixa.fracao : valor;
  const centavos = Math.max(1, Math.round(passo * 100));

  const valores =
    !fixa && centavos === 1
      ? dividirTotal(pernas.map((perna) => perna.fracao), total)
      : pernas.map((perna) =>
          perna === fixa
            ? valor
            : (Math.max(1, Math.round((total * perna.fracao * 100) / centavos)) * centavos) / 100
        );

  const apostado = Math.round(valores.reduce((soma, parte) => soma + parte, 0) * 100) / 100;
  const retornos = pernas.map((perna, i) => valores[i] * perna.odd);
  const crescentes = [...retornos].sort((a, b) => a - b);

  return {
    valores,
    apostado,
    lucroMinimo: crescentes[0] - apostado,
    lucroMaximo: crescentes[crescentes.length - 1] - apostado,
    /** Duas pernas pagando, no pior par. */
    lucroDuplo: crescentes[0] + (crescentes[1] ?? 0) - apostado,
  };
}

/** Lucro em cada faixa de resultado, com os valores que a pessoa vai apostar de verdade (já arredondados). */
export function lucrosPorCenario(cenarios: { retornos: number[] }[], valores: number[]) {
  const apostado = valores.reduce((soma, valor) => soma + valor, 0);
  return cenarios.map(({ retornos }) => Math.round((retornos.reduce((soma, r, i) => soma + r * (valores[i] ?? 0), 0) - apostado) * 100) / 100);
}

export function tipoOdd(tipo: string | null | undefined) {
  switch (tipo?.toLowerCase()) {
    case "pa":
      return "P.A.";
    case "sem_pa":
      return "Sem P.A.";
    case "pp":
      return "P.P.";
    default:
      return tipo || "—";
  }
}

export function numeroDigitado(texto: string): number | null {
  const limpo = texto.trim().replace(/\s/g, "");

  if (!limpo) return null;

  const normalizado = limpo.includes(",")
    ? limpo.replace(/\./g, "").replace(",", ".")
    : limpo;

  if (!/^\d+(?:\.\d{0,2})?$/.test(normalizado)) return null;

  const valor = Number(normalizado);

  return Number.isFinite(valor) ? valor : null;
}
