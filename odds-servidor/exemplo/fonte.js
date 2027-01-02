'use strict';
// Dados de EXEMPLO salvos em 29/12/2026, sem nenhum pedido às casas. Usado pelo servidor de exemplo
// e pela área /odds-exemplo do site (que só existe fora da produção).
const { responder } = require('../lib/api');
const { chaveEvento } = require('../lib/util');
const { melhoresPorResultado, montarSurebets } = require('../lib/odds');
const { unificar } = require('../lib/times');
const { soPrincipais } = require('../lib/ligas');
const { TODAS } = require('../lib/superodds');
const { lerMercados } = require('../lib/mercados');
const { ligaBasquete } = require('../lib/ligas');
// No exemplo, toda casa que tem leitor aparece ligada: nada aqui faz pedido a elas
const casas = require('../casas.json').casas.map(c => (c.formato ? { ...c, coleta: c.formato, motivo: null } : c));
const dados = require('./dados.json');
const { jogadoresDeExemplo, completarExemplo } = require('./sugestoes');

const VOLTA_MS = 30 * 60e3;    // de meia em meia hora os jogos salvos andam no tempo e continuam "no futuro"
const LANCAMENTO_MS = 60e3;    // um lançamento inventado por minuto, para ver e ouvir o aviso
const PAUSADA = 'bota', LENTA = 'recsports';

// Quatro jogos ganham uma odd INVENTADA, só para a tela de surebets ter o que mostrar.
function inventarSurebets(eventos) {
  const porJogo = new Map();
  for (const e of eventos) { const k = chaveEvento(e); if (!porJogo.has(k)) porJogo.set(k, []); porJogo.get(k).push(e); }
  let n = 0;
  for (const lista of porJogo.values()) {
    if (n === 4) break;
    const m = melhoresPorResultado(lista);
    if (new Set(lista.map(e => e.casa)).size < 3 || !m.every(x => x.odd)) continue;
    const alvo = lista.find(e => e.casa !== m[0].casa && e.casa !== m[1].casa && e.odds['2']);
    if (!alvo) continue;
    const resto = 1 / (1.012 + n * 0.009) - 1 / m[0].odd - 1 / m[1].odd;
    if (resto <= 0.02) continue;
    alvo.odds = { ...alvo.odds, 2: { ...alvo.odds['2'], sem_pa: Math.ceil(100 / resto) / 100 } };
    n++;
  }
}

