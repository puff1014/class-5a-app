import assert from 'node:assert/strict';
import {test} from 'node:test';
import {updateJg82Correction} from '../lib/jg82-correction.js';
import {DEFAULT_GAME_VARIANTS, GAME_VARIANTS, GAME_ANIMATIONS, parseGameSelection, eligibleGameKind} from '../lib/jg82-game.js';

const root = 'artifacts/class-5a-app/public/data';
const deleted = Symbol('delete');
const fields = {
  deleteField:() => deleted,
  now:() => new Date('2026-12-14T17:00:00Z'),
  serverTimestamp:() => 1797267600000,
};
const teacher = {role:'teacher'};
const student = {role:'student',studentId:'1'};
const other = {role:'student',studentId:'2'};
const date = '2026-12-14';
const settlement = 'daily_settlements/' + date;
const wallet = 'student_bank/1';
const task = 'assignments/a';
const toggle = expectedStatus => ({
  action:'toggle', assignmentId:'a', studentId:'1', date, expectedStatus, expectedSettled:true,
});

function inspectField(value, field) {
  return field.split('.').reduce((data,key) => data?.[key],value);
}

function merge(target, values) {
  for (const [key, value] of Object.entries(values)) {
    if (value === deleted) delete target[key];
    else if (value && typeof value === 'object') merge(target[key] ??= {},value);
    else target[key] = value;
  }
  return target;
}

function fakeStore(entries,{denySettlementWrites=false}={}) {
  let state = new Map(Object.entries(entries).map(([key,value]) => [root+'/'+key,structuredClone(value)]));
  let preceding = Promise.resolve();
  let queries = 0;
  const documentReads = new Map(),documentWrites=new Map();
  const ref = path => ({path});
  function query(path, filters = []) {
    return {
      path,
      filters,
      doc:id=>ref(path+'/'+id),
      where:(key,condition,value)=>query(path,[...filters,[key,condition,value]]),
    };
  }
  function read(staged, target) {
    if (target.filters) {
      queries++;
      const matches = [...staged.keys()].filter(path =>
        path.startsWith(target.path+'/') && !path.slice(target.path.length+1).includes('/')
      ).map(path => read(staged,ref(path))).filter(doc =>
        target.filters.every(([field,op,value]) => {
          const got = doc.get(field);
          if (op === '==') return got === value;
          return op === '>=' ? got >= value : got <= value;
        })
      );
      return {docs:matches,empty:matches.length === 0};
    }
    const value = structuredClone(staged.get(target.path));
    return {
      ref:target, id:target.path.split('/').at(-1), exists:value !== undefined,
      get:key=>inspectField(value,key), data:() => value,
    };
  }
  return {
    doc:ref,
    collection:query,
    lookup:path=>structuredClone(state.get(root+'/'+path)),
    queryCount:()=>queries,
    documentReadCount:path=>documentReads.get(root+'/'+path)??0,
    documentWriteCount:path=>documentWrites.get(root+'/'+path)??0,
    runTransaction(callback) {
      const next = preceding.then(async () => {
        const staged = structuredClone(state);
        let dirty = false;
        const get = async target => {
          assert.equal(dirty,false,'Firestore requires all reads before writes');
          if(!target.filters) documentReads.set(target.path,(documentReads.get(target.path)??0)+1);
          return read(staged,target);
        };
        const write=target=>{
          if(denySettlementWrites && target.path.startsWith(root+'/daily_settlements/')) {
            throw Object.assign(new Error('Student cannot write daily settlements'),{code:'permission-denied'});
          }
          documentWrites.set(target.path,(documentWrites.get(target.path)??0)+1);
          dirty=true;
        };
        const result = await callback({
          get,
          getAll:(...targets)=>Promise.all(targets.map(get)),
          set(target,values,{merge:preserve}={}) {
            write(target);
            staged.set(target.path,merge(preserve ? staged.get(target.path) ?? {} : {},values));
          },
          update(target,values) {
            write(target);
            const original = staged.get(target.path);
            assert.ok(original);
            for (const [path,value] of Object.entries(values)) {
              const keys = path.split('.');
              const leaf = keys.pop();
              const parent = keys.reduce((current,key)=>current[key] ??= {},original);
              merge(parent,{[leaf]:value});
            }
          },
        });
        state = staged;
        return result;
      });
      preceding = next.catch(()=>{});
      return next;
    },
  };
}

test('requires the bound learner and ignores stale repeated correction requests', async () => {
  const db = fakeStore({
    [task]:{assignmentDate:date,submissionStatus:{1:false,2:false}},
    [settlement]:{isSettled:true},
    [wallet]:{years:{114:{gold:5},115:{gold:4,silver:5,bronze:12}}},
  });
  assert.equal((await updateJg82Correction(db,toggle(false),other,fields)).status,403);
  assert.equal((await updateJg82Correction(db,toggle(false),null,fields)).status,401);
  const results = await Promise.all([
    updateJg82Correction(db,toggle(false),student,fields),
    updateJg82Correction(db,toggle(false),student,fields),
  ]);
  assert.deepEqual(results.map(row=>row.status),[200,409]);
  assert.equal(results[0].reward,'GOLD_CLEAR');
  assert.equal(db.lookup(task).submissionStatus['2'],false);
  assert.equal(db.lookup(task).lateCompletedDate['1'],'2026-12-15');
  const {updatedAt,...coins} = db.lookup(wallet).years['115'];
  assert.deepEqual(coins,{gold:7,silver:5,bronze:22,claimedSemesters:{S1:true}});
  assert.equal(db.lookup(wallet).years['114'].gold,5);
  await updateJg82Correction(db,toggle('late'),student,fields);
  assert.equal(db.lookup(wallet).years['115'].bronze,12);
  assert.equal(db.lookup(task).makeupClaimed['1'],undefined);
  await updateJg82Correction(db,toggle(false),student,fields);
  assert.equal(db.lookup(wallet).years['115'].gold,7);
  assert.equal(db.lookup(wallet).years['115'].bronze,22);
});

test('unsettled corrections do not mint and stale settlement state is rejected', async () => {
  const db = fakeStore({[task]:{assignmentDate:date,submissionStatus:{1:false}}});
  assert.equal((await updateJg82Correction(db,toggle(false),student,fields)).status,409);
  const output = await updateJg82Correction(db,{...toggle(false),expectedSettled:false},student,fields);
  assert.equal(output.nextStatus,'late');
  assert.equal(output.reward,null);
  assert.equal(db.lookup(wallet),undefined);
});

test('teacher settlement grants once and a legit correction revokes just its award', async () => {
  const db = fakeStore({
    [task]:{assignmentDate:date,submissionStatus:{1:true,2:false}},
    'students/1':{},
    'students/2':{},
    [wallet]:{years:{115:{gold:4,silver:5,bronze:12}}},
  });
  const request = {action:'settle',date,issueRewards:true,expectedWinners:['1']};
  assert.equal((await updateJg82Correction(db,request,student,fields)).status,403);
  assert.equal((await updateJg82Correction(db,{...request,expectedWinners:['2']},teacher,fields)).status,409);
  const results = await Promise.all([
    updateJg82Correction(db,request,teacher,fields),
    updateJg82Correction(db,request,teacher,fields),
  ]);
  assert.deepEqual(results.map(row=>row.status),[200,409]);
  assert.equal(db.lookup(wallet).years['115'].silver,6);
  assert.equal(db.lookup(wallet).years['115'].bronze,62);
  await updateJg82Correction(db,toggle(true),student,fields);
  assert.equal(db.lookup(wallet).years['115'].silver,5);
  assert.equal(db.lookup(wallet).years['115'].bronze,12);
  assert.equal(db.lookup(settlement).silverRewardClaimed['1'],undefined);
});

test('archiving without reward does not withdraw coins already earned on another day', async () => {
  const db = fakeStore({
    [task]:{assignmentDate:date,submissionStatus:{1:true}},
    'students/1':{},
    [wallet]:{years:{115:{silver:8}}},
  });
  await updateJg82Correction(db,{action:'settle',date,issueRewards:false,expectedWinners:['1']},teacher,fields);
  await updateJg82Correction(db,toggle(true),student,fields);
  assert.equal(db.lookup(wallet).years['115'].silver,8);
  assert.equal(db.lookup(settlement).silverRewardUnissued['1'],undefined);
});

