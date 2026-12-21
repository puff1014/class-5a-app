export const deadlineKey = 'jg82-homework-deadline';
const taipei = new Intl.DateTimeFormat('sv-SE', {
  timeZone:'Asia/Taipei', year:'numeric', month:'2-digit', day:'2-digit',
  hour:'2-digit', minute:'2-digit', hourCycle:'h23',
});

export function applies(rule, date, id) {
  return Boolean(rule && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(rule.time)
    && rule.starts?.[id] <= date
    && Array.isArray(rule.ids) && rule.ids.includes(String(id)));
}

export function homeworkDate(now) {
  return taipei.format(now).slice(0, 10);
}

// The entire selected minute counts as within the teacher's target time.
export function completion(rule, date, id, now) {
  const timestamp = taipei.format(now);
  const today = timestamp.slice(0, 10);
  if (today > date) return 'late';
  if (today < date) return false;
  return applies(rule, date, id) && timestamp.slice(11) > rule.time ? 'overTarget' : true;
}
