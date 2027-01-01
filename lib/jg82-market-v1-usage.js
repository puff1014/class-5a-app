import { BankError } from './jg82-bank.js';
import { marketUsesV1 } from './jg82-market-v1-catalog.js';
import { isSchoolDateKey, marketLocalClock, marketSchoolDay } from './jg82-market-v1-school-days.js';
import { marketCardValidity, marketTermReference, marketUseDateWithinTerm } from './jg82-market-v1-term.js';

const benefits = ['lunchServing','homeworkSubmission','homeworkGrading','recitation'];
const priorityProducts = {
  lunchServing:['lunch-first-start','priority-pass','serving-first'],
  homeworkSubmission:['priority-review','priority-pass'],
  homeworkGrading:['priority-review'],
  recitation:['recitation-retry'],
};
const quotaLimits = {
  nap:{classLimit:3,studentLimit:1,productLimits:{'nap-video':1}},
  'lunch-music':{classLimit:1,studentLimit:1,productLimits:{}},
  'lunch-first':{classLimit:1,studentLimit:1,productLimits:{}},
};
const activeStatuses = ['pending','approved'];
const unusedStatuses = ['available',...activeStatuses];
const reservationKey = id => 'card--'+id;
const validStudent = value => typeof value==='string' && /^\d{1,2}$/.test(value) && Number(value)>0;
const emptyQueue = () => ({waiting:[],inProgress:null,lastCompleted:null,lastPriorityStudentId:null,turnCount:0});
const emptyRecess = () => ({closed:false,completedCount:0,outcomes:{},practice:{},used:{}});

function fail(code, status = 409) {
  throw new BankError(code,status);
}

function schoolTime(date,time) {
  return Date.parse(date+'T'+time+':00+08:00');
}

function cardGroup(card) {
  const group = card.usageGroup;
  return Object.hasOwn(quotaLimits,group) ? group : null;
}

function productKey(card) {
  return card.productKey ?? card.application?.productKey ?? card.productId;
}

function priorityBenefit(card,provided) {
  if (card.application.legacy) return null;
  const key = productKey(card);
  const allowed = benefits.filter(benefit=>priorityProducts[benefit].includes(key));
  if (!allowed.length) return null;
  if (provided == null && allowed.length===1) return allowed[0];
  if (allowed.includes(provided)) return provided;
  return fail('market-benefit-required',400);
}

function queueKey(benefit,recessId) {
  return benefit==='recitation' ? 'recitation--'+recessId : benefit;
}

function queueFor(state,benefit,recessId) {
  const key = queueKey(benefit,recessId);
  return state.queues[key] ??= emptyQueue();
}

function recessFor(state,id) {
  return state.recitation['period--'+id] ??= emptyRecess();
}

function cardOrder(a,b) {
  return (b.minLevel-a.minLevel) || (a.requestedAt-b.requestedAt)
    || (a.requestOrdinal-b.requestOrdinal) || a.id.localeCompare(b.id);
}

function sortedQueue(queue) {
  return [
    ...queue.waiting.filter(row=>row.cardId && row.status==='approved'),
    ...queue.waiting.filter(row=>row.cardId && row.status==='pending').sort(cardOrder),
    ...queue.waiting.filter(row=>!row.cardId),
  ];
}

function needsOtherTurn(queue,row) {
  const lastPriority = queue.lastPriorityStudentId ?? (queue.lastCompleted?.cardId ? queue.lastCompleted.studentId : null);
  return lastPriority===row.studentId && queue.waiting.some(other=>other.studentId!==row.studentId);
}

function eligiblePriority(queue,benefit) {
  const approved = queue.waiting.filter(row=>row.cardId && row.status==='approved');
  if (benefit==='recitation') return approved[0];
  return approved.find(row=>!(queue.turnCount>0 && ['lunch-first-start','serving-first'].includes(row.productKey))
    && !needsOtherTurn(queue,row));
}

