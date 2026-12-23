import { dailyHomeworkReward, paidHomeworkReward } from './jg82-homework-reward.js';
import {completion, deadlineKey, bulkCell, homeworkDate, historicalTeacherCell, todayTeacherCell} from './jg82-deadline.js';
import {EMPTY_GAME_PRIZE, gamePassed, parseGamePrize, reserveGameReward, validGameAttemptId} from './jg82-game.js';
// JG82 server functions. Authentication and project isolation are enforced by
// the route wrapper; callers pass an actor derived from verified credentials.
const root = 'artifacts/class-5a-app/public/data';
const deadlineRef = db => db.doc(root + '/settings/' + deadlineKey);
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

// The challenge receipt belongs to the same per-student wallet. It is
// independent of the academic-year coin totals and ordinary daily settlement;
// keep every other date's receipt (and all years) via nested merge.
function gameRewardPatch(gameReward) {
  return gameReward ? {gameRewards:{[gameReward.date]:gameReward}} : {};
}

function writeWallet(transaction, ref, raw, academicYear, changes, fields, claimSemester, gameReward) {
  const current = walletYear(raw, academicYear);
  const updated = academicYear === '114' && !raw.years?.[academicYear] ? {...current} : {};
  for (const [coin, delta] of Object.entries(changes)) {
    if (delta) updated[coin] = Math.max(0, (current[coin] || 0) + delta);
  }
  if (claimSemester) {
    updated.claimedSemesters = {...updated.claimedSemesters, [claimSemester]:true};
  }
  updated.updatedAt = fields.serverTimestamp();
  transaction.set(ref, {years:{[academicYear]:updated},...gameRewardPatch(gameReward)}, {merge:true});
}

function conflict(...conflicts) {
  return {status:409, conflicts};
}

function writeGameReceipt(transaction, ref, gameReward) {
  if (gameReward) transaction.set(ref,gameRewardPatch(gameReward),{merge:true});
}

