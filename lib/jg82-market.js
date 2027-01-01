import { changeJg82V1Card, changeJg82V1Queue, marketUsageSnapshot, marketV1CardView } from './jg82-market-v1-usage.js';
import { isSchoolDateKey, marketLocalClock } from './jg82-market-v1-school-days.js';
import { createHash } from 'node:crypto';
import { env } from 'node:process';
import { BankError } from './jg82-bank.js';
import { forestPurchaseProblem } from '../jg82-bank/showcase/forest-market-rules.js';
import { auditMarketCatalog, marketV1 as configuration, marketUsageGroups, marketUsesV1 } from './jg82-market-v1-catalog.js';
import {
  marketPurchaseTermId, marketTaipeiDate, marketTermBounds,
  marketTermEndValid, marketTermReference, resolveMarketPurchaseTerm,
} from './jg82-market-v1-term.js';
const year = '115';
const thresholds = [0, 100, 300, 600, 1000, 1500, 2100, 2900, 3900, 5000];
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const validProductId = /^[a-zA-Z0-9_-]{1,80}$/;
const natural = n => Number.isSafeInteger(n) && n >= 0;
const productHistory = ['cards','transactions','monthlySales','studentMonthlySales'];
const auditCollections = ['products',...productHistory,'dailyUse','depositRequests'];
const v1ProductKeys = new Set(configuration.products.map(product=>product.id));

