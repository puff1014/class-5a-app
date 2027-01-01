import { jg82BankRequest } from '../src/jg82BankSession.js';
import { JG82_INITIAL_PIN } from '../lib/jg82-pin-policy.js';

const byId = id => document.getElementById(id);
const login = byId('login');
const exchange = byId('exchange');
const marketHost = byId('market-content');
const marketButton = byId('open-market');
const quantity = new Intl.NumberFormat('zh-TW');
const money = amount => quantity.format(amount)+' 元';
const date = new Intl.DateTimeFormat('zh-TW',{
  timeZone:'Asia/Taipei',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',
});
const screens = {
  entry:byId('entry'),bank:byId('workspace'),market:byId('market-workspace'),
};
let screen = 'entry';
let selectedSeat = '';
let session = null;
let overview = null;
let busy = false;
let attempt = null;
let marketView = null;
let returnFromMarket = marketButton;

byId('initial-pin-note').textContent = '第一次使用請先找老師更換初始 PIN '+JG82_INITIAL_PIN+'。';

function notice(id,text) {
  const node = byId(id);
  node.textContent = text;
  node.hidden = !text;
}

function clearStudent() {
  selectedSeat = '';
  session = overview = attempt = null;
  login.reset();
  exchange.reset();
  marketView?.clear();
  marketView = null;
  byId('student-title').textContent = '我的存簿';
  for (const id of ['balance','growth-points','student-level','gold','silver','bronze','preview','exchange-history']) {
    byId(id).textContent = '';
  }
}

function chooseScreen(next) {
  screen = next;
  notice('message','');
  notice('result','');
  render();
}

function previewExchange() {
  const {gold,silver} = exchange.elements;
  const valid = exchange.checkValidity();
  const credit = valid ? gold.valueAsNumber*100+silver.valueAsNumber*10 : 0;
  byId('preview').textContent = valid
    ? '兌換 '+money(credit)+' · 兌換後餘額 '+money(overview.balance+credit)
    : '請輸入持有數量內的整數。';
  exchange.querySelector('[type=submit]').disabled = busy || credit<1;
  byId('all-coins').disabled = busy || overview.wallet.gold+overview.wallet.silver===0;
}

function renderPassbook() {
  byId('student-title').textContent = overview.studentName ? overview.studentName+'的存簿' : '我的存簿';
  byId('balance').textContent = money(overview.balance);
  byId('growth-points').textContent = quantity.format(overview.growthPoints)+' 點';
  byId('student-level').textContent = 'Lv.'+overview.level;
  for (const type of ['gold','silver','bronze']) {
    byId(type).textContent = quantity.format(overview.wallet[type]);
  }
  byId('passbook-actions').hidden = !overview.marketOpen;
  marketButton.disabled = busy || !overview.marketOpen;
  marketButton.setAttribute('aria-label',overview.marketOpen ? '進入森林市集' : '森林市集目前未開放');
  byId('stall-access').textContent = overview.marketOpen ? '查看獎勵卡與我的獎勵' : '目前未開放';
  byId('refresh').disabled = busy;
  byId('open-deposit').disabled = busy;

  byId('exchange-panel').hidden = !overview.walletReady;
  if (overview.walletReady) {
    exchange.elements.gold.max = overview.wallet.gold;
    exchange.elements.silver.max = overview.wallet.silver;
    previewExchange();
  }
  renderLedger();
}

function ledgerTime(value) {
  if (Number.isFinite(value)) return value;
  const seconds = value?.seconds ?? value?._seconds;
  if (Number.isFinite(seconds)) return seconds*1000;
  return typeof value==='string' ? Date.parse(value) : NaN;
}

function renderLedger() {
  const list = byId('exchange-history');
  const rows = [
    ...overview.exchanges.map(row=>({
      label:'金銀幣兌換', amount:row.amount, time:ledgerTime(row.createdAt),
    })),
    ...overview.deposits.map(row=>({
      label:'集點本存入', amount:row.amount, time:ledgerTime(row.createdAt),
    })),
    ...overview.purchases.map(row=>({
      label:'市集購買獎勵卡', amount:-row.price, time:ledgerTime(row.createdAt),
    })),
  ].sort((a,b)=>(b.time||0)-(a.time||0));
  if (!rows.length) {
    list.textContent = '目前沒有交易紀錄。';
    return;
  }
  const entries = rows.map(row=>{
    const article = document.createElement('article');
    article.className = 'request';
    const time = document.createElement('time');
    time.textContent = Number.isFinite(row.time) ? date.format(row.time) : '—';
    const details = document.createElement('span');
    details.textContent = row.label;
    const amount = document.createElement('strong');
    amount.textContent = (row.amount<0?'−':'+')+money(Math.abs(row.amount));
    article.append(time,details,amount);
    return article;
  });
  list.replaceChildren(...entries.slice(0,8));
  if (entries.length>8) {
    const older = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = '查看較早交易';
    older.append(summary,...entries.slice(8));
    list.append(older);
  }
}

