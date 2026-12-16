import { jg82BankEnabled, jg82BankRequest } from '../src/jg82BankSession.js';
import { JG82_INITIAL_PIN } from '../lib/jg82-pin-policy.js';

const byId = id => document.getElementById(id);
const teacherSetupEnabled = import.meta.env.VITE_JG82_BANK_SETUP === '1';
byId('teacher-entry').hidden = !teacherSetupEnabled;
const login = byId('login');
byId('initial-pin-note').textContent = '第一次使用請先找老師更換初始 PIN '+JG82_INITIAL_PIN+'。';
const exchange = byId('exchange');
const money = amount => new Intl.NumberFormat('zh-TW').format(amount)+' 元';
const date = new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
let selectedSeat = null;
let session = null;
let overview = null;
let busy = false;
let attempt = null;

function notice(id,text) {
  const node = byId(id);
  node.textContent = text;
  node.hidden = !text;
}

function preview() {
  const inputs = exchange.elements;
  const valid = exchange.checkValidity();
  const credit = valid ? inputs.gold.valueAsNumber * 100 + inputs.silver.valueAsNumber * 10 : 0;
  byId('preview').textContent = valid ?
    '兌換 '+money(credit)+' · 兌換後餘額 '+money((overview?.balance ?? 0)+credit) :
    '請輸入持有數量內的整數。';
  exchange.querySelector('[type=submit]').disabled = busy || credit < 1;
  byId('all-coins').disabled = busy || !overview || overview.wallet.gold + overview.wallet.silver === 0;
}

function render() {
  const active = Boolean(session?.studentId && overview);
  byId('signin').hidden = !jg82BankEnabled || active;
  byId('workspace').hidden = !active;
  byId('logout').hidden = !active;
  login.querySelector('[type=submit]').disabled = !selectedSeat || busy;
  for (const button of byId('seats').children) {
    button.setAttribute('aria-pressed',String(button.value === selectedSeat));
  }
  if (!active) return;
  byId('student-title').textContent = session.seat+' 號的存簿';
  byId('balance').textContent = money(overview.balance);
  for (const type of ['gold','silver','bronze']) byId(type).textContent = overview.wallet[type]+' 枚';
  exchange.elements.gold.max = overview.wallet.gold;
  exchange.elements.silver.max = overview.wallet.silver;
  const list = byId('exchange-history');
  list.replaceChildren();
  if (!overview.exchanges.length) {
    list.textContent = '目前沒有兌換紀錄。';
  } else {
    for (const row of overview.exchanges) {
      const article = document.createElement('article');
      article.className = 'request';
      const time = document.createElement('time');
      time.textContent = date.format(row.createdAt);
      const details = document.createElement('span');
      details.textContent = '金幣 '+row.gold+' 枚 · 銀幣 '+row.silver+' 枚';
      const amount = document.createElement('strong');
      amount.textContent = '+'+money(row.amount);
      article.append(time,details,amount);
      list.append(article);
    }
  }
  preview();
}

async function refresh() {
  if (!session?.studentId) {overview = null; return;}
  overview = await jg82BankRequest('overview',{studentId:session.studentId});
}

async function perform(task) {
  if (busy) return;
  busy = true;
  notice('message','');
  notice('result','');
  render();
  try {
    await task();
  } catch (error) {
    if (error.code === 'pin-required' || error.code === 'wrong-seat') {
      session = overview = attempt = null;
      exchange.reset();
    }
    notice('message',error.message);
  } finally {
    busy = false;
    render();
  }
}

for (let i = 1; i <= 10; i++) {
  const button = document.createElement('button');
  button.type = 'button';
  button.value = String(i).padStart(2,'0');
  button.textContent = button.value+' 號';
  button.onclick = () => {
    if (busy) return;
    selectedSeat = button.value;
    login.reset();
    render();
    login.elements.pin.focus();
  };
  byId('seats').append(button);
}
login.onsubmit = event => {
  event.preventDefault();
  if (!selectedSeat) return;
  void perform(async () => {
    session = await jg82BankRequest('login',{seat:selectedSeat,pin:login.elements.pin.value});
    login.reset();
    await refresh();
  });
};
byId('logout').onclick = () => perform(async () => {
  await jg82BankRequest('logout');
  selectedSeat = session = overview = attempt = null;
  exchange.reset();
});
byId('refresh').onclick = () => perform(refresh);
byId('all-coins').onclick = () => {
  if (!overview || busy) return;
  exchange.elements.gold.value = overview.wallet.gold;
  exchange.elements.silver.value = overview.wallet.silver;
  preview();
};
exchange.oninput = preview;
exchange.onsubmit = event => {
  event.preventDefault();
  if (!session || !exchange.checkValidity()) return;
  const gold = exchange.elements.gold.valueAsNumber;
  const silver = exchange.elements.silver.valueAsNumber;
  if (gold + silver === 0) return;
  void perform(async () => {
    const key = 'jg82-bank-pending-'+session.studentId;
    try {attempt = JSON.parse(sessionStorage.getItem(key)) ?? attempt;} catch {}
    if (!attempt || attempt.gold !== gold || attempt.silver !== silver) attempt = {gold,silver,requestKey:crypto.randomUUID()};
    try {sessionStorage.setItem(key,JSON.stringify(attempt));} catch {}
    const receipt = await jg82BankRequest('redeem',{...attempt,studentId:session.studentId});
    try {sessionStorage.removeItem(key);} catch {}
    attempt = null;
    exchange.reset();
    await refresh();
    notice('result','已兌換 '+money(receipt.amount)+'。');
  });
};

if (jg82BankEnabled) {
  void perform(async () => {
    session = await jg82BankRequest('session');
    await refresh();
  });
} else {
  import('./showcase/showcase.js')
    .then(({showBankShowcase}) => showBankShowcase(teacherSetupEnabled))
    .catch(() => notice('message','完整師生版載入失敗，請重新整理。'));
}
