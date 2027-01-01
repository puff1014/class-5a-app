import { BankError, bankOverview, convertWalletCoins, initializeAccount, jg82ClassBalances, manageWallet, readWalletCounts } from '../lib/jg82-bank.js';
import { Jg82IdentityError } from '../lib/jg82-identity.mjs';
import {
  auditJg82Market, changeJg82Card, changeJg82MarketQueue, decideMarketDeposit, importJg82Market,
  jg82BankLevel, jg82MarketIsOpen, jg82MarketOverview, jg82MarketQueue, jg82MarketTerms, jg82MarketUsage, marketDeposits,
  jg82TeacherMarketCatalog, jg82TeacherMarketHistory, jg82TeacherMarketSummary,
  purchaseJg82Reward, reconcileJg82MarketApproval, requestMarketDeposit, setJg82MarketTerm,
} from '../lib/jg82-market.js';
import { jg82MarketCalendar, saveJg82MarketCalendar, announceJg82Assignments } from '../lib/jg82-market-v1-school-days.js';
import { redeemCoins } from '../lib/jg82-redeem.js';
import { getJg82Actor, getJg82Server, marketPurpose, readJg82Request, readSessionToken, setSessionCookie, walletViewPurpose } from '../lib/jg82-server.js';

const teacherMarketActions = new Set([
  'market-audit','market-import','market-teacher-card','market-teacher-queue','market-deposit-queue','market-deposit-review',
  'market-terms','market-terms-save','market-calendar','market-calendar-save','market-teacher-event','market-announced',
  'market-teacher-overview','market-teacher-history','market-teacher-catalog',
]);
const studentMarketActions = new Set([
  'market-overview','market-purchase','market-student-card','market-deposits','market-deposit-request','market-usage',
]);

const serverErrors = {
  'insufficient-coins':409,
  'invalid-amount':400,
  'invalid-account-balance':409,
  'unbound-student':403,
  'request-key-conflict':409,
};

const studentPurposes = ['bank',marketPurpose,walletViewPurpose];

async function revokeStudentSessions(req,identity,purposes) {
  const existing = purposes.filter(purpose=>readSessionToken(req,purpose));
  await Promise.all(existing.map(purpose=>identity.revokeSession(readSessionToken(req,purpose),purpose)));
  return existing;
}

export default async function handler(req,res) {
  const input = readJg82Request(req,res);
  if (!input) return;
  try {
    const service = getJg82Server();
    if (!service) return res.status(503).json({error:'service-unavailable'});
    const {db,identity} = service;
    const {action} = input;
    if (action==='market-status') {
      return res.status(200).json(await reconcileJg82MarketApproval(db));
    }
    if (action === 'market-login' || action === 'login') {
      const market = action==='market-login';
      if (market && !await jg82MarketIsOpen(db)) {
        return res.status(503).json({error:'market-not-open'});
      }
      const purpose = market ? marketPurpose : 'bank';
      const session = await identity.login(input,purpose);
      let previousPurposes;
      try {
        await initializeAccount(db,session.studentId);
        previousPurposes = await revokeStudentSessions(req,identity,market?[purpose]:studentPurposes);
      } catch (error) {
        await identity.revokeSession(session.token,purpose);
        throw error;
      }
      setSessionCookie(res,session.token,Math.max(0,Math.floor((session.expiresAt-Date.now())/1000)),purpose);
      for (const previous of previousPurposes) {
        if (previous!==purpose) setSessionCookie(res,'',0,previous);
      }
      return res.status(200).json({studentId:session.studentId,seat:session.seat});
    }
    if (action === 'market-session') {
      const session = await identity.resolveSession(readSessionToken(req,marketPurpose),marketPurpose);
      return res.status(200).json({studentId:session?.studentId??null,seat:session?.seat??null});
    }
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
    if (action === 'logout' || action === 'market-logout') {
      const purpose = action==='market-logout' ? marketPurpose : 'bank';
      const previous = await revokeStudentSessions(req,identity,purpose==='bank'?studentPurposes:[purpose]);
      setSessionCookie(res,'',0,purpose);
      for (const other of previous) {
        if (other!==purpose) setSessionCookie(res,'',0,other);
      }
      return res.status(200).json({ok:true});
    }
    if (studentMarketActions.has(action) || teacherMarketActions.has(action)) {
      const purpose = !readSessionToken(req) && readSessionToken(req,marketPurpose) ? marketPurpose : 'bank';
      const actor = await getJg82Actor(req,service,purpose);
      if (!actor) return res.status(401).json({error:'pin-required'});
      if (teacherMarketActions.has(action)) {
        if (actor.role !== 'teacher') return res.status(403).json({error:'teacher-required'});
        const operations = {
          'market-audit':()=>auditJg82Market(db),
          'market-import':()=>importJg82Market(db,input),
          'market-teacher-card':()=>changeJg82Card(db,actor,input),
          'market-teacher-queue':()=>jg82MarketQueue(db,{useDate:input.useDate??input.date,state:true}),
          'market-teacher-event':()=>changeJg82MarketQueue(db,input),
          'market-terms':()=>jg82MarketTerms(db),
          'market-terms-save':()=>setJg82MarketTerm(db,input),
          'market-calendar':()=>jg82MarketCalendar(db),
          'market-calendar-save':()=>saveJg82MarketCalendar(db,input),
          'market-announced':()=>announceJg82Assignments(db,input.date),
          'market-deposit-queue':async()=>({requests:await marketDeposits(db)}),
          'market-deposit-review':()=>decideMarketDeposit(db,input),
          'market-teacher-overview':async()=>{
            const [summary,totals] = await Promise.all([
              jg82TeacherMarketSummary(db),
              identity.listStudentPins().then(students=>jg82ClassBalances(db,students)),
            ]);
            return {...summary,...totals};
          },
          'market-teacher-history':()=>jg82TeacherMarketHistory(db,input.depositsOnly===true),
          'market-teacher-catalog':()=>jg82TeacherMarketCatalog(db),
        };
        const result = await operations[action]();
        return res.status(200).json(result);
      }
      if (actor.role !== 'student') return res.status(403).json({error:'student-required'});
      if (input.studentId != null && input.studentId !== actor.studentId) return res.status(403).json({error:'wrong-seat'});
      const operations = {
        'market-overview':()=>jg82MarketOverview(db,actor.studentId),
        'market-purchase':()=>purchaseJg82Reward(db,actor.studentId,input),
        'market-student-card':()=>changeJg82Card(db,actor,input),
        'market-deposits':async()=>({requests:await marketDeposits(db,actor.studentId)}),
        'market-deposit-request':()=>requestMarketDeposit(db,actor.studentId,input),
        'market-usage':()=>jg82MarketUsage(db,{useDate:input.useDate??input.date},actor.studentId),
      };
      const result = await operations[action]();
      return res.status(200).json(result);
    }
    const actor = await getJg82Actor(req,service,'bank',{includeStudentName:action==='overview'});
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
    if (action === 'overview') {
      const [account,marketOpen] = await Promise.all([bankOverview(db,actor.studentId),jg82MarketIsOpen(db)]);
      return res.status(200).json({...account,studentName:actor.studentName??'',level:jg82BankLevel(account.growthPoints),
        marketOpen,walletReady:service.walletReady});
    }
    if (!service.walletReady) return res.status(503).json({error:'service-unavailable'});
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
