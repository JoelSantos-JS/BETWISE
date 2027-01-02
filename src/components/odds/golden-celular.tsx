"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Smartphone } from "lucide-react";

import { Button } from "@/components/ui/button";
import { auth } from "@/lib/firebase";
import { ehExemplo } from "@/lib/odds/base";
import { deviceId, isPhone, markGolden, releaseDevice, subscribeDevice } from "@/lib/pwa/push-client";

interface Situacao {
  ligado: boolean;
  celulares: { id: string; aparelho: string }[];
  enviados?: number;
}

/** Na área de exemplo nada é gravado nem enviado: a situação fica só na página. */
const EXEMPLO = "exemplo";

async function pedir(corpo?: object): Promise<Situacao> {
  await auth.authStateReady();
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error("Entre de novo para mudar o aviso.");
  const r = await fetch("/api/golden/celular", {
    method: corpo ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, ...(corpo && { "Content-Type": "application/json" }) },
    body: corpo && JSON.stringify(corpo),
    cache: "no-store",
  });
  const resposta = await r.json().catch(() => null);
  if (!r.ok) throw new Error(resposta?.erro ?? "O servidor não respondeu.");
  return resposta;
}

/** A Golden de 1,50 a 2,00 no celular. O botão "Aviso ligado" manda nela; aqui se cadastra o aparelho. */
export function useGoldenCelular() {
  const exemplo = ehExemplo(usePathname());
  const [situacao, definirSituacao] = useState<Situacao | null>(null);
  const [celular, definirCelular] = useState(false);
  const [aqui, definirAqui] = useState<string | null>(null);
  const [ocupado, definirOcupado] = useState(false);
  const [mensagem, definirMensagem] = useState("");
  const [falhou, definirFalhou] = useState(false);
  const montado = useRef(false);

  useEffect(() => {
    montado.current = true;
    definirCelular(isPhone());
    if (exemplo) {
      definirSituacao({ ligado: false, celulares: [] });
    } else {
      void Promise.all([pedir(), deviceId().catch(() => null)])
        .then(([s, id]) => {
          if (!montado.current) return;
          definirSituacao(s);
          definirAqui(id);
          if (isPhone()) markGolden(s.celulares.some((c) => c.id === id));
        })
        .catch(() => { if (montado.current) definirFalhou(true); });
    }
    return () => { montado.current = false; };
  }, [exemplo]);

  const fazer = useCallback(async (acao: () => Promise<string>) => {
    definirOcupado(true);
    definirMensagem("");
    try {
      const texto = await acao();
      if (montado.current) definirMensagem(texto);
    } catch (erro) {
      if (montado.current) definirMensagem(erro instanceof Error && erro.message ? erro.message : "Não consegui mudar o aviso agora.");
    } finally {
      if (montado.current) definirOcupado(false);
    }
  }, []);

  const mudar = (corpo: object, noExemplo: Situacao) =>
    (exemplo ? Promise.resolve(noExemplo) : pedir(corpo)).then((s) => { if (montado.current) definirSituacao(s); return s; });

  const cadastrar = () => fazer(async () => {
    if (exemplo) {
      definirAqui(EXEMPLO);
      await mudar({}, { ligado: true, celulares: [{ id: EXEMPLO, aparelho: "Android · navegador" }] });
      return "Exemplo: nada foi gravado.";
    }
    const r = await subscribeDevice();
    if ("error" in r) return r.error;
    markGolden(true);
    try {
      await mudar({ acao: "cadastrar", celular: { endpoint: r.endpoint, keys: r.keys, aparelho: r.device } }, { ligado: true, celulares: [] });
    } catch (erro) { markGolden(false); throw erro; }
    definirAqui(r.id);
    return "Pronto: a Golden chega neste celular. Toque em Testar para ver.";
  });

  const tirar = (id: string) => fazer(async () => {
    await mudar({ acao: "tirar", id }, { ligado: true, celulares: [] });
    if (id === aqui && !exemplo) {
      markGolden(false);
      if (auth.currentUser) await releaseDevice(auth.currentUser.uid).catch(() => undefined);
    }
    return "Celular tirado do aviso.";
  });

  const testar = () => fazer(async () => {
    if (exemplo) return "No site, um aviso de teste chega agora no celular.";
    const s = await mudar({ acao: "testar" }, { ligado: true, celulares: [] });
    return s.enviados ? "Teste enviado. Deve chegar em segundos." : "O teste não chegou a nenhum celular. Cadastre de novo pelo celular.";
  });

  /** O botão do aviso liga e desliga junto, quando já há celular cadastrado. */
  const acompanhar = (ligado: boolean) => {
    if (!situacao?.celulares.length || situacao.ligado === ligado) return;
    void fazer(async () => { await mudar({ acao: ligado ? "ligar" : "desligar" }, { ...situacao, ligado }); return ""; });
  };

  return { situacao, celular, aqui, ocupado, mensagem, falhou, cadastrar, tirar, testar, acompanhar };
}