function quotaStatus(state,studentId) {
  return Object.fromEntries(Object.entries(quotaLimits).map(([group,limits])=>{
    const reservations = Object.values(state.reservations).filter(row=>row.group===group);
    const reserved = reservations.filter(row=>row.status==='reserved').length;
    const recordedLegacyUsed = reservations.filter(row=>row.legacy).length;
    const legacyGroup = state.legacyUse?.[group];
    const used = reservations.length-reserved + Math.max(0,(legacyGroup?.classUsed??0)-recordedLegacyUsed);
    const studentReservations = studentId ? reservations.filter(row=>row.studentId===studentId) : [];
    const studentUsed = studentReservations.length + Math.max(0,
      (legacyGroup?.students[studentId]??0)-studentReservations.filter(row=>row.legacy).length);
    const productRemaining = Object.fromEntries(Object.entries(limits.productLimits).map(([key,limit])=>[
      key, Math.max(0,limit-reservations.filter(row=>row.productKey===key).length),
    ]));
    return [group,{
      limit:limits.classLimit,reserved,used,remaining:Math.max(0,limits.classLimit-reserved-used),
      studentRemaining:studentId ? Math.max(0,limits.studentLimit-studentUsed) : null,
      productRemaining,
    }];
  }));
}

function reserveCard(state,id,card) {
  const group = cardGroup(card);
  if (!group) return;
  const usage = quotaStatus(state,card.studentId)[group];
  const key = productKey(card);
  if (usage.remaining===0 || usage.studentRemaining===0 || usage.productRemaining[key]===0) fail('market-daily-limit');
  state.reservations[reservationKey(id)] = {group,studentId:card.studentId,productKey:key,status:'reserved'};
}

function consumeReservation(state,id,card) {
  if (!cardGroup(card)) return;
  const reservation = state.reservations[reservationKey(id)];
  if (!reservation || reservation.status!=='reserved' || reservation.studentId!==card.studentId) {
    fail('market-card-reservation-missing');
  }
  reservation.status = 'used';
}

async function readDayState(root,tx,date) {
  const ref = root.collection('usageV1').doc(date);
  const snapshot = tx ? await tx.get(ref) : await ref.get();
  const data = snapshot.data();
  if (data) return {ref,state:data};
  // Carry forward same-day usage already marked by the original market before V1 import.
  const queries = [
    root.collection('cards').where('usedOn','==',date),
    root.collection('dailyUse').where('day','==',date),
  ];
  const [issued,counters] = await Promise.all(queries.map(query=>tx?tx.get(query):query.get()));
  const reservations = Object.fromEntries(issued.docs.flatMap(doc=>{
    const card = doc.data();
    const group = cardGroup(card);
    return group ? [[reservationKey(doc.id),{group,studentId:card.studentId,productKey:productKey(card),status:'used',legacy:true}]] : [];
  }));
  const legacyUse = {};
  for (const doc of counters.docs) {
    const {group,studentId,used} = doc.data();
    if (!Object.hasOwn(quotaLimits,group) || !Number.isSafeInteger(used) || used<0) continue;
    const tally = legacyUse[group] ??= {classUsed:0,students:{}};
    if (validStudent(studentId)) tally.students[studentId] = used;
    else tally.classUsed = used;
  }
  return {ref,state:{date,reservations,legacyUse,queues:{},recitation:{},reviewTurns:{}}};
}

function dayResponse(state,schoolDay,studentId,at) {
  const priority = Object.fromEntries(Object.entries(state.queues).map(([benefit,queue])=>{
    const waiting = queue.waiting.filter(row=>!Number.isFinite(row.requestEndsAt) || row.requestEndsAt>at.getTime());
    const available = {...queue,waiting};
    const visible = sortedQueue(available);
    const publicQueue = {
      turnCount:queue.turnCount,waitingCount:visible.length,inProgress:Boolean(queue.inProgress),
    };
    if (studentId) {
      const index = visible.findIndex(row=>row.studentId===studentId);
      return [benefit,{...publicQueue,position:index===-1?null:index+1}];
    }
    return [benefit,{...queue,waiting:visible,nextEligibleCardId:eligiblePriority(available,benefit)?.cardId??null}];
  }));
  return {
    quota:quotaStatus(state,studentId),
    priority,
    schoolDay:schoolDay ? {...schoolDay,isToday:schoolDay.date===marketLocalClock(at).date} : null,
  };
}

export async function marketUsageSnapshot(root,tx,date,studentId,at = new Date()) {
  const [{state},day] = await Promise.all([readDayState(root,tx,date),marketSchoolDay(root,tx,date)]);
  return dayResponse(state,day,studentId,at);
}