function rootFor(db) {
  if (db.projectId !== 'class-5a-app'
    && !(db.projectId === 'demo-jg82-bank' && /^127\.0\.0\.1:\d+$/.test(env.FIRESTORE_EMULATOR_HOST || ''))) {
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
  return jg82BankLevel(account.get('growthPoints') ?? 0);
}

function visibleProducts(products, v1) {
  return products.docs.filter(doc=>doc.get('forestMarket') && !doc.get('archived')
    && (!v1 || v1ProductKeys.has(doc.get('productKey'))));
}

export function jg82BankLevel(growth) {
  if (!natural(growth)) throw new BankError('growth-unverified',409);
  return thresholds.findLastIndex(points=>growth>=points)+1;
}

async function inspectMarket(transaction, root) {
  const market = await transaction.get(root);
  const reads = auditCollections.map(async name=>{
    const snapshot = await transaction.get(root.collection(name));
    return [name,snapshot.docs];
  });
  const docs = Object.fromEntries(await Promise.all(reads));
  const knownProducts = new Set(docs.products.map(doc=>doc.id));
  // An unbound record indicates the source is incomplete. Do not invent a product ID.
  if (productHistory.some(name=>docs[name].some(doc=>!knownProducts.has(doc.get('productId'))))) {
    throw new BankError('unbound-market-history',409);
  }
  const {plan,conflicts,unknownProducts} = auditMarketCatalog(docs.products);
  const fromCatalogVersion = market.get('catalogVersion') ?? null;
  if (!marketUsesV1(market) && fromCatalogVersion !== configuration.migration.fromCatalogVersion) {
    conflicts.push({ reason: 'unexpected-market-version', catalogVersion: fromCatalogVersion });
  }
  const revision = timestamp=>timestamp ? [timestamp.seconds,timestamp.nanoseconds] : null;
  const checksum = createHash('sha256').update(JSON.stringify([
    revision(market.updateTime),
    ...Object.entries(docs).map(([type,rows])=>[type,rows.map(doc=>[doc.id,revision(doc.updateTime)])]),
    configuration.catalogVersion,
  ])).digest('hex');
  return {
    plan, market,
    report: {
      checksum, conflicts, unknownProducts, fromCatalogVersion, catalogVersion: configuration.catalogVersion,
      mapping:plan.map(({id,productKey,name,previousName,exists,operation})=>({
        productId:id,productKey,name,previousName,existing:exists,operation,
      })),
      counts:Object.fromEntries(Object.entries(docs).map(([name,rows])=>[name,rows.length])),
    },
  };
}

export async function auditJg82Market(db) {
  const root = rootFor(db);
  return db.runTransaction(async transaction=>{
    const {report} = await inspectMarket(transaction,root);
    return report;
  },{readOnly:true});
}

export async function importJg82Market(db, {checksum,enableFirstLaunch=false} = {}) {
  if (enableFirstLaunch) throw new BankError('market-first-launch-conflict',409);
  const root = rootFor(db);
  return db.runTransaction(async transaction=>{
    const {plan,market,report} = await inspectMarket(transaction,root);
    const completed = marketUsesV1(market) && plan.every(item=>item.operation==='unchanged');
    if (checksum !== report.checksum && !(completed && checksum === market.get('importAuditChecksum'))) {
      throw new BankError('market-audit-changed',409);
    }
    if (report.conflicts.length) throw new BankError('catalog-conflict',409);
    if (completed) return {...report,changed:false};
    for (const {id,exists,fields,operation} of plan) {
      if (operation === 'unchanged') continue;
      const ref = root.collection('products').doc(id);
      if (exists) transaction.update(ref,fields);
      else transaction.create(ref,fields);
    }
    transaction.set(root,{
      catalogVersion:configuration.catalogVersion,policyVersion:configuration.policyVersion,
      importedAt:new Date(),importAuditChecksum:report.checksum,
    },{merge:true});
    return {...report,changed:true};
  });
}

export async function jg82MarketIsOpen(db) {
  const market = await rootFor(db).get();
  return Boolean(market.get('catalogVersion') && market.get('purchasesEnabled')===true);
}

export async function reconcileJg82MarketApproval(db) {
  const row=await rootFor(db).get();
  const open=Boolean(row.get('catalogVersion') && row.get('purchasesEnabled')===true);
  return {open,catalogVersion:row.get('catalogVersion')??null,policyVersion:row.get('policyVersion')??null,
    ...(marketUsesV1(row) && row.get('jg82Release115')==='forest-115-20270101'
      ? {kinds:row.get('releaseKinds'),monthlyStock:row.get('releaseMonthlyStock')} : {})};
}

export async function jg82MarketTerms(db) {
  const root = rootFor(db);
  const semesters = ['S1','S2'];
  const snapshots = await db.getAll(...semesters.map(semesterId=>root.collection('terms').doc(year+'-'+semesterId)));
  return {
    academicYear:year,
    terms:semesters.map((semesterId,index)=>{
      const stored = snapshots[index].data();
      return {
        academicYear:year,semesterId,startDate:marketTermBounds(year,semesterId).startDate,
        endDate:stored?.academicYear===year && stored.semesterId===semesterId
          && marketTermEndValid(year,semesterId,stored.endDate) ? stored.endDate : null,
      };
    }),
  };
}

export async function setJg82MarketTerm(db, {academicYear=year,semesterId,endDate} = {}) {
  if (academicYear !== year || !marketTermEndValid(year,semesterId,endDate)) {
    throw new BankError('invalid-market-term-date');
  }
  const ref = rootFor(db).collection('terms').doc(year+'-'+semesterId);
  await db.runTransaction(async transaction=>{
    const previous = (await transaction.get(ref)).data();
    if (previous?.academicYear===year && previous.semesterId===semesterId && previous.endDate===endDate) return;
    transaction.set(ref,{
      academicYear:year,semesterId,endDate,
      legacyEndDate:marketTermEndValid(year,semesterId,previous?.legacyEndDate) ? previous.legacyEndDate
        : marketTermEndValid(year,semesterId,previous?.endDate) ? previous.endDate : endDate,
      updatedAt:new Date(),
    },{merge:true});
  });
  return {academicYear:year,semesterId,startDate:marketTermBounds(year,semesterId).startDate,endDate};
}

function depositRow(doc) {
  const {studentId,amount,status,createdAt} = doc.data();
  return {id:doc.id,studentId,amount,status,createdAt};
}

export async function marketDeposits(db, studentId) {
  const collection = rootFor(db).collection('depositRequests');
  const query = studentId == null ? collection.where('status','==','pending') : collection.where('studentId','==',studentId);
  const result = await query.get();
  return result.docs.map(depositRow).sort((a,b)=>b.createdAt-a.createdAt);
}

export async function jg82TeacherMarketSummary(db, at = new Date()) {
  const root = rootFor(db);
  const deposits = root.collection('depositRequests');
  const [market, pendingDeposits, processedDeposits, cards] = await Promise.all([
    root.get(), marketDeposits(db),
    deposits.where('status','in',['approved','returned']).count().get(),
    root.collection('cards').where('status','in',['available','pending','approved'])
      .select('status','purchased','semesterId','academicYear','semesterEndDate','expiresAt',
        'catalogVersion','benefit','scheduledDate','requestEndsAt').get(),
  ]);
  const v1 = marketUsesV1(market);
  const termRefs = [...new Map(cards.docs.flatMap(doc=>{
    const ref = v1 ? marketTermReference(root,doc.get('purchased')) : null;
    return ref ? [[ref.id,ref]] : [];
  })).values()];
  const terms = new Map((termRefs.length?await db.getAll(...termRefs):[]).map(doc=>[doc.id,doc.data()]));
  const states = cards.docs.map(doc=>{
    if (!v1) return doc.get('status');
    const card = doc.data();
    return marketV1CardView(card,terms.get(marketPurchaseTermId(card.purchased)),at).status;
  });
  return {
    pendingDeposits,processedCount:processedDeposits.data().count,
    unusedRewards:states.filter(status=>['available','pending','approved'].includes(status)).length,
    pendingRewards:states.filter(status=>status==='pending').length,
  };
}

export async function jg82TeacherMarketHistory(db, depositsOnly = false) {
  const root = rootFor(db);
  const [processed, purchases] = await Promise.all([
    root.collection('depositRequests').orderBy('decidedAt','desc').limit(30).get(),
    depositsOnly ? null : root.collection('transactions').orderBy('createdAt','desc').limit(30).get(),
  ]);
  if (!purchases) return {processed:processed.docs.map(depositRow)};
  const productIds = [...new Set(purchases.docs.map(doc=>doc.get('productId')).filter(id=>validProductId.test(id??'')))];
  const products = productIds.length ? await db.getAll(
    ...productIds.map(id=>root.collection('products').doc(id)),{fieldMask:['name']},
  ) : [];
  const productNames = new Map(products.map(doc=>[doc.id,doc.get('name')]));
  return {
    processed:processed.docs.map(depositRow),
    purchases:purchases.docs.map(doc=>{
      const {studentId,productId,price,createdAt} = doc.data();
      return {studentId,name:productNames.get(productId)??productId,price,createdAt};
    }),
  };
}

export async function jg82TeacherMarketCatalog(db, at = new Date()) {
  const root = rootFor(db);
  const month = marketTaipeiDate(at).slice(0,7);
  return db.runTransaction(async transaction=>{
    const [market,products] = await Promise.all([
      transaction.get(root),transaction.get(root.collection('products').where('live','==',true)),
    ]);
    const items = visibleProducts(products,marketUsesV1(market));
    const sales = items.length ? await transaction.getAll(
      ...items.map(({id})=>salesRefs(root,null,month,id).classSales),
    ) : [];
    return {month,items:items.map((doc,index)=>{
      const {name,category,minLevel,price,monthlyStock,sortOrder} = doc.data();
      const sold = soldCount(sales[index],doc.id,month);
      return {name,category,minLevel,price,monthlyStock,sortOrder,sold,remaining:Math.max(0,monthlyStock-sold)};
    }).sort((a,b)=>(a.sortOrder??a.minLevel)-(b.sortOrder??b.minLevel))};
  },{readOnly:true});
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

export async function jg82MarketOverview(db, studentId, {now = new Date()} = {}) {
  const root = rootFor(db);
  const account = accountFor(db,studentId);
  const date = marketTaipeiDate(now);
  const month = date.slice(0,7);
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
    const v1 = marketUsesV1(market);
    const usageGroups = marketUsageGroups(market);
    const currentTermId = marketPurchaseTermId(date);
    const termIds = v1 ? [...new Set([currentTermId,...owned.docs
      .map(doc=>marketPurchaseTermId(doc.get('purchased'))).filter(Boolean)])] : [];
    const terms = new Map(termIds.length ? (await transaction.getAll(...termIds
      .map(id=>root.collection('terms').doc(id)))).map(doc=>[doc.id,doc.data()]) : []);
    const currentTerm = v1 ? resolveMarketPurchaseTerm(date,terms.get(currentTermId)) : null;
    const visible = visibleProducts(products,v1);
    const sales = visible.flatMap(doc=>Object.values(salesRefs(root,studentId,month,doc.id)));
    const counters = sales.length ? await transaction.getAll(...sales) : [];
    const catalog = visible.map((doc,index)=>{
      const item = doc.data();
      const classSold = soldCount(counters[2*index],doc.id,month);
      const studentBought = soldCount(counters[2*index+1],doc.id,month,studentId);
      const {name,category,price,minLevel,monthlyStock,limit,description,application,usageGroup} = item;
      const problem = forestPurchaseProblem(item,level,balance,{classSold,studentBought});
      const unavailable = market.get('purchasesEnabled') !== true ? '市集尚未開放購買'
        : v1 && !currentTerm ? '目前沒有已確認的購買學期，請洽老師' : problem;
      return {
        id:doc.id,name,category,price,minLevel,monthlyStock,limit,description,application,
        ...(v1 && {productKey:item.productKey,sortOrder:item.sortOrder,semesterEndDate:currentTerm?.semesterEndDate??null}),
        usageLimits:usageGroups[usageGroup]??null,
        remaining:Math.max(0,monthlyStock-classSold),studentBought,
        unavailable,
      };
    });
    catalog.sort((a,b)=>v1 ? a.sortOrder-b.sortOrder : a.minLevel-b.minLevel);
    return {
      balance,level,month,catalog,growthPoints:person.get('growthPoints')??0,
      catalogVersion:market.get('catalogVersion'),policyVersion:market.get('policyVersion')??null,
      cards:owned.docs.map(doc=>{
        const card = doc.data();
        const {name,status,purchased,application,usageGroup,description,paid} = card;
        const view = v1 ? marketV1CardView(card,terms.get(marketPurchaseTermId(purchased)),now) : {};
        return {id:doc.id,name,status,purchased,application,description,paid,
          ...view, ...(view.status && view.status!==status && {recordedStatus:status}),
          usageLimits:usageGroups[usageGroup]??null};
      }),
      transactions:ledger.docs.map(doc=>{
        const {type,price,productId,cardId,createdAt,balanceAfter} = doc.data();
        return {id:doc.id,type,price,productId,cardId,createdAt,balanceAfter};
      }).sort((a,b)=>b.createdAt-a.createdAt),
    };
  },{readOnly:true});
}

