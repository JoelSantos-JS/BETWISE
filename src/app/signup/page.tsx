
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
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from '@/components/ui/card';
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
        <Card className="rounded-2xl shadow-xl">
            <CardHeader className="space-y-1">
            <h1 className="text-3xl font-semibold tracking-tight">Criar conta</h1>
            <CardDescription>Crie seu acesso para organizar o histórico e acompanhar a banca.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
                <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                    <FormField
                        control={form.control}
                        name="email"
                        render={({ field }) => (
                        <FormItem>
                            <FormLabel>Email</FormLabel>
                            <FormControl>
                            <Input type="email" autoComplete="email" placeholder="seu@email.com" {...field} />
                            </FormControl>
                            <FormMessage />
                        </FormItem>
                        )}
                    />
                    <FormField
                        control={form.control}
                        name="password"
                        render={({ field }) => (
                        <FormItem>
                            <FormLabel>Senha</FormLabel>
                            <FormControl>
                            <Input type="password" autoComplete="new-password" placeholder="Mínimo 6 caracteres" {...field} />
                            </FormControl>
                            <FormMessage />
                        </FormItem>
                        )}
                    />
                     <FormField
                        control={form.control}
                        name="confirmPassword"
                        render={({ field }) => (
                        <FormItem>
                            <FormLabel>Confirmar Senha</FormLabel>
                            <FormControl>
                            <Input type="password" autoComplete="new-password" placeholder="Confirme sua senha" {...field} />
                            </FormControl>
                            <FormMessage />
                        </FormItem>
                        )}
                    />
                    <Button type="submit" className="h-11 w-full" disabled={isLoading}>
                        {isLoading ? <Loader2 className="animate-spin" /> : "Criar conta"}
                    </Button>
                    </form>
                </Form>
            </CardContent>
            <CardFooter>
                 <p className="w-full text-center text-sm text-muted-foreground">
                    Já tem uma conta?{" "}
                    <Link href="/login" className="font-medium text-primary hover:underline">
                        Faça login
                    </Link>
                </p>
            </CardFooter>
        </Card>
    </AuthShell>
  );
}
