import { NextRequest, NextResponse } from 'next/server';

// O service worker atende este endereço no aparelho (public/sw.js). Só chega aqui se ele ainda não estiver ligado:
// os prints não são lidos nem guardados no servidor.
export async function POST(req: NextRequest) {
  return NextResponse.redirect(new URL('/dashboard/add-bet?compartilhado=falhou', req.url), 303);
}
export async function GET(req: NextRequest) {
  return NextResponse.redirect(new URL('/dashboard/add-bet', req.url), 303);
}
