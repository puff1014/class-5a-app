import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import {
  auditJg82Market, changeJg82Card, changeJg82MarketQueue, importJg82Market,
  jg82MarketOverview, jg82MarketQueue, jg82MarketUsage, purchaseJg82Reward, setJg82MarketTerm,
} from '../lib/jg82-market.js';
import { jg82MarketCalendar, saveJg82MarketCalendar } from '../lib/jg82-market-v1-school-days.js';
import { assertMarketEmulator, seedPreviousMarket } from './jg82-market-v1-fixture.mjs';

assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? '',/^127\.0\.0\.1:\d+$/);
const app = initializeApp({projectId:'demo-jg82-bank'},'jg82-market-v1-usage');
const db = getFirestore(app);
assertMarketEmulator(db);
const teacher = {role:'teacher'};
const student = studentId=>({role:'student',studentId});
const root = db.doc('jg82_markets/115');
const at = (date,time)=>new Date(date+'T'+time+':00+08:00');
const schoolDates = ['2027-01-04','2027-01-07','2027-01-08','2027-01-11','2027-01-12','2027-01-13','2027-01-14'];
const timetable = {
  morningStart:'08:00',morningEnd:'08:25',servingStart:'11:45',lunchStart:'12:00',
  napStart:'12:40',napEnd:'13:20',assignmentAnnouncedAt:'14:20',dismissal:'15:50',
  recesses:[
    {id:'r1',start:'10:10',end:'10:25',grading:true},
    {id:'r2',start:'11:10',end:'11:25',grading:true},
  ],
};

before(async()=>{
  await seedPreviousMarket(db);
  const audit = await auditJg82Market(db);
  await importJg82Market(db,{checksum:audit.checksum});
  await setJg82MarketTerm(db,{semesterId:'S1',endDate:'2027-01-31'});
  const calendar = await jg82MarketCalendar(db);
  await saveJg82MarketCalendar(db,{
    schoolDates,weekly:Object.fromEntries([1,2,3,4,5].map(day=>[day,timetable])),revision:calendar.revision,
  });
  await Promise.all(['81','82','83','84','85','86','87','88','89','90','92','93','94','95','96','97','98','99']
    .map(studentId=>db.doc('jg82_bank_accounts/115-'+studentId).set({studentId,growthPoints:5000,balance:12000})));
});
after(()=>deleteApp(app));

async function buy(studentId,productId,price) {
  const row = await purchaseJg82Reward(db,studentId,{
    productId,expectedPrice:price,requestKey:randomUUID(),
  },{now:at('2027-01-04','07:30')});
  return row.cardId;
}

function card(actor,cardId,operation,date,time,details={}) {
  return changeJg82Card(db,actor,{cardId,operation,useDate:date,contextConfirmed:true,...details},at(date,time));
}

function teacherEvent(operation,date,time,details={}) {
  return changeJg82MarketQueue(db,{operation,useDate:date,contextConfirmed:true,...details},at(date,time));
}

async function participant(date,time,benefit) {
  const queue = await jg82MarketQueue(db,{useDate:date},at(date,time));
  const row = queue.priority[benefit].inProgress;
  return {studentId:row.studentId,turnId:row.turnId};
}

