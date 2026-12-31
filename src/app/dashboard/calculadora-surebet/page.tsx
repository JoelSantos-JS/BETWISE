import { AdvancedSurebetCalculator } from '@/components/bets/advanced-surebet-calculator';
import { Cabecalho } from '@/components/base';

export default function CalculadoraSurebetPage() {
  return (
    <div className="pagina w-full max-w-[1360px]">
      <Cabecalho
        titulo="Calculadora"
        descricao={
          <>
            <span className="sr-only">Simulação. </span>
            Compare dois ou três resultados, com comissão, Back/Lay e promoções separadas do dinheiro.
          </>
        }
      />
      <AdvancedSurebetCalculator />
    </div>
  );
}
