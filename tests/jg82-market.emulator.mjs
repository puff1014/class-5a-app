import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after,test } from 'node:test';
import { deleteApp,initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { auditJg82Market,importJg82Market,jg82MarketOverview,purchaseJg82Reward,setJg82MarketTerm } from '../lib/jg82-market.js';
import { marketV1 } from '../lib/jg82-market-v1-catalog.js';
import { jg82MarketCalendar,marketLocalClock,marketSchoolDay,saveJg82MarketCalendar } from '../lib/jg82-market-v1-school-days.js';
import { assertMarketEmulator,seedPreviousMarket } from './jg82-market-v1-fixture.mjs';

assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8089');
assert.notEqual(process.env.VERCEL_ENV,'production');
const app = initializeApp({projectId:'demo-jg82-bank'},'forest-market-v1-acceptance');
const db = getFirestore(app);
assertMarketEmulator(db);
after(()=>deleteApp(app));
const clock = (value)=>({now:new Date(value)});
const beforeMidnight=clock('2027-01-31T23:59:59+08:00');
const midnight=clock('2027-02-01T00:00:00+08:00');

test('JG82 森林市集 V1.0 目錄、保護資料、效期及限售',async()=>{
  const {root,history} = await seedPreviousMarket(db);
  const before = await db.getAll(...[...history.keys()].map(path=>db.doc(path)));
  const audit=await auditJg82Market(db);
  assert.equal(audit.catalogVersion,'2027-01-01');
  assert.deepEqual(audit.conflicts,[]);
  assert.equal(audit.mapping.filter(row=>row.existing && row.operation!=='archive').length,8);
  assert.equal(audit.mapping.filter(row=>row.operation==='create').length,7);
  assert.equal(audit.mapping.filter(row=>row.operation==='archive').length,4);
  await assert.rejects(importJg82Market(db,{checksum:'expired-audit'}),{code:'market-audit-changed'});
  await assert.rejects(importJg82Market(db,{checksum:audit.checksum,enableFirstLaunch:true}),{code:'market-first-launch-conflict'});
  await importJg82Market(db,{checksum:audit.checksum});

  const products = root.collection('products');
  const catalog = await products.get();
  const live = catalog.docs.filter(doc=>doc.get('live'));
  const retired = catalog.docs.filter(doc=>doc.get('archived'));
  assert.equal(live.length,15);
  assert.equal(live.reduce((count,doc)=>count+doc.get('monthlyStock'),0),82);
  const activeById = new Map(live.map(doc=>[doc.id,doc.data()]));
  for (const expected of marketV1.products) {
    const {name,category,price,minLevel,monthlyStock,limit,application,expiry,description} = activeById.get(expected.id);
    assert.deepEqual({name,category,price,minLevel,monthlyStock,monthlyLimit:limit,application,expiry,description},
      {name:expected.name,category:expected.category,price:expected.price,minLevel:expected.minLevel,
        monthlyStock:expected.monthlyStock,monthlyLimit:expected.monthlyLimit,application:expected.application,
        expiry:expected.expiry,description:expected.description});
  }
  assert.deepEqual(retired.map(doc=>doc.id).sort(),[
    'individual-submission','recess-choice','skip-class-consequence','skip-penalty-writing',
  ]);
  assert.equal((await products.doc('serving-first').get()).get('name'),'優先盛菜卡');
  assert.equal((await products.doc('serving-first').get()).get('stock'),15);
  assert.equal((await products.doc('nap-10').get()).get('name'),'午休自主10分鐘卡');
  assert.equal((await products.doc('nap-video').get()).get('live'),true);
  assert.equal((await products.doc('nap-class-video').get()).get('live'),true);
  assert.equal((await root.get()).get('purchasesEnabled'),true);
  const after = await db.getAll(...before.map(doc=>doc.ref));
  assert.deepEqual(after.map(doc=>doc.data()),before.map(doc=>doc.data()));
  assert.deepEqual(after.map(doc=>doc.updateTime),before.map(doc=>doc.updateTime));
  const second=await auditJg82Market(db);
  assert.equal((await importJg82Market(db,{checksum:second.checksum})).changed,false);
  assert.equal((await importJg82Market(db,{checksum:audit.checksum})).changed,false);
  assert.equal((await products.count().get()).data().count,19);
  assert.deepEqual((await db.getAll(...before.map(doc=>doc.ref))).map(doc=>doc.updateTime),before.map(doc=>doc.updateTime));

  const buy = (studentId,productId,expectedPrice,when=beforeMidnight,requestKey=randomUUID())=>
    purchaseJg82Reward(db,studentId,{productId,expectedPrice,requestKey},when);
  await assert.rejects(buy('91','recitation-retry',100),{code:'market-term-unverified'});
  await setJg82MarketTerm(db,{semesterId:'S1',endDate:'2027-01-31'});
  await setJg82MarketTerm(db,{semesterId:'S2',endDate:'2027-06-30'});
  await root.update({purchasesEnabled:false});
  const closedAudit = await auditJg82Market(db);
  assert.equal((await importJg82Market(db,{checksum:closedAudit.checksum})).changed,false);
  await assert.rejects(buy('91','recitation-retry',100),{code:'market-not-open'});
  await root.update({purchasesEnabled:true});
  await db.doc('jg82_bank_accounts/115-92').set({studentId:'92',balance:9000,growthPoints:0});
  await assert.rejects(buy('92','serving-first',100),{code:'market-level-locked'});
  await assert.rejects(buy('91','serving-first',100),{code:'market-student-limit'});

  const reference = randomUUID();
  const one = await buy('91','recitation-retry',100,clock('2026-12-31T23:59:59+08:00'),reference);
  assert.deepEqual(await buy('91','recitation-retry',100,clock('2027-01-01T00:00:00+08:00'),reference),one);
  const monthChanged = await jg82MarketOverview(db,'91',clock('2027-01-01T00:00:00+08:00'));
  assert.equal(monthChanged.month,'2027-01');
  assert.equal(monthChanged.cards.find(card=>card.id===one.cardId).status,'available');
  assert.equal(monthChanged.catalog.find(card=>card.id==='recitation-retry').studentBought,0);
  const balance = await db.doc('jg82_bank_accounts/115-91').get();
  assert.equal(balance.get('balance'),8900);
  assert.equal(balance.get('growthPoints'),5700);
  assert.equal(monthChanged.level,10);
  const dayEnd=await jg82MarketOverview(db,'91',beforeMidnight);
  const expired=await jg82MarketOverview(db,'91',midnight);
  assert.equal(dayEnd.cards.find(card=>card.id===one.cardId).status,'available');
  assert.equal(expired.cards.find(card=>card.id===one.cardId).status,'expired');
  assert.equal((await root.collection('cards').doc(one.cardId).get()).get('status'),'available');
  assert.equal(expired.catalog.find(card=>card.id==='serving-first').studentBought,0);
  assert.equal(expired.catalog.find(card=>card.id==='serving-first').remaining,10);

  await db.doc('jg82_bank_accounts/115-93').set({studentId:'93',balance:9000,growthPoints:5700});
  const competitors = await Promise.allSettled([
    buy('91','skip-one-assignment',2000,midnight),buy('93','skip-one-assignment',2000,midnight),
  ]);
  assert.equal(competitors.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(competitors.find(x=>x.status==='rejected').reason.code,'market-sold-out');
  const unknown = root.collection('cards').doc('unbound-legacy-card');
  await unknown.create({studentId:'91',productId:'unknown-payable-card'});
  await assert.rejects(auditJg82Market(db),{code:'unbound-market-history'});
  assert.equal((await unknown.get()).exists,true);

  console.log('驗證：15 張／82 月限售、8 留用／7 新增／4 封存、原紀錄與版本時間保留、等級及雙重限額、跨月零時、學期失效及並行購買');
});

test('教師行事曆必須使用實際上課日及明確時間',async()=>{
  const schoolDates = ['2027-01-04','2027-01-07','2027-01-08'];
  const initial = await jg82MarketCalendar(db);
  const saved = await saveJg82MarketCalendar(db,{
    schoolDates,weekly:{4:{morningStart:'08:00',morningEnd:'08:25',dismissal:'15:50',
      recesses:[{id:'am-1',start:'10:10',end:'10:25',grading:true}]}},revision:initial.revision,
  });
  assert.equal(saved.revision,initial.revision+1);
  const root = db.doc('jg82_markets/115');
  const day = await marketSchoolDay(root,null,'2027-01-07');
  assert.equal(day.previousSchoolDate,'2027-01-04');
  assert.equal(day.dismissal,'15:50');
  assert.equal((await marketSchoolDay(root,null,'2027-01-06')),null);
  assert.equal(marketLocalClock(new Date('2027-01-31T16:00:00Z')).date,'2027-02-01');
  await assert.rejects(saveJg82MarketCalendar(db,{schoolDates,revision:initial.revision}),{code:'market-calendar-changed'});
  await assert.rejects(saveJg82MarketCalendar(db,{schoolDates:['2027-02-30'],revision:saved.revision}),{code:'invalid-market-calendar'});
});
