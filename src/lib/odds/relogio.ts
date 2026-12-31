/**
 * setTimeout que continua no horário com a aba em segundo plano.
 * Depois de 5 minutos escondida, o navegador só deixa um setTimeout por minuto, e o aviso de Super Odds
 * chegaria atrasado. O relógio de um worker não sofre esse limite. Sem worker, usa o setTimeout comum.
 */
type Volta = () => void;
let trabalhador: Worker | null | undefined;
let proximo = 1;
const esperas = new Map<number, Volta>();

function abrir(): Worker | null {
  if (trabalhador !== undefined) return trabalhador;
  try {
    const codigo =
      "const t=new Map();onmessage=e=>{const{id,ms}=e.data;if(ms==null){clearTimeout(t.get(id));t.delete(id);return}" +
      "t.set(id,setTimeout(()=>{t.delete(id);postMessage(id)},ms))}";
    const endereco = URL.createObjectURL(new Blob([codigo], { type: "text/javascript" }));
    trabalhador = new Worker(endereco);
    trabalhador.onmessage = (e: MessageEvent<number>) => {
      const volta = esperas.get(e.data);
      esperas.delete(e.data);
      volta?.();
    };
    trabalhador.onerror = () => {
      // O worker não abriu: quem estava esperando volta agora, e o resto usa o relógio comum
      trabalhador = null;
      const paradas = [...esperas.values()];
      esperas.clear();
      paradas.forEach((volta) => volta());
    };
  } catch {
    trabalhador = null;
  }
  return trabalhador;
}

/** Agenda e devolve a função que cancela. */
export function agendar(volta: Volta, ms: number): Volta {
  const w = abrir();
  if (!w) {
    const t = setTimeout(volta, ms);
    return () => clearTimeout(t);
  }
  const id = proximo++;
  esperas.set(id, volta);
  w.postMessage({ id, ms });
  return () => {
    esperas.delete(id);
    w.postMessage({ id });
  };
}