function requireSchoolDay(day) {
  if (!day) fail('market-school-day-unconfirmed');
}

function requireTimeFields(day,fields) {
  if (fields.some(field=>!day[field])) fail('market-school-time-unconfirmed');
}

function requireWithin(time, start, end) {
  if (!(time>=start && time<end)) fail('market-application-window-closed');
}

function requireLiveRecess(day,time,id,grading = false) {
  const row = day.recesses.find(recess=>recess.id===id);
  if (!row || (grading && !row.grading)) fail('market-recess-unconfirmed');
  if (time<row.start || time>=row.end) fail('market-recess-closed');
  return row;
}

function checkRequestTime(card,day,clock,confirmed) {
  requireSchoolDay(day);
  const window = card.application.window;
  if ((cardGroup(card)==='nap'||card.application.use?.startEvent==='nap_start') && !day.napStart) {
    fail('market-application-window-closed');
  }
  if (!window?.event) fail('market-card-unavailable');
  if (window.event==='previous_school_day') {
    if (!day.previousSchoolDate) fail('market-school-day-unconfirmed');
    if (clock.date!==day.previousSchoolDate) fail('market-application-window-closed');
    return;
  }
  if (clock.date!==day.date) fail('market-application-window-closed');
  if (cardGroup(card)==='nap' && clock.time>='12:30') fail('market-application-window-closed');
  switch (window.event) {
    case 'legacy_on_site':
      if (!confirmed) fail('market-context-required');
      if (cardGroup(card)==='nap') {
        requireTimeFields(day,['napStart']);
        if (clock.time>=day.napStart) fail('market-application-window-closed');
      }
      break;
    case 'same_day_before_time':
      if (clock.time>=window.beforeLocal) fail('market-application-window-closed');
      break;
    case 'morning_activity':
    case 'same_day_morning':
      requireTimeFields(day,['morningStart','morningEnd']);
      requireWithin(clock.time,day.morningStart,day.morningEnd);
      break;
    case 'before_lunch_serving':
      requireTimeFields(day,['servingStart']);
      if (clock.time>=day.servingStart) fail('market-application-window-closed');
      if (!confirmed) fail('market-context-required');
      break;
    case 'after_assignment_before_dismissal':
    case 'after_assignment_before_time':
      requireTimeFields(day,['assignmentAnnouncedAt','dismissal']);
      requireWithin(clock.time,day.assignmentAnnouncedAt,
        window.beforeLocal && window.beforeLocal<day.dismissal ? window.beforeLocal : day.dismissal);
      break;
    case 'before_first_use':
      requireTimeFields(day,['dismissal']);
      if (clock.time>=day.dismissal) fail('market-application-window-closed');
      break;
    case 'immediately_after_unsuccessful_recitation':
      if (!confirmed) fail('market-context-required');
      break;
    default:
      fail('market-card-unavailable');
  }
}

function legacyApplication(application,group) {
  const events = {
    on_site:'legacy_on_site',same_day_morning:'morning_activity',
    previous_school_day:'previous_school_day',after_assignment_before_dismissal:'after_assignment_before_dismissal',
  };
  const event = events[application?.mode];
  return event ? {...application,legacy:true,window:{event},use:{
    type:'single',eligible:true,...(group==='nap' ? {startEvent:'nap_start'} : {}),
  }} : null;
}

function timedBenefitEnd(card,day) {
  const use = card.application.use;
  if (use.endEvent==='dismissal') return schoolTime(day.date,day.dismissal);
  if (use.startEvent==='nap_start') {
    const napEnd = schoolTime(day.date,day.napEnd);
    if (!use.durationMinutes) return napEnd;
    return Math.min(napEnd,schoolTime(day.date,day.napStart)+use.durationMinutes*60000);
  }
  return use.endLocal ? schoolTime(day.date,use.endLocal) : null;
}

