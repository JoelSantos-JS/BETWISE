// Abre o site ligado só no Firebase de mentira e no servidor de odds de exemplo.
import { spawn } from 'node:child_process';
const env = { ...process.env, NEXT_PUBLIC_FIREBASE_TESTE: '1', ODDS_API_URL: process.env.ODDS_API_URL ?? 'http://127.0.0.1:4020', ODDS_API_TOKEN: process.env.ODDS_API_TOKEN ?? 'exemplo-local-sem-valor-nenhum-0000' };
spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '--turbopack', '-p', process.env.PORT ?? '9102'], { stdio: 'inherit', env });
