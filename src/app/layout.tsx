import type {Metadata, Viewport} from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { Toaster } from "@/components/ui/toaster"
import { AuthProvider } from '@/context/auth-context';
import { BetProvider } from '@/context/bet-provider';
import { ServiceWorkerRegister } from '@/components/pwa/service-worker-register';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'BetWise | Controle de apostas',
  description: 'Registre apostas e acompanhe suas bancas e resultados.',
  applicationName: 'BetWise',
  appleWebApp: { capable: true, title: 'BetWise', statusBarStyle: 'black-translucent' },
  icons: { apple: '/icons/apple-touch-icon.png' },
};

export const viewport: Viewport = { themeColor: '#08090d', colorScheme: 'dark' };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={`dark ${inter.variable}`} suppressHydrationWarning>
      <body suppressHydrationWarning className="font-body antialiased bg-background">
        <AuthProvider>
          <BetProvider loadHistory={false}>
            {children}
          </BetProvider>
        </AuthProvider>
        <Toaster />
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