test('12:30 排除、午休核准預留三人、影音一人、取消重開且實用只計一次',async()=>{
  const date = '2027-01-08';
  const cards = await Promise.all([
    buy('81','nap-10',200),buy('81','nap-20',360),buy('82','nap-video',1000),
    buy('83','nap-video',1000),buy('84','nap-10',200),buy('85','nap-full',750),
  ]);
  const [nap,second,video,extraVideo,b,c] = cards;
  const legacy = root.collection('cards').doc('legacy-nap-application-cutoff');
  const legacyPurchase = {studentId:'81',productId:'nap-10',name:'午休自主 10 分鐘卡',paid:200,
    status:'available',purchased:'2026-12-21',application:{mode:'on_site',label:'舊版當場出示'},usageGroup:'nap'};
  await legacy.set(legacyPurchase);
  await assert.rejects(card(teacher,legacy.id,'request',date,'12:30'),{code:'market-application-window-closed'});
  assert.deepEqual((await legacy.get()).data(),legacyPurchase);
  await assert.rejects(card(student('81'),nap,'request',date,'12:30'),{code:'market-application-window-closed'});
  await assert.rejects(card(student('88'),nap,'request',date,'12:29'),{code:'market-card-unavailable'});
  await Promise.all(cards.map((id,index)=>card(student(['81','81','82','83','84','85'][index]),id,'request',date,'12:29')));
  const own = ()=>jg82MarketUsage(db,{useDate:date},'81',at(date,'12:29'));
  assert.equal((await own()).quota.nap.remaining,3);
  await card(teacher,nap,'approve',date,'12:31');
  await assert.rejects(card(teacher,second,'approve',date,'12:31'),{code:'market-daily-limit'});
  await card(teacher,video,'approve',date,'12:31');
  await assert.rejects(card(teacher,extraVideo,'approve',date,'12:31'),{code:'market-daily-limit'});
  const finalSpot = await Promise.allSettled([b,c].map(id=>card(teacher,id,'approve',date,'12:31')));
  assert.equal(finalSpot.filter(x=>x.status==='fulfilled').length,1);
  const denied = finalSpot[0].status==='rejected'?b:c;
  assert.equal((await own()).quota.nap.reserved,3);
  await card(student('82'),video,'cancel',date,'12:32');
  await card(teacher,extraVideo,'approve',date,'12:33');
  await assert.rejects(card(teacher,denied,'approve',date,'12:33'),{code:'market-daily-limit'});
  await card(teacher,nap,'use',date,'12:40');
  await assert.rejects(card(teacher,nap,'use',date,'12:41'),{code:'market-card-status-changed'});
  const state = (await own()).quota.nap;
  assert.deepEqual([state.reserved,state.used,state.studentRemaining,state.remaining],[2,1,0,0]);
  const historical = await jg82MarketUsage(db,{useDate:'2026-12-21'},'81',at(date,'12:41'));
  assert.equal(historical.quota.nap.used,1);
});

test('前一個實際上課日、教室全班影片分流與座位效期',async()=>{
  const date = '2027-01-07';
  const seat = await buy('86','seat-choice-day',800);
  const video = await buy('86','nap-class-video',3800);
  const request = (id,requestDate)=>card(student('86'),id,'request',requestDate,'08:10',{useDate:date});
  await assert.rejects(request(seat,'2027-01-06'),{code:'market-application-window-closed'});
  await request(seat,'2027-01-04');
  await request(video,'2027-01-04');
  await card(teacher,seat,'approve',date,'08:10');
  await card(teacher,video,'approve',date,'08:10');
  assert.equal((await jg82MarketUsage(db,{useDate:date},'86',at(date,'08:10'))).quota.nap.remaining,3);
  await card(teacher,seat,'use',date,'08:10');
  await card(teacher,video,'use',date,'12:40');
  const view = async time=>(await jg82MarketOverview(db,'86',{now:at(date,time)})).cards;
  const active = await view('12:45');
  assert.equal(active.find(row=>row.id===seat).activeToday,true);
  assert.equal(active.find(row=>row.id===seat).canRequestAgain,false);
  assert.equal(active.find(row=>row.id===video).activeToday,true);
  assert.equal((await view('13:00')).find(row=>row.id===video).activeToday,false);
  assert.equal((await view('15:50')).find(row=>row.id===seat).activeToday,false);
  await assert.rejects(card(student('86'),seat,'request',date,'12:50'),{code:'market-card-status-changed'});
});

test('優先順位只在相同權益待審時排序，保留已核准且不打斷',async()=>{
  const date = '2027-01-11';
  const [pass,first,serving] = await Promise.all([
    buy('87','priority-pass',350),buy('88','lunch-first-start',350),buy('89','serving-first',100),
  ]);
  await card(student('87'),pass,'request',date,'08:00',{benefit:'lunchServing'});
  await card(teacher,pass,'approve',date,'08:01');
  await card(student('88'),first,'request',date,'08:10');
  await card(teacher,serving,'request',date,'11:30');
  await assert.rejects(card(teacher,serving,'approve',date,'11:32'),{code:'market-priority-position'});
  await card(teacher,first,'approve',date,'11:33');
  await card(teacher,serving,'approve',date,'11:34');
  const normal = {benefit:'lunchServing',studentId:'90'};
  await teacherEvent('queue-regular',date,'11:39',normal);
  await card(teacher,pass,'use',date,'11:45');
  await assert.rejects(card(teacher,first,'use',date,'11:46'),{code:'market-queue-in-progress'});
  const started = await participant(date,'11:46','lunchServing');
  await teacherEvent('queue-complete',date,'11:47',{benefit:'lunchServing',...started});
  await assert.rejects(card(teacher,first,'use',date,'11:48'),{code:'market-first-turn-unavailable'});
  await card(teacher,first,'return',date,'11:49');
  await assert.rejects(card(teacher,serving,'use',date,'11:49'),{code:'market-first-turn-unavailable'});
  await card(teacher,serving,'return',date,'11:49');
  await teacherEvent('queue-start-regular',date,'11:50',normal);
  await assert.rejects(teacherEvent('queue-complete',date,'11:51',{benefit:'lunchServing',...started}),{code:'market-queue-turn-changed'});
  assert.equal((await participant(date,'11:51','lunchServing')).studentId,'90');
});