test('teacher batch preserves historical wallet data and does not repeat awards', async () => {
  const db = fakeStore({
    [task]:{assignmentDate:date,submissionStatus:{1:false}},
    'assignments/b':{assignmentDate:'2025-12-14',submissionStatus:{1:false}},
    'assignments/c':{assignmentDate:date,submissionStatus:{1:false},makeupClaimed:{1:true}},
    [wallet]:{gold:4,silver:7,bronze:8,claimedSemesters:{S1:true},years:{115:{gold:2,bronze:10}}},
  });
  const request = {action:'teacherBatch',studentId:'1',assignmentIds:['a','b','c']};
  assert.equal((await updateJg82Correction(db,request,student,fields)).status,403);
  const results = await Promise.all([
    updateJg82Correction(db,request,teacher,fields),
    updateJg82Correction(db,request,teacher,fields),
  ]);
  assert.deepEqual(results.map(row=>row.status),[200,409]);
  assert.equal(results[0].grantedBronze,20);
  const {updatedAt,...historical} = db.lookup(wallet).years['114'];
  assert.deepEqual(historical,{gold:4,silver:7,bronze:18,claimedSemesters:{S1:true}});
  assert.deepEqual(db.lookup(wallet).years['115'],{gold:2,bronze:20,updatedAt});
  assert.equal(db.lookup('assignments/c').submissionStatus['1'],'late');
});

test('a reversal with insufficient coins leaves assignment, claim, and wallet intact', async () => {
  const db = fakeStore({
    [task]:{assignmentDate:date,submissionStatus:{1:true}},
    [settlement]:{isSettled:true,silverRewardClaimed:{1:true}},
    [wallet]:{years:{115:{silver:1}}},
  });
  assert.deepEqual(await updateJg82Correction(db,toggle(true),student,fields),
    {status:409,conflicts:['insufficientCoins']});
  assert.equal(db.lookup(task).submissionStatus['1'],true);
  assert.equal(db.lookup(wallet).years['115'].silver,1);
  assert.equal(db.lookup(settlement).silverRewardClaimed['1'],true);
});

const timedSettings = 'settings/jg82-homework-deadline';
const timedDb = (settled = false) => fakeStore({
  [timedSettings]:{starts:{1:date},time:'08:00',ids:['1']},
  [task]:{assignmentDate:date,submissionStatus:{1:false,2:false}},
  [settlement]:{isSettled:settled},
  [wallet]:{years:{115:{gold:4,silver:2,bronze:5}}},
  'students/1':{},'students/2':{},
});
const at = time => ({...fields, now:()=>new Date(date+'T'+time+'+08:00')});
for (const settled of [true,false]) {
  for (const actor of [teacher,student]) {
    test('deadline '+actor.role+' settled='+settled+' includes full minute and excludes other seats', async ()=>{
      const db = timedDb(settled);
      const request = {...toggle(false),expectedSettled:settled};
      const result = await updateJg82Correction(db,request,actor,at('08:00:59'));
      assert.equal(result.nextStatus,true);
      assert.equal(db.lookup(wallet).years[115].bronze,5);
      const award = await updateJg82Correction(db,{action:'settle',date,issueRewards:true,expectedWinners:['1']},teacher,fields);
      assert.deepEqual(award.awardedStudentIds,['1']);
      const regular = await updateJg82Correction(db,{...toggle(false),studentId:'2'},other,at('07:59:00'));
      assert.equal(regular.nextStatus,true);
      assert.equal(db.lookup(task).deadlineMissed?.[2],undefined);
    });
    test('same-day completion after the target stays green for '+actor.role+' settled='+settled,async ()=>{
      const db = timedDb(settled);
      const submit = status => updateJg82Correction(db,{...toggle(status),expectedSettled:settled},actor,at('08:01:00'));
      const responses = await Promise.all([submit(false),submit(false)]);
      assert.deepEqual(responses.map(r=>r.status),[200,409]);
      assert.equal(responses[0].nextStatus,true);
      assert.equal(db.lookup(task).deadlineMissed[1],true);
      assert.equal(db.lookup(wallet).years[115].bronze,5);
      assert.equal((await submit(true)).nextStatus,false);
      assert.equal(db.lookup(task).deadlineMissed[1],undefined);
      await submit(false);
      const settle = {action:'settle',date,issueRewards:true,expectedWinners:['1']};
      assert.deepEqual((await updateJg82Correction(db,settle,teacher,fields)).awardedStudentIds,['1']);
    });
  }
}

test('teacher batch uses green and circled green today, and yellow after Taipei midnight', async ()=>{
  for (const [now, expected, marked, bronze] of [
    [at('07:59:59'),true,false,0],
    [at('08:01:00'),true,true,0],
    [fields,'late',false,20],
  ]) {
    const db = fakeStore({
      [timedSettings]:{starts:{1:date},time:'08:00',ids:['1']},
      [task]:{assignmentDate:date,submissionStatus:{1:false}},
      'assignments/b':{assignmentDate:date,submissionStatus:{1:false}},
      'students/1':{},
    });
    const input={action:'teacherBatch',studentId:'1',assignmentIds:['a','b']};
    assert.equal((await updateJg82Correction(db,input,teacher,now)).grantedBronze,bronze);
    assert.equal(db.lookup(task).submissionStatus[1],expected);
    assert.equal(db.lookup(task).deadlineMissed?.[1] === true,marked);
    assert.equal((await updateJg82Correction(db,input,teacher,now)).status,409);
    assert.equal(db.lookup(wallet)?.years[115].bronze??0,bronze);
  }
});

test('Taipei midnight changes the color for a new completion only', async ()=>{
  const {completion} = await import('../lib/jg82-deadline.js');
  const rule = {ids:['1'],starts:{1:date},time:'08:00'};
  const nextDay = new Date('2026-12-15T00:00:00+08:00');
  assert.equal(completion(rule,date,'1',nextDay),'late');
  assert.equal(completion(rule,'2026-12-15','1',nextDay),true);
  assert.equal(completion(rule,'2026-12-16','1',nextDay),false);
  assert.equal(completion(rule,date,'1',new Date('2026-12-14T23:59:59+08:00')),'overTarget');
  const db = timedDb();
  await updateJg82Correction(db,{...toggle(false),expectedSettled:false},student,at('23:59:59'));
  const tomorrow = {...fields,now:()=>nextDay};
  const otherCompletes = await updateJg82Correction(db,{...toggle(false),studentId:'2',expectedSettled:false},other,tomorrow);
  assert.equal(otherCompletes.nextStatus,'late');
  assert.equal(db.lookup(task).submissionStatus[1],true);
  assert.equal(db.lookup(task).deadlineMissed[1],true);
});

test('clearing deadline settings retains the recorded circled green', async ()=>{
  const db = fakeStore({
    [task]:{assignmentDate:date,submissionStatus:{1:true},deadlineMissed:{1:true}},
    'students/1':{},
  });
  const settle = {action:'settle',date,issueRewards:true,expectedWinners:['1']};
  assert.deepEqual((await updateJg82Correction(db,settle,teacher,fields)).awardedStudentIds,['1']);
  assert.equal(db.lookup(task).deadlineMissed[1],true);
});

test('one circled green reduces only the daily bronze bonus; yellow or red prevents this reward', async () => {
  const db = fakeStore({
    [task]:{assignmentDate:date,submissionStatus:{1:true,2:true,3:true,4:true}},
    'assignments/b':{assignmentDate:date,submissionStatus:{1:true,2:true,3:'late',4:false},deadlineMissed:{2:true}},
    'students/1':{},'students/2':{},'students/3':{},'students/4':{},
  });
  const request = {action:'settle',date,issueRewards:true,expectedWinners:['1','2']};
  const ordinary = {silver:1,bronze:50};
  const circled = {silver:1,bronze:0};
  assert.deepEqual(await updateJg82Correction(db,{...request,expectedRewards:{1:ordinary,2:ordinary}},teacher,fields),
    {status:409,conflicts:['rewardAmounts']});
  assert.deepEqual((await updateJg82Correction(db,{...request,expectedRewards:{1:ordinary,2:circled}},teacher,fields)).awardedRewards,
    {1:ordinary,2:circled});
  assert.equal(db.lookup('student_bank/2').years[115].silver,1);
  assert.equal(db.lookup('student_bank/2').years[115].bronze,undefined);
  assert.equal(db.lookup('student_bank/3'),undefined);
  assert.equal(db.lookup('student_bank/4'),undefined);
});

