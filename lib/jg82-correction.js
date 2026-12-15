// JG82 server functions. Authentication and project isolation are enforced by
// the route wrapper; callers pass an actor derived from verified credentials.
const root = 'artifacts/class-5a-app/public/data';
const validStudent = id => typeof id === 'string' && /^\d{1,2}$/.test(id);
const validAssignment = id => typeof id === 'string' && /^[\w-]{1,128}$/.test(id);
const fallbackStudentIds = Array.from({length:10}, (_, index) => String(index + 1));
const localDate = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Taipei', year:'numeric', month:'2-digit', day:'2-digit'});

function schoolTerm(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsed = new Date(date + 'T00:00:00Z');
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return null;
  const year = parsed.getUTCFullYear();
  const month = parsed.getUTCMonth() + 1;
  const startYear = month >= 8 ? year : year - 1;
  const academicYear = String(startYear - 1911);
  if (!['114', '115'].includes(academicYear)) return null;
  if (month === 1 || month >= 8) {
    return {academicYear, semester:'S1', start:`${startYear}-08-01`, end:`${startYear + 1}-01-31`};
  }
  return {academicYear, semester:'S2', start:`${year}-02-01`, end:`${year}-07-31`};
}

function walletYear(raw, academicYear) {
  if (raw.years?.[academicYear]) return raw.years[academicYear];
  if (academicYear !== '114') return {};
  const {gold = 0, silver = 0, bronze = 0, claimedSemesters, updatedAt} = raw;
  return {gold, silver, bronze, ...(claimedSemesters && {claimedSemesters}), ...(updatedAt != null && {updatedAt})};
}

function writeWallet(transaction, ref, raw, academicYear, changes, fields, claimSemester) {
  const current = walletYear(raw, academicYear);
  const updated = academicYear === '114' && !raw.years?.[academicYear] ? {...current} : {};
  for (const [coin, delta] of Object.entries(changes)) {
    if (delta) updated[coin] = Math.max(0, (current[coin] || 0) + delta);
  }
  if (claimSemester) {
    updated.claimedSemesters = {...updated.claimedSemesters, [claimSemester]:true};
  }
  updated.updatedAt = fields.serverTimestamp();
  transaction.set(ref, {years:{[academicYear]:updated}}, {merge:true});
}

function conflict(...conflicts) {
  return {status:409, conflicts};
}

async function toggle(db, input, actor, fields) {
  const {assignmentId, studentId, date, expectedStatus, expectedSettled} = input;
  const term = schoolTerm(date);
  if (!term || !validAssignment(assignmentId) || !validStudent(studentId)
    || ![true,false,'late'].includes(expectedStatus) || typeof expectedSettled !== 'boolean') return {status:400};
  if (actor.role !== 'teacher' && actor.studentId !== studentId) return {status:403};

  const assignments = db.collection(`${root}/assignments`);
  const assignmentRef = assignments.doc(assignmentId);
  const settlementRef = db.doc(`${root}/daily_settlements/${date}`);
  const walletRef = db.doc(`${root}/student_bank/${studentId}`);

  return db.runTransaction(async transaction => {
    const [assignment, settlement] = await transaction.getAll(assignmentRef, settlementRef);
    if (!assignment.exists || assignment.get('assignmentDate') !== date) return {status:404};
    const data = assignment.data();
    const current = data.submissionStatus?.[studentId] ?? true;
    const settled = settlement.get('isSettled') === true;
    const conflicts = [];
    if (current !== expectedStatus) conflicts.push('submissionStatus');
    if (settled !== expectedSettled) conflicts.push('isSettled');
    if (conflicts.length) return conflict(...conflicts);

    const next = current === true ? false : current === false ? 'late' : !settled;
    const patch = {[`submissionStatus.${studentId}`]:next};
    if (!settled) {
      transaction.update(assignmentRef, patch);
      return {status:200, reward:null, nextStatus:next};
    }

    const makeup = data.makeupClaimed?.[studentId] === true;
    const isClaimed = current === true && settlement.get(`silverRewardClaimed.${studentId}`) === true;
    const suppressed = isClaimed && settlement.get(`silverRewardUnissued.${studentId}`) === true;
    const silver = isClaimed && !suppressed ? -2 : 0;
    let gold = 0;
    let bronze = 0;
    let reward = null;
    if (current === 'late' && makeup) {
      bronze = -10;
      patch[`makeupClaimed.${studentId}`] = fields.deleteField();
    } else if (next === 'late') {
      patch[`lateCompletedDate.${studentId}`] = localDate.format(fields.now());
      if (!makeup) {
        bronze = 10;
        patch[`makeupClaimed.${studentId}`] = true;
        reward = 'BRONZE';
      }
    }

    if (next === 'late' || silver || bronze) {
      const wallet = (await transaction.get(walletRef)).data() ?? {};
      const balance = walletYear(wallet, term.academicYear);
      if ((silver < 0 && (balance.silver ?? 0) + silver < 0)
        || (bronze < 0 && (balance.bronze ?? 0) + bronze < 0)) {
        return conflict('insufficientCoins');
      }
      if (next === 'late' && balance.claimedSemesters?.[term.semester] !== true) {
        const termAssignments = await transaction.get(
          assignments.where('assignmentDate', '>=', term.start).where('assignmentDate', '<=', term.end)
        );
        if (!termAssignments.docs.some(doc =>
          doc.id !== assignmentId && doc.get(`submissionStatus.${studentId}`) === false)) {
          gold = 3;
          reward = 'GOLD_CLEAR';
        }
      }
      if (gold || silver || bronze) {
        writeWallet(transaction, walletRef, wallet, term.academicYear, {gold,silver,bronze}, fields,
          gold ? term.semester : null);
      }
    }

    if (isClaimed) {
      const settlementPatch = {[`silverRewardClaimed.${studentId}`]:fields.deleteField()};
      if (suppressed) settlementPatch[`silverRewardUnissued.${studentId}`] = fields.deleteField();
      transaction.update(settlementRef, settlementPatch);
    }
    transaction.update(assignmentRef, patch);
    return {status:200, reward, nextStatus:next};
  });
}

