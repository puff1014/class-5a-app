export const deadlineKey = 'jg82-homework-deadline';
const taipei = new Intl.DateTimeFormat('sv-SE', {
  timeZone:'Asia/Taipei', year:'numeric', month:'2-digit', day:'2-digit',
  hour:'2-digit', minute:'2-digit', hourCycle:'h23',
});
const validTime = time => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);

export const unlimitedDeadline = 'unlimited';
const routineDeadline = 'routine';
const validOverride = value => validTime(value) || value === unlimitedDeadline || value === routineDeadline;

// The teacher can type 830, 0830, 08:30 or full-width digits.
// A single zero is the explicit no-limit setting; blank restores the routine.
export function parseDeadlineInput(raw, allowUnlimited = true) {
  const text = String(raw ?? '').trim().replace(/[０-９]/g, ch => String(ch.charCodeAt(0)-65296)).replace(/：/g, ':');
  if (!text) return '';
  if (allowUnlimited && (text === '0' || text === '不限')) return unlimitedDeadline;
  if (validTime(text)) return text;
  if (/^\d{3,4}$/.test(text)) {
    const digits = text.padStart(4,'0');
    const time = digits.slice(0,2)+':'+digits.slice(2);
    if (validTime(time)) return time;
  }
  return undefined;
}

// Legacy settings remain readable. Earlier temporary rules applied to all
// students in their assignment scope, including explicit removal of a limit.
export function deadlineOverride(rule,date,id,assignmentId) {
  id = String(id);
  const temp = rule?.temporary;
  if (temp?.date !== date) return undefined;
  if (temp.mode === 'matrix') {
    const cell = temp.cells?.[assignmentId]?.[id];
    const value = validOverride(cell) ? cell : temp.defaults?.[id];
    return validOverride(value) && value !== routineDeadline ? value : undefined;
  }
  if (temp.scope === 'all' || (temp.scope === 'selected' && temp.assignmentIds?.includes(assignmentId))) {
    return validTime(temp.time) && temp.ids?.includes(id) ? temp.time : unlimitedDeadline;
  }
  return undefined;
}

export function effectiveDeadline(rule, date, id, assignmentId) {
  id = String(id);
  const override = deadlineOverride(rule,date,id,assignmentId);
  if (override !== undefined) return validTime(override) ? override : null;
  return validTime(rule?.time) && rule?.starts?.[id] <= date &&
    rule.ids?.includes(id) ? rule.time : null;
}

export function matrixTemporary(rule,date,studentIds) {
  const old = rule?.temporary;
  const empty = {date,mode:'matrix',defaults:{},cells:{}};
  if (old?.date !== date) return empty;
  if (old.mode === 'matrix') return {
    ...empty,defaults:{...old.defaults},
    cells:Object.fromEntries(Object.entries(old.cells ?? {}).map(([id,row])=>[id,{...row}]))
  };
  const row = Object.fromEntries(studentIds.map(id=>[String(id),
    validTime(old.time) && old.ids?.includes(String(id)) ? old.time : unlimitedDeadline]));
  if (old.scope === 'all') empty.defaults = row;
  else if (old.scope === 'selected') empty.cells = Object.fromEntries((old.assignmentIds ?? []).map(id=>[id,{...row}]));
  return empty;
}

// For an entire student row, a default also covers tasks added later today.
// A single assignment edit replaces only that cell. Restoring a cell may
// explicitly bypass the student's temporary default.
export function changeDeadlineMatrix(matrix,studentIds,assignmentIds,value,allTasks=false) {
  const next = { ...matrix,defaults:{...matrix.defaults},cells:{...matrix.cells} };
  for (const studentId of studentIds.map(String)) {
    if (allTasks) {
      if (value === '') delete next.defaults[studentId];
      else next.defaults[studentId]=value;
      for (const [taskId,row] of Object.entries(next.cells)) {
        const copy = {...row};
        delete copy[studentId];
        if (Object.keys(copy).length) next.cells[taskId]=copy;
        else delete next.cells[taskId];
      }
    } else for (const taskId of assignmentIds) {
      const row={...next.cells[taskId]};
      if (value === '') {
        if (next.defaults[studentId] !== undefined) row[studentId]=routineDeadline;
        else delete row[studentId];
      } else row[studentId]=value;
      if (Object.keys(row).length) next.cells[taskId]=row;
      else delete next.cells[taskId];
    }
  }
  return next;
}

