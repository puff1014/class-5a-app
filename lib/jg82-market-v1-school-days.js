import { env } from 'node:process';
import { BankError } from './jg82-bank.js';

const taipei = new Intl.DateTimeFormat('sv-SE',{
  timeZone:'Asia/Taipei', year:'numeric', month:'2-digit', day:'2-digit',
  hour:'2-digit', minute:'2-digit', hourCycle:'h23',
});
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timetableFields = [
  'morningStart','morningEnd','servingStart','lunchStart','napStart',
  'napEnd','assignmentAnnouncedAt','dismissal',
];

export function marketLocalClock(at = new Date()) {
  const [date,time] = taipei.format(at).split(' ');
  return {date,time};
}

export function isSchoolDateKey(value) {
  if (typeof value !== 'string' || !datePattern.test(value)) return false;
  const date = new Date(value+'T12:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10)===value;
}

function settingsRef(root) {
  return root.collection('settings').doc('schoolDays');
}

function settingsRoot(db) {
  if (db.projectId!=='class-5a-app'
    && !(db.projectId==='demo-jg82-bank' && /^127\.0\.0\.1:\d+$/.test(env.FIRESTORE_EMULATOR_HOST || ''))) {
    throw new BankError('wrong-project',403);
  }
  return db.doc('jg82_markets/115');
}

function normalizeTimetable(value) {
  if (!value || typeof value!=='object' || Array.isArray(value)) throw new BankError('invalid-market-calendar');
  const times = Object.fromEntries(timetableFields.map(key=>[key,value[key] || null]));
  if (Object.values(times).some(time=>time!==null && (typeof time!=='string' || !timePattern.test(time)))) {
    throw new BankError('invalid-market-calendar');
  }
  for (const [start,end] of [['morningStart','morningEnd'],['napStart','napEnd'],['servingStart','lunchStart']]) {
    if (times[start] && times[end] && (start==='servingStart'?times[start]>times[end]:times[start]>=times[end])) throw new BankError('invalid-market-calendar');
  }
  if (times.dismissal && Object.entries(times).some(([key,time])=>key!=='dismissal' && time && time>times.dismissal)) {
    throw new BankError('invalid-market-calendar');
  }
  const recesses = value.recesses??[];
  if (!Array.isArray(recesses) || recesses.length>12) throw new BankError('invalid-market-calendar');
  const seen = new Set();
  const list = recesses.map((row,index)=>{
    const {id=String(index+1),start,end,grading=false} = row??{};
    if (typeof id!=='string' || !/^[A-Za-z0-9_-]{1,30}$/.test(id) || seen.has(id)
      || !timePattern.test(start) || !timePattern.test(end) || start>=end
      || (times.dismissal && end>times.dismissal) || typeof grading!=='boolean') {
      throw new BankError('invalid-market-calendar');
    }
    seen.add(id);
    return {id,start,end,grading};
  }).sort((a,b)=>a.start.localeCompare(b.start));
  if (list.some((entry,index)=>index>0 && entry.start<list[index-1].end)) throw new BankError('invalid-market-calendar');
  return {...times,recesses:list};
}

function calendarValue(snapshot) {
  const value = snapshot.data()??{};
  return {schoolDates:value.schoolDates??[],weekly:value.weekly??{},dateOverrides:value.dateOverrides??{},revision:value.revision??0};
}

export async function jg82MarketCalendar(db) {
  return calendarValue(await settingsRef(settingsRoot(db)).get());
}

export async function saveJg82MarketCalendar(db,{schoolDates,weekly={},dateOverrides={},revision}={}) {
  if (!Array.isArray(schoolDates) || schoolDates.length>500 || schoolDates.some(x=>!isSchoolDateKey(x))
    || !weekly || typeof weekly!=='object' || Array.isArray(weekly)
    || !dateOverrides || typeof dateOverrides!=='object' || Array.isArray(dateOverrides)) {
    throw new BankError('invalid-market-calendar');
  }
  const dates = [...new Set(schoolDates)].sort();
  const school = new Set(dates);
  const week = Object.fromEntries(Object.entries(weekly).map(([day,timetable])=>{
    if (!/^[0-6]$/.test(day)) throw new BankError('invalid-market-calendar');
    return [day,normalizeTimetable(timetable)];
  }));
  const overrides = Object.fromEntries(Object.entries(dateOverrides).map(([date,timetable])=>{
    if (!school.has(date)) throw new BankError('invalid-market-calendar');
    return [date,normalizeTimetable(timetable)];
  }));
  const ref = settingsRef(settingsRoot(db));
  return db.runTransaction(async tx=>{
    const current = calendarValue(await tx.get(ref));
    if (revision!==current.revision) throw new BankError('market-calendar-changed',409);
    const saved = {schoolDates:dates,weekly:week,dateOverrides:overrides,revision:current.revision+1};
    tx.set(ref,saved);
    return saved;
  });
}

export async function marketSchoolDay(root,tx,date) {
  if (!isSchoolDateKey(date)) throw new BankError('invalid-market-date');
  const ref = settingsRef(root);
  const value = calendarValue(tx?await tx.get(ref):await ref.get());
  const index = value.schoolDates.indexOf(date);
  if (index===-1) return null;
  const day = new Date(date+'T12:00:00Z').getUTCDay();
  const times = value.dateOverrides[date]??value.weekly[day]??{};
  return {
    ...Object.fromEntries(timetableFields.map(key=>[key,times[key]??null])),
    date,previousSchoolDate:value.schoolDates[index-1]??null,recesses:times.recesses??[],
  };
}

// School-wide times do not fix the moment homework is announced. Only the
// authenticated teacher may record this event; the server supplies the time.
export async function announceJg82Assignments(db,date,at = new Date()) {
  const clock=marketLocalClock(at);
  if (clock.date!==date) throw new BankError('invalid-market-date');
  const ref=settingsRef(settingsRoot(db));
  return db.runTransaction(async tx=>{
    const calendar=calendarValue(await tx.get(ref));
    if (!calendar.schoolDates.includes(date)) throw new BankError('market-school-day-unconfirmed',409);
    const weekday=new Date(date+'T12:00:00Z').getUTCDay();
    const times=calendar.dateOverrides[date]??calendar.weekly[weekday];
    if (!times?.dismissal || clock.time>=times.dismissal) throw new BankError('market-application-window-closed',409);
    if (times.assignmentAnnouncedAt) return {date,time:times.assignmentAnnouncedAt};
    tx.update(ref,{['dateOverrides.'+date]:{...times,assignmentAnnouncedAt:clock.time},revision:calendar.revision+1});
    return {date,time:clock.time};
  });
}