function checkUseTime(card,day,clock,recessId,benefit) {
  requireSchoolDay(day);
  if (clock.date!==day.date) fail('market-use-date-mismatch');
  const use = card.application.use;
  requireTimeFields(day,['dismissal']);
  if (clock.time>=day.dismissal) fail('market-recess-closed');
  if (benefit==='recitation' || (!card.application.legacy && productKey(card)==='priority-review')) {
    requireLiveRecess(day,clock.time,recessId,use.teacherOpenPeriodsOnly);
  }
  if (benefit==='lunchServing' || use.period==='one_lunch') {
    const start = use.startEvent==='lunch_start' ? 'lunchStart' : 'servingStart';
    requireTimeFields(day,[start,'dismissal']);
    const lunchEnd=day.napStart??day.dismissal;
    const end = use.endLocal && use.endLocal<lunchEnd ? use.endLocal : lunchEnd;
    requireWithin(clock.time,day[start],end);
  }
  if (use.startEvent==='nap_start') {
    requireTimeFields(day,['napStart','napEnd']);
    requireWithin(clock.time,day.napStart,day.napEnd);
    if (schoolTime(day.date,clock.time)>=timedBenefitEnd(card,day)) fail('market-application-window-closed');
  }
}

function removeQueued(state,cardId,card) {
  if (state.reservations[reservationKey(cardId)]?.status==='reserved') delete state.reservations[reservationKey(cardId)];
  if (!card.benefit) return;
  const queue = queueFor(state,card.benefit,card.recessId);
  queue.waiting = queue.waiting.filter(row=>row.cardId!==cardId);
}

function priorityRow(queue,id) {
  const row = queue.waiting.find(row=>row.cardId===id);
  if (!row) fail('market-card-reservation-missing');
  return row;
}

function otherCompleted(recess,studentId,after) {
  return Object.entries(recess.outcomes).some(([id,outcome])=>id!==studentId && outcome.ordinal>after);
}

function recitationRequest(state,card,slot) {
  const recess = recessFor(state,slot.recessId);
  const failure = recess.outcomes[card.studentId];
  if (recess.closed || recess.used[card.studentId]) fail('market-recess-limit');
  if (!failure || failure.outcome!=='failed' || failure.consumed) fail('market-recitation-failure-required');
  const queue = queueFor(state,'recitation',slot.recessId);
  if (queue.waiting.some(row=>row.cardId && row.studentId===card.studentId)) fail('market-recess-limit');
  failure.consumed = true;
  return {
    ordinal:failure.ordinal,
    requiresOther:queue.waiting.some(row=>row.studentId!==card.studentId)
      || (queue.inProgress!==null && queue.inProgress.studentId!==card.studentId),
  };
}

function recitationUse(state,queue,card) {
  const recess = recessFor(state,card.recessId);
  const {ordinal,requiresOther} = card.recitationWait ?? {};
  if (recess.closed || recess.used[card.studentId]) fail('market-recess-limit');
  if (!Number.isSafeInteger(ordinal)) fail('market-recitation-failure-required');
  if (!otherCompleted(recess,card.studentId,ordinal)) {
    const waiting = queue.waiting.some(row=>row.studentId!==card.studentId);
    if (requiresOther || waiting || (recess.practice[card.studentId]??0)<ordinal) {
      fail('market-recitation-wait');
    }
  }
  recess.used[card.studentId] = true;
}

function reviewTurn(state,card,recessId,input) {
  if (productKey(card)!=='priority-review') return;
  const key = recessId+'--'+card.studentId;
  const turns = state.reviewTurns[key] ??= [];
  // A submission and its later grading can share one attempt. A resubmission is a new attempt.
  const roundKey = typeof input.roundKey==='string' && /^[a-zA-Z0-9_-]{1,60}$/.test(input.roundKey) ? input.roundKey : null;
  const turn = roundKey ? turns.find(row=>row.key===roundKey) :
    card.benefit==='homeworkGrading'
      ? turns.find(row=>row.key===null && row.benefits.length===1 && row.benefits[0]==='homeworkSubmission')
      : null;
  if (turn) {
    if (card.benefit!=='homeworkGrading' || turn.benefits.length!==1 || turn.benefits[0]!=='homeworkSubmission') {
      fail('market-recess-limit');
    }
    turn.benefits.push(card.benefit);
    return;
  }
  if (turns.length>=2) fail('market-recess-limit');
  turns.push({key:roundKey,benefits:[card.benefit]});
}