async function teacherBatch(db, input, fields) {
  const {studentId, assignmentIds} = input;
  if (!validStudent(studentId) || !Array.isArray(assignmentIds) || !assignmentIds.length
    || assignmentIds.length > 450 || assignmentIds.some(id => !validAssignment(id))
    || new Set(assignmentIds).size !== assignmentIds.length) return {status:400};

  const assignments = db.collection(`${root}/assignments`);
  const walletRef = db.doc(`${root}/student_bank/${studentId}`);
  const today = localDate.format(fields.now());
  return db.runTransaction(async transaction => {
    const rows = await transaction.getAll(...assignmentIds.map(id => assignments.doc(id)));
    const raw = (await transaction.get(walletRef)).data() ?? {};
    const counts = {};
    let grantedBronze = 0;
    for (const row of rows) {
      const term = schoolTerm(row.get('assignmentDate'));
      if (!row.exists || !term || row.get(`submissionStatus.${studentId}`) !== false) {
        return conflict('submissionStatus');
      }
      if (row.get(`makeupClaimed.${studentId}`) !== true) {
        counts[term.academicYear] = (counts[term.academicYear] ?? 0) + 10;
        grantedBronze += 10;
      }
    }

    for (const row of rows) {
      transaction.update(row.ref, {
        [`submissionStatus.${studentId}`]:'late',
        [`makeupClaimed.${studentId}`]:true,
        [`lateCompletedDate.${studentId}`]:today,
      });
    }
    for (const [year, bronze] of Object.entries(counts)) {
      writeWallet(transaction, walletRef, raw, year, {bronze}, fields);
    }
    return {status:200, marked:rows.length, grantedBronze};
  });
}

async function settle(db, input, fields) {
  const {date, issueRewards, expectedWinners} = input;
  const term = schoolTerm(date);
  if (!term || typeof issueRewards !== 'boolean' || !Array.isArray(expectedWinners)
    || expectedWinners.length > 99 || expectedWinners.some(id => !validStudent(id))
    || new Set(expectedWinners).size !== expectedWinners.length) return {status:400};

  const assignments = db.collection(`${root}/assignments`).where('assignmentDate', '==', date);
  const roster = db.collection(`${root}/students`);
  const settlementRef = db.doc(`${root}/daily_settlements/${date}`);
  return db.runTransaction(async transaction => {
    const entries = await transaction.get(assignments);
    const students = await transaction.get(roster);
    const settlement = await transaction.get(settlementRef);
    if (entries.empty) return {status:404};
    const studentIds = students.empty ? fallbackStudentIds : students.docs.map(row => row.id).filter(validStudent);
    const eligible = studentIds.filter(id => {
      if (settlement.get(`silverRewardClaimed.${id}`) === true) return false;
      return entries.docs.every(assignment => {
        const status = assignment.get(`submissionStatus.${id}`);
        return status === true || (status === 'late' && assignment.get(`lateCompletedDate.${id}`) === date);
      });
    });
    const expected = new Set(expectedWinners);
    if (eligible.length !== expected.size || eligible.some(id => !expected.has(id))) {
      return conflict('eligibleStudents');
    }
    if (!eligible.length && settlement.get('isSettled') === true) return {status:200, awardedStudentIds:[]};

    if (issueRewards && eligible.length) {
      const refs = eligible.map(id => db.doc(`${root}/student_bank/${id}`));
      const wallets = await transaction.getAll(...refs);
      wallets.forEach((wallet,index) =>
        writeWallet(transaction, refs[index], wallet.data() ?? {}, term.academicYear, {silver:2}, fields)
      );
    }
    const claims = Object.fromEntries(eligible.map(id => [id,true]));
    transaction.set(settlementRef, {
      isSettled:true,
      settledAt:fields.serverTimestamp(),
      ...(eligible.length ? {silverRewardClaimed:claims} : {}),
      ...(!issueRewards && eligible.length ? {silverRewardUnissued:claims} : {}),
    }, {merge:true});
    return {status:200, awardedStudentIds:issueRewards ? eligible : []};
  });
}

export async function updateJg82Correction(db, input, actor, fields) {
  if (!actor || !['teacher','student'].includes(actor.role)) return {status:401};
  if (input?.action === 'toggle') return toggle(db, input, actor, fields);
  if (actor.role !== 'teacher') return {status:403};
  if (input?.action === 'teacherBatch') return teacherBatch(db, input, fields);
  if (input?.action === 'settle') return settle(db, input, fields);
  return {status:400};
}
