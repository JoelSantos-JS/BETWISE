'use strict';
// Coleta real das casas + unificação + cache.
const fs = require('node:fs');
const path = require('node:path');
const { readJSON, writeJSON, ROOT } = require('./util');
const { buscarCasa } = require('./adaptadores');
const { unificar, comoNaCasa } = require('./times');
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

// O que a casa não mandou agora (está em pausa, recusou no meio, falhou) continua valendo até a odd fazer 6 minutos.
// A hora da leitura é a original. Jogo que veio na leitura nova nunca usa o guardado, nem se a odd dele fechou;
// liga lida por inteiro também não, mesmo que tenha vindo vazia.
function guardados(antes, casa, { eventos, faltou, vistos }, t) {
  if (!faltou || (faltou !== true && !faltou.length)) return [];
  const novos = new Set(eventos.map(e => String(e.id))), lotes = faltou === true ? null : new Set(faltou.map(String));
  return (antes.eventos || []).filter(e => e.casa === casa && e.lido && t - e.lido <= VALIDADE_MS && Date.parse(e.inicio) > t
    && (!lotes || lotes.has(String(e.lote))) && !novos.has(String(e.id)) && !(vistos && vistos.has(String(e.id)))).map(comoNaCasa);
}

// pausada: a vigia das Super Odds está em pausa nesta casa. É o mesmo pedido de calma: aqui também se espera.
async function buscarTodas(casas, { buscar = buscarCasa, agora = Date.now, antes = VAZIO, limiteMs = LIMITE_CASA_MS, pausada = () => 0 } = {}) {
  const pausas = { ...antes.pausas };
  const anterior = Object.fromEntries((antes.relatorio || []).map(r => [r.casa, r]));
  const resultados = await Promise.all(casas.map(async c => {
    const r = { casa: c.id, nome: c.nome, eventos: [], erro: null, aviso: null, pausaAte: null, faltou: null, vistos: null };
    const p = pausas[c.id];
    if (c.coleta && p && agora() < p.ate) return { ...r, erro: textoPausa(p), pausaAte: p.ate, faltou: true };
    // intervaloMin: casa que pede calma é lida menos vezes; entre uma leitura e outra valem as odds guardadas
    const tentou = (anterior[c.id] || {}).tentou || 0;
    r.tentou = tentou || null;
    if (c.coleta && c.intervaloMin && agora() - tentou < c.intervaloMin * 60e3 - 30e3) return { ...r, faltou: true };
    const daVigia = c.coleta ? pausada(c.id) : 0;
    if (daVigia > agora()) return { ...r, erro: textoPausa({}), pausaAte: daVigia, faltou: true };
    r.tentou = agora();
    try {
      const b = await buscar(c, c.coleta ? AbortSignal.timeout(limiteMs) : undefined);
      Object.assign(r, { eventos: b.eventos || [], erro: b.erro || null, aviso: b.aviso || null, faltou: c.coleta ? b.faltou : null, vistos: b.vistos });
      if (b.recusa) { pausas[c.id] = pausar(p, b.recusa, agora()); Object.assign(r, { erro: textoPausa(pausas[c.id]), pausaAte: pausas[c.id].ate }); }
      else if (c.coleta && !b.erro) delete pausas[c.id];
    } catch (e) {
      r.erro = String(e && e.message ? e.message : e);
      if (c.coleta) r.faltou = true;
    }
    return r;
  }));

  for (const r of resultados) r.guardados = guardados(antes, r.casa, r, agora());
  const todos = soPrincipais(unificar(resultados.flatMap(r => [...r.eventos, ...r.guardados])));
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
      guardados: r.guardados.length,                                    // da leitura anterior, ainda dentro dos 6 minutos
      obtido: r.eventos.length > 0,
      ultimaBoa: r.eventos.length ? Math.max(...r.eventos.map(e => e.lido || agora())) : (anterior[r.casa] || {}).ultimaBoa || null,
      erro: r.erro,
      aviso: r.aviso,
      pausaAte: r.pausaAte,
      tentou: r.tentou
    };
  });

  // Desde quando cada surebet aparece: a que dura mais de uma leitura não foi um piscar de preço
  const desde = Object.fromEntries(montarSurebets(todos).map(s => [s.id, (antes.desde || {})[s.id] || agora()]));
  return { eventos: todos, relatorio, pausas, desde };
}

async function atualizarCacheDeOdds(opcoes) {
  const r = await buscarTodas(lerConfig().casas, { ...opcoes, antes: lerCache() });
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

// Até quando a casa pediu para esperar na leitura das odds comuns (0 = não pediu).
const pausaDaCasa = id => ((lerCache().pausas || {})[id] || {}).ate || 0;
// A casa negou o acesso (401/403), em vez de só pedir calma
const negouAcesso = id => Boolean(((lerCache().pausas || {})[id] || {}).negou);

module.exports = {
  VALIDADE_MS,
  pausaDaCasa,
  negouAcesso,
  eventosValidos,
  buscarTodas,
  faltaParaBuscar,
  lerConfig,
  lerRelatorio,
  atualizarCacheDeOdds
};
