import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pendingHomeworkCount, settlementDisplayStatus} from '../lib/jg82-settlement-display.js';

const students = [{id:'1'}, {id:'2'}, {id:'3'}, {id:'4'}];
const assignments = [
  {submissionStatus:{1:true,2:true,3:'late',4:true},deadlineMissed:{2:true}},
  {submissionStatus:{1:true,2:true,3:true,4:false}},
];
const published = {isSettled:true, silverRewardClaimed:{1:true,2:true}};
const pending = {isSettled:true, silverRewardClaimed:{1:true}};
const ready = {settlementsReady:true, homeworkReady:true, students, assignments, teacher:true};
test('same eligible count as existing settlement: ordinary and circle green, not late/missing',()=>{
  assert.equal(pendingHomeworkCount(pending,assignments,students),1);
  assert.equal(pendingHomeworkCount(published,assignments,students),0);
  assert.equal(pendingHomeworkCount(pending,[],students),0);
  assert.equal(pendingHomeworkCount(undefined,assignments,students),0);
});
test('teacher sees three states, student sees pending as published',()=>{
  assert.equal(settlementDisplayStatus({...ready,settlement:published}),'published');
  assert.equal(settlementDisplayStatus({...ready,settlement:pending}),'pending');
  assert.equal(settlementDisplayStatus({...ready,settlement:undefined}),'unpublished');
  assert.equal(settlementDisplayStatus({...ready,settlement:pending,teacher:false}),'published');
  assert.equal(settlementDisplayStatus({...ready,teacher:false}),'unpublished');
});
test('missing or cached data never masquerades as unpublished; no teacher pending inference before assignments and roster',()=>{
  for (const teacher of [true,false]) {
    assert.equal(settlementDisplayStatus({...ready,teacher,settlementsReady:false}),undefined);
    assert.equal(settlementDisplayStatus({...ready,teacher,settlement:pending,settlementsReady:false}),undefined);
  }
  assert.equal(settlementDisplayStatus({...ready,settlement:pending,homeworkReady:false}),undefined);
  assert.equal(settlementDisplayStatus({...ready,settlement:pending,homeworkReady:false,teacher:false}),'published');
});
