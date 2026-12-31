"use client";

import { useEffect } from "react";
import dynamic from "next/dynamic";
import { ArrowUpRight, Plus } from "lucide-react";

import { EstadoVazio, Linha, Lista } from "@/components/base";
import { QuickResolveDialog } from "@/components/bets/quick-resolve-dialog";
import type { BetsWorkspaceState } from "@/components/dashboard/use-bets-workspace";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { normalizedHouse, recordedLegs, safeHouseUrl } from "@/lib/bankroll";

// Os formulários só aparecem num toque: ficam fora da abertura da página e são buscados logo depois, com a tela parada.
const abrirFormulario = () => import("@/components/bets/bet-form");
const abrirCasa = () => import("@/components/bookmakers/bookmaker-form");
const AbrindoFormulario = () => (
  <div className="space-y-2 p-6 pr-14">
    <DialogTitle>Abrindo…</DialogTitle>
    <DialogDescription role="status">Carregando o formulário.</DialogDescription>
  </div>
);
const FormularioFalhou = () => (
  <div className="space-y-2 p-6 pr-14">
    <DialogTitle>O formulário não abriu</DialogTitle>
    <DialogDescription>Confira a internet e recarregue a página.</DialogDescription>
  </div>
);
const BetForm = dynamic(() => abrirFormulario().then(m => m.BetForm, () => FormularioFalhou), { ssr: false, loading: AbrindoFormulario });
const BookmakerForm = dynamic(() => abrirCasa().then(m => m.BookmakerForm, () => FormularioFalhou), { ssr: false, loading: AbrindoFormulario });

