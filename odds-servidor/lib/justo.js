'use strict';
// Valor justo de uma Super Odd: a odd que a oferta teria sem a margem da casa, pela MESMA linha com os dois lados abertos.
// Duas fontes: a Jogada7 (outro fornecedor) e o lado contrário nas casas das Super Odds. Com as duas, vale a mais exigente.
// Roda por fora do aviso: a Super Odd aparece na hora e o valor justo entra logo depois.
const { mesmoTime } = require('./times');

const SITE = 'https://jogada7.fun';
const RELER_MS = 30 * 60e3;    // relê a mesma oferta
const VALIDO_MS = 45 * 60e3;   // conta mais velha que isto some
const TENTAR_MS = 5 * 60e3;    // sem preço: espera antes de tentar de novo
const LISTA_MS = 10 * 60e3;    // lista de jogos da NBA na Jogada7
const PAUSA_MS = 10 * 60e3;    // a Jogada7 recusou

const plano = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const preco = v => { const n = Number(v); return Number.isFinite(n) && n > 1 ? n : null; };

/** Odd justa de um lado, tirando a margem na proporção. lados = as odds de todos os outros resultados. */
function semMargem(odd, lados) {
  const soma = 1 / odd + lados.reduce((a, o) => a + 1 / o, 0);
  // Abaixo de 100% falta resultado; margem acima de 25% não serve de referência
  return soma >= 0.99 && soma <= 1.25 ? odd * soma : null;
}

const PARTES = [['pts', /^(pts|pontos)$/], ['reb', /^(reb|rebotes|ressaltos)$/], ['ast', /^(ast|assistencias)$/], ['tres', /^(cestas|arremessos) de 3( pontos)?( convertidos)?$/], ['blk', /^(blocks|bloqueios|tocos)$/], ['stl', /^(steals|roubos)( de bola)?$/]];
/** "Pontos, assistências e rebotes" -> "pts+reb+ast". Pedaço desconhecido (turnovers, 1º quarto) anula: seria outro mercado. */
function partesDe(texto) {
  const pedacos = plano(texto).split(/\s*(?:,|\+|-|\be\b)\s*/).filter(Boolean);
  const achadas = pedacos.map(t => (PARTES.find(([, re]) => re.test(t)) || [])[0]);
  return achadas.length && achadas.every(Boolean) && new Set(achadas).size === achadas.length ? PARTES.map(([p]) => p).filter(p => achadas.includes(p)).join('+') : '';
}

/** O que procurar na outra casa: o mercado, o lado e a linha. null quando a oferta não tem os dois lados. */
function alvoDaOferta(item) {
  if (!item || !item.pernas || item.pernas.length !== 1) return null;
  const { escolha, mercado } = item.pernas[0];
  // Só sai o parêntese que não muda a aposta; "(1º tempo)" fica e o mercado deixa de bater
  const m = plano(mercado).replace(/\((?:incluindo prorrogacao[^)]*|mais\/menos)\)/g, '').replace(/\s+/g, ' ').trim(), e = plano(escolha);
  const lado = e.match(/^(.*?)\b(mais|menos)(?: de)? (\d+(?:[.,]\d+)?)$/);
  if (!lado) return null;
  const base = { lado: lado[2], linha: Number(lado[3].replace(',', '.')) };
  const times = String(item.jogo).split(' x ');
  const timeDe = s => (s === '1' ? times[0] : s === '2' ? times[1] : times.find(t => plano(t) === s)) || null;
  if (item.esporteId === 66) {
    if (lado[1].trim()) return null;
    if (m === 'total de escanteios') return { ...base, tipo: 'escanteios' };
    if (m === 'total de gols') return { ...base, tipo: 'gols' };
    if (m === '1º tempo - total de gols' || m === '1o tempo - total de gols') return { ...base, tipo: 'gols1t' };
    const t = m.match(/^(.+) - total de gols$/), time = t && timeDe(t[1]);
    return time ? { ...base, tipo: 'golsTime', time } : null;
  }
  if (item.esporteId === 67) {
    const jogador = String(escolha).match(/^(.+?) \(([A-Z]{2,4})\) (?:mais|menos)\b/i);
    // "J. Williams" pode ser mais de um: só nome completo
    if (jogador && /^\S\.? /.test(jogador[1])) return null;
    if (jogador) { const partes = partesDe(m); return partes ? { ...base, tipo: 'jogador', jogador: plano(jogador[1]), partes } : null; }
    if (lado[1].trim()) return null;
    if (m === 'total de pontos' || m === 'pontos totais') return { ...base, tipo: 'pontos' };
    const t = m.match(/^(.+?) pontos totais$/), time = t && timeDe(t[1]);
    return time ? { ...base, tipo: 'pontosTime', time } : null;
  }
  return null;
}