// Mercados INVENTADOS, escritos do jeito de cada casa, para as telas de gols, escanteios, faltas, cartões e basquete.
const mm = (nome, ...linhas) => ({ nome, selecoes: linhas.flatMap(([l, a, b]) => [{ rotulo: `Mais de ${String(l).replace('.', ',')}`, odd: a }, { rotulo: `Menos de ${String(l).replace('.', ',')}`, odd: b }]) });
const hc = (nome, c, f, l, a, b) => { const t = n => (n > 0 ? '+' : '') + String(n).replace('.', ','); return { nome, selecoes: [{ rotulo: `${c} (${t(l)})`, odd: a }, { rotulo: `${f} (${t(-l)})`, odd: b }] }; };
const FUTEBOL = [
  (c, f) => ({ '99play': [mm('Total de escanteios', [8.5, 1.62, 2.2], [9.5, 2.12, 1.7]), mm('Total de gols', [2.5, 1.87, 1.9]), mm('Total cartões', [4.5, 2.1, 1.68])], jogada7: [mm('Total de escanteios', [9.5, 1.74, 2.04]), mm('Total de gols no jogo', [3.5, 2.95, 1.42]), mm('Total de cartões', [4.5, 1.72, 2.05])] }),
  (c, f) => ({ '99play': [mm('Total de Faltas', [24.5, 2.08, 1.72]), mm(`${c} - Total de Gols`, [1.5, 2.06, 1.74])], betaro: [mm('Total de Faltas', [24.5, 1.78, 2.02], [26.5, 2.3, 1.6])], jogada7: [mm(`Total de gols: ${c}`, [1.5, 1.78, 2.03])] }),
  (c, f) => ({ '99play': [hc('Handicap', c, f, -0.5, 1.98, 1.84), mm('1º tempo - total de gols', [1, 1.95, 1.85])], jogada7: [hc('Handicap asiático', c, f, -1.5, 2.02, 1.86), mm('1º tempo - total de gols asiático', [1, 1.72, 2.12])] })
];
const NBA = [
  ['LA Lakers', 'Houston Rockets', (c, f) => ({ '99play': [mm('Pontos totais (incluindo Prorrogação)', [220, 1.87, 1.91], [224.5, 2.05, 1.74])], bettou: [mm('Pontos totais (incluindo Prorrogação)', [222.5, 1.78, 2], [227, 1.91, 1.87])] })],
  ['Dallas Mavericks', 'Miami Heat', (c, f) => ({ '99play': [hc('Handicap (incluindo Prorrogação)', c, f, -3.5, 1.9, 1.9)], bettou: [hc('Handicap (incluindo Prorrogação)', c, f, -6.5, 1.92, 1.9)], jogada7: [mm('Total de pontos', [231.5, 1.76, 2.06])], betaro: [mm('Pontos totais (incluindo Prorrogação)', [231.5, 2.04, 1.76])] })],
  ['Indiana Pacers', 'LA Clippers', (c, f) => ({ betaro: [mm(`${f} - Pontos totais (incluindo Prorrogação)`, [112.5, 2.06, 1.74])], bettou: [mm(`${f} - Pontos totais (incluindo Prorrogação)`, [112.5, 1.76, 2.02])] })]
];
function inventarMercados(eventos, inicio) {
  const porJogo = new Map(), grupos = [];
  for (const e of eventos) porJogo.set(chaveEvento(e), [...(porJogo.get(chaveEvento(e)) || []), e]);
  const jogos = [...porJogo.values()].filter(l => ['99play', 'betaro', 'jogada7'].every(c => l.some(e => e.casa === c)));
  // Os outros jogos ganham odds baixas, para a aba Sugestões montar duplas e triplas
  const BAIXAS = { '99play': [mm('Total de gols', [1.5, 1.42, 2.85], [3.5, 3, 1.4])], jogada7: [mm('Total de gols no jogo', [1.5, 1.38, 3.05], [3.5, 2.85, 1.44])] };
  jogos.forEach((l, n) => { if (n % 2 || n >= FUTEBOL.length * 2) for (const e of l) if (BAIXAS[e.casa]) e.mercados = lerMercados(BAIXAS[e.casa], { esporte: 'futebol', mandante: e.mandante, visitante: e.visitante }); });
  FUTEBOL.forEach((f, n) => { for (const e of jogos[n * 2] || []) { const m = f(e.mandante, e.visitante)[e.casa]; if (m) e.mercados = lerMercados(m, { esporte: 'futebol', mandante: e.mandante, visitante: e.visitante }); } });
  NBA.forEach(([mandante, visitante, f], n) => grupos.push({ esporte: 'basquete', eventos: Object.entries(f(mandante, visitante)).map(([casa, m]) => ({
    id: `${casa}:${900 + n}`, casa, chave: `nba ${n}`, nome: `${mandante} x ${visitante}`, mandante, visitante, liga: ligaBasquete('EUA NBA').nome, inicio: new Date(inicio + (9 + n) * 3600e3).toISOString(), odds: {},
    mercados: lerMercados(m, { esporte: 'basquete', mandante, visitante })
  })) }));
  return grupos;
}

function montar(inicio) {
  const passo = inicio - dados.tirado, passoOdds = inicio - dados.odds.tirado;
  // A junção dos jogos é refeita aqui, para o exemplo mostrar a regra de hoje e não a do dia em que foi salvo
  const eventos = soPrincipais(unificar(dados.odds.eventos.map(({ chave, ligaId, ...e }) => ({ ...e, inicio: new Date(Date.parse(e.inicio) + passoOdds).toISOString() }))));
  inventarSurebets(eventos);
  const basquete = inventarMercados(eventos, inicio);
  const casasDoJogo = new Map();
  for (const e of eventos) casasDoJogo.set(e.chave, (casasDoJogo.get(e.chave) || new Set()).add(e.casa));
  const site = Object.fromEntries(casas.map(c => [c.id, c.site]));
  const itens = dados.superodds.map(i => ({
    ...i, inicio: i.inicio + passo, fim: i.fim + passo, primeira: i.primeira + passo, novaEm: null, link: site[i.casa], porCasa: Object.fromEntries(i.ids.map(id => [id, { link: site[id] || null }])),
    surebet: i.surebet && { ...i.surebet, lados: i.surebet.lados.map(l => ({ ...l, link: site[l.casa] || null })) }
  }));
  return { inicio, eventos, basquete, casasDoJogo, itens, desde: Object.fromEntries(montarSurebets(eventos).map((s, n) => [s.id, inicio - n * 200e3])) };
}