export function applies(rule, date, id, assignmentId) {
  return Boolean(effectiveDeadline(rule,date,id,assignmentId));
}
export function homeworkDate(now) {
  return taipei.format(now).slice(0, 10);
}

// The entire selected minute counts as within the teacher's target time.
export function completion(rule, date, id, now, assignmentId) {
  const timestamp = taipei.format(now);
  const today = timestamp.slice(0, 10);
  if (today > date) return 'late';
  if (today < date) return false;
  const time = effectiveDeadline(rule,date,id,assignmentId);
  return time && timestamp.slice(11) > time ? 'overTarget' : true;
}

// A bulk completion is a registration of missing work, not a rewrite of earlier checks.
export function bulkCell(rule,date,id,now,assignment,target) {
  if (!target) return {status:false,missed:false};
  if (assignment.submissionStatus?.[id] !== false) return null;
  const result = completion(rule,date,id,now,assignment.id);
  return {status:result === 'overTarget' ? true : result,missed:result === 'overTarget'};
}


// Historical teacher corrections retain the original classification once a
// correction begins. Current routine settings may have changed since that day;
// only an explicit date-specific setting and recorded time can establish it.
export function historicalTargetEvidence(rule,date,id,assignment,assignmentId) {
  const saved=assignment.historicalTargetEvidence?.[id];
  if (['overTarget','onTime','unknown'].includes(saved)) return saved;
  const marked=assignment.deadlineMissed?.[id];
  if (marked===true) return 'overTarget';
  if (marked===false) return 'onTime';
  const raw=assignment.completedAt?.[id];
  const override=deadlineOverride(rule,date,id,assignmentId);
  if (raw!=null && override!==undefined) {
    const exact=typeof raw==='string' && !/T|\d{2}:\d{2}/.test(raw) ? null : raw;
    const recorded=exact==null ? null : exact?.toDate ? exact.toDate() :
      typeof exact?.seconds==='number' ? new Date(exact.seconds*1000) : new Date(exact);
    if (recorded && !Number.isNaN(recorded.getTime()) && homeworkDate(recorded)===date)
      return completion(rule,date,id,recorded,assignmentId)==='overTarget'?'overTarget':'onTime';
  }
  if (assignment.submissionStatus?.[id]===true) return 'onTime';
  return 'unknown';
}

export function historicalTeacherCell(rule,date,id,assignment,assignmentId) {
  const evidence=historicalTargetEvidence(rule,date,id,assignment,assignmentId);
  const order=evidence==='overTarget' ? [false,'late','overTarget',true] : [false,'late',true,'overTarget'];
  const current=assignment.submissionStatus?.[id]??true;
  const state=current===true && assignment.deadlineMissed?.[id]===true?'overTarget':current;
  const next=order[(order.indexOf(state)+1)%order.length];
  return {status:next==='overTarget'?true:next,missed:next==='overTarget',evidence};
}


// The teacher can explicitly cycle all three same-day states. The first
// completion uses the actual cutoff; the other completed state is available
// on the very next click, then incomplete. Existing green/circle records
// without cycle metadata start from their recorded completion classification.
export function todayTeacherCell(rule,date,id,assignment,now,assignmentId) {
  const current=assignment.submissionStatus?.[id]??true;
  const marked=assignment.deadlineMissed?.[id]===true;
  const recorded=assignment.teacherTodayCycleFirst?.[id];
  if(current===false) {
    const first=completion(rule,date,id,now,assignmentId)==='overTarget'?'overTarget':'onTime';
    return {status:true,missed:first==='overTarget',first};
  }
  if(current!==true) return {status:false,missed:false,first:null};
  const actual=marked?'overTarget':'onTime';
  const first=['overTarget','onTime'].includes(recorded)?recorded:actual;
  if(actual===first) return {status:true,missed:!marked,first};
  return {status:false,missed:false,first:null};
}
