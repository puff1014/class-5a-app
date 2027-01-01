import { readJg82BankYear, transactJg82BankYear, changeJg82Coins } from './jg82-wallet.js';

const root = 'artifacts/class-5a-app/public/data';
const validYear = year => year === '114' || year === '115';
const validId = id => typeof id === 'string' && /^\d{1,2}$/.test(id) && Number(id) > 0;
const requestPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const modes = {
  B2S: {gold:0,silver:1,bronze:-100},
  S2G: {gold:1,silver:-10,bronze:0},
};

export class BankError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

function refs(db, id) {
  if (!validId(id)) throw new BankError('invalid-student');
  return {
    account:db.doc('jg82_bank_accounts/115-'+id),
    wallet:db.doc(root+'/student_bank/'+id),
    student:db.doc(root+'/students/'+id),
  };
}

export async function initializeAccount(db, studentId) {
  const {account} = refs(db,studentId);
  await db.runTransaction(async transaction => {
    const existing = await transaction.get(account);
    if (!existing.exists) {
      transaction.create(account,{studentId,balance:0,growthPoints:0,createdAt:new Date()});
    } else if (existing.get('studentId') !== studentId) {
      throw new BankError('unbound-student',403);
    }
  });
}

export async function bankOverview(db, studentId) {
  const {account,wallet} = refs(db,studentId);
  return db.runTransaction(async transaction => {
    const [accountDoc,walletDoc] = await transaction.getAll(account,wallet);
    if (!accountDoc.exists || accountDoc.get('studentId') !== studentId) {
      throw new BankError('unbound-student',403);
    }
    const balance = accountDoc.get('balance');
    if (!Number.isSafeInteger(balance) || balance < 0) throw new BankError('invalid-account-balance',409);
    const {gold,silver,bronze} = readJg82BankYear(walletDoc.data() ?? {},'115');
    const [receipts,deposits,purchases] = await Promise.all([
      transaction.get(account.collection('exchanges').orderBy('createdAt','desc').limit(20)),
      transaction.get(account.collection('deposits').orderBy('createdAt','desc').limit(20)),
      transaction.get(db.collection('jg82_markets/115/transactions').where('studentId','==',studentId)),
    ]);
    return {
      balance,growthPoints:accountDoc.get('growthPoints')??0,
      wallet:{gold,silver,bronze},exchanges:receipts.docs.map(doc=>({id:doc.id,...doc.data()})),
      deposits:deposits.docs.map(doc=>{
        const {amount,createdAt,balanceAfter} = doc.data();
        return {id:doc.id,amount,createdAt,balanceAfter};
      }),
      purchases:purchases.docs.map(doc=>{
        const {type,price,productId,cardId,createdAt,balanceAfter} = doc.data();
        return {id:doc.id,type,price,productId,cardId,createdAt,balanceAfter};
      }).sort((a,b)=>b.createdAt-a.createdAt).slice(0,20),
    };
  },{readOnly:true});
}

export async function readWalletCounts(db, studentId) {
  const {wallet} = refs(db,studentId);
  const snapshot = await wallet.get();
  const {gold,silver,bronze} = readJg82BankYear(snapshot.data() ?? {},'115');
  if (![gold,silver,bronze].every(value=>Number.isSafeInteger(value) && value >= 0)) {
    throw new BankError('invalid-account-balance',409);
  }
  return {gold,silver,bronze};
}

export async function jg82ClassBalances(db, students) {
  if (!students.length) return {balance:0,convertible:0};
  const references = students.map(({studentId})=>refs(db,studentId));
  const snapshots = await db.getAll(...references.flatMap(({account,wallet})=>[account,wallet]),{
    fieldMask:['studentId','balance','years.115'],
  });
  const totals = {balance:0,convertible:0};
  students.forEach(({studentId},index)=>{
    const account = snapshots[index*2];
    const wallet = snapshots[index*2+1];
    const balance = account.exists ? account.get('balance') : 0;
    const {gold,silver} = readJg82BankYear(wallet.data()??{},'115');
    if ((account.exists && account.get('studentId')!==studentId)
      || ![balance,gold,silver].every(value=>Number.isSafeInteger(value) && value>=0)) {
      throw new BankError('invalid-account-balance',409);
    }
    totals.balance+=balance;
    totals.convertible+=gold*100+silver*10;
  });
  return totals;
}

export async function convertWalletCoins(db, actor, input) {
  const {studentId,academicYear,mode,requestKey} = input;
  if (actor.role !== 'teacher' && actor.studentId !== studentId) throw new BankError('wrong-seat',403);
  if (!validYear(academicYear) || !Object.hasOwn(modes,mode)
    || typeof requestKey !== 'string' || !requestPattern.test(requestKey)) throw new BankError('invalid-amount');
  const {wallet,student} = refs(db,studentId);
  const receiptRef = db.doc(`jg82_wallet_conversions/${studentId}/${academicYear}/${requestKey}`);
  return db.runTransaction(async transaction => {
    const receipt = await transaction.get(receiptRef);
    if (receipt.exists) {
      if (receipt.get('mode') !== mode) throw new BankError('request-key-conflict',409);
      return;
    }
    const studentDoc = await transaction.get(student);
    const walletDoc = await transaction.get(wallet);
    if (!studentDoc.exists) throw new BankError('invalid-student',404);
    const raw = walletDoc.data() ?? {};
    const current = readJg82BankYear(raw,academicYear);
    if (![current.gold,current.silver,current.bronze].every(n=>Number.isSafeInteger(n) && n >= 0)) {
      throw new BankError('invalid-account-balance',409);
    }
    const changes = changeJg82Coins(current,modes[mode],{requireFunds:true});
    if (!changes) throw new BankError('insufficient-coins',409);
    const initial = academicYear === '114' && !raw.years?.[academicYear] ? current : {};
    transaction.set(wallet,{years:{[academicYear]:{...initial,...changes,updatedAt:new Date()}}},{merge:true});
    transaction.create(receiptRef,{mode,createdAt:new Date()});
  });
}

export async function manageWallet(db, input) {
  const {studentId,academicYear,action,coin,value,semesterId} = input;
  if (!validYear(academicYear)) throw new BankError('invalid-year');
  const {wallet,student} = refs(db,studentId);
  if (!(await student.get()).exists) throw new BankError('invalid-student',404);
  let changes;
  if (action === 'reset-wallet') {
    changes = () => ({gold:0,silver:0,bronze:0});
  } else if (action === 'mark-semester') {
    if (!['S1','S2','default'].includes(semesterId)) {
      throw new BankError('invalid-semester');
    }
    changes = current => ({claimedSemesters:{[semesterId]:!current.claimedSemesters?.[semesterId]}});
  } else {
    if (!['gold','silver','bronze'].includes(coin) || !Number.isSafeInteger(value) || value < 0) {
      throw new BankError('invalid-amount');
    }
    changes = () => ({[coin]:value});
  }
  await transactJg82BankYear(callback=>db.runTransaction(callback),wallet,academicYear,changes);
}