function startPriority(state,card,id,clock,input,day) {
  const recessId = input.recessId??card.recessId??day.recesses.find(row=>clock.time>=row.start && clock.time<row.end)?.id;
  if (card.benefit!=='recitation' && recessId) {
    const recitation = state.queues[queueKey('recitation',recessId)];
    if (recitation?.inProgress?.studentId===card.studentId
      || recitation?.waiting.some(row=>row.cardId && row.studentId===card.studentId)) {
      fail('market-recitation-wait');
    }
  }
  if (card.benefit==='recitation' && Object.entries(state.queues).some(([key,queue])=>
    !key.startsWith('recitation--') && queue.inProgress?.studentId===card.studentId
  )) fail('market-queue-in-progress');
  const queue = queueFor(state,card.benefit,card.recessId);
  if (queue.inProgress) fail('market-queue-in-progress');
  const current = priorityRow(queue,id);
  if (card.benefit==='recitation') {
    // A different student's regular turn takes precedence over the retry's wait condition.
    recitationUse(state,queue,card);
  }
  if (card.application.use.firstToServe && queue.turnCount>0) fail('market-first-turn-unavailable');
  if (card.benefit!=='recitation' && needsOtherTurn(queue,current)) fail('market-priority-intervening-turn');
  if (eligiblePriority(queue,card.benefit)?.id!==id) fail('market-priority-position');
  reviewTurn(state,card,recessId,input);
  queue.waiting = queue.waiting.filter(row=>row.id!==current.id);
  queue.turnCount++;
  queue.inProgress = {...current,turnId:queue.turnCount,startedTime:clock.time};
}

function expiredRecitationRequest(card,at) {
  if (card.benefit!=='recitation' || !activeStatuses.includes(card.status) || !isSchoolDateKey(card.scheduledDate)) return false;
  return Number.isFinite(card.requestEndsAt) ? at.getTime()>=card.requestEndsAt : card.scheduledDate<marketLocalClock(at).date;
}

function clearRequest(card) {
  const changes = {
    scheduledDate:null,requestDate:null,requestedAt:null,requestEndsAt:null,approvedAt:null,
    benefit:null,recessId:null,queueStatus:null,recitationWait:null,
  };
  if (card.status!=='used') changes.status='available';
  return changes;
}

function alreadyActive(card,at) {
  return card.status==='used' && card.activatedOn===marketLocalClock(at).date && Number.isFinite(card.activationEndsAt)
    && at.getTime()<card.activationEndsAt;
}

export function marketV1CardView(stored,termRecord,at) {
  const validity = marketCardValidity(stored,termRecord,at);
  const card = validity.status==='valid' && expiredRecitationRequest(stored,at)
    ? {...stored,...clearRequest(stored)}
    : stored;
  const status = validity.status==='expired' && unusedStatuses.includes(card.status) ? 'expired' : card.status;
  return {
    status,termVerified:validity.status!=='term-unverified',expiresAt:validity.term?.expiresAt??null,
    semesterEndDate:validity.term?.semesterEndDate??null,scheduledDate:card.scheduledDate??null,
    requestDate:card.requestDate??null,requestedAt:card.requestedAt??null,queueStatus:card.queueStatus??null,
    activatedOn:card.activatedOn??null,activationEndsAt:card.activationEndsAt??null,activeToday:validity.status==='valid' && alreadyActive(card,at),
    benefit:card.benefit??null,recessId:card.recessId??null,lastUseAt:card.lastUseAt??null,
    canRequestAgain:validity.status==='valid' && alreadyActive(card,at) && card.application?.use?.type==='day_pass',
  };
}

function validateSchedule(card,term,day,startDate) {
  requireSchoolDay(day);
  if (!marketUseDateWithinTerm(day.date,card,term) || day.date<startDate) fail('market-use-date-mismatch');
}

function requestSlot(card,input,day,clock,actor,confirmed,state,at) {
  const benefit = priorityBenefit(card,input.benefit);
  const slot = {
    requestDate:clock.date,scheduledDate:day.date,requestedAt:at.getTime(),approvedAt:null,
    benefit,recessId:null,recitationWait:null,requestEndsAt:null,
  };
  if (benefit==='recitation') {
    if (actor.role!=='teacher' || !confirmed) fail('market-context-required');
    const recess = requireLiveRecess(day,clock.time,input.recessId);
    slot.recessId = recess.id;
    slot.requestEndsAt = schoolTime(day.date,recess.end);
    slot.recitationWait = recitationRequest(state,card,slot);
  }
  if (productKey(card)==='priority-review') {
    const recess = day.recesses.find(row=>row.id===input.recessId && row.grading);
    if (input.recessId!=null && !recess) fail('market-recess-unconfirmed');
    slot.recessId = recess?.id??null;
  }
  return slot;
}

