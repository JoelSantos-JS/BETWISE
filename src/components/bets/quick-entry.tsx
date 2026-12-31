'use client';

// Entrada rápida: fala, texto ou vários prints viram uma fila de apostas para conferir e salvar de uma vez.
// Nada é gravado sem a pessoa tocar em salvar. A fila fica guardada no aparelho até lá.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Camera, Check, Loader2, Merge, Mic, Pencil, Save, Send, Split, Square, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useSpeech } from '@/hooks/use-speech';
import { useToast } from '@/hooks/use-toast';
import { cn, formatBRL } from '@/lib/utils';
import { doubtsOf, joinDrafts, missingOf, needsForm, numberOf, repeatedIds, splitDraft, SPORTS, surebetGroups, toBet, toDraft, vagueMarket, wantsGame, withGame,
  type DraftLeg, type EntryDraft } from '@/lib/bets/entry-draft';
import { savedAiKey } from '@/lib/bets/ai-key';
import { askGemini, readPrint } from '@/lib/bets/print-reading';
import { takeShared } from '@/lib/bets/entry-shared';
import { readEntries, type ReadEntry } from '@/lib/bets/entry-text';
import { splitEvent } from '@/lib/results/market';
import type { Fixture } from '@/lib/results/fixtures';
import { calculateSurebet } from '@/lib/surebet-calculator';
import type { Bet, Bookmaker } from '@/lib/types';
import type { BetPrefill } from './bet-form';
import { BetEvaluationButton } from './bet-evaluation-button';

export type SaveOptions = { another?: boolean; quiet?: boolean; onProblem?: (text: string) => void };
type Props = {
  uid: string | null | undefined; /** null = ainda não lidas (Visão geral). */ houses: Bookmaker[] | null; loadHouses: () => Promise<Bookmaker[]>;
  onSave: (bet: Omit<Bet, 'id'>, options?: SaveOptions) => void | boolean | Promise<void | boolean>;
  /** Na tela do formulário: preenche ali mesmo. Sem ele, vai para "Registrar aposta". */
  onOpenForm?: (prefill: BetPrefill) => void; /** O formulário tem uma aposta começada e não salva. */ formBusy?: () => boolean; className?: string;
};

const MAX_PRINTS = 20;
const queueKey = (uid: string) => `betwise:entry-queue:v1:${uid}`;
const readQueue = (uid: string): EntryDraft[] => {
  try { const list = JSON.parse(localStorage.getItem(queueKey(uid)) ?? '[]'); return Array.isArray(list) ? list.filter(d => d?.id && Array.isArray(d.legs) && d.legs.length) : []; } catch { return []; }
};

// De uma tela para a outra: a entrada que vai ser terminada no formulário completo.
let waiting: BetPrefill | null = null;
export function takePrefill() { const p = waiting; waiting = null; return p; }

const brDay = (d: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(d);
const games = new Map<string, { at: number; list: Promise<Fixture[]> }>();
/** Jogos do dia na ESPN (a mesma rota da conferência). Guarda por 5 minutos. */
function gamesOf(day: string, sport: string): Promise<Fixture[]> {
  const key = `${sport}:${day}`, hit = games.get(key);
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.list;
  const list = fetch('/api/resultados', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider: 'espn', day, sport }) })
    .then(r => r.ok ? r.json() : { fixtures: [] }).then(b => Array.isArray(b?.fixtures) ? b.fixtures as Fixture[] : []).catch(() => [] as Fixture[]);
  games.set(key, { at: Date.now(), list });
  void list.then(l => { if (!l.length) games.delete(key); });
  return list;
}

const field = 'h-11 w-full rounded-md border border-input bg-background px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const EXAMPLES = [
  ['Uma aposta', 'Flamengo x Palmeiras, mais de 2,5 gols, odd 1,85, 50 reais na Betano'],
  ['Várias', 'Santos vence odd 1,75 20 reais, próxima, Vasco x Grêmio ambas marcam odd 1,80 30 reais'],
  ['Valor e casa para todas', 'Flamengo vence odd 1,80, Santos vence odd 2, 50 reais em cada, tudo na Betano'],
  ['Surebet', 'surebet Arsenal x Chelsea, Betano mais de 2,5 gols odd 2,10 100 reais, bet365 menos de 2,5 gols odd 2,05 102 reais'],
];

