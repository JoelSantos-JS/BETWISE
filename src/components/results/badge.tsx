'use client';

import { useState } from 'react';

import { cn } from '@/lib/utils';

const short = (name: string) => name.replace(/[^\p{L}\p{N} ]/gu, '').split(' ').filter(Boolean).map(w => w[0]).join('').slice(0, 3).toUpperCase() || name.slice(0, 3).toUpperCase();

/** Imagem redonda (escudo ou foto) que cai para as iniciais quando falta ou não carrega. */
export function Badge({ src, name, className, photo = false }: { src: string | null | undefined; name: string; className?: string; photo?: boolean }) {
  const [failed, setFailed] = useState<string | null>(null);
  const ok = src && failed !== src;
  return (
    <span className={cn('flex items-center justify-center overflow-hidden rounded-full bg-muted font-semibold text-muted-foreground', className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {ok ? <img src={src} alt="" loading="lazy" onError={() => setFailed(src)} className={photo ? 'h-full w-full object-cover object-top' : 'h-[72%] w-[72%] object-contain'} />
        : short(name)}
    </span>
  );
}
