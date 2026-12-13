// Firebase Admin no servidor (Vercel). Precisa da chave da conta de serviço em FIREBASE_SERVICE_ACCOUNT
// (o JSON baixado no console do Firebase, inteiro ou em base64). Nunca vai para o navegador.
import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

let app: App | null | undefined;
let firestore: Firestore | undefined;

function serviceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (!raw) return null;
  try {
    const json = JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
    if (!json.client_email || !json.private_key) return null;
    return { projectId: json.project_id, clientEmail: json.client_email, privateKey: String(json.private_key).replace(/\\n/g, '\n') };
  } catch { return null; }
}

export function adminApp(): App | null {
  if (app !== undefined) return app;
  const account = serviceAccount();
  app = account ? getApps()[0] ?? initializeApp({ credential: cert(account), projectId: account.projectId }) : null;
  return app;
}

export function adminDb(): Firestore | null {
  const a = adminApp();
  if (!a) return null;
  if (!firestore) { firestore = getFirestore(a); firestore.settings({ ignoreUndefinedProperties: true }); }
  return firestore;
}

/** uid de quem chamou, pelo token do Firebase Auth no cabeçalho Authorization. */
export async function callerUid(req: Request): Promise<string | null> {
  const a = adminApp();
  const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
  if (!a || !token) return null;
  try { return (await getAuth(a).verifyIdToken(token)).uid; } catch { return null; }
}