function mercadoBate(alvo, nome) {
  const n = plano(nome);
  const doTime = re => { const t = n.match(re); return Boolean(t) && plano(alvo.time) === t[1].trim(); };
  switch (alvo.tipo) {
    case 'escanteios': return n === 'total de escanteios';
    case 'gols': return n === 'total de gols no jogo' || n === 'total de gols asiatico';
    case 'gols1t': return /^1[º°o] tempo - total de gols( asiatico)?$/.test(n);
    case 'golsTime': return doTime(/^total de gols(?: asiatico)?: (.+)$/);
    case 'pontos': return n === 'total de pontos';
    case 'pontosTime': return doTime(/^total de pontos d[aeo] (.+)$/);
    case 'jogador': {
      const j = n.match(/^(.+?) \([^)]*\) (.+)$/);
      return Boolean(j) && j[1] === alvo.jogador && !/tempo|quarto|metade|periodo/.test(n) && partesDe(j[2]) === alvo.partes;
    }
    default: return false;
  }
}

/** Odd justa pela página do jogo na Jogada7. nomes = como ela chama os times da oferta. */
function justaNaJogada7(alvo, detalhe, nomes = {}) {
  const a = alvo.time ? { ...alvo, time: nomes[alvo.time] || alvo.time } : alvo;
  const contrario = alvo.lado === 'mais' ? 'menos de' : 'mais de';
  for (const grupo of Object.values((detalhe && detalhe.odds) || {})) {
    for (const mercado of Array.isArray(grupo) ? grupo : []) {
      if (!mercado || !Array.isArray(mercado.selections) || !mercadoBate(a, mercado.name)) continue;
      const na = mercado.selections.filter(s => Number(s.line) === alvo.linha && !s.suspended && !s.blocked);
      const meu = na.filter(s => plano(s.name) === `${alvo.lado} de`), outro = na.filter(s => plano(s.name) === contrario);
      if (meu.length !== 1 || outro.length !== 1 || !preco(meu[0].price) || !preco(outro[0].price)) continue;
      const justa = semMargem(Number(meu[0].price), [Number(outro[0].price)]);
      if (justa) return justa;
    }
  }
  return null;
}

const lerPagina = async url => {
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
};

/**
 * eventos: jogos das odds comuns (para achar o mesmo jogo na Jogada7)
 * contrario: item -> { odd, lados, casaNome }: a mesma aposta sem turbo e o lado contrário na casa parceira, ou null
 * emPausa: a casa pediu calma na leitura comum
 */
