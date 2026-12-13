import type { MetadataRoute } from 'next';

// Webapp instalável: no Android, "Instalar app"; no iPhone, Compartilhar > Adicionar à Tela de Início.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/dashboard',
    name: 'BetWise',
    short_name: 'BetWise',
    description: 'Registre apostas, acompanhe a operação e receba o resultado no celular.',
    start_url: '/dashboard/operacao',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#0f141a',
    theme_color: '#0f141a',
    lang: 'pt-BR',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
