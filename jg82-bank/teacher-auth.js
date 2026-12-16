import { initializeApp } from 'firebase/app';
import { browserSessionPersistence, connectAuthEmulator, initializeAuth, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { isJg82Emulator, jg82PreviewFirebaseConfig } from '../src/siteConfig.js';
import { jg82BankRequest } from '../src/jg82BankSession.js';

const productionAuthConfig = {
  apiKey:'AIzaSyArwz6gPeW9lNq_8LOfnKYwZmkRN-Wgtb8',
  authDomain:'class-5a-app.firebaseapp.com',
  projectId:'class-5a-app',
};

const app = initializeApp(jg82PreviewFirebaseConfig ?? productionAuthConfig,'jg82-bank-teacher');
const auth = initializeAuth(app,{persistence:browserSessionPersistence});
if (isJg82Emulator) connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});

export async function loadTeacherPinRoster() {
  await auth.authStateReady();
  if (!auth.currentUser) return null;
  try {
    const {students} = await jg82BankRequest('pin-roster',{},auth.currentUser);
    return students;
  } catch (error) {
    if (error.code === 'pin-required' || error.code === 'teacher-required') {
      await logoutTeacher();
      throw new Error('此帳號無法管理六甲學生 PIN，請使用六甲教師帳號。');
    }
    throw error;
  }
}

export async function loginTeacher(email,password) {
  try {
    await signInWithEmailAndPassword(auth,email,password);
  } catch (error) {
    if (error.code === 'auth/too-many-requests') throw new Error('嘗試次數過多，請稍後再試。');
    if (error.code === 'auth/network-request-failed') throw new Error('連線失敗，請再試一次。');
    throw new Error('教師帳號或密碼有誤，請再核對。');
  }
  return loadTeacherPinRoster();
}

export async function saveTeacherPin(student,pin) {
  if (!auth.currentUser) throw new Error('教師登入已失效，請重新登入。');
  const {seat,studentId} = student;
  await jg82BankRequest('set-pin',{seat,studentId,pin},auth.currentUser);
}

export function teacherMarketRequest(action,body = {}) {
  if (!auth.currentUser) throw new Error('教師登入已失效，請重新登入。');
  return jg82BankRequest(action,body,auth.currentUser);
}

export function logoutTeacher() {
  return signOut(auth);
}
