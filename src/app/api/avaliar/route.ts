import { NextRequest } from 'next/server';
import { parseMarket } from '@/lib/results/market';
import { sportKind } from '@/lib/results/settle';
import { soccerForm } from '@/lib/results/espn-form';
import { formNeeds, type EvalData } from '@/lib/bets/evaluate';
import { linkPropBet } from '@/lib/props/link';
import { playerInsight } from '@/lib/props/espn-nba';

// Dados para avaliar uma aposta antes de salvar: jogos recentes dos dois times (futebol, ESPN)
// ou do jogador (prop da NBA, ESPN). O cálculo do veredito fica no navegador (src/lib/bets/evaluate.ts).
export const maxDuration = 30;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const KICKOFF = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const shift = (day: string, n: number) => new Date(Date.parse(day + 'T12:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);
const json = (data: EvalData, status = 200) => Response.json(data, { status });

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const event = String(body?.event ?? '').trim(), betType = String(body?.betType ?? '').trim();
  const kickoff = typeof body?.kickoff === 'string' && KICKOFF.test(body.kickoff) ? body.kickoff : null;
  const day = kickoff ? kickoff.slice(0, 10) : String(body?.day ?? '');
  if (!event || !betType || event.length > 200 || betType.length > 300 || !DAY.test(day)) return json({ kind: 'error', error: 'Preencha o evento e o mercado antes de avaliar.' }, 400);
  const odds = Number(body?.odds);
  const sport = sportKind(typeof body?.sport === 'string' ? body.sport : null);

  try {
    if (sport === 'basketball') {
      const link = await linkPropBet({ text: betType, event, day, odds: Number.isFinite(odds) && odds > 1 ? odds : null });
      if (!link.ok) return json({ kind: 'error', error: link.reason === 'mercado' ? 'No basquete, por enquanto só avalio aposta de jogador da NBA (pontos, rebotes, assistências...).' : link.note });
      const insight = await playerInsight(link.prop.athleteId, link.prop.teamId);
      return json({ kind: 'nba', form: { prop: link.prop, games: insight.games, status: insight.status } });
    }
    if (sport !== 'football') return json({ kind: 'error', error: 'Por enquanto avalio futebol e props de jogador da NBA.' });
    const parsed = parseMarket(betType, event);
    if (!parsed) return json({ kind: 'error', error: 'Não entendi o mercado da aposta para avaliar. Confira se o evento está como "Time A x Time B".' });
    // Sem horário: o jogo pode ser hoje ou amanhã.
    const days = kickoff ? [day] : [day, shift(day, 1)];
    const near = kickoff ? new Date(kickoff + ':00-03:00') : undefined;
    const form = await soccerForm(event, days, formNeeds(parsed.market), near);
    return 'error' in form ? json({ kind: 'error', error: form.error }) : json({ kind: 'soccer', form });
  } catch {
    return json({ kind: 'error', error: 'Não consegui consultar a ESPN agora.' }, 502);
  }
}
