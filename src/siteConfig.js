const site = import.meta.env.VITE_CLASS_SITE ?? 'original';

if (!['original', 'jg83'].includes(site)) {
  throw new Error('VITE_CLASS_SITE 必須為 original 或 jg83。');
}

export const isJg83 = site === 'jg83';

export const jg83FirebaseConfig = {
  apiKey: 'AIzaSyDaiJ-7Bba71uX7X32QikzmFiGkx3Fl6gY',
  authDomain: 'class-jg83-homework.firebaseapp.com',
  projectId: 'class-jg83-homework',
  storageBucket: 'class-jg83-homework.firebasestorage.app',
  messagingSenderId: '449681139814',
  appId: '1:449681139814:web:34212f0eda13cb686ea5a7'
};

const jg83TeacherUid = 'UXLnpfSB1tP1lq9GZzDnmnIm1873';

export function isTeacher(user) {
  return Boolean(user && !user.isAnonymous && (!isJg83 || user.uid === jg83TeacherUid));
}

export const academicYears = isJg83 ? {
  '115': { label: '115 學年度 (五年級)', className: '五年甲班', startYear: 2026, endYear: 2027 },
  '116': { label: '116 學年度 (六年級)', className: '六年甲班', startYear: 2027, endYear: 2028 }
} : {
  '114': { label: '114 學年度 (五年級)', className: '五年甲班', startYear: 2025, endYear: 2026 },
  '115': { label: '115 學年度 (六年級)', className: '六年甲班', startYear: 2026, endYear: 2027 }
};

export function getInitialAcademicYear(date) {
  if (isJg83 && date >= '2027-08-01') return '116';
  return '115';
}

export function getAnnouncementsCollection(year) {
  return year === '114' ? 'announcements' : `${year}_announcements`;
}
