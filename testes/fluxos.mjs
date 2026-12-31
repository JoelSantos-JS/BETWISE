// Usa as telas de verdade no Firebase de mentira e confere o que foi gravado. Rode antes: node testes/semear.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const B = 'http://localhost:9102', H = { Authorization: 'Bearer owner' }, F = 'http://127.0.0.1:8085/v1/projects/demo-betwise/databases/(default)/documents/users';
const v = (x) => x === undefined ? undefined : 'mapValue' in x ? obj(x.mapValue.fields) : 'arrayValue' in x ? (x.arrayValue.values ?? []).map(v) : 'integerValue' in x ? Number(x.integerValue) : Object.values(x)[0];
const obj = (f) => Object.fromEntries(Object.entries(f ?? {}).map(([k, x]) => [k, v(x)]));
const uid = (await (await fetch('http://127.0.0.1:9095/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'teste@betwise.local', password: 'teste-local-123' }) })).json()).localId;
const ler = async (c) => ((await (await fetch(`${F}/${uid}/${c}?pageSize=300`, { headers: H })).json()).documents ?? []).map((d) => ({ id: d.name.split('/').pop(), ...obj(d.fields) }));
let erros = 0; const confere = (nome, ok, extra = '') => { if (!ok) erros++; console.log(ok ? 'ok   ' : 'FALHA', nome, extra); };
const nav = await chromium.launch(); const pg = await nav.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' }); pg.setDefaultTimeout(9000);
pg.on('pageerror', (e) => confere('sem erro na página', false, e.message));
const passo = async (nome, f) => { try { await f(); } catch (e) { confere(nome, false, e.message.split('\n').slice(0, 3).join(' ')); await pg.screenshot({ path: `testes/falha-${nome}.png` }); await pg.keyboard.press('Escape'); } };
await pg.goto(B + '/login', { waitUntil: 'networkidle' }); await pg.fill('input[type=email]', 'teste@betwise.local'); await pg.fill('input[type=password]', 'teste-local-123'); await pg.keyboard.press('Enter'); await pg.waitForURL(/dashboard/);

const dia = (n) => new Date(Date.now() - n * 864e5).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }), local = (x) => new Date(x).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const historico = async () => { await pg.goto(B + '/dashboard/minhas-apostas'); await pg.getByLabel('Buscar no histórico').waitFor(); };
const buscar = async (t) => { await pg.getByLabel('Buscar no histórico').fill(t); await pg.waitForTimeout(400); };

await passo('casas', async () => {
  // as casas fictícias entram no cadastro novo pela tela
  await pg.goto(B + '/dashboard/add-bet'); await pg.getByRole('button', { name: 'Cadastro de casas' }).click();
  const d = pg.getByRole('dialog'); await d.getByRole('button', { name: /Cadastrar|Adicionar|Nova casa/ }).first().click();
  await pg.getByRole('dialog').last().getByLabel(/Nome/).fill('Casa Nova'); await pg.getByRole('dialog').last().getByRole('button', { name: /Salvar|Cadastrar|Adicionar/ }).last().click(); await pg.waitForTimeout(1200);
  const n = (await ler('bookmakers')).find((b) => b.name === 'Casa Nova'); confere('cadastrar casa', n?.directoryActive === true, JSON.stringify(n)); await pg.keyboard.press('Escape');
});
await passo('registrar', async () => {
  await pg.goto(B + '/dashboard/add-bet'); await pg.getByLabel('Evento', { exact: true }).fill('Jogo do Teste'); await pg.getByLabel('Mercado', { exact: true }).fill('Vencedor Time A');
  await pg.getByLabel(/^Valor apostado/).fill('50'); await pg.getByLabel('Odds', { exact: true }).fill('3');
  const sel = pg.getByRole('combobox').filter({ hasText: 'Selecione uma casa' }); if (await sel.count()) { await sel.click(); await pg.getByRole('option', { name: 'Casa Nova' }).click(); } // com uma casa só, ela já vem escolhida
  await pg.getByRole('button', { name: 'Salvar registro' }).click(); await pg.waitForURL(/minhas-apostas/);
  const a = (await ler('bets')).find((b) => b.event === 'Jogo do Teste'); confere('registrar aposta', a?.stake === 50 && a.odds === 3 && a.bookmaker === 'Casa Nova' && a.status === 'pending', JSON.stringify({ stake: a?.stake, odds: a?.odds, casa: a?.bookmaker, status: a?.status }));
});
await passo('rapida', async () => {
  await pg.goto(B + '/dashboard'); const c = pg.getByLabel('Fale ou digite sua entrada'); await c.fill('Flamengo x Palmeiras, mais de 2,5 gols, odd 1,90, 100 reais na Casa Nova'); await c.press('Enter');
  await pg.getByText('1 aposta para conferir').waitFor(); await pg.getByRole('button', { name: 'Salvar', exact: true }).click(); await pg.getByText('1 aposta para conferir').waitFor({ state: 'detached' }); await pg.waitForTimeout(600);
  const a = (await ler('bets')).find((b) => /Flamengo/.test(b.event ?? '')); confere('entrada rápida por texto', a?.stake === 100 && a.odds === 1.9 && a.bookmaker === 'Casa Nova', JSON.stringify({ ev: a?.event, m: a?.betType, stake: a?.stake, odds: a?.odds }));
});
await passo('finalizar', async () => {
  await historico(); await buscar('Jogo do Teste'); await pg.getByRole('button', { name: /^Finalizar/ }).first().click();
  const d = pg.getByRole('dialog'); await d.getByRole('button', { name: /Ganh|Green/ }).first().click(); const ok = d.getByRole('button', { name: /Confirmar|Salvar/ }); if (await ok.count()) await ok.last().click(); await d.waitFor({ state: 'hidden' }); await pg.waitForTimeout(800);
  const a = (await ler('bets')).find((b) => b.event === 'Jogo do Teste'); confere('finalizar como ganha', a.status === 'won' && (a.realizedProfit ?? 100) === 100, `lucro ${a.realizedProfit}`);
});
await passo('editar', async () => {
  await historico(); await buscar('Jogo do Teste'); await pg.getByRole('article', { name: 'Jogo do Teste', exact: true }).locator('button[aria-haspopup=menu]').click(); await pg.getByRole('menuitem', { name: /Editar/ }).click();
  const d = pg.getByRole('dialog'); await d.getByLabel('Evento', { exact: true }).fill('Jogo do Teste 2'); await d.getByRole('button', { name: /^Salvar/ }).last().click(); await d.waitFor({ state: 'hidden' }); await pg.waitForTimeout(600);
  const a = (await ler('bets')).find((b) => b.event === 'Jogo do Teste 2'); confere('editar aposta', a?.stake === 50 && a.status === 'won', a?.event);
});
await passo('excluir', async () => {
  const antes = (await ler('bets')).length; await historico(); await buscar('Jogo do Teste 2'); await pg.getByRole('article', { name: 'Jogo do Teste 2' }).locator('button[aria-haspopup=menu]').click(); await pg.getByRole('menuitem', { name: /Excluir/ }).click();
  await pg.getByRole('alertdialog').getByRole('button', { name: /Sim|Excluir/ }).last().click(); await pg.waitForTimeout(1200);
  const l = await ler('bets'); confere('excluir só a escolhida', l.length === antes - 1 && !l.some((b) => b.event === 'Jogo do Teste 2'), `${antes} -> ${l.length}`);
});
await passo('exportar', async () => {
  await historico(); const [arq] = await Promise.all([pg.waitForEvent('download'), pg.getByRole('button', { name: /Exportar/ }).first().click()]); confere('exportar', /\.(xlsx|csv)$/.test(arq.suggestedFilename()), arq.suggestedFilename());
});
await passo('meta', async () => {
  await pg.goto(B + '/dashboard'); await pg.getByRole('button', { name: 'Editar meta' }).click(); await pg.locator('input[type=number]').first().fill('150'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(1000);
  confere('meta do dia', (await ler('settings')).find((s) => s.id === 'dashboard').dailyProfitGoal === 150);
});
await passo('operacao', async () => {
  await pg.goto(B + '/dashboard/operacao'); await pg.getByLabel('Descrição do ajuste').fill('Ajuste teste'); await pg.getByLabel('Valor em R$').fill('-7,00'); await pg.getByRole('button', { name: 'Lançar ajuste' }).click(); await pg.getByText('Ajuste teste').first().waitFor();
  confere('ajuste na Operação aparece', true);
});
await nav.close(); console.log(erros ? `${erros} FALHA(S)` : 'TUDO CERTO'); process.exit(erros ? 1 : 0);
