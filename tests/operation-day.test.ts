import {test} from 'node:test';
import assert from 'node:assert/strict';
import {betNet, confirmedCover, coverCandidate, dayKey, liveByTime, operationSummary, operationWindow, parseAdjustment, shiftDay} from '../src/lib/operation-day';
import type {Bet} from '../src/lib/types';

const common:Bet={id:'b',sport:'Futebol',event:'Time A × Time B',date:new Date(2026,11,2),status:'pending',type:'single',stake:10,odds:2.5};
const sure:Bet={...common,type:'surebet',subBets:[
  {id:'a',bookmaker:'Casa A',betType:'A',odds:3.1,stake:10},
  {id:'b',bookmaker:'Casa B',betType:'B',odds:3.1,stake:10},
  {id:'x',bookmaker:'Casa C',betType:'Empate',odds:3.1,stake:10},
]};

test('only confirmed coverage enters projection; tips never do',()=>{
  assert.equal(coverCandidate(sure)?.net,100);
  assert.equal(operationSummary([common,sure],[],[]).projected,0);
  const b={...sure,operationCoverage:coverCandidate(sure)!.signature};
  assert.equal(operationSummary([common,b],[],[]).projected,100);
  assert.equal(confirmedCover({...b,event:'Mudou o evento'}),null);
  assert.equal(confirmedCover({...b,subBets:b.subBets!.map((l,i)=>i?l:{...l,odds:3.2})}),null);
});
test('Lay, double-green scenarios and overlapping labels are not projected as guarantees',()=>{
  assert.equal(coverCandidate({...sure,type:'pa_surebet'}),null);
  for(const betType of ['Lay A','Empate']) assert.equal(coverCandidate({...sure,subBets:sure.subBets!.map((l,i)=>i===0?{...l,betType}:l)}),null);
  assert.equal(betNet({...sure,type:'pa_surebet',status:'won',realizedProfit:22}),2200);
  assert.equal(betNet({...sure,status:'won',guaranteedProfit:3}),null);
});
test('cashout contributes once alongside a separate adjustment and compact surebet',()=>{
  const b={...common,status:'cashed_out' as const,realizedProfit:-7};
  const rows=[{id:'a',day:'2026-12-02',title:'Ajuste de outra operação',kind:'adjustment' as const,amountCents:-200},
    {id:'x',day:'2026-12-02',title:'Surebet simples',kind:'simple_surebet' as const,amountCents:300}];
  const s=operationSummary([b],[],rows);
  assert.equal(s.realized,-600);assert.equal(s.projected,-600);assert.equal(s.total,2);assert.equal(s.done,2);
  assert.equal(betNet({...common,status:'void',realizedProfit:2}),0);
  assert.equal(parseAdjustment('-7,00'),-700);assert.equal(parseAdjustment('0,00'),null);assert.equal(parseAdjustment('4,500'),null);
});
test('window includes prior six days without reading all history',()=>{
  const r=operationWindow('2026-12');
  assert.equal(dayKey(r.start),'2026-11-25');assert.equal(dayKey(r.end),'2027-01-01');
  assert.equal(shiftDay('2026-12-01',-1),'2026-11-30');
});
test('LIVE waits for Brasília time and stops for settled bets or next day',()=>{
  const b={...common,tipKickoff:'2026-12-02T14:30'};
  assert.equal(liveByTime(b,new Date('2026-12-02T17:29:59Z')),false);
  assert.equal(liveByTime(b,new Date('2026-12-02T17:30:00Z')),true);
  assert.equal(liveByTime({...b,status:'won'},new Date('2026-12-02T17:30:00Z')),false);
  assert.equal(liveByTime(b,new Date('2026-12-03T03:30:00Z')),false);
});
