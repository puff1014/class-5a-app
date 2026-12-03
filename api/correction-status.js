import { performance } from 'node:perf_hooks';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

const projectId = 'class-jg83-homework';
const teacherUid = 'UXLnpfSB1tP1lq9GZzDnmnIm1873';
const collectionRoot = 'artifacts/class-5a-app/public/data';

function getAdminApp(targetProject) {
  const credentials = JSON.parse(process.env.JG83_FIREBASE_ADMIN);
  if (credentials.project_id !== targetProject) throw new Error('Unexpected Firebase project');
  return getApps().find(app => app.name === targetProject)
    ?? initializeApp({ credential: cert(credentials), projectId: targetProject }, targetProject);
}

function schoolTerm(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsed = new Date(date + 'T00:00:00Z');
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return null;
  const year = parsed.getUTCFullYear();
  const month = parsed.getUTCMonth() + 1;
  const startYear = month >= 8 ? year : year - 1;
  const academicYear = String(startYear - 1911);
  if (!['115', '116'].includes(academicYear)) return null;
  if (month === 1 || month >= 8) {
    return { academicYear, semester: 'S1', start: `${startYear}-08-01`, end: `${startYear + 1}-01-31` };
  }
  return { academicYear, semester: 'S2', start: `${year}-02-01`, end: `${year}-07-31` };
}

export async function updateCorrection(db, input) {
  const { assignmentId, studentId, date, expectedStatus, expectedSettled } = input ?? {};
  const term = schoolTerm(date);
  if (!term || typeof assignmentId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(assignmentId)
      || typeof studentId !== 'string' || !/^\d{1,2}$/.test(studentId)
      || ![true, false, 'late'].includes(expectedStatus) || typeof expectedSettled !== 'boolean') {
    return { status: 400 };
  }

  const assignments = db.collection(`${collectionRoot}/assignments`);
  const assignmentRef = assignments.doc(assignmentId);
  const studentRef = db.doc(`${collectionRoot}/students/${studentId}`);
  const settlementRef = db.doc(`${collectionRoot}/daily_settlements/${date}`);
  const bankRef = db.doc(`${collectionRoot}/student_bank/${studentId}`);

  return db.runTransaction(async transaction => {
    const [assignment, student, settlement] = await transaction.getAll(assignmentRef, studentRef, settlementRef);
    if (!student.exists || !assignment.exists || assignment.get('assignmentDate') !== date) return { status: 404 };
    const data = assignment.data();
    const current = data.submissionStatus?.[studentId] ?? true;
    const settled = settlement.get('isSettled') === true;
    const conflicts = [];
    if (current !== expectedStatus) conflicts.push('submissionStatus');
    if (settled !== expectedSettled) conflicts.push('isSettled');
    if (conflicts.length) return { status: 409, conflicts };

    const next = current === true ? false : current === false ? 'late' : !settled;
    const assignmentUpdate = { [`submissionStatus.${studentId}`]: next };
    let reward = null;

    if (settled) {
      const claimed = data.makeupClaimed?.[studentId] === true;
      const earnedSilver = settlement.data()?.silverRewardClaimed?.[studentId] === true;
      let silverChange = 0;
      let bronzeChange = 0;
      let goldChange = 0;
      if (current === true && earnedSilver) silverChange = -2;
      if (current === 'late' && claimed) {
        bronzeChange = -10;
        assignmentUpdate[`makeupClaimed.${studentId}`] = FieldValue.delete();
      }
      if (next === 'late') {
        assignmentUpdate[`lateCompletedDate.${studentId}`] = new Date().toISOString().slice(0, 10);
        if (!claimed) {
          bronzeChange = 10;
          assignmentUpdate[`makeupClaimed.${studentId}`] = true;
          reward = 'BRONZE';
        }
      }

      if (next === 'late' || silverChange || bronzeChange) {
        const bank = await transaction.get(bankRef);
        const yearBalance = bank.data()?.years?.[term.academicYear] ?? {};
        const claimedSemesters = { ...yearBalance.claimedSemesters };
        if (next === 'late' && claimedSemesters[term.semester] !== true) {
          const termAssignments = await transaction.get(
            assignments.where('assignmentDate', '>=', term.start).where('assignmentDate', '<=', term.end),
          );
          if (!termAssignments.docs.some(doc =>
            doc.id !== assignmentId && doc.data().submissionStatus?.[studentId] === false)) {
            goldChange = 3;
            claimedSemesters[term.semester] = true;
            reward = 'GOLD_CLEAR';
          }
        }
        if (goldChange || silverChange || bronzeChange) {
          transaction.set(bankRef, { years: { [term.academicYear]: {
            gold: Math.max(0, (yearBalance.gold || 0) + goldChange),
            silver: Math.max(0, (yearBalance.silver || 0) + silverChange),
            bronze: Math.max(0, (yearBalance.bronze || 0) + bronzeChange),
            claimedSemesters,
            updatedAt: FieldValue.serverTimestamp(),
          } } }, { merge: true });
        }
      }
      if (silverChange) {
        transaction.update(settlementRef, { [`silverRewardClaimed.${studentId}`]: FieldValue.delete() });
      }
    }

    transaction.update(assignmentRef, assignmentUpdate);
    return { status: 200, reward };
  });
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  if (!process.env.JG83_FIREBASE_ADMIN) return res.status(503).json({ error: '尚未設定訂正服務。' });
  const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
  if (!token) return res.status(401).end();

  const preview = process.env.VERCEL_ENV === 'preview' || Boolean(process.env.JG83_PREVIEW_PROJECT_ID);
  const targetProject = preview ? process.env.JG83_PREVIEW_PROJECT_ID : projectId;
  const targetTeacher = preview ? process.env.JG83_PREVIEW_TEACHER_UID : teacherUid;
  if (!targetProject || (preview && [projectId, 'class-5a-app'].includes(targetProject))) {
    return res.status(503).json({ error: '尚未設定獨立的訂正測試專案。' });
  }

  try {
    const initStarted = performance.now();
    const app = getAdminApp(targetProject);
    const authStarted = performance.now();
    let account;
    try {
      account = await getAuth(app).verifyIdToken(token, true);
    } catch {
      return res.status(401).end();
    }
    if (account.uid !== targetTeacher && account.firebase.sign_in_provider !== 'anonymous') {
      return res.status(403).end();
    }

    const transactionStarted = performance.now();
    const result = await updateCorrection(getFirestore(app), req.body);
    const timings = [
      ['init', authStarted - initStarted],
      ['auth', transactionStarted - authStarted],
      ['firestore', performance.now() - transactionStarted],
    ];
    res.setHeader('Server-Timing', timings.map(([name, time]) => `${name};dur=${time.toFixed(1)}`).join(', '));
    if (result.conflicts) {
      console.info('Correction conflict', { fields: result.conflicts });
      return res.status(409).json({ conflicts: result.conflicts });
    }
    return res.status(result.status).json({ reward: result.reward });
  } catch (error) {
    console.error('Correction update failed', error.code ?? error.name);
    return res.status(500).json({ error: '更新訂正狀態失敗。' });
  }
}
