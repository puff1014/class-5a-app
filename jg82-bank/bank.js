import { jg82BankRequest } from '../src/jg82BankSession.js';
import { JG82_INITIAL_PIN } from '../lib/jg82-pin-policy.js';
import medalsUrl from './student-art/medals.webp';

const byId = id => document.getElementById(id);
const login = byId('login');
const exchange = byId('exchange');
const exchangePanel = byId('exchange-panel');
const atlas = byId('growth-atlas');
const marketHost = byId('market-content');
const marketButton = byId('open-market');
const quantity = new Intl.NumberFormat('zh-TW');
const money = amount => quantity.format(amount)+' 元';
const shortDate = new Intl.DateTimeFormat('zh-TW',{
  timeZone:'Asia/Taipei',month:'2-digit',day:'2-digit',
});
const date = new Intl.DateTimeFormat('zh-TW',{
  timeZone:'Asia/Taipei',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',
});
const screens = {
  entry:byId('entry'),bank:byId('workspace'),market:byId('market-workspace'),history:byId('bank-transactions'),
};
const bankNav = byId('bank-nav');
const bankTabs = [...bankNav.querySelectorAll('[data-bank-view]')];
const levels = ['希望種子','破土嫩芽','迎光幼苗','扎根小樹','茁壯成樹','枝繁葉茂','繁花盛開','果實滿枝','參天巨木','知識森林'];
const growthThresholds = [0,100,300,600,1000,1500,2100,2900,3900,5000];
const badgeFrames = [[14,5,377,377],[393,3,377,377],[774,5,374,374],[1151,5,374,374],[1528,3,374,374],
  [5,396,381,381],[382,400,374,374],[756,393,384,384],[1139,393,384,384],[1518,389,395,395]];
const icons = {
  bank:'M3 10h18L12 4 3 10ZM5 13v5m5-5v5m4-5v5m5-5v5M3 21h18',
  shop:'M4 10v11h16V10M3 10l2-6h14l2 6c-1 3-4 3-6 0-1 3-5 3-6 0-2 3-5 3-6 0Zm7 11v-5h4v5',
  gift:'M3 9h18v4H3zm2 4v8h14v-8m-7-4v12m0-12H8a2.5 2.5 0 1 1 2-4c1 1 2 3 2 4Zm0 0h4a2.5 2.5 0 1 0-2-4c-1 1-2 3-2 4Z',
  history:'M6 3h11l2 2v16H6zM9 8h7m-7 4h7m-7 4h5',
  deposit:'M4 13v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6M4 13h4l2 3h4l2-3h4M12 3v9m-3-3 3 3 3-3',
  exchange:'M4 8h16m-4-4 4 4-4 4M20 16H4m4-4-4 4 4 4',
};
const heldStatuses = new Set(['available','pending','approved','active']);
const rewardStatuses = {available:'可使用',pending:'待審核',approved:'已核准',active:'使用中'};
const rewardState = card => card.queueStatus ?? (card.activeToday ? 'active' : card.status);
const svgNamespace = 'http://www.w3.org/2000/svg';
let screen = 'entry';
let selectedSeat = '';
let session = null;
let overview = null;
let marketSummary = null;
let marketSummaryUnavailable = false;
let summaryRequest = 0;
let busy = false;
let attempt = null;
let marketView = null;
let marketSection = 'catalog';
let returnFromMarket = marketButton;

byId('initial-pin-note').textContent = '第一次使用請先找老師更換初始 PIN '+JG82_INITIAL_PIN+'。';
byId('student-medals').setAttribute('href',medalsUrl);

function svg(tag,attributes) {
  const node = document.createElementNS(svgNamespace,tag);
  for (const [name,value] of Object.entries(attributes)) node.setAttribute(name,value);
  return node;
}

for (const target of document.querySelectorAll('[data-bank-icon]')) {
  const symbol = svg('svg',{
    viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.7',
    'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',
  });
  symbol.append(svg('path',{d:icons[target.dataset.bankIcon]}));
  target.append(symbol);
}