test('old claims without recorded reward amounts still reverse the original two silver', async () => {
  const db = fakeStore({
    [task]:{assignmentDate:date,submissionStatus:{1:true}},
    [settlement]:{isSettled:true,silverRewardClaimed:{1:true}},
    [wallet]:{years:{115:{silver:3,bronze:60}}},
  });
  assert.equal((await updateJg82Correction(db,toggle(true),teacher,fields)).status,200);
  assert.equal(db.lookup(wallet).years[115].silver,1);
  assert.equal(db.lookup(wallet).years[115].bronze,60);
});

test('a reversal never partially withdraws an issued daily reward', async () => {
  const db = fakeStore({
    [task]:{assignmentDate:date,submissionStatus:{1:true}},
    [settlement]:{isSettled:true,silverRewardClaimed:{1:true},homeworkRewards:{1:{silver:1,bronze:50}}},
    [wallet]:{years:{115:{silver:1,bronze:49}}},
  });
  assert.deepEqual(await updateJg82Correction(db,toggle(true),teacher,fields),
    {status:409,conflicts:['insufficientCoins']});
  assert.equal(db.lookup(task).submissionStatus[1],true);
  assert.equal(db.lookup(wallet).years[115].silver,1);
  assert.equal(db.lookup(wallet).years[115].bronze,49);
});

test('today override replaces roster and cutoff for only the selected tasks, then expires', async () => {
  const {completion} = await import('../lib/jg82-deadline.js');
  const base={ids:['1'],time:'14:00',starts:{1:date},temporary:{date,ids:['2'],time:'13:00',scope:'selected',assignmentIds:['a']}};
  const time=new Date(date+'T05:30:00Z');
  assert.equal(completion(base,date,'1',time,'a'),true);
  assert.equal(completion(base,date,'2',time,'a'),'overTarget');
  assert.equal(completion(base,date,'2',time,'b'),true);
  assert.equal(completion(base,date,'1',new Date(date+'T06:01:00Z'),'b'),'overTarget');
  assert.equal(completion(base,'2026-12-15','1',new Date('2026-12-15T06:01:00Z'),'a'),'overTarget');
  assert.equal(completion(base,'2026-12-15','2',new Date('2026-12-15T06:01:00Z'),'a'),true);
  assert.equal(completion(base,date,'2',new Date(date+'T05:00:59Z'),'a'),true);
  assert.equal(completion({...base,temporary:{...base.temporary,ids:[],scope:'all'}},date,'1',new Date(date+'T07:00:00Z'),'new'),true);
});
test('teacher bulk includes chosen seats, preserves existing green, and waiver only changes the circle', async () => {
  const db=fakeStore({
    [task]:{assignmentDate:date,submissionStatus:{1:false,2:true},deadlineMissed:{}},
    'assignments/b':{assignmentDate:date,submissionStatus:{1:true,2:false}},
    'students/1':{},'students/2':{},
    'settings/jg82-homework-deadline':{ids:['1','2'],starts:{1:date,2:date},time:'14:00'},
  });
  const at={...fields,now:()=>new Date(date+'T06:01:00Z')};
  const bulk={action:'setAll',date,target:true,assignmentIds:['a','b'],studentIds:['1','2']};
  assert.equal((await updateJg82Correction(db,bulk,student,at)).status,403);
  assert.equal((await updateJg82Correction(db,bulk,teacher,at)).status,200);
  assert.equal(db.lookup(task).deadlineMissed['1'],true);
  assert.equal(db.lookup(task).deadlineMissed['2'],undefined);
  assert.equal(db.lookup('assignments/b').deadlineMissed['2'],true);
  const waive={action:'excuseOverTarget',date,assignmentId:'a',studentId:'1'};
  assert.equal((await updateJg82Correction(db,waive,student,at)).status,403);
  assert.equal((await updateJg82Correction(db,waive,teacher,fields)).status,409);
  assert.equal((await updateJg82Correction(db,waive,teacher,at)).status,200);
  assert.equal(db.lookup(task).submissionStatus['1'],true);
  assert.equal(db.lookup(task).deadlineMissed['1'],undefined);
  assert.equal((await updateJg82Correction(db,{...bulk,target:false},teacher,at)).status,200);
  assert.deepEqual(db.lookup(task).submissionStatus,{1:false,2:false});
  assert.equal(db.lookup('assignments/b').deadlineMissed['2'],undefined);
});

test('matrix numeric input, legacy conversion, individual restore, whole row and next-day expiry', async()=>{
  const {parseDeadlineInput,matrixTemporary,changeDeadlineMatrix,effectiveDeadline,completion,unlimitedDeadline}=await import('../lib/jg82-deadline.js');
  assert.equal(parseDeadlineInput('８３０'),'08:30');
  assert.equal(parseDeadlineInput('12：30'),'12:30');
  assert.equal(parseDeadlineInput('0'),unlimitedDeadline);
  assert.equal(parseDeadlineInput('0',false),undefined);
  assert.equal(parseDeadlineInput('2460'),undefined);
  assert.equal(parseDeadlineInput('090'),undefined);
  assert.equal(parseDeadlineInput(''),'');
  const date='2026-12-22';
  const old={ids:['1'],time:'11:21',starts:{1:date},temporary:{date,ids:['2'],time:'12:00',scope:'all',assignmentIds:[]}};
  let matrix=matrixTemporary(old,date,['1','2','3']);
  const rule=()=>({...old,temporary:matrix});
  assert.equal(effectiveDeadline(rule(),date,'1','new'),null);
  assert.equal(effectiveDeadline(rule(),date,'2','new'),'12:00');
  matrix=changeDeadlineMatrix(matrix,['1'],['a'],'10:30');
  assert.equal(effectiveDeadline(rule(),date,'1','a'),'10:30');
  matrix=changeDeadlineMatrix(matrix,['1'],['a'],'');
  assert.equal(effectiveDeadline(rule(),date,'1','a'),'11:21');
  matrix=changeDeadlineMatrix(matrix,['1','2'],['b'],unlimitedDeadline);
  assert.equal(effectiveDeadline(rule(),date,'2','b'),null);
  matrix=changeDeadlineMatrix(matrix,['2'],[],'13:15',true);
  assert.equal(effectiveDeadline(rule(),date,'2','b'),'13:15');
  assert.equal(effectiveDeadline(rule(),date,'2','added-later'),'13:15');
  matrix=changeDeadlineMatrix(matrix,['2'],[],'',true);
  assert.equal(effectiveDeadline(rule(),date,'2','b'),null);
  assert.equal(effectiveDeadline(rule(),'2026-12-23','1','b'),'11:21');
  assert.equal(completion(rule(),date,'1',new Date('2026-12-22T04:00:00Z'),'a'),'overTarget');
  assert.equal(completion(rule(),date,'1',new Date('2026-12-22T04:00:00Z'),'b'),true);
});

