'use strict';
// Coleta real das casas + unificação + cache.
const fs = require('node:fs');
const path = require('node:path');
const { readJSON, writeJSON, ROOT } = require('./util');
const { buscarCasa } = require('./adaptadores');
const { unificar } = require('./times');
const { soPrincipais } = require('./ligas');
const { montarSurebets } = require('./odds');

const ARQUIVO = path.join(ROOT, 'data', 'odds.json');
const VAZIO = { atualizado: null, relatorio: [], eventos: [], pausas: {}, desde: {} };
const VALIDADE_MS = 6 * 60 * 1000; // duas buscas perdidas
const LIMITE_CASA_MS = 100e3;      // uma casa lenta não pode segurar as odds das outras

function lerConfig() {
  return readJSON(path.join(ROOT, 'casas.json'), { casas: [] });
}

// O arquivo só é aberto de novo quando muda: esta leitura acontece a cada pedido.
let guardado = { marca: '', dados: VAZIO };
function lerCache() {
  try {
    const { mtimeMs, size } = fs.statSync(ARQUIVO), marca = `${mtimeMs}|${size}`;
    if (marca !== guardado.marca) guardado = { marca, dados: { ...VAZIO, ...JSON.parse(fs.readFileSync(ARQUIVO, 'utf8')) } };
    return guardado.dados;
  } catch {
    return VAZIO;
  }
}
const lerRelatorio = lerCache;

// Casa que recusa fica em paz por um tempo, cada vez maior: 30 min a 6 h se negou o acesso,
// 10 min a 1 h se pediu calma (ou o tempo que ela mesma mandou esperar).
function pausar(antes, recusa, agora) {
  const negou = recusa.status === 401 || recusa.status === 403;
  const [min, max] = negou ? [30 * 60e3, 6 * 3600e3] : [10 * 60e3, 3600e3];
  const dura = Math.max(Math.min(max, antes && antes.negou === negou ? antes.dura * 2 : min), Math.min(recusa.esperar || 0, 24 * 3600e3));
  return { ate: agora + dura, dura, negou };
}
const textoPausa = p => (p.negou ? 'a casa recusou o acesso' : 'a casa pediu para ir mais devagar');

async function buscarTodas(casas, { buscar = buscarCasa, agora = Date.now, antes = VAZIO, limiteMs = LIMITE_CASA_MS } = {}) {
  const pausas = { ...antes.pausas };
  const anterior = Object.fromEntries((antes.relatorio || []).map(r => [r.casa, r]));
  const resultados = await Promise.all(casas.map(async c => {
    const r = { casa: c.id, nome: c.nome, eventos: [], erro: null, aviso: null, pausaAte: null };
    const p = pausas[c.id];
    if (c.coleta && p && agora() < p.ate) return { ...r, erro: textoPausa(p), pausaAte: p.ate };
    try {
      const b = await buscar(c, c.coleta ? AbortSignal.timeout(limiteMs) : undefined);
      Object.assign(r, { eventos: b.eventos || [], erro: b.erro || null, aviso: b.aviso || null });
      if (b.recusa) { pausas[c.id] = pausar(p, b.recusa, agora()); Object.assign(r, { erro: textoPausa(pausas[c.id]), pausaAte: pausas[c.id].ate }); }
      else if (c.coleta && !b.erro) delete pausas[c.id];
    } catch (e) {
      r.erro = String(e && e.message ? e.message : e);
    }
    return r;
  }));

  const todos = soPrincipais(unificar(resultados.flatMap(r => r.eventos)));
  const casasDoJogo = new Map();
  for (const e of todos) casasDoJogo.set(e.chave, (casasDoJogo.get(e.chave) || new Set()).add(e.casa));
  const relatorio = resultados.map(r => {
    const dela = todos.filter(e => e.casa === r.casa);
    return {
      casa: r.casa,
      nome: r.nome,
      lidos: r.eventos.length,                                          // tudo o que a casa mandou
      eventos: dela.length,                                             // só as ligas do painel
      emComum: dela.filter(e => casasDoJogo.get(e.chave).size > 1).length, // achados também em outra casa
      comPA: dela.filter(e => e.odds['1'].pa || e.odds['2'].pa).length,
      obtido: r.eventos.length > 0,
      ultimaBoa: r.eventos.length ? Math.max(...r.eventos.map(e => e.lido || agora())) : (anterior[r.casa] || {}).ultimaBoa || null,
      erro: r.erro,
      aviso: r.aviso,
      pausaAte: r.pausaAte
    };
  });

  // Desde quando cada surebet aparece: a que dura mais de uma leitura não foi um piscar de preço
  const desde = Object.fromEntries(montarSurebets(todos).map(s => [s.id, (antes.desde || {})[s.id] || agora()]));
  return { eventos: todos, relatorio, pausas, desde };
}

async function atualizarCacheDeOdds() {
  const r = await buscarTodas(lerConfig().casas, { antes: lerCache() });
  writeJSON(ARQUIVO, { atualizado: new Date().toISOString(), ...r });
  return { quantidade: r.eventos.length, relatorio: r.relatorio };
}

// Só odds recentes e de jogo que ainda não começou. A idade conta de quando a casa respondeu,
// não de quando a busca inteira terminou.
function eventosValidos(agora = Date.now()) {
  const { eventos, atualizado } = lerCache();
  return eventos.filter(e => agora - (e.lido || Date.parse(atualizado)) <= VALIDADE_MS && Date.parse(e.inicio) > agora);
}

// Reiniciar o servidor não pode virar leitura extra nas casas: se a última é recente, espera a vez dela.
function faltaParaBuscar(intervaloMs, agora = Date.now()) {
  const falta = Date.parse(lerCache().atualizado) + intervaloMs - agora;
  return falta > 0 && falta <= intervaloMs ? falta : 0;
}

module.exports = {
  VALIDADE_MS,
  eventosValidos,
  buscarTodas,
  faltaParaBuscar,
  lerConfig,
  lerRelatorio,
  atualizarCacheDeOdds
};
