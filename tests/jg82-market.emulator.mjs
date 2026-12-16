import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { auditJg82Market, changeJg82Card, importJg82Market, jg82MarketOverview, purchaseJg82Reward } from '../lib/jg82-market.js';

assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8089');
assert.notEqual(process.env.VERCEL_ENV,'production');
const app = initializeApp({projectId:'demo-jg82-bank'},'jg82-market-test');
const db = getFirestore(app);

test('catalog updates and purchases preserve protected JG82 data', async t=>{
  t.after(()=>deleteApp(app));
  const market = db.doc('jg82_markets/115');
  const lunch = market.collection('products').doc('official-lunch');
  const music = market.collection('products').doc('music');
  const oldCard = market.collection('cards').doc('old-card');
  const oldTransaction = market.collection('transactions').doc('old-transaction');
  const month = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei'}).format(new Date()).slice(0,7);
  const classSales = market.collection('monthlySales').doc(month+'--official-lunch');
  const studentSales = market.collection('studentMonthlySales').doc(month+'--81--official-lunch');
  const account = id=>db.doc('jg82_bank_accounts/115-'+id);
  const balances = [account('81'),account('82'),account('83')];

  await Promise.all([
    lunch.set({name:'自助餐卡',price:200,stock:2,internalSetting:'keep'}),
    music.set({name:'自選音樂卡',price:300,stock:0}),
    oldCard.set({studentId:'81',productId:lunch.id,status:'used',paid:200,example:true}),
    oldTransaction.set({studentId:'81',productId:lunch.id,cardId:oldCard.id,price:200,example:true}),
    classSales.set({productId:lunch.id,month,sold:6}),
    studentSales.set({productId:lunch.id,studentId:'81',month,sold:1}),
    ...balances.map((ref,index)=>ref.set({studentId:String(81+index),balance:2000,growthPoints:index===0?5000:0})),
  ]);
  const protectedDocs = [oldCard,oldTransaction,classSales,studentSales,...balances];
  const before = await db.getAll(...protectedDocs);
  const audit = await auditJg82Market(db);
  assert.equal(audit.mapping.find(row=>row.name==='自助餐卡').productId,lunch.id);
  assert.notEqual(audit.mapping.find(row=>row.name==='午餐點歌卡').productId,music.id);
  assert.equal(audit.mapping.length,12);
  assert.deepEqual(audit.counts,{products:2,cards:1,transactions:1,monthlySales:1,studentMonthlySales:1});

  await assert.rejects(importJg82Market(db,{checksum:'stale'}),{code:'market-audit-changed'});
  assert.equal((await lunch.get()).get('price'),200);
  await importJg82Market(db,{checksum:audit.checksum});
  assert.equal((await lunch.get()).get('stock'),2);
  assert.equal((await lunch.get()).get('price'),220);
  assert.equal((await lunch.get()).get('internalSetting'),'keep');
  assert.equal((await music.get()).get('name'),'自選音樂卡');
  const after = await db.getAll(...protectedDocs);
  assert.deepEqual(after.map(doc=>doc.data()),before.map(doc=>doc.data()));
  assert.deepEqual(after.map(doc=>doc.updateTime),before.map(doc=>doc.updateTime));

  const body = {productId:lunch.id,requestKey:randomUUID(),expectedPrice:220};
  await assert.rejects(purchaseJg82Reward(db,'81',body),{code:'market-not-open'});
  await market.update({purchasesEnabled:true});
  const receipt = await purchaseJg82Reward(db,'81',body);
  const retry = await purchaseJg82Reward(db,'81',body);
  assert.deepEqual(retry,receipt);
  assert.equal((await account('81').get()).get('balance'),1780);
  assert.equal((await account('81').get()).get('growthPoints'),5000);
  assert.equal((await classSales.get()).get('sold'),7);
  const overview = await jg82MarketOverview(db,'81');
  assert.equal(overview.level,10);
  assert.equal(overview.catalog.length,12);
  assert.equal(overview.catalog.find(row=>row.id===lunch.id).unavailable,'已達個人月限購');
  assert.equal(overview.cards.length,2);
  assert.equal(overview.transactions.length,2);
  assert.ok(overview.cards.every(row=>!('studentId' in row)));
  await assert.rejects(purchaseJg82Reward(db,'81',{...body,requestKey:randomUUID()}),{code:'market-student-limit'});
  const attempts = await Promise.allSettled(['82','83'].map(studentId=>purchaseJg82Reward(db,studentId,{...body,requestKey:randomUUID()})));
  assert.deepEqual(attempts.map(x=>x.status).sort(),['fulfilled','rejected']);
  assert.equal(attempts.find(x=>x.status==='rejected').reason.code,'market-sold-out');
  assert.equal((await classSales.get()).get('sold'),8);
  assert.equal((await market.collection('cards').count().get()).data().count,3);
  assert.equal((await market.collection('transactions').count().get()).data().count,3);
  const locked = audit.mapping.find(row=>row.name==='免處罰卡');
  await assert.rejects(purchaseJg82Reward(db,'82',{productId:locked.productId,requestKey:randomUUID(),expectedPrice:1500}),{code:'market-level-locked'});

  const sku = name=>audit.mapping.find(row=>row.name===name).productId;
  const advance = await purchaseJg82Reward(db,'81',{productId:sku('午休自主 20 分鐘卡'),requestKey:randomUUID(),expectedPrice:350});
  const onSite = await purchaseJg82Reward(db,'81',{productId:sku('午休自主 10 分鐘卡'),requestKey:randomUUID(),expectedPrice:200});
  const student = {role:'student',studentId:'81'};
  const teacher = {role:'teacher'};
  const advanceUse = operation=>({cardId:advance.cardId,operation});
  await assert.rejects(changeJg82Card(db,{role:'student',studentId:'82'},advanceUse('request')),{code:'market-card-unavailable'});
  await assert.rejects(changeJg82Card(db,teacher,advanceUse('use')),{code:'market-card-status-changed'});
  assert.deepEqual(await changeJg82Card(db,student,advanceUse('request')),{status:'pending'});
  assert.deepEqual(await changeJg82Card(db,teacher,advanceUse('approve')),{status:'approved'});
  assert.equal((await market.collection('dailyUse').count().get()).data().count,0);
  assert.deepEqual(await changeJg82Card(db,teacher,advanceUse('use')),{status:'used'});
  await assert.rejects(changeJg82Card(db,teacher,{cardId:onSite.cardId,operation:'use'}),{code:'market-daily-limit'});
  assert.equal((await market.collection('cards').doc(onSite.cardId).get()).get('status'),'available');

  const invalid = market.collection('cards').doc('unbound-old-card');
  await invalid.set({productId:'no-matching-product'});
  await assert.rejects(auditJg82Market(db),{code:'unbound-market-history'});
  assert.equal((await invalid.get()).exists,true);
});
