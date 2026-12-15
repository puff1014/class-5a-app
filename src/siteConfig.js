/* global __VERCEL_PREVIEW__ */
const site = import.meta.env.VITE_CLASS_SITE ?? 'original';

if (!['original', 'jg83'].includes(site)) {
  throw new Error('VITE_CLASS_SITE 必須為 original 或 jg83。');
}

export const isJg83 = site === 'jg83';

export const isJg82Preview = !isJg83 && (
  __VERCEL_PREVIEW__ || Boolean(import.meta.env.VITE_JG82_PREVIEW_FIREBASE_CONFIG)
);
export const jg82PreviewFirebaseConfig = isJg82Preview
  ? JSON.parse(import.meta.env.VITE_JG82_PREVIEW_FIREBASE_CONFIG || 'null')
  : null;
export const isJg82Emulator = !isJg83 && import.meta.env.VITE_JG82_EMULATORS === '1';
if (isJg82Preview && (!jg82PreviewFirebaseConfig?.projectId ||
  ['class-5a-app','class-jg83-homework'].includes(jg82PreviewFirebaseConfig.projectId))) {
  throw new Error('82 屆 Preview 必須使用獨立的 Firebase 測試專案。');
}
if (isJg82Emulator && jg82PreviewFirebaseConfig?.projectId !== 'demo-jg82-bank') {
  throw new Error('82 屆模擬器必須使用 demo-jg82-bank 專案。');
}

const productionFirebaseConfig = {
  apiKey: 'AIzaSyDaiJ-7Bba71uX7X32QikzmFiGkx3Fl6gY',
  authDomain: 'class-jg83-homework.firebaseapp.com',
  projectId: 'class-jg83-homework',
  storageBucket: 'class-jg83-homework.firebasestorage.app',
  messagingSenderId: '449681139814',
  appId: '1:449681139814:web:34212f0eda13cb686ea5a7'
};

export const isJg83Preview = isJg83 && (
  __VERCEL_PREVIEW__
  || Boolean(import.meta.env.VITE_JG83_PREVIEW_FIREBASE_CONFIG)
);

const previewFirebaseConfig = isJg83Preview
  ? JSON.parse(import.meta.env.VITE_JG83_PREVIEW_FIREBASE_CONFIG || 'null')
  : null;

if (isJg83Preview && (
  !previewFirebaseConfig?.projectId
  || ['class-jg83-homework', 'class-5a-app'].includes(previewFirebaseConfig.projectId)
)) {
  throw new Error('83 屆 Preview 必須使用獨立的 Firebase 測試專案。');
}

export const jg83FirebaseConfig = isJg83Preview ? previewFirebaseConfig : productionFirebaseConfig;

const jg83TeacherUid = isJg83Preview
  ? import.meta.env.VITE_JG83_PREVIEW_TEACHER_UID
  : 'UXLnpfSB1tP1lq9GZzDnmnIm1873';

export function isTeacher(user) {
  if (!user || user.isAnonymous) return false;
  if (isJg83) return user.uid === jg83TeacherUid;
  return !isJg82Preview || user.uid === import.meta.env.VITE_JG82_PREVIEW_TEACHER_UID;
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