function addPriority(state,id,card,slot,minLevel) {
  if (!slot.benefit) return;
  const queue = queueFor(state,slot.benefit,slot.recessId);
  state.requestCount = (state.requestCount??0)+1;
  queue.waiting.push({
    id,cardId:id,studentId:card.studentId,status:'pending',productKey:productKey(card),
    minLevel,requestedAt:slot.requestedAt,requestOrdinal:state.requestCount,requestEndsAt:slot.requestEndsAt,
  });
}

function approvePriority(state,id,card) {
  if (!card.benefit) return;
  const queue = queueFor(state,card.benefit,card.recessId);
  const entry = priorityRow(queue,id);
  const next = sortedQueue(queue).find(row=>row.status==='pending');
  if (next?.id!==id) fail('market-priority-position');
  // Ordered by committed approval, separate from pending rank.
  queue.waiting = [...queue.waiting.filter(row=>row.id!==entry.id),{...entry,status:'approved'}];
}

export async function changeJg82V1Card(root,tx,snapshot,actor,input,at) {
  const {operation,contextConfirmed} = input;
  let card = snapshot.data();
  const sku = await tx.get(root.collection('products').doc(card.productId));
  const key = productKey(card);
  const usageGroup = card.usageGroup??sku.get('usageGroup');
  const original = card.application??sku.get('application');
  const application = original?.validityPolicy==='purchase_semester_end' && card.application
    ? original
    : legacyApplication(original?.validityPolicy ? null : original,usageGroup);
  card = {...card,application,productKey:card.productKey??application?.productKey??key,usageGroup};
  if (!card.application?.use || !card.productKey) fail('market-card-unavailable');
  const termRef = marketTermReference(root,card.purchased);
  const termRecord = termRef ? (await tx.get(termRef)).data() : null;
  const clock = marketLocalClock(at);
  const projectTime = marketCardValidity(card,termRecord,at);
  const active = alreadyActive(card,at) && card.application.use.type==='day_pass';
  if (projectTime.status==='term-unverified') fail('market-term-unverified');
  if (projectTime.status==='expired') fail('market-card-expired');
  const missedRecitation = operation==='request' && expiredRecitationRequest(card,at) ? card : null;
  if (missedRecitation) card = {...card,...clearRequest(card)};

  // A day-pass remains consumed while each later priority turn has its own request/approval.
  const slotStatus = active ? card.queueStatus??null : card.status;
  const canRelease = activeStatuses.includes(slotStatus);
  if (operation==='cancel' || operation==='return') {
    if (!canRelease) fail('market-card-status-changed');
    const saved = card.scheduledDate ? await readDayState(root,tx,card.scheduledDate) : null;
    if (saved) {
      removeQueued(saved.state,snapshot.id,card);
      tx.set(saved.ref,saved.state);
    }
    const changes = clearRequest(card);
    tx.update(snapshot.ref,{...changes,statusUpdatedAt:at});
    return {status:changes.status??'used',queueStatus:null};
  }
  if (card.status==='used' && !active) fail('market-card-status-changed');
  const legacyArrangement = !card.scheduledDate && card.application.legacy && activeStatuses.includes(slotStatus);
  const useDate = operation==='request' || legacyArrangement ? input.useDate??clock.date : card.scheduledDate;
  if (!isSchoolDateKey(useDate)) fail('invalid-market-date',400);
  if (operation!=='request' && input.useDate!=null && input.useDate!==useDate) fail('market-use-date-mismatch');
  const [{ref,state},day] = await Promise.all([readDayState(root,tx,useDate),marketSchoolDay(root,tx,useDate)]);
  validateSchedule(card,projectTime.term,day,clock.date);
  const oldDay = missedRecitation && missedRecitation.scheduledDate!==useDate
    ? await readDayState(root,tx,missedRecitation.scheduledDate)
    : null;
  if (missedRecitation) removeQueued(oldDay?.state??state,snapshot.id,missedRecitation);
  let changes;
  if (operation==='request') {
    if (canRelease || (!active && card.status!=='available')) fail('market-card-status-changed');
    const confirmed = actor.role==='teacher' && contextConfirmed===true;
    if (!active) checkRequestTime(card,day,clock,confirmed);
    if (active && useDate!==clock.date) fail('market-use-date-mismatch');
    const slot = requestSlot(card,input,day,clock,actor,confirmed,state,at);
    const minLevel = card.minLevel??sku.get('minLevel');
    if (slot.benefit && !Number.isSafeInteger(minLevel)) fail('market-card-unavailable');
    addPriority(state,snapshot.id,card,slot,minLevel);
    changes = {...slot,...(active ? {queueStatus:'pending'} : {status:'pending'})};
  } else if (operation==='approve') {
    if (slotStatus!=='pending') fail('market-card-status-changed');
    if (clock.date===day.date && day.dismissal && clock.time>=day.dismissal) fail('market-application-window-closed');
    const use = card.application.use;
    if ((use.playbackRightsRequired || use.teacherApprovalOfContent || use.teacherAgreement || use.eligible)
      && contextConfirmed!==true) fail('market-context-required');
    if (card.benefit==='recitation') {
      requireLiveRecess(day,clock.time,card.recessId);
      if (recessFor(state,card.recessId).closed) fail('market-recess-closed');
    }
    reserveCard(state,snapshot.id,card);
    approvePriority(state,snapshot.id,card);
    changes = {approvedAt:at.getTime(),scheduledDate:useDate,...(active ? {queueStatus:'approved'} : {status:'approved'})};
  } else {
    if (slotStatus!=='approved') fail('market-card-status-changed');
    if (contextConfirmed!==true) fail('market-context-required');
    if (card.recessId && input.recessId && input.recessId!==card.recessId) fail('market-recess-unconfirmed');
    const recessId = input.recessId??card.recessId;
    checkUseTime(card,day,clock,recessId,card.benefit);
    if (card.benefit) startPriority(state,card,snapshot.id,clock,input,day);
    if (legacyArrangement) reserveCard(state,snapshot.id,card);
    consumeReservation(state,snapshot.id,card);
    const activationEndsAt = timedBenefitEnd(card,day);
    changes = {
      status:'used',queueStatus:null,scheduledDate:useDate,usedOn:clock.date,lastUseAt:at.getTime(),
      activatedOn:active ? card.activatedOn : clock.date,
      activatedAt:active ? card.activatedAt : at.getTime(),
      activationEndsAt:active ? card.activationEndsAt : activationEndsAt,
    };
  }
  if (oldDay) tx.set(oldDay.ref,oldDay.state);
  tx.set(ref,state);
  tx.update(snapshot.ref,{...changes,statusUpdatedAt:at});
  return {status:changes.status??'used',queueStatus:changes.queueStatus??null,
    scheduledDate:useDate,activeToday:alreadyActive({...card,...changes},at)};
}

