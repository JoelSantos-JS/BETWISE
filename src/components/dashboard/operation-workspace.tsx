'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { LiveBoard } from '@/components/results/live-board';
import { WrongGameReview } from '@/components/results/wrong-game-review';
import { PropsPanel } from '@/components/props/props-panel';
import Link from 'next/link';
import { addDays, eachDayOfInterval, endOfMonth, format, startOfMonth } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { addDoc, collection, deleteDoc, doc, getDocs, query, updateDoc, where } from 'firebase/firestore';
import { ArrowLeft, ArrowRight, CalendarDays } from 'lucide-react';
import { Button } from '@/components/ui/button';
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
import { autoCheckText } from '@/lib/results/auto-check';
import { BETS_CHANGED_EVENT } from '@/lib/results/settings';
import { betNet, brl, confirmedCover, coverCandidate, dayKey, liveByTime, moneyCents, operationSummary, operationWindow, parseAdjustment, shiftDay, type OperationEntry } from '@/lib/operation-day';

type Dataset = {owner: string; key: string; bets: Bet[]; spins: FreeSpin[]; entries: OperationEntry[]; open: Bet[]};
type MonthData = {key: string; bets: Bet[]; spins: FreeSpin[]; entries: OperationEntry[]};
const OPEN_DAYS = 7;
type Balance = {owner: string; rows: {id: string; name: string; free: number; open: number}[]};
const statuses = {pending:'Pendente',won:'Green',lost:'Red',void:'Devolvida',cashed_out:'Cashout'};
const style = {
 panel:'rounded-2xl border bg-card p-4 text-card-foreground sm:p-5',
 input:'w-full min-w-0 rounded-lg border border-input bg-background px-2.5 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
 muted:'text-sm text-muted-foreground',
};
const tone = (n: number) => n>0?'text-emerald-300':n<0?'text-rose-300':'text-muted-foreground';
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

  useEffect(()=>{const id=window.setInterval(()=>setNow(new Date()),15_000);return ()=>window.clearInterval(id);},[]);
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
  function sum(d:string){const b=buckets.get(d);return operationSummary(b?.bets??[],b?.spins??[],b?.entries??[]);}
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
  const resolveButton=(b:Bet)=><Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>setResolving(b)}>{b.status==='pending'?'Finalizar':'Corrigir'}</Button>;
  const autoLine=(b:Bet)=>{const t=autoCheckText(b);return t?<p className="mt-1 text-xs text-muted-foreground">{t}</p>:null;};
  const move=(d:string)=>{if(localDate(d)){setPicked(d);setFeedback('');}};
  if(authLoading)return <p role="status" className={style.muted}>Restaurando sessão…</p>;
  if(!uid)return <p><Link href="/login" className="underline">Entrar para acessar a operação</Link></p>;
  const noteForm = (kind:OperationEntry['kind']) => (
    <form onSubmit={ev=>void save(ev,kind)} className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
      <label className="flex-1 text-sm">{kind==='note'?'Nova conferência':'Descrição do ajuste'}<input required maxLength={180} autoComplete="off" name="title" className={style.input}/></label>
      {kind==='adjustment'&&<label className="text-sm sm:w-36">Valor em R$<input required name="amount" type="text" placeholder="-7,00" autoComplete="off" className={style.input}/></label>}
      <Button disabled={busy||!current}>{kind==='note'?'Anotar':'Lançar ajuste'}</Button>
    </form>
  );
  const renderEntry=(x:OperationEntry)=>editing===x.id
    ?<li key={x.id} className="border-t border-border py-2"><form onSubmit={ev=>void editEntry(ev,x)} className="flex flex-col gap-2 sm:flex-row sm:items-end">
      <label className="flex-1 text-sm">Descrição<input required maxLength={180} autoComplete="off" name="title" defaultValue={x.title} className={style.input}/></label>
      {x.kind!=='note'&&<label className="text-sm sm:w-36">Valor em R$<input required name="amount" type="text" autoComplete="off" defaultValue={num.format((x.amountCents??0)/100)} className={style.input}/></label>}
      <div className="flex gap-1"><Button size="sm" disabled={busy}>Salvar</Button><Button type="button" size="sm" variant="ghost" onClick={()=>setEditing(null)}>Cancelar</Button></div>
    </form></li>
    :<li key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border py-2"><span className="mr-auto break-all">{x.title}</span>{x.kind!=='note'&&<strong className={tone(x.amountCents??0)}>{signed(x.amountCents??0)}</strong>}<span className="flex gap-1"><Button type="button" variant="ghost" size="sm" disabled={busy} aria-label={'Corrigir '+x.title} onClick={()=>setEditing(x.id)}>Corrigir</Button><Button type="button" variant="ghost" size="sm" disabled={busy} aria-label={'Remover '+x.title} onClick={()=>void remove(x.id)}>Remover</Button></span></li>;
  return <div className="space-y-5 text-foreground">
    <header className="flex flex-wrap items-center justify-between gap-3 betwise-hero rounded-2xl border p-3">
      <div><p className="betwise-eyebrow">Controle diário</p><h1 className="text-2xl font-bold">Operação</h1></div>
      <div className="flex flex-wrap items-center gap-1">
        <Button size="icon" variant="outline" aria-label="Dia anterior" onClick={()=>move(shiftDay(day,-1))}><ArrowLeft className="size-4"/></Button>
        <label className="flex items-center gap-2"><CalendarDays className="hidden size-4 text-primary sm:block"/><input aria-label="Data da operação" className={style.input} type="date" value={day} onChange={e=>move(e.target.value)}/></label>
        <Button size="icon" variant="outline" aria-label="Dia seguinte" onClick={()=>move(shiftDay(day,1))}><ArrowRight className="size-4"/></Button>
        {day!==today&&<Button variant="ghost" onClick={()=>setPicked(null)}>Hoje</Button>}
      </div>
    </header>
    <p className="capitalize text-sm text-muted-foreground" aria-live="polite">{format(date,"EEEE, d 'de' MMMM",{locale:ptBR})}</p>
    <div role="status" aria-live="polite" className={feedback?'rounded-xl border border-primary/30 p-2 text-sm':'sr-only'}>{feedback}</div>
    {day===today&&<WrongGameReview/>}
    {day===today&&<LiveBoard/>}
    <PropsPanel uid={uid} day={day} today={today} marks={marks}/>
    {error?.key===key?<div role="alert" className={style.panel}>{error.text} <Button variant="outline" onClick={()=>setRound(x=>x+1)}>Tentar de novo</Button></div>:!current?<p role="status" className={style.muted}>Carregando o período…</p>:null}
    {current&&<>
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      {([
        ['Lucro do mês',monthNow?brl(mn):'…',monthNow?tone(mn):'','Resultados confirmados no mês'],
        ['Previsto no dia',brl(s.projected),tone(s.projected),'Realizado + surebets com cobertura confirmada'],
        ['Apostas do dia',String(s.total),'',s.done+' concluídas · '+s.pending+' pendentes'],
        ['Resultado do dia',brl(s.realized),tone(s.realized),s.unverified?s.unverified+' com resultado a conferir':'Resultado realizado'],
      ]).map(([label,value,c,help])=><div key={label} className={style.panel}><div className={style.muted}>{label}</div><div className={'break-words text-lg font-bold tabular-nums sm:text-2xl '+c}>{value}</div><div className="mt-1 text-xs text-muted-foreground">{help}</div></div>)}
    </div>
    <details className={style.panel}>
      <summary className="cursor-pointer font-semibold">Evolução e calendário</summary>
      <div className="mt-4 grid min-w-0 gap-6 lg:grid-cols-[1.35fr_1fr]">
        <section className="min-w-0" aria-label="Gráfico diário">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Resultado por dia</h2><div className="flex gap-1">{(['month','week'] as const).map(x=><Button key={x} size="sm" variant={mode===x?'default':'outline'} aria-pressed={mode===x} onClick={()=>setMode(x)}>{x==='month'?'Mês':'7 dias'}</Button>)}</div></div>
          <div className="my-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">{[['Líquido',brl(total)],['Média/dia',brl(Math.round(total/Math.max(1,validDays.length)))],['Melhor dia',best==null?'—':brl(best)],['Dias positivos',String(validDays.filter(x=>x.n>0).length)]].map(([l,v])=><div key={l}><p className="text-muted-foreground">{l}</p><strong className="tabular-nums">{v}</strong></div>)}</div>
          <div className="overflow-x-auto pb-1">
            <div className="grid h-24 auto-cols-fr grid-flow-col gap-px" style={{minWidth:mode==='week'?0:seriesPoints.length*16}}>
              {seriesPoints.map(({d,n},i)=><button type="button" key={d} aria-current={d===day?'date':undefined} aria-label={d+' '+signed(n)} title={d+' '+signed(n)} onClick={()=>move(d)} className={'relative flex min-w-0 items-end justify-center rounded-sm border-b px-px text-[10px] text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring hover:bg-primary/10 '+(d===day?'bg-primary/15':'')}><span aria-hidden="true" className="absolute left-0 right-0 top-1/2 h-px bg-border"/><span aria-hidden="true" className={'absolute inset-x-0.5 rounded-sm '+(n<0?'top-1/2 bg-rose-400':n>0?'bottom-1/2 bg-emerald-400':'bottom-1/2 bg-border')} style={{height:n?Math.max(3,Math.abs(n)*36/max)+'%':'1px'}}/>{mode==='week'||i===0||(i+1)%5===0?Number(d.slice(-2)):''}</button>)}
            </div>
          </div>
        </section>
        <section className="min-w-0" aria-label="Calendário da operação">
          <h2 className="font-semibold capitalize">{format(date,"MMMM 'de' yyyy",{locale:ptBR})}</h2>
          <div className="mt-2 grid grid-cols-7 gap-1 text-center">
            {['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'].map(x=><span key={x} className="text-xs text-muted-foreground">{x}</span>)}
            {Array.from({length:startOfMonth(date).getDay()},(_,i)=><span key={'gap'+i} aria-hidden="true"/>)}
            {days.map(d=>{const n=sum(d).realized;return <button key={d} type="button" aria-current={d===day?'date':undefined} aria-label={d+(d===today?' hoje':'')+' '+signed(n)} title={signed(n)} onClick={()=>move(d)} className={'min-h-10 rounded-lg border text-sm tabular-nums hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring '+(d===day?'border-primary ':'border-border ')+(n>0?'bg-emerald-950/70 text-emerald-300':n<0?'bg-rose-950/70 text-rose-300':'bg-muted/40')}>{Number(d.slice(-2))}{d===today&&<span className="mx-auto block size-1 rounded-full bg-primary" aria-hidden="true"/>}</button>;})}
          </div>
        </section>
      </div>
    </details>
    <section aria-labelledby="op-sures" className={style.panel}>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="op-sures" className="text-lg font-semibold">Surebets</h2><Link href="/dashboard/add-bet" className="text-sm text-primary underline">Registrar aposta já feita</Link></div>
      {!bets.some(b=>b.type!=='single')&&!entries.some(x=>x.kind==='simple_surebet')&&<p className={style.muted}>Nenhuma surebet neste dia.</p>}
      {bets.filter(b=>b.type!=='single').map(b=>{
        const net=betNet(b), cover=confirmedCover(b), possible=coverCandidate(b);
        return <article key={b.id} className="mt-3 rounded-xl border border-border bg-background/50 p-3">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-semibold"><EventWithBadges event={b.event} marks={marks}/></h3><p className={style.muted}>{b.type==='pa_surebet'?'P.A. Surebet':'Surebet'} · {statuses[b.status]}</p></div>
          <div className="flex flex-col items-end gap-1 text-right text-sm font-semibold">{b.status==='pending'?cover?<span className={tone(cover.net)}>Confirmado: {signed(cover.net)}{cover.pct!=null&&' · '+num.format(cover.pct)+'%'}</span>:<span className="text-amber-200">Cobertura a conferir</span>:net===null?<span className="text-amber-200">Resultado a conferir</span>:<span className={tone(net)}>Realizado: {signed(net)}</span>}{resolveButton(b)}</div></div>
          {autoLine(b)}
          {!!b.subBets?.length&&<ul className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{b.subBets.map((leg,i)=>{
            const recorded=b.houseReturns?.[i], status=b.status==='pending'?'Pendente':b.status==='void'?'Devolvida':b.status==='cashed_out'?'Cashout':recorded==null?'Sem confirmação':recorded>0?'Bateu':'Não bateu';
            const lay=recordedLayAmounts(leg.odds,leg.lay);
            return <li key={leg.id??i} className="rounded-lg border border-border bg-muted/30 p-2 text-sm"><p className="font-medium">{leg.bookmaker} · {leg.betType}</p><p className={style.muted}>Odd {num.format(leg.odds)} · {lay?'Responsabilidade':'Stake'} {brl(moneyCents(lay?.liabilityBrl??leg.stake))}</p><p className={style.muted}>{recorded!=null?'Crédito '+brl(moneyCents(recorded)):b.status==='pending'&&!needsLayConfirmation(leg)?'Retorno possível '+brl(moneyCents(winningLegReturn(leg))):''} · {status}</p></li>;
          })}</ul>}
          {possible&&<div className="mt-3"><label className="flex items-start gap-2 text-sm text-muted-foreground"><input type="checkbox" className="mt-1" checked={!!cover} disabled={busy} onChange={ev=>void update(b,{operationCoverage:ev.target.checked?possible.signature:null})}/><span>Conferi que os lados cobrem todos os desfechos, com um vencedor por vez.</span></label></div>}
          {!possible&&b.status==='pending'&&<p className="mt-2 text-xs text-amber-200">Sem cobertura confirmável neste cenário; não entra no previsto.</p>}
        </article>;
      })}
      <ul className="mt-2">{entries.filter(x=>x.kind==='simple_surebet').map(renderEntry)}</ul>
      <details className="mt-3 border-t border-border pt-2"><summary className="cursor-pointer text-sm font-semibold text-primary">Lançar uma surebet simples só pelo resultado</summary>
      <form onSubmit={ev=>void save(ev,'simple_surebet')} className="mt-3 flex flex-wrap items-end gap-2">
        <label className="text-sm">Resultado líquido em R$<input required name="amount" type="text" placeholder="4,50" autoComplete="off" className={style.input}/></label>
        <Button disabled={busy}>Salvar resultado</Button>
      </form>
      <p className={'mt-2 '+style.muted}>Só para uma operação já liquidada e que ainda não está no histórico.</p></details>
    </section>
    <section aria-labelledby="op-tips" className={style.panel}>
      <h2 id="op-tips" className="text-lg font-semibold">Tips e apostas simples</h2>
      <p className={style.muted}>Apostas simples já registradas. LIVE segue o horário informado em Brasília, sem consultar o placar.</p>
      {!bets.some(b=>b.type==='single')?<p className={'mt-2 '+style.muted}>Nenhuma tip neste dia.</p>:<div className="mt-3 overflow-x-auto"><table className="w-full min-w-[610px] border-collapse text-left text-sm"><thead><tr className="text-muted-foreground">{['Jogo','Mercado / odd','Casa','Stake / resultado','Status / horário'].map(x=><th key={x} scope="col" className="px-2 py-1 font-medium">{x}</th>)}</tr></thead><tbody>{bets.filter(b=>b.type==='single').map(b=>{
        const n=betNet(b), pot=Number(b.odds)>1?moneyCents(Number(b.stake??0)*(Number(b.odds)-1)):null;
        return <tr key={b.id} className="border-t border-border align-top">
          <td className="p-2 font-medium"><EventWithBadges event={b.event} marks={marks}/>{autoLine(b)}</td><td className="p-2">{b.betType??'—'}<PlayerPickBadge bet={b} marks={marks}/>{b.odds!=null&&<div className={style.muted}>Odd {num.format(b.odds)}</div>}</td><td className="p-2">{b.bookmaker??'—'}</td><td className="p-2 tabular-nums">{brl(moneyCents(b.stake))}<div className={b.status==='pending'||n==null?'text-muted-foreground':tone(n)}>{b.status==='pending'?(pot==null?'—':'pot. '+signed(pot)):b.status==='void'?'Devolvida':n==null?'A conferir':signed(n)}</div></td>
          <td className="p-2"><span className="flex flex-wrap items-center gap-2"><span>{statuses[b.status]}</span>{resolveButton(b)}</span>{liveByTime(b,now)&&<span className="ml-2 whitespace-nowrap font-semibold text-rose-300 motion-safe:animate-pulse">● LIVE</span>}
          {b.status==='pending'&&<form key={b.tipKickoff??'none'} className="mt-1 flex items-center gap-1" onSubmit={ev=>{ev.preventDefault();const value=String(new FormData(ev.currentTarget).get('kickoff')??'');if(value&&(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)||!localDate(value.slice(0,10)))){setFeedback('Informe uma data e hora válidas.');return;}void update(b,{tipKickoff:value||null});}}>
            <input aria-label={'Horário de Brasília para '+b.event} className={style.input} name="kickoff" type="datetime-local" defaultValue={b.tipKickoff??''}/><Button size="sm" variant="outline" disabled={busy}>Salvar</Button>
          </form>}</td>
        </tr>;
      })}</tbody></table></div>}
    </section>
    {open.length>0&&<section aria-labelledby="op-open" className={style.panel}>
      <h2 id="op-open" className="text-lg font-semibold">Em aberto de outros dias</h2>
      <p className={style.muted}>Pendentes dos últimos {OPEN_DAYS} dias.</p>
      <ul className="mt-2">{open.map(b=><li key={b.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border py-2"><span className="mr-auto"><span className="font-medium"><EventWithBadges event={b.event} marks={marks}/></span><span className={'block '+style.muted}>{format(b.date,"dd/MM")} · {b.betType??(b.type==='single'?'Simples':'Surebet')}<PlayerPickBadge bet={b} marks={marks}/> · {brl(moneyCents(b.stake))}</span>{autoLine(b)}</span>{liveByTime(b,now)&&<span className="whitespace-nowrap font-semibold text-rose-300 motion-safe:animate-pulse">● LIVE</span>}{resolveButton(b)}</li>)}</ul>
    </section>}
    <section aria-labelledby="op-ajustes" className={style.panel}>
      <h2 id="op-ajustes" className="text-lg font-semibold">Cashouts e ajustes avulsos</h2>
      <p className={style.muted}>Cashouts já registrados na aposta entram uma vez. Use ajuste avulso só para valores que ainda não estão no histórico.</p>
      <ul className="mt-2">{bets.filter(x=>x.status==='cashed_out').map(b=><li key={b.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-2"><span className="mr-auto">{b.event}</span><strong className={tone(betNet(b)??0)}>{betNet(b)==null?'A conferir':signed(betNet(b)!)}</strong>{resolveButton(b)}</li>)}{entries.filter(x=>x.kind==='adjustment').map(renderEntry)}</ul>
      {noteForm('adjustment')}
    </section>
    <details className={style.panel} onToggle={e=>setHousesOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold">Casas e banca atual</summary>
      <p className={'mt-2 '+style.muted}>Saldos atuais dos registros acompanhados pelo BetWise, não o saldo do dia selecionado nem uma conexão com as casas.</p>
      {houseError===uid?<p role="alert" className="text-rose-300">Não foi possível carregar os saldos.</p>:!currentBalances?<p role="status" className={style.muted}>Carregando saldos…</p>:<>
      <p className="mt-2 font-semibold">Banca total: {brl(currentBalances.reduce((n,x)=>n+x.free+x.open,0))}</p>
      {!currentBalances.length?<p className={style.muted}>Nenhuma casa cadastrada.</p>:<ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{currentBalances.map(x=><li key={x.id} className="rounded-lg border border-border p-3"><h3 className="font-semibold">{x.name}</h3><div className="mt-1 grid grid-cols-3 gap-2 text-xs tabular-nums"><span>Livre<br/>{brl(x.free)}</span><span>Em aberto<br/>{brl(x.open)}</span><span>Banca<br/>{brl(x.free+x.open)}</span></div></li>)}</ul>}</>}
    </details>
    <section aria-labelledby="op-confs" className={style.panel}>
      <h2 id="op-confs" className="text-lg font-semibold">Conferências</h2>
      {s.unverified>0&&<p className="text-sm text-amber-200">{s.unverified} aposta(s) concluída(s) sem valor final confirmado. Confira em Minhas apostas.</p>}
      {!entries.some(x=>x.kind==='note')&&<p className={style.muted}>Nenhuma observação neste dia.</p>}
      <ul>{entries.filter(x=>x.kind==='note').map(renderEntry)}</ul>
      {noteForm('note')}
    </section>
    </>}
    {resolving&&<QuickResolveDialog bet={resolving} onOpenChange={open=>{if(!open)setResolving(null);}} onConfirm={resolve}/>}
  </div>;
}