const pastCycle = (expectedStatus,expectedDeadlineMissed=false,expectedSettled=true,overrides={})=>({
  action:'teacherCyclePast',assignmentId:'a',studentId:'1',date,expectedStatus,expectedDeadlineMissed,expectedSettled,...overrides,
});
const historicalWallet={years:{115:{gold:3,silver:5,bronze:100,claimedSemesters:{S1:true}}}};
test('historical teacher cycles red, yellow, normal green, circled green, red with no duplicate makeup coins',async()=>{
  const db=fakeStore({[task]:{assignmentDate:date,submissionStatus:{1:false,2:false}},
    [wallet]:historicalWallet,[settlement]:{isSettled:true}});
  assert.equal((await updateJg82Correction(db,pastCycle(false),student,fields)).status,403);
  let result=await updateJg82Correction(db,pastCycle(false),teacher,fields);
  assert.equal(result.nextStatus,'late');assert.equal(result.reward,null);
  assert.equal(db.lookup(wallet).years['115'].bronze,110);
  assert.equal((await updateJg82Correction(db,pastCycle(false),teacher,fields)).status,409);
  result=await updateJg82Correction(db,pastCycle('late'),teacher,fields);
  assert.equal(result.nextStatus,true);assert.equal(result.deadlineMissed,false);
  assert.equal(db.lookup(wallet).years['115'].bronze,100);
  assert.equal(db.lookup(task).makeupClaimed['1'],undefined);
  assert.equal(db.lookup(task).lateCompletedDate['1'],undefined);
  assert.equal(db.lookup(task).submissionStatus['2'],false);
  result=await updateJg82Correction(db,pastCycle(true),teacher,fields);
  assert.equal(result.deadlineMissed,true);
  assert.equal((await updateJg82Correction(db,pastCycle(true),teacher,fields)).status,409);
  result=await updateJg82Correction(db,pastCycle(true,true),teacher,fields);
  assert.equal(result.nextStatus,false);
  assert.equal(db.lookup(wallet).years['115'].bronze,100);
  assert.equal(db.lookup(wallet).years['115'].silver,5);
});

test('historical original circled state persists through all four positions and students cannot select green',async()=>{
  const db=fakeStore({[task]:{assignmentDate:date,submissionStatus:{1:true},deadlineMissed:{1:true}},[wallet]:historicalWallet});
  for(const [current,marker,next,missed] of [[true,true,true,false],[true,false,false,false],[false,false,'late',false],['late',false,true,true]]){
    const r=await updateJg82Correction(db,pastCycle(current,marker,false),teacher,fields);
    assert.equal(r.nextStatus,next);assert.equal(r.deadlineMissed,missed);
  }
  assert.equal(db.lookup(task).historicalTargetEvidence['1'],'overTarget');
  assert.equal((await updateJg82Correction(db,{...toggle(true),expectedSettled:false},student,fields)).nextStatus,false);
  assert.equal((await updateJg82Correction(db,{...toggle(false),expectedSettled:false},student,fields)).nextStatus,'late');
  assert.equal((await updateJg82Correction(db,{...toggle('late'),expectedSettled:false},student,fields)).nextStatus,false);
});
test('historical datetime uses retained dated override, never guesses from changed routine',async()=>{

  const base={assignmentDate:date,submissionStatus:{1:'late'},completedAt:{1:'2026-12-14T12:01:00+08:00'}};
  const db=fakeStore({[task]:base,[timedSettings]:{time:'08:00',ids:['1'],starts:{1:date},temporary:{date,mode:'matrix',cells:{a:{1:'12:00'}}}}});
  const result=await updateJg82Correction(db,pastCycle('late',false,false),teacher,fields);
  assert.equal(result.deadlineMissed,true);
  const noEvidence=fakeStore({[task]:base,[timedSettings]:{time:'08:00',ids:['1'],starts:{1:date}}});
  const noResult=await updateJg82Correction(noEvidence,pastCycle('late',false,false),teacher,fields);
  assert.equal(noResult.deadlineMissed,false);
  assert.equal(noEvidence.lookup(task).historicalTargetEvidence['1'],'unknown');
});
test('existing paid daily reward reconciles ring and normal with correct amount, revokes on incomplete',async()=>{
  const db=fakeStore({[task]:{assignmentDate:date,submissionStatus:{1:true},deadlineMissed:{1:true}},
    [settlement]:{isSettled:true,silverRewardClaimed:{1:true},homeworkRewards:{1:{silver:1,bronze:0}}},
    [wallet]:historicalWallet});
  await updateJg82Correction(db,pastCycle(true,true),teacher,fields);
  assert.equal(db.lookup(wallet).years['115'].bronze,150);
  assert.deepEqual(db.lookup(settlement).homeworkRewards['1'],{silver:1,bronze:50});
  await updateJg82Correction(db,pastCycle(true,false),teacher,fields);
  assert.equal(db.lookup(wallet).years['115'].bronze,100);
  assert.equal(db.lookup(wallet).years['115'].silver,4);
  assert.equal(db.lookup(settlement).silverRewardClaimed['1'],undefined);
});
test('normal to circle uses all tasks and withdraws only daily bronze bonus once',async()=>{
 const db=fakeStore({[task]:{assignmentDate:date,submissionStatus:{1:true}},
   'assignments/b':{assignmentDate:date,submissionStatus:{1:true},deadlineMissed:{1:true}},
   [settlement]:{isSettled:true,silverRewardClaimed:{1:true},homeworkRewards:{1:{silver:1,bronze:0}}},
   [wallet]:historicalWallet});
 await updateJg82Correction(db,pastCycle(true),teacher,fields);
 assert.equal(db.lookup(wallet).years['115'].bronze,100);
 assert.equal(db.lookup(task).deadlineMissed['1'],true);
 const db2=fakeStore({[task]:{assignmentDate:date,submissionStatus:{1:true}},
   [settlement]:{isSettled:true,silverRewardClaimed:{1:true},homeworkRewards:{1:{silver:1,bronze:50}}},
   [wallet]:historicalWallet});
 await updateJg82Correction(db2,pastCycle(true),teacher,fields);
 assert.equal(db2.lookup(wallet).years['115'].bronze,50);
 assert.deepEqual(db2.lookup(settlement).homeworkRewards['1'],{silver:1,bronze:0});
});
test('suppressed reward remains suppressed and corrections cannot affect future or same-day',async()=>{
 const db=fakeStore({[task]:{assignmentDate:date,submissionStatus:{1:true}},
  [settlement]:{isSettled:true,silverRewardClaimed:{1:true},silverRewardUnissued:{1:true}},[wallet]:historicalWallet});
 const r=await updateJg82Correction(db,pastCycle(true),teacher,fields);
 assert.equal(r.deadlineMissed,true);assert.equal(db.lookup(settlement).silverRewardUnissued['1'],true);
 assert.equal(db.lookup(wallet).years['115'].bronze,100);
 assert.equal((await updateJg82Correction(db,pastCycle(true,true,true,{date:'2026-12-15'}),teacher,fields)).status,409);
});
test('insufficient coin balance fails atomically; stale duplicate circle requests fail',async()=>{
 const db=fakeStore({[task]:{assignmentDate:date,submissionStatus:{1:'late'},makeupClaimed:{1:true}},
   [settlement]:{isSettled:true},[wallet]:{years:{115:{bronze:3}}}});
 const original=db.lookup(task);
 assert.equal((await updateJg82Correction(db,pastCycle('late'),teacher,fields)).status,409);
 assert.deepEqual(db.lookup(task),original);assert.equal(db.lookup(wallet).years['115'].bronze,3);
});
test('past teacher can reverse an issued day then restore once without duplicate daily or makeup rewards',async()=>{
 const db=fakeStore({[task]:{assignmentDate:date,submissionStatus:{1:true},deadlineMissed:{1:true}},
   [settlement]:{isSettled:true,silverRewardClaimed:{1:true},homeworkRewards:{1:{silver:1,bronze:0}}},
   [wallet]:historicalWallet});
 await updateJg82Correction(db,pastCycle(true,true),teacher,fields); // circle -> normal
 await updateJg82Correction(db,pastCycle(true),teacher,fields); // normal -> red
 assert.equal(db.lookup(wallet).years['115'].silver,4);
 assert.equal(db.lookup(settlement).historicalRewardRecheck['1'],true);
 await updateJg82Correction(db,pastCycle(false),teacher,fields); // red -> late
 assert.equal(db.lookup(wallet).years['115'].bronze,110);
 await updateJg82Correction(db,pastCycle('late'),teacher,fields); // late -> circle
 assert.equal(db.lookup(wallet).years['115'].silver,5);
 assert.equal(db.lookup(wallet).years['115'].bronze,100);
 assert.equal(db.lookup(settlement).historicalRewardRecheck['1'],undefined);
 assert.deepEqual(db.lookup(settlement).homeworkRewards['1'],{silver:1,bronze:0});
 assert.equal((await updateJg82Correction(db,pastCycle('late'),teacher,fields)).status,409);
 assert.equal(db.lookup(wallet).years['115'].silver,5);
});
test('explicit archive clears restoration eligibility and never issues a new reward',async()=>{
  const db=fakeStore({[task]:{assignmentDate:date,submissionStatus:{1:true}},
   'students/1':{},[wallet]:historicalWallet,[settlement]:{isSettled:true,historicalRewardRecheck:{1:true}}});
  const result=await updateJg82Correction(db,{action:'settle',date,issueRewards:false,expectedWinners:['1']},teacher,fields);
  assert.equal(result.status,200);
  assert.equal(db.lookup(settlement).historicalRewardRecheck['1'],undefined);
  assert.equal(db.lookup(settlement).silverRewardUnissued['1'],true);
  assert.equal(db.lookup(wallet).years['115'].silver,5);
});
test('historical teacher cycle isolates academic year and gold award remains once per semester',async()=>{
 const oldDate='2025-12-14',oldSettlement='daily_settlements/'+oldDate;
 const db=fakeStore({[task]:{assignmentDate:oldDate,submissionStatus:{1:false}},
   [oldSettlement]:{isSettled:true},[wallet]:{years:{114:{gold:0,silver:0,bronze:0},115:{gold:3,silver:8,bronze:50}}}});
 const req=(expectedStatus,marker=false)=>pastCycle(expectedStatus,marker,true,{date:oldDate});
 await updateJg82Correction(db,req(false),teacher,fields);
 await updateJg82Correction(db,req('late'),teacher,fields);
 await updateJg82Correction(db,req(true),teacher,fields);
 await updateJg82Correction(db,req(true,true),teacher,fields);
 await updateJg82Correction(db,req(false),teacher,fields);
 assert.equal(db.lookup(wallet).years['114'].gold,3);
 assert.equal(db.lookup(wallet).years['114'].bronze,10);
 assert.deepEqual(db.lookup(wallet).years['115'],{gold:3,silver:8,bronze:50});
});

