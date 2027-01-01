import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { preview } from 'vite';
import { seedPreviousMarket } from './jg82-market-v1-fixture.mjs';

assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8089');
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:9099');
assert.notEqual(process.env.VERCEL_ENV,'production');

const teacherUid = 'jg82-market-v1-isolated-teacher';
Object.assign(process.env,{
  JG82_BANK_ENABLED:'1',JG82_BANK_TEACHER_UID:teacherUid,
  JG82_BANK_PIN_PEPPER:randomBytes(32).toString('base64url'),
});
const {getJg82Server} = await import('../lib/jg82-server.js');
const {auditJg82Market,changeJg82Card,importJg82Market,setJg82MarketTerm,purchaseJg82Reward} = await import('../lib/jg82-market.js');
const {marketLocalClock,saveJg82MarketCalendar} = await import('../lib/jg82-market-v1-school-days.js');
const {default:handler} = await import('../api/jg82-bank.js');
const {db,auth,identity} = getJg82Server();
const {root} = await seedPreviousMarket(db);
const audit = await auditJg82Market(db);
await importJg82Market(db,{checksum:audit.checksum});
// These are synthetic calendar dates for the emulator and preview only.
await setJg82MarketTerm(db,{semesterId:'S1',endDate:'2027-01-29'});
await setJg82MarketTerm(db,{semesterId:'S2',endDate:'2027-06-30'});
const {date} = marketLocalClock();
const previous = new Date(new Date(date+'T12:00:00Z').getTime()-86400000).toISOString().slice(0,10);
const timetable = {
  morningStart:'00:00',morningEnd:'11:30',servingStart:'11:50',lunchStart:'12:00',
  napStart:'12:35',napEnd:'13:15',assignmentAnnouncedAt:'00:00',dismissal:'23:59',
  recesses:[{id:'demo-recess',start:'09:20',end:'09:35',grading:true},
    {id:'after-lunch',start:'13:30',end:'13:50',grading:true}],
};
await saveJg82MarketCalendar(db,{schoolDates:[previous,date],dateOverrides:{[date]:timetable},revision:0});
for (let id=1;id<=5;id++) {
  await db.doc('artifacts/class-5a-app/public/data/students/'+id).set({name:'測試學生 '+id});
  await db.doc('jg82_bank_accounts/115-'+id).set({studentId:String(id),balance:id===2?2870:10000,growthPoints:id===1?5700:2300});
}
const wallet = id=>db.doc('artifacts/class-5a-app/public/data/student_bank/'+id);
await wallet(1).set({years:{115:{gold:2,silver:7,bronze:35}}});
await wallet(2).set({years:{115:{gold:1,silver:3,bronze:26}}});
await identity.setStudentPin({seat:'01',studentId:'1',pin:'6187'});
await identity.setStudentPin({seat:'02',studentId:'2',pin:'7351'});
await auth.createUser({uid:teacherUid,email:'market-v1-teacher@demo-jg82-bank.invalid',password:'emulator-v1-only'});

const nap = await purchaseJg82Reward(db,'2',{
  productId:'nap-10',expectedPrice:200,requestKey:'00000000-0000-4000-8000-000000000001',
},{now:new Date(date+'T08:00:00+08:00')});
await changeJg82Card(db,{role:'student',studentId:'2'},
  {cardId:nap.cardId,operation:'request',useDate:date},new Date(date+'T08:01:00+08:00'));
await root.collection('cards').doc('old-owned-card').update({status:'used'});
await purchaseJg82Reward(db,'1',{
  productId:'recitation-retry',expectedPrice:100,requestKey:'00000000-0000-4000-8000-000000000003',
});
await root.collection('cards').doc('expired-demo').create({
  studentId:'1',productId:'skip-class-consequence',name:'免處罰卡',paid:1500,status:'expired',purchased:'2026-12-21',
  application:{mode:'on_site',label:'舊卡使用方式',when:'當場出示'},usageGroup:'',description:'保留歷史使用紀錄。',
});

await preview({
  preview:{host:'127.0.0.1',port:4191,strictPort:true},
  plugins:[{
    name:'market-v1-isolated-api',
    configurePreviewServer(server) {
      server.middlewares.use('/api/jg82-bank',async (req,res)=>{
        try {
          const parts=[];
          for await (const part of req) parts.push(part);
          req.body = JSON.parse(Buffer.concat(parts).toString('utf8'));
          res.status=code=>{res.statusCode=code;return res;};
          res.json=value=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value));return res;};
          await handler(req,res);
        } catch {
          res.statusCode=400;
          res.end('Invalid preview request');
        }
      });
    },
  }],
});
console.log('JG82 market V1 isolated browser preview ready at http://127.0.0.1:4191/');