test('同一下課最多兩輪批改、有人等候需先讓一人且放學停止',async()=>{
  const date = '2027-01-12';
  const id = await buy('93','priority-review',420);
  const slot = {benefit:'homeworkGrading',recessId:'r1'};
  const request = (time,recessId='r1')=>card(student('93'),id,'request',date,time,{...slot,recessId});
  const complete = async time=>teacherEvent('queue-complete',date,time,{
    benefit:slot.benefit,...await participant(date,time,slot.benefit),
  });
  await request('08:11');
  await card(teacher,id,'approve',date,'08:12');
  await card(teacher,id,'use',date,'10:10',slot);
  await complete('10:11');
  await teacherEvent('queue-regular',date,'10:12',{benefit:slot.benefit,studentId:'94'});
  await request('10:12');
  await card(teacher,id,'approve',date,'10:12');
  await assert.rejects(card(teacher,id,'use',date,'10:13',slot),{code:'market-priority-intervening-turn'});
  await teacherEvent('queue-start-regular',date,'10:14',{benefit:slot.benefit,studentId:'94'});
  await complete('10:15');
  await card(teacher,id,'use',date,'10:16',slot);
  await complete('10:17');
  await request('10:18');
  await card(teacher,id,'approve',date,'10:18');
  await assert.rejects(card(teacher,id,'use',date,'10:19',slot),{code:'market-recess-limit'});
  await card(teacher,id,'return',date,'10:19');
  await request('11:10','r2');
  await card(teacher,id,'approve',date,'11:10');
  await card(teacher,id,'use',date,'11:10',{...slot,recessId:'r2'});
  const end = await jg82MarketOverview(db,'93',{now:at(date,'15:50')});
  assert.equal(end.cards.find(row=>row.id===id).activeToday,false);
  await assert.rejects(card(student('93'),id,'request',date,'15:50',slot),{code:'market-card-status-changed'});
});

test('背誦待下一位完成或自行練習，鐘響未使用保留，當節最多一張',async()=>{
  const date = '2027-01-13';
  const [one,two,ready,displaced] = await Promise.all([
    buy('95','recitation-retry',100),buy('95','recitation-retry',100),buy('97','recitation-retry',100),
    buy('94','recitation-retry',100),
  ]);
  const slot = {recessId:'r1'};
  const recitation = (operation,time,studentId,extra={})=>
    teacherEvent(operation,date,time,{...slot,studentId,...extra});
  await recitation('queue-regular','10:10','96',{benefit:'recitation'});
  await recitation('recitation-failed','10:10','95');
  await card(teacher,one,'request',date,'10:11',slot);
  await card(teacher,one,'approve',date,'10:11',slot);
  await assert.rejects(card(teacher,one,'use',date,'10:12',slot),{code:'market-recitation-wait'});
  await recitation('queue-start-regular','10:12','96',{benefit:'recitation'});
  const other = await participant(date,'10:12','recitation--r1');
  await recitation('recitation-failed','10:13','96',{turnId:other.turnId});
  await card(teacher,one,'use',date,'10:14',slot);
  const retry = await participant(date,'10:14','recitation--r1');
  await recitation('recitation-failed','10:15','95',{turnId:retry.turnId});
  await assert.rejects(card(teacher,two,'request',date,'10:16',slot),{code:'market-recess-limit'});
  await recitation('recitation-failed','10:16','97');
  await card(teacher,ready,'request',date,'10:17',slot);
  await card(teacher,ready,'approve',date,'10:17',slot);
  await assert.rejects(card(teacher,ready,'use',date,'10:18',slot),{code:'market-recitation-wait'});
  await recitation('recitation-practiced','10:19','97');
  await card(teacher,ready,'use',date,'10:20',slot);
  const practiced = await participant(date,'10:20','recitation--r1');
  await recitation('recitation-complete','10:21','97',{turnId:practiced.turnId});
  await recitation('recitation-failed','10:22','94');
  await card(teacher,displaced,'request',date,'10:22',slot);
  await card(teacher,displaced,'approve',date,'10:23',slot);
  await recitation('recitation-bell','10:25');
  assert.equal((await root.collection('cards').doc(ready).get()).get('status'),'used');
  assert.equal((await root.collection('cards').doc(displaced).get()).get('status'),'available');
  assert.equal((await root.collection('cards').doc(two).get()).get('status'),'available');
});

