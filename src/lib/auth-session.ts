export const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
const RETRY_MS = 30_000;

interface SessionOptions {
  getAuthTime: () => Promise<string>;
  isCurrent: () => boolean;
  signOut: () => Promise<void>;
  now?: () => number;
  schedule?: (callback: () => void, delay: number) => () => void;
}

// The deadline is based on Firebase's original sign-in time, not token refresh or activity.
export function maintainSession({
  getAuthTime,
  isCurrent,
  signOut,
  now = Date.now,
  schedule = (callback, delay) => {
    const timer = setTimeout(callback, delay);
    return () => clearTimeout(timer);
  },
}: SessionOptions) {
  let stopped = false;
  let pending: Promise<void> | undefined;
  let cancelTimer: (() => void) | undefined;
  let deadline: number | undefined;

  const active = () => !stopped && isCurrent();

  async function check() {
    if (deadline === undefined || now() < deadline) {
      const authTime = Date.parse(await getAuthTime());
      if (!active()) return;
      if (!Number.isFinite(authTime)) throw new Error('Missing Firebase sign-in time');
      deadline = authTime + SESSION_DURATION_MS;
    }
    if (!active()) return;
    const remaining = deadline - now();
    if (remaining <= 0) {
      await signOut();
    } else {
      // Limit the scheduled delay so a local clock change cannot overflow setTimeout.
      cancelTimer = schedule(resume, Math.min(remaining, SESSION_DURATION_MS));
    }
  }

  function resume() {
    if (!active()) return Promise.resolve();
    if (pending) return pending;
    cancelTimer?.();
    cancelTimer = undefined;
    pending = check().catch(() => {
      // Offline/temporary Firebase errors are not a reason to clear the session.
      // Actual revocation is handled by Firebase's auth-state listener.
      if (active()) cancelTimer = schedule(resume, RETRY_MS);
    }).finally(() => {
      pending = undefined;
    });
    return pending;
  }

  return {
    resume,
    stop() {
      stopped = true;
      cancelTimer?.();
    },
  };
}
