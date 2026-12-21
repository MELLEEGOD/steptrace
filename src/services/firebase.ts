import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, onIdTokenChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { collection, connectFirestoreEmulator, getDocsFromServer, getFirestore, query, where } from 'firebase/firestore';
import type { AttemptRecord, Profile } from '../types/steptrace';

const env = import.meta.env;
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};
export const firebaseEnabled = Object.values(config).every(Boolean);

const app = firebaseEnabled ? initializeApp(config) : null;
const auth = app ? getAuth(app) : null;
const db = app ? getFirestore(app) : null;
const emulator = env.VITE_FIREBASE_USE_EMULATORS === 'true';
if (auth && db && emulator) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

export function watchProfile(onChange: (profile: Profile | null) => void) {
  if (!auth) {
    onChange(null);
    return () => {};
  }
  let revision = 0;
  const unsubscribe = onIdTokenChanged(auth, async user => {
    const sequence = ++revision;
    let profile: Profile | null = null;
    try {
      if (user) {
        const { claims } = await user.getIdTokenResult();
        const role = claims.role;
        if (role === 'student' || role === 'teacher' || role === 'admin') {
          profile = {
            uid: user.uid,
            email: user.email,
            role,
            orgId: typeof claims.orgId === 'string' ? claims.orgId : '',
            classId: typeof claims.classId === 'string' ? claims.classId : null,
            classIds: Array.isArray(claims.classIds) ? claims.classIds.filter(id => typeof id === 'string') : [],
          };
        }
      }
    } catch {
      // An expired offline session can still use the local workspace.
    }
    if (sequence === revision) onChange(profile);
  });
  return () => { revision++; unsubscribe(); };
}

export async function login(email: string, password: string) {
  if (!auth) throw new Error('Firebase is unavailable.');
  const { user } = await signInWithEmailAndPassword(auth, email, password);
  const { claims } = await user.getIdTokenResult();
  if (!['student', 'teacher', 'admin'].includes(String(claims.role)) || !claims.orgId) {
    await signOut(auth);
    throw new Error('This account needs a StepTrace role and organization.');
  }
}

export async function logout() {
  if (auth) await signOut(auth);
}

export async function fetchAttempts(profile: Profile): Promise<AttemptRecord[]> {
  if (!db || !profile.orgId || profile.role === 'student' || auth?.currentUser?.uid !== profile.uid) {
    throw new Error('A teacher or administrator account is required.');
  }
  const attempts = collection(db, 'attempts');
  const org = where('orgId', '==', profile.orgId);
  const queries = profile.role === 'admin'
    ? [query(attempts, org)]
    : [...new Set(profile.classIds)].map(id => query(attempts, org, where('classId', '==', id)));
  const snapshots = await Promise.all(queries.map(item => getDocsFromServer(item)));
  return snapshots.flatMap(snapshot => snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }) as AttemptRecord));
}

export async function createAttempt(profile: Profile, record: AttemptRecord) {
  const user = auth?.currentUser;
  if (!user || user.uid !== record.studentId || profile.uid !== record.studentId ||
    profile.classId !== record.classId || profile.orgId !== record.orgId || profile.role !== 'student') {
    throw new Error('An enrolled student account is required.');
  }
  const { id, ...metadata } = record;
  const root = emulator ? 'http://127.0.0.1:8080' : 'https://firestore.googleapis.com';
  const endpoint = new URL(root + '/v1/projects/' + encodeURIComponent(config.projectId) + '/databases/(default)/documents/attempts');
  endpoint.searchParams.set('documentId', id);
  const fields = Object.fromEntries(Object.entries(metadata).map(([key, value]) => [key,
    value === null ? { nullValue: null } : typeof value === 'number' ? { integerValue: String(value) } : { stringValue: value },
  ]));
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + await user.getIdToken(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields }),
    signal: AbortSignal.timeout(8000),
  });
  // A replay after a lost acknowledgment has the same unique ID and is already persisted.
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    if (response.status !== 409 || error?.error?.status !== 'ALREADY_EXISTS') throw new Error('Attempt sync failed.');
  }
}