test('優先持卡人連續時，讓另一位已核准的人完成，原核准保留',async()=>{
  const date = '2027-01-14';
  const [one,other] = await Promise.all([buy('98','priority-pass',350),buy('99','priority-pass',350)]);
  const slot = {benefit:'homeworkSubmission'};
  const request = (studentId,id,time)=>card(student(studentId),id,'request',date,time,slot);
  const complete = async time=>teacherEvent('queue-complete',date,time,{
    ...slot,...await participant(date,time,slot.benefit),
  });
  await request('98',one,'09:50');
  await card(teacher,one,'approve',date,'09:51');
  await card(teacher,one,'use',date,'09:52');
  await complete('09:53');
  await request('98',one,'09:54');
  await card(teacher,one,'approve',date,'09:55');
  await request('99',other,'09:56');
  await card(teacher,other,'approve',date,'09:57');
  await assert.rejects(card(teacher,one,'use',date,'09:58'),{code:'market-priority-intervening-turn'});
  await card(teacher,other,'use',date,'09:58');
  await complete('09:59');
  await card(teacher,one,'use',date,'10:00');
  await complete('10:01');
});

test('同一輪優先繳交接著批改，即使沒有額外指定也只計一次',async()=>{
  const date = '2027-01-14';
  const id = await buy('92','priority-review',420);
  const request = (benefit,time)=>card(student('92'),id,'request',date,time,{benefit,recessId:'r1'});
  const use = (time)=>card(teacher,id,'use',date,time,{recessId:'r1'});
  const approve = time=>card(teacher,id,'approve',date,time);
  const complete = async (benefit,time)=>teacherEvent('queue-complete',date,time,{
    benefit,...await participant(date,time,benefit),
  });
  await request('homeworkSubmission','08:10');
  await approve('08:11');
  await use('10:10');
  await complete('homeworkSubmission','10:11');
  await request('homeworkGrading','10:12');
  await approve('10:12');
  await use('10:12');
  await complete('homeworkGrading','10:13');
  await request('homeworkGrading','10:14');
  await approve('10:14');
  await use('10:14');
  await complete('homeworkGrading','10:15');
  await request('homeworkGrading','10:16');
  await approve('10:16');
  await assert.rejects(use('10:16'),{code:'market-recess-limit'});
});

test('未記錄上課鐘，背誦仍在排定下課結束時恢復可用並釋放跨節及跨日排隊',async()=>{
  const studentId = '83';
  const id = await buy(studentId,'recitation-retry',100);
  const date = '2027-01-11';
  const nextDay = '2027-01-12';
  const slot1 = {recessId:'r1'};
  const slot2 = {recessId:'r2'};
  await teacherEvent('recitation-failed',date,'10:10',{studentId,...slot1});
  await card(teacher,id,'request',date,'10:11',slot1);
  await card(teacher,id,'approve',date,'10:12',slot1);
  const read = async time=>(await jg82MarketOverview(db,studentId,{now:at(date,time)})).cards.find(row=>row.id===id);
  assert.equal((await read('10:24')).status,'approved');
  assert.equal((await read('10:25')).status,'available');
  const teacherQueue = await jg82MarketQueue(db,{useDate:date},at(date,'10:25'));
  assert.equal(teacherQueue.cards.find(row=>row.id===id).status,'available');
  assert.deepEqual(teacherQueue.priority['recitation--r1'].waiting,[]);
  const source = root.collection('cards').doc(id);
  const original = (await source.get()).data();
  assert.equal(original.status,'approved');
  assert.equal(original.requestEndsAt,at(date,'10:25').getTime());
  await teacherEvent('recitation-failed',date,'11:10',{studentId,...slot2});
  await card(teacher,id,'request',date,'11:11',slot2);
  const dayRef = root.collection('usageV1').doc(date);
  assert.deepEqual((await dayRef.get()).get('queues')['recitation--r1'].waiting,[]);
  assert.equal((await dayRef.get()).get('queues')['recitation--r2'].waiting[0].cardId,id);
  await teacherEvent('recitation-failed',nextDay,'10:10',{studentId,...slot1});
  await card(teacher,id,'request',nextDay,'10:11',slot1);
  assert.deepEqual((await dayRef.get()).get('queues')['recitation--r2'].waiting,[]);
  const current = (await source.get()).data();
  assert.equal(current.paid,original.paid);
  assert.equal(current.purchased,original.purchased);
  assert.equal(current.expiresAt,original.expiresAt);
  assert.equal(current.status,'pending');
  assert.equal(current.scheduledDate,nextDay);
});