const todayCycle=(expectedStatus,expectedDeadlineMissed=false,expectedSettled=true)=>({
  action:'teacherCycleToday',assignmentId:'a',studentId:'1',date,expectedStatus,expectedDeadlineMissed,expectedSettled,
});
for(const settled of [true,false]) for(const [time,firstMissed] of [['07:59:00',false],['08:01:00',true]]){
 test('teacher today three-state cycle settled='+settled+' time='+time,async()=>{
  const db=timedDb(settled);
  const run=(state,ring)=>updateJg82Correction(db,todayCycle(state,ring,settled),teacher,at(time));
  assert.equal((await updateJg82Correction(db,todayCycle(false,false,settled),student,at(time))).status,403);
  const first=await run(false,false);
  assert.equal(first.nextStatus,true);assert.equal(first.deadlineMissed,firstMissed);
  const second=await run(true,firstMissed);
  assert.equal(second.nextStatus,true);assert.equal(second.deadlineMissed,!firstMissed);
  assert.equal((await run(true,firstMissed)).status,409);
  const third=await run(true,!firstMissed);
  assert.equal(third.nextStatus,false);assert.equal(third.deadlineMissed,false);
  assert.equal(db.lookup(task).teacherTodayCycleFirst['1'],undefined);
  assert.equal(db.lookup(wallet).years['115'].bronze,5);
  assert.equal(db.lookup(task).submissionStatus['2'],false);
 });
}
test('already settled circled check with revoked legacy claim can be corrected directly to normal then published once',async()=>{
  const db=fakeStore({[task]:{assignmentDate:date,submissionStatus:{1:true},deadlineMissed:{1:true}},
    [settlement]:{isSettled:true},[wallet]:{years:{115:{silver:4,bronze:100}}},'students/1':{}});
  const result=await updateJg82Correction(db,todayCycle(true,true),teacher,at('18:00:00'));
  assert.equal(result.nextStatus,true);assert.equal(result.deadlineMissed,false);
  assert.deepEqual(db.lookup(wallet).years['115'],{silver:4,bronze:100});
  const request={action:'settle',date,issueRewards:true,expectedWinners:['1'],expectedRewards:{1:{silver:1,bronze:50}}};
  assert.equal((await updateJg82Correction(db,request,teacher,at('18:00:00'))).status,200);
  assert.equal(db.lookup(wallet).years['115'].silver,5);
  assert.equal(db.lookup(wallet).years['115'].bronze,150);
  assert.equal((await updateJg82Correction(db,request,teacher,at('18:00:00'))).status,409);
});
test('paid same-day teacher edits recalculate and restore only previously issued reward',async()=>{
 const db=fakeStore({[task]:{assignmentDate:date,submissionStatus:{1:true}},[settlement]:{isSettled:true,
    silverRewardClaimed:{1:true},homeworkRewards:{1:{silver:1,bronze:50}}},
    [timedSettings]:{starts:{1:date},time:'08:00',ids:['1']},[wallet]:historicalWallet});
 const run=(s,ring)=>updateJg82Correction(db,todayCycle(s,ring),teacher,at('18:00:00'));
 await run(true,false);
 assert.equal(db.lookup(wallet).years['115'].silver,5);assert.equal(db.lookup(wallet).years['115'].bronze,50);
 await run(true,true);
 assert.equal(db.lookup(wallet).years['115'].silver,4);
 assert.equal(db.lookup(settlement).historicalRewardRecheck['1'],true);
 await run(false,false); // now overdue, restore reduced reward
 assert.equal(db.lookup(wallet).years['115'].silver,5);assert.equal(db.lookup(wallet).years['115'].bronze,50);
 await run(true,true); // direct circle -> green
 assert.equal(db.lookup(wallet).years['115'].silver,5);assert.equal(db.lookup(wallet).years['115'].bronze,100);
 assert.deepEqual(db.lookup(settlement).homeworkRewards['1'],{silver:1,bronze:50});
 assert.equal(db.lookup(settlement).historicalRewardRecheck['1'],undefined);
});
test('same-day teacher action cannot modify a past date, and student toggles retain original deadline-based behavior',async()=>{
 const db=timedDb(true);
 assert.equal((await updateJg82Correction(db,todayCycle(false),teacher,fields)).status,409);
 await updateJg82Correction(db,todayCycle(false),teacher,at('07:59:00'));
 assert.equal(db.lookup(task).teacherTodayCycleFirst['1'],'onTime');
 await updateJg82Correction(db,toggle(true),student,at('08:01:00'));
 assert.equal(db.lookup(task).submissionStatus['1'],false);
 assert.equal(db.lookup(task).teacherTodayCycleFirst['1'],undefined);
 await updateJg82Correction(db,toggle(false),student,at('08:01:00'));
 assert.equal(db.lookup(task).deadlineMissed['1'],true);
});

const attemptA='10000000-0000-4000-8000-000000000001';
const attemptB='10000000-0000-4000-8000-000000000002';
const challenge=(status=false,assignmentId='a',gameAttemptId=attemptA)=>({
  ...toggle(status),assignmentId,expectedSettled:false,gameAttemptId,
});
const finishChallenge=(outcome,attemptId=attemptA,studentId='1')=>({
  action:'finishGameReward',date,studentId,attemptId,outcome,
});
const gameConfig=(kind='coin',time='08:00')=>({gameReward:{kind,time}});
const gameWallet={years:{114:{gold:8,bronze:15},115:{gold:2,silver:3,bronze:5}}};
const gameDb=(additional={},gameRule=gameConfig(),options)=>fakeStore({
  [timedSettings]:gameRule,
  [task]:{assignmentDate:date,submissionStatus:{1:false}},
  'assignments/b':{assignmentDate:date,submissionStatus:{1:true}},
  [wallet]:gameWallet,'students/1':{},
  ...additional,
},options);

