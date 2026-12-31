"use client";

import { useState } from 'react';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { Secao } from '@/components/base';
import { Button } from '@/components/ui/button';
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
    <div className="flex min-w-0 flex-col justify-end gap-2">
      <Label htmlFor={id} className="text-sm font-medium leading-5 text-muted-foreground">
        {label}
      </Label>
      <Input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        readOnly={readOnly}
        onChange={event => onChange?.(event.target.value)}
        className="h-12 min-w-0 scroll-mt-36 bg-background px-3.5 text-base tabular-nums shadow-none read-only:border-transparent read-only:bg-muted read-only:font-medium read-only:text-foreground sm:h-11 sm:text-sm lg:scroll-mt-8"
      />
    </div>
  );
}

export function AdvancedSurebetCalculator() {
  const [screen, setScreen] = useState<'arbitrage' | 'early'>('arbitrage');
  return (
    <div className="min-w-0 space-y-6 sm:space-y-8">
      <div
        role="group"
        aria-label="Simulador"
        className="flex min-w-0 flex-wrap gap-x-6 border-b sm:gap-x-8"
      >
        <Button
          type="button"
          variant="ghost"
          aria-pressed={screen === 'arbitrage'}
          onClick={() => setScreen('arbitrage')}
          className="relative -mb-px min-h-11 rounded-none border-b-2 border-transparent px-0 text-muted-foreground shadow-none hover:bg-transparent hover:text-foreground aria-pressed:border-primary aria-pressed:text-primary"
        >
          Arbitragem
        </Button>
        <Button
          type="button"
          variant="ghost"
          aria-pressed={screen === 'early'}
          onClick={() => setScreen('early')}
          className="relative -mb-px min-h-11 rounded-none border-b-2 border-transparent px-0 text-muted-foreground shadow-none hover:bg-transparent hover:text-foreground aria-pressed:border-primary aria-pressed:text-primary"
        >
          Cobertura P.A.
        </Button>
      </div>
      <div hidden={screen !== 'arbitrage'} className="min-w-0"><ArbitrageCalculator /></div>
      <div hidden={screen !== 'early'} className="min-w-0"><EarlyPayoutCalculator /></div>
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
    <div className="grid min-w-0 items-start gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.8fr)] lg:gap-8 xl:grid-cols-[minmax(0,1.55fr)_minmax(340px,1fr)] xl:gap-12">
      <div className="superficie sticky top-[env(safe-area-inset-top)] z-20 px-4 py-3 shadow-md lg:hidden">
        <div role="status" aria-live="polite" aria-atomic="true">
          <p className="text-xs font-medium text-muted-foreground">Valor calculado da cobertura</p>
          <p className="numero mt-1 text-2xl font-semibold leading-tight">
            {result ? money(result.cover) : '—'}
          </p>
        </div>
      </div>

      <Secao
        titulo="Pagamento antecipado já creditado"
        descricao="Informe o pagamento bruto (incluindo o valor apostado), o custo da aposta original e a odd da cobertura a favor."
        conteudoClassName="space-y-5 pt-2"
      >
        <div className="grid min-w-0 gap-x-5 gap-y-5 sm:grid-cols-2">
          <Numeric id="pa-payout" label="Pagamento bruto recebido (R$)" value={payout} onChange={setPayout} />
          <Numeric id="pa-original" label="Valor da aposta original (R$)" value={original} onChange={setOriginal} />
          <Numeric id="pa-odd" label="Odd da cobertura (Back)" value={odd} onChange={setOdd} />
          <Numeric id="pa-commission" label="Comissão da cobertura (%)" value={commission} onChange={setCommission} />
        </div>
        <p className="max-w-prose text-sm leading-6 text-muted-foreground">
          A simulação calcula um valor de cobertura cujo retorno bruto líquido de comissão aproxima o valor já creditado. Não inclui outras apostas da operação ou taxas não informadas.
        </p>
      </Secao>

      <aside
        aria-labelledby="pa-result-title"
        className="superficie min-w-0 self-start p-4 sm:p-6 lg:sticky lg:top-6 lg:col-start-2 lg:row-start-1 lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto lg:overscroll-contain"
      >
        <h2 id="pa-result-title" className="text-base font-semibold tracking-tight">
          Resultado simulado
        </h2>
        {result ? <div className="mt-5 space-y-5" aria-live="polite">
          <div className="space-y-2">
            <p className="hidden text-sm text-muted-foreground lg:block">Valor calculado da cobertura</p>
            <p className="numero hidden text-[clamp(1.75rem,2.7vw,2.5rem)] font-semibold leading-tight lg:block">
              {money(result.cover)}
            </p>
            <p className="text-sm leading-5 text-muted-foreground">
              Retorno da cobertura se ganhar:{' '}
              <span className="numero font-medium text-foreground">{money(result.returnFromCover)}</span>
            </p>
          </div>
          <dl className="divide-y border-t text-sm">
            {([
              ['P.A. mantido · cobertura perde', result.keptAndCoverLoses],
              ['P.A. mantido · cobertura ganha', result.keptAndCoverWins],
              ['P.A. estornado · cobertura ganha', result.reversedAndCoverWins],
              ['P.A. estornado · cobertura perde', result.bothAbsent],
            ] as const).map(([label, value]) => <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-3">
              <dt className="min-w-0 text-muted-foreground">{label}</dt>
              <dd className={cn('numero ml-auto font-semibold', value < 0 ? 'text-perda' : value > 0 ? 'text-ganho' : 'text-foreground')}>{money(value)}</dd>
            </div>)}
          </dl>
        </div> : <p role="status" className="mt-4 text-sm leading-6 text-muted-foreground">Informe valores positivos, odd acima de 1 e comissão de 0% a menos de 100%.</p>}
        <p className="mt-5 border-t pt-4 text-xs leading-5 text-muted-foreground">
          Todos os cenários descontam a aposta original e a cobertura. Não é garantia de lucro e não envia apostas.
        </p>
      </aside>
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
    <div className="grid min-w-0 items-start gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.8fr)] lg:gap-8 xl:grid-cols-[minmax(0,1.55fr)_minmax(340px,1fr)] xl:gap-12">
      <div className="superficie sticky top-[env(safe-area-inset-top)] z-20 px-4 py-3 shadow-md lg:hidden">
        <div role="status" aria-live="polite" aria-atomic="true" className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground">Pior cenário em dinheiro</p>
            <p className={cn('numero mt-1 text-2xl font-semibold leading-tight', result && result.minProfit < 0 ? 'text-perda' : result && result.minProfit > 0 ? 'text-ganho' : 'text-foreground')}>
              {result ? money(result.minProfit) : '—'}
            </p>
          </div>
          {result && (
            <div className="min-w-0 text-right">
              <p className="text-xs text-muted-foreground">ROI no pior cenário</p>
              <p className="numero mt-1 text-base font-medium">{number(result.roi)}%</p>
            </div>
          )}
        </div>
        {!result && missingFx && (
          <p className="mt-1 text-xs leading-5 text-aviso">
            Preencha a cotação para mostrar o resultado em reais sem misturar moedas.
          </p>
        )}
      </div>

      <div className="min-w-0 space-y-7 sm:space-y-8">
        <Secao
          titulo="Valores da simulação"
          descricao="Use resultados opostos do mesmo mercado e com as mesmas regras."
          conteudoClassName="space-y-5 pt-1"
        >
          <div
            className="flex w-fit max-w-full flex-wrap gap-1 rounded-xl bg-card p-1"
            aria-label="Modo de cálculo"
            role="group"
          >
            {([['total','Dividir total'],['fixed','Fixar um valor'],['manual','Manual']] as const).map(([value, label]) => (
              <Button
                key={value}
                type="button"
                variant="ghost"
                aria-pressed={mode === value}
                size="sm"
                onClick={() => setCalculationMode(value)}
                className="h-auto min-h-10 whitespace-normal rounded-lg px-2.5 py-2 text-[13px] text-muted-foreground shadow-none hover:bg-muted hover:text-foreground aria-pressed:bg-secondary aria-pressed:text-foreground sm:px-4 sm:text-sm"
              >
                {label}
              </Button>
            ))}
          </div>
          {mode === 'total' && <Numeric id="scenario-total" label="Exposição total (R$)" placeholder="Ex.: 100,00" value={total} onChange={setTotal} />}
          {mode === 'fixed' && (
            <div className="grid min-w-0 items-end gap-4 sm:grid-cols-2">
              <div className="min-w-0 space-y-2">
                <Label htmlFor="fixed-leg" className="block text-sm leading-5 text-muted-foreground">Resultado fixado</Label>
                <select id="fixed-leg" value={fixedId} onChange={e => { setFixedId(e.target.value); setFixedAmount(''); setFixedAnchor('liability'); }} className="h-12 w-full min-w-0 scroll-mt-36 truncate rounded-md border border-input bg-background px-3 text-base sm:h-11 sm:text-sm lg:scroll-mt-8">
                  {legs.map(leg => <option key={leg.id} value={leg.id}>{leg.bookmaker || `Resultado ${leg.id}`}</option>)}
                </select>
              </div>
              {fixedLeg?.isLay
                ? <LayAmounts id="fixed" currency={fixedLeg.currency} odd={parsed[fixedIndex].oddLay} amount={fixedAmount} anchor={fixedAnchor}
                    onChange={(amount, anchor) => { setFixedAmount(amount); setFixedAnchor(anchor); }} />
                : <Numeric id="scenario-fixed" label={`Valor fixo (${fixedLeg?.currency ?? 'BRL'})`} placeholder="Ex.: 50,00" value={fixedAmount} onChange={setFixedAmount} />}
            </div>
          )}
          {foreign.length > 0 && <fieldset className="grid min-w-0 gap-4 pt-2 sm:grid-cols-2">
            <legend className="text-sm font-semibold">Câmbio usado na simulação</legend>
            <p className="text-sm leading-5 text-muted-foreground sm:col-span-2">Informe quantos reais valem 1 dólar ou 1 euro. Use a cotação da sua casa ou corretora. Os resultados e o total saem em BRL.</p>
            {foreign.map(currency => <Numeric key={currency} id={`rate-${currency}`} label={`1 ${currency} em BRL`} value={fx[currency]} onChange={v => setFx(current => ({ ...current, [currency]: v }))} />)}
          </fieldset>}
        </Secao>

        {legs.map((leg, index) => {
          const odd = effectiveOdd(parsed[index]);
          const shown = displayed[index];
          return (
            <section key={leg.id} aria-labelledby={`leg-title-${leg.id}`} className="min-w-0 space-y-5 border-t pt-6 sm:pt-7">
              <div className="flex min-h-10 min-w-0 items-center justify-between gap-3">
                <h2 id={`leg-title-${leg.id}`} className="text-base font-semibold tracking-[-0.025em] sm:text-lg">
                  Resultado {index + 1}
                </h2>
                {legs.length > 2 && <Button type="button" size="icon" variant="ghost" aria-label={`Remover resultado ${index + 1}`}
                  className="size-10 shrink-0 text-muted-foreground hover:bg-perda/10 hover:text-perda"
                  onClick={() => {
                    const filtered = legs.filter(item => item.id !== leg.id);
                    setLegs(filtered);
                    if (fixedId === leg.id) { setFixedId(filtered[0].id); setFixedAmount(''); setFixedAnchor('liability'); }
                  }}><Trash2 aria-hidden="true" className="size-4" /></Button>}
              </div>
              <div className="grid min-w-0 grid-cols-2 items-end gap-x-3 gap-y-4 sm:gap-x-5 sm:gap-y-5">
                <div className="col-span-2 min-w-0 space-y-2 sm:col-span-1">
                  <Label htmlFor={`name-${leg.id}`} className="block text-sm leading-5 text-muted-foreground">Nome ou casa</Label>
                  <Input id={`name-${leg.id}`} value={leg.bookmaker} onChange={e => update(leg.id,'bookmaker',e.target.value)} className="h-12 scroll-mt-36 bg-background px-3.5 text-base shadow-none sm:h-11 sm:text-sm lg:scroll-mt-8" maxLength={50} />
                </div>
                <div className="col-span-2 min-w-0 space-y-2 sm:col-span-1">
                  <span className="block text-sm font-medium leading-5 text-muted-foreground">Tipo de aposta</span>
                  <div>
                    <Button type="button" variant="ghost" aria-pressed={leg.isLay}
                      aria-label={`Alternar Back/Lay do resultado ${index + 1}: ${leg.isLay ? 'Lay contra' : 'Back a favor'}`}
                      title={leg.isLay ? 'Clique para voltar a Back (a favor)' : 'Clique para mudar para Lay (contra)'}
                      className="h-auto min-h-12 w-full scroll-mt-36 justify-start gap-2 whitespace-normal bg-muted px-3.5 text-sm shadow-none hover:bg-secondary aria-pressed:bg-accent aria-pressed:text-accent-foreground sm:min-h-11 lg:scroll-mt-8" onClick={() => {
                      if (leg.isLay) {
                        const amount = calculateLayAmounts(decimal(leg.oddLay), decimal(leg.amount), leg.layAnchor)?.liability;
                        setLegs(current => current.map(l => l.id === leg.id ? { ...l, isLay: false, amount: amountText(amount) || (l.layAnchor === 'liability' ? l.amount : '') } : l));
                        if (fixedId === leg.id && fixedAnchor === 'stake') { setFixedAmount(amountText(fixedPair?.liability)); setFixedAnchor('liability'); }
                      } else {
                        setLegs(current => current.map(l => l.id === leg.id ? { ...l, isLay: true, layAnchor: 'liability' } : l));
                        if (fixedId === leg.id) setFixedAnchor('liability');
                      }
                    }}>{leg.isLay ? <><Minus aria-hidden="true" className="size-4 shrink-0" /> Lay · Contra</> : <><Plus aria-hidden="true" className="size-4 shrink-0" /> Back · A favor</>}</Button>
                  </div>
                </div>
                <Numeric id={`odd-${leg.id}`} label={leg.isLay ? 'Odd Lay' : 'Odd Back'} value={leg.isLay ? leg.oddLay : leg.oddBack} onChange={v => update(leg.id, leg.isLay ? 'oddLay' : 'oddBack', v)} placeholder="Ex.: 2,10" />
                <Numeric id={`commission-${leg.id}`} label="Comissão (%)" value={leg.commission} onChange={v => update(leg.id,'commission',v)} />
                <div className="min-w-0 space-y-2">
                  <Label htmlFor={`currency-${leg.id}`} className="block text-sm leading-5 text-muted-foreground">Moeda</Label>
                  <select id={`currency-${leg.id}`} value={leg.currency} onChange={e => update(leg.id, 'currency', e.target.value as LegCurrency)} className="h-12 w-full min-w-0 scroll-mt-36 truncate rounded-md border border-input bg-background px-2 text-base sm:h-11 sm:px-3 sm:text-sm lg:scroll-mt-8">
                    <option value="BRL">BRL · Real</option><option value="USD">USD · Dólar</option><option value="EUR">EUR · Euro</option>
                  </select>
                </div>
                {leg.isLay ? <div className="col-span-2 grid min-w-0 items-end gap-4 sm:grid-cols-2 sm:gap-x-5">
                  <LayAmounts id={leg.id} currency={leg.currency} odd={parsed[index].oddLay} amount={shown.amount} anchor={shown.anchor}
                    onChange={mode === 'manual' ? (amount, anchor) => editLay(leg.id, amount, anchor) : undefined} />
                </div> : <Numeric id={`amount-${leg.id}`} label={`Valor (${leg.currency})`} value={shown.amount} onChange={v => update(leg.id,'amount',v)} readOnly={mode !== 'manual'} />}
                <div className="col-span-2 min-w-0 space-y-1 text-sm leading-5 text-muted-foreground">
                  <p>Odd efetiva: <span className="numero font-medium text-foreground">{odd ? number(odd) : '—'}</span></p>
                  {leg.isLay && <p>Responsabilidade = Valor Lay × (odd − 1). O Valor Lay é antes de comissão.</p>}
                </div>
              </div>
              <details className="min-w-0">
                <summary className="min-h-10 w-fit max-w-full cursor-pointer scroll-mt-36 rounded-sm py-2.5 text-sm font-medium text-muted-foreground marker:text-muted-foreground hover:text-foreground lg:scroll-mt-8">
                  Cashback e freebet
                </summary>
                <div className="mt-3 grid min-w-0 items-end gap-4 sm:grid-cols-2 sm:gap-x-5">
                  <Numeric id={`refund-${leg.id}`} label="Cashback em dinheiro na perda (%)" value={leg.cashbackPercent} onChange={v => update(leg.id,'cashbackPercent',v)} />
                  <Numeric id={`cap-${leg.id}`} label={`Limite do cashback (${leg.currency})`} value={leg.cashbackCap} onChange={v => update(leg.id,'cashbackCap',v)} placeholder="Sem limite" />
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm sm:col-span-2">
                    <input type="checkbox" className="size-5 shrink-0 scroll-mt-36 accent-primary lg:scroll-mt-8" checked={leg.createsFreebet} onChange={e => update(leg.id,'createsFreebet',e.target.checked)} />
                    Gera crédito de freebet
                  </label>
                  {leg.createsFreebet && <>
                    <Numeric id={`credit-${leg.id}`} label={`Crédito (${leg.currency})`} value={leg.freebetValue} onChange={v => update(leg.id,'freebetValue',v)} />
                    <div className="min-w-0 space-y-2">
                      <Label htmlFor={`condition-${leg.id}`} className="block text-sm leading-5 text-muted-foreground">Recebe crédito ao</Label>
                      <select id={`condition-${leg.id}`} value={leg.freebetCondition} onChange={e => update(leg.id,'freebetCondition',e.target.value === 'win' ? 'win' : 'loss')} className="h-12 w-full scroll-mt-36 rounded-md border border-input bg-background px-3 text-base sm:h-11 sm:text-sm lg:scroll-mt-8"><option value="loss">Perder</option><option value="win">Ganhar</option></select>
                    </div>
                  </>}
                </div>
              </details>
            </section>
          );
        })}
        {legs.length < 3 && <Button type="button" variant="ghost" className="min-h-11 gap-2 px-2 text-foreground shadow-none hover:bg-muted" onClick={() => setLegs(current => current.length >= 3 ? current : [...current, createLeg([1,2,3].find(n => !current.some(l => l.id === String(n)))!)])}><Plus aria-hidden="true" className="size-4" /> Adicionar resultado</Button>}
      </div>

      <aside
        aria-labelledby="arbitrage-result-title"
        className="superficie min-w-0 self-start p-4 sm:p-6 lg:sticky lg:top-6 lg:col-start-2 lg:row-start-1 lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto lg:overscroll-contain"
      >
        <h2 id="arbitrage-result-title" className="text-base font-semibold tracking-tight">Resultado simulado</h2>
        {result ? (
          <div className="mt-5 min-w-0 space-y-5" aria-live="polite">
            <div className="min-w-0 space-y-2">
              <p className="hidden text-sm text-muted-foreground lg:block">Pior cenário em dinheiro</p>
              <p className={cn('numero hidden text-[clamp(1.75rem,2.7vw,2.5rem)] font-semibold leading-tight lg:block', result.minProfit < 0 ? 'text-perda' : result.minProfit > 0 ? 'text-ganho' : 'text-foreground')}>{money(result.minProfit)}</p>
              <div className="grid min-w-0 grid-cols-2 gap-3 pt-2">
                <div className="min-w-0">
                  <p className="text-xs leading-5 text-muted-foreground">ROI no pior cenário</p>
                  <p className="numero mt-1 text-base font-semibold">{number(result.roi)}%</p>
                </div>
                <div className="min-w-0">
                  <p className="text-xs leading-5 text-muted-foreground">Exposição</p>
                  <p className="numero mt-1 text-base font-semibold">{money(result.total)}</p>
                </div>
              </div>
            </div>
            <ul aria-label="Cenários por resultado" className="min-w-0 divide-y border-t">
              {result.scenarios.map((scenario,i) => <li className="min-w-0 space-y-1.5 py-4 last:pb-0" key={scenario.legId}>
                <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm font-medium">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{scenario.bookmaker || `Resultado ${i + 1}`}</span>
                  <span className={cn('numero ml-auto text-base font-semibold', scenario.profit < 0 ? 'text-perda' : scenario.profit > 0 ? 'text-ganho' : 'text-foreground')}>{money(scenario.profit)}</span>
                </div>
                <p className="text-xs leading-5 text-muted-foreground">
                  Retorno: <span className="numero">{money(scenario.returnValue)}</span> · Cashback: <span className="numero">{money(scenario.cashback)}</span>
                </p>
                {scenario.freebetCredit > 0 && <p className="text-xs font-medium leading-5 text-foreground">Crédito separado: <span className="numero">{money(scenario.freebetCredit)}</span></p>}
              </li>)}
            </ul>
          </div>
        ) : (
          <div className="mt-5 min-w-0 space-y-3" role="status">
            <div className="hidden lg:block">
              <p className="text-sm text-muted-foreground">Pior cenário em dinheiro</p>
              <p className="numero mt-1 text-4xl font-semibold leading-tight text-muted-foreground">—</p>
            </div>
            <p className={cn('text-sm leading-6', missingFx ? 'text-aviso' : 'text-muted-foreground')}>{missingFx
              ? 'Preencha a cotação para mostrar o resultado em reais sem misturar moedas.'
              : 'Preencha todos os valores e odds acima de 1. As comissões devem ficar entre 0% e menos de 100%; cashback, entre 0% e 100%.'}</p>
          </div>
        )}
        <p className="mt-5 border-t pt-4 text-xs leading-5 text-muted-foreground">
          A divisão automática equilibra o retorno antes das promoções. Cashback só conta como dinheiro se for pago em dinheiro; freebet fica separada. Cotações, limites e regras podem mudar. Nenhuma aposta é enviada.
        </p>
      </aside>
    </div>
  );
}
