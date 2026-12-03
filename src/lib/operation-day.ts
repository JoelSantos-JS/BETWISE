import { addDays, addMonths, format, startOfMonth } from 'date-fns';
import type { Bet, FreeSpin } from './types';
import { calculateSurebet } from './surebet-calculator';
import { hasRecordedLay, needsLayConfirmation } from './recorded-lay';
import { localDate } from './history-period';

export type OperationEntry = {id: string; day: string; title: string; kind: 'adjustment' | 'note' | 'simple_surebet'; amountCents?: number};
export const dayKey = (d: Date) => format(d,'yyyy-MM-dd');
export const shiftDay = (day: string, n: number) => dayKey(addDays(localDate(day)!, n));
export function operationWindow(month: string) {
  const start = startOfMonth(localDate(month + '-01')!);
  return {start: addDays(start,-6), end: addMonths(start,1)};
}
export const brl = (n: number) => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(n/100);
export const moneyCents = (n: unknown) => typeof n === 'number' && Number.isFinite(n) ? Math.sign(n) * Math.round((Math.abs(n) + Number.EPSILON) * 100) : 0;
export function parseAdjustment(text: string) {
  const s=text.trim();
  if(!/^[+-]?\d{1,7}(?:[,.]\d{1,2})?$/.test(s)) return null;
  const n=moneyCents(Number(s.replace(',','.')));
  return n===0 ? null : n;
}
export function betNet(b: Bet): number | null {
  if (b.status==='pending' || b.status==='void') return 0;
  if (typeof b.realizedProfit==='number' && Number.isFinite(b.realizedProfit)) return moneyCents(b.realizedProfit);
  if (b.type==='single' && Number(b.stake)>0) {
    if(b.status==='lost') return -moneyCents(b.stake);
    if(b.status==='won' && Number(b.odds)>1) return moneyCents(Number(b.stake)*(Number(b.odds)-1));
  }
  // A settled legacy surebet is not necessarily the modeled worst result.
  return null;
}
export function coverCandidate(b: Bet) {
  const legs=b.subBets??[];
  if(b.type!=='surebet'||b.status!=='pending'||legs.length<2||hasRecordedLay(legs)||
     legs.some(l=>needsLayConfirmation(l)||l.hasPa||l.isFreebet||Number(l.cashbackValue)!==0&&l.cashbackValue!=null||
       !Number.isFinite(l.odds)||!Number.isFinite(l.stake)||!(l.odds>1&&l.stake>0)||!l.betType?.trim())) return null;
  const labels=legs.map(l=>l.betType.trim().toLocaleLowerCase('pt-BR'));
  if(new Set(labels).size!==labels.length) return null;
  const result=calculateSurebet(legs);
  const net=moneyCents(result.guaranteedProfit);
  if(result.guaranteedProfit==null||net<0) return null;
  const amount=moneyCents(result.totalStake);
  const signature=JSON.stringify([b.event,legs.map(l=>[l.bookmaker,l.betType,l.odds,l.stake])]);
  return {net,amount,pct:result.profitPercentage,signature};
}
export function confirmedCover(b: Bet) {
  const candidate=coverCandidate(b);
  return candidate && b.operationCoverage===candidate.signature ? candidate : null;
}
export function liveByTime(b: Bet, now: Date) {
  if(b.type!=='single'||b.status!=='pending'||!b.tipKickoff||
     !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(b.tipKickoff)) return false;
  const start=new Date(b.tipKickoff+':00-03:00');
  return dayKeyBr(start)===dayKeyBr(now) && now>=start;
}
function dayKeyBr(d: Date) {
  return Number.isFinite(d.getTime())?new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(d):'';
}
export function operationSummary(bets: Bet[], spins: FreeSpin[], entries: OperationEntry[]) {
  const realized = bets.reduce((n,b)=>n+(betNet(b)??0),0)+
    spins.reduce((n,s)=>n+moneyCents(s.wonAmount),0)+
    entries.reduce((n,r)=>n+((r.kind==='adjustment'||r.kind==='simple_surebet')&&Number.isSafeInteger(r.amountCents)?r.amountCents!:0),0);
  const pending = bets.filter(b=>b.status==='pending').length;
  const compact = entries.filter(r=>r.kind==='simple_surebet').length;
  return {realized, pending, done:bets.length-pending+compact, total:bets.length+compact,
    unverified:bets.filter(b=>betNet(b)===null).length,
    projected:realized+bets.reduce((n,b)=>n+(confirmedCover(b)?.net??0),0)};
}
