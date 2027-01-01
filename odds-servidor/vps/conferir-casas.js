'use strict';
// Lê UMA vez cada casa pedida e diz se ela responde a este IP. Rode NA VPS, nunca no computador do Joel.
//   ODDS_CONFERIR=vps node vps/conferir-casas.js bettou        só uma
//   ODDS_CONFERIR=vps node vps/conferir-casas.js todas         as ativas, uma por vez, 5 s entre elas
const { buscarCasa } = require('../lib/adaptadores');
const { criarVigia } = require('../lib/superodds');
const casas = require('../casas.json').casas.filter(c => c.coleta);

(async () => {
  const pedido = process.argv.slice(2);
  if (process.env.ODDS_CONFERIR !== 'vps' || !pedido.length) {
    console.log('Isto faz pedidos às casas pelo IP desta máquina. Na VPS: ODDS_CONFERIR=vps node vps/conferir-casas.js bettou');
    console.log('Casas ativas: ' + casas.map(c => c.id).join(', '));
    process.exitCode = 2; return;
  }
  const lista = pedido[0] === 'todas' ? casas : casas.filter(c => pedido.includes(c.id));
  if (!lista.length) { console.log('Nenhuma casa ativa com esse nome.'); process.exitCode = 2; return; }
  const vigia = criarVigia({ avisar: false });
  let falhas = 0;
  for (const [n, c] of lista.entries()) {
    if (n) await new Promise(r => setTimeout(r, 5000));
    const r = await buscarCasa(c);
    let texto = `${c.nome}: ${r.eventos.length} jogos${r.erro || r.aviso ? ` [${r.erro || r.aviso}]` : ''}`, ruim = Boolean(r.erro);
    const s = vigia.casas.find(x => x.id === c.id);
    if (s) {
      try { await vigia.lerVitrine(s); texto += `, ${vigia.listar().filter(i => i.casa === c.id).length} super odds`; }
      catch (e) { texto += `, super odds [${e.message}]`; ruim = true; }
    }
    if (ruim) falhas++;
    console.log((ruim ? 'FALHA  ' : 'ok     ') + texto);
  }
  process.exitCode = falhas ? 1 : 0;
})();