function normalizeQueueEvent(input) {
  const {operation,studentId,benefit,recessId} = input;
  const recitation = operation.startsWith('recitation-') || benefit==='recitation';
  const type = recitation ? 'recitation' : benefit;
  if (!benefits.includes(type)
    || (recitation && (typeof recessId!=='string' || !/^[a-zA-Z0-9_-]{1,30}$/.test(recessId)))
    || (studentId!=null && !validStudent(studentId))) fail('invalid-market-operation',400);
  return {type,recessId};
}

function finishQueue(queue,input) {
  if (!queue.inProgress) fail('market-no-active-turn');
  if (input.turnId!==queue.inProgress.turnId
    || (input.studentId!=null && input.studentId!==queue.inProgress.studentId)) fail('market-queue-turn-changed');
  const {studentId,cardId} = queue.inProgress;
  if (cardId) queue.lastPriorityStudentId = studentId;
  else if (queue.lastPriorityStudentId!==studentId) queue.lastPriorityStudentId = null;
  queue.lastCompleted = queue.inProgress;
  queue.inProgress = null;
}

function recordRecitation(state,queue,input,slot,at) {
  const recess = recessFor(state,slot.recessId);
  const {studentId,operation} = input;
  if (recess.closed) fail('market-recess-closed');
  if (!validStudent(studentId)) fail('invalid-market-operation',400);
  if (operation==='recitation-practiced') {
    const failure = recess.outcomes[studentId];
    if (!failure || failure.outcome!=='failed') fail('market-recitation-failure-required');
    recess.practice[studentId] = failure.ordinal;
    return;
  }
  if (queue.inProgress?.studentId!==studentId && queue.inProgress) fail('market-queue-in-progress');
  if (queue.inProgress) finishQueue(queue,input);
  else if (input.turnId!=null || recess.outcomes[studentId]) fail('market-queue-turn-changed');
  queue.waiting = queue.waiting.filter(row=>row.cardId || row.studentId!==studentId);
  recess.completedCount++;
  recess.outcomes[studentId] = {
    ordinal:recess.completedCount,outcome:operation==='recitation-failed'?'failed':'complete',at:at.getTime(),
  };
}

