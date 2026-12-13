import { NextRequest } from 'next/server';
import { boxScore, playerInsight, searchPlayers } from '@/lib/props/espn-nba';

// Dados de jogador da NBA pela ESPN: busca, forma recente, status e box score ao vivo.
export const maxDuration = 20;

const ID = /^\d{1,12}$/;

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  try {
    const q = p.get('q')?.trim();
    if (q != null) {
      if (q.length < 2 || q.length > 60) return Response.json({ players: [] });
      return Response.json({ players: await searchPlayers(q) });
    }
    const player = p.get('player'), team = p.get('team');
    if (player || team) {
      if (!ID.test(player ?? '') || !ID.test(team ?? '')) return Response.json({ error: 'Jogador inválido.' }, { status: 400 });
      return Response.json(await playerInsight(player!, team!));
    }
    const box = p.get('box');
    if (box) {
      if (!ID.test(box)) return Response.json({ error: 'Jogo inválido.' }, { status: 400 });
      const result = await boxScore(box, p.get('final') !== '1');
      return result ? Response.json(result) : Response.json({ error: 'Jogo sem dados na ESPN.' }, { status: 404 });
    }
    return Response.json({ error: 'Pedido inválido.' }, { status: 400 });
  } catch {
    return Response.json({ error: 'Não consegui consultar a ESPN agora.' }, { status: 502 });
  }
}