// Read at most once per transaction (and only when needed) so an ordinary
// coin adjustment and a game reservation can reuse the same wallet snapshot.
function lazyWallet(transaction,ref) {
  let pending;
  return () => pending ??= transaction.get(ref).then(snapshot=>snapshot.data()??{});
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
    const [assignment, settlement, settings] = await transaction.getAll(assignmentRef, settlementRef, deadlineRef(db));
    if (!assignment.exists || assignment.get('assignmentDate') !== date) return {status:404};
    const data = assignment.data();
    const current = data.submissionStatus?.[studentId] ?? true;
    const settled = settlement.get('isSettled') === true;
    const conflicts = [];
    if (current !== expectedStatus) conflicts.push('submissionStatus');
    if (settled !== expectedSettled) conflicts.push('isSettled');
    if (conflicts.length) return conflict(...conflicts);
    const getWallet=lazyWallet(transaction,walletRef);

    const now = fields.now();
    const completed = current === false ? completion(settings.data(), date, studentId, now, assignmentId) : false;
    const next = completed === 'overTarget' ? true : completed;
    if (current === false && next === false) return conflict('futureAssignment');
    const gameReward = await reserveGameReward(transaction,assignments,{
      rule:settings.data(),getWallet,date,now,studentId,assignmentId,
      attemptId:input.gameAttemptId,current,currentMissed:data.deadlineMissed?.[studentId],
      next,missed:completed==='overTarget',
    });

    const patch = {[`submissionStatus.${studentId}`]:next};
    if (data.teacherTodayCycleFirst?.[studentId]) patch[`teacherTodayCycleFirst.${studentId}`]=fields.deleteField();
    if (completed === 'overTarget') patch[`deadlineMissed.${studentId}`] = true;
    else if (data.deadlineMissed?.[studentId]) patch[`deadlineMissed.${studentId}`] = fields.deleteField();
    if (!settled && !(current === 'late' && data.makeupClaimed?.[studentId])) {
      transaction.update(assignmentRef, patch);
      writeGameReceipt(transaction,walletRef,gameReward);
      return {status:200, reward:null, nextStatus:next,...(gameReward&&{gameReward})};
    }

    const makeup = data.makeupClaimed?.[studentId] === true;
    const isClaimed = current === true && settlement.get(`silverRewardClaimed.${studentId}`) === true;
    const suppressed = isClaimed && settlement.get(`silverRewardUnissued.${studentId}`) === true;
    const paid = isClaimed ? paidHomeworkReward(settlement.data(), studentId) : {silver:0,bronze:0};
    const silver = -paid.silver;
    let gold = 0;
    let bronze = -paid.bronze;
    let reward = null;
    if (current === 'late' && makeup) {
      bronze = -10;
      patch[`makeupClaimed.${studentId}`] = fields.deleteField();
    } else if (next === 'late') {
      patch[`lateCompletedDate.${studentId}`] = localDate.format(now);
      if (!makeup) {
        bronze = 10;
        patch[`makeupClaimed.${studentId}`] = true;
        reward = 'BRONZE';
      }
    }

    let gameReceiptWritten=false;
    if (next === 'late' || silver || bronze) {
      const wallet = await getWallet();
      const balance = walletYear(wallet, term.academicYear);
      if ((silver < 0 && (balance.silver ?? 0) + silver < 0)
        || (bronze < 0 && (balance.bronze ?? 0) + bronze < 0)) {
        return conflict('insufficientCoins');
      }
      if (settled && next === 'late' && balance.claimedSemesters?.[term.semester] !== true) {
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
          gold ? term.semester : null,gameReward);
        gameReceiptWritten=Boolean(gameReward);
      }
    }

    if (isClaimed) {
      const settlementPatch = {
        [`silverRewardClaimed.${studentId}`]:fields.deleteField(),
        [`homeworkRewards.${studentId}`]:fields.deleteField(),
      };
      if (suppressed) settlementPatch[`silverRewardUnissued.${studentId}`] = fields.deleteField();
      transaction.update(settlementRef, settlementPatch);
    }
    transaction.update(assignmentRef, patch);
    if (!gameReceiptWritten) writeGameReceipt(transaction,walletRef,gameReward);
    return {status:200, reward, nextStatus:next,...(gameReward&&{gameReward})};
  });
}


