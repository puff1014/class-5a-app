export const deadlineKey = 'jg82-homework-deadline';
const taipei = new Intl.DateTimeFormat('sv-SE', {
  timeZone:'Asia/Taipei', year:'numeric', month:'2-digit', day:'2-digit',
  hour:'2-digit', minute:'2-digit', hourCycle:'h23',
});
const validTime = time => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);

export function effectiveDeadline(rule, date, id, assignmentId) {
  id = String(id);
  const temp = rule?.temporary;
  if (temp?.date === date && (temp.scope === 'all' ||
    (temp.scope === 'selected' && temp.assignmentIds?.includes(assignmentId)))) {
    return validTime(temp.time) && temp.ids?.includes(id) ? temp.time : null;
  }
  return validTime(rule?.time) && rule?.starts?.[id] <= date &&
    rule.ids?.includes(id) ? rule.time : null;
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
