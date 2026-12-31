'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { LiveBoard } from '@/components/results/live-board';
import { WrongGameReview } from '@/components/results/wrong-game-review';
import { PropsPanel } from '@/components/props/props-panel';
import Link from 'next/link';
import { addDays, eachDayOfInterval, endOfMonth, format, startOfMonth } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { addDoc, collection, deleteDoc, doc, getDocs, query, updateDoc, where } from 'firebase/firestore';
import { ArrowLeft, ArrowRight, CalendarDays, Check, ChevronDown, Clock3, Pencil, Plus, Trash2 } from 'lucide-react';
import { shortSigned } from '@/lib/daily-results';
import { Button } from '@/components/ui/button';
import { Cabecalho, Carregando, EstadoErro, EstadoVazio, Secao } from '@/components/base';
import { useAuth } from '@/context/auth-context';
import { db } from '@/lib/firebase';
import { localDate } from '@/lib/history-period';
import { readDatedRows } from '@/lib/history-queries';
import { storedDate } from '@/lib/stored-date';
import { cachedAllRows, markAllRowsDirty, readAllRows } from '@/lib/all-rows-cache';
import { availableBalance, bankrollMovements, cashLegs } from '@/lib/bankroll';
import { winningLegReturn, recordedLayAmounts, needsLayConfirmation } from '@/lib/recorded-lay';
import type { Bet, Bookmaker, FreeSpin } from '@/lib/types';
import { EventWithBadges, PlayerPickBadge } from '@/components/bets/fickle-badge';
import { fickleMarks, type FickleMarks } from '@/lib/bets/fickle';
import { QuickResolveDialog } from '@/components/bets/quick-resolve-dialog';
import { manualResolution, type ResolveUpdate } from '@/lib/bet-resolution';
import { calcBetStake } from '@/lib/bets/net';
import { autoCheckText } from '@/lib/results/auto-check';
import { BETS_CHANGED_EVENT } from '@/lib/results/settings';
import { betNet, brl, confirmedCover, coverCandidate, dayKey, liveByTime, moneyCents, operationSummary, operationWindow, parseAdjustment, shiftDay, type OperationEntry } from '@/lib/operation-day';

type Dataset = {owner: string; key: string; bets: Bet[]; spins: FreeSpin[]; entries: OperationEntry[]; open: Bet[]};
type MonthData = {key: string; bets: Bet[]; spins: FreeSpin[]; entries: OperationEntry[]};
const OPEN_DAYS = 7;
type Balance = {owner: string; rows: {id: string; name: string; free: number; open: number}[]};
const statuses = {pending:'Pendente',won:'Green',lost:'Red',void:'Devolvida',cashed_out:'Cashout'};
const style = {
 panel:'min-w-0 py-1',
 input:'min-h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2 text-base text-foreground tabular-nums placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
 muted:'text-sm leading-6 text-muted-foreground',
 // Botões da tela: o de finalizar chama primeiro; os outros têm contorno para parecer botão.
 principal:'min-h-11 gap-2 border border-primary/50 bg-primary/15 px-4 text-[15px] font-semibold text-primary hover:bg-primary hover:text-primary-foreground',
 comum:'min-h-11 gap-2 border border-input bg-transparent px-3.5 text-sm font-medium text-foreground hover:bg-secondary',
};
const situacao = {
 pending:'bg-aviso/15 text-aviso',won:'bg-ganho/15 text-ganho',lost:'bg-perda/15 text-perda',
 cashed_out:'bg-chart-4/15 text-chart-4',void:'bg-secondary text-muted-foreground',
};
const Situacao = ({status}: {status: Bet['status']}) => <span className={'inline-flex shrink-0 items-center rounded-md px-2.5 py-1 text-[13px] font-semibold leading-5 '+(situacao[status]??situacao.void)}>{statuses[status]??status}</span>;
/** Pendentes primeiro; o resto fica na ordem em que veio. */
const pendentesPrimeiro = (bets: Bet[]) => [...bets.filter(b=>b.status==='pending'),...bets.filter(b=>b.status!=='pending')];
const tone = (n: number) => n>0?'text-ganho':n<0?'text-perda':'text-muted-foreground';
const num = new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
const signed = (n: number) => (n>0?'+':'')+brl(n);

