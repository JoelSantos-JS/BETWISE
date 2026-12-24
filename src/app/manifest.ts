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
    shortcuts: [
      { name: 'Ao vivo', short_name: 'Ao vivo', url: '/dashboard/ao-vivo', icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }] },
      { name: 'Registrar aposta', short_name: 'Registrar', url: '/dashboard/add-bet', icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }] },
    ],
    // Android: "Compartilhar" na galeria ou no app da casa manda os prints direto para a fila de apostas.
    share_target: {
      action: '/compartilhar', method: 'post', enctype: 'multipart/form-data',
      params: { title: 'title', text: 'text', url: 'url', files: [{ name: 'prints', accept: ['image/*'] }] },
    },
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
