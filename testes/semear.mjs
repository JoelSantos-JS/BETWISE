// Enche o Firebase de mentira (emulador) com apostas fictícias. Nunca toca no projeto de verdade.
const P = 'demo-betwise', FS = `http://127.0.0.1:8085/v1/projects/${P}/databases/(default)/documents`, AU = 'http://127.0.0.1:9095';
export const LOGIN = { email: 'teste@betwise.local', password: 'teste-local-123' };
const H = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const val = (v) => v === null ? { nullValue: null } : v instanceof Date ? { timestampValue: v.toISOString() } : Array.isArray(v) ? { arrayValue: { values: v.map(val) } }
  : typeof v === 'object' ? { mapValue: { fields: campos(v) } } : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : typeof v === 'boolean' ? { booleanValue: v } : { stringValue: v };
const campos = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, val(v)]));
const ok = async (r) => { if (!r.ok) throw new Error(`${r.status} ${await r.text()}`); return r.json(); };

await fetch(`${AU}/emulator/v1/projects/${P}/accounts`, { method: 'DELETE', headers: H });
await fetch(`http://127.0.0.1:8085/emulator/v1/projects/${P}/databases/(default)/documents`, { method: 'DELETE', headers: H });
const { localId: uid } = await ok(await fetch(`${AU}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...LOGIN, returnSecureToken: true }) }));

const hoje = new Date(); hoje.setHours(12, 0, 0, 0);
const dia = (n) => new Date(hoje.getTime() - n * 864e5);
const casas = ['Bet Alfa', 'Bet Beta', 'Casa Gama', 'Delta Sports', 'Épsilon Bet', 'BANCO'];
const contas = [['Conta Um', '111.111.111-11'], ['Conta Dois', '222.222.222-22'], ['Conta Três', '333.333.333-33']];
const jogos = ['Fulham x Arsenal', 'Palmeiras x Fortaleza', 'Hull x Leeds', 'Benfica x Sporting CP', 'Atlético-MG x Juventude', 'Everton x Manchester City', 'LA Lakers x Houston Rockets', 'Vasco da Gama x Corinthians'];
const estados = ['won', 'lost', 'won', 'pending', 'won', 'void', 'lost', 'cashed_out'];
const docs = [];
const por = (col, id, o) => docs.push({ update: { name: `projects/${P}/databases/(default)/documents/users/${uid}/${col}/${id}`, fields: campos(o) } });

casas.forEach((name, i) => por('bookmakers', `casa${i}`, { name, directoryActive: name !== 'BANCO', initialBankroll: 500 + i * 250, currentBalance: 500 + i * 250 + [120.5, -80.25, 310, 0, -45.9, 900][i] }));
contas.forEach(([name, cpf], i) => por('accounts', `conta${i}`, { name, cpf }));
for (let i = 0; i < 64; i++) {
  const [accountName, accountCpf] = contas[i % 3], status = estados[i % 8];
  const comum = { event: jogos[i % 8], sport: i % 8 === 6 ? 'Basquete' : 'Futebol', date: dia(i < 6 ? 0 : Math.floor(i * 1.1)), status, accountName, accountCpf, notes: i % 9 === 0 ? 'Observação fictícia para teste' : '' };
  if (i % 3 !== 2) por('bets', `aposta${i}`, { ...comum, type: 'single', bookmaker: casas[i % 5], betType: ['Vencedor', 'Mais de 2,5 gols', 'Ambas marcam'][i % 3], stake: 20 + (i % 7) * 15, odds: 1.5 + (i % 9) * 0.23, isBoostedBet: i % 5 === 0, realizedProfit: status === 'cashed_out' ? 7.35 : null });
  else {
    const a = 50 + i, b = 47 + i;
    por('bets', `aposta${i}`, { ...comum, type: i % 6 === 5 ? 'pa_surebet' : 'surebet', totalStake: a + b, guaranteedProfit: 3.4 + (i % 4), profitPercentage: 2.8, realizedProfit: status === 'cashed_out' ? -4.2 : null,
      subBets: [{ id: `s${i}a`, bookmaker: casas[i % 5], betType: 'Casa', odds: 2.1, stake: a, hasPa: i % 2 === 0 }, { id: `s${i}b`, bookmaker: casas[(i + 1) % 5], betType: 'Fora ou empate', odds: 2.2, stake: b, isFreebet: i % 12 === 2 }] });
  }
}
for (let i = 0; i < 5; i++) por('freeSpins', `giro${i}`, { bookmaker: casas[i], spinsCount: 10 + i * 5, wonAmount: 4.5 * i, date: dia(i * 9) });
por('settings', 'dashboard', { dailyProfitGoal: 100 });
await ok(await fetch(`${FS}:commit`, { method: 'POST', headers: H, body: JSON.stringify({ writes: docs }) }));
console.log(`${docs.length} documentos fictícios para ${LOGIN.email}`);
