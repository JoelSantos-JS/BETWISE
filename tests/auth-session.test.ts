import assert from 'node:assert/strict';
import { test } from 'node:test';
import { maintainSession, SESSION_DURATION_MS } from '../src/lib/auth-session';

const start = Date.parse('2026-12-03T10:00:00Z');
const authTime = new Date(start).toUTCString();

function fixture() {
  const state = { now: start, current: true, offline: false, calls: 0, exits: 0 };
  let timer: { run: () => void; delay: number } | undefined;
  const session = maintainSession({
    now: () => state.now,
    isCurrent: () => state.current,
    getAuthTime: async () => {
      state.calls++;
      if (state.offline) throw new Error('network');
      return authTime;
    },
    signOut: async () => { state.exits++; state.current = false; },
    schedule: (run, delay) => {
      const event = { run, delay };
      timer = event;
      return () => { if (timer === event) timer = undefined; };
    },
  });
  return { session, state, timer: () => timer };
}

test('keeps the sign-in after nearly seven days offline, then expires at the original deadline', async () => {
  const { session, state, timer } = fixture();
  await session.resume();
  assert.equal(timer()?.delay, SESSION_DURATION_MS);
  state.now += SESSION_DURATION_MS - 1;
  state.offline = true;
  await session.resume();
  assert.equal(state.exits, 0);
  state.now++;
  timer()?.run();
  await session.resume();
  assert.equal(state.exits, 1);
});

test('restored Firebase sign-in uses the original week, not another week from reload', async () => {
  const { session, state, timer } = fixture();
  state.now += 4 * 24 * 60 * 60 * 1000;
  await session.resume();
  assert.equal(timer()?.delay, 3 * 24 * 60 * 60 * 1000);
  state.now = start + SESSION_DURATION_MS;
  const reloaded = fixture();
  reloaded.state.now = state.now;
  await reloaded.session.resume();
  assert.equal(reloaded.state.exits, 1);
});

test('temporary failure retries; overlapping resume events share the same check', async () => {
  const { session, state, timer } = fixture();
  state.offline = true;
  await Promise.all([session.resume(), session.resume(), session.resume()]);
  assert.equal(state.calls, 1);
  assert.equal(state.exits, 0);
  assert.equal(timer()?.delay, 30_000);
  state.offline = false;
  await session.resume();
  assert.equal(timer()?.delay, SESSION_DURATION_MS);
});

test('explicit logout, revocation or another account wins over any result still in flight', async () => {
  const { session, state, timer } = fixture();
  state.now += SESSION_DURATION_MS;
  const check = session.resume();
  state.current = false;
  await check;
  assert.equal(state.exits, 0);
  assert.equal(timer(), undefined);
  await session.resume();
  assert.equal(state.calls, 1);
});

test('disposal clears the old account timer', async () => {
  const { session, timer, state } = fixture();
  await session.resume();
  const callback = timer()?.run;
  session.stop();
  state.now += SESSION_DURATION_MS;
  callback?.();
  assert.equal(timer(), undefined);
  assert.equal(state.exits, 0);
});
