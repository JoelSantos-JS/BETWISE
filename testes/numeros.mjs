// Guarda os valores em R$ e % de uma tela. node testes/numeros.mjs saida.json rota [aba,aba]
import fs from 'node:fs'; import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const [saida, rota, abas = ''] = process.argv.slice(2);
const nav = await chromium.launch(), pg = await nav.newPage({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
await pg.goto('http://localhost:9102/login', { waitUntil: 'networkidle' }); await pg.fill('input[type=email]', 'teste@betwise.local'); await pg.fill('input[type=password]', 'teste-local-123'); await pg.keyboard.press('Enter'); await pg.waitForURL(/dashboard/);
await pg.goto('http://localhost:9102' + rota); await pg.waitForTimeout(4000); let texto = '';
const abre = async () => { await pg.evaluate(() => document.querySelectorAll('main details').forEach((d) => { d.open = true; })); for (let i = 0; i < 5; i++) { const b = pg.getByRole('button', { name: /^(Mostrar|Ver) mais/ }); if (!(await b.count())) break; await b.first().click(); await pg.waitForTimeout(200); } };
for (const a of abas ? abas.split(',') : ['']) { if (a) await pg.getByRole('tab', { name: a }).click(); await pg.waitForTimeout(500); await abre(); await pg.waitForTimeout(300); texto += '\n' + await pg.locator('main').innerText(); }
const valores = (texto.replace(/\u00a0/g, ' ').match(/[-+]?R\$ ?-?[\d.]+,\d{2}|-?[\d.,]+ ?%/g) ?? []).map((v) => v.replace(/ /g, '').replace(/^\+/, '').replace('R$-', '-R$')).sort();
fs.writeFileSync(saida, JSON.stringify({ valores, texto }, null, 1)); console.log(rota, valores.length, 'valores'); await nav.close();
