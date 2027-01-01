import { auth } from '@/lib/firebase';
import { ehExemplo } from './base';
import type { FalhaOdds, RotaOdds } from './tipos';

export class ErroOdds extends Error {
  constructor(public motivo: FalhaOdds) { super(motivo); }
}

/** Lê o servidor de odds passando pelo servidor do BetWise, que guarda a senha da VPS. */
export async function lerOdds<T>(rota: RotaOdds, parametros: Record<string, string> = {}, sinal?: AbortSignal): Promise<T> {
  const exemplo = ehExemplo(window.location.pathname); // odds salvas: não usa login nem VPS
  let token: string | undefined;
  if (!exemplo) {
    await auth.authStateReady(); // ao abrir a página, o Firebase ainda está restaurando o login
    token = await auth.currentUser?.getIdToken();
    if (!token) throw new ErroOdds('sem_login');
  }
  const busca = new URLSearchParams(parametros).toString();
  const saida = performance.now();
  let r: Response;
  try {
    r = await fetch(`/api/${exemplo ? 'odds-exemplo' : 'odds'}/${rota}${busca ? `?${busca}` : ''}`, { headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: 'no-store', signal: sinal });
  } catch (e) {
    if (sinal?.aborted) throw e;
    throw new ErroOdds('fora_do_ar');
  }
  if (r.ok) {
    const corpo = await r.json();
    return rota === 'superodds' ? { ...corpo, trajeto: performance.now() - saida } : corpo;
  }
  const corpo = await r.json().catch(() => null);
  const motivos: FalhaOdds[] = ['nao_configurado', 'sem_login', 'nao_encontrado'];
  throw new ErroOdds(motivos.includes(corpo?.erro) ? corpo.erro : 'fora_do_ar');
}
