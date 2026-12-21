import assert from 'node:assert/strict';
import {test} from 'node:test';
import {updateJg82Correction} from '../lib/jg82-correction.js';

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

function fakeStore(entries) {
  let state = new Map(Object.entries(entries).map(([key,value]) => [root+'/'+key,structuredClone(value)]));
  let preceding = Promise.resolve();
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
    runTransaction(callback) {
      const next = preceding.then(async () => {
        const staged = structuredClone(state);
        let dirty = false;
        const get = async target => {
          assert.equal(dirty,false,'Firestore requires all reads before writes');
          return read(staged,target);
        };
        const result = await callback({
          get,
          getAll:(...targets)=>Promise.all(targets.map(get)),
          set(target,values,{merge:preserve}={}) {
            dirty = true;
            staged.set(target.path,merge(preserve ? staged.get(target.path) ?? {} : {},values));
          },
          update(target,values) {
            dirty = true;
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
  assert.equal(db.lookup(wallet).years['115'].silver,7);
  await updateJg82Correction(db,toggle(true),student,fields);
  assert.equal(db.lookup(wallet).years['115'].silver,5);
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