export function DialogosApostas({ estado }: { estado: BetsWorkspaceState }) {
  const {
    betToEdit,
    setBetToEdit,
    betToDelete,
    setBetToDelete,
    betToResolve,
    setBetToResolve,
    isLoading,
    bookmakers,
    handleSaveBet,
    handleDeleteBet,
    handleQuickResolve,
    isHouseRegistryOpen,
    setIsHouseRegistryOpen,
    isBookmakerFormOpen,
    setIsBookmakerFormOpen,
    bookmakerToEdit,
    setBookmakerToEdit,
    handleOpenBookmakerForm,
    handleSaveBookmaker,
  } = estado;

  useEffect(() => {
    const adiantar = () => { void abrirFormulario().catch(() => {}); void abrirCasa().catch(() => {}); };
    if (typeof requestIdleCallback !== 'function') { const t = setTimeout(adiantar, 2500); return () => clearTimeout(t); }
    const id = requestIdleCallback(adiantar, { timeout: 6000 });
    return () => cancelIdleCallback(id);
  }, []);

  return (
    <>
      <Dialog
        open={!!betToEdit}
        onOpenChange={isOpen => {
          if (!isOpen) setBetToEdit(null);
        }}
      >
        <DialogContent
          className="max-h-[96svh] w-[calc(100vw-1rem)] max-w-2xl gap-0 overflow-hidden rounded-xl border-border bg-card p-0 sm:w-full [&>button[aria-label]]:min-h-10 [&>button[aria-label]]:min-w-10 [&>button:last-child]:grid [&>button:last-child]:size-10 [&>button:last-child]:place-items-center"
          onInteractOutside={(e) => e.preventDefault()}
        >
          {isLoading ? (
            <div className="space-y-2 p-6 pr-14">
              <DialogTitle>Editar aposta</DialogTitle>
              <DialogDescription role="status">
                Carregando cadastro de casas…
              </DialogDescription>
            </div>
          ) : (
            <BetForm
              key={betToEdit?.id}
              onSave={handleSaveBet}
              betToEdit={betToEdit}
              bookmakers={bookmakers.filter(h => h.directoryActive === true || (!!betToEdit && recordedLegs(betToEdit)
                .some(leg => leg.bookmakerId === h.id || (!leg.bookmakerId && normalizedHouse(leg.bookmaker) === normalizedHouse(h.name)))))}
              onCancel={() => setBetToEdit(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      <QuickResolveDialog
        bet={betToResolve}
        onOpenChange={(isOpen) => !isOpen && setBetToResolve(null)}
        onConfirm={handleQuickResolve}
      />

      <Dialog
        open={isHouseRegistryOpen}
        onOpenChange={setIsHouseRegistryOpen}
      >
        <DialogContent className="max-h-[90svh] w-[calc(100vw-1.5rem)] max-w-lg gap-5 overflow-y-auto overscroll-contain rounded-xl border-border bg-card p-5 sm:p-6 [&>button:last-child]:grid [&>button:last-child]:size-10 [&>button:last-child]:place-items-center">
          <DialogHeader className="min-w-0 space-y-2 pr-8 text-left">
            <DialogTitle className="text-xl font-semibold tracking-tight">
              Cadastro de casas
            </DialogTitle>
            <DialogDescription className="text-sm leading-6">
              Cadastre o nome e o link para vincular aos novos registros. As bancas antigas não aparecem no painel e o histórico continua salvo.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-medium">Casas cadastradas</h3>
            <Button
              type="button"
              className="min-h-11 gap-2"
              disabled={isLoading}
              onClick={() => handleOpenBookmakerForm()}
            >
              <Plus aria-hidden="true" className="size-4" />
              Adicionar casa
            </Button>
          </div>

          {isLoading ? (
            <p role="status" className="py-4 text-sm text-muted-foreground">
              Carregando cadastro de casas…
            </p>
          ) : bookmakers.some(h => h.directoryActive === true) ? (
            <Lista
              rotulo="Casas cadastradas"
              superficie={false}
              className="border-t"
            >
              {bookmakers.filter(h => h.directoryActive === true).map(h => {
                const url = safeHouseUrl(h.url);
                return (
                  <Linha
                    key={h.id}
                    titulo={h.name}
                    acoes={
                      <>
                        {url && (
                          <a
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="acao-discreta"
                            aria-label={`Abrir link de ${h.name} em uma nova aba`}
                          >
                            Abrir link
                            <ArrowUpRight aria-hidden="true" className="size-4" />
                          </a>
                        )}
                        <button
                          type="button"
                          className="acao-discreta text-foreground"
                          aria-label={`Editar ${h.name}`}
                          onClick={() => handleOpenBookmakerForm(h)}
                        >
                          Editar
                        </button>
                      </>
                    }
                  />
                );
              })}
            </Lista>
          ) : (
            <EstadoVazio titulo="Nenhuma casa cadastrada na lista atual." />
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={isBookmakerFormOpen}
        onOpenChange={isOpen => {
          if (!isOpen) { setIsBookmakerFormOpen(false); setBookmakerToEdit(null); }
        }}
      >
        <DialogContent
          className="max-h-[94svh] w-[calc(100vw-1.5rem)] max-w-md overflow-y-auto overscroll-contain rounded-xl border-border bg-card p-0 [&>button:last-child]:grid [&>button:last-child]:size-10 [&>button:last-child]:place-items-center"
          onInteractOutside={(e) => e.preventDefault()}
        >
          <BookmakerForm
            onSave={handleSaveBookmaker}
            bookmakerToEdit={bookmakerToEdit}
            onCancel={() => { setIsBookmakerFormOpen(false); setBookmakerToEdit(null); }}
          />
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={!!betToDelete}
        onOpenChange={(isOpen) => !isOpen && setBetToDelete(null)}
      >
        <AlertDialogContent className="max-h-[92svh] w-[calc(100vw-1.5rem)] max-w-md gap-6 overflow-y-auto rounded-xl border-border bg-card p-5 sm:p-6">
          <AlertDialogHeader className="space-y-3 text-left">
            <AlertDialogTitle className="text-xl font-semibold tracking-tight">
              Você tem certeza?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-sm leading-6">
              Essa ação não pode ser desfeita. Isso excluirá permanentemente a aposta em{" "}
              <strong className="font-medium text-foreground [overflow-wrap:anywhere]">
                &quot;{betToDelete?.event}&quot;
              </strong>.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <AlertDialogFooter className="gap-3 sm:justify-between sm:space-x-0">
            <AlertDialogCancel className="mt-0 min-h-11 border-0 bg-muted">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11 bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => betToDelete && handleDeleteBet(betToDelete.id)}
            >
              Sim, excluir aposta
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