// Explicit teacher operation. Ordinary student toggles stay exactly as before;
// stale status/marker/settlement requests cannot change the wallet.
async function teacherCycle(db,input,fields) {
  const {assignmentId,studentId,date,expectedStatus,expectedSettled,expectedDeadlineMissed}=input;
  const term=schoolTerm(date);
  if (!term || !validAssignment(assignmentId) || !validStudent(studentId) ||
      ![true,false,'late'].includes(expectedStatus) || typeof expectedSettled!=='boolean' ||
      typeof expectedDeadlineMissed!=='boolean') return {status:400};
  const now=fields.now(),today=homeworkDate(now);
  const sameDay=input.action==='teacherCycleToday';
  if (sameDay ? date!==today : date>=today) return conflict(sameDay?'notToday':'notPast');
  const assignments=db.collection(root+'/assignments');
  const ref=assignments.doc(assignmentId);
  const settlementRef=db.doc(root+'/daily_settlements/'+date);
  const walletRef=db.doc(root+'/student_bank/'+studentId);
  return db.runTransaction(async tx=>{
    const [row,settlement,settings]=await tx.getAll(ref,settlementRef,deadlineRef(db));
    if (!row.exists || row.get('assignmentDate')!==date) return {status:404};
    const data=row.data(), current=data.submissionStatus?.[studentId]??true;
    const settled=settlement.get('isSettled')===true;
    if (current!==expectedStatus || (data.deadlineMissed?.[studentId]===true)!==expectedDeadlineMissed ||
        settled!==expectedSettled) return conflict('submissionStatus');
    const getWallet=lazyWallet(tx,walletRef);
    const cell=sameDay?todayTeacherCell(settings.data(),date,studentId,data,now,assignmentId):
      historicalTeacherCell(settings.data(),date,studentId,data,assignmentId);
    const {status:next,missed}=cell;
    const patch={['submissionStatus.'+studentId]:next,
      ['deadlineMissed.'+studentId]:missed?true:fields.deleteField(),
      ...(sameDay?{['teacherTodayCycleFirst.'+studentId]:cell.first??fields.deleteField()}:
        {['historicalTargetEvidence.'+studentId]:cell.evidence})};
    const makeup=data.makeupClaimed?.[studentId]===true;
    let bronze=0,silver=0,gold=0;
    let settlementPatch=null;
    if(next==='late'){
      if(settled && !makeup){bronze+=10;patch['makeupClaimed.'+studentId]=true;}
      patch['lateCompletedDate.'+studentId]=today;
    }else{
      if(makeup){bronze-=10;patch['makeupClaimed.'+studentId]=fields.deleteField();}
      if(data.lateCompletedDate?.[studentId])patch['lateCompletedDate.'+studentId]=fields.deleteField();
    }

    // Reconcile already issued daily rewards, including restoration after
    // a teacher briefly changes an issued day to incomplete. Never mint a
    // first-time daily reward here; the original publish flow still controls it.
    const claimed=settled && settlement.get('silverRewardClaimed.'+studentId)===true;
    const recheckKey='historicalRewardRecheck.'+studentId;
    const recheck=settled && settlement.get(recheckKey)===true;
    let day;
    if(claimed || recheck){
      day=await tx.get(assignments.where('assignmentDate','==',date));
      const corrected={...data,submissionStatus:{...data.submissionStatus,[studentId]:next},
        deadlineMissed:{...data.deadlineMissed,[studentId]:missed}};
      const desired=dailyHomeworkReward(day.docs.map(item=>item.id===assignmentId?corrected:item.data()),studentId);
      const suppressed=settlement.get('silverRewardUnissued.'+studentId)===true;
      if(!suppressed){
        const paid=claimed?paidHomeworkReward(settlement.data(),studentId):{silver:0,bronze:0};
        silver=(desired?.silver??0)-paid.silver;
        bronze+=(desired?.bronze??0)-paid.bronze;
      }
      if(claimed && !desired){
        settlementPatch={['silverRewardClaimed.'+studentId]:fields.deleteField(),
          ['homeworkRewards.'+studentId]:fields.deleteField(),
          ['silverRewardUnissued.'+studentId]:fields.deleteField(),
          [recheckKey]:suppressed?fields.deleteField():true};
      }else if(desired && !suppressed){
        settlementPatch={['silverRewardClaimed.'+studentId]:true,
          ['homeworkRewards.'+studentId]:desired,[recheckKey]:fields.deleteField()};
      }
    }
    const gameReward = sameDay ? await reserveGameReward(tx,assignments,{
      rule:settings.data(),getWallet,day,date,now,studentId,assignmentId,
      attemptId:input.gameAttemptId,current,currentMissed:data.deadlineMissed?.[studentId],
      next,missed,
    }) : null;
    // Keep the established one-time semester clean-up award semantics.
    // A status cycle never grants it a second time.
    let gameReceiptWritten=false;
    if (silver || bronze || (settled && next==='late')) {
      const wallet=await getWallet();
      const balance=walletYear(wallet,term.academicYear);
      if ((balance.silver??0)+silver<0 || (balance.bronze??0)+bronze<0) return conflict('insufficientCoins');
      if(settled && next==='late' && balance.claimedSemesters?.[term.semester]!==true){
        const entries=await tx.get(assignments.where('assignmentDate','>=',term.start).where('assignmentDate','<=',term.end));
        if(!entries.docs.some(item=>item.id!==assignmentId && item.get('submissionStatus.'+studentId)===false))gold=3;
      }
      if(gold || silver || bronze) {
        writeWallet(tx,walletRef,wallet,term.academicYear,{gold,silver,bronze},fields,gold?term.semester:null,gameReward);
        gameReceiptWritten=Boolean(gameReward);
      }
    }
    if(settlementPatch)tx.update(settlementRef,settlementPatch);
    if (!gameReceiptWritten) writeGameReceipt(tx,walletRef,gameReward);
    tx.update(ref,patch);
    return {status:200,nextStatus:next,deadlineMissed:missed,reward:null,...(gameReward&&{gameReward})};
  });
}

