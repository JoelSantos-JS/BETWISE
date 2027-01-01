'use strict';
// UM pedido simples a uma casa desligada, para saber se ela passou a aceitar esta VPS. Rode NA VPS.
//   sudo ODDS_CONFERIR=vps node vps/testar-casa.js bingocasa
// O sudo é só para ler o cabeçalho combinado em /etc/betwise-odds.env (CASA_BINGOCASA_CABECALHO). O valor nunca aparece na tela.
// Diz quem é ("BetWise-Odds"), não segue para outro endereço e não tenta de novo. Recusou ou pediu verificação: acabou.
const fs = require('node:fs');
const { cabecalhoPara } = require('../lib/acesso');
const casas = require('../casas.json').casas;

/** Só as linhas CASA_..._CABECALHO do arquivo da VPS. */
function lerCabecalhos(texto) {
  return Object.fromEntries([...texto.matchAll(/^(CASA_[A-Z0-9]+_CABECALHO)=("?)(.*)\2[ \t]*$/gm)].map(m => [m[1], m[3]]));
}

async function testar(casa, pedir = fetch, combinado = null) {
  let r;
  try { r = await pedir(casa.site, { headers: { 'User-Agent': 'BetWise-Odds/1.0', Accept: 'text/html,application/json', ...combinado }, redirect: 'manual', signal: AbortSignal.timeout(15000) }); }
  catch (e) { return { ok: false, texto: `sem resposta (${e.name === 'TimeoutError' ? 'demorou mais de 15 s' : e.message})` }; }
  const corpo = (await r.text()).slice(0, 200e3), tipo = r.headers.get('content-type') || '';
  const verificacao = Boolean(r.headers.get('cf-mitigated')) || /just a moment|verify you are human|verifique se voc|captcha|challenge-platform/i.test(corpo);
  const destino = r.status >= 300 && r.status < 400 ? r.headers.get('location') : null;
  const titulo = ((corpo.match(/<title[^>]*>([^<]*)/i) || [])[1] || '').trim().slice(0, 80);
  return { ok: r.status === 200 && !verificacao, texto: `HTTP ${r.status}, ${tipo || 'sem tipo'}, ${corpo.length} letras${titulo ? `, título "${titulo}"` : ''}${destino ? `, manda para ${destino}` : ''}${verificacao ? ', pede verificação de robô' : ''}` };
}
module.exports = { testar, lerCabecalhos };

if (require.main === module) (async () => {
  const casa = casas.find(c => c.id === process.argv[2]);
  if (process.env.ODDS_CONFERIR !== 'vps' || !casa) { console.log('Na VPS: sudo ODDS_CONFERIR=vps node vps/testar-casa.js bingocasa'); process.exitCode = 2; return; }
  let env = process.env;
  try { env = { ...env, ...lerCabecalhos(fs.readFileSync('/etc/betwise-odds.env', 'utf8')) }; } catch { /* sem permissão ou sem arquivo: testa sem o cabeçalho */ }
  const combinado = cabecalhoPara(casa.site, { casas, env });
  console.log(combinado ? 'Com o cabeçalho combinado.' : 'Sem cabeçalho combinado.');
  const r = await testar(casa, fetch, combinado);
  console.log(`${r.ok ? 'ACEITOU' : 'NÃO ACEITOU'}  ${casa.nome}: ${r.texto}`);
  if (!r.ok) { console.log('Pare aqui. Não tente outro jeito de entrar: quem libera é a casa.'); process.exitCode = 1; }
})();