export function OperationWorkspace() {
  const {user, loading:authLoading}=useAuth();
  const uid=user?.uid, [now,setNow]=useState(()=>new Date()), [picked,setPicked]=useState<string|null>(null);
  const today=dayKey(now), day=picked??today, month=day.slice(0,7), date=localDate(day)!;
  const [mode,setMode]=useState<'month'|'week'>('month');
  const [data,setData]=useState<Dataset|null>(null), [monthData,setMonthData]=useState<MonthData|null>(null), [error,setError]=useState<{key:string; text:string}|null>(null), [round,setRound]=useState(0);
  const [feedback,setFeedback]=useState(''), [busy,setBusy]=useState(false);
  // Jogadores e times que ele pega sempre e que dão pouco green (selo "não dá nem água").
  const [marks,setMarks]=useState<FickleMarks|null>(null);
  const [resolving,setResolving]=useState<Bet|null>(null), [editing,setEditing]=useState<string|null>(null);
  const [housesOpen,setHousesOpen]=useState(false), [balances,setBalances]=useState<Balance|null>(null), [houseError,setHouseError]=useState<string|null>(null);
  const key=uid+'@'+day, current=data?.key===key?data:null, monthKey=uid+'@'+month, monthNow=monthData?.key===monthKey?monthData:null;

  // Com a aba escondida o relógio da tela não redesenha nada; ao voltar, acerta na hora.
  useEffect(()=>{
    const tick=()=>{if(document.visibilityState==='visible')setNow(new Date());};
    const id=window.setInterval(tick,15_000);document.addEventListener('visibilitychange',tick);
    return ()=>{window.clearInterval(id);document.removeEventListener('visibilitychange',tick);};
  },[]);
  useEffect(()=>{const again=()=>setRound(x=>x+1);window.addEventListener(BETS_CHANGED_EVENT,again);return ()=>window.removeEventListener(BETS_CHANGED_EVENT,again);},[]);
  // Só o dia escolhido e as apostas em aberto vêm do servidor, e são essas que relemos quando uma aposta fecha.
  useEffect(()=>{
    if(!uid)return;
    let active=true;const start=localDate(day)!, window={start,end:addDays(start,1)}, isToday=day===today;
    setError(null);
    Promise.all([
      readDatedRows<Bet>(collection(db,'users',uid,'bets'),window),
      readDatedRows<FreeSpin>(collection(db,'users',uid,'freeSpins'),window),
      getDocs(query(collection(db,'users',uid,'operationEntries'),where('day','==',day))),
      isToday?getDocs(query(collection(db,'users',uid,'bets'),where('status','==','pending'))):null,
    ]).then(([bets,spins,snapshot,pending])=>{
      const since=addDays(start,-OPEN_DAYS).getTime();
      const open=(pending?.docs??[]).map(d=>({...d.data(),id:d.id,date:storedDate(d.data().date)??new Date(0)}) as Bet)
        .filter(b=>!bets.some(x=>x.id===b.id)&&b.date.getTime()>=since&&b.date.getTime()<start.getTime())
        .sort((a,b)=>b.date.getTime()-a.date.getTime());
      if(active)setData({owner:uid,key,bets,spins,entries:snapshot.docs.map(item=>({...item.data(),id:item.id}) as OperationEntry),open});
    }).catch(()=>{if(active)setError({key,text:'Não consegui carregar os registros deste dia.'});});
    return ()=>{active=false;};
  },[uid,day,today,key,round]);
  // Mês e gráfico: da leitura completa guardada no aparelho; lançamentos avulsos do mês (poucos) uma vez.
  useEffect(()=>{
    if(!uid)return;
    let active=true;const window=operationWindow(month), inMonth=(d:Date)=>d>=window.start&&d<window.end;
    const all=async<T extends {id:string;date:Date}>(name:string)=>(await cachedAllRows<T>(uid,name))??await readAllRows<T>(uid,name,collection(db,'users',uid,name));
    Promise.all([
      all<Bet>('bets'),all<FreeSpin>('freeSpins'),
      getDocs(query(collection(db,'users',uid,'operationEntries'),where('day','>=',dayKey(window.start)),where('day','<',dayKey(window.end)))),
    ]).then(([bets,spins,snapshot])=>{
      if(active)setMarks(fickleMarks(bets));
      if(active)setMonthData({key:monthKey,bets:bets.filter(b=>inMonth(b.date)),spins:spins.filter(x=>inMonth(x.date)),entries:snapshot.docs.map(item=>({...item.data(),id:item.id}) as OperationEntry)});
    }).catch(()=>{if(active)setMonthData({key:monthKey,bets:[],spins:[],entries:[]});});
    return ()=>{active=false;};
  },[uid,month,monthKey]);
  useEffect(()=>{
    if(!uid||!housesOpen||balances?.owner===uid)return;
    let alive=true;setHouseError(null);
    Promise.all([
      getDocs(collection(db,'users',uid,'bookmakers')),
      readAllRows<Bet>(uid,'bets',collection(db,'users',uid,'bets')),
      readAllRows<FreeSpin>(uid,'freeSpins',collection(db,'users',uid,'freeSpins')),
    ]).then(([h,b,s])=>{
      if(!alive)return;
      const m=bankrollMovements(b,s), pending=new Map<string,number>();
      for(const bet of b.filter(x=>x.status==='pending'))for(const leg of cashLegs(bet))if(leg.id)pending.set(leg.id,(pending.get(leg.id)??0)+leg.stake);
      setBalances({owner:uid,rows:h.docs.map(x=>({...x.data(),id:x.id}) as Bookmaker).filter(x=>x.directoryActive!==false).map(x=>({id:x.id,name:x.name,free:moneyCents(availableBalance(x,m)),open:pending.get(x.id)??0}))});
    }).catch(()=>{if(alive)setHouseError(uid);});
    return ()=>{alive=false;};
  },[housesOpen,uid,balances?.owner]);
  const buckets=useMemo(()=>{
    const m=new Map<string,{bets:Bet[];spins:FreeSpin[];entries:OperationEntry[]}>();
    const row=(d:string)=>{let r=m.get(d);if(!r){r={bets:[],spins:[],entries:[]};m.set(d,r);}return r;};
    monthNow?.bets.forEach(x=>row(dayKey(x.date)).bets.push(x));
    monthNow?.spins.forEach(x=>row(dayKey(x.date)).spins.push(x));
    monthNow?.entries.forEach(x=>row(x.day).entries.push(x));
    // O dia escolhido vale como veio agora do servidor.
    if(current)m.set(day,{bets:current.bets,spins:current.spins,entries:current.entries});
    return m;
  },[current,monthNow,day]);
  // Um cálculo por dia enquanto os dados não mudam (o mês, o gráfico e o calendário pedem os mesmos dias).
  const sums=useMemo(()=>new Map<string,ReturnType<typeof operationSummary>>(),[buckets]);
  function sum(d:string){
    let r=sums.get(d);
    if(!r){const b=buckets.get(d);r=operationSummary(b?.bets??[],b?.spins??[],b?.entries??[]);sums.set(d,r);}
    return r;
  }
  const days=eachDayOfInterval({start:startOfMonth(date),end:endOfMonth(date)}).map(dayKey);
  const series=mode==='month'?days:Array.from({length:7},(_,i)=>shiftDay(day,i-6));
  const seriesPoints=series.map(d=>({d,n:sum(d).realized}));
  const validDays=seriesPoints.filter(x=>x.d<=today||buckets.has(x.d));
  const mn=days.reduce((n,x)=>n+sum(x).realized,0);
  const total=seriesPoints.reduce((n,x)=>n+x.n,0), max=Math.max(1,...seriesPoints.map(x=>Math.abs(x.n)));
  const best=validDays.length?Math.max(...validDays.map(x=>x.n)):null;
  const s=sum(day), ops=buckets.get(day), open=(current?.open??[]).filter(b=>b.status==='pending');
  const bets=ops?.bets??[], entries=ops?.entries??[];
  const currentBalances=balances?.owner===uid?balances?.rows??[]:null;
  async function save(event:FormEvent<HTMLFormElement>,kind:OperationEntry['kind']) {
    event.preventDefault();
    if(!uid||busy||!current)return;
    const form=event.currentTarget, input=new FormData(form), title=String(input.get('title')??'').trim()||(kind==='simple_surebet'?'Surebet simples':'');
    const n=kind!=='note'?parseAdjustment(String(input.get('amount')??'')):null;
    if(!title||title.length>180||(kind!=='note'&&n===null)){setFeedback('Informe uma descrição e, para ajustes, um valor diferente de zero (ex.: -7,00).');return;}
    setBusy(true);setFeedback('');
    try{
      const payload={day,title,kind,...(n!==null?{amountCents:n}:{})};
      const item=await addDoc(collection(db,'users',uid,'operationEntries'),payload);
      setData(old=>old?.key===key?{...old,entries:[...old.entries,{...payload,id:item.id}]}:old);setMonthData(old=>old?{...old,entries:[...old.entries,{...payload,id:item.id}]}:old);
      form.reset();setFeedback(kind==='note'?'Conferência anotada.':kind==='simple_surebet'?'Surebet simples lançada.':'Ajuste salvo no dia.');
    }catch{setFeedback('Não foi possível salvar. Nenhum valor foi lançado na tela.');}
    finally{setBusy(false);}
  }
  async function remove(id:string){
    if(!uid||busy||!current||!window.confirm('Remover este lançamento da Operação?'))return;
    setBusy(true);setFeedback('');
    try{await deleteDoc(doc(db,'users',uid,'operationEntries',id));setData(old=>old?.key===key?{...old,entries:old.entries.filter(x=>x.id!==id)}:old);setMonthData(old=>old?{...old,entries:old.entries.filter(x=>x.id!==id)}:old);setFeedback('Lançamento removido.');}
    catch{setFeedback('Não foi possível remover.');}finally{setBusy(false);}
  }
  async function update(b:Bet, values:Pick<Partial<Bet>,'tipKickoff'|'operationCoverage'>){
    if(!uid||busy||!current)return;
    setBusy(true);setFeedback('');
    try{await updateDoc(doc(db,'users',uid,'bets',b.id),values);markAllRowsDirty(uid);setData(old=>old?.key===key?{...old,bets:old.bets.map(x=>x.id===b.id?{...x,...values}:x),open:old.open.map(x=>x.id===b.id?{...x,...values}:x)}:old);setFeedback('Registro atualizado.');}
    catch{setFeedback('Não consegui atualizar o registro.');}finally{setBusy(false);}
  }
  async function resolve(update:ResolveUpdate){
    if(!uid||!resolving)return;
    const b=resolving, values=manualResolution(b,update);
    try{
      await updateDoc(doc(db,'users',uid,'bets',b.id),values);markAllRowsDirty(uid);
      setData(old=>old?.key===key?{...old,bets:old.bets.map(x=>x.id===b.id?{...x,...values}:x),open:old.open.map(x=>x.id===b.id?{...x,...values}:x)}:old);
      setFeedback(b.status==='pending'?'Aposta finalizada.':'Resultado corrigido.');setResolving(null);
    }catch{setFeedback('Não consegui salvar o resultado.');}
  }
  async function editEntry(event:FormEvent<HTMLFormElement>,x:OperationEntry){
    event.preventDefault();
    if(!uid||busy)return;
    const input=new FormData(event.currentTarget), title=String(input.get('title')??'').trim();
    const n=x.kind!=='note'?parseAdjustment(String(input.get('amount')??'')):null;
    if(!title||title.length>180||(x.kind!=='note'&&n===null)){setFeedback('Informe uma descrição e, para valores, um número diferente de zero (ex.: -7,00).');return;}
    setBusy(true);setFeedback('');
    try{
      const values={title,...(n!==null?{amountCents:n}:{})};
      await updateDoc(doc(db,'users',uid,'operationEntries',x.id),values);
      setData(old=>old?.key===key?{...old,entries:old.entries.map(e=>e.id===x.id?{...e,...values}:e)}:old);setMonthData(old=>old?{...old,entries:old.entries.map(e=>e.id===x.id?{...e,...values}:e)}:old);
      setEditing(null);setFeedback('Lançamento corrigido.');
    }catch{setFeedback('Não consegui corrigir o lançamento.');}finally{setBusy(false);}
  }
  const resolveButton=(b:Bet,largo='')=>{const aberta=b.status==='pending';return <Button type="button" className={(aberta?style.principal:style.comum)+' '+largo} disabled={busy} onClick={()=>setResolving(b)}>
    {aberta?<Check aria-hidden="true"/>:<Pencil aria-hidden="true"/>}{aberta?'Finalizar':'Corrigir'}
  </Button>;};
  const autoLine=(b:Bet)=>{const t=autoCheckText(b);return t?<p className="mt-1.5 text-sm leading-5 text-muted-foreground">{t}</p>:null;};
  const move=(d:string)=>{if(localDate(d)){setPicked(d);setFeedback('');}};
  if(authLoading)return <Carregando rotulo="Restaurando sessão…" linhas={3}/>;
  if(!uid)return <EstadoVazio titulo="Acesso restrito" acao={<Link href="/login" className="link-acao">Entrar para acessar a operação</Link>}/>;
  const noteForm = (kind:OperationEntry['kind']) => (
    <form onSubmit={ev=>void save(ev,kind)} className="mt-4 flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end">
      <label className="grid min-w-0 flex-1 gap-1.5 text-[15px] font-medium">
        {kind==='note'?'Nova conferência':'Descrição do ajuste'}
        <input required maxLength={180} autoComplete="off" name="title" className={style.input}/>
      </label>
      {kind==='adjustment'&&<label className="grid min-w-0 gap-1.5 text-[15px] font-medium sm:w-40">
        Valor em R$
        <input required name="amount" type="text" placeholder="-7,00" autoComplete="off" className={style.input}/>
      </label>}
      <Button className="min-h-11 px-5 text-[15px] font-semibold" disabled={busy||!current}>{kind==='note'?'Anotar':'Lançar ajuste'}</Button>
    </form>
  );
  const renderEntry=(x:OperationEntry)=>editing===x.id
    ?<li key={x.id} className="min-w-0 py-4">
      <form onSubmit={ev=>void editEntry(ev,x)} className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end">
        <label className="grid min-w-0 flex-1 gap-1.5 text-sm">
          Descrição
          <input required maxLength={180} autoComplete="off" name="title" defaultValue={x.title} className={style.input}/>
        </label>
        {x.kind!=='note'&&<label className="grid min-w-0 gap-1.5 text-sm sm:w-36">
          Valor em R$
          <input required name="amount" type="text" autoComplete="off" defaultValue={num.format((x.amountCents??0)/100)} className={style.input}/>
        </label>}
        <div className="flex flex-wrap gap-1">
          <Button className="min-h-11 px-5 font-semibold" disabled={busy}>Salvar</Button>
          <Button type="button" variant="ghost" className={style.comum} onClick={()=>setEditing(null)}>Cancelar</Button>
        </div>
      </form>
    </li>
    :<li key={x.id} className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 py-3 text-[15px]">
      <span className="mr-auto min-w-0 [overflow-wrap:anywhere]">{x.title}</span>
      {x.kind!=='note'&&<strong className={'numero font-semibold '+tone(x.amountCents??0)}>{signed(x.amountCents??0)}</strong>}
      <span className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="ghost" className={style.comum} disabled={busy} aria-label={'Corrigir '+x.title} onClick={()=>setEditing(x.id)}><Pencil aria-hidden="true"/>Corrigir</Button>
        <Button type="button" variant="ghost" className="min-h-11 gap-2 px-3 text-perda hover:bg-perda/15 hover:text-perda" disabled={busy} aria-label={'Remover '+x.title} onClick={()=>void remove(x.id)}><Trash2 aria-hidden="true"/>Remover</Button>
      </span>
    </li>;
  return <div className="pagina text-foreground">
    <Cabecalho
      titulo="Operação"
      descricao={
        <>
          <span className="sr-only">Controle diário. </span>
          <span className="inline-block first-letter:uppercase" aria-live="polite">
            {format(date,"EEEE, d 'de' MMMM",{locale:ptBR})}
          </span>
        </>
      }
      acoes={
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
          <Button size="icon" variant="ghost" className="size-11 shrink-0 border border-input text-foreground hover:bg-secondary" aria-label="Dia anterior" onClick={()=>move(shiftDay(day,-1))}>
            <ArrowLeft className="size-4" aria-hidden="true"/>
          </Button>
          <label className="flex min-w-0 items-center gap-2">
            <CalendarDays className="hidden size-4 shrink-0 text-muted-foreground sm:block" aria-hidden="true"/>
            <input aria-label="Data da operação" className="h-11 min-w-0 max-w-[10.5rem] rounded-lg border border-input bg-card px-2.5 text-base font-medium tabular-nums text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" type="date" value={day} onChange={e=>move(e.target.value)}/>
          </label>
          <Button size="icon" variant="ghost" className="size-11 shrink-0 border border-input text-foreground hover:bg-secondary" aria-label="Dia seguinte" onClick={()=>move(shiftDay(day,1))}>
            <ArrowRight className="size-4" aria-hidden="true"/>
          </Button>
          {day!==today&&<Button variant="ghost" className={style.comum} onClick={()=>setPicked(null)}>Hoje</Button>}
        </div>
      }
    />

    <div role="status" aria-live="polite" className={feedback?'rounded-xl border border-primary/40 bg-primary/10 px-4 py-3 text-[15px] leading-6':'sr-only'}>{feedback}</div>

    {error?.key===key?
      <EstadoErro titulo={error.text} descricao={<Button variant="ghost" className="min-h-10 px-0 text-foreground hover:bg-transparent hover:underline" onClick={()=>setRound(x=>x+1)}>Tentar de novo</Button>}/>:
      !current?<Carregando rotulo="Carregando o período…" linhas={3}/>:null}

    {current&&<>
      <section aria-label="Resumo da operação" className="superficie px-4 py-5 sm:px-6 sm:py-6 xl:px-8 xl:py-7">
        <dl className="grid min-w-0 items-center gap-5 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,2fr)] xl:gap-8">
          <div className="min-w-0">
            <dt className={style.muted}>Resultado do dia</dt>
            <dd className={'numero mt-2 text-[clamp(2rem,5vw,3.25rem)] font-semibold leading-[1.1] tracking-[-0.045em] '+tone(s.realized)}>
              {brl(s.realized)}
            </dd>
            <dd className={'mt-3 text-[15px] leading-6 '+(s.unverified?'text-aviso':'text-muted-foreground')}>
              {s.unverified?s.unverified+' com resultado a conferir':'Resultado realizado'}
            </dd>
          </div>

          <div className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-5 border-t pt-5 sm:grid-cols-3 sm:gap-x-6 xl:border-l xl:border-t-0 xl:pl-8 xl:pt-0">
            {([
              ['Previsto no dia',brl(s.projected),tone(s.projected),'Realizado + surebets com cobertura confirmada'],
              ['Lucro do mês',monthNow?brl(mn):'…',monthNow?tone(mn):'','Resultados confirmados no mês'],
              ['Apostas do dia',String(s.total),'',s.done+' concluídas · '+s.pending+' pendentes'],
            ]).map(([label,value,c,help])=>
              <div key={label} className="min-w-0 last:col-span-2 last:grid last:grid-cols-[1fr_auto] last:items-center last:gap-x-3 last:border-t last:pt-4 sm:last:col-span-1 sm:last:block sm:last:border-0 sm:last:pt-0">
                <dt className="text-sm font-medium leading-5 text-muted-foreground sm:text-[15px]">{label}</dt>
                <dd className={'numero mt-1 text-lg font-semibold leading-tight sm:text-xl 2xl:text-2xl '+c}>{value}</dd>
                <dd className="col-span-2 mt-1.5 text-sm leading-5 text-muted-foreground">{help}</dd>
              </div>
            )}
          </div>
        </dl>

        <details className="group mt-5 min-w-0 border-t pt-2">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-sm text-[15px] font-medium text-foreground [&::-webkit-details-marker]:hidden">
            Evolução e calendário
            <ChevronDown aria-hidden="true" className="size-4 shrink-0 transition-transform group-open:rotate-180"/>
          </summary>
          <div className="mt-4 grid min-w-0 gap-7 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <section className="min-w-0" aria-label="Gráfico diário">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold tracking-tight">Resultado por dia</h2>
                <div className="flex gap-1">
                  {(['month','week'] as const).map(x=>
                    <Button key={x} size="sm" variant={mode===x?'secondary':'ghost'} className="min-h-11 px-4" aria-pressed={mode===x} onClick={()=>setMode(x)}>
                      {x==='month'?'Mês':'7 dias'}
                    </Button>
                  )}
                </div>
              </div>
              <div className="my-5 grid min-w-0 grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                {[['Líquido',brl(total)],['Média/dia',brl(Math.round(total/Math.max(1,validDays.length)))],['Melhor dia',best==null?'—':brl(best)],['Dias positivos',String(validDays.filter(x=>x.n>0).length)]].map(([l,v])=>
                  <div key={l} className="min-w-0">
                    <p className="text-sm leading-5 text-muted-foreground">{l}</p>
                    <strong className="numero mt-1 block font-semibold">{v}</strong>
                  </div>
                )}
              </div>
              <div className="tabela-responsiva pb-2">
                <div className="grid h-40 auto-cols-fr grid-flow-col gap-px" style={{minWidth:mode==='week'?0:seriesPoints.length*16}}>
                  {seriesPoints.map(({d,n},i)=>
                    <button type="button" key={d} aria-current={d===day?'date':undefined} aria-label={d+' '+signed(n)} title={d+' '+signed(n)} onClick={()=>move(d)} className={'relative flex min-w-0 items-end justify-center rounded-sm px-px pb-0.5 text-xs tabular-nums text-muted-foreground hover:bg-muted focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring '+(d===day?'bg-accent text-primary':'')}>
                      <span aria-hidden="true" className="absolute inset-x-0 top-1/2 h-px bg-border"/>
                      <span aria-hidden="true" className={'absolute inset-x-[18%] rounded-sm '+(n<0?'top-1/2 bg-perda':n>0?'bottom-1/2 bg-ganho':'bottom-1/2 bg-border')} style={{height:n?Math.max(3,Math.abs(n)*36/max)+'%':'1px'}}/>
                      {mode==='week'||i===0||(i+1)%5===0?Number(d.slice(-2)):''}
                    </button>
                  )}
                </div>
              </div>
            </section>

            <section className="min-w-0 xl:border-l xl:pl-6" aria-label="Calendário da operação">
              <h2 className="text-base font-semibold first-letter:uppercase">{format(date,"MMMM 'de' yyyy",{locale:ptBR})}</h2>
              <div className="mt-4 grid grid-cols-7 gap-y-1 text-center sm:gap-1">
                {['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'].map(x=><span key={x} className="pb-1 text-[13px] text-muted-foreground">{x}</span>)}
                {Array.from({length:startOfMonth(date).getDay()},(_,i)=><span key={'gap'+i} aria-hidden="true"/>)}
                {days.map(d=>{const n=sum(d).realized;return <button key={d} type="button" aria-current={d===day?'date':undefined} aria-label={d+(d===today?' hoje':'')+' '+signed(n)} title={signed(n)} onClick={()=>move(d)} className={'relative min-h-12 min-w-0 rounded-lg text-[15px] font-medium tabular-nums hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring '+(d===day?'ring-2 ring-inset ring-primary ':'')+(n>0?'bg-ganho/15 text-ganho':n<0?'bg-perda/15 text-perda':'text-muted-foreground')}>
                  <span className="block leading-tight">{Number(d.slice(-2))}</span>
                  {n!==0&&<span className="block whitespace-nowrap text-[11px] font-semibold leading-tight tracking-tight" aria-hidden="true">{shortSigned(n/100)}</span>}
                  {d===today&&<span className="absolute right-1 top-1 size-1.5 rounded-full bg-primary" aria-hidden="true"/>}
                </button>;})}
              </div>
            </section>
          </div>
        </details>
      </section>
    </>}

    {day===today&&<WrongGameReview/>}
    {day===today&&<LiveBoard/>}

    {current&&<>
      <Secao
        titulo={<span id="op-sures">Surebets</span>}
        acoes={
          <Link href="/dashboard/add-bet" className={"inline-flex items-center rounded-md "+style.comum}>
            <Plus aria-hidden="true" className="size-4"/>
            Registrar aposta já feita
          </Link>
        }
        conteudoClassName="min-w-0"
      >
        {!bets.some(b=>b.type!=='single')&&!entries.some(x=>x.kind==='simple_surebet')&&
          <EstadoVazio titulo="Nenhuma surebet neste dia." className="min-h-0 items-start px-0 py-4 text-left"/>
        }

        <div className="grid min-w-0 gap-3 sm:gap-4">
          {pendentesPrimeiro(bets).filter(b=>b.type!=='single').map(b=>{
            const net=betNet(b), cover=confirmedCover(b), possible=coverCandidate(b);
            return <article key={b.id} className="superficie min-w-0 p-4 sm:p-5">
              <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
                <div className="min-w-0 flex-1">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <Situacao status={b.status}/>
                    <span className="text-sm text-muted-foreground">{b.type==='pa_surebet'?'P.A. Surebet':'Surebet'}</span>
                  </div>
                  <h3 className="text-[17px] font-semibold leading-6 tracking-tight sm:text-lg">
                    <EventWithBadges event={b.event} marks={marks}/>
                  </h3>
                  {autoLine(b)}
                </div>
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-5 gap-y-3 sm:shrink-0 sm:justify-end">
                  <div className="min-w-0 sm:text-right">
                    {b.status==='pending'?cover?<>
                      <p className="text-sm text-muted-foreground">Confirmado{cover.pct!=null&&' · '+num.format(cover.pct)+'%'}</p>
                      <p className={'numero text-xl font-semibold leading-7 '+tone(cover.net)}>{signed(cover.net)}</p></>:
                      <p className="text-[15px] font-medium text-aviso">Cobertura a conferir</p>:
                      net===null?<p className="text-[15px] font-medium text-aviso">Resultado a conferir</p>:<>
                      <p className="text-sm text-muted-foreground">Realizado</p>
                      <p className={'numero text-xl font-semibold leading-7 '+tone(net)}>{signed(net)}</p></>}
                  </div>
                  {resolveButton(b)}
                </div>
              </div>

              {!!b.subBets?.length&&<ul className="mt-4 grid min-w-0 gap-2.5 sm:grid-cols-2 2xl:grid-cols-3">
                {b.subBets.map((leg,i)=>{
                  const recorded=b.houseReturns?.[i], status=b.status==='pending'?'Pendente':b.status==='void'?'Devolvida':b.status==='cashed_out'?'Cashout':recorded==null?'Sem confirmação':recorded>0?'Bateu':'Não bateu';
                  const lay=recordedLayAmounts(leg.odds,leg.lay);
                  return <li key={leg.id??i} className={'min-w-0 rounded-lg border-l-[3px] bg-muted px-3.5 py-3 '+(status==='Bateu'?'border-ganho':status==='Não bateu'?'border-perda/60':'border-input')}>
                    <div className="flex min-w-0 items-start justify-between gap-3">
                      <p className="min-w-0 text-[15px] font-semibold leading-6 [overflow-wrap:anywhere]">{leg.bookmaker}</p>
                      <p className="numero shrink-0 text-[15px] font-semibold leading-6">{num.format(leg.odds)}</p>
                    </div>
                    <p className="text-sm leading-5 text-muted-foreground [overflow-wrap:anywhere]">{leg.betType}</p>
                    <p className="mt-2 text-sm leading-6 tabular-nums">
                      <span className="text-muted-foreground">{lay?'Responsabilidade':'Stake'}</span> {brl(moneyCents(lay?.liabilityBrl??leg.stake))}
                    </p>
                    <p className="text-sm leading-6 tabular-nums">
                      {recorded!=null?<><span className="text-muted-foreground">Crédito</span> {brl(moneyCents(recorded))}</>:b.status==='pending'&&!needsLayConfirmation(leg)?<><span className="text-muted-foreground">Retorno possível</span> {brl(moneyCents(winningLegReturn(leg)))}</>:null}
                      {b.status!=='pending'&&<>
                        {recorded!=null&&' · '}
                        <span className={status==='Bateu'?'font-semibold text-ganho':'text-muted-foreground'}>{status}</span>
                      </>}
                    </p>
                  </li>;
                })}
              </ul>}

              {possible&&<div className="mt-3">
                <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-input px-3.5 py-2.5 text-[15px] leading-6">
                  <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-primary" checked={!!cover} disabled={busy} onChange={ev=>void update(b,{operationCoverage:ev.target.checked?possible.signature:null})}/>
                  <span>Conferi que os lados cobrem todos os desfechos, com um vencedor por vez.</span>
                </label>
              </div>}
              {!possible&&b.status==='pending'&&<p className="mt-3 text-sm leading-6 text-aviso">Sem cobertura confirmável neste cenário; não entra no previsto.</p>}
            </article>;
          })}
        </div>

        <ul className="min-w-0 divide-y divide-border/70">{entries.filter(x=>x.kind==='simple_surebet').map(renderEntry)}</ul>

        <details className="group mt-3 min-w-0">
          <summary className="flex min-h-11 w-fit max-w-full cursor-pointer list-none items-center gap-2 rounded-lg border border-input px-3.5 py-2 text-[15px] font-medium hover:bg-secondary [&::-webkit-details-marker]:hidden">
            <ChevronDown className="size-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true"/>
            Lançar uma surebet simples só pelo resultado
          </summary>
          <form onSubmit={ev=>void save(ev,'simple_surebet')} className="mt-3 flex min-w-0 flex-wrap items-end gap-3">
            <label className="grid min-w-0 gap-1.5 text-[15px] font-medium">
              Resultado líquido em R$
              <input required name="amount" type="text" placeholder="4,50" autoComplete="off" className={style.input}/>
            </label>
            <Button className="min-h-11 px-5 font-semibold" disabled={busy}>Salvar resultado</Button>
          </form>
          <p className={'mt-2 '+style.muted}>Só para uma operação já liquidada e que ainda não está no histórico.</p>
        </details>
      </Secao>

      <Secao
        titulo={<span id="op-tips">Tips e apostas simples</span>}
        descricao="Apostas simples já registradas. LIVE segue o horário informado em Brasília, sem consultar o placar."
      >
        {!bets.some(b=>b.type==='single')?
          <EstadoVazio titulo="Nenhuma tip neste dia." className="min-h-0 items-start px-0 py-4 text-left"/>:
          <div className="min-w-0 xl:rounded-xl xl:border xl:bg-card">
            <div aria-hidden="true" className="hidden xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1.2fr)_minmax(0,.85fr)_minmax(0,.9fr)_minmax(0,1.5fr)] gap-x-5 border-b px-5 py-3.5 text-sm font-medium text-muted-foreground xl:grid">
              {['Jogo','Mercado / odd','Casa','Stake / resultado','Status / horário'].map(x=><span key={x}>{x}</span>)}
            </div>
            <ul className="grid min-w-0 gap-3 xl:block xl:divide-y">
              {pendentesPrimeiro(bets).filter(b=>b.type==='single').map(b=>{
                const n=betNet(b), pot=Number(b.odds)>1?moneyCents(Number(b.stake??0)*(Number(b.odds)-1)):null;
                return <li key={b.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-2.5 rounded-xl border bg-card p-4 text-[15px] leading-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1.2fr)_minmax(0,.85fr)_minmax(0,.9fr)_minmax(0,1.5fr)] xl:items-center xl:gap-x-5 xl:rounded-none xl:border-x-0 xl:border-b-0 xl:bg-transparent xl:px-5 xl:first:border-t-0">
                  <div className="col-span-2 min-w-0 xl:col-span-1">
                    <h3 className="text-base font-semibold leading-6">
                      <EventWithBadges event={b.event} marks={marks}/>
                    </h3>
                    {autoLine(b)}
                  </div>

                  <div className="min-w-0 [overflow-wrap:anywhere]">
                    <span className="sr-only">Mercado / odd: </span>
                    {b.betType??'—'}<PlayerPickBadge bet={b} marks={marks}/>
                    {b.odds!=null&&<div className="text-sm leading-6 tabular-nums text-muted-foreground">Odd {num.format(b.odds)}</div>}
                  </div>

                  <div className="col-start-1 row-start-3 min-w-0 text-muted-foreground [overflow-wrap:anywhere] xl:col-auto xl:row-auto xl:text-foreground">
                    <span className="sr-only">Casa: </span>
                    {b.bookmaker??'—'}
                  </div>

                  <div className="numero col-start-2 row-start-2 min-w-0 max-w-[42vw] text-right xl:col-auto xl:row-auto xl:max-w-none xl:text-left">
                    <span className="sr-only">Stake / resultado: </span>
                    {brl(moneyCents(b.stake))}
                    <div className={'font-semibold leading-6 '+(b.status==='pending'||n==null?'text-sm font-normal text-muted-foreground':tone(n))}>
                      {b.status==='pending'?(pot==null?'—':'pot. '+signed(pot)):b.status==='void'?'Devolvida':n==null?'A conferir':signed(n)}
                    </div>
                  </div>

                  <div className="col-span-2 min-w-0 xl:col-span-1">
                    <span className="sr-only">Status / horário: </span>
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t pt-3 xl:border-0 xl:pt-0">
                      <span className="flex items-center gap-2">
                        <Situacao status={b.status}/>
                        {liveByTime(b,now)&&<span className="whitespace-nowrap text-sm font-semibold text-perda">● LIVE</span>}
                      </span>
                      {resolveButton(b)}
                    </div>
                    {b.status==='pending'&&<details className="group mt-1 min-w-0">
                      <summary className="flex min-h-11 w-fit max-w-full cursor-pointer list-none items-center gap-2 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
                        <Clock3 aria-hidden="true" className="size-4 shrink-0"/>
                        <span className="min-w-0 tabular-nums [overflow-wrap:anywhere]">
                          {b.tipKickoff?'Jogo '+b.tipKickoff.replace(/^\d{4}-(\d\d)-(\d\d)T/,'$2/$1 às '):'Informar horário'}
                        </span>
                        <ChevronDown aria-hidden="true" className="size-4 shrink-0 transition-transform group-open:rotate-180"/>
                      </summary>
                      <form key={b.tipKickoff??'none'} className="mt-1 flex min-w-0 flex-wrap items-center gap-2 pb-2" onSubmit={ev=>{ev.preventDefault();const value=String(new FormData(ev.currentTarget).get('kickoff')??'');if(value&&(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)||!localDate(value.slice(0,10)))){setFeedback('Informe uma data e hora válidas.');return;}void update(b,{tipKickoff:value||null});}}>
                        <input aria-label={'Horário de Brasília para '+b.event} className={style.input} name="kickoff" type="datetime-local" defaultValue={b.tipKickoff??''}/>
                        <span className="text-sm text-muted-foreground">Horário de Brasília</span>
                        <Button className="min-h-11 px-5 font-semibold" disabled={busy}>Salvar</Button>
                      </form>
                    </details>}
                  </div>
                </li>;
              })}
            </ul>
          </div>}
      </Secao>

      {open.length>0&&<Secao
        titulo={<span id="op-open">Em aberto de outros dias</span>}
        descricao={<>Pendentes dos últimos {OPEN_DAYS} dias.</>}
      >
        <ul className="superficie min-w-0 divide-y px-4 sm:px-5">
          {open.map(b=><li key={b.id} className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-3 py-4">
            <div className="mr-auto min-w-0 flex-1 basis-40">
              <h3 className="text-base font-semibold leading-6"><EventWithBadges event={b.event} marks={marks}/></h3>
              <p className="mt-0.5 text-sm leading-6 tabular-nums text-muted-foreground">
                {format(b.date,"dd/MM")} · {b.betType??(b.type==='single'?'Simples':'Surebet')}<PlayerPickBadge bet={b} marks={marks}/> · {brl(moneyCents(calcBetStake(b)))}
              </p>
              {autoLine(b)}
            </div>
            {liveByTime(b,now)&&<span className="whitespace-nowrap text-sm font-semibold text-perda">● LIVE</span>}
            {resolveButton(b)}
          </li>)}
        </ul>
      </Secao>}
    </>}

    <PropsPanel uid={uid} day={day} today={today} marks={marks}/>

    {current&&<>
      <div className="superficie min-w-0 divide-y px-4 sm:px-5">
        <details open className="group min-w-0 py-2">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-sm [&::-webkit-details-marker]:hidden">
            <h2 id="op-ajustes" className="text-[17px] font-semibold tracking-tight">Cashouts e ajustes avulsos</h2>
            <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"/>
          </summary>
          <section aria-labelledby="op-ajustes" className="min-w-0 pb-5">
            <p className={style.muted}>Cashouts já registrados na aposta entram uma vez. Use ajuste avulso só para valores que ainda não estão no histórico.</p>
            <ul className="mt-2 min-w-0 divide-y divide-border/70">
              {bets.filter(x=>x.status==='cashed_out').map(b=><li key={b.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3 text-[15px]">
                <span className="mr-auto min-w-0 [overflow-wrap:anywhere]">{b.event}</span>
                <strong className={'numero font-semibold '+tone(betNet(b)??0)}>{betNet(b)==null?'A conferir':signed(betNet(b)!)}</strong>
                {resolveButton(b)}
              </li>)}
              {entries.filter(x=>x.kind==='adjustment').map(renderEntry)}
            </ul>
            {noteForm('adjustment')}
          </section>
        </details>

        <details className="group min-w-0 py-2" onToggle={e=>setHousesOpen(e.currentTarget.open)}>
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-sm text-[17px] font-semibold tracking-tight [&::-webkit-details-marker]:hidden">
            Casas e banca atual
            <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"/>
          </summary>
          <div className="min-w-0 pb-5">
            <p className={style.muted}>Saldos atuais dos registros acompanhados pelo BetWise, não o saldo do dia selecionado nem uma conexão com as casas.</p>
            {houseError===uid?<EstadoErro titulo="Não foi possível carregar os saldos." className="mt-4"/>:
              !currentBalances?<p role="status" className={'mt-4 '+style.muted}>Carregando saldos…</p>:<>
              <p className="numero mt-5 text-lg font-semibold">Banca total: {brl(currentBalances.reduce((n,x)=>n+x.free+x.open,0))}</p>
              {!currentBalances.length?<p className={'mt-3 '+style.muted}>Nenhuma casa cadastrada.</p>:
                <ul className="mt-3 min-w-0 divide-y divide-border/70">
                  {currentBalances.map(x=><li key={x.id} className="grid min-w-0 items-center gap-3 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                    <h3 className="text-[15px] font-medium">{x.name}</h3>
                    <dl className="grid min-w-0 grid-cols-3 gap-x-3 text-sm tabular-nums sm:text-[15px]">
                      <div className="min-w-0">
                        <dt className="text-sm text-muted-foreground">Livre</dt>
                        <dd className="numero mt-1">{brl(x.free)}</dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-sm text-muted-foreground">Em aberto</dt>
                        <dd className="numero mt-1">{brl(x.open)}</dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-sm text-muted-foreground">Banca</dt>
                        <dd className="numero mt-1 font-semibold">{brl(x.free+x.open)}</dd>
                      </div>
                    </dl>
                  </li>)}
                </ul>}
            </>}
          </div>
        </details>

        <section aria-labelledby="op-confs" className="min-w-0 py-5">
          <h2 id="op-confs" className="text-[17px] font-semibold tracking-tight">Conferências</h2>
          {s.unverified>0&&<p className="mt-2 text-[15px] leading-6 text-aviso">{s.unverified} aposta(s) concluída(s) sem valor final confirmado. Confira em Minhas apostas.</p>}
          {!entries.some(x=>x.kind==='note')&&<p className={'mt-2 '+style.muted}>Nenhuma observação neste dia.</p>}
          <ul className="min-w-0 divide-y divide-border/70">{entries.filter(x=>x.kind==='note').map(renderEntry)}</ul>
          {noteForm('note')}
        </section>
      </div>
    </>}

    {resolving&&<QuickResolveDialog bet={resolving} onOpenChange={open=>{if(!open)setResolving(null);}} onConfirm={resolve}/>}
  </div>;
}
