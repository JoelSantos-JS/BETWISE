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
      <DialogHeader className="p-6 pb-4">
        <DialogTitle>{bookmakerToEdit ? "Editar Casa de Apostas" : "Adicionar Nova Casa"}</DialogTitle>
        <DialogDescription>
          O nome do cadastro é usado para vincular as pernas da aposta ao ID correto.
        </DialogDescription>
      </DialogHeader>
      <Form {...form}>
        <form onSubmit={handleSubmit(onSubmit)}>
          <div className="space-y-4 px-6 py-2">
            <FormField
              control={control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Nome da Casa</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder="Ex: Bet365" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField control={control} name="url" render={({ field }) => (
              <FormItem>
                <FormLabel>Link da casa (opcional)</FormLabel>
                <FormControl><Input type="url" placeholder="https://exemplo.com.br" {...field} /></FormControl>
                <FormMessage />
              </FormItem>
            )} />
          </div>
          <DialogFooter className="p-6 pt-4 border-t">
            <Button type="button" variant="ghost" onClick={onCancel} disabled={isSubmitting}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="animate-spin" /> : bookmakerToEdit ? "Salvar alterações" : "Adicionar Casa"}
            </Button>
          </DialogFooter>
        </form>
      </Form>
    </>
  );
}
