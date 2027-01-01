'use strict';
// Casa que só deixa entrar quem manda um cabeçalho combinado com ela.
// O valor fica em /etc/betwise-odds.env, na VPS, e nunca no repositório:
//   CASA_BINGOCASA_CABECALHO="X-Nome-Combinado: valor"
// Só vai para o endereço da própria casa. Quem usa não segue redirecionamento, para o valor não parar em outro site.
const path = require('node:path');
const { ROOT, readJSON } = require('./util');

const host = u => { try { const x = new URL(u); return x.protocol === 'https:' ? x.host : null; } catch { return null; } };

function cabecalhoPara(url, { casas = readJSON(path.join(ROOT, 'casas.json'), { casas: [] }).casas, env = process.env } = {}) {
  const alvo = host(url);
  const casa = alvo && casas.find(c => env[`CASA_${c.id.toUpperCase()}_CABECALHO`] && [c.base, c.site].some(u => host(u) === alvo));
  const m = casa && /^([A-Za-z0-9-]{1,60}):\s*([\x21-\x7e][\x20-\x7e]{0,500})$/.exec(env[`CASA_${casa.id.toUpperCase()}_CABECALHO`].trim());
  return m ? { [m[1]]: m[2].trim() } : null;
}

module.exports = { cabecalhoPara };
