// Run against the isolated preview and Firebase emulators.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(process.env.JG82_QA_NODE_MODULES
  ? resolve(process.env.JG82_QA_NODE_MODULES,'../test-runner.cjs')
  : import.meta.url);
const {chromium} = require('playwright-core');

const base = 'http://127.0.0.1:4191/jg82-bank/';
const screenshotDir = resolve(process.env.JG82_QA_CAPTURE_DIR ?? '/tmp/jg82-market-v1-qa');
await mkdir(screenshotDir,{recursive:true});
const errors = [];
const external = [];
const signins = {
  studentPin:process.env.JG82_DEMO_PIN,
  teacherEmail:process.env.JG82_DEMO_TEACHER_EMAIL,
  teacherPassword:process.env.JG82_DEMO_TEACHER_PASSWORD,
};
assert.ok(Object.values(signins).every(Boolean),'Synthetic fixture inputs are required.');
const browser = await chromium.launch({
  executablePath:process.env.JG82_QA_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage'],
});

async function context(width=1600,height=900) {
  const result = await browser.newContext({
    viewport:{width,height},deviceScaleFactor:1,locale:'zh-TW',timezoneId:'Asia/Taipei',
  });
  await result.route('**/*',async route=>{
    const url = new URL(route.request().url());
    if (url.hostname==='127.0.0.1' && ['4191','9099'].includes(url.port)) return route.continue();
    if (['blob:','data:','about:'].includes(url.protocol)) return route.continue();
    external.push(url.hostname);
    return route.abort();
  });
  return result;
}

function watch(page) {
  page.setDefaultTimeout(10000);
  page.on('pageerror',error=>errors.push(error.message));
}

async function capture(page,name) {
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:screenshotDir+'/'+name+'.png',animations:'disabled',fullPage:true});
}

async function studentLogin(page, seat='01', pin=signins.studentPin) {
  await page.locator('#student-entry').click();
  await page.locator('#seats').getByRole('button',{name:seat+' 號',exact:true}).click();
  await page.locator('#login [name=pin]').fill(pin);
  await page.locator('#login button[type=submit]').click();
  await page.locator('#workspace').waitFor();
  await page.waitForFunction(()=>document.querySelector('#gold').textContent.trim().length>0);
}

async function teacherLogin(page) {
  await page.goto(base);
  await page.locator('#teacher-entry').click();
  try {
    await page.locator('#teacher-signin [name=email]').fill(signins.teacherEmail);
  } catch (error) {
    throw new Error((await page.locator('#page-error').textContent()) || error.message,{cause:error});
  }
  await page.locator('#teacher-signin [name=password]').fill(signins.teacherPassword);
  await page.getByRole('button',{name:'登入知識銀行'}).click();
  await overviewReady(page);
}

function studentTab(page,key) {
  return page.locator('#bank-nav [data-bank-view="'+key+'"]');
}
function teacherTab(page,key) {
  return page.locator('#teacher-workspace-nav').locator('[data-market-tab="'+key+'"]');
}
function overviewReady(page) {
  return page.locator('#teacher-market-overview:not([hidden]):not([aria-busy])').waitFor();
}
function requestsReady(page) {
  return page.locator('#teacher-market-requests:not([hidden]):not([aria-busy])').waitFor();
}

async function hasNoHorizontalScroll(page) {
  const width = await page.evaluate(()=>({viewport:document.documentElement.clientWidth,content:document.documentElement.scrollWidth}));
  assert.equal(width.content,width.viewport,'View fits viewport width.');
}

async function originalStudentDesign(page) {
  const nav = page.locator('#bank-nav');
  assert.ok(await nav.isVisible(),'Student screen has visible top navigation.');
  assert.deepEqual((await nav.getByRole('button').allTextContents()).map(label=>label.trim()),['我的銀行','獎勵商店','我的獎勵','交易紀錄']);
  const colors = await nav.getByRole('button').evaluateAll(buttons=>buttons.map(node=>getComputedStyle(node).backgroundColor));
  assert.equal(new Set(colors).size,4,'The four tabs have distinct colors.');
  const [r,g,b] = (await page.locator('#open-deposit').evaluate(node=>getComputedStyle(node).backgroundColor)).match(/\d+/g).map(Number);
  assert.ok(r>=130 && r<=210 && r>g+55 && g>b,'Deposit action retains its brick-red color.');
  const home = await page.locator('#workspace').boundingBox();
  assert.ok((await nav.boundingBox()).y<home.y,'Student tabs sit above the bank dashboard.');
  assert.equal(await page.locator('#student-panorama').count(),0,'Student page uses the bank dashboard, without a panoramic scene.');
}

