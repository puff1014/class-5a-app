import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { createJg82Identity } from './jg82-identity.mjs';
import { JG82_WALLET_VIEW_PURPOSE } from './jg82-pin-policy.js';

export const officialProject = 'class-5a-app';
export const previewProject = 'demo-jg82-bank';
const production = process.env.VERCEL_ENV === 'production';
const bankCookie = production ? '__Host-jg82-bank-session' : 'jg82-bank-session-local';
const walletViewCookie = production ? '__Host-jg82-wallet-view' : 'jg82-wallet-view-local';
const marketCookie = production ? '__Host-jg82-market' : 'jg82-market-local';
export const walletViewPurpose = JG82_WALLET_VIEW_PURPOSE;
export const marketPurpose = 'market';
const cookies = {[walletViewPurpose]:walletViewCookie,[marketPurpose]:marketCookie,bank:bankCookie};

export function getJg82Server() {
  if (process.env.JG82_BANK_ENABLED !== '1' || process.env.VITE_CLASS_SITE === 'jg83') return null;
  const preview = process.env.VERCEL_ENV !== 'production';
  const projectId = preview ? previewProject : officialProject;
  if (preview && (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8089'
    || process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:9099')) return null;
  if (!preview && (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST)) return null;
  const teacherUid = process.env.JG82_BANK_TEACHER_UID;
  const pepper = process.env.JG82_BANK_PIN_PEPPER;
  if (!teacherUid || !pepper) return null;

  let app = getApps().find(item => item.name === 'jg82-bank-' + projectId);
  if (!app) {
    const configuration = {projectId};
    if (!preview) {
      if (!process.env.JG82_FIREBASE_ADMIN) return null;
      const credentials = JSON.parse(process.env.JG82_FIREBASE_ADMIN);
      if (credentials.project_id !== projectId) return null;
      configuration.credential = cert(credentials);
    }
    app = initializeApp(configuration, 'jg82-bank-' + projectId);
  }
  const db = getFirestore(app);
  const auth = getAuth(app);
  const identity = createJg82Identity({db,pepper,allowPreview:preview});
  return {db,auth,identity,teacherUid,preview,walletReady:preview || process.env.JG82_BANK_WALLET_CUTOVER === '1'};
}

export function readSessionToken(req, purpose = 'bank') {
  const cookie = cookies[purpose];
  return req.headers.cookie?.split(';').map(value=>value.trim())
    .find(value=>value.startsWith(cookie+'='))?.slice(cookie.length + 1) ?? '';
}

export function setSessionCookie(res, token, maxAge, purpose = 'bank') {
  const cookie = cookies[purpose];
  const secure = production ? 'Secure; ' : '';
  const value = cookie+'='+token+'; Path=/; '+secure+'HttpOnly; SameSite=Strict; Max-Age='+maxAge;
  const existing = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', existing ? [].concat(existing,value) : value);
}

export async function getJg82Actor(req, service, purpose = 'bank', options) {
  const bearer = req.headers.authorization?.match(/^Bearer ([^\s]+)$/)?.[1];
  if (bearer) {
    const user = await service.auth.verifyIdToken(bearer, true).catch(()=>null);
    if (!user) return null;
    if (user.uid === service.teacherUid && user.firebase?.sign_in_provider === 'password') {
      return {role:'teacher'};
    }
  }
  const token = readSessionToken(req,purpose);
  if (!token) return null;
  const session = await service.identity.resolveSession(token,purpose,options);
  return session ? {...session,role:'student'} : null;
}

export function readJg82Request(req, res) {
  res.setHeader('Cache-Control','no-store');
  if (req.method !== 'POST') {
    res.status(405).json({error:'method-not-allowed'});
    return null;
  }
  const host = req.headers.host;
  const protocol = process.env.VERCEL_ENV === 'production' ? 'https://' : 'http://';
  if (!host || req.headers.origin !== protocol+host) {
    res.status(403).json({error:'wrong-origin'});
    return null;
  }
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? '')) {
    res.status(415).json({error:'invalid-input'});
    return null;
  }
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body) || JSON.stringify(body).length > 32768) {
    res.status(400).json({error:'invalid-input'});
    return null;
  }
  return body;
}
