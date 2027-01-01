import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { test } from 'node:test';

const host = process.env.FIRESTORE_EMULATOR_HOST;
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
assert.equal(host,'127.0.0.1:8089');
assert.equal(authHost,'127.0.0.1:9099');
assert.notEqual(process.env.VERCEL_ENV,'production');
process.env.JG82_BANK_ENABLED = '1';
process.env.JG82_BANK_PIN_PEPPER = randomBytes(32).toString('base64url');
process.env.JG82_BANK_TEACHER_UID = 'demo-jg82-teacher';

const {getJg82Server} = await import('../lib/jg82-server.js');
const {createJg82Identity} = await import('../lib/jg82-identity.mjs');
const {JG82_WALLET_VIEW_PURPOSE} = await import('../lib/jg82-pin-policy.js');
const {default:bank} = await import('../api/jg82-bank.js');
const {default:correction} = await import('../api/jg82-correction.js');
const {initializeApp,deleteApp} = await import('firebase/app');
const {connectAuthEmulator,getAuth,signInAnonymously,signInWithEmailAndPassword} = await import('firebase/auth');
const {connectFirestoreEmulator,doc,getFirestore,getDoc,updateDoc} = await import('firebase/firestore');

const root = 'artifacts/class-5a-app/public/data';
const teacherEmail = 'teacher@demo-jg82-bank.invalid';
const teacherPassword = 'isolated-emulator-only';

