'use strict';
// Golden no celular: quando surge uma Golden com odd de 1,50 a 2,00, chama o site, que manda o aviso aos celulares
// cadastrados. Sem BETWISE_URL no ambiente, fica desligado. Nenhum pedido a mais às casas.
const FAIXA = { de: 1.5, ate: 2 };
const VALE_MS = 2 * 60e3; // Golden esgota rápido: aviso mais velho que isto não sai
const centavos = n => Math.round(Number(n) * 100) / 100; // a mesma conta que aparece na tela

/** Golden para todos (não a de conta nova), com a odd na faixa, as duas pontas incluídas. */
const serve = i => Boolean(i && i.golden && !i.novosJogadores && centavos(i.odd) >= FAIXA.de && centavos(i.odd) <= FAIXA.ate);

function criarGolden({ url = '', senha = '', casas = [], linkNaCasa = () => null, espelhos = () => [], pedir = fetch, agora = Date.now, espera = ms => new Promise(r => setTimeout(r, ms).unref()), log = console.error } = {}) {
  let alvo = null;
  try { const u = url && new URL('/api/golden/lancou', url); if (u && (u.protocol === 'https:' || ['127.0.0.1', 'localhost'].includes(u.hostname))) alvo = u.href; } catch { /* endereço inválido */ }
  const ligado = Boolean(alvo && senha);
  const avisadas = new Map(); // lista da casa + id -> início do jogo

  // A mesma Golden na Betaro e na VelvetSpin, suspensa e de volta, ou com a odd mexida, é um aviso só
  function novas(itens) {
    for (const [k, inicio] of avisadas) if (inicio <= agora()) avisadas.delete(k);
    return itens.filter(serve).flatMap(i => {
      const casa = casas.find(c => c.id === i.casa); if (!casa) return [];
      const chave = `${casa.integracao}|${i.id}`;
      if (avisadas.has(chave)) return [];
      avisadas.set(chave, i.inicio);
      return [{
        chave, tag: `${i.id}|${i.odd}`, golden: true, casas: [casa.nome, ...espelhos([casa.id]).map(c => c.nome)], jogo: i.jogo, liga: i.liga, inicio: i.inicio,
        pernas: i.pernas.map(p => ({ escolha: p.escolha, mercado: p.mercado })), odd: centavos(i.odd), base: centavos(i.base), limite: i.limite, novaEm: i.novaEm, link: linkNaCasa(casa.id, i)
      }];
    });
  }
  const chamar = corpo => pedir(alvo, { method: 'POST', headers: { Authorization: `Bearer ${senha}`, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), redirect: 'error', signal: AbortSignal.timeout(10000) });

  /** Chamado a cada lançamento. Tenta 3 vezes em poucos segundos; o site não repete a que já mandou. */
  async function lancou(itens) {
    if (!ligado) return null;
    const ofertas = novas(itens);
    if (!ofertas.length) return null;
    for (const folga of [0, 3000, 10000]) {
      if (folga) await espera(folga);
      if (agora() - Math.min(...ofertas.map(o => o.novaEm)) > VALE_MS) break;
      let motivo;
      try {
        const r = await chamar({ ofertas });
        if (r.ok) return await r.json().catch(() => ({}));
        motivo = `HTTP ${r.status}`;
        if (r.status < 500 && r.status !== 429) { log(`Golden no celular: o site recusou (${motivo}).`); return null; }
      } catch (e) { motivo = e.name === 'TimeoutError' ? 'demorou demais' : e.message; }
      log(`Golden no celular: não saiu (${motivo}).`);
    }
    return null;
  }
  return { ligado, lancou, testar: () => chamar({ teste: true }) };
}

module.exports = { criarGolden, serve, FAIXA };
