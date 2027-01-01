import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  adjustForestMonthlySold,
  forestPurchaseCounts,
  forestPurchaseProblem,
  forestUseProblem,
  importForestMarket,
  planForestMarketV1,
} from '../jg82-bank/showcase/forest-market-rules.js';
import { marketCardValidity, resolveMarketPurchaseTerm } from '../lib/jg82-market-v1-term.js';

const configuration = JSON.parse(readFileSync(
  new URL('../jg82-bank/showcase/forest-market-jg82.json', import.meta.url),
  'utf8',
));

function previousCatalog() {
  return [...configuration.migration.updateExisting,...configuration.migration.retireOnly].map(({id,previousName})=>({
    id:id.toUpperCase()+'-ORIGINAL',name:previousName,stock:2,live:true,monthlySold:{'2026-12':4},
  }));
}

test('merges V1 offers by official identity and preserves inventory and receipts', () => {
  const catalog = previousCatalog();
  const lunch = catalog.find(item=>item.name==='自助餐卡');
  const oldMusic = {id:'music-unknown', name:'自選音樂卡', stock:0};
  catalog.push(oldMusic);
  const purchases = [{id:lunch.id, uid:'r1', purchased:'2026-12-11', paid:200, status:'已使用'}];
  const transactions = [{uid:'t1', productId:lunch.id, change:-200}];
  const before = structuredClone({purchases,transactions});
  const audit = planForestMarketV1(catalog,configuration);
  assert.deepEqual(audit.conflicts,[]);
  assert.equal(audit.plan.filter(item=>item.operation==='update').length,8);
  assert.equal(audit.plan.filter(item=>item.operation==='create').length,7);
  assert.equal(audit.plan.filter(item=>item.operation==='archive').length,4);
  assert.equal(audit.unknownProducts[0].productId,oldMusic.id);
  importForestMarket(catalog,configuration);
  assert.deepEqual(purchases,before.purchases);
  assert.deepEqual(transactions,before.transactions);
  assert.deepEqual(oldMusic,{id:'music-unknown',name:'自選音樂卡',stock:0});
  assert.equal(lunch.id,'LUNCH-ORIGINAL');
  assert.equal(lunch.stock,2);
  assert.deepEqual(lunch.monthlySold,{'2026-12':4});
  assert.equal(lunch.price,200);
  const music = catalog.find(row=>row.name==='午餐點歌卡');
  assert.equal(music.id,'MUSIC-ORIGINAL');
  assert.equal(catalog.filter(row=>row.forestMarket && row.live).length,15);
  assert.equal(catalog.filter(row=>row.archived && row.live===false).length,4);
  const first = structuredClone(catalog);
  importForestMarket(catalog,configuration);
  assert.deepEqual(catalog,first);
  const ambiguous = [...catalog,{id:'second-lunch',name:'自助餐卡'}];
  const unmodified = structuredClone(ambiguous);
  assert.throws(()=>importForestMarket(ambiguous,configuration),/對照有衝突/);
  assert.deepEqual(ambiguous,unmodified);
  const occupied = [...previousCatalog(),{id:'recitation-retry',name:'其他商品'}];
  assert.equal(planForestMarketV1(occupied,configuration).conflicts[0].reason,'new-product-id-conflict');
});

test('checks the level, balance and both monthly limits for every imported card', () => {
  const catalog = previousCatalog();
  importForestMarket(catalog,configuration);
  for (const spec of configuration.products) {
    const item = catalog.find(row=>row.name===spec.name);
    for (const field of ['price','minLevel','monthlyStock','category','description','application']) {
      assert.deepEqual(item[field],spec[field],spec.name);
    }
    assert.equal(item.limit,spec.monthlyLimit);
    const available = {classSold:0,studentBought:0};
    assert.match(forestPurchaseProblem(item,item.minLevel-1,item.price,available),/開放/);
    assert.equal(forestPurchaseProblem(item,item.minLevel,item.price-1,available),'餘額不足');
    assert.equal(forestPurchaseProblem(item,item.minLevel,item.price,{...available,classSold:item.monthlyStock}),'本月已售完');
    assert.equal(forestPurchaseProblem(item,item.minLevel,item.price,{...available,studentBought:item.limit}),'已達個人月限購');
    assert.equal(forestPurchaseProblem(item,item.minLevel,item.price,available),'');
    assert.equal(forestPurchaseProblem(item,10,item.price,available),'');
  }
});