export function QuickEntry({ uid, houses: given, loadHouses, onSave, onOpenForm, formBusy, className }: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const [loaded, setLoaded] = useState<Bookmaker[] | null>(null);
  const houses = given ?? loaded;
  const [text, setText] = useState('');
  const [drafts, setDrafts] = useState<EntryDraft[]>([]);
  const [owner, setOwner] = useState<string | null>(null);
  const [shots, setShots] = useState<Record<string, string>>({});
  const sources = useRef<Record<string, File>>({});
  const [editing, setEditing] = useState<Set<string>>(new Set());
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  // O campo cresce com o texto, até uns 7 linhas.
  useEffect(() => { const el = areaRef.current; if (!el) return; el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight + 2, 190)}px`; el.scrollTop = el.scrollHeight; }, [text]);
  const urls = useRef<string[]>([]);
  const lock = useRef(false), saveLock = useRef(false);
  const housesRef = useRef(houses);
  housesRef.current = houses;

  // A fila sobrevive a trocar de tela ou de app (ir na casa tirar outro print).
  useEffect(() => { if (!uid) return; setDrafts(readQueue(uid)); setOwner(uid); }, [uid]);
  useEffect(() => {
    if (!uid || owner !== uid) return;
    try { if (drafts.length) localStorage.setItem(queueKey(uid), JSON.stringify(drafts)); else localStorage.removeItem(queueKey(uid)); } catch { /* sem armazenamento: vale só nesta tela */ }
  }, [uid, owner, drafts]);
  useEffect(() => () => { urls.current.forEach(u => URL.revokeObjectURL(u)); }, []);

  const needHouses = useCallback(async () => {
    if (housesRef.current) return housesRef.current;
    const list = await loadHouses();
    setLoaded(list);
    return list;
  }, [loadHouses]);
  // Fila guardada de antes: precisa das casas para mostrar.
  useEffect(() => { if (uid && drafts.length && !houses) void needHouses().catch(() => setMessage('Não consegui carregar suas casas. Confira a internet e recarregue a página.')); }, [uid, drafts.length, houses, needHouses]);

  /** Procura o jogo do dia para completar o adversário e o horário e arrumar nome lido errado. */
  const findGame = (d: EntryDraft): Promise<EntryDraft> => {
    if (!wantsGame(d)) return Promise.resolve(d);
    const today = brDay(new Date()), tomorrow = brDay(new Date(Date.now() + 86_400_000));
    const sport = d.sport === 'Basquete' ? 'basketball' : 'football';
    return Promise.all((d.day ? [d.day] : [today, tomorrow]).map(day => gamesOf(day, sport))).then(days => withGame(d, days.flat()));
  };

  /** Entra na fila e, por trás, procura o jogo do dia para completar o adversário e o horário. */
  const enqueue = (entries: ReadEntry[], list: Bookmaker[], from: EntryDraft['from']) => {
    const added = entries.map(e => toDraft(e, list, from));
    setDrafts(prev => [...prev, ...added]);
    for (const d of added) void findGame(d).then(found => {
      if (found === d) return;
      // Se a pessoa já mexeu no jogo enquanto procurava, vale o que ela escreveu.
      setDrafts(prev => prev.map(x => x.id !== d.id || x.event !== d.event || x.kickoff || x.legs[0]?.betType !== d.legs[0]?.betType || x.legs.length !== d.legs.length ? x
        : { ...x, event: found.event, kickoff: found.kickoff, notes: found.notes, doubts: found.doubts, legs: x.legs.map((l, i) => ({ ...l, betType: found.legs[i].betType })) }));
    });
    return added;
  };

  /** Uma aposta só vai direto para o formulário, já com o jogo procurado (sem esperar demais por ele). */
  const fillForm = async (d: EntryDraft, shot?: File) => {
    const ready = await Promise.race([findGame(d), new Promise<EntryDraft>(done => setTimeout(() => done(d), 2500))]);
    toForm({ key: ready.id, draft: ready, shot });
  };
  const toForm = (prefill: BetPrefill) => { if (onOpenForm) onOpenForm(prefill); else { waiting = prefill; router.push('/dashboard/add-bet'); } };

  const readText = async (raw: string, from: 'fala' | 'texto') => {
    const said = raw.trim();
    if (!said || lock.current) return;
    lock.current = true;
    setMessage(null);
    setBusy('Lendo a entrada…');
    try {
      const list = await needHouses(), key = await savedAiKey(uid);
      let entries: ReadEntry[] = [], note: string | null = null;
      if (key) {
        try { entries = (await askGemini(key, { text: said }, list.map(h => h.name), brDay(new Date()))).map((e, _, all) => ({ ...e, said: all.length === 1 ? said : '' })); }
        catch (e) { console.error('Gemini não leu o texto', e); note = 'O Gemini não respondeu, então li no seu aparelho. Confira os campos.'; }
      }
      if (!entries.length) entries = readEntries(said, list.map(h => h.name));
      if (!entries.length) { setText(said); setMessage('Não achei uma aposta nesse texto. Diga o jogo, o mercado, a odd e o valor.'); return; }
      enqueue(entries, list, from);
      setText('');
      if (note) setMessage(note);
    } catch (e) {
      console.error('Falha ao ler a entrada', e);
      setText(said);
      setMessage('Não consegui ler agora. Confira a internet e tente de novo.');
    } finally { lock.current = false; setBusy(null); }
  };

  const readPrints = async (files: File[]) => {
    const images = files.filter(f => f.type.startsWith('image/'));
    if (!images.length) { setMessage('Envie imagens (PNG ou JPG).'); return; }
    if (lock.current) { setMessage('Espere terminar a leitura de agora e mande de novo.'); return; }
    lock.current = true;
    const batch = images.slice(0, MAX_PRINTS), failed: number[] = [];
    const noAi: number[] = [];
    let total = 0, kept = false;
    setMessage(null);
    setBusy('Preparando a leitura…');
    try {
      const list = await needHouses();
      let key = await savedAiKey(uid);
      for (const [i, file] of batch.entries()) {
        const where = batch.length > 1 ? `print ${i + 1} de ${batch.length}` : 'o print';
        setBusy(`Lendo ${where}…`);
        let entries: ReadEntry[] = [];
        try {
          const r = await readPrint(file, list.map(h => h.name), key, brDay(new Date()), () => setBusy(`Faltou algo n${batch.length > 1 ? 'o ' : ''}${where}. Conferindo com o Gemini…`));
          entries = r.entries;
          // Uma falha não tira a IA dos outros prints; cota estourada ou chave recusada, sim.
          if (r.ai === 'falhou') { noAi.push(i + 1); if (r.stopAi) key = null; }
        } catch (e) { console.error('Leitura do print falhou', e); }
        if (!entries.length) { failed.push(i + 1); continue; }
        if (batch.length === 1 && entries.length === 1) {
          if (!formBusy?.()) {
            setBusy('Preenchendo o formulário…');
            await fillForm(toDraft(entries[0], list, 'print'), file);
            setMessage([noAi.length ? 'O Gemini não respondeu, então ficou a leitura do seu aparelho.' : null, images.length > 1 ? null : 'Preenchi o formulário abaixo com o print.'].filter(Boolean).join(' '));
            return;
          }
          kept = true;
        }
        const added = enqueue(entries, list, 'print'), url = URL.createObjectURL(file);
        urls.current.push(url);
        total += added.length;
        for (const d of added) sources.current[d.id] = file;
        setShots(prev => ({ ...prev, ...Object.fromEntries(added.map(d => [d.id, url])) }));
      }
      setMessage([
        kept ? 'O formulário ainda tem uma aposta sem salvar. Deixei esta aqui na fila.' : null,
        noAi.length ? `O Gemini não respondeu${batch.length > 1 ? ` ${noAi.length === 1 ? `no print ${noAi[0]}` : `nos prints ${noAi.join(', ')}`}` : ''}, então ficou a leitura do seu aparelho.` : null,
        failed.length ? (batch.length === 1 ? 'Não achei uma aposta nesse print. Tente recortar só o bilhete.' : `Não achei aposta ${failed.length === 1 ? `no print ${failed[0]}` : `nos prints ${failed.join(', ')}`}. Tente recortar só o bilhete.`) : null,
        images.length > MAX_PRINTS ? `Li os primeiros ${MAX_PRINTS}. Mande o resto depois.` : null,
        total && batch.length > 1 ? `Achei ${total} ${total === 1 ? 'aposta' : 'apostas'}.` : null,
      ].filter(Boolean).join(' ') || null);
    } catch (e) {
      console.error('Falha ao ler os prints', e);
      setMessage('Não consegui ler agora. Confira a internet e tente de novo.');
    } finally { lock.current = false; setBusy(null); }
  };

  const latest = useRef({ readText, readPrints });
  latest.current = { readText, readPrints };

  const speech = useSpeech(setText, said => { if (said.trim()) void latest.current.readText(said, 'fala'); });

  // Prints compartilhados pelo Android, só na tela de registro.
  const atForm = Boolean(onOpenForm);
  useEffect(() => {
    if (!atForm || !uid) return;
    const asked = new URLSearchParams(window.location.search).get('compartilhado');
    if (asked) window.history.replaceState(null, '', window.location.pathname);
    if (asked === 'falhou') setMessage('Não recebi o que você compartilhou. Mande os prints pelo botão abaixo.');
    void takeShared().then(async ({ files, text: shared }) => {
      if (files.length) await latest.current.readPrints(files);
      if (shared && !files.length) await latest.current.readText(shared, 'texto');
    }).catch(() => {});
  }, [atForm, uid]);

  // Ctrl+V com imagem em qualquer lugar da tela (o formulário cuida do que é colado dentro dele).
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      if (e.defaultPrevented) return;
      const files = Array.from(e.clipboardData?.files ?? []).filter(f => f.type.startsWith('image/'));
      const typing = (e.target as HTMLElement | null)?.closest?.('input, textarea, [contenteditable="true"]');
      if (!files.length || (typing && e.clipboardData?.getData('text/plain'))) return;
      e.preventDefault();
      void latest.current.readPrints(files);
    };
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  }, []);

  // ---------- Fila ----------

  const change = (id: string, patch: Partial<EntryDraft>) => {
    setDrafts(prev => prev.map(d => d.id === id ? { ...d, ...patch, ...('event' in patch ? { doubts: undefined } : {}) } : d));
    setProblems(({ [id]: _, ...rest }) => rest);
    // Continua aberta enquanto a pessoa digita, mesmo que já esteja completa.
    setEditing(prev => prev.has(id) ? prev : new Set(prev).add(id));
  };
  const changeLeg = (d: EntryDraft, legId: string, patch: Partial<DraftLeg>) => change(d.id, { legs: d.legs.map(l => l.id === legId ? { ...l, ...patch, doubts: l.doubts?.filter(x => !(x === 'mercado' && 'betType' in patch) && !(x === 'casa' && 'house' in patch)) } : l) });
  const remove = (id: string) => setDrafts(prev => prev.filter(d => d.id !== id));

  const repeated = useMemo(() => repeatedIds(drafts, houses ?? []), [drafts, houses]);
  const groups = useMemo(() => surebetGroups(drafts), [drafts]);
  const ready = houses ? drafts.filter(d => !missingOf(d, houses).length && !needsForm(d) && !repeated.has(d.id) && !doubtsOf(d).length) : [];
  const noHouse = houses ? drafts.filter(d => d.legs.some(l => !houses.some(h => h.id === l.house))) : [];

  const save = async (list: EntryDraft[]) => {
    if (saveLock.current || !houses) return;
    saveLock.current = true;
    setSaving(true);
    let done = 0;
    try {
      for (const d of list) {
        const bet = toBet(d, houses);
        if (!bet) continue;
        let why = 'Não salvou. Tente de novo.';
        const ok = await onSave(bet, { another: true, quiet: true, onProblem: t => { why = t; } });
        if (ok === false) { setProblems(prev => ({ ...prev, [d.id]: why })); continue; }
        remove(d.id);
        done++;
      }
    } finally { saveLock.current = false; setSaving(false); }
    if (done) toast({ title: done === 1 ? 'Aposta salva' : `${done} apostas salvas`, description: done < list.length ? 'As outras continuam na fila, com o motivo.' : 'Já aparecem em Minhas apostas.' });
  };

  const openForm = (d: EntryDraft) => {
    if (formBusy?.() && !window.confirm('O formulário tem uma aposta sem salvar. Trocar por esta?')) return;
    remove(d.id);
    if (!onOpenForm) try { localStorage.setItem(queueKey(uid!), JSON.stringify(drafts.filter(x => x.id !== d.id))); } catch { /* ok */ }
    toForm({ key: d.id + Date.now(), draft: d, shot: sources.current[d.id] });
  };

  const mic = () => {
    if (speech.listening) { speech.stop(); return; }
    if (speech.supported === false) { setMessage('Este navegador não tem ditado. Toque no campo e use o microfone do teclado do celular, ou abra no Chrome.'); return; }
    setMessage(null);
    speech.start();
  };

  return (
    <section
      aria-label="Entrada rápida"
      className={cn('entrada-rapida min-w-0', className)}
      onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); }}
      onDrop={e => { if (!e.dataTransfer.files.length) return; e.preventDefault(); setDragging(false); void readPrints(Array.from(e.dataTransfer.files)); }}
    >
      <form
        className={cn(
          'flex min-w-0 items-end gap-0.5 rounded-xl border bg-card p-1.5 transition-colors sm:gap-1',
          dragging ? 'border-primary bg-accent' : 'border-input/70 focus-within:border-primary'
        )}
        onSubmit={e => { e.preventDefault(); if (speech.listening) speech.stop(); else void readText(text, 'texto'); }}
      >
        <textarea
          value={text}
          onChange={e => setText(e.target.value)}
          rows={1}
          ref={areaRef}
          readOnly={speech.listening}
          aria-label="Fale ou digite sua entrada"
          placeholder={speech.listening ? 'Ouvindo…' : 'Fale ou digite aqui'}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }}
          className="min-h-11 min-w-0 flex-1 resize-none rounded-lg border-0 bg-transparent px-2 py-2.5 text-base leading-6 sm:min-h-9 sm:py-1.5 sm:!text-sm sm:!leading-6 placeholder:text-muted-foreground focus-visible:outline-none sm:px-3"
        />

        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={Boolean(busy) || speech.listening}
          aria-label="Mandar print(s) da entrada"
          title="Mandar print(s) da entrada"
          className={cn(
            'acao-discreta size-11 shrink-0 px-0 sm:h-9 sm:min-h-9 sm:w-auto sm:px-3',
            dragging && 'text-primary'
          )}
        >
          {busy ? (
            <Loader2 aria-hidden="true" className="size-5 animate-spin" />
          ) : (
            <Camera aria-hidden="true" className="size-5" />
          )}
          <span className="hidden sm:inline">Print</span>
        </button>

        <Button
          type="button"
          variant={speech.listening ? 'destructive' : 'ghost'}
          className={cn(
            'size-11 shrink-0 p-0 sm:size-9 sm:min-h-9',
            !speech.listening && 'text-muted-foreground hover:bg-muted hover:text-foreground'
          )}
          onClick={mic}
          disabled={Boolean(busy)}
          aria-pressed={speech.listening}
          aria-label={speech.listening ? 'Parar de ouvir' : 'Falar a entrada'}
        >
          {speech.listening ? <Square className="fill-current" /> : <Mic className="!size-5" />}
        </Button>

        <Button
          type="submit"
          variant={drafts.length ? 'secondary' : 'default'}
          className="size-11 shrink-0 rounded-lg p-0 disabled:opacity-60 sm:size-9 sm:min-h-9"
          disabled={Boolean(busy) || (!text.trim() && !speech.listening)}
          aria-label="Ler a entrada"
        >
          <Send aria-hidden="true" className="!size-[18px]" />
        </Button>
      </form>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        aria-label="Prints da entrada"
        onChange={e => { const files = Array.from(e.target.files ?? []); e.target.value = ''; if (files.length) void readPrints(files); }}
      />

      {(busy || dragging) && (
        <p role="status" aria-live="polite" className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
          {busy ?? (dragging ? 'Solte os prints aqui' : 'Mandar print(s) da entrada')}
        </p>
      )}

      {speech.listening && (
        <p role="status" className="mt-2 text-sm leading-6 text-muted-foreground">
          Ouvindo. Fale jogo, mercado, odd, valor e casa, e toque no quadrado para terminar.
        </p>
      )}

      {(speech.error || message) && !speech.listening && (
        <p role="status" className="mt-3 text-sm leading-6 text-foreground">
          {speech.error ?? message}
        </p>
      )}

      {!drafts.length && (
        <details className="text-sm">
          <summary className="w-fit cursor-pointer rounded-md px-1 py-2.5 text-xs leading-5 text-muted-foreground hover:text-foreground">
            Exemplos do que falar
          </summary>

          <ul className="grid min-w-0 gap-x-8 gap-y-4 py-3 sm:grid-cols-2">
            {EXAMPLES.map(([name, line]) => (
              <li key={name} className="min-w-0">
                <span className="block font-medium">{name}:</span>
                <span className="mt-1 block leading-6 text-muted-foreground">“{line}”</span>
              </li>
            ))}
          </ul>

          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
            Também dá para colar aqui uma tip do Telegram ou do WhatsApp. O ditado é do seu navegador: no Chrome, o áudio vai para o Google transcrever.
          </p>
        </details>
      )}

      {drafts.length > 0 && !houses && (
        <p role="status" className="mt-4 text-sm text-muted-foreground">Carregando suas casas…</p>
      )}

      {drafts.length > 0 && houses && (
        <div className="mt-6 min-w-0 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold tracking-tight sm:text-lg">
              {drafts.length === 1 ? '1 aposta para conferir' : `${drafts.length} apostas para conferir`}
            </h2>

            {drafts.length > 1 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-10 text-muted-foreground hover:bg-perda/10 hover:text-perda"
                disabled={saving}
                onClick={() => { if (window.confirm(`Tirar as ${drafts.length} apostas da fila sem salvar?`)) setDrafts([]); }}
              >
                Limpar fila
              </Button>
            )}
          </div>

          {!houses.length && (
            <p className="text-sm leading-6 text-aviso">
              Você ainda não tem casa cadastrada. <Link className="inline-flex min-h-10 items-center font-medium underline underline-offset-4" href="/dashboard/add-bet">Abra Registrar aposta</Link> e toque em Cadastro de casas.
            </p>
          )}

          {groups.map(g => (
            <div key={g.ids.join()} className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-y py-4">
              <p className="min-w-0 flex-1 basis-64 text-sm leading-6">
                {g.ids.length} apostas são de <strong>{g.event}</strong>. É surebet?
                {g.profit !== null && <> Se sempre bater uma delas, {g.profit >= 0 ? 'sobra' : 'falta'} <strong className="numero">{formatBRL(Math.abs(g.profit))}</strong> no pior caso.</>}
              </p>

              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="min-h-11"
                disabled={saving}
                onClick={() => { setDrafts(prev => joinDrafts(prev, g.ids)); }}
              >
                <Merge aria-hidden="true" /> Juntar como surebet
              </Button>
            </div>
          ))}

          {noHouse.length > 1 && houses.length > 0 && (
            <label className="block max-w-lg space-y-2">
              <span className="text-sm font-medium">Casa para as {noHouse.length} que estão sem casa</span>
              <select
                className={field}
                value=""
                onChange={e => { const id = e.target.value; if (id) setDrafts(prev => prev.map(d => ({ ...d, legs: d.legs.map(l => houses.some(h => h.id === l.house) ? l : { ...l, house: id }) }))); }}
              >
                <HouseOptions houses={houses} />
              </select>
            </label>
          )}

          <ul className="min-w-0 space-y-3">
            {drafts.map(d => (
              <DraftCard
                key={d.id}
                uid={uid}
                draft={d}
                houses={houses}
                shot={shots[d.id]}
                open={editing.has(d.id)}
                repeated={repeated.has(d.id)}
                problem={problems[d.id]}
                saving={saving}
                onToggle={() => setEditing(prev => { const next = new Set(prev); if (!next.delete(d.id)) next.add(d.id); return next; })}
                onChange={patch => change(d.id, patch)}
                onLeg={(id, patch) => changeLeg(d, id, patch)}
                onRemove={() => remove(d.id)}
                onSave={() => void save([d])}
                onOpenForm={() => openForm(d)}
                onSplit={() => setDrafts(prev => prev.flatMap(x => x.id === d.id ? splitDraft(x) : [x]))}
              />
            ))}
          </ul>

          {drafts.length > 1 && (
            <div className="flex justify-end pt-1">
              <Button
                type="button"
                size="lg"
                className="h-auto min-h-12 w-full px-4 py-3 text-sm sm:w-auto"
                disabled={saving || !ready.length}
                onClick={() => void save(ready)}
              >
                {saving ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Save aria-hidden="true" />}
                {ready.length === drafts.length ? `Salvar as ${ready.length}` : ready.length ? `Salvar ${ready.length} de ${drafts.length} (${ready.length === 1 ? 'a completa' : 'as completas'})` : 'Complete as apostas para salvar'}
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function HouseOptions({ houses }: { houses: Bookmaker[] }) {
  return <><option value="">Escolha a casa</option>{[...houses].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')).map(h => <option key={h.id} value={h.id}>{h.name}</option>)}</>;
}

const STATUS: Record<EntryDraft['status'], string> = { pending: 'Pendente', won: 'Ganha', lost: 'Perdida', void: 'Anulada' };

function DraftCard({ uid, draft: d, houses, shot, open, repeated, problem, saving, onToggle, onChange, onLeg, onRemove, onSave, onOpenForm, onSplit }: {
  uid: string | null | undefined; draft: EntryDraft; houses: Bookmaker[]; shot?: string; open: boolean; repeated: boolean; problem?: string; saving: boolean;
  onToggle: () => void; onChange: (patch: Partial<EntryDraft>) => void; onLeg: (id: string, patch: Partial<DraftLeg>) => void;
  onRemove: () => void; onSave: () => void; onOpenForm: () => void; onSplit: () => void;
}) {
  const missing = missingOf(d, houses), lay = needsForm(d), complete = !missing.length && !lay, doubts = doubtsOf(d), showFields = open || !complete || doubts.length > 0, many = d.legs.length > 1;
  const teams = splitEvent(d.event), house = (id: string) => houses.find(h => h.id === id)?.name ?? '';
  const money = (raw: string) => { const n = numberOf(raw); return n === null ? '' : formatBRL(n).replace(' ', '\u00a0'); };
  const sure = many && complete ? calculateSurebet(d.legs.map(l => ({ betType: l.betType, odds: numberOf(l.odds)!, stake: numberOf(l.stake)!, isFreebet: l.isFreebet, cashbackValue: l.cashbackValue, cashbackMode: l.cashbackMode }))) : null;
  const when = /^\d{4}-(\d{2})-(\d{2})T(\d{2}:\d{2})/.exec(d.kickoff);

  return (
    <li className="superficie min-w-0 space-y-4 p-4 sm:p-5">
      <div className="flex min-w-0 items-start gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {shot && <a href={shot} target="_blank" rel="noreferrer" className="shrink-0 rounded-lg"><img src={shot} alt="Print desta aposta" className="size-12 rounded-lg object-cover sm:size-14" /></a>}

        <div className="min-w-0 flex-1 space-y-1">
          <p className="break-words text-base font-semibold leading-snug tracking-tight sm:text-lg">
            {d.event || (d.team ? `${d.team} (falta o adversário)` : 'Jogo não informado')}
          </p>

          <p className="text-xs leading-5 text-muted-foreground">
            {[many ? (d.type === 'pa_surebet' ? 'P.A. Surebet' : 'Surebet') : null, d.sport, when ? `${when[2]}/${when[1]} às ${when[3]}` : null, d.status !== 'pending' ? STATUS[d.status] : null].filter(Boolean).join(' · ')}
          </p>

          {!showFields && d.legs.map(l => (
            <p key={l.id} className="break-words pt-1 text-sm leading-6 text-muted-foreground">
              <span className="text-foreground">{l.betType}</span>
              {" "}· odd <span className="numero">{l.odds}</span>
              {" "}· <span className="numero font-medium text-foreground">{money(l.stake)}</span>
              {" "}· {house(l.house)}{l.isFreebet ? ' · freebet' : ''}{l.hasPa ? ' · P.A.' : ''}
            </p>
          ))}

          {sure && sure.guaranteedProfit !== null && (
            <p className={cn('numero pt-1 text-sm font-medium', sure.guaranteedProfit >= 0 ? 'text-ganho' : 'text-perda')}>
              Pior caso: {formatBRL(sure.guaranteedProfit)} ({sure.profitPercentage?.toFixed(2).replace('.', ',')}%)
            </p>
          )}
        </div>

        <Button
          type="button"
          variant="ghost"
          className="size-10 shrink-0 p-0 text-muted-foreground hover:bg-perda/10 hover:text-perda"
          onClick={onRemove}
          disabled={saving}
          aria-label="Tirar da fila"
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </div>

      {d.said && showFields && (
        <p className="break-words text-sm leading-6 text-muted-foreground">
          {d.from === 'fala' ? 'Ouvi' : 'Li'}: “{d.said}”
        </p>
      )}

      {missing.length > 0 && <p className="text-sm leading-6 text-aviso">Falta: {missing.join(', ')}.</p>}
      {doubts.length > 0 && <p className="text-sm leading-6 text-aviso">Li com dúvida: {doubts.join(', ')}. Confira no print; se estiver certo, é só salvar.</p>}
      {lay && <p className="text-sm leading-6 text-aviso">Lay precisa da responsabilidade. Termine no formulário.</p>}
      {repeated && <p className="text-sm leading-6 text-aviso">Parece repetida nesta fila. Só salva se você tocar em Salvar nela.</p>}
      {problem && <p role="alert" className="text-sm leading-6 text-perda">{problem}</p>}
      {d.notes.map(n => <p key={n} className="text-sm leading-6 text-muted-foreground">{n}</p>)}

      {showFields && (
        <fieldset disabled={saving} className="min-w-0 space-y-5 border-t pt-4">
          <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.2fr)]">
            <label className="min-w-0 space-y-1.5 sm:col-span-2 xl:col-span-1">
              <span className="text-sm font-medium">Evento</span>
              <Input
                className="h-11 min-w-0 bg-background text-base md:text-base"
                value={d.event}
                placeholder={d.team ? `${d.team} x adversário` : 'Time A x Time B'}
                onChange={e => onChange({ event: e.target.value })}
              />
            </label>

            <label className="min-w-0 space-y-1.5">
              <span className="text-sm font-medium">Esporte</span>
              <select className={field} value={d.sport} onChange={e => onChange({ sport: e.target.value })}>
                {SPORTS.map(s => <option key={s}>{s}</option>)}
              </select>
            </label>

            <label className="min-w-0 space-y-1.5">
              <span className="text-sm font-medium">Horário (opcional)</span>
              <Input
                className="h-11 min-w-0 bg-background text-base md:text-base"
                type="datetime-local"
                value={d.kickoff}
                onChange={e => onChange({ kickoff: e.target.value })}
              />
            </label>
          </div>

          {d.legs.map((l, i) => {
            const vague = vagueMarket(l.betType);
            return (
              <div
                key={l.id}
                className={cn(
                  'grid min-w-0 grid-cols-2 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,0.7fr)_minmax(0,0.9fr)_minmax(0,1.2fr)]',
                  many && 'border-t pt-4'
                )}
              >
                {many && (
                  <p className="col-span-full text-sm font-semibold text-foreground">
                    Perna {i + 1}
                  </p>
                )}

                <label className="col-span-2 min-w-0 space-y-1.5 xl:col-span-1">
                  <span className="text-sm font-medium">Mercado</span>
                  <Input
                    className="h-11 min-w-0 bg-background text-base md:text-base"
                    value={l.betType}
                    placeholder="Ex: Mais de 2,5 gols"
                    onChange={e => onLeg(l.id, { betType: e.target.value })}
                  />
                </label>

                {vague === 'line' && (
                  <div className="col-span-full flex min-w-0 flex-wrap gap-2 xl:order-last" role="group" aria-label="De que é o mercado">
                    {(d.sport === 'Basquete' ? ['pontos'] : ['gols', 'escanteios', 'cartões', 'chutes']).map(w => (
                      <Button
                        key={w}
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="min-h-10"
                        onClick={() => onLeg(l.id, { betType: `${l.betType.trim()} ${w}` })}
                      >
                        {w}
                      </Button>
                    ))}
                  </div>
                )}

                {vague === 'side' && teams && (
                  <div className="col-span-full flex min-w-0 flex-wrap gap-2 xl:order-last" role="group" aria-label="Em quem é a aposta">
                    {teams.map(t => (
                      <Button
                        key={t}
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="h-auto min-h-10 max-w-full py-2"
                        onClick={() => onLeg(l.id, { betType: `${l.betType.trim()} ${t}` })}
                      >
                        {t}
                      </Button>
                    ))}
                  </div>
                )}

                <label className="min-w-0 space-y-1.5">
                  <span className="text-sm font-medium">Odd</span>
                  <Input
                    className="h-11 min-w-0 bg-background text-base tabular-nums md:text-base"
                    inputMode="decimal"
                    value={l.odds}
                    placeholder="1,85"
                    onChange={e => onLeg(l.id, { odds: e.target.value })}
                  />
                </label>

                <label className="min-w-0 space-y-1.5">
                  <span className="text-sm font-medium">Valor (R$)</span>
                  <Input
                    className="h-11 min-w-0 bg-background text-base tabular-nums md:text-base"
                    inputMode="decimal"
                    value={l.stake}
                    placeholder="50,00"
                    onChange={e => onLeg(l.id, { stake: e.target.value })}
                  />
                </label>

                <label className="col-span-2 min-w-0 space-y-1.5 xl:col-span-1">
                  <span className="text-sm font-medium">Casa</span>
                  <select
                    className={field}
                    value={houses.some(h => h.id === l.house) ? l.house : ''}
                    onChange={e => onLeg(l.id, { house: e.target.value })}
                  >
                    <HouseOptions houses={houses} />
                  </select>
                </label>
              </div>
            );
          })}
        </fieldset>
      )}

      {!many && !lay && d.status === 'pending' && <BetEvaluationButton uid={uid} fields={{ sport: d.sport, event: d.event, betType: d.legs[0].betType, odds: numberOf(d.legs[0].odds), tipKickoff: d.kickoff, date: null }} />}

      <div className="flex min-w-0 flex-wrap items-center gap-1.5 pt-1">
        <Button
          type="button"
          variant="secondary"
          className="min-h-11 px-4 text-sm"
          disabled={!complete || saving}
          onClick={onSave}
        >
          <Check aria-hidden="true" /> Salvar
        </Button>

        {complete && !doubts.length && (
          <Button
            type="button"
            variant="ghost"
            className="min-h-11 px-3 text-muted-foreground hover:bg-muted hover:text-foreground"
            disabled={saving}
            onClick={onToggle}
          >
            <Pencil aria-hidden="true" /> {open ? 'Fechar' : 'Editar'}
          </Button>
        )}

        {many && (
          <Button
            type="button"
            variant="ghost"
            className="min-h-11 px-3 text-muted-foreground hover:bg-muted hover:text-foreground"
            disabled={saving}
            onClick={onSplit}
          >
            <Split aria-hidden="true" /> Separar
          </Button>
        )}

        <Button
          type="button"
          variant="ghost"
          className="min-h-11 px-3 text-muted-foreground hover:bg-muted hover:text-foreground sm:ml-auto"
          disabled={saving}
          onClick={onOpenForm}
        >
          Abrir no formulário
        </Button>
      </div>
    </li>
  );
}