async function originalTeacherDesign(page) {
  const nav = page.locator('#teacher-workspace-nav');
  const navBounds = await nav.boundingBox();
  const overviewBounds = await page.locator('#teacher-market-overview').boundingBox();
  assert.ok(navBounds && overviewBounds && navBounds.x+navBounds.width<=overviewBounds.x,'Teacher navigation is the left sidebar.');
  assert.deepEqual(await nav.getByRole('button').allTextContents(),['管理總覽','儲蓄管理','商店管理','獎勵核銷','交易管理','系統設定']);
  assert.equal(await page.locator('.teacher-shortcuts button:visible').count(),5);
  assert.deepEqual(await page.locator('#teacher-overview-summary dt').allTextContents(),
    ['銀行可用餘額','金銀幣可兌換金額','尚未使用獎勵','待審核申請']);
  assert.equal(await page.locator('#teacher-overview-summary dd').nth(1).textContent(),'300 元');
}

try {
  const student = await (await context()).newPage();
  watch(student);
  const studentActions = [];
  student.on('request',request=>{
    if (new URL(request.url()).pathname==='/api/jg82-bank') studentActions.push(request.postDataJSON().action);
  });
  await student.goto(base);
  assert.deepEqual(await student.locator('.bank-entry-roles').locator('button,a').allTextContents(),['學生登入','教師登入']);
  assert.equal(await student.locator('#seats button').count(),10);
  assert.equal(await student.locator('iframe').count(),0);
  assert.ok(!(await student.getByText('森林市集',{exact:true}).first().isVisible()));
  await capture(student,'JG82-知識銀行-登入首頁');
  await studentLogin(student);
  const teacherReadStatus = await student.evaluate(async()=>{
    const response = await fetch('/api/jg82-bank',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action:'market-teacher-overview'}),
    });
    return response.status;
  });
  assert.equal(teacherReadStatus,403,'A student session cannot read the class overview.');
  assert.match(await student.locator('#student-title').textContent(),/測試學生 1/);
  assert.deepEqual(await student.locator('#gold,#silver,#bronze').allTextContents(),['2','7','35']);
  assert.match(await student.locator('#student-level').textContent(),/10/);
  await originalStudentDesign(student);
  await student.reload();
  await student.locator('#workspace').waitFor();
  await student.waitForFunction(()=>document.querySelector('#gold').textContent.trim()==='2');
  await capture(student,'JG82-知識銀行-學生登入後');
  await student.locator('#open-exchange').click();
  await student.locator('#exchange-panel').waitFor();
  await student.locator('#exchange [name=gold]').fill('1');
  await student.getByRole('button',{name:'確認兌換',exact:true}).click();
  await student.waitForFunction(()=>document.querySelector('#gold').textContent.trim()==='1');
  await student.locator('#exchange-panel').waitFor({state:'hidden'});
  assert.match(await student.locator('#balance').textContent(),/10,000/);
  await student.locator('#open-market').click();
  await student.locator('#market-catalog article').first().waitFor();
  assert.equal(studentActions.filter(action=>action==='login').length,1);
  assert.ok(!studentActions.some(action=>['wallet-login','market-login'].includes(action)));
  const names = [];
  const stocks = [];
  for (let i=0;i<3;i++) {
    const cards = student.locator('#market-catalog article');
    names.push(...await cards.locator('h4').allTextContents());
    stocks.push(...(await cards.allTextContents()).map(card=>Number(card.match(/全班剩\s*\d+／(\d+)\s*張/)?.[1])));
    if (i<2) await student.getByRole('button',{name:'下一頁',exact:true}).click();
  }
  assert.equal(new Set(names).size,15,'Student sees 15 unique catalogue products.');
  assert.equal(stocks.reduce((total,count)=>total+count,0),82,'Displayed monthly stock caps still total 82.');
  for (const name of ['背誦再挑戰卡','優先盛菜卡','午休全班影片欣賞卡']) assert.ok(names.includes(name),name);
  await student.getByRole('button',{name:'上一頁',exact:true}).click();
  await student.getByRole('button',{name:'上一頁',exact:true}).click();
  await student.getByRole('button',{name:'購買 背誦再挑戰卡',exact:true}).click();
  await student.getByRole('dialog').getByRole('button',{name:'確認購買',exact:true}).click();
  await student.getByText('已購買 背誦再挑戰卡，可在「我的獎勵」查看。',{exact:true}).waitFor();
  await studentTab(student,'cards').click();
  assert.equal(await student.locator('#market-cards').getByRole('heading',{name:'背誦再挑戰卡'}).count(),2);
  assert.ok(await student.getByText('已失效',{exact:true}).isVisible(),'Historical expired card stays visible.');
  await student.getByRole('button',{name:'出示給老師'}).first().click();
  assert.ok(await student.locator('.market-show-card:not([hidden])').getByText('01 號｜背誦未通過時當場提出',{exact:true}).isVisible());
  await studentTab(student,'catalog').click();
  await student.getByRole('button',{name:'購買 優先通行卡',exact:true}).click();
  await student.getByRole('dialog').getByRole('button',{name:'確認購買',exact:true}).click();
  await student.getByText('已購買 優先通行卡，可在「我的獎勵」查看。',{exact:true}).waitFor();
  await studentTab(student,'cards').click();
  const pass = student.locator('#market-cards article').filter({hasText:'優先通行卡'});
  await pass.getByRole('button',{name:'申請使用',exact:true}).click();
  await student.getByLabel('本次要使用的權益').selectOption('homeworkSubmission');
  await student.getByRole('button',{name:'送出申請',exact:true}).click();
  await pass.getByText('待審核',{exact:true}).waitFor();

  await studentTab(student,'home').click();
  await student.locator('#open-deposit').click();
  const before = await student.locator('.market-metrics dd').allTextContents();
  await student.getByLabel('集點本存入金額（元）').fill('45');
  await student.getByRole('button',{name:'送出存入申請'}).click();
  await student.getByText('待老師確認',{exact:true}).waitFor();

  const teacher = await (await context()).newPage();
  watch(teacher);
  const teacherActions = [];
  teacher.on('request',request=>{
    if (new URL(request.url()).pathname==='/api/jg82-bank') teacherActions.push(request.postDataJSON().action);
  });
  await teacherLogin(teacher);
  await originalTeacherDesign(teacher);
  await teacher.locator('#teacher-overview-deposits .review-row').filter({hasText:'45 元'}).waitFor();
  await capture(teacher,'JG82-知識銀行-教師登入後');
  await teacher.locator('#teacher-overview-display').click();
  await teacher.locator('#teacher-display .teacher-display-card').first().waitFor();
  assert.equal(await teacher.locator('#teacher-display .teacher-display-card').count(),15);
  await teacher.locator('#teacher-close-display').click();
  await overviewReady(teacher);
  await teacher.locator('#teacher-overview-reward-link').click();
  await requestsReady(teacher);
  await teacher.locator('#teacher-market-cards li').filter({hasText:'午休自主10分鐘卡'}).waitFor();
  assert.ok(!(await teacher.locator('#teacher-pin-settings').isVisible()),'Teacher opens review before PIN settings.');
  await teacher.reload();
  await overviewReady(teacher);
  await teacherTab(teacher,'requests').click();
  await requestsReady(teacher);
  await teacher.locator('#teacher-market-quota > div').filter({hasText:/^個人午休/}).waitFor();
  const pending = teacher.locator('#teacher-market-cards li').filter({hasText:'午休自主10分鐘卡'});
  await pending.getByRole('button',{name:'核准並保留席位',exact:true}).click();
  await teacher.getByLabel('已核對本次申請的使用日期、時段和卡片規則。').check();
  await teacher.getByRole('dialog').getByRole('button',{name:'確認',exact:true}).click();
  await pending.getByText('已核准・待使用',{exact:true}).waitFor();
  await teacher.locator('#teacher-market-quota').getByText('已保留 1・已使用 0',{exact:true}).waitFor();
  const passInTeacher = teacher.locator('#teacher-market-cards li').filter({hasText:'優先通行卡'});
  await passInTeacher.getByRole('button',{name:'核准並保留席位',exact:true}).click();
  await teacher.getByLabel('已核對本次申請的使用日期、時段和卡片規則。').check();
  await teacher.getByRole('dialog').getByRole('button',{name:'確認',exact:true}).click();
  await passInTeacher.getByText('已核准・待使用',{exact:true}).waitFor();
  await passInTeacher.getByRole('button',{name:'確認實際使用',exact:true}).click();
  await teacher.getByLabel('學生已實際取得這次權益，且目前符合卡片規則。').check();
  await teacher.getByRole('dialog').getByRole('button',{name:'確認',exact:true}).click();
  await passInTeacher.getByText('使用中',{exact:true}).waitFor();
  const workQueue = teacher.locator('#teacher-market-priority article').filter({has:teacher.getByRole('heading',{name:'作業繳交',exact:true})});
  await workQueue.getByRole('button',{name:'完成當次',exact:true}).click();
  await teacher.getByRole('dialog').getByRole('button',{name:'確認',exact:true}).click();
  await workQueue.getByText('目前無進行中的同學',{exact:true}).waitFor();
  await teacherTab(teacher,'overview').click();
  await overviewReady(teacher);
  const row = teacher.locator('#teacher-overview-deposits .review-row').filter({hasText:'45 元'});
  await row.getByRole('button',{name:/審核.*測試學生 1/}).click();
  await teacher.getByLabel('審核結果').selectOption('approved');
  await teacher.getByRole('dialog').getByRole('button',{name:'確認',exact:true}).click();
  await teacher.locator('#teacher-overview-deposits').getByText('目前沒有待審核的存入申請。').waitFor();
  await teacher.locator('#teacher-overview-processed').click();
  await teacher.locator('#teacher-overview-deposits .review-row').getByText('已存入',{exact:true}).waitFor();
  await teacherTab(teacher,'history').click();
  await teacher.locator('#teacher-market-ledger').getByText('優先通行卡',{exact:true}).waitFor();
  await teacherTab(teacher,'overview').click();
  await overviewReady(teacher);
  await teacher.locator('#teacher-overview-deposit-link').click();
  await teacher.locator('#teacher-market-deposits').getByText('目前沒有待審核的存入申請。').waitFor();
  await student.getByRole('button',{name:'更新市集',exact:true}).click();
  await student.getByText('已存入',{exact:true}).waitFor();
  const after = await student.locator('.market-metrics dd').allTextContents();
  const digits = text=>Number(text.replace(/[^0-9]/g,''));
  assert.equal(digits(after[0])-digits(before[0]),45,'Approved deposit increases bank balance.');
  assert.equal(digits(after[2])-digits(before[2]),45,'Approved deposit increases growth.');
  await studentTab(student,'cards').click();
  await pass.getByText('使用中',{exact:true}).waitFor();

  await teacherTab(teacher,'requests').click();
  await requestsReady(teacher);
  await pending.getByRole('button',{name:'取消這次保留',exact:true}).click();
  await teacher.getByRole('dialog').getByRole('button',{name:'確認',exact:true}).click();
  await teacher.locator('#teacher-market-quota > div').filter({hasText:/^個人午休\s+剩餘 3／3 人/}).waitFor();
  assert.ok(!(await pending.getByText('已核准・待使用',{exact:true}).isVisible()),'Returned card no longer holds a seat.');

  await teacherTab(teacher,'catalog').click();
  await teacher.locator('#check-market-catalog').click();
  await teacher.locator('#market-catalog-result').getByText('目前使用的獎勵卡與正式版本一致。',{exact:true}).waitFor();
  await teacher.locator('#teacher-pin-open').click();
  await teacher.locator('#teacher-settings-nav [data-market-tab="calendar"]').click();
  await teacher.getByLabel('115 學年度・上學期').waitFor();
  assert.equal(await teacher.getByLabel('115 學年度・上學期').inputValue(),'2027-01-29');
  await teacher.locator('#teacher-pin-open').click();
  assert.ok(await teacher.getByRole('heading',{name:'學生 PIN 管理'}).isVisible(),'Existing PIN management remains accessible.');
  await teacher.getByRole('button',{name:'02 號 測試學生 2 重設 PIN',exact:true}).click();
  await teacher.getByLabel('新四位數 PIN').fill('8124');
  await teacher.getByRole('button',{name:'儲存 PIN',exact:true}).click();
  await teacher.locator('#pin-result').getByText(/02 號.*新 PIN 已儲存/).waitFor();
  await teacher.locator('#teacher-logout').click();
  await teacher.locator('#teacher-signin').waitFor();
  assert.ok(!(await teacher.locator('#teacher-market').isVisible()));

  await studentTab(student,'history').click();
  await student.locator('#bank-transactions').getByText('優先通行卡',{exact:true}).first().waitFor();
  assert.equal(studentActions.filter(action=>action==='login').length,1,'Tab navigation stays within the same authenticated session.');
  await studentTab(student,'home').click();
  await student.locator('#workspace').waitFor();
  await student.locator('#exchange-history').getByText('優先通行卡',{exact:true}).first().waitFor();
  await student.locator('#logout').click();
  await student.locator('#entry').waitFor();
  assert.equal(await student.getByText(/測試學生 1/).filter({visible:true}).count(),0);
  await studentLogin(student,'02','8124');
  assert.match(await student.locator('#student-title').textContent(),/測試學生 2/);
  assert.deepEqual(await student.locator('#gold,#silver,#bronze').allTextContents(),['1','3','26']);
  assert.match(await student.locator('#balance').textContent(),/2,670/);
  assert.equal(await student.getByText(/測試學生 1|9,595/).filter({visible:true}).count(),0);
  await student.locator('#open-market').click();
  await studentTab(student,'cards').click();
  await student.locator('#market-cards').getByText('午休自主10分鐘卡',{exact:true}).waitFor();
  assert.equal(await student.locator('#market-cards').getByText('優先通行卡',{exact:true}).count(),0);
  await student.locator('#logout').click();
  await student.locator('#entry').waitFor();

  const mobile = await (await context(390,844)).newPage();
  watch(mobile);
  for (const view of ['coins','market']) {
    await mobile.goto(base+'?view='+view);
    await mobile.locator('#entry').waitFor();
    assert.deepEqual(await mobile.locator('.bank-entry-roles').locator('button,a').allTextContents(),['學生登入','教師登入']);
  }
  await studentLogin(mobile);
  await hasNoHorizontalScroll(mobile);
  await mobile.locator('#open-market').click();
  await mobile.locator('#market-catalog article').first().waitFor();
  await hasNoHorizontalScroll(mobile);

  const teacherMobile = await (await context(390,844)).newPage();
  watch(teacherMobile);
  await teacherLogin(teacherMobile);
  await hasNoHorizontalScroll(teacherMobile);
  await teacherTab(teacherMobile,'requests').click();
  await requestsReady(teacherMobile);
  await hasNoHorizontalScroll(teacherMobile);

  assert.deepEqual([...new Set(external)],[],'Preview must stay on isolated loopback.');
  assert.ok(!studentActions.includes('market-import'),'Student screens never invoke the catalogue reimport.');
  assert.ok(!teacherActions.includes('market-import'),'Teacher overview and sidebar never invoke the catalogue reimport.');
  assert.deepEqual(errors,[]);
  console.log('PASS: brick-red deposit, four colored student tabs, teacher sidebar, existing PIN and wallet, 15 cards/82 stock, purchases, deposit, approval and redemption, history, shared-device seat switch, old URLs, mobile width, loopback isolation.');
} finally {
  await browser.close();
}