test('counts prior paid cards by product ID and Taipei calendar month', () => {
  const base = {id:'old-lunch-id',purchased:'2026-12-31',status:'已使用'};
  const existing = [
    base,
    {...base,status:'已退款',monthlyRestored:true},
    {...base,status:'已退款',monthlyRestored:false},
    {...base,purchased:'2027-01-01',status:'待使用'},
    {...base,id:'other'},
  ];
  const product = {id:base.id};
  assert.deepEqual(forestPurchaseCounts(product,'2026-12-31',existing,existing),{classSold:2,studentBought:1});
  assert.deepEqual(forestPurchaseCounts(product,'2027-01-01',existing,[]),{classSold:1,studentBought:0});
  product.monthlySold = {'2026-12':4};
  adjustForestMonthlySold(product,'2026-12-31',1);
  assert.deepEqual(forestPurchaseCounts(product,'2026-12-31',existing,existing),{classSold:5,studentBought:1});
  adjustForestMonthlySold(product,'2026-12-31',-1);
  assert.equal(product.monthlySold['2026-12'],4);
  assert.equal(forestPurchaseCounts(product,'2027-01-01',existing,[]).classSold,1);
});

test('checks shared daily class and individual use without counting reservations', () => {
  const limits = configuration.rules.usageGroups;
  const day = '2026-12-17';
  const used = (id,group,status='已使用')=>({p:{id},item:{status,usedOn:day,appliedUsageGroup:group}});
  assert.match(forestUseProblem('nap',limits.nap,day,'01',[used('01','nap')]),/這位學生/);
  assert.equal(forestUseProblem('nap',limits.nap,day,'03',[used('01','nap'),used('02','nap')]),'');
  assert.match(forestUseProblem('nap',limits.nap,day,'04',[used('01','nap'),used('02','nap'),used('03','nap')]),/全班/);
  assert.equal(forestUseProblem('nap',limits.nap,day,'03',[used('01','nap','待使用'),used('02','lunch-music')]),'');
  assert.match(forestUseProblem('lunch-music',limits['lunch-music'],day,'02',[used('01','lunch-music')]),/全班/);
  assert.equal(forestUseProblem('nap',limits.nap,'2026-12-18','01',[used('01','nap')]),'');
});

test('checks old purchase dates and honors captured Taipei expiry after term edits', () => {
  const officialTerm = {academicYear:'115',semesterId:'S1',endDate:'2027-01-20'};
  const captured = resolveMarketPurchaseTerm('2026-12-17',officialTerm);
  const oldCard = {purchased:'2026-12-17'};
  const current = {...officialTerm,endDate:'2027-01-22',legacyEndDate:officialTerm.endDate};
  const lastSecond = new Date('2027-01-20T23:59:59+08:00');
  const firstExpired = new Date('2027-01-21T00:00:00+08:00');
  assert.equal(marketCardValidity(oldCard,undefined,lastSecond).status,'term-unverified');
  assert.equal(marketCardValidity(oldCard,current,lastSecond).status,'valid');
  assert.equal(marketCardValidity(oldCard,current,firstExpired).status,'expired');
  assert.equal(marketCardValidity({...oldCard,...captured},current,firstExpired).status,'expired');
  assert.equal(marketCardValidity({purchased:'2026-02-30'},current,lastSecond).status,'term-unverified');
});
