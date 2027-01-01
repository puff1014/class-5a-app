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

async function context(width=1440,height=900) {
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

async function studentLogin(page) {
  await page.goto(base+'?view=market');
  await page.locator('#seats').getByRole('button',{name:'01 號',exact:true}).click();
  await page.locator('#login [name=pin]').fill(signins.studentPin);
  await page.locator('#login button[type=submit]').click();
  await page.locator('#market-catalog article').first().waitFor();
}

async function teacherLogin(page) {
  await page.goto(base+'teacher/');
  try {
    await page.locator('#teacher-signin [name=email]').fill(signins.teacherEmail);
  } catch (error) {
    throw new Error((await page.locator('#page-error').textContent()) || error.message,{cause:error});
  }
  await page.locator('#teacher-signin [name=password]').fill(signins.teacherPassword);
  await page.getByRole('button',{name:'登入知識銀行'}).click();
  await page.locator('#teacher-market-open').click();
  await page.locator('#teacher-market-quota strong').getByText(/個人午休/).waitFor();
}

function picker(page,name) {
  return page.locator('#market-workspace .market-tabs').getByRole('button',{name,exact:true});
}
function teacherTab(page,key) {
  return page.locator('#teacher-market-nav').locator('[data-market-tab="'+key+'"]');
}

try {
  const student = await (await context()).newPage();
  watch(student);
  await studentLogin(student);
  await capture(student,'student-market');
  const names = [];
  for (let i=0;i<3;i++) {
    names.push(...await student.locator('#market-catalog article h4').allTextContents());
    if (i<2) await student.getByRole('button',{name:'下一頁',exact:true}).click();
  }
  assert.equal(new Set(names).size,15,'Student sees 15 unique catalogue products.');
  for (const name of ['背誦再挑戰卡','優先盛菜卡','午休全班影片欣賞卡']) assert.ok(names.includes(name),name);
  await student.getByRole('button',{name:'上一頁',exact:true}).click();
  await student.getByRole('button',{name:'上一頁',exact:true}).click();
  await student.getByRole('button',{name:'購買 背誦再挑戰卡',exact:true}).click();
  await student.getByRole('dialog').getByRole('button',{name:'確認購買',exact:true}).click();
  await student.getByText('已購買 背誦再挑戰卡，可在「我的獎勵」查看。',{exact:true}).waitFor();
  await picker(student,'我的獎勵').click();
  assert.equal(await student.locator('#market-cards').getByRole('heading',{name:'背誦再挑戰卡'}).count(),2);
  assert.ok(await student.getByText('已失效',{exact:true}).isVisible(),'Historical expired card stays visible.');
  await student.getByRole('button',{name:'出示給老師'}).first().click();
  assert.ok(await student.locator('.market-show-card:not([hidden])').getByText('01 號｜背誦未通過時當場提出',{exact:true}).isVisible());
  await capture(student,'student-rewards');
  await picker(student,'獎勵卡').click();
  await student.getByRole('button',{name:'購買 優先通行卡',exact:true}).click();
  await student.getByRole('dialog').getByRole('button',{name:'確認購買',exact:true}).click();
  await student.getByText('已購買 優先通行卡，可在「我的獎勵」查看。',{exact:true}).waitFor();
  await picker(student,'我的獎勵').click();
  const pass = student.locator('#market-cards article').filter({hasText:'優先通行卡'});
  await pass.getByRole('button',{name:'申請使用',exact:true}).click();
  await student.getByLabel('本次要使用的權益').selectOption('homeworkSubmission');
  await student.getByRole('button',{name:'送出申請',exact:true}).click();
  await pass.getByText('待審核',{exact:true}).waitFor();

  await picker(student,'集點本存入').click();
  const before = await student.locator('.market-metrics dd').allTextContents();
  await student.getByLabel('集點本存入金額（元）').fill('45');
  await student.getByRole('button',{name:'送出存入申請'}).click();
  await student.getByText('待老師確認',{exact:true}).waitFor();

  const teacher = await (await context()).newPage();
  watch(teacher);
  await teacherLogin(teacher);
  await teacher.getByText(/午休自主10分鐘卡/).first().waitFor();
  await capture(teacher,'teacher-requests');
  const pending = teacher.locator('#teacher-market-cards li').filter({hasText:'午休自主10分鐘卡'});
  await pending.getByRole('button',{name:'核准並保留席位',exact:true}).click();
  await teacher.getByLabel('已核對本次申請的使用日期、時段和卡片規則。').check();
  await teacher.getByRole('dialog').getByRole('button',{name:'確認',exact:true}).click();
  await pending.getByText('已核准・待使用',{exact:true}).waitFor();
  await teacher.locator('#teacher-market-quota').getByText('已保留 1・已使用 0',{exact:true}).waitFor();
  await capture(teacher,'teacher-reserved');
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
  await teacherTab(teacher,'deposits').click();
  const row = teacher.locator('#teacher-market-deposits li').filter({hasText:'45 元'});
  await row.getByRole('button',{name:'核准存入',exact:true}).click();
  await teacher.getByRole('dialog').getByRole('button',{name:'確認',exact:true}).click();
  await teacher.getByText('目前沒有待審核的存入申請。').waitFor();
  await student.getByRole('button',{name:'更新市集',exact:true}).click();
  await student.getByText('已存入',{exact:true}).waitFor();
  const after = await student.locator('.market-metrics dd').allTextContents();
  const digits = text=>Number(text.replace(/[^0-9]/g,''));
  assert.equal(digits(after[0])-digits(before[0]),45,'Approved deposit increases bank balance.');
  assert.equal(digits(after[2])-digits(before[2]),45,'Approved deposit increases growth.');
  await capture(student,'student-deposit');
  await picker(student,'我的獎勵').click();
  await pass.getByText('使用中',{exact:true}).waitFor();
  await capture(student,'student-rewards-active');

  await teacherTab(teacher,'requests').click();
  await pending.getByRole('button',{name:'取消這次保留',exact:true}).click();
  await teacher.getByRole('dialog').getByRole('button',{name:'確認',exact:true}).click();
  await teacher.locator('#teacher-market-quota strong').getByText('個人午休 剩餘 3／3 人',{exact:true}).waitFor();
  assert.ok(!(await pending.getByText('已核准・待使用',{exact:true}).isVisible()),'Returned card no longer holds a seat.');

  await teacherTab(teacher,'calendar').click();
  await teacher.getByLabel('115 學年度・上學期').waitFor();
  assert.equal(await teacher.getByLabel('115 學年度・上學期').inputValue(),'2027-01-29');
  await capture(teacher,'teacher-calendar');
  await teacher.locator('#teacher-pin-open').click();
  assert.ok(await teacher.getByRole('heading',{name:'學生 PIN 管理'}).isVisible(),'Existing PIN management remains accessible.');

  const mobile = await (await context(390,844)).newPage();
  watch(mobile);
  await studentLogin(mobile);
  const mobileWidth = await mobile.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
  assert.equal(mobileWidth.scroll,mobileWidth.width,'Student market fits small viewport width.');
  await capture(mobile,'student-market-mobile');

  assert.deepEqual([...new Set(external)],[],'Preview must stay on isolated loopback.');
  assert.deepEqual(errors,[]);
  console.log('PASS: 15 catalogue products, purchase, student-owned/expired/onsite, teacher reserves and releases a slot, priority pass use and queue completion, deposit approval, growth and balance, calendar, PIN preserved, mobile width, local-only network.');
} finally {
  await browser.close();
}