export async function jg82MarketQueue(db,{useDate} = {},at = new Date()) {
  const root = rootFor(db);
  const date = useDate??marketLocalClock(at).date;
  if (!isSchoolDateKey(date)) throw new BankError('invalid-market-date');
  return db.runTransaction(async tx=>{
    const market = await tx.get(root);
    if (!market.get('catalogVersion')) throw new BankError('market-not-open',409);
    const v1 = marketUsesV1(market);
    const records = await tx.get(root.collection('cards').where('status','in',['available','pending','approved']));
    if (!v1) {
      const cards = records.docs.flatMap(doc=>{
        const {studentId,name,status,application,usageGroup} = doc.data();
        if (status==='available' && application?.mode!=='on_site') return [];
        return [{id:doc.id,studentId,name,status,application,usageGroup}];
      });
      return {cards,quota:{},priority:{},schoolDay:null};
    }
    const [used,usage] = await Promise.all([
      tx.get(root.collection('cards').where('activatedOn','==',marketLocalClock(at).date)),
      marketUsageSnapshot(root,tx,date,null,at),
    ]);
    const actionable = records.docs.filter(doc=>doc.get('status')!=='available' || doc.get('application.mode')==='on_site');
    const docs = [...new Map([...actionable,...used.docs].map(doc=>[doc.id,doc])).values()];
    const termRefs = [...new Map(docs.flatMap(doc=>{
      const ref = marketTermReference(root,doc.get('purchased'));
      return ref ? [[ref.id,ref]] : [];
    })).values()];
    const terms = new Map((termRefs.length?await tx.getAll(...termRefs):[]).map(doc=>[doc.id,doc.data()]));
    const cards = docs.flatMap(doc=>{
      const row = doc.data();
      const term = marketTermReference(root,row.purchased);
      const status = marketV1CardView(row,term?terms.get(term.id):null,at);
      if (status.status==='expired' || (status.status==='used' && !status.activeToday)) return [];
      const {studentId,name,application,usageGroup,productId,productKey,minLevel,description} = row;
      return [{id:doc.id,studentId,name,application,usageGroup,productId,description,
        productKey:productKey??application?.productKey??productId,minLevel:minLevel??null,...status}];
    }).sort((a,b)=>String(a.scheduledDate??'').localeCompare(String(b.scheduledDate??''))
      || (a.requestedAt??0)-(b.requestedAt??0) || a.id.localeCompare(b.id));
    return {cards,...usage};
  },{readOnly:true});
}