function render() {
  for (const [key,panel] of Object.entries(screens)) panel.hidden = key!==screen;
  const signedIn = Boolean(session?.studentId && overview);
  byId('logout').hidden = !signedIn;
  byId('logout').disabled = busy;
  byId('student-entry').disabled = busy;
  login.elements.pin.disabled = busy;
  login.querySelector('[type=submit]').disabled = busy || !selectedSeat;
  for (const button of byId('seats').children) {
    button.setAttribute('aria-pressed',String(button.value===selectedSeat));
    button.disabled = busy;
  }
  if (signedIn) renderPassbook();
}

async function refresh() {
  const current = session;
  const data = await jg82BankRequest('overview',{studentId:current.studentId});
  if (session===current) overview = data;
}

function expired(message) {
  clearStudent();
  chooseScreen('entry');
  notice('message',message || '學生登入已失效，請重新選擇座號並輸入 PIN。');
  requestAnimationFrame(()=>{
    if (screen==='entry') byId('seats').querySelector('button')?.focus();
  });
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
    if (error.code==='pin-required' || error.code==='wrong-seat') {
      expired(error.message);
    } else {
      notice('message',error.message);
    }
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
    selectedSeat = button.value;
    login.reset();
    render();
    login.elements.pin.focus();
  };
  byId('seats').append(button);
}

byId('student-entry').onclick = () => {
  const seats = byId('seats');
  (seats.querySelector('button[aria-pressed="true"]') ?? seats.querySelector('button'))?.focus();
};
login.onsubmit = event => {
  event.preventDefault();
  if (!selectedSeat) return;
  void perform(async()=>{
    session = await jg82BankRequest('login',{seat:selectedSeat,pin:login.elements.pin.value});
    login.reset();
    await refresh();
    chooseScreen('bank');
    byId('student-title').focus();
  });
};
byId('logout').onclick = async () => {
  await perform(async()=>{
    await jg82BankRequest('logout');
    clearStudent();
    chooseScreen('entry');
  });
  if (screen==='entry') byId('student-entry').focus();
};
byId('refresh').onclick = () => perform(refresh);

async function openMarket(section) {
  if (!overview?.marketOpen) return;
  if (!marketView) {
    const {createMarketView} = await import('./market-view.js');
    const owner = session;
    marketView = createMarketView(marketHost,owner.seat,async()=>{
      if (session!==owner) return;
      await refresh();
      if (session===owner) render();
    },message=>{
      if (session===owner) expired(message);
    });
  }
  returnFromMarket = section==='deposits' ? byId('open-deposit') : marketButton;
  chooseScreen('market');
  byId('market-title').focus();
  await marketView.open(section);
}

marketButton.onclick = () => perform(()=>openMarket('catalog'));
byId('open-deposit').onclick = () => perform(()=>openMarket('deposits'));
byId('back-to-bank').onclick = () => {
  chooseScreen('bank');
  returnFromMarket.focus();
};

byId('all-coins').onclick = () => {
  if (!overview?.walletReady || busy) return;
  exchange.elements.gold.value = overview.wallet.gold;
  exchange.elements.silver.value = overview.wallet.silver;
  previewExchange();
};
exchange.oninput = previewExchange;
exchange.onsubmit = event => {
  event.preventDefault();
  if (!session || !overview.walletReady || !exchange.checkValidity()) return;
  const gold = exchange.elements.gold.valueAsNumber;
  const silver = exchange.elements.silver.valueAsNumber;
  if (gold+silver===0) return;
  void perform(async()=>{
    const key = 'jg82-bank-pending-'+session.studentId;
    try { attempt = JSON.parse(sessionStorage.getItem(key)) ?? attempt; } catch { /* Optional recovery cache. */ }
    if (!attempt || attempt.gold!==gold || attempt.silver!==silver) attempt = {gold,silver,requestKey:crypto.randomUUID()};
    try { sessionStorage.setItem(key,JSON.stringify(attempt)); } catch { /* Optional recovery cache. */ }
    const receipt = await jg82BankRequest('redeem',{...attempt,studentId:session.studentId});
    try { sessionStorage.removeItem(key); } catch { /* Optional recovery cache. */ }
    attempt = null;
    exchange.reset();
    await refresh();
    notice('result','已兌換 '+money(receipt.amount)+'。');
  });
};

async function restoreSession() {
  session = await jg82BankRequest('session');
  if (!session?.studentId) return;
  await refresh();
  chooseScreen('bank');
}

window.addEventListener('pageshow',event=>{
  if (!event.persisted) return;
  clearStudent();
  chooseScreen('entry');
  void perform(restoreSession);
});
void perform(restoreSession);
