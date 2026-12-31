"use client";

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AuthShell } from '@/components/layout/auth-shell';
import { useAuth } from '@/context/auth-context';
import { Button } from '@/components/ui/button';
import { Cabecalho } from '@/components/base';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { Loader2 } from 'lucide-react';

const formSchema = z.object({
  email: z.string().email({ message: 'Por favor, insira um email válido.' }),
  password: z.string().min(6, { message: 'A senha deve ter pelo menos 6 caracteres.' }),
  confirmPassword: z.string()
}).refine(data => data.password === data.confirmPassword, {
    message: "As senhas não coincidem.",
    path: ["confirmPassword"],
});

export default function SignUpPage() {
  const router = useRouter();
  const { signup } = useAuth();
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState(false);

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      email: '',
      password: '',
      confirmPassword: '',
    },
  });

  const onSubmit = async (values: z.infer<typeof formSchema>) => {
    setIsLoading(true);
    try {
      await signup(values.email, values.password);
      toast({
        title: 'Cadastro realizado com sucesso!',
        description: 'Você será redirecionado para o painel.',
      });
      router.push('/dashboard');
    } catch (error: any) {
        console.error(error);
        const errorCode = error.code;
        let errorMessage = 'Ocorreu um erro ao criar a conta.';
        if (errorCode === 'auth/email-already-in-use') {
            errorMessage = 'Este email já está em uso. Redirecionando para o login...';
             toast({
                variant: 'destructive',
                title: 'Email já cadastrado',
                description: errorMessage,
            });
            setTimeout(() => router.push('/login'), 2000);
        } else {
            toast({
                variant: 'destructive',
                title: 'Falha no Cadastro',
                description: errorMessage,
            });
        }
    } finally {
        setIsLoading(false);
    }
  };

  return (
    <AuthShell>
      <div className="min-w-0 space-y-7">
        <Cabecalho
          titulo="Criar conta"
          descricao="Crie seu acesso para organizar o histórico e acompanhar a banca."
        />
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="min-w-0 space-y-5" aria-busy={isLoading}>
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem className="min-w-0 space-y-2">
                  <FormLabel className="text-sm font-medium leading-5">Email</FormLabel>
                  <FormControl>
                    <Input type="email" autoComplete="email" placeholder="seu@email.com" {...field} className="h-12 bg-card px-3.5 text-base shadow-none sm:text-sm" />
                  </FormControl>
                  <FormMessage className="text-sm leading-5 text-perda" />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem className="min-w-0 space-y-2">
                  <FormLabel className="text-sm font-medium leading-5">Senha</FormLabel>
                  <FormControl>
                    <Input type="password" autoComplete="new-password" placeholder="Mínimo 6 caracteres" {...field} className="h-12 bg-card px-3.5 text-base shadow-none sm:text-sm" />
                  </FormControl>
                  <FormMessage className="text-sm leading-5 text-perda" />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="confirmPassword"
              render={({ field }) => (
                <FormItem className="min-w-0 space-y-2">
                  <FormLabel className="text-sm font-medium leading-5">Confirmar Senha</FormLabel>
                  <FormControl>
                    <Input type="password" autoComplete="new-password" placeholder="Confirme sua senha" {...field} className="h-12 bg-card px-3.5 text-base shadow-none sm:text-sm" />
                  </FormControl>
                  <FormMessage className="text-sm leading-5 text-perda" />
                </FormItem>
              )}
            />
            <div className="pt-2">
              <Button type="submit" className="h-12 w-full gap-2 text-[15px] font-semibold shadow-none" disabled={isLoading}>
                {isLoading ? <><Loader2 aria-hidden="true" className="size-4 animate-spin" /><span role="status">Criando conta…</span></> : "Criar conta"}
              </Button>
            </div>
          </form>
        </Form>
        <p className="flex min-w-0 flex-wrap items-center justify-center gap-x-1.5 text-center text-sm text-muted-foreground">
          Já tem uma conta?{" "}
          <Link href="/login" className="link-acao underline decoration-muted-foreground underline-offset-4">
            Faça login
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
