import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initializeApp as initializeAdmin, deleteApp as deleteAdmin } from 'firebase-admin/app';
import { getFirestore as getAdminDb } from 'firebase-admin/firestore';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInAnonymously } from 'firebase/auth';
import { connectFirestoreEmulator, doc, FieldPath, getFirestore, updateDoc } from 'firebase/firestore';
import { updateCorrection } from '../api/correction-status.js';

test('未結算可直接更新一格，結算後由後端發放獎勵', async (t) => {
  const projectId = 'demo-jg83-direct';
  const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST ?? '';
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '';
  assert.match(firestoreHost, /^127\.0\.0\.1:\d+$/);
  assert.match(authHost, /^127\.0\.0\.1:\d+$/);
  const admin = initializeAdmin({ projectId }, 'direct-test-admin');
  const client = initializeApp({ projectId, apiKey: 'fake-api-key' }, 'direct-test-guest');
  const db = getAdminDb(admin);
  const auth = getAuth(client);
  connectAuthEmulator(auth, `http://${authHost}`);
  const clientDb = getFirestore(client);
  connectFirestoreEmulator(clientDb, '127.0.0.1', Number(firestoreHost.split(':')[1]));
  t.after(async () => { await deleteApp(client); await deleteAdmin(admin); });
  await signInAnonymously(auth);

  const root = 'artifacts/class-5a-app/public/data';
  const date = '2027-12-03';
  const assignmentId = 'direct-fixture';
  const path = `${root}/assignments/${assignmentId}`;
  const assignment = db.doc(path);
  const session = db.doc(`${root}/daily_settlements/${date}`);
  const bank = db.doc(`${root}/student_bank/7`);
  await db.doc(`${root}/students/7`).set({ name: '測試生' });
  await assignment.set({ assignmentDate: date, submissionStatus: { 6: true } });
  const direct = (next) => updateDoc(doc(clientDb, path),
    new FieldPath('submissionStatus', '7'), next, 'lastGuestCorrectionStudentId', '7');

  await assert.rejects(updateDoc(doc(clientDb, path), { assignmentName: '變更名稱' }),
    { code: 'permission-denied' });
  await direct(false);
  await direct('late');
  await direct(true);
  assert.deepEqual((await assignment.get()).data().submissionStatus, { 6: true, 7: true });
  assert.equal((await bank.get()).exists, false);
  await direct(false);

  await session.set({ isSettled: true });
  await assert.rejects(direct('late'), { code: 'permission-denied' });
  assert.equal((await assignment.get()).get('submissionStatus.7'), false);
  assert.equal((await bank.get()).exists, false);

  assert.deepEqual(await updateCorrection(db, {
    assignmentId, studentId: '7', date, expectedStatus: false, expectedSettled: true,
  }), { status: 200, reward: 'GOLD_CLEAR' });
  const balance = (await bank.get()).get('years.116');
  assert.equal(balance.bronze, 10);
  assert.equal(balance.gold, 3);
});
