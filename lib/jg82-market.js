import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { BankError } from './jg82-bank.js';
import { importForestMarket, forestPurchaseProblem } from '../jg82-bank/showcase/forest-market-rules.js';

const configuration = JSON.parse(readFileSync(
  new URL('../jg82-bank/showcase/forest-market-jg82.json', import.meta.url),
  'utf8',
));
const year = '115';
const dateInTaipei = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Taipei'});
const thresholds = [0, 100, 300, 600, 1000, 1500, 2100, 2900, 3900, 5000];
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const validProductId = /^[a-zA-Z0-9_-]{1,80}$/;
const natural = n => Number.isSafeInteger(n) && n >= 0;
const protectedRecords = ['cards','transactions','monthlySales','studentMonthlySales'];
const productFields = [
  'name','category','price','minLevel','monthlyStock','limit','period','live','description',
  'rules','application','usageGroup','mode','forestMarket',
];

function rootFor(db) {
  if (db.projectId !== 'class-5a-app'
    && !(db.projectId === 'demo-jg82-bank' && process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8089')) {
    throw new BankError('wrong-project',403);
  }
  return db.doc('jg82_markets/'+year);
}

function accountFor(db, studentId) {
  if (typeof studentId !== 'string' || !/^\d{1,2}$/.test(studentId) || Number(studentId) < 1) {
    throw new BankError('unbound-student',403);
  }
  return db.doc('jg82_bank_accounts/'+year+'-'+studentId);
}

function studentLevel(account, studentId) {
  if (!account.exists || account.get('studentId') !== studentId) throw new BankError('unbound-student',403);
  const growth = account.get('growthPoints') ?? 0;
  if (!natural(growth)) throw new BankError('growth-unverified',409);
  return thresholds.findLastIndex(points=>growth>=points)+1;
}

function auditedProductPlan(documents) {
  const current = documents.map(doc=>({...doc.data(),id:doc.id}));
  const inputIds = new Set(current.map(item=>item.id));
  try {
    importForestMarket(current,configuration);
  } catch {
    throw new BankError('catalog-conflict',409);
  }
  return configuration.products.map(spec=>{
    const item = current.find(row=>row.forestMarket && row.name===spec.name);
    const exists = inputIds.has(item.id);
    const fields = Object.fromEntries(productFields.map(field=>[field,item[field]]));
    if (spec.active && item.archived === true) fields.archived = false;
    if (!exists) Object.assign(fields,{stock:item.stock,expiry:item.expiry});
    return {id:item.id,exists,name:item.name,fields};
  });
}

async function inspectMarket(transaction, root) {
  const market = await transaction.get(root);
  const reads = ['products',...protectedRecords].map(async name=>{
    const snapshot = await transaction.get(root.collection(name));
    return [name,snapshot.docs];
  });
  const docs = Object.fromEntries(await Promise.all(reads));
  const knownProducts = new Set(docs.products.map(doc=>doc.id));
  // An unbound record indicates the source is incomplete. Do not invent a product ID.
  if (protectedRecords.some(name=>docs[name].some(doc=>!knownProducts.has(doc.get('productId'))))) {
    throw new BankError('unbound-market-history',409);
  }
  const plan = auditedProductPlan(docs.products);
  const revision = timestamp=>timestamp ? [timestamp.seconds,timestamp.nanoseconds] : null;
  const checksum = createHash('sha256').update(JSON.stringify([
    revision(market.updateTime),
    ...Object.entries(docs).map(([type,rows])=>[type,rows.map(doc=>[doc.id,revision(doc.updateTime)])]),
    configuration.catalogVersion,
  ])).digest('hex');
  return {
    checksum,
    mapping:plan.map(({id,name,exists})=>({productId:id,name,existing:exists})),
    counts:Object.fromEntries(Object.entries(docs).map(([name,rows])=>[name,rows.length])),
    plan,
  };
}

export async function auditJg82Market(db) {
  const root = rootFor(db);
  return db.runTransaction(async transaction=>{
    const {checksum,mapping,counts} = await inspectMarket(transaction,root);
    return {checksum,mapping,counts,catalogVersion:configuration.catalogVersion};
  },{readOnly:true});
}

export async function importJg82Market(db, {checksum,enableFirstLaunch=false} = {}) {
  const root = rootFor(db);
  return db.runTransaction(async transaction=>{
    const audit = await inspectMarket(transaction,root);
    if (checksum !== audit.checksum) throw new BankError('market-audit-changed',409);
    if (enableFirstLaunch && Object.values(audit.counts).some(count=>count!==0)) {
      throw new BankError('market-first-launch-conflict',409);
    }
    for (const {id,exists,fields} of audit.plan) {
      const ref = root.collection('products').doc(id);
      if (exists) transaction.update(ref,fields);
      else transaction.create(ref,fields);
    }
    transaction.set(root,{
      catalogVersion:configuration.catalogVersion,importedAt:new Date(),
      ...(enableFirstLaunch ? {purchasesEnabled:true} : {}),
    },{merge:true});
    return {mapping:audit.mapping,counts:audit.counts};
  });
}

export async function jg82MarketIsOpen(db) {
  const market = await rootFor(db).get();
  return Boolean(market.get('catalogVersion') && market.get('purchasesEnabled')===true);
}

export async function reconcileJg82MarketApproval(db) {
  const root = rootFor(db);
  const settings = await root.get();
  if (settings.get('firstLaunchApprovedVersion') !== configuration.catalogVersion || settings.get('catalogVersion')) {
    return Boolean(settings.get('catalogVersion') && settings.get('purchasesEnabled')===true);
  }
  return db.runTransaction(async transaction=>{
    const latest = await transaction.get(root);
    if (latest.get('catalogVersion')) return latest.get('purchasesEnabled')===true;
    if (latest.get('firstLaunchApprovedVersion')!==configuration.catalogVersion) return false;
    const {counts,plan} = await inspectMarket(transaction,root);
    if (Object.values(counts).some(count=>count!==0)) throw new BankError('market-first-launch-conflict',409);
    for (const {id,fields} of plan) transaction.create(root.collection('products').doc(id),fields);
    transaction.update(root,{
      catalogVersion:configuration.catalogVersion,purchasesEnabled:true,firstLaunchApprovedVersion:null,importedAt:new Date(),
    });
    return true;
  });
}

export async function marketDeposits(db, studentId) {
  const collection = rootFor(db).collection('depositRequests');
  const query = studentId == null ? collection.where('status','==','pending') : collection.where('studentId','==',studentId);
  const result = await query.get();
  return result.docs.map(doc=>{
    const {studentId,amount,status,createdAt} = doc.data();
    return {id:doc.id,studentId,amount,status,createdAt};
  }).sort((a,b)=>b.createdAt-a.createdAt);
}

export async function requestMarketDeposit(db, studentId, {amount,requestKey} = {}) {
  if (!natural(amount) || amount===0 || amount>99999 || typeof requestKey!=='string' || !uuid.test(requestKey)) {
    throw new BankError('invalid-amount');
  }
  const root = rootFor(db);
  const ref = root.collection('depositRequests').doc(studentId+'--'+requestKey);
  return db.runTransaction(async transaction=>{
    const [market,account,previous] = await transaction.getAll(root,accountFor(db,studentId),ref);
    if (market.get('purchasesEnabled')!==true) throw new BankError('market-not-open',409);
    studentLevel(account,studentId);
    if (previous.exists) {
      if (previous.get('amount')!==amount) throw new BankError('request-key-conflict',409);
      return {status:previous.get('status')};
    }
    transaction.create(ref,{studentId,amount,status:'pending',createdAt:Date.now()});
    return {status:'pending'};
  });
}

export async function decideMarketDeposit(db, {requestId,decision} = {}) {
  if (typeof requestId!=='string' || !/^\d{1,2}--/.test(requestId) || !uuid.test(requestId.split('--')[1])
    || !['approved','returned'].includes(decision)) throw new BankError('invalid-market-operation');
  const root = rootFor(db);
  const request = root.collection('depositRequests').doc(requestId);
  return db.runTransaction(async transaction=>{
    const [market,record] = await transaction.getAll(root,request);
    if (market.get('purchasesEnabled')!==true) throw new BankError('market-not-open',409);
    if (!record.exists) throw new BankError('deposit-unavailable',404);
    const {studentId,amount,status} = record.data();
    if (status===decision) return {status};
    if (status!=='pending' || !natural(amount) || !amount) throw new BankError('deposit-status-changed',409);
    const at = new Date();
    if (decision==='approved') {
      const account = accountFor(db,studentId);
      const receipt = account.collection('deposits').doc(request.id);
      const existing = await transaction.get(account);
      studentLevel(existing,studentId);
      const balance = existing.get('balance');
      const growthPoints = (existing.get('growthPoints')??0)+amount;
      if (![balance,balance+amount,growthPoints].every(natural)) throw new BankError('invalid-account-balance',409);
      transaction.update(account,{balance:balance+amount,growthPoints,updatedAt:at});
      transaction.create(receipt,{amount,balanceAfter:balance+amount,growthPoints,createdAt:at});
    }
    transaction.update(request,{status:decision,decidedAt:at});
    return {status:decision};
  });
}

export async function jg82MarketOverview(db, studentId) {
  const root = rootFor(db);
  const account = accountFor(db,studentId);
  const month = dateInTaipei.format(new Date()).slice(0,7);
  return db.runTransaction(async transaction=>{
    const [market,person,products,owned,ledger] = await Promise.all([
      transaction.get(root),
      transaction.get(account),
      transaction.get(root.collection('products').where('live','==',true)),
      transaction.get(root.collection('cards').where('studentId','==',studentId)),
      transaction.get(root.collection('transactions').where('studentId','==',studentId)),
    ]);
    if (!market.get('catalogVersion')) throw new BankError('market-not-open',409);
    const level = studentLevel(person,studentId);
    const balance = person.get('balance');
    if (!natural(balance)) throw new BankError('invalid-account-balance',409);
    const visible = products.docs.filter(doc=>doc.get('forestMarket') && !doc.get('archived'));
    const sales = visible.flatMap(doc=>Object.values(salesRefs(root,studentId,month,doc.id)));
    const counters = sales.length ? await transaction.getAll(...sales) : [];
    const catalog = visible.map((doc,index)=>{
      const item = doc.data();
      const classSold = soldCount(counters[2*index],doc.id,month);
      const studentBought = soldCount(counters[2*index+1],doc.id,month,studentId);
      const {name,category,price,minLevel,monthlyStock,limit,description,application,usageGroup} = item;
      const problem = forestPurchaseProblem(item,level,balance,{classSold,studentBought});
      return {
        id:doc.id,name,category,price,minLevel,monthlyStock,limit,description,application,
        usageLimits:configuration.rules.usageGroups[usageGroup]??null,
        remaining:Math.max(0,monthlyStock-classSold),studentBought,
        unavailable:market.get('purchasesEnabled') === true ? problem : '市集尚未開放購買',
      };
    });
    catalog.sort((a,b)=>a.minLevel-b.minLevel);
    return {
      balance,level,month,catalog,growthPoints:person.get('growthPoints')??0,
      cards:owned.docs.map(doc=>{
        const {name,status,purchased,application,usageGroup,description,paid} = doc.data();
        return {id:doc.id,name,status,purchased,application,description,paid,
          usageLimits:configuration.rules.usageGroups[usageGroup]??null};
      }),
      transactions:ledger.docs.map(doc=>{
        const {type,price,productId,cardId,createdAt,balanceAfter} = doc.data();
        return {id:doc.id,type,price,productId,cardId,createdAt,balanceAfter};
      }).sort((a,b)=>b.createdAt-a.createdAt),
    };
  },{readOnly:true});
}

export async function jg82MarketQueue(db) {
  const root = rootFor(db);
  const market = await root.get();
  if (!market.get('catalogVersion')) throw new BankError('market-not-open',409);
  const cards = await root.collection('cards').where('status','in',['available','pending','approved']).get();
  return cards.docs.flatMap(doc=>{
    const {studentId,name,status,application,usageGroup} = doc.data();
    if (status === 'available' && application?.mode !== 'on_site') return [];
    return [{id:doc.id,studentId,name,status,application,usageGroup}];
  });
}

function salesRefs(root, studentId, month, productId) {
  return {
    classSales:root.collection('monthlySales').doc(month+'--'+productId),
    studentSales:root.collection('studentMonthlySales').doc(month+'--'+studentId+'--'+productId),
  };
}

function soldCount(sale, productId, month, studentId) {
  if (!sale.exists) return 0;
  const row = sale.data();
  if (row.productId !== productId || row.month !== month || (studentId && row.studentId !== studentId) || !natural(row.sold)) {
    throw new BankError('invalid-market-sales',409);
  }
  return row.sold;
}

const errors = {
  '本月已售完':'market-sold-out',
  '已達個人月限購':'market-student-limit',
  '餘額不足':'market-insufficient-balance',
};

export async function purchaseJg82Reward(db, studentId, {productId,requestKey,expectedPrice} = {}) {
  if (typeof productId !== 'string' || !validProductId.test(productId)
    || typeof requestKey !== 'string' || !uuid.test(requestKey) || !natural(expectedPrice)) {
    throw new BankError('invalid-market-purchase');
  }
  const root = rootFor(db);
  const account = accountFor(db,studentId);
  const product = root.collection('products').doc(productId);
  const receiptId = studentId+'--'+requestKey;
  const receipt = root.collection('transactions').doc(receiptId);
  const card = root.collection('cards').doc(receiptId);
  const at = new Date();
  const purchased = dateInTaipei.format(at);
  const month = purchased.slice(0,7);
  const {classSales,studentSales} = salesRefs(root,studentId,month,productId);

  return db.runTransaction(async transaction=>{
    const [market,person,item,previous,alreadyIssued,classCount,studentCount] = await transaction.getAll(
      root,account,product,receipt,card,classSales,studentSales,
    );
    if (!market.get('catalogVersion') || market.get('purchasesEnabled') !== true) throw new BankError('market-not-open',409);
    if (previous.exists) {
      if (!alreadyIssued.exists || previous.get('productId') !== productId || previous.get('price') !== expectedPrice) {
        throw new BankError('request-key-conflict',409);
      }
      return previous.data();
    }
    if (alreadyIssued.exists) throw new BankError('request-key-conflict',409);
    const row = item.data();
    if (!row?.forestMarket || !row.live || row.archived) throw new BankError('market-product-unavailable',409);
    if (row.price !== expectedPrice) throw new BankError('market-price-changed',409);
    if (![row.monthlyStock,row.limit,row.minLevel].every(natural) || row.minLevel < 1 || row.minLevel > 10) {
      throw new BankError('invalid-market-product',409);
    }
    const level = studentLevel(person,studentId);
    const balance = person.get('balance');
    if (!natural(balance)) throw new BankError('invalid-account-balance',409);
    const classSold = soldCount(classCount,productId,month);
    const studentBought = soldCount(studentCount,productId,month,studentId);
    const problem = forestPurchaseProblem(row,level,balance,{classSold,studentBought});
    if (problem) throw new BankError(errors[problem]??'market-level-locked',409);

    const balanceAfter = balance-row.price;
    const paid = {type:'reward-purchase',studentId,productId,cardId:card.id,price:row.price,balanceAfter,month,createdAt:at.getTime()};
    transaction.update(account,{balance:balanceAfter,updatedAt:at});
    transaction.create(receipt,paid);
    transaction.create(card,{
      studentId,productId,name:row.name,paid:row.price,status:'available',purchased,
      application:row.application,usageGroup:row.usageGroup,description:row.description,receiptId:receipt.id,
    });
    transaction.set(classSales,{month,productId,sold:classSold+1},{merge:true});
    transaction.set(studentSales,{month,productId,studentId,sold:studentBought+1},{merge:true});
    return paid;
  });
}

export async function changeJg82Card(db, actor, {cardId,operation} = {}) {
  const allowed = actor.role === 'teacher' ? ['approve','return','use'] : ['request','cancel'];
  if (!allowed.includes(operation) || typeof cardId !== 'string' || !/^[a-zA-Z0-9_-]{1,120}$/.test(cardId)) {
    throw new BankError('invalid-market-operation');
  }
  const root = rootFor(db);
  const ref = root.collection('cards').doc(cardId);
  const date = dateInTaipei.format(new Date());
  return db.runTransaction(async transaction=>{
    const [market,snapshot] = await transaction.getAll(root,ref);
    if (!market.get('catalogVersion')) throw new BankError('market-not-open',409);
    const card = snapshot.data();
    if (!card || (actor.role === 'student' && actor.studentId !== card.studentId)) {
      throw new BankError('market-card-unavailable',404);
    }
    const sku = card.application ? null : await transaction.get(root.collection('products').doc(card.productId));
    const application = card.application ?? sku?.get('application');
    const group = card.usageGroup ?? sku?.get('usageGroup');
    if (!application?.mode) throw new BankError('market-card-unavailable',409);
    const nextStatus = {
      request:card.status==='available' && application.mode!=='on_site' ? 'pending' : '',
      cancel:card.status==='pending' ? 'available' : '',
      approve:card.status==='pending' ? 'approved' : '',
      return:['pending','approved'].includes(card.status) ? 'available' : '',
      use:card.status==='approved' || (card.status==='available' && application.mode==='on_site') ? 'used' : '',
    }[operation];
    if (!nextStatus) throw new BankError('market-card-status-changed',409);
    if (operation === 'use' && group) {
      const limits = configuration.rules.usageGroups[group];
      if (!limits) throw new BankError('market-card-unavailable',409);
      const counters = root.collection('dailyUse');
      const totalRef = counters.doc(date+'--'+group);
      const personRef = counters.doc(date+'--'+group+'--'+card.studentId);
      const [totalDoc,personDoc] = await transaction.getAll(totalRef,personRef);
      const count = totalDoc.get('used') ?? 0;
      const personalCount = personDoc.get('used') ?? 0;
      if (!natural(count) || !natural(personalCount)) throw new BankError('invalid-market-sales',409);
      if (count >= limits.dailyClassLimit || (limits.dailyPerStudentLimit && personalCount >= limits.dailyPerStudentLimit)) {
        throw new BankError('market-daily-limit',409);
      }
      transaction.set(totalRef,{day:date,group,used:count+1});
      transaction.set(personRef,{day:date,group,studentId:card.studentId,used:personalCount+1});
    }
    transaction.update(ref,{status:nextStatus,statusUpdatedAt:new Date(),...(nextStatus==='used'?{usedOn:date}:{})});
    return {status:nextStatus};
  });
}
