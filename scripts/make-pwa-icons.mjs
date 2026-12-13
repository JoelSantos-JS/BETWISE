// Gera os ícones do webapp (public/icons). Rodar: node scripts/make-pwa-icons.mjs
import sharp from 'sharp';
const pulse = 'M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2';
const svg = (size, { round, scale }) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">
  <rect width="100" height="100" rx="${round ? 22 : 0}" fill="#0f141a"/>
  <rect x="${50 - scale / 2}" y="${50 - scale / 2}" width="${scale}" height="${scale}" rx="${scale * 0.24}" fill="#6ae7b7"/>
  <g transform="translate(${50 - scale * 0.32} ${50 - scale * 0.32}) scale(${scale * 0.64 / 24})" fill="none" stroke="#0d211a" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="${pulse}"/></g>
</svg>`;
const jobs = [
  ['icon-192.png', 192, { round: true, scale: 70 }],
  ['icon-512.png', 512, { round: true, scale: 70 }],
  ['maskable-512.png', 512, { round: false, scale: 56 }],
  ['apple-touch-icon.png', 180, { round: false, scale: 70 }],
];
for (const [name, size, opt] of jobs) await sharp(Buffer.from(svg(size, opt))).png().toFile(`public/icons/${name}`);
// Selo do Android: só a silhueta branca em fundo transparente.
await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24"><path d="${pulse}" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`)).png().toFile('public/icons/badge-96.png');
console.log('ok');
