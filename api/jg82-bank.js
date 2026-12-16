import { BankError, bankOverview, convertWalletCoins, initializeAccount, manageWallet, readWalletCounts } from '../lib/jg82-bank.js';
import { Jg82IdentityError } from '../lib/jg82-identity.mjs';
import { redeemCoins } from '../lib/jg82-redeem.js';
import { getJg82Actor, getJg82Server, readJg82Request, readSessionToken, setSessionCookie, walletViewPurpose } from '../lib/jg82-server.js';

const serverErrors = {
  'insufficient-coins':409,
  'invalid-amount':400,
  'invalid-account-balance':409,
  'unbound-student':403,
  'request-key-conflict':409,
};

export default async function handler(req,res) {
  const input = readJg82Request(req,res);
  if (!input) return;
  try {
    const service = getJg82Server();
    if (!service) return res.status(503).json({error:'service-unavailable'});
    const {db,identity} = service;
    const {action} = input;
    if (action === 'wallet-login') {
      const session = await identity.login(input,walletViewPurpose);
      try {
        await identity.revokeSession(readSessionToken(req,walletViewPurpose),walletViewPurpose);
      } catch (error) {
        await identity.revokeSession(session.token,walletViewPurpose);
        throw error;
      }
      const maxAge = Math.max(0,Math.floor((session.expiresAt-Date.now())/1000));
      setSessionCookie(res,session.token,maxAge,walletViewPurpose);
      return res.status(200).json({seat:session.seat});
    }
    if (action === 'wallet-logout') {
      await identity.revokeSession(readSessionToken(req,walletViewPurpose),walletViewPurpose);
      setSessionCookie(res,'',0,walletViewPurpose);
      return res.status(200).json({ok:true});
    }
    if (action === 'wallet-view') {
      const session = await identity.resolveSession(readSessionToken(req,walletViewPurpose),walletViewPurpose);
      if (!session) return res.status(401).json({error:'pin-required'});
      if (input.studentId != null && input.studentId !== session.studentId) {
        return res.status(403).json({error:'wrong-seat'});
      }
      const wallet = await readWalletCounts(db,session.studentId);
      return res.status(200).json({seat:session.seat,studentName:session.studentName,wallet});
    }
    if (action === 'logout') {
      await identity.revokeSession(readSessionToken(req));
      setSessionCookie(res,'',0);
      return res.status(200).json({ok:true});
    }
    if (action === 'login') {
      if (!service.walletReady) return res.status(503).json({error:'service-unavailable'});
      const session = await identity.login(input);
      try {
        await initializeAccount(db,session.studentId);
        await identity.revokeSession(readSessionToken(req));
      } catch (error) {
        await identity.revokeSession(session.token);
        throw error;
      }
      setSessionCookie(res,session.token,Math.max(0,Math.floor((session.expiresAt-Date.now())/1000)));
      return res.status(200).json({studentId:session.studentId,seat:session.seat});
    }
    const actor = await getJg82Actor(req,service);
    if (action === 'session') {
      const student = actor?.role === 'student' ? actor : null;
      return res.status(200).json({studentId:student?.studentId ?? null,seat:student?.seat ?? null});
    }
    if (!actor) return res.status(401).json({error:'pin-required'});
    if (action === 'convert') {
      if (!service.walletReady) return res.status(503).json({error:'service-unavailable'});
      await convertWalletCoins(db,actor,input);
      return res.status(200).json({ok:true});
    }
    if (['pin-roster','set-pin','set-coin','reset-wallet','mark-semester'].includes(action)) {
      if (actor.role !== 'teacher') return res.status(403).json({error:'teacher-required'});
      if (action === 'pin-roster') return res.status(200).json({students:await identity.listStudentPins()});
      if (action === 'set-pin') await identity.setStudentPin(input);
      else await manageWallet(db,input);
      return res.status(200).json({ok:true});
    }
    if (actor.role !== 'student') return res.status(403).json({error:'student-required'});
    if (input.studentId !== actor.studentId) return res.status(403).json({error:'wrong-seat'});
    if (!service.walletReady) return res.status(503).json({error:'service-unavailable'});
    if (action === 'overview') return res.status(200).json(await bankOverview(db,actor.studentId));
    if (action === 'redeem') {
      const receipt = await redeemCoins(db,actor.studentId,input,service.preview);
      return res.status(200).json(receipt);
    }
    return res.status(404).json({error:'unknown-action'});
  } catch (error) {
    if (error instanceof Jg82IdentityError) {
      const status = {
        'invalid-sign-in':401,
        'pin-setup-required':403,
        'reserved-initial-pin':400,
        'rate-limit':429,
        'invalid-student-binding':400,
        'pin-in-use':409,
      }[error.code];
      if (status) {
        if (error.retryAfterSeconds) res.setHeader('Retry-After',String(error.retryAfterSeconds));
        return res.status(status).json({error:error.code});
      }
    }
    if (error instanceof BankError || Object.hasOwn(serverErrors,error.code)) {
      return res.status(error.status ?? serverErrors[error.code]).json({error:error.code});
    }
    console.error('JG82 bank handler failed',error.code ?? error.name);
    return res.status(500).json({error:'bank-operation-failed'});
  }
}
