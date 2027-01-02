'use strict';
// Confere a ligação da VPS com o site para a Golden no celular. Rode NA VPS: sudo node vps/testar-golden.js
// Não manda aviso a ninguém, não fala com as casas e não mostra a senha: só diz se o site aceitou e quantos celulares há.
const fs = require('node:fs');
const { criarGolden } = require('../lib/golden');

/** ODDS_API_TOKEN e BETWISE_URL do arquivo da VPS. */
function lerAmbiente(texto) {
  return Object.fromEntries([...texto.matchAll(/^(ODDS_API_TOKEN|BETWISE_URL)=("?)(.*?)\2[ \t]*$/gm)].map(m => [m[1], m[3]]));
}
module.exports = { lerAmbiente };

if (require.main === module) (async () => {
  let env = {};
  try { env = lerAmbiente(fs.readFileSync('/etc/betwise-odds.env', 'utf8')); } catch (e) { console.log(`Não li /etc/betwise-odds.env (${e.code}). Rode com sudo.`); process.exitCode = 2; return; }
  const g = criarGolden({ url: env.BETWISE_URL, senha: env.ODDS_API_TOKEN });
  if (!g.ligado) { console.log('DESLIGADO: falta BETWISE_URL=https://... em /etc/betwise-odds.env'); process.exitCode = 1; return; }
  try {
    const r = await g.testar(), corpo = await r.json().catch(() => ({}));
    console.log(r.ok ? `OK: o site aceitou. Celulares com o aviso ligado: ${corpo.celulares}` : `RECUSOU: HTTP ${r.status}${{ 401: ', senha diferente da que está na Vercel', 404: ', o site ainda não tem esta versão', 503: ', falta configuração na Vercel' }[r.status] || ''}`);
    if (!r.ok) process.exitCode = 1;
  } catch (e) { console.log(`SEM RESPOSTA: ${e.message}. Confira o endereço (sem redirecionamento).`); process.exitCode = 1; }
})();
