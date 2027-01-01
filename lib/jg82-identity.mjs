import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { jg82DefaultStudents } from './jg82-default-students.js';
import { JG82_INITIAL_PIN, JG82_WALLET_VIEW_PURPOSE } from './jg82-pin-policy.js';

const deriveKey = promisify(scrypt);
const liveProject = 'class-5a-app';
const previewProject = 'demo-jg82-bank';
const rosterPath = 'artifacts/class-5a-app/public/data/students';
const credentialPath = 'jg82_bank_credentials';
const pinClaimPath = 'jg82_bank_pin_claims';
const rateLimitPath = 'jg82_bank_pin_limits';
const sessionPath = 'jg82_bank_sessions';
const rateWindowMs = 10 * 60_000;
const maxAttempts = 5;
const sessionDurationMs = 8 * 60 * 60_000;
const base64urlPattern = /^[A-Za-z0-9_-]+$/;

export class Jg82IdentityError extends Error {
  constructor(code, retryAfterSeconds) {
    super(code);
    this.name = 'Jg82IdentityError';
    this.code = code;
    if (retryAfterSeconds !== undefined) this.retryAfterSeconds = retryAfterSeconds;
  }
}

function seatKey(seat) {
  if (typeof seat !== 'string' || !/^\d{1,2}$/.test(seat) || Number(seat) === 0) return null;
  return seat.padStart(2, '0');
}

function isPin(pin) {
  return typeof pin === 'string' && /^[0-9]{4}$/.test(pin);
}

function isToken(token) {
  return typeof token === 'string' && token.length === 43 && base64urlPattern.test(token) &&
    Buffer.from(token, 'base64url').toString('base64url') === token;
}

function validatePepper(pepper) {
  if (typeof pepper !== 'string' || !base64urlPattern.test(pepper)) {
    throw new Jg82IdentityError('invalid-pepper');
  }
  const secret = Buffer.from(pepper, 'base64url');
  if (secret.length < 32 || secret.toString('base64url') !== pepper) {
    throw new Jg82IdentityError('invalid-pepper');
  }
  return secret;
}