// The reservation is consumed upon opening the challenge. Closing/abandoning
// it cannot create another reservation, nor can a failure later become a win.
// Only an authenticated owner (or teacher) can settle an existing receipt.
async function finishGameReward(db,input,actor,fields) {
  const {studentId,date,attemptId,outcome}=input;
  const term=schoolTerm(date);
  if (!term || !validStudent(studentId) || !validGameAttemptId(attemptId)) return {status:400};
  if (actor.role!=='teacher' && actor.studentId!==studentId) return {status:403};
  const walletRef=db.doc(root+'/student_bank/'+studentId);
  return db.runTransaction(async tx=>{
    const wallet=(await tx.get(walletRef)).data()??{};
    const record=wallet.gameRewards?.[date];
    if (!record || record.attemptId!==attemptId || record.date!==date || record.studentId!==studentId)
      return conflict('gameAttempt');
    if (record.state==='settled') return {status:200,gameReward:record};
    if (record.state!=='reserved') return conflict('gameAttempt');
    const now=fields.now(),finishedAt=now.getTime();
    const expired=homeworkDate(now)!==date || !Number.isFinite(record.reservedAt) ||
      !Number.isFinite(record.expiresAt) || finishedAt<record.reservedAt || finishedAt>record.expiresAt;
    const passed=expired ? false : gamePassed(record.kind,outcome);
    if (passed===null) return {status:400};
    const prize = parseGamePrize(record.prize);
    if (!prize) return conflict('gamePrize');
    const coins = passed ? prize : EMPTY_GAME_PRIZE;
    const gameReward = {...record, state:'settled', passed, ...coins, finishedAt,
      ...(expired && {reason:'expired'})};
    if (Object.values(coins).some(amount => amount > 0)) {
      writeWallet(tx,walletRef,wallet,term.academicYear,coins,fields,null,gameReward);
    } else writeGameReceipt(tx,walletRef,gameReward);
    return {status:200,gameReward};
  });
}

