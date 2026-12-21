import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { createMockUserToken } from '@firebase/util';
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';

test('records are create-only for students and read-scoped by class and organization', async () => {
  const env = await initializeTestEnvironment({
    projectId: 'demo-steptrace', firestore: { rules: await readFile('firestore.rules', 'utf8') },
  });
  try {
    const uid = 'student_a';
    const student = env.authenticatedContext(uid, { role: 'student', orgId: 'org-a', classId: 'class-a' }).firestore();
    const referee = env.authenticatedContext('teacher', { role: 'teacher', orgId: 'org-a', classIds: ['class-a'] }).firestore();
    const admin = env.authenticatedContext('admin', { role: 'admin', orgId: 'org-a' }).firestore();
    const anonymous = env.unauthenticatedContext().firestore();
    const id = uid + '_' + randomUUID();
    const metadata = {
      studentId: uid, classId: 'class-a', orgId: 'org-a', createdAt: Date.now(), inputMode: 'typed',
      presetId: null, stepCount: 4, errorType: 'algebra', stepIndex: 2, deviceTier: 'constrained',
      modelId: 'lfmMath', hintSource: 'template', runtimeStatus: 'idle', durationMs: 12,
    };
    const target = doc(student, 'attempts', id);
    await assertSucceeds(setDoc(target, metadata));
    await assertFails(getDoc(target));
    await assertFails(getDocs(collection(student, 'attempts')));
    await assertFails(updateDoc(target, { stepCount: 3 }));
    await assertFails(deleteDoc(target));
    for (const extra of [{ image: 'raw' }, { steps: ['x = 8'] }, { studentId: 'someone-else' }, { orgId: 'org-b' },
      { classId: 'class-b' }, { stepIndex: 1 }, { hintSource: 'none' }, { durationMs: -1 }]) {
      await assertFails(setDoc(doc(student, 'attempts', uid + '_' + randomUUID()), { ...metadata, ...extra }));
    }
    await assertFails(setDoc(doc(student, 'attempts', 'someone-else_' + randomUUID()), metadata));
    await assertFails(setDoc(doc(anonymous, 'attempts', id), metadata));

    await env.withSecurityRulesDisabled(async context => {
      const db = context.firestore();
      await setDoc(doc(db, 'attempts', 'same-org'), { ...metadata, classId: 'class-b' });
      await setDoc(doc(db, 'attempts', 'other-org'), { ...metadata, orgId: 'org-b' });
    });

    await assertSucceeds(getDoc(doc(referee, 'attempts', id)));
    const teacherQuery = query(collection(referee, 'attempts'), where('orgId', '==', 'org-a'), where('classId', '==', 'class-a'));
    assert.equal((await assertSucceeds(getDocs(teacherQuery))).size, 1);
    await assertFails(getDocs(collection(referee, 'attempts')));
    await assertFails(getDoc(doc(referee, 'attempts', 'same-org')));
    await assertFails(getDoc(doc(referee, 'attempts', 'other-org')));
    await assertFails(updateDoc(doc(referee, 'attempts', id), { durationMs: 5 }));
    const adminQuery = query(collection(admin, 'attempts'), where('orgId', '==', 'org-a'));
    assert.equal((await assertSucceeds(getDocs(adminQuery))).size, 2);
    await assertFails(getDocs(collection(admin, 'attempts')));
    await assertFails(getDoc(doc(admin, 'attempts', 'other-org')));
    await assertFails(deleteDoc(doc(admin, 'attempts', id)));

    const queuedId = uid + '_' + randomUUID();
    const token = createMockUserToken({ sub: uid, role: 'student', orgId: 'org-a', classId: 'class-a' }, 'demo-steptrace');
    const fields = Object.fromEntries(Object.entries(metadata).map(([key, value]) => [
      key, value === null ? { nullValue: null } : typeof value === 'number' ? { integerValue: String(value) } : { stringValue: value },
    ]));
    const create = () => fetch('http://' + process.env.FIRESTORE_EMULATOR_HOST +
      '/v1/projects/demo-steptrace/databases/(default)/documents/attempts?documentId=' + queuedId, {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields }),
    });
    const created = await create();
    assert.equal(created.status, 200, await created.text());
    const replay = await create();
    assert.equal(replay.status, 409);
    assert.equal((await replay.json()).error.status, 'ALREADY_EXISTS');
  } finally {
    await env.cleanup();
  }
});
