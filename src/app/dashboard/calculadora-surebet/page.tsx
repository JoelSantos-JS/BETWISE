import { AdvancedSurebetCalculator } from '@/components/bets/advanced-surebet-calculator';

export default function CalculadoraSurebetPage() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-5">
      <section className="betwise-hero rounded-2xl border p-5 sm:p-7">
        <p className="betwise-eyebrow">Simulação</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Calculadora</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">Compare dois ou três resultados, com comissão, Back/Lay e promoções separadas do dinheiro.</p>
      </section>
      <AdvancedSurebetCalculator />
    </div>
  );
}