function criarJusto({ buscar = lerPagina, agora = Date.now, eventos = () => [], contrario = async () => null, ligada = () => true, emPausa = () => false, aoLerJogo = () => {} } = {}) {
  const contas = new Map(); // id da oferta -> { em, justas: [{ odd, fonte }] }
  let lista = { em: 0, jogos: [] }, pausa = 0, lendo = false;
  // A odd sem turbo entra na chave: se o preço do jogo mudou, a conta velha não serve
  const chave = i => `${i.eventoId}|${i.base}|${i.pernas.map(p => `${p.mercado}:${p.escolha}`).join('|')}`;
  const jogada7Livre = () => ligada('jogada7') && !emPausa('jogada7') && agora() >= pausa;

  async function pagina(url) {
    try { return await buscar(url); } catch (e) { if (/HTTP (401|403|429|503)/.test(e.message)) pausa = agora() + PAUSA_MS; throw e; }
  }

  /** O mesmo jogo na Jogada7: { id, nomes }. */
  async function acharJogo(item) {
    const times = item.jogo.split(' x ');
    if (times.length !== 2) return null;
    if (item.esporteId === 66) {
      const todos = eventos(), eu = todos.find(e => /^(?:99play|betaro|br365|velvet|bettou):\d+$/.test(e.id) && Number(e.id.split(':')[1]) === item.eventoId);
      const la = eu && todos.find(e => e.casa === 'jogada7' && e.chave === eu.chave);
      return la ? { id: String(la.id).split(':')[1] } : null;
    }
    if (agora() - lista.em > LISTA_MS) {
      const j = await pagina(`${SITE}/api/matches?status=prematch&esporte=basketball`);
      lista = { em: agora(), jogos: Array.isArray(j && j.matches) ? j.matches : [] };
    }
    const igual = (a, b) => plano(a) === plano(b);
    const la = lista.jogos.find(m => m.teams && Math.abs(Date.parse(m.start) - item.inicio) < 3 * 3600e3
      && [[0, 1], [1, 0]].some(([a, b]) => igual(m.teams.home.name, times[a]) && igual(m.teams.away.name, times[b])));
    return la ? { id: String(la.id) } : null;
  }

  async function calcular(item, paginas) {
    const alvo = alvoDaOferta(item), justas = [];
    if (alvo && jogada7Livre()) {
      try {
        const jogo = await acharJogo(item);
        if (jogo && /^\d+$/.test(jogo.id) && jogada7Livre()) { // a pausa pode ter chegado durante a lista
          if (!paginas.has(jogo.id)) paginas.set(jogo.id, pagina(`${SITE}/api/matches/${jogo.id}`));
          const nova = !paginas.get(jogo.id).lida, d = await paginas.get(jogo.id);
          if (nova) { paginas.get(jogo.id).lida = true; try { aoLerJogo('jogada7', jogo.id, d, item); } catch { /* o valor justo não depende disto */ } }
          const nomes = {};
          if (d && d.teams) for (const t of item.jogo.split(' x ')) {
            const bate = [d.teams.home.name, d.teams.away.name].filter(n => plano(n) === plano(t) || (item.esporteId === 66 && mesmoTime(n, t)));
            if (bate.length === 1) nomes[t] = bate[0];
          }
          const odd = justaNaJogada7(alvo, d, nomes);
          if (odd) justas.push({ odd, fonte: 'Jogada7' });
        }
      } catch { /* sem a Jogada7 agora: fica a outra fonte */ }
    }
    if (item.oddId) {
      try {
        const c = await contrario(item);
        const odd = c && semMargem(c.odd, c.lados);
        if (odd) justas.push({ odd, fonte: c.casaNome });
      } catch { /* a casa não respondeu */ }
    }
    return justas;
  }

  /** Lê os jogos que faltam, um por vez, primeiro os recém-lançados. Devolve quantos leu. */
  async function atualizar(itens, maximo = 1) {
    if (lendo) return 0;
    lendo = true;
    try {
      const t = agora(), vivas = new Set(itens.map(chave));
      for (const k of contas.keys()) if (!vivas.has(k)) contas.delete(k);
      const falta = itens.filter(i => i.pernas.length === 1 && (i.oddId || alvoDaOferta(i))).filter(i => {
        const c = contas.get(chave(i));
        return !c || t - c.tentou > (c.justas.length && c.em === c.tentou ? RELER_MS : TENTAR_MS * Math.min(6, c.vazias || 1));
      }).sort((a, b) => Number(contas.has(chave(a))) - Number(contas.has(chave(b))) || (b.novaEm || 0) - (a.novaEm || 0) || a.inicio - b.inicio);
      const jogos = [...new Set(falta.map(i => i.eventoId))].slice(0, maximo);
      for (const e of jogos) {
        const paginas = new Map(), feitas = new Set();
        for (const i of falta.filter(x => x.eventoId === e)) {
          const k = chave(i);
          if (feitas.has(k)) continue;
          feitas.add(k);
          const justas = await calcular(i, paginas), antes = contas.get(k), em = agora();
          contas.set(k, justas.length ? { em, tentou: em, justas, vazias: 0 } : { em: antes ? antes.em : em, tentou: em, justas: antes ? antes.justas : [], vazias: ((antes && antes.vazias) || 0) + 1 });
        }
      }
      return jogos.length;
    } finally { lendo = false; }
  }

  /** O valor justo de uma oferta agora: a maior odd justa entre as fontes, para não prometer valor que só uma casa enxerga. */
  function de(item) {
    const c = contas.get(chave(item));
    if (!c || !c.justas.length || agora() - c.em > VALIDO_MS) return null;
    const pior = c.justas.reduce((a, b) => (b.odd > a.odd ? b : a));
    return { odd: pior.odd, valor: (item.odd / pior.odd - 1) * 100, fonte: pior.fonte, fontes: c.justas.length, lido: c.em };
  }

  return { atualizar, de };
}

module.exports = { criarJusto, alvoDaOferta, justaNaJogada7, semMargem };