export async function jg82MarketUsage(db,{useDate} = {},studentId,at = new Date()) {
  const root = rootFor(db);
  const date = useDate??marketLocalClock(at).date;
  if (!isSchoolDateKey(date)) throw new BankError('invalid-market-date');
  return db.runTransaction(async tx=>{
    const market = await tx.get(root);
    if (!marketUsesV1(market)) return {quota:{},priority:{},schoolDay:null};
    return marketUsageSnapshot(root,tx,date,studentId,at);
  },{readOnly:true});
}

export async function changeJg82MarketQueue(db,input,at = new Date()) {
  return changeJg82V1Queue(db,rootFor(db),input,at);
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

export async function purchaseJg82Reward(db, studentId, {productId,requestKey,expectedPrice} = {}, {now = new Date()} = {}) {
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
  const at = now;
  const purchased = marketTaipeiDate(at);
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
    const v1 = marketUsesV1(market);
    if (!row?.forestMarket || !row.live || row.archived || (v1 && !v1ProductKeys.has(row.productKey))) {
      throw new BankError('market-product-unavailable',409);
    }
    if (row.price !== expectedPrice) throw new BankError('market-price-changed',409);
    if (![row.monthlyStock,row.limit,row.minLevel].every(natural) || row.minLevel < 1 || row.minLevel > 10) {
      throw new BankError('invalid-market-product',409);
    }
    const level = studentLevel(person,studentId);
    const balance = person.get('balance');
    if (!natural(balance)) throw new BankError('invalid-account-balance',409);
    const term = v1 ? resolveMarketPurchaseTerm(purchased,
      (await transaction.get(marketTermReference(root,purchased))).data()) : null;
    if (v1 && !term) throw new BankError('market-term-unverified',409);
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
      ...(v1 && {...term,catalogVersion:configuration.catalogVersion,productKey:row.productKey,minLevel:row.minLevel}),
    });
    transaction.set(classSales,{month,productId,sold:classSold+1},{merge:true});
    transaction.set(studentSales,{month,productId,studentId,sold:studentBought+1},{merge:true});
    return paid;
  });
}

export async function changeJg82Card(db, actor, input = {},at = new Date()) {
  const {cardId,operation} = input;
  const allowed = actor.role === 'teacher' ? ['request','approve','return','use'] : ['request','cancel'];
  if (!allowed.includes(operation) || typeof cardId !== 'string' || !/^[a-zA-Z0-9_-]{1,120}$/.test(cardId)) {
    throw new BankError('invalid-market-operation');
  }
  const root = rootFor(db);
  const ref = root.collection('cards').doc(cardId);
  const date = marketLocalClock(at).date;
  return db.runTransaction(async transaction=>{
    const [market,snapshot] = await transaction.getAll(root,ref);
    if (!market.get('catalogVersion')) throw new BankError('market-not-open',409);
    const card = snapshot.data();
    if (!card || (actor.role === 'student' && actor.studentId !== card.studentId)) {
      throw new BankError('market-card-unavailable',404);
    }
    if (marketUsesV1(market)) return changeJg82V1Card(root,transaction,snapshot,actor,input,at);
    if (actor.role==='teacher' && operation==='request') throw new BankError('invalid-market-operation');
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
      const limits = marketUsageGroups(market)[group];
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
