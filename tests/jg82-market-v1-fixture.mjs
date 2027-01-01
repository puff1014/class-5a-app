import assert from 'node:assert/strict';

// Snapshot of the twelve original SKU identities. Student records below are all synthetic.
const oldProducts = [
  ['serving-first','打菜先選卡',1,160,8,2,'','on_site'],
  ['lunch','自助餐卡',1,220,8,2,'','on_site'],
  ['nap-10','午休自主 10 分鐘卡',1,200,6,2,'nap','on_site'],
  ['individual-submission','不用等別人卡',2,300,6,2,'','on_site'],
  ['music','午餐點歌卡',3,280,6,1,'lunch-music','same_day_morning'],
  ['nap-20','午休自主 20 分鐘卡',4,350,4,1,'nap','same_day_morning'],
  ['recess-choice','下課自主卡',5,320,10,2,'','previous_school_day'],
  ['one-fewer-copy','少寫一遍卡',6,400,4,1,'','after_assignment_before_dismissal'],
  ['nap-full','整段午休自主卡',7,650,2,1,'nap','same_day_morning'],
  ['skip-penalty-writing','免罰寫卡',8,630,3,1,'','on_site'],
  ['skip-one-assignment','免寫一項作業卡',9,1000,2,1,'','after_assignment_before_dismissal'],
  ['skip-class-consequence','免處罰卡',10,1500,1,1,'','on_site'],
];

export function assertMarketEmulator(db) {
  assert.equal(db.projectId,'demo-jg82-bank');
  assert.match(process.env.FIRESTORE_EMULATOR_HOST || '',/^127\.0\.0\.1:\d+$/);
  assert.notEqual(process.env.VERCEL_ENV,'production');
}

export async function seedPreviousMarket(db) {
  assertMarketEmulator(db);
  const root=db.doc('jg82_markets/115');
  const batch=db.batch();
  batch.set(root,{catalogVersion:'2026-12-17',purchasesEnabled:true});
  for (const [id,name,minLevel,price,monthlyStock,limit,usageGroup,mode] of oldProducts) {
    batch.set(root.collection('products').doc(id),{
      name,minLevel,price,stock:monthlyStock+7,monthlyStock,limit,usageGroup,mode:'核准後待使用',
      live:true,forestMarket:true,category:'舊版測試類別',description:'舊版測試說明',
      application:{mode,label:'舊版申請',when:'舊版時機'},
    });
  }
  const history = new Map([
    ['jg82_bank_accounts/115-91',{studentId:'91',balance:9000,growthPoints:5700}],
    ['jg82_bank_accounts/115-91/deposits/old-deposit',{amount:1234,balanceAfter:9000,growthPoints:5700}],
    ['jg82_markets/115/cards/old-owned-card',{
      studentId:'91',productId:'skip-class-consequence',name:'免處罰卡',paid:1500,status:'available',purchased:'2026-12-21',
      application:{mode:'on_site',label:'舊版當場出示',when:'老師確認後使用'},usageGroup:'',description:'舊卡權益',
    }],
    ['jg82_markets/115/transactions/old-receipt',{productId:'skip-class-consequence',studentId:'91',price:1500,createdAt:1797825600000}],
    ['jg82_markets/115/monthlySales/2027-01--serving-first',{productId:'serving-first',month:'2027-01',sold:4}],
    ['jg82_markets/115/studentMonthlySales/2027-01--91--serving-first',{productId:'serving-first',studentId:'91',month:'2027-01',sold:1}],
    ['jg82_markets/115/dailyUse/2026-12-21--nap',{day:'2026-12-21',group:'nap',used:1}],
    ['jg82_markets/115/depositRequests/old-request',{studentId:'91',amount:1234,status:'approved',createdAt:1797825600000}],
  ]);
  for (const [path,value] of history) batch.set(db.doc(path),value);
  await batch.commit();
  return {root,history};
}
