// The boss's box. An AI can only put a request here. Only a press in the dashboard answers it.
import { store, newId, journal } from './store.js';

const waiting = new Map();

/**
 * Ask the boss and wait. Resolves to { ok, remember }.
 * `key` lets one answer cover the same thing again within a job, when the boss says so.
 */
export function askBoss({ kind, title, detail, groupId, jobId, taskId, memberId, runId, key, canRemember, data }, signal, clock) {
  const job = jobId && store.get('job', jobId);
  if (key && job?.allowed?.includes(key)) return Promise.resolve({ ok: true });
  const a = store.put('approval', { id: newId('ask'), kind, title, detail, groupId, jobId, taskId, memberId, runId, key, canRemember: !!canRemember, data, status: 'pending' });
  if (clock) clock.paused = (clock.paused || 0) + 1;
  return new Promise((resolve) => {
    const done = (answer) => {
      if (!waiting.has(a.id)) return;
      waiting.delete(a.id);
      signal?.removeEventListener('abort', onAbort);
      if (clock) clock.paused -= 1;
      resolve(answer);
    };
    const onAbort = () => { store.patch('approval', a.id, { status: 'expired', decidedAt: Date.now() }); done({ ok: false, expired: true }); };
    waiting.set(a.id, done);
    if (signal?.aborted) onAbort(); else signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/** Called only from the dashboard's own, signed-in requests. */
export function answer(id, { ok, remember }) {
  const a = store.get('approval', id);
  if (!a || a.status !== 'pending') return false;
  store.patch('approval', id, { status: ok ? 'approved' : 'denied', decidedAt: Date.now(), remembered: !!remember });
  journal(`${ok ? 'Allowed' : 'Refused'}: ${a.title}`, { groupId: a.groupId, memberId: a.memberId, by: 'boss' });
  if (ok && remember && a.canRemember) {
    const job = a.key && store.get('job', a.jobId);
    if (job) store.patch('job', job.id, { allowed: [...(job.allowed || []), a.key] });
    const g = a.kind === 'command' && a.data?.programs && store.get('group', a.groupId);
    if (g) store.patch('group', g.id, { allowPrograms: [...new Set([...(g.allowPrograms || []), ...a.data.programs])] });
  }
  waiting.get(id)?.({ ok: !!ok, remember: !!remember });
  return true;
}

// Questions from before a restart have nobody waiting for the answer any more.
export function expireOld() {
  for (const a of store.list('approval', (x) => x.status === 'pending')) store.patch('approval', a.id, { status: 'expired', decidedAt: Date.now() });
}
