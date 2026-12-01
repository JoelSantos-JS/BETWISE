"use client";

import { useState } from 'react';
import { Calculator, Minus, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { allocateExposure, amountInLegCurrency, calculateEarlyPayoutCover, calculateLayAmounts, effectiveOdd, evaluateScenarios, priceScenarioLeg, rateToBrl, type LayAnchor, type LegCurrency, type ScenarioLeg } from '@/lib/scenario-calculator';
import { cn } from '@/lib/utils';

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format;
const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 4 }).format;
const createLeg = (i: number) => ({
  id: String(i), bookmaker: `Resultado ${i}`, amount: '', oddBack: '', isLay: false, oddLay: '',
  currency: 'BRL' as LegCurrency, layAnchor: 'liability' as LayAnchor,
  commission: '0', createsFreebet: false, freebetValue: '', freebetCondition: 'loss' as 'win' | 'loss',
  cashbackPercent: '', cashbackCap: '',
});
type DraftLeg = ReturnType<typeof createLeg>;
const decimal = (raw: string) => /^\d+(?:[.,]\d+)?$/.test(raw.trim()) ? Number(raw.trim().replace(',', '.')) : raw.trim() === '' ? 0 : NaN;
const amountText = (n: number | null | undefined) => n == null || !Number.isFinite(n) ? '' : n.toFixed(2).replace('.', ',');

function LayAmounts({ id, currency, odd, amount, anchor, onChange }: {
  id: string; currency: LegCurrency; odd: number; amount: string; anchor: LayAnchor;
  onChange?: (amount: string, anchor: LayAnchor) => void;
}) {
  const pair = calculateLayAmounts(odd, decimal(amount), anchor);
  return <>
    <Numeric id={`liability-${id}`} label={`Responsabilidade (${currency})`}
      value={anchor === 'liability' ? amount : amountText(pair?.liability)}
      onChange={onChange && (v => onChange(v, 'liability'))} readOnly={!onChange} />
    <Numeric id={`lay-stake-${id}`} label={`Valor Lay (${currency})`}
      value={anchor === 'stake' ? amount : amountText(pair?.stake)}
      onChange={onChange && (v => onChange(v, 'stake'))} readOnly={!onChange} />
  </>;
}

function Numeric({ id, label, value, onChange, placeholder = '0', readOnly = false }: {
  id: string; label: string; value: string; onChange?: (value: string) => void; placeholder?: string; readOnly?: boolean;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id} className="text-xs">{label}</Label>
      <Input id={id} type="text" inputMode="decimal" autoComplete="off" value={value} placeholder={placeholder} readOnly={readOnly} onChange={event => onChange?.(event.target.value)} className="h-11 tabular-nums read-only:bg-muted/60" />
    </div>
  );
}

export function AdvancedSurebetCalculator() {
  const [screen, setScreen] = useState<'arbitrage' | 'early'>('arbitrage');
  return (
    <div className="space-y-4">
      <div role="group" aria-label="Simulador" className="flex flex-wrap gap-2">
        <Button variant={screen === 'arbitrage' ? 'default' : 'outline'} aria-pressed={screen === 'arbitrage'} onClick={() => setScreen('arbitrage')}>Arbitragem</Button>
        <Button variant={screen === 'early' ? 'default' : 'outline'} aria-pressed={screen === 'early'} onClick={() => setScreen('early')}>Cobertura P.A.</Button>
      </div>
      <div hidden={screen !== 'arbitrage'}><ArbitrageCalculator /></div>
      <div hidden={screen !== 'early'}><EarlyPayoutCalculator /></div>
    </div>
  );
}