async function teacherBatch(db, input, fields) {
  const {studentId, assignmentIds} = input;
  if (!validStudent(studentId) || !Array.isArray(assignmentIds) || !assignmentIds.length
    || assignmentIds.length > 450 || assignmentIds.some(id => !validAssignment(id))
    || new Set(assignmentIds).size !== assignmentIds.length) return {status:400};

  const assignments = db.collection(`${root}/assignments`);
  const walletRef = db.doc(`${root}/student_bank/${studentId}`);
  const now = fields.now();
  const today = localDate.format(now);
  return db.runTransaction(async transaction => {
    const rows = await transaction.getAll(...assignmentIds.map(id => assignments.doc(id)));
    const raw = (await transaction.get(walletRef)).data() ?? {};
    const rule = (await transaction.get(deadlineRef(db))).data();
    const resultFor = row => completion(rule,row.get('assignmentDate'),studentId,now,row.id);
    const counts = {};
    let grantedBronze = 0;
    for (const row of rows) {
      const term = schoolTerm(row.get('assignmentDate'));
      if (!row.exists || !term || row.get(`submissionStatus.${studentId}`) !== false) {
        return conflict('submissionStatus');
      }
      const completed = resultFor(row);
      if (completed === false) return conflict('futureAssignment');
      if (completed !== 'late') continue;
      if (row.get(`makeupClaimed.${studentId}`) !== true) {
        counts[term.academicYear] = (counts[term.academicYear] ?? 0) + 10;
        grantedBronze += 10;
      }
    }

    for (const row of rows) {
      const timed = resultFor(row);
      if (timed !== 'late') {
        transaction.update(row.ref, {
          [`submissionStatus.${studentId}`]:true,
          ...(timed === 'overTarget' ? {[`deadlineMissed.${studentId}`]:true} : {}),
        });
        continue;
      }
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

// Teacher-only waiver: keep the completion unchanged; only remove the reward marker.
async function excuseOverTarget(db, input, fields) {
  const {date,assignmentId,studentId} = input;
  if (!schoolTerm(date) || !validAssignment(assignmentId) || !validStudent(studentId)) return {status:400};
  if (homeworkDate(fields.now()) !== date) return conflict('notToday');
  const ref = db.doc(root+'/assignments/'+assignmentId);
  return db.runTransaction(async tx => {
    const [row,settlement] = await tx.getAll(ref,db.doc(root+'/daily_settlements/'+date));
    if (!row.exists || row.get('assignmentDate') !== date) return {status:404};
    if (settlement.get('isSettled') === true) return conflict('isSettled');
    if (row.get('submissionStatus.'+studentId) !== true ||
        row.get('deadlineMissed.'+studentId) !== true) return conflict('submissionStatus');
    tx.update(ref,{['deadlineMissed.'+studentId]:fields.deleteField()});
    return {status:200};
  });
}

async function setAll(db,input,fields) {
  const {date,target,assignmentIds,studentIds} = input;
  const term = schoolTerm(date);
  if (!term || typeof target !== 'boolean' || !Array.isArray(assignmentIds) ||
      !assignmentIds.length || assignmentIds.length > 400 || assignmentIds.some(id=>!validAssignment(id)) ||
      new Set(assignmentIds).size!==assignmentIds.length || !Array.isArray(studentIds) ||
      !studentIds.length || studentIds.length>99 || studentIds.some(id=>!validStudent(id)) ||
      new Set(studentIds).size!==studentIds.length) return {status:400};
  const now=fields.now();
  if (target && homeworkDate(now)!==date) return conflict('notToday');
  return db.runTransaction(async tx => {
    const [settlement,settings,...rows] = await tx.getAll(db.doc(root+'/daily_settlements/'+date),
      deadlineRef(db),...assignmentIds.map(id=>db.doc(root+'/assignments/'+id)));
    if (settlement.get('isSettled')===true) return conflict('isSettled');
    if (rows.some(row=>!row.exists||row.get('assignmentDate')!==date)) return conflict('assignmentDate');
    const roster=await tx.get(db.collection(root+'/students'));
    const actual=roster.empty?fallbackStudentIds:roster.docs.map(r=>r.id).filter(validStudent);
    if (actual.length!==studentIds.length||actual.some(id=>!studentIds.includes(id))) return conflict('students');
    const patches=[], deductions={};
    for (const row of rows) {
      const assignment={...row.data(),id:row.id},patch={};
      for (const id of studentIds) {
        const cell=bulkCell(settings.data(),date,id,now,assignment,target);
        if (!cell) continue;
        patch['submissionStatus.'+id]=cell.status;
        if (assignment.teacherTodayCycleFirst?.[id]) patch['teacherTodayCycleFirst.'+id]=fields.deleteField();
        if (cell.missed) patch['deadlineMissed.'+id]=true;
        else if (assignment.deadlineMissed?.[id]) patch['deadlineMissed.'+id]=fields.deleteField();
        if (!target && assignment.makeupClaimed?.[id]===true) {
          deductions[id]=(deductions[id]??0)+10;
          patch['makeupClaimed.'+id]=fields.deleteField();
          if (assignment.lateCompletedDate?.[id]) patch['lateCompletedDate.'+id]=fields.deleteField();
        }
      }
      if (Object.keys(patch).length) patches.push([row.ref,patch]);
    }
    const ids=Object.keys(deductions);
    const wallets=ids.length ? await tx.getAll(...ids.map(id=>db.doc(root+'/student_bank/'+id))) : [];
    if (wallets.some((w,i)=>(walletYear(w.data()??{},term.academicYear).bronze??0)<deductions[ids[i]]))
      return conflict('insufficientCoins');
    wallets.forEach((w,i)=>writeWallet(tx,w.ref,w.data()??{},term.academicYear,{bronze:-deductions[ids[i]]},fields));
    patches.forEach(([ref,patch])=>tx.update(ref,patch));
    return {status:200};
  });
}

async function settle(db, input, fields) {
  const {date, issueRewards, expectedWinners, expectedRewards} = input;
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
    const tasks = entries.docs.map(assignment => assignment.data());
    const rewards = Object.fromEntries(studentIds.flatMap(id => {
      if (settlement.get(`silverRewardClaimed.${id}`) === true) return [];
      const reward = dailyHomeworkReward(tasks, id);
      return reward ? [[id, reward]] : [];
    }));
    const eligible = Object.keys(rewards);
    const expected = new Set(expectedWinners);
    if (eligible.length !== expected.size || eligible.some(id => !expected.has(id))) {
      return conflict('eligibleStudents');
    }
    if (issueRewards && expectedRewards && eligible.some(id =>
      expectedRewards[id]?.silver !== rewards[id].silver || expectedRewards[id]?.bronze !== rewards[id].bronze)) {
      return conflict('rewardAmounts');
    }
    if (!eligible.length && settlement.get('isSettled') === true) return {status:200, awardedStudentIds:[], awardedRewards:{}};

    if (issueRewards && eligible.length) {
      const refs = eligible.map(id => db.doc(`${root}/student_bank/${id}`));
      const wallets = await transaction.getAll(...refs);
      wallets.forEach((wallet,index) =>
        writeWallet(transaction, refs[index], wallet.data() ?? {}, term.academicYear, rewards[eligible[index]], fields)
      );
    }
    const claims = Object.fromEntries(eligible.map(id => [id,true]));
    transaction.set(settlementRef, {
      isSettled:true,
      settledAt:fields.serverTimestamp(),
      ...(eligible.length ? {silverRewardClaimed:claims} : {}),
      ...(eligible.length ? (issueRewards ? {homeworkRewards:rewards} : {silverRewardUnissued:claims}) : {}),
      ...(eligible.some(id=>settlement.get('historicalRewardRecheck.'+id)===true) ? {historicalRewardRecheck:Object.fromEntries(eligible
        .filter(id=>settlement.get('historicalRewardRecheck.'+id)===true)
        .map(id=>[id,fields.deleteField()]))} : {}),
    }, {merge:true});
    return {status:200, awardedStudentIds:issueRewards ? eligible : [], awardedRewards:issueRewards ? rewards : {}};
  });
}

export async function updateJg82Correction(db, input, actor, fields) {
  if (!actor || !['teacher','student'].includes(actor.role)) return {status:401};
  if (input?.action === 'toggle') return toggle(db, input, actor, fields);
  if (input?.action === 'finishGameReward') return finishGameReward(db,input,actor,fields);
  if (actor.role !== 'teacher') return {status:403};
  if (input?.action === 'teacherCyclePast' || input?.action === 'teacherCycleToday') return teacherCycle(db,input,fields);
  if (input?.action === 'excuseOverTarget') return excuseOverTarget(db,input,fields);
  if (input?.action === 'setAll') return setAll(db,input,fields);
  if (input?.action === 'teacherBatch') return teacherBatch(db, input, fields);
  if (input?.action === 'settle') return settle(db, input, fields);
  return {status:400};
}
