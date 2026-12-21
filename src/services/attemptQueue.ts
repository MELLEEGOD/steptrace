import type { AttemptMetadata, AttemptRecord, Profile } from '../types/steptrace';
import { createAttempt } from './firebase';

const prefix = 'steptrace.attempt.';
export const queueChanged = 'steptrace-queue';

function readQueue(profile: Profile): AttemptRecord[] {
  try {
    return Object.keys(localStorage).filter(key => key.startsWith(prefix)).flatMap(key => {
      try {
        const record: AttemptRecord = JSON.parse(localStorage.getItem(key) ?? 'null');
        return record && record.studentId === profile.uid && record.orgId === profile.orgId &&
          record.classId === profile.classId && key === prefix + record.id ? [record] : [];
      } catch {
        return [];
      }
    }).sort((a, b) => a.createdAt - b.createdAt);
  } catch {
    return [];
  }
}

export function pendingAttempts(profile: Profile | null) {
  return profile?.role === 'student' ? readQueue(profile).length : 0;
}

export function enqueueAttempt(profile: Profile, metadata: AttemptMetadata) {
  if (profile.role !== 'student' || !profile.classId || !profile.orgId) return 'local';
  const id = profile.uid + '_' + crypto.randomUUID();
  const record: AttemptRecord = { ...metadata, id, studentId: profile.uid, orgId: profile.orgId, classId: profile.classId };
  try {
    localStorage.setItem(prefix + id, JSON.stringify(record));
    window.dispatchEvent(new Event(queueChanged));
    return 'queued';
  } catch {
    return 'storage-error';
  }
}

export function startQueue(profile: Profile) {
  if (profile.role !== 'student' || !profile.orgId || !profile.classId) return () => {};
  let stopped = false;
  let running = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let delay = 2000;

  async function drain() {
    for (const record of readQueue(profile)) {
      if (stopped || !navigator.onLine) break;
      await createAttempt(profile, record);
      localStorage.removeItem(prefix + record.id);
      window.dispatchEvent(new Event(queueChanged));
    }
  }

  async function flush() {
    if (stopped || running || !navigator.onLine) return;
    clearTimeout(retry);
    running = true;
    try {
      if (navigator.locks) await navigator.locks.request('steptrace-attempts-' + profile.uid, drain);
      else await drain();
      delay = 2000;
    } catch {
      delay = Math.min(delay * 2, 60000);
    } finally {
      running = false;
      // Also covers a record added while a network write was in flight.
      if (!stopped && navigator.onLine && readQueue(profile).length) retry = setTimeout(flush, delay);
    }
  }

  window.addEventListener('online', flush);
  window.addEventListener(queueChanged, flush);
  window.addEventListener('storage', flush);
  void flush();
  return () => {
    stopped = true;
    clearTimeout(retry);
    window.removeEventListener('online', flush);
    window.removeEventListener(queueChanged, flush);
    window.removeEventListener('storage', flush);
  };
}