test('one simultaneous final ordinary completion reserves once, coin success grants 30 exactly once, regular reward still settles independently',async()=>{
  const db=gameDb({'assignments/b':{assignmentDate:date,submissionStatus:{1:false}}});
  const [first,last]=await Promise.all([
    updateJg82Correction(db,challenge(false,'a',attemptA),student,at('08:00:59')),
    updateJg82Correction(db,challenge(false,'b',attemptB),student,at('08:00:59')),
  ]);
  assert.equal(first.status,200);
  assert.equal(first.gameReward,undefined);
  assert.equal(last.status,200);
  assert.equal(last.gameReward.state,'reserved');
  assert.equal(last.gameReward.attemptId,attemptB);
  assert.equal(db.lookup(wallet).gameRewards[date].attemptId,attemptB);
  assert.equal(db.lookup(settlement),undefined);
  assert.equal(db.documentReadCount(wallet),1);
  assert.equal(db.documentWriteCount(wallet),1);
  assert.deepEqual(db.lookup(wallet).years,gameWallet.years);
  const queryCount=db.queryCount();
  const outputs=await Promise.all([
    updateJg82Correction(db,finishChallenge({coinsCollected:6},attemptB),student,at('08:01:01')),
    updateJg82Correction(db,finishChallenge({coinsCollected:0},attemptB),student,at('08:01:02')),
  ]);
  assert.deepEqual(outputs[0],outputs[1]);
  assert.equal(outputs[0].gameReward.state,'settled');
  assert.equal(outputs[0].gameReward.bronze,30);
  assert.equal(outputs[0].gameReward.passed,true);
  assert.equal(db.queryCount(),queryCount,'no assignment query while finishing');
  assert.equal(db.documentReadCount(wallet),3,'each finish reads wallet only once');
  assert.equal(db.documentWriteCount(wallet),2,'only the first finish writes the wallet');
  assert.equal(db.lookup(wallet).years[115].bronze,35);
  assert.equal(db.lookup(wallet).years[115].silver,3);
  assert.deepEqual(db.lookup(wallet).years[114],gameWallet.years[114]);
  const award=await updateJg82Correction(db,{action:'settle',date,expectedWinners:['1'],issueRewards:true},teacher,at('09:00:00'));
  assert.deepEqual(award.awardedRewards,{'1':{silver:1,bronze:50}});
  assert.equal(db.lookup(wallet).years[115].bronze,85);
  assert.equal(db.lookup(wallet).years[115].silver,4);
  assert.deepEqual(db.lookup(wallet).gameRewards[date],outputs[0].gameReward);
});

test('game failure consumes the only attempt, later corrections do not reserve or promote a failure',async()=>{
  const db=gameDb();
  assert.equal((await updateJg82Correction(db,challenge(),student,at('07:00:00'))).gameReward.state,'reserved');
  const failed=await updateJg82Correction(db,finishChallenge({coinsCollected:5}),student,at('07:00:05'));
  assert.equal(failed.gameReward.passed,false);
  assert.equal(failed.gameReward.bronze,0);
  assert.deepEqual(await updateJg82Correction(db,finishChallenge({coinsCollected:6}),student,at('07:00:10')),failed);
  const queries=db.queryCount();
  assert.equal((await updateJg82Correction(db,challenge(true,'a',attemptB),student,at('07:00:12'))).gameReward,undefined);
  assert.equal((await updateJg82Correction(db,challenge(false,'a',attemptB),student,at('07:00:13'))).gameReward,undefined);
  assert.equal(db.queryCount(),queries+1,'a stale positive client hint still needs proof of actual tasks before wallet receipt check');
  assert.deepEqual(db.lookup(wallet).years,gameWallet.years);
});

test('teacher can reserve on a same-day transition from circle to ordinary, and brick must hit and reach goal',async()=>{
  for (const [outcome,passed] of [
    [{hit:true,timedOut:false,flagBonus:0},true],
    [{hit:true,timedOut:true,flagBonus:0},false],
    [{hit:false,timedOut:false,flagBonus:2},false],
  ]) {
    const db=gameDb({
      [timedSettings]:{...gameConfig('brick'),time:'07:00',ids:['1'],starts:{1:date}},
    });
    const first=await updateJg82Correction(db,{...todayCycle(false,false,false),gameAttemptId:attemptA},teacher,at('07:30:00'));
    assert.equal(first.deadlineMissed,true);
    assert.equal(first.gameReward,undefined);
    assert.equal(db.queryCount(),0);
    const ordinary=await updateJg82Correction(db,{...todayCycle(true,true,false),gameAttemptId:attemptA},teacher,at('07:30:01'));
    assert.equal(ordinary.deadlineMissed,false);
    assert.equal(ordinary.gameReward.kind,'brick');
    assert.equal(db.queryCount(),1);
    const result=await updateJg82Correction(db,finishChallenge(outcome),teacher,at('07:30:08'));
    assert.equal(result.gameReward.passed,passed);
    assert.equal(db.lookup(wallet).years[115].bronze,passed?35:5);
  }
});

test('only the exact authenticated owner or teacher may settle; invalid outcomes do not consume active receipt',async()=>{
  const db=gameDb();
  await updateJg82Correction(db,challenge(),student,at('07:00:00'));
  assert.equal((await updateJg82Correction(db,finishChallenge({coinsCollected:6}),other,at('07:00:01'))).status,403);
  assert.equal((await updateJg82Correction(db,finishChallenge({coinsCollected:6}),null,at('07:00:01'))).status,401);
  assert.equal((await updateJg82Correction(db,finishChallenge({coinsCollected:6},attemptB),student,at('07:00:01'))).status,409);
  for(const outcome of [{coinsCollected:7},{coinsCollected:'6'},{coinsCollected:5.5},null]){
    assert.equal((await updateJg82Correction(db,finishChallenge(outcome),student,at('07:00:02'))).status,400);
  }
  assert.equal(db.lookup(wallet).gameRewards[date].state,'reserved');
  const valid=await updateJg82Correction(db,finishChallenge({coinsCollected:6}),student,at('07:00:05'));
  assert.equal(valid.gameReward.bronze,30);
});

test('abandoned, timed-out or previous-day reserved game never pays and cannot be replayed',async()=>{
  for(const finishTime of [at('07:05:01'),fields]) {
    const db=gameDb();
    await updateJg82Correction(db,challenge(),student,at('07:00:00'));
    const expired=await updateJg82Correction(db,finishChallenge({coinsCollected:6}),student,finishTime);
    assert.equal(expired.gameReward.state,'settled');
    assert.equal(expired.gameReward.reason,'expired');
    assert.equal(expired.gameReward.bronze,0);
    assert.deepEqual(await updateJg82Correction(db,finishChallenge({coinsCollected:6}),student,at('07:00:05')),expired);
    assert.deepEqual(db.lookup(wallet).years,gameWallet.years);
  }
  const abandoned=gameDb();
  await updateJg82Correction(abandoned,challenge(),student,at('07:00:00'));
  const queries=abandoned.queryCount();
  await updateJg82Correction(abandoned,challenge(true,'a',attemptB),student,at('07:01:01'));
  assert.equal((await updateJg82Correction(abandoned,challenge(false,'a',attemptB),student,at('07:01:02'))).gameReward,undefined);
  assert.equal(abandoned.queryCount(),queries+1,'a stale positive client hint cannot open a second reservation');
  assert.deepEqual(abandoned.lookup(wallet).years,gameWallet.years);
});

test('off/malformed/late/unhinted/non-green individual correction avoids extra Firestore query',async()=>{
  for (const [rule,time,id] of [
    [{},'07:59:59',attemptA],
    [gameConfig('off'),'07:59:59',attemptA],
    [gameConfig('unknown'),'07:59:59',attemptA],
    [gameConfig('coin','8:00'),'07:59:59',attemptA],
    [gameConfig(),'08:01:00',attemptA],
    [gameConfig(),'07:59:59','invalid'],
    [gameConfig(),'07:59:59',null],
    [{...gameConfig(),time:'07:00',ids:['1'],starts:{1:date}},'07:59:59',attemptA],
  ]) {
    const db=gameDb({},rule);
    const result=await updateJg82Correction(db,challenge(false,'a',id),student,at(time));
    assert.equal(result.status,200);
    assert.equal(result.gameReward,undefined);
    assert.equal(db.queryCount(),0);
    assert.equal(db.documentReadCount(wallet),0);
    assert.equal(db.documentWriteCount(wallet),0);
    assert.equal(db.lookup(settlement),undefined);
    assert.deepEqual(db.lookup(wallet).years,gameWallet.years);
  }
});