function EarlyPayoutCalculator() {
  const [payout, setPayout] = useState('');
  const [original, setOriginal] = useState('');
  const [odd, setOdd] = useState('');
  const [commission, setCommission] = useState('0');
  const result = calculateEarlyPayoutCover({ payout: decimal(payout), original: decimal(original), odd: decimal(odd), commission: decimal(commission) });
  return (
    <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,360px)]">
      <Card className="space-y-4 rounded-xl p-4 sm:p-5">
        <div>
          <h2 className="font-semibold">Pagamento antecipado já creditado</h2>
          <p className="mt-1 text-sm text-muted-foreground">Informe o pagamento bruto (incluindo o valor apostado), o custo da aposta original e a odd da cobertura a favor.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Numeric id="pa-payout" label="Pagamento bruto recebido (R$)" value={payout} onChange={setPayout} />
          <Numeric id="pa-original" label="Valor da aposta original (R$)" value={original} onChange={setOriginal} />
          <Numeric id="pa-odd" label="Odd da cobertura (Back)" value={odd} onChange={setOdd} />
          <Numeric id="pa-commission" label="Comissão da cobertura (%)" value={commission} onChange={setCommission} />
        </div>
        <p className="text-xs text-muted-foreground">A simulação calcula um valor de cobertura cujo retorno bruto líquido de comissão aproxima o valor já creditado. Não inclui outras apostas da operação ou taxas não informadas.</p>
      </Card>
      <Card className="min-w-0 rounded-xl p-4 sm:p-5">
        <h2 className="font-semibold">Resultado simulado</h2>
        {result ? <div className="mt-3 space-y-3" aria-live="polite">
          <div>
            <p className="text-xs text-muted-foreground">Valor calculado da cobertura</p>
            <p className="text-3xl font-semibold tabular-nums">{money(result.cover)}</p>
            <p className="text-xs text-muted-foreground">Retorno da cobertura se ganhar: {money(result.returnFromCover)}</p>
          </div>
          <dl className="space-y-2 border-t pt-3 text-sm">
            {([
              ['P.A. mantido · cobertura perde', result.keptAndCoverLoses],
              ['P.A. mantido · cobertura ganha', result.keptAndCoverWins],
              ['P.A. estornado · cobertura ganha', result.reversedAndCoverWins],
              ['P.A. estornado · cobertura perde', result.bothAbsent],
            ] as const).map(([label, value]) => <div key={label} className="flex flex-wrap justify-between gap-1">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className={cn('font-medium tabular-nums', value < 0 && 'text-rose-300')}>{money(value)}</dd>
            </div>)}
          </dl>
        </div> : <p className="mt-3 text-sm text-muted-foreground">Informe valores positivos, odd acima de 1 e comissão de 0% a menos de 100%.</p>}
        <p className="mt-4 border-t pt-3 text-xs text-muted-foreground">Todos os cenários descontam a aposta original e a cobertura. Não é garantia de lucro e não envia apostas.</p>
      </Card>
    </div>
  );
}