test('JG82 PIN, student correction, teacher settlement, currency exchange and rule boundary',async t=>{
  const {auth,db} = getJg82Server();
  await t.test('uses the default roster only while Firestore has no student roster',async()=>{
    const identity = createJg82Identity({
      db,
      pepper:process.env.JG82_BANK_PIN_PEPPER,
      allowPreview:true,
      defaultStudents:[{id:'91',name:'測試學生甲'},{id:'92',name:'測試學生乙'}],
    });
    await assert.rejects(identity.setStudentPin({seat:'93',studentId:'93',pin:'7401'}),{code:'invalid-student-binding'});
    assert.deepEqual(await identity.listStudentPins(),[
      {seat:'91',studentId:'91',name:'測試學生甲',pinConfigured:false},
      {seat:'92',studentId:'92',name:'測試學生乙',pinConfigured:false},
    ]);
    const initial = await identity.login({seat:'92',pin:'1234'},JG82_WALLET_VIEW_PURPOSE);
    assert.deepEqual(await identity.resolveSession(initial.token,JG82_WALLET_VIEW_PURPOSE),{seat:'92',studentId:'92'});
    await identity.setStudentPin({seat:'91',studentId:'91',pin:'7401'});
    const {token} = await identity.login({seat:'91',pin:'7401'});
    const namedLookup = await identity.login({seat:'91',pin:'7401'},JG82_WALLET_VIEW_PURPOSE);
    assert.deepEqual(await identity.resolveSession(namedLookup.token,JG82_WALLET_VIEW_PURPOSE),{
      seat:'91',studentId:'91',studentName:'測試學生甲',
    });
    assert.deepEqual(await identity.resolveSession(token),{seat:'91',studentId:'91'});
    assert.equal((await identity.listStudentPins())[0].pinConfigured,true);
    const replacement = db.doc(root+'/students/91');
    try {
      await replacement.set({name:'雲端測試學生'});
      assert.deepEqual(await identity.listStudentPins(),[
        {seat:'91',studentId:'91',name:'雲端測試學生',pinConfigured:false},
      ]);
      assert.equal(await identity.resolveSession(token),null);
      assert.equal(await identity.resolveSession(initial.token,JG82_WALLET_VIEW_PURPOSE),null);
      await assert.rejects(identity.login({seat:'91',pin:'7401'}),{code:'invalid-sign-in'});
      await assert.rejects(identity.setStudentPin({seat:'92',studentId:'92',pin:'7402'}),{code:'invalid-student-binding'});
      await identity.setStudentPin({seat:'91',studentId:'91',pin:'7402'});
      assert.equal((await identity.listStudentPins())[0].pinConfigured,true);
    } finally {
      await replacement.delete();
      await identity.revokeSession(token);
      await identity.revokeSession(initial.token,JG82_WALLET_VIEW_PURPOSE);
      await identity.revokeSession(namedLookup.token,JG82_WALLET_VIEW_PURPOSE);
    }
  });
  await auth.createUser({uid:'demo-jg82-teacher',email:teacherEmail,password:teacherPassword});
  const server = createServer(async (req,res)=>{
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    req.body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    res.status = status=>{res.statusCode = status; return res;};
    res.json = data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return res;};
    await (req.url === '/api/jg82-correction' ? correction : bank)(req,res);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const site = 'http://127.0.0.1:'+server.address().port;
  async function call(action,input = {}, authHeaders = {},route = '/api/jg82-bank') {
    const response = await fetch(site+route,{
      method:'POST',
      headers:{origin:site,'Content-Type':'application/json',...authHeaders},
      body:JSON.stringify({...input,action}),
    });
    return {
      status:response.status,data:await response.json(),cookie:response.headers.get('Set-Cookie')?.split(';')[0],
    };
  }
  const app = initializeApp({projectId:'demo-jg82-bank',apiKey:'fake-emulator-only'},'teacher-client');
  const studentApp = initializeApp({projectId:'demo-jg82-bank',apiKey:'fake-emulator-only'},'student-client');
  t.after(()=>Promise.all([deleteApp(app),deleteApp(studentApp)]));
  const teacherAuth = getAuth(app);
  const studentAuth = getAuth(studentApp);
  connectAuthEmulator(teacherAuth,'http://'+authHost,{disableWarnings:true});
  connectAuthEmulator(studentAuth,'http://'+authHost,{disableWarnings:true});
  const studentDb = getFirestore(studentApp);
  connectFirestoreEmulator(studentDb,'127.0.0.1',8089);
  await signInAnonymously(studentAuth);
  const teacher = (await signInWithEmailAndPassword(teacherAuth,teacherEmail,teacherPassword)).user;
  const teacherHeaders = {Authorization:'Bearer '+await teacher.getIdToken()};
  const visitorHeaders = {Authorization:'Bearer '+await studentAuth.currentUser.getIdToken()};

  const student = id=>db.doc(root+'/students/'+id);
  const wallet = id=>db.doc(root+'/student_bank/'+id);
  const date = '2026-12-10';
  const assignmentId = 'fixture-assignment';
  const assignment = db.doc(root+'/assignments/'+assignmentId);
  const settlement = db.doc(root+'/daily_settlements/'+date);
  await Promise.all([
    student('1').set({name:'示範學生一'}),
    student('2').set({name:'示範學生二'}),
    wallet('1').set({years:{114:{gold:8,silver:2,bronze:98},115:{gold:2,silver:8,bronze:145}}}),
    wallet('2').set({years:{115:{gold:1,silver:2,bronze:11}}}),
    assignment.set({assignmentDate:date,assignmentName:'示範作業',submissionStatus:{1:false,2:true}}),
  ]);
  await assert.rejects(updateDoc(doc(studentDb,wallet('1').path),'years.115.gold',100),{code:'permission-denied'});
  await assert.rejects(updateDoc(doc(studentDb,assignment.path),'submissionStatus.1',true),{code:'permission-denied'});
  await assert.rejects(getDoc(doc(studentDb,'jg82_bank_credentials/01')),{code:'permission-denied'});
  assert.equal((await call('pin-roster')).status,401);
  assert.equal((await call('pin-roster',{},visitorHeaders)).status,401);
  assert.deepEqual((await call('pin-roster',{},teacherHeaders)).data,{students:[
    {seat:'01',studentId:'1',name:'示範學生一',pinConfigured:false},
    {seat:'02',studentId:'2',name:'示範學生二',pinConfigured:false},
  ]});
  const unactivated = await call('login',{seat:'01',pin:'1234'});
  assert.equal(unactivated.status,403);
  assert.equal(unactivated.data.error,'pin-setup-required');
  assert.equal(unactivated.cookie,undefined);
  const reserved = await call('set-pin',{seat:'01',studentId:'1',pin:'1234'},teacherHeaders);
  assert.equal(reserved.status,400);
  assert.equal(reserved.data.error,'reserved-initial-pin');
  assert.equal((await call('set-pin',{seat:'01',studentId:'1',pin:'5921'})).status,401);
  await t.test('initial PIN works only for wallet lookup before the teacher sets a personal PIN',async()=>{
    const before = await wallet('1').get();
    const account = db.doc('jg82_bank_accounts/115-1');
    assert.equal((await call('wallet-login',{seat:'99',pin:'1234'})).status,401);
    const login = await call('wallet-login',{seat:'01',pin:'1234'});
    assert.equal(login.status,200);
    assert.deepEqual(login.data,{seat:'01'});
    const headers = {Cookie:login.cookie};
    assert.deepEqual((await call('wallet-view',{},headers)).data,{
      seat:'01',wallet:{gold:2,silver:8,bronze:145},
    });
    assert.equal((await call('wallet-view',{studentId:'2'},headers)).status,403);
    assert.equal((await call('redeem',{studentId:'1'},headers)).status,401);
    assert.equal((await call('market-overview',{},headers)).status,401);
    assert.equal((await call('market-purchase',{},headers)).status,401);
    assert.equal((await call('toggle',{studentId:'1'},headers,'/api/jg82-correction')).status,401);
    assert.equal((await account.get()).exists,false);
    assert.deepEqual((await wallet('1').get()).data(),before.data());
    assert.equal((await call('set-pin',{seat:'01',studentId:'1',pin:'5921'},teacherHeaders)).status,200);
    assert.equal((await call('wallet-view',{},headers)).status,401);
    assert.equal((await call('wallet-login',{seat:'01',pin:'1234'})).status,401);
    assert.equal((await call('wallet-logout',{},headers)).status,200);
  });
  assert.deepEqual((await call('pin-roster',{},teacherHeaders)).data,{students:[
    {seat:'01',studentId:'1',name:'示範學生一',pinConfigured:true},
    {seat:'02',studentId:'2',name:'示範學生二',pinConfigured:false},
  ]});
  assert.equal((await call('set-pin',{seat:'02',studentId:'2',pin:'6153'},teacherHeaders)).status,200);
  await t.test('wallet lookup can only read the signed-in seat and never changes balances',async()=>{
    const account = db.doc('jg82_bank_accounts/115-1');
    const before = await wallet('1').get();
    assert.equal((await call('wallet-view')).status,401);
    assert.equal((await call('wallet-login',{seat:'01',pin:'1234'})).status,401);
    const lookup = await call('wallet-login',{seat:'01',pin:'5921'});
    assert.equal(lookup.status,200);
    assert.deepEqual(lookup.data,{seat:'01'});
    assert.match(lookup.cookie,/^jg82-wallet-view-local=/);
    const lookupHeaders = {Cookie:lookup.cookie};
    assert.deepEqual((await call('wallet-view',{},lookupHeaders)).data,{
      seat:'01',studentName:'示範學生一',wallet:{gold:2,silver:8,bronze:145},
    });
    await student('1').update({name:'更新姓名的示範學生'});
    assert.equal((await call('wallet-view',{},lookupHeaders)).data.studentName,'更新姓名的示範學生');
    assert.equal((await call('wallet-view',{studentId:'2'},lookupHeaders)).status,403);
    assert.deepEqual((await call('session',{},lookupHeaders)).data,{studentId:null,seat:null});
    const sameTokenInBankCookie = {Cookie:lookup.cookie.replace('jg82-wallet-view-local=','jg82-bank-session-local=')};
    assert.equal((await call('overview',{studentId:'1'},sameTokenInBankCookie)).status,401);
    assert.equal((await call('convert',{studentId:'1'},sameTokenInBankCookie)).status,401);
    assert.equal((await call('toggle',{studentId:'1'},sameTokenInBankCookie,'/api/jg82-correction')).status,401);
    assert.equal((await account.get()).exists,false);
    assert.deepEqual((await wallet('1').get()).data(),before.data());
    assert.equal((await call('wallet-logout',{},lookupHeaders)).status,200);
    assert.equal((await call('wallet-view',{},lookupHeaders)).status,401);
    const previousPin = await call('wallet-login',{seat:'02',pin:'6153'});
    assert.equal(previousPin.status,200);
    assert.equal((await call('set-pin',{seat:'02',studentId:'2',pin:'8925'},teacherHeaders)).status,200);
    assert.equal((await call('wallet-view',{},{Cookie:previousPin.cookie})).status,401);
  });
  assert.equal((await call('login',{seat:'01',pin:'1234'})).status,403);
  assert.equal((await call('login',{seat:'02',pin:'5921'})).status,401);
  const signedIn = await call('login',{seat:'01',pin:'5921'});
  assert.equal(signedIn.status,200);
  assert.match(signedIn.cookie,/^jg82-bank-session-local=/);
  const studentHeaders = {Cookie:signedIn.cookie};
  assert.deepEqual(signedIn.data,{seat:'01',studentId:'1'});
  assert.equal((await call('pin-roster',{},studentHeaders)).status,403);
  assert.equal((await call('market-audit',{},studentHeaders)).status,403);
  assert.equal((await call('market-import',{},studentHeaders)).status,403);
  assert.equal((await call('market-announced',{},studentHeaders)).status,403);
  assert.equal((await call('market-overview',{studentId:'2'},studentHeaders)).status,403);
  assert.equal((await call('market-overview',{},teacherHeaders)).status,403);
  assert.equal((await call('set-pin',{seat:'01',studentId:'1',pin:'8365'},studentHeaders)).status,403);
  assert.equal((await call('overview',{studentId:'1'},studentHeaders)).data.wallet.gold,2);
  assert.equal((await call('convert',{studentId:'2',academicYear:'115',mode:'B2S',requestKey:randomUUID()},studentHeaders)).status,403);
  const swap = {studentId:'1',academicYear:'115',mode:'B2S',requestKey:randomUUID()};
  const swapRetries = await Promise.all([call('convert',swap,studentHeaders),call('convert',swap,studentHeaders)]);
  assert.deepEqual(swapRetries.map(r=>r.status),[200,200]);
  assert.equal((await wallet('1').get()).get('years.115.bronze'),45);

  const settle = await call('settle',{date,issueRewards:true,expectedWinners:['2']},teacherHeaders,'/api/jg82-correction');
  assert.equal(settle.status,200,JSON.stringify(settle.data));
  assert.deepEqual(settle.data.awardedStudentIds,['2']);
  // Standard green check: +1 silver and +50 bronze; the old rule was +2 silver.
  const paidYear = (await wallet('2').get()).get('years.115');
  assert.equal(paidYear.silver,3);
  assert.equal(paidYear.bronze,61);
  assert.deepEqual((await settlement.get()).get('homeworkRewards.2'),{silver:1,bronze:50});
  assert.equal((await settlement.get()).get('isSettled'),true);
  const toggle = await call('toggle',{date,assignmentId,studentId:'1',expectedStatus:false,expectedSettled:true},
    studentHeaders,'/api/jg82-correction');
  assert.equal(toggle.status,200,JSON.stringify(toggle.data));
  assert.equal((await assignment.get()).get('submissionStatus.1'),'late');
  assert.equal((await wallet('1').get()).get('years.115.bronze'),55);

  const purchase = {gold:1,silver:2,requestKey:randomUUID(),studentId:'1'};
  assert.equal((await call('redeem',{...purchase,studentId:'2'},studentHeaders)).status,403);
  const requests = await Promise.all([call('redeem',purchase,studentHeaders),call('redeem',purchase,studentHeaders)]);
  assert.deepEqual(requests.map(r=>r.status),[200,200]);
  assert.equal(requests[0].data.amount,120);
  const overview = await call('overview',{studentId:'1'},studentHeaders);
  assert.equal(overview.data.balance,120);
  assert.equal(overview.data.exchanges.length,1);
  assert.equal(overview.data.wallet.bronze,55);
  assert.equal((await wallet('1').get()).get('years.114.gold'),8);
  assert.equal((await wallet('2').get()).get('years.115.gold'),1);
  assert.equal((await call('logout',{},studentHeaders)).status,200);
  assert.equal((await call('overview',{studentId:'1'},studentHeaders)).status,401);
});