test('another red, missing, yellow or circle task prevents a reservation even if the clicked task is ordinary',async()=>{
  for(const row of [
    {submissionStatus:{1:false}},
    {submissionStatus:{}},
    {submissionStatus:{1:'late'}},
    {submissionStatus:{1:true},deadlineMissed:{1:true}},
  ]) {
    const db=gameDb({'assignments/b':{assignmentDate:date,...row}});
    const updated=await updateJg82Correction(db,challenge(),student,at('07:00:00'));
    assert.equal(updated.status,200);
    assert.equal(updated.gameReward,undefined);
    assert.equal(db.queryCount(),1);
    assert.equal(db.documentReadCount(wallet),0);
    assert.equal(db.documentWriteCount(wallet),0);
    assert.equal(db.lookup(settlement),undefined);
  }
});

test('bulk, publish and historical corrections never reserve challenge even with a UUID',async()=>{
  const db=gameDb();
  const mass={action:'setAll',date,target:true,assignmentIds:['a','b'],studentIds:['1'],gameAttemptId:attemptA};
  assert.equal((await updateJg82Correction(db,mass,teacher,at('07:00:00'))).gameReward,undefined);
  assert.equal(db.lookup(settlement),undefined);
  assert.equal((await updateJg82Correction(db,{action:'settle',date,expectedWinners:['1'],issueRewards:true,gameAttemptId:attemptA},teacher,at('07:01:00'))).gameReward,undefined);
  const past=await updateJg82Correction(db,{...pastCycle(true,false,true),gameAttemptId:attemptA},teacher,fields);
  assert.equal(past.status,200);
  assert.equal(past.gameReward,undefined);
  assert.equal(db.lookup(settlement).gameRewards,undefined);
  assert.equal(db.lookup(wallet).gameRewards,undefined);
});

test('teacher already-issued daily reward reconciliation reuses the existing assignment query for a game',async()=>{
  const db=gameDb({
    [task]:{assignmentDate:date,submissionStatus:{1:true},deadlineMissed:{1:true}},
    [settlement]:{isSettled:true,silverRewardClaimed:{1:true},homeworkRewards:{1:{silver:1,bronze:0}}},
  });
  const result=await updateJg82Correction(db,{...todayCycle(true,true),gameAttemptId:attemptA},teacher,at('07:00:00'));
  assert.equal(result.gameReward.state,'reserved');
  assert.equal(db.queryCount(),1);
  assert.equal(db.lookup(wallet).years[115].bronze,55);
  assert.equal(db.documentReadCount(wallet),1);
  assert.equal(db.documentWriteCount(wallet),1);
  await updateJg82Correction(db,finishChallenge({coinsCollected:6}),teacher,at('07:00:05'));
  assert.equal(db.lookup(wallet).years[115].bronze,85);
  assert.deepEqual(db.lookup(settlement).homeworkRewards['1'],{silver:1,bronze:50});
});

test('later unmarking withdraws only ordinary daily payout, not an already-earned challenge bonus',async()=>{
  const db=gameDb();
  await updateJg82Correction(db,challenge(),student,at('07:00:00'));
  const won=await updateJg82Correction(db,finishChallenge({coinsCollected:6}),student,at('07:00:05'));
  await updateJg82Correction(db,{action:'settle',date,expectedWinners:['1'],issueRewards:true},teacher,at('07:01:00'));
  assert.equal(db.lookup(wallet).years[115].bronze,85);
  assert.equal((await updateJg82Correction(db,toggle(true),student,at('07:01:20'))).status,200);
  assert.equal(db.lookup(wallet).years[115].bronze,35);
  assert.equal(db.lookup(wallet).years[115].silver,3);
  assert.deepEqual(db.lookup(wallet).gameRewards[date],won.gameReward);
  const again=await updateJg82Correction(db,{...challenge(),expectedSettled:true},student,at('07:01:21'));
  assert.equal(again.gameReward,undefined);
});

test('reservation expiry is capped at the same Taiwan day even within five minutes',async()=>{
  const db=gameDb({},gameConfig('coin','23:59'));
  const won=await updateJg82Correction(db,challenge(),student,at('23:59:57'));
  assert.equal(won.gameReward.state,'reserved');
  const afterMidnight={...fields,now:()=>new Date('2026-12-15T00:00:02+08:00')};
  const expired=await updateJg82Correction(db,finishChallenge({coinsCollected:6}),student,afterMidnight);
  assert.equal(expired.gameReward.reason,'expired');
  assert.equal(expired.gameReward.bronze,0);
  assert.equal(db.lookup(wallet).years[115].bronze,5);
});

test('student Firestore permissions forbid daily settlement writes, but permit game on the existing wallet and +30',async()=>{
  const previousDate='2026-12-13';
  const previousReceipt={state:'settled',passed:true,bronze:30,date:previousDate,studentId:'1',attemptId:attemptB};
  const db=gameDb({
    [wallet]:{...gameWallet,gameRewards:{[previousDate]:previousReceipt}},
  },gameConfig(),{denySettlementWrites:true});
  // The permission context denies the previous implementation's storage
  // path, independently of the authorization asserted by our API method.
  await assert.rejects(db.runTransaction(async tx=>{
    tx.set(db.doc(root+'/'+settlement),{gameRewards:{1:{state:'reserved'}}},{merge:true});
  }),err=>err.code==='permission-denied');
  const opening=await updateJg82Correction(db,challenge(),student,at('07:00:00'));
  assert.equal(opening.status,200);
  assert.equal(opening.gameReward.state,'reserved');
  assert.equal(db.documentWriteCount(settlement),0);
  assert.equal(db.documentReadCount(wallet),1);
  assert.deepEqual(db.lookup(wallet).years,gameWallet.years,'reservation alone does not mint');
  const success=await updateJg82Correction(db,finishChallenge({coinsCollected:6}),student,at('07:00:06'));
  assert.equal(success.gameReward.bronze,30);
  assert.equal(db.documentReadCount(wallet),2);
  assert.equal(db.documentWriteCount(wallet),2,'one write to reserve, one atomic receipt/payout write to finish');
  assert.equal(db.documentWriteCount(settlement),0);
  assert.equal(db.lookup(settlement),undefined);
  assert.equal(db.lookup(wallet).years[115].bronze,35);
  assert.deepEqual(db.lookup(wallet).gameRewards[previousDate],previousReceipt);
  assert.deepEqual(db.lookup(wallet).gameRewards[date],success.gameReward);
});

test('student can reserve game on a previously missing wallet and the first win initializes only earned bronze',async()=>{
  const db=gameDb({[wallet]:undefined},gameConfig(),{denySettlementWrites:true});
  const opening=await updateJg82Correction(db,challenge(),student,at('07:00:00'));
  assert.equal(opening.gameReward.state,'reserved');
  assert.deepEqual(db.lookup(wallet),{gameRewards:{[date]:opening.gameReward}});
  const result=await updateJg82Correction(db,finishChallenge({coinsCollected:6}),student,at('07:00:06'));
  assert.deepEqual(db.lookup(wallet),{
    gameRewards:{[date]:result.gameReward},
    years:{115:{bronze:30,updatedAt:fields.serverTimestamp()}},
  });
  assert.equal(db.documentWriteCount(settlement),0);
});

test('a mixed game prize is fixed when reserved and awarded once despite later settings changes', async () => {
  const prize = {gold:2,silver:3,bronze:40};
  const db = gameDb({}, {gameReward:{kind:'coin',time:'08:00',prize}});
  const opening = await updateJg82Correction(db,challenge(),student,at('07:00:00'));
  assert.deepEqual(opening.gameReward.prize,prize);
  await db.runTransaction(tx => tx.set(db.doc(root+'/'+timedSettings), {
    gameReward:{kind:'brick',time:'06:00',prize:{gold:9,silver:9,bronze:9}},
  }));
  const input = finishChallenge({coinsCollected:6});
  const [first, second] = await Promise.all([
    updateJg82Correction(db,input,student,at('07:00:04')),
    updateJg82Correction(db,input,student,at('07:00:04')),
  ]);
  assert.deepEqual(first,second);
  assert.deepEqual(db.lookup(wallet).years[115],{gold:4,silver:6,bronze:45,updatedAt:fields.serverTimestamp()});
  for (const [coin,amount] of Object.entries(prize)) assert.equal(first.gameReward[coin],amount);
});