const localDay = new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'long',day:'numeric',weekday:'long'});
const localClock = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const taipeiIsoDate = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei'});
function updateClock() {
  const now = new Date();
  const localDate = taipeiIsoDate.format(now);
  const [year,month] = localDate.split('-').map(Number);
  const academicYear = year - 1911 - (month < 8 ? 1 : 0);
  byId('academic-term').textContent = academicYear+' 學年度・'+(month>=8 || month===1 ? '上學期' : '下學期');
  byId('school-date').textContent = localDay.format(now);
  byId('school-date').dateTime = localDate;
  byId('school-clock').textContent = localClock.format(now);
  byId('school-clock').dateTime = byId('school-clock').textContent;
}
updateClock();
window.setInterval(updateClock,1000);

function notice(id,text) {
  const node = byId(id);
  node.textContent = text;
  node.hidden = !text;
}

function clearStudent() {
  selectedSeat = '';
  session = overview = attempt = null;
  marketSummary = null;
  marketSummaryUnavailable = false;
  summaryRequest++;
  login.reset();
  exchange.reset();
  if (exchangePanel.open) exchangePanel.close();
  if (atlas.open) atlas.close();
  marketView?.clear();
  marketView = null;
  byId('student-title').textContent = '我的存簿';
  for (const id of ['balance-value','growth-points','student-level','student-level-name','gold','silver','bronze','preview',
    'exchange-history','bank-transaction-history','current-medal','growth-next','level-track','atlas-grid','student-reward-preview','student-reward-count']) {
    byId(id).textContent = '';
  }
  delete byId('current-medal').dataset.level;
  notice('exchange-error','');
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

function growthMedal(level) {
  const medal = svg('svg',{viewBox:badgeFrames[level-1].join(' '),'aria-hidden':'true',class:'student-badge-art'});
  medal.append(svg('use',{href:'#student-medals'}));
  return medal;
}

function renderGrowth() {
  const {level,growthPoints} = overview;
  byId('student-level').textContent = 'Lv.'+level;
  byId('student-level-name').textContent = levels[level-1] ?? '';
  byId('growth-points').textContent = quantity.format(growthPoints);
  const nextPoints = growthThresholds[level];
  byId('growth-next').textContent = nextPoints!==undefined
    ? '下一級 '+levels[level]+'・還差 '+quantity.format(Math.max(0,nextPoints-growthPoints))+' 點' : '已達最高等級';
  const medal = byId('current-medal');
  if (medal.dataset.level===String(level) || !badgeFrames[level-1]) return;
  medal.dataset.level = level;
  medal.replaceChildren(growthMedal(level));
  const track = byId('level-track');
  track.style.setProperty('--progress',((level-1)/(growthThresholds.length-1)*100)+'%');
  track.replaceChildren(...levels.map((name,index)=>{
    const node = document.createElement('span');
    node.className = 'level-node';
    node.append(document.createElement('i'),String(index+1));
    node.title = 'Lv.'+(index+1)+' '+name;
    node.classList.toggle('achieved',index+1<=level);
    if (index+1===level) node.setAttribute('aria-current','step');
    return node;
  }));
  byId('atlas-grid').replaceChildren(...levels.map((name,index)=>{
    const milestone = index+1;
    const node = document.createElement('li');
    const label = document.createElement('strong');
    const points = document.createElement('small');
    label.textContent = 'Lv.'+milestone+' '+name;
    points.textContent = quantity.format(growthThresholds[index])+' 點';
    node.classList.toggle('locked',milestone>level);
    if (milestone===level) node.setAttribute('aria-current','step');
    node.append(growthMedal(milestone),label,points);
    return node;
  }));
}

function renderPassbook() {
  byId('student-title').textContent = overview.studentName ? overview.studentName+'的存簿' : '我的存簿';
  byId('balance-value').textContent = quantity.format(overview.balance);
  renderGrowth();
  for (const type of ['gold','silver','bronze']) {
    byId(type).textContent = quantity.format(overview.wallet[type]);
  }
  byId('refresh-transactions').disabled = busy;
  byId('open-deposit').disabled = busy || !overview.marketOpen;
  byId('view-rewards').disabled = busy || !overview.marketOpen;
  byId('view-all-transactions').disabled = busy;
  byId('open-exchange').disabled = busy || !overview.walletReady;
  byId('student-exchange-note').hidden = overview.walletReady;
  byId('close-exchange').disabled = busy;

  if (overview.walletReady) {
    exchange.elements.gold.max = overview.wallet.gold;
    exchange.elements.silver.max = overview.wallet.silver;
    previewExchange();
  }
  renderLedger();
  renderRewards();
}

function ledgerTime(value) {
  if (Number.isFinite(value)) return value;
  const seconds = value?.seconds ?? value?._seconds;
  if (Number.isFinite(seconds)) return seconds*1000;
  return typeof value==='string' ? Date.parse(value) : NaN;
}

function renderLedger() {
  const list = byId('exchange-history');
  const full = byId('bank-transaction-history');
  const names = new Map(marketSummary?.catalog.map(item=>[item.id,item.name]));
  for (const card of marketSummary?.cards ?? []) names.set(card.id,card.name);
  const rows = [
    ...overview.exchanges.map(row=>({
      label:'金銀幣兌換',amount:row.amount,balance:row.balanceAfter,time:ledgerTime(row.createdAt),
    })),
    ...overview.deposits.map(row=>({
      label:'實體集點本存入',amount:row.amount,balance:row.balanceAfter,time:ledgerTime(row.createdAt),
    })),
    ...(marketSummary?.transactions ?? overview.purchases).map(row=>({
      label:names.get(row.cardId) ?? names.get(row.productId) ?? '市集購買獎勵卡',
      amount:-row.price,balance:row.balanceAfter,time:ledgerTime(row.createdAt),
    })),
  ].sort((a,b)=>(b.time||0)-(a.time||0));
  if (!rows.length) {
    const empty = document.createElement('li');
    empty.className = 'home-row';
    empty.textContent = '目前沒有交易紀錄。';
    list.replaceChildren(empty);
    full.textContent = empty.textContent;
    return;
  }

  function transactionRow(row,detailed) {
    const article = document.createElement(detailed?'article':'li');
    article.className = detailed?'student-ledger-row':'home-row';
    const time = document.createElement('time');
    const formatter = detailed ? date : shortDate;
    time.textContent = Number.isFinite(row.time) ? formatter.format(row.time) : '—';
    const details = document.createElement(detailed?'span':'strong');
    details.textContent = row.label;
    const amount = document.createElement('strong');
    amount.textContent = (row.amount<0?'−':'+')+money(Math.abs(row.amount));
    amount.className = row.amount<0?'amount negative':'amount';
    if (detailed) {
      const balance = document.createElement('small');
      balance.textContent = Number.isFinite(row.balance) ? '餘額 '+money(row.balance) : '';
      article.append(time,details,amount,balance);
    } else {
      const entry = document.createElement('div');
      entry.append(details,time);
      article.append(entry,amount);
    }
    return article;
  }
  list.replaceChildren(...rows.slice(0,3).map(row=>transactionRow(row,false)));
  full.replaceChildren(...rows.map(row=>transactionRow(row,true)));
}

function renderRewards() {
  const summary = byId('student-reward-preview');
  if (!marketSummary) {
    byId('student-reward-count').textContent = '';
    summary.textContent = !overview.marketOpen ? '獎勵商店目前尚未開放。'
      : marketSummaryUnavailable ? '暫時無法讀取獎勵紀錄。' : '正在讀取獎勵紀錄…';
    return;
  }
  const held = marketSummary.cards.filter(card=>heldStatuses.has(rewardState(card)));
  byId('student-reward-count').textContent = '・'+quantity.format(held.length)+' 張';
  const newest = held.sort((left,right)=>String(right.purchased??'').localeCompare(String(left.purchased??'')))[0];
  if (!newest) {
    summary.textContent = '目前沒有可使用的獎勵。';
    return;
  }
  const label = document.createElement('strong');
  const status = document.createElement('span');
  label.textContent = newest.name;
  status.textContent = newest.termVerified===false ? '待核對效期' : rewardStatuses[rewardState(newest)];
  status.className = 'tag';
  summary.replaceChildren(label,status);
}

function render() {
  for (const [key,panel] of Object.entries(screens)) panel.hidden = key!==screen;
  const signedIn = Boolean(session?.studentId && overview);
  bankNav.hidden = !signedIn;
  const activeTab = screen==='market' ? (marketSection==='deposits' ? 'home' : marketSection)
    : (screen==='history' ? 'history' : 'home');
  for (const button of bankTabs) {
    const view = button.dataset.bankView;
    if (view===activeTab) button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
    button.disabled = busy || (!overview?.marketOpen && ['catalog','cards'].includes(view));
  }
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

async function refreshSummary() {
  const owner = session;
  if (!owner?.studentId || !overview?.marketOpen) return;
  const request = ++summaryRequest;
  try {
    const data = await jg82BankRequest('market-overview');
    if (session!==owner || request!==summaryRequest) return;
    marketSummary = data;
    marketSummaryUnavailable = false;
  } catch (error) {
    if (session!==owner || request!==summaryRequest) return;
    if (error.code==='pin-required' || error.code==='wrong-seat') {
      expired(error.message);
      return;
    }
    marketSummaryUnavailable = true;
  }
  renderLedger();
  renderRewards();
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
      notice(exchangePanel.open?'exchange-error':'message',error.message);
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
    void refreshSummary();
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
const refreshVisibleData = () => perform(async()=>{
  await refresh();
  void refreshSummary();
});
byId('refresh-transactions').onclick = refreshVisibleData;

async function openMarket(section,trigger) {
  const owner = session;
  if (!owner?.studentId || !overview?.marketOpen) return;
  const entering = screen!=='market';
  if (!marketView) {
    const {createMarketView} = await import('./market-view.js');
    if (session!==owner) return;
    marketView = createMarketView(marketHost,owner.seat,async()=>{
      if (session!==owner) return;
      await refresh();
      if (session===owner) render();
    },message=>{
      if (session===owner) expired(message);
    },data=>{
      if (session!==owner) return;
      summaryRequest++;
      marketSummary = data;
      marketSummaryUnavailable = false;
      renderLedger();
      renderRewards();
    });
  }
  returnFromMarket = trigger;
  marketSection = section;
  byId('market-title').textContent = {catalog:'獎勵商店',cards:'我的獎勵',deposits:'集點本存入'}[section];
  byId('market-workspace').dataset.section = section;
  chooseScreen('market');
  byId('market-title').focus();
  await marketView.open(section,{refresh:entering});
}

byId('bank-tab-home').onclick = () => {
  chooseScreen('bank');
  byId('student-title').focus();
};
const openTransactions = () => {
  chooseScreen('history');
  byId('bank-transactions-title').focus();
};
byId('bank-tab-history').onclick = byId('view-all-transactions').onclick = openTransactions;
for (const [id,section] of [['open-market','catalog'],['bank-tab-rewards','cards'],['view-rewards','cards'],['open-deposit','deposits']]) {
  const trigger = byId(id);
  trigger.onclick = () => perform(()=>openMarket(section,trigger));
}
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
byId('open-exchange').onclick = () => {
  if (!overview?.walletReady || busy) return;
  notice('exchange-error','');
  exchangePanel.showModal();
};
exchangePanel.addEventListener('cancel',event=>{if (busy) event.preventDefault();});
byId('open-atlas').onclick = () => atlas.showModal();
exchange.oninput = previewExchange;
exchange.onsubmit = event => {
  event.preventDefault();
  if (!session || !overview?.walletReady || !exchange.checkValidity()) return;
  const gold = exchange.elements.gold.valueAsNumber;
  const silver = exchange.elements.silver.valueAsNumber;
  if (gold+silver===0) return;
  void perform(async()=>{
    notice('exchange-error','');
    const key = 'jg82-bank-pending-'+session.studentId;
    try { attempt = JSON.parse(sessionStorage.getItem(key)) ?? attempt; } catch { /* Optional recovery cache. */ }
    if (!attempt || attempt.gold!==gold || attempt.silver!==silver) attempt = {gold,silver,requestKey:crypto.randomUUID()};
    try { sessionStorage.setItem(key,JSON.stringify(attempt)); } catch { /* Optional recovery cache. */ }
    const receipt = await jg82BankRequest('redeem',{...attempt,studentId:session.studentId});
    try { sessionStorage.removeItem(key); } catch { /* Optional recovery cache. */ }
    attempt = null;
    exchange.reset();
    exchangePanel.close();
    await refresh();
    notice('result','已兌換 '+money(receipt.amount)+'。');
  });
};

async function restoreSession() {
  session = await jg82BankRequest('session');
  if (!session?.studentId) return;
  await refresh();
  chooseScreen('bank');
  void refreshSummary();
}

window.addEventListener('pageshow',event=>{
  if (!event.persisted) return;
  clearStudent();
  chooseScreen('entry');
  void perform(restoreSession);
});
void perform(restoreSession);