const acao = "link-acao min-h-9 text-sm disabled:opacity-60";

export function GoldenCelular({ golden, ligado }: { golden: ReturnType<typeof useGoldenCelular>; ligado: boolean }) {
  const { situacao, celular, aqui, ocupado, mensagem, falhou, cadastrar, tirar, testar, acompanhar } = golden;

  if (falhou) {
    return ligado ? (
      <p className="max-w-72 text-xs leading-5 text-muted-foreground sm:text-right">Não consegui ver o aviso no celular agora.</p>
    ) : null;
  }
  // No PC sem o aviso ligado não há o que mostrar; no celular o cadastro fica sempre à mão
  if (!situacao || (!celular && !ligado && !situacao.celulares.length)) return null;

  const daqui = situacao.celulares.find((c) => c.id === aqui);

  return (
    <div className="w-full min-w-0 rounded-xl sm:max-w-80 bg-card px-3.5 py-3 text-left">
      <p className="flex items-center gap-2 text-sm font-semibold leading-5">
        <Smartphone aria-hidden="true" className="size-4 shrink-0 text-primary" />
        Golden no celular
      </p>

      <p className="mt-1 text-sm leading-5 text-muted-foreground">
        {!situacao.celulares.length
          ? celular
            ? "Receba a Golden nova de 1,50 a 2,00 aqui, mesmo com o site fechado."
            : "Nenhum celular cadastrado. Abra esta página no celular e toque em Receber neste celular."
          : situacao.ligado
            ? "Golden nova de 1,50 a 2,00 chega mesmo com o site fechado."
            : "Desligado. Nenhuma Golden chega no celular."}
      </p>

      {situacao.celulares.length > 0 && (
        <ul className="mt-1.5 text-sm leading-5">
          {situacao.celulares.map((c) => (
            <li key={c.id} className="flex min-w-0 flex-wrap items-center justify-between gap-x-3">
              <span className="min-w-0 font-medium">{c.id === aqui ? "Este celular" : c.aparelho}</span>
              <button type="button" className={acao} disabled={ocupado} onClick={() => void tirar(c.id)} aria-label={`Tirar do aviso: ${c.id === aqui ? "este celular" : c.aparelho}`}>
                Tirar
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-x-4">
        {celular && !daqui && (
          <Button type="button" variant="secondary" className="mt-2.5 min-h-11 w-full rounded-full font-semibold" disabled={ocupado} onClick={() => void cadastrar()}>
            {ocupado ? "Cadastrando…" : "Receber neste celular"}
          </Button>
        )}
        {situacao.celulares.length > 0 && !situacao.ligado && (
          <button type="button" className={`${acao} font-semibold`} disabled={ocupado} onClick={() => acompanhar(true)}>Ligar no celular</button>
        )}
        {situacao.celulares.length > 0 && situacao.ligado && (
          <button type="button" className={acao} disabled={ocupado} onClick={() => void testar()}>Testar</button>
        )}
        {situacao.celulares.length > 0 && situacao.ligado && !ligado && (
          <button type="button" className={acao} disabled={ocupado} onClick={() => acompanhar(false)}>Desligar</button>
        )}
      </div>

      {mensagem && <p role="status" className="mt-1 text-xs leading-5 text-foreground">{mensagem}</p>}
    </div>
  );
}
