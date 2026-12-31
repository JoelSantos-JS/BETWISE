// Fotografa todas as telas e guarda o texto de cada uma. Uso: node testes/fotos.mjs PASTA [rota,rota]
// PLAYWRIGHT = caminho do pacote playwright (não é dependência do projeto).
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const base = process.env.BASE ?? 'http://localhost:9102', pasta = process.argv[2];
const rotas = (process.argv[3] ?? '/dashboard,/dashboard/ai-insights,/dashboard/add-bet,/dashboard/calculadora-surebet,/dashboard/casas-clones,/dashboard/configuracoes').split(',');
fs.mkdirSync(pasta, { recursive: true });
const nav = await chromium.launch();
const ctx = await nav.newContext({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
const pg = await ctx.newPage(); const erros = [];
pg.on('console', (m) => m.type() === 'error' && erros.push(`${pg.url()} ${m.text().slice(0, 300)}`)); pg.on('pageerror', (e) => erros.push(`${pg.url()} QUEBROU ${e.message.slice(0, 300)}`));
await pg.goto(`${base}/login`, { waitUntil: 'networkidle' }).catch(() => {});
await pg.screenshot({ path: path.join(pasta, 'login.png') });
await pg.fill('input[type=email]', 'teste@betwise.local'); await pg.fill('input[type=password]', 'teste-local-123'); await pg.keyboard.press('Enter');
await pg.waitForURL(/dashboard/, { timeout: 60000 });
for (const r of rotas) {
  const nome = r.replace(/^\/(dashboard\/?)?/, '').replace(/[\/?=&]/g, '-') || 'dashboard';
  await pg.setViewportSize({ width: 1440, height: 900 });
  await pg.goto(base + r, { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(4500);
  fs.writeFileSync(path.join(pasta, nome + '.txt'), await pg.evaluate(() => document.body.innerText));
  await pg.screenshot({ path: path.join(pasta, nome + '.png'), fullPage: true });
  await pg.setViewportSize({ width: 390, height: 844 }); await pg.waitForTimeout(700);
  const sobra = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  await pg.screenshot({ path: path.join(pasta, nome + '-celular.png') });
  console.log(nome, sobra > 1 ? `VAZA ${sobra}px no celular` : 'ok');
}
console.log(erros.length ? 'ERROS:\n' + [...new Set(erros)].join('\n') : 'sem erros no console');
await nav.close();
