"use client";

import { useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building } from "lucide-react";

import {
  Cabecalho,
  Carregando,
  EstadoVazio,
  Secao,
} from "@/components/base";
import { Button } from "@/components/ui/button";
import { QuickEntry } from "@/components/bets/quick-entry";
import { BetForm } from "@/components/bets/bet-form";
import { DialogosApostas } from "@/components/dashboard/dialogos-apostas";
import { useBetsWorkspace } from "@/components/dashboard/use-bets-workspace";

export function RegistrarAposta() {
  const router = useRouter();
  const formBusy = useRef<(() => boolean) | null>(null);
  const estado = useBetsWorkspace('register');

  const {
    authLoading,
    user,
    isLoading,
    uid,
    activeHouses,
    loadHouses,
    handleSaveBet,
    prefill,
    setPrefill,
  } = estado;

  if (authLoading) {
    return (
      <Carregando
        rotulo="Carregando o cadastro de apostas…"
        linhas={4}
        className="mx-auto w-full max-w-4xl"
      />
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-[calc(100dvh-10rem)] items-center justify-center">
        <EstadoVazio
          titulo="Acesso Restrito"
          descricao="Você precisa estar autenticado para acessar o painel."
          acao={
            <Button asChild className="min-h-11">
              <Link href="/login">Entrar no BetWise</Link>
            </Button>
          }
          className="superficie w-full max-w-lg px-6 py-10"
        />
      </div>
    );
  }

  return (
    <>
      <div className="mx-auto w-full min-w-0 max-w-4xl space-y-4">
        <div className="min-w-0 space-y-3">
          <Cabecalho
            titulo="Registrar aposta"
            descricao={
              <>
                <span className="sr-only">Diário de apostas. </span>
                Um print preenche o formulário abaixo.
                Vários prints, fala ou texto viram uma fila para conferir.
              </>
            }
            acoes={
              <button
                type="button"
                className="acao-discreta -ml-2 sm:-ml-0 sm:-mr-2"
                disabled={isLoading}
                onClick={() => estado.setIsHouseRegistryOpen(true)}
              >
                <Building aria-hidden="true" className="size-4" />
                Cadastro de casas
              </button>
            }
          />

          {!isLoading && (
            <section aria-label="Entrada rápida" className="min-w-0">
              <QuickEntry
                className="entrada-rapida w-full"
                uid={uid}
                houses={activeHouses}
                loadHouses={loadHouses}
                onSave={handleSaveBet}
                onOpenForm={setPrefill}
                formBusy={() => formBusy.current?.() ?? false}
              />
            </section>
          )}
        </div>

        {isLoading ? (
          <div className="space-y-4">
            <p role="status" className="text-sm text-muted-foreground">
              Carregando cadastro de casas…
            </p>
            <Carregando
              rotulo="Carregando formulário…"
              linhas={4}
            />
          </div>
        ) : (
          <>
            {activeHouses.length === 0 && (
              <EstadoVazio
                titulo="Nenhuma casa cadastrada"
                descricao="Cadastre uma casa para vinculá-la à aposta."
                className="min-h-0 flex-row flex-wrap justify-start gap-x-3 border-y px-0 py-1 text-left [&>div]:mt-0"
                acao={
                  <button
                    type="button"
                    className="link-acao"
                    onClick={() => estado.setIsHouseRegistryOpen(true)}
                  >
                    Cadastro de casas
                  </button>
                }
              />
            )}

            <Secao
              titulo="Dados da aposta"
              conteudoClassName="superficie"
            >
              <BetForm
                presentation="page"
                prefill={prefill}
                busyRef={formBusy}
                onSave={handleSaveBet}
                bookmakers={activeHouses}
                onCancel={() => router.push('/dashboard/minhas-apostas')}
              />
            </Secao>
          </>
        )}
      </div>

      <DialogosApostas estado={estado} />
    </>
  );
}
