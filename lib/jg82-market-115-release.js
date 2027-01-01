// JG82/115 only. One published, fixed release, not a client-configurable import.
// Only the catalogue and previously empty term/calendar settings may be written.
import {marketV1, marketUsesV1, auditMarketCatalog} from './jg82-market-v1-catalog.js';
import {BankError} from './jg82-bank.js';

const source = '2026-12-17';
const target = '2027-01-01';
const term = {academicYear:'115',semesterId:'S1',endDate:'2027-01-20'};
export function januarySchoolCalendar() {
  // 115 C9-1 p.3 (upper grades), C9-2 p.1. 12/31 anchors the preceding school day.
  const schoolDates = ['2026-12-31', ...[4,5,6,7,8,11,12,13,14,15,18,19,20].map(n=>'2027-01-'+String(n).padStart(2,'0'))];
  const recesses = [['09:20','09:30'],['10:10','10:30'],['11:10','11:20'],['14:10','14:20'],['15:00','15:10']]
    .map(([start,end],i)=>({id:'r'+(i+1),start,end,grading:true}));
  const weekly = {};
  for (const weekday of [1,2,3,4,5]) {
    const short = weekday===3;
    weekly[weekday] = {
      morningStart:'08:00',morningEnd:'08:35',servingStart:'12:00',lunchStart:'12:00',
      napStart:short?null:'12:40',napEnd:short?null:'13:20',assignmentAnnouncedAt:null,
      dismissal:short?'12:40':'15:50',recesses:short?recesses.slice(0,3):recesses,
    };
  }
  return {revision:1,schoolDates,weekly,dateOverrides:{}};
}
function check(ok) {
  if (!ok) throw new BankError('market-release-conflict',409);
}

// The source and destination are constants reviewed at release, never taken from
// HTTP. An absent, disabled, unexpected, or already upgraded market is never reset.
export async function publishApproved115Catalog(db) {
  const emulator = db.projectId==='demo-jg82-bank' && process.env.VERCEL_ENV!=='production'
    && process.env.FIRESTORE_EMULATOR_HOST==='127.0.0.1:8089';
  const production = db.projectId==='class-5a-app' && process.env.VERCEL_ENV==='production'
    && process.env.VITE_CLASS_SITE!=='jg83' && !process.env.FIRESTORE_EMULATOR_HOST;
  check(production || emulator);
  check(marketV1.classId==='JG82' && marketV1.catalogVersion===target && marketV1.policyVersion==='1.0'
    && marketV1.migration.fromCatalogVersion===source);
  const root=db.doc('jg82_markets/115');
  const termRef=root.collection('terms').doc('115-S1');
  const calRef=root.collection('settings').doc('schoolDays');
  const existing=await root.get();
  if (!existing.exists || existing.get('purchasesEnabled')!==true || marketUsesV1(existing)) return false;
  check(existing.get('catalogVersion')===source);
  return db.runTransaction(async tx=>{
    const market=await tx.get(root);
    if (!market.exists || market.get('purchasesEnabled')!==true || marketUsesV1(market)) return false;
    check(market.get('catalogVersion')===source && !market.get('policyVersion') && !market.get('jg82Release115'));
    const [savedTerm,calendar]=await tx.getAll(termRef,calRef);
    check(!savedTerm.exists || Object.entries(term).every(([key,value])=>savedTerm.get(key)===value));
    // Never overwrite an existing teacher schedule or infer a different one.
    check(!calendar.exists);
    const products=await tx.get(root.collection('products'));
    const {plan,conflicts,unknownProducts}=auditMarketCatalog(products.docs);
    const count=op=>plan.filter(item=>item.operation===op).length;
    check(!conflicts.length && !unknownProducts.length && products.size===12
      && products.docs.every(row=>row.get('forestMarket')===true && row.get('live')===true && !row.get('archived'))
      && count('update')===8 && count('create')===7 && count('archive')===4);
    const oldIds=new Set(products.docs.map(row=>row.id));
    check(plan.every(row=>oldIds.has(row.id)===row.exists) && new Set(plan.map(row=>row.id)).size===19);
    // Verify references only, never copy or return personal or account fields.
    for (const key of ['cards','transactions','monthlySales','studentMonthlySales']) {
      const refs=await tx.get(root.collection(key).select('productId'));
      check(refs.docs.every(row=>oldIds.has(row.get('productId'))));
    }
    if (!savedTerm.exists) tx.create(termRef,{...term,legacyEndDate:term.endDate,updatedAt:new Date()});
    tx.create(calRef,januarySchoolCalendar());
    for (const row of plan) {
      const ref=root.collection('products').doc(row.id);
      if (row.exists) tx.update(ref,row.fields);
      else tx.create(ref,row.fields);
    }
    tx.update(root,{catalogVersion:target,policyVersion:'1.0',importedAt:new Date(),
      jg82Release115:'forest-115-20270101',releaseKinds:15,releaseMonthlyStock:82});
    return true;
  });
}
