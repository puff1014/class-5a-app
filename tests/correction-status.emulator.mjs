import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { updateCorrection } from '../api/correction-status.js';

test('83 屆訪客訂正與錢幣交易', async (t) => {
  assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? '', /^127\.0\.0\.1:\d+$/);
  const app = initializeApp({ projectId: `demo-jg83-${randomUUID().slice(0, 8)}` });
  const db = getFirestore(app);
  t.after(() => deleteApp(app));
  const root = 'artifacts/class-5a-app/public/data';
  const studentId = '7';
  const bank = db.doc(`${root}/student_bank/${studentId}`);
  await db.doc(`${root}/students/${studentId}`).set({ name: '測試學生' });

  for (const [date, year] of [['2026-12-03', '115'], ['2027-12-03', '116']]) {
    const assignmentId = `fixture-${year}`;
    const assignment = db.doc(`${root}/assignments/${assignmentId}`);
    const settlement = db.doc(`${root}/daily_settlements/${date}`);
    const toggle = (expectedStatus, expectedSettled) =>
      updateCorrection(db, { assignmentId, studentId, date, expectedStatus, expectedSettled });
    const path = `submissionStatus.${studentId}`;
    await assignment.set({ assignmentDate: date, submissionStatus: { 6: false } });

    assert.deepEqual(await toggle(false, false), { status: 409, conflicts: ['submissionStatus'] });
    assert.deepEqual(await toggle(true, true), { status: 409, conflicts: ['isSettled'] });
    assert.deepEqual(await toggle(false, true), { status: 409, conflicts: ['submissionStatus', 'isSettled'] });
    assert.equal((await assignment.get()).get(path), undefined);

    const started = performance.now();
    assert.deepEqual(await toggle(true, false), { status: 200, reward: null });
    t.diagnostic(`${year} 未結算 Firestore 模擬器交易 ${Math.round(performance.now() - started)} ms`);
    assert.equal((await assignment.get()).get(path), false);
    assert.equal((await bank.get()).get(`years.${year}`), undefined);
    assert.deepEqual(await toggle(false, false), { status: 200, reward: null });
    assert.equal((await assignment.get()).get(path), 'late');

    // Set up a completed day with an existing two-silver daily reward.
    await assignment.update({ [path]: true });
    await settlement.set({ isSettled: true, silverRewardClaimed: { [studentId]: true } });
    await bank.set({ years: { [year]: { silver: 2, bronze: 0, gold: 0 } } }, { merge: true });
    assert.deepEqual(await toggle(true, true), { status: 200, reward: null });
    assert.equal((await bank.get()).get(`years.${year}.silver`), 0);

    const results = await Promise.all([toggle(false, true), toggle(false, true)]);
    assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
    assert.equal(results.find(result => result.status === 200).reward, 'GOLD_CLEAR');
    assert.equal((await assignment.get()).get(path), 'late');
    assert.equal((await assignment.get()).get('submissionStatus.6'), false);
    let balance = (await bank.get()).get(`years.${year}`);
    assert.equal(balance.bronze, 10);
    assert.equal(balance.gold, 3);
    assert.equal(balance.claimedSemesters.S1, true);

    assert.deepEqual(await toggle('late', true), { status: 200, reward: null });
    assert.deepEqual(await toggle(false, true), { status: 200, reward: 'BRONZE' });
    balance = (await bank.get()).get(`years.${year}`);
    assert.equal(balance.bronze, 10);
    assert.equal(balance.gold, 3);
  }
});
