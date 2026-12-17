// Diagnóstico de um dia (?dia=AAAA-MM-DD): refaz a conferência das apostas daquele dia como se ainda estivessem pendentes,
// sem gravar nada. Só códigos e placares (o log do GitHub é público): nada do texto da aposta.
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import type { Bet } from '../types';
import { storedDate } from '../stored-date';
import { planCheck, typedKickoff, withLineups } from '../results/auto-check';
import { updateFor } from '../results/run-plan';
import { espnDay, espnPlayers } from '../results/espn-feed';
import { parseMarket } from '../results/market';
import { sportKind } from '../results/settle';
import { splitEvent } from '../results/market';
import { teamScore } from '../results/fixtures';
import type { WorkItem } from '../results/run-plan';
import { boxScore } from '../props/espn-nba';
import { playerMarketMiss } from '../results/player-market';
import { settleProp } from '../props/model';

export async function dayDiag(db: Firestore, day: string, now: Date, full = false) {
  const start = new Date(day + 'T00:00:00-03:00'), end = new Date(start.getTime() + 86_400_000);
  const out: unknown[] = [];
  const users = await db.collection('users').listDocuments();
  let u = 0;
  for (const user of users) {
    u++;
    const snap = await user.collection('bets').where('date', '>=', Timestamp.fromDate(start)).where('date', '<', Timestamp.fromDate(end)).get();
    let i = 0;
    for (const d of snap.docs) {
      i++;
      const x = d.data() as any;
      const stored: Bet = { ...x, id: d.id, date: storedDate(x.date) };
      const sport = sportKind(stored.sport);
      const row: Record<string, unknown> = { u, i, tipo: stored.type, esporte: sport ?? 'outro', status: stored.status, prop: !!stored.prop,
        horario: stored.tipKickoff ? 'sim' : 'nao', robo: x.autoCheck?.state ?? null, roboFechou: x.autoCheck?.settledAt ? 'sim' : 'nao',
        mercado: (stored.type === 'single' ? [stored.betType ?? ''] : (stored.subBets ?? []).map(l => l.betType ?? '')).map(t => parseMarket(t, stored.event ?? '')?.market.kind ?? 'nao_lido').join('+') };
      row.porque = (stored.type === 'single' ? [stored.betType ?? ''] : (stored.subBets ?? []).map(l => l.betType ?? ''))
        .map(t => parseMarket(t, stored.event ?? '') ? '-' : playerMarketMiss(t, stored.event ?? '')).join('+');
      // Mercado lido, só em códigos (lado, linha, período), sem nomes.
      row.lido = (stored.type === 'single' ? [stored.betType ?? ''] : (stored.subBets ?? []).map(l => l.betType ?? '')).map(t => {
        const p = parseMarket(t, stored.event ?? '');
        if (!p) return '-';
        const m = p.market as Record<string, unknown>;
        if (m.kind === 'player') return 'player';
        return [m.kind, m.dir ?? m.pick ?? m.side ?? '', m.line ?? '', m.team ?? '', m.stat ?? '', m.period ?? '', p.lay ? 'lay' : ''].map(v => typeof v === 'string' && !/^[a-z0-9_.]{0,12}$/.test(v) ? '?' : String(v)).join(':');
      }).join('+');
      if (full) { row.evento = stored.event; row.mercados = stored.type === 'single' ? [stored.betType] : (stored.subBets ?? []).map(l => l.betType); }
      if (stored.prop) {
        // Prop: o que o robô diria agora com o box score do ESPN (resultado e valor, sem nome de jogador).
        const b = await boxScore(stored.prop.eventId).catch(() => null);
        const r = b && settleProp(stored.prop, b, now);
        row.simulado = !b ? 'sem_box' : !r ? `aberto:${b.state}` : `${r.state}:${r.outcome ?? '-'}:${r.value ?? '-'}`;
        out.push(row); continue;
      }
      if (!sport) { out.push(row); continue; }
      const fresh: Bet = { ...stored, status: 'pending', autoCheck: null, realizedProfit: null };
      const kick = typedKickoff(fresh);
      // 1) Como o robô viu durante o jogo (40 min depois do início, ou no meio do dia sem horário).
      const during = kick ? new Date(kick.getTime() + 40 * 60_000) : new Date(start.getTime() + 15 * 3600_000);
      const steps: string[] = [];
      let bet = fresh;
      for (const at of [during, now]) {
        const plan = planCheck(bet, at, { espn: true, daily: false, serp: false });
        if (plan.action === 'wait') { steps.push(`espera ${plan.at.toISOString().slice(5, 16)}`); continue; }
        if (plan.action !== 'lookup' && plan.action !== 'result') { steps.push(plan.action); continue; }
        const days = plan.action === 'lookup' ? plan.days : [plan.day];
        const league = plan.action === 'result' ? plan.league ?? null : null;
        const loaded = await Promise.all(days.map(dd => espnDay(dd, sport, league ? [league] : undefined).catch(() => null)));
        if (loaded.some(l => !l)) { steps.push(`${plan.action}:espn_falhou`); continue; }
        const w: WorkItem = { bet, days, provider: 'espn', league, sport };
        const list = await withLineups(bet, loaded.flatMap(l => l!.fixtures), 'espn', (lg, e) => espnPlayers(lg, e, true));
        if (!list) { steps.push(`${plan.action}:lances_falhou`); continue; }
        const r = updateFor(w, list, loaded.some(l => l!.partial), at);
        if ('skip' in r) { steps.push(`${plan.action}:pulou_${r.skip}`); continue; }
        const c = r.write.autoCheck;
        if (c.state === 'waiting' || c.state === 'not_found') {
          const all = loaded.flatMap(l => l!.fixtures), teams = splitEvent(bet.event ?? '');
          if (!teams) steps.push('evento_sem_x');
          else {
            const best = (t: string) => Math.max(0, ...all.map(f => teamScore(t, [...f.homeNames, ...f.awayNames])));
            const pair = all.map(f => ({ f, s: Math.max(Math.min(teamScore(teams[0], f.homeNames), teamScore(teams[1], f.awayNames)), Math.min(teamScore(teams[0], f.awayNames), teamScore(teams[1], f.homeNames))) }))
              .sort((a, b) => b.s - a.s)[0];
            steps.push(`naoachou:jogos=${all.length}:parcial=${loaded.some(l => l!.partial)}:time1=${best(teams[0]).toFixed(2)}:time2=${best(teams[1]).toFixed(2)}:par=${pair ? pair.s.toFixed(2) + '@' + pair.f.id.split(':').slice(0, 2).join(':') + '@' + pair.f.kickoff.slice(5, 16) : '-'}:letras=${teams.map(x => x.replace(/[^\p{L}\d]/gu, '').length).join(',')}:palavras=${teams.map(x => x.trim().split(/\s+/).length).join(',')}:dias=${days.join(',')}:registro=${bet.date.toISOString().slice(5, 16)}`);
          }
        }
        steps.push(`${plan.action}:${c.state}${c.fixtureId ? ':' + c.fixtureId.split(':').slice(0, 2).join(':') : ''}${r.write.status && r.write.status !== 'pending' ? ':' + r.write.status : ''}${c.score ? ':' + c.score : ''}${c.state === 'manual' || c.state === 'not_found' ? ':' + (c.note ?? '').replace(/"[^"]*"/g, '"…"').slice(0, 90) : ''}`);
        bet = { ...bet, ...r.write } as Bet;
      }
      row.simulado = steps;
      out.push(row);
    }
  }
  return out;
}