const idadeDe = casa => (casa === PAUSADA ? 330e3 : casa === LENTA ? 270e3 : 50e3 + (casa.charCodeAt(0) % 5) * 9e3);
let atual = null;

function fonteDeExemplo(agora = Date.now()) {
  const inicio = Math.floor(agora / VOLTA_MS) * VOLTA_MS;
  if (!atual || atual.inicio !== inicio) atual = montar(inicio);
  const { eventos, basquete, casasDoJogo, itens, desde } = atual;

  // Dois problemas INVENTADOS, para a Situação das casas ter o que mostrar
  const relatorio = dados.odds.relatorio.map(r => {
    const dela = eventos.filter(e => e.casa === r.casa), caiu = r.casa === PAUSADA;
    return {
      ...r, lidos: r.eventos ? r.eventos * 3 : 0, eventos: dela.length, emComum: dela.filter(e => casasDoJogo.get(e.chave).size > 1).length, comPA: dela.filter(e => e.odds['1'].pa).length,
      ultimaBoa: r.eventos ? agora - idadeDe(r.casa) : null, guardados: caiu ? dela.length : 0, erro: caiu ? 'a casa pediu para ir mais devagar' : r.erro,
      aviso: r.casa === LENTA ? 'leitura incompleta (demorou mais de 15 s)' : null, pausaAte: caiu ? inicio + VOLTA_MS : null
    };
  });

  // Quem é lançado agora depende só do relógio: qualquer cópia do servidor responde igual
  const fila = itens.filter(i => !i.novosJogadores && !i.esgotada && (i.golden || i.aumento >= 25));
  const vez = Math.floor(agora / LANCAMENTO_MS), lancadas = new Map();
  for (let v = vez - 3; v <= vez; v++) lancadas.set(fila[(v * 7) % fila.length], v * LANCAMENTO_MS);

  return {
    semJogo: true, // os endereços dos jogos salvos já venceram: o link abre a página da casa
    casas: () => casas,
    eventos: () => eventos.map(e => ({ ...e, lido: agora - idadeDe(e.casa) })),
    grupos: (usados, { fora = new Set() } = {}) => {
      const jogos = new Map();
      for (const e of usados) jogos.set(e.chave, [...(jogos.get(e.chave) || []), e]);
      const idade = e => ({ ...e, lido: agora - idadeDe(e.casa) });
      return [...[...jogos.values()].map(l => ({ esporte: 'futebol', eventos: l })), ...basquete.map(g => ({ ...g, eventos: g.eventos.filter(e => !fora.has(e.casa)).map(idade) })).filter(g => g.eventos.length)];
    },
    jogadores: jogadoresDeExemplo(basquete.flatMap(g => g.eventos), agora),
    relatorio: () => ({ atualizado: new Date(agora - 45e3).toISOString(), relatorio, desde }),
    superodds: () => ({
      // A odd justa é INVENTADA no exemplo: metade das ofertas fica sem, como acontece de verdade
      agora, recusas: [], itens: itens.map((i, n) => ({ ...i, visto: agora, novaEm: lancadas.get(i) || null, justo: n % 2 || i.pernas.length > 1 ? null : { odd: i.base * 1.07, valor: (i.odd / i.base / 1.07 - 1) * 100, fonte: '99play', fontes: 1, lido: agora - 60e3 } })),
      casas: TODAS.map((c, n) => ({ id: c.id, nome: c.nome, erro: n === 2 ? 'a casa pediu para ir mais devagar' : null, pronta: true, atrasados: 0, idade: n === 2 ? 38e3 : 4e3 + n * 900 }))
    })
  };
}

function responderExemplo(rota, q) {
  const fonte = fonteDeExemplo();
  const p = new URLSearchParams(q);
  if (rota === '/api/v1/jogo') {
    // O horário dos jogos salvos muda a cada volta: um link aberto antes continua valendo pelo nome
    const nome = (p.get('id') || '').replace(/ \d{4}-\d\d-\d\dT.*$/, '');
    const e = nome && fonte.eventos().find(x => x.chave.startsWith(nome + ' '));
    if (e) p.set('id', e.chave);
  }
  const r = responder(rota, p, fonte);
  if (rota === '/api/v1/sugestoes') r.corpo = completarExemplo(r.corpo);
  return { status: r.status, corpo: { ...r.corpo, exemplo: true } };
}

module.exports = { responderExemplo, fonteDeExemplo };