test('failed and zero-coin challenges settle without changing the wallet balance', async () => {
  for (const [coinsCollected,prize] of [[4,{gold:2,silver:3,bronze:40}],[6,{gold:0,silver:0,bronze:0}]]) {
    const db = gameDb({}, {gameReward:{kind:'coin',time:'08:00',prize}});
    await updateJg82Correction(db,challenge(),student,at('07:00:00'));
    const {gameReward} = await updateJg82Correction(db,finishChallenge({coinsCollected}),student,at('07:00:04'));
    assert.equal(gameReward.state,'settled');
    assert.equal(gameReward.passed,coinsCollected===6);
    assert.deepEqual([gameReward.gold,gameReward.silver,gameReward.bronze],[0,0,0]);
    assert.deepEqual(db.lookup(wallet).years,gameWallet.years);
  }
});

test('invalid reward amounts do not start a game or block the regular correction', async () => {
  for (const gold of [-1,0.5,'2',10000]) {
    const db = gameDb({}, {gameReward:{kind:'coin',time:'08:00',prize:{gold,silver:0,bronze:30}}});
    const result = await updateJg82Correction(db,challenge(),student,at('07:00:00'));
    assert.equal(result.status,200);
    assert.equal(result.gameReward,undefined);
    assert.equal(db.lookup(task).submissionStatus[1],true);
    assert.equal(db.queryCount(),0);
  }
});

test('a reservation created before configurable prizes still grants 30 bronze', async () => {
  const db = gameDb();
  const opening = await updateJg82Correction(db,challenge(),student,at('07:00:00'));
  const {prize, ...legacy} = opening.gameReward;
  await db.runTransaction(tx => tx.set(db.doc(root+'/'+wallet), {
    ...gameWallet,gameRewards:{[date]:legacy},
  }));
  const win = await updateJg82Correction(db,finishChallenge({coinsCollected:6}),student,at('07:00:04'));
  assert.deepEqual([win.gameReward.gold,win.gameReward.silver,win.gameReward.bronze],[0,0,30]);
  assert.equal(db.lookup(wallet).years[115].bronze,35);
});

test('old selections keep the exact original fixed-flag and sine-rise coin games', () => {
  for (const [kind,variant] of Object.entries(DEFAULT_GAME_VARIANTS)) {
    assert.deepEqual(parseGameSelection({kind,time:'08:00'}),{kind,variant,animation:'off'});
  }
  assert.deepEqual(parseGameSelection({kind:'off',time:'08:00'}),{kind:'off',variant:'off',animation:'off'});
});

test('each of the eleven catalogue games reserves its chosen variant and animation; settings changes cannot alter the receipt', async () => {
  assert.equal(Object.keys(GAME_VARIANTS).length,11);
  assert.equal(GAME_ANIMATIONS.length,3);
  for (const [variant,kind] of Object.entries(GAME_VARIANTS)) {
    for (const animation of ['off',...GAME_ANIMATIONS]) {
      const prize={gold:1,silver:2,bronze:30};
      const db=gameDb({}, {gameReward:{kind,variant,animation,time:'08:00',prize}});
      const opening=await updateJg82Correction(db,challenge(),student,at('07:30:00'));
      assert.deepEqual([opening.gameReward.state,opening.gameReward.kind,opening.gameReward.variant,opening.gameReward.animation],['reserved',kind,variant,animation]);
      await db.runTransaction(tx=>tx.set(db.doc(root+'/'+timedSettings),{gameReward:{kind:'off',variant:'off',animation:'vid3',time:'06:00',prize:{gold:6,silver:7,bronze:8}}}));
      const outcome=kind==='coin'?{coinsCollected:6}:{hit:true,timedOut:false,flagBonus:0};
      const receipt=(await updateJg82Correction(db,finishChallenge(outcome),student,at('07:30:06'))).gameReward;
      assert.equal(receipt.passed,true);
      assert.deepEqual([receipt.kind,receipt.variant,receipt.animation],[kind,variant,animation]);
      assert.deepEqual([receipt.gold,receipt.silver,receipt.bronze],[1,2,30]);
      assert.deepEqual(db.lookup(wallet).years[115],{gold:3,silver:5,bronze:35,updatedAt:fields.serverTimestamp()});
      assert.equal(db.queryCount(),1);
      assert.equal(db.documentReadCount(wallet),2);
      assert.equal(db.documentWriteCount(wallet),2);
    }
  }
});

test('each animation-only setting consumes one daily receipt immediately, never mints a prize, and is not replayable', async () => {
  for (const animation of GAME_ANIMATIONS) {
    const db=gameDb({'assignments/b':{assignmentDate:date,submissionStatus:{1:false}}},{gameReward:{kind:'off',variant:'off',animation,time:'08:00',prize:{gold:2,silver:3,bronze:45}}});
    const first=await updateJg82Correction(db,challenge(false,'a',attemptA),student,at('07:59:58'));
    assert.equal(first.gameReward,undefined);
    assert.equal(db.documentReadCount(wallet),0);
    const final=await updateJg82Correction(db,challenge(false,'b',attemptB),student,at('08:00:59'));
    const record=final.gameReward;
    assert.deepEqual([record.kind,record.variant,record.animation,record.state,record.passed],['animation','off',animation,'settled',false]);
    assert.equal(record.finishedAt,record.reservedAt);
    assert.deepEqual(record.prize,{gold:0,silver:0,bronze:0});
    assert.deepEqual([record.gold,record.silver,record.bronze],[0,0,0]);
    assert.deepEqual(db.lookup(wallet).years,gameWallet.years);
    assert.deepEqual(db.lookup(wallet).gameRewards[date],record);
    assert.equal(db.documentReadCount(wallet),1);
    assert.equal(db.documentWriteCount(wallet),1);
    assert.equal(db.documentWriteCount(settlement),0);
    await updateJg82Correction(db,challenge(true,'b',attemptA),student,at('08:00:59'));
    const repeat=await updateJg82Correction(db,challenge(false,'b',attemptA),student,at('08:00:59'));
    assert.equal(repeat.gameReward,undefined);
    assert.equal(db.documentWriteCount(wallet),1);
    const duplicate=await updateJg82Correction(db,finishChallenge({coinsCollected:6},attemptB),student,at('08:01:00'));
    assert.deepEqual(duplicate.gameReward,record,'a finish request cannot turn animation into a prize');
    assert.equal(db.documentWriteCount(wallet),1);
    assert.deepEqual(db.lookup(wallet).years,gameWallet.years);
  }
});

test('malformed catalogue selections fail closed before any query; off and late animation remain inert', async () => {
  for (const [config,time] of [
    [{kind:'coin',variant:'flag1',animation:'off'},'07:59:59'],
    [{kind:'brick',variant:'coin3',animation:'off'},'07:59:59'],
    [{kind:'coin',variant:'coin5',animation:'off'},'07:59:59'],
    [{kind:'brick',variant:'__proto__',animation:'off'},'07:59:59'],
    [{kind:'brick',variant:null,animation:'off'},'07:59:59'],
    [{kind:'brick',variant:'flag1',animation:'vid4'},'07:59:59'],
    [{kind:'brick',variant:'flag1',animation:null},'07:59:59'],
    [{kind:'off',variant:'flag1',animation:'vid1'},'07:59:59'],
    [{kind:'off',variant:'off',animation:'off'},'07:59:59'],
    [{kind:'off',variant:'off',animation:'vid1'},'08:01:00'],
  ]) {
    const rule={gameReward:{...config,time:'08:00'}};
    assert.equal(eligibleGameKind(rule,date,at(time).now()),null);
    const db=gameDb({},rule);
    const result=await updateJg82Correction(db,challenge(),student,at(time));
    assert.equal(result.status,200);
    assert.equal(result.gameReward,undefined);
    assert.equal(db.lookup(task).submissionStatus[1],true);
    assert.equal(db.queryCount(),0);
    assert.equal(db.documentReadCount(wallet),0);
    assert.equal(db.documentWriteCount(wallet),0);
  }
});