export function createJg82Identity({
  db, pepper, clock = Date.now, allowPreview = false,
  defaultStudents = allowPreview ? [] : jg82DefaultStudents,
}) {
  const expectedProject = allowPreview === true ? previewProject : liveProject;
  if (db?.projectId !== expectedProject) throw new Jg82IdentityError('wrong-project');
  const secret = validatePepper(pepper);
  const initialPinClaimId = pinMaterial(JG82_INITIAL_PIN, 'uniqueness').toString('base64url');
  const credentialRef = seat => db.doc(`${credentialPath}/${seat}`);
  const rateLimitRef = seat => db.doc(`${rateLimitPath}/${seat}`);
  const sessionRef = token => db.doc(`${sessionPath}/${createHash('sha256').update(token).digest('hex')}`);
  const roster = db.collection(rosterPath);
  const studentsById = new Map(defaultStudents.map(student=>[student.id,student]));

  async function currentRosterStudent(transaction, studentId) {
    const cloudStudent = await transaction.get(roster.doc(studentId));
    if (cloudStudent.exists) return {studentId,source:'firestore',name:cloudStudent.get('name')};
    const defaultStudent = studentsById.get(studentId);
    if (!defaultStudent) return null;
    const entries = await transaction.get(roster.limit(1).select());
    return entries.empty ? {studentId,source:'default',name:defaultStudent.name} : null;
  }

  function boundRosterSource(credential) {
    return credential?.rosterSource ?? 'firestore';
  }

  function acceptsInitialPin(credential, studentId, rosterSource) {
    return !credential || (credential.pinClaimId === initialPinClaimId &&
      credential.studentId === studentId && boundRosterSource(credential) === rosterSource);
  }

  function createSession(transaction, {seat, studentId, purpose, ...binding}) {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = clock() + sessionDurationMs;
    transaction.create(sessionRef(token), {
      seat, studentId, purpose, ...binding, expiresAt, deleteAfter: new Date(expiresAt),
    });
    return {token,expiresAt,studentId,seat};
  }

  async function loginWithInitialPin(seat) {
    const candidates = [...new Set([String(Number(seat)),seat])];
    return db.runTransaction(async transaction => {
      const credential = (await transaction.get(credentialRef(seat))).data();
      const matches = await Promise.all(candidates.map(studentId=>currentRosterStudent(transaction,studentId)));
      const enrolled = matches.filter(Boolean);
      if (enrolled.length !== 1) throw new Jg82IdentityError('invalid-sign-in');
      const {studentId,source} = enrolled[0];
      if (!acceptsInitialPin(credential,studentId,source)) {
        throw new Jg82IdentityError('invalid-sign-in');
      }
      return createSession(transaction,{
        seat,studentId,purpose:JG82_WALLET_VIEW_PURPOSE,initialRosterSource:source,
      });
    });
  }

  function pinMaterial(pin, purpose) {
    return createHmac('sha256', secret).update(`jg82-bank-v1/${purpose}\0${pin}`).digest();
  }

  async function pinDigest(pin, salt) {
    return deriveKey(pinMaterial(pin, 'pin'), salt, 32);
  }

  // Server-only operation. The caller first authorizes the class teacher.
  async function setStudentPin({ seat, studentId, pin } = {}) {
    const key = seatKey(seat);
    if (!key || seatKey(studentId) !== key || !isPin(pin)) {
      throw new Jg82IdentityError('invalid-student-binding');
    }
    if (pin === JG82_INITIAL_PIN) throw new Jg82IdentityError('reserved-initial-pin');
    const salt = randomBytes(16).toString('base64url');
    const digest = (await pinDigest(pin, salt)).toString('base64url');
    const generation = randomBytes(16).toString('base64url');
    const pinClaimId = pinMaterial(pin, 'uniqueness').toString('base64url');
    const claimRef = db.doc(`${pinClaimPath}/${pinClaimId}`);
    const currentRef = credentialRef(key);

    return db.runTransaction(async transaction => {
      const [student, currentSnapshot, pinClaim] = await Promise.all([
        currentRosterStudent(transaction,studentId),
        transaction.get(currentRef),
        transaction.get(claimRef),
      ]);
      const rosterSource = student?.source;
      const current = currentSnapshot.data();
      if (!rosterSource || (current && current.studentId !== studentId && boundRosterSource(current) === rosterSource)) {
        throw new Jg82IdentityError('invalid-student-binding');
      }
      if (pinClaim.exists && pinClaim.get('seat') !== key) throw new Jg82IdentityError('pin-in-use');

      const previousClaimId = current?.pinClaimId;
      if (previousClaimId && previousClaimId !== pinClaimId) {
        transaction.delete(db.doc(`${pinClaimPath}/${previousClaimId}`));
      }
      transaction.set(claimRef, { seat: key });
      transaction.set(currentRef, { studentId, salt, digest, generation, pinClaimId, rosterSource });
      transaction.delete(rateLimitRef(key));
      return { seat: key, studentId };
    });
  }

  async function reserveAttempt(key) {
    const now = clock();
    const limitRef = rateLimitRef(key);
    return db.runTransaction(async transaction => {
      const [credentialSnapshot, limitSnapshot] = await Promise.all([
        transaction.get(credentialRef(key)),
        transaction.get(limitRef),
      ]);
      const credential = credentialSnapshot.data();
      if (!credential) throw new Jg82IdentityError('invalid-sign-in');
      const limit = limitSnapshot.data();
      const activeWindow = limit && Number.isSafeInteger(limit.windowUntil) && limit.windowUntil > now;
      const attempts = activeWindow ? limit.attempts : 0;
      const windowUntil = activeWindow ? limit.windowUntil : now + rateWindowMs;
      if (attempts >= maxAttempts) {
        throw new Jg82IdentityError('rate-limit', Math.ceil((windowUntil - now) / 1000));
      }
      transaction.set(limitRef, { attempts: attempts + 1, windowUntil });
      return { credential, windowUntil };
    });
  }

  async function login({ seat, pin } = {}, purpose = 'bank') {
    const key = seatKey(seat);
    if (!key || !isPin(pin)) throw new Jg82IdentityError('invalid-sign-in');
    if (pin === JG82_INITIAL_PIN) {
      if (purpose === JG82_WALLET_VIEW_PURPOSE) return loginWithInitialPin(key);
      throw new Jg82IdentityError('pin-setup-required');
    }
    const { credential, windowUntil } = await reserveAttempt(key);
    const expected = Buffer.from(credential.digest, 'base64url');
    const supplied = await pinDigest(pin, credential.salt);
    if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
      throw new Jg82IdentityError('invalid-sign-in');
    }

    const { studentId, generation } = credential;
    return db.runTransaction(async transaction => {
      const [current, student, limit] = await Promise.all([
        transaction.get(credentialRef(key)),
        currentRosterStudent(transaction,studentId),
        transaction.get(rateLimitRef(key)),
      ]);
      if (student?.source !== boundRosterSource(credential) || current.get('generation') !== generation ||
        current.get('studentId') !== studentId) {
        throw new Jg82IdentityError('invalid-sign-in');
      }
      if (limit.get('windowUntil') === windowUntil && limit.get('attempts') > 0) {
        transaction.update(rateLimitRef(key), { attempts: limit.get('attempts') - 1 });
      }
      return createSession(transaction,{seat:key,studentId,generation,purpose});
    });
  }

  async function resolveSession(token, purpose = 'bank', {includeStudentName=false} = {}) {
    if (!isToken(token)) return null;
    return db.runTransaction(async transaction => {
      const session = (await transaction.get(sessionRef(token))).data();
      if (!session || session.expiresAt <= clock() || (session.purpose ?? 'bank') !== purpose) return null;
      const { seat, studentId, generation, initialRosterSource } = session;
      const [credential, student] = await Promise.all([
        transaction.get(credentialRef(seat)),
        currentRosterStudent(transaction,studentId),
      ]);
      const rosterSource = student?.source;
      if (purpose === JG82_WALLET_VIEW_PURPOSE && initialRosterSource) {
        return rosterSource === initialRosterSource && acceptsInitialPin(credential.data(),studentId,rosterSource)
          ? {seat,studentId}
          : null;
      }
      if (rosterSource !== boundRosterSource(credential.data()) || credential.get('generation') !== generation ||
          credential.get('studentId') !== studentId || credential.get('pinClaimId') === initialPinClaimId) return null;
      const studentName = typeof student.name === 'string' ? student.name.trim() : '';
      return (purpose === JG82_WALLET_VIEW_PURPOSE || includeStudentName) && studentName
        ? {seat,studentId,studentName} : {seat,studentId};
    }, { readOnly: true });
  }

  async function revokeSession(token, purpose = 'bank') {
    if (!isToken(token)) return;
    const ref = sessionRef(token);
    await db.runTransaction(async transaction => {
      const session = (await transaction.get(ref)).data();
      if (session && (session.purpose ?? 'bank') === purpose) transaction.delete(ref);
    });
  }

  async function listStudentPins() {
    const snapshot = await roster.select('name').get();
    const rosterSource = snapshot.empty ? 'default' : 'firestore';
    const rows = snapshot.empty ? defaultStudents : snapshot.docs.map(doc=>({id:doc.id,name:doc.get('name')}));
    const students = rows.flatMap(student => {
      const seat = seatKey(student.id);
      return seat ? [{seat, studentId:student.id, name:typeof student.name === 'string' ? student.name : ''}] : [];
    }).sort((a,b)=>a.seat.localeCompare(b.seat));
    if (students.length === 0) return [];
    const credentials = await db.getAll(...students.map(student=>credentialRef(student.seat)), {
      fieldMask:['studentId','pinClaimId','rosterSource'],
    });
    return students.map((student,index)=>{
      const credential = credentials[index];
      return {
        ...student,
        pinConfigured:credential.get('studentId') === student.studentId &&
          boundRosterSource(credential.data()) === rosterSource &&
          Boolean(credential.get('pinClaimId')) && credential.get('pinClaimId') !== initialPinClaimId,
      };
    });
  }

  return { setStudentPin, listStudentPins, login, resolveSession, revokeSession };
}
