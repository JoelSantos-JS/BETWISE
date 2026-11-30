import type {Metadata} from 'next';
import './globals.css';
import { Toaster } from "@/components/ui/toaster"
import { AuthProvider } from '@/context/auth-context';
import { BetProvider } from '@/context/bet-provider';

export const metadata: Metadata = {
  title: 'BetWise | Controle de apostas',
  description: 'Registre apostas e acompanhe suas bancas e resultados.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className="dark" suppressHydrationWarning>
      <body suppressHydrationWarning className="font-body antialiased bg-background">
        <AuthProvider>
          <BetProvider loadHistory={false}>
            {children}
          </BetProvider>
        </AuthProvider>
        <Toaster />
      </body>
    </html>
  );
}