function ArbitrageCalculator() {
  const [legs, setLegs] = useState(() => [createLeg(1), createLeg(2)]);
  const [mode, setMode] = useState<'total' | 'fixed' | 'manual'>('total');
  const [total, setTotal] = useState('');
  const [fixedId, setFixedId] = useState('1');
  const [fixedAmount, setFixedAmount] = useState('');
  const [fixedAnchor, setFixedAnchor] = useState<LayAnchor>('liability');
  const [fx, setFx] = useState({ USD: '', EUR: '' });
  const foreign = (['USD', 'EUR'] as const).filter(currency => legs.some(l => l.currency === currency));
  const rates = { USD: decimal(fx.USD), EUR: decimal(fx.EUR) };
  const missingFx = foreign.some(currency => rateToBrl(currency, rates) == null);
  const parsed: ScenarioLeg[] = legs.map(leg => ({
    ...leg, amount: decimal(leg.amount), oddBack: decimal(leg.oddBack), oddLay: decimal(leg.oddLay),
    commission: decimal(leg.commission), cashbackPercent: decimal(leg.cashbackPercent),
    cashbackCap: decimal(leg.cashbackCap), freebetValue: decimal(leg.freebetValue),
  }));
  const fixedIndex = legs.findIndex(l => l.id === fixedId);
  const fixedLeg = legs[fixedIndex];
  const fixedRate = fixedLeg ? rateToBrl(fixedLeg.currency, rates) : null;
  const fixedPair = fixedLeg?.isLay ? calculateLayAmounts(parsed[fixedIndex].oddLay, decimal(fixedAmount), fixedAnchor) : null;
  const fixedExposure = fixedRate == null ? NaN : (fixedLeg?.isLay ? (fixedPair?.liability ?? NaN) : decimal(fixedAmount)) * fixedRate;
  const split = mode === 'manual' || missingFx ? null : allocateExposure(parsed, decimal(total),
    mode === 'fixed' ? { id: fixedId, amount: fixedExposure } : undefined);
  const displayed = legs.map((leg, i) => {
    if (mode === 'manual') return { amount: leg.amount, anchor: leg.layAnchor };
    if (mode === 'fixed' && leg.id === fixedId) return { amount: fixedAmount, anchor: fixedAnchor };
    const local = split ? amountInLegCurrency(split[i], rateToBrl(leg.currency, rates)) : null;
    return { amount: amountText(local), anchor: 'liability' as const };
  });
  const result = !missingFx && (mode === 'manual' || split) ? evaluateScenarios(parsed.map((leg, i) => {
    const amount = decimal(displayed[i].amount);
    const lay = leg.isLay ? calculateLayAmounts(leg.oddLay, amount, displayed[i].anchor) : undefined;
    return priceScenarioLeg({ ...leg, amount }, rateToBrl(legs[i].currency, rates), lay);
  })) : null;
  const update = <K extends keyof DraftLeg>(id: string, key: K, value: DraftLeg[K]) =>
    setLegs(current => current.map(leg => leg.id === id ? { ...leg, [key]: value } : leg));
  const setCalculationMode = (next: typeof mode) => {
    if (next === 'manual' && split) setLegs(current => current.map((leg, i) => ({ ...leg, amount: displayed[i].amount, layAnchor: displayed[i].anchor })));
    setMode(next);
  };
  const editLay = (id: string, amount: string, layAnchor: LayAnchor) =>
    setLegs(current => current.map(leg => leg.id === id ? { ...leg, amount, layAnchor } : leg));

  return (
    <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,360px)]">
      <div className="min-w-0 space-y-4">
        <Card className="space-y-4 rounded-xl p-4 sm:p-5">
          <div>
            <h2 className="font-semibold">Valores da simulação</h2>
            <p className="mt-1 text-sm text-muted-foreground">Use resultados opostos do mesmo mercado e com as mesmas regras.</p>
          </div>
          <div className="flex flex-wrap gap-2" aria-label="Modo de cálculo" role="group">
            {([['total','Dividir total'],['fixed','Fixar um valor'],['manual','Manual']] as const).map(([value, label]) => (
              <Button key={value} type="button" variant={mode === value ? 'default' : 'outline'} aria-pressed={mode === value} size="sm" onClick={() => setCalculationMode(value)}>{label}</Button>
            ))}
          </div>
          {mode === 'total' && <Numeric id="scenario-total" label="Exposição total (R$)" placeholder="Ex.: 100,00" value={total} onChange={setTotal} />}
          {mode === 'fixed' && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="fixed-leg" className="text-xs">Resultado fixado</Label>
                <select id="fixed-leg" value={fixedId} onChange={e => { setFixedId(e.target.value); setFixedAmount(''); setFixedAnchor('liability'); }} className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm">
                  {legs.map(leg => <option key={leg.id} value={leg.id}>{leg.bookmaker || `Resultado ${leg.id}`}</option>)}
                </select>
              </div>
              {fixedLeg?.isLay
                ? <LayAmounts id="fixed" currency={fixedLeg.currency} odd={parsed[fixedIndex].oddLay} amount={fixedAmount} anchor={fixedAnchor}
                    onChange={(amount, anchor) => { setFixedAmount(amount); setFixedAnchor(anchor); }} />
                : <Numeric id="scenario-fixed" label={`Valor fixo (${fixedLeg?.currency ?? 'BRL'})`} placeholder="Ex.: 50,00" value={fixedAmount} onChange={setFixedAmount} />}
            </div>
          )}
          {foreign.length > 0 && <fieldset className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
            <legend className="px-1 text-sm font-semibold">Câmbio usado na simulação</legend>
            <p className="text-xs text-muted-foreground sm:col-span-2">Informe quantos reais valem 1 dólar ou 1 euro. Use a cotação da sua casa ou corretora. Os resultados e o total saem em BRL.</p>
            {foreign.map(currency => <Numeric key={currency} id={`rate-${currency}`} label={`1 ${currency} em BRL`} value={fx[currency]} onChange={v => setFx(current => ({ ...current, [currency]: v }))} />)}
          </fieldset>}
        </Card>

        {legs.map((leg, index) => {
          const odd = effectiveOdd(parsed[index]);
          const shown = displayed[index];
          return (
            <Card key={leg.id} className="min-w-0 space-y-4 rounded-xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold">Resultado {index + 1}</h2>
                {legs.length > 2 && <Button type="button" size="icon" variant="ghost" aria-label={`Remover resultado ${index + 1}`}
                  onClick={() => {
                    const filtered = legs.filter(item => item.id !== leg.id);
                    setLegs(filtered);
                    if (fixedId === leg.id) { setFixedId(filtered[0].id); setFixedAmount(''); setFixedAnchor('liability'); }
                  }}><Trash2 aria-hidden="true" /></Button>}
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-3">
                <div className="col-span-2 min-w-0 space-y-1.5 sm:col-span-1">
                  <Label htmlFor={`name-${leg.id}`} className="text-xs">Nome ou casa</Label>
                  <Input id={`name-${leg.id}`} value={leg.bookmaker} onChange={e => update(leg.id,'bookmaker',e.target.value)} className="h-11" maxLength={50} />
                </div>
                <div className="col-span-2 min-w-0 space-y-1.5 sm:col-span-1">
                  <span className="text-xs font-medium">Tipo de aposta</span>
                  <div>
                    <Button type="button" variant={leg.isLay ? 'default' : 'outline'} aria-pressed={leg.isLay}
                      aria-label={`Alternar Back/Lay do resultado ${index + 1}: ${leg.isLay ? 'Lay contra' : 'Back a favor'}`}
                      title={leg.isLay ? 'Clique para voltar a Back (a favor)' : 'Clique para mudar para Lay (contra)'}
                      className="min-h-11 w-full" onClick={() => {
                      if (leg.isLay) {
                        const amount = calculateLayAmounts(decimal(leg.oddLay), decimal(leg.amount), leg.layAnchor)?.liability;
                        setLegs(current => current.map(l => l.id === leg.id ? { ...l, isLay: false, amount: amountText(amount) || (l.layAnchor === 'liability' ? l.amount : '') } : l));
                        if (fixedId === leg.id && fixedAnchor === 'stake') { setFixedAmount(amountText(fixedPair?.liability)); setFixedAnchor('liability'); }
                      } else {
                        setLegs(current => current.map(l => l.id === leg.id ? { ...l, isLay: true, layAnchor: 'liability' } : l));
                        if (fixedId === leg.id) setFixedAnchor('liability');
                      }
                    }}>{leg.isLay ? <><Minus aria-hidden="true" /> Lay · Contra</> : <><Plus aria-hidden="true" /> Back · A favor</>}</Button>
                  </div>
                </div>
                <Numeric id={`odd-${leg.id}`} label={leg.isLay ? 'Odd Lay' : 'Odd Back'} value={leg.isLay ? leg.oddLay : leg.oddBack} onChange={v => update(leg.id, leg.isLay ? 'oddLay' : 'oddBack', v)} placeholder="Ex.: 2,10" />
                <Numeric id={`commission-${leg.id}`} label="Comissão (%)" value={leg.commission} onChange={v => update(leg.id,'commission',v)} />
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor={`currency-${leg.id}`} className="text-xs">Moeda</Label>
                  <select id={`currency-${leg.id}`} value={leg.currency} onChange={e => update(leg.id, 'currency', e.target.value as LegCurrency)} className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm">
                    <option value="BRL">BRL · Real</option><option value="USD">USD · Dólar</option><option value="EUR">EUR · Euro</option>
                  </select>
                </div>
                {leg.isLay ? <div className="col-span-2 grid grid-cols-2 gap-3">
                  <LayAmounts id={leg.id} currency={leg.currency} odd={parsed[index].oddLay} amount={shown.amount} anchor={shown.anchor}
                    onChange={mode === 'manual' ? (amount, anchor) => editLay(leg.id, amount, anchor) : undefined} />
                </div> : <Numeric id={`amount-${leg.id}`} label={`Valor (${leg.currency})`} value={shown.amount} onChange={v => update(leg.id,'amount',v)} readOnly={mode !== 'manual'} />}
                <div className="min-w-0 pt-1 text-xs leading-relaxed text-muted-foreground">
                  <p>Odd efetiva: {odd ? number(odd) : '—'}</p>
                  {leg.isLay && <p>Responsabilidade = Valor Lay × (odd − 1). O Valor Lay é antes de comissão.</p>}
                </div>
              </div>
              <details className="rounded-lg border p-3">
                <summary className="cursor-pointer text-sm font-medium">Cashback e freebet</summary>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <Numeric id={`refund-${leg.id}`} label="Cashback em dinheiro na perda (%)" value={leg.cashbackPercent} onChange={v => update(leg.id,'cashbackPercent',v)} />
                  <Numeric id={`cap-${leg.id}`} label={`Limite do cashback (${leg.currency})`} value={leg.cashbackCap} onChange={v => update(leg.id,'cashbackCap',v)} placeholder="Sem limite" />
                  <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={leg.createsFreebet} onChange={e => update(leg.id,'createsFreebet',e.target.checked)} /> Gera crédito de freebet</label>
                  {leg.createsFreebet && <>
                    <Numeric id={`credit-${leg.id}`} label={`Crédito (${leg.currency})`} value={leg.freebetValue} onChange={v => update(leg.id,'freebetValue',v)} />
                    <div className="space-y-1.5">
                      <Label htmlFor={`condition-${leg.id}`} className="text-xs">Recebe crédito ao</Label>
                      <select id={`condition-${leg.id}`} value={leg.freebetCondition} onChange={e => update(leg.id,'freebetCondition',e.target.value === 'win' ? 'win' : 'loss')} className="h-11 w-full rounded-md border border-input bg-background px-2 text-sm"><option value="loss">Perder</option><option value="win">Ganhar</option></select>
                    </div>
                  </>}
                </div>
              </details>
            </Card>
          );
        })}
        {legs.length < 3 && <Button type="button" variant="outline" onClick={() => setLegs(current => current.length >= 3 ? current : [...current, createLeg([1,2,3].find(n => !current.some(l => l.id === String(n)))!)])}><Plus aria-hidden="true" /> Adicionar resultado</Button>}
      </div>

      <Card className="min-w-0 self-start rounded-xl p-4 sm:p-5 lg:sticky lg:top-24">
        <h2 className="flex items-center gap-2 font-semibold"><Calculator aria-hidden="true" className="size-4 text-primary" /> Resultado simulado</h2>
        {result ? (
          <div className="mt-4 space-y-4" aria-live="polite">
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">Pior cenário em dinheiro</p>
              <p className={cn('text-3xl font-semibold tabular-nums', result.minProfit < 0 ? 'text-rose-300' : result.minProfit > 0 ? 'text-emerald-300' : '')}>{money(result.minProfit)}</p>
              <p className="text-xs text-muted-foreground">ROI no pior cenário: {number(result.roi)}% · Exposição: {money(result.total)}</p>
            </div>
            <ul className="space-y-2">
              {result.scenarios.map((scenario,i) => <li className="space-y-1 break-words rounded-lg border p-3" key={scenario.legId}>
                <div className="flex flex-wrap justify-between gap-x-2 text-sm font-medium"><span className="min-w-0">{scenario.bookmaker || `Resultado ${i + 1}`}</span><span className="tabular-nums">{money(scenario.profit)}</span></div>
                <p className="text-xs text-muted-foreground">Retorno: {money(scenario.returnValue)} · Cashback: {money(scenario.cashback)}</p>
                {scenario.freebetCredit > 0 && <Badge variant="secondary">Crédito separado: {money(scenario.freebetCredit)}</Badge>}
              </li>)}
            </ul>
          </div>
        ) : <p className="mt-4 text-sm text-muted-foreground">{missingFx
          ? 'Preencha a cotação para mostrar o resultado em reais sem misturar moedas.'
          : 'Preencha todos os valores e odds acima de 1. As comissões devem ficar entre 0% e menos de 100%; cashback, entre 0% e 100%.'}</p>}
        <p className="mt-4 border-t pt-4 text-xs leading-relaxed text-muted-foreground">A divisão automática equilibra o retorno antes das promoções. Cashback só conta como dinheiro se for pago em dinheiro; freebet fica separada. Cotações, limites e regras podem mudar. Nenhuma aposta é enviada.</p>
      </Card>
    </div>
  );
}