export async function changeJg82V1Queue(db,root,input,at) {
  if (input.contextConfirmed!==true || typeof input.operation!=='string') fail('market-context-required');
  const {operation,studentId} = input;
  if (!['queue-regular','queue-start-regular','queue-complete','recitation-failed','recitation-complete','recitation-practiced','recitation-bell'].includes(operation)) {
    fail('invalid-market-operation',400);
  }
  const slot = normalizeQueueEvent(input);
  const clock = marketLocalClock(at);
  const date = input.useDate??clock.date;
  if (clock.date!==date) fail('market-use-date-mismatch');
  return db.runTransaction(async tx=>{
    const [market,{ref,state},day] = await Promise.all([
      tx.get(root),readDayState(root,tx,date),marketSchoolDay(root,tx,date),
    ]);
    if (!marketUsesV1(market)) fail('market-not-open');
    requireSchoolDay(day);
    const queue = queueFor(state,slot.type,slot.recessId);
    if (slot.type==='recitation' && operation!=='recitation-bell') {
      requireLiveRecess(day,clock.time,slot.recessId);
      if (recessFor(state,slot.recessId).closed) fail('market-recess-closed');
    }
    if (operation==='recitation-bell') {
      if (!day.recesses.some(row=>row.id===slot.recessId)) fail('market-recess-unconfirmed');
      const cardRefs = queue.waiting.filter(row=>row.cardId).map(row=>root.collection('cards').doc(row.cardId));
      const cards = cardRefs.length ? await tx.getAll(...cardRefs) : [];
      for (const card of cards) {
        if (!card.exists || !activeStatuses.includes(card.get('status'))) continue;
        tx.update(card.ref,{...clearRequest(card.data()),statusUpdatedAt:at});
      }
      recessFor(state,slot.recessId).closed = true;
      queue.waiting = [];
      queue.inProgress = null;
    } else if (operation.startsWith('recitation-')) {
      recordRecitation(state,queue,input,slot,at);
    } else if (operation==='queue-regular') {
      if (!validStudent(studentId)) fail('invalid-market-operation',400);
      if (!queue.waiting.some(row=>!row.cardId && row.studentId===studentId)) {
        queue.waiting.push({id:'regular--'+studentId,cardId:null,studentId,status:'regular',requestedAt:at.getTime()});
      }
    } else if (operation==='queue-start-regular') {
      if (queue.inProgress) fail('market-queue-in-progress');
      const approved = queue.waiting.find(row=>row.cardId && row.status==='approved');
      const recitation = slot.type==='recitation' ? recessFor(state,slot.recessId) : null;
      const recitationWaiting = recitation && approved && !otherCompleted(
        recitation,approved.studentId,recitation.outcomes[approved.studentId]?.ordinal??0
      );
      const needsIntervening = approved && needsOtherTurn(queue,approved);
      if (eligiblePriority(queue,slot.type) && !recitationWaiting) fail('market-priority-position');
      const entry = queue.waiting.find(row=>!row.cardId && (!(needsIntervening || recitationWaiting)
        || row.studentId!==approved.studentId));
      if (!entry) fail('market-priority-position');
      queue.waiting = queue.waiting.filter(row=>row.id!==entry.id);
      queue.turnCount++;
      queue.inProgress = {...entry,turnId:queue.turnCount,startedTime:clock.time};
    } else {
      if (slot.type==='recitation') fail('invalid-market-operation',400);
      finishQueue(queue,input);
    }
    tx.set(ref,state);
    return dayResponse(state,day,null,at);
  });
}
