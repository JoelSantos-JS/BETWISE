"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2 } from "lucide-react";

import { safeHouseUrl } from "@/lib/bankroll";
import type { Bookmaker } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";

const bookmakerSchema = z.object({
  name: z.string().trim().min(2, "O nome deve ter pelo menos 2 caracteres."),
  url: z.string().trim().refine(v => !v || !!safeHouseUrl(v), 'Use um link com https:// ou http://.'),
});

interface BookmakerFormProps {
  onSave: (bookmaker: Pick<Bookmaker, "name" | "url">) => Promise<void> | void;
  bookmakerToEdit?: Bookmaker | null;
  onCancel: () => void;
}

export function BookmakerForm({ onSave, bookmakerToEdit, onCancel }: BookmakerFormProps) {
  const form = useForm<z.infer<typeof bookmakerSchema>>({
    resolver: zodResolver(bookmakerSchema),
    defaultValues: bookmakerToEdit
      ? {
          name: bookmakerToEdit.name,
          url: bookmakerToEdit.url ?? "",
        }
      : {
          name: "",
          url: "",
        },
  });

  const {
    control,
    handleSubmit,
    formState: { isSubmitting },
  } = form;

  const onSubmit = (data: z.infer<typeof bookmakerSchema>) => onSave({ name: data.name, url: safeHouseUrl(data.url) });

  return (
    <>
      <DialogHeader className="min-w-0 space-y-2 px-4 pb-2 pr-12 pt-5 text-left sm:px-6 sm:pr-12 sm:pt-6">
        <DialogTitle className="text-lg font-semibold leading-tight tracking-tight sm:text-xl">
          {bookmakerToEdit ? "Editar Casa de Apostas" : "Adicionar Nova Casa"}
        </DialogTitle>
        <DialogDescription className="text-sm leading-5 text-muted-foreground">
          O nome do cadastro é usado para vincular as pernas da aposta ao ID correto.
        </DialogDescription>
      </DialogHeader>

      <Form {...form}>
        <form
          onSubmit={handleSubmit(onSubmit)}
          className="flex min-h-0 min-w-0 flex-col [&_label.text-destructive]:text-perda [&_p.text-destructive]:text-perda"
        >
          <div className="min-w-0 space-y-5 px-4 pb-6 pt-3 sm:px-6">
            <FormField
              control={control}
              name="name"
              render={({ field }) => (
                <FormItem className="min-w-0">
                  <FormLabel>Nome da Casa</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      className="h-11 min-w-0 bg-background text-base sm:text-sm"
                      placeholder="Ex: Bet365"
                    />
                  </FormControl>
                  <FormMessage className="text-sm leading-5 text-perda" />
                </FormItem>
              )}
            />

            <FormField control={control} name="url" render={({ field }) => (
              <FormItem className="min-w-0">
                <FormLabel>
                  Link da casa <span className="font-normal text-muted-foreground">(opcional)</span>
                </FormLabel>
                <FormControl>
                  <Input
                    type="url"
                    inputMode="url"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    className="h-11 min-w-0 bg-background text-base sm:text-sm"
                    placeholder="https://exemplo.com.br"
                    {...field}
                  />
                </FormControl>
                <FormMessage className="text-sm leading-5 text-perda" />
              </FormItem>
            )} />
          </div>

          <DialogFooter className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] items-center gap-2 border-t px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:flex sm:justify-end sm:space-x-0 sm:px-6 sm:pb-5">
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 min-w-0 px-2 text-muted-foreground sm:mr-auto sm:px-3"
              onClick={onCancel}
              disabled={isSubmitting}
            >
              Cancelar
            </Button>

            <Button
              type="submit"
              className="min-h-11 min-w-0 whitespace-normal px-3 font-semibold sm:px-5"
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <>
                  <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                  <span className="sr-only">Salvando…</span>
                </>
              ) : bookmakerToEdit ? "Salvar alterações" : "Adicionar Casa"}
            </Button>
          </DialogFooter>
        </form>
      </Form>
    </>
  );
}
