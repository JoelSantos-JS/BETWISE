// Fila dos pedidos de estatística: poucos por vez, os lançamentos na frente, a mesma aposta uma vez só.
// Quem sai da tela antes da vez desiste, e o pedido não é feito.

const GUARDA_MS = 30 * 60e3;
const FALHA_MS = 60e3;

type Entrada<T> = { ate: number; dados: Promise<T | null>; resolver: (dados: T | null) => void; esperando: number; comecou: boolean };

export function criarFila<T>(ler: (chave: string) => Promise<T>, { juntos = 2, agora = Date.now }: { juntos?: number; agora?: () => number } = {}) {
  const entradas = new Map<string, Entrada<T>>();
  const fila: string[] = [];
  let abertos = 0;

  function andar() {
    while (abertos < juntos && fila.length) {
      const chave = fila.shift()!, e = entradas.get(chave)!;
      e.comecou = true;
      abertos++;
      void ler(chave)
        .then((dados) => { e.ate = agora() + GUARDA_MS; e.resolver(dados); }, () => { e.ate = agora() + FALHA_MS; e.resolver(null); })
        .finally(() => { abertos--; andar(); });
    }
  }

  /** Entra na fila (ou pega o que já foi lido). null = não deu para ler; pedir de novo depois de 1 minuto tenta outra vez. */
  function pedir(chave: string, primeiro = false): { dados: Promise<T | null>; desistir: () => void } {
    for (const [k, v] of entradas) if (v.ate <= agora()) entradas.delete(k);
    let e = entradas.get(chave);
    if (!e) {
      let resolver!: (dados: T | null) => void;
      const dados = new Promise<T | null>((r) => { resolver = r; });
      e = { ate: Infinity, dados, resolver, esperando: 0, comecou: false };
      entradas.set(chave, e);
      if (primeiro) fila.unshift(chave); else fila.push(chave);
    }
    const minha = e;
    minha.esperando++;
    andar();
    let saiu = false;
    return {
      dados: minha.dados,
      desistir: () => {
        if (saiu) return;
        saiu = true;
        if (--minha.esperando || minha.comecou) return;
        fila.splice(fila.indexOf(chave), 1);
        entradas.delete(chave);
      },
    };
  }

  return { pedir };
}
