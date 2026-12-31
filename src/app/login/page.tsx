"use client";

import { useEffect, useState } from 'react';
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
  password: z.string().min(1, { message: 'A senha é obrigatória.' }),
});

export default function LoginPage() {
  const router = useRouter();
  const { login, user, loading } = useAuth();
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState(false);

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  useEffect(() => {
    if (!loading && user) router.replace('/dashboard');
  }, [loading, user, router]);

  const onSubmit = async (values: z.infer<typeof formSchema>) => {
    setIsLoading(true);
    try {
      await login(values.email, values.password);
      toast({ title: 'Login bem-sucedido!', description: 'Bem-vindo de volta.' });
      router.replace('/dashboard');
    } catch (error: any) {
      console.error(error);
      const errorCode = error.code;
      let errorMessage = 'Ocorreu um erro ao fazer login.';
      if (errorCode === 'auth/user-not-found' || errorCode === 'auth/wrong-password' || errorCode === 'auth/invalid-credential') {
        errorMessage = 'Email ou senha inválidos. Por favor, tente novamente.';
      }
      toast({
        variant: 'destructive',
        title: 'Falha no Login',
        description: errorMessage,
      });
    } finally {
        setIsLoading(false);
    }
  };

  if (loading || user) {
    return (
      <AuthShell>
        <div role="status" aria-busy="true" className="flex min-h-24 items-center gap-3 text-sm text-muted-foreground">
          <Loader2 aria-hidden="true" className="size-5 shrink-0 animate-spin" />
          Restaurando sessão…
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <div className="min-w-0 space-y-7">
        <Cabecalho
          titulo="Entrar"
          descricao="Entre para consultar seus registros e resultados."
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
                    <Input type="password" autoComplete="current-password" placeholder="Sua senha" {...field} className="h-12 bg-card px-3.5 text-base shadow-none sm:text-sm" />
                  </FormControl>
                  <FormMessage className="text-sm leading-5 text-perda" />
                </FormItem>
              )}
            />
            <div className="pt-2">
              <Button type="submit" className="h-12 w-full gap-2 text-[15px] font-semibold shadow-none" disabled={isLoading}>
                {isLoading ? <><Loader2 aria-hidden="true" className="size-4 animate-spin" /><span role="status">Entrando…</span></> : "Entrar"}
              </Button>
            </div>
          </form>
        </Form>
        <p className="flex min-w-0 flex-wrap items-center justify-center gap-x-1.5 text-center text-sm text-muted-foreground">
          Não tem uma conta?{' '}
          <Link href="/signup" className="link-acao underline decoration-muted-foreground underline-offset-4">
            Cadastre-se
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
