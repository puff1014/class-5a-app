import test from 'node:test';
import assert from 'node:assert/strict';
import { closingEligibility, closingManager, closingWindow, CLOSING_AT, CLOSING_END, CLOSING_DAY } from '../src/jg82Closing2026.js';
const guest={isJg83:false,authMode:'GUEST',isAuthReady:true,isAuthenticated:true,showLoginScreen:false,isOffline:false,error:null};
test('only authenticated six-class student/guest board triggers; independent of appearance or device',()=>{
  for (const appearance of ['bear','puzzle','candy']) assert.equal(closingEligibility({...guest,appearance}),true);
  for (const change of [{isJg83:true},{authMode:'ADMIN'},{isAuthReady:false},{isAuthenticated:false},{showLoginScreen:true},{isOffline:true},{error:'test'}]) {
    assert.equal(closingEligibility({...guest,...change}),false,JSON.stringify(change));
  }
});
test('Taipei time only and 90-second grace period, never on New Year Day',()=>{
  assert.equal(new Date(CLOSING_AT).toISOString(),'2026-12-31T07:50:00.000Z');
  assert.equal(closingWindow(CLOSING_DAY-1),'inactive');
  assert.equal(closingWindow(CLOSING_DAY),'waiting');
  assert.equal(closingWindow(CLOSING_AT-1),'waiting');
  assert.equal(closingWindow(CLOSING_AT),'play');
  assert.equal(closingWindow(CLOSING_END-1),'play');
  assert.equal(closingWindow(CLOSING_END),'inactive');
  assert.equal(closingWindow(Date.parse('2027-01-01T15:50:00+08:00')),'inactive');
});
test('manager obtained from loaded roster and masked; no supplied name is embedded',()=>{
  assert.equal(closingManager([{id:'2',name:'測試生'}]),'測O生');
  assert.equal(closingManager([{id:'02',name:'測O生'}]),'測O生');
  assert.equal(closingManager([{id:'1',name:'測試生'}]),'');
});
